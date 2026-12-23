// Un ticket encaissé par quelqu'un d'autre, retrouvé par son numéro (1.390.386, S23 ; docs/caisse.md, « Retrouver un ticket »). La
// sandale achetée en bas se rapporte à l'étage : la caissière ne lit que ses tickets, sa recherche disait « aucun ticket ne
// correspond », et le retour ne se faisait pas. Le client a son ticket en main : le numéro ENTIER, tel qu'imprimé, le donne, avec
// ses retours déjà faits. Rien d'autre ne se cherche ici (ni un article, ni un montant) : les tickets d'un collègue ne se
// parcourent pas. Le rendre demande toujours le code d'un responsable présent (retour.ts).

import type { Route } from '../app.ts';
import { Refus } from '../erreurs.ts';
import { caissesActives } from './caisses.ts';
import { factureDuTicket } from './facture-liee.ts';
import './textes.ts';

type Ligne = { cle: string; rang: number | null; revision: string; contenu: Record<string, unknown> };

export function routeRetrouver(): Route<never> {
  const route: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/ticket', geste: 'caisse.ticket.rendre',
    traiter: async ({ params, query }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const numero = (query.numero ?? '').trim().toUpperCase().slice(0, 60);
      const t = numero ? (await tx.query(`select d.cle, d.rang, d.revision, d.contenu, k.nom caisse, u.nom qui from ventes.piece p join caisse.ticket c on c.piece = p.id
          join caisse.session s on s.id = c.session join caisse.caisse k on k.id = s.caisse
          join socle.dossier_v10 d on d.entreprise = p.entreprise and d.collection = 'documents' and d.cle = p.ref_v10 left join socle.utilisateur u on u.id = d.cree_par
         where p.entreprise = $1 and (upper(p.numero_texte) = $2 or upper(c.numero_poste) = $2) order by p.numero_texte = $2 desc limit 1`, [ent, numero])).rows[0] as (Ligne & { caisse: string; qui: string | null }) | undefined : undefined;
      if (!t) throw new Refus('caisse.ticket_introuvable', { valeurs: { numero } });
      const avoirs = (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and contenu->>'type' = 'avoir' and contenu->>'creditOf' = $2`, [ent, t.cle])).rows as Ligne[];
      const piece = (l: Ligne) => ({ cle: l.cle, rang: l.rang, revision: Number(l.revision), contenu: l.contenu });
      // (1.390.392) Sa facture, s'il en a une : elle se relit et se réimprime, un ticket n'en a pas deux.
      const facture = await factureDuTicket(tx, ent, t.cle);
      return { corps: { ticket: piece(t), avoirs: avoirs.map(piece), ...(facture ? { facture: piece(facture) } : {}), qui: t.qui ?? '', caisse: (await caissesActives(tx, ent)).length > 1 ? t.caisse : '' } };
    },
  };
  return route as unknown as Route<never>;
}
