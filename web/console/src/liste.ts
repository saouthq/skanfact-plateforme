// Ce que la liste des clients dit de chaque ligne (serveur/console/routes.ts, GET /console/entreprises ; le dessin du 25/12/2026 ; docs/console.md § 1.390.478),
// pur (tests/console/liste-en-mots.test.ts). Deux textes par case, au plus, et rien ne se redit d'une case à l'autre : l'état dit où il en est, l'offre ce qu'il
// a, l'échéance le jour qui vient. L'état lui-même est déduit par le serveur (serveur/abonnement/etat.ts) : ici, on le dit.
import { offreEtPeriode, type Categorie, type Etat, type Faits, type Offre, type Periodicite } from './abonnement.ts';
import { montant } from './argent.ts';
import { dire, maj, selon } from './langue.ts';
import { heureDe, jourCourt, jourDe, jourEtMoisCourt, jourMois, joursEntre } from './temps.ts';
import type { GesteAbonnement } from './types.ts';

// ── Ce que le serveur rend ────────────────────────────────────────────────────────────────────────────
export type Entreprise = {
  id: string; raisonSociale: string; matricule: string | null; active: boolean; creeLe: string;
  organisation: { id: string; type: string; nom: string }; tenuePar: string | null;
  proprietaire: { nom: string; email: string } | null; membres: number; derniereActivite: string | null; pieces: number;
  faits: Faits; etat: Etat;
  // Venue par un cabinet (0107) : son cabinet et le jour où son mandat commence (la liste des clients seulement).
  venuePar?: { cabinet: string; depuis: string } | null;
};
// La facture d'abonnement qui attend son paiement (préparée, pas encore réglée) : `reste` est vide tant qu'elle n'est
// pas émise.
export type FactureQuiAttend = { offre: Offre; periodicite: Periodicite; etat: string; reste: string | null; devise: string | null; echeance: string | null };
// Les signes d'un départ, dans l'ordre du serveur (serveur/console/risque.ts, SIGNES_RISQUE).
export const SIGNES_RISQUE = ['resiliation', 'retard', 'contestation', 'demandes', 'usage_en_baisse', 'silencieux'] as const;
export type Risque = { signes: (typeof SIGNES_RISQUE[number])[]; usage: { trente: number; avant: number } | null };
// L'arrivée d'un nouveau client (serveur/console/arrivee.ts) : cinq marches, de l'inscription à l'abonnement payé.
export const MARCHES = ['inscrite', 'ouverte', 'premiere_piece', 'premiere_facture', 'abonnee'] as const;
type Marche = typeof MARCHES[number];
export type Arrivee = {
  jours: number; marches: { id: Marche; faite: boolean; le: string | null; avant: string | null }[];
  franchies: number; suivante: Marche | null; bloquee: { marche: Marche; depuis: number } | null;
};
export const VUES = ['tout', 'arrivees', 'a_appeler', 'argent', 'silencieux', 'a_risque', 'tenus', 'cabinet'] as const;
export type VueClients = typeof VUES[number];
// Ce que la liste ajoute à chaque ligne : son échéance (le prochain jour où quelque chose change), ce qu'elle rapporte
// par an, hors taxes — `attendu` quand c'est une offre choisie qui n'est pas encore payée —, la remise de sa prochaine
// période, ce que le mois a vu (0110 : les pièces émises, l'essai prolongé, la facture qui attend), les vues du métier
// où elle se range et les gestes de son menu (le serveur les dit, par les fonctions des cartes et de la fiche).
export type Ligne = Entreprise & {
  echeance: string | null; parAn: { montantHt: string; attendu: boolean; remise: { nature: 'groupe' | 'cabinet'; taux: number } | null } | null;
  remise?: { nature: 'groupe' | 'cabinet'; taux: number } | null;
  enPlus: { piecesMois: number; essaiJours: number | null; prolonge: number; prolongeUneFois: boolean; attend: FactureQuiAttend | null };
  vues: VueClients[]; gestes: GesteAbonnement[]; surFiche?: GesteAbonnement[];
  numero: string | null; ville: string | null;
  // Son arrivée, les trente jours après son inscription (serveur/console/arrivee.ts) ; vide passé ce temps.
  arrivee?: Arrivee | null;
  // Son risque de départ (serveur/console/risque.ts) : les signes qu'il montre, son usage sur deux fois trente jours.
  risque?: Risque | null;
};
// Une ligne de la liste : une organisation (0110 ; serveur/console/organisations.ts) — une entreprise seule, un groupe et
// ses sociétés (la plus urgente d'abord), un dossier qu'un cabinet tient, un cabinet.
export type Sorte = 'entreprise' | 'groupe' | 'tenu' | 'cabinet';
export type TenuPar = { id: string; nom: string; associe: { nom: string; email: string } | null };
// Ce que le cabinet paie à SkanFact (1.390.471) : son état, ses dossiers payants ; `categorie`, la case de l'onglet et du filtre.
export type AbonnementDuCabinet = {
  etat: 'gratuit' | 'a_facturer' | 'a_payer' | 'actif' | 'lecture_seule'; categorie: Categorie; payants: number; parAnHt: string | null; attendu: boolean;
  echeance: string | null; jusquAu: string | null; depuis: string | null; reporteAu: string | null; suspendu: boolean; offert: boolean; sansEditeur: boolean;
};
export type CabinetDeLigne = { id: string; nom: string; associes: { nom: string; email: string }[]; collaborateurs: number; comptes: { client: number; tenu: number; en_attente: number };
  derniereActivite: string | null; abonnement: AbonnementDuCabinet | null };
