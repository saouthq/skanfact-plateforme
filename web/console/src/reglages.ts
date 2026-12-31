// Ce que les réglages de la plateforme savent (docs/console.md C28 et § 1.390.520) : ce que le serveur en rend, et comment chaque prix, chaque contenu, chaque règle se dit.
// Pur : rien ne se dessine ici. La page « Offres et prix » et les fenêtres qui préparent un changement lisent les mêmes mots.
import { enDinars, montant } from './argent.ts';
import { dire, maj, phrase, selon, titre } from './langue.ts';
import { entier } from './nombres.ts';
import { jourCourt, jourDe } from './temps.ts';

const K = 'console.ecran.reglages';

export type Offre = 'essentiel' | 'complet';
export type Periodicite = 'annuel' | 'mensuel';
export type Case = { ht: string; depuis: string } | null;
// Un prix à venir ; préparé dans la console (0103), avec qui l'a préparé, quand et pourquoi.
export type AVenir = { periodicite: Periodicite; ht: string; aPartirDu: string; motif?: string | null; par?: string | null; le?: string | null };
export type LigneGrille = { offre: Offre; annuel: Case; mensuel: Case; aVenir: AVenir[]; abonnes: { annuel: number; mensuel: number } };
// Ce qui s'ajoute à l'offre (14c) : ses prix datés, et pour un module, les abonnés d'aujourd'hui qui l'ont acheté.
export type Ajout = 'caisse' | 'etablissement' | 'salarie' | 'module_paie' | 'module_compta';
export type LigneAjout = { option: Ajout; annuel: Case; mensuel: Case; aVenir: AVenir[]; achetes: number | null };
// Ce qui a un prix : les offres et ce qui s'ajoute ; le préavis d'un nouveau prix (0103).
export type QuoiPrix = Offre | Ajout;
export const OFFRES_PRIX: readonly Offre[] = ['essentiel', 'complet'];
export const AJOUTS_PRIX: readonly Ajout[] = ['caisse', 'etablissement', 'salarie', 'module_paie', 'module_compta'];
export type Preavis = { jours: number; aPartirDu: string; motif: string; par: string | null; le: string };
export type Relecture = { reluePar: string; avis: 'juste' | 'a_corriger'; dit: string | null; motif: string; par: string; le: string };
export type Regle = {
  id: string; code: string; debut: string; fin: string | null; source: string; poseeLe: string; relectures: Relecture[];
  enVigueur: boolean; valeurLue: { connue: boolean; texte: string }; aRelire: boolean;
};
export type Message = {
  id: string; sorte: 'nouveaute' | 'maintenance'; texte: string; du: string; au: string; motif: string; par: string; le: string;
  enCours: boolean; retireLe: string | null; retirePar: string | null; retireMotif: string | null; remplace: boolean;
  // Son public (vide : tous) et sa diffusion : combien d'entreprises l'ont vu, et caché (0139, C63) ; null : pas mesuré.
  cible: Public[]; vus: number | null; caches: number | null;
};
// Les publics d'un message (0139, C63), dans l'ordre où la fenêtre les propose, et ce que chacun atteint aujourd'hui.
export const PUBLICS = ['essai', 'essentiel', 'complet', 'en_retard', 'lecture_seule'] as const;
export type Public = typeof PUBLICS[number];
export type Portee = Record<Public | 'tous', number>;
// Pour qui, en mots : « tous les clients », ou le public posé.
export const pourQui = (cible: readonly Public[]) => (cible.length ? cible.map((c) => dire(`${K}.m.public.${c}`)).join(dire(`${K}.m.public.et`)) : dire(`${K}.m.public.tous`));

