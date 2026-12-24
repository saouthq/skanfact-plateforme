// Les certificats de retenue à la source, et le fichier que TEJ lit (la plateforme de l'administration fiscale,
// obligatoire pour toutes les entreprises depuis le 01/01/2026 ; docs/achats.md, « Les retenues sur TEJ »).
//
// Sources lues le 24/12/2026 : le cahier des charges « Retenues à la source » de septembre 2026 et ses schémas (jibaya.tn).
// Là où le cahier et le schéma se contredisent (convention « O/N » ou « 0/1 », total TTC absent de l'exemple), LE SCHÉMA
// GAGNE : c'est lui que la plateforme fait passer d'abord. À VÉRIFIER au premier dépôt réel.
//
// Quatre règles :
//   1. Un certificat par RÈGLEMENT. La retenue naît quand on paie : une facture réglée en deux fois a deux certificats, dans
//      deux fichiers si les mois diffèrent. Sa référence vient du règlement, jamais d'un rang : elle ne bouge plus.
//   2. La retenue ne se recalcule JAMAIS ici : c'est la part que `retenueAuFil` a déjà donnée au livre, au millime. Le hors
//      taxes et la TVA la suivent.
//   3. Chaque ligne tombe juste pour elle-même, comme le cahier le demande : TVA = HT × taux, TTC = HT + TVA, retenue = TTC ×
//      taux, net = TTC − retenue. Quand la part d'un règlement partiel s'arrondit de travers, c'est le hors taxes qui bouge
//      (de quelques millimes), jamais la retenue.
//   4. Rien ne se tait : ce qui ne peut pas entrer au fichier (un fournisseur étranger, un remboursement, une régularisation
//      d'avoir) sort « hors du fichier », avec son montant. Certificats + hors du fichier = la retenue du mois au livre.
//
// Pur : il ne lit ni la base ni les règles. Montants en entiers, dans la plus petite unité.

import { matriculeCanonique, matriculeSansSuite } from '../commun/matricule.ts';
import { imputationAchat, type NatureAchat, type TotauxAchat } from './achats.ts';
import { diviserArrondi, MILLION, TND } from './argent.ts';
import { dansLaDeviseDe, versLaBase, type EnDevise } from './ecritures.ts';
import { retenueAuFil, type PieceLiee, type Reglement } from './reglements.ts';

// Une nature de retenue : ce qu'on paie (honoraires, loyer, achat…), le code que TEJ en attend, et le taux que le cahier
// écrit en face. La liste vient de l'appelant (règle `retenue.natures`) : aucun taux n'est écrit ici.
export type NatureRetenue = { code: string; tej: string; taux: bigint };

export type PieceRetenue = EnDevise & {
  cle: string; nature: NatureAchat; date: string; numero: string | null;
  objet: string | null;          // le code de sa nature de retenue ; vide : pas encore dit
  tauxRetenue: bigint;           // à six décimales
  totaux: Pick<TotauxAchat, 'netAPayer' | 'retenue' | 'tvaParTaux'>;
  reglements: Reglement[];       // sa clé est celle du certificat
};
// Une facture (ou une dépense, ou une pièce libre) et ce qui la diminue : ses acomptes, ses avoirs.
export type FamilleRetenue = { tete: PieceRetenue; rattachees: PieceRetenue[]; beneficiaire: Beneficiaire };

export type Personne = 'PM' | 'PP';   // société, ou personne physique
export type Beneficiaire = {
  cle: string; nom: string; adresse: string; courriel: string; telephone: string; resident: boolean;
  personne: Personne | null; matricule: string; cin: string; naissance: string;   // naissance : AAAA-MM-JJ
};
export type Declarant = { matricule: string; personne: Personne | null };

