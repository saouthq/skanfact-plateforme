// Les questions du cabinet au client (brique 44 ; docs/cabinet.md, C33). Une question appartient à
// l'entreprise : elle se lit dans ses livres, en face de sa pièce. Le cabinet la pose, la précise, la
// ferme ou la retire tant qu'elle n'est jamais partie. Elle PART quand on la pose (si qui la pose peut valider et ne
// la garde pas) ; sa date « pour le » la relance par e-mail, trois fois au plus (0237) ; le cabinet la relance aussi à
// la main. Le client y répond par écrit, ou avec un fichier ou une pièce de son dossier, d'un seul geste. Rien de ce
// qui passe ici ne touche aux chiffres du client (sauf l'imputation, 1.180.0 : une écriture au BROUILLARD, que le
// cabinet relit et valide comme toute saisie). La base refait chaque contrôle (0028, 0184).

import { z } from 'zod';
import { depuisTexte, versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Contexte } from '../connexion.ts';
import { motif, rendre, t } from '../../textes/index.ts';
import { estJour } from './saisie.ts';
import './textes.ts';

const uuid = z.string().uuid();
const champInvalide = (champ: string, raison: ReturnType<typeof t>) => ({ statut: 400 as const, corps: { motif: motif('commun.champ_invalide', { champ, raison }), champ } });
const introuvable = { statut: 404 as const, corps: { motif: motif('commun.introuvable') } };
const PERIODE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
const ATTENDU = z.enum(['piece', 'explication', 'confirmation']);
const COMPTE = z.string().regex(/^(\d{1,12})?$/);
// Ce qui part au serveur pour une question : cette liste, et rien d'autre.
const POSER = z.object({
  periode: z.string().regex(PERIODE, { message: 'compta.champ.periode_revision' }),
  cycle: z.string().max(40).default(''),
  compte: COMPTE.default(''),
  ecriture: uuid.nullable().default(null),
  piece: z.string().max(200).default(''),
  montant: z.string().max(30).default('0'),
  objet: z.string().max(200).default(''),
  texte: z.string().max(2000),
  attendu: ATTENDU.default('explication'),
  // (1.388.86) La date « pour le » (facultative : sans elle, rien ne se relance tout seul) ; « Garder pour plus tard ».
  pour: z.string().refine(estJour, { message: 'champ.jour' }).nullable().default(null),
  garder: z.boolean().default(false),
}).strict();
const PRECISER = z.object({
  objet: z.string().max(200), texte: z.string().max(2000), attendu: ATTENDU, cycle: z.string().max(40), compte: COMPTE,
  pour: z.string().refine(estJour, { message: 'champ.jour' }).nullable(),
}).partial().strict();
// (1.388.86) Répondre : par écrit, et (facultatif) avec un fichier déjà déposé ou une pièce du dossier — un seul geste.
// (1.388.92) Les deux ensemble : le fichier part en face de la pièce que la question vise (le message les porte tous deux).
const PIECE = z.object({ genre: z.enum(['facture', 'avoir', 'devis', 'achat']), id: z.string().min(1).max(100), libelle: z.string().min(1).max(300) }).strict();
const REPONDRE = z.object({ texte: z.string().max(4000), fichier: uuid.optional(), piece: PIECE.optional() }).strict();

type Ligne = {
  id: string; periode: string; cycle: string; compte: string; ecriture: string | null; piece: string; montant: string;
  objet: string; texte: string; attendu: string; statut: string; envoyee_le: Date | null; pour_le: string | null;
  relances: number; relance_le: Date | null; reponse: string | null; reponse_message: string | null;
  repondu_le: Date | null; pose_le: Date; close_le: Date | null;
};
const versQuestion = (q: Ligne) => ({
  id: q.id, periode: q.periode, cycle: q.cycle, compte: q.compte, ecriture: q.ecriture, piece: q.piece,
  montant: versTexte(BigInt(q.montant), 3), objet: q.objet, texte: q.texte, attendu: q.attendu, statut: q.statut,
  envoyeeLe: q.envoyee_le?.toISOString() ?? null, pourLe: q.pour_le, relances: q.relances, relanceLe: q.relance_le?.toISOString() ?? null,
  reponse: q.reponse, reponseMessage: q.reponse_message, reponduLe: q.repondu_le?.toISOString() ?? null,
  poseeLe: q.pose_le.toISOString(), closeLe: q.close_le?.toISOString() ?? null,
});

