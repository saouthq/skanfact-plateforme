// La déclaration annuelle de l'employeur : ce qu'on a versé et retenu dans l'année, aux salariés (annexe I) et aux fournisseurs
// (annexes II et V), son tableau récapitulatif, et les fichiers que l'administration lit (docs/paie.md, « La déclaration annuelle
// de l'employeur »).
//
// Source lue le 24/12/2026 : le cahier des charges « Années 2025 » (EMPCCA_25V3, jibaya.tn). Les positions imprimées pour
// l'en-tête du récapitulatif s'y chevauchent : on suit les LONGUEURS du même tableau, que confirme l'outil de contrôle publié
// pour 2024. Celui de 2026 n'est pas paru. À VÉRIFIER au premier dépôt réel.
//
// Quatre règles :
//   1. Les retenues des fournisseurs sont celles des certificats TEJ (moteur/tej.ts), jamais refaites ici : l'année est la
//      somme de ses douze mois, au millime.
//   2. Un honoraire, une commission, un courtage, un travail occasionnel passé en charge et pas encore payé au 31 décembre se
//      déclare aussi : son montant, une retenue et un net à zéro. Il ne compte pas au récapitulatif (rien n'a été retenu).
//   3. Rien ne se tait : ce qui n'a pas de colonne (`aClasser`) ou n'entre pas dans ces annexes (`hors`) sort avec son montant.
//      Lignes + à classer + hors = la retenue de l'année au livre.
//   4. Un format par année. Les chiffres se lisent toujours ; un fichier ne s'écrit que dans le cahier de SON année.
//
// À VÉRIFIER avec un comptable : le montant brut est pris toutes taxes et hors timbre (c'est l'assiette de la retenue) ; le revenu
// imposable d'un salarié, après la CNSS et avant les abattements ; la durée, en jours du calendrier.
//
// Pur : il ne lit ni la base ni les règles. Montants en millimes.

import { cleDuMatricule, matriculeCanonique } from '../commun/matricule.ts';
import { imputationAchat } from './achats.ts';
import { TND } from './argent.ts';
import { dansLaDeviseDe, versLaBase } from './ecritures.ts';
import { moisTej, resteAPayer, texteTej, type Beneficiaire, type FamilleRetenue, type MotifHors, type NatureRetenue, type Personne } from './tej.ts';

// ---------- le cahier de chaque année ----------
// Où va une nature de retenue : son annexe, le type de montant (A212, annexe II), et, pour une société (PM) ou une personne
// physique (PP), sa colonne et sa ligne du récapitulatif. Une case absente : le cahier ne la prévoit pas pour cette personne.
// `due` : se déclare aussi quand elle est passée en charge sans être payée.
type Case = readonly [colonne: number, ligne: string];
type Place = { annexe: 2 | 5; type: number; due?: true; PM?: Case; PP?: Case };
export type Cahier = { annee: string; lignes: readonly (readonly [code: string, taux: string])[]; places: Readonly<Record<string, Place>> };

