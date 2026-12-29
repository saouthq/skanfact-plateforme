-- 0329 — Un essai ne compte nulle part, et un compte sans entreprise se voit (1.390.485 ; docs/console.md).
--
-- Une organisation rangée avec les tests (0225, 0256) sortait de la liste des clients, des échéances et de la recherche ; ses demandes au support, elles,
-- attendaient encore une réponse, sonnaient la cloche, comptaient dans la mesure, et ses données dans les modules et la facture électronique. Skander, le
-- 29/12/2026 : « Tu peux aussi nettoyer les conversations test du support et tout ce qui est test aussi dans la console. » Une seule question, posée partout :
-- plateforme.de_test. La boîte du support garde les demandes des essais, à part ; la fiche d'un essai montre toujours les siennes.
--
-- Et une personne qui s'inscrit sans créer d'entreprise ne se voyait nulle part (« un autre qui a juste fait son compte ») : la console la montre, avec de quoi
-- lui écrire, ce qu'elle a commencé, et de quoi ranger un compte créé pour essayer.

-- ── De test ? ────────────────────────────────────────────────────────────────────────────────
-- Les entreprises et les cabinets rangés avec les tests. Une liste les écarte d'un coup (« … not in (select t.id from plateforme.clients_de_test() t) ») : posée
-- demande par demande, la même question coûtait quinze fois plus. `de_test` la pose d'UN client.
create function plateforme.clients_de_test() returns table (id uuid)
language sql stable security definer set search_path = pg_catalog, plateforme as $$
  select t.entreprise from plateforme.organisation_test t union all select t.cabinet from plateforme.cabinet_test t
$$;
create function plateforme.de_test(p_entreprise uuid, p_cabinet uuid default null) returns boolean
language sql stable security definer set search_path = pg_catalog, plateforme as $$
  select exists (select 1 from plateforme.clients_de_test() t where t.id in (p_entreprise, p_cabinet))
$$;
revoke execute on function plateforme.clients_de_test(), plateforme.de_test(uuid, uuid) from public;

