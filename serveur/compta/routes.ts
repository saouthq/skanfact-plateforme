// Les routes du module Comptabilité : les livres que le serveur tient (docs/ecritures.md § 5).
//   - le journal : les écritures dans l'ordre des dates, page après page, chacune avec ses lignes ;
//   - la balance : chaque compte, ses débits, ses crédits, son solde, et les totaux ;
//   - le grand livre d'un compte (et de ses sous-comptes) : le solde avant, chaque ligne et le solde
//     après elle, page après page.
// Les nombres sortent en TEXTE exact (« 1191.000 ») : jamais en nombre à virgule (01 R3).

import { sql } from 'kysely';
import { z } from 'zod';
import { versTexte } from '../../moteur/argent.ts';
import { NUMERO_DE_COMPTE } from '../../moteur/comptes.ts';
import type { Route } from '../app.ts';
import { requetes, type Transaction } from '../base.ts';
import { lireEfacture } from '../cabinet/porte.ts';
import type { Contexte } from '../connexion.ts';
import { motif, t } from '../../textes/index.ts';
import { routesAnnuel } from './annuel.ts';
import { routesLiasse } from './liasse.ts';
import { routesBanque } from './banque.ts';
import { routesDeclaration } from './declaration.ts';
import { routesImmobilisations } from './immobilisations.ts';
import { routesInventaire } from './inventaire.ts';
import { routesQuestions } from './questions.ts';
import { routesExercice } from './exercice.ts';
import { routesSaisie } from './saisie.ts';
import './textes.ts';

const LIMITE_MAX = 500;
// (1.390.396) Les écritures d'un livre se lisent par 2 000 : le Cabinet relit l'année après chaque geste, et par 500 un dossier
// de 1 500 écritures attendait quatre allers-retours, l'un après l'autre.
const LIMITE_LIVRE = 2000;
const limite = (q: Record<string, string>, max = LIMITE_MAX) => Math.min(Math.max(Number(q.limite ?? 100) || 100, 1), max);
const uuid = z.string().uuid();
const JOURNAUX = ['VT', 'AC', 'BQ', 'CA', 'OD', 'PAIE', 'AN'];
const m = (v: bigint) => versTexte(v, 3);
const champInvalide = (champ: string, raison: ReturnType<typeof t>) => ({ statut: 400 as const, corps: { motif: motif('commun.champ_invalide', { champ, raison }), champ } });
const estJour = (v: string | undefined) => v !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

// La période demandée (`du`, `au`, l'une ou l'autre, ou aucune), ou le refus qui dit ce qui ne va pas.
function periode(q: Record<string, string>): { du: string | null; au: string | null } | ReturnType<typeof champInvalide> {
  if (q.du !== undefined && !estJour(q.du)) return champInvalide('du', t('champ.jour'));
  if (q.au !== undefined && !estJour(q.au)) return champInvalide('au', t('champ.jour'));
  const du = q.du ?? null, au = q.au ?? null;
  if (du && au && au < du) return champInvalide('au', t('compta.champ.fin_avant_debut'));
  return { du, au };
}
// Le curseur d'une page : la date et l'identifiant de la dernière écriture (ou ligne) vue.
const versCurseur = (date: string, id: string) => Buffer.from(JSON.stringify([date, id])).toString('base64url');
function depuisCurseur(texte: string | undefined): [string, string] | null {
  if (!texte) return null;
  try {
    const [d, id] = JSON.parse(Buffer.from(texte, 'base64url').toString('utf8')) as unknown[];
    if (typeof d === 'string' && estJour(d) && typeof id === 'string' && uuid.safeParse(id).success) return [d, id];
  } catch { /* illisible : on repart du début */ }
  return null;
}

// Le solde d'un compte (et de ses sous-comptes) avant une date, ou avant une ligne de cette date.
async function soldeAvant(tx: Transaction, entreprise: string, compte: string, date: string | null, apres: [string, string] | null): Promise<bigint> {
  if (!date && !apres) return 0n;
  const borne = apres ? sql`(e.date_ecriture, l.id) <= (${apres[0]}::date, ${apres[1]}::uuid)` : sql`e.date_ecriture < ${date}::date`;
  const prefixe = `${compte}%`;
  const r = (await sql<{ solde: string | null }>`
    select sum(l.debit - l.credit)::text solde from compta.ligne l join compta.ecriture e on e.id = l.ecriture
     where l.entreprise = ${entreprise} and l.compte like ${prefixe} and ${borne}`.execute(requetes(tx))).rows[0];
  return BigInt(r?.solde ?? '0');
}

