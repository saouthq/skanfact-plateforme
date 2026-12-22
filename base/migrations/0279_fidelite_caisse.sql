-- (1.390.378 ; docs/caisse.md, « La fidélité » ; règle décidée par Skander, 22/12/2026) Les points d'un client à la caisse :
-- un par dinar dépensé, et cent points valent 5 DT sur une vente suivante ; le commerçant change ces chiffres ou éteint le
-- programme, éteint au départ. Un registre : chaque ligne est un fait (gagnés sur un ticket, dépensés sur un ticket ; au
-- retour d'un article, les gagnés sont repris et les dépensés sont rendus), jamais modifié ; le solde est leur somme. Changer la règle ne réécrit pas les points déjà gagnés.
create table caisse.fidelite (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise(id),
  client text not null check (length(client) between 1 and 200),
  -- Le ticket (ou l'avoir d'un retour) qui a fait bouger les points.
  piece uuid not null references ventes.piece(id),
  nature text not null check (nature in ('gain', 'depense', 'retour', 'rendu')),
  points int not null check (points <> 0 and (nature in ('gain', 'rendu')) = (points > 0)),
  cree_par uuid not null references socle.utilisateur(id),
  cree_le timestamptz not null default now(),
  unique (piece, nature)
);
create index fidelite_client on caisse.fidelite (entreprise, client);
alter table caisse.fidelite enable row level security;
alter table caisse.fidelite force row level security;
create policy visible on caisse.fidelite using (entreprise in (select socle.mes_entreprises()));
grant select, insert on caisse.fidelite to skanfact_app;
