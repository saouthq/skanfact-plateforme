// Les routes du cabinet (brique 36 ; docs/cabinet.md). Deux côtés :
//   - le cabinet : le créer, son portefeuille, accepter ou arrêter un mandat, créer un dossier tenu,
//     confier un dossier à un collaborateur. Ce sont des gestes de la PERSONNE (ils ne portent pas
//     sur une entreprise) : la base vérifie elle-même, dans chaque fonction, qui est associé ;
//   - l'entreprise : voir son cabinet, le choisir (par son code), changer le périmètre, arrêter le
//     mandat (le propriétaire seul, geste socle.cabinet.choisir).
// Chaque changement d'un mandat se trace chez l'entreprise : elle voit qui a fait quoi (03 § 3.4).

import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { z } from 'zod';
import { versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import { enTantQue, requetes, type Transaction } from '../base.ts';
import type { Contexte } from '../connexion.ts';
import { motif, rendre, t } from '../../textes/index.ts';
import './textes.ts';

// Une valeur JSON écrite avec ses clés triées à chaque niveau (deux contenus égaux s'écrivent pareil, quel que soit l'ordre).
const canonique = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
};
import { enMots, envoyerInvitation, etatVu, lienApplication, lienComptable, lienDossier, noterAEnvoyer, roleDansLaPhrase } from '../invitation-courriel.ts';
import { matriculeCanonique, refusDuMatricule } from '../matricule.ts';
import { PERIODE_REVISION, REVISION } from './revision.ts';
import { facturerCabinetBientot } from '../abonnement/cabinet.ts';
import { reecrireToutLeBrouillard } from '../compta/porte.ts';

const uuid = z.string().uuid();
// (1.370.0) Le nom du dossier d'exemple : un texte, rangé avec les autres.
const nomExemple = () => rendre(t('cabinet.exemple.nom'), 'fr');
const champInvalide = (champ: string, raison: ReturnType<typeof t>) => ({ statut: 400 as const, corps: { motif: motif('commun.champ_invalide', { champ, raison }), champ } });
const PERIMETRES = ['comptabilite', 'declarations', 'saisie_achats', 'paie'] as const;
const perimetre = z.array(z.enum(PERIMETRES)).min(1).max(4).refine((p) => new Set(p).size === p.length, { message: 'cabinet.champ.perimetre' })
  // (1.388.60, issue 22, ROLE-2) Les déclarations se préparent depuis la balance et les écritures : sans la comptabilité, le
  // cabinet ne lirait rien de ce qu'il faut déclarer. Le mandat ne se fait pas, en le disant (tous ses chemins passent ici).
  .refine((p) => !p.includes('declarations') || p.includes('comptabilite'), { message: 'cabinet.champ.perimetre_declarations' });
const ROLES_SUR_DOSSIER = ['supervision', 'revision', 'saisie', 'paie'] as const;
// Les rôles d'une personne au cabinet (0030) : associé, collaborateur, assistant de saisie.
const ROLES_AU_CABINET = ['supervision', 'revision', 'saisie'] as const;
const introuvable = { statut: 404 as const, corps: { motif: motif('commun.introuvable') } };
// Les champs de la fiche d'un dossier au cabinet : cette liste, et rien d'autre (0020). Les
// honoraires en millimes (jamais de nombre à virgule en base).
const texte = (max: number) => z.string().max(max);
// Une relance notée (brique 38 bis, C15) : son instant (en millisecondes), son moyen, les mois qu'elle
// réclamait, une note ; les cinquante dernières, comme la v10.
const RELANCE = z.object({
  at: z.number().int().min(0).max(8_640_000_000_000_000), via: z.enum(['email', 'tel', 'whatsapp', 'conversation', 'autre']),
  months: z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).max(120), note: texte(500),
}).strict();
// Un abonnement du dossier (brique 51) : un guide qui revient tous les N mois, depuis une date, pour un
// montant (texte décimal au millime, jamais un nombre à virgule en base) ; `faites` porte les mois déjà
// écrits, pour que rejouer ne double rien.
const JOUR_OU_RIEN = z.string().regex(/^(\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))?$/);
const ABONNEMENT = z.object({
  id: z.string().min(1).max(40), nom: texte(120), guideId: z.string().max(40), actif: z.boolean(), depuis: JOUR_OU_RIEN, jusqua: JOUR_OU_RIEN,
  tousLesMois: z.number().int().min(1).max(12), montant: z.string().regex(/^\d{1,12}(\.\d{1,3})?$/), piece: texte(40), libelle: texte(200),
  faites: z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).max(600),
}).strict();
// Les taux de la paie qui s'écartent du barème pour un type de contrat (brique 55) : en pour cent, en
// texte décimal à quatre décimales au plus (celles du barème qu'un bulletin fige) ; une case absente suit
// le barème, et le CDI le suit toujours (la v10, compta.js, regimeDuContrat).
const TAUX_POUR_CENT = z.string().regex(/^(100(\.0{1,4})?|\d{1,2}(\.\d{1,4})?)$/);
// (1.69.0) Les heures d'un mois complet, qui font le prix d'une heure supplémentaire (208 = 26 jours de 8 heures ; 173,33
// pour 40 heures par semaine) : en texte décimal, deux décimales au plus, de 1 à 400.
const HEURES_DU_MOIS = z.string().regex(/^\d{1,3}(\.\d{1,2})?$/).refine((v) => Number(v) >= 1 && Number(v) <= 400);
// (1.70.0) Le droit annuel aux congés payés d'un dossier tenu, en jours ouvrables (18 au barème : À VÉRIFIER avec la
// convention collective du client) : en texte décimal, deux décimales au plus, de 1 à 60.
const JOURS_DE_DEPART = z.string().regex(/^\d{1,3}(\.\d{1,2})?$/).refine((v) => Number(v) <= 365);
const JOURS_DE_CONGE = z.string().regex(/^\d{1,2}(\.\d{1,2})?$/).refine((v) => Number(v) >= 1 && Number(v) <= 60);
const REGIME_DE_CONTRAT = z.object({
  cnssEmployee: TAUX_POUR_CENT, cnssEmployer: TAUX_POUR_CENT, accidentRate: TAUX_POUR_CENT, tfpRate: TAUX_POUR_CENT,
  foprolosRate: TAUX_POUR_CENT, solidarity: TAUX_POUR_CENT, sansIrpp: z.literal(true),
}).partial().strict();
const CONTRATS_A_REGIME = ['cdd', 'saisonnier', 'civp', 'sivp', 'karama', 'stage', 'autre'] as const;
const FICHE = z.object({
  email: texte(200), phone: texte(40), contact: texte(200), note: texte(2000), archived: z.boolean(),
  from: z.string().regex(/^(\d{4}-\d{2})?$/), regime: texte(40), tvaPeriod: texte(20),
  // (1.390.271, essai « Cabinet » n° 8) Le dernier mois que le comptable d'avant a déjà déclaré : rien n'est réclamé jusque-là.
  declareAvant: z.string().regex(/^(\d{4}-\d{2})?$/),
  fees: z.number().int().min(0).max(1_000_000_000_000), cnssEmployeur: texte(40), cnssCode: texte(10),
  // (1.72.0) L'adresse et le gérant du client : en tête et au bas de ses documents (le bulletin, les documents du personnel).
  adresse: texte(300), gerant: texte(200),
  // (1.169.0) Ce que la liste des Dossiers montre sous chaque nom et chaque contact : sa forme, sa ville, la fonction du contact.
  forme: texte(40), ville: texte(80), fonction: texte(80), activite: texte(80),
  // (1.175.0) Qui paie ses déclarations : « client » quand il les paie lui-même (les Échéances), vide sinon.
  paieDecl: z.enum(['', 'client']),
  relances: z.array(RELANCE).max(50),
  // Le compte bancaire du dossier, sa banque, et l'écart de jours du rapprochement (brique 40, C21).
  banque: z.object({ compte: z.string().regex(/^(\d{1,12})?$/), banque: texte(60), jours: z.number().int().min(0).max(30).nullable() }).partial().strict(),
  // Le dernier journal de saisie du dossier, celui que la grille reprend (brique 50).
  dernierJournal: z.string().regex(/^[A-Z0-9]{0,5}$/),
  // (1.210.0) Les fournisseurs que le cabinet ne vérifie plus pièce par pièce (la Saisie, « Ne plus me faire vérifier »).
  sansVerifier: z.array(z.string().min(1).max(200)).max(200),
  // (1.390.275) Le code de chaque tiers dans l'ancien logiciel du dossier (Sage…), repris de sa balance des tiers : le FEC le porte.
  codesTiers: z.record(z.string().min(1).max(200), z.string().regex(/^[0-9A-Za-z._-]{1,40}$/)).refine((o) => Object.keys(o).length <= 5000),
  // (1.390.281) Le plan comptable du cabinet pour ce dossier (numéro → intitulé), repris de son ancien logiciel.
  planCabinet: z.record(z.string().regex(/^[0-9][0-9A-Za-z]{0,19}$/), z.string().min(1).max(120)).refine((o) => Object.keys(o).length <= 5000),
  // (1.390.282) Le compte du cabinet pour chaque rôle (clients, fournisseurs, banque…) : les écritures préparées l'écrivent.
  rolesCabinet: z.record(z.string().regex(/^[a-zA-Z]{2,30}$/), z.string().regex(/^[0-9][0-9A-Za-z]{0,19}$/)).refine((o) => Object.keys(o).length <= 40),
  // Les abonnements du dossier (brique 51).
  abonnements: z.array(ABONNEMENT).max(50),
  // Les taux par contrat de la paie du dossier (brique 55), et les taux propres à l'entreprise (1.66.0) :
  // l'accident du travail (selon l'activité), la TFP (1 % ou 2 %), le FOPROLOS ; un taux absent suit le barème.
  // (1.69.0) Les heures supplémentaires du pointage : les heures d'un mois complet et jusqu'à trois majorations (%) ;
  // aucune n'est écrite d'avance, une majoration absente ne paraît pas dans la grille. (1.70.0) Le droit annuel aux congés
  // payés : absent, il suit le barème.
  paie: z.object({
    regimesContrat: z.partialRecord(z.enum(CONTRATS_A_REGIME), REGIME_DE_CONTRAT),
    accidentRate: TAUX_POUR_CENT.optional(), tfpRate: TAUX_POUR_CENT.optional(), foprolosRate: TAUX_POUR_CENT.optional(),
    heuresMois: HEURES_DU_MOIS.optional(), hsMaj1: TAUX_POUR_CENT.optional(), hsMaj2: TAUX_POUR_CENT.optional(), hsMaj3: TAUX_POUR_CENT.optional(),
    leaveDaysPerYear: JOURS_DE_CONGE.optional(),
    // (1.390.97, CALCP-6) Le préavis (jours calendaires) et l'indemnité de licenciement (jours de salaire par année
    // d'ancienneté), comme les réglages de la paie de l'entreprise. À VÉRIFIER : le Code du travail et la convention.
    preavisJours: JOURS_DE_DEPART.optional(), indemniteJoursParAn: JOURS_DE_DEPART.optional(),
    // (1.246.0) Qui l'a réglé, quand, et d'après quel dossier : écrit par le SERVEUR quand la paie change (ce que le poste
    // envoie ici est remplacé) ; `copieDe` (un dossier du portefeuille) ne se garde pas tel quel, il devient son nom.
    regle: z.object({ le: z.string().max(40), par: z.string().max(200), copieDe: z.string().max(300).optional() }).strict().optional(),
    copieDe: uuid.optional(),
  }).strict(),
}).partial().strict();
// Les réglages du cabinet (0023, C21) : cette liste, et rien d'autre. L'association des colonnes d'un
// relevé PAR BANQUE (le rang de chaque colonne), et les mots retenus (un mot d'un libellé → le compte
// proposé), pour tous ses clients.
const COLONNE = z.number().int().min(0).max(200);
const REGLAGES = z.object({
  banques: z.record(z.string().min(1).max(60), z.object({ date: COLONNE, libelle: COLONNE, montant: COLONNE, debit: COLONNE, credit: COLONNE, reference: COLONNE,
    // (1.375.0) Les titres du fichier qui a fait naître le modèle : il ne vaut que pour un fichier qui les porte.
    titres: z.array(z.string().max(120)).max(200) }).partial().strict())
    .refine((o) => Object.keys(o).length <= 50, { message: 'cabinet.champ.banques' }),
  // (1.209.0, maquette « les règles ») Une règle peut se borner à un sens (débit : l'argent sort ; crédit : il entre) et à
  // un montant au plus (en millimes, un entier), et séparer la TVA d'après son taux et son compte (À VÉRIFIER : le compte
  // de TVA récupérable). Sans ces champs, elle reste ce qu'elle était : le mot du libellé, le compte.
  libelles: z.array(z.object({
    motif: z.string().min(1).max(40), compte: z.string().regex(/^\d{1,12}$/),
    sens: z.enum(['debit', 'credit']).optional(),
    auPlusMillimes: z.number().int().positive().max(1e15).optional(),
    tva: z.object({ taux: TAUX_POUR_CENT, compte: z.string().regex(/^\d{1,12}$/) }).strict().optional(),
  }).strict()).max(500),
  // (1.208.0) Les taux de retenue à la source que la Banque reconnaît, en %, au millime (une ligne payée au net de sa
  // retenue). Absents, rien ne se reconnaît ainsi : la règle inconnue ne fait rien. Les taux en vigueur : À VÉRIFIER.
  tauxRetenue: z.array(TAUX_POUR_CENT).max(20),
  // La forme d'un montant copié pour le portail (l'onglet Déclaration, brique 41).
  formatCopie: z.enum(['point', 'virgule', 'millimes']),
  // Le modèle de liasse du cabinet (brique 41 ter) : ses rubriques, celles de la v10.
  liasse: z.array(z.object({
    id: z.string().min(1).max(20), etat: z.enum(['bilan-actif', 'bilan-passif', 'resultat']), label: z.string().min(1).max(200),
    comptes: z.array(z.string().regex(/^\d{1,12}$/)).max(100), signe: z.union([z.literal(1), z.literal(-1)]),
    deduit: z.boolean(), charge: z.boolean(), resultat: z.boolean(), deuxSens: z.boolean(),
  }).strict()).max(300),
  // La fiche et les réglages du Cabinet v10 (brique 47) : l'adresse et le téléphone du cabinet, le jour
  // des relances, les jours des échéances, la saisie, le thème, les régimes, les échéances pointées.
  email: z.string().max(200).regex(/^([^\s@]+@[^\s@]+\.[^\s@]+)?$/, { message: 'cabinet.champ.email' }),
  phone: texte(40),
  relanceDay: z.number().int().min(1).max(28),
  // (1.197.0) Le jour du mois suivant où les pièces d'un client doivent être là (« Quand les pièces arrivent »).
  seuilPieces: z.number().int().min(1).max(31),
  deadlines: z.object({ tvaDay: z.number().int().min(1).max(31), cnssDay: z.number().int().min(1).max(31), tvaDayPP: z.number().int().min(1).max(31).optional() }).strict().nullable(),
  saisie: z.object({
    journalParDefaut: z.string().regex(/^[A-Z]{0,6}$/), dateComplete: z.boolean(), validerParLot: z.boolean(),
    touches: z.object({ ligneSuivante: texte(30), solder: texte(30), recopier: texte(30), dupliquer: texte(30), valider: texte(30) }).strict(),
    regleLe: texte(40).optional(),
  }).strict().nullable(),
  theme: z.enum(['light', 'dark', 'auto']),
  depots: z.array(z.string().regex(/^[a-z-]+@\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)).max(5000),
  regimes: z.array(z.object({
    id: z.string().trim().min(1).max(40), label: z.string().trim().min(1).max(80), tva: z.enum(['', 'mensuelle', 'trimestrielle', 'aucune']), cnss: z.boolean(),
    annuelles: z.array(z.object({ id: z.string().trim().min(1).max(40), label: z.string().trim().min(1).max(120), mois: z.number().int().min(1).max(12), jour: z.number().int().min(1).max(31) }).strict()).max(30),
  }).strict()).max(50),
  // Les guides d'écritures du cabinet (brique 50) : une pièce type (son nom, son journal, ses lignes),
  // que la saisie propose. Un montant ou un taux s'écrit en texte décimal (jamais un nombre à virgule
  // en base) ; vide, la ligne prend son montant ailleurs (la base, le solde) ou se tape.
  guides: z.array(z.object({
    id: z.string().min(1).max(40), nom: z.string().trim().min(1).max(120), journal: z.string().regex(/^[A-Z0-9]{1,5}$/),
    lignes: z.array(z.object({
      compte: z.string().regex(/^\d{1,12}$/), libelle: texte(200), sens: z.enum(['debit', 'credit']),
      montant: z.string().regex(/^(\d{1,12}(\.\d{1,3})?)?$/), taux: z.string().regex(/^(\d{1,4}(\.\d{1,6})?)?$/), base: z.boolean(), solde: z.boolean(),
      base2: z.literal(true).optional(), // (1.390.285) le second montant tapé à la saisie : la part carte d'un Z
    }).strict()).min(2).max(40),
  }).strict()).max(200),
  // La méthode de révision du cabinet (brique 44) : le questionnaire de fin d'exercice (soixante
  // questions au plus, comme la v10) et ses cycles (vides : les sept que la v10 propose).
  questionnaire: z.array(z.object({ question: z.string().trim().min(1).max(500) }).strict()).max(60),
  cycles: z.array(z.object({
    id: z.string().trim().min(1).max(40), label: z.string().trim().min(1).max(80), prefixes: z.array(z.string().regex(/^\d{1,12}$/)).min(1).max(50),
  }).strict()).max(30),
}).partial().strict();