export type OperationTej = { tauxTva: bigint; ht: bigint; tva: bigint; ttc: bigint; retenue: bigint; net: bigint };
export type Certificat = {
  reglement: string; piece: string; numero: string | null; date: string; reference: string; annee: string;
  objet: string | null; tej: string | null; tauxRetenue: bigint; beneficiaire: Beneficiaire;
  operations: OperationTej[]; ht: bigint; tva: bigint; ttc: bigint; retenue: bigint; net: bigint;
};
// Ce qui manque pour écrire un certificat : des mots que l'utilisateur sait remplir. Un seul retient tout le fichier.
export type Manque = 'nature' | 'nom' | 'adresse' | 'courriel' | 'telephone' | 'personne' | 'identite' | 'matricule' | 'cin' | 'naissance';
// Ce qui se dépose à la main sur TEJ. `calcul` : un certificat qui ne tomberait pas juste (une ligne négative à un taux de
// TVA, un taux que TEJ n'écrit pas) ; il n'a rien à remplir, il ne retient donc pas les autres.
export type MotifHors = 'etranger' | 'devise' | 'remboursement' | 'regularisation' | 'calcul';
export type MoisTej = {
  certificats: Certificat[];
  manques: { reglement: string; piece: string; beneficiaire: string; quoi: Manque }[];
  hors: { cle: string; piece: string; date: string; motif: MotifHors; retenue: bigint }[];
  ecartsDeTaux: { reglement: string; piece: string; objet: string; attendu: bigint; opere: bigint }[];
  total: { ht: bigint; tva: bigint; ttc: bigint; retenue: bigint; net: bigint };
  retenueDuMois: bigint;         // certificats + hors du fichier : ce que le livre porte ce mois-là
};

const auTaux = (montant: bigint, taux: bigint) => diviserArrondi(montant * taux, MILLION);
const abs = (v: bigint) => (v < 0n ? -v : v);
type ParTaux = Map<bigint, bigint>;

// Le hors taxes que la facture doit encore porter, taux de TVA par taux de TVA, une fois ses pièces rattachées déduites.
// Le cas simple : elles ont été retenues au même taux, on retire leur part. Sinon (un acompte versé SANS retenue, un avoir
// à un autre taux, une autre devise) le livre fait porter à la facture une retenue qui n'est plus celle de ce qui reste ;
// l'assiette suit la retenue, puisque c'est elle qui est due.
function assietteRestante(tete: PieceRetenue, couvertes: { piece: PieceRetenue; brut: bigint }[], due: bigint): ParTaux {
  const entiere = new Map([...tete.totaux.tvaParTaux].map(([taux, x]) => [taux, x.base]));
  if (!couvertes.length) return entiere;
  const simple = couvertes.every(({ piece: p }) => p.totaux.retenue > 0n && p.tauxRetenue === tete.tauxRetenue && p.devise.code === tete.devise.code);
  if (simple) {
    const reste: ParTaux = new Map(entiere);
    for (const { piece: p, brut } of couvertes) {
      const plein = p.totaux.netAPayer + p.totaux.retenue;
      for (const [taux, x] of p.totaux.tvaParTaux) reste.set(taux, (reste.get(taux) ?? 0n) - (plein === 0n ? 0n : diviserArrondi(x.base * brut, plein)));
    }
    if ([...reste.values()].every((v) => v >= 0n)) return reste;
  }
  const { retenue } = tete.totaux;
  return new Map([...entiere].map(([taux, ht]) => [taux, retenue === 0n ? 0n : diviserArrondi(ht * due, retenue)]));
}

// Une ligne du certificat : elle porte exactement `retenue`, et tombe juste. Partie du hors taxes voulu, elle s'en écarte du
// moins possible : un millime de retenue à 3 % couvre 33 millimes de TTC, il y a toujours une valeur juste tout près.
// `null` : aucune à moins d'un millime de retenue (la retenue n'est pas celle de cette assiette).
function ligneJuste(tauxTva: bigint, voulu: bigint, retenue: bigint, tauxRetenue: bigint): OperationTej | null {
  if (tauxRetenue <= 0n) return null;
  const limite = 2n * (MILLION / tauxRetenue) + 1n;
  for (let k = 0n; k <= limite; k++) {
    for (const ht of k === 0n ? [voulu] : [voulu + k, voulu - k]) {
      if (ht <= 0n) continue;
      const tva = auTaux(ht, tauxTva), ttc = ht + tva;
      if (auTaux(ttc, tauxRetenue) === retenue) return { tauxTva, ht, tva, ttc, retenue, net: ttc - retenue };
    }
  }
  return null;
}

