// L'accueil de la console (skanfact docs/cadrage/10-console.md § 2.1 à 2.3 ; docs/console.md), pur : la liste des
// clients avec leur état, le tableau du matin, et « À décider ». Trois règles :
//   - C3 : un chiffre et la liste qu'il ouvre viennent de la MÊME fonction (`categorie`, `lireEntreprises`) ;
//   - C2 : rien n'est vert sans mesure. Ce que la console ne mesure pas encore se dit « non mesuré », avec la raison ;
//   - une console où rien ne se passe affiche une liste vide, et le dit : elle n'invente pas de travail.

import type { Rappel } from './histoire.ts';
import { confirme, regleDe } from '../../exploitation/veille.ts';
import { etatAbonnement, joursEntre, lireFaits, plusJours, type Delai, type Etat, type Faits, type Attente, type AVenir, type ModuleAchete, type OffreSuivante, type Regles } from '../abonnement/etat.ts';
import { aujourdhuiATunis } from '../reglements.ts';
import { motif as texteDe, rendre } from '../../textes/index.ts';
import '../abonnement/textes.ts';
import type { RoleConsole } from './gestes.ts';
import type { AEmettre, Defaite, MesureEncaisse, Trop } from './paiements.ts';
import { compter, etatDe, type LigneDemande } from './support.ts';
import { aRapprocher, CONTESTATION_JOURS, enCours, joursDAttente, type Contestation } from './contestations.ts';
import type { Risque } from './risque.ts';
import type { SecretLu } from './secrets.ts';
import type { AccesUrgence } from './urgence.ts';
import { restantes, sortieADecider, type Etape, type Sortie } from './sortie.ts';
import { etatEffacement, type Effacement } from './donnees.ts';
import type { IncidentOuvert } from './incidents.ts';
import type { Pause } from './travaux.ts';

export type Entreprise = {
  id: string; raisonSociale: string; matricule: string | null; active: boolean; creeLe: string;
  organisation: { id: string; type: string; nom: string }; tenuePar: string | null;
  proprietaire: { nom: string; email: string } | null; membres: number; derniereActivite: string | null; pieces: number;
  faits: Faits; etat: Etat;
  // Venue par un cabinet (0107 ; la sixième vue de Clients) : son cabinet et le jour où son mandat commence. Seule la
  // liste des clients le lit ; ailleurs, absent.
  venuePar?: { cabinet: string; depuis: string } | null;
  // La remise de sa prochaine période (0106), que « par an » déduit comme les échéances (la liste des clients seulement).
  remise?: { nature: 'groupe' | 'cabinet'; taux: number } | null;
  // Ce que la liste des clients dit en plus de chaque ligne (0110 ; serveur/console/clients.ts, avecEnPlus) : les pièces
  // émises du mois, les jours ajoutés à son essai, la facture d'abonnement qui attend son paiement. Ailleurs, absent.
  enPlus?: EnPlus;
  // Son risque de départ (1.40.0 ; serveur/console/risque.ts) : la liste des clients et la fiche seulement.
  risque?: Risque;
};
// La facture d'abonnement qui attend (préparée, pas encore payée) : son offre, son état, ce qu'il en reste à payer et
// d'ici quand. `reste` est vide tant qu'elle n'est pas émise (elle attend dans le dossier de SkanFact).
export type FactureQuiAttend = { offre: 'essentiel' | 'complet'; periodicite: 'annuel' | 'mensuel'; etat: string; reste: string | null; devise: string | null; echeance: string | null };
// `moisOffertRecent` (0113) : un mois lui a été offert ces douze derniers mois (le support n'en offre pas un second).
// `premiereFactureLe` (0127) : le jour de sa première facture émise — sa première utilisation réelle (serveur/console/arrivee.ts).
// `arriveeClose` (0137) : son arrivée close par un membre — quand, par qui, pourquoi (serveur/console/arrivee.ts).
export type EnPlus = { piecesMois: number; essaiJours: number | null; prolonge: number; prolongeUneFois: boolean; moisOffertRecent?: boolean; attend: FactureQuiAttend | null; premiereFactureLe?: string | null;
  arriveeClose?: { le: string; par: string | null; motif: string } | null };

// Ce que la base rend (plateforme.console_entreprises), lu prudemment : un champ illisible vaut « rien », jamais une
// valeur devinée ; l'état se déduit du jour de Tunis, avec les règles de l'abonnement (la grâce, les relances : 0104),
// lues une fois pour toute la liste.
// `enPlus` : le délai d'une échéance et l'offre de la prochaine (0111), le mois offert qui attend et les modules qui
// partent (0113), par entreprise.
export type FaitsEnPlus = { delai: Delai | null; offreSuivante: OffreSuivante | null; moisOffert?: boolean; modulesARetirer?: readonly ModuleAchete[]; aVenir?: AVenir | null; attente?: Attente | null };
export function lireEntreprises(brut: unknown, jour: string, regles: Regles, enPlus: ReadonlyMap<string, FaitsEnPlus> = new Map()): Entreprise[] {
  if (!Array.isArray(brut)) return [];
  return brut.map((x: Record<string, unknown>) => {
    const faits = { ...lireFaits((x.faits ?? {}) as Record<string, unknown>), regles, ...(enPlus.get(String(x.id)) ?? {}) };
    const o = (x.organisation ?? {}) as Record<string, unknown>;
    const p = x.proprietaire as Record<string, unknown> | null;
    return {
      id: String(x.id), raisonSociale: String(x.raisonSociale ?? ''), matricule: typeof x.matricule === 'string' ? x.matricule : null,
      active: x.active !== false, creeLe: String(x.creeLe ?? ''),
      organisation: { id: String(o.id ?? ''), type: String(o.type ?? ''), nom: String(o.nom ?? '') },
      tenuePar: typeof x.tenuePar === 'string' ? x.tenuePar : null,
      proprietaire: p && typeof p.nom === 'string' ? { nom: p.nom, email: String(p.email ?? '') } : null,
      membres: Number(x.membres ?? 0), derniereActivite: typeof x.derniereActivite === 'string' ? x.derniereActivite : null,
      pieces: Number(x.pieces ?? 0), faits, etat: etatAbonnement(faits, jour),
    };
  });
}

