-- 0343 — Ce qu'une personne a le droit de voir se calcule une fois, et garde son plan (docs/mise-en-ligne.md B12).
--
-- Chaque requête de l'application demande d'abord à la base quelles entreprises la personne voit. Mesuré le 02/01/2027, sur des données inventées :
--   - ce calcul faisait presque tout le temps d'une lecture simple (0,85 ms sur 0,95) : écrit en SQL, et appelant d'autres fonctions écrites en SQL, il refaisait ses plans
--     à chaque appel. En plpgsql, le plan se garde : 0,35 ms deviennent 0,04 ;
--   - au Cabinet, il se refaisait client par client : vingt-cinq millièmes de seconde par requête de comptabilité pour un cabinet de trois cents clients. Il se fait désormais
--     pour tous à la fois (`socle.mes_droits`) ;
--   - et pour une personne d'un cabinet ou d'un groupe, la liste de TOUTES les entreprises se relisait à chaque requête : deux index l'évitent.
-- Les règles ne changent pas : tests/socle/droits-calcules-une-fois.test.ts compare ces fonctions à leur ancien texte, sur des centaines de personnes et de mandats tirés au
-- hasard. Une seule chose bouge : un mandat commence et finit à minuit de Tunis (`socle.aujourdhui`, comme les rôles depuis 0281), plus à une heure du matin.

