-- 0319 — Reporter ou confier une ligne d'« Aujourd'hui » (1.390.473).
--
-- La liste de l'accueil se calcule à chaque lecture (serveur/console/decider.ts) : rien n'y est gardé, sauf ce que l'équipe en a dit. Une ligne
-- se reconnaît à son repère (sa sorte, puis ce dont elle parle : « en_retard:<entreprise>:2026-12-24 »), jamais à un nom. Reportée, elle quitte
-- la liste jusqu'à son jour, et revient avant s'il s'aggrave (`gravite` : la sienne au moment du report, comparée par le serveur). Confiée, elle
-- porte le nom de qui s'en occupe. Les deux s'écrivent au journal, avec leur motif (celui qu'on tape, sinon ce que le geste a fait).

create table plateforme.console_tache (
  repere text primary key check (repere ~ '^[a-z_]{3,40}(:[A-Za-z0-9_.-]{1,80}){0,2}$'),
  reportee_au date, gravite smallint check (gravite between 0 and 3), reportee_par uuid references socle.utilisateur (id), reportee_le timestamptz,
  confiee_a uuid references socle.utilisateur (id), confiee_par uuid references socle.utilisateur (id), confiee_le timestamptz,
  check ((reportee_au is null) = (gravite is null) and (reportee_au is null) = (reportee_par is null) and (reportee_au is null) = (reportee_le is null)),
  check ((confiee_a is null) = (confiee_par is null) and (confiee_a is null) = (confiee_le is null))
);
alter table plateforme.console_tache enable row level security;
alter table plateforme.console_tache force row level security;

-- Ce que l'équipe a dit de ces lignes, et l'équipe elle-même (à qui confier). La dernière visite de chacun : la direction seule.
create function plateforme.console_taches(p_maintenant timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support', 'technique']);
begin
  return jsonb_build_object(
    'taches', (select coalesce(jsonb_agg(jsonb_build_object('repere', t.repere, 'au', t.reportee_au, 'gravite', t.gravite, 'par', r.nom,
                   'a', case when a.id is null then null else jsonb_build_object('id', a.id, 'nom', a.nom) end) order by t.repere), '[]'::jsonb)
                 from plateforme.console_tache t left join socle.utilisateur r on r.id = t.reportee_par left join socle.utilisateur a on a.id = t.confiee_a
                where t.reportee_au >= (p_maintenant at time zone 'Africa/Tunis')::date or t.confiee_le > p_maintenant - interval '30 days'),
    'equipe', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nom', u.nom, 'role', q.role,
                   'vu', case when v_role = 'direction' then (select max(s.derniere_activite) from plateforme.session_console s where s.utilisateur = u.id) end)
                   order by case q.role when 'direction' then 0 when 'support' then 1 else 2 end, u.nom), '[]'::jsonb)
                 from plateforme.equipe q join socle.utilisateur u on u.id = q.utilisateur where q.actif));
end $$;

-- L'entreprise dont parle un repère, quand il en nomme une : sa ligne au journal se lit alors sur sa fiche.
create function plateforme.tache_entreprise(p_repere text) returns uuid
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select e.id from socle.entreprise e where e.id::text = split_part(p_repere, ':', 2) $$;

-- Reporter une ligne à un jour (demain au plus tôt, dans trente jours au plus), ou la remettre dans la liste (`p_au` absent).
create function plateforme.console_reporter_tache(p_repere text, p_au date, p_gravite int, p_motif text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support', 'technique']); v_jour date := (p_maintenant at time zone 'Africa/Tunis')::date; v_avant date;
begin
  if p_au is not null and (p_au <= v_jour or p_au > v_jour + 30) then perform socle.refus('une ligne se reporte à demain au plus tôt, et dans trente jours au plus'); end if;
  if p_au is not null and p_gravite = 0 then perform socle.refus('ce qui empêche quelqu''un de travailler ne se reporte pas'); end if;
  select reportee_au into v_avant from plateforme.console_tache where repere = p_repere for update;
  if p_au is null and v_avant is null then perform socle.refus('cette ligne n''était pas reportée'); end if;
  insert into plateforme.console_tache (repere, reportee_au, gravite, reportee_par, reportee_le)
    values (p_repere, p_au, case when p_au is null then null else p_gravite end, case when p_au is null then null else socle.moi() end, case when p_au is null then null else p_maintenant end)
    on conflict (repere) do update set reportee_au = excluded.reportee_au, gravite = excluded.gravite, reportee_par = excluded.reportee_par, reportee_le = excluded.reportee_le;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, case when p_au is null then 'tache.reprise' else 'tache.reportee' end, plateforme.tache_entreprise(p_repere), btrim(p_motif),
            jsonb_build_object('repere', p_repere, 'au', v_avant), jsonb_build_object('repere', p_repere, 'au', p_au));