export type Categorie = Etat['etat'];
export const CATEGORIES: readonly Categorie[] = ['essai', 'actif', 'en_retard', 'lecture_seule', 'hors'];
export const categorie = (e: { etat: Etat }): Categorie => e.etat.etat;

// L'urgence d'un client, pour ranger la liste (« le plus urgent en haut ») : la grâce qui s'achève, la lecture seule de la
// semaine, l'essai ou l'abonnement qui finit bientôt, puis le reste.
export function urgence(e: Entreprise, jour: string): [number, number] {
  const s = e.etat;
  switch (s.etat) {
    case 'en_retard': return [0, s.jours];
    case 'lecture_seule': return joursEntre(s.depuis, jour) <= 7 ? [1, joursEntre(s.depuis, jour)] : [6, 0];
    case 'essai': return s.jours <= 7 ? [2, s.jours] : [4, s.jours];
    case 'actif': return s.jours <= 15 ? [3, s.jours] : [5, s.jours];
    default: return [7, 0];
  }
}

const comparerNoms = (a: Entreprise, b: Entreprise) => a.raisonSociale.localeCompare(b.raisonSociale, 'fr', { sensitivity: 'base' });
export function rangerParUrgence(liste: Entreprise[], jour: string): Entreprise[] {
  return [...liste].sort((a, b) => {
    const [ra, ja] = urgence(a, jour), [rb, jb] = urgence(b, jour);
    return ra - rb || ja - jb || comparerNoms(a, b);
  });
}

// Chercher un client : son nom, son matricule, son organisation, son propriétaire (nom ou adresse). Sans les accents ni
// la casse : « societe » trouve « Société ».
const plier = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function chercher(liste: Entreprise[], texte: string): Entreprise[] {
  const mots = plier(texte).split(/\s+/).filter(Boolean);
  if (!mots.length) return liste;
  return liste.filter((e) => {
    const champ = plier([e.raisonSociale, e.matricule ?? '', e.organisation.nom, e.proprietaire?.nom ?? '', e.proprietaire?.email ?? '', e.tenuePar ?? ''].join(' '));
    return mots.every((m) => champ.includes(m));
  });
}

// ── La veille du serveur (exploitation/veiller.ts, chaque minute) ────────────────────────────────────────────────────
// `regle` : la règle de la veille qui l'a vu, par sa clé. L'accueil dit ce qu'elle protège ; les commandes (`faire`) se
// lisent sur la page de l'alerte (1.390.489).
export type SuiviVeille = { titre: string; grave: boolean; faire: string; regle: string | null; depuis: string };
// `absente` : aucune veille sur ce serveur (un poste de développement) ; `silencieuse` : elle a écrit, mais plus depuis
// trop longtemps (elle ne veille plus) ; `ok` : son dernier passage est récent.
export type Veille = { etat: 'absente' } | { etat: 'silencieuse'; derniere: string } | { etat: 'ok'; derniere: string; problemes: (SuiviVeille & { cle: string })[] };
export const VEILLE_SILENCIEUSE_MIN = 5;

export function lireVeille(contenu: string | null, modifieLe: Date | null, maintenant: Date): Veille {
  if (contenu === null || modifieLe === null) return { etat: 'absente' };
  const derniere = modifieLe.toISOString();
  if (maintenant.getTime() - modifieLe.getTime() > VEILLE_SILENCIEUSE_MIN * 60_000) return { etat: 'silencieuse', derniere };
  let lu: unknown;
  try { lu = JSON.parse(contenu); } catch { return { etat: 'silencieuse', derniere }; }
  // Seuls les problèmes CONFIRMÉS (exploitation/veille.ts, `confirme`) : un service qui revient avant la seconde minute
  // n'est pas une alerte — ni à la page d'état, ni dans l'histoire que garde la base, ni ici. Un fichier qui ne compte
  // pas les relevés (`vus` absent) dit ses problèmes tels quels.
  const problemes = Object.entries(((lu as { problemes?: unknown })?.problemes ?? {}) as Record<string, Record<string, unknown>>)
    .filter(([cle, p]) => p && typeof p.titre === 'string' && confirme(cle, typeof p.vus === 'number' ? p.vus : Infinity))
    .map(([cle, p]) => ({ cle, titre: String(p.titre), grave: p.grave === true, faire: String(p.faire ?? ''), regle: regleDe(cle), depuis: String(p.depuis ?? '') }))
    .sort((a, b) => Number(b.grave) - Number(a.grave) || a.depuis.localeCompare(b.depuis));
  return { etat: 'ok', derniere, problemes };
}

