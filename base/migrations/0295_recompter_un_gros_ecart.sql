-- (1.390.396, revue UE2, accord de Skander du 23/12/2026) Un gros écart se recompte avant de fermer (docs/caisse.md, « Un gros écart
-- se recompte »). La fermeture répond une fois « à recompter », sans montant ni sens, et le compte d'avant se garde : qui, quand,
-- combien. Un responsable le lit sur le Z. Un par session, écrit une fois.
create table caisse.recompte (
  session uuid primary key references caisse.session(id),
  entreprise uuid not null references socle.entreprise(id),
  compte bigint not null check (compte >= 0),
  compte_par uuid not null references socle.utilisateur(id),
  compte_le timestamptz not null default now() + socle.decalage_jours() * interval '1 day'
);
alter table caisse.recompte enable row level security;
alter table caisse.recompte force row level security;
create policy visible on caisse.recompte using (entreprise in (select socle.mes_entreprises()));
grant select, insert on caisse.recompte to skanfact_app;

-- Le mot de qui a fermé, quand l'écart reste : le Z ne se réécrit pas, il se lit à côté.
create table caisse.motif_ecart (
  session uuid primary key references caisse.session(id),
  entreprise uuid not null references socle.entreprise(id),
  motif text not null check (length(motif) between 1 and 300),
  dit_par uuid not null references socle.utilisateur(id),
  dit_le timestamptz not null default now() + socle.decalage_jours() * interval '1 day'
);
alter table caisse.motif_ecart enable row level security;
alter table caisse.motif_ecart force row level security;
create policy visible on caisse.motif_ecart using (entreprise in (select socle.mes_entreprises()));
grant select, insert on caisse.motif_ecart to skanfact_app;

-- L'écart à partir duquel on recompte (`caisseRecompterDes`, sur la fiche de l'entreprise) se règle comme le plafond de remise de la
-- caisse (0064) : par le propriétaire ou un administrateur. Absent ou vide : la valeur proposée par le moteur.
create or replace function socle.dossier_v10_plafond_caisse() returns trigger
language plpgsql as $$
declare
  avant jsonb;
  apres jsonb;
begin
  if not (new.collection = '_racine' and new.cle = 'company') then return new; end if;
  if socle.moi() is null or socle.mes_roles(new.entreprise) && array['proprietaire', 'administrateur'] then return new; end if;
  apres := new.contenu -> 'remiseCaisseAuDela';
  avant := case when tg_op = 'UPDATE' then old.contenu -> 'remiseCaisseAuDela' else null end;
  -- Absent, vide ou zéro : le plafond de 0 %.
  if coalesce(apres, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb, '0'::jsonb) then apres := null; end if;
  if coalesce(avant, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb, '0'::jsonb) then avant := null; end if;
  if apres is distinct from avant then
    raise exception 'Le plafond de remise de la caisse se règle par le propriétaire ou un administrateur.' using errcode = '42501';
  end if;
  -- Ici, zéro veut dire « jamais » : seuls l'absent et le vide se valent.
  if coalesce(nullif(new.contenu -> 'caisseRecompterDes', '""'::jsonb), 'null'::jsonb)
     is distinct from coalesce(nullif(case when tg_op = 'UPDATE' then old.contenu -> 'caisseRecompterDes' end, '""'::jsonb), 'null'::jsonb) then
    raise exception 'L''écart qui fait recompter la caisse se règle par le propriétaire ou un administrateur.' using errcode = '42501';
  end if;
  return new;
end $$;