const CAHIER_2025: Cahier = {
  annee: '2025',
  // Les lignes du récapitulatif, dans leur ordre, et le taux imprimé en face (999V99 : 2,5 % s'écrit 00250).
  lignes: ([
    '010 00000', '170 02000', '300 -', '021 01000', '022 01000', '023 01500', '024 01500', '027 01000', '030 00300', '400 00500', '040 00500', '260 01000',
    '060 02000', '071 02000', '072 02000', '073 02000', '074 02000', '241 01000', '242 01000', '091 02000', '092 02000', '093 02000', '094 02000', '100 01500',
    '110 01000', '121 00250', '122 00250', '123 01500', '132 00100', '133 00050', '134 00050', '135 00150', '140 02500', '150 10000', '160 00000', '270 02500',
    '271 01500', '200 00100', '500 00500', '191 01000', '192 02000', '051 01500', '052 01500', '220 02500', '250 00150', '251 00100', '280 02500', '290 00300', '600 00300',
  ] as const).map((l) => l.split(' ') as [string, string]),
  places: {
    honoraires: { annexe: 2, type: 1, due: true, PM: [214, '030'], PP: [214, '030'] },
    'honoraires-forfait': { annexe: 2, type: 1, due: true, PP: [213, '027'] },
    commission: { annexe: 2, type: 2, due: true, PM: [213, '022'], PP: [213, '021'] },
    courtage: { annexe: 2, type: 3, due: true, PM: [213, '022'], PP: [213, '021'] },
    loyer: { annexe: 2, type: 4, PM: [213, '022'], PP: [213, '021'] },
    'non-commercial': { annexe: 2, type: 5, PM: [213, '022'], PP: [213, '021'] },
    'travail-occasionnel': { annexe: 2, type: 0, due: true, PP: [216, '100'] },
    'loyer-hotel': { annexe: 2, type: 0, PM: [218, '040'], PP: [218, '040'] },
    artiste: { annexe: 2, type: 0, PM: [219, '400'], PP: [219, '400'] },
    achat: { annexe: 5, type: 0, PM: [515, '135'], PP: [515, '135'] },
    'achat-is15': { annexe: 5, type: 0, PM: [513, '132'] },
    'achat-is10': { annexe: 5, type: 0, PM: [512, '133'], PP: [514, '134'] },
  },
};
const CAHIERS = [CAHIER_2025];
// Le cahier d'une année ; `null` : il n'est pas paru, ou pas encore relu ici. Aucun fichier ne s'écrit sans lui.
export const cahierDe = (annee: string): Cahier | null => CAHIERS.find((c) => c.annee === annee) ?? null;
// Celui qui range les chiffres d'une année sans cahier : le dernier paru, sinon le premier.
const cahierLePlusProche = (annee: string): Cahier => CAHIERS.filter((c) => c.annee <= annee).at(-1) ?? CAHIER_2025;
// Les natures qui se déclarent même impayées.
export const naturesDues = (annee: string): string[] => Object.entries(cahierLePlusProche(annee).places).filter(([, p]) => p.due).map(([code]) => code);
// Le dernier jour pour déposer : le 30 avril qui suit (code de l'IRPP et de l'IS, art. 55). À VÉRIFIER.
export const limiteEmployeur = (annee: string): string => `${Number(annee) + 1}-04-30`;

// ---------- les salariés (annexe I) ----------
export const SITUATIONS = ['celibataire', 'marie', 'divorce', 'veuf'] as const;   // 1 à 4 au cahier, dans cet ordre
export type Situation = (typeof SITUATIONS)[number];
export type BulletinDeLAnnee = { mois: number; enfants: number; imposable: bigint; irpp: bigint; css: bigint };   // imposable : après la CNSS
export type SalarieDeLAnnee = {
  cle: string; nom: string; emploi: string; adresse: string; piece: string; sejour: boolean; situation: Situation | null;
  entree: string | null; sortie: string | null; bulletins: BulletinDeLAnnee[];
};
export type ManqueSalarie = 'nom' | 'piece' | 'situation' | 'emploi' | 'adresse' | 'montant';   // `montant` : une somme négative, que le cahier n'écrit pas
export type LigneSalarie = {
  cle: string; nom: string; emploi: string; adresse: string; piece: string; sejour: boolean; situation: Situation | null; enfants: number;
  du: string; au: string; jours: number; mois: number;
  imposable: bigint; avantages: bigint; brut: bigint; reinvesti: bigint; irpp: bigint; css: bigint; net: bigint;
  manques: ManqueSalarie[];          // un seul retient le fichier
  vides: ('emploi' | 'adresse')[];   // partirait en blanc : le cahier le demande, le contrôle ne l'exige pas
  sansBulletin: number[];            // les mois de sa période sans bulletin
};
const JOUR = 86_400_000;
const finDuMois = (annee: string, mois: number) => new Date(Date.UTC(Number(annee), mois, 0)).toISOString().slice(0, 10);
const chiffres = (s: string) => s.replace(/\D/g, '');
const lisible = (s: string) => /[A-Za-z]/.test(texteTej(s));
// Huit chiffres pour une carte d'identité ; une carte de séjour en a jusqu'à huit, complétés par des zéros.
const pieceEcrite = (s: Pick<SalarieDeLAnnee, 'piece' | 'sejour'>) => { const n = chiffres(s.piece); return n.length === 8 || (s.sejour && n.length > 0 && n.length < 8) ? n.padStart(8, '0') : ''; };