// ── Le tableau du matin (§ 2.2) ──────────────────────────────────────────────────────────────────────────────────────
// L'encaissé du mois (docs/console.md C30) : un montant, ou « non mesuré » avec sa raison (C2) — sans entreprise SkanFact
// désignée, rien ne s'encaisse par la plateforme. La direction seule le lit (la route le retire pour le support).
export type Mesure = MesureEncaisse;
export type Tableau = {
  entreprises: number;
  entreprisesDeLaSemaine: number;
  essais: number;
  actifs: { total: number; essentiel: number; complet: number };
  enRetard: number;
  lectureSeule: number;
  revenusDuMois: Mesure;
  // Les demandes au support (0095) : ouvertes, celles qui attendent NOTRE réponse, et celles qui l'attendent depuis plus
  // de vingt-quatre heures — comptées par la fonction de l'écran Support (C3).
  support: { ouvertes: number; aRepondre: number; sansReponse: number; attenteMax: number | null };
  service: { etat: 'ok' } | { etat: 'problemes'; n: number; graves: number } | { etat: 'non_mesure'; raison: 'pas_de_veille' | 'veille_silencieuse'; derniere?: string };
};

// Ce que la veille dit à l'instant : la tuile de l'accueil et le pouls en haut de chaque page lisent la même chose (C3).
export const etatDuService = (veille: Veille): Tableau['service'] => (veille.etat === 'absente' ? { etat: 'non_mesure', raison: 'pas_de_veille' }
  : veille.etat === 'silencieuse' ? { etat: 'non_mesure', raison: 'veille_silencieuse', derniere: veille.derniere }
    : veille.problemes.length ? { etat: 'problemes', n: veille.problemes.length, graves: veille.problemes.filter((p) => p.grave).length } : { etat: 'ok' });

// Une entreprise inscrite ces sept derniers jours, aujourd'hui compris : la liste des clients (« ?nouvelles=1 ») montre les
// lignes qui en ont une, par cette seule règle (C3).
export const inscriteCetteSemaine = (e: Entreprise, jour: string) => e.creeLe >= plusJours(jour, -6);

// `inscriptions` : les LIGNES de la liste que la tuile ouvre (une ligne par organisation : un groupe de deux sociétés
// nouvelles en fait une), comptées par la route avec la fonction de la liste (0114 ; avant, la tuile comptait les
// entreprises, et disait 237 pour une liste de 236). Sans elle, les entreprises de la semaine.
export function tableau(liste: Entreprise[], veille: Veille, jour: string, demandes: LigneDemande[] = [], maintenant: Date = new Date(),
  revenus: Mesure = { mesure: false, raison: 'editeur_absent' }, inscriptions: number | null = null): Tableau {
  const de = (c: Categorie) => liste.filter((e) => categorie(e) === c);
  const actifs = de('actif');
  return {
    entreprises: liste.length,
    entreprisesDeLaSemaine: inscriptions ?? liste.filter((e) => inscriteCetteSemaine(e, jour)).length,
    essais: de('essai').length,
    actifs: { total: actifs.length, essentiel: actifs.filter((e) => e.faits.offre === 'essentiel').length, complet: actifs.filter((e) => e.faits.offre === 'complet').length },
    enRetard: de('en_retard').length,
    lectureSeule: de('lecture_seule').length,
    revenusDuMois: revenus,
    support: compter(demandes, maintenant),
    service: etatDuService(veille),
  };
}

