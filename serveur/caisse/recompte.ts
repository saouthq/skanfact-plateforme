// Un gros écart se recompte avant de fermer (1.390.397, revue UE2, accord de Skander du 23/12/2026 ; docs/caisse.md, « Un gros écart se
// recompte »). Le tiroir se compte sans voir ce qu'il devrait contenir ; la fermeture, elle, ne se défait pas.
//
//   - Au-delà de l'écart réglé par l'entreprise, la fermeture répond « à recompter », UNE fois par session, sans montant ni sens. L'envoi
//     suivant ferme, quel que soit le compte.
//   - Le compte d'avant se garde : sans lui, la question servirait à chercher ce que le tiroir devait contenir. Un responsable le lit
//     sur le Z ; qui a compté sait ce qu'il a tapé.
//   - L'écart reste : qui a fermé écrit un mot. Le Z ne se réécrit pas, le mot se lit à côté.

import { z } from 'zod';
import { versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { tracer } from '../trace.ts';
import { societeDuDossier } from '../v10/dossier.ts';
import { mesRoles } from '../v10/droits.ts';
import { codeDeLEcran } from '../v10/teif.ts';
import './textes.ts';

type Json = Record<string, unknown>;
type Chiffres = { ecart: string; fondEcart?: string };
// La règle est celle du moteur (`grosEcart`) : le Z de l'écran, le rouleau et le serveur jugent le même écart.
export async function jugeDesEcarts(tx: Transaction, ent: string): Promise<(z: Chiffres) => boolean> {
  const societe = await societeDuDossier(tx, ent), { grosEcart: juge } = codeDeLEcran<{ grosEcart: (z: Chiffres, societe: Json) => boolean }>('core.js');
  return (z) => juge(z, societe);
}
export const grosEcart = async (tx: Transaction, ent: string, chiffres: Chiffres) => (await jugeDesEcarts(tx, ent))(chiffres);

// Faut-il recompter ? La session est verrouillée par qui appelle. Déjà demandé : le même compte reçoit la même réponse (la première
// s'est perdue en route, le réseau a coupé) ; un autre compte ferme.
export async function aRecompter(tx: Transaction, ent: string, session: string, compte: bigint, chiffres: Chiffres): Promise<boolean> {
  const deja = (await tx.query('select compte::text compte from caisse.recompte where session = $1', [session])).rows[0] as { compte: string } | undefined;
  if (deja) return BigInt(deja.compte) === compte;
  if (!await grosEcart(tx, ent, chiffres)) return false;
  await tx.query('insert into caisse.recompte (session, entreprise, compte, compte_par) values ($1, $2, $3, socle.moi())', [session, ent, compte.toString()]);
  return true;
}

// Ce qui se lit à côté de ces Z : le premier compte (à un responsable seulement), et le mot sur l'écart.
export async function aCoteDesZ(tx: Transaction, sessions: string[], responsable: boolean, decimales: number): Promise<Map<string, Json>> {
  const r = new Map<string, Json>(sessions.map((s) => [s, {}]));
  if (responsable) {
    for (const x of (await tx.query('select r.session, r.compte::text compte, u.nom par, r.compte_le le from caisse.recompte r join socle.utilisateur u on u.id = r.compte_par where r.session = any($1)', [sessions])).rows as { session: string; compte: string; par: string; le: Date }[]) {
      Object.assign(r.get(x.session) ?? {}, { premierCompte: { compte: versTexte(BigInt(x.compte), decimales), par: x.par, le: x.le } });
    }
  }
  for (const x of (await tx.query('select m.session, m.motif, u.nom par from caisse.motif_ecart m join socle.utilisateur u on u.id = m.dit_par where m.session = any($1)', [sessions])).rows as { session: string; motif: string; par: string }[]) {
    Object.assign(r.get(x.session) ?? {}, { motifEcart: { motif: x.motif, par: x.par } });
  }
  return r;
}

export function routeMotifEcart(): Route<never> {
  const route: Route<{ session: string; motif: string }> = {
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/motif-ecart', geste: 'caisse.session.fermer',
    corps: z.object({ session: z.uuid(), motif: z.string().trim().min(1).max(300) }),
    traiter: async ({ params, corps }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const roles = await mesRoles(tx, ent), responsable = roles.includes('proprietaire') || roles.includes('administrateur');
      const s = (await tx.query(`select 1 from caisse.session where entreprise = $1 and id = $2 and fermee_le is not null and ecart <> 0 and ($3 or fermee_par = socle.moi()) for update`, [ent, corps.session, responsable])).rowCount;
      if (!s) throw new Refus('caisse.motif_ecart');
      const pose = (await tx.query('insert into caisse.motif_ecart (session, entreprise, motif, dit_par) values ($1, $2, $3, socle.moi()) on conflict (session) do nothing', [corps.session, ent, corps.motif])).rowCount;
      if (!pose) throw new Refus('caisse.motif_ecart_dit');
      await tracer(tx, ent, 'caisse.session.motif', { type: 'session_caisse', id: corps.session }, null, { motif: corps.motif });
      return { corps: { motif: corps.motif } };
    },
  };
  return route as unknown as Route<never>;
}