function ligneSalarie(s: SalarieDeLAnnee, annee: string, jusquau: string): LigneSalarie {
  const bulletins = [...s.bulletins].sort((a, b) => a.mois - b.mois), premier = bulletins[0]?.mois ?? 1, dernier = bulletins.at(-1)?.mois ?? 12;
  const debut = `${annee}-01-01`, fin = `${annee}-12-31`;
  const au = s.sortie && s.sortie <= fin ? (s.sortie >= debut ? s.sortie : finDuMois(annee, dernier)) : fin;
  const entre = s.entree && s.entree <= au ? s.entree : `${annee}-${String(premier).padStart(2, '0')}-01`;
  const du = entre > debut ? entre : debut;
  const somme = (f: (b: BulletinDeLAnnee) => bigint) => bulletins.reduce((t, b) => t + f(b), 0n);
  const imposable = somme((b) => b.imposable), irpp = somme((b) => b.irpp), css = somme((b) => b.css);
  const net = imposable - irpp - css, manques: ManqueSalarie[] = [], vides: LigneSalarie['vides'] = [];
  if (!lisible(s.nom)) manques.push('nom');
  if (!pieceEcrite(s)) manques.push('piece');
  if (!s.situation) manques.push('situation');
  if ([imposable, irpp, css, net].some((v) => v < 0n)) manques.push('montant');
  for (const [champ, valeur] of [['emploi', s.emploi], ['adresse', s.adresse]] as const) if (!lisible(valeur)) (s.sejour ? manques : vides).push(champ);
  const sansBulletin: number[] = [];
  for (let m = Number(du.slice(5, 7)); m <= Number(au.slice(5, 7)); m++) if (finDuMois(annee, m) <= jusquau && !bulletins.some((b) => b.mois === m)) sansBulletin.push(m);
  return {
    cle: s.cle, nom: s.nom, emploi: s.emploi, adresse: s.adresse, piece: s.piece, sejour: s.sejour, situation: s.situation, enfants: bulletins.at(-1)?.enfants ?? 0,
    du, au, jours: (Date.parse(`${au}T00:00:00Z`) - Date.parse(`${du}T00:00:00Z`)) / JOUR + 1, mois: bulletins.length,
    // Un avantage en nature payé par un bulletin est déjà dans son imposable ; SkanFact n'en tient pas de valeur à part.
    imposable, avantages: 0n, brut: imposable, reinvesti: 0n, irpp, css, net, manques, vides, sansBulletin,
  };
}

// ---------- les fournisseurs (annexes II et V) ----------
export type ManqueBeneficiaire = 'nom' | 'identite' | 'matricule' | 'cle' | 'cin' | 'adresse';   // `cle` : sa lettre n'est pas celle de ses chiffres
export type LigneBeneficiaire = {
  annexe: 2 | 5; type: number; sansRetenue: boolean; beneficiaire: Beneficiaire; activite: string;
  colonnes: Map<number, bigint>; brut: bigint; retenue: bigint; net: bigint; pieces: string[]; manques: ManqueBeneficiaire[];
};
// `nature` : pas encore dite, ou sans place au cahier ; `personne` : pas prévue pour elle (des honoraires au forfait à une société).
export type AClasser = { piece: string; beneficiaire: string; objet: string | null; motif: 'nature' | 'personne'; brut: bigint; retenue: bigint };
export type HorsEmployeur = { piece: string; date: string; motif: MotifHors; retenue: bigint };
export type LigneRecap = { ligne: string; assiette: bigint; retenue: bigint };
export type EtatEmployeur = {
  annee: string; salaries: LigneSalarie[]; beneficiaires: LigneBeneficiaire[]; aClasser: AClasser[]; hors: HorsEmployeur[];
  recapitulatif: LigneRecap[];   // les lignes du formulaire qui portent un montant, dans leur ordre
  total: bigint;                 // tout ce qu'elles retiennent
  retenueFournisseurs: bigint;   // lignes + à classer + hors : ce que le livre porte dans l'année
};
const plus = (m: Map<string, LigneRecap>, ligne: string, assiette: bigint, retenue: bigint) => {
  const l = m.get(ligne) ?? { ligne, assiette: 0n, retenue: 0n };
  m.set(ligne, { ligne, assiette: l.assiette + assiette, retenue: l.retenue + retenue });
};

