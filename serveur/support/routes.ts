// Le support, côté entreprise (Support S1 ; docs/support.md ; 0095) et côté Cabinet (1.332.0 ; 0206) : une personne
// écrit au support de SkanFact depuis son application, relit SES demandes et les réponses de l'équipe, y répond, dit que
// c'est réglé. La base refait chaque contrôle (une personne de l'entreprise ou du cabinet, jamais une clé de l'API ; SES
// demandes seulement, dans l'entreprise ou le cabinet de la route) : ces routes ne font que lire et appeler ses fonctions.
//
// Ce qui part au serveur avec une demande, compté et décidé : le sujet, le texte, la version de l'application et le NOM
// de la page où la personne était (« factures »). Jamais un identifiant, ni une donnée de son dossier : le support ne
// regarde un dossier qu'avec l'accord de son entreprise (Support S2).

import { z } from 'zod';
import type { Route } from '../app.ts';
import type { Contexte } from '../connexion.ts';
import { Introuvable } from '../erreurs.ts';
import { DUREES_PROPOSEES, HEURES_MAX, lireAcces, PAGE } from './acces.ts';
import './gestes.ts';
import './textes.ts';

const uuid = z.string().uuid();
const lireUuid = (x: string | undefined) => { if (!x || !uuid.safeParse(x).success) throw new Introuvable(); return x; };

