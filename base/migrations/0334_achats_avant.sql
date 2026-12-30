-- 0334 — Ce qu'une entreprise devait à ses fournisseurs avant SkanFact (1.390.498 ; docs/avant-skanfact.md).
--
-- Une facture d'avant se paie comme un achat : son règlement solde le fournisseur, et la retenue qu'on y garde se déclare le mois où l'on paie. Mais sa charge et sa
-- TVA sont dans les comptes d'avant. `avant` la tient hors du journal des achats et de leur liste : seuls ses règlements s'écrivent.
alter table achats.piece add column avant boolean not null default false;
comment on column achats.piece.avant is 'Une facture d''avant SkanFact (partie `achatsAvant` du dossier) : la facture est dans le solde repris à l''ouverture, seuls ses règlements s''écrivent.';