// Le matricule tel que le cahier l'écrit pour un bénéficiaire : 7 chiffres, clé, code TVA, catégorie, 000 (13 caractères).
const matriculeComplet = (s: string) => { const m = matriculeCanonique(s); return m && m.slice(11, 12) !== 'E' ? `${m.replace(/\//g, '').slice(0, 10)}000` : ''; };
const cleJuste = (s: string) => { const m = matriculeCanonique(s); return !!m && m.charAt(7) === cleDuMatricule(m); };
export function identiteDe(b: Pick<Beneficiaire, 'matricule' | 'cin'>): { type: 1 | 2; numero: string } | null {
  if (b.matricule.trim()) { const m = matriculeComplet(b.matricule); return m ? { type: 1, numero: m } : null; }
  const cin = chiffres(b.cin);
  return cin.length === 8 ? { type: 2, numero: cin } : null;
}
function manquesDe(b: Beneficiaire): ManqueBeneficiaire[] {
  const m: ManqueBeneficiaire[] = [], par = b.matricule.trim();
  if (!lisible(b.nom)) m.push('nom');
  if (!par && !b.cin.trim()) m.push('identite');
  else if (!identiteDe(b)) m.push(par ? 'matricule' : 'cin');
  else if (par && !cleJuste(par)) m.push('cle');
  // Connu par sa seule carte d'identité, il se dit en entier : le contrôle officiel refuse la ligne sinon.
  if (!par && b.cin.trim() && !lisible(b.adresse)) m.push('adresse');
  return m;
}

// Une charge passée dans l'année et que personne n'a retenue : jamais payée, ou payée sans retenue. Ce qu'elle vaut encore au
// 31 décembre, et ce qu'on en a versé.
function chargeSansRetenue(f: FamilleRetenue, annee: string): { brut: bigint; net: bigint } | null {
  const { tete, rattachees } = f, fin = `${annee}-12-31`;
  if (tete.nature === 'avoir' || tete.nature === 'acompte' || !tete.date.startsWith(annee)) return null;
  if (tete.totaux.retenue !== 0n) { const brut = resteAPayer(f, fin); return brut > 0n ? { brut, net: 0n } : null; }
  const ttc = (p: FamilleRetenue['tete']) => [...p.totaux.tvaParTaux.values()].reduce((s, x) => s + x.base + x.tva, 0n);
  const enTete = (v: bigint, p: FamilleRetenue['tete']) => dansLaDeviseDe(v, p, tete, TND);
  const liees = rattachees.filter((p) => p.date <= fin);
  const brut = ttc(tete) - liees.filter((p) => p.nature === 'avoir').reduce((s, p) => s + enTete(ttc(p), p), 0n);
  if (brut <= 0n) return null;
  const couvert = liees.reduce((s, p) => s + enTete(imputationAchat(p.totaux, p.nature, p.reglements.filter((r) => r.date <= fin)).net, p), 0n);
  const reste = tete.totaux.netAPayer - couvert - tete.reglements.filter((r) => r.date <= fin).reduce((s, r) => s + r.montant, 0n);
  return { brut, net: reste <= 0n ? brut : reste >= brut ? 0n : brut - reste };
}

