// Le dossier v10 d'une entreprise, tenu par le serveur (0011 ; décision de Skander, 28/09/2026 : la
// plateforme reprend le CODE de l'interface v10). L'interface de la v10 travaille sur le dossier
// entier ; son point de contact (web/public/plateforme/pont.js) le charge d'ici et y renvoie chaque
// objet qui change. Le serveur :
//   - garde chaque objet avec sa révision, et refuse un changement fait sur une version dépassée ;
//   - n'accepte jamais qu'une facture devienne émise par un simple enregistrement : l'émission passe
//     par `emettreDepuisV10`, qui numérote, calcule en entiers, scelle (ventes.piece) ;
//   - refuse qu'une facture émise change ce qui a été scellé, ou disparaisse ;
//   - tient les règlements d'une facture émise au même état que le dossier (0012, `tenirReglements`).
// Un nombre non entier arrive en texte exact ({ "~n": "450.5" }) : jamais de nombre à virgule en base.

import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import { rendre, t } from '../../textes/index.ts';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import { refuserHorsOffre } from '../abonnement/offre.ts';
import { requetes, type Transaction } from '../base.ts';
import { Perimee, Refus } from '../erreurs.ts';
import { REGLEMENTS_VENTES, tenirReglements } from '../reglements.ts';
import { annoncerReglements, resteAvant } from '../ventes/annonces.ts';
import { tracer } from '../trace.ts';
import { creerBrouillon, DECIMALES, emettre, supprimerBrouillon, type BrouillonSaisi } from '../ventes/pieces.ts';
import { TAUX_RETENUE_MAX, TAUX_TVA_ADMIS } from '../../moteur/piece.ts';
import { regle, type RegleLue } from '../regles.ts';
import { controlerCommandes, controlerEncours, controlerReceptions, controlerRemise } from './accords.ts';
import { archiveVisible, coutsGardes, LISTES, marqueEcrivable, mesRoles, permet, verifierEcriture, voitLesCouts } from './droits.ts';
import { suivreAchats } from './achats.ts';
import { suivreIdentite } from './identite.ts';
import { ecrireLesComptesDeLaPaie, garderLaCloture, garderLesBulletins, suivrePaie } from './paie.ts';
import { garderLaNumerotation, reprendreAvantEmission, SERIE_V10 } from './numerotation.ts';
import { archiveSansIdentite, ribGarde } from '../paie/identite.ts';
import { planChange } from '../compta/suivre.ts';
import { suivreMouvements } from '../compta/mouvements.ts';
import { factureACiter, suivreLeTiroir } from '../caisse/porte.ts';
import { garderLaComptaConfiee, reecrireToutLeBrouillard, suivreFacturesDeTickets, suivreOperations, suivreVentesAvant } from '../compta/porte.ts';
import { ecrireFamilleDeVente } from '../compta/ventes.ts';
import { verifierDejaAuLivre } from '../ventes/porte.ts';
import { canonique, deviseV10 as devise, enNombreV10, estJour, estObjet, lirePaiements, nombreEnTexte, PLAFOND_UNITES, type Json } from './lecture.ts';
import { adresseImprimee, clientDeLaCaisse, commeLaV10, ecartAvecLeServeur, fichierTeif, identiteALEmission, manquesAvantNumero } from './teif.ts';
import './textes.ts';

export { enNombreV10, nombreEnTexte };

export type Objet = { collection: string; cle: string; rang: number | null; contenu: unknown; revision: number };
export type Changement = { collection: string; cle: string; rang: number | null; revision: number | null; contenu: unknown };

// Un objet a changé ailleurs depuis que l'interface l'a chargé (01 R15) : rien n'est écrasé, on recharge.
export class Conflit extends Perimee {
  readonly objets: { collection: string; cle: string }[];
  constructor(objets: { collection: string; cle: string }[]) { super('v10.conflit'); this.objets = objets; }
}

// ── Les pièces : ce qu'une facture émise ne change plus ─────────────────────────────────────────
// Tout ce qui a servi à la calculer et à la numéroter, et pour un avoir la facture qu'il corrige et
// son motif imprimé (le reste, ses règlements, ses relances, ses justificatifs, suit sa vie). Une
// facture émise ne s'annule pas : un avoir total la solde, et « annulée » se déduit (01 § 7). Les bons
// de livraison qu'une facture regroupe (brique 86) s'impriment sur elle et décident que le stock ne
// sort pas une seconde fois : ils sont scellés avec elle.
const PIECES_LEGALES = ['facture', 'avoir'];
const SCELLE = ['type', 'number', 'date', 'clientId', 'currency', 'exchangeRate', 'lines', 'discountRate', 'discountAmount', 'discountOn', 'withholdingRate', 'applyStamp', 'bonsLivraison', 'stampFee', 'creditOf', 'creditReason', 'prixTtc', 'export', 'seuilRetenue', 'passage', 'fodecRate', 'calcul', 'factureDuTicket'];
// Le statut d'une pièce émise, tel que la v10 l'écrit (STATUSES de core.js).
const STATUT_EMISE: Record<string, string> = { facture: 'envoyée', avoir: 'émis' };
const emise = (d: Json | null) => !!d && typeof d.number === 'string' && d.number !== '' && d.status !== 'brouillon';
// Un champ scellé se compare tel que la v10 le relit (lot facture, 05/10/2026). Elle relit le taux de retenue en nombre à
// chaque chargement (`migrateData` : Number(x) || 0) : une facture émise avec « 1 » (le choix d'une liste de l'écran,
// en texte) revenait avec 1, et le serveur refusait ensuite TOUT enregistrement du dossier (« elle ne se modifie plus »).
const tauxRelu = (v: unknown) => {
  const n = Number(estObjet(v) && typeof v['~n'] === 'string' ? v['~n'] : v);
  return Number.isFinite(n) && n !== 0 ? String(n) : '0';
};
// (1.300.0, revue des Marges) Un nombre scellé se compare par sa VALEUR : « 450.500 » (un appel de l'API, un import) et
// 450,5 relu par la page (`decoder`, puis `encoder` : « 450.5 ») sont le même prix. Comparés en texte, la page qui renvoyait
// le dossier entier (une mise à jour de ses données) se voyait refuser TOUT l'envoi, et plus rien ne s'enregistrait.
const decimalCanon = (s: string) => {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return s;
  const ent = (m[2] ?? '').replace(/^0+(?=\d)/, ''), dec = (m[3] ?? '').replace(/0+$/, '');
  const t = dec ? `${ent}.${dec}` : ent;
  return t === '0' ? '0' : `${m[1]}${t}`;
};
const parValeur = (v: unknown): unknown => {
  if (typeof v === 'number' && Number.isFinite(v)) return { '~n': decimalCanon(String(v)) };
  if (Array.isArray(v)) return v.map(parValeur);
  if (!estObjet(v)) return v;
  const cles = Object.keys(v);
  if (cles.length === 1 && cles[0] === '~n' && typeof v['~n'] === 'string') return { '~n': decimalCanon(v['~n']) };
  return Object.fromEntries(cles.map((k) => [k, parValeur(v[k])]));
};
const scellee = (champ: string, v: unknown) => (champ === 'withholdingRate' ? tauxRelu(v) : canonique(parValeur(v)));

function verifierPiece(avant: Json | null, apres: Json | null, serveur: boolean) {
  // (1.273.0, audit du 04/11/2026, G01) Une pièce émise se juge sur ce qu'elle ÉTAIT : renvoyée en « devis », elle
  // repartait avant tout contrôle, puis s'effaçait comme un devis, sa pièce légale restée émise au serveur.
  const type = String((emise(avant) && PIECES_LEGALES.includes(String(avant?.type ?? '')) ? avant : apres ?? avant)?.type ?? '');
  if (!PIECES_LEGALES.includes(type)) return;
  // La référence de la TTN et son code QR (brique 83) : seul le serveur les pose, quand la TTN accepte la
  // pièce ; personne ne les écrit ni ne les change depuis un écran (une référence inventée s'imprimerait).
  if (!serveur && apres && canonique(avant?.ttn) !== canonique(apres.ttn)) {
    throw new Refus('v10.ttn_par_le_serveur', { valeurs: { numero: String(avant?.number ?? apres.number ?? '') } });
  }
  if (emise(avant)) {
    const numero = { valeurs: { numero: String(avant?.number ?? '') } };
    const av = type === 'avoir';
    if (!apres) throw new Refus(av ? 'v10.avoir_ne_s_efface_pas' : 'v10.emise_ne_s_efface_pas', numero);
    for (const champ of SCELLE) {
      if (scellee(champ, avant?.[champ]) !== scellee(champ, apres[champ])) throw new Refus(av ? 'v10.avoir_ne_se_modifie_plus' : 'v10.emise_ne_se_modifie_plus', numero);
    }
    if (apres.status === 'annulée') throw new Refus('v10.annulee', numero);
    if (apres.status !== STATUT_EMISE[type]) throw new Refus(av ? 'v10.avoir_ne_se_modifie_plus' : 'v10.emise_ne_se_modifie_plus', numero);
    return;
  }
  // Un brouillon ne devient émis QUE par le serveur (la numérotation légale, 01 R9).
  if (emise(apres) || (apres && typeof apres.number === 'string' && apres.number !== '')) throw new Refus('v10.emission_par_le_serveur');
}