// ── À décider (§ 2.1) ────────────────────────────────────────────────────────────────────────────────────────────────
// Chaque ligne dit ce qui demande une décision, et l'écran qu'elle ouvre (la fiche d'un client, le service).
// (1.390.496) Un cabinet écrit aussi au support : sa ligne mène à SA fiche. Elle menait à une fiche de client qui n'existe pas.
export type ClientDeLaDemande = { id: string; nom: string; cabinet?: true };
const clientDeLaDemande = (d: LigneDemande): ClientDeLaDemande => ({ id: d.entreprise.id, nom: d.entreprise.nom, ...(d.entreprise.cabinet ? { cabinet: true } : {}) });
export type Ligne =
  | { sorte: 'service'; ouvre: 'service'; cle: string; titre: string; faire: string; regle: string | null; depuis: string; grave: boolean }
  // 0130 : un secret à renouveler dans trente jours au plus, ou dont l'échéance est passée (jamais sa valeur).
  | { sorte: 'secret'; ouvre: 'service'; nom: string; echeance: string; jours: number }
  | { sorte: 'veille_silencieuse'; ouvre: 'service'; derniere: string }
  // 0135 : un accès d'urgence qui attend, ou qui a servi cette semaine (la direction seule) : un code remplacé sans le
  // téléphone, quelqu'un doit savoir que c'était voulu.
  | { sorte: 'urgence'; ouvre: 'equipe'; id: string; nom: string; etat: 'attend' | 'servi'; ouvertLe: string; jusqua: string; serviLe: string | null; par: string | null; machine: boolean }
  | { sorte: 'en_retard'; ouvre: 'fiche'; entreprise: { id: string; nom: string }; echeance: string; lectureSeuleLe: string; jours: number; apresEssai: boolean }
  | { sorte: 'lecture_seule'; ouvre: 'fiche'; entreprise: { id: string; nom: string }; depuis: string; raison: string }
  | { sorte: 'essai_sans_usage'; ouvre: 'fiche'; entreprise: { id: string; nom: string }; jusquAu: string; jours: number; proprietaire: { nom: string; email: string } | null }
  | { sorte: 'support'; ouvre: 'support'; demande: { id: string; numero: number; sujet: string; canal: LigneDemande['canal'] }; entreprise: ClientDeLaDemande; demandeur: string; heures: number; depuis: string; urgente: boolean }
  // 0323 : une demande reportée à aujourd'hui, à reprendre ; avec le mot de qui l'avait reportée.
  | { sorte: 'a_reprendre'; ouvre: 'support'; demande: { id: string; numero: number; sujet: string; canal: LigneDemande['canal'] }; entreprise: ClientDeLaDemande; demandeur: string; au: string; par: string | null; mot: string }
  // L'argent (0113), pour la direction : une de nos factures payée puis défaite (l'abonnement a couru sur elle), une
  // facture préparée qui attend d'être émise, un trop-perçu à rembourser ou à garder.
  // Une facture défaite par un avoir et payée quand même : une seule ligne, qui dit aussi ce qui est à rendre (`trop`).
  | { sorte: 'facture_defaite'; ouvre: 'fiche'; entreprise: { id: string; nom: string }; numero: string | null; payeeLe: string; fin: string; ecran: string;
      cause: 'avoir' | 'reglement'; trop: string | null }
  | { sorte: 'a_emettre'; ouvre: 'facture'; entreprise: { id: string; nom: string }; debut: string; fin: string; prepareLe: string; jours: number; ecran: string }
  // Un abonnement payé qui finit bientôt sans facture pour la période suivante (1.83.0) : la préparer.
  // Une offre choisie dans l'application (1.84.0, 0158), dont la facture n'est pas encore préparée.
  | { sorte: 'offre_choisie'; ouvre: 'fiche'; entreprise: { id: string; nom: string }; offre: 'essentiel' | 'complet'; periodicite: 'annuel' | 'mensuel'; le: string; par: string | null; refus: string | null; rib?: RibDuRefus }
  // La facture d'une période de cabinet que le serveur n'a pas pu faire seul (lot 3, 0172) : son motif.
  | { sorte: 'facture_cabinet'; ouvre: 'cabinet'; cabinet: { id: string; nom: string }; debut: string; le: string; motif: string; rib?: RibDuRefus }
  // L'entreprise SkanFact n'est pas désignée : UNE ligne, à la place de celles qu'elle bloque (les factures à préparer).
  | { sorte: 'designer_editeur'; ouvre: 'reglages'; bloquees: number }
  | { sorte: 'a_facturer'; ouvre: 'fiche'; entreprise: { id: string; nom: string }; jusquAu: string; jours: number; offre: 'essentiel' | 'complet'; periodicite: 'annuel' | 'mensuel' }
  | { sorte: 'trop_percu'; ouvre: 'paiements'; entreprise: { id: string; nom: string }; numero: string | null; trop: string; devise: string; annulee: boolean; ecran: string }
  // 0129 : une facture contestée qui attend sa régularisation depuis une semaine.
  | { sorte: 'contestation'; ouvre: 'fiche'; entreprise: { id: string; nom: string }; numero: string | null; ouverteLe: string; jours: number }
  // 0138 (l'audit 1.42.0 A04) : un remboursement déclaré que SkanFact n'a pas encore noté sur la facture.
  | { sorte: 'remboursement_a_noter'; ouvre: 'paiements'; entreprise: { id: string; nom: string }; numero: string | null; montant: string; le: string | null }
  // 0131 : la sortie d'un client dont le contrat a pris fin, et ce qui reste à faire pour la clore.
  | { sorte: 'sortie'; ouvre: 'fiche'; entreprise: { id: string; nom: string }; fin: string; jours: number; restantes: Etape[] }
  // 0144 : une demande d'effacement qui attend sa décision (`jours` : jusqu'à son échéance de réponse, négatif passée),
  // ou accordée et pas encore faite (le compte d'une personne, qui s'efface d'ici).
  // 0322 : un rappel que l'équipe a posé sur un client, et dont le jour est venu.
  | { sorte: 'rappel'; ouvre: 'fiche'; entreprise: Rappel['entreprise']; id: string; le: string; texte: string; par: string; jours: number }
  | { sorte: 'effacement'; ouvre: 'donnees'; id: string; ref: string; etat: 'a_decider' | 'a_faire'; echeance: string; jours: number }
  // 0145 : un partenaire en pause (jusqu'à quand), et les envois à la TTN qui ne partent plus depuis des heures.
  | { sorte: 'pause'; ouvre: 'service'; partenaire: Pause['partenaire']; jusquAu: string; motif: string }
  | { sorte: 'envois_en_panne'; ouvre: 'service'; n: number; depuis: string; heures: number }
  // 0330 : un incident ouvert, sa gravité (`niveau` : la ligne a la sienne, 0 à 3) ; `public`, la page d'état le dit aux clients.
  | { sorte: 'incident'; ouvre: 'service'; id: string; ref: string; titre: string; niveau: IncidentOuvert['gravite']; ouvertLe: string; public: boolean };
