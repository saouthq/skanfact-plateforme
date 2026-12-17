-- (1.390.336, essai comptable T17 ; À VÉRIFIER) Le seuil de la retenue à la source d'un achat, comme celui d'une vente :
-- gardé sur la pièce, en millimes (la règle `retenue.seuil` à sa date, quand l'écran l'y a posé à sa création). Sous lui
-- (TTC hors frais, en dinars), l'achat ne porte pas de retenue. Une pièce d'avant n'en a pas : rien ne change pour elle.
alter table achats.piece add column seuil_retenue bigint check (seuil_retenue is null or seuil_retenue >= 0);
comment on column achats.piece.seuil_retenue is 'Le seuil de retenue à la source gardé sur la pièce, en millimes : sous lui, pas de retenue.';
