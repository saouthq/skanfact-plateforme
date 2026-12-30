// Les routes du module Achats : la liste des achats (page après page) et la lecture d'un achat, avec
// ses lignes, ses montants, ce qu'il doit encore, son statut et la retenue de chaque règlement ; et la
// lecture d'une facture d'achat en photo ou en PDF (brique 84).
// Les nombres sortent en TEXTE exact (« 1191.000 ») : jamais en nombre à virgule (01 R3).

import { z } from 'zod';
import { versTexte } from '../../moteur/argent.ts';
import { versLaBase } from '../../moteur/ecritures.ts';
import type { Route } from '../app.ts';
import { requetes, type Transaction } from '../base.ts';
import type { Contexte } from '../connexion.ts';
import { motif, t } from '../../textes/index.ts';
import { objetDuDossier } from '../v10/lecture.ts';
import { etatsDAchats } from './etat.ts';
import { sorteDe } from './sorte.ts';
import { ClasseurIllisible, lireClasseur, type Classeur } from '../import/classeur.ts';
import { appliquerPlan, lignesDuDocument, planDuClasseur, propositionDuDocument, type Proposition } from './import-ia.ts';
import { DELAI_IA_MS, echecDeLecture, issueDe, noterLectureIA, propositionDeLIA, type IssueIA, type ReponseIA } from './lecture-ia.ts';
import { moduleOuvertPour } from '../modules-pilotes.ts';
import { fichierPrepare, MOIS, noterDepot, preparerFichier, vueDuMois } from './tej.ts';
import './textes.ts';

const LIMITE_MAX = 200;
const limite = (q: Record<string, string>) => Math.min(Math.max(Number(q.limite ?? 50) || 50, 1), LIMITE_MAX);
const uuid = z.string().uuid();
const NATURES = ['facture', 'depense', 'avoir', 'acompte'] as const;
// La page suivante se demande par un curseur opaque : la date de la dernière pièce vue, puis son
// identifiant, qui départage deux pièces du même jour (jamais une pièce sautée ni vue deux fois).
const versCurseur = (cle: string, id: string) => Buffer.from(JSON.stringify([cle, id])).toString('base64url');
function depuisCurseur(texte: string | undefined): [string, string] | null {
  if (!texte) return null;
  try {
    const [c, id] = JSON.parse(Buffer.from(texte, 'base64url').toString('utf8')) as unknown[];
    if (typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c) && typeof id === 'string' && uuid.safeParse(id).success) return [c, id];
  } catch { /* illisible : on repart du début */ }
  return null;
}
const TND = { code: 'TND', decimales: 3 };
// Une photo de téléphone pèse quelques Mo ; au-delà de 10 Mo, ce n'est plus une facture (la v10 avait la
// même limite). Le corps porte le fichier en base 64 (un tiers de plus) : il est accepté jusqu'à 16 Mo,
// pour qu'un fichier un peu trop lourd reçoive sa phrase (« il fait 11 Mo ») plutôt qu'un refus muet.
const LIMITE_FICHIER = 10 * 1_048_576;
const LIMITE_CORPS = 16 * 1_048_576;

// (1.276.0, l'audit G11) Les lectures par l'IA en cours : une par personne (ou clé), deux par entreprise, quatre pour le
// serveur. Une place se rend à la fin de l'appel, et d'elle-même passé le délai d'une lecture et trente secondes (une
// réponse jamais partie ; 1.390.292 : la lecture dure jusqu'à cinq minutes, la place ne se rend plus avant elle).
export const PLACES_IA = { parPersonne: 1, parEntreprise: 2, serveur: 4 };
export const ATTENTE_IA = 20;
const enCours = new Map<symbol, { entreprise: string; qui: string; jusqua: number }>();
export function prendrePlaceIA(entreprise: string, qui: string, maintenant = Date.now()): (() => void) | null {
  for (const [k, v] of enCours) if (v.jusqua <= maintenant) enCours.delete(k);
  const toutes = [...enCours.values()];
  if (toutes.length >= PLACES_IA.serveur || toutes.filter((v) => v.entreprise === entreprise).length >= PLACES_IA.parEntreprise
    || toutes.filter((v) => v.qui === qui).length >= PLACES_IA.parPersonne) return null;
  const k = Symbol('lecture');
  enCours.set(k, { entreprise, qui, jusqua: maintenant + DELAI_IA_MS + 30_000 });
  return () => { enCours.delete(k); };
}