export type Donnees = {
  aujourdhui: string; role: 'direction' | 'support' | 'technique'; titulaire: boolean;
  grille: LigneGrille[]; ajouts: LigneAjout[]; preavis: Preavis | null; essai: { jours: number | null; enCours: number };
  echeance: { relances: number[]; grace: number | null; enGrace: number }; regles: Record<CodeRegle, RegleAbonnement | null>;
  contenu: Contenus; remises: Remises; cabinets: ReglesCabinet;
  registre: Regle[]; message: Message | null; passes: Message[]; portee: Portee; formats: Format[];
  factures: NosFactures;
  nouveautes: EtatNouveaute[];
};
// Les nouveautés qu'on allume (0120, C43) : celles que la version en service porte, et pour qui chacune est allumée.
export type Allumee = { entreprise: string; numero: string | null; nom: string; le: string; par: string; motif: string };
export type EtatNouveaute = { code: string; nom: string; quoi: string; ouverte: { le: string; par: string; motif: string } | null; allumees: Allumee[] };
// Nos factures (docs/abonnement.md B1) : l'entreprise de la plateforme où elles naissent, et celles que je pourrais désigner.
// `sansRib` (0240, CONS3-1) : sa fiche n'a pas de RIB — une facture qui part seule ne part pas sans lui.
// `role`, `proprietaire` (0312) : ce que j'y suis, et à qui elle est (un administrateur la désigne aussi).
export type Possible = { entreprise: string; raisonSociale: string; matricule: string | null; sansRib?: boolean; role?: 'proprietaire' | 'administrateur'; proprietaire?: string | null };
// `enAttente` (0241, CONS3-4) : ce que le facturier ferait partir dans la minute si une entreprise SkanFact était désignée.
export type EnAttente = { sorte: 'client'; id: string; nom: string; offre: string; periodicite: string } | { sorte: 'cabinet'; id: string; nom: string; tenus?: number };
export type NosFactures = {
  editeur: { entreprise: string; raisonSociale: string; matricule: string | null; sansRib?: boolean; poseLe: string; posePar: string | null; aMoi: boolean; factures: number } | null;
  possibles: Possible[]; monAdresse?: string | null;
  enAttente?: EnAttente[];
};
// Ce qui partira dans la minute une fois `entreprise` désignée : elle ne se facture pas à elle-même (son abonnement
// passe offert). Trois noms au plus, les autres se comptent ; sans RIB à sa fiche, elles attendront (CONS3-1).
export const quiPart = (liste: EnAttente[], entreprise: string | undefined) => liste.filter((x) => !(x.sorte === 'client' && x.id === entreprise));
export const partiront = (liste: EnAttente[], entreprise: string | undefined, sansRib: boolean) => {
  const vont = quiPart(liste, entreprise);
  const nom = (x: EnAttente) => x.sorte === 'client'
    ? titre(`${K}.g.editeur.p4_client`, { nom: x.nom, offre: dire(`${K}.p.offre.${x.offre}`), periode: dire(`${K}.p.periode.${x.periodicite}`) })
    : titre(`${K}.g.editeur.p4_cabinet`, { nom: x.nom });
  const premiers = vont.slice(0, 3).map(nom).join(', ');
  const reste = vont.length - 3;
  return selon(vont.length, `${K}.g.editeur.${sansRib ? 'p4_rib' : 'p4'}`, { n: entier(vont.length), qui: reste > 0 ? selon(reste, `${K}.g.editeur.p4_reste`, { qui: premiers, n: entier(reste) }) : premiers });
};
export type EtatFormat = 'en_place' | 'simule' | 'calcule' | 'sans_ecran' | 'pas_encore' | 'non_homologue';
export type Format = {
  code: 'teif' | 'signature' | 'ttn' | 'tej' | 'employeur' | 'cnss' | 'liasse' | 'ecritures' | 'caisse'; etat: EtatFormat; aVerifier: boolean; version: string | null;
  chiffres: Record<string, number | string | null> | null; branche: boolean | null; alerte: boolean;
};
export type Geste = { sorte: 'relire'; regle: Regle } | { sorte: 'ecrire' } | { sorte: 'retirer'; message: Message } | { sorte: 'editeur' }
  | { sorte: 'prix' } | { sorte: 'retirer_prix'; quoi: QuoiPrix; v: AVenir } | { sorte: 'preavis' } | { sorte: 'regle'; code: CodeRegle }
  | { sorte: 'contenu'; offre?: Offre; quoi?: QuoiContenu } | { sorte: 'retirer_contenu'; v: ContenuAVenir } | { sorte: 'remise' } | { sorte: 'retirer_remise'; v: RemiseAVenir }
  | { sorte: 'cabinet' } | { sorte: 'retirer_cabinet'; v: CabinetAVenir }
  | { sorte: 'allumer'; n: EtatNouveaute } | { sorte: 'eteindre'; n: EtatNouveaute; a: Allumee } | { sorte: 'ouvrir'; n: EtatNouveaute } | { sorte: 'refermer'; n: EtatNouveaute };