// L'année entière. `jusquau` : le jour où on la lit (un mois à venir n'a pas de bulletin manquant). `natures` : la règle
// `retenue.natures` ; elles nomment l'activité d'un bénéficiaire.
export function etatEmployeur(annee: string, d: { salaries: SalarieDeLAnnee[]; familles: FamilleRetenue[]; natures: (NatureRetenue & { libelle: string })[]; jusquau: string }): EtatEmployeur {
  const { places, lignes } = cahierLePlusProche(annee), recap = new Map<string, LigneRecap>();
  const parNom = (a: { nom: string; cle: string }, b: { nom: string; cle: string }) => a.nom.localeCompare(b.nom, 'fr') || Number(a.cle > b.cle) - Number(a.cle < b.cle);
  const salaries = d.salaries.filter((s) => s.bulletins.length).map((s) => ligneSalarie(s, annee, d.jusquau)).sort(parNom);
  if (salaries.length) {
    plus(recap, '010', salaries.reduce((t, s) => t + s.brut, 0n), salaries.reduce((t, s) => t + s.irpp, 0n));
    plus(recap, '300', 0n, salaries.reduce((t, s) => t + s.css, 0n));
  }

  const annuel = moisTej(annee, d.familles, d.natures);
  const parLigne = new Map<string, LigneBeneficiaire>(), aClasser: AClasser[] = [];
  const poser = (piece: string, b: Beneficiaire, objet: string | null, m: { brut: bigint; retenue: bigint; net: bigint }, sansRetenue: boolean) => {
    const place = objet === null ? undefined : places[objet];
    // Une carte d'identité : une personne. Un matricule écrit à moitié ne le dit pas encore : la ligne se montre, avec ce qui manque.
    const personne: Personne = b.personne ?? (b.matricule.trim() ? 'PM' : 'PP'), ou = place?.[personne] ?? (b.personne ? undefined : place?.[personne === 'PM' ? 'PP' : 'PM']);
    if (!place || !ou) { aClasser.push({ piece, beneficiaire: b.cle, objet, motif: place ? 'personne' : 'nature', brut: m.brut, retenue: m.retenue }); return; }
    const type = sansRetenue ? 0 : place.type, id = identiteDe(b), cle = [place.annexe, type, sansRetenue, id ? `${id.type}${id.numero}` : b.cle].join('|');
    const l = parLigne.get(cle) ?? {
      annexe: place.annexe, type, sansRetenue, beneficiaire: b, activite: d.natures.find((n) => n.code === objet)?.libelle ?? '', colonnes: new Map<number, bigint>(),
      brut: 0n, retenue: 0n, net: 0n, pieces: [], manques: manquesDe(b),
    };
    l.colonnes.set(ou[0], (l.colonnes.get(ou[0]) ?? 0n) + m.brut);
    l.brut += m.brut; l.retenue += m.retenue; l.net += m.net;
    if (!l.pieces.includes(piece)) l.pieces.push(piece);
    parLigne.set(cle, l);
    if (!sansRetenue) plus(recap, ou[1], m.brut, m.retenue);
  };
  for (const c of annuel.certificats) poser(c.piece, c.beneficiaire, c.objet, { brut: c.ttc, retenue: c.retenue, net: c.net }, false);
  for (const f of d.familles) {
    const { tete, beneficiaire: b } = f;
    if (!b.resident || !tete.objet || !places[tete.objet]?.due) continue;
    const c = chargeSansRetenue(f, annee), enBase = (v: bigint) => versLaBase(v, tete.devise, tete.cours, TND);
    if (c) poser(tete.cle, b, tete.objet, { brut: enBase(c.brut), retenue: 0n, net: enBase(c.net) }, true);
  }
  const beneficiaires = [...parLigne.values()].sort((a, b) => a.annexe - b.annexe || parNom(a.beneficiaire, b.beneficiaire) || Number(a.sansRetenue) - Number(b.sansRetenue) || a.type - b.type);
  const recapitulatif = lignes.map(([code]) => recap.get(code)).filter((l) => l !== undefined);
  return {
    annee, salaries, beneficiaires, aClasser, hors: annuel.hors.map(({ piece, date, motif, retenue }) => ({ piece, date, motif, retenue })),
    recapitulatif, total: recapitulatif.reduce((s, l) => s + l.retenue, 0n), retenueFournisseurs: annuel.retenueDuMois,
  };
}