export type LigneOrg = {
  id: string; sorte: Sorte; numero: string | null; nom: string; ville: string | null; cabinet: CabinetDeLigne | null;
  // Un dossier tenu : son cabinet, pour y aller et pour lui écrire (1.390.471).
  tenuPar?: TenuPar | null;
  parAnHt: string | null; attenduHt: string | null; usage: number; vu: string | null; societes: Ligne[];
};

// Un jour sans son année tant qu'il est proche ; au-delà de onze mois, l'année : « depuis le 26 déc. » se lirait de la semaine passée.
const jourLisible = (iso: string, aujourdhui: string) => (Math.abs(joursEntre(aujourdhui, iso)) > 330 ? jourCourt(iso) : jourEtMoisCourt(iso));

// ── Une ligne en mots ──────────────────────────────────────────────────────────────────────────────
const L = 'console.ecran.clients.l', N = 'console.ecran.clients.n', K = 'console.ecran.lc';
const offreEnMots = (o: Offre) => dire(`console.ecran.abo.offre.${o}`);
const periodeEnMots = (p: Periodicite) => dire(`console.ecran.abo.periodicite.${p}`);
// L'organisation en quelques mots : « entreprise seule », « groupe Gharbi », « cabinet Ben Youssef ».
export const organisationEnMots = (o: Entreprise['organisation']) =>
  o.type === 'groupe' || o.type === 'cabinet' ? dire(`console.ecran.org.${o.type}`, { nom: o.nom }) : dire('console.ecran.org.independant');

// La remise de sa prochaine période, entière : qui la lui vaut.
function remiseEnMots(e: Ligne): string | null {
  if (!e.remise) return null;
  return e.remise.nature === 'cabinet' ? dire(`${L}.remise.cabinet`, { taux: e.remise.taux, nom: e.venuePar?.cabinet ?? e.tenuePar ?? dire(`${L}.son_cabinet`) }) : dire(`${L}.remise.groupe`, { taux: e.remise.taux });
}