// Les règles de l'abonnement réglées ici (0104) : chacune telle qu'elle vaut aujourd'hui, qui l'a posée et pourquoi.
export type CodeRegle = 'essai' | 'grace' | 'relances';
export type RegleAbonnement = { jours: number[]; aPartirDu: string; motif: string; par: string | null; le: string };
// Ce que chaque offre comprend (0105) : un nombre (caisses, établissements, salariés avec la paie) ; pour un module, 1
// compris, 0 acheté seul ; rien quand aucune ligne ne vaut. Chaque changement préparé, avec qui et pourquoi.
// (1.388.78, 0233) Le stock et la trésorerie aussi : deux modules qui ne s'achètent pas seuls ; non compris, ils ferment
// la création jusqu'à l'offre qui les comprend. Les modules se changent par le titulaire de la console seul.
export type QuoiContenu = 'caisses' | 'etablissements' | 'salaries' | 'paie' | 'compta' | 'stock' | 'pilotage';
export const QUOI_CONTENU: readonly QuoiContenu[] = ['caisses', 'etablissements', 'salaries', 'paie', 'compta', 'stock', 'pilotage'];
export const MODULES_DE_CONTENU: readonly QuoiContenu[] = ['paie', 'compta', 'stock', 'pilotage'];
export type ContenuDuJour = Record<QuoiContenu, number | null>;
export type ContenuAVenir = { offre: Offre; quoi: QuoiContenu; nombre: number; aPartirDu: string; motif: string | null; par: string | null; le: string | null };
export type Contenus = { duJour: Record<Offre, ContenuDuJour>; aVenir: ContenuAVenir[] };
export const estModule = (q: QuoiContenu) => MODULES_DE_CONTENU.includes(q);
// (1.390.99, NCONS-4) Les modules qui s'achètent seuls (la paie, la comptabilité complète) : « sauf acheté seul » ne se dit que d'eux.
export const MODULES_ACHETABLES: readonly QuoiContenu[] = ['paie', 'compta'];
// Ce que dit la case d'un module : « comprise » / « achetée seule » pour ce qui s'achète seul, « compris » / « non compris »
// pour le reste (accordé à son nom).
export const etatDuModule = (q: QuoiContenu, n: number) => dire(q === 'paie' || q === 'compta' ? `${K}.c.module_${n === 1 ? 'compris' : 'seul'}` : `${K}.c.etat.${q}_${n === 1 ? 'oui' : 'non'}`);
// Les remises (0106) : celle du groupe et celle du cabinet (un taux, et pour le cabinet une durée en mois), datées comme
// un prix ; combien de sociétés sont dans un groupe aujourd'hui.
export type CodeRemise = 'groupe' | 'cabinet';
export const CODES_REMISE: readonly CodeRemise[] = ['groupe', 'cabinet'];
export type RegleRemise = { taux: number; mois: number | null; aPartirDu: string; motif: string; par: string | null; le: string | null };
export type RemiseAVenir = RegleRemise & { code: CodeRemise };
export type Remises = { duJour: Record<CodeRemise, RegleRemise | null>; aVenir: RemiseAVenir[]; groupes: number; enGroupe: number };
// L'abonnement des cabinets (lot 3 ; 0172, docs/abonnement.md C22) : le prix d'un dossier tenu au-delà des gratuits, le
// nombre de gratuits, le plafond par an, le délai pour régler. Les montants en millimes (texte), les autres en nombres
// (texte aussi) ; datés comme un prix ; combien de cabinets sont abonnés aujourd'hui.
export type CodeCabinet = 'prix_dossier' | 'gratuits' | 'plafond' | 'delai';
export const CODES_CABINET: readonly CodeCabinet[] = ['prix_dossier', 'gratuits', 'plafond', 'delai'];
export const enArgent = (c: CodeCabinet) => c === 'prix_dossier' || c === 'plafond';
export type RegleCab = { valeur: string; aPartirDu: string; motif: string; par: string | null; le: string | null };
export type CabinetAVenir = RegleCab & { code: CodeCabinet };
export type ReglesCabinet = { duJour: Record<CodeCabinet, RegleCab | null>; aVenir: CabinetAVenir[]; cabinets: number };

