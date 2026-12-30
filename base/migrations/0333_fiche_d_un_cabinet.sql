-- 0333 — La fiche d'un cabinet en une page (1.390.496 ; docs/console.md).
--
-- Un cabinet comptable amène ses clients, et l'équipe l'appelle autant qu'un autre. Sa fiche n'avait ni note, ni mot épinglé, ni rappel, ni histoire : ce qu'on
-- s'était dit au téléphone restait dans la tête de celui qui avait décroché. Cette migration lui donne ce que la fiche d'une entreprise a depuis la 0322,
-- dans les MÊMES tables : une note, un appel, un mot ou un rappel porte une entreprise OU un cabinet, jamais les deux. L'accueil et « C'est fait » lisent
-- donc un seul tas de rappels. Rien n'en part chez le cabinet.

-- ── 1. Une entreprise ou un cabinet ────────────────────────────────────────────────────────────────
alter table plateforme.note_client alter column entreprise drop not null;
alter table plateforme.note_client add column cabinet uuid references socle.organisation (id);
alter table plateforme.note_client add constraint note_client_un_client check (num_nonnulls(entreprise, cabinet) = 1);
create index note_client_cabinet on plateforme.note_client (cabinet, le desc) where cabinet is not null;

alter table plateforme.note_appel alter column entreprise drop not null;
alter table plateforme.note_appel add column cabinet uuid references socle.organisation (id);
alter table plateforme.note_appel add constraint note_appel_un_client check (num_nonnulls(entreprise, cabinet) = 1);
create index note_appel_cabinet on plateforme.note_appel (cabinet, le desc) where cabinet is not null;

alter table plateforme.rappel_client alter column entreprise drop not null;
alter table plateforme.rappel_client add column cabinet uuid references socle.organisation (id);
alter table plateforme.rappel_client add constraint rappel_client_un_client check (num_nonnulls(entreprise, cabinet) = 1);
create index rappel_client_cabinet on plateforme.rappel_client (cabinet, le) where cabinet is not null;

-- Un mot par client : la clé était l'entreprise ; elle devient la sienne, et chacun des deux reste unique (`on conflict (entreprise)` tient toujours).
alter table plateforme.note_epinglee drop constraint note_epinglee_pkey;
alter table plateforme.note_epinglee alter column entreprise drop not null;
alter table plateforme.note_epinglee add column id uuid primary key default socle.uuidv7();
alter table plateforme.note_epinglee add column cabinet uuid references socle.organisation (id);
alter table plateforme.note_epinglee add constraint note_epinglee_entreprise_key unique (entreprise);
alter table plateforme.note_epinglee add constraint note_epinglee_cabinet_key unique (cabinet);
alter table plateforme.note_epinglee add constraint note_epinglee_un_client check (num_nonnulls(entreprise, cabinet) = 1);

-- ── 2. Noter, épingler, appeler, rappeler ──────────────────────────────────────────────────────────
create function plateforme.exiger_cabinet(p_cabinet uuid) returns void
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  if not exists (select 1 from socle.organisation o where o.id = p_cabinet and o.type = 'cabinet') then
    perform socle.refus('ce cabinet n''existe pas');
  end if;
end $$;