// Les lignes d'un certificat : une par taux de TVA. La retenue se partage selon leur TTC ; la plus grosse prend le reste.
function lignesDuCertificat(ht: ParTaux, retenue: bigint, tauxRetenue: bigint): OperationTej[] | null {
  const parts = [...ht].filter(([, v]) => v !== 0n).map(([taux, v]) => ({ taux, ht: v, retenue: auTaux(v + auTaux(v, taux), tauxRetenue) }));
  const grosse = parts.reduce<(typeof parts)[number] | null>((a, x) => (!a || x.ht > a.ht ? x : a), null);
  if (!grosse) return null;
  grosse.retenue += retenue - parts.reduce((s, x) => s + x.retenue, 0n);
  const lignes = parts.map((x) => ligneJuste(x.taux, x.ht, x.retenue, tauxRetenue));
  return lignes.every((l) => l !== null) ? lignes : null;
}

type Part = { reglement: Reglement; retenue: bigint; ht: ParTaux };
const plus = (a: ParTaux, b: ParTaux): ParTaux => new Map([...new Set([...a.keys(), ...b.keys()])].map((t) => [t, (a.get(t) ?? 0n) + (b.get(t) ?? 0n)]));

// Ce que chaque règlement d'une pièce porte dans le mois : sa retenue (celle du livre) et son hors taxes. Un avoir posé
// après un règlement du MÊME mois corrige le certificat de ce règlement, qui n'est pas encore parti ; posé un autre mois, il
// laisse le certificat tel qu'il a été déposé, et sa régularisation sort à part (elle demande un fichier rectificatif).
function partsDuMois(tete: PieceRetenue, rattachees: PieceRetenue[], mois: string): { parts: Part[]; regularisations: { cle: string; date: string; retenue: bigint }[]; reste: ParTaux } {
  const couvertes = new Map<string, { piece: PieceRetenue; brut: bigint }>();
  const liees: PieceLiee[] = rattachees.map((p) => {
    const im = imputationAchat(p.totaux, p.nature, p.reglements);
    couvertes.set(p.cle, { piece: p, brut: im.brut });
    return { cle: p.cle, date: p.nature === 'acompte' ? '' : p.date, net: dansLaDeviseDe(im.net, p, tete, TND), brut: dansLaDeviseDe(im.brut, p, tete, TND) };
  });
  const fil = retenueAuFil(tete.totaux.netAPayer, tete.totaux.netAPayer + tete.totaux.retenue, liees, tete.reglements);
  const parts: Part[] = [], regularisations: { cle: string; date: string; retenue: bigint }[] = [];
  const posees: { piece: PieceRetenue; brut: bigint }[] = [];
  let reconnu: ParTaux = new Map(), restante = assietteRestante(tete, posees, tete.totaux.retenue);
  for (const e of fil.etapes) {
    const liee = e.lie ? couvertes.get(e.cle) : undefined;
    if (liee) { posees.push(liee); restante = assietteRestante(tete, posees, e.due); }
    const cible: ParTaux = new Map([...restante].map(([taux, ht]) => [taux, e.due === 0n || e.cumul <= 0n ? 0n : e.cumul >= e.netDu ? ht : diviserArrondi(ht * e.cumul, e.netDu)]));
    const delta = plus(cible, new Map([...reconnu].map(([taux, ht]) => [taux, -ht])));
    reconnu = cible;
    if (!liee) {
      const reglement = tete.reglements.find((r) => r.cle === e.cle);
      if (reglement?.date.startsWith(mois)) parts.push({ reglement, retenue: fil.parts.get(e.cle) ?? 0n, ht: delta });
      continue;
    }
    let retenue = fil.ajustements.get(e.cle) ?? 0n, ht = delta;
    if (retenue === 0n || !liee.piece.date.startsWith(mois)) continue;
    // Du dernier règlement du mois vers les premiers : chacun rend ce qu'il peut.
    for (let i = parts.length - 1; i >= 0 && retenue !== 0n; i--) {
      const p = parts[i] as Part;
      if (p.retenue + retenue >= 0n) { p.retenue += retenue; p.ht = plus(p.ht, ht); retenue = 0n; }
      else if (p.retenue > 0n) { retenue += p.retenue; ht = plus(ht, p.ht); p.retenue = 0n; p.ht = new Map(); }
    }
    if (retenue !== 0n) regularisations.push({ cle: e.cle, date: liee.piece.date, retenue });
  }
  return { parts, regularisations, reste: plus(restante, new Map([...reconnu].map(([taux, ht]) => [taux, -ht]))) };
}