// Les réglages de la direction : seul un associé les change (le reste est le travail de chacun).
const REGLAGES_DE_DIRECTION = ['email', 'phone', 'relanceDay', 'seuilPieces', 'deadlines', 'regimes', 'guides', 'questionnaire', 'cycles', 'liasse', 'tauxRetenue'] as const;

const tracer = (tx: Transaction, entreprise: string, geste: string, objet: string, avant: unknown, apres: unknown) =>
  tx.query('select socle.tracer($1, $2, $3, $4, $5, $6)', [entreprise, geste, 'mandat', objet, avant === null ? null : JSON.stringify(avant), apres === null ? null : JSON.stringify(apres)]);

// Le mandat nommé, s'il est bien de ce cabinet (et visible : la sécurité par ligne le dit).
async function mandatDuCabinet(tx: Transaction, cabinet: string, mandat: string) {
  if (!uuid.safeParse(cabinet).success || !uuid.safeParse(mandat).success) return null;
  return await requetes(tx).selectFrom('socle.mandat').select(['id', 'entreprise', 'statut', 'perimetre'])
    .where('id', '=', mandat).where('cabinet', '=', cabinet).executeTakeFirst() ?? null;
}
// Le mandat en cours d'une entreprise (proposé ou actif).
async function mandatEnCours(tx: Transaction, entreprise: string) {
  return await requetes(tx).selectFrom('socle.mandat').select(['id', 'cabinet', 'statut', 'perimetre', 'debut'])
    .where('entreprise', '=', entreprise).where('statut', 'in', ['propose', 'actif']).executeTakeFirst() ?? null;
}

// (1.390.354, essai B n° 1 et n° 97) Les comptes du cabinet appliqués à une comptabilité confiée (0272) : quand ils
// changent (le cabinet les règle, le mandat commence, finit ou perd la comptabilité), tout le brouillard de l'entreprise
// les suit, comme quand elle change son propre plan. Les écritures validées ne bougent pas.
const comptesDuCabinet = async (tx: Transaction, entreprise: string) =>
  canonique((await tx.query('select socle.comptes_du_cabinet($1) r', [entreprise])).rows[0]?.r ?? null);
async function suivreLesComptesDuCabinet(tx: Transaction, entreprise: string, avant: string) {
  if (await comptesDuCabinet(tx, entreprise) !== avant) await reecrireToutLeBrouillard(tx, entreprise);
}
// Le cabinet qui arrête le mandat ne voit plus rien du dossier une fois arrêté : le brouillard reprend le plan de
// l'entreprise AVANT, pendant que le cabinet y a encore accès (la base ignore ses comptes le temps de cette réécriture).
async function rendreLePlanALEntreprise(tx: Transaction, entreprise: string) {
  const avant = await comptesDuCabinet(tx, entreprise);
  if (avant === 'null') return;
  await tx.query(`select set_config('app.sans_comptes_cabinet', '1', true)`);
  await reecrireToutLeBrouillard(tx, entreprise);
  await tx.query(`select set_config('app.sans_comptes_cabinet', '', true)`);
}