create function plateforme.console_noter_cabinet(p_cabinet uuid, p_texte text, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_texte text := btrim(coalesce(p_texte, '')); v_id uuid;
begin
  perform plateforme.exiger_cabinet(p_cabinet);
  if length(v_texte) not between 3 and 1000 then perform socle.refus('une note tient entre trois et mille caractères'); end if;
  insert into plateforme.note_client (cabinet, texte, qui, le) values (p_cabinet, v_texte, socle.moi(), p_maintenant) returning id into v_id;
  insert into plateforme.geste_console (qui, role, geste, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.note', p_cabinet, 'note de l''équipe', null, jsonb_build_object('note', v_id));
  return v_id;
end $$;

create function plateforme.console_epingler_cabinet(p_cabinet uuid, p_texte text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_texte text := nullif(btrim(coalesce(p_texte, '')), '');
  v_avant text;
begin
  perform plateforme.exiger_cabinet(p_cabinet);
  if v_texte is not null and length(v_texte) not between 3 and 400 then perform socle.refus('un mot épinglé tient entre trois et quatre cents caractères'); end if;
  select texte into v_avant from plateforme.note_epinglee where cabinet = p_cabinet for update;
  if v_avant is not distinct from v_texte then return; end if;
  if v_texte is null then delete from plateforme.note_epinglee where cabinet = p_cabinet;
  else
    insert into plateforme.note_epinglee (cabinet, texte, par, le) values (p_cabinet, v_texte, socle.moi(), p_maintenant)
      on conflict (cabinet) do update set texte = excluded.texte, par = excluded.par, le = excluded.le;
  end if;
  insert into plateforme.geste_console (qui, role, geste, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, case when v_texte is null then 'clients.epingle_retiree' else 'clients.epingle' end, p_cabinet,
            case when v_texte is null then 'mot épinglé retiré' when v_avant is null then 'mot épinglé' else 'mot épinglé changé' end, null, null);
end $$;

create function plateforme.console_poser_rappel_cabinet(p_cabinet uuid, p_le date, p_texte text, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_texte text := btrim(coalesce(p_texte, '')); v_jour date := (p_maintenant at time zone 'Africa/Tunis')::date; v_id uuid;
begin
  perform plateforme.exiger_cabinet(p_cabinet);
  if p_le is null or p_le < v_jour or p_le > v_jour + 366 then perform socle.refus('un rappel se pose à partir d''aujourd''hui, et dans un an au plus'); end if;
  if length(v_texte) not between 3 and 300 then perform socle.refus('un rappel dit en une phrase pourquoi rappeler : de trois à trois cents caractères'); end if;
  insert into plateforme.rappel_client (cabinet, le, texte, pose_par, pose_le) values (p_cabinet, p_le, v_texte, socle.moi(), p_maintenant) returning id into v_id;
  insert into plateforme.geste_console (qui, role, geste, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.rappel_pose', p_cabinet, 'rappel posé', null, jsonb_build_object('rappel', v_id, 'rappel_le', p_le));
  return v_id;
end $$;

create function plateforme.console_noter_appel_cabinet(p_cabinet uuid, p_resultat text, p_resume text, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_resume text := nullif(btrim(coalesce(p_resume, '')), ''); v_id uuid;
begin
  perform plateforme.exiger_cabinet(p_cabinet);
  if p_resultat is null or p_resultat not in ('parle', 'sans_reponse', 'message_laisse') then
    perform socle.refus('un appel s''est passé ainsi : on s''est parlé, pas de réponse, ou message laissé');
  end if;
  if p_resultat = 'parle' and (v_resume is null or length(v_resume) < 3) then
    perform socle.refus('un appel où l''on s''est parlé dit en deux lignes ce qui s''est dit');
  end if;
  if v_resume is not null and length(v_resume) > 1000 then perform socle.refus('une note d''appel tient en mille caractères au plus'); end if;
  insert into plateforme.note_appel (cabinet, resultat, resume, qui, le) values (p_cabinet, p_resultat, v_resume, socle.moi(), p_maintenant) returning id into v_id;
  insert into plateforme.geste_console (qui, role, geste, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.appel', p_cabinet,
            case p_resultat when 'parle' then 'appel : on s''est parlé' when 'sans_reponse' then 'appel : pas de réponse' else 'appel : message laissé' end,
            null, jsonb_build_object('note', v_id, 'resultat', p_resultat));
  return v_id;
end $$;

-- C'est fait, ou ce n'est plus la peine : le même geste, que le rappel soit posé sur une entreprise ou sur un cabinet.
create or replace function plateforme.console_clore_rappel(p_rappel uuid, p_retire boolean, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']); v_r plateforme.rappel_client;
begin
  select * into v_r from plateforme.rappel_client where id = p_rappel for update;
  if not found then perform socle.refus('ce rappel n''existe pas'); end if;
  if v_r.fait_le is not null then perform socle.refus('ce rappel n''attend plus : quelqu''un de l''équipe s''en est occupé'); end if;
  update plateforme.rappel_client set fait_par = socle.moi(), fait_le = p_maintenant, retire = coalesce(p_retire, false) where id = p_rappel;
  insert into plateforme.geste_console (qui, role, geste, entreprise, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, case when p_retire then 'clients.rappel_retire' else 'clients.rappel_fait' end, v_r.entreprise, v_r.cabinet,
            case when p_retire then 'rappel retiré' else 'rappel fait' end, jsonb_build_object('rappel', v_r.id, 'rappel_le', v_r.le), null);
  return coalesce(v_r.entreprise, v_r.cabinet);
end $$;

-- Les rappels qui attendent : ceux d'un client (entreprise ou cabinet), à venir compris ; sans client, ceux dont le jour est venu. Un client rangé avec les
-- tests n'y vient plus.
create or replace function plateforme.console_rappels(p_entreprise uuid, p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'le', r.le, 'texte', r.texte, 'par', u.nom, 'poseLe', r.pose_le,
      'entreprise', case when e.id is not null then jsonb_build_object('id', e.id, 'nom', e.raison_sociale) end,
      'cabinet', case when o.id is not null then jsonb_build_object('id', o.id, 'nom', o.nom) end) order by r.le, r.pose_le), '[]'::jsonb)
    from plateforme.rappel_client r left join socle.entreprise e on e.id = r.entreprise left join socle.organisation o on o.id = r.cabinet
    join socle.utilisateur u on u.id = r.pose_par
   where r.fait_le is null and (coalesce(r.entreprise, r.cabinet) = p_entreprise
         or (p_entreprise is null and r.le <= p_jour and not plateforme.de_test(r.entreprise, r.cabinet))));
end $$;

-- ── 3. À côté de l'histoire ────────────────────────────────────────────────────────────────────────
-- Le numéro qu'on se dit au téléphone, le mot épinglé, qui attend de pouvoir entrer, comment il paie d'habitude et ce qu'il nous a versé : les mêmes règles
-- que pour une entreprise (console_fiche_a_cote), sur ses factures à lui et son équipe.
create function plateforme.console_cabinet_a_cote(p_cabinet uuid, p_maintenant timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return jsonb_build_object(
    'numero', plateforme.numero_texte(p_cabinet),
    -- Son premier associé dont le téléphone est vérifié : la règle de la fiche d'une entreprise (0110), où c'est sa propriétaire.
    'aQui', (select jsonb_build_object('personne', u.nom, 'telephone', u.telephone) from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
      where m.organisation = p_cabinet and m.actif and 'supervision' = any(m.roles) and u.telephone_verifie_le is not null and u.telephone is not null order by m.depuis, m.utilisateur limit 1),
    'epingle', (select jsonb_build_object('texte', n.texte, 'par', u.nom, 'le', n.le) from plateforme.note_epinglee n join socle.utilisateur u on u.id = n.par where n.cabinet = p_cabinet),
    'freines', (select coalesce(jsonb_agg(jsonb_build_object('email', u.email, 'compte', md5(t.cle), 'erreurs', t.erreurs, 'jusquAu', t.attente_jusqu_au) order by u.email), '[]'::jsonb)
      from socle.membre m join socle.utilisateur u on u.id = m.utilisateur join socle.tentative t on t.cle = lower(u.email)
     where m.organisation = p_cabinet and m.actif and t.attente_jusqu_au > p_maintenant),
    'habitude', (select jsonb_build_object('n', count(*), 'jours', percentile_disc(0.5) within group (order by x.jours), 'moyen', case when v_role = 'direction' then mode() within group (order by x.moyen) end)
      from (select r.date_reglement - p.echeance jours, r.mode moyen
              from plateforme.facture_cabinet f join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'
              join ventes.reglement r on r.entreprise = p.entreprise and r.piece = p.id
             where f.cabinet = p_cabinet and r.montant > 0 and p.echeance is not null order by r.date_reglement desc, r.id desc limit 6) x),
    'paye', (select jsonb_build_object('montant', sum(r.montant)::text, 'decimales', max(coalesce(dv.decimales, 3)))
      from plateforme.facture_cabinet f join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'
      join ventes.reglement r on r.entreprise = p.entreprise and r.piece = p.id left join socle.devise dv on dv.code = p.devise where f.cabinet = p_cabinet));
end $$;

-- Ses factures, dans la forme de console_factures_abonnement : le serveur déduit leur état de la pièce par la même lecture (lireFacturesDuCabinet).
create function plateforme.console_factures_du_cabinet(p_cabinet uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id, 'editeur', f.editeur, 'piece', f.piece_v10, 'debut', f.debut, 'fin', f.fin, 'montantHt', f.montant_ht::text, 'prepareLe', f.prepare_le,
      'preparePar', (select u.nom from socle.utilisateur u where u.id = f.prepare_par), 'payeeLe', f.payee_le,
      'dossiers', cardinality(f.dossiers), 'rattrapes', cardinality(f.rattrapes),
      'dansLeDossier', d.cle is not null, 'numero', p.numero_texte, 'emise', p.statut = 'emise', 'echeance', coalesce(p.echeance, f.echeance)::text,
      'devise', p.devise, 'decimales', dv.decimales, 'net', p.net_a_payer::text,
      'avoirs', case when p.id is null then '[]'::jsonb else (select coalesce(jsonb_agg(a.net_a_payer::text), '[]') from ventes.piece a
                  where a.entreprise = p.entreprise and a.corrige = p.id and a.statut = 'emise') end,
      'reglements', case when p.id is null then '[]'::jsonb else (select coalesce(jsonb_agg(r.montant::text), '[]') from ventes.reglement r
                      where r.entreprise = p.entreprise and r.piece = p.id) end)
      order by f.debut desc, f.prepare_le desc), '[]'::jsonb)
    from plateforme.facture_cabinet f
    left join socle.dossier_v10 d on d.entreprise = f.editeur and d.collection = 'documents' and d.cle = f.piece_v10
    left join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'
    left join socle.devise dv on dv.code = p.devise
   where f.cabinet = p_cabinet);
end $$;

-- Ses demandes au support, dans la forme de console_support : celles qui attendent, et les cinquante dernières closes.
create function plateforme.console_support_cabinet(p_cabinet uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return jsonb_build_object(
    'ouvertes', (select coalesce(jsonb_agg(plateforme.support_ligne(d) order by d.ouverte_le, d.id), '[]'::jsonb) from plateforme.demande_support d where d.cabinet = p_cabinet and d.close_le is null),
    'closes', (select coalesce(jsonb_agg(plateforme.support_ligne(d) order by d.close_le desc, d.id desc), '[]'::jsonb)
                 from (select c.* from plateforme.demande_support c where c.cabinet = p_cabinet and c.close_le is not null order by c.close_le desc, c.id desc limit 50) d),
    'nCloses', (select count(*) from plateforme.demande_support c where c.cabinet = p_cabinet and c.close_le is not null));
end $$;

-- ── 4. Son histoire, d'un seul tenant ──────────────────────────────────────────────────────────────
-- Ses échanges avec nous, son argent, son abonnement (les gestes de la direction, avec leur motif), ses dossiers (un client qui le mandate ou s'en va, les
-- dossiers qu'il ouvre), et les gestes de l'équipe. La même page, le même curseur et les mêmes familles que l'histoire d'une entreprise (console_histoire),
-- plus « dossiers ». Cent dossiers ouverts le même matin font UNE ligne, avec leur nombre : ses trois premiers noms suffisent à la reconnaître.
create function plateforme.console_histoire_cabinet(p_cabinet uuid, p_famille text, p_avant_le timestamptz, p_avant_id text, p_limite int) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_n int := least(greatest(coalesce(p_limite, 30), 1), 100);
begin
  perform plateforme.exiger_cabinet(p_cabinet);
  return (
    with fac as (
      select f.id, f.piece_v10, f.editeur, f.debut, f.fin, f.montant_ht, f.prepare_le, f.prepare_par, cardinality(f.dossiers) dossiers, p.id piece, p.numero_texte, p.net_a_payer, p.devise, p.emise_le, coalesce(dv.decimales, 3) decimales
        from plateforme.facture_cabinet f left join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture'
        left join socle.devise dv on dv.code = p.devise
       where f.cabinet = p_cabinet),
    faits as (
      -- Les échanges : un appel, une note, une demande et sa fin, un message de nous, un rappel.
      select 'a' || n.id id, n.le, 'echanges' famille, 'appel' sorte, n.qui, 'equipe' cote, jsonb_build_object('resultat', n.resultat, 'resume', n.resume) v
        from plateforme.note_appel n where n.cabinet = p_cabinet
      union all
      select 'n' || n.id, n.le, 'echanges', 'note', n.qui, 'equipe', jsonb_build_object('texte', n.texte) from plateforme.note_client n where n.cabinet = p_cabinet
      union all
      select 'd' || d.id, d.ouverte_le, 'echanges', case when x.nous then 'message' else 'demande' end, case when x.nous then d.notee_par else d.demandeur end, case when x.nous then 'equipe' else 'client' end,
             jsonb_build_object('demande', d.id, 'numero', d.numero, 'sujet', d.sujet, 'canal', d.canal, 'urgente', d.priorite = 'urgente', 'close', d.close_le is not null,
               'a', case when x.nous then (select u.nom from socle.utilisateur u where u.id = d.demandeur) end,
               'texte', (select left(m.texte, 400) from plateforme.message_support m where m.demande = d.id and m.cote = case when x.nous then 'equipe' else 'client' end order by m.ecrit_le, m.id limit 1))
        from plateforme.demande_support d cross join lateral (select d.canal = 'skanfact' nous) x where d.cabinet = p_cabinet
      union all
      select 'k' || d.id, d.close_le, 'echanges', 'demande_close', d.close_par, d.close_cote, jsonb_build_object('demande', d.id, 'numero', d.numero, 'sujet', d.sujet)
        from plateforme.demande_support d where d.cabinet = p_cabinet and d.close_le is not null
      union all
      select 'p' || x.id || x.sorte, x.instant, 'echanges', x.sorte, x.qui, 'equipe', jsonb_build_object('texte', x.texte, 'pour', x.jour) from plateforme.rappel_client c cross join lateral (values
          (c.id, 'rappel', c.pose_le, c.pose_par, c.texte, c.le),
          (c.id, case when c.retire then 'rappel_retire' else 'rappel_fait' end, c.fait_le, c.fait_par, c.texte, c.le)) x (id, sorte, instant, qui, texte, jour)
       where c.cabinet = p_cabinet and x.instant is not null
      union all
      -- L'argent : une facture (préparée, puis émise), son avoir, chaque règlement.
      select 'f' || a.id, coalesce(a.emise_le, a.prepare_le), 'argent', case when a.emise_le is null then 'facture_preparee' else 'facture' end,
             case when a.emise_le is null then a.prepare_par end, case when a.emise_le is null and a.prepare_par is not null then 'equipe' else 'systeme' end,
             jsonb_build_object('numero', a.numero_texte, 'net', a.net_a_payer::text, 'devise', a.devise, 'decimales', a.decimales, 'ht', a.montant_ht::text, 'debut', a.debut, 'fin', a.fin, 'dossiers', a.dossiers)
        from fac a
      union all
      select 'v' || v.id, coalesce(v.emise_le, v.cree_le), 'argent', 'avoir', null, 'systeme', jsonb_build_object('numero', v.numero_texte, 'net', v.net_a_payer::text, 'devise', v.devise, 'decimales', a.decimales, 'facture', a.numero_texte)
        from fac a join ventes.piece v on v.entreprise = a.editeur and v.corrige = a.piece and v.type = 'avoir' and v.statut = 'emise'
      union all
      select 'm' || r.id, case when z.meme then r.cree_le else (r.date_reglement + time '12:00') at time zone 'Africa/Tunis' end, 'argent', case when r.montant < 0 then 'rejet' else 'reglement' end, null, 'client',
             jsonb_build_object('montant', abs(r.montant)::text, 'devise', a.devise, 'decimales', a.decimales, 'numero', a.numero_texte, 'moyen', case when v_role = 'direction' then r.mode end, 'jourSeul', not z.meme)
        from fac a join ventes.reglement r on r.entreprise = a.editeur and r.piece = a.piece
        cross join lateral (select (r.cree_le at time zone 'Africa/Tunis')::date = r.date_reglement meme) z
      union all
      -- Ses dossiers : un client qui le mandate, ou le lui propose ; un mandat fini ; ceux qu'il ouvre lui-même, un jour à la fois.
      select 'x' || m.id, m.cree_le, 'dossiers', case when m.statut = 'propose' then 'mandat_propose' else 'mandat' end, m.accorde_par, 'client', jsonb_build_object('entreprise', jsonb_build_object('id', e.id, 'nom', e.raison_sociale))
        from socle.mandat m join socle.entreprise e on e.id = m.entreprise where m.cabinet = p_cabinet and e.tenue_par is distinct from p_cabinet and not e.essai
      union all
      select 'y' || m.id, (m.fin + time '12:00') at time zone 'Africa/Tunis', 'dossiers', 'mandat_fini', null, 'client', jsonb_build_object('entreprise', jsonb_build_object('id', e.id, 'nom', e.raison_sociale), 'jourSeul', true)
        from socle.mandat m join socle.entreprise e on e.id = m.entreprise where m.cabinet = p_cabinet and m.statut = 'termine' and m.fin is not null and not e.essai
      union all
      select 't' || md5(t.jour::text), max(t.cree_le), 'dossiers', 'dossiers_ouverts', null, 'client',
             jsonb_build_object('n', count(*), 'noms', to_jsonb((array_agg(t.nom order by t.cree_le, t.id))[1:3]), 'entreprise', case when count(*) = 1 then jsonb_build_object('id', min(t.id::text), 'nom', min(t.nom)) end)
        from (select e.id, e.raison_sociale nom, e.cree_le, (e.cree_le at time zone 'Africa/Tunis')::date jour from socle.entreprise e where e.tenue_par = p_cabinet and not e.essai) t
       group by t.jour
      union all
      -- Ce que la direction a changé à son abonnement, puis les autres gestes de l'équipe.
      select 'g' || g.id, g.le, case when g.geste like 'abonnement.cabinet-%' then 'abonnement' when g.geste = 'support.repondre' then 'echanges' else 'equipe' end, 'geste', g.qui, 'equipe',
             jsonb_build_object('geste', g.geste, 'motif', g.motif, 'avant', g.avant, 'apres', g.apres, 'role', g.role)
        from plateforme.geste_console g
       where g.cabinet = p_cabinet and (v_role = 'direction' or g.qui = socle.moi() or g.geste like 'abonnement.cabinet-%')
         and g.geste not in ('clients.appel', 'clients.note', 'clients.ecrit', 'clients.rappel_pose', 'clients.rappel_fait', 'clients.rappel_retire', 'support.noter', 'support.clore')),
    page as (select f.* from faits f where (p_famille is null or f.famille = p_famille) and (f.le, f.id) < (coalesce(p_avant_le, 'infinity'), coalesce(p_avant_id, '~')) order by f.le desc, f.id desc limit v_n + 1)
    select jsonb_build_object(
      'lignes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'le', x.le, 'curseur', x.le::text, 'famille', x.famille, 'sorte', x.sorte, 'cote', x.cote,
                   'qui', (select u.nom from socle.utilisateur u where u.id = x.qui)) || x.v order by x.le desc, x.id desc), '[]'::jsonb) from (select * from page order by le desc, id desc limit v_n) x),
      'suite', (select count(*) > v_n from page),
      'comptes', (select jsonb_build_object('tout', count(*), 'echanges', count(*) filter (where famille = 'echanges'), 'argent', count(*) filter (where famille = 'argent'),
                   'abonnement', count(*) filter (where famille = 'abonnement'), 'dossiers', count(*) filter (where famille = 'dossiers'), 'equipe', count(*) filter (where famille = 'equipe')) from faits)));