// Ce qu'une facture à retenue porte encore à payer un jour donné, toutes taxes et hors timbre : l'assiette qu'aucun règlement ni
// avoir de ce jour-là n'a encore couverte. La déclaration annuelle de l'employeur la demande (moteur/employeur.ts).
export function resteAPayer({ tete, rattachees }: Pick<FamilleRetenue, 'tete' | 'rattachees'>, jusquau: string): bigint {
  const aCeJour = (p: PieceRetenue): PieceRetenue => ({ ...p, reglements: p.reglements.filter((r) => r.date <= jusquau) });
  const { reste } = partsDuMois(aCeJour(tete), rattachees.filter((p) => p.date <= jusquau).map(aCeJour), jusquau);
  return [...reste].reduce((s, [taux, ht]) => s + (ht > 0n ? ht + auTaux(ht, taux) : 0n), 0n);
}

// ---------- les textes ----------
// Ce que le cahier interdit dans un texte : les accents, « ; », « * », « & », « -- », « /* », « &# », et les suites « 'OR » et
// « 'AND » (une apostrophe devient donc une espace). Une lettre d'un autre alphabet n'a pas d'écriture ici : un nom tout en
// arabe devient vide, et l'écran demande son nom en lettres latines.
export function texteTej(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/æ/g, 'ae').replace(/Æ/g, 'AE').replace(/&/g, ' et ')
    .replace(/[^A-Za-z0-9 .,()/:+_@-]/g, ' ').replace(/-{2,}/g, '-').replace(/\s+/g, ' ').trim();
}
// Les sept chiffres et la lettre-clé d'un matricule, quelle que soit la façon de l'écrire ; vide s'il n'en a pas la forme.
export function matriculeTej(s: string): string {
  const entier = matriculeCanonique(s);
  return entier ? entier.slice(0, 8) : matriculeSansSuite(s) ? s.toUpperCase().replace(/[^0-9A-Z]/g, '') : '';
}
// Société (PM) ou personne physique (PP) : la lettre de catégorie du matricule le dit (1234567A/A/M/000). P : une profession
// libérale ; C : un commerçant à son nom ; tout le reste, une personne morale. `null` : il n'est pas écrit en entier. À VÉRIFIER.
export function personneDuMatricule(s: string): Personne | null {
  const entier = matriculeCanonique(s);
  return entier ? (/^[PC]$/.test(entier.slice(11, 12)) ? 'PP' : 'PM') : null;
}
const JOUR = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const jourTej = (iso: string) => iso.replace(JOUR, '$3/$2/$1');
const COURRIEL = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const chiffres = (s: string) => s.replace(/\D/g, '');

function manquesDuBeneficiaire(b: Beneficiaire): Manque[] {
  const m: Manque[] = [];
  if (!/[A-Za-z]/.test(texteTej(b.nom))) m.push('nom');
  if (!b.matricule.trim() && !b.cin.trim()) m.push('identite');
  else if (b.matricule.trim()) {
    if (!matriculeTej(b.matricule)) m.push('matricule');
    else if (!b.personne) m.push('personne');
  } else {
    if (chiffres(b.cin).length !== 8) m.push('cin');
    if (!JOUR.test(b.naissance)) m.push('naissance');
  }
  if (!/[A-Za-z]/.test(texteTej(b.adresse))) m.push('adresse');
  if (!COURRIEL.test(b.courriel.trim()) || b.courriel.includes('--')) m.push('courriel');
  if (chiffres(b.telephone).length < 8) m.push('telephone');
  return m;
}

// Les taux de TVA que le cahier énumère.
const TAUX_TVA = [0n, 70_000n, 130_000n, 190_000n];