-- ── Le support ─────────────────────────────────────────────────────────────────────────────────
-- La ligne d'une demande dit si son client est un essai.
create or replace function plateforme.support_ligne(d plateforme.demande_support) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select jsonb_build_object('id', d.id, 'numero', d.numero, 'sujet', d.sujet, 'canal', d.canal, 'ouverteLe', d.ouverte_le,
    'entreprise', jsonb_build_object('id', coalesce(e.id, o.id), 'nom', coalesce(e.raison_sociale, o.nom), 'essai', coalesce(e.essai, false),
      'cabinet', d.cabinet is not null, 'test', plateforme.de_test(d.entreprise, d.cabinet)),
    'demandeur', jsonb_build_object('id', p.id, 'nom', p.nom),
    'noteePar', (select u.nom from socle.utilisateur u where u.id = d.notee_par),
    'suiviePar', (select u.nom from socle.utilisateur u where u.id = d.suivie_par), 'suivieParId', d.suivie_par, 'priorite', d.priorite,
    'technique', case when d.technique_le is null then null else jsonb_build_object('le', d.technique_le, 'motif', d.technique_motif) end,
    'report', case when d.reportee_au is null then null else jsonb_build_object('au', d.reportee_au, 'le', d.reportee_le, 'motif', d.reportee_motif,
      'par', (select u.nom from socle.utilisateur u where u.id = d.reportee_par)) end,
    'dernierClientLe', (select max(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'client'),
    -- 0124 (l'audit C08) : le premier mot du client resté sans réponse — après notre dernier mot, et (s'il a réécrit pendant
    -- l'attente de la technique) après le début de cette attente. Une relance du client ne remet rien à zéro.
    'attendClientLe', (select min(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'client'
        and m.ecrit_le > coalesce((select max(e.ecrit_le) from plateforme.message_support e where e.demande = d.id and e.cote = 'equipe'), '-infinity')),
    'attendClientApresTechniqueLe', (select min(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'client'
        and m.ecrit_le > greatest(coalesce((select max(e.ecrit_le) from plateforme.message_support e where e.demande = d.id and e.cote = 'equipe'), '-infinity'),
                                  coalesce(d.technique_le, '-infinity'))),
    'dernierEquipeLe', (select max(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'equipe'),
    'dernierCote', (select m.cote from plateforme.message_support m where m.demande = d.id order by m.ecrit_le desc, m.id desc limit 1),
    'messages', (select count(*) from plateforme.message_support m where m.demande = d.id),
    -- 0126 : l'incident auquel elle est liée, et la version qui la corrige.
    'incident', (select jsonb_build_object('id', i.id, 'ref', plateforme.ref_incident(i.id), 'titre', i.titre, 'gravite', i.gravite, 'closLe', i.clos_le)
                   from plateforme.service_incident i where i.id = d.incident),
    'correction', case when d.correction is null then null else jsonb_build_object('version', d.correction, 'le', d.correction_le) end,
    'close', case when d.close_le is null then null else jsonb_build_object('le', d.close_le, 'cote', d.close_cote,
               'par', (select u.nom from socle.utilisateur u where u.id = d.close_par), 'motif', d.close_motif) end)
    from socle.utilisateur p left join socle.entreprise e on e.id = d.entreprise left join socle.organisation o on o.id = d.cabinet
   where p.id = d.demandeur
$$;

-- La boîte : les demandes des essais n'attendent personne. Elles se lisent à part (`essais`, ouvertes et closes, la dernière qui a bougé d'abord), et ne comptent
-- ni dans les ouvertes ni dans les closes. Sur la fiche d'un client (`p_entreprise`), les siennes, essai ou pas.
create or replace function plateforme.console_support(p_entreprise uuid, p_demande uuid, p_closes_debut integer default 0) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return jsonb_build_object(
    'ouvertes', (select coalesce(jsonb_agg(plateforme.support_ligne(d) order by d.ouverte_le, d.id), '[]'::jsonb)
                   from plateforme.demande_support d where d.close_le is null and case when p_entreprise is null then coalesce(d.entreprise, d.cabinet) not in (select t.id from plateforme.clients_de_test() t) else d.entreprise = p_entreprise end),
    'closes', (select coalesce(jsonb_agg(plateforme.support_ligne(d) order by d.close_le desc, d.id desc), '[]'::jsonb)
                 from plateforme.demande_support d
                where d.id in (select c.id from plateforme.demande_support c
                                where c.close_le is not null and case when p_entreprise is null then coalesce(c.entreprise, c.cabinet) not in (select t.id from plateforme.clients_de_test() t) else c.entreprise = p_entreprise end
                                order by c.close_le desc, c.id desc offset greatest(coalesce(p_closes_debut, 0), 0) limit 50)),
    -- Ceux à qui une demande se confie : l'équipe qui répond au support (la direction et le support).
    'equipe', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nom', u.nom, 'role', e.role) order by e.role, u.nom, u.id), '[]'::jsonb)
                 from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur where e.actif and e.role in ('direction', 'support')),
    'nCloses', (select count(*) from plateforme.demande_support c
                 where c.close_le is not null and case when p_entreprise is null then coalesce(c.entreprise, c.cabinet) not in (select t.id from plateforme.clients_de_test() t) else c.entreprise = p_entreprise end),
    'nEssais', case when p_entreprise is null then (select count(*) from plateforme.demande_support c where coalesce(c.entreprise, c.cabinet) in (select t.id from plateforme.clients_de_test() t)) else 0 end,
    'essais', case when p_entreprise is null then (select coalesce(jsonb_agg(plateforme.support_ligne(d) order by x.bouge desc, d.id desc), '[]'::jsonb) from (
        select c.id, coalesce(c.close_le, (select max(m.ecrit_le) from plateforme.message_support m where m.demande = c.id), c.ouverte_le) bouge
          from plateforme.demande_support c where coalesce(c.entreprise, c.cabinet) in (select t.id from plateforme.clients_de_test() t) order by bouge desc, c.id desc limit 50) x
        join plateforme.demande_support d on d.id = x.id) else '[]'::jsonb end,
    'demande', (select jsonb_build_object('ligne', plateforme.support_ligne(d), 'version', d.version, 'page', d.page,
                  -- La personne, comme la liste fermée la dit (10 § 4) : son nom, son adresse, ses rôles ; jamais son téléphone.
                  'personne', jsonb_build_object('nom', p.nom, 'email', p.email,
                    'roles', (select coalesce(to_jsonb(m.roles), '[]'::jsonb) from socle.membre m
                               where m.utilisateur = p.id and (m.entreprise = d.entreprise or m.organisation = d.cabinet) order by m.actif desc limit 1)),
                  'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'cote', m.cote, 'texte', m.texte, 'article', m.article,
                                 'le', m.ecrit_le, 'nom', u.nom, 'notePar', (select n.nom from socle.utilisateur n where n.id = m.note_par))
                                 order by m.ecrit_le, m.id), '[]'::jsonb)
                                 from plateforme.message_support m join socle.utilisateur u on u.id = m.auteur where m.demande = d.id))
                  from plateforme.demande_support d join socle.utilisateur p on p.id = d.demandeur where d.id = p_demande));
end
$$;