// (1.390.392, Y28) L'identité figée d'une pièce émise appartient au serveur : ce qu'un écran envoie ne la pose, ne la change ni ne
// la retire (une page ouverte avant elle renvoie la pièce sans elle : elle reste, et l'envoi passe).
function identiteTenue(avant: unknown, apres: unknown): unknown {
  if (!estObjet(apres)) return apres;
  const tenue = estObjet(avant) && emise(avant) && PIECES_LEGALES.includes(String(avant.type)) ? avant.identite : undefined;
  if (tenue === undefined && apres.identite === undefined) return apres;
  return { ...apres, identite: tenue };
}

// (1.390.392) La facture d'un ticket (`facturesDeTickets`, serveur/caisse/facturer.ts) : le serveur l'écrit, seul. D'un écran, elle
// revient telle quelle ; seul le pointage de son encaissement sur le relevé (`reconciled`) y change.
export const FACTURES_DE_TICKETS = 'facturesDeTickets';
function verifierFactureDeTicket(avant: Json | null, apres: Json | null) {
  if (!avant) throw new Refus('v10.emission_par_le_serveur');
  const numero = { valeurs: { numero: String(avant.number ?? '') } };
  if (!apres) throw new Refus('v10.emise_ne_s_efface_pas', numero);
  const sansPointage = (o: Json) => ({ ...o, payments: Array.isArray(o.payments) ? o.payments.map((p) => (estObjet(p) ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'reconciled')) : p)) : o.payments });
  if (canonique(parValeur(sansPointage(avant))) !== canonique(parValeur(sansPointage(apres)))) throw new Refus('v10.emise_ne_se_modifie_plus', numero);
}

// ── Les numéros de série choisis par qui vend sans tenir le stock (1.390.399 ; docs/droits-dossier.md) ────────
// Le commercial dit quelle unité part avec sa pièce. D'une unité, il ne change que ça : en stock, ou sortie par une facture ou un
// bon qui existe. Le client et la date sont ceux de la pièce, la garantie celle de l'article : c'est le serveur qui les pose. Une
// facture émise garde ses numéros ; il peut encore ajouter celui qui manquait.
const SORTIE_DE_SERIE = ['status', 'outDocId', 'outDate', 'clientId', 'warrantyMonths'];
const ficheDeLUnite = (o: Json) => canonique(parValeur(Object.fromEntries(Object.entries(o).filter(([k]) => !SORTIE_DE_SERIE.includes(k)))));
const tenuePar = (o: Json): string | null | undefined => (o.status === 'vendu' && typeof o.outDocId === 'string' && o.outDocId !== '' ? o.outDocId
  : o.status === 'stock' && (o.outDocId === undefined || o.outDocId === null || o.outDocId === '') ? null : undefined);
async function verifierSeries(tx: Transaction, entreprise: string, changements: Changement[], actuels: Map<string, { contenu: unknown }>) {
  const lire = async (collection: string, cle: string): Promise<Json | null> => {
    const envoye = changements.find((c) => c.collection === collection && c.cle === cle);
    const o = envoye ? envoye.contenu : (await tx.query('select contenu from socle.dossier_v10 where entreprise = $1 and collection = $2 and cle = $3', [entreprise, collection, cle])).rows[0]?.contenu;
    return estObjet(o) ? o : null;
  };
  for (const c of changements) {
    if (c.collection !== 'serials') continue;
    const avant = actuels.get(`serials/${c.cle}`)?.contenu, apres = c.contenu;
    const de = estObjet(avant) ? tenuePar(avant) : undefined, vers = estObjet(apres) ? tenuePar(apres) : undefined;
    if (!estObjet(avant) || !estObjet(apres) || de === undefined || vers === undefined || ficheDeLUnite(avant) !== ficheDeLUnite(apres)) {
      throw new Refus('v10.partie_interdite', { valeurs: { partie: t('v10.partie.serials') } });
    }
    if (de && de !== vers) {
      const quittee = await lire('documents', de);
      if (quittee && PIECES_LEGALES.includes(String(quittee.type)) && emise(quittee)) throw new Refus('v10.serie_deja_emise', { valeurs: { numero: String(quittee.number) } });
    }
    const piece = vers ? await lire('documents', vers) : null;
    if (vers && (!piece || !['facture', 'livraison'].includes(String(piece.type)) || piece.status === 'annulée')) throw new Refus('v10.serie_sans_piece');
    const garantie = Number(nombreEnTexte(avant.warrantyMonths)) > 0 || !piece ? avant.warrantyMonths : (await lire('catalog', String(avant.itemId)))?.warrantyMonths ?? avant.warrantyMonths;
    c.contenu = { ...apres, outDate: piece ? piece.date ?? '' : '', clientId: piece ? piece.clientId ?? '' : '', ...(garantie === undefined ? {} : { warrantyMonths: garantie }) };
  }
}

// ── Les règlements d'une facture (0012) ─────────────────────────────────────────────────────────
// Après l'enregistrement d'une pièce du dossier : une facture émise voit ses règlements tenus par le
// serveur ; une pièce légale qui n'est pas une facture émise n'en a aucun.
async function suivreReglements(tx: Transaction, entreprise: string, utilisateur: string, cle: string, apres: Json | null) {
  if (!apres || !PIECES_LEGALES.includes(String(apres.type))) return;
  const paiements = Array.isArray(apres.payments) ? apres.payments : [];
  if (apres.type !== 'facture' || !emise(apres)) {
    if (paiements.length) throw new Refus('v10.reglement_sur_brouillon');
    return;
  }
  const db = requetes(tx);
  const piece = await db.selectFrom('ventes.piece').select(['id', 'devise']).where('entreprise', '=', entreprise).where('ref_v10', '=', cle).where('statut', '=', 'emise').executeTakeFirst();
  if (!piece) throw new Error(`facture émise du dossier sans sa pièce au serveur : ${cle}`);
  const { decimales } = await db.selectFrom('socle.devise').select('decimales').where('code', '=', piece.devise).executeTakeFirstOrThrow();
  // Les avis des règlements (brique 128) : pas pour un ticket de caisse, payé dans son geste.
  const ticket = apres.ticket === true;
  const avant = ticket ? 0n : await resteAvant(tx, entreprise, piece.id);
  const voulus = lirePaiements(apres.payments, String(apres.number ?? ''), decimales, piece.devise);
  // (1.390.232, 0254) « Déjà au livre de ton cabinet » : jamais plus que ce que ses écritures validées portent pour elle.
  await verifierDejaAuLivre(tx, entreprise, String(apres.number ?? ''), piece.devise, voulus);
  const nouveaux = await tenirReglements(tx, REGLEMENTS_VENTES, entreprise, utilisateur, piece.id, voulus);
  if (!ticket) await annoncerReglements(tx, entreprise, piece.id, avant, nouveaux);
  // Les écritures de sa famille (brique 32) : ses encaissements, et ses avoirs qui en dépendent.
  await ecrireFamilleDeVente(tx, entreprise, piece.id);
  // Une facture de l'abonnement d'une entreprise (docs/abonnement.md B4), dans le dossier de l'entreprise SkanFact : quand
  // elle ne doit plus rien, elle paie cet abonnement jusqu'à la fin de sa période. La base le constate elle-même sur les
  // pièces (rien de ce qu'on lui passe n'est cru), une fois par facture.
  if (paiements.length && cle.startsWith('abonnement-')) await tx.query('select plateforme.abonnement_paye_par_facture($1, $2)', [entreprise, cle]);
  // Celle de l'abonnement d'un cabinet (1.120.0 ; docs/abonnement.md C22) : elle le paie jusqu'à la fin de sa période.
  if (paiements.length && cle.startsWith('cabinet-')) await tx.query('select plateforme.cabinet_paye_par_facture($1, $2)', [entreprise, cle]);
}

// ── Lire le dossier ─────────────────────────────────────────────────────────────────────────────
// La première fois, le dossier naît de ce que le serveur sait déjà : la fiche de l'entreprise et ses
// clients (ceux de l'entreprise d'essai, par exemple).
async function amorcer(tx: Transaction, entreprise: string, utilisateur: string) {
  const db = requetes(tx);
  // (1.390.58) Un dossier naît UNE fois. Au téléphone, « On prépare l'exemple » verse l'exemple pendant que la page lit le
  // dossier : les deux le trouvaient vide, les deux l'amorçaient, et le second tombait sur la clé déjà posée — « SkanFact
  // n'a pas pu ouvrir ton entreprise » au premier écran (vu au test du premier contact, 30/11/2026). Un verrou par
  // entreprise, puis on regarde de nouveau : celui qui attendait trouve le dossier né.
  await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`dossier-v10:${entreprise}`]);
  if (await db.selectFrom('socle.dossier_v10').select('cle').where('entreprise', '=', entreprise).limit(1).executeTakeFirst()) return;
  const e = await db.selectFrom('socle.entreprise').select(['raison_sociale', 'matricule_fiscal', 'ville']).where('id', '=', entreprise).executeTakeFirstOrThrow();
  const tiers = await db.selectFrom('socle.tiers').select(['id', 'raison_sociale', 'identifiant', 'adresse', 'email', 'telephone', 'devise'])
    .where('entreprise', '=', entreprise).where('ref_v10', 'is', null).execute();
  const objets: { collection: string; cle: string; contenu: unknown }[] = [
    // La ville donnée à la création (« Ton entreprise ») ouvre l'adresse : la v10 lit la ville sur sa dernière ligne, et
    // « Où te joindre ? » ne la redemande pas (recette du 20/10/2026 : on la retapait).
    { collection: '_racine', cle: 'company', contenu: { name: e.raison_sociale, matricule: e.matricule_fiscal ?? '', ...(e.ville ? { address: e.ville } : {}) } },
    ...tiers.map((t) => ({
      collection: 'clients', cle: t.id, contenu: {
        id: t.id, name: t.raison_sociale, matricule: t.identifiant ?? '', address: t.adresse ?? '', email: t.email ?? '', phone: t.telephone ?? '',
        currency: t.devise === 'TND' ? '' : t.devise,
      },
    })),
  ];
  for (const [i, o] of objets.entries()) {
    await db.insertInto('socle.dossier_v10').values({ entreprise, collection: o.collection, cle: o.cle, rang: o.collection === '_racine' ? null : i - 1, contenu: JSON.stringify(o.contenu), modifie_par: utilisateur, cree_par: utilisateur }).execute();
  }
  // Un client amorcé est le même que sa fiche du serveur : son identifiant v10 est le sien.
  for (const t of tiers) await db.updateTable('socle.tiers').set({ ref_v10: t.id }).where('id', '=', t.id).execute();
}