// Ce que Travaux sait de ce qui ne part pas (0145), pour qui tient le service.
export type TravauxADecider = { pauses: readonly Pause[]; enPanne: { n: number; depuis: string | null; heures: number } };
// Les périodes de cabinet refusées (0172, plateforme.console_factures_cabinet_refusees), lues prudemment : une ligne
// illisible se tait.
// (1.390.101, revue du 30/11, NCONS-6) Un refus « pas de RIB » est gardé tel qu'il a été écrit au refus ; relu ici
// contre la fiche d'AUJOURD'HUI : le RIB posé, la ligne le dit (la facture repartira d'elle-même le lendemain) au lieu de
// répéter qu'il manque ; encore absent, une seule consigne, jamais « prépare-la » à côté de « elle repartira seule ».
export type RibDuRefus = 'attend' | 'pose' | null;
const MOTIF_SANS_RIB = rendre(texteDe('abonnement.facture.sans_rib'), 'fr');
export const ribDuRefus = (m: string | null | undefined, ribPose: boolean | undefined): RibDuRefus =>
  (m && m.trim() === MOTIF_SANS_RIB ? (ribPose ? 'pose' : 'attend') : null);

export function lireCabinetsRefuses(brut: unknown): NonNullable<Argent['cabinets']>[number][] {
  if (!Array.isArray(brut)) return [];
  return brut.flatMap((x: Record<string, unknown>) => {
    const c = (x.cabinet ?? {}) as Record<string, unknown>;
    const debut = typeof x.debut === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.debut) ? x.debut : null;
    return typeof c.id === 'string' && typeof c.nom === 'string' && debut && typeof x.le === 'string' && typeof x.motif === 'string'
      ? [{ cabinet: { id: c.id, nom: c.nom }, debut, le: x.le, motif: x.motif }] : [];
  });
}

// Les offres choisies dans l'application (0158, plateforme.console_offres_choisies), lues prudemment : une ligne illisible
// ne vient pas.
export function lireChoisies(brut: unknown): NonNullable<Argent['choisies']>[number][] {
  if (!Array.isArray(brut)) return [];
  return brut.flatMap((x: Record<string, unknown>) => {
    const e = (x?.entreprise ?? {}) as Record<string, unknown>;
    if (typeof e.id !== 'string' || typeof e.nom !== 'string' || typeof x.le !== 'string') return [];
    if ((x.offre !== 'essentiel' && x.offre !== 'complet') || (x.periodicite !== 'annuel' && x.periodicite !== 'mensuel')) return [];
    // `refus` (1.119.0, 0171) : pourquoi sa facture ne s'est pas faite seule.
    return [{ entreprise: { id: e.id, nom: e.nom }, offre: x.offre, periodicite: x.periodicite, le: x.le, par: typeof x.par === 'string' ? x.par : null,
      refus: typeof x.refus === 'string' && x.refus ? x.refus : null }];
  });
}

// Ce que Paiements sait de l'argent qui attend une décision (serveur/console/paiements.ts, par ses fonctions), les
// contestations en cours (serveur/console/contestations.ts) et les sorties en cours (serveur/console/sortie.ts), la
// direction seule.
// `facturees` (1.83.0) : les factures d'abonnement préparées ou émises qui attendent encore leur paiement, par entreprise
// et premier jour de leur période (une facture payée a déjà poussé la période payée).
export type Argent = { defaites: readonly Defaite[]; aEmettre: readonly AEmettre[]; trop: readonly Trop[]; contestees?: readonly Contestation[]; sorties?: readonly Sortie[];
  facturees?: readonly { entreprise: string; debut: string }[];
  // `sansEditeur` (1.383.9) : l'entreprise SkanFact n'est pas désignée — rien ne se facture tant qu'elle manque. `cabinetsSansEditeur` (1.390.471) : les
  // cabinets dont la facture l'attend (plateforme.factures_en_attente_d_editeur) ; le facturier ne les a jamais essayés, aucune ligne ne les disait.
  sansEditeur?: boolean;
  cabinetsSansEditeur?: readonly string[];
  // `choisies` (1.84.0) : les offres choisies dans l'application qui attendent leur facture.
  choisies?: readonly { entreprise: { id: string; nom: string }; offre: 'essentiel' | 'complet'; periodicite: 'annuel' | 'mensuel'; le: string; par: string | null; refus?: string | null }[];
  // `cabinets` (lot 3, 0172) : les périodes de cabinet qui ne se sont pas facturées seules, et pourquoi.
  cabinets?: readonly { cabinet: { id: string; nom: string }; debut: string; le: string; motif: string }[];
  // (1.390.101, NCONS-6) La fiche de l'entreprise SkanFact porte-t-elle son RIB AUJOURD'HUI (plateforme.console_editeur) ?
  ribPose?: boolean };
