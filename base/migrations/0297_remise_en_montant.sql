-- 0297 — La remise en montant d'un « Total voulu » (1.390.397, M58 ; docs/facture-details.md).
--
-- « Fais-moi 6 000 tout rond » : passé 1 000 DT, un pour cent à quatre décimales saute des millimes et manque le total. La pièce
-- garde donc le montant de sa remise et la base sur laquelle il a été donné, dans la plus petite unité de sa devise. Sur cette
-- base, la remise vaut ce montant ; sur une autre (un avoir partiel), sa part. Les deux vont ensemble, ou il n'y en a pas : une
-- pièce d'avant n'en a pas, son calcul et son empreinte ne changent pas.
alter table ventes.piece
  add column remise_montant bigint,
  add column remise_sur bigint,
  add constraint remise_montant_et_sa_base check ((remise_montant is null) = (remise_sur is null)
    and (remise_montant is null or (remise_montant > 0 and remise_sur >= remise_montant and taux_remise = 0)));