-- Chercher trouve aussi celles des essais, après les autres.
create or replace function plateforme.console_chercher_demandes(p_texte text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_brut text := btrim(coalesce(p_texte, ''));
  v_mots text[] := array(select m from regexp_split_to_table(btrim(messagerie.plier(v_brut)), '\s+') m where m <> '');
  v_numero int := case when v_brut ~* '^s?\s*-?\s*0*\d{1,7}$' then regexp_replace(v_brut, '\D', '', 'g')::int end;
begin
  if length(v_brut) < 2 and v_numero is null then return jsonb_build_object('n', 0, 'lignes', '[]'::jsonb); end if;
  return (with trouvees as materialized (
      select d.id, d.close_le, d.ouverte_le, plateforme.de_test(d.entreprise, d.cabinet) test from plateforme.demande_support d join socle.utilisateur p on p.id = d.demandeur
        left join socle.entreprise e on e.id = d.entreprise left join socle.organisation o on o.id = d.cabinet
        -- Plié une fois par demande, quel que soit le nombre de mots tapés.
        cross join lateral (select messagerie.plier(concat_ws(' ', d.sujet, p.nom, e.raison_sociale, o.nom,
            (select string_agg(m.texte, ' ') from plateforme.message_support m where m.demande = d.id))) texte offset 0) z
       where d.numero = v_numero or (cardinality(v_mots) > 0 and (select bool_and(position(q in z.texte) > 0) from unnest(v_mots) q)))
    select jsonb_build_object('n', (select count(*) from trouvees), 'lignes', (select coalesce(jsonb_agg(plateforme.support_ligne(d) || jsonb_build_object('extrait',
          (select substring(m.texte from greatest(1, c.ici - 60) for 170) from plateforme.message_support m
             cross join lateral (select count(*) n, min(position(q in messagerie.plier(m.texte))) ici from unnest(v_mots) q where position(q in messagerie.plier(m.texte)) > 0) c
            where m.demande = d.id and c.n > 0 order by c.n desc, m.ecrit_le, m.id limit 1)) order by x.rang), '[]'::jsonb)
        from (select t.id, row_number() over (order by t.test, (t.close_le is not null), coalesce(t.close_le, t.ouverte_le) desc, t.id) rang from trouvees t) x
        join plateforme.demande_support d on d.id = x.id where x.rang <= 50)));
end $$;

-- ── La cloche et l'e-mail de l'équipe ──────────────────────────────────────────────────────────
-- Une demande d'un essai, ou une ligne confiée qui le concerne, ne sonne plus.
create or replace function plateforme.avis_de(p_qui uuid, p_role text, p_maintenant timestamptz)
returns table (cle text, sorte text, le timestamptz, depuis timestamptz, demande uuid, numero int, urgente boolean, client uuid, cabinet boolean, nom text, par text, sujet text, repere text)
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  with d as materialized (
    select d.id, d.numero, d.priorite = 'urgente' urgente, d.suivie_par, d.sujet, coalesce(d.entreprise, d.cabinet) client, d.cabinet is not null cabinet,
           coalesce(e.raison_sociale, o.nom) nom, p.nom personne, d.reportee_au
      from plateforme.demande_support d join socle.utilisateur p on p.id = d.demandeur
      left join socle.entreprise e on e.id = d.entreprise left join socle.organisation o on o.id = d.cabinet
     where d.close_le is null and p_role in ('direction', 'support') and coalesce(d.entreprise, d.cabinet) not in (select t.id from plateforme.clients_de_test() t))
  select 'client:' || a.id, 'client', m.ecrit_le, a.ecrit_le, d.id, d.numero, d.urgente, d.client, d.cabinet, d.nom, d.personne, d.sujet, null::text
    from d
    cross join lateral (select x.cote, x.note_par, x.ecrit_le from plateforme.message_support x where x.demande = d.id order by x.ecrit_le desc, x.id desc limit 1) m
    cross join lateral (select x.id, x.ecrit_le from plateforme.message_support x where x.demande = d.id and x.cote = 'client'
        and x.ecrit_le > coalesce((select max(y.ecrit_le) from plateforme.message_support y where y.demande = d.id and y.cote = 'equipe'), '-infinity') order by x.ecrit_le, x.id limit 1) a
   where m.cote = 'client' and m.note_par is distinct from p_qui and (d.suivie_par is null or d.suivie_par = p_qui)
     and (d.reportee_au is null or d.reportee_au <= (p_maintenant at time zone 'Africa/Tunis')::date) and m.ecrit_le > p_maintenant - interval '14 days'
  union all
  select 'confie:' || g.id, 'confie', g.le, g.le, d.id, d.numero, d.urgente, d.client, d.cabinet, d.nom, u.nom, d.sujet, null
    from d
    cross join lateral (select x.id, x.le, x.qui from (
        select g.id, g.le, g.qui from plateforme.geste_console g where g.geste like 'support.%' and g.geste = 'support.confiee' and coalesce(g.apres ->> 'demande', g.avant ->> 'demande') = d.id::text
        union all
        select g.id, g.le, g.qui from plateforme.geste_console g where g.geste = 'equipe.releve' and g.le > p_maintenant - interval '14 days' and g.avant -> 'demandes' @> to_jsonb(d.id::text)) x
      order by x.le desc, x.id desc limit 1) g
    join socle.utilisateur u on u.id = g.qui
   where d.suivie_par = p_qui and g.qui <> p_qui and g.le > p_maintenant - interval '14 days' and (d.reportee_au is null or d.reportee_au <= (p_maintenant at time zone 'Africa/Tunis')::date)
     and not exists (select 1 from plateforme.message_support m where m.demande = d.id and m.cote = 'equipe' and m.auteur = p_qui and m.ecrit_le > g.le)
  union all
  select 'tache:' || t.repere || ':' || extract(epoch from t.confiee_le)::bigint, 'confie', t.confiee_le, t.confiee_le, null, null, false, e.id, false, e.raison_sociale, u.nom, null, t.repere
    from plateforme.console_tache t join socle.utilisateur u on u.id = t.confiee_par left join socle.entreprise e on e.id = plateforme.tache_entreprise(t.repere)
   where t.confiee_a = p_qui and t.confiee_par <> p_qui and t.confiee_le > p_maintenant - interval '14 days' and not plateforme.de_test(e.id)
  union all
  select 'inscrit:' || e.id, 'inscrit', e.cree_le, e.cree_le, null, null, false, e.id, false, e.raison_sociale, null, null, null
    from socle.entreprise e where p_role = 'direction' and not e.essai and e.tenue_par is null and e.cree_le > p_maintenant - interval '14 days'
     and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
  union all
  select 'inscrit:' || o.id, 'inscrit', o.cree_le, o.cree_le, null, null, false, o.id, true, o.nom, null, null, null
    from socle.organisation o where p_role = 'direction' and o.type = 'cabinet' and o.cree_le > p_maintenant - interval '14 days'
     and not exists (select 1 from plateforme.cabinet_test t where t.cabinet = o.id)
  union all
  select 'offre:' || c.entreprise || ':' || extract(epoch from c.le)::bigint, 'offre', c.le, c.le, null, null, false, e.id, false, e.raison_sociale, null, null, null
    from (select distinct on (x.entreprise) x.entreprise, x.le from plateforme.offre_choisie x order by x.entreprise, x.le desc) c join socle.entreprise e on e.id = c.entreprise
   where p_role = 'direction' and not e.essai and c.le > p_maintenant - interval '14 days' and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
$$;

-- ── Les chiffres ───────────────────────────────────────────────────────────────────────────────
-- La mesure du support : sans les essais, et avec les demandes des cabinets, qui n'y étaient pas (0206 : leur demande n'a pas d'entreprise).
create or replace function plateforme.console_mesure(p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction']);
  if p_jour is null then perform socle.refus('le jour de la mesure manque'); end if;
  return jsonb_build_object(
    -- Les pièces émises ces trente derniers jours, aujourd'hui compris, par entreprise (celles qui en ont).
    'piecesTrente', (select coalesce(jsonb_object_agg(x.entreprise, x.n), '{}'::jsonb) from (
        select p.entreprise, count(*) n from ventes.piece p join socle.entreprise e on e.id = p.entreprise
         where not e.essai and e.id not in (select t.id from plateforme.clients_de_test() t) and p.statut = 'emise' and (p.emise_le at time zone e.fuseau)::date between p_jour - 29 and p_jour
         group by p.entreprise) x),
    -- Les demandes de support ouvertes depuis le premier jour du mois d'avant : quand, sa priorité, sa première réponse.
    -- Une demande notée par l'équipe (reçue ailleurs) compte comme les autres : elle attend aussi sa réponse.
    'demandes', (select coalesce(jsonb_agg(jsonb_build_object('ouverteLe', d.ouverte_le, 'priorite', d.priorite,
                    'reponduLe', (select min(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'equipe'),
                    'closeLe', d.close_le) order by d.ouverte_le), '[]'::jsonb)
                   from plateforme.demande_support d left join socle.entreprise e on e.id = d.entreprise
                  where not coalesce(e.essai, false) and coalesce(d.entreprise, d.cabinet) not in (select t.id from plateforme.clients_de_test() t) and d.ouverte_le >= (date_trunc('month', p_jour) - interval '1 month')),
    -- 0124 (l'audit C12) : les demandes ouvertes aujourd'hui, quel que soit leur âge, lues comme la file du Support les lit
    -- (plateforme.support_ligne) : l'attente actuelle est la sienne, au même chiffre.
    'ouvertes', (select coalesce(jsonb_agg(plateforme.support_ligne(d) order by d.ouverte_le, d.id), '[]'::jsonb)
                   from plateforme.demande_support d left join socle.entreprise e on e.id = d.entreprise
                  where not coalesce(e.essai, false) and coalesce(d.entreprise, d.cabinet) not in (select t.id from plateforme.clients_de_test() t) and d.close_le is null),
    -- Les urgentes depuis toujours (une panne bloquante est rare : son compte se lit depuis l'ouverture).
    'urgentes', (select coalesce(jsonb_agg(jsonb_build_object('ouverteLe', d.ouverte_le,
                    'reponduLe', (select min(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'equipe'), 'closeLe', d.close_le)
                    order by d.ouverte_le), '[]'::jsonb)
                   from plateforme.demande_support d left join socle.entreprise e on e.id = d.entreprise
                  where not coalesce(e.essai, false) and coalesce(d.entreprise, d.cabinet) not in (select t.id from plateforme.clients_de_test() t) and d.priorite = 'urgente'));
end $$;

-- Les modules : combien d'entreprises une ouverture progressive touche, combien ont des données dans un module, qui s'est porté volontaire. Ni un essai rangé, ni
-- l'entreprise d'essai qu'on ouvre pour découvrir SkanFact.
create or replace function plateforme.console_progressif(p_module text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return (select jsonb_build_object('total', count(*),
      'p10', count(*) filter (where e.volontaire_beta is not null or plateforme.rang_module(p_module, e.id) < 10),
      'p25', count(*) filter (where e.volontaire_beta is not null or plateforme.rang_module(p_module, e.id) < 25),
      'p50', count(*) filter (where e.volontaire_beta is not null or plateforme.rang_module(p_module, e.id) < 50),
      'p75', count(*) filter (where e.volontaire_beta is not null or plateforme.rang_module(p_module, e.id) < 75))
    from socle.entreprise e where not e.essai and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id));
end $$;

create or replace function plateforme.console_modules_donnees(p_parties jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return coalesce((select jsonb_object_agg(m.key, (select count(distinct d.entreprise) from socle.dossier_v10 d join socle.entreprise e on e.id = d.entreprise
      where d.collection in (select jsonb_array_elements_text(m.value)) and not e.essai and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)))
    from jsonb_each(p_parties) m), '{}'::jsonb);
end $$;

create or replace function plateforme.console_volontaires() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return jsonb_build_object('n', (select count(*) from socle.entreprise e where e.volontaire_beta is not null and e.id not in (select t.id from plateforme.clients_de_test() t)),
    'noms', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nom', raison_sociale, 'depuis', volontaire_beta) order by volontaire_beta desc)
      from (select id, raison_sociale, volontaire_beta from socle.entreprise e where e.volontaire_beta is not null and e.id not in (select t.id from plateforme.clients_de_test() t) order by volontaire_beta desc limit 50) v), '[]'::jsonb));
end $$;

-- La facture électronique : les fichiers écrits par un essai ne disent rien des clients.
create or replace function plateforme.console_formats() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return jsonb_build_object(
    -- Soumises : la case « Mon entreprise est soumise à la facture électronique » de leur fiche (brique 80).
    'soumises', (select count(*) from socle.dossier_v10 d join socle.entreprise e on e.id = d.entreprise
                  where not e.essai and e.id not in (select t.id from plateforme.clients_de_test() t) and d.collection = '_racine' and d.cle = 'company' and d.contenu->'efacture' = 'true'::jsonb),
    -- Les fichiers TEIF écrits à l'émission, chez combien d'entreprises, le dernier, et la version de chacun.
    'fichiers', (select jsonb_build_object('n', count(*), 'entreprises', count(distinct f.entreprise), 'dernier', max(f.ecrit_le))
                   from ventes.efacture f join socle.entreprise e on e.id = f.entreprise where not e.essai and e.id not in (select t.id from plateforme.clients_de_test() t)),
    'versions', (select coalesce(jsonb_agg(jsonb_build_object('version', v.version, 'n', v.n) order by v.version desc), '[]'::jsonb)
                   from (select f.version, count(*) n from ventes.efacture f join socle.entreprise e on e.id = f.entreprise
                          where not e.essai and e.id not in (select t.id from plateforme.clients_de_test() t) group by f.version) v),
    -- Écrits et pas encore signés ; signés (et le dernier).
    'aSigner', (select count(*) from ventes.efacture f join socle.entreprise e on e.id = f.entreprise
                 where not e.essai and e.id not in (select t.id from plateforme.clients_de_test() t) and not exists (select 1 from ventes.efacture_signee s where s.piece = f.piece)),
    'signees', (select jsonb_build_object('n', count(*), 'dernier', max(s.signe_le))
                  from ventes.efacture_signee s join socle.entreprise e on e.id = s.entreprise where not e.essai and e.id not in (select t.id from plateforme.clients_de_test() t)),
    -- L'envoi à la TTN, comme la liste des factures le dit à l'entreprise (brique 139) : signée sans envoi, en route,
    -- retenue (un compte absent ou refusé, une panne : la pièce attend avec son motif), déposée, acceptée, refusée.
    'ttn', (select jsonb_build_object(
              'sansEnvoi', (select count(*) from ventes.efacture_signee s join socle.entreprise x on x.id = s.entreprise
                             where not x.essai and x.id not in (select t.id from plateforme.clients_de_test() t) and not exists (select 1 from ventes.envoi_ttn t where t.piece = s.piece)),
              'enRoute', count(*) filter (where t.statut = 'a_envoyer' and t.motif is null),
              'retenues', count(*) filter (where t.statut = 'a_envoyer' and t.motif is not null),
              'deposees', count(*) filter (where t.statut = 'deposee'),
              'acceptees', count(*) filter (where t.statut = 'acceptee'),
              'refusees', count(*) filter (where t.statut = 'refusee'),
              'derniereAcceptee', max(t.accepte_le))
            from ventes.envoi_ttn t join socle.entreprise e on e.id = t.entreprise where not e.essai and e.id not in (select t.id from plateforme.clients_de_test() t))
  );
end $$;

-- Les évolutions demandées : un client compte une fois, entreprise ou cabinet ; un essai, jamais.
create or replace function plateforme.console_evolutions() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(x.v order by x.clients desc, x.demandes desc, x.derniere desc nulls last, x.titre), '[]'::jsonb) from (
    select lower(e.titre) titre, c.clients, c.demandes, c.derniere, jsonb_build_object(
      'id', e.id, 'titre', e.titre, 'description', e.description, 'etat', e.etat, 'version', e.version, 'raison', e.raison,
      'noteeLe', e.notee_le, 'noteePar', (select u.nom from socle.utilisateur u where u.id = e.notee_par),
      'decideeLe', e.decidee_le, 'decideePar', (select u.nom from socle.utilisateur u where u.id = e.decidee_par),
      'clients', c.clients, 'demandes', c.demandes, 'derniere', c.derniere,
      'liste', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'numero', d.numero, 'sujet', d.sujet, 'ouverteLe', d.ouverte_le,
                  'entreprise', jsonb_build_object('id', coalesce(s.id, o.id), 'nom', coalesce(s.raison_sociale, o.nom))) order by d.ouverte_le desc), '[]'::jsonb)
                from (select d2.* from plateforme.evolution_demande l2 join plateforme.demande_support d2 on d2.id = l2.demande
                       where l2.evolution = e.id and coalesce(d2.entreprise, d2.cabinet) not in (select t.id from plateforme.clients_de_test() t) order by d2.ouverte_le desc limit 20) d
                  left join socle.entreprise s on s.id = d.entreprise left join socle.organisation o on o.id = d.cabinet)) v
      from plateforme.evolution e
      cross join lateral (select count(distinct coalesce(d.entreprise, d.cabinet))::int clients, count(*)::int demandes, max(d.ouverte_le) derniere
                            from plateforme.evolution_demande l join plateforme.demande_support d on d.id = l.demande
                           where l.evolution = e.id and coalesce(d.entreprise, d.cabinet) not in (select t.id from plateforme.clients_de_test() t)) c) x);