// L'état : une forme et une couleur, un mot, et ce qui presse, s'il y a quelque chose. `alerte` : ce qui presse se lit en orange.
export type Ton = 'bon' | 'attend' | 'mal' | 'calme';
export type EtatDit = { ton: Ton; dit: string; sous: string | null; alerte: boolean };
export const TON_DE: Record<Categorie, Ton> = { actif: 'bon', en_retard: 'attend', lecture_seule: 'mal', essai: 'calme', hors: 'calme' };
// `signes` : faux dans les vues « Arrivées » et « À risque », où une colonne entière les dit déjà.
export function etatDeLaLigne(e: Ligne, aujourdhui: string, signes = true): EtatDit {
  const s = e.etat, att = e.enPlus.attend, dit = dire(`${K}.etat.${s.etat}`);
  const aPayer = att?.reste ? dire(`${N}.a_payer`, { montant: montant(att.reste) }) : null, aEmettre = att && !att.reste ? dire(`${K}.a_emettre`) : null;
  const rendre = (sous: string | null, alerte = false, ton: Ton = TON_DE[s.etat]): EtatDit => ({ ton, dit, sous, alerte });
  switch (s.etat) {
    case 'essai': {
      if (aPayer || aEmettre) return rendre(aPayer ?? aEmettre);
      if (e.vues.includes('a_appeler')) return rendre(dire(`${N}.rien_fait`), true, 'attend');
      return signes && e.arrivee?.bloquee ? rendre(dire(`${K}.bloque`, { marche: dire(`${K}.marche.${e.arrivee.bloquee.marche}`) }), true) : rendre(null);
    }
    case 'actif': {
      if (s.resilie) return rendre(dire(`${N}.arrete`), true, 'attend');
      const signe = signes ? e.risque?.signes[0] : undefined;
      return signe ? rendre(dire(`console.ecran.clients.ri.${signe}`), true) : rendre(aPayer);
    }
    case 'en_retard': return rendre(aPayer ?? (aEmettre || s.attend ? dire(`${K}.a_emettre`) : e.faits.offre ? null : dire(`${N}.aucune_offre`)), true);
    case 'lecture_seule': return rendre(s.depuis === aujourdhui ? dire(`${N}.depuis_matin`) : dire(`${N}.depuis`, { le: jourLisible(s.depuis, aujourdhui) }));
    default: return rendre(s.raison === 'tenu_par_cabinet' ? null : dire(`console.ecran.abo.hors.${s.raison}`));
  }
}

// L'offre : ce qu'il a, ou ce qu'il a choisi ; dessous, ce qui la précise. `titre` : la remise entière, au survol.
export type OffreDite = { dit: string; sous: string | null; titre: string | null; remise: boolean };
export function offreDeLaLigne(e: Ligne): OffreDite {
  const s = e.etat, f = e.faits, att = e.enPlus.attend, remise = remiseEnMots(e);
  const rendre = (dit: string, sous: string | null = null): OffreDite => (sous || !remise || !e.remise ? { dit, sous, titre: remise, remise: false }
    : { dit, sous: dire(`${K}.remise.${e.remise.nature}`, { taux: e.remise.taux }), titre: remise, remise: true });
  switch (s.etat) {
    case 'essai': return att ? rendre(offreEtPeriode(att.offre, att.periodicite), dire(`${L}.choisi_pendant`))
      : rendre(e.enPlus.essaiJours ? dire(`${L}.essai_jours`, { n: e.enPlus.essaiJours }) : dire(`${L}.essai`), e.enPlus.prolonge > 0 ? dire(`${L}.prolonge`, { n: e.enPlus.prolonge }) : null);
    case 'actif': return rendre(offreEtPeriode(s.offre, s.periodicite), s.resilie && f.resilieLe ? dire(`${L}.resilie_le`, { le: jourEtMoisCourt(f.resilieLe) }) : null);
    case 'en_retard': {
      const o = att?.offre ?? f.offre, p = att?.periodicite ?? f.periodicite;
      if (!o || !p) return rendre(dire(`${L}.aucune_offre`), s.apresEssai ? dire(`${L}.essai_fini`, { le: jourEtMoisCourt(s.echeance) }) : null);
      return rendre(offreEtPeriode(o, p), s.apresEssai ? dire(`${L}.choisi_pendant`) : dire(`${L}.echue_le`, { le: jourEtMoisCourt(s.echeance) }));
    }
    case 'lecture_seule': {
      if (s.raison === 'suspendu') return { ...rendre(dire(`${L}.suspendu`)), sous: null, remise: false };
      if (s.raison === 'essai_termine' || !f.offre || !f.periodicite) return rendre(dire(`${L}.aucune_offre`), f.essaiJusquAu ? dire(`${L}.essai_fini`, { le: jourEtMoisCourt(f.essaiJusquAu) }) : null);
      return rendre(offreEtPeriode(f.offre, f.periodicite), s.raison === 'resilie' ? (f.resilieLe ? dire(`${L}.resilie_le`, { le: jourEtMoisCourt(f.resilieLe) }) : dire(`${N}.lecture.resilie`)) : dire(`${N}.lecture.non_renouvele`));
    }
    default: {
      // Sans échéance : pas de période à payer, donc pas de remise.
      const sans = (dit: string, sous: string | null = null): OffreDite => ({ dit, sous, titre: null, remise: false });
      if (s.raison === 'tenu_par_cabinet') return sans(dire(`${L}.pas_abonne`), e.tenuePar ? dire(`${L}.tenu_par`, { nom: e.tenuePar }) : null);
      return s.raison === 'offert' && f.offre ? sans(dire(`${L}.offert`, { offre: offreEnMots(f.offre) })) : sans(dire(`${K}.sans_offre`));
    }
  }
}

