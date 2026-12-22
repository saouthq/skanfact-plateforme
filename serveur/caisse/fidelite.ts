// La fidélité à la caisse (1.390.378 ; docs/caisse.md, « La fidélité » ; règle de Skander, 22/12/2026). Un client nommé gagne
// des points sur ses tickets ; assez de points font une récompense, qui baisse le prix d'une vente suivante.
//
//   - Le programme est sur la fiche de l'entreprise (`fideliteActive`, éteint au départ ; `fideliteParDinar`, 1 ;
//     `fideliteSeuil`, 100 ; `fideliteValeur`, 5 DT) : le commerçant change les chiffres, rien n'est écrit en dur dans un ticket.
//   - Une récompense est une REMISE sur le ticket, pas un paiement : la TVA se calcule sur ce que le client paie vraiment. Le
//     serveur recalcule cette remise avec le moteur de l'écran, vérifie les points, et ne demande pas le code d'un responsable
//     pour elle ; la remise du caissier, elle, garde son plafond.
//   - Les points s'écrivent dans un registre (0279), au moment du ticket. Sans réseau, ils se gagnent (le ticket est un fait),
//     ils ne se dépensent pas.

import { z } from 'zod';
import { versTexte } from '../../moteur/argent.ts';
import type { Route } from '../app.ts';
import type { Transaction } from '../base.ts';
import { Refus } from '../erreurs.ts';
import { tracer } from '../trace.ts';
import { appliquer } from '../v10/dossier.ts';
import { codeDeLEcran, commeLaV10 } from '../v10/teif.ts';
import './textes.ts';

type Json = Record<string, unknown>;
type Core = { remiseAvecFidelite: (lignes: unknown, company: unknown, remise: number, valeur: number) => number };
export type Programme = { actif: boolean; parDinar: number; seuil: number; valeur: number };

