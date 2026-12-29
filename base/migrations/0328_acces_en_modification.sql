-- 0328 — L'accès du support au dossier d'un client, au choix : LIRE, ou MODIFIER (Skander, 29/12/2026 : « j'aimerais aussi pouvoir
-- choisir si j'ai accès en lecture ou en modification, car je vais devoir aider des gens, je pense à importer leurs trucs » ;
-- docs/support.md, « Modifier » ; docs/cadrage/03-droits.md § 5, la règle changée ce jour-là).
--
-- Ce qui ne change pas (0096) : l'accès se DEMANDE depuis la console avec un motif ; le propriétaire ou un administrateur l'ACCORDE dans
-- son application, pour le temps qu'il choisit (48 heures au plus), le refuse, le retire quand il veut ; chaque page ouverte est notée.
--
-- Ce qui s'ajoute :
--   - la demande dit si elle veut lire ou modifier (modifier : la direction seulement) ; le client peut n'accorder que la lecture ;
--   - pendant une modification, la personne du support agit SOUS SON NOM (03 D9), avec les droits d'un administrateur, par une session qui
--     ne sert qu'à cette entreprise et qui tombe avec l'accès : `socle.mes_entreprises()` et `socle.mes_roles()` posent la question à
--     CHAQUE transaction (accordé, pas retiré, pas fini, pas échu, à elle, et toujours dans la direction de SkanFact) ;
--   - ce qui gouverne l'entreprise reste au client : son équipe, son cabinet, ses clés, cet accès même (refusés ici, dans la base) ; son
--     abonnement, sa signature, son RIB, son export complet (refusés à la porte du serveur) ;
--   - chaque objet ajouté, changé ou retiré se note sur l'accès, et chaque geste de la piste d'audit porte l'accès qui l'a permis :
--     l'entreprise lit ce qui a été fait chez elle.

alter table plateforme.acces_support
  -- Ce que la demande veut, et ce que le client a accordé (rien tant qu'il n'a pas répondu) ; jamais plus que demandé.
  add column modifier boolean not null default false,
  add column modifier_accorde boolean,
  add constraint acces_support_modifier_accorde check (modifier_accorde is null or (accorde_le is not null and (modifier or not modifier_accorde)));

-- ── La session d'une intervention ─────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table socle.session add column intervention uuid references plateforme.acces_support(id);
create index session_intervention on socle.session (intervention) where intervention is not null;