// Le dossier d'une entreprise que l'API remplit avant que personne ne l'ait ouvert à l'écran (brique 130) : il naît
// d'abord, comme à la première lecture (sinon la fiche de l'entreprise n'y serait jamais).
export async function dossierPret(tx: Transaction, entreprise: string, utilisateur: string) {
  const un = await requetes(tx).selectFrom('socle.dossier_v10').select('cle').where('entreprise', '=', entreprise).limit(1).executeTakeFirst();
  if (!un) await amorcer(tx, entreprise, utilisateur);
}

// Le client du dossier (sa clé dans la v10) d'une fiche du serveur, créée par l'API (brique 130) : il entre dans le
// dossier la première fois, avec l'identifiant de sa fiche, comme un client amorcé. `null` : pas un client d'ici.
export async function clientDuDossier(tx: Transaction, entreprise: string, utilisateur: string, tiers: string): Promise<string | null> {
  const db = requetes(tx);
  const t = await db.selectFrom('socle.tiers').select(['id', 'raison_sociale', 'identifiant', 'adresse', 'email', 'telephone', 'devise', 'ref_v10'])
    .where('entreprise', '=', entreprise).where('id', '=', tiers).where(sql<boolean>`'client' = any(roles)`).executeTakeFirst();
  if (!t) return null;
  if (t.ref_v10) return t.ref_v10;
  await dossierPret(tx, entreprise, utilisateur);
  const { n } = await db.selectFrom('socle.dossier_v10').select((eb) => eb.fn.countAll<string>().as('n'))
    .where('entreprise', '=', entreprise).where('collection', '=', 'clients').executeTakeFirstOrThrow();
  await appliquer(tx, entreprise, utilisateur, [{ collection: 'clients', cle: t.id, rang: Number(n), revision: null, contenu: {
    id: t.id, name: t.raison_sociale, matricule: t.identifiant ?? '', address: t.adresse ?? '', email: t.email ?? '', phone: t.telephone ?? '',
    currency: t.devise === 'TND' ? '' : t.devise,
  } }], { serveur: true });
  await db.updateTable('socle.tiers').set({ ref_v10: t.id }).where('id', '=', t.id).execute();
  return t.id;
}

// Les champs de la racine d'abord, puis les listes, dans un ordre qui ne dépend pas de la langue de la base : une
// base en « en_US » ignore le « _ » et rangeait « _racine » après « accounts » ou « catalog » ; la liste vide qu'un
// écran avait enregistrée là (`_racine/accounts` = []) passait alors après les objets de la liste, et la page ne les
// voyait plus (puis les supprimait en enregistrant : le compte Konnect du jalon J2).
export async function lireDossier(tx: Transaction, entreprise: string, utilisateur: string): Promise<Objet[]> {
  const lire = () => requetes(tx).selectFrom('socle.dossier_v10').select(['collection', 'cle', 'rang', 'contenu', 'revision'])
    .where('entreprise', '=', entreprise).orderBy(sql`collection <> '_racine'`).orderBy(sql`collection collate "C"`).orderBy('rang').orderBy(sql`cle collate "C"`).execute();
  let lignes = await lire();
  if (!lignes.length) { await amorcer(tx, entreprise, utilisateur); lignes = await lire(); }
  return lignes.map((l) => ({ collection: l.collection, cle: l.cle, rang: l.rang, contenu: l.contenu, revision: Number(l.revision) }));
}

// ── Relire par différence (brique 119 ; 0059 ; docs/leger.md, S4) ───────────────────────────────────────────────
// La marque d'une lecture : la plus petite transaction encore en cours (« xmin ») ; la base : l'identité de cette base.
// Prise AVANT de lire : ce qui s'écrit pendant la lecture a un numéro au moins égal, et sera relu la fois suivante.
export async function marqueDeLecture(tx: Transaction): Promise<{ marque: string; avenir: string; base: string }> {
  const r = (await tx.query(`select pg_snapshot_xmin(s)::text marque, pg_snapshot_xmax(s)::text avenir, (select id from socle.instance limit 1)::text base
    from pg_current_snapshot() s`)).rows[0];
  return { marque: String(r.marque), avenir: String(r.avenir), base: String(r.base) };
}
// Ce qui a changé depuis une marque : les objets écrits par une transaction au moins aussi récente, et ce qui a été
// retiré. Un numéro « de l'avenir » (une entreprise restaurée d'une autre base) n'entre pas dans une différence : le
// poste l'a reçu à sa lecture entière.
// `parties` : ces listes-là seulement (la caisse, 1.390.386) ; sans elles, tout le dossier.
export async function lireDepuis(tx: Transaction, entreprise: string, depuis: string, avenir: string, parties: string[] | null = null) {
  const objets = (await tx.query(`select collection, cle, rang, contenu, revision from socle.dossier_v10
     where entreprise = $1 and xid >= $2::xid8 and xid < $3::xid8 and ($4::text[] is null or collection = any($4))`, [entreprise, depuis, avenir, parties])).rows
    .map((l) => ({ collection: String(l.collection), cle: String(l.cle), rang: l.rang === null ? null : Number(l.rang), contenu: l.contenu as unknown, revision: Number(l.revision) }));
  const retires = (await tx.query(`select collection, cle from socle.dossier_v10_retire where entreprise = $1 and xid >= $2::xid8 and ($3::text[] is null or collection = any($3))`, [entreprise, depuis, parties])).rows
    .map((l) => ({ collection: String(l.collection), cle: String(l.cle) }));
  return { objets, retires };
}

