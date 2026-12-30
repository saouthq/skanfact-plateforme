-- 0330 — Une panne, une seule page (1.390.489 ; docs/console.md ; Skander, 29/12/2026 : « continue d'améliorer la console, les pages pas encore
-- améliorées »). L'incident ouvert se suit temps par temps : chaque temps de sa fiche réflexe se coche par un point de son histoire (tout le
-- monde voit la même chose, et qui l'a dit), et la fiche se choisit après coup, quand on ne savait pas encore ce qui n'allait pas.

-- ── 1. Un point qui coche un temps de la fiche, qui le rouvre, ou qui en change ───────────────────────────────────
-- La fiche est gardée avec le point : changer de fiche ne coche pas les temps d'une autre, y revenir retrouve les siens. Le quatrième temps
-- (écrire) se fait en clôturant : il ne se coche pas. L'écran dit le point avec ses mots ; le texte rangé sert au journal.
alter table plateforme.service_incident_point
  add column fiche text check (fiche ~ '^[a-z-]{1,40}$'),
  add column temps smallint check (temps between 1 and 3),
  add column fait boolean,
  add constraint service_incident_point_temps_entier check ((temps is null) = (fait is null) and (temps is null or fiche is not null));

-- ── 2. Cocher un temps, ou le rouvrir ──────────────────────────────────────────────────────────────────────────────
create function plateforme.console_temps_incident(p_incident uuid, p_temps int, p_fait boolean, p_texte text, p_maintenant timestamptz)
returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'technique']);
  v_i plateforme.service_incident; v_dernier boolean;
begin
  select * into v_i from plateforme.service_incident where id = p_incident for update;
  if not found then perform socle.refus('cet incident n''existe pas'); end if;
  if v_i.clos_le is not null then perform socle.refus('cet incident est clos : son compte rendu est écrit'); end if;
  if v_i.fiche is null then perform socle.refus('cet incident ne suit aucune fiche : choisis-en une d''abord'); end if;
  if coalesce(p_temps, 0) not between 1 and 3 or p_fait is null then perform socle.refus('un temps de la fiche qui se coche : contenir, dire ou réparer'); end if;
  select fait into v_dernier from plateforme.service_incident_point
   where incident = p_incident and temps = p_temps and fiche = v_i.fiche order by le desc, id desc limit 1;
  -- Déjà dit : à deux devant la même page, le second clic ne l'écrit pas une deuxième fois.
  if coalesce(v_dernier, false) = p_fait then return; end if;
  insert into plateforme.service_incident_point (incident, le, qui, texte, public, fiche, temps, fait)
    values (p_incident, p_maintenant, socle.moi(), btrim(p_texte), false, v_i.fiche, p_temps, p_fait);
  insert into plateforme.geste_console (qui, role, geste, motif, apres)
    values (socle.moi(), v_role, 'service.incident_point', btrim(p_texte),
            jsonb_build_object('incident', p_incident, 'ref', plateforme.ref_incident(p_incident), 'gravite', v_i.gravite, 'temps', p_temps, 'fait', p_fait));
end $$;

-- ── 3. Suivre une fiche, ou une autre ──────────────────────────────────────────────────────────────────────────────
create function plateforme.console_fiche_incident(p_incident uuid, p_fiche text, p_texte text, p_maintenant timestamptz)
returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'technique']);
  v_i plateforme.service_incident;
begin
  select * into v_i from plateforme.service_incident where id = p_incident for update;
  if not found then perform socle.refus('cet incident n''existe pas'); end if;
  if v_i.clos_le is not null then perform socle.refus('cet incident est clos : son compte rendu est écrit'); end if;
  if coalesce(p_fiche, '') !~ '^[a-z-]{1,40}$' then perform socle.refus('cette fiche réflexe n''existe pas'); end if;
  if v_i.fiche is not distinct from p_fiche then return; end if;
  update plateforme.service_incident set fiche = p_fiche where id = p_incident;
  insert into plateforme.service_incident_point (incident, le, qui, texte, public, fiche) values (p_incident, p_maintenant, socle.moi(), btrim(p_texte), false, p_fiche);
  insert into plateforme.geste_console (qui, role, geste, motif, avant, apres)
    values (socle.moi(), v_role, 'service.incident_point', btrim(p_texte), jsonb_build_object('incident', p_incident, 'gravite', v_i.gravite, 'fiche', v_i.fiche),
            jsonb_build_object('incident', p_incident, 'ref', plateforme.ref_incident(p_incident), 'gravite', v_i.gravite, 'fiche', p_fiche));
end $$;