end $$;

-- L'argent : la contestation et la sortie d'un essai n'attendent personne. Sur sa fiche, elles se lisent.
create or replace function plateforme.console_contestations(p_maintenant timestamptz, p_entreprise uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'facture', f.id, 'piece', f.piece_v10, 'numero', p.numero_texte, 'net', p.net_a_payer::text, 'timbre', p.timbre::text,
      'entreprise', jsonb_build_object('id', e.id, 'nom', e.raison_sociale),
      'canal', c.canal, 'dit', c.dit, 'ouverteLe', c.ouverte_le, 'ouvertePar', (select u.nom from socle.utilisateur u where u.id = c.ouverte_par),
      'close', case when c.close_le is null then null else jsonb_build_object('le', c.close_le, 'issue', c.issue, 'reference', c.reference,
                 'motif', c.close_motif, 'par', (select u.nom from socle.utilisateur u where u.id = c.close_par),
                 'montant', c.montant::text, 'rembourseLe', c.rembourse_le,
                 'rembourseNote', case when c.issue = 'remboursement' and p.id is not null then plateforme.rembourse_sur(p.id)::text end) end)
      order by (c.close_le is null) desc, coalesce(c.close_le, c.ouverte_le) desc), '[]'::jsonb)
    from plateforme.contestation c
    join plateforme.facture_abonnement f on f.id = c.facture
    join socle.entreprise e on e.id = c.entreprise
    left join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'
   where case when p_entreprise is null then (c.close_le is null or c.close_le >= p_maintenant - interval '90 days') and c.entreprise not in (select t.id from plateforme.clients_de_test() t)
              else c.entreprise = p_entreprise end);