-- L'accès au nom duquel cette transaction agit, posé par le serveur d'après la session (jamais par l'écran).
create function socle.mon_intervention() returns uuid
language sql stable as $$ select nullif(current_setting('app.intervention', true), '')::uuid $$;

-- Cet accès permet-il à cette personne de modifier, à cet instant ?
create function plateforme.intervention_ouverte(a plateforme.acces_support, p_utilisateur uuid, p_maintenant timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select a.demandeur = p_utilisateur and coalesce(a.modifier_accorde, false) and plateforme.acces_support_etat(a, p_maintenant) = 'actif'
     and exists (select 1 from plateforme.equipe e where e.utilisateur = a.demandeur and e.actif and e.role = 'direction')
$$;

-- L'entreprise que l'intervention en cours ouvre, ou rien.
create function plateforme.entreprise_de_l_intervention() returns uuid
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select a.entreprise from plateforme.acces_support a
   where socle.mon_intervention() is not null and a.id = socle.mon_intervention()
     and plateforme.intervention_ouverte(a, socle.moi(), now() + make_interval(days => socle.decalage_jours()))
$$;

-- Qui est derrière ce jeton : la même règle qu'en 0062, et l'intervention que la session sert. Une intervention qui ne court plus n'est plus
-- une session.
drop function socle.qui_est(text, timestamptz);
create function socle.qui_est(p_jeton_empreinte text, p_maintenant timestamptz)
returns table (utilisateur uuid, session uuid, appareil uuid, poste_d_un_autre boolean, code_a_configurer boolean, caisse_de uuid, intervention uuid, intervention_chez uuid)
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
begin
  return query
  update socle.session s set derniere_activite = p_maintenant
   where s.jeton_empreinte = p_jeton_empreinte and s.fermee_le is null
     and s.derniere_activite + s.inaction_max > p_maintenant
     and not exists (select 1 from socle.appareil a where a.id = s.appareil and a.revoque_le is not null)
     and (s.intervention is null or exists (select 1 from plateforme.acces_support i
           where i.id = s.intervention and plateforme.intervention_ouverte(i, s.utilisateur, p_maintenant)))
  returning s.utilisateur, s.id, s.appareil, s.poste_d_un_autre, s.code_a_configurer, s.caisse_de, s.intervention,
    (select i.entreprise from plateforme.acces_support i where i.id = s.intervention);
end $$;

-- Pourquoi une intervention ne répond plus (l'écran du support le dit) : l'état de son accès, ou « inactif » ; rien pour un autre jeton.
create function plateforme.fin_d_intervention(p_jeton_empreinte text, p_maintenant timestamptz) returns text
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select case when plateforme.acces_support_etat(a, p_maintenant) = 'actif' then 'inactif' else plateforme.acces_support_etat(a, p_maintenant) end
    from socle.session s join plateforme.acces_support a on a.id = s.intervention
   where s.jeton_empreinte = p_jeton_empreinte
$$;

-- ── Les droits, pendant une intervention ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Les entreprises d'une personne (0251), avec une branche de plus.
create or replace function socle.mes_entreprises() returns setof uuid
language sql stable security definer set search_path = pg_catalog, socle as $$
  select m.entreprise from socle.membre m
   where m.utilisateur = socle.moi() and m.actif and m.entreprise is not null
  union
  select e.id from socle.entreprise e
   where e.organisation in (select socle.mes_organisations())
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
  select plateforme.entreprise_de_l_intervention() where socle.mon_intervention() is not null and plateforme.entreprise_de_l_intervention() is not null
$$;

-- Les rôles d'une personne sur une entreprise (0281), avec une branche de plus : l'intervention donne ceux d'un administrateur.
create or replace function socle.mes_roles(p_entreprise uuid) returns text[]
language sql stable security definer set search_path = pg_catalog, socle as $$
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
    select 'administrateur' where socle.mon_intervention() is not null and plateforme.entreprise_de_l_intervention() = p_entreprise
  ) t
$$;

-- Les personnes dont on lit le nom (0001), avec une branche de plus : celles du support qui ont modifié ce dossier avec l'accord de l'entreprise.
-- Sans elle, ce qu'elles y ont fait n'aurait pas d'auteur, et une session de caisse qu'elles ont ouverte ne se lirait plus.
create or replace function socle.mes_collegues() returns setof uuid
language sql stable security definer set search_path = pg_catalog, socle as $$
  select socle.moi()
  union
  select m.utilisateur from socle.membre m
   where m.entreprise in (select socle.mes_entreprises())
      or m.organisation in (select socle.mes_organisations())
  union
  select a.demandeur from plateforme.acces_support a
   where a.modifier_accorde and a.entreprise in (select socle.mes_entreprises())
$$;

-- ── Ce qui reste au client, tenu par la base ──────────────────────────────────────────────────────────────────────────────────────────────
create function socle.pas_au_support() returns trigger
language plpgsql as $$
begin
  if socle.mon_intervention() is not null then
    perform socle.refus('ce geste reste à l''entreprise : le support de SkanFact ne le fait jamais à sa place');
  end if;
  return coalesce(new, old);
end $$;
create trigger pas_au_support before insert or update or delete on socle.membre for each row execute function socle.pas_au_support();
create trigger pas_au_support before insert or update or delete on socle.invitation for each row execute function socle.pas_au_support();
create trigger pas_au_support before insert or update or delete on socle.mandat for each row execute function socle.pas_au_support();
create trigger pas_au_support before insert or update or delete on socle.cle_api for each row execute function socle.pas_au_support();
create trigger pas_au_support before insert or delete on plateforme.acces_support for each row execute function socle.pas_au_support();
-- Le rendre, seulement : « J'ai fini » raccourcit l'accès, il ne l'étend pas.
create trigger pas_au_support_change before update on plateforme.acces_support for each row
  when (old.clos_le is not distinct from new.clos_le) execute function socle.pas_au_support();

-- ── La trace ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Chaque ligne de la piste d'audit porte l'accès qui l'a permise (rien pour un geste de l'entreprise), d'où qu'elle soit écrite.
alter table socle.audit add column intervention uuid default nullif(current_setting('app.intervention', true), '')::uuid;
create index audit_intervention on socle.audit (intervention) where intervention is not null;

-- Chaque objet du dossier touché pendant un accès : sa partie, sa clé, s'il y était avant que le support y touche, et s'il y est encore. Ni
-- l'ancien contenu, ni le nouveau.
create table plateforme.changement_support (
  acces uuid not null references plateforme.acces_support(id),
  collection text not null,
  cle text not null,
  avant boolean not null,
  apres boolean not null,
  le timestamptz not null,
  primary key (acces, collection, cle)
);
alter table plateforme.changement_support enable row level security;
alter table plateforme.changement_support force row level security;

create function plateforme.noter_changement_support() returns trigger
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  if tg_op = 'UPDATE' and new.contenu is not distinct from old.contenu then return null; end if;
  insert into plateforme.changement_support (acces, collection, cle, avant, apres, le)
    values (socle.mon_intervention(), coalesce(new.collection, old.collection), coalesce(new.cle, old.cle), tg_op <> 'INSERT', tg_op <> 'DELETE', now())
    on conflict (acces, collection, cle) do update set apres = excluded.apres, le = excluded.le;
  return null;
end $$;
create trigger noter_changement_support after insert or update or delete on socle.dossier_v10
  for each row when (socle.mon_intervention() is not null) execute function plateforme.noter_changement_support();

-- Ce qu'on dit au client est ce qui RESTE de l'accès : ajouté, changé ou retiré, une fois par objet. Un import annulé puis refait compte ce
-- qui est là, un article ajouté puis corrigé est un article ajouté, ce qui est venu puis reparti ne se dit pas. Et c'est ce qu'une PERSONNE a
-- changé, pas ce que l'application range d'elle-même en s'ouvrant : à la racine du dossier, une clé qui arrive ou s'en va est son rangement
-- (chaque partie vide y a la sienne), et les compteurs, la version, la corbeille suivent chaque geste. La trace, elle, garde tout.
create function plateforme.changement_a_dire(c plateforme.changement_support) returns text
language sql immutable as $$
  select case
    when not c.avant and not c.apres then null
    when c.collection = '_racine' and (not (c.avant and c.apres) or c.cle in
      ('counters', 'version', 'deleted', 'conflictArchive', 'closureLog', 'questionsCabinet', 'packs', 'demo', 'exemple', 'exportConsole')) then null
    when not c.avant then 'ajoute' when c.apres then 'change' else 'retire' end
$$;

-- ── Ce que le serveur finit après coup ────────────────────────────────────────────────────────────────────────────────────────────────────
-- Un lot de factures confié au serveur se lit une fois la requête finie, au nom de qui l'a demandé (0262). Confié par le support pendant son
-- accès : avec cet accès, tant qu'il court ; ensuite, au nom de la personne de l'entreprise qui l'avait accordé. Le lot a été confié avec son
-- accord, et il arrive dans « À vérifier », où rien ne compte avant que l'entreprise le garde ; sans cela, il se perdait sans un mot.
alter table achats.lecture_attente add column intervention uuid default nullif(current_setting('app.intervention', true), '')::uuid;
create function achats.lecture_au_nom_de(p_id uuid) returns table (personne uuid, intervention uuid)
language sql stable security definer set search_path = pg_catalog, achats as $$
  select case when l.intervention is null or a.ouverte then l.demande_par else a.accorde_par end, case when a.ouverte then l.intervention end
    from achats.lecture_attente l
    left join lateral (select x.accorde_par, plateforme.intervention_ouverte(x, l.demande_par, now() + make_interval(days => socle.decalage_jours())) ouverte
                         from plateforme.acces_support x where x.id = l.intervention) a on true
   where l.id = p_id
$$;

-- ── Demander, répondre, entrer ────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Un accès, comme les deux côtés le lisent (0096), avec ce qu'il permet et ce qui a été fait.
create or replace function plateforme.acces_support_json(a plateforme.acces_support, p_maintenant timestamptz, p_equipe boolean) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select jsonb_build_object('id', a.id, 'entreprise', a.entreprise,
    'etat', plateforme.acces_support_etat(a, p_maintenant),
    'demandeur', (select case when p_equipe then u.nom else split_part(btrim(u.nom), ' ', 1) end from socle.utilisateur u where u.id = a.demandeur),
    -- Le mien (la console) : c'est moi qui lirai, ou qui ai demandé.
    'aMoi', a.demandeur = socle.moi(),
    'demande', (select jsonb_build_object('id', d.id, 'numero', d.numero, 'sujet', d.sujet) from plateforme.demande_support d where d.id = a.demande),
    'motif', a.motif, 'demandeLe', a.demande_le, 'heures', a.heures, 'accordeLe', a.accorde_le, 'fin', a.fin,
    'accordePar', (select u.nom from socle.utilisateur u where u.id = a.accorde_par),
    'refuseLe', a.refuse_le, 'refusePar', (select u.nom from socle.utilisateur u where u.id = a.refuse_par),
    'retireLe', a.retire_le, 'retirePar', (select u.nom from socle.utilisateur u where u.id = a.retire_par),
    'closLe', a.clos_le,
    'modifier', a.modifier, 'modifierAccorde', coalesce(a.modifier_accorde, false),
    'changements', (select coalesce(jsonb_agg(jsonb_build_object('collection', c.collection, 'quoi', c.quoi, 'n', c.n) order by c.n desc, c.collection, c.quoi), '[]'::jsonb)
                      from (select x.collection, plateforme.changement_a_dire(x) quoi, count(*)::int n from plateforme.changement_support x where x.acces = a.id group by 1, 2) c
                     where c.quoi is not null),
    'lectures', (select coalesce(jsonb_agg(jsonb_build_object('page', l.page, 'le', l.lu_le) order by l.lu_le, l.id), '[]'::jsonb)
                   from plateforme.lecture_support l where l.acces = a.id))
$$;

-- Demander l'accès (0096), pour lire ou pour modifier. Modifier : la direction seulement.
drop function plateforme.console_demander_acces(uuid, uuid, text, timestamptz);
create function plateforme.console_demander_acces(p_entreprise uuid, p_demande uuid, p_motif text, p_modifier boolean, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(case when p_modifier then array['direction'] else array['direction', 'support'] end);
  v_motif text := btrim(coalesce(p_motif, '')); v_id uuid; v_numero integer;
begin
  if length(v_motif) < 3 or length(v_motif) > 300 then perform socle.refus('demander l''accès dit pourquoi : de trois à trois cents caractères'); end if;
  if v_motif ~ '[<>]' then perform socle.refus('le motif s''écrit sans les signes < ni >'); end if;
  if not exists (select 1 from socle.entreprise e where e.id = p_entreprise) then perform socle.refus('cette entreprise n''existe pas'); end if;
  if p_demande is not null then
    select d.numero into v_numero from plateforme.demande_support d where d.id = p_demande and d.entreprise = p_entreprise;
    if not found then perform socle.refus('cette demande de support n''est pas celle de cette entreprise'); end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('plateforme.acces_support'), hashtext(p_entreprise::text || socle.moi()::text));
  if exists (select 1 from plateforme.acces_support a where a.entreprise = p_entreprise and a.demandeur = socle.moi()
               and plateforme.acces_support_etat(a, p_maintenant) in ('demande', 'actif')) then
    perform socle.refus('tu as déjà une demande en cours ou un accès actif sur ce dossier');
  end if;
  insert into plateforme.acces_support (entreprise, demandeur, demande, motif, demande_le, modifier)
    values (p_entreprise, socle.moi(), p_demande, v_motif, p_maintenant, p_modifier) returning id into v_id;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, 'support.acces_demander', p_entreprise, v_motif, null,
            jsonb_build_object('acces', v_id, 'demande', p_demande, 'numero', v_numero, 'modifier', p_modifier));
  return v_id;