// Tout ce que le mois a retenu (`mois` : « 2026-11 » ; « 2026 » donne l'année entière). `familles` : une par facture et par
// pièce libre, jamais deux fois la même pièce ; les acomptes et les avoirs rattachés y ont aussi leurs propres règlements.
export function moisTej(mois: string, familles: FamilleRetenue[], natures: NatureRetenue[]): MoisTej {
  const certificats: Certificat[] = [], manques: MoisTej['manques'] = [], hors: MoisTej['hors'] = [], ecartsDeTaux: MoisTej['ecartsDeTaux'] = [];
  for (const { tete, rattachees, beneficiaire } of familles) {
    for (const piece of [tete, ...rattachees]) {
      const siennes = piece === tete && tete.nature !== 'avoir' && tete.nature !== 'acompte' ? rattachees : [];
      const { parts, regularisations } = partsDuMois(piece, siennes, mois);
      const enBase = (v: bigint) => versLaBase(v, piece.devise, piece.cours, TND);
      const sens = piece.nature === 'avoir' ? -1n : 1n;
      for (const r of regularisations) hors.push({ cle: r.cle, piece: piece.cle, date: r.date, motif: 'regularisation', retenue: enBase(r.retenue) });
      for (const p of parts) {
        const retenue = sens * enBase(p.retenue), date = p.reglement.date;
        if (retenue === 0n) continue;
        const motif: MotifHors | null = retenue < 0n ? 'remboursement' : !beneficiaire.resident ? 'etranger' : piece.devise.code !== TND.code ? 'devise' : null;
        if (motif) { hors.push({ cle: p.reglement.cle, piece: piece.cle, date, motif, retenue }); continue; }
        // Un acompte se paie pour la même chose que sa facture : sa nature est la sienne.
        const objet = piece.objet ?? tete.objet, nature = natures.find((n) => n.code === objet) ?? null;
        const ecrivable = piece.tauxRetenue % 100n === 0n && [...p.ht].every(([taux, ht]) => ht === 0n || TAUX_TVA.includes(taux));
        const operations = ecrivable ? lignesDuCertificat(p.ht, retenue, piece.tauxRetenue) : null;
        if (!operations) { hors.push({ cle: p.reglement.cle, piece: piece.cle, date, motif: 'calcul', retenue }); continue; }
        const quoi = manquesDuBeneficiaire(beneficiaire);
        if (!nature) quoi.unshift('nature');
        for (const q of quoi) manques.push({ reglement: p.reglement.cle, piece: piece.cle, beneficiaire: beneficiaire.cle, quoi: q });
        if (nature && nature.taux !== piece.tauxRetenue) ecartsDeTaux.push({ reglement: p.reglement.cle, piece: piece.cle, objet: nature.code, attendu: nature.taux, opere: piece.tauxRetenue });
        const somme = (f: (l: OperationTej) => bigint) => operations.reduce((s, l) => s + f(l), 0n), ttc = somme((l) => l.ttc);
        certificats.push({
          reglement: p.reglement.cle, piece: piece.cle, numero: piece.numero, date, reference: `SF-${p.reglement.cle.replace(/[^A-Za-z0-9-]/g, '')}`, annee: piece.date.slice(0, 4),
          objet, tej: nature?.tej ?? null, tauxRetenue: piece.tauxRetenue, beneficiaire,
          operations, ht: somme((l) => l.ht), tva: somme((l) => l.tva), ttc, retenue, net: ttc - retenue,
        });
      }
    }
  }
  certificats.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.reference < b.reference ? -1 : 1));
  const somme = (f: (c: Certificat) => bigint) => certificats.reduce((s, c) => s + f(c), 0n);
  const total = { ht: somme((c) => c.ht), tva: somme((c) => c.tva), ttc: somme((c) => c.ttc), retenue: somme((c) => c.retenue), net: somme((c) => c.net) };
  return { certificats, manques, hors, ecartsDeTaux, total, retenueDuMois: total.retenue + hors.reduce((s, h) => s + h.retenue, 0n) };
}

// Le dernier jour pour déposer : la fin du mois qui suit le paiement (arrêté du 10/05/2024).
export function limiteTej(mois: string): string {
  const a = Number(mois.slice(0, 4)), m = Number(mois.slice(5, 7));
  return new Date(Date.UTC(a, m + 1, 0)).toISOString().slice(0, 10);
}

