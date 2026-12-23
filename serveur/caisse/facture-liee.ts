// La facture d'un ticket, retrouvée depuis son ticket (1.390.392 ; facturer.ts). À part : le dossier la lit aussi, pour l'avoir.

import type { Transaction } from '../base.ts';
import type { Json } from '../v10/lecture.ts';

export type LigneDuDossier = { cle: string; rang: number | null; revision: string; contenu: Json };

export async function factureDuTicket(tx: Transaction, ent: string, ticket: string): Promise<LigneDuDossier | undefined> {
  return (await tx.query(`select cle, rang, revision, contenu from socle.dossier_v10 where entreprise = $1 and collection = 'facturesDeTickets' and contenu->'duTicket'->>'id' = $2`, [ent, ticket])).rows[0] as LigneDuDossier | undefined;
}

// Un avoir se fait sur ce ticket (un retour à la caisse, ou au bureau) : il cite sa facture, et part avec son fichier si elle est partie
// avec le sien. Le ticket se verrouille d'abord : une facture demandée au même instant attend l'avoir, ou l'avoir la voit.
export async function factureACiter(tx: Transaction, ent: string, ticket: string): Promise<{ facture: Json; fichier: boolean } | null> {
  const l = (await tx.query(`select contenu->>'ticket' ticket from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle = $2 for update`, [ent, ticket])).rows[0] as { ticket: string | null } | undefined;
  const f = l?.ticket === 'true' ? await factureDuTicket(tx, ent, ticket) : undefined;
  if (!f) return null;
  const fichier = (await tx.query(`select 1 from ventes.efacture e join ventes.piece p on p.id = e.piece where p.entreprise = $1 and p.ref_v10 = $2`, [ent, f.cle])).rowCount;
  return { facture: f.contenu, fichier: Boolean(fichier) };
}