// Une facture préparée attend d'être émise : au-delà de deux jours, elle demande un geste (l'émettre, ou la supprimer).
export const A_EMETTRE_JOURS = 2;
// Un abonnement payé se facture avant sa fin (1.83.0, recette du 20/10/2026) : trente jours avant pour une année (la
// facture part avant le rappel des quinze jours), dix pour un mois (sinon un mensuel serait toujours « à facturer »).
export const A_FACTURER_JOURS = { annuel: 30, mensuel: 10 } as const;

// « A servi » n'a qu'une définition (0114, plateforme.pieces_creees) : une pièce créée dans l'entreprise — un devis, une
// facture, un achat de son dossier, ou une pièce faite par le serveur ou l'API (une vente, un ticket, un achat). La liste
// des clients (« à appeler ») et « À décider » la lisent toutes deux ici.
export const aServi = (e: Pick<Entreprise, 'pieces'>) => e.pieces > 0;
// Un essai qui finit dans trois jours sans avoir servi.
export const ESSAI_SANS_USAGE_JOURS = 3;
export const LECTURE_SEULE_DE_LA_SEMAINE = 7;

// La ligne d'une demande reportée (0323) : à son jour, à reprendre ; avant, l'accueil la garde parmi les reportées (accueil.ts).
export const aReprendre = (d: LigneDemande): Extract<Ligne, { sorte: 'a_reprendre' }> => ({ sorte: 'a_reprendre', ouvre: 'support', demande: { id: d.id, numero: d.numero, sujet: d.sujet, canal: d.canal },
  entreprise: clientDeLaDemande(d), demandeur: d.demandeur.nom, au: d.report?.au ?? '', par: d.report?.par ?? null, mot: d.report?.motif ?? '' });
