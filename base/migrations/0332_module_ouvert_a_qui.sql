-- 0332 — Versions et modules, une seule page (1.390.494 ; docs/console.md ; Skander, 29/12/2026 : « continue d'améliorer la console, les pages pas
-- encore améliorées » ; le dessin du 25/12/2026). Ouvrir un module à une part des entreprises se décide en lisant qui l'a déjà, qui l'aurait en plus,
-- et ce qui s'est passé depuis. Aucune donnée d'un dossier ne sort : des noms d'entreprises, que la console lit déjà, et des comptes.

-- ── 1. Qui se sert d'un module ──────────────────────────────────────────────────────────────
-- Un module qui garde des données (0226) : les entreprises qui en ont. Une fonction (la caisse, la facture électronique, le paiement en ligne, la
-- lecture d'une facture) n'a pas de partie du dossier à elle : celles qui l'ont mise en service, ou qui s'en sont servies.
create function plateforme.module_servi(p_module text, p_parties text[]) returns setof uuid
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select e.id from socle.entreprise e
   where cardinality(coalesce(p_parties, '{}')) > 0 and exists (select 1 from socle.dossier_v10 d where d.entreprise = e.id and d.collection = any(p_parties))
  union select c.entreprise from caisse.caisse c where p_module = 'caisse'
  union select t.entreprise from ventes.envoi_ttn t where p_module = 'efacture'
  union select p.entreprise from ventes.prestataire p where p_module = 'paiement'
  union select l.entreprise from plateforme.lecture_ia l where p_module = 'ia' and l.entreprise is not null;
$$;
revoke execute on function plateforme.module_servi(text, text[]) from public;

-- Combien se servent de chaque fonction : les parties du dossier ont déjà leur compte (console_modules_donnees).
create function plateforme.console_modules_usage() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select jsonb_object_agg(m, (select count(*) from plateforme.module_servi(m, '{}') s(id) join socle.entreprise e on e.id = s.id
      where not e.essai and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)))
    from unnest(array['caisse', 'efacture', 'paiement', 'ia']) m);
end $$;
revoke execute on function plateforme.console_modules_usage() from public;
grant execute on function plateforme.console_modules_usage() to skanfact_app;

-- ── 2. Une exception ne suit pas la part ─────────────────────────────────────────────────────────
-- « 3 entreprises à 10 % » comptait aussi celles qui ont leur propre état : elles ne bougent pas quand la part monte.
create or replace function plateforme.console_progressif(p_module text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return (select jsonb_build_object('total', count(*),
      'p10', count(*) filter (where e.volontaire_beta is not null or plateforme.rang_module(p_module, e.id) < 10),
      'p25', count(*) filter (where e.volontaire_beta is not null or plateforme.rang_module(p_module, e.id) < 25),
      'p50', count(*) filter (where e.volontaire_beta is not null or plateforme.rang_module(p_module, e.id) < 50),
      'p75', count(*) filter (where e.volontaire_beta is not null or plateforme.rang_module(p_module, e.id) < 75))
    from socle.entreprise e where not e.essai and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
     and not exists (select 1 from plateforme.module_etat m where m.module = p_module and m.entreprise = e.id
       and (m.debut is null or m.debut <= now()) and (m.fin is null or m.fin > now())));
end $$;

-- ── 3. À qui un module est ouvert, à qui une part de plus l'ouvrirait, et ce qui s'est passé depuis ──────────────────────
-- Les entreprises par tranches de rang (de 0 à 10, de 10 à 25…) : chacune son compte et ses huit premiers noms. Les volontaires sont dans la
-- première : une ouverture progressive les a toujours. La part posée coupe aussi, si elle n'est pas une de celles qu'on propose. « Depuis » part du
-- dernier changement de l'état général : les demandes au support de celles qui l'ont, ce qui a réussi (un paiement, une facture acceptée, une
-- lecture), et, pour la direction, les pannes de ses pages (service_route) : le support ne lit pas le service.
create function plateforme.console_module_ouverture(p_module text, p_parties text[], p_chemin text, p_seuils int[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_pose plateforme.module_etat := plateforme.module_en_vigueur(p_module, null, now());
  v_depuis timestamptz := coalesce(v_pose.debut, v_pose.le);
begin
  return (with vraies as materialized (
      select e.id, e.raison_sociale nom, e.volontaire_beta is not null volontaire, plateforme.rang_module(p_module, e.id) rang,
             exists (select 1 from plateforme.module_etat m where m.module = p_module and m.entreprise = e.id
               and (m.debut is null or m.debut <= now()) and (m.fin is null or m.fin > now())) exception
        from socle.entreprise e where not e.essai and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)),
    seuils as (select x.a, coalesce(lag(x.a) over (order by x.a), 0) de from (select distinct s a from unnest(p_seuils || 100 || coalesce(v_pose.part, 100)::int) s where s between 1 and 100) x),
    rangees as materialized (select v.id, v.nom, v.volontaire, v.rang, s.a,
             row_number() over (partition by s.a order by v.volontaire desc, v.rang, v.nom, v.id) place
        from vraies v join seuils s on case when v.volontaire then s.de = 0 else v.rang >= s.de and v.rang < s.a end where not v.exception)
    select jsonb_build_object(
      'total', (select count(*) from rangees), 'volontaires', (select count(*) from rangees where volontaire), 'exceptions', (select count(*) from vraies where exception),
      'servent', (select count(*) from plateforme.module_servi(p_module, p_parties) s(id) join vraies v on v.id = s.id),
      'tranches', (select jsonb_agg(jsonb_build_object('a', s.a, 'n', (select count(*) from rangees r where r.a = s.a),
          'noms', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'nom', r.nom, 'volontaire', r.volontaire) order by r.place), '[]'::jsonb) from rangees r where r.a = s.a and r.place <= 8)) order by s.a) from seuils s),
      'depuis', case when v_depuis is null then null else jsonb_build_object('le', v_depuis,
        'demandes', (select count(*) from plateforme.demande_support d join vraies v on v.id = d.entreprise
                      where d.ouverte_le >= v_depuis and socle.etat_module(p_module, v.id) in ('ouvert', 'beta')),
        'reussis', case p_module
          when 'paiement' then (select jsonb_build_object('ok', count(*) filter (where x.statut = 'encaisse'), 'n', count(*))
              from ventes.paiement_en_ligne x join vraies v on v.id = x.entreprise where x.cree_le >= v_depuis and x.statut <> 'initie')
          when 'efacture' then (select jsonb_build_object('ok', count(*) filter (where x.statut = 'acceptee'), 'n', count(*))
              from ventes.envoi_ttn x join vraies v on v.id = x.entreprise where x.cree_le >= v_depuis and x.statut in ('acceptee', 'refusee'))
          when 'ia' then (select jsonb_build_object('ok', count(*) filter (where x.issue = 'lue'), 'n', count(*))
              from plateforme.lecture_ia x join vraies v on v.id = x.entreprise where x.le >= v_depuis and x.issue <> 'pas-facture') end,
        'pannes', case when v_role = 'direction' and p_chemin is not null then (select jsonb_build_object('pannes', coalesce(sum(r.pannes), 0), 'n', coalesce(sum(r.n), 0))
              from plateforme.service_route r where r.jour >= (v_depuis at time zone 'Africa/Tunis')::date and starts_with(split_part(r.route, ' ', 2), p_chemin)) end) end));
end $$;
revoke execute on function plateforme.console_module_ouverture(text, text[], text, int[]) from public;
grant execute on function plateforme.console_module_ouverture(text, text[], text, int[]) to skanfact_app;
