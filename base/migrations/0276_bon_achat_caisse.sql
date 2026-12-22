-- (1.390.375) Le bon d'achat de la caisse (docs/caisse.md, « Le bon d'achat »). Un retour dont l'argent n'est pas rendu : le
-- client repart avec un bon de cette somme, et paie avec un autre jour, en une ou plusieurs fois. L'avoir et son ticket restent
-- dans les ventes ; cette table garde ce qu'ils ne disent pas : le code imprimé sur le bon, et ce qu'il en reste. Un bon ne
-- s'efface pas, son montant ne change pas : seul son reste descend.
create table caisse.bon (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise(id),
  session uuid not null references caisse.session(id),
  -- Huit chiffres, le dernier vérifie les autres (EAN-8, préfixe 2 : usage interne au magasin) : la douchette le lit.
  code text not null check (code ~ '^2[0-9]{7}$'),
  avoir uuid not null unique references ventes.piece(id),
  ticket uuid not null references ventes.piece(id),
  montant bigint not null check (montant > 0),
  reste bigint not null check (reste >= 0 and reste <= montant),
  cree_par uuid not null references socle.utilisateur(id),
  cree_le timestamptz not null default now(),
  unique (entreprise, code)
);
create index bon_session on caisse.bon (session);
create table caisse.bon_usage (
  bon uuid not null references caisse.bon(id),
  entreprise uuid not null references socle.entreprise(id),
  ticket uuid not null references ventes.piece(id),
  montant bigint not null check (montant > 0),
  cree_par uuid not null references socle.utilisateur(id),
  cree_le timestamptz not null default now(),
  primary key (bon, ticket)
);
alter table caisse.bon enable row level security;
alter table caisse.bon force row level security;
create policy visible on caisse.bon using (entreprise in (select socle.mes_entreprises()));
grant select, insert, update (reste) on caisse.bon to skanfact_app;
alter table caisse.bon_usage enable row level security;
alter table caisse.bon_usage force row level security;
create policy visible on caisse.bon_usage using (entreprise in (select socle.mes_entreprises()));
grant select, insert on caisse.bon_usage to skanfact_app;