export function routesCabinet(ctx: Contexte): Route<never>[] {
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };

  // ── Le cabinet ─────────────────────────────────────────────────────────────────────────────
  ajouter({
    methode: 'POST', chemin: '/cabinets', geste: 'compte.cabinet.creer',
    // (1.373.0) Deux caractères au moins : un cabinet nommé « C » (une frappe perdue) se lisait ensuite chez ses clients.
    corps: z.object({ nom: z.string().trim().min(2).max(200) }),
    traiter: async ({ corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const r = (await tx.query('select * from socle.creer_cabinet($1)', [corps.nom])).rows[0] as { cabinet: string; code: string };
      return { statut: 201, corps: { id: r.cabinet, code: r.code } };
    },
  });

  // Mes cabinets, et mes rôles dans chacun.
  ajouter({
    methode: 'GET', chemin: '/cabinets', geste: 'compte.cabinets.voir',
    traiter: async (_r, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const r = await tx.query(`select o.id, o.nom, o.code_cabinet code, o.code_exige "codeExige", m.roles from socle.organisation o
        join socle.membre m on m.organisation = o.id and m.utilisateur = socle.moi() and m.actif
        where o.type = 'cabinet' order by o.nom, o.id`);
      return { corps: { cabinets: r.rows } };
    },
  });

  // Le portefeuille : tous les dossiers pour un associé (et les mandats qui attendent son accord),
  // ceux qui lui sont confiés pour un collaborateur.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/portefeuille', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const r = await tx.query('select * from socle.portefeuille($1)', [params.cabinet]);
      // (1.370.0) Le dossier d'exemple se dit : l'écran le marque, et rien ne lui est réclamé.
      const exemples = new Set((await tx.query('select socle.dossiers_exemple($1) id', [params.cabinet])).rows.map((x) => x.id as string));
      // Où joindre un client sur SkanFact (1.76.0) : l'adresse e-mail et le téléphone de SA fiche société, que le mandat
      // actif laisse lire (socle.coordonnees_de_mes_clients : ces champs seuls, la fiche entière reste fermée), et le nom de la
      // personne qui a confié le dossier (1.390.493, 0331 : une relance dit « Bonjour Elyes ») ; le
      // Cabinet les montrait « à renseigner » et les faisait retaper (recette du 20/10/2026). Rien pour un dossier tenu (sa
      // fiche est celle du cabinet) ni pour un mandat qui attend.
      const clients = r.rows.filter((d) => !d.tenu && d.statut === 'actif').map((d) => d.entreprise as string);
      const coordonnees = new Map((clients.length ? (await tx.query(`select entreprise, email, telephone, contact
          from socle.coordonnees_de_mes_clients() where entreprise = any($1::uuid[])`, [clients])).rows : [])
        .map((x) => [x.entreprise as string, { email: String(x.email ?? ''), telephone: String(x.telephone ?? ''), contact: String(x.contact ?? '') }]));
      // (1.362.5) La période que le client a clôturée chez lui (socle.cloture_de_mes_clients, 0213) : le cabinet lui
      // réclamait encore les mois qu'il venait de déclarer finis. Le jour seul, et quand il a été posé ; un jour
      // impossible ne sort pas.
      const jourValide = (v: string) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
        if (!m) return false;
        const j = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
        return j.getUTCMonth() === Number(m[2]) - 1 && j.getUTCDate() === Number(m[3]);
      };
      const clotures = new Map((clients.length ? (await tx.query(`select entreprise, jusqua, le
          from socle.cloture_de_mes_clients() where entreprise = any($1::uuid[])`, [clients])).rows : [])
        .filter((x) => jourValide(String(x.jusqua ?? '')))
        .map((x) => [x.entreprise as string, { jusqua: String(x.jusqua), le: x.le ? (x.le as Date).toISOString() : null }]));
      return {
        corps: {
          dossiers: r.rows.map((d) => ({
            mandat: d.mandat, entreprise: d.entreprise, raisonSociale: d.raison_sociale, matriculeFiscal: d.matricule_fiscal,
            statut: d.statut, perimetre: d.perimetre, debut: d.debut, tenu: d.tenu, role: d.role,
            ...(exemples.has(d.entreprise) ? { exemple: true } : {}),
            ...(coordonnees.has(d.entreprise) ? { coordonnees: coordonnees.get(d.entreprise) } : {}),
            ...(clotures.has(d.entreprise) ? { clotureClient: clotures.get(d.entreprise) } : {}),
          })),
        },
      };
    },
  });

  // Les mois des dossiers (brique 38) : pour chaque dossier dont la personne lit les livres, chaque
  // mois qui a des écritures — combien, combien au brouillard, le chiffre d'affaires (comptes 70) et
  // le dernier mouvement. C'est ce que le tableau du portefeuille compte, à la place des paquets.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/mois', geste: 'compte.cabinets.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const depuis = query.depuis ?? '';
      if (!/^\d{4}-\d{2}-01$/.test(depuis)) {
        return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'depuis', raison: t('cabinet.champ.depuis') }), champ: 'depuis' } };
      }
      const r = await tx.query('select * from compta.mois_du_portefeuille($1, $2::date) order by entreprise, mois', [params.cabinet, depuis]);
      return {
        corps: {
          mois: (r.rows as { entreprise: string; mois: string; ecritures: string; brouillards: string; ca: string; dernier: Date | null }[]).map((x) => ({
            entreprise: x.entreprise, mois: x.mois, ecritures: Number(x.ecritures), brouillards: Number(x.brouillards),
            ca: versTexte(BigInt(x.ca), 3), dernier: x.dernier,
          })),
        },
      };
    },
  });

  // (1.244.0) La paie d'un mois de tous les dossiers (la maquette « paiedossiers », docs/paie.md) : pour chaque dossier actif
  // du portefeuille dont la personne fait la paie (le périmètre « paie » du mandat, et le rôle Paie ou la supervision), ses salariés en poste ce mois-là, le
  // pointage reçu (salariés pointés), et ses bulletins du mois, étape par étape : envoyés pour accord, approuvés par le
  // client (bon à payer), vérifiés, validés, remis, payés. Une seule lecture pour tout le portefeuille ; la sécurité par
  // ligne de `socle.dossier_v10` (0151) dit encore ce que la personne lit. Rien n'est inventé : un dossier sans paie n'a
  // pas de ligne, un compte vide vaut zéro.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/paie', geste: 'compte.cabinets.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      // Qui n'est pas du cabinet n'apprend même pas qu'il existe.
      if (!(await tx.query('select exists (select 1 from socle.mes_organisations() o where o = $1) v', [params.cabinet])).rows[0].v) return introuvable;
      const mois = query.mois ?? '';
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) {
        return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'mois', raison: t('cabinet.champ.mois') }), champ: 'mois' } };
      }
      const [an, mo] = mois.split('-').map(Number) as [number, number];
      const premier = `${mois}-01`, dernier = new Date(Date.UTC(an, mo, 0)).toISOString().slice(0, 10);
      const r = await tx.query(`with p as (
          select f.entreprise, f.raison_sociale, f.tenu from socle.portefeuille($1) f
           where f.statut = 'actif' and f.entreprise in (select socle.mes_entreprises_au_perimetre('paie'))
             -- Les rôles du geste « paie.dossier.voir » (serveur/paie/gestes.ts) : la paie et la supervision. La base laisse
             -- lire la paie d'un dossier à tout membre affecté (la porte trie, dossier par dossier) ; ici, la lecture est en
             -- lot : le tri se fait dans la requête, sur les rôles de la personne pour chaque dossier (0281 : la paie en plus).
             and socle.mes_roles(f.entreprise) && array['paie', 'supervision']),
        d as (select v.entreprise, v.collection, v.contenu from socle.dossier_v10 v
           where v.entreprise in (select entreprise from p) and (v.collection in ('employees', 'payslips', 'timesheets', 'pointageVersions')
             or (v.collection = '_racine' and v.cle = 'pointageOuverts')))
        select p.entreprise, p.raison_sociale, p.tenu, socle.mode_de_paie(p.entreprise) mode,
          count(*) filter (where d.collection = 'employees' and coalesce(d.contenu->>'active', 'true') <> 'false'
            and coalesce(d.contenu->>'hireDate', '') <= $3 and coalesce(nullif(d.contenu->>'endDate', ''), $2) >= $2) salaries,
          -- (1.390.457) Des horaires posés d'avance (« La semaine ») ne font pas un mois pointé (planSeul, compta-semaine.js).
          count(*) filter (where d.collection = 'timesheets' and d.contenu->>'year' = $4 and d.contenu->>'month' = $5
            and not (d.contenu ? 'prevu' and not exists (select 1 from jsonb_each(d.contenu - array['id', 'employeeId', 'year', 'month', 'prevu']) k
              where k.value not in ('{}'::jsonb, 'null'::jsonb, '""'::jsonb)))) pointes,
          -- (1.330.0) Le mois validé par le client (0205) : chacun y est pointé, même présent à ses horaires, sans grille.
          coalesce(bool_or(d.collection = 'pointageVersions' and d.contenu->>'ym' = $6), false)
            and not coalesce(bool_or(d.collection = '_racine' and d.contenu ? $6), false) valide,
          count(*) filter (where d.collection = 'payslips' and d.contenu->>'year' = $4 and d.contenu->>'month' = $5) bulletins,
          count(*) filter (where d.collection = 'payslips' and d.contenu->>'year' = $4 and d.contenu->>'month' = $5 and coalesce(d.contenu->>'pourAccordLe', '') <> '') envoyes,
          count(*) filter (where d.collection = 'payslips' and d.contenu->>'year' = $4 and d.contenu->>'month' = $5 and coalesce(d.contenu->>'bonAPayerLe', '') <> '') approuves,
          count(*) filter (where d.collection = 'payslips' and d.contenu->>'year' = $4 and d.contenu->>'month' = $5 and coalesce(d.contenu->>'verifieLe', '') <> '') verifies,
          count(*) filter (where d.collection = 'payslips' and d.contenu->>'year' = $4 and d.contenu->>'month' = $5 and coalesce(d.contenu->>'valideLe', '') <> '') valides,
          count(*) filter (where d.collection = 'payslips' and d.contenu->>'year' = $4 and d.contenu->>'month' = $5 and coalesce(d.contenu->>'remisLe', '') <> '') remis,
          count(*) filter (where d.collection = 'payslips' and d.contenu->>'year' = $4 and d.contenu->>'month' = $5 and coalesce(d.contenu->>'paidDate', '') <> '') payes
        from p left join d on d.entreprise = p.entreprise
        group by p.entreprise, p.raison_sociale, p.tenu
        order by p.raison_sociale collate "C", p.entreprise`, [params.cabinet, premier, dernier, String(an), String(mo), mois]);
      return {
        corps: {
          mois,
          dossiers: (r.rows as { entreprise: string; raison_sociale: string; tenu: boolean; mode: unknown; salaries: string; pointes: string; valide: boolean; bulletins: string;
            envoyes: string; approuves: string; verifies: string; valides: string; remis: string; payes: string }[]).map((x) => ({
            entreprise: x.entreprise, nom: x.raison_sociale, tenu: x.tenu, mode: x.mode ?? null,
            salaries: Number(x.salaries), pointes: x.valide ? Math.max(Number(x.pointes), Number(x.salaries)) : Number(x.pointes), bulletins: Number(x.bulletins), envoyes: Number(x.envoyes),
            approuves: Number(x.approuves), verifies: Number(x.verifies), valides: Number(x.valides), remis: Number(x.remis), payes: Number(x.payes),
          })),
        },
      };
    },
  });

  // (1.390.385, essai du cabinet, N40) « J'ai reçu un chèque de 10 408,264, c'est qui ? » : un montant, un numéro de pièce ou
  // le nom d'un tiers, cherché dans les livres de tous les dossiers que la personne tient, la plus récente d'abord. `montant`
  // en millimes ; `entier` : tapé sans décimales, il vaut pour toute sa partie entière (la règle de la recherche d'un livre).
  // (1.390.391) La réponse est la LIGNE trouvée, son tiers et son montant : une balance d'ouverture à trois clients répondait
  // « 8 000 » par le premier nom de l'alphabet et le total de l'écriture. Le total ne se rend que pour une pièce, ou le tiers
  // de l'écriture entière. Sans accents, et chaque mot séparément, comme la recherche d'un livre (compta-1.js).
  const TROUVEES = 12;
  const plie = (x: string) => `replace(replace(translate(lower(${x}), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸ', 'aaaaaaceeeeiiiinooooouuuuyyaaaaaaceeeeiiiinooooouuuuyy'), 'œ', 'oe'), 'æ', 'ae')`;
  const plier = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/recherche', geste: 'compte.cabinets.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const q = (query.q ?? '').trim().replace(/\s+/g, ' '), montant = query.montant ?? '';
      if (q.length < 3 || q.length > 80) return champInvalide('q', t('cabinet.champ.recherche'));
      if (montant && !/^[1-9]\d{0,14}$/.test(montant)) return champInvalide('montant', t('cabinet.champ.montant_cherche'));
      // Un montant tapé avec son espace (« 8 000 ») reste d'un seul tenant : ses deux bouts se trouvent dans trop de pièces.
      const mots = (montant ? [plier(q)] : plier(q).split(' ')).map((m) => `%${m.replace(/[\\%_]/g, '\\$&')}%`);
      const bas = montant || null, haut = montant && query.entier === '1' ? String(BigInt(montant) + 999n) : bas;
      const r = await tx.query(`with p as materialized (
          select f.entreprise, f.raison_sociale from socle.portefeuille($1) f where f.statut = 'actif'
             and socle.mes_roles(f.entreprise) && array['saisie', 'revision', 'supervision']),
        noms as materialized (
          select n from (select distinct l.tiers_libelle n from compta.ligne l where l.entreprise in (select entreprise from p) and l.tiers_libelle is not null) d
           where ${plie('n')} like all ($2::text[])),
        trouve as (
          select l.ecriture id, l.tiers_libelle tiers, case when l.tiers_libelle is null then 2 else 1 end rang,
                 coalesce(max(greatest(l.debit, l.credit)) filter (where greatest(l.debit, l.credit) between $3::bigint and $4::bigint), sum(greatest(l.debit, l.credit))) montant
            from compta.ligne l where l.entreprise in (select entreprise from p)
             and (l.debit between $3::bigint and $4::bigint or l.credit between $3::bigint and $4::bigint or l.tiers_libelle in (select n from noms))
           group by l.ecriture, l.tiers_libelle
          union all
          select e.id, null, 3, null from compta.ecriture e where e.entreprise in (select entreprise from p)
             and (${plie('e.piece')} like all ($2::text[])
               or e.tiers in (select i.id from socle.tiers i where i.entreprise in (select entreprise from p) and ${plie('i.raison_sociale')} like all ($2::text[])))),
        -- D'une écriture trouvée de plusieurs façons, la plus précise : la ligne d'un tiers, sinon la ligne, sinon l'écriture.
        juste as (select x.*, min(x.rang) over (partition by x.id) mieux from trouve x)
        select e.id, e.entreprise, p.raison_sociale dossier, to_char(e.date_ecriture, 'YYYY-MM-DD') "date", e.journal, e.piece, e.libelle, e.statut,
          coalesce(j.montant, (select sum(l.debit) from compta.ligne l where l.ecriture = e.id))::text total,
          -- Le tiers de l'écriture entière, quand elle n'en a qu'un.
          coalesce(j.tiers, (select case count(distinct l.tiers_libelle) when 0 then (select i.raison_sociale from socle.tiers i where i.id = e.tiers) when 1 then min(l.tiers_libelle) end
            from compta.ligne l where l.ecriture = e.id)) tiers
          from juste j join compta.ecriture e on e.id = j.id join p on p.entreprise = e.entreprise
         where j.rang = j.mieux
         order by e.date_ecriture desc, e.id desc, j.montant desc, j.tiers limit ${TROUVEES + 1}`, [params.cabinet, mots, bas, haut]);
      return { corps: { ecritures: r.rows.slice(0, TROUVEES), plus: r.rows.length > TROUVEES } };
    },
  });

  // La production du portefeuille (brique 48 ; docs/cabinet.md, C38) : ce que le Cabinet v10 rangeait
  // dans l'index de chaque livre (cabstore.js, productionDuLivre), compté pour tous les dossiers en une
  // fois — par mois, les écritures (hors à-nouveaux), validées et au brouillard, qui y a fait le dernier
  // geste et quand ; les déclarations (déposée ou non) ; les révisions d'un mois (arrêtée ou non) ; et
  // les exercices ouverts. Tout est lu, rien n'est coché à la main ; la sécurité par ligne dit qui lit.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/production', geste: 'compte.cabinets.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const depuis = query.depuis ?? '';
      if (!/^\d{4}-\d{2}-01$/.test(depuis)) {
        return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'depuis', raison: t('cabinet.champ.depuis') }), champ: 'depuis' } };
      }
      const portefeuille = `select p.entreprise from socle.portefeuille($1) p where p.statut = 'actif'`;
      // Une connexion, une requête à la fois.
      const mois = await tx.query(`select e.entreprise, to_char(e.date_ecriture, 'YYYY-MM') mois, count(*) ecritures,
            count(*) filter (where e.statut = 'validee') validees, count(*) filter (where e.statut = 'brouillard') brouillards,
            (array_agg(coalesce(u.nom, '') order by greatest(e.cree_le, e.validee_le) desc, e.id desc))[1] qui,
            max(greatest(e.cree_le, e.validee_le)) depuis
          from compta.ecriture e left join socle.utilisateur u on u.id = coalesce(e.validee_par, e.saisie_par)
          where e.entreprise in (${portefeuille}) and e.date_ecriture >= $2::date and e.journal <> 'AN'
          group by e.entreprise, to_char(e.date_ecriture, 'YYYY-MM') order by 1, 2`, [params.cabinet, depuis]);
      // (1.168.0) Ce que les Échéances montrent ligne par ligne : préparée, déposée, payée, par qui, et ce qu'elle fait payer
      // (la case « à décaisser », en millimes ; null si la case ne se sait pas).
      const declarations = await tx.query(`select d.entreprise, d.periode, d.deposee_le is not null deposee, d.preparee_le, coalesce(pp.nom, '') preparee_par,
            to_char(d.deposee_le, 'YYYY-MM-DD') deposee_le, coalesce(dp.nom, '') deposee_par, to_char(d.payee_le, 'YYYY-MM-DD') payee_le, coalesce(d.cases->>'total', d.cases->>'aDecaisser') montant
          from compta.declaration d
          left join socle.utilisateur pp on pp.id = d.preparee_par left join socle.utilisateur dp on dp.id = d.deposee_par
          where d.entreprise in (${portefeuille}) and d.periode >= to_char($2::date, 'YYYY-MM') order by 1, 2`, [params.cabinet, depuis]);
      const revisions = await tx.query(`select entreprise, periode, contenu->>'faite' = 'true' faite from cabinet.revision
          where cabinet = $1 and entreprise in (${portefeuille}) and periode ~ '^[0-9]{4}-[0-9]{2}$' and periode >= to_char($2::date, 'YYYY-MM') order by 1, 2`, [params.cabinet, depuis]);
      // Employeur, mois par mois (brique 54, C44) : un mois dont une écriture (hors à-nouveaux ; une écriture
      // contre-passée et son miroir ne comptent pas) touche les salaires (640) ou la CNSS (4531) — les comptes par défaut de la paie de la
      // v10 (compta.js, moisEmployeur). Un bulletin écrit toujours son écriture de paie : elle y est.
      const employeurs = await tx.query(`select e.entreprise, to_char(e.date_ecriture, 'YYYY-MM') mois,
            bool_or(l.compte like '640%' or l.compte like '4531%') employeur
          from compta.ecriture e join compta.ligne l on l.ecriture = e.id
          where e.entreprise in (${portefeuille}) and e.date_ecriture >= $2::date and e.journal <> 'AN' and e.origine_type <> 'contre_passation'
            and not exists (select 1 from compta.ecriture k where k.entreprise = e.entreprise and k.origine_type = 'contre_passation' and k.origine = e.id)
          group by e.entreprise, to_char(e.date_ecriture, 'YYYY-MM') order by 1, 2`, [params.cabinet, depuis]);
      const exercices = await tx.query(`select entreprise, annee, to_char(du, 'YYYY-MM-DD') du, to_char(au, 'YYYY-MM-DD') au, clos_le is not null clos from compta.exercice
          where entreprise in (${portefeuille}) and au >= $2::date order by 1, 2`, [params.cabinet, depuis]);
      return {
        corps: {
          mois: (mois.rows as { entreprise: string; mois: string; ecritures: string; validees: string; brouillards: string; qui: string; depuis: Date }[]).map((x) => ({
            entreprise: x.entreprise, mois: x.mois, ecritures: Number(x.ecritures), validees: Number(x.validees), brouillards: Number(x.brouillards),
            qui: x.qui, depuis: x.depuis.toISOString(),
          })),
          declarations: (declarations.rows as { entreprise: string; periode: string; deposee: boolean; preparee_le: Date; preparee_par: string; deposee_le: string | null;
            deposee_par: string; payee_le: string | null; montant: string | null }[]).map((d) => ({
            entreprise: d.entreprise, periode: d.periode, deposee: d.deposee, prepareeLe: d.preparee_le.toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }), preparePar: d.preparee_par,
            deposeeLe: d.deposee_le, deposeePar: d.deposee_par, payeeLe: d.payee_le, montant: d.montant,
          })),
          revisions: revisions.rows as { entreprise: string; periode: string; faite: boolean }[],
          exercices: exercices.rows as { entreprise: string; annee: number; du: string; au: string; clos: boolean }[],
          employeurs: employeurs.rows as { entreprise: string; mois: string; employeur: boolean }[],
        },
      };
    },
  });

  // (1.196.0) Le Tableau de bord, onglets Révision et Bilans (maquette docs/maquettes/cabinet/tableau-de-bord.html) : ce que la
  // révision lit dans chaque livre du portefeuille, sans rien cocher à la main. Pour chaque dossier : sa dernière écriture,
  // le dernier relevé de banque entièrement rapproché, le solde du compte d'attente (471, en millimes), le crédit de TVA
  // reporté par sa dernière déclaration (et depuis quand), les écritures au brouillard ; puis, pour l'exercice demandé,
  // ses étapes lues : l'inventaire saisi, la révision de l'année arrêtée, la liasse préparée, la clôture.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/revue', geste: 'compte.cabinets.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const annee = Number(query.annee ?? '');
      if (!Number.isInteger(annee) || annee < 1900 || annee > 2999) return champInvalide('annee', t('cabinet.champ.annee'));
      const portefeuille = `select p.entreprise from socle.portefeuille($1) p where p.statut = 'actif'`;
      const livres = await tx.query(`select e.entreprise, to_char(max(e.date_ecriture) filter (where e.journal <> 'AN'), 'YYYY-MM-DD') derniere,
            count(*) filter (where e.statut = 'brouillard') brouillards
          from compta.ecriture e where e.entreprise in (${portefeuille}) group by e.entreprise`, [params.cabinet]);
      const attente = await tx.query(`select l.entreprise, sum(l.debit - l.credit)::text solde from compta.ligne l
          where l.entreprise in (${portefeuille}) and l.compte like '471%' group by l.entreprise`, [params.cabinet]);
      // Un relevé compte comme rapproché quand chacune de ses lignes a son écriture.
      // (1.390.236, essai A du 12/07/2028) Rapprochée jusqu'à la veille de la plus ancienne ligne encore sans écriture, quel
      // que soit son relevé : un relevé d'une ligne rapproché le 12/07 disait « Banque rapprochée au 12/07 » devant celui du
      // 10/07, pas traité.
      const banque = await tx.query(`select r.entreprise, count(*) releves,
            to_char(least(max(r.au) filter (where not exists (select 1 from compta.releve_ligne rl where rl.releve = r.id
              and not exists (select 1 from compta.rapprochement x where x.releve_ligne = rl.id))),
              (select min(rl.date_operation) - 1 from compta.releve_ligne rl where rl.entreprise = r.entreprise
                and not exists (select 1 from compta.rapprochement x where x.releve_ligne = rl.id))), 'YYYY-MM-DD') rapproche
          from compta.releve r where r.entreprise in (${portefeuille}) group by r.entreprise`, [params.cabinet]);
      const tva = await tx.query(`select d.entreprise, d.periode, d.cases->>'creditAReporter' credit from compta.declaration d
          where d.entreprise in (${portefeuille}) and d.periode >= to_char(now() - interval '3 years', 'YYYY-MM') order by 1, 2`, [params.cabinet]);
      const exercices = await tx.query(`select x.entreprise, to_char(x.du, 'YYYY-MM-DD') du,
            to_char(x.clos_le at time zone 'Africa/Tunis', 'YYYY-MM-DD') clos,
            (select to_char(i.date_inventaire, 'YYYY-MM-DD') from compta.inventaire i where i.entreprise = x.entreprise and i.annee = x.annee) inventaire,
            exists (select 1 from compta.annuel a where a.entreprise = x.entreprise and a.annee = x.annee) liasse,
            coalesce((select r.contenu->>'faite' = 'true' from cabinet.revision r where r.cabinet = $1 and r.entreprise = x.entreprise
              and r.periode = x.annee::text), false) revisee
          from compta.exercice x where x.entreprise in (${portefeuille}) and x.annee = $2`, [params.cabinet, annee]);
      // (1.197.0) Quand les pièces arrivent : pour chacun des sept derniers mois, le dernier moment où une pièce du client
      // y est entrée (une vente, un encaissement, un achat, un règlement fournisseur, un relevé de banque).
      const arrivees = await tx.query(`select x.entreprise, x.mois, to_char(max(x.le) at time zone 'Africa/Tunis', 'YYYY-MM-DD') le from (
            select e.entreprise, to_char(e.date_ecriture, 'YYYY-MM') mois, e.cree_le le from compta.ecriture e
              where e.entreprise in (${portefeuille}) and e.origine_type in ('vente', 'encaissement', 'achat', 'reglement_fournisseur')
                and e.date_ecriture >= (date_trunc('month', now() at time zone 'Africa/Tunis') - interval '7 months')::date
            union all
            select r.entreprise, to_char(r.au, 'YYYY-MM'), r.importe_le from compta.releve r
              where r.entreprise in (${portefeuille}) and r.au >= (date_trunc('month', now() at time zone 'Africa/Tunis') - interval '7 months')::date
          ) x group by 1, 2`, [params.cabinet]);
      // (1.338.0) Les pièces que le client envoie sans écriture : une photo par « Mon comptable », ou une pièce que le cabinet
      // a déposée pour lui (WhatsApp, e-mail, papier). Elles arrivent aussi : un client qui n'envoie que des photos se disait
      // « aucune pièce depuis 5 mois » pendant que ses pièces attendaient dans « Pièces reçues ». Le mois, celui où le cabinet
      // l'a rangée, sinon rien : l'écran le déduit par la règle du classeur. Une jumelle (« en double ») n'arrive pas deux fois.
      const pieces = await tx.query(`select x.entreprise, x.mois, to_char(x.le at time zone 'Africa/Tunis', 'YYYY-MM-DD') le from (
            select m.entreprise, m.mois_classeur mois, m.ecrit_le le from messagerie.message m
              where m.cabinet = $1 and m.cote = 'entreprise' and m.fichier is not null and m.entreprise in (${portefeuille})
                and m.classee_raison is distinct from 'double' and m.ecrit_le >= now() - interval '9 months'
            union all
            select d.entreprise, d.periode, d.depose_le from cabinet.document d
              where d.cabinet = $1 and d.rubrique = 'piece' and d.remplace_par is null and d.entreprise in (${portefeuille})
                and d.classee_raison is distinct from 'double' and d.depose_le >= now() - interval '9 months'
          ) x`, [params.cabinet]);
      // Le crédit de TVA : celui que reporte la DERNIÈRE déclaration, et le premier mois de la suite de crédits qui y mène.
      const credits = new Map<string, { montant: string; depuis: string; periode: string }>();
      const parDossier = new Map<string, { periode: string; credit: number }[]>();
      for (const d of tva.rows as { entreprise: string; periode: string; credit: string | null }[]) {
        const l = parDossier.get(d.entreprise) ?? [];
        l.push({ periode: d.periode, credit: Number(d.credit ?? 0) || 0 });
        parDossier.set(d.entreprise, l);
      }
      for (const [ent, l] of parDossier) {
        const der = l[l.length - 1];
        if (!der || der.credit <= 0) continue;
        let i = l.length - 1;
        while (i > 0 && (l[i - 1]?.credit ?? 0) > 0) i--;
        credits.set(ent, { montant: String(Math.round(der.credit)), depuis: l[i]?.periode ?? der.periode, periode: der.periode });
      }
      const parEnt = <T extends { entreprise: string }>(rows: T[]) => new Map(rows.map((r) => [r.entreprise, r]));
      const L = parEnt(livres.rows as { entreprise: string; derniere: string | null; brouillards: string }[]);
      const A = parEnt(attente.rows as { entreprise: string; solde: string }[]);
      const B = parEnt(banque.rows as { entreprise: string; releves: string; rapproche: string | null }[]);
      const ids = (await tx.query(portefeuille, [params.cabinet])).rows as { entreprise: string }[];
      return {
        corps: {
          annee,
          dossiers: ids.map(({ entreprise }) => ({
            entreprise,
            derniere: L.get(entreprise)?.derniere ?? null,
            // (CABPORTEFEUILLE-15) Un dossier sans aucune écriture n'est pas « soldé » : l'écran doit pouvoir le dire.
            livre: L.has(entreprise),
            brouillards: Number(L.get(entreprise)?.brouillards ?? 0),
            attente: A.get(entreprise)?.solde ?? '0',
            releves: Number(B.get(entreprise)?.releves ?? 0),
            rapproche: B.get(entreprise)?.rapproche ?? null,
            credit: credits.get(entreprise) ?? null,
          })),
          exercices: exercices.rows as { entreprise: string; du: string; clos: string | null; inventaire: string | null; liasse: boolean; revisee: boolean }[],
          arrivees: arrivees.rows as { entreprise: string; mois: string; le: string }[],
          pieces: pieces.rows as { entreprise: string; mois: string | null; le: string }[],
        },
      };
    },
  });

  // Le dossier d'exemple du cabinet (1.370.0 ; 0214) : un dossier tenu que le serveur seul marque « exemple », hors
  // abonnement, un à la fois. Le serveur le crée ; le Cabinet le remplit par ses gestes ordinaires (modules/socle/
  // ecrans/cabinet/exemple.js) ; le retirer arrête son mandat et ferme l'entreprise, livres compris.
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/exemple', geste: 'compte.cabinet.gerer', corps: z.object({}).strict(),
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const id = (await tx.query('select socle.creer_dossier_exemple($1, $2) id', [params.cabinet, nomExemple()])).rows[0].id as string;
      await tracer(tx, id, 'cabinet.exemple.charger', id, null, { cabinet: params.cabinet });
      return { statut: 201, corps: { entreprise: id, raisonSociale: nomExemple() } };
    },
  });
  ajouter({
    methode: 'DELETE', chemin: '/cabinets/:cabinet/exemple', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const n = Number((await tx.query('select socle.retirer_dossier_exemple($1) n', [params.cabinet])).rows[0].n);
      return { corps: { retires: n } };
    },
  });

  // Un dossier tenu : un client qui n'est pas (encore) sur SkanFact (03 § 3.5).
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/dossiers', geste: 'compte.cabinet.gerer',
    corps: z.object({
      raisonSociale: z.string().trim().min(1).max(200),
      // Écrit comme on le recopie : le serveur le garde sous sa forme lisible (serveur/matricule.ts ; E4).
      matriculeFiscal: z.string().max(40).optional(),
      // Sa fiche (vérification du Cabinet), écrite dans la même transaction : refusée, rien n'est créé.
      fiche: FICHE.optional(),
    }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui || !uuid.safeParse(params.cabinet).success) return introuvable;
      const matricule = matriculeCanonique(corps.matriculeFiscal);
      if (matricule === undefined) return refusDuMatricule(corps.matriculeFiscal);
      const id = (await tx.query('select socle.creer_dossier_tenu($1, $2, $3) id', [params.cabinet, corps.raisonSociale, matricule])).rows[0].id as string;
      await tracer(tx, id, 'cabinet.dossier_tenu.creer', id, null, { cabinet: params.cabinet, raisonSociale: corps.raisonSociale });
      if (corps.fiche) {
        const fiche = corps.fiche as Record<string, unknown> & { paie?: Record<string, unknown> };
        if (fiche.paie) {
          delete fiche.paie.copieDe;
          const par = String((await tx.query('select coalesce(nom, \'\') nom from socle.utilisateur where id = $1', [qui.utilisateur])).rows[0]?.nom ?? '');
          fiche.paie.regle = { le: new Date().toISOString(), par };
        }
        await requetes(tx).insertInto('cabinet.fiche').values({ cabinet: params.cabinet ?? '', entreprise: id, contenu: JSON.stringify(fiche), modifie_par: qui.utilisateur }).execute();
      }
      // Au-delà des dossiers gratuits, la facture de l'abonnement du cabinet part dans la minute (1.120.0).
      facturerCabinetBientot(ctx, params.cabinet ?? '');
      return { statut: 201, corps: { entreprise: id } };
    },
  });
  // Le nom et le matricule d'un dossier tenu (brique 57, 0033) : un associé les corrige ; ceux d'un
  // client sur SkanFact sont les siens. Un matricule vide retire le matricule.
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/dossiers/:dossier', geste: 'compte.cabinet.gerer',
    corps: z.object({
      raisonSociale: z.string().trim().min(1).max(200),
      matriculeFiscal: z.string().max(40),
    }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      const dossier = params.dossier ?? '';
      const matricule = matriculeCanonique(corps.matriculeFiscal);
      if (matricule === undefined) return refusDuMatricule(corps.matriculeFiscal);
      const avant = (await tx.query('select socle.renommer_dossier_tenu($1, $2, $3, $4) avant', [params.cabinet, dossier, corps.raisonSociale, matricule])).rows[0].avant;
      await tracer(tx, dossier, 'cabinet.dossier_tenu.renommer', dossier, avant, { raisonSociale: corps.raisonSociale, matriculeFiscal: matricule });
      return { corps: { entreprise: dossier } };
    },
  });

  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/mandats/:mandat/accepter', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const d = await mandatDuCabinet(tx, params.cabinet ?? '', params.mandat ?? '');
      if (!d) return introuvable;
      const avant = await comptesDuCabinet(tx, d.entreprise);
      const entreprise = (await tx.query('select socle.accepter_mandat($1) e', [d.id])).rows[0].e as string;
      await suivreLesComptesDuCabinet(tx, entreprise, avant);
      await tracer(tx, entreprise, 'cabinet.mandat.accepter', d.id, { statut: d.statut }, { statut: 'actif' });
      return { corps: { entreprise, statut: 'actif' } };
    },
  });

  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/mandats/:mandat/arreter', geste: 'compte.cabinet.gerer',
    // (1.390.123, revue du 30/11, PONT-4) Un motif facultatif : un refus d'un clic laissait le client devant une page vierge.
    corps: z.object({ motif: z.string().trim().max(300).optional() }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const d = await mandatDuCabinet(tx, params.cabinet ?? '', params.mandat ?? '');
      if (!d) return introuvable;
      // Tracé AVANT : une fois le mandat arrêté, le cabinet ne voit plus l'entreprise. Le motif voyage dans la trace : c'est
      // elle que la page « Mon comptable » du client relit (GET /mandat, `refus`).
      await tracer(tx, d.entreprise, 'cabinet.mandat.arreter', d.id, { statut: d.statut }, { statut: 'termine', ...(corps.motif ? { motif: corps.motif } : {}) });
      await rendreLePlanALEntreprise(tx, d.entreprise);
      await tx.query('select socle.arreter_mandat($1)', [d.id]);
      return { corps: { statut: 'termine' } };
    },
  });

  // Confier un dossier à un membre de l'équipe, avec son rôle sur ce dossier ; le reprendre.
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/mandats/:mandat/affectations/:membre', geste: 'compte.cabinet.gerer',
    corps: z.object({ role: z.enum(ROLES_SUR_DOSSIER) }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const d = await mandatDuCabinet(tx, params.cabinet ?? '', params.mandat ?? '');
      if (!d || !uuid.safeParse(params.membre).success) return introuvable;
      await tx.query('select socle.confier_dossier($1, $2, $3)', [d.id, params.membre, corps.role]);
      if (d.statut === 'actif') await tracer(tx, d.entreprise, 'cabinet.dossier.confier', d.id, null, { membre: params.membre, role: corps.role });
      return { corps: { membre: params.membre, role: corps.role } };
    },
  });
  ajouter({
    methode: 'DELETE', chemin: '/cabinets/:cabinet/mandats/:mandat/affectations/:membre', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const d = await mandatDuCabinet(tx, params.cabinet ?? '', params.mandat ?? '');
      if (!d || !uuid.safeParse(params.membre).success) return introuvable;
      if (d.statut === 'actif') await tracer(tx, d.entreprise, 'cabinet.dossier.reprendre', d.id, { membre: params.membre }, null);
      await tx.query('select socle.reprendre_dossier($1, $2)', [d.id, params.membre]);
      return { corps: { membre: params.membre } };
    },
  });

  // ── La fiche du dossier au cabinet (0020) ───────────────────────────────────────────────────
  // Toutes les fiches des dossiers que la personne voit (la sécurité par ligne le décide).
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/fiches', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const r = await requetes(tx).selectFrom('cabinet.fiche').select(['entreprise', 'contenu', 'revision'])
        .where('cabinet', '=', params.cabinet ?? '').orderBy('entreprise').execute();
      return { corps: { fiches: r.map((f) => ({ entreprise: f.entreprise, contenu: f.contenu, revision: Number(f.revision) })) } };
    },
  });
  // (1.177.0, maquette « Messages ») Les notes pour l'équipe dans la conversation d'un client (0182) : lues par qui voit le
  // dossier au cabinet, jamais par l'entreprise ; une note ne se change pas. La base refait le contrôle (RLS).
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/notes/:dossier', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      const r = await tx.query(`select id, auteur_nom, auteur = socle.moi() de_moi, texte, ecrit_le from cabinet.note
          where cabinet = $1 and entreprise = $2 order by ecrit_le, id`, [params.cabinet, params.dossier]);
      return { corps: { notes: (r.rows as { id: string; auteur_nom: string; de_moi: boolean; texte: string; ecrit_le: Date }[])
        .map((n) => ({ id: n.id, auteur: n.auteur_nom, moi: n.de_moi, texte: n.texte, ecritLe: n.ecrit_le.toISOString() })) } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/notes/:dossier', geste: 'compte.cabinet.gerer',
    corps: z.object({ texte: z.string().trim().min(1).max(4000) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      // Le dossier doit être au portefeuille de la personne (mandat actif) : sinon, il n'existe pas pour elle.
      const auPortefeuille = (await tx.query(`select 1 from socle.portefeuille($1) where entreprise = $2 and statut = 'actif'`, [params.cabinet, params.dossier])).rowCount;
      if (!auPortefeuille) return introuvable;
      const r = await tx.query(`insert into cabinet.note (cabinet, entreprise, auteur, auteur_nom, texte)
          select $1, $2, socle.moi(), u.nom, $3 from socle.utilisateur u where u.id = socle.moi() returning id`, [params.cabinet, params.dossier, corps.texte]);
      if (!r.rowCount) return introuvable;
      return { statut: 201, corps: { id: (r.rows[0] as { id: string }).id } };
    },
  });
  // (1.178.0, maquette « Messages », lot 3) Le suivi d'une conversation au cabinet, lu d'un coup : les notes, la promesse du
  // client (et si elle est tenue : il a écrit depuis), MON rappel, et les jalons (les déclarations déposées du dossier, que
  // le livre du client porte ; rien si la personne ne voit pas ses déclarations).
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/suivi/:dossier', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      const notes = (await tx.query(`select id, auteur_nom, auteur = socle.moi() de_moi, texte, ecrit_le from cabinet.note
          where cabinet = $1 and entreprise = $2 order by ecrit_le, id`, [params.cabinet, params.dossier])).rows as { id: string; auteur_nom: string; de_moi: boolean; texte: string; ecrit_le: Date }[];
      const p = (await tx.query(`select to_char(p.pour, 'YYYY-MM-DD') pour, p.quoi, p.par_nom, p.par = socle.moi() de_moi, p.notee_le,
          exists (select 1 from messagerie.message m where m.cabinet = p.cabinet and m.entreprise = p.entreprise and m.cote = 'entreprise' and m.ecrit_le > p.notee_le)
            or exists (select 1 from compta.question q where q.cabinet = p.cabinet and q.entreprise = p.entreprise and q.repondu_le > p.notee_le) tenue,
          p.pour < (now() at time zone 'Africa/Tunis')::date echue
        from cabinet.promesse p where p.cabinet = $1 and p.entreprise = $2`, [params.cabinet, params.dossier])).rows[0] as
        { pour: string; quoi: string; par_nom: string; de_moi: boolean; notee_le: Date; tenue: boolean; echue: boolean } | undefined;
      const rappel = (await tx.query(`select to_char(le, 'YYYY-MM-DD') le from cabinet.rappel where cabinet = $1 and entreprise = $2 and utilisateur = socle.moi()
          and le > (now() at time zone 'Africa/Tunis')::date`, [params.cabinet, params.dossier])).rows[0] as { le: string } | undefined;
      const jalons = (await tx.query(`select d.periode, to_char(d.deposee_le, 'YYYY-MM-DD') deposee_le, coalesce(u.nom, '') par, d.deposee_par = socle.moi() de_moi,
          coalesce(d.cases ->> 'total', d.cases ->> 'aDecaisser') a_payer
        from compta.declaration d left join socle.utilisateur u on u.id = d.deposee_par
        where d.entreprise = $1 and d.deposee_le is not null order by d.deposee_le, d.periode`, [params.dossier])).rows as
        { periode: string; deposee_le: string; par: string; de_moi: boolean; a_payer: string | null }[];
      return { corps: {
        notes: notes.map((n) => ({ id: n.id, auteur: n.auteur_nom, moi: n.de_moi, texte: n.texte, ecritLe: n.ecrit_le.toISOString() })),
        promesse: p ? { pour: p.pour, quoi: p.quoi, par: p.par_nom, moi: p.de_moi, noteeLe: p.notee_le.toISOString(), tenue: p.tenue, echue: p.echue } : null,
        rappel: rappel ? rappel.le : null,
        jalons: jalons.map((j) => ({ sorte: 'declaration', periode: j.periode, le: j.deposee_le, par: j.par, moi: j.de_moi,
          aPayer: j.a_payer === null ? null : versTexte(BigInt(j.a_payer), 3) })),
      } };
    },
  });
  // Noter la promesse du client (la remplace, s'il y en avait une) ; le jour promis n'est pas passé.
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/promesses/:dossier', geste: 'compte.cabinet.gerer',
    corps: z.object({ pour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), quoi: z.string().trim().min(1).max(200) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      if (!(await tx.query(`select 1 from socle.portefeuille($1) where entreprise = $2 and statut = 'actif'`, [params.cabinet, params.dossier])).rowCount) return introuvable;
      if ((await tx.query(`select $1::date < (now() at time zone 'Africa/Tunis')::date passe`, [corps.pour])).rows[0].passe) return champInvalide('pour', t('cabinet.promesse.passee'));
      await tx.query(`insert into cabinet.promesse (cabinet, entreprise, pour, quoi, par, par_nom)
          select $1, $2, $3, $4, socle.moi(), u.nom from socle.utilisateur u where u.id = socle.moi()
          on conflict (cabinet, entreprise) do update set pour = excluded.pour, quoi = excluded.quoi, par = excluded.par, par_nom = excluded.par_nom, notee_le = clock_timestamp()`,
        [params.cabinet, params.dossier, corps.pour, corps.quoi]);
      return { corps: { pour: corps.pour } };
    },
  });
  ajouter({
    methode: 'DELETE', chemin: '/cabinets/:cabinet/promesses/:dossier', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      await tx.query('delete from cabinet.promesse where cabinet = $1 and entreprise = $2', [params.cabinet, params.dossier]);
      return { corps: {} };
    },
  });
  // « Me le remontrer » : mon rappel sur cette conversation, à un jour à venir ; le retirer la rend à « À traiter ».
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/rappels/:dossier', geste: 'compte.cabinet.gerer',
    corps: z.object({ le: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      if (!(await tx.query(`select 1 from socle.portefeuille($1) where entreprise = $2 and statut = 'actif'`, [params.cabinet, params.dossier])).rowCount) return introuvable;
      if (!(await tx.query(`select $1::date > (now() at time zone 'Africa/Tunis')::date avenir`, [corps.le])).rows[0].avenir) return champInvalide('le', t('cabinet.rappel.passe'));
      await tx.query(`insert into cabinet.rappel (cabinet, entreprise, utilisateur, le) values ($1, $2, socle.moi(), $3)
          on conflict (cabinet, entreprise, utilisateur) do update set le = excluded.le, pose_le = clock_timestamp()`, [params.cabinet, params.dossier, corps.le]);
      return { corps: { le: corps.le } };
    },
  });
  ajouter({
    methode: 'DELETE', chemin: '/cabinets/:cabinet/rappels/:dossier', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      await tx.query('delete from cabinet.rappel where cabinet = $1 and entreprise = $2 and utilisateur = socle.moi()', [params.cabinet, params.dossier]);
      return { corps: {} };
    },
  });
  // La poser : son contenu entier, avec la révision connue (null : la première) ; une fiche changée
  // ailleurs entre-temps n'est jamais écrasée.
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/fiches/:dossier', geste: 'compte.cabinet.gerer',
    corps: z.object({ contenu: FICHE, revision: z.number().int().positive().nullable() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      const cabinet = params.cabinet ?? '', entreprise = params.dossier ?? '';
      const db = requetes(tx);
      // Le dossier doit être au portefeuille de la personne (mandat actif) : sinon, il n'existe pas pour elle.
      const auPortefeuille = (await tx.query(`select 1 from socle.portefeuille($1) where entreprise = $2 and statut = 'actif'`, [cabinet, entreprise])).rowCount;
      if (!auPortefeuille) return introuvable;
      const deja = await db.selectFrom('cabinet.fiche').select(['revision', 'contenu']).where('cabinet', '=', cabinet).where('entreprise', '=', entreprise).executeTakeFirst();
      const connue = deja ? Number(deja.revision) : null;
      if (connue !== corps.revision) return { statut: 409, corps: { motif: motif('cabinet.fiche_changee'), revision: connue } };
      // (1.246.0) Le réglage de la paie : daté et signé ici quand il change ; sinon celui d'avant reste (jamais celui du poste).
      type Paie = Record<string, unknown> & { regle?: { le: string; par: string; copieDe?: string }; copieDe?: string };
      const avant = ((deja?.contenu ?? {}) as { paie?: Paie }).paie;
      const apres = corps.contenu.paie as Paie | undefined;
      if (apres) {
        const sans = (x: Paie | undefined) => { if (!x) return ''; return canonique(Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'regle' && k !== 'copieDe'))); };
        const copieDe = apres.copieDe;
        delete apres.copieDe;
        if (sans(avant) !== sans(apres)) {
          let deNom: string | undefined;
          if (copieDe) {
            const r = (await tx.query(`select raison_sociale from socle.portefeuille($1) where entreprise = $2 and statut = 'actif' and entreprise <> $3`, [cabinet, copieDe, entreprise])).rows[0] as { raison_sociale: string } | undefined;
            if (!r) return { statut: 400, corps: { motif: motif('cabinet.paie.copie'), champ: 'copieDe' } };
            deNom = r.raison_sociale;
          }
          const par = String((await tx.query('select coalesce(nom, \'\') nom from socle.utilisateur where id = $1', [qui.utilisateur])).rows[0]?.nom ?? '');
          apres.regle = { le: new Date().toISOString(), par, ...(deNom ? { copieDe: deNom } : {}) };
        } else if (avant?.regle) apres.regle = avant.regle;
        else delete apres.regle;
      }
      const contenu = JSON.stringify(corps.contenu);
      const comptesAvant = await comptesDuCabinet(tx, entreprise);
      // La révision connue se vérifie DANS l'écriture : deux postes qui enregistrent au même instant
      // ne passent pas tous les deux (le second reçoit le refus, jamais un écrasement ni une erreur).
      const ecrites = deja
        ? (await db.updateTable('cabinet.fiche').set({ contenu, revision: BigInt(connue ?? 0) + 1n, modifie_par: qui.utilisateur, modifie_le: new Date() })
          .where('cabinet', '=', cabinet).where('entreprise', '=', entreprise).where('revision', '=', BigInt(connue ?? 0)).executeTakeFirst()).numUpdatedRows
        : (await db.insertInto('cabinet.fiche').values({ cabinet, entreprise, contenu, modifie_par: qui.utilisateur })
          .onConflict((oc) => oc.doNothing()).executeTakeFirst()).numInsertedOrUpdatedRows;
      if (!ecrites) return { statut: 409, corps: { motif: motif('cabinet.fiche_changee'), revision: null } };
      await suivreLesComptesDuCabinet(tx, entreprise, comptesAvant);
      return { corps: { revision: (connue ?? 0) + 1, ...(apres?.regle ? { paieRegle: apres.regle } : {}) } };
    },
  });

  // ── Le nom du cabinet (brique 47, 0031) : un associé le change ─────────────────────────────────
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/nom', geste: 'compte.cabinet.gerer',
    corps: z.object({ nom: z.string().max(200) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      await tx.query('select socle.renommer_cabinet($1, $2)', [params.cabinet, corps.nom]);
      return { corps: { nom: corps.nom.trim() } };
    },
  });

  // ── Un code pour les comptables du cabinet (1.390.1, 0245) : un associé le demande ou ne le demande plus ──
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/code-exige', geste: 'compte.cabinet.gerer',
    corps: z.object({ exige: z.boolean() }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const exige = (await tx.query('select socle.exiger_code_cabinet($1, $2) v', [params.cabinet, corps.exige])).rows[0].v as boolean;
      return { corps: { exige } };
    },
  });

  // ── Les réglages du cabinet (0023) ──────────────────────────────────────────────────────────
  // Les lit et les écrit qui est du cabinet (la sécurité par ligne le décide) ; changés ailleurs
  // entre-temps, ils ne sont jamais écrasés.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/reglages', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const r = await requetes(tx).selectFrom('cabinet.reglages').select(['contenu', 'revision']).where('cabinet', '=', params.cabinet ?? '').executeTakeFirst();
      return { corps: { contenu: r ? r.contenu : {}, revision: r ? Number(r.revision) : null } };
    },
  });
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/reglages', geste: 'compte.cabinet.gerer',
    corps: z.object({ contenu: REGLAGES, revision: z.number().int().positive().nullable() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui || !uuid.safeParse(params.cabinet).success) return introuvable;
      const cabinet = params.cabinet ?? '';
      const db = requetes(tx);
      const membre = (await tx.query('select 1 from socle.mes_organisations() o where o = $1', [cabinet])).rowCount;
      if (!membre) return introuvable;
      const deja = await db.selectFrom('cabinet.reglages').select(['revision', 'contenu']).where('cabinet', '=', cabinet).executeTakeFirst();
      const connue = deja ? Number(deja.revision) : null;
      if (connue !== corps.revision) return { statut: 409, corps: { motif: motif('cabinet.reglages_changes'), revision: connue } };
      // Les réglages qui valent pour tous les dossiers (la fiche du cabinet, les échéances, les régimes, la méthode) sont
      // ceux de la direction, comme le nom : un autre rôle enregistre le reste (ses banques, sa grille, son thème) tel quel.
      const avant = (deja?.contenu ?? {}) as Record<string, unknown>;
      // Une clé absente du contenu envoyé disparaît (le contenu remplace tout) : elle compte comme changée, présente ou non.
      const changes = REGLAGES_DE_DIRECTION.filter((k) => canonique(corps.contenu[k] ?? null) !== canonique(avant[k] ?? null));
      if (changes.length && !(await tx.query('select socle.suis_associe($1) ok', [cabinet])).rows[0]?.ok) {
        return { statut: 403, corps: { motif: motif('cabinet.reglages_associe', { champs: changes.map((k) => t(`cabinet.reglage.${k}`)).join(', ') }) } };
      }
      const contenu = JSON.stringify(corps.contenu);
      const ecrites = deja
        ? (await db.updateTable('cabinet.reglages').set({ contenu, revision: BigInt(connue ?? 0) + 1n, modifie_par: qui.utilisateur, modifie_le: new Date() })
          .where('cabinet', '=', cabinet).where('revision', '=', BigInt(connue ?? 0)).executeTakeFirst()).numUpdatedRows
        : (await db.insertInto('cabinet.reglages').values({ cabinet, contenu, modifie_par: qui.utilisateur })
          .onConflict((oc) => oc.doNothing()).executeTakeFirst()).numInsertedOrUpdatedRows;
      if (!ecrites) return { statut: 409, corps: { motif: motif('cabinet.reglages_changes'), revision: null } };
      return { corps: { revision: (connue ?? 0) + 1 } };
    },
  });

  // ── La révision d'un dossier (0028) : le dossier de travail du cabinet, période par période ───
  // Les révisions d'une année (l'exercice et ses mois) ; la sécurité par ligne dit qui les lit.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/revisions/:dossier', geste: 'compte.cabinets.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      const annee = query.annee ?? '';
      if (!/^\d{4}$/.test(annee)) return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'annee', raison: t('cabinet.champ.annee') }), champ: 'annee' } };
      const r = await requetes(tx).selectFrom('cabinet.revision').select(['periode', 'contenu', 'revision'])
        .where('cabinet', '=', params.cabinet ?? '').where('entreprise', '=', params.dossier ?? '').where(sql<boolean>`left(periode, 4) = ${annee}`)
        .orderBy('periode').execute();
      return { corps: { revisions: r.map((x) => ({ periode: x.periode, contenu: x.contenu, revision: Number(x.revision) })) } };
    },
  });
  // La poser entière, avec la révision connue (null : la première) ; la base garde qui révise
  // (cabinet.peut_reviser) et ne l'écrase jamais si elle a changé ailleurs entre-temps.
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/revisions/:dossier/:periode', geste: 'compte.cabinet.gerer',
    corps: z.object({ contenu: REVISION, revision: z.number().int().positive().nullable() }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      if (!PERIODE_REVISION.test(params.periode ?? '')) {
        return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'periode', raison: t('cabinet.champ.periode') }), champ: 'periode' } };
      }
      const r = (await tx.query('select cabinet.poser_revision($1, $2, $3, $4::jsonb, $5::bigint) revision',
        [params.cabinet, params.dossier, params.periode, JSON.stringify(corps.contenu), corps.revision])).rows[0];
      return { corps: { revision: Number(r.revision) } };
    },
  });

  // ── L'équipe du cabinet (brique 46, 0030) ───────────────────────────────────────────────────
  // Ses membres (leur nom, leur adresse, leur rôle), les dossiers confiés à chacun (les mandats actifs),
  // et — pour un associé — les invitations qui attendent. La sécurité par ligne dit qui voit quoi.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/equipe', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const cabinet = params.cabinet ?? '';
      const membres = (await tx.query(`select m.id membre, m.utilisateur, u.nom, u.email, m.roles, m.paie from socle.membre m
        join socle.utilisateur u on u.id = m.utilisateur where m.organisation = $1 and m.actif order by lower(u.nom), u.nom, m.id`, [cabinet])).rows;
      if (!membres.length) return introuvable;
      // (1.390.121, revue du 30/11, CAB2-8) Les anciens membres : leur NOM seul, pour qu'une écriture qu'ils ont saisie ou
      // validée garde qui l'a faite après leur départ (elle disait « le cabinet »). Ni adresse ni rôle.
      const anciens = (await tx.query(`select distinct m.utilisateur, u.nom from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
        where m.organisation = $1 and not m.actif and not exists (select 1 from socle.membre a where a.organisation = $1 and a.utilisateur = m.utilisateur and a.actif)
        order by u.nom`, [cabinet])).rows;
      const affectations = (await tx.query(`select a.mandat, d.entreprise, a.membre, a.role from socle.mandat_affectation a
        join socle.mandat d on d.id = a.mandat where d.cabinet = $1 and d.statut = 'actif' order by d.entreprise, a.membre`, [cabinet])).rows;
      const invitations = (await tx.query(`select id, email, roles, paie, expire_le, courriel, courriel_le from socle.invitation
        where organisation = $1 and acceptee_le is null and annulee_le is null and expire_le > now() order by cree_le`, [cabinet])).rows as { id: string; email: string; roles: string[]; paie: boolean; expire_le: Date; courriel: string | null; courriel_le: Date | null }[];
      return {
        corps: {
          membres, anciens, affectations,
          // Ce que son e-mail est devenu (0124 ; 0138 : « sans réponse » au-delà de dix minutes sans réponse du relais).
          invitations: invitations.map((i) => ({ id: i.id, email: i.email, role: i.roles[0], paie: i.paie, expire: i.expire_le.toISOString(),
            courriel: etatVu(i.courriel, i.courriel_le, (ctx.maintenant ?? (() => new Date()))()) })),
        },
      };
    },
  });
  // Ce qui a changé dans l'équipe (brique 61, 0036) : les cinquante derniers gestes, pour un associé.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/equipe/trace', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const r = await tx.query('select instant, qui, geste, avant, apres, membre from socle.trace_de_l_equipe($1)', [params.cabinet]);
      return {
        corps: {
          trace: (r.rows as { instant: Date; qui: string; geste: string; avant: Record<string, unknown> | null; apres: Record<string, unknown> | null; membre: string }[])
            .map((x) => ({ instant: x.instant.toISOString(), qui: x.qui, geste: x.geste, avant: x.avant, apres: x.apres, membre: x.membre })),
        },
      };
    },
  });
  // Inviter une personne par son adresse : le lien n'est rendu qu'ici, une fois ; la base n'en garde que l'empreinte.
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/invitations', geste: 'compte.cabinet.gerer',
    // `paie` (0281) : il fera aussi la paie des dossiers qu'on lui confiera. Absente, elle est refusée : la case est décochée.
    corps: z.object({ email: z.string().trim().email({ message: 'cabinet.champ.email' }), role: z.enum(ROLES_AU_CABINET), paie: z.boolean().optional() }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const jeton = randomBytes(24).toString('base64url');
      const expire = new Date((ctx.maintenant ?? (() => new Date()))().getTime() + 7 * 24 * 3600_000);
      const id = (await tx.query('select socle.inviter_au_cabinet($1, $2, $3, $4, $5) id',
        [params.cabinet, corps.email, corps.role, createHash('sha256').update(jeton).digest('hex'), expire])).rows[0].id as string;
      const paie = corps.paie === true && corps.role !== 'supervision'; // la supervision la voit déjà
      if (paie) await tx.query('select socle.paie_a_l_invitation($1, true)', [id]);
      // Elle part aussi par e-mail (0119, docs/console.md C42) : qui invite, le cabinet, son rôle, le lien.
      const n = (await tx.query(`select (select nom from socle.utilisateur where id = socle.moi()) qui,
          (select nom from socle.organisation where id = $1) ou`, [params.cabinet])).rows[0] as { qui: string | null; ou: string | null };
      // L'e-mail part une fois l'invitation écrite (0124, l'audit C07) ; la réponse dit ce qu'il est devenu.
      const invitation = { a: corps.email.toLowerCase(), qui: n.qui ?? '', ou: n.ou ?? '', role: [corps.role, ...(paie ? ['paie'] : [])].map(roleDansLaPhrase).join(', '), lien: lienApplication(ctx, jeton), expire };
      // « À envoyer », dans la transaction (0138, l'audit 1.42.0 A08) : un arrêt avant l'envoi en laisse la trace.
      await noterAEnvoyer(tx, createHash('sha256').update(jeton).digest('hex'), (ctx.maintenant ?? (() => new Date()))());
      return { statut: 201, corps: { id, jeton, expire: expire.toISOString() },
        apres: async () => enMots(await envoyerInvitation(ctx, invitation, createHash('sha256').update(jeton).digest('hex'))) };
    },
  });
  ajouter({
    methode: 'DELETE', chemin: '/cabinets/:cabinet/invitations/:invitation', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.invitation).success) return introuvable;
      await tx.query('select socle.annuler_invitation_cabinet($1)', [params.invitation]);
      return { corps: { id: params.invitation } };
    },
  });
  ajouter({
    methode: 'PUT', chemin: '/cabinets/:cabinet/membres/:membre', geste: 'compte.cabinet.gerer',
    // Le rôle, la paie en plus (0281), ou les deux : ce qui n'est pas dit ne change pas (une page ouverte avant ne la retire pas).
    corps: z.object({ role: z.enum(ROLES_AU_CABINET).optional(), paie: z.boolean().optional() }).strict()
      .refine((c) => c.role !== undefined || c.paie !== undefined, { path: ['role'], message: 'cabinet.champ.role' }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.membre).success) return introuvable;
      if (corps.role !== undefined) await tx.query('select socle.changer_role_cabinet($1, $2, $3)', [params.cabinet, params.membre, corps.role]);
      if (corps.paie !== undefined) await tx.query('select socle.confier_la_paie($1, $2, $3)', [params.cabinet, params.membre, corps.paie]);
      return { corps: { membre: params.membre, ...corps } };
    },
  });
  ajouter({
    methode: 'DELETE', chemin: '/cabinets/:cabinet/membres/:membre', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.membre).success) return introuvable;
      await tx.query('select socle.retirer_du_cabinet($1, $2)', [params.cabinet, params.membre]);
      return { corps: { membre: params.membre } };
    },
  });

  // ── L'entreprise et son cabinet ────────────────────────────────────────────────────────────
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/mandat', geste: 'socle.accueil.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const d = await mandatEnCours(tx, params.entreprise ?? '');
      if (!d) {
        // (1.390.123, PONT-4) Un cabinet qui a REFUSÉ la proposition (elle n'était pas encore acceptée, et le geste vient de
        // quelqu'un qui n'est pas de l'entreprise) : la page le dit, avec son motif, pendant soixante jours. La trace ne se
        // lit que du propriétaire et de l'administrateur (0003) : les autres retrouvent la page d'invitation, comme avant.
        const r = (await tx.query(`select a.instant, a.apres ->> 'motif' motif, a.objet_id from socle.audit a
          where a.entreprise = $1 and a.geste = 'cabinet.mandat.arreter' and a.avant ->> 'statut' = 'propose' and a.instant > now() - interval '60 days'
            and not exists (select 1 from socle.membre x where x.entreprise = $1 and x.utilisateur = a.utilisateur)
          order by a.instant desc limit 1`, [params.entreprise ?? ''])).rows[0] as { instant: Date; motif: string | null; objet_id: string } | undefined;
        if (!r) return { corps: { mandat: null } };
        const c = (await tx.query('select nom from socle.cabinet_du_mandat($1)', [r.objet_id])).rows[0] as { nom: string } | undefined;
        return { corps: { mandat: null, refus: { cabinet: c?.nom ?? null, le: r.instant.toISOString(), motif: r.motif } } };
      }
      // La fiche du cabinet n'est pas ouverte au client : son nom et son code seulement (0020).
      const cabinet = (await tx.query('select nom, code from socle.cabinet_du_mandat($1)', [d.id])).rows[0] as { nom: string; code: string } | undefined;
      return { corps: { mandat: { id: d.id, statut: d.statut, perimetre: d.perimetre, debut: d.debut, cabinet: { nom: cabinet?.nom ?? null, code: cabinet?.code ?? null } } } };
    },
  });

  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/mandat', geste: 'socle.cabinet.choisir',
    corps: z.object({ codeCabinet: z.string().trim().regex(/^[A-Za-z0-9]{6,10}$/, { message: 'cabinet.champ.code' }), perimetre: perimetre.optional() }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = params.entreprise ?? '';
      // La paie est décochée par défaut (03 § 3.4) : elle montre le salaire de chacun.
      const p = corps.perimetre ?? ['comptabilite', 'declarations', 'saisie_achats'];
      const id = (await tx.query('select socle.proposer_mandat($1, $2, $3::text[]) id', [entreprise, corps.codeCabinet, p])).rows[0].id as string;
      await tracer(tx, entreprise, 'cabinet.mandat.proposer', id, null, { perimetre: p });
      return { statut: 201, corps: { mandat: id, statut: 'propose', perimetre: p } };
    },
  });

  ajouter({
    methode: 'PUT', chemin: '/entreprises/:entreprise/mandat/perimetre', geste: 'socle.cabinet.choisir',
    corps: z.object({ perimetre }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = params.entreprise ?? '';
      const d = await mandatEnCours(tx, entreprise);
      if (!d) return introuvable;
      const avant = await comptesDuCabinet(tx, entreprise);
      await tx.query('select socle.changer_perimetre($1, $2::text[])', [d.id, corps.perimetre]);
      await suivreLesComptesDuCabinet(tx, entreprise, avant);
      await tracer(tx, entreprise, 'cabinet.mandat.perimetre', d.id, { perimetre: d.perimetre }, { perimetre: corps.perimetre });
      return { corps: { perimetre: corps.perimetre } };
    },
  });

  ajouter({
    methode: 'DELETE', chemin: '/entreprises/:entreprise/mandat', geste: 'socle.cabinet.choisir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = params.entreprise ?? '';
      const d = await mandatEnCours(tx, entreprise);
      if (!d) return introuvable;
      const avant = await comptesDuCabinet(tx, entreprise);
      await tx.query('select socle.arreter_mandat($1)', [d.id]);
      await suivreLesComptesDuCabinet(tx, entreprise, avant);
      await tracer(tx, entreprise, 'cabinet.mandat.arreter', d.id, { statut: d.statut }, { statut: 'termine' });
      return { corps: { statut: 'termine' } };
    },
  });

  // ── Inviter son comptable par e-mail, quand il n'est pas encore sur SkanFact (1.77.0, 0154) ──────────────────────
  // Ce qui part chez le relais, compté : l'adresse du comptable, le nom de qui invite, l'entreprise, le lien et sa date
  // de fin. Le lien n'est rendu qu'ici, une fois (en secours, à transmettre à la main) ; la base n'en garde que l'empreinte.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/mandat/invitation', geste: 'socle.accueil.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.entreprise).success) return introuvable;
      const r = (await tx.query(`select id, email, perimetre, expire_le, courriel, courriel_le from socle.invitation_comptable
          where entreprise = $1 and utilisee_le is null and annulee_le is null and expire_le > $2 order by cree_le desc limit 1`,
        [params.entreprise, (ctx.maintenant ?? (() => new Date()))()])).rows[0];
      if (!r) return { corps: { invitation: null } };
      return { corps: { invitation: { id: r.id, email: r.email, perimetre: r.perimetre, expire: r.expire_le.toISOString(),
        courriel: etatVu(r.courriel, r.courriel_le, (ctx.maintenant ?? (() => new Date()))()) } } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/mandat/invitation', geste: 'socle.cabinet.choisir',
    corps: z.object({ email: z.string().trim().email({ message: 'cabinet.champ.email' }), perimetre: perimetre.optional() }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.entreprise).success) return introuvable;
      const entreprise = params.entreprise ?? '';
      const p = corps.perimetre ?? ['comptabilite', 'declarations', 'saisie_achats'];
      const jeton = randomBytes(24).toString('base64url');
      const empreinte = createHash('sha256').update(jeton).digest('hex');
      const maintenant = (ctx.maintenant ?? (() => new Date()))();
      const expire = new Date(maintenant.getTime() + 30 * 24 * 3600_000);
      const id = (await tx.query('select socle.inviter_comptable($1, $2, $3::text[], $4, $5) id', [entreprise, corps.email, p, empreinte, expire])).rows[0].id as string;
      await tracer(tx, entreprise, 'cabinet.mandat.inviter', id, null, { perimetre: p });
      const n = (await tx.query(`select (select coalesce(nullif(btrim(nom), ''), email) from socle.utilisateur where id = socle.moi()) qui,
          (select raison_sociale from socle.entreprise where id = $1) ou`, [entreprise])).rows[0] as { qui: string | null; ou: string | null };
      const invitation = { a: corps.email.toLowerCase(), qui: n.qui ?? '', ou: n.ou ?? '', role: '', lien: lienComptable(ctx, jeton), expire, cle: 'invitation.comptable' };
      await noterAEnvoyer(tx, empreinte, maintenant);
      return { statut: 201, corps: { id, lien: invitation.lien, expire: expire.toISOString(), perimetre: p },
        apres: async () => enMots(await envoyerInvitation(ctx, invitation, empreinte)) };
    },
  });
  ajouter({
    methode: 'DELETE', chemin: '/entreprises/:entreprise/mandat/invitation', geste: 'socle.cabinet.choisir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.entreprise).success) return introuvable;
      await tx.query('select socle.annuler_invitation_comptable($1)', [params.entreprise]);
      return { corps: { annulee: true } };
    },
  });
  // Ce que le lien dit, avant de se connecter : l'entreprise, qui invite, l'adresse invitée.
  ajouter({
    methode: 'POST', chemin: '/invitations-comptable/apercu', geste: 'public',
    corps: z.object({ jeton: z.string().min(10).max(100) }),
    traiter: async ({ corps }) => {
      const r = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select * from socle.apercu_invitation_comptable($1, $2)',
        [createHash('sha256').update(corps.jeton).digest('hex'), (ctx.maintenant ?? (() => new Date()))()])).rows[0]) as
        { entreprise: string; invite_par: string; email: string; expire_le: Date } | undefined;
      if (!r) return { corps: { valable: false } };
      return { corps: { valable: true, entreprise: r.entreprise, invitePar: r.invite_par, email: r.email, expire: r.expire_le.toISOString() } };
    },
  });
  // Le comptable, associé de son cabinet, reçoit le dossier : il y arrive proposé, à accepter sur la page Dossiers.
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/invitations-comptable/rejoindre', geste: 'compte.cabinet.gerer',
    corps: z.object({ jeton: z.string().min(10).max(100) }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const r = (await tx.query('select * from socle.rejoindre_par_invitation_comptable($1, $2, $3)',
        [createHash('sha256').update(corps.jeton).digest('hex'), params.cabinet, (ctx.maintenant ?? (() => new Date()))()])).rows[0] as { entreprise: string; mandat: string };
      return { corps: { entreprise: r.entreprise, mandat: r.mandat, statut: 'propose' } };
    },
  });

  // ── Le cabinet invite son client tenu à rejoindre son dossier (1.78.0, 0155 ; 03 § 3.5) ───────────────────────────
  // Ce qui part chez le relais, compté : l'adresse du client, le nom de qui invite, le cabinet, le dossier, le lien et
  // sa date de fin. Le lien n'est rendu qu'ici, une fois (en secours) ; la base n'en garde que l'empreinte.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/dossiers/:dossier/invitation', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      const maintenant = (ctx.maintenant ?? (() => new Date()))();
      const r = (await tx.query(`select id, email, expire_le, courriel, courriel_le from socle.invitation_client_tenu
          where cabinet = $1 and entreprise = $2 and utilisee_le is null and annulee_le is null and expire_le > $3 order by cree_le desc limit 1`,
        [params.cabinet, params.dossier, maintenant])).rows[0];
      if (!r) return { corps: { invitation: null } };
      return { corps: { invitation: { id: r.id, email: r.email, expire: r.expire_le.toISOString(), courriel: etatVu(r.courriel, r.courriel_le, maintenant) } } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/dossiers/:dossier/invitation', geste: 'compte.cabinet.gerer',
    corps: z.object({ email: z.string().trim().email({ message: 'cabinet.champ.email' }) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      const tenu = (await tx.query('select 1 from socle.entreprise where id = $1 and tenue_par = $2', [params.dossier, params.cabinet])).rowCount;
      if (!tenu) return introuvable;
      const jeton = randomBytes(24).toString('base64url');
      const empreinte = createHash('sha256').update(jeton).digest('hex');
      const maintenant = (ctx.maintenant ?? (() => new Date()))();
      const expire = new Date(maintenant.getTime() + 30 * 24 * 3600_000);
      const id = (await tx.query('select socle.inviter_client_tenu($1, $2, $3, $4) id', [params.dossier, corps.email, empreinte, expire])).rows[0].id as string;
      const n = (await tx.query(`select (select coalesce(nullif(btrim(nom), ''), email) from socle.utilisateur where id = socle.moi()) qui,
          (select nom from socle.organisation where id = $1) cabinet, (select raison_sociale from socle.entreprise where id = $2) dossier`,
        [params.cabinet, params.dossier])).rows[0] as { qui: string | null; cabinet: string | null; dossier: string | null };
      const invitation = { a: corps.email.toLowerCase(), qui: n.qui ?? '', ou: n.dossier ?? '', role: n.cabinet ?? '', lien: lienDossier(ctx, jeton), expire, cle: 'invitation.dossier' };
      await noterAEnvoyer(tx, empreinte, maintenant);
      return { statut: 201, corps: { id, lien: invitation.lien, expire: expire.toISOString() },
        apres: async () => enMots(await envoyerInvitation(ctx, invitation, empreinte)) };
    },
  });
  ajouter({
    methode: 'DELETE', chemin: '/cabinets/:cabinet/dossiers/:dossier/invitation', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success || !uuid.safeParse(params.dossier).success) return introuvable;
      await tx.query('select socle.annuler_invitation_client_tenu($1)', [params.dossier]);
      return { corps: { annulee: true } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/invitations-dossier/apercu', geste: 'public',
    corps: z.object({ jeton: z.string().min(10).max(100) }),
    traiter: async ({ corps }) => {
      const r = await enTantQue(ctx.pool, null, async (tx) => (await tx.query('select * from socle.apercu_invitation_client_tenu($1, $2)',
        [createHash('sha256').update(corps.jeton).digest('hex'), (ctx.maintenant ?? (() => new Date()))()])).rows[0]) as
        { entreprise: string; cabinet: string; invite_par: string; email: string; expire_le: Date } | undefined;
      if (!r) return { corps: { valable: false } };
      return { corps: { valable: true, entreprise: r.entreprise, cabinet: r.cabinet, invitePar: r.invite_par, email: r.email, expire: r.expire_le.toISOString() } };
    },
  });
  // Le client rejoint son dossier : il en devient le propriétaire (la trace le dit, chez lui).
  ajouter({
    methode: 'POST', chemin: '/invitations-dossier/rejoindre', geste: 'compte.invitation.accepter',
    corps: z.object({ jeton: z.string().min(10).max(100) }),
    traiter: async ({ corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = (await tx.query('select socle.rejoindre_dossier_tenu($1, $2) e',
        [createHash('sha256').update(corps.jeton).digest('hex'), (ctx.maintenant ?? (() => new Date()))()])).rows[0].e as string;
      await tx.query('select socle.tracer($1, $2, $3, $4, $5, $6)', [entreprise, 'socle.dossier.rejoindre', 'entreprise', entreprise, JSON.stringify({ tenu: true }), JSON.stringify({ tenu: false })]);
      return { corps: { entreprise } };
    },
  });

  return routes;
}