end $$;

-- Entrer dans le dossier pour le modifier : la session de l'application, à cette entreprise et pour cet accès. Une heure sans rien faire la ferme.
create function plateforme.support_entrer(p_acces uuid, p_jeton_empreinte text, p_ip inet, p_maintenant timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction']); v plateforme.acces_support := plateforme.support_acces_actif(p_acces, 'dashboard', p_maintenant);
begin
  if not plateforme.intervention_ouverte(v, socle.moi(), p_maintenant) then
    perform socle.refus('l''entreprise n''a accordé que la lecture : ouvre son dossier en lecture');
  end if;
  insert into socle.session (utilisateur, jeton_empreinte, ouverte_le, derniere_activite, inaction_max, poste_d_un_autre, ip, intervention)
    values (socle.moi(), p_jeton_empreinte, p_maintenant, p_maintenant, interval '1 hour', true, p_ip, v.id);
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, 'support.acces_entrer', v.entreprise, v.motif, null, jsonb_build_object('acces', v.id, 'fin', v.fin));
  return jsonb_build_object('entreprise', v.entreprise, 'fin', v.fin,
    'nom', (select e.raison_sociale from socle.entreprise e where e.id = v.entreprise),
    'moi', (select u.nom from socle.utilisateur u where u.id = socle.moi()));
