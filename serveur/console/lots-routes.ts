// Les gestes sur plusieurs clients, branchés (1.390.478 ; docs/console.md) : l'aperçu dit, client par client, ce qui partirait ; l'envoi relit tout, écarte un
// client dont la situation a changé depuis, et rejoue pour chacun des autres le geste d'un seul client. Chacun a son point de reprise : un refus au milieu ne
// laisse aucune trace chez lui et n'arrête pas les suivants. Envoyé deux fois avec la même clé, le lot ne se refait pas : il redit ce qu'il a fait.
import { z } from 'zod';
import { rendre, t, type Texte } from '../../textes/index.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus, texteDuRefus } from '../erreurs.ts';
import type { LigneRangee, Membre } from './accueil.ts';
import { GESTES_DE_LOT, LOT_MAX, type Ecarte, type Garde, type GesteDeLot, type Raison } from './lots.ts';

type Demande = Parameters<Route<unknown>['traiter']>[0]['qui'];
// Ce que les autres routes de la console savent déjà faire, et qu'un lot rejoue tel quel (serveur/console/routes.ts).
export type Outils = {
  transaction: (tx: Transaction | null) => Transaction; lireJson: <T>(tx: Transaction, requete: string, valeurs?: unknown[]) => Promise<T>; maintenant: () => Date;
  lire: (qui: Demande, tx: Transaction | null, geste: GesteDeLot, ids: readonly string[], frais: boolean) => Promise<{ jour: string; equipe: readonly Membre[]; gardes: Garde[]; ecartes: Ecarte[] }>;
  prolonger: (x: Transaction, client: string, jours: number, motif: string) => Promise<void>;
  confier: (x: Transaction, ligne: LigneRangee, membre: Membre | null, mot: string, instant: Date) => Promise<void>;
};
export type Resultat = { client: string; fait: boolean; raison?: Raison | 'change'; motif?: Texte | string };

const uuid = z.string().uuid();
const refuser = (champ: string, cle: string) => ({ statut: 400, corps: { motif: t(cle), champ, raison: t(cle) } });
const corpsDuLot = z.object({
  cle: uuid, geste: z.enum(GESTES_DE_LOT), motif: z.string().trim().min(3, 'console.motif_requis').max(500),
  clients: z.array(z.object({ id: uuid, empreinte: z.string().min(1).max(64), sujet: z.string().max(140).optional(), texte: z.string().max(4000).optional() })).min(1).max(LOT_MAX, 'console.lots.trop'),
  jours: z.number().int().min(1).max(365).optional(), membre: uuid.nullable().optional(),
});
// Un refus du métier, du serveur ou de la base ; tout le reste est une panne, qui défait le lot entier.
const REFUS = new Set(['42501', 'SK409', 'perimee', 'introuvable']);

export function routesDesLots(o: Outils): { apercu: Route<{ geste: GesteDeLot; clients: string[] }>; envoi: Route<z.infer<typeof corpsDuLot>> } {
  return {
    apercu: {
      methode: 'POST', chemin: '/console/lots/apercu', geste: 'console.clients.lot',
      corps: z.object({ geste: z.enum(GESTES_DE_LOT), clients: z.array(uuid).min(1).max(LOT_MAX, 'console.lots.trop') }),
      traiter: async ({ qui, corps }, tx) => {
        const { jour, equipe, gardes, ecartes } = await o.lire(qui, tx, corps.geste, corps.clients, false);
        return { corps: { aujourdhui: jour, gardes, ecartes, equipe: equipe.map((m) => ({ id: m.id, nom: m.nom, role: m.role })) } };
      },
    },
    envoi: {
      methode: 'POST', chemin: '/console/lots', geste: 'console.clients.lot', corps: corpsDuLot,
      traiter: async ({ qui, corps }, tx) => {
        const ecrit = corps.geste === 'relancer' || corps.geste === 'ecrire';
        // Nommé deux fois, un client ne reçoit qu'une fois.
        const clients = [...new Map(corps.clients.map((c) => [c.id, c])).values()];
        if (ecrit && clients.some((c) => (c.sujet ?? '').trim().length < 3)) return refuser('sujet', 'console.lots.sans_objet');
        if (ecrit && clients.some((c) => (c.texte ?? '').trim().length < 3)) return refuser('texte', 'console.lots.sans_texte');
        if (corps.geste === 'prolonger' && !corps.jours) return refuser('jours', 'console.lots.sans_jours');
        if (corps.geste === 'confier' && corps.membre === undefined) return refuser('membre', 'console.lots.sans_membre');
        const x = o.transaction(tx), instant = o.maintenant();
        const lot = await o.lireJson<{ id: string; resultat: Resultat[] | null }>(x, 'select plateforme.console_ouvrir_lot($1, $2, $3, $4, $5) v', [corps.cle, corps.geste, corps.motif, clients.length, instant]);
        if (lot.resultat) return { corps: { deja: true, resultats: lot.resultat } };
        const lu = await o.lire(qui, tx, corps.geste, clients.map((c) => c.id), true);
        const membre = corps.membre ? lu.equipe.find((m) => m.id === corps.membre) : null;
        if (membre === undefined) return refuser('membre', 'console.lots.membre_parti');
        const gardes = new Map(lu.gardes.map((g) => [g.id, g])), ecartes = new Map(lu.ecartes.map((e) => [e.id, e.raison])), resultats: Resultat[] = [];
        for (const c of clients) {
          const g = gardes.get(c.id);
          if (!g) { resultats.push({ client: c.id, fait: false, raison: ecartes.get(c.id) ?? 'introuvable' }); continue; }
          if (g.empreinte !== c.empreinte) { resultats.push({ client: c.id, fait: false, raison: 'change' }); continue; }
          await x.query('savepoint client');
          try {
            if (ecrit) {
              await x.query('select plateforme.console_ecrire_au_contact($1, $2, $3, $4, $5)', [c.id, g.a?.id ?? null, (c.sujet ?? '').trim(), (c.texte ?? '').trim(), instant]);
            } else if (corps.geste === 'prolonger') await o.prolonger(x, c.id, corps.jours ?? 0, corps.motif);
            else {
              // Ce que cette personne lit sur son accueil ; le reste de ce client garde qui le tenait.
              const siennes = g.lignes.filter((l) => !membre || (l.roles as readonly string[]).includes(membre.role));
              if (!siennes.length) throw new Refus('console.taches.pas_pour_lui');
              for (const l of siennes) await o.confier(x, l, membre, corps.motif, instant);
            }
            await x.query('release savepoint client');
            resultats.push({ client: c.id, fait: true });
          } catch (e) {
            await x.query('rollback to savepoint client');
            if (!REFUS.has(String((e as { code?: unknown }).code))) throw e;
            resultats.push({ client: c.id, fait: false, motif: texteDuRefus(e as { message?: string }) });
          }
        }
        // Gardé en français, comme le journal : la même réponse se relit si on renvoie la même clé.
        await x.query('select plateforme.console_clore_lot($1, $2::jsonb, $3)', [lot.id,
          JSON.stringify(resultats.map((r) => (r.motif === undefined ? r : { ...r, motif: typeof r.motif === 'string' ? r.motif : rendre(r.motif, 'fr') }))), instant]);
        return { statut: 201, corps: { deja: false, resultats } };
      },
    },
  };
}