create index entreprise_organisation on socle.entreprise (organisation);
create index membre_organisation on socle.membre (organisation) where organisation is not null;
-- Ses appartenances, entreprises et organisations ensemble. Les deux index qui existaient sont partiels : une question posée autrement (« n'est pas membre de ») ne
-- pouvait pas s'en servir, et relisait tous les membres de la plateforme.
create index membre_utilisateur on socle.membre (utilisateur);

-- ── 1. Les entreprises qu'on voit ──────────────────────────────────────────────────────────────────
create or replace function socle.mes_organisations() returns setof uuid
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return query
  select m.organisation from socle.membre m
   where m.utilisateur = socle.moi() and m.actif and m.organisation is not null;
end $$;

create or replace function socle.mes_entreprises() returns setof uuid
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
declare v_moi uuid := socle.moi(); v_jour date := socle.aujourdhui();
begin
  return query
  select m.entreprise from socle.membre m
   where m.utilisateur = v_moi and m.actif and m.entreprise is not null
  union
  select e.id from socle.membre m join socle.organisation o on o.id = m.organisation and o.type <> 'cabinet' join socle.entreprise e on e.organisation = o.id
   where m.utilisateur = v_moi and m.actif
  union
  select d.entreprise from socle.membre m join socle.mandat d on d.cabinet = m.organisation
   where m.utilisateur = v_moi and m.actif
     and d.statut = 'actif'
     and d.debut <= v_jour and (d.fin is null or d.fin >= v_jour)
     and ('supervision' = any(m.roles)
          or exists (select 1 from socle.mandat_affectation a where a.mandat = d.id and a.membre = m.id))
  union
  select k.entreprise from socle.cle_api k
   where k.id = socle.ma_cle() and k.revoquee_le is null and k.expire_le > now()
  union
  -- (La question ne se pose qu'à une intervention : pour toute autre requête, cette branche ne coûte rien.)
  select plateforme.entreprise_de_l_intervention() where socle.mon_intervention() is not null and plateforme.entreprise_de_l_intervention() is not null;
end $$;

-- Le périmètre du mandat par lequel on voit une entreprise ; rien quand on en est membre, ou quand aucun mandat n'y mène.
create or replace function socle.perimetre_cabinet(p_entreprise uuid) returns text[]
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
declare v_moi uuid := socle.moi(); v_jour date := socle.aujourdhui();
begin
  return (select case
    when exists (select 1 from socle.membre m where m.utilisateur = v_moi and m.actif and m.entreprise = p_entreprise) then null
    else (select d.perimetre from socle.mandat d
            join socle.membre m on m.organisation = d.cabinet and m.utilisateur = v_moi and m.actif
           where d.entreprise = p_entreprise and d.statut = 'actif'
             and d.debut <= v_jour and (d.fin is null or d.fin >= v_jour)
           limit 1)
  end);
end $$;

-- Celles qu'on voit en entier : sans mandat. Un cabinet n'a donc pas à parcourir ses clients pour répondre : ceux qu'il ne voit que par un mandat n'y sont jamais.
create or replace function socle.mes_entreprises_entieres() returns setof uuid
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
declare v_moi uuid := socle.moi(); v_jour date := socle.aujourdhui();
begin
  return query
  select m.entreprise from socle.membre m
   where m.utilisateur = v_moi and m.actif and m.entreprise is not null
  union
  select x.e from (
      select e.id e from socle.membre m join socle.organisation o on o.id = m.organisation and o.type <> 'cabinet' join socle.entreprise e on e.organisation = o.id
       where m.utilisateur = v_moi and m.actif
      union all
      select k.entreprise from socle.cle_api k where k.id = socle.ma_cle() and k.revoquee_le is null and k.expire_le > now()
      union all
      select plateforme.entreprise_de_l_intervention() where socle.mon_intervention() is not null and plateforme.entreprise_de_l_intervention() is not null) x
   where not exists (select 1 from socle.mandat d join socle.membre m on m.organisation = d.cabinet and m.utilisateur = v_moi and m.actif
                      where d.entreprise = x.e and d.statut = 'actif' and d.debut <= v_jour and (d.fin is null or d.fin >= v_jour));
end $$;

-- Celles qu'on voit par un mandat qui comprend ce travail.
create or replace function socle.mes_entreprises_au_perimetre(p_case text) returns setof uuid
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
declare v_moi uuid := socle.moi(); v_jour date := socle.aujourdhui();
begin
  return query
  select d.entreprise from socle.membre m join socle.mandat d on d.cabinet = m.organisation
   where m.utilisateur = v_moi and m.actif
     and d.statut = 'actif' and d.debut <= v_jour and (d.fin is null or d.fin >= v_jour)
     and p_case = any(d.perimetre)
     and not exists (select 1 from socle.membre x where x.utilisateur = v_moi and x.actif and x.entreprise = d.entreprise)
     and d.entreprise in (select socle.mes_entreprises());
end $$;

create or replace function socle.mes_dossiers_tenus_au_perimetre(p_case text) returns setof uuid
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return query
  select e from socle.mes_entreprises_au_perimetre(p_case) e
   where exists (select 1 from socle.entreprise x where x.id = e and x.tenue_par in (select socle.mes_organisations()));
end $$;

-- ── 2. Les rôles ───────────────────────────────────────────────────────────────────────────────────
create or replace function socle.mes_roles(p_entreprise uuid) returns text[]
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
declare v_moi uuid := socle.moi(); v_jour date := socle.aujourdhui();
begin
  return (select coalesce(array_agg(distinct r) filter (where r is not null), '{}') from (
    select unnest(m.roles) r from socle.membre m
     where m.utilisateur = v_moi and m.actif and m.entreprise = p_entreprise
    union all
    select unnest(m.roles) from socle.membre m join socle.entreprise e on e.organisation = m.organisation
     where m.utilisateur = v_moi and m.actif and e.id = p_entreprise
       and exists (select 1 from socle.organisation o where o.id = e.organisation and o.type <> 'cabinet')
    union all
    select case when a.role = 'paie' and not ('paie' = any(d.perimetre)) then null
                else coalesce(a.role, case when 'supervision' = any(m.roles) then 'supervision' end) end
      from socle.mandat d
      join socle.membre m on m.organisation = d.cabinet and m.utilisateur = v_moi and m.actif
      left join socle.mandat_affectation a on a.mandat = d.id and a.membre = m.id
     where d.entreprise = p_entreprise and d.statut = 'actif'
       and d.debut <= v_jour and (d.fin is null or d.fin >= v_jour)
    union all
    select 'paie'
      from socle.mandat d
      join socle.membre m on m.organisation = d.cabinet and m.utilisateur = v_moi and m.actif and m.paie
      join socle.mandat_affectation a on a.mandat = d.id and a.membre = m.id
     where d.entreprise = p_entreprise and d.statut = 'actif' and 'paie' = any(d.perimetre)
       and d.debut <= v_jour and (d.fin is null or d.fin >= v_jour)
    union all
    select 'administrateur' where socle.mon_intervention() is not null and plateforme.entreprise_de_l_intervention() = p_entreprise
  ) t);
end $$;

-- Tout ce qu'on voit, avec ses rôles et le périmètre de son cabinet : ce que `mes_roles` et `perimetre_cabinet` disent d'une entreprise, dit de toutes à la fois.
create function socle.mes_droits() returns table (entreprise uuid, roles text[], perimetre text[])
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
#variable_conflict use_column
declare v_moi uuid := socle.moi(); v_jour date := socle.aujourdhui();
begin
  return query
  with mandats as materialized (
    select d.entreprise, d.perimetre, 'supervision' = any(m.roles) supervise, m.paie, a.role, a.mandat is not null confie
      from socle.membre m join socle.mandat d on d.cabinet = m.organisation
      left join socle.mandat_affectation a on a.mandat = d.id and a.membre = m.id
     where m.utilisateur = v_moi and m.actif
       and d.statut = 'actif' and d.debut <= v_jour and (d.fin is null or d.fin >= v_jour)),
  tenus as (
    select m.entreprise, unnest(m.roles) r from socle.membre m where m.utilisateur = v_moi and m.actif and m.entreprise is not null
    union all
    select e.id, unnest(m.roles) from socle.membre m join socle.organisation o on o.id = m.organisation and o.type <> 'cabinet' join socle.entreprise e on e.organisation = o.id
     where m.utilisateur = v_moi and m.actif
    union all
    select x.entreprise, case when x.role = 'paie' and not ('paie' = any(x.perimetre)) then null
                              else coalesce(x.role, case when x.supervise then 'supervision' end) end from mandats x
    union all
    select x.entreprise, 'paie' from mandats x where x.paie and x.confie and 'paie' = any(x.perimetre)
    union all
    select plateforme.entreprise_de_l_intervention(), 'administrateur' where socle.mon_intervention() is not null),
  parents as (select t.entreprise, array_agg(distinct t.r) filter (where t.r is not null) roles from tenus t group by t.entreprise)
  select v.e, coalesce(p.roles, '{}'),
         case when not exists (select 1 from socle.membre m where m.utilisateur = v_moi and m.actif and m.entreprise = v.e) then d.perimetre end
    from socle.mes_entreprises() v(e)
    left join parents p on p.entreprise = v.e
    left join mandats d on d.entreprise = v.e;
end $$;
revoke execute on function socle.mes_droits() from public;

-- ── 3. La comptabilité, la paie ────────────────────────────────────────────────────────────────────
create or replace function compta.mes_entreprises() returns setof uuid
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return query
  select d.entreprise from socle.mes_droits() d
   where (d.roles && array['proprietaire', 'administrateur', 'comptabilite_interne', 'lecture']::text[]
          and d.perimetre is null)
      or (d.roles && array['supervision', 'revision', 'saisie']::text[]
          and 'comptabilite' = any(coalesce(d.perimetre, '{}')))
      or exists (select 1 from socle.cle_api k where k.id = socle.ma_cle() and k.entreprise = d.entreprise
                   and exists (select 1 from unnest(k.gestes) g where g like 'compta.%'));
end $$;

create or replace function paie.mes_entreprises() returns setof uuid
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return query
  select d.entreprise from socle.mes_droits() d
   where (d.roles && array['proprietaire', 'administrateur', 'paie']::text[] and d.perimetre is null)
      or (d.roles && array['supervision', 'paie']::text[] and 'paie' = any(coalesce(d.perimetre, '{}')))
      or exists (select 1 from socle.cle_api k where k.id = socle.ma_cle() and k.entreprise = d.entreprise
                   and exists (select 1 from unnest(k.gestes) g where g like 'paie.%'));
end $$;

create or replace function compta.peut_declarer(p_entreprise uuid) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return (select p_entreprise in (select compta.mes_entreprises()) and case
    -- Par son cabinet : le mandat comprend les déclarations, et le rôle sur ce dossier le permet.
    when socle.perimetre_cabinet(p_entreprise) is not null then
      'declarations' = any(socle.perimetre_cabinet(p_entreprise)) and socle.mes_roles(p_entreprise) && array['supervision', 'revision']::text[]
    when socle.ma_cle() is not null then
      exists (select 1 from socle.cle_api k where k.id = socle.ma_cle() and k.entreprise = p_entreprise and 'compta.declarations.preparer' = any (k.gestes))
    else socle.mes_roles(p_entreprise) && array['proprietaire', 'administrateur', 'comptabilite_interne']::text[]
  end);
end $$;

create or replace function socle.suis_associe(p_cabinet uuid) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return exists (select 1 from socle.membre m join socle.organisation o on o.id = m.organisation
                  where m.organisation = p_cabinet and o.type = 'cabinet' and m.utilisateur = socle.moi()
                    and m.actif and 'supervision' = any(m.roles));
end $$;

-- ── 4. Les personnes dont on lit le nom, les conversations ─────────────────────────────────────────
-- Chaque branche par son index : la liste de tous les membres de toutes les entreprises ne se relit pas.
create or replace function socle.mes_collegues() returns setof uuid
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
declare v_entreprises uuid[] := array(select socle.mes_entreprises()); v_organisations uuid[] := array(select socle.mes_organisations());
begin
  return query
  select socle.moi()
  union
  select m.utilisateur from socle.membre m where m.entreprise = any (v_entreprises)
  union
  select m.utilisateur from socle.membre m where m.organisation = any (v_organisations)
  union
  select a.demandeur from plateforme.acces_support a
   where a.modifier_accorde and a.entreprise = any (v_entreprises);
end $$;

create or replace function messagerie.cote_entreprise(p_entreprise uuid) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return socle.ma_cle() is null and socle.mes_roles(p_entreprise) && array['proprietaire', 'administrateur', 'comptabilite_interne']::text[];
end $$;

-- Les fils de SES entreprises, puis ceux des dossiers de son cabinet : ceux des autres ne se parcourent plus pour dire non à chacun.
create or replace function messagerie.mes_fils() returns table (entreprise uuid, cabinet uuid)
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
#variable_conflict use_column
declare v_moi uuid := socle.moi(); v_jour date := socle.aujourdhui();
begin
  return query
  select f.entreprise, f.cabinet from socle.mes_droits() e join messagerie.fil f on f.entreprise = e.entreprise
   where socle.ma_cle() is null and e.roles && array['proprietaire', 'administrateur', 'comptabilite_interne']::text[]
  union
  select d.entreprise, d.cabinet from socle.mandat d
    join socle.membre m on m.organisation = d.cabinet and m.utilisateur = v_moi and m.actif
   where d.statut = 'actif' and d.debut <= v_jour and (d.fin is null or d.fin >= v_jour)
     and ('supervision' = any(m.roles) or exists (select 1 from socle.mandat_affectation a where a.mandat = d.id and a.membre = m.id))
     and socle.ma_cle() is null;
end $$;

-- ── 5. L'intervention du support, avec l'accord du client ──────────────────────────────────────────
create or replace function plateforme.intervention_ouverte(a plateforme.acces_support, p_utilisateur uuid, p_maintenant timestamptz) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  return a.demandeur = p_utilisateur and coalesce(a.modifier_accorde, false) and plateforme.acces_support_etat(a, p_maintenant) = 'actif'
     and exists (select 1 from plateforme.equipe e where e.utilisateur = a.demandeur and e.actif and e.role = 'direction');
end $$;

create or replace function plateforme.entreprise_de_l_intervention() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  if socle.mon_intervention() is null then return null; end if;
  return (select a.entreprise from plateforme.acces_support a
           where a.id = socle.mon_intervention()
             and plateforme.intervention_ouverte(a, socle.moi(), now() + make_interval(days => socle.decalage_jours())));
end $$;

-- ── 6. Ce que chaque demande, ou chaque pièce émise, demande aussi ─────────────────────────────────
create or replace function socle.code_exige_le_de(p_utilisateur uuid) returns timestamptz
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return (select min(socle.premier_vrai_dossier(m.organisation) + interval '7 days')
    from socle.membre m join socle.organisation o on o.id = m.organisation and o.code_exige
   where m.utilisateur = p_utilisateur and m.actif and m.roles && array['supervision', 'revision', 'saisie']::text[]);
end $$;

create or replace function socle.code_manquant() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return coalesce((select u.code_methode is null from socle.utilisateur u where u.id = socle.moi()), false)
     and socle.code_exige_de(socle.moi());
end $$;

create or replace function socle.comptes_du_cabinet(p_entreprise uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, cabinet as $$
begin
  return (select f.contenu -> 'rolesCabinet'
    from socle.mandat d
    join cabinet.fiche f on f.cabinet = d.cabinet and f.entreprise = d.entreprise
   where d.entreprise = p_entreprise and d.statut = 'actif' and 'comptabilite' = any(d.perimetre)
     and d.debut <= socle.aujourdhui() and (d.fin is null or d.fin >= socle.aujourdhui())
     and jsonb_typeof(f.contenu -> 'rolesCabinet') = 'object'
     -- Le cabinet qui arrête le mandat rend d'abord au brouillard le plan de l'entreprise (serveur/cabinet/routes.ts).
     and coalesce(current_setting('app.sans_comptes_cabinet', true), '') <> '1'
   limit 1);
end $$;

create or replace function ventes.est_une_cession(p_entreprise uuid, p_piece uuid) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return exists (
    select 1 from ventes.piece p join socle.dossier_v10 d on d.entreprise = p.entreprise and d.collection = 'documents' and d.cle = p.ref_v10
     where p.entreprise = p_entreprise and p.id = p_piece and coalesce(d.contenu->>'assetId', '') <> ''
       and p_entreprise in (select socle.mes_entreprises()));
end $$;

create or replace function ventes.periode_de_contrat(p_entreprise uuid, p_piece uuid) returns date
language plpgsql stable security definer set search_path = pg_catalog, socle as $$
begin
  return (select case when d.contenu->>'periode' ~ '^\d{4}-\d{2}-\d{2}$' then (d.contenu->>'periode')::date end
    from ventes.piece p join socle.dossier_v10 d on d.entreprise = p.entreprise and d.collection = 'documents' and d.cle = p.ref_v10
   where p.entreprise = p_entreprise and p.id = p_piece and coalesce(d.contenu->>'recurringId', '') <> ''
     and p_entreprise in (select socle.mes_entreprises()));
end $$;