// ── Enregistrer des changements ─────────────────────────────────────────────────────────────────
// `serveur` : l'écriture vient du serveur lui-même (la référence de la TTN posée à l'acceptation, brique 83).
export async function appliquer(tx: Transaction, entreprise: string, utilisateur: string, changements: Changement[], options: { serveur?: boolean } = {}): Promise<{ collection: string; cle: string; revision: number | null }[]> {
  const db = requetes(tx);
  // Chaque partie s'écrit selon le geste de son module (brique 99) ; le serveur lui-même n'a pas de rôle.
  const roles = options.serveur ? null : await mesRoles(tx, entreprise);
  if (roles) verifierEcriture(roles, changements);
  const actuels = new Map<string, { contenu: unknown; revision: number; creePar: string | null }>();
  const conflits: { collection: string; cle: string }[] = [];
  for (const c of changements) {
    const a = await db.selectFrom('socle.dossier_v10').select(['contenu', 'revision', 'cree_par'])
      .where('entreprise', '=', entreprise).where('collection', '=', c.collection).where('cle', '=', c.cle).forUpdate().executeTakeFirst();
    if ((a ? Number(a.revision) : null) !== c.revision) conflits.push({ collection: c.collection, cle: c.cle });
    if (a) actuels.set(`${c.collection}/${c.cle}`, { contenu: a.contenu, revision: Number(a.revision), creePar: a.cree_par });
  }
  // Rien n'est écrit tant qu'un seul objet a changé ailleurs : on ne mélange jamais deux versions.
  if (conflits.length) throw new Conflit(conflits);
  if (roles && !permet(roles, (LISTES.serials as { ecrire: string }).ecrire, true)) await verifierSeries(tx, entreprise, changements, actuels);
  // (1.388.95, 03 § 2.1) Un écart d'inventaire qui compte dans le stock (sans `aValider`) ne s'écrit, ne se modifie et ne
  // s'efface que par qui valide les inventaires : le magasinier enregistre le sien en attente, il ne le valide pas lui-même.
  // (1.390.184) Hors de l'inventaire aussi : sans ce droit, on enregistre ce qui SORT sans pièce (casse, matière utilisée)
  // et les transferts entre dépôts, ses deux moitiés ensemble. Tout autre mouvement sans pièce (un ajustement, dans un sens
  // ou dans l'autre) passe par un inventaire, validé par qui valide les inventaires.
  if (roles && !permet(roles, 'stock.inventaire.valider', true)) {
    const compte = (o: unknown) => estObjet(o) && o.source === 'inventaire' && o.aValider !== true;
    const libre = (o: unknown) => o === undefined || o === null || (estObjet(o) && (
      (o.source === 'inventaire' && o.aValider === true)
      || ((o.source === 'casse' || o.source === 'consommation') && Number(o.qty) < 0)
      || o.source === 'transfert'));
    const transferes = new Map<string, number>();
    for (const c of changements) {
      if (c.collection !== 'stockAdjustments') continue;
      const avant = actuels.get(`stockAdjustments/${c.cle}`)?.contenu;
      if (compte(avant) || compte(c.contenu)) throw new Refus('v10.inventaire_a_valider');
      if (!libre(avant) || !libre(c.contenu)) throw new Refus('v10.stock_sans_piece');
      for (const [o, sens] of [[avant, -1], [c.contenu, 1]] as const) {
        if (estObjet(o) && o.source === 'transfert') transferes.set(String(o.itemId), (transferes.get(String(o.itemId)) ?? 0) + sens * (Number(o.qty) || 0));
      }
    }
    // Un transfert ne change pas la quantité totale d'un article : une moitié seule, posée ou effacée, la changerait.
    if ([...transferes.values()].some((q) => Math.abs(q) > 0.0005)) throw new Refus('v10.stock_sans_piece');
  }
  // (1.273.0, audit G01) Les pièces de vente sont une liste d'objets (`documents/<id>`) : la racine n'en porte que la liste
  // vide que l'écran y écrit. Une liste de pièces écrite là échapperait au contrôle de chacune (une facture émise réécrite).
  for (const c of changements) {
    if (c.collection === '_racine' && (c.cle === 'documents' || c.cle === FACTURES_DE_TICKETS) && c.contenu !== null && !(Array.isArray(c.contenu) && c.contenu.length === 0)) {
      throw new Refus('v10.pieces_a_la_racine');
    }
  }
  // La marque de l'exemple (`demo`, `exemple`) est posée par le serveur qui verse l'exemple (exemple.ts), sur l'entreprise
  // d'essai seulement : depuis le poste, elle ne se pose jamais sur une vraie entreprise.
  if (roles && changements.some((c) => c.collection === '_racine' && (c.cle === 'demo' || c.cle === 'exemple') && c.contenu !== null && c.contenu !== false)) {
    const e = (await tx.query('select essai from socle.entreprise where id = $1', [entreprise])).rows[0] as { essai: boolean } | undefined;
    if (!e?.essai) throw new Refus('v10.exemple_reserve');
  }
  // (1.273.0, audit G02) Une version écartée suit les droits de la donnée qu'elle copie (`kind`) : on n'écrit ni n'efface
  // la copie de ce qu'on ne lit pas, et une liste des versions écartées renvoyée par qui n'en voit qu'une part garde
  // celles qu'il ne voyait pas.
  if (roles) {
    for (const c of changements) {
      if (c.collection === 'conflictArchive') {
        const a = actuels.get(`conflictArchive/${c.cle}`)?.contenu;
        if ((a !== undefined && !archiveVisible(roles, a)) || (c.contenu !== null && !archiveVisible(roles, c.contenu))) {
          throw new Refus('v10.partie_interdite', { valeurs: { partie: t('v10.partie.conflictArchive') } });
        }
      }
      if (c.collection === '_racine' && c.cle === 'conflictArchive' && Array.isArray(c.contenu)) {
        const a = actuels.get('_racine/conflictArchive')?.contenu;
        const caches = Array.isArray(a) ? a.filter((e) => !archiveVisible(roles, e)) : [];
        c.contenu = [...caches, ...c.contenu.filter((e) => archiveVisible(roles, e))];
      }
      // (1.390.188) Une marque de suppression suit les droits de la liste qu'elle vise : ni posée, ni effacée par qui n'écrit
      // pas cette liste ; à la racine, celles qu'on n'a pas le droit de poser sont écartées, celles d'un autre restent.
      if (c.collection === 'deleted') {
        const a = actuels.get(`deleted/${c.cle}`)?.contenu;
        if ((a !== undefined && !marqueEcrivable(roles, a)) || (c.contenu !== null && !marqueEcrivable(roles, c.contenu))) {
          throw new Refus('v10.partie_interdite', { valeurs: { partie: t('v10.partie.deleted') } });
        }
      }
      if (c.collection === '_racine' && c.cle === 'deleted' && Array.isArray(c.contenu)) {
        const a = actuels.get('_racine/deleted')?.contenu;
        const gardees = Array.isArray(a) ? a.filter((e) => !marqueEcrivable(roles, e)) : [];
        c.contenu = [...gardees, ...c.contenu.filter((e) => marqueEcrivable(roles, e))];
      }
    }
    // (1.390.222) Qui ne voit pas les coûts ne les écrit pas : il les a reçus sans (droits.ts, `sansCouts`), et ce qu'il
    // renvoie garde ceux du serveur.
    // (1.390.394) Le compte d'un salaire payé, de même : qui ne lit pas les comptes, le serveur l'écrit pour lui.
    if (!permet(roles, 'tresorerie.comptes.voir', false)) await ecrireLesComptesDeLaPaie(tx, entreprise, changements, actuels);
    if (!voitLesCouts(roles)) for (const c of changements) c.contenu = coutsGardes(c.collection, c.cle, actuels.get(`${c.collection}/${c.cle}`)?.contenu, c.contenu);
  }
  // (1.266.7 ; 16 § 10.1, point 13) Le RIB qu'un cabinet n'a pas lu (il le reçoit masqué), il ne l'écrit pas : la fiche
  // garde celui du serveur. Une version écartée d'une fiche de salarié s'écrit sans CIN ni RIB.
  const parCabinet = !options.serveur && changements.some((c) => c.collection === 'employees')
    && (await tx.query('select socle.perimetre_cabinet($1) is not null v', [entreprise])).rows[0]?.v === true;
  for (const c of changements) {
    if (c.contenu === null) continue;
    if (parCabinet && c.collection === 'employees') c.contenu = ribGarde(actuels.get(`employees/${c.cle}`)?.contenu, c.contenu);
    c.contenu = archiveSansIdentite(c.collection, c.cle, c.contenu);
  }
  // Supprimer un brouillon : les siens (brique 117 ; 03 § 1). Dit avec le nom de l'auteur, avant que la base ne le refuse.
  if (!options.serveur) await verifierAuteurs(tx, entreprise, utilisateur, changements, actuels);
  // Un module que l'offre ne contient pas (14c ; serveur/abonnement/offre.ts) : rien de NEUF ne s'y crée, quoi que
  // l'écran envoie ; ce qui existe se corrige et se supprime toujours.
  if (!options.serveur) await refuserHorsOffre(tx, entreprise, changements.filter((c) => c.contenu !== null && !actuels.has(`${c.collection}/${c.cle}`)));
  // Une commande fournisseur qui part au-delà du seuil de l'entreprise : l'accord d'un responsable (brique 114).
  // Une réception validée sur une commande qui n'est pas partie : refusée (lot achats, 05/10/2026).
  if (!options.serveur) {
    const lus = changements.map((c) => ({ collection: c.collection, cle: c.cle, avant: actuels.get(`${c.collection}/${c.cle}`)?.contenu ?? null, apres: c.contenu }));
    await controlerCommandes(tx, entreprise, lus);
    await controlerReceptions(tx, entreprise, lus);
    // La période close (1.266.6 ; 16 § 10.1, point 7) : la paie qui y tombe se refuse, sauf un fait d'argent (04 § 5.1).
    await garderLaCloture(tx, entreprise, lus);
    // Un bulletin payé ou validé ne change plus ; la validation ne vient que du cabinet (1.274.0, audit G05).
    await garderLesBulletins(tx, entreprise, lus);
    // (1.329.0) La suite annoncée d'une facture ou d'un avoir (« Je facturais déjà ») : un réglage fiscal, jamais sur une année
    // où le serveur a déjà donné un numéro (numerotation.ts).
    await garderLaNumerotation(tx, entreprise, roles, lus);
    await garderLaComptaConfiee(tx, entreprise, lus);
  }
  const resultat: { collection: string; cle: string; revision: number | null }[] = [];
  for (const c of changements) {
    const a = actuels.get(`${c.collection}/${c.cle}`);
    if (c.collection === 'documents') {
      c.contenu = identiteTenue(a?.contenu, c.contenu);
      verifierPiece(estObjet(a?.contenu) ? a.contenu : null, estObjet(c.contenu) ? c.contenu : null, options.serveur === true);
      await suivreReglements(tx, entreprise, utilisateur, c.cle, estObjet(c.contenu) ? c.contenu : null);
    }
    if (c.collection === FACTURES_DE_TICKETS && !options.serveur) verifierFactureDeTicket(estObjet(a?.contenu) ? a.contenu : null, estObjet(c.contenu) ? c.contenu : null);
    if (c.contenu === null) {
      await db.deleteFrom('socle.dossier_v10').where('entreprise', '=', entreprise).where('collection', '=', c.collection).where('cle', '=', c.cle).execute();
      resultat.push({ collection: c.collection, cle: c.cle, revision: null });
    } else if (a) {
      await db.updateTable('socle.dossier_v10').set({ contenu: JSON.stringify(c.contenu), rang: c.rang, revision: BigInt(a.revision + 1), modifie_le: new Date(), modifie_par: utilisateur })
        .where('entreprise', '=', entreprise).where('collection', '=', c.collection).where('cle', '=', c.cle).execute();
      resultat.push({ collection: c.collection, cle: c.cle, revision: a.revision + 1 });
    } else {
      await db.insertInto('socle.dossier_v10').values({ entreprise, collection: c.collection, cle: c.cle, rang: c.rang, contenu: JSON.stringify(c.contenu), modifie_par: utilisateur, cree_par: utilisateur }).execute();
      resultat.push({ collection: c.collection, cle: c.cle, revision: 1 });
    }
    // Une pièce qui change, ou qui disparaît, laisse sa trace ; le reste du dossier se relit par ses révisions.
    if (c.collection === 'documents') {
      await tracer(tx, entreprise, c.contenu === null ? 'v10.piece.supprimer' : 'v10.piece.modifier', { type: 'piece_v10', id: null }, a ? { cle: c.cle, revision: a.revision } : null, c.contenu === null ? null : { cle: c.cle });
    }
  }
  // Les achats et les fournisseurs, puis la paie, une fois TOUT l'envoi écrit : une pièce rattachée et
  // sa facture, un achat et son fournisseur, un bulletin et son salarié arrivent souvent ensemble
  // (0013, serveur/v10/achats.ts ; 0014, serveur/v10/paie.ts).
  const lus = changements.map((c) => ({ collection: c.collection, cle: c.cle, avant: actuels.get(`${c.collection}/${c.cle}`)?.contenu ?? null, apres: c.contenu }));
  await suivreAchats(tx, entreprise, utilisateur, lus);
  await suivrePaie(tx, entreprise, utilisateur, lus);
  // Les mouvements libres de la trésorerie (1.79.0) : après la paie, dont les mois disent le compte d'un salaire réglé.
  await suivreMouvements(tx, entreprise, lus);
  // (1.357.6, 0209) Ce qui entre et sort du tiroir hors des tickets, la caisse ouverte : son Z le compte (serveur/caisse/sortie.ts).
  await suivreLeTiroir(tx, entreprise, lus);
  // (1.303.0) Les opérations diverses que le client saisit lui-même : ses comptes à lui, le plan ne les change pas (0194).
  await suivreOperations(tx, entreprise, lus);
  // (1.390.344) L'encaissement d'une facture d'avant SkanFact : la banque contre le client, dans les livres du cabinet aussi.
  await suivreVentesAvant(tx, entreprise, lus);
  // (1.390.392) Le timbre de la facture d'un ticket, et son encaissement.
  await suivreFacturesDeTickets(tx, entreprise, lus);
  // La raison sociale et le matricule de la fiche société sont ceux de l'entreprise (lot facture, 0071).
  await suivreIdentite(tx, entreprise, lus);
  // Le plan comptable changé (comptes, auxiliaires, trésorerie) : tout le brouillard le suit (D3).
  if (await planChange(tx, entreprise, lus)) await reecrireToutLeBrouillard(tx, entreprise);
  return resultat;
}