// Un jour de calendrier lu par une personne : 19/11/2026 (le serveur rend « 2026-11-19 »).
export const jour = (j: string) => jourCourt(j);

// Le nom d'une règle, quand la console la connaît ; sinon son code, tel quel (jamais un nom deviné).
// (1.379.4, issue 5 CONSOLE-1) Une règle connue du serveur dont la console n'a pas encore le nom se montre par son code :
// un texte qui manque ne doit jamais blanchir toute la console (la FODEC et le seuil de la retenue le faisaient).
export const sansTomber = (lire: () => string, repli: string) => { try { return lire(); } catch { return repli; } };
export const cleDeRegle = (r: Regle) => r.code.replace('.', '_');
export const nomDeRegle = (r: Regle) => (r.valeurLue.connue ? sansTomber(() => titre(`${K}.r.nom.${cleDeRegle(r)}`), r.code) : r.code);
// Un taux se dit « 1 % », un montant « 1,000 DT » : le serveur rend le texte dans son unité, l'écran ne la devine pas.
export const valeurDeRegleDite = (r: Regle) => {
  const v = r.valeurLue.texte.trim().endsWith('%') ? r.valeurLue.texte.replace(/(\d)\.(\d)/g, '$1,$2').replaceAll(' %', '\u00a0%') : montant(r.valeurLue.texte);
  return sansTomber(() => dire(`${K}.r.valeur.${cleDeRegle(r)}`, { valeur: v }), v);
};
// Sous le titre d'une fenêtre : le nom de la règle ET son code (le code seul, pour une règle qu'on ne sait pas nommer).
export const nomEtCode = (r: Regle) => (r.valeurLue.connue ? `${nomDeRegle(r)} · ${r.code}` : r.code);

// Ce qui change de prix, dans une phrase : « Essentiel », « une caisse de plus ».
export const nomDe = (q: QuoiPrix) => (q === 'essentiel' || q === 'complet' ? dire(`${K}.p.offre.${q}`) : dire(`${K}.a.nom.${q}`));

// Sous chaque ajout : ce que chaque offre en comprend aujourd'hui (0105), lu comme la carte de l'application le dit.
export function comprisDe(option: Ajout, c: Record<Offre, ContenuDuJour>): string {
  const e = c.essentiel, x = c.complet;
  if (option === 'caisse' || option === 'etablissement') {
    const q = option === 'caisse' ? 'caisses' : 'etablissements';
    return e[q] === null || x[q] === null ? phrase(`${K}.a.compris.inconnu`) : phrase(`${K}.a.compris.${option}`, { e: entier(e[q]), c: entier(x[q]) });
  }
  if (option === 'salarie') return e.salaries === null || x.salaries === null ? phrase(`${K}.a.compris.inconnu`)
    : phrase(`${K}.a.compris.salarie`, { e: entier(e.salaries), c: entier(x.salaries) });
  const m = option === 'module_paie' ? 'paie' : 'compta';
  if (e[m] === null || x[m] === null) return phrase(`${K}.a.compris.inconnu`);
  return phrase(`${K}.a.compris.module_e${e[m]}c${x[m]}`);
}