// Un jour proche, court : « aujourd'hui », « demain », « dans 3 j », « hier », « il y a 4 j ».
export function dansCourt(jour: string, aujourdhui: string): string {
  const n = joursEntre(aujourdhui, jour);
  if (n === 0) return dire('console.ecran.temps.aujourdhui');
  if (n === 1) return dire('console.ecran.temps.demain');
  if (n === -1) return dire('console.ecran.temps.hier');
  return n > 0 ? dire('console.ecran.temps.dans_court', { n }) : dire('console.ecran.temps.il_y_a_court', { n: -n });
}
// Le jour qui vient, et ce qui arrive ce jour-là quand ce n'est pas l'état qui le dit : la lecture seule. Une facture que nous n'avons pas encore émise fait
// reculer ce jour chaque matin : il ne se promet pas.
// `jour` se lit (« 12 août »), `iso` se compare et se dit en entier au survol.
export type EcheanceDite = { jour: string | null; iso: string | null; sous: string | null; proche: boolean };
export function echeanceDeLaLigne(e: Ligne, aujourdhui: string): EcheanceDite {
  const s = e.etat;
  if (s.etat === 'en_retard' && s.attend) return { jour: null, iso: null, sous: dire(`${K}.apres_sa_facture`), proche: false };
  if (!e.echeance) return { jour: null, iso: null, sous: null, proche: false };
  const d = dansCourt(e.echeance, aujourdhui);
  return { jour: jourLisible(e.echeance, aujourdhui), iso: e.echeance, sous: s.etat === 'en_retard' ? dire(`${K}.lecture_dans`, { dans: d }) : d, proche: joursEntre(aujourdhui, e.echeance) <= 3 };
}

// La dernière fois qu'on l'a vu : « aujourd'hui », « hier », « il y a 3 jours » (la semaine), « le 03/10 » ; l'heure, au survol.
export function vuEnMots(instant: string | null, aujourdhui: string): { dit: string; titre: string | null } {
  if (!instant) return { dit: dire('console.ecran.temps.jamais'), titre: null };
  const j = jourDe(instant), n = joursEntre(j, aujourdhui), titre = `${jourCourt(j)}, ${heureDe(instant)}`;
  if (n <= 0) return { dit: dire('console.ecran.temps.aujourdhui'), titre };
  if (n === 1) return { dit: dire('console.ecran.temps.hier'), titre };
  return { dit: n < 7 ? dire('console.ecran.temps.il_y_a', { n }) : dire('console.ecran.temps.le', { jour: n > 330 ? jourCourt(j) : jourMois(j) }), titre };
}