// ── Supprimer un brouillon : les siens (brique 117 ; 03 § 1 ; 0058) ─────────────────────────────────────────
// Une pièce de vente, une commande fournisseur ou une réception ne se supprime que par son auteur, le propriétaire ou
// un administrateur. Un objet sans auteur connu (d'avant cette règle) : seul un responsable le supprime.
export const PARTIES_A_AUTEUR = ['documents', 'supplierOrders', 'receptions'];
async function verifierAuteurs(tx: Transaction, entreprise: string, utilisateur: string, changements: Changement[],
  actuels: Map<string, { contenu: unknown; creePar: string | null }>) {
  const suppressions = changements.filter((c) => c.contenu === null && PARTIES_A_AUTEUR.includes(c.collection))
    .map((c) => ({ c, a: actuels.get(`${c.collection}/${c.cle}`) })).filter((x) => x.a && x.a.creePar !== utilisateur);
  if (!suppressions.length) return;
  if ((await tx.query(`select socle.mes_roles($1) && array['proprietaire', 'administrateur'] r`, [entreprise])).rows[0]?.r) return;
  const { a } = suppressions[0] as { a: { contenu: unknown; creePar: string | null } };
  const auteur = a.creePar ? String((await tx.query('select nom from socle.utilisateur where id = $1', [a.creePar])).rows[0]?.nom ?? '') : '';
  const contenu = estObjet(a.contenu) ? a.contenu : {};
  const numero = typeof contenu.number === 'string' && contenu.number ? contenu.number : '';
  throw new Refus(auteur ? 'v10.supprimer_le_sien' : 'v10.supprimer_sans_auteur', { valeurs: { piece: numero || rendre(t('v10.ce_brouillon'), 'fr'), auteur } });
}

// ── Émettre une facture ou un avoir du dossier ──────────────────────────────────────────────────
// La série de la v10 de chaque pièce (« FAC-2026-001 », « AVO-2026-001 ») : core.js, PREFIXES ; `SERIE_V10`, numerotation.ts.
type LigneV10 = { label?: unknown; description?: unknown; qty?: unknown; unitPrice?: unknown; vatRate?: unknown; noDiscount?: unknown; discount?: unknown; kind?: unknown; fodec?: unknown; itemId?: unknown; nature?: unknown };

// (1.318.0) Ce que vend une ligne (moteur/piece.ts, `nature`) : celle qu'elle porte déjà (l'avoir copié de sa facture, le
// ticket dont l'article est entré au panier), sinon celle de son article — dite sur sa fiche, ou à défaut : fabriqué (la
// FODEC) → produits, suivi en stock ou kit → marchandises, sinon une prestation. Une ligne sans article qui porte la FODEC
// est un produit fabriqué. À VÉRIFIER avec un comptable : un article suivi en stock qu'on fabrique sans FODEC (le pain d'une
// boulangerie) se dit « produit fabriqué » sur sa fiche.
export function natureDeLaLigne(l: LigneV10, article: Json | null): 'marchandises' | 'produits' | null {
  if (l.nature === 'marchandises' || l.nature === 'produits') return l.nature;
  if (l.nature === 'services') return null;
  if (article) {
    if (article.nature === 'marchandises' || article.nature === 'produits') return article.nature;
    if (article.nature === 'services') return null;
    if (article.fodec === true || l.fodec === true) return 'produits';
    return article.tracked === true || (Array.isArray(article.composants) && article.composants.length > 0) ? 'marchandises' : null;
  }
  return l.fodec === true ? 'produits' : null;
}
// Un nombre de la v10 à `dec` décimales au plus : lu exactement, jamais arrondi en silence (un nombre
// qui en a trop est refusé par le calcul, sur la pièce).
const decimal = (v: unknown, dec: number) => { const t = nombreEnTexte(v); depuisTexte(t, dec); return t; };
// (1.390.397, M58) La pièce porte une remise en montant (`discountAmount`, donnée pour une base de `discountOn`).
const remiseEnMontant = (doc: Json) => Number(nombreEnTexte(doc.discountAmount ?? 0)) !== 0 && Number(nombreEnTexte(doc.discountOn ?? 0)) !== 0;

// (1.390.96, revue du 30/11, BACK-6) Ce que le poste envoie de travers se refuse en le nommant, AVANT tout geste : une
// remise ou une TVA de 150 %, un prix à sept décimales, un montant qui fait déborder la base, une devise inconnue ou sans
// cours, un 31 février, une pièce sans ligne — tout cela tombait en erreur 500 (« réessaie », sans fin). Les bornes sont
// celles de la base et du calcul (BACK-1 : les taux de TVA admis, la retenue au plus haut taux connu).
async function lirePieceAEmettre(tx: Transaction, doc: Json) {
  if (!estJour(doc.date)) throw new Refus('v10.date_illisible', { valeurs: { date: String(doc.date ?? '').slice(0, 30) } });
  const enPourcent = (x: bigint) => `${versTexte(x, DECIMALES.taux).replace(/\.?0+$/, '').replace('.', ',')} %`;
  const lire = (v: unknown, dec: number, quoi: ReturnType<typeof t>): bigint => {
    const texte = nombreEnTexte(v ?? 0);
    try { return depuisTexte(texte, dec); } catch { throw new Refus('v10.nombre_illisible', { valeurs: { quoi, valeur: texte.slice(0, 40), decimales: String(dec) } }); }
  };
  const retenue = lire(doc.withholdingRate, DECIMALES.taux, t('v10.quoi.retenue'));
  if (retenue < 0n || retenue > TAUX_RETENUE_MAX) throw new Refus('ventes.taux_retenue_inconnu', { valeurs: { taux: enPourcent(retenue), max: enPourcent(TAUX_RETENUE_MAX) } });
  const dev = devise(doc.currency);
  if (dev !== 'TND') {
    const connue = await requetes(tx).selectFrom('socle.devise').select('code').where('code', '=', dev).executeTakeFirst();
    if (!connue) throw new Refus('v10.devise_inconnue', { valeurs: { devise: dev.slice(0, 10) } });
    if (lire(doc.exchangeRate, DECIMALES.cours, t('v10.quoi.cours')) <= 0n) throw new Refus('v10.cours_manquant', { valeurs: { devise: dev } });
  }
  if (remiseEnMontant(doc)) {
    const { decimales } = await requetes(tx).selectFrom('socle.devise').select('decimales').where('code', '=', dev).executeTakeFirstOrThrow();
    const montant = lire(doc.discountAmount, decimales, t('v10.quoi.remise_piece')), sur = lire(doc.discountOn, decimales, t('v10.quoi.remise_piece'));
    if (montant < 0n || montant > sur) throw new Refus('v10.remise_hors_bornes');
  }
  const lignes = (Array.isArray(doc.lines) ? doc.lines as LigneV10[] : []).filter((l) => estObjet(l) && l.kind !== 'titre');
  if (!lignes.length) throw new Refus('ventes.sans_ligne');
  const plafond = PLAFOND_UNITES * 10n ** BigInt(DECIMALES.quantite + DECIMALES.prix);
  for (const l of lignes) {
    const nom = String(l.label ?? '').trim().slice(0, 60) || '—';
    const q = lire(l.qty, DECIMALES.quantite, t('v10.quoi.quantite', { ligne: nom }));
    const p = lire(l.unitPrice, DECIMALES.prix, t('v10.quoi.prix', { ligne: nom }));
    if ((q < 0n ? -q : q) * (p < 0n ? -p : p) > plafond) throw new Refus('v10.ligne_trop_grande', { valeurs: { ligne: nom } });
    const tva = doc.export === true ? 0n : lire(l.vatRate, DECIMALES.taux, t('v10.quoi.tva', { ligne: nom }));
    if (!TAUX_TVA_ADMIS.includes(tva)) throw new Refus('ventes.taux_tva_inconnu', { valeurs: { taux: enPourcent(tva), ligne: nom, admis: TAUX_TVA_ADMIS.map(enPourcent).join(', ') } });
    const remise = lire(l.discount, DECIMALES.taux, t('v10.quoi.remise', { ligne: nom }));
    if (remise < 0n || remise > 1_000_000n) throw new Refus('v10.remise_ligne_hors_bornes', { valeurs: { ligne: nom } });
  }
}