end $$;

-- Pendant une intervention, l'écran le dit par la session de l'application (celle de la console peut s'être fermée entre-temps) : la page
-- ouverte, et « J'ai fini ». Ces deux gestes ne servent à personne d'autre.
create function plateforme.acces_de_l_intervention(p_entreprise uuid) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  if plateforme.entreprise_de_l_intervention() is distinct from p_entreprise then
    perform socle.refus('ce geste ne sert qu''au support de SkanFact, pendant un accès que l''entreprise lui a accordé');
  end if;
  return socle.mon_intervention();
end $$;

-- La page ouverte, notée comme celles d'une lecture (0096 : une page relue dans la minute ne se note pas deux fois).
create function plateforme.support_page(p_entreprise uuid, p_page text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_acces uuid := plateforme.acces_de_l_intervention(p_entreprise);
begin
  if p_page is null or p_page !~ '^[a-z][a-z0-9_-]{0,39}$' then perform socle.refus('cette page n''est pas un nom de page'); end if;
  if not exists (select 1 from plateforme.lecture_support l where l.acces = v_acces and l.page = p_page and l.lu_le > p_maintenant - interval '1 minute') then
    insert into plateforme.lecture_support (acces, page, lu_le) values (v_acces, p_page, p_maintenant);
  end if;
end $$;

-- « J'ai fini » : l'accès se rend, et la session tombe avec lui.
create function plateforme.support_rendre(p_entreprise uuid, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_acces uuid := plateforme.acces_de_l_intervention(p_entreprise); v plateforme.acces_support;
begin
  update plateforme.acces_support set clos_le = p_maintenant where id = v_acces returning * into v;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), 'direction', 'support.acces_clore', v.entreprise, v.motif, jsonb_build_object('acces', v.id, 'etat', 'actif'), jsonb_build_object('clos', p_maintenant));
end $$;

-- Accorder (pour 1 à 48 heures) ou refuser une demande d'accès (0096) ; `p_lecture` : n'accorder que la lecture à qui demande à modifier.
drop function plateforme.acces_support_repondre(uuid, uuid, boolean, integer, timestamptz);
create function plateforme.acces_support_repondre(p_entreprise uuid, p_acces uuid, p_accorder boolean, p_heures integer, p_lecture boolean, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v plateforme.acces_support; v_modifier boolean;
begin
  perform plateforme.acces_support_exiger(p_entreprise);
  select * into v from plateforme.acces_support where id = p_acces and entreprise = p_entreprise for update;
  if not found then perform socle.refus('cette demande d''accès n''existe pas'); end if;
  if plateforme.acces_support_etat(v, p_maintenant) <> 'demande' then perform socle.refus('cette demande d''accès a déjà sa réponse'); end if;
  v_modifier := v.modifier and not coalesce(p_lecture, false);
  if p_accorder then
    if p_heures is null or p_heures < 1 or p_heures > 48 then perform socle.refus('un accès s''accorde pour une à quarante-huit heures'); end if;
    update plateforme.acces_support set accorde_le = p_maintenant, accorde_par = socle.moi(), heures = p_heures,
           fin = p_maintenant + make_interval(hours => p_heures), modifier_accorde = v_modifier where id = p_acces;
  else
    update plateforme.acces_support set refuse_le = p_maintenant, refuse_par = socle.moi() where id = p_acces;
  end if;
  -- La trace de l'entreprise (03 § 7) : qui a accordé ou refusé, pour combien d'heures, pour lire ou pour modifier. Le motif reste sur l'accès.
  perform socle.tracer(p_entreprise, 'socle.support.autoriser', 'acces_support', p_acces, jsonb_build_object('etat', 'demande'),
    case when p_accorder then jsonb_build_object('etat', 'accorde', 'heures', p_heures, 'pour', case when v_modifier then 'modification' else 'lecture' end)
         else jsonb_build_object('etat', 'refuse') end);
end $$;

revoke execute on function socle.qui_est(text, timestamptz), socle.pas_au_support(),
  plateforme.intervention_ouverte(plateforme.acces_support, uuid, timestamptz), plateforme.entreprise_de_l_intervention(),
  plateforme.fin_d_intervention(text, timestamptz), plateforme.noter_changement_support(), plateforme.acces_de_l_intervention(uuid),
  plateforme.changement_a_dire(plateforme.changement_support), achats.lecture_au_nom_de(uuid),
  plateforme.support_page(uuid, text, timestamptz), plateforme.support_rendre(uuid, timestamptz),
  plateforme.console_demander_acces(uuid, uuid, text, boolean, timestamptz), plateforme.support_entrer(uuid, text, inet, timestamptz),
  plateforme.acces_support_repondre(uuid, uuid, boolean, integer, boolean, timestamptz) from public;
grant execute on function socle.qui_est(text, timestamptz), plateforme.fin_d_intervention(text, timestamptz), achats.lecture_au_nom_de(uuid),
  plateforme.support_page(uuid, text, timestamptz), plateforme.support_rendre(uuid, timestamptz),
  plateforme.console_demander_acces(uuid, uuid, text, boolean, timestamptz), plateforme.support_entrer(uuid, text, inet, timestamptz),
  plateforme.acces_support_repondre(uuid, uuid, boolean, integer, boolean, timestamptz) to skanfact_app;
