-- (1.390.334, essai comptable T18) Une dépense saisie par ce qu'on a payé : le ticket fait foi. 70,000 payés à 19 %
-- donnaient 58,824 hors taxes + 11,177 de TVA = 70,001 sortis de la caisse, car aucun hors taxes ne tombe juste. La
-- ligne garde ce que dit le ticket (dans les plus petites unités de la devise de la pièce) ; la TVA est ce qui en reste,
-- tant que l'écart avec le calcul (hors taxes × taux) est celui d'un arrondi : deux millimes au plus (moteur/achats.ts).
alter table achats.ligne add column ttc_ticket bigint check (ttc_ticket is null or ttc_ticket >= 0);
comment on column achats.ligne.ttc_ticket is 'Le TTC du ticket d''une dépense saisie par ce qu''on a payé : la TVA est ce qui en reste (à un arrondi près).';
