-- Les fonctions d'accès telles qu'elles étaient avant la migration 0343, mot pour mot (rangées dans un schéma à part, `avant`) : tests/socle/droits-calcules-une-fois.test.ts
-- compare les nouvelles à celles-ci, sur des personnes, des cabinets et des mandats tirés au hasard. Rien de l'application ne les lit.
create schema avant;

CREATE OR REPLACE FUNCTION avant.socle_mes_organisations()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select m.organisation from socle.membre m
   where m.utilisateur = socle.moi() and m.actif and m.organisation is not null
$function$;

CREATE OR REPLACE FUNCTION avant.plateforme_intervention_ouverte(a plateforme.acces_support, p_utilisateur uuid, p_maintenant timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle', 'plateforme'
AS $function$
  select a.demandeur = p_utilisateur and coalesce(a.modifier_accorde, false) and plateforme.acces_support_etat(a, p_maintenant) = 'actif'
     and exists (select 1 from plateforme.equipe e where e.utilisateur = a.demandeur and e.actif and e.role = 'direction')
$function$;

CREATE OR REPLACE FUNCTION avant.plateforme_entreprise_de_l_intervention()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle', 'plateforme'
AS $function$
  select a.entreprise from plateforme.acces_support a
   where socle.mon_intervention() is not null and a.id = socle.mon_intervention()
     and avant.plateforme_intervention_ouverte(a, socle.moi(), now() + make_interval(days => socle.decalage_jours()))
$function$;

CREATE OR REPLACE FUNCTION avant.socle_mes_entreprises()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select m.entreprise from socle.membre m
   where m.utilisateur = socle.moi() and m.actif and m.entreprise is not null
  union
  select e.id from socle.entreprise e
   where e.organisation in (select avant.socle_mes_organisations())
     and exists (select 1 from socle.organisation o where o.id = e.organisation and o.type <> 'cabinet')
  union
  select d.entreprise from socle.mandat d
    join socle.membre m on m.organisation = d.cabinet and m.utilisateur = socle.moi() and m.actif
   where d.statut = 'actif'
     and d.debut <= (current_date + socle.decalage_jours()) and (d.fin is null or d.fin >= (current_date + socle.decalage_jours()))
     and ('supervision' = any(m.roles)
          or exists (select 1 from socle.mandat_affectation a where a.mandat = d.id and a.membre = m.id))
  union
  select k.entreprise from socle.cle_api k
   where k.id = socle.ma_cle() and k.revoquee_le is null and k.expire_le > now()
  union
  -- (La question ne se pose qu'à une intervention : pour toute autre requête, cette branche ne coûte rien.)
  select avant.plateforme_entreprise_de_l_intervention() where socle.mon_intervention() is not null and avant.plateforme_entreprise_de_l_intervention() is not null
$function$;

CREATE OR REPLACE FUNCTION avant.socle_perimetre_cabinet(p_entreprise uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select case
    when exists (select 1 from socle.membre m where m.utilisateur = socle.moi() and m.actif and m.entreprise = p_entreprise) then null
    else (select d.perimetre from socle.mandat d
            join socle.membre m on m.organisation = d.cabinet and m.utilisateur = socle.moi() and m.actif
           where d.entreprise = p_entreprise and d.statut = 'actif'
             and d.debut <= (current_date + socle.decalage_jours()) and (d.fin is null or d.fin >= (current_date + socle.decalage_jours()))
           limit 1)
  end
$function$;

CREATE OR REPLACE FUNCTION avant.socle_mes_entreprises_entieres()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select e from avant.socle_mes_entreprises() e where avant.socle_perimetre_cabinet(e) is null
$function$;

CREATE OR REPLACE FUNCTION avant.socle_mes_entreprises_au_perimetre(p_case text)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select e from avant.socle_mes_entreprises() e where p_case = any(avant.socle_perimetre_cabinet(e))
$function$;

CREATE OR REPLACE FUNCTION avant.socle_mes_dossiers_tenus_au_perimetre(p_case text)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select e from avant.socle_mes_entreprises_au_perimetre(p_case) e
   where exists (select 1 from socle.entreprise x where x.id = e and x.tenue_par in (select avant.socle_mes_organisations()))
$function$;

CREATE OR REPLACE FUNCTION avant.socle_mes_roles(p_entreprise uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select coalesce(array_agg(distinct r) filter (where r is not null), '{}') from (
    select unnest(m.roles) r from socle.membre m
     where m.utilisateur = socle.moi() and m.actif and m.entreprise = p_entreprise
    union all
    select unnest(m.roles) from socle.membre m join socle.entreprise e on e.organisation = m.organisation
     where m.utilisateur = socle.moi() and m.actif and e.id = p_entreprise
       and exists (select 1 from socle.organisation o where o.id = e.organisation and o.type <> 'cabinet')
    union all
    select case when a.role = 'paie' and not ('paie' = any(d.perimetre)) then null
                else coalesce(a.role, case when 'supervision' = any(m.roles) then 'supervision' end) end
      from socle.mandat d
      join socle.membre m on m.organisation = d.cabinet and m.utilisateur = socle.moi() and m.actif
      left join socle.mandat_affectation a on a.mandat = d.id and a.membre = m.id
     where d.entreprise = p_entreprise and d.statut = 'actif'
       and d.debut <= socle.aujourdhui() and (d.fin is null or d.fin >= socle.aujourdhui())
    union all
    select 'paie'
      from socle.mandat d
      join socle.membre m on m.organisation = d.cabinet and m.utilisateur = socle.moi() and m.actif and m.paie
      join socle.mandat_affectation a on a.mandat = d.id and a.membre = m.id
     where d.entreprise = p_entreprise and d.statut = 'actif' and 'paie' = any(d.perimetre)
       and d.debut <= socle.aujourdhui() and (d.fin is null or d.fin >= socle.aujourdhui())
    union all
    select 'administrateur' where socle.mon_intervention() is not null and avant.plateforme_entreprise_de_l_intervention() = p_entreprise
  ) t
$function$;

CREATE OR REPLACE FUNCTION avant.compta_mes_entreprises()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select e from avant.socle_mes_entreprises() e
   where (avant.socle_mes_roles(e) && array['proprietaire', 'administrateur', 'comptabilite_interne', 'lecture']::text[]
          and avant.socle_perimetre_cabinet(e) is null)
      or (avant.socle_mes_roles(e) && array['supervision', 'revision', 'saisie']::text[]
          and 'comptabilite' = any(coalesce(avant.socle_perimetre_cabinet(e), '{}')))
      or exists (select 1 from socle.cle_api k where k.id = socle.ma_cle() and k.entreprise = e
                   and exists (select 1 from unnest(k.gestes) g where g like 'compta.%'))
$function$;

CREATE OR REPLACE FUNCTION avant.paie_mes_entreprises()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select e from avant.socle_mes_entreprises() e
   where (avant.socle_mes_roles(e) && array['proprietaire', 'administrateur', 'paie']::text[] and avant.socle_perimetre_cabinet(e) is null)
      or (avant.socle_mes_roles(e) && array['supervision', 'paie']::text[] and 'paie' = any(coalesce(avant.socle_perimetre_cabinet(e), '{}')))
      or exists (select 1 from socle.cle_api k where k.id = socle.ma_cle() and k.entreprise = e
                   and exists (select 1 from unnest(k.gestes) g where g like 'paie.%'))
$function$;

CREATE OR REPLACE FUNCTION avant.compta_peut_declarer(p_entreprise uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select p_entreprise in (select avant.compta_mes_entreprises()) and case
    -- Par son cabinet : le mandat comprend les déclarations, et le rôle sur ce dossier le permet.
    when avant.socle_perimetre_cabinet(p_entreprise) is not null then
      'declarations' = any(avant.socle_perimetre_cabinet(p_entreprise)) and avant.socle_mes_roles(p_entreprise) && array['supervision', 'revision']::text[]
    when socle.ma_cle() is not null then
      exists (select 1 from socle.cle_api k where k.id = socle.ma_cle() and k.entreprise = p_entreprise and 'compta.declarations.preparer' = any (k.gestes))
    else avant.socle_mes_roles(p_entreprise) && array['proprietaire', 'administrateur', 'comptabilite_interne']::text[]
  end
$function$;

CREATE OR REPLACE FUNCTION avant.socle_suis_associe(p_cabinet uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select exists (select 1 from socle.membre m join socle.organisation o on o.id = m.organisation
                  where m.organisation = p_cabinet and o.type = 'cabinet' and m.utilisateur = socle.moi()
                    and m.actif and 'supervision' = any(m.roles))
$function$;

CREATE OR REPLACE FUNCTION avant.socle_mes_collegues()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select socle.moi()
  union
  select m.utilisateur from socle.membre m
   where m.entreprise in (select avant.socle_mes_entreprises())
      or m.organisation in (select avant.socle_mes_organisations())
  union
  select a.demandeur from plateforme.acces_support a
   where a.modifier_accorde and a.entreprise in (select avant.socle_mes_entreprises())
$function$;

CREATE OR REPLACE FUNCTION avant.messagerie_cote_entreprise(p_entreprise uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select socle.ma_cle() is null and avant.socle_mes_roles(p_entreprise) && array['proprietaire', 'administrateur', 'comptabilite_interne']::text[]
$function$;

CREATE OR REPLACE FUNCTION avant.messagerie_mes_fils()
 RETURNS TABLE(entreprise uuid, cabinet uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'socle'
AS $function$
  select f.entreprise, f.cabinet from messagerie.fil f where avant.messagerie_cote_entreprise(f.entreprise)
  union
  select d.entreprise, d.cabinet from socle.mandat d
    join socle.membre m on m.organisation = d.cabinet and m.utilisateur = socle.moi() and m.actif
   where d.statut = 'actif' and d.debut <= (current_date + socle.decalage_jours()) and (d.fin is null or d.fin >= (current_date + socle.decalage_jours()))
     and ('supervision' = any(m.roles) or exists (select 1 from socle.mandat_affectation a where a.mandat = d.id and a.membre = m.id))
     and socle.ma_cle() is null
$function$;