export function routesQuestions(ctx: Contexte): Route<never>[] {
  void ctx;
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };

  // Les questions d'une année (celles dont la période y tombe), ou toutes. Le client ne lit que celles
  // qu'il a reçues (la sécurité par ligne le décide).
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/compta/questions', geste: 'compta.livres.voir',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const annee = query.annee ?? '';
      if (annee && !/^\d{4}$/.test(annee)) return champInvalide('annee', t('compta.champ.annee'));
      const r = await tx.query(`select id, periode, cycle, compte, ecriture, piece, montant, objet, texte, attendu, statut, envoyee_le,
          to_char(pour_le, 'YYYY-MM-DD') pour_le, relances, relance_le, reponse, reponse_message,
          repondu_le, pose_le, close_le from compta.question where entreprise = $1 and ($2 = '' or left(periode, 4) = $2) order by pose_le, id`,
      [params.entreprise ?? '', annee]);
      return { corps: { questions: (r.rows as Ligne[]).map(versQuestion) } };
    },
  });

  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/compta/questions', geste: 'compta.questions.poser', corps: POSER,
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      let montant: bigint;
      try { montant = depuisTexte(corps.montant || '0', 3); } catch { return champInvalide('montant', t('compta.champ.montant_signe')); }
      const id = (await tx.query('select compta.poser_question($1, $2::jsonb) id', [params.entreprise ?? '', JSON.stringify({
        periode: corps.periode, cycle: corps.cycle.trim(), compte: corps.compte, ecriture: corps.ecriture, piece: corps.piece.trim(),
        montant: Number(montant), objet: corps.objet, texte: corps.texte, attendu: corps.attendu, pour: corps.pour, garder: corps.garder,
      })])).rows[0].id as string;
      // (1.388.86) Partie, ou elle attend (gardée, ou posée par qui ne valide pas) : l'écran le dit.
      const st = (await tx.query('select statut from compta.question where id = $1', [id])).rows[0]?.statut as string;
      return { statut: 201, corps: { id, statut: st } };
    },
  });

  // Préciser une question qui n'a pas encore sa réponse (ce qui n'est pas envoyé ne change pas).
  ajouter({
    methode: 'PUT', chemin: '/entreprises/:entreprise/compta/questions/:question', geste: 'compta.questions.poser', corps: PRECISER,
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.question).success) return introuvable;
      await tx.query('select compta.modifier_question($1, $2, $3::jsonb)', [params.entreprise ?? '', params.question, JSON.stringify(corps)]);
      return { corps: { id: params.question } };
    },
  });

  // Retirer une question jamais envoyée : le client ne l'a jamais vue.
  ajouter({
    methode: 'DELETE', chemin: '/entreprises/:entreprise/compta/questions/:question', geste: 'compta.questions.poser',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.question).success) return introuvable;
      await tx.query('select compta.retirer_question($1, $2)', [params.entreprise ?? '', params.question]);
      return { corps: { id: params.question } };
    },
  });

  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/compta/questions/:question/fermer', geste: 'compta.questions.poser',
    corps: z.object({ rouvrir: z.boolean().default(false) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.question).success) return introuvable;
      const r = (await tx.query('select compta.fermer_question($1, $2, $3) statut', [params.entreprise ?? '', params.question, corps.rouvrir])).rows[0];
      return { corps: { statut: r.statut as string } };
    },
  });

  // (1.180.0, maquette « Messages » : « Imputer le virement ») La réponse du client dit ce qu'était la ligne : le montant
  // sort du compte de la question (le compte d'attente) vers la contrepartie choisie, au brouillard. Le montant et son
  // sens viennent du livre (la base les lit) ; ce qui part au serveur : la contrepartie, le jour, le journal, le libellé.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/compta/questions/:question/imputer', geste: 'compta.ecritures.saisir',
    corps: z.object({
      contrepartie: z.string().max(12),
      date: z.string().refine(estJour, { message: 'champ.jour' }),
      journal: z.enum(['OD', 'BQ']).default('OD'),
      libelle: z.string().max(500).default(''),
    }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.question).success) return introuvable;
      const r = (await tx.query('select compta.imputer_question($1, $2, $3::jsonb) id', [params.entreprise ?? '', params.question, JSON.stringify(corps)])).rows[0];
      return { statut: 201, corps: { ecriture: r.id as string } };
    },
  });

  // Envoyer au client les questions d'une année qui attendent de partir ; ou (1.187.0) celles qu'on nomme : « Envoyer
  // maintenant » d'une question gardée, les questions prêtes qui partent avec un message de la conversation.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/compta/questions/envoyer', geste: 'compta.questions.envoyer',
    corps: z.object({ annee: z.number().int().min(1900).max(2999).optional(), ids: z.array(uuid).min(1).max(50).optional() }).strict()
      .refine((c) => (c.annee === undefined) !== (c.ids === undefined), { message: 'compta.champ.annee_ou_questions' }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const r = (corps.ids
        ? await tx.query('select compta.envoyer_questions_choisies($1, $2::uuid[]) n', [params.entreprise ?? '', corps.ids])
        : await tx.query('select compta.envoyer_questions($1, $2) n', [params.entreprise ?? '', corps.annee])).rows[0];
      return { corps: { envoyees: Number(r.n) } };
    },
  });

  // (1.388.86) Relancer à la main une question partie sans réponse : le client reçoit l'alerte, la relance compte avec
  // les automatiques et repousse la suivante d'une semaine. Plus de « un autre jour ».
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/compta/questions/:question/relancer', geste: 'compta.questions.envoyer',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.question).success) return introuvable;
      const r = (await tx.query('select compta.relancer_question($1, $2) n', [params.entreprise ?? '', params.question])).rows[0];
      return { corps: { relances: Number(r.n) } };
    },
  });

  // Le client répond (ou complète sa réponse, tant que la question n'est pas fermée) ; avec un fichier déposé ou une
  // pièce de son dossier, le message part dans la conversation dans la même transaction (0237).
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/compta/questions/:question/repondre', geste: 'compta.questions.repondre',
    corps: REPONDRE,
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      if (!uuid.safeParse(params.question).success) return introuvable;
      if (!corps.fichier && !corps.piece) {
        await tx.query('select compta.repondre_question($1, $2, $3)', [params.entreprise ?? '', params.question, corps.texte]);
        return { corps: { id: params.question, message: null } };
      }
      const q = (await tx.query('select objet, texte, reponse, reponse_message from compta.question where id = $1 and entreprise = $2', [params.question, params.entreprise ?? ''])).rows[0] as
        { objet: string; texte: string; reponse: string | null; reponse_message: string | null } | undefined;
      if (!q) return introuvable;
      const titre = (q.objet || q.texte).slice(0, 120);
      const joint = corps.fichier ? t('compta.question.reponse_fichier') : t('compta.question.reponse_piece', { piece: corps.piece?.libelle ?? '' });
      const texte = corps.texte.trim() || rendre(joint, 'fr');
      // (1.390.112, revue du 30/11, N1) Une réponse CORRIGÉE le dit, et garde la précédente lisible dans le fil : la
      // question ne porte que la dernière réponse, l'ancienne n'existait plus nulle part. Son fichier sort des pièces à
      // saisir du cabinet (0249).
      const liaison = q.reponse_message && q.reponse
        ? t('compta.question.reponse_corrigee', { question: titre, ancienne: q.reponse.length > 300 ? `${q.reponse.slice(0, 299)}…` : q.reponse })
        : t('compta.question.reponse_message', { question: titre });
      const message = { texte: rendre(liaison, 'fr'), fichier: corps.fichier, piece: corps.piece };
      const m = (await tx.query('select compta.repondre_question($1, $2, $3, $4::jsonb) m', [params.entreprise ?? '', params.question, texte, JSON.stringify(message)])).rows[0];
      return { corps: { id: params.question, message: m.m as string } };
    },
  });

  // Ce que le cabinet attend, dossier par dossier (« À faire ») : les questions qui attendent leur réponse, celles dont
  // la date « pour le » est passée, celles qui ont leur réponse, et (1.388.86) depuis quand la plus ancienne attend.
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/questions', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx || !uuid.safeParse(params.cabinet).success) return introuvable;
      const r = await tx.query(`select q.entreprise,
          count(*) filter (where q.statut in ('ouverte', 'envoyee')) ouvertes,
          count(*) filter (where q.statut = 'envoyee' and q.pour_le < (now() at time zone 'Africa/Tunis')::date) en_retard,
          count(*) filter (where q.statut = 'repondue') repondues,
          min(q.envoyee_le) filter (where q.statut = 'envoyee') attend_depuis
        from compta.question q
        where q.cabinet = $1 and q.entreprise in (select p.entreprise from socle.portefeuille($1) p where p.statut = 'actif')
        group by q.entreprise order by q.entreprise`, [params.cabinet]);
      return {
        corps: {
          dossiers: (r.rows as { entreprise: string; ouvertes: string; en_retard: string; repondues: string; attend_depuis: Date | null }[]).map((x) => ({
            entreprise: x.entreprise, ouvertes: Number(x.ouvertes), enRetard: Number(x.en_retard), repondues: Number(x.repondues),
            attendDepuis: x.attend_depuis?.toISOString() ?? null,
          })),
        },
      };
    },
  });

  return routes;
}