export function routesSupport(ctx: Contexte): Route<never>[] {
  const routes: Route<never>[] = [];
  const ajouter = <C>(r: Route<C>) => { routes.push(r as unknown as Route<never>); };
  const maintenant = () => (ctx.maintenant ?? (() => new Date()))();

  // Mes demandes dans cette entreprise, les ouvertes d'abord, avec leurs messages et ce que je n'ai pas lu.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/support', geste: 'support.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const demandes = (await tx.query('select plateforme.support_mes_demandes($1) v', [params.entreprise ?? ''])).rows[0]?.v ?? [];
      return { corps: { demandes } };
    },
  });

  // Ce qui m'attend (la pastille et le bandeau de l'application), relu par l'écran de temps en temps : léger.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/support/attente', geste: 'support.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      return { corps: (await tx.query('select plateforme.support_a_lire($1) v', [params.entreprise ?? ''])).rows[0]?.v ?? { demandes: 0, aLire: [] } };
    },
  });

  // Écrire au support : une demande neuve, son sujet et ce qui se passe. La même, renvoyée dans les cinq minutes (un
  // double clic, un envoi qui a semblé échouer), rend la demande déjà posée.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/support', geste: 'support.ecrire',
    corps: z.object({
      sujet: z.string().trim().min(3, 'support.champ.sujet_court').max(140, 'support.champ.sujet_long').refine((v) => !/[<>]/.test(v), 'support.champ.sans_balise'),
      texte: z.string().trim().min(3, 'support.champ.texte_court').max(4000),
      version: z.string().trim().max(40).regex(/^[0-9A-Za-z.+-]*$/).nullable().default(null),
      page: z.string().trim().max(40).regex(/^([a-z][a-z0-9_-]*)?$/).nullable().default(null),
    }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const id = (await tx.query('select plateforme.support_ecrire($1, $2, $3, $4, $5, $6) id',
        [params.entreprise ?? '', corps.sujet, corps.texte, corps.version || null, corps.page || null, maintenant()])).rows[0].id as string;
      return { statut: 201, corps: { id } };
    },
  });

  // Réécrire dans une de mes demandes : elle se rouvre si elle était close.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/support/:demande/messages', geste: 'support.ecrire',
    corps: z.object({ texte: z.string().trim().min(1, 'support.champ.message_vide').max(4000) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.support_repondre_client($1, $2, $3, $4)', [params.entreprise ?? '', lireUuid(params.demande), corps.texte, maintenant()]);
      return { statut: 201, corps: { ok: true } };
    },
  });

  // J'ai lu ce que l'équipe a répondu (la page ouverte le note) : la pastille s'éteint, aucune alerte ne part plus.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/support/:demande/lu', geste: 'support.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.support_lu($1, $2, $3)', [params.entreprise ?? '', lireUuid(params.demande), maintenant()]);
      return { corps: { ok: true } };
    },
  });

  // « C'est réglé » : la personne clôt sa demande ; elle la rouvre en réécrivant.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/support/:demande/reglee', geste: 'support.ecrire',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.support_reglee($1, $2, $3)', [params.entreprise ?? '', lireUuid(params.demande), maintenant()]);
      return { corps: { ok: true } };
    },
  });

  // ── Le support du Cabinet (1.332.0 ; 0206) ────────────────────────────────────────────────────────────────────────────
  // Les mêmes six gestes, sous le cabinet de la route : un membre du cabinet écrit, relit SES demandes, y répond, dit que
  // c'est réglé. La base refait chaque contrôle (plateforme.support_cab_exiger : un membre actif, jamais une clé de l'API) ;
  // le geste de la porte est celui des autres routes du cabinet (lire, ou écrire).
  const CORPS_DEMANDE = z.object({
    sujet: z.string().trim().min(3, 'support.champ.sujet_court').max(140, 'support.champ.sujet_long').refine((v) => !/[<>]/.test(v), 'support.champ.sans_balise'),
    texte: z.string().trim().min(3, 'support.champ.texte_court').max(4000),
    version: z.string().trim().max(40).regex(/^[0-9A-Za-z.+-]*$/).nullable().default(null),
    page: z.string().trim().max(40).regex(/^([a-z][a-z0-9_-]*)?$/).nullable().default(null),
  }).strict();
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/support', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const demandes = (await tx.query('select plateforme.support_cab_mes_demandes($1) v', [lireUuid(params.cabinet)])).rows[0]?.v ?? [];
      return { corps: { demandes } };
    },
  });
  ajouter({
    methode: 'GET', chemin: '/cabinets/:cabinet/support/attente', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      return { corps: (await tx.query('select plateforme.support_cab_a_lire($1) v', [lireUuid(params.cabinet)])).rows[0]?.v ?? { demandes: 0, aLire: [] } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/support', geste: 'compte.cabinet.gerer', corps: CORPS_DEMANDE,
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const id = (await tx.query('select plateforme.support_cab_ecrire($1, $2, $3, $4, $5, $6) id',
        [lireUuid(params.cabinet), corps.sujet, corps.texte, corps.version || null, corps.page || null, maintenant()])).rows[0].id as string;
      return { statut: 201, corps: { id } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/support/:demande/messages', geste: 'compte.cabinet.gerer',
    corps: z.object({ texte: z.string().trim().min(1, 'support.champ.message_vide').max(4000) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.support_cab_repondre($1, $2, $3, $4)', [lireUuid(params.cabinet), lireUuid(params.demande), corps.texte, maintenant()]);
      return { statut: 201, corps: { ok: true } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/support/:demande/lu', geste: 'compte.cabinets.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.support_cab_lu($1, $2, $3)', [lireUuid(params.cabinet), lireUuid(params.demande), maintenant()]);
      return { corps: { ok: true } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/cabinets/:cabinet/support/:demande/reglee', geste: 'compte.cabinet.gerer',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.support_cab_reglee($1, $2, $3)', [lireUuid(params.cabinet), lireUuid(params.demande), maintenant()]);
      return { corps: { ok: true } };
    },
  });

  // ── L'accès du support au dossier (Support S2 ; 0096) ───────────────────────────────────────────────────────────────
  // Le propriétaire ou un administrateur (le geste socle.support.autoriser) : les demandes d'accès de l'équipe SkanFact,
  // les accès qui courent, et chaque page lue. Il accorde (pour quelques heures, quarante-huit au plus), refuse, retire.
  ajouter({
    methode: 'GET', chemin: '/entreprises/:entreprise/acces-support', geste: 'socle.support.autoriser',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const t = maintenant();
      const acces = lireAcces((await tx.query('select plateforme.acces_support_du_client($1, $2) v', [params.entreprise ?? '', t])).rows[0]?.v);
      return { corps: { maintenant: t.toISOString(), acces, durees: DUREES_PROPOSEES } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/acces-support/:acces/repondre', geste: 'socle.support.autoriser',
    // `lecture` : n'accorder que la lecture à qui demande à modifier (0328).
    corps: z.object({ accorder: z.boolean(), heures: z.number().int().min(1).max(HEURES_MAX).nullable().default(null), lecture: z.boolean().default(false) }).strict()
      .refine((c) => !c.accorder || c.heures !== null, { message: 'support.acces.heures', path: ['heures'] }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.acces_support_repondre($1, $2, $3, $4, $5, $6)',
        [params.entreprise ?? '', lireUuid(params.acces), corps.accorder, corps.accorder ? corps.heures : null, corps.lecture, maintenant()]);
      return { corps: { ok: true } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/acces-support/:acces/retirer', geste: 'socle.support.autoriser',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.acces_support_retirer($1, $2, $3)', [params.entreprise ?? '', lireUuid(params.acces), maintenant()]);
      return { corps: { ok: true } };
    },
  });
  // (0328) Pendant que le support modifie, avec l'accord du client : son écran dit chaque page ouverte, et « J'ai fini » rend l'accès. Par la
  // session de l'application : celle de la console se ferme après une heure sans geste, un import peut durer plus longtemps.
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/acces-support/page', geste: 'support.intervenir',
    corps: z.object({ page: z.string().regex(PAGE) }).strict(),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.support_page($1, $2, $3)', [params.entreprise ?? '', corps.page, maintenant()]);
      return { corps: { ok: true } };
    },
  });
  ajouter({
    methode: 'POST', chemin: '/entreprises/:entreprise/acces-support/rendre', geste: 'support.intervenir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      await tx.query('select plateforme.support_rendre($1, $2)', [params.entreprise ?? '', maintenant()]);
      return { corps: { ok: true } };
    },
  });

  return routes;
}
