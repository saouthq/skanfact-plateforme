-- (1.390.319, essai A du 12/01/2029) Les déclarations sociales que l'entreprise note elle-même (« Marquer déposée » sur la
-- CNSS d'un trimestre, ou la déclaration payée depuis sa Paie : `socialFilings` de son dossier), lues par son cabinet. Les
-- Échéances du cabinet disaient « CNSS du 4ᵉ trimestre — 3 sur 3 à faire » d'un dossier dont la gérante avait déclaré et payé
-- le trimestre le 05/01 : elles ne savaient que l'accusé rangé au classeur. Le cabinet LIT, jamais n'écrit ; sous un mandat
-- qui comprend la comptabilité (il lit déjà l'écriture de la déclaration payée dans les livres) ou la paie.
create policy declarations_sociales_au_cabinet on socle.dossier_v10 for select using (
  collection = 'socialFilings'
  and (entreprise in (select compta.mes_entreprises()) or entreprise in (select socle.mes_entreprises_au_perimetre('paie'))));