// Ce qu'une ligne comprend, en mots : « 2 caisses comprises », « la paie comprise », « la paie achetée seule ».
export const contenuEnMots = (q: QuoiContenu, n: number) => selon(n, `${K}.c.dit.${q}`);
// La case d'un contenu : le nombre, ou pour un module « comprise » / « achetée seule », ou « — » quand rien ne vaut.
// Ce que propose la liste de la fenêtre : « comprise dans l'offre » / « achetée seule, en plus » pour ce qui s'achète seul,
// « compris dans l'offre » / « fermé, jusqu'à l'offre qui le comprend » pour le reste.
export const optionDuModule = (q: QuoiContenu, n: number) => dire(q === 'paie' || q === 'compta' ? `${K}.g.contenu.module_${n === 1 ? 'compris' : 'seul'}` : `${K}.g.contenu.${q}_${n === 1 ? 'oui' : 'non'}`);
export const caseDeContenu = (q: QuoiContenu, n: number | null) => (n === null ? '—' : estModule(q) ? etatDuModule(q, n) : entier(n));

// Une remise en mots : « 20 % », et pour le cabinet « 20 % pendant 12 mois ».
export const remiseEnMots = (code: CodeRemise, taux: number, mois: number | null) => (code === 'cabinet' && mois !== null
  ? dire(`${K}.rm.taux_mois`, { taux, mois: selon(mois, `${K}.rm.mois`) }) : dire(`${K}.rm.taux`, { taux }));

export const cabinetEnMots = (code: CodeCabinet, valeur: string) => (enArgent(code) ? montant(enDinars(valeur))
  : selon(Number(valeur), `${K}.cb.unite.${code}`));

// Une règle de l'abonnement dite en mots : « l'essai dure 30 jours… », « une relance part 15 jours avant l'échéance, 7 jours
// avant et la veille », « 7 jours de grâce… ». Aucune règle : elle le dit (jamais un nombre deviné).
export const listeDesRelances = (j: number[]) => {
  const mots = j.map((n, i) => (n === 1 ? dire(`${K}.r.relance_veille${i === 0 ? '_premiere' : ''}`) : dire(`${K}.r.relance_${i === 0 ? 'premiere' : 'autre'}`, { n })));
  return mots.length > 1 ? `${mots.slice(0, -1).join(', ')} ${dire('console.ecran.et')} ${mots.at(-1)}` : mots[0] ?? '';
};
export function regleEnMots(code: CodeRegle, jours: number[] | null): string {
  if (!jours?.length) return phrase(`${K}.r.inconnue`);
  if (code === 'essai') return phrase(`${K}.r.essai`, { n: jours[0] ?? 0 });
  if (code === 'grace') return `${maj(selon(jours[0] ?? 0, `${K}.r.grace`))}.`;
  return phrase(`${K}.r.relances`, { liste: listeDesRelances([...jours].sort((a, b) => b - a)) });
}

// Les jours des relances, seuls : « 15 jours, 7 jours et la veille ».
export function joursDesRelances(jours: readonly number[]): string {
  const mots = [...jours].sort((a, b) => b - a).map((n) => selon(n, `${K}.of.relance`));
  return mots.length > 1 ? `${mots.slice(0, -1).join(', ')} ${dire('console.ecran.et')} ${mots.at(-1)}` : mots[0] ?? '';
}
// Depuis quand la grille n'a pas changé : le dernier prix posé, parmi ceux qui valent aujourd'hui (les offres et ce qui s'y ajoute).
export function grilleDepuis(d: Donnees): string | null {
  return [...d.grille, ...d.ajouts].flatMap((l) => [l.annuel?.depuis, l.mensuel?.depuis]).filter((x): x is string => !!x).sort().at(-1) ?? null;
}

