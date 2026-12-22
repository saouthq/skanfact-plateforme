-- (1.390.371) La vente sur le compte du client, à la caisse (docs/caisse.md, « Sur le compte du client »). Le ticket garde ce
-- qui n'a pas été payé au comptoir (le Z le dit à côté des paiements) ; ce que le client règle plus tard à la caisse se trace
-- comme un geste de la session, avec son moyen de paiement ; un retour sur un ticket encore dû diminue la dette sans rien
-- rendre (un montant nul).
alter table caisse.ticket add column sur_compte bigint not null default 0 check (sur_compte >= 0);
alter table caisse.retour drop constraint retour_montant_check;
alter table caisse.retour add constraint retour_montant_check check (montant >= 0);
alter table caisse.tiroir drop constraint tiroir_nature_check;
alter table caisse.tiroir add constraint tiroir_nature_check check (nature in ('ouverture', 'depense', 'banque', 'retrait', 'monnaie', 'apport', 'reglement'));
alter table caisse.tiroir add column mode text check (mode is null or (mode in ('especes', 'carte', 'cheque') and nature = 'reglement'));