export function routesAchats(ctx: Contexte): Route<never>[] {
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };

  // La liste, la plus récente d'abord ; `nature` la restreint à une sorte de pièce.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/achats', geste: 'achats.pieces.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const nature = query.nature === undefined ? null : z.enum(NATURES).safeParse(query.nature);
      if (nature && !nature.success) return { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'nature', raison: t('champ.choix', { valeurs: NATURES.join(', ') }) }), champ: 'nature' } };
      const entreprise = params.entreprise ?? '';
      const n = limite(query);
      const avant = depuisCurseur(query.avant);
      const filtre = nature ? nature.data : null;
      const lignes = await requetes(tx).selectFrom('achats.piece as p').innerJoin('socle.devise as d', 'd.code', 'p.devise')
        .leftJoin('socle.tiers as f', 'f.id', 'p.fournisseur')
        .select(['p.id', 'p.nature', 'p.numero_fournisseur', 'p.date_piece', 'p.echeance', 'p.objet', 'p.devise', 'd.symbole', 'd.decimales', 'p.net_a_payer', 'f.raison_sociale as fournisseur'])
        .where('p.entreprise', '=', entreprise).where('p.avant', '=', false)
        .$if(filtre !== null, (q) => q.where('p.nature', '=', filtre ?? 'facture'))
        .$if(avant !== null, (q) => q.where((eb) => eb.or([eb('p.date_piece', '<', avant?.[0] ?? ''), eb.and([eb('p.date_piece', '=', avant?.[0] ?? ''), eb('p.id', '<', avant?.[1] ?? '')])])))
        .orderBy('p.date_piece', 'desc').orderBy('p.id', 'desc').limit(n).execute();
      const { total } = await requetes(tx).selectFrom('achats.piece').select((eb) => eb.fn.countAll<string>().as('total'))
        .where('entreprise', '=', entreprise).where('avant', '=', false).$if(filtre !== null, (q) => q.where('nature', '=', filtre ?? 'facture')).executeTakeFirstOrThrow();
      // Ce qui reste à payer et le statut : la même fonction que la lecture d'un achat.
      const etats = await etatsDAchats(tx, entreprise, lignes.map((l) => l.id));
      const dernier = lignes.at(-1);
      return {
        corps: {
          lignes: lignes.map((l) => ({
            id: l.id, nature: l.nature, numero: l.numero_fournisseur, date: l.date_piece, echeance: l.echeance, fournisseur: l.fournisseur, objet: l.objet,
            devise: l.devise, symbole: l.symbole, netAPayer: versTexte(l.net_a_payer, l.decimales),
            reste: etats.get(l.id)?.reste ?? null, statut: etats.get(l.id)?.statut ?? null,
          })),
          suite: lignes.length === n && dernier ? versCurseur(dernier.date_piece, dernier.id) : null,
          total: Number(total),
        },
      };
    },
  });

  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/achats/:piece', geste: 'achats.pieces.voir',
    traiter: async ({ params }, tx) => {
      const introuvable = { statut: 404, corps: { motif: motif('commun.introuvable') } };
      if (!tx || !uuid.safeParse(params.piece).success) return introuvable;
      const entreprise = params.entreprise ?? '';
      const db = requetes(tx);
      const p = await db.selectFrom('achats.piece as p').innerJoin('socle.devise as d', 'd.code', 'p.devise')
        .leftJoin('socle.tiers as f', 'f.id', 'p.fournisseur').leftJoin('achats.piece as l', 'l.id', 'p.lie')
        .selectAll('p').select(['d.decimales', 'f.raison_sociale as nom_fournisseur', 'l.numero_fournisseur as numero_lie'])
        .where('p.entreprise', '=', entreprise).where('p.id', '=', params.piece ?? '').executeTakeFirst();
      if (!p) return introuvable;
      const lignes = await db.selectFrom('achats.ligne').selectAll().where('piece', '=', p.id).orderBy('rang').execute();
      const etat = (await etatsDAchats(tx, entreprise, [p.id])).get(p.id) ?? null;
      const m = (v: bigint) => versTexte(v, p.decimales);
      const devise = { code: p.devise, decimales: p.decimales };
      // Les mêmes montants en dinars, SIGNÉS (un avoir fournisseur retire), pour ce qui additionne
      // plusieurs pièces (au cours de la pièce, que toute pièce en devise porte : 0013).
      const sens = p.nature === 'avoir' ? -1n : 1n;
      const d = (v: bigint) => versTexte(sens * versLaBase(v, devise, p.cours ?? undefined, TND), 3);
      const enDinars = { totalHT: d(p.total_ht), totalTVA: d(p.total_tva), tvaDeductible: d(p.tva_deductible), totalTTC: d(p.total_ttc), retenue: d(p.retenue), netAPayer: d(p.net_a_payer) };
      return {
        corps: {
          id: p.id, nature: p.nature, numero: p.numero_fournisseur, date: p.date_piece, echeance: p.echeance,
          fournisseur: p.fournisseur === null ? null : { id: p.fournisseur, raisonSociale: p.nom_fournisseur },
          devise: p.devise, cours: p.cours === null ? null : versTexte(p.cours, 6),
          tauxRetenue: versTexte(p.taux_retenue, 4), tvaRecuperable: p.tva_recuperable, objet: p.objet, categorie: p.categorie,
          rattacheA: p.lie === null ? null : { id: p.lie, numero: p.numero_lie },
          lignes: lignes.map((l) => ({
            designation: l.designation, quantite: versTexte(l.quantite, 3), prixUnitaire: versTexte(l.prix_unitaire, 6), tauxTva: versTexte(l.taux_tva, 4),
            destination: l.destination, nonDeductible: l.non_deductible, ht: m(l.ht), tva: m(l.tva), ttc: m(l.ttc),
          })),
          totaux: {
            totalHT: m(p.total_ht), totalTVA: m(p.total_tva), tvaDeductible: m(p.tva_deductible), frais: m(p.frais), avanceImpot: m(p.avance_impot),
            totalTTC: m(p.total_ttc), retenue: m(p.retenue), netAPayer: m(p.net_a_payer),
          },
          enDinars,
          suivi: etat,
          revision: Number(p.revision),
        },
      };
    },
  });

  // L'IA de Claude (24/10/2026) se propose si ce serveur a sa clé et que l'entreprise ne l'a pas coupée dans ses réglages
  // (« Lire les photos avec l'IA », company.lectureIA de la v10) ; l'écran la demande encore avant chaque envoi.
  // `branchee` : ce serveur a l'IA de ce geste (la lecture d'une facture par défaut ; l'import avec l'IA, 1.390.294).
  const iaPossible = async (tx: Transaction | null | undefined, entreprise: string, branchee = !!ctx.lecteurIA?.disponible) => {
    if (!branchee || !tx) return false;
    // Le module « ia » piloté depuis la console (0226) : à venir ou fermé, la lecture ne se propose pas.
    if (!(await moduleOuvertPour((sql, v) => tx.query(sql, v), 'ia', entreprise))) return false;
    const societe = await objetDuDossier(tx, entreprise, '_racine', 'company');
    return societe?.lectureIA !== false;
  };

  // Ce serveur sait-il lire ? « Lire avec l'IA » ne paraît que s'il a sa clé, et pour qui a le geste ; coupée par
  // l'entreprise, la carte le dit (iaServeur sans ia). (27/10/2026) Seule l'IA lit : sans elle, rien ne se lit.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/achats/lecture', geste: 'achats.facture.lire',
    traiter: async ({ params }, tx) => {
      const ia = await iaPossible(tx, params.entreprise ?? '');
      // (1.390.312) `lectureFond` : ce serveur lit aussi les factures envoyées en lot, l'ordinateur fermé (lecture-fond.ts).
      return { corps: { disponible: ia, ia, iaServeur: !!ctx.lecteurIA?.disponible, lectureFond: !!ctx.lecteurIA?.disponible, limite: String(LIMITE_FICHIER) } };
    },
  });

  // (1.390.312) Les factures envoyées en lot, que le serveur lit lui-même (lecture-fond.ts ; base 0262) : la photo est déjà
  // déposée (une pièce jointe) ; la demande dit son nom, son lot, son rang et sa fiche (ce que la pile montrera). Les mêmes
  // portes que la lecture à l'écran, l'accord de la personne compris (celui qu'elle a donné au plan du dossier).
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/achats/lectures-attente', geste: 'achats.facture.lire',
    corps: z.object({
      piece: z.string().uuid(), nom: z.string().trim().min(1).max(200), lot: z.string().trim().min(1).max(60), rang: z.number().int().min(0).max(1_000_000),
      fiche: z.object({ name: z.string().max(200), file: z.string().uuid(), size: z.number().int().min(0).optional(), date: z.string().max(40).optional() }).passthrough(), ia: z.boolean().optional(),
    }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = params.entreprise ?? '';
      const lecteurBranche = !!ctx.lecteurIA?.disponible;
      if (!lecteurBranche) return { statut: 503, corps: { motif: motif('achats.lecture.indisponible'), bouton: null } };
      if (!(await moduleOuvertPour((sql, v) => tx.query(sql, v), 'ia', entreprise))) return { statut: 503, corps: { motif: motif('achats.lecture.pas_ouverte'), bouton: null } };
      if (!await iaPossible(tx, entreprise)) return { statut: 409, corps: { motif: motif('achats.lecture.ia_coupee'), bouton: null } };
      const accord = corps.ia === true;
      if (!accord) return { statut: 409, corps: { motif: motif('achats.lecture.ia_accord'), bouton: null } };
      // Le serveur lit au nom d'une PERSONNE (la sécurité par ligne la suit) : une clé de l'API ne confie pas de lot.
      if (!qui?.utilisateur) return { statut: 403, corps: { motif: motif('commun.connexion_requise'), bouton: null } };
      // La pièce est celle de l'entreprise (la sécurité par ligne ne montre que les siennes), et la fiche la désigne.
      const p = (await tx.query('select id from socle.piece_jointe where id = $1 and entreprise = $2', [corps.piece, entreprise])).rows[0];
      if (!p || corps.fiche.file !== corps.piece) return { statut: 404, corps: { motif: motif('achats.lecture.piece_absente', { nom: corps.nom }), bouton: null } };
      await tx.query(`insert into achats.lecture_attente (entreprise, piece, nom, lot, rang, fiche, demande_par) values ($1, $2, $3, $4, $5, $6::jsonb, $7)
        on conflict (entreprise, piece) do nothing`, [entreprise, corps.piece, corps.nom, corps.lot, corps.rang, JSON.stringify(corps.fiche), qui?.utilisateur]);
      const n = (await tx.query('select count(*)::int as n from achats.lecture_attente where entreprise = $1', [entreprise])).rows[0] as { n: number };
      return { statut: 201, corps: { enAttente: n.n } };
    },
  });
  // Ce qui attend encore d'être lu, par lot : la pile le dit (« 312 factures en lecture sur le serveur »).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/achats/lectures-attente', geste: 'achats.facture.lire',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const lots = (await tx.query(`select lot, count(*)::int as n from achats.lecture_attente where entreprise = $1 group by lot order by min(demande_le)`, [params.entreprise ?? ''])).rows as { lot: string; n: number }[];
      return { corps: { enAttente: lots.reduce((t, l) => t + l.n, 0), lots } };
    },
  });

  // Lire une facture d'achat en photo ou en PDF (brique 84 ; 14 § 2.3) : le fichier part chez l'IA, avec l'accord de la
  // personne pour CE fichier (corps.ia), et n'est gardé nulle part ; la réponse est une PROPOSITION (rien ne s'enregistre),
  // avec l'endroit où chaque champ a été lu, ses doutes et ce que le recomptage en dit.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/achats/lecture', geste: 'achats.facture.lire', limiteCorps: LIMITE_CORPS,
    // `ia` : la personne a dit oui à la lecture par l'IA, pour CE fichier (la question est posée avant chaque envoi).
    corps: z.object({ nom: z.string().trim().min(1).max(200), contenu: z.string().min(1).max(LIMITE_CORPS), ia: z.boolean().optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      // (27/10/2026, Skander) Seule l'IA lit : la lecture de nos serveurs se trompait trop. Sans son accord pour ce fichier,
      // sans clé, ou coupée par l'entreprise, rien ne se lit, et la phrase dit pourquoi.
      if (!ctx.lecteurIA?.disponible) return { statut: 503, corps: { motif: motif('achats.lecture.indisponible'), bouton: null } };
      if (!(await moduleOuvertPour((sql, v) => tx.query(sql, v), 'ia', params.entreprise ?? ''))) return { statut: 503, corps: { motif: motif('achats.lecture.pas_ouverte'), bouton: null } };
      if (!await iaPossible(tx, params.entreprise ?? '')) return { statut: 409, corps: { motif: motif('achats.lecture.ia_coupee'), bouton: null } };
      if (corps.ia !== true) return { statut: 409, corps: { motif: motif('achats.lecture.ia_accord'), bouton: null } };
      const nom = corps.nom;
      const fichier = /^[A-Za-z0-9+/]+={0,2}$/.test(corps.contenu) ? Buffer.from(corps.contenu, 'base64') : Buffer.alloc(0);
      if (fichier.length > LIMITE_FICHIER) {
        return { statut: 413, corps: { motif: motif('achats.lecture.trop_lourd', { nom, taille: (fichier.length / 1_048_576).toFixed(1).replace('.', ','), limite: LIMITE_FICHIER / 1_048_576 }), bouton: null } };
      }
      const sorte = sorteDe(fichier);
      if (!sorte) return { statut: 415, corps: { motif: motif('achats.lecture.format', { nom }), bouton: null } };
      // L'acheteur, c'est nous : notre matricule n'est jamais pris pour celui du fournisseur.
      const societe = await objetDuDossier(tx, params.entreprise ?? '', '_racine', 'company');
      const entreprise = await requetes(tx).selectFrom('socle.entreprise').select('matricule_fiscal').where('id', '=', params.entreprise ?? '').executeTakeFirst();
      const notreMatricule = (typeof societe?.matricule === 'string' && societe.matricule) || entreprise?.matricule_fiscal || null;
      // (1.276.0, l'audit G11) Une lecture à la fois par personne, deux par entreprise, quatre pour tout le serveur : une
      // salve ne prend pas tout le serveur, et la phrase dit quand réessayer.
      const place = prendrePlaceIA(params.entreprise ?? '', qui?.cle?.id ?? qui?.utilisateur ?? '');
      if (!place) return { statut: 429, corps: { motif: motif('achats.lecture.ia_occupee', { secondes: ATTENTE_IA }), attendreSecondes: ATTENTE_IA, bouton: null } };
      const lecteur = ctx.lecteurIA;
      // La pièce part chez Anthropic, rien d'autre (lecture-ia.ts) ; notre matricule se reconnaît ici, au retour. Si l'IA ne
      // répond pas (panne, refus, réponse hors forme), rien n'est lu : la phrase le dit, la pièce se joint et se saisit.
      // L'appel se fait transaction close (`ensuite`) : il dure jusqu'à cinq minutes, sans garder une connexion à la base.
      // (1.390.292) Chaque lecture se note (base 0259), et un échec dit sa raison : l'IA surchargée, trop lente, injoignable…
      const entrepriseLue = params.entreprise ?? '';
      return { corps: {}, ensuite: async () => {
        let r: ReponseIA;
        const debut = Date.now(), suivi: { modele?: string } = {};
        const noter = (issue: IssueIA) =>
          noterLectureIA(ctx.pool, { entreprise: entrepriseLue, depuis: 'achats', issue, modele: suivi.modele ?? null, debut, octets: fichier.length, sorte });
        try { r = await lecteur.lire(fichier, sorte, suivi); } catch (e) {
          // Pour l'exploitant (journalctl) : la raison et le message de l'API, jamais la pièce ni la clé.
          const cause = e instanceof Error && e.cause instanceof Error ? ` : ${e.cause.message.slice(0, 300)}` : '';
          console.error(`la lecture par l'IA n'a pas abouti (${e instanceof Error ? e.message : String(e)})${cause}`);
          const echec = echecDeLecture(e, 'achats', nom);
          await noter(issueDe(e));
          return { statut: echec.statut, corps: { motif: echec.motif, bouton: null } };
        } finally { place(); }
        await noter(r.estUneFacture ? 'lue' : 'pas-facture');
        const vu = (r.vu ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!r.estUneFacture) return { statut: 422, corps: { motif: vu ? motif('achats.lecture.ia_pas_facture_vu', { nom, vu }) : motif('achats.lecture.ia_pas_facture', { nom }), bouton: null } };
        const p = propositionDeLIA(r, { notreMatricule });
        return { corps: { lecture: p.lecture, ou: p.ou, zones: p.zones, remarques: p.remarques, doutes: p.doutes, moteur: 'ia', pages: 1 } };
      } };
    },
  });

  // (1.390.294) « Importer avec l'IA » (Skander, 15/12/2026 ; import-ia.ts) : un classeur, un CSV, la photo ou le PDF d'un
  // tableau devient une PROPOSITION de lignes (rien ne s'enregistre ici) ; l'écran la montre, recomptée, avant d'importer.
  // Les mêmes portes que la lecture d'une facture : le module IA ouvert, l'IA non coupée par l'entreprise, l'accord de la
  // personne pour CE fichier, une place de lecture ; l'appel se fait transaction close.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/achats/import-ia', geste: 'achats.facture.lire', limiteCorps: LIMITE_CORPS,
    corps: z.object({ nom: z.string().trim().min(1).max(200), contenu: z.string().min(1).max(LIMITE_CORPS), ia: z.boolean().optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = params.entreprise ?? '';
      if (!ctx.importIA) return { statut: 503, corps: { motif: motif('achats.lecture.indisponible'), bouton: null } };
      if (!(await moduleOuvertPour((sql, v) => tx.query(sql, v), 'ia', entreprise))) return { statut: 503, corps: { motif: motif('achats.lecture.pas_ouverte'), bouton: null } };
      if (!await iaPossible(tx, entreprise, true)) return { statut: 409, corps: { motif: motif('achats.lecture.ia_coupee'), bouton: null } };
      if (!corps.ia) return { statut: 409, corps: { motif: motif('achats.import.accord'), bouton: null } };
      const nom = corps.nom;
      const fichier = /^[A-Za-z0-9+/]+={0,2}$/.test(corps.contenu) ? Buffer.from(corps.contenu, 'base64') : Buffer.alloc(0);
      if (LIMITE_FICHIER < fichier.length) {
        return { statut: 413, corps: { motif: motif('achats.lecture.trop_lourd', { nom, taille: (fichier.length / 1_048_576).toFixed(1).replace('.', ','), limite: LIMITE_FICHIER / 1_048_576 }), bouton: null } };
      }
      // Une photo ou un PDF se lit par l'IA elle-même ; tout le reste s'ouvre ICI comme un classeur (le premier système).
      const sorte = sorteDe(fichier);
      let classeur: Classeur | null = null;
      // (1.390.296) Le second système, de secours (secours-classeur.ts) : un classeur que le premier ne sait pas ouvrir
      // (l'ancien .xls, un classeur abîmé ou d'un autre logiciel) part chez Anthropic, où Python l'ouvre.
      let parSecours: string | null = null;
      if (!sorte) {
        try { classeur = lireClasseur(fichier); } catch (e) {
          if (!(e instanceof ClasseurIllisible)) throw e;
          if (!e.secours || !ctx.secoursClasseur) {
            return { statut: 422, corps: { motif: e.raison.cle === 'import.classeur.xls' ? motif('achats.import.xls', { nom }) : motif('achats.import.illisible', { nom, raison: e.raison }), bouton: null } };
          }
          parSecours = fichier[0] === 0xd0 && fichier[1] === 0xcf ? 'xls' : /\.ods$/i.test(nom) ? 'ods' : /\.xlsm$/i.test(nom) ? 'xlsm' : 'xlsx';
        }
        if (classeur && !classeur.onglets.some((o) => o.lignes.length)) return { statut: 422, corps: { motif: motif('achats.import.vide', { nom }), bouton: null } };
      }
      const place = prendrePlaceIA(entreprise, qui?.cle?.id ?? qui?.utilisateur ?? '');
      if (!place) return { statut: 429, corps: { motif: motif('achats.lecture.ia_occupee', { secondes: ATTENTE_IA }), attendreSecondes: ATTENTE_IA, bouton: null } };
      const appel = ctx.importIA;
      const secours = ctx.secoursClasseur ?? null;
      let lu = classeur;
      return { corps: {} as Record<string, never>, ensuite: async () => {
        const debut = Date.now(), suivi: { modele?: string } = {};
        const noter = (issue: IssueIA) => noterLectureIA(ctx.pool, { entreprise, depuis: 'import', issue, modele: suivi.modele ?? null, debut, octets: fichier.length, sorte: sorte ?? (parSecours ? 'secours' : lu?.format ?? 'csv') });
        let p: Proposition;
        try {
          if (parSecours && secours) lu = await secours(fichier, parSecours, suivi);
          p = lu ? appliquerPlan(lu, await planDuClasseur(appel, lu, suivi)) : propositionDuDocument(await lignesDuDocument(appel, fichier, sorte ?? 'pdf', suivi));
          if (parSecours) p.remarques.unshift(motif(parSecours === 'xls' ? 'achats.import.secours_xls' : 'achats.import.secours_autre'));
        } catch (e) {
          const cause = e instanceof Error && e.cause instanceof Error ? ` : ${e.cause.message.slice(0, 300)}` : '';
          console.error(`l'import par l'IA n'a pas abouti (${e instanceof Error ? e.message : String(e)})${cause}`);
          await noter(issueDe(e));
          const echec = echecDeLecture(e, 'import', nom);
          return { corps: { motif: echec.motif, bouton: null }, statut: echec.statut };
        } finally { place(); }
        await noter(p.lignes.length ? 'lue' : 'pas-facture');
        return { corps: p };
      } };
    },
  });

  // (1.390.416) Les retenues sur TEJ (serveur/achats/tej.ts) : le mois et ses fichiers, en préparer un, le reprendre, noter son dépôt.
  const moisFaux = (m: string | undefined) => (MOIS.test(m ?? '') ? null : { statut: 400, corps: { motif: motif('commun.champ_invalide', { champ: 'mois', raison: 'AAAA-MM' }), champ: 'mois' } });
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/achats/tej/:mois', geste: 'achats.tej.voir', instantane: true,
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      return moisFaux(params.mois) ?? { corps: await vueDuMois(tx, params.entreprise ?? '', params.mois ?? '') };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/achats/tej/:mois/preparer', geste: 'achats.tej.preparer',
    traiter: async ({ params, qui }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = params.entreprise ?? '', mois = params.mois ?? '', faux = moisFaux(mois);
      if (faux) return faux;
      if (!qui?.utilisateur) return { statut: 403, corps: { motif: motif('commun.connexion_requise'), bouton: null } };
      const depot = await preparerFichier(tx, entreprise, qui.utilisateur, mois);
      return { statut: 201, corps: { depot, ...await vueDuMois(tx, entreprise, mois) } };
    },
  });
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/achats/tej/depots/:depot', geste: 'achats.tej.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const f = uuid.safeParse(params.depot).success ? await fichierPrepare(tx, params.entreprise ?? '', params.depot ?? '') : null;
      return f ? { corps: { nom: f.nom, mois: f.mois, contenu: f.contenu } } : { statut: 404, corps: { motif: motif('commun.introuvable') } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/achats/tej/depots/:depot', geste: 'achats.tej.deposer',
    corps: z.discriminatedUnion('etat', [
      z.object({ etat: z.literal('depose'), le: z.iso.date() }),
      z.object({ etat: z.literal('refuse'), motif: z.string().trim().max(500).optional() }),
      z.object({ etat: z.literal('prepare') }),
    ]),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const entreprise = params.entreprise ?? '';
      if (!qui?.utilisateur) return { statut: 403, corps: { motif: motif('commun.connexion_requise'), bouton: null } };
      const mois = uuid.safeParse(params.depot).success
        ? await noterDepot(tx, entreprise, qui.utilisateur, params.depot ?? '', corps.etat === 'refuse' ? { etat: 'refuse', motif: corps.motif || null } : corps) : null;
      return mois ? { corps: await vueDuMois(tx, entreprise, mois) } : { statut: 404, corps: { motif: motif('commun.introuvable') } };
    },
  });
  return routes;
}

