-- (1.390.369) Le tiroir de la caisse : ce qui y entre et en sort au comptoir, et ses ouvertures sans vente (docs/caisse.md,
-- « Le tiroir »). L'argent, lui, s'écrit dans le dossier (un mouvement de la Trésorerie) et dans `caisse.sortie` (0209), que
-- le Z compte déjà ; cette table garde ce que ni l'un ni l'autre ne disent : qui l'a fait, avec l'accord de qui, à quelle
-- heure, et une ouverture sans vente, qui n'est aucun argent. Une ligne écrite ne change plus et ne s'efface pas.
create table caisse.tiroir (
  id uuid primary key,
  entreprise uuid not null references socle.entreprise(id),
  session uuid not null references caisse.session(id),
  nature text not null check (nature in ('ouverture', 'depense', 'banque', 'retrait', 'monnaie', 'apport')),
  montant bigint check ((nature = 'ouverture') = (montant is null) and (montant is null or montant > 0)),
  motif text not null default '' check (length(motif) <= 200),
  fait_par uuid not null references socle.utilisateur(id),
  approuve_par uuid references socle.utilisateur(id),
  cree_le timestamptz not null default now()
);
create index tiroir_session on caisse.tiroir (session, cree_le);
alter table caisse.tiroir enable row level security;
alter table caisse.tiroir force row level security;
create policy visible on caisse.tiroir using (entreprise in (select socle.mes_entreprises()));
grant select, insert on caisse.tiroir to skanfact_app;