end $$;

create or replace function plateforme.console_sorties(p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction']);
  return (select coalesce(jsonb_agg(plateforme.sortie_lue(s, p_jour) || jsonb_build_object('entreprise', jsonb_build_object('id', e.id, 'nom', e.raison_sociale))
                                    order by s.ouverte_le), '[]'::jsonb)
            from plateforme.sortie s join socle.entreprise e on e.id = s.entreprise where s.close_le is null and s.entreprise not in (select t.id from plateforme.clients_de_test() t));
end $$;

-- ── Les comptes sans entreprise ────────────────────────────────────────────────────────────────
-- Un compte créé pour essayer se range, comme une organisation (0225) : il sort de la liste, rien ne s'efface, et il se remet.
create table plateforme.compte_test (
  utilisateur uuid primary key references socle.utilisateur(id) on delete cascade,
  motif text not null check (length(btrim(motif)) between 3 and 500),
  le timestamptz not null,
  par uuid not null references socle.utilisateur(id)
);
alter table plateforme.compte_test enable row level security;
alter table plateforme.compte_test force row level security;

-- Qui a un compte et n'est dans aucune entreprise ni aucun cabinet : jamais rien créé, ou parti de la sienne. L'entreprise d'essai qu'on ouvre pour découvrir n'en
-- est pas une. Ni l'équipe de SkanFact, ni un compte effacé, ni un compte rangé. La liste et la recherche du haut lisent cette seule fonction.
create function plateforme.comptes_sans_entreprise() returns table (id uuid)
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select u.id from socle.utilisateur u
   where u.email not like 'efface-%@efface.invalid'
     and not exists (select 1 from plateforme.equipe q where q.utilisateur = u.id)
     and not exists (select 1 from plateforme.compte_test t where t.utilisateur = u.id)
     and not exists (select 1 from socle.membre m left join socle.entreprise e on e.id = m.entreprise
                      where m.utilisateur = u.id and m.actif and (m.organisation is not null or not e.essai))
$$;
revoke execute on function plateforme.comptes_sans_entreprise() from public;

-- Les derniers inscrits d'abord. De chacun : de quoi le joindre (son téléphone seulement s'il l'a vérifié), et où il s'est arrêté — son adresse pas vérifiée,
-- l'entreprise d'essai ouverte, une invitation qui l'attend, un accès qu'il a demandé, l'entreprise dont il est parti.
create function plateforme.console_comptes(p_texte text, p_debut integer, p_combien integer, p_maintenant timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_brut text := btrim(coalesce(p_texte, ''));
  v_mots text[] := array(select m from regexp_split_to_table(btrim(messagerie.plier(v_brut)), '\s+') m where m <> '');
  v_chiffres text := case when v_brut ~ '^[\d\s+().-]+$' then regexp_replace(regexp_replace(v_brut, '\D', '', 'g'), '^00', '') else '' end;
begin
  return (with ceux as materialized (
      select u.id, u.nom, u.email, u.telephone, u.telephone_verifie_le, u.adresse_verifiee_le, u.cree_le from plateforme.comptes_sans_entreprise() s join socle.utilisateur u on u.id = s.id
       where cardinality(v_mots) = 0
          or (length(v_chiffres) >= 4 and u.telephone_verifie_le is not null and position(v_chiffres in regexp_replace(coalesce(u.telephone, ''), '\D', '', 'g')) > 0)
          or (v_chiffres = '' and (select bool_and(position(q in messagerie.plier(u.nom || ' ' || u.email)) > 0) from unnest(v_mots) q)))
    select jsonb_build_object('n', (select count(*) from ceux), 'lignes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', u.id, 'nom', u.nom, 'email', u.email, 'telephone', case when u.telephone_verifie_le is not null then u.telephone end,
        'inscritLe', u.cree_le, 'verifieLe', u.adresse_verifiee_le,
        'vuLe', (select max(s.derniere_activite) from socle.session s where s.utilisateur = u.id),
        'essaiLe', (select min(e.cree_le) from socle.membre m join socle.entreprise e on e.id = m.entreprise where m.utilisateur = u.id and m.actif and e.essai),
        'invite', (select jsonb_build_object('chez', coalesce(e.raison_sociale, o.nom), 'le', i.cree_le) from socle.invitation i
                     left join socle.entreprise e on e.id = i.entreprise left join socle.organisation o on o.id = i.organisation
                    where lower(i.email) = lower(u.email) and i.acceptee_le is null and i.annulee_le is null and i.expire_le > p_maintenant
                    order by i.cree_le desc, i.id desc limit 1),
        'demande', (select jsonb_build_object('chez', e.raison_sociale, 'le', a.cree_le) from socle.demande_acces a join socle.entreprise e on e.id = a.entreprise
                     where a.demandeur = u.id and a.etat = 'attente' order by a.cree_le desc, a.id desc limit 1),
        'etaitChez', (select coalesce(e.raison_sociale, o.nom) from socle.membre m
                        left join socle.entreprise e on e.id = m.entreprise left join socle.organisation o on o.id = m.organisation
                       where m.utilisateur = u.id and not m.actif and not coalesce(e.essai, false) order by m.depuis desc, m.id desc limit 1))
        order by u.cree_le desc, u.id desc), '[]'::jsonb)
      from (select * from ceux order by cree_le desc, id desc offset greatest(coalesce(p_debut, 0), 0) limit least(greatest(coalesce(p_combien, 25), 0), 100)) u)));