const positif = (v: unknown, defaut: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : defaut; };
const lireSociete = async (tx: Transaction, ent: string) =>
  commeLaV10((await tx.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = '_racine' and cle = 'company'`, [ent])).rows[0]?.contenu ?? {}) as Json;
export function programmeDe(societe: Json): Programme {
  return { actif: societe.fideliteActive === true, parDinar: positif(societe.fideliteParDinar, 1), seuil: Math.max(1, Math.round(positif(societe.fideliteSeuil, 100))), valeur: positif(societe.fideliteValeur, 5) };
}
export const soldeDe = async (tx: Transaction, ent: string, client: string) =>
  Number((await tx.query('select coalesce(sum(points), 0)::int n from caisse.fidelite where entreprise = $1 and client = $2', [ent, client])).rows[0].n);

// La récompense d'un ticket, vérifiée : le programme allumé, un client nommé, des points en nombre, et la remise du ticket qui
// est bien celle du caissier plus la récompense, rien de plus. Rend les points à dépenser et la remise du caissier seule (celle
// que le plafond juge).
export async function verifierLaRecompense(tx: Transaction, ent: string, doc: Json, horsLigne: boolean): Promise<{ points: number; remise: unknown } | null> {
  const f = ((doc.caisse ?? {}) as Json).fidelite as Json | undefined;
  if (!f) return null;
  const lu = commeLaV10(f) as { points?: unknown; remise?: unknown };
  const points = Number(lu.points);
  if (!Number.isInteger(points) || points <= 0) throw new Refus('caisse.fidelite_fausse');
  if (horsLigne) throw new Refus('caisse.fidelite_hors_ligne');
  const client = typeof doc.clientId === 'string' ? doc.clientId : '';
  if (!client) throw new Refus('caisse.fidelite_sans_client');
  const societe = await lireSociete(tx, ent), p = programmeDe(societe);
  if (!p.actif) throw new Refus('caisse.fidelite_eteinte');
  // Deux caisses ne dépensent pas les mêmes points : le compte de ce client se verrouille jusqu'à la fin du ticket.
  await tx.query(`select pg_advisory_xact_lock(hashtextextended('fidelite:' || $1 || ':' || $2, 0))`, [ent, client]);
  const solde = await soldeDe(tx, ent, client);
  if (points % p.seuil !== 0) throw new Refus('caisse.fidelite_fausse');
  if (points > solde) throw new Refus('caisse.fidelite_trop', { valeurs: { solde: String(solde), points: String(points) } });
  const d = commeLaV10(doc) as Json, remise = Number(lu.remise) || 0;
  const juste = codeDeLEcran<Core>('core.js').remiseAvecFidelite(d.lines, societe, remise, (points / p.seuil) * p.valeur);
  if (remise < 0 || remise > 100 || Math.abs(juste - (Number(d.discountRate) || 0)) > 0.00005) throw new Refus('caisse.fidelite_fausse');
  return { points, remise: f.remise ?? 0 };
}

// Les points d'un ticket : dépensés, puis gagnés sur ce que le client a payé. `null` : pas de programme, ou pas de client.
export async function noterLesPoints(tx: Transaction, ent: string, tk: { piece: string; client: string; net: bigint; decimales: number; depenses: number }) {
  if (!tk.client) return null;
  const p = programmeDe(await lireSociete(tx, ent));
  if (!p.actif) return null;
  const gagnes = Math.floor(Number(versTexte(tk.net, tk.decimales)) * p.parDinar + 1e-9);
  const ecrire = (nature: string, points: number) => tx.query(`insert into caisse.fidelite (entreprise, client, piece, nature, points, cree_par) values ($1, $2, $3, $4, $5, socle.moi())`, [ent, tk.client, tk.piece, nature, points]);
  if (tk.depenses > 0) await ecrire('depense', -tk.depenses);
  if (gagnes > 0) await ecrire('gain', gagnes);
  return { gagnes, utilises: tk.depenses, solde: await soldeDe(tx, ent, tk.client) };
}

// Un article rendu défait sa part du ticket : les points qu'il avait donnés sont repris, ceux qu'il avait coûtés sont rendus, en
// proportion de l'argent rendu ; jamais plus que ce que ce ticket a donné ou coûté.
export async function reprendreLesPoints(tx: Transaction, ent: string, r: { avoir: string; ticket: string; net: bigint }): Promise<void> {
  const lignes = (await tx.query(`select f.client, f.nature, abs(f.points) points, k.net_a_payer::text net, a.id avoir,
      coalesce((select sum(abs(x.points)) from caisse.fidelite x join ventes.piece y on y.id = x.piece
                 where x.entreprise = $1 and x.nature = case f.nature when 'gain' then 'retour' else 'rendu' end and y.corrige = k.id), 0)::int deja
      from ventes.piece k join caisse.fidelite f on f.piece = k.id and f.nature in ('gain', 'depense') join ventes.piece a on a.entreprise = $1 and a.ref_v10 = $3
     where k.entreprise = $1 and k.ref_v10 = $2`, [ent, r.ticket, r.avoir])).rows as { client: string; nature: string; points: number; net: string; avoir: string; deja: number }[];
  for (const g of lignes) {
    if (BigInt(g.net) <= 0n) continue;
    const points = Math.min(g.points - g.deja, Math.round(Number(BigInt(g.points) * r.net * 1000n / BigInt(g.net)) / 1000));
    const gagnes = g.nature === 'gain';
    if (points > 0) await tx.query(`insert into caisse.fidelite (entreprise, client, piece, nature, points, cree_par) values ($1, $2, $3, $4, $5, socle.moi())`,
      [ent, g.client, g.avoir, gagnes ? 'retour' : 'rendu', gagnes ? -points : points]);
  }
}

export function routesFidelite(): Route<never>[] {
  const voir: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/fidelite/:client', geste: 'caisse.compte.voir',
    traiter: async ({ params }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const p = programmeDe(await lireSociete(tx, ent));
      return { corps: { ...p, solde: p.actif ? await soldeDe(tx, ent, params.client ?? '') : 0 } };
    },
  };
  // Un client créé au comptoir : son nom et son téléphone, rien d'autre. Le téléphone déjà connu rend le client qui l'a.
  const creer: Route<{ id: string; nom: string; telephone?: string | undefined }> = {
    methode: 'POST', chemin: '/entreprises/:entreprise/caisse/clients', geste: 'caisse.client.creer',
    corps: z.object({ id: z.uuid(), nom: z.string().trim().min(1).max(120), telephone: z.string().trim().max(30).optional() }),
    traiter: async ({ params, corps, qui }, tx) => {
      if (!tx || !qui) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const chiffres = (corps.telephone ?? '').replace(/\D/g, '');
      if (corps.telephone && chiffres.length < 8) throw new Refus('caisse.client_telephone');
      // Les huit derniers chiffres : « +216 98 765 432 » et « 98765432 » sont la même personne.
      const deja = chiffres ? (await tx.query(`select cle, contenu->>'name' nom from socle.dossier_v10 where entreprise = $1 and collection = 'clients'
          and coalesce(contenu->>'archived', '') <> 'true' and right(regexp_replace(coalesce(contenu->>'phone', ''), '\\D', '', 'g'), 8) = $2 order by rang, cle limit 1`, [ent, chiffres.slice(-8)])).rows[0] as { cle: string; nom: string } | undefined : undefined;
      if (deja) return { corps: { id: deja.cle, nom: deja.nom, existe: true } };
      const rang = Number((await tx.query(`select coalesce(max(rang), -1) + 1 n from socle.dossier_v10 where entreprise = $1 and collection = 'clients'`, [ent])).rows[0].n);
      const contenu = { id: corps.id, name: corps.nom, phone: corps.telephone ?? '', address: '', email: '', matricule: '', notes: '' };
      const [ecrit] = await appliquer(tx, ent, qui.utilisateur, [{ collection: 'clients', cle: corps.id, rang, revision: null, contenu }], { serveur: true });
      await tracer(tx, ent, 'caisse.client.creer', { type: 'client_v10', id: null }, null, { nom: corps.nom });
      return { statut: 201, corps: { id: corps.id, nom: corps.nom, client: { cle: corps.id, rang, revision: ecrit?.revision ?? 1, contenu } } };
    },
  };
  return [voir, creer] as unknown as Route<never>[];
}