// Le client du dossier, tel qu'il est aujourd'hui : sa fiche du serveur le suit.
// (#28, ROB-4) Une seule écriture qui crée OU met à jour : deux émissions simultanées pour le même client nouveau lisaient
// toutes deux « absent », et la seconde tombait sur la contrainte tiers_ref_v10 (une erreur 500 sans un mot).
export async function tiersDuDossier(tx: Transaction, entreprise: string, client: Json): Promise<string> {
  const fiche = {
    raison_sociale: String(client.name ?? '').trim() || '—', identifiant: String(client.matricule ?? '').trim() || null,
    adresse: adresseImprimee(client) || null, email: String(client.email ?? '') || null, telephone: String(client.phone ?? '') || null,
    devise: devise(client.currency),
  };
  return (await requetes(tx).insertInto('socle.tiers').values({ entreprise, nature: 'societe', ...fiche, type_identifiant: fiche.identifiant ? 'matricule' : null, pays: 'TN', roles: ['client'], ref_v10: String(client.id) })
    .onConflict((oc) => oc.columns(['entreprise', 'ref_v10']).where((eb) => eb.not(eb('ref_v10', 'is', null)))
      .doUpdateSet({ ...fiche, type_identifiant: fiche.identifiant ? 'matricule' : null }))
    .returning('id').executeTakeFirstOrThrow()).id;
}
// Le client « Vente au comptoir » : une fiche à part, la même pour tous les passants.
export const auComptoir = (): Json => ({ id: '__comptoir', name: rendre(t('caisse.comptoir'), 'fr') });
export const societeDuDossier = async (tx: Transaction, entreprise: string): Promise<Json> => commeLaV10((await requetes(tx).selectFrom('socle.dossier_v10').select('contenu')
  .where('entreprise', '=', entreprise).where('collection', '=', '_racine').where('cle', '=', 'company').executeTakeFirst())?.contenu ?? {}) as Json;

// Le fichier de la facture électronique d'une pièce émise, écrit maintenant et gardé (jamais réécrit) ; ses montants sont ceux que le
// serveur vient de sceller, sinon rien n'est émis. Une fiche qui ne permet pas le fichier n'en a pas : il s'écrira à la main.
export async function garderLeTeif(tx: Transaction, entreprise: string, utilisateur: string, piece: string, o: { contenu: unknown; client: Json; societe: Json; origine: unknown; emise: Awaited<ReturnType<typeof emettre>> }) {
  const f = fichierTeif(commeLaV10(o.contenu) as Json, commeLaV10(o.client) as Json, o.societe, o.origine ? commeLaV10(o.origine) as Json : null);
  if (!f.ok) return;
  const dec = o.emise.devise.decimales, x = o.emise.totaux;
  const ecart = ecartAvecLeServeur(f.xml, { ttc: versTexte(x.totalTTC, dec), tva: versTexte(x.totalTVA, dec), ht: versTexte(x.netHT, dec) });
  if (ecart) throw new Refus('efacture.ecart', { valeurs: ecart });
  await tx.query(`insert into ventes.efacture (piece, entreprise, nom, xml, empreinte, version, ecrit_le, ecrit_par)
    values ($1, $2, $3, $4, $5, $6, now(), $7)`, [piece, entreprise, f.nom, f.xml, createHash('sha256').update(f.xml, 'utf8').digest('hex'), f.version, utilisateur]);
}

// (1.390.397) Le timbre qu'un ticket déjà imprimé porte, et la règle qui le lui a donné : celle des tickets, ce jour-là ; celle d'une facture,
// avant que les tickets aient la leur ; ou un tarif de ticket d'avant, que la page n'avait pas relu. Aucune : le total se compare, comme toujours.
async function regleDuTimbreImprime(tx: Transaction, entreprise: string, montant: bigint, date: string): Promise<{ regle: RegleLue; dUneFacture?: true } | null> {
  const egale = (r: RegleLue | null): r is RegleLue => r !== null && BigInt(r.valeur as string | number) === montant;
  const ticket = await regle(tx, entreprise, 'timbre.ticket', date), facture = await regle(tx, entreprise, 'timbre.facture', date);
  if (egale(ticket)) return { regle: ticket };
  if (egale(facture)) return { regle: facture, dUneFacture: true };
  const avant = (await tx.query(`select valeur, 'commune' origine, id regle, source from socle.regle_fiscale where code = 'timbre.ticket' and debut <= $1::date and valeur #>> '{}' = $2 order by debut desc limit 1`, [date, montant.toString()])).rows[0] as RegleLue | undefined;
  return avant ? { regle: avant } : null;
}