// ── Ce qui va changer : chaque changement préparé, d'où qu'il vienne (un prix, un contenu, une remise, une règle des cabinets), rangé par date. `avant` est ce qui
// vaudra la veille : la valeur d'aujourd'hui, ou celle d'un changement préparé plus tôt pour la même ligne.
export type Changement = { cle: string; jour: string; quoi: string; dit: string; avant: string | null; par: string | null; le: string | null; motif: string | null; geste: Geste };
type Prepare = { aPartirDu: string; par?: string | null; le?: string | null; motif?: string | null };
export function changementsPrepares(d: Donnees): Changement[] {
  // Une ligne (« Complet, au mois ») : ce qu'elle vaut aujourd'hui, puis ses changements dans l'ordre de leurs dates.
  const ligne = <V extends Prepare>(cle: string, quoi: string, aujourdhui: string | null, liste: readonly V[], dit: (v: V) => string, geste: (v: V) => Geste): Changement[] => {
    let avant = aujourdhui;
    return [...liste].sort((a, b) => a.aPartirDu.localeCompare(b.aPartirDu)).map((v) => {
      const x = { cle: `${cle}-${v.aPartirDu}`, jour: v.aPartirDu, quoi: maj(quoi), dit: dit(v), avant, par: v.par ?? null, le: v.le ?? null, motif: v.motif ?? null, geste: geste(v) };
      avant = x.dit;
      return x;
    });
  };
  const prix = (quoi: QuoiPrix, l: { annuel: Case; mensuel: Case; aVenir: AVenir[] }) => (['annuel', 'mensuel'] as const).flatMap((p) => ligne(`prix-${quoi}-${p}`,
    dire(`${K}.of.venir.prix`, { quoi: nomDe(quoi), periode: dire(`${K}.p.periode.${p}`) }), l[p] ? montant(l[p].ht) : null, l.aVenir.filter((v) => v.periodicite === p), (v) => montant(v.ht), (v) => ({ sorte: 'retirer_prix', quoi, v })));
  const c = d.contenu, r = d.remises, cab = d.cabinets;
  return [
    ...d.grille.flatMap((l) => prix(l.offre, l)), ...d.ajouts.flatMap((l) => prix(l.option, l)),
    ...OFFRES_PRIX.flatMap((o) => QUOI_CONTENU.flatMap((q) => {
      const n = c.duJour[o][q];
      return ligne(`contenu-${o}-${q}`, dire(`${K}.p.offre.${o}`), n === null ? null : contenuEnMots(q, n), c.aVenir.filter((v) => v.offre === o && v.quoi === q), (v) => contenuEnMots(q, v.nombre), (v) => ({ sorte: 'retirer_contenu', v }));
    })),
    ...CODES_REMISE.flatMap((code) => {
      const x = r.duJour[code];
      return ligne(`remise-${code}`, dire(`${K}.rm.nom.${code}`), x ? remiseEnMots(code, x.taux, x.mois) : null, r.aVenir.filter((v) => v.code === code), (v) => remiseEnMots(code, v.taux, v.mois), (v) => ({ sorte: 'retirer_remise', v }));
    }),
    ...CODES_CABINET.flatMap((code) => {
      const x = cab.duJour[code];
      return ligne(`cabinet-${code}`, dire(`${K}.of.venir.cabinet`, { quoi: dire(`${K}.cb.nom.${code}`) }), x ? cabinetEnMots(code, x.valeur) : null, cab.aVenir.filter((v) => v.code === code), (v) => cabinetEnMots(code, v.valeur), (v) => ({ sorte: 'retirer_cabinet', v }));
    }),
  ].sort((a, b) => a.jour.localeCompare(b.jour));
}

