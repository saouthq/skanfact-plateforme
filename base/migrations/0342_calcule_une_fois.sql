-- 0342 — Ce que la console calcule pour toute la clientèle ne se calcule qu'une fois (docs/console.md C65).
--
-- Mesuré le 02/01/2027 sur 3 000 entreprises inventées : « Croissance » et la première ouverture d'« Abonnements » prenaient plus de deux secondes, dont deux pour
-- le prix des prochaines factures. Ce qui se refaisait pour rien :
--   - la réponse se recopiait en entier à chaque abonné : deux fois plus d'abonnés, quatre fois plus de travail ;
--   - chaque abonné se calculait dans une protection à lui (une ligne impossible ne devait pas emporter les autres), et la base y refait chaque fois ses plans ;
--   - le contenu d'une offre se relisait cinq fois pour en tirer trois nombres ;
--   - le rang d'une entreprise dans l'ouverture d'un module se comptait quatre fois, une par part proposée.
-- Et une fonction écrite en SQL qui en appelle une autre écrite en SQL refait le plan de celle-ci à chaque appel : ce qui s'appelle pour chaque abonné est en plpgsql,
-- où le plan se garde. Les mêmes réponses qu'avant, au millime.

-- ── 1. Le prix de la prochaine facture, pour tous ceux qu'on demande ─────────────────────────────────────────────────
-- Une seule entreprise, par la MÊME règle que la facture (0113) : l'offre au prix de son premier jour, ce qui s'y ajoute, la remise de la période.
create function plateforme.renouvellement_de(p_demande jsonb, p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, plateforme as $$
declare
  v_entreprise uuid := (p_demande->>'entreprise')::uuid;
  v_offre text := p_demande->>'offre';
  v_periodicite text := p_demande->>'periodicite';
  v_debut date := (p_demande->>'debut')::date;
begin
  return jsonb_build_object(
    'prixHt', plateforme.prix_de(v_offre, v_periodicite, v_debut)::text,
    'enPlus', plateforme.lignes_en_plus(v_entreprise, v_offre, v_periodicite, p_jour, v_debut),
    'remise', plateforme.remise_de(v_entreprise, v_debut));
end $$;
revoke execute on function plateforme.renouvellement_de(jsonb, date) from public;

-- Toutes d'un coup. Une ligne ne se calcule pas (un prix manque) ? Chacune se refait à part, et celle-là seule le dit.
create or replace function plateforme.console_renouvellements(p_demandes jsonb, p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_demandes jsonb[];
  v_d jsonb;
  v_dits jsonb[] := '{}';
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  v_demandes := array(select d from jsonb_array_elements(coalesce(p_demandes, '[]'::jsonb)) d
    where coalesce(d->>'entreprise', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and coalesce(d->>'offre', '') in ('essentiel', 'complet') and coalesce(d->>'periodicite', '') in ('annuel', 'mensuel')
      and coalesce(d->>'debut', '') ~ '^\d{4}-\d{2}-\d{2}$');
  begin
    return (select coalesce(jsonb_object_agg(d->>'entreprise', plateforme.renouvellement_de(d, p_jour)), '{}'::jsonb) from unnest(v_demandes) d);
  exception when others then null;
  end;
  foreach v_d in array v_demandes loop
    begin
      v_dits := array_append(v_dits, plateforme.renouvellement_de(v_d, p_jour));
    exception when others then
      v_dits := array_append(v_dits, jsonb_build_object('incalculable', true));
    end;
  end loop;
  return (select coalesce(jsonb_object_agg(x.d->>'entreprise', x.dit), '{}'::jsonb) from unnest(v_demandes, v_dits) x(d, dit));
end $$;

-- ── 2. Ce qu'une offre comprend (0105) : son contenu, lu une fois ─────────────────────────────────────────────────
create or replace function plateforme.inclus_de_l_offre(p_offre text, p_modules text[], p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, plateforme as $$
declare c jsonb := plateforme.contenu_du_jour(p_offre, p_jour);
begin
  return case when p_offre in ('essentiel', 'complet') then jsonb_build_object(
    'caisses', (c->>'caisses')::int, 'etablissements', (c->>'etablissements')::int,
    'salaries', case when (c->>'paie')::int = 1 or 'paie' = any(coalesce(p_modules, '{}')) then (c->>'salaries')::int end) end;
end $$;

-- ── 3. Combien d'entreprises auraient un module à chaque part (0332) : le rang de chacune, compté une fois ────────────────
-- `offset 0` : sans lui, la base recopie le calcul du rang à chaque endroit où il se lit, et le refait autant de fois.
create or replace function plateforme.console_progressif(p_module text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return (select jsonb_build_object('total', count(*),
      'p10', count(*) filter (where x.volontaire or x.rang < 10), 'p25', count(*) filter (where x.volontaire or x.rang < 25),
      'p50', count(*) filter (where x.volontaire or x.rang < 50), 'p75', count(*) filter (where x.volontaire or x.rang < 75))
    from (select e.volontaire_beta is not null volontaire, plateforme.rang_module(p_module, e.id) rang
            from socle.entreprise e where not e.essai and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
             and not exists (select 1 from plateforme.module_etat m where m.module = p_module and m.entreprise = e.id
               and (m.debut is null or m.debut <= now()) and (m.fin is null or m.fin > now())) offset 0) x);
end $$;