// ── Un groupe, un cabinet ───────────────────────────────────────────────────────────────────────────�
// Un groupe dit l'état qui presse le plus, et chez laquelle de ses sociétés ; toutes leurs offres ; la remise du groupe.
export function offreDuGroupe(societes: readonly Ligne[]): OffreDite {
  const offres = [...new Set(societes.map((x) => x.faits.offre).filter((x): x is Offre => !!x))].map(offreEnMots);
  const rythmes = [...new Set(societes.map((x) => x.faits.periodicite).filter((x): x is Periodicite => !!x))].map(periodeEnMots);
  const remise = societes.map((x) => x.remise).find((r) => r?.nature === 'groupe') ?? null;
  return { dit: offres.length ? offres.join(' + ') : dire(`${L}.aucune_offre`), sous: remise ? dire(`${K}.remise.groupe`, { taux: remise.taux }) : rythmes.length ? rythmes.join(', ') : null,
    titre: remise ? dire(`${L}.remise.groupe`, { taux: remise.taux }) : null, remise: !!remise };
}
// Ce que la ligne d'un cabinet dit de son abonnement : ce qu'il paie, où en est sa facture, et le jour qui compte. Les phrases sont celles de sa fiche.
export function cabinetEnMots(c: CabinetDeLigne | null, aujourdhui: string): { etat: EtatDit; offre: OffreDite; echeance: EcheanceDite } {
  const a = c?.abonnement ?? null, categorie: Categorie = a?.categorie ?? 'hors', dus = !!a && !a.suspendu && a.etat !== 'gratuit';
  const F = 'console.ecran.cabinet.ab.ligne';
  const phrase = !a || a.etat === 'gratuit' && !a.suspendu && !a.offert && !a.reporteAu ? null
    : a.suspendu ? dire(`${F}.suspendu`, { depuis: jourCourt(a.depuis ?? '') })
      : a.offert ? dire(`${F}.offert`)
        : a.reporteAu ? dire('console.ecran.clients.cab.reporte', { le: jourCourt(a.reporteAu) })
          : a.etat === 'a_facturer' ? dire(a.sansEditeur ? 'console.ecran.clients.cab.attend' : `${F}.a_facturer`)
            : dire(`${F}.${a.etat}`, { echeance: jourCourt(a.echeance ?? ''), jusquAu: jourCourt(a.jusquAu ?? ''), depuis: jourCourt(a.depuis ?? '') });
  const jour = a?.etat === 'a_payer' ? a.echeance : a?.etat === 'actif' ? a.jusquAu : null;
  return {
    etat: { ton: TON_DE[categorie], dit: dire(`${K}.etat.${categorie}`), sous: phrase, alerte: categorie === 'en_retard' || (a?.etat === 'a_facturer' && a.sansEditeur) },
    offre: { dit: a && a.payants > 0 ? selon(a.payants, `${K}.cab.payants`) : dire(dus ? `${K}.cab.seul` : `${K}.cab.gratuit`), sous: selon(c?.comptes.tenu ?? 0, 'console.ecran.clients.cab.tenus'), titre: null, remise: false },
    echeance: jour ? { jour: jourLisible(jour, aujourdhui), iso: jour, sous: dansCourt(jour, aujourdhui), proche: joursEntre(aujourdhui, jour) <= 3 } : { jour: null, iso: null, sous: null, proche: false },
  };
}

// ── L'arrivée ─────────────────────────────────────────────────────────────────────────────────�
// Où en est l'arrivée, en mots : « première facture : 4 j de retard », « première pièce d'ici le 20/10 » (trente jours au plus : l'année va de soi), « arrivée
// complète ».
// Son jour : « jour 12 sur 30 » ; passé ses trente jours, elle attend son issue (l'audit 1.42.0 A06). Dans la liste, à côté des points : « jour 12 ».
export const jourDeLArrivee = (a: Arrivee): string =>
  dire(a.jours < 30 ? 'console.ecran.clients.ar.jour' : 'console.ecran.clients.ar.jour_apres', { n: a.jours + 1 });
export const jourCompte = (a: Arrivee): string => dire(`${K}.jour`, { n: a.jours + 1 });
// Ce qu'elle a émis en trente jours, et les trente d'avant.
export const usageEnMots = (u: { trente: number; avant: number } | null): string => (u ? `${selon(u.trente, `${K}.en_trente`)}, ${dire(`${K}.avant`, { n: u.avant })}` : dire('console.ecran.clients.ri.usage_rien'));
export function arriveeEnMots(a: Arrivee): { texte: string; alerte: boolean } {
  if (a.bloquee) return { texte: dire('console.ecran.clients.ar.bloquee', { marche: dire(`${K}.marche.${a.bloquee.marche}`), n: a.bloquee.depuis }), alerte: true };
  const suivante = a.marches.find((m) => m.id === a.suivante);
  if (!suivante) return { texte: dire('console.ecran.clients.ar.complete'), alerte: false };
  return { texte: dire('console.ecran.clients.ar.prochaine', { marche: dire(`${K}.marche.${suivante.id}`), le: jourMois(suivante.avant) }), alerte: false };
}

