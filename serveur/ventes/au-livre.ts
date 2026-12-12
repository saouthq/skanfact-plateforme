// Les factures que le cabinet a déjà réglées AU LIVRE (1.390.232 ; essai A du 06/07/2028, migration 0254). Quand le
// cabinet rapproche un virement d'un client d'une facture ouverte, son écriture de banque (une saisie, validée) crédite
// le compte du client d'une ligne « <client> · lettre <numéro> » (compta.js, `ecritureDeReglement`), du montant de cette
// facture. Chez la gérante, la facture restait due ; le paiement qu'elle notait écrivait un second encaissement. Ce
// qu'on lit ici le dit à son écran (« déjà au livre de ton cabinet »), et borne la marque `dejaAuLivre` d'un règlement :
// jamais plus que ce que les écritures du cabinet portent pour la facture.

import { Refus } from '../erreurs.ts';
import type { ReglementSaisi } from '../reglements.ts';
import type { Transaction } from '../base.ts';

export type RegleeAuLivre = { montant: bigint; le: string; journal: string };

// Par numéro de facture : ce que les écritures VALIDÉES du cabinet créditent au client pour elle (net des débits), le
// jour de la dernière, son journal. Un brouillard peut encore changer : il ne compte pas.
export async function regleesAuLivre(tx: Transaction, entreprise: string, numeros?: string[]): Promise<Map<string, RegleeAuLivre>> {
  const r = await tx.query(`
    select x.numero, sum(x.credit - x.debit)::text montant, max(x.date_ecriture)::text le,
           (array_agg(x.journal order by x.date_ecriture desc))[1] journal
      from (select substring(l.libelle from '(?:^|· )lettre (\\S+)$') numero, l.credit, l.debit, e.date_ecriture, e.journal
              from compta.ecriture e join compta.ligne l on l.ecriture = e.id
             where e.entreprise = $1 and e.origine_type = 'saisie' and e.statut = 'validee' and l.compte like '411%') x
     where x.numero is not null and ($2::text[] is null or x.numero = any ($2::text[]))
     group by x.numero
    having sum(x.credit - x.debit) > 0`, [entreprise, numeros ?? null]);
  return new Map((r.rows as { numero: string; montant: string; le: string; journal: string }[])
    .map((x) => [x.numero, { montant: BigInt(x.montant), le: x.le, journal: x.journal }]));
}

// Les règlements marqués « déjà au livre » d'une facture : en dinars (le livre est en dinars), positifs, et ensemble au
// plus ce que le cabinet a écrit pour elle. Sinon, rien n'est enregistré : la marque retirerait un encaissement que
// personne n'a écrit.
export async function verifierDejaAuLivre(tx: Transaction, entreprise: string, numero: string, devise: string, voulus: ReglementSaisi[]): Promise<void> {
  const marques = voulus.filter((r) => r.dejaAuLivre);
  if (!marques.length) return;
  if (devise !== 'TND' || marques.some((r) => r.montant <= 0n)) throw new Refus('v10.reglement_pas_au_livre', { valeurs: { numero } });
  const auLivre = (await regleesAuLivre(tx, entreprise, [numero])).get(numero)?.montant ?? 0n;
  if (marques.reduce((s, r) => s + r.montant, 0n) > auLivre) throw new Refus('v10.reglement_pas_au_livre', { valeurs: { numero } });
}