// ---------- les fichiers ----------
// Des lignes de longueur fixe : 38 caractères au récapitulatif, 399 aux annexes. Un texte se cale à gauche, complété par des
// espaces ; un nombre à droite, complété par des zéros ; un montant s'écrit en millimes, sans virgule et jamais négatif.
export type DeclarantEmployeur = { matricule: string; nom: string; activite: string; adresse: string; ville: string };
export type FichierEmployeur = { nom: string; contenu: string; lignes: number };
const texte = (s: string, n: number) => texteTej(s).slice(0, n).padEnd(n);
const vide = (n: number) => ' '.repeat(n);
function nombre(v: bigint | number, n: number): string {
  const s = v.toString();
  if (!/^\d+$/.test(s) || s.length > n) throw new Error(`« ${s} » ne tient pas en ${n} chiffres`);
  return s.padStart(n, '0');
}
const montants = (v: bigint[]) => v.map((x) => nombre(x, 15)).join('');
const jourCompact = (iso: string) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(0, 4)}`;
function enregistrement(longueur: number, ...morceaux: string[]): string {
  const ligne = morceaux.join('');
  if (ligne.length !== longueur) throw new Error(`un enregistrement de ${ligne.length} caractères au lieu de ${longueur}`);
  return ligne;
}

export function manquesDeLEmployeur(d: DeclarantEmployeur): ('matricule' | 'cle' | 'nom')[] {
  return [...(!matriculeComplet(d.matricule) ? ['matricule' as const] : cleJuste(d.matricule) ? [] : ['cle' as const]), ...(lisible(d.nom) ? [] : ['nom' as const])];
}
// « 12, rue de Marseille / 1000 Tunis » en quatre cases. Ce qui ne se reconnaît pas reste dans la rue ; sans code postal, des zéros.
// « Avenue du 20 Mars 1956 » porte une année : quatre chiffres après un nom de mois ne sont jamais un code postal.
const POSTAL = /(?<!(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)\s+)(?<!\S)(\d{4})(?:\s+(.*))?$/i;
export function adresseEnCases(adresse: string, ville = ''): { rue: string; numero: string; codePostal: string; ville: string } {
  const lignes = adresse.split(/\r?\n|,\s*(?=\d{4}\b)/).map((l) => l.trim()).filter(Boolean);
  const i = lignes.findLastIndex((l) => POSTAL.test(l)), postale = i > 0 || lignes.length === 1 ? lignes[i] ?? '' : '';
  const code = POSTAL.exec(postale);
  const rue = lignes.filter((l) => l !== postale || !code).join(' ') || (code ? postale.slice(0, code.index).trim() : '');
  const numero = /^(?:n\s*°?\s*)?(\d{1,4})\b[\s,]*(.*)$/i.exec(rue);
  return { rue: (numero ? numero[2] ?? '' : rue).trim(), numero: numero?.[1] ?? '', codePostal: code?.[1] ?? '', ville: (code?.[2] || ville).trim() };
}

const COLONNES_2 = [213, 214, 215, 216, 217, 218, 219, 220], COLONNES_5 = [512, 513, 514, 515, 516, 517];   // puis la retenue et le net servi
const typeDePiece = (l: LigneBeneficiaire) => { const id = identiteDe(l.beneficiaire); if (!id) throw new Error('un bénéficiaire sans identité'); return `${id.type}${id.numero.padEnd(13)}`; };
const somme = (listes: bigint[][]): bigint[] => (listes[0] ?? []).map((_, i) => listes.reduce((s, l) => s + (l[i] ?? 0n), 0n));

// Les fichiers d'un état complet : une annexe par famille de bénéficiaires, seulement celles qui portent une ligne, et le
// récapitulatif. Celui-ci ne s'écrit pas quand des retenues restent à déclarer à la main : il annoncerait un total faux.
export function fichiersEmployeur(etat: EtatEmployeur, d: DeclarantEmployeur): FichierEmployeur[] {
  const cahier = cahierDe(etat.annee);
  if (!cahier) throw new Error(`le cahier de ${etat.annee} n'est pas paru`);
  if (manquesDeLEmployeur(d).length || etat.aClasser.length || [...etat.salaries, ...etat.beneficiaires].some((l) => l.manques.length)) throw new Error('la déclaration est incomplète');
  const m = matriculeComplet(d.matricule), an = etat.annee.slice(2);
  // Le matricule du déclarant s'écrit sans son code TVA : 7 chiffres, clé, catégorie, 000 ; puis l'exercice.
  const qui = `${m.slice(0, 8)}${m.charAt(9)}000${etat.annee}`;
  const { rue, numero, codePostal, ville } = adresseEnCases(d.adresse, d.ville);
  const annexe = (n: 1 | 2 | 5, lignes: { debut: string; montants: bigint[]; fin: number }[], blancAuTotal: number): FichierEmployeur => {
    const fin = lignes[0]?.fin ?? 0;
    const contenu = [
      enregistrement(399, `E${n}`, qui, `An${n}`, '0', nombre(lignes.length, 6), texte(d.nom, 40), texte(d.activite, 40), texte(ville, 40), texte(rue, 72), nombre(Number(numero), 4), nombre(Number(codePostal), 4), vide(171)),
      ...lignes.map((l, i) => enregistrement(399, `L${n}`, qui, nombre(i + 1, 6), l.debut, montants(l.montants), vide(l.fin))),
      enregistrement(399, `T${n}`, qui, vide(blancAuTotal), montants(somme(lignes.map((l) => l.montants))), vide(fin)),
    ];
    return { nom: `ANXEMP_${n}_${an}_1`, contenu: contenu.map((l) => `${l}\r\n`).join(''), lignes: lignes.length };
  };
  const salaries = etat.salaries.map((s) => ({
    debut: [
      `${s.sejour ? 3 : 2}${pieceEcrite(s).padEnd(13)}`, texte(s.nom, 40), texte(s.emploi, 40), texte(s.adresse, 120), nombre(SITUATIONS.indexOf(s.situation as Situation) + 1, 1), nombre(s.enfants, 2),
      jourCompact(s.du), jourCompact(s.au), nombre(s.jours, 3),
    ].join(''),
    montants: [s.imposable, s.avantages, s.brut, s.reinvesti, s.irpp, 0n, s.css, s.net], fin: 19,
  }));
  const beneficiaires = (n: 2 | 5) => etat.beneficiaires.filter((l) => l.annexe === n).map((l) => ({
    debut: [typeDePiece(l), texte(l.beneficiaire.nom, 40), texte(l.activite, 40), texte(l.beneficiaire.adresse, 120), n === 2 ? nombre(l.type, 1) : ''].join(''),
    montants: [...(n === 2 ? COLONNES_2 : COLONNES_5).map((c) => l.colonnes.get(c) ?? 0n), l.retenue, l.net], fin: n === 2 ? 10 : 41,
  }));
  const annexes = ([[1, salaries, 242], [2, beneficiaires(2), 221], [5, beneficiaires(5), 220]] as const).filter(([, l]) => l.length);
  const fichiers = annexes.map(([n, lignes, blanc]) => annexe(n, lignes, blanc));
  if (etat.hors.length) return fichiers;
  const parCode = new Map(etat.recapitulatif.map((l) => [l.ligne, l]));
  const recapitulatif = [
    // 0 : l'annexe est déposée ; 1 : elle ne l'est pas.
    enregistrement(38, '000', qui, [1, 2, 3, 4, 5, 6, 7].map((n) => (annexes.some(([a]) => a === n) ? '0' : '1')).join(''), vide(12)),
    ...cahier.lignes.map(([code, taux]) => {
      const l = parCode.get(code) ?? { assiette: 0n, retenue: 0n };
      return enregistrement(38, code, taux === '-' ? vide(20) : `${nombre(l.assiette, 15)}${taux}`, nombre(l.retenue, 15));
    }),
    enregistrement(38, '999', vide(20), nombre(etat.total, 15)),
  ];
  return [{ nom: `DECEMP_${an}`, contenu: recapitulatif.map((l) => `${l}\r\n`).join(''), lignes: recapitulatif.length }, ...fichiers];
}