-- ── 4. Relire : chaque point dit le temps qu'il coche (0126, le reste inchangé) ────────────────────────────────────
create or replace function plateforme.console_service_incidents(p_maintenant timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'technique']);
  return jsonb_build_object(
    'incidents', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'annee', i.annee, 'numero', i.numero, 'titre', i.titre, 'gravite', i.gravite,
                    'fiche', i.fiche, 'ouvertLe', i.ouvert_le, 'ouvertPar', o.nom, 'public', i.public, 'publicLe', i.public_le, 'fin', i.fin,
                    'closLe', i.clos_le, 'closPar', c.nom, 'effet', i.effet, 'cause', i.cause, 'change', i.change,
                    'points', (select coalesce(jsonb_agg(jsonb_build_object('le', p.le, 'par', u.nom, 'texte', p.texte, 'public', p.public, 'gravite', p.gravite,
                                 'fiche', p.fiche, 'temps', p.temps, 'fait', p.fait)
                                 order by p.le, p.id), '[]'::jsonb)
                                 from plateforme.service_incident_point p join socle.utilisateur u on u.id = p.qui where p.incident = i.id),
                    'suites', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'titre', s.titre, 'responsable', r.nom, 'due', s.due_le,
                                 'faiteLe', s.faite_le, 'repoussee', s.repoussee) order by s.due_le, s.id), '[]'::jsonb)
                                 from plateforme.service_suite s join socle.utilisateur r on r.id = s.responsable where s.incident = i.id),
                    -- 0126 : les demandes de clients liées, comptées (jamais nommées ici : la technique lit cet écran).
                    'demandes', (select jsonb_build_object('n', count(*), 'ouvertes', count(*) filter (where d.close_le is null))
                                   from plateforme.demande_support d where d.incident = i.id))
                  order by i.ouvert_le desc), '[]'::jsonb)
                  from plateforme.service_incident i join socle.utilisateur o on o.id = i.ouvert_par left join socle.utilisateur c on c.id = i.clos_par
                 where i.clos_le is null or i.clos_le >= p_maintenant - interval '400 days'),
    'maintenances', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'titre', m.titre, 'texte', m.texte, 'debut', m.debut, 'fin', m.fin,
                       'par', u.nom, 'annuleeLe', m.annulee_le) order by m.debut desc), '[]'::jsonb)
                       from plateforme.service_maintenance m join socle.utilisateur u on u.id = m.annoncee_par
                      where m.fin >= p_maintenant - interval '60 days'),
    'equipe', (select coalesce(jsonb_agg(jsonb_build_object('id', e.utilisateur, 'nom', u.nom) order by u.nom), '[]'::jsonb)
                 from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur
                where e.actif and e.role in ('direction', 'technique')));
end $$;

-- ── 5. Qui est touché quand la TTN ne répond plus ──────────────────────────────────────────────────────────────────
-- Ce qui attend sa réponse : combien de factures, de combien d'entreprises, depuis quand la plus ancienne ; et la pause posée sur ses envois
-- (0145). Des nombres et des instants : ni une pièce ni un nom (la technique lit cet écran). Une entreprise d'essai ne compte pas (0115).
create function plateforme.console_attente_ttn(p_maintenant timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme, ventes as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'technique']);
  return (select jsonb_build_object('n', count(*), 'entreprises', count(distinct v.entreprise), 'depuis', min(v.cree_le))
            from ventes.envoi_ttn v join socle.entreprise e on e.id = v.entreprise
           where not e.essai and v.statut in ('a_envoyer', 'deposee'))
      || jsonb_build_object('pause', (select jsonb_build_object('id', p.id, 'le', p.le, 'jusquAu', p.jusqu_au, 'motif', p.motif, 'par', u.nom)
            from plateforme.pause_partenaire p join socle.utilisateur u on u.id = p.par
           where p.partenaire = 'ttn' and p.levee_le is null and p.le <= p_maintenant and p.jusqu_au > p_maintenant
           order by p.jusqu_au desc limit 1));
end $$;

-- ── 6. Un incident ouvert se voit d'où qu'on soit ──────────────────────────────────────────────────
-- Le haut de chaque page et l'accueil le disent : ils disaient « Tout marche » pendant qu'un incident majeur était ouvert. Les trois rôles le lisent, le support
-- compris : c'est lui qui répond à ceux qui le sentent. Un titre écrit par l'équipe, jamais un client (la même règle que 0126).
create function plateforme.console_incidents_ouverts() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support', 'technique']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'annee', i.annee, 'numero', i.numero, 'titre', i.titre, 'gravite', i.gravite, 'ouvertLe', i.ouvert_le,
                    'public', i.public is not null) order by i.ouvert_le, i.id), '[]'::jsonb)
            from plateforme.service_incident i where i.clos_le is null);
end $$;

revoke all on function plateforme.console_temps_incident(uuid, int, boolean, text, timestamptz), plateforme.console_fiche_incident(uuid, text, text, timestamptz),
  plateforme.console_attente_ttn(timestamptz), plateforme.console_incidents_ouverts() from public;
grant execute on function plateforme.console_temps_incident(uuid, int, boolean, text, timestamptz), plateforme.console_fiche_incident(uuid, text, text, timestamptz),
  plateforme.console_attente_ttn(timestamptz), plateforme.console_incidents_ouverts() to skanfact_app;