// « au lieu de 69,000 DT », « au lieu d'une caisse comprise » : ce qu'un changement remplace.
export const auLieuDe = (avant: string): string => dire(`${K}.of.venir.au_lieu${/^[aeiouyéèêàâîôû]/i.test(avant) ? '_d' : ''}`, { avant });

// ── Qui a posé chaque règle d'aujourd'hui, et pourquoi : le préavis, l'essai, les relances, la grâce, les remises, les cabinets.
export type Decision = { cle: string; nom: string; motif: string; par: string | null; le: string | null };
export function quiADecide(d: Donnees): Decision[] {
  const une = (cle: string, nom: string, r: { motif: string; par: string | null; le: string | null } | null): Decision[] => (r ? [{ cle, nom: maj(nom), motif: r.motif, par: r.par, le: r.le }] : []);
  return [
    ...une('preavis', dire(`${K}.of.decide.preavis`), d.preavis),
    ...(['essai', 'relances', 'grace'] as const).flatMap((c) => une(c, dire(`${K}.of.regle.${c}`), d.regles[c])),
    ...CODES_REMISE.flatMap((c) => une(`remise-${c}`, dire(`${K}.rm.nom.${c}`), d.remises.duJour[c])),
    ...CODES_CABINET.flatMap((c) => une(`cabinet-${c}`, dire(`${K}.of.venir.cabinet`, { quoi: dire(`${K}.cb.nom.${c}`) }), d.cabinets.duJour[c])),
  ];
}

// ── Une règle fiscale : où elle en est, et ce qu'on en envoie à un comptable ────────────────────────────────────────
export function etatDeRegle(r: Regle, aujourdhui: string): { dit: string; ton: 'bon' | 'attend' | 'mal' | 'calme' } {
  if (r.fin && r.fin < aujourdhui) return { dit: dire(`${K}.r.etat.finie`, { jour: jour(r.fin) }), ton: 'calme' };
  if (r.debut > aujourdhui) return { dit: dire(`${K}.r.etat.a_venir`, { jour: jour(r.debut) }), ton: 'calme' };
  const l = r.relectures[0];
  if (!l) return { dit: dire(`${K}.rf.etat.a_relire`), ton: 'attend' };
  if (l.avis === 'a_corriger') return { dit: dire(`${K}.rf.etat.a_corriger`), ton: 'mal' };
  return { dit: dire(`${K}.r.etat.relue`, { jour: jour(jourDe(l.le)) }), ton: 'bon' };
}
// Les natures de retenue tiennent dans une seule règle : chacune son nom et son taux, tels que le serveur les range (« Honoraires 3 % ; Loyers 10 % »).
export function naturesDe(r: Regle): { nom: string; taux: string }[] | null {
  if (r.code !== 'retenue.natures' || !r.valeurLue.connue) return null;
  return r.valeurLue.texte.split(' ; ').map((x) => { const m = /^(.*) ([\d.,]+ %)$/.exec(x); return { nom: m?.[1] ?? x, taux: (m?.[2] ?? '').replace('.', ',').replace(' %', '\u00a0%') }; });
}
// Ce qui se colle dans un message : chaque règle à relire, sa valeur, sa date et sa source, puis la question. Rien d'un client n'y est.
export function reglesAEnvoyer(regles: readonly Regle[]): string {
  const E = `${K}.rf.envoi`;
  const une = (r: Regle, i: number) => {
    const n = naturesDe(r);
    return [dire(`${E}.ligne`, { n: i + 1, nom: nomDeRegle(r), valeur: n ? selon(n.length, `${K}.rf.natures`) : r.valeurLue.connue ? valeurDeRegleDite(r) : r.valeurLue.texte, du: jour(r.debut) }),
      ...(n ? n.map((x) => dire(`${E}.nature`, { nom: x.nom, taux: x.taux })) : []), dire(`${E}.source`, { source: r.source })].join('\n');
  };
  return [titre(`${E}.tete`), ...regles.map(une), phrase(`${E}.question`)].join('\n\n');
}