end $$;

-- ── 5. Les droits ──────────────────────────────────────────────────────────────────────────────────
revoke execute on function plateforme.exiger_cabinet(uuid), plateforme.console_noter_cabinet(uuid, text, timestamptz), plateforme.console_epingler_cabinet(uuid, text, timestamptz),
  plateforme.console_poser_rappel_cabinet(uuid, date, text, timestamptz), plateforme.console_noter_appel_cabinet(uuid, text, text, timestamptz), plateforme.console_cabinet_a_cote(uuid, timestamptz),
  plateforme.console_factures_du_cabinet(uuid),
  plateforme.console_support_cabinet(uuid), plateforme.console_histoire_cabinet(uuid, text, timestamptz, text, int) from public;
grant execute on function plateforme.console_noter_cabinet(uuid, text, timestamptz), plateforme.console_epingler_cabinet(uuid, text, timestamptz),
  plateforme.console_poser_rappel_cabinet(uuid, date, text, timestamptz), plateforme.console_noter_appel_cabinet(uuid, text, text, timestamptz), plateforme.console_cabinet_a_cote(uuid, timestamptz),
  plateforme.console_factures_du_cabinet(uuid),
  plateforme.console_support_cabinet(uuid), plateforme.console_histoire_cabinet(uuid, text, timestamptz, text, int) to skanfact_app;