end $$;

create function plateforme.console_classer_compte_test(p_compte uuid, p_motif text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction']); v_nom text;
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  perform plateforme.motif_sans_secret(p_motif);
  select u.nom into v_nom from socle.utilisateur u where u.id = p_compte for update;
  if not found then perform socle.refus('ce compte n''existe pas'); end if;
  if exists (select 1 from plateforme.compte_test t where t.utilisateur = p_compte) then
    perform socle.refus('ce compte est déjà rangé avec les organisations de test');
  end if;
  if not exists (select 1 from plateforme.comptes_sans_entreprise() s where s.id = p_compte) then
    perform socle.refus('cette personne a une entreprise : c''est son entreprise qui se range avec les tests');
  end if;
  insert into plateforme.compte_test (utilisateur, motif, le, par) values (p_compte, btrim(p_motif), p_maintenant, socle.moi());
  insert into plateforme.geste_console (qui, role, geste, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.compte_classe', btrim(p_motif), null, jsonb_build_object('compte', p_compte, 'nom', v_nom));
end $$;

create function plateforme.console_declasser_compte_test(p_compte uuid, p_motif text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction']);
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  perform plateforme.motif_sans_secret(p_motif);
  delete from plateforme.compte_test where utilisateur = p_compte;
  if not found then perform socle.refus('ce compte n''est pas rangé avec les organisations de test'); end if;
  insert into plateforme.geste_console (qui, role, geste, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.compte_remis', btrim(p_motif), null, jsonb_build_object('compte', p_compte, 'nom', (select u.nom from socle.utilisateur u where u.id = p_compte)));
end $$;

-- La liste à part : les entreprises, les cabinets, puis les comptes.
create or replace function plateforme.console_organisations_test() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return coalesce((select jsonb_agg(x.o order by x.rang, x.nom, x.id) from (
      select 1 as rang, e.raison_sociale as nom, t.entreprise as id,
             jsonb_build_object('id', t.entreprise, 'sorte', 'entreprise', 'nom', e.raison_sociale, 'motif', t.motif, 'le', t.le,
               'par', (select u.nom from socle.utilisateur u where u.id = t.par)) as o
        from plateforme.organisation_test t join socle.entreprise e on e.id = t.entreprise
      union all
      select 2, o.nom, t.cabinet,
             jsonb_build_object('id', t.cabinet, 'sorte', 'cabinet', 'nom', o.nom, 'motif', t.motif, 'le', t.le,
               'par', (select u.nom from socle.utilisateur u where u.id = t.par))
        from plateforme.cabinet_test t join socle.organisation o on o.id = t.cabinet
      union all
      select 3, u.nom, t.utilisateur,
             jsonb_build_object('id', t.utilisateur, 'sorte', 'compte', 'nom', u.nom, 'email', u.email, 'motif', t.motif, 'le', t.le,
               'par', (select p.nom from socle.utilisateur p where p.id = t.par))
        from plateforme.compte_test t join socle.utilisateur u on u.id = t.utilisateur) x), '[]'::jsonb);
end $$;

-- ── Trouver n'importe quoi ─────────────────────────────────────────────────────────────────────
-- Une personne sans entreprise se trouve aussi (`comptes`) : elle appelle parce qu'elle n'arrive pas à commencer. La demande d'un essai ne sort plus qu'à son
-- numéro, tapé en entier.
create or replace function plateforme.console_chercher(p_texte text, p_combien int) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_brut text := btrim(coalesce(p_texte, ''));
  v_mots text[] := array(select m from regexp_split_to_table(btrim(messagerie.plier(v_brut)), '\s+') m where m <> '');
  -- Un téléphone se tape avec ou sans indicatif, avec des espaces : seuls ses chiffres comptent. En dessous de quatre, tout répondrait.
  v_chiffres text := regexp_replace(regexp_replace(v_brut, '\D', '', 'g'), '^00', '');
  v_que_des_chiffres boolean := v_brut ~ '^[\d\s+().-]+$';
  v_demande int := case when v_brut ~* '^s?\s*-?\s*0*\d{1,7}$' then regexp_replace(v_brut, '\D', '', 'g')::int end;
  v_n int := least(greatest(coalesce(p_combien, 6), 1), 20);
  v_editeur uuid;
begin
  if length(v_brut) < 2 then return jsonb_build_object('personnes', '[]'::jsonb, 'comptes', '[]'::jsonb, 'demandes', '[]'::jsonb, 'pieces', '[]'::jsonb); end if;
  select d.entreprise into v_editeur from plateforme.editeur d;
  return jsonb_build_object(
    'personnes', (select coalesce(jsonb_agg(x.v order by x.rang, x.nom, x.chez), '[]'::jsonb) from (
        select p.nom, p.chez, case when p.par_telephone then 0 else 1 end rang, jsonb_build_object(
            'nom', p.nom, 'email', p.email, 'par', case when p.par_telephone then 'telephone' else 'nom' end,
            'telephone', case when p.proprietaire then p.telephone end, 'proprietaire', p.proprietaire,
            'entreprise', jsonb_build_object('id', p.id, 'nom', p.chez, 'cabinet', p.cabinet)) v
          from (select u.nom, u.email, u.telephone, coalesce(e.id, o.id) id, coalesce(e.raison_sociale, o.nom) chez, e.id is null cabinet,
                       'proprietaire' = any(m.roles) proprietaire,
                       length(v_chiffres) >= 4 and v_que_des_chiffres and u.telephone_verifie_le is not null
                         and position(v_chiffres in regexp_replace(coalesce(u.telephone, ''), '\D', '', 'g')) > 0 par_telephone,
                       (select bool_and(position(q in z.texte) > 0) from unnest(v_mots) q) par_nom
                  from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
                  -- Plié une fois par personne, quel que soit le nombre de mots tapés (« offset 0 » le garde calculé une seule fois).
                  cross join lateral (select case when v_que_des_chiffres then '' else messagerie.plier(u.nom || ' ' || u.email) end texte offset 0) z
                  left join socle.entreprise e on e.id = m.entreprise
                  left join socle.organisation o on o.id = m.organisation and o.type = 'cabinet'
                 where m.actif and (e.id is not null or o.id is not null) and coalesce(not e.essai, true)
                   and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
                   and not exists (select 1 from plateforme.cabinet_test t where t.cabinet = o.id)) p
         where p.par_telephone or p.par_nom
         order by rang, p.nom, p.chez limit v_n) x),
    'comptes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nom', x.nom, 'email', x.email, 'telephone', x.telephone, 'inscritLe', x.cree_le) order by x.cree_le desc, x.id desc), '[]'::jsonb) from (
        select u.id, u.nom, u.email, u.cree_le, case when u.telephone_verifie_le is not null then u.telephone end telephone
          from plateforme.comptes_sans_entreprise() s join socle.utilisateur u on u.id = s.id
         where case when v_que_des_chiffres then length(v_chiffres) >= 4 and u.telephone_verifie_le is not null and position(v_chiffres in regexp_replace(coalesce(u.telephone, ''), '\D', '', 'g')) > 0
                    else (select bool_and(position(q in messagerie.plier(u.nom || ' ' || u.email)) > 0) from unnest(v_mots) q) end
         order by u.cree_le desc, u.id desc limit v_n) x),
    'demandes', (select coalesce(jsonb_agg(x.v order by x.rang, x.close, x.ouverte_le desc), '[]'::jsonb) from (
        select d.ouverte_le, d.close_le is not null close, case when d.numero = v_demande then 0 else 1 end rang, jsonb_build_object(
            'id', d.id, 'numero', d.numero, 'sujet', d.sujet, 'close', d.close_le is not null, 'urgente', d.priorite = 'urgente',
            'entreprise', jsonb_build_object('id', coalesce(e.id, o.id), 'nom', coalesce(e.raison_sociale, o.nom), 'cabinet', e.id is null)) v
          from plateforme.demande_support d
          left join socle.entreprise e on e.id = d.entreprise
          left join socle.organisation o on o.id = d.cabinet
          cross join lateral (select case when v_que_des_chiffres then '' else messagerie.plier(d.sujet) end texte offset 0) z
         where coalesce(e.id, o.id) is not null and (d.numero = v_demande or (coalesce(e.id, o.id) not in (select t.id from plateforme.clients_de_test() t) and (select bool_and(position(q in z.texte) > 0) from unnest(v_mots) q)))
         order by rang, close, d.ouverte_le desc limit v_n) x),
    'pieces', case when v_role = 'direction' and length(v_brut) >= 3 then (select coalesce(jsonb_agg(x.v order by x.date_piece desc, x.numero desc), '[]'::jsonb) from (
        select p.date_piece, p.numero_texte numero, jsonb_build_object(
            'type', p.type, 'numero', p.numero_texte, 'date', p.date_piece, 'echeance', p.echeance, 'piece', p.ref_v10, 'editeur', p.entreprise,
            'devise', p.devise, 'decimales', dv.decimales, 'net', p.net_a_payer::text, 'entreprise', jsonb_build_object('id', f.qui, 'nom', f.nom, 'cabinet', f.cabinet),
            'avoirs', case when p.type = 'facture' then (select coalesce(jsonb_agg(a.net_a_payer::text), '[]'::jsonb) from ventes.piece a
                        where a.entreprise = p.entreprise and a.corrige = p.id and a.statut = 'emise') else '[]'::jsonb end,
            'reglements', case when p.type = 'facture' then (select coalesce(jsonb_agg(r.montant::text), '[]'::jsonb) from ventes.reglement r
                            where r.entreprise = p.entreprise and r.piece = p.id) else '[]'::jsonb end) v
          from ventes.piece p
          left join ventes.piece fp on p.type = 'avoir' and fp.id = p.corrige
          join plateforme.nos_factures_d_abonnement() f on f.editeur = p.entreprise and f.piece_v10 = case when p.type = 'facture' then p.ref_v10 else fp.ref_v10 end
          left join socle.devise dv on dv.code = p.devise
         where p.entreprise = v_editeur and p.statut = 'emise' and p.type in ('facture', 'avoir') and position(upper(v_brut) in upper(p.numero_texte)) > 0
         order by p.date_piece desc, p.numero_texte desc limit v_n) x) else '[]'::jsonb end);
end $$;

revoke execute on function plateforme.console_comptes(text, integer, integer, timestamptz), plateforme.console_classer_compte_test(uuid, text, timestamptz),
  plateforme.console_declasser_compte_test(uuid, text, timestamptz) from public;
grant execute on function plateforme.console_comptes(text, integer, integer, timestamptz), plateforme.console_classer_compte_test(uuid, text, timestamptz),
  plateforme.console_declasser_compte_test(uuid, text, timestamptz) to skanfact_app;