// `type` : la pièce que la route émet (chacune a son geste : un commercial émet une facture, pas un
// avoir, 03 § 2.1). Une pièce d'un autre type ne passe pas par cette route.
// `ticket` (brique 115) : un ticket de caisse, par sa route à lui ; il a sa série (TIC, puis TIC2… une par caisse) et peut se vendre à un passant
// (le client « Vente au comptoir »). Une facture marquée ticket ne passe pas par la route des factures, ni l'inverse.
export async function emettreDepuisV10(tx: Transaction, entreprise: string, utilisateur: string,
  // `netAPayer` : celui que l'écran a montré ; `null` pour une pièce que le serveur fait seul (brique 129).
  demande: { document: Json; client: Json | null; revision: number | null; rang: number | null; netAPayer: string | null }, type: 'facture' | 'avoir' = 'facture',
  // `horsLigne` (1.390.392) : un ticket déjà imprimé.
  options: { ticket?: boolean; horsLigne?: boolean; serieTicket?: string; retour?: boolean } = {}) {
  const db = requetes(tx);
  const doc: Json = { ...demande.document };
  // (1.390.392) Un avoir sur un ticket qui a sa facture la cite, et garde son client : seul le serveur le pose.
  const citee = type === 'avoir' && typeof doc.creditOf === 'string' && doc.creditOf ? await factureACiter(tx, entreprise, doc.creditOf) : null;
  const factureDuTicket = citee?.facture;
  if (factureDuTicket) doc.factureDuTicket = { id: factureDuTicket.id, number: factureDuTicket.number, date: factureDuTicket.date, client: factureDuTicket.client };
  else delete doc.factureDuTicket;
  const cle = String(doc.id ?? '');
  if (!cle || doc.type !== type) throw new Refus('ventes.seule_facture');
  const ticket = options.ticket === true;
  if (ticket !== (doc.ticket === true)) throw new Refus(ticket ? 'caisse.pas_un_ticket' : 'v10.ticket_par_la_caisse');
  // Un paiement ne se saisit qu'une fois la facture émise.
  if (Array.isArray(doc.payments) && doc.payments.length) throw new Refus('v10.reglement_sur_brouillon');
  // (#28, ROB-8) Une remise de 150 % donnait un net à payer négatif, émis et numéroté.
  const tauxR = Number(nombreEnTexte(doc.discountRate ?? 0));
  // (1.390.397, M58) Un ticket se remise en pour cent, que la limite du caissier et la fidélité relisent : jamais en montant.
  if (!(tauxR >= 0 && tauxR <= 100) || ((ticket || options.retour === true) && remiseEnMontant(doc))) throw new Refus('v10.remise_hors_bornes');
  // (#28, ROB-7) Une date à plus d'un an devant, ou avant 2000, ouvrait une série FAC-2099 légale ; la refuser AVANT le
  // numéro, en la nommant (le timbre « non renseigné au 01/01/1900 » parlait d'autre chose).
  const jourPiece = Date.parse(String(doc.date ?? '') + 'T00:00:00Z');
  if (Number.isFinite(jourPiece) && (jourPiece - Date.now() > 366 * 86400000 || String(doc.date) < '2000-01-01')) throw new Refus('v10.date_absurde', { valeurs: { date: String(doc.date).split('-').reverse().join('/') } });
  await lirePieceAEmettre(tx, doc);
  const stocke = await db.selectFrom('socle.dossier_v10').select(['contenu', 'revision'])
    .where('entreprise', '=', entreprise).where('collection', '=', 'documents').where('cle', '=', cle).forUpdate().executeTakeFirst();
  if ((stocke ? Number(stocke.revision) : null) !== demande.revision) {
    // (1.390.251, vu en production le 13/12/2026) La réponse d'une émission s'est perdue en route (une coupure de quelques
    // secondes) : le serveur a émis, la page tient encore son brouillon et réessaie. Elle reçoit la pièce DÉJÀ émise, son
    // numéro compris, au lieu d'un conflit avec « un autre poste » qui n'était qu'elle-même. La même pièce seulement : son
    // identifiant, son type, son client ; et seulement à qui avait une révision plus ancienne.
    const deja = estObjet(stocke?.contenu) ? stocke.contenu as Json : null;
    if (stocke && deja && emise(deja) && deja.type === type && String(deja.clientId ?? '') === String(doc.clientId ?? '')
      && (demande.revision === null || demande.revision < Number(stocke.revision))) {
      return { contenu: deja, revision: Number(stocke.revision), numero: String(deja.number), dejaEmise: true };
    }
    throw new Conflit([{ collection: 'documents', cle }]);
  }
  if (emise(estObjet(stocke?.contenu) ? stocke.contenu : null)) throw new Refus('ventes.deja_emise');
  // Un ticket sans client se vend « au comptoir » : une fiche à part, la même pour tous les passants. Le retour d'un tel
  // ticket (brique 124) aussi.
  const retour = options.retour === true && type === 'avoir';
  // (1.155.0, maquette de la facture) Le client de passage : une facture sans fiche, pour un particulier qui paie sur
  // place. Elle se range sur la même fiche « au comptoir » ; le nom et l'identifiant tapés restent sur la pièce (scellés).
  const passage = type === 'facture' && !ticket && !doc.clientId && estObjet(doc.passage);
  const comptoir = (ticket || retour || passage) && !doc.clientId;
  // Le client : sa fiche telle que le dossier la garde, jamais celle que la demande apporte (qui émet n'a pas forcément le
  // droit de changer une fiche client). La demande ne sert que si la fiche n'est pas encore rangée.
  const rangee = comptoir || typeof doc.clientId !== 'string' ? undefined : (await db.selectFrom('socle.dossier_v10').select('contenu')
    .where('entreprise', '=', entreprise).where('collection', '=', 'clients').where('cle', '=', doc.clientId).executeTakeFirst())?.contenu;
  const client: Json | null = comptoir ? auComptoir() : estObjet(rangee) ? rangee as Json : demande.client;
  if (!client || typeof client.id !== 'string' || (!comptoir && client.id !== doc.clientId)) throw new Refus('v10.client_manquant');
  // La facture électronique (brique 80) : la fiche de l'entreprise dit si elle y est soumise. Soumise, une
  // pièce dont le fichier TEIF serait refusé (un matricule, l'identifiant du client) ne s'émet pas : c'est
  // dit AVANT le numéro (un numéro pris ne se reprend pas).
  const societe = await societeDuDossier(tx, entreprise);
  // Les ventes aux particuliers restent hors d'El Fatoora selon plusieurs guides (À VÉRIFIER avec TTN) : le passage aussi.
  if (societe.efacture === true && !doc.ticket && !retour && !passage) {
    const manques = manquesAvantNumero(commeLaV10(doc) as Json, commeLaV10(client) as Json, societe);
    if (manques.length) throw new Refus('efacture.manques', { valeurs: { manques: manques.map((m) => m.message).join(' ') } });
  }

  // L'encours autorisé du client (brique 98 ; 03 D11) : au-delà, une facture ne s'émet qu'avec l'accord d'un
  // responsable, quand l'entreprise le demande. Dit AVANT le numéro.
  // La remise au-delà du seuil de l'entreprise (brique 103) : de même, l'accord d'un responsable.
  // (Un ticket est payé dans le geste : pas d'encours ; sa remise relève de la caisse, 03 § 2.1.)
  const accordRemise = type === 'facture' && !ticket ? await controlerRemise(tx, entreprise, cle, doc) : null;
  const accord = type === 'facture' && !ticket ? await controlerEncours(tx, entreprise, cle, doc) : null;

  // 1. Le client, tel qu'il est aujourd'hui dans le dossier : sa fiche du serveur le suit.
  const tiers = await tiersDuDossier(tx, entreprise, client);

  // Un avoir : la facture qu'il corrige, émise dans le dossier ET au serveur.
  let corrige: string | undefined;
  if (type === 'avoir') {
    const f = typeof doc.creditOf === 'string' && doc.creditOf !== '' ? doc.creditOf : null;
    if (!f) throw new Refus('ventes.avoir_sans_facture');
    const piece = await db.selectFrom('ventes.piece').select(['id', 'statut']).where('entreprise', '=', entreprise).where('ref_v10', '=', f).where('type', '=', 'facture').executeTakeFirst();
    if (piece?.statut !== 'emise') throw new Refus('ventes.avoir_facture_non_emise');
    corrige = piece.id;
  }

  // (1.318.0) Les articles des lignes, pour la nature de chacune.
  const lignesV10 = Array.isArray(doc.lines) ? doc.lines as LigneV10[] : [];
  const idsArticles = [...new Set(lignesV10.map((l) => (typeof l.itemId === 'string' ? l.itemId : '')).filter((x) => x !== ''))];
  const articles = new Map(idsArticles.length ? (await db.selectFrom('socle.dossier_v10').select(['cle', 'contenu'])
    .where('entreprise', '=', entreprise).where('collection', '=', 'catalog').where('cle', 'in', idsArticles).execute())
    .map((o) => [o.cle, estObjet(o.contenu) ? commeLaV10(o.contenu) as Json : null]) : []);
  const natureDe = (l: LigneV10) => natureDeLaLigne(l, typeof l.itemId === 'string' ? articles.get(l.itemId) ?? null : null);

  // 2. Le brouillon du serveur, refait à partir de la pièce du dossier.
  const ancien = await db.selectFrom('ventes.piece').select(['id', 'statut']).where('entreprise', '=', entreprise).where('ref_v10', '=', cle).executeTakeFirst();
  if (ancien?.statut === 'emise') throw new Refus('ventes.deja_emise');
  if (ancien) await supprimerBrouillon(tx, entreprise, ancien.id);
  const dev = devise(doc.currency);
  // (1.390.397) Un ticket imprimé sans réseau avec un timbre à zéro (sa page n'avait pas encore lu le tarif) n'en porte pas : le total que le
  // client a payé est le bon. Refusé, il retenait tous les suivants.
  const sansTimbreImprime = ticket && options.horsLigne === true && !(Number(nombreEnTexte(doc.stampFee ?? 0)) > 0);
  const b: BrouillonSaisi = {
    type, tiers, datePiece: String(doc.date ?? ''), ...(doc.dueDate ? { echeance: String(doc.dueDate) } : {}), ...(corrige ? { corrige } : {}),
    ...(dev === 'TND' ? {} : { devise: dev, cours: decimal(doc.exchangeRate, DECIMALES.cours) }),
    // (1.390.397, M58) La remise en montant d'un « Total voulu » remplace le taux, comme à l'écran (core.js).
    ...(remiseEnMontant(doc) ? { remiseMontant: { montant: nombreEnTexte(doc.discountAmount), sur: nombreEnTexte(doc.discountOn) } } : { tauxRemise: decimal(doc.discountRate ?? 0, DECIMALES.taux) }),
    tauxRetenue: decimal(doc.withholdingRate ?? 0, DECIMALES.taux),
    // (1.155.0) Une vente à l'exportation ne paie pas le timbre : le serveur le retire comme l'écran (core.js).
    ...(doc.export === true || sansTimbreImprime ? { appliquerTimbre: false } : doc.applyStamp === undefined ? {} : { appliquerTimbre: doc.applyStamp !== false }),
    // Le prix d'étiquette fait foi (lot caisse 3) : le ticket et l'avoir de son retour se calculent TTC d'abord ;
    // une facture, jamais (le drapeau qu'un écran y mettrait ne change rien).
    ...((ticket || retour) && doc.prixTtc === true ? { prixTtc: true } : {}),
    // (1.275.0, audit G04) La règle de calcul de la pièce du dossier : 2 pour celle qui naît depuis 1.275.0, 1 pour celle d'avant.
    calcul: doc.calcul === 2 ? 2 : 1,
    ...(doc.subject ? { objet: String(doc.subject) } : {}), ...(doc.notes ? { notes: String(doc.notes).slice(0, 4000) } : {}),
    // Une ligne de titre (1.155.0) ne compte pour rien : elle ne passe pas au serveur (le PDF et l'écran la gardent).
    lignes: lignesV10.filter((l) => l.kind !== 'titre').map((l) => ({
      designation: String(l.label ?? '').trim() || '—', ...(l.description ? { description: String(l.description) } : {}),
      quantite: decimal(l.qty ?? 0, DECIMALES.quantite), prixUnitaire: decimal(l.unitPrice ?? 0, DECIMALES.prix),
      // (1.360.1) Une vente à l'exportation n'a pas de TVA, quelle que soit la ligne : la même règle que l'écran (core.js).
      tauxTva: decimal(doc.export === true ? 0 : l.vatRate ?? 0, DECIMALES.taux),
      ...(l.noDiscount ? { sansRemise: true } : {}),
      // Une remise à virgule arrive en texte exact ({ "~n": "7.5" }) : on la lit comme les autres nombres, jamais par Number().
      ...(Number(nombreEnTexte(l.discount)) ? { tauxRemise: decimal(l.discount, DECIMALES.taux) } : {}),
      // La FODEC de la ligne (1.155.0) : un drapeau ; son taux, le serveur le lit à la date de la pièce.
      ...(l.fodec === true ? { fodec: true } : {}),
      ...((n) => (n ? { nature: n } : {}))(natureDe(l)),
    })),
  };
  const piece = await creerBrouillon(tx, utilisateur, entreprise, b);
  await db.updateTable('ventes.piece').set({ ref_v10: cle }).where('id', '=', piece).execute();

  // 3. La série de la v10 (« FAC-2026-001 », « AVO-2026-001 ») : créée au premier besoin, comme la
  //    v10 numérotait dès la première pièce.
  const prefixe = ticket ? options.serieTicket ?? 'TIC' : SERIE_V10[type] ?? 'FAC';
  // Créée au premier besoin par l'émission elle-même (brique 99) : un commercial n'a pas à créer la série.
  // Le retour à la caisse (brique 124) : la série des avoirs, que le caissier prend aussi pour ce geste-là.
  const serie = retour ? String((await tx.query('select caisse.serie_retour($1) id', [entreprise])).rows[0].id)
    : String((await tx.query('select ventes.serie_v10($1, $2, $3) id', [entreprise, type, prefixe])).rows[0].id);
  // (1.329.0) La première pièce d'une année encore vierge part de la suite annoncée (« Je facturais déjà », numerotation.ts) :
  // le serveur donnait FAC-2026-001 sous un récapitulatif qui annonçait FAC-2026-048. Le ticket et le retour à la caisse
  // ont leurs propres séries, que personne ne « continue ».
  if (!ticket && !retour) await reprendreAvantEmission(tx, entreprise, serie, type, String(doc.date ?? ''));

  // 4. L'émission : les contrôles, le numéro, les montants en entiers, le maillon.
  // (1.390.392) Le timbre d'un ticket a son tarif (`timbre.ticket`). Encaissé sans réseau, le papier est parti : il garde le timbre qu'il
  // porte, que le client a payé.
  const surLePapier = ticket && doc.applyStamp === true ? depuisTexte(nombreEnTexte(doc.stampFee ?? 0), 3) : 0n;
  const imprime = options.horsLigne && surLePapier > 0n ? await regleDuTimbreImprime(tx, entreprise, surLePapier, String(doc.date ?? '')) : null;
  const r = await emettre(tx, utilisateur, entreprise, piece, serie, { timbreDuTicket: ticket && !imprime?.dUneFacture, timbreImprime: imprime?.regle,
    ...(factureDuTicket ? { copie: { factureDuTicket: { numero: factureDuTicket.number, date: factureDuTicket.date, client: factureDuTicket.client } } } : {}) });
  // Deux chemins, un chiffre : le net à payer que l'écran de la v10 a montré doit être celui que le
  // serveur scelle. Sinon rien n'est émis (et aucun numéro n'est pris : tout s'annule).
  const serveur = versTexte(r.totaux.netAPayer, r.devise.decimales);
  // (1.379.6, issue 15 V-1) Les deux montants du refus se lisent comme sur l'écran : « 210,987 DT », jamais « 210.987 ».
  const dit = (m: string) => `${m.replace('.', ',')} ${r.devise.code === 'TND' ? 'DT' : r.devise.code}`;
  // (1.390.397) Au comptoir, l'écart n'est que celui du timbre : la page ne connaît pas encore son tarif (ouverte avant une mise à jour, ou
  // avant qu'il change). Chaque vente était refusée sans dire quoi faire.
  if (ticket && !options.horsLigne && demande.netAPayer !== null && serveur !== demande.netAPayer && r.devise.code === 'TND' && surLePapier !== r.totaux.timbre
    && demande.netAPayer === versTexte(r.totaux.netAPayer - r.totaux.timbre + surLePapier, 3)) throw new Refus('caisse.timbre_a_relire', { valeurs: { ecran: dit(demande.netAPayer), serveur: dit(serveur) } });
  if (demande.netAPayer !== null && serveur !== demande.netAPayer) throw new Refus('v10.ecart_montant', { valeurs: { ecran: dit(demande.netAPayer), serveur: dit(serveur) } });
  // (1.379.6, issue 15 V-1) Le seuil de retenue que le serveur vient d'appliquer est gardé SUR la pièce du dossier quand
  // l'écran ne l'y avait pas posé (une facture née d'un contrat, d'un lot, ou ouverte avant que les règles soient lues) :
  // sans lui, l'écran montrait une retenue que le serveur n'a pas scellée, et l'avoir de cette facture était refusé
  // (« 210,987 à l'écran, 214,200 au serveur »).
  const sansSeuil = doc.seuilRetenue === undefined || doc.seuilRetenue === null || doc.seuilRetenue === '';
  const horsTimbre = r.totaux.netHT + r.totaux.fodec + r.totaux.totalTVA;
  const sousLeSeuil = sansSeuil && (type === 'facture' || type === 'avoir') && Number(nombreEnTexte(doc.withholdingRate ?? 0)) > 0 && r.totaux.retenue === 0n && horsTimbre > 0n;
  const seuilLu = sousLeSeuil ? await regle(tx, entreprise, 'retenue.seuil', String(doc.date ?? '')) : null;
  // (1.390.388) De même le taux de la FODEC, quand le serveur vient d'en compter et que la pièce ne le porte pas (la facture
  // d'un contrat émis seul) : sans lui, l'écran et le PDF disaient 1 191,000 pour une facture scellée à 1 202,900, et le
  // contrôle du fichier de la facture électronique refusait l'émission.
  const sansTauxFodec = doc.fodecRate === undefined || doc.fodecRate === null || doc.fodecRate === '';
  const fodecLu = sansTauxFodec && r.totaux.fodec !== 0n ? await regle(tx, entreprise, 'fodec.taux', String(doc.date ?? '')) : null;

  // 5. La pièce du dossier devient émise, avec le numéro du serveur.
  // L'instant de l'émission (`issuedTs`), la v10 le pose elle-même juste après, comme avant.
  // (1.318.0) Chaque ligne d'une facture ou d'un avoir garde sa nature, figée comme ses montants : le livre de l'entreprise la
  // lit (core.js) comme celui du serveur, et un article qui change de nature ne déplace aucune vente déjà émise. Le ticket
  // la porte depuis le panier (son contenu, chaîné par le poste de caisse, ne change pas ici).
  const lignesFigees = ticket ? doc.lines : lignesV10.map((l) => {
    if (!estObjet(l) || l.kind === 'titre') return l;
    const n = natureDe(l);
    const figee = n && l.nature !== n ? { ...l, nature: n } : l;
    // (1.360.1) Une vente à l'exportation garde dans le dossier le taux que le serveur vient de sceller (0 %) : sinon la pièce
    // émise par un autre chemin que l'éditeur s'affichait TVA comprise (1 190 € pour 1 000 € scellés), et son fichier
    // de facture électronique se serait calculé sur 19 %.
    return doc.export === true && Number(nombreEnTexte(figee.vatRate)) !== 0 ? { ...figee, vatRate: 0 } : figee;
  });
  const contenu = { ...doc, ...(Array.isArray(doc.lines) ? { lines: lignesFigees } : {}), number: r.numero, status: STATUT_EMISE[type], stampFee: enNombreV10(versTexte(r.totaux.timbreBase, 3)),
    ...(seuilLu ? { seuilRetenue: Number(seuilLu.valeur) / 1000 } : {}),
    ...(fodecLu ? { fodecRate: enNombreV10(versTexte(BigInt(fodecLu.valeur as string | number), 4)) } : {}),
    // La pièce émise avec un accord porte les deux noms (03 D11).
    ...(accord ? { accordEncours: accord } : {}), ...(accordRemise ? { accordRemise } : {}),
    // (1.390.392, Y28) L'identité du client et de l'entreprise, telle qu'à cet instant dans les fiches du serveur, jamais telle que
    // l'écran l'envoie : la pièce se réimprime avec elle. Un ticket s'imprime à la caisse, sans elle.
    // (1.390.396) L'avoir d'un ticket facturé garde le client de sa facture ; celui d'un retour, ce que son papier en dit.
    identite: ticket ? undefined : identiteALEmission(factureDuTicket && estObjet(factureDuTicket.client) ? factureDuTicket.client : comptoir ? null : retour ? clientDeLaCaisse(client) : client, societe) };
  // 6. Le fichier de la facture électronique, écrit maintenant et gardé (jamais réécrit) ; ses montants
  //    sont ceux que le serveur vient de sceller, sinon rien n'est émis. Une entreprise non soumise dont
  //    la fiche ne permet pas le fichier émet quand même : il s'écrira à la main, comme dans la v10.
  // (1.390.392) Le retour d'un ticket facturé : sa facture est partie avec son fichier, l'avoir a le sien, qui la cite.
  if (citee ? citee.fichier : !doc.ticket && !retour) {
    const origine = factureDuTicket ?? (corrige && typeof doc.creditOf === 'string' ? (await db.selectFrom('socle.dossier_v10').select('contenu')
      .where('entreprise', '=', entreprise).where('collection', '=', 'documents').where('cle', '=', doc.creditOf).executeTakeFirst())?.contenu ?? null : null);
    await garderLeTeif(tx, entreprise, utilisateur, piece, { contenu: factureDuTicket ? { ...contenu, creditOfNumber: factureDuTicket.number } : contenu,
      client: factureDuTicket && estObjet(factureDuTicket.client) ? factureDuTicket.client : client, societe, origine, emise: r });
  }

  if (stocke) {
    await db.updateTable('socle.dossier_v10').set({ contenu: JSON.stringify(contenu), revision: BigInt(Number(stocke.revision) + 1), modifie_le: new Date(), modifie_par: utilisateur })
      .where('entreprise', '=', entreprise).where('collection', '=', 'documents').where('cle', '=', cle).execute();
  } else {
    await db.insertInto('socle.dossier_v10').values({ entreprise, collection: 'documents', cle, rang: demande.rang, contenu: JSON.stringify(contenu), modifie_par: utilisateur, cree_par: utilisateur }).execute();
  }
  return { contenu, revision: stocke ? Number(stocke.revision) + 1 : 1, numero: r.numero };
}