// ── Le nom et ce qu'il y a dessous ───────────────────────────────────────────────────────────────────────────
// Chaque morceau reste entier (« E-0094 » ne se coupe jamais au trait d'union). Une entreprise seule n'a pas à se dire « entreprise » : elles le sont presque
// toutes ; un groupe, un dossier tenu, un cabinet se disent. Un groupe donne sa ville, pas trois numéros : ils sont sur sa page.
export function sousLeNom(o: LigneOrg): string[] {
  const quoi = o.sorte === 'entreprise' ? null : maj(o.sorte === 'groupe' ? dire(`${K}.groupe`, { n: o.societes.length }) : dire(`console.ecran.clients.sorte.${o.sorte}`));
  return [quoi, o.ville, o.sorte === 'groupe' ? null : o.numero].filter((x): x is string => !!x);
}

// Les numéros des pages : la première, la dernière, celles autour de la page lue ; « … » pour ce qui est sauté.
export function numerosDePages(page: number, pages: number): (number | null)[] {
  const out: (number | null)[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) out.push(p);
    else if (out[out.length - 1] !== null) out.push(null);
  }
  return out;
}

// ── Les onglets ───────────────────────────────────────────────────────────────────────────────�
// Un seul rang : où ils en sont, puis qui demande un geste ; le reste derrière « Plus ». Un onglet pose UNE chose dans l'adresse, un état ou une vue du métier ;
// une adresse d'avant qui porte les deux ouvre la vue, et l'état s'enlève à côté.
// (1.390.485) « Sans entreprise » n'est pas une sélection de clients : ce sont des personnes inscrites (comptes.ts), que la page montre à leur façon.
export type Onglet = { cle: string; etat: Categorie | null; vue: VueClients | 'comptes' };
export const SANS_ENTREPRISE: Onglet = { cle: 'comptes', etat: null, vue: 'comptes' };
export const ONGLETS: readonly Onglet[] = [
  { cle: 'tous', etat: null, vue: 'tout' }, { cle: 'essai', etat: 'essai', vue: 'tout' }, { cle: 'actif', etat: 'actif', vue: 'tout' }, { cle: 'en_retard', etat: 'en_retard', vue: 'tout' },
  { cle: 'lecture_seule', etat: 'lecture_seule', vue: 'tout' }, { cle: 'a_risque', etat: null, vue: 'a_risque' }, { cle: 'a_appeler', etat: null, vue: 'a_appeler' }, { cle: 'argent', etat: null, vue: 'argent' },
];
export const AUTRES_VUES: readonly Onglet[] = [
  { cle: 'arrivees', etat: null, vue: 'arrivees' }, { cle: 'silencieux', etat: null, vue: 'silencieux' }, { cle: 'tenus', etat: null, vue: 'tenus' }, { cle: 'cabinet', etat: null, vue: 'cabinet' },
  { cle: 'hors', etat: 'hors', vue: 'tout' },
];
export const ongletDe = (vue: VueClients | 'comptes', etat: Categorie | null): Onglet =>
  [...ONGLETS, ...AUTRES_VUES, SANS_ENTREPRISE].find((o) => (vue === 'tout' ? o.vue === 'tout' && o.etat === etat : o.vue === vue)) ?? { cle: 'tous', etat: null, vue: 'tout' };
export const nDeLOnglet = (o: Onglet, comptes: { vues: Record<VueClients, number>; comptes: Record<Categorie, number>; sansEntreprise?: number }): number =>
  (o.vue === 'comptes' ? comptes.sansEntreprise ?? 0 : o.etat ? comptes.comptes[o.etat] : comptes.vues[o.vue]);