export function routesCompta(ctx: Contexte): Route<never>[] {
  void ctx;
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };

  // Le journal, dans l'ordre des dates ; `journal` le restreint à un journal (VT, BQ…).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/ecritures', geste: 'compta.livres.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const p = periode(query);
      if ('statut' in p) return p;
      if (query.journal !== undefined && !JOURNAUX.includes(query.journal)) return champInvalide('journal', t('compta.champ.journal'));
      const entreprise = params.entreprise ?? '';
      const n = limite(query, LIMITE_LIVRE);
      const apres = depuisCurseur(query.apres);
      const db = requetes(tx);
      const ecritures = await db.selectFrom('compta.ecriture').selectAll().where('entreprise', '=', entreprise)
        .$if(p.du !== null, (q) => q.where('date_ecriture', '>=', p.du ?? ''))
        .$if(p.au !== null, (q) => q.where('date_ecriture', '<=', p.au ?? ''))
        .$if(query.journal !== undefined, (q) => q.where('journal', '=', query.journal ?? ''))
        // (1.133.0) `piece` : les écritures d'une pièce (son numéro), la page de lecture d'une facture émise dit ce qu'en a
        // fait le comptable (revue du mois d'un client, point 14).
        .$if(query.piece !== undefined, (q) => q.where('piece', '=', query.piece ?? ''))
        .$if(apres !== null, (q) => q.where(sql<boolean>`(date_ecriture, id) > (${apres?.[0] ?? ''}::date, ${apres?.[1] ?? ''}::uuid)`))
        .orderBy('date_ecriture').orderBy('id').limit(n).execute();
      const lignes = ecritures.length
        ? await db.selectFrom('compta.ligne').selectAll().where('ecriture', 'in', ecritures.map((e) => e.id)).orderBy('ecriture').orderBy('rang').execute()
        : [];
      // Les écritures déjà corrigées par un miroir validé : contre-passées, extournées (brique 38).
      const miroirs = ecritures.length
        ? await db.selectFrom('compta.ecriture').select(['origine', 'origine_type']).where('entreprise', '=', entreprise).where('statut', '=', 'validee')
          .where('origine_type', 'in', ['contre_passation', 'extourne']).where('origine', 'in', ecritures.map((e) => e.id)).execute()
        : [];
      const corrigee = (id: string, type: string) => miroirs.some((x) => x.origine === id && x.origine_type === type);
      // La lettre de chaque ligne lettrée (brique 38).
      // (1.378.3) Et le jour où elle a été posée : le FEC le porte (DateLet).
      const jourLettre = (le: Date | string | undefined) => (le ? new Date(le).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }) : null); // le jour de Tunis
      const lettres = new Map(lignes.length
        ? (await db.selectFrom('compta.ligne_lettree as t').innerJoin('compta.lettrage as g', 'g.id', 't.lettrage')
          .select(['t.ligne', 'g.lettre', 'g.cree_le']).where('t.ligne', 'in', lignes.map((l) => l.id)).execute()).map((x) => [x.ligne, { lettre: x.lettre, le: x.cree_le }] as const)
        : []);
      // Le NOM du tiers de chaque écriture (1.82.0) : la v10 le portait sur chaque ligne, et sans lui
      // la balance auxiliaire du Cabinet rangeait tous les clients sous « (sans tiers) ».
      const idsTiers = [...new Set(ecritures.map((e) => e.tiers).filter((x): x is string => x !== null))];
      const noms = new Map(idsTiers.length
        ? (await db.selectFrom('socle.tiers').select(['id', 'raison_sociale']).where('entreprise', '=', entreprise).where('id', 'in', idsTiers).execute()).map((x) => [x.id, x.raison_sociale])
        : []);
      // (1.125.0) L'écriture née d'un achat dit si cet achat porte un justificatif chez le client : oui ou non, sans le
      // fichier ni son nom (le cabinet ne lit ni les achats ni les pièces jointes : compta.achats_justifies, 0173). Le Cabinet propose ainsi de le réclamer, et
      // la validation prévient (revue du mois d'un client, points 7 et 8). Inconnu (l'achat introuvable) : null.
      const achats = ecritures.filter((e) => e.origine_type === 'achat').map((e) => e.origine);
      const justifies = new Map(achats.length
        ? ((await tx.query('select piece, justifie from compta.achats_justifies($1, $2::uuid[])', [entreprise, achats])).rows as { piece: string; justifie: boolean }[])
          .map((x) => [x.piece, x.justifie])
        : []);
      // (1.309.0) L'écriture née d'une vente porte l'échéance de sa pièce (compta.echeances_des_ventes, 0195) : la balance
      // âgée du Cabinet range la facture selon son échéance, plus selon sa date. Sans échéance : null (rangée selon sa date).
      const ventes = ecritures.filter((e) => e.origine_type === 'vente').map((e) => e.origine);
      const echeances = new Map(ventes.length
        ? ((await tx.query('select piece, echeance::text as echeance from compta.echeances_des_ventes($1, $2::uuid[])', [entreprise, ventes])).rows as { piece: string; echeance: string }[])
          .map((x) => [x.piece, x.echeance])
        : []);
      // (1.310.0) Et celle d'un achat (compta.echeances_des_achats, 0196) : la balance âgée des fournisseurs (401) rangeait une
      // facture à 60 jours, reçue il y a 20 jours, dans « 1 à 30 jours ».
      const echeancesAchats = new Map(achats.length
        ? ((await tx.query('select piece, echeance::text as echeance from compta.echeances_des_achats($1, $2::uuid[])', [entreprise, achats])).rows as { piece: string; echeance: string }[])
          .map((x) => [x.piece, x.echeance])
        : []);
      const dernier = ecritures.at(-1);
      return {
        corps: {
          ecritures: ecritures.map((e) => ({
            justificatif: e.origine_type === 'achat' ? justifies.get(e.origine) ?? null : null,
            echeance: e.origine_type === 'vente' ? echeances.get(e.origine) ?? null : e.origine_type === 'achat' ? echeancesAchats.get(e.origine) ?? null : null,
            id: e.id, journal: e.journal, date: e.date_ecriture, piece: e.piece, libelle: e.libelle, statut: e.statut, numero: e.numero,
            // Son rang dans la chaîne des livres (validée) : l'ordre unique de validation, tous journaux confondus.
            chaine: e.chaine_rang === null ? null : Number(e.chaine_rang),
            origine: { type: e.origine_type, id: e.origine }, tiers: e.tiers, tiersNom: e.tiers ? noms.get(e.tiers) ?? null : null,
            // La révision d'un brouillard saisi : on la renvoie pour le modifier (01 R15).
            revision: e.revision, valideeLe: e.validee_le,
            // (1.342.0) Qui l'a saisie : un identifiant d'utilisateur, rien d'autre. Le Cabinet y lit lequel de SES collaborateurs a
            // saisi un brouillard (la colonne « Par » disait « le cabinet » pour tous) ; un identifiant qu'il ne connaît pas ne lui dit rien.
            saisiePar: e.saisie_par,
            // (1.390.121, revue du 30/11, CAB2-6 et CAB2-8) Qui l'a validée (posé par compta.dater_validation, 0021) : la fenêtre
            // d'une écriture et le refus « validée pendant que tu la corrigeais » disaient « quelqu'un d'autre ».
            valideePar: e.validee_par,
            contrepassee: corrigee(e.id, 'contre_passation'), extournee: corrigee(e.id, 'extourne'),
            lignes: lignes.filter((l) => l.ecriture === e.id).map((l) => ({
              id: l.id, compte: l.compte, libelle: l.libelle, debit: m(l.debit), credit: m(l.credit), tauxTva: l.taux_tva === null ? null : versTexte(l.taux_tva, 4),
              tiers: l.tiers_libelle, tiersId: l.tiers, lettre: lettres.get(l.id)?.lettre ?? null, lettreLe: jourLettre(lettres.get(l.id)?.le),
            })),
          })),
          suite: ecritures.length === n && dernier ? versCurseur(dernier.date_ecriture, dernier.id) : null,
        },
      };
    },
  });

  // (1.135.0) Les justificatifs que le client a joints à la pièce d'où naît une écriture (son achat ou sa vente), pour qui lit
  // ses livres : la liste, puis un fichier (revue du mois d'un client, point 13 ; 0174, qui le redit dans la base).
  const introuvable = { statut: 404 as const, corps: { motif: motif('commun.introuvable') } };
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/ecritures/:ecriture/justificatifs', geste: 'compta.livres.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.ecriture).success) return introuvable;
      const l = (await tx.query('select fichier, nom, type, taille from compta.justificatifs_ecriture($1, $2)', [params.entreprise ?? '', params.ecriture])).rows as
        { fichier: string; nom: string; type: string; taille: number }[];
      return { corps: { justificatifs: l } };
    },
  });
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/ecritures/:ecriture/justificatifs/:fichier', geste: 'compta.livres.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.ecriture).success || !uuid.safeParse(params.fichier).success) return introuvable;
      const f = (await tx.query('select nom, type, contenu from compta.justificatif_ecriture($1, $2, $3)', [params.entreprise ?? '', params.ecriture, params.fichier])).rows[0] as
        { nom: string; type: string; contenu: Buffer } | undefined;
      if (!f) return introuvable;
      return { corps: { nom: f.nom, type: f.type, taille: f.contenu.length, contenu: f.contenu.toString('base64') } };
    },
  });
  // (1.325.1) Le même justificatif, quand c'est la facture électronique du fournisseur (XML El Fatoora) : il se LIT comme le
  // classeur du cabinet le lit (en-tête, lignes, TVA taux par taux, au millime, sans l'IA), au lieu de s'ouvrir en XML brut.
  // Un fichier qui ne se lit pas est refusé en le nommant ; le fichier lui-même reste à un clic (la route au-dessus).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/ecritures/:ecriture/justificatifs/:fichier/efacture', geste: 'compta.livres.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.ecriture).success || !uuid.safeParse(params.fichier).success) return introuvable;
      const f = (await tx.query('select nom, contenu from compta.justificatif_ecriture($1, $2, $3)', [params.entreprise ?? '', params.ecriture, params.fichier])).rows[0] as
        { nom: string; contenu: Buffer } | undefined;
      if (!f) return introuvable;
      const ent = (await tx.query('select matricule_fiscal from socle.entreprise where id = $1', [params.entreprise ?? ''])).rows[0] as
        { matricule_fiscal: string | null } | undefined;
      const r = lireEfacture(f.contenu, ent?.matricule_fiscal || null);
      if (!r.ok) return { statut: 422, corps: { motif: motif('compta.justificatif.efacture_illisible', { nom: f.nom, raison: r.motif.replace(/\.$/, '') }) } };
      return { corps: r.lu };
    },
  });

  // (1.390.391) L'export se fabrique sur le poste, avec des livres que la personne lit : le serveur dit d'abord si son rôle du
  // jour sur ce dossier l'exporte (la porte refuse sinon). Le Cabinet le demande avant chaque fichier.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/export', geste: 'compta.livres.exporter',
    traiter: async () => ({ corps: { permis: true } }),
  });

  // (1.124.0) Le résumé d'une période pour le client : combien d'écritures son cabinet a validées, combien attendent au
  // brouillard, et le jour de la dernière validation. La carte « Ce mois-ci » de « Mon comptable » le dit (revue du mois
  // d'un client, 23/10/2026, point 4 : le client ne voyait rien de ce que faisait son comptable).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/resume', geste: 'compta.livres.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const p = periode(query);
      if ('statut' in p) return p;
      // (1.127.0) Et les pièces arrivées dans les livres : les ventes et les achats du client (une pièce, une fois), et
      // combien d'achats n'ont pas de justificatif (oui ou non, compta.achats_justifies, 0173). Le Suivi d'un dossier au
      // Cabinet le dit dans sa carte « Ce mois-ci » (revue du mois d'un client, point 9).
      const r = (await sql<{ validees: string; brouillard: string; validee_le: string | null; ventes: string[]; achats: string[] }>`
        select count(*) filter (where statut = 'validee') validees, count(*) filter (where statut = 'brouillard') brouillard,
          to_char(max(validee_le) at time zone 'Africa/Tunis', 'YYYY-MM-DD') validee_le,
          coalesce(array_agg(distinct origine::text) filter (where origine_type = 'vente'), '{}') ventes,
          coalesce(array_agg(distinct origine::text) filter (where origine_type = 'achat'), '{}') achats
        from compta.ecriture where entreprise = ${params.entreprise ?? ''}
          and (${p.du}::date is null or date_ecriture >= ${p.du}::date) and (${p.au}::date is null or date_ecriture <= ${p.au}::date)`
        .execute(requetes(tx))).rows[0];
      const achats = r?.achats ?? [];
      // La facture tirée d'un ticket n'est pas une vente de plus : son écriture ne porte que son timbre (0299).
      const redites = r?.ventes.length ? Number((await tx.query('select compta.factures_de_tickets($1, $2::uuid[]) n', [params.entreprise ?? '', r.ventes])).rows[0]?.n ?? 0) : 0;
      const nonJustifies = achats.length
        ? ((await tx.query('select piece::text, justifie from compta.achats_justifies($1, $2::uuid[])', [params.entreprise ?? '', achats])).rows as { piece: string; justifie: boolean }[]).filter((x) => !x.justifie).map((x) => x.piece)
        : [];
      // (1.390.284, essai A du 31/08/2028, n° 5) La TVA déductible de ces achats sans justificatif (comptes 4366…) : la
      // déclaration du cabinet la comptait dans un crédit reporté sans le dire, quand la saisie la disait non récupérable.
      const tva = nonJustifies.length ? (await sql<{ t: string | null }>`
        select sum(l.debit - l.credit)::text t from compta.ligne l join compta.ecriture e on e.id = l.ecriture
        where e.entreprise = ${params.entreprise ?? ''} and e.origine_type = 'achat' and e.origine::text = any(${nonJustifies}) and l.compte like '4366%'
          and (${p.du}::date is null or e.date_ecriture >= ${p.du}::date) and (${p.au}::date is null or e.date_ecriture <= ${p.au}::date)`.execute(requetes(tx))).rows[0]?.t : null;
      return { corps: { validees: Number(r?.validees ?? 0), brouillard: Number(r?.brouillard ?? 0), valideeLe: r?.validee_le ?? null, ventes: (r?.ventes.length ?? 0) - redites, achats: achats.length,
        sansJustificatif: nonJustifies.length, tvaSansJustificatif: versTexte(BigInt(tva ?? '0'), 3) } };
    },
  });

  // (1.390.459) Les livres mois par mois : combien d'écritures attendent leur validation, combien sont validées, et le jour de la
  // dernière. L'onglet « Cabinet » de la Comptabilité le dit au client pour douze mois, en une lecture.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/mois', geste: 'compta.livres.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const p = periode(query);
      if ('statut' in p) return p;
      const r = (await sql<{ mois: string; validees: string; brouillard: string; validee_le: string | null }>`
        select to_char(date_ecriture, 'YYYY-MM') mois, count(*) filter (where statut = 'validee') validees, count(*) filter (where statut = 'brouillard') brouillard,
          to_char(max(validee_le) at time zone 'Africa/Tunis', 'YYYY-MM-DD') validee_le
        from compta.ecriture where entreprise = ${params.entreprise ?? ''}
          and (${p.du}::date is null or date_ecriture >= ${p.du}::date) and (${p.au}::date is null or date_ecriture <= ${p.au}::date)
        group by 1 order by 1`.execute(requetes(tx))).rows;
      return { corps: { mois: r.map((x) => ({ mois: x.mois, validees: Number(x.validees), brouillard: Number(x.brouillard), valideeLe: x.validee_le })) } };
    },
  });

  // La balance : chaque compte mouvementé sur la période, et les totaux (ils sont égaux).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/balance', geste: 'compta.livres.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const p = periode(query);
      if ('statut' in p) return p;
      const depuis = p.du ? sql`and e.date_ecriture >= ${p.du}::date` : sql``;
      const jusqua = p.au ? sql`and e.date_ecriture <= ${p.au}::date` : sql``;
      const lignes = (await sql<{ compte: string; debit: string; credit: string }>`
        select l.compte, sum(l.debit)::text debit, sum(l.credit)::text credit
          from compta.ligne l join compta.ecriture e on e.id = l.ecriture
         where l.entreprise = ${params.entreprise ?? ''} ${depuis} ${jusqua}
         group by l.compte order by l.compte`.execute(requetes(tx))).rows;
      let debit = 0n, credit = 0n;
      const comptes = lignes.map((l) => {
        const d = BigInt(l.debit), c = BigInt(l.credit);
        debit += d; credit += c;
        return { compte: l.compte, debit: m(d), credit: m(c), solde: m(d - c) };
      });
      return { corps: { du: p.du, au: p.au, comptes, totaux: { debit: m(debit), credit: m(credit) } } };
    },
  });

  // Le grand livre d'un compte et de ses sous-comptes (411 : 411, 411001…).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/grand-livre', geste: 'compta.livres.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const p = periode(query);
      if ('statut' in p) return p;
      const compte = query.compte ?? '';
      if (!NUMERO_DE_COMPTE.test(compte)) return champInvalide('compte', t('compta.champ.compte'));
      const entreprise = params.entreprise ?? '';
      const n = limite(query);
      const apres = depuisCurseur(query.apres);
      const depuis = p.du ? sql`and e.date_ecriture >= ${p.du}::date` : sql``;
      const jusqua = p.au ? sql`and e.date_ecriture <= ${p.au}::date` : sql``;
      const apresLa = apres ? sql`and (e.date_ecriture, l.id) > (${apres[0]}::date, ${apres[1]}::uuid)` : sql``;
      const prefixe = `${compte}%`;
      const lignes = (await sql<{ id: string; date: string; journal: string; piece: string | null; compte: string; libelle: string; debit: string; credit: string }>`
        select l.id, e.date_ecriture::text date, e.journal, e.piece, l.compte, l.libelle, l.debit::text debit, l.credit::text credit
          from compta.ligne l join compta.ecriture e on e.id = l.ecriture
         where l.entreprise = ${entreprise} and l.compte like ${prefixe} ${depuis} ${jusqua} ${apresLa}
         order by e.date_ecriture, l.id limit ${n}`.execute(requetes(tx))).rows;
      // Le solde au début de la page : tout ce que le compte a porté avant elle (avant la période pour
      // la première page ; jusqu'à la dernière ligne vue pour les suivantes).
      let solde = await soldeAvant(tx, entreprise, compte, p.du, apres);
      const soldeDebut = solde;
      const dernier = lignes.at(-1);
      return {
        corps: {
          compte, du: p.du, au: p.au, soldeAvant: m(soldeDebut),
          lignes: lignes.map((l) => {
            solde += BigInt(l.debit) - BigInt(l.credit);
            return { date: l.date, journal: l.journal, piece: l.piece, compte: l.compte, libelle: l.libelle, debit: m(BigInt(l.debit)), credit: m(BigInt(l.credit)), solde: m(solde) };
          }),
          suite: lignes.length === n && dernier ? versCurseur(dernier.date, dernier.id) : null,
        },
      };
    },
  });

  // Valider une période (brique 35) : jusqu'à un jour passé, chaque brouillard prend son numéro et son
  // maillon, et la période se ferme. La base refait elle-même chaque contrôle (compta.valider).
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/compta/valider', geste: 'compta.ecritures.valider',
    corps: z.object({ jusqua: z.string().refine((v) => estJour(v), { message: 'compta.champ.jusqua' }) }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const r = await tx.query('select compta.valider($1, $2::date) n', [params.entreprise ?? '', corps.jusqua]);
      return { corps: { validees: Number(r.rows[0]?.n ?? 0), jusqua: corps.jusqua } };
    },
  });

  // La période close, et le contrôle des livres : la chaîne, et chaque écriture validée recalculée.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/cloture', geste: 'compta.livres.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = params.entreprise ?? '';
      const c = await requetes(tx).selectFrom('compta.cloture').select(['jusqua', 'le']).where('entreprise', '=', entreprise).executeTakeFirst();
      const controle = (await tx.query('select * from compta.controler($1)', [entreprise])).rows[0] as { ok: boolean; numero: string | null; motif: string | null };
      return { corps: { jusqua: c?.jusqua ?? null, le: c?.le ?? null, controle } };
    },
  });

  routes.push(...routesSaisie(ctx));
  routes.push(...routesExercice(ctx));
  routes.push(...routesBanque(ctx));
  routes.push(...routesDeclaration(ctx));
  routes.push(...routesAnnuel(ctx));
  routes.push(...routesLiasse(ctx));
  routes.push(...routesImmobilisations(ctx));
  routes.push(...routesInventaire(ctx));
  routes.push(...routesQuestions(ctx));
  return routes;
}
