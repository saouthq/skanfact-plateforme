-- (1.390.397, essai S40) Un fond de caisse mal tapé (docs/caisse.md, « Un fond mal tapé se corrige ») : 1 210 pour 1 120, et le Z du
-- soir annonçait 90 dinars manquants, sortis au 658. Tant que la caisse est ouverte, son fond se corrige ; chaque correction reste
-- écrite, avec ce qu'il disait avant, ce qu'il dit après, qui l'a fait, et avec l'accord de qui. Une session fermée ne change toujours pas.
create table caisse.fond_corrige (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise(id),
  session uuid not null references caisse.session(id),
  avant bigint not null check (avant >= 0),
  apres bigint not null check (apres >= 0 and apres <> avant),
  fait_par uuid not null references socle.utilisateur(id),
  approuve_par uuid references socle.utilisateur(id),
  cree_le timestamptz not null default now() + socle.decalage_jours() * interval '1 day',
  xid xid8 not null default pg_current_xact_id()
);
create index fond_corrige_session on caisse.fond_corrige (session, cree_le);
alter table caisse.fond_corrige enable row level security;
alter table caisse.fond_corrige force row level security;
create policy visible on caisse.fond_corrige using (entreprise in (select socle.mes_entreprises()));
grant select, insert on caisse.fond_corrige to skanfact_app;
-- Ce que SkanFact gardait pour ce tiroir quand il s'est ouvert, écrit une fois. L'écart avec le fond vit dans un mouvement de la
-- Trésorerie, que l'on peut y supprimer : la fermeture sait par cette colonne qu'il y en avait un.
alter table caisse.session add column garde bigint;

-- Le fond ne change que par une correction écrite juste avant, dans la même transaction, qui dit exactement ce changement.
create or replace function caisse.session_figee() returns trigger
language plpgsql as $$
begin
  if old.fermee_le is not null then
    raise exception 'Une session de caisse fermée ne change plus.' using errcode = '42501';
  end if;
  if (new.entreprise, new.caisse, new.appareil, new.appareil_nom, new.ouverte_par, new.ouverte_le)
     is distinct from (old.entreprise, old.caisse, old.appareil, old.appareil_nom, old.ouverte_par, old.ouverte_le) then
    raise exception 'Une session de caisse fermée ne change plus.' using errcode = '42501';
  end if;
  if old.garde is not null and new.garde is distinct from old.garde then
    raise exception 'Une session de caisse fermée ne change plus.' using errcode = '42501';
  end if;
  if new.fond is distinct from old.fond and not exists (
    select 1 from caisse.fond_corrige f where f.session = old.id and f.avant = old.fond and f.apres = new.fond and f.xid = pg_current_xact_id()) then
    raise exception 'Une session de caisse fermée ne change plus.' using errcode = '42501';
  end if;
  return new;
end $$;