// ---------- le fichier ----------
type Noeud = [nom: string, contenu: string | Noeud[], attributs?: Record<string, string>];
const echapper = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function ecrire([nom, contenu, attributs = {}]: Noeud, retrait = 0): string {
  const marge = '  '.repeat(retrait), a = Object.entries(attributs).map(([k, v]) => ` ${k}="${echapper(v)}"`).join('');
  return typeof contenu === 'string' ? `${marge}<${nom}${a}>${echapper(contenu)}</${nom}>`
    : `${marge}<${nom}${a}>\n${contenu.map((n) => ecrire(n, retrait + 1)).join('\n')}\n${marge}</${nom}>`;
}
// 3 % s'écrit 3, 1,5 % s'écrit 1.5 : au plus deux décimales.
function pourCent(taux: bigint): string {
  const n = taux / 100n, reste = (n % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return `${n / 100n}${reste ? `.${reste}` : ''}`;
}
const contribuable = (matricule: string, personne: Personne): Noeud[] => [['TypeIdentifiant', '1'], ['Identifiant', matriculeTej(matricule)], ['CategorieContribuable', personne]];

function noeudCertificat(c: Certificat): Noeud {
  const b = c.beneficiaire;
  if (!c.tej || !c.operations.length || manquesDuBeneficiaire(b).length) throw new Error(`le certificat ${c.reference} est incomplet`);
  const identite: Noeud = b.matricule.trim() ? ['MatriculeFiscal', contribuable(b.matricule, b.personne as Personne)]
    : ['CIN', [['TypeIdentifiant', '2'], ['Identifiant', chiffres(b.cin)], ['DateNaissance', jourTej(b.naissance)], ['CategorieContribuable', 'PP']]];
  const m = (v: bigint) => abs(v).toString();
  return ['Certificat', [
    ['Beneficiaire', [
      ['IdTaxpayer', [identite]], ['Resident', '1'], ['NometprenonOuRaisonsociale', texteTej(b.nom)], ['Adresse', texteTej(b.adresse)],
      ['InfosContact', [['AdresseMail', b.courriel.trim()], ['NumTel', texteTej(b.telephone)]]],
    ]],
    ['DatePayement', jourTej(c.date)], ['Ref_certif_chez_declarant', c.reference],
    // Un résident : ni convention de non double imposition, ni impôt pris en charge.
    ['ListeOperations', c.operations.map((o): Noeud => ['Operation', [
      ['AnneeFacturation', c.annee], ['CNPC', '0'], ['P_Charge', '0'], ['MontantHT', m(o.ht)], ['TauxRS', pourCent(c.tauxRetenue)], ['TauxTVA', pourCent(o.tauxTva)],
      ['MontantTVA', m(o.tva)], ['MontantTTC', m(o.ttc)], ['MontantRS', m(o.retenue)], ['MontantNetServi', m(o.net)],
    ], { IdTypeOperation: c.tej as string }])],
    ['TotalPayement', [['TotalMontantHT', m(c.ht)], ['TotalMontantTVA', m(c.tva)], ['TotalMontantTTC', m(c.ttc)], ['TotalMontantRS', m(c.retenue)], ['TotalMontantNetServi', m(c.net)]]],
  ]];
}

export const manquesDuDeclarant = (d: Declarant): ('matricule' | 'personne')[] => [
  ...(!matriculeTej(d.matricule) ? ['matricule' as const] : d.personne ? [] : ['personne' as const]),
];

// Le fichier d'un mois. `acte` 0 : le premier dépôt ; 1 : un rectificatif, le seul qui puisse modifier ou annuler. Le nom se
// garde tel quel jusqu'au dépôt : TEJ le relit.
export function fichierTej(o: { declarant: Declarant; mois: string; acte: 0 | 1; ajouter?: Certificat[]; modifier?: Certificat[]; annuler?: string[] }): { nom: string; xml: string } {
  const { declarant: d, mois, acte, ajouter = [], modifier = [], annuler = [] } = o;
  if (manquesDuDeclarant(d).length) throw new Error('le déclarant est incomplet');
  if (acte === 0 && (modifier.length || annuler.length)) throw new Error('un premier dépôt ne modifie ni n\'annule rien');
  if (!ajouter.length && !modifier.length && !annuler.length) throw new Error('un fichier sans certificat ne se dépose pas');
  const matricule = matriculeTej(d.matricule);
  const liste = (nom: string, noeuds: Noeud[]): Noeud[] => (noeuds.length ? [[nom, noeuds]] : []);
  const racine: Noeud = ['DeclarationsRS', [
    ['Declarant', contribuable(matricule, d.personne as Personne)],
    ['ReferenceDeclaration', [['ActeDepot', String(acte)], ['AnneeDepot', mois.slice(0, 4)], ['MoisDepot', mois.slice(5, 7)]]],
    ...liste('AjouterCertificats', ajouter.map(noeudCertificat)),
    ...liste('ModifierCertificats', modifier.map(noeudCertificat)),
    ...liste('AnnulerCertificats', annuler.map((r): Noeud => ['Certificat', [['Ref_certif_chez_declarant', r]]])),
  ], { VersionSchema: '1.0' }];
  return { nom: `${matricule}-${mois}-${acte}.xml`, xml: `<?xml version="1.0" encoding="UTF-8"?>\n${ecrire(racine)}\n` };
}

// ---------- ce qui a changé depuis le dépôt ----------
// Ce qu'un fichier a dit d'un certificat, tout en textes : on le garde avec le fichier préparé. Le numéro de la facture et le nom
// de sa nature n'y partent pas ; ils disent, plus tard, de quoi il parlait.
export type OperationFigee = { tauxTva: string; ht: string; tva: string; ttc: string; retenue: string; net: string };
export type CertificatFige = {
  reference: string; numero: string | null; objet: string | null; date: string; annee: string; tej: string | null; taux: string;
  nom: string; adresse: string; courriel: string; telephone: string; personne: string; matricule: string; cin: string; naissance: string;
  operations: OperationFigee[]; ttc: string; retenue: string; net: string;
};
export type ContenuTej = { ajouter: CertificatFige[]; modifier: CertificatFige[]; annuler: string[] };

export function figerCertificat(c: Certificat): CertificatFige {
  const b = c.beneficiaire, societe = !!b.matricule.trim();
  return {
    reference: c.reference, numero: c.numero, objet: c.objet, date: c.date, annee: c.annee, tej: c.tej, taux: pourCent(c.tauxRetenue),
    nom: texteTej(b.nom), adresse: texteTej(b.adresse), courriel: b.courriel.trim(), telephone: texteTej(b.telephone),
    personne: societe ? b.personne ?? '' : 'PP', matricule: societe ? matriculeTej(b.matricule) : '', cin: societe ? '' : chiffres(b.cin), naissance: societe ? '' : b.naissance,
    operations: c.operations.map((o) => ({ tauxTva: pourCent(o.tauxTva), ht: `${o.ht}`, tva: `${o.tva}`, ttc: `${o.ttc}`, retenue: `${o.retenue}`, net: `${o.net}` })),
    ttc: `${c.ttc}`, retenue: `${c.retenue}`, net: `${c.net}`,
  };
}
// Deux certificats disent la même chose au fichier : ses champs, dans un ordre à nous (la base rend un objet dans le sien).
const dire = (c: CertificatFige) => JSON.stringify([c.date, c.annee, c.tej, c.taux, c.nom, c.adresse, c.courriel, c.telephone, c.personne, c.matricule, c.cin, c.naissance,
  c.operations.map((o) => [o.tauxTva, o.ht, o.tva, o.ttc, o.retenue, o.net])]);

// Ce que TEJ connaît du mois : les fichiers déposés, du premier au dernier rectificatif.
export function certificatsDeposes(fichiers: ContenuTej[]): Map<string, CertificatFige> {
  const connus = new Map<string, CertificatFige>();
  for (const f of fichiers) {
    for (const r of f.annuler) connus.delete(r);
    for (const c of [...f.ajouter, ...f.modifier]) connus.set(c.reference, c);
  }
  return connus;
}
// Ce qu'un rectificatif doit dire : les certificats nouveaux, ceux qui ont changé, ceux qui n'ont plus lieu d'être.
export function changementsTej(connus: Map<string, CertificatFige>, certificats: Certificat[]): { ajouter: Certificat[]; modifier: Certificat[]; annuler: CertificatFige[] } {
  const actuels = new Set(certificats.map((c) => c.reference));
  return {
    ajouter: certificats.filter((c) => !connus.has(c.reference)),
    modifier: certificats.filter((c) => { const d = connus.get(c.reference); return !!d && dire(d) !== dire(figerCertificat(c)); }),
    annuler: [...connus.values()].filter((c) => !actuels.has(c.reference)),
  };
}