end $$;

-- Confier une ligne à un membre de l'équipe, ou ne la confier à personne (`p_membre` absent).
create function plateforme.console_confier_tache(p_repere text, p_membre uuid, p_motif text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support', 'technique']); v_avant uuid;
begin
  if p_membre is not null and not exists (select 1 from plateforme.equipe e where e.utilisateur = p_membre and e.actif) then
    perform socle.refus('une ligne se confie à un membre actif de l''équipe');
  end if;
  select confiee_a into v_avant from plateforme.console_tache where repere = p_repere for update;
  if v_avant is not distinct from p_membre then return; end if;
  insert into plateforme.console_tache (repere, confiee_a, confiee_par, confiee_le)
    values (p_repere, p_membre, case when p_membre is null then null else socle.moi() end, case when p_membre is null then null else p_maintenant end)
    on conflict (repere) do update set confiee_a = excluded.confiee_a, confiee_par = excluded.confiee_par, confiee_le = excluded.confiee_le;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, 'tache.confiee', plateforme.tache_entreprise(p_repere), btrim(p_motif),
            jsonb_build_object('repere', p_repere, 'a', (select u.nom from socle.utilisateur u where u.id = v_avant)),
            jsonb_build_object('repere', p_repere, 'a', (select u.nom from socle.utilisateur u where u.id = p_membre)));
end $$;

revoke execute on function plateforme.console_taches(timestamptz), plateforme.tache_entreprise(text),
  plateforme.console_reporter_tache(text, date, int, text, timestamptz), plateforme.console_confier_tache(text, uuid, text, timestamptz) from public;
grant execute on function plateforme.console_taches(timestamptz), plateforme.console_reporter_tache(text, date, int, text, timestamptz),
  plateforme.console_confier_tache(text, uuid, text, timestamptz) to skanfact_app;

-- La dernière nuit qui a sauvegardé (« Fait tout seul depuis hier ») : une ligne, sans relire les remises ni les copies de la page Sauvegardes.
create function plateforme.console_derniere_nuit() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'technique']);
  return jsonb_build_object('nuits', (select coalesce(jsonb_agg(jsonb_build_object('jour', n.jour, 'sauvegarde', n.sauvegarde)), '[]'::jsonb)
    from (select jour, sauvegarde from plateforme.service_nuit where sauvegarde is not null order by jour desc limit 1) n));
end $$;
revoke execute on function plateforme.console_derniere_nuit() from public;
grant execute on function plateforme.console_derniere_nuit() to skanfact_app;

-- Au journal, ces gestes sont de la famille « équipe » : qui fait quoi (la 0236, une ligne de plus).
create or replace function plateforme.sorte_du_geste(p_geste text) returns text
language sql immutable set search_path = pg_catalog as $$
  select case
    when p_geste like 'support.acces%' then 'acces'
    when p_geste like 'abonnement.%' or p_geste like 'groupes.%' then 'abonnements'
    when p_geste like 'service.%' or p_geste like 'versions.%' or p_geste like 'console.%' then 'service'
    when p_geste like 'modules.%' then 'reglages'
    when p_geste like 'systeme.%' then 'systeme'
    when p_geste like 'tache.%' then 'equipe'
    else split_part(p_geste, '.', 1) end
$$;
