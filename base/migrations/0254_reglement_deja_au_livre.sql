-- Un règlement déjà au livre de son cabinet (1.390.232, 12/12/2026 ; essai A du 06/07/2028). Le cabinet rapproche le
-- virement d'un client de la facture qu'il paie : son écriture de banque (une saisie) crédite le client, lettre la
-- facture. Chez la gérante, la facture restait « en retard » ; elle notait le paiement, et le serveur en écrivait un
-- SECOND encaissement au brouillard du cabinet : le même argent compté deux fois. Un règlement marqué « déjà au livre »
-- solde la facture chez elle sans écrire d'encaissement : celui du cabinet est le seul. Le serveur ne le croit pas sur
-- parole : la marque n'est acceptée qu'à hauteur de ce que les écritures validées du cabinet portent pour cette facture
-- (serveur/ventes/au-livre.ts). Les deux tables de règlements gardent les mêmes colonnes (serveur/reglements.ts).

alter table ventes.reglement add column deja_au_livre boolean not null default false;
alter table achats.reglement add column deja_au_livre boolean not null default false;
