-- (1.390.446) La devise d'une pièce lue au Cabinet : une facture en livres, en francs ou en yuans dit sa monnaie. Elle se gardait vide,
-- et la fiche la proposait en dinars. Le code tel que la lecture le rend, trois lettres.
alter table cabinet.lecture drop constraint lecture_devise_check;
alter table cabinet.lecture add constraint lecture_devise_check check (devise is null or devise ~ '^[A-Z]{3}$');