// Qui lit quoi : la technique, le service seulement ; le support, les clients seulement ; la direction, tout. Une demande
// au support sans réponse depuis vingt-quatre heures passe juste après un service grave : un client attend, et la
// promesse (« dans la journée ») est déjà tenue en retard ; la plus ancienne d'abord.
// L'argent (`argent`) : la direction seule, et pour les entreprises de la liste (la fiche passe la sienne).
export function aDecider(liste: Entreprise[], veille: Veille, jour: string, role: RoleConsole, demandes: LigneDemande[] = [], maintenant: Date = new Date(),
  argent: Argent | null = null, secrets: readonly SecretLu[] = [], urgences: readonly AccesUrgence[] = [], effacements: readonly Effacement[] = [],
  travaux: TravauxADecider | null = null, partants: readonly string[] = [], rappels: readonly Rappel[] = [], incidents: readonly IncidentOuvert[] = []): Ligne[] {
  const lignes: [number, number, Ligne][] = [];
  // Les demandes d'effacement (0144) : la direction seule décide et efface. Sans réponse à son échéance, juste après un
  // service grave ; sinon, la plus proche de son échéance d'abord.
  if (role === 'direction') {
    for (const d of effacements) {
      const etat = etatEffacement(d);
      if (etat !== 'a_decider' && etat !== 'a_faire') continue;
      const jours = joursEntre(jour, d.echeance);
      lignes.push([etat === 'a_decider' && jours < 0 ? 0.9 : etat === 'a_decider' ? 2.9 : 2.95, jours, { sorte: 'effacement', ouvre: 'donnees', id: d.id, ref: d.ref, etat, echeance: d.echeance, jours }]);
    }
  }
  // Les accès d'urgence (0135) : la direction seule ; juste après un service grave, le plus récent d'abord.
  if (role === 'direction') {
    for (const a of urgences) {
      if (a.etat !== 'attend' && a.etat !== 'servi') continue;
      lignes.push([0.3, -Date.parse(a.serviLe ?? a.ouvertLe), { sorte: 'urgence', ouvre: 'equipe', id: a.id, nom: a.nom, etat: a.etat, ouvertLe: a.ouvertLe, jusqua: a.jusqua,
        serviLe: a.serviLe, par: a.par, machine: a.machine }]);
    }
  }
  const service = role !== 'support';
  const clients = role !== 'technique';
  if (role === 'direction' && argent) {
    const ici = new Set(liste.map((e) => e.id));
    // Une facture payée puis annulée par un avoir a aussi un trop-perçu : c'est le même événement, une seule décision.
    const tropDe = new Map(argent.trop.map((t) => [t.piece, t.trop]));
    const defaites = new Set(argent.defaites.map((d) => d.piece));
    for (const d of argent.defaites) {
      if (ici.has(d.entreprise.id)) lignes.push([1.5, 0, { sorte: 'facture_defaite', ouvre: 'fiche', entreprise: d.entreprise, numero: d.numero, payeeLe: d.payeeLe, fin: d.fin, ecran: d.ecran,
        cause: d.cause, trop: tropDe.get(d.piece) ?? null }]);
    }
    for (const a of argent.aEmettre) {
      // Le jour de Tunis où elle a été préparée (un instant n'est pas un jour).
      const instant = new Date(a.prepareLe);
      if (!ici.has(a.entreprise.id) || Number.isNaN(instant.getTime())) continue;
      const le = aujourdhuiATunis(instant);
      const jours = joursEntre(le, jour);
      if (jours >= A_EMETTRE_JOURS) lignes.push([2.5, -jours, { sorte: 'a_emettre', ouvre: 'facture', entreprise: a.entreprise, debut: a.debut, fin: a.fin, prepareLe: le, jours, ecran: a.ecran }]);
    }
    for (const t of argent.trop) {
      if (ici.has(t.entreprise.id) && !defaites.has(t.piece)) lignes.push([3.5, 0, { sorte: 'trop_percu', ouvre: 'paiements', entreprise: t.entreprise, numero: t.numero, trop: t.trop, devise: t.devise, annulee: t.annulee, ecran: t.ecran }]);
    }
    for (const c of enCours(argent.contestees ?? [])) {
      const jours = joursDAttente(c, jour);
      if (ici.has(c.entreprise.id) && jours >= CONTESTATION_JOURS) {
        lignes.push([3, -jours, { sorte: 'contestation', ouvre: 'fiche', entreprise: c.entreprise, numero: c.numero, ouverteLe: aujourdhuiATunis(new Date(c.ouverteLe)), jours }]);
      }
    }
    for (const c of aRapprocher(argent.contestees ?? [])) {
      const r = c.close?.rapprochement;
      if (ici.has(c.entreprise.id) && r) lignes.push([3.1, 0, { sorte: 'remboursement_a_noter', ouvre: 'paiements', entreprise: c.entreprise, numero: c.numero, montant: r.montant, le: r.le }]);
    }
    for (const x of argent.sorties ?? []) {
      if (!x.entreprise || !ici.has(x.entreprise.id) || !x.contrat.fin || !sortieADecider(x, jour)) continue;
      const jours = joursEntre(x.contrat.fin, jour);
      lignes.push([3.2, -jours, { sorte: 'sortie', ouvre: 'fiche', entreprise: x.entreprise, fin: x.contrat.fin, jours, restantes: restantes(x) }]);
    }
    // Le renouvellement (1.83.0) : un abonnement payé, non résilié, qui finit dans les jours de sa périodicité sans facture
    // pour la période qui suit ; un client qui part n'en reçoit pas.
    const partent = new Set((argent.sorties ?? []).filter((x) => !x.close && x.entreprise).map((x) => x.entreprise?.id));
    // Une offre choisie dans l'application (1.84.0) : sa facture se prépare sur elle ; elle tient lieu de « à facturer ».
    const choisies = new Set<string>();
    for (const c of argent.choisies ?? []) {
      if (!ici.has(c.entreprise.id) || partent.has(c.entreprise.id)) continue;
      choisies.add(c.entreprise.id);
      lignes.push([2.4, Date.parse(c.le), { sorte: 'offre_choisie', ouvre: 'fiche', entreprise: c.entreprise, offre: c.offre, periodicite: c.periodicite, le: c.le, par: c.par, refus: c.refus ?? null, rib: ribDuRefus(c.refus, argent.ribPose) }]);
    }
    for (const c of argent.cabinets ?? []) lignes.push([2.45, Date.parse(c.le), { sorte: 'facture_cabinet', ouvre: 'cabinet', cabinet: c.cabinet, debut: c.debut, le: c.le, motif: c.motif, rib: ribDuRefus(c.motif, argent.ribPose) }]);
    for (const e of liste) {
      const s = e.etat;
      if (s.etat !== 'actif' || s.resilie || partent.has(e.id) || choisies.has(e.id) || s.jours < 0 || s.jours > A_FACTURER_JOURS[s.periodicite]) continue;
      if ((argent.facturees ?? []).some((f) => f.entreprise === e.id && f.debut > s.jusquAu)) continue;
      lignes.push([2.6, s.jours, { sorte: 'a_facturer', ouvre: 'fiche', entreprise: { id: e.id, nom: e.raisonSociale }, jusquAu: s.jusquAu, jours: s.jours, offre: s.offre, periodicite: s.periodicite }]);
    }
    // Sans entreprise SkanFact désignée, aucune de ces factures ne peut se préparer : les lignes qu'on ne peut pas
    // régler cèdent la place à UNE ligne qui dit quoi faire d'abord (issue 5, CONSOLE-13).
    if (argent.sansEditeur) {
      const BLOQUEES = new Set(['a_facturer', 'offre_choisie', 'facture_cabinet']);
      const dits = new Set((argent.cabinets ?? []).map((c) => c.cabinet.id));
      const bloquees = lignes.filter(([, , l]) => BLOQUEES.has(l.sorte)).length + (argent.cabinetsSansEditeur ?? []).filter((c) => !dits.has(c)).length;
      for (let i = lignes.length - 1; i >= 0; i--) if (BLOQUEES.has((lignes[i] as [number, number, Ligne])[2].sorte)) lignes.splice(i, 1);
      // (1.390.471) Même quand rien n'attend encore : c'est la première chose à faire, et l'accueil disait « Rien ne demande de décision ».
      lignes.push([2.4, 0, { sorte: 'designer_editeur', ouvre: 'reglages', bloquees }]);
    }
  }
  // Un incident ouvert (0330) : des clients le sentent. Majeur ou critique, il passe devant tout, avant ce que la veille voit ; mineur, juste avant ce qu'elle voit de moins grave.
  if (service) incidents.forEach((i, k) => lignes.push([i.gravite === 'mineur' ? 1.9 : -1, k, { sorte: 'incident', ouvre: 'service', id: i.id, ref: i.ref, titre: i.titre, niveau: i.gravite, ouvertLe: i.ouvertLe, public: i.public }]));
  if (service && veille.etat === 'silencieuse') lignes.push([0, 0, { sorte: 'veille_silencieuse', ouvre: 'service', derniere: veille.derniere }]);
  if (service && veille.etat === 'ok') {
    for (const p of veille.problemes) lignes.push([p.grave ? 0 : 2, 0, { sorte: 'service', ouvre: 'service', ...p }]);
  }
  // Ce qui ne part pas (0145), pour qui tient le service : des envois à la TTN en panne depuis des heures passent juste
  // après un service grave ; un partenaire en pause se rappelle, avec son heure de reprise.
  if (service && travaux) {
    if (travaux.enPanne.n > 0 && travaux.enPanne.depuis) {
      lignes.push([0.6, 0, { sorte: 'envois_en_panne', ouvre: 'service', n: travaux.enPanne.n, depuis: travaux.enPanne.depuis, heures: travaux.enPanne.heures }]);
    }
    for (const p of travaux.pauses) {
      if (p.enCours && Date.parse(p.jusquAu) > maintenant.getTime()) lignes.push([2.7, Date.parse(p.jusquAu), { sorte: 'pause', ouvre: 'service', partenaire: p.partenaire, jusquAu: p.jusquAu, motif: p.motif }]);
    }
  }
  // Les secrets (0130), pour qui tient le service : en retard juste après un service grave, bientôt après les autres.
  if (service) {
    for (const s of secrets) {
      if ((s.etat === 'en_retard' || s.etat === 'bientot') && s.echeance && s.jours !== null) {
        lignes.push([s.etat === 'en_retard' ? 0.8 : 2.8, s.jours, { sorte: 'secret', ouvre: 'service', nom: s.nom, echeance: s.echeance, jours: s.jours }]);
      }
    }
  }
  if (clients) {
    for (const d of demandes) {
      const e = etatDe(d, maintenant);
      // Une demande urgente (une caisse arrêtée) se décide dès qu'elle arrive ; les autres, passé leur délai.
      const urgente = d.priorite === 'urgente';
      if ((e.etat === 'nouvelle' || e.etat === 'a_repondre') && (urgente || e.sansReponse)) {
        lignes.push([urgente ? 0.4 : 0.5, -e.heures, { sorte: 'support', ouvre: 'support', demande: { id: d.id, numero: d.numero, sujet: d.sujet, canal: d.canal },
          entreprise: clientDeLaDemande(d), demandeur: d.demandeur.nom, heures: e.heures, depuis: e.attendDepuis, urgente }]);
      }
      if (e.etat === 'a_reprendre') lignes.push([2.1, 0, aReprendre(d)]);
    }
  }
  // Un rappel vient à son jour, et reste jusqu'à « C'est fait » (0322) : le plus ancien d'abord, avant ce qui se prépare.
  if (clients) {
    for (const r of rappels) {
      const jours = joursEntre(r.le, jour);
      if (jours >= 0) lignes.push([2.2, -jours, { sorte: 'rappel', ouvre: 'fiche', entreprise: r.entreprise, id: r.id, le: r.le, texte: r.texte, par: r.par, jours }]);
    }
  }
  // Un client dont la sortie est ouverte (0131) ne reçoit plus les lignes de son échéance (la facturer, le relancer) :
  // la ligne de sa sortie dit ce qui reste, et sa fiche ne propose pas de le facturer au moment où il part. Le support, qui ne
  // lit pas la sortie, ne le relance pas non plus (`partants` : qui s'en va, rien d'autre ; 0320).
  const sortants = new Set([...partants, ...(role === 'direction' ? (argent?.sorties ?? []).filter((x) => !x.close && x.entreprise).map((x) => x.entreprise?.id) : [])]);
  if (clients) {
    for (const e of liste) {
      if (sortants.has(e.id)) continue;
      const s = e.etat;
      const qui = { id: e.id, nom: e.raisonSociale };
      // Son offre est choisie et sa facture attend chez nous : la ligne « offre choisie » le dit déjà, rien ne se ferme.
      if (s.etat === 'en_retard' && !s.attend) lignes.push([1, s.jours, { sorte: 'en_retard', ouvre: 'fiche', entreprise: qui, echeance: s.echeance, lectureSeuleLe: s.lectureSeuleLe, jours: s.jours, apresEssai: s.apresEssai }]);
      // Une suspension est une décision de SkanFact : elle n'a pas à revenir ici.
      else if (s.etat === 'lecture_seule' && s.raison !== 'suspendu' && joursEntre(s.depuis, jour) < LECTURE_SEULE_DE_LA_SEMAINE) {
        lignes.push([3, joursEntre(s.depuis, jour), { sorte: 'lecture_seule', ouvre: 'fiche', entreprise: qui, depuis: s.depuis, raison: s.raison }]);
      } else if (s.etat === 'essai' && s.jours <= ESSAI_SANS_USAGE_JOURS && !aServi(e)) {
        lignes.push([4, s.jours, { sorte: 'essai_sans_usage', ouvre: 'fiche', entreprise: qui, jusquAu: s.jusquAu, jours: s.jours, proprietaire: e.proprietaire }]);
      }
    }
  }
  return lignes.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , l]) => l);
}
