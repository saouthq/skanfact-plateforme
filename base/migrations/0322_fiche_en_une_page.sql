-- 0322 — La fiche d'un client en une page (1.390.475).
--
-- Quand un client appelle, sa vie tenait dans six onglets : ses appels d'un côté, ses factures d'un autre, son abonnement dans un troisième. Cette
-- migration rend son histoire d'un seul tenant, et garde trois choses que l'équipe n'avait nulle part :
--   - une note (« virement vu sur le relevé ») : ce qui vient de se passer, hors d'un appel ; elle se range dans l'histoire et ne se modifie pas ;
--   - un mot épinglé en haut de la fiche (« passer par sa fille, elle tient la caisse ») : un par client, qu'on change et qu'on retire ;
--   - un rappel (« le rappeler lundi : le virement est-il passé ? ») : à son jour, il vient dans « Aujourd'hui » et y reste jusqu'à « C'est fait ».
-- Les trois sont pour l'équipe : rien n'en part chez le client, ni dans l'export de son entreprise. Le journal dit qu'on les a posés ou retirés, jamais
-- ce qu'ils disent.

create table plateforme.note_client (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise (id),
  texte text not null check (length(btrim(texte)) between 3 and 1000),
  qui uuid not null references socle.utilisateur (id),
  le timestamptz not null
);
create index note_client_entreprise on plateforme.note_client (entreprise, le desc);
alter table plateforme.note_client enable row level security;
alter table plateforme.note_client force row level security;
create function plateforme.note_client_intouchable() returns trigger
language plpgsql as $$
begin
  raise exception 'une note de l''équipe ne se modifie pas et ne s''efface pas : on en écrit une autre';
end $$;
create trigger note_client_intouchable before update or delete on plateforme.note_client
  for each row execute function plateforme.note_client_intouchable();

create table plateforme.note_epinglee (
  entreprise uuid primary key references socle.entreprise (id),
  texte text not null check (length(btrim(texte)) between 3 and 400),
  par uuid not null references socle.utilisateur (id),
  le timestamptz not null
);
alter table plateforme.note_epinglee enable row level security;
alter table plateforme.note_epinglee force row level security;

create table plateforme.rappel_client (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise (id),
  le date not null,
  texte text not null check (length(btrim(texte)) between 3 and 300),
  pose_par uuid not null references socle.utilisateur (id),
  pose_le timestamptz not null,
  fait_par uuid references socle.utilisateur (id),
  fait_le timestamptz,
  -- Retiré sans avoir servi : il quitte la liste comme un rappel fait, et l'histoire dit lequel des deux.
  retire boolean not null default false,
  check ((fait_par is null) = (fait_le is null)),
  check (not retire or fait_le is not null)
);
create index rappel_client_entreprise on plateforme.rappel_client (entreprise, le);
create index rappel_client_attend on plateforme.rappel_client (le) where fait_le is null;
alter table plateforme.rappel_client enable row level security;
alter table plateforme.rappel_client force row level security;

-- Une entreprise que la console connaît : jamais une entreprise d'exemple.
create function plateforme.exiger_client(p_entreprise uuid) returns void
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  if not exists (select 1 from socle.entreprise e where e.id = p_entreprise and not e.essai) then
    perform socle.refus('cette entreprise n''existe pas, ou c''est une entreprise d''exemple');
  end if;
end $$;

-- Noter ce qui vient de se passer avec un client, pour toute l'équipe.
create function plateforme.console_noter(p_entreprise uuid, p_texte text, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_texte text := btrim(coalesce(p_texte, '')); v_id uuid;
begin
  perform plateforme.exiger_client(p_entreprise);
  if length(v_texte) not between 3 and 1000 then perform socle.refus('une note tient entre trois et mille caractères'); end if;
  insert into plateforme.note_client (entreprise, texte, qui, le) values (p_entreprise, v_texte, socle.moi(), p_maintenant) returning id into v_id;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.note', p_entreprise, 'note de l''équipe', null, jsonb_build_object('note', v_id));
  return v_id;
end $$;

-- Épingler un mot, le changer, ou le retirer (un texte vide).
create function plateforme.console_epingler(p_entreprise uuid, p_texte text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_texte text := nullif(btrim(coalesce(p_texte, '')), '');
  v_avant text;
begin
  perform plateforme.exiger_client(p_entreprise);
  if v_texte is not null and length(v_texte) not between 3 and 400 then perform socle.refus('un mot épinglé tient entre trois et quatre cents caractères'); end if;
  select texte into v_avant from plateforme.note_epinglee where entreprise = p_entreprise for update;
  if v_avant is not distinct from v_texte then return; end if;
  if v_texte is null then delete from plateforme.note_epinglee where entreprise = p_entreprise;
  else
    insert into plateforme.note_epinglee (entreprise, texte, par, le) values (p_entreprise, v_texte, socle.moi(), p_maintenant)
      on conflict (entreprise) do update set texte = excluded.texte, par = excluded.par, le = excluded.le;
  end if;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, case when v_texte is null then 'clients.epingle_retiree' else 'clients.epingle' end, p_entreprise,
            case when v_texte is null then 'mot épinglé retiré' when v_avant is null then 'mot épinglé' else 'mot épinglé changé' end, null, null);
end $$;

-- Poser un rappel : aujourd'hui au plus tôt, dans un an au plus.
create function plateforme.console_poser_rappel(p_entreprise uuid, p_le date, p_texte text, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_texte text := btrim(coalesce(p_texte, '')); v_jour date := (p_maintenant at time zone 'Africa/Tunis')::date; v_id uuid;
begin
  perform plateforme.exiger_client(p_entreprise);
  if p_le is null or p_le < v_jour or p_le > v_jour + 366 then perform socle.refus('un rappel se pose à partir d''aujourd''hui, et dans un an au plus'); end if;
  if length(v_texte) not between 3 and 300 then perform socle.refus('un rappel dit en une phrase pourquoi rappeler : de trois à trois cents caractères'); end if;
  insert into plateforme.rappel_client (entreprise, le, texte, pose_par, pose_le) values (p_entreprise, p_le, v_texte, socle.moi(), p_maintenant) returning id into v_id;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.rappel_pose', p_entreprise, 'rappel posé', null, jsonb_build_object('rappel', v_id, 'rappel_le', p_le));
  return v_id;
end $$;

-- C'est fait, ou ce n'est plus la peine : le rappel quitte la liste de toute l'équipe.
create function plateforme.console_clore_rappel(p_rappel uuid, p_retire boolean, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']); v_r plateforme.rappel_client;
begin
  select * into v_r from plateforme.rappel_client where id = p_rappel for update;
  if not found then perform socle.refus('ce rappel n''existe pas'); end if;
  if v_r.fait_le is not null then perform socle.refus('ce rappel n''attend plus : quelqu''un de l''équipe s''en est occupé'); end if;
  update plateforme.rappel_client set fait_par = socle.moi(), fait_le = p_maintenant, retire = coalesce(p_retire, false) where id = p_rappel;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, case when p_retire then 'clients.rappel_retire' else 'clients.rappel_fait' end, v_r.entreprise,
            case when p_retire then 'rappel retiré' else 'rappel fait' end, jsonb_build_object('rappel', v_r.id, 'rappel_le', v_r.le), null);
  return v_r.entreprise;
end $$;

-- Les rappels qui attendent : ceux d'un client, à venir compris (sa fiche) ; sans client, ceux dont le jour est venu (l'accueil). Un client rangé avec
-- les tests n'y vient plus, comme dans le reste de la liste.
create function plateforme.console_rappels(p_entreprise uuid, p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'le', r.le, 'texte', r.texte, 'par', u.nom, 'poseLe', r.pose_le,
      'entreprise', jsonb_build_object('id', e.id, 'nom', e.raison_sociale)) order by r.le, r.pose_le), '[]'::jsonb)
    from plateforme.rappel_client r join socle.entreprise e on e.id = r.entreprise join socle.utilisateur u on u.id = r.pose_par
   where r.fait_le is null and (r.entreprise = p_entreprise or (p_entreprise is null and r.le <= p_jour
         and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id))));
end $$;

-- Ce que la fiche montre d'un coup d'œil, à côté de l'histoire : le mot épinglé, qui peut entrer, et comment il paie d'habitude. Un membre freiné (cinq
-- mots de passe faux ou plus) attend ; la fiche dit jusqu'à quand, pour qu'on le lui dise. Rien ne s'écrit dans l'équipe d'un client. L'habitude se lit
-- sur ses six derniers règlements : le jour, par rapport à l'échéance (le milieu, qu'un seul long retard ne déplace pas), et le moyen, à la direction seule.
-- `paye` : ce qu'il nous a versé en tout, remboursements déduits ; un avoir n'est pas un paiement, et n'y entre pas.
create function plateforme.console_fiche_a_cote(p_entreprise uuid, p_maintenant timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return jsonb_build_object(
    'epingle', (select jsonb_build_object('texte', n.texte, 'par', u.nom, 'le', n.le) from plateforme.note_epinglee n join socle.utilisateur u on u.id = n.par where n.entreprise = p_entreprise),
    'freines', (select coalesce(jsonb_agg(jsonb_build_object('email', u.email, 'compte', md5(t.cle), 'erreurs', t.erreurs, 'jusquAu', t.attente_jusqu_au) order by u.email), '[]'::jsonb)
      from socle.membre m join socle.utilisateur u on u.id = m.utilisateur join socle.tentative t on t.cle = lower(u.email)
     where m.entreprise = p_entreprise and m.actif and t.attente_jusqu_au > p_maintenant),
    'habitude', (select jsonb_build_object('n', count(*), 'jours', percentile_disc(0.5) within group (order by x.jours), 'moyen', case when v_role = 'direction' then mode() within group (order by x.moyen) end)
      from (select r.date_reglement - p.echeance jours, r.mode moyen
              from plateforme.facture_abonnement f join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'
              join ventes.reglement r on r.entreprise = p.entreprise and r.piece = p.id
             where f.entreprise = p_entreprise and r.montant > 0 and p.echeance is not null order by r.date_reglement desc, r.id desc limit 6) x),
    'paye', (select jsonb_build_object('montant', sum(r.montant)::text, 'decimales', max(coalesce(dv.decimales, 3)))
      from plateforme.facture_abonnement f join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'
      join ventes.reglement r on r.entreprise = p.entreprise and r.piece = p.id left join socle.devise dv on dv.code = p.devise where f.entreprise = p_entreprise));
end $$;

-- Son histoire, d'un seul tenant : ses échanges avec nous, son argent, son abonnement, et les gestes de l'équipe. La plus récente d'abord, page par page
-- (`p_avant_le`, `p_avant_id` : la dernière ligne lue) ; `p_famille` n'en garde qu'une. Chaque fait n'y est qu'une fois : un geste dont le fait a déjà sa
-- ligne (un appel, une facture préparée, un événement de l'abonnement) ne s'y redit pas. Le support n'y lit, des gestes, que les siens, comme au journal.
create function plateforme.console_histoire(p_entreprise uuid, p_famille text, p_avant_le timestamptz, p_avant_id text, p_limite int) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_n int := least(greatest(coalesce(p_limite, 30), 1), 100);
begin
  perform plateforme.exiger_client(p_entreprise);
  return (
    with abo as (
      select f.id, f.piece_v10, f.editeur, f.debut, f.fin, f.offre, f.periodicite, f.montant_ht, f.prepare_le, f.prepare_par, p.id piece, p.numero_texte, p.net_a_payer, p.devise, p.emise_le, coalesce(dv.decimales, 3) decimales
        from plateforme.facture_abonnement f left join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture'
        left join socle.devise dv on dv.code = p.devise
       where f.entreprise = p_entreprise),
    faits as (
      -- Les échanges : un appel, une note, une demande et sa fin, un message de nous, nos relances, un accès à son dossier, un rappel.
      select 'a' || n.id id, n.le, 'echanges' famille, 'appel' sorte, n.qui, 'equipe' cote, jsonb_build_object('resultat', n.resultat, 'resume', n.resume) v
        from plateforme.note_appel n where n.entreprise = p_entreprise
      union all
      select 'n' || n.id, n.le, 'echanges', 'note', n.qui, 'equipe', jsonb_build_object('texte', n.texte) from plateforme.note_client n where n.entreprise = p_entreprise
      union all
      -- Une demande qu'il nous fait, ou (canal « skanfact ») un message que nous lui écrivons : son auteur est alors le nôtre.
      select 'd' || d.id, d.ouverte_le, 'echanges', case when x.nous then 'message' else 'demande' end, case when x.nous then d.notee_par else d.demandeur end, case when x.nous then 'equipe' else 'client' end,
             jsonb_build_object('demande', d.id, 'numero', d.numero, 'sujet', d.sujet, 'canal', d.canal, 'urgente', d.priorite = 'urgente', 'close', d.close_le is not null,
               'a', case when x.nous then (select u.nom from socle.utilisateur u where u.id = d.demandeur) end,
               'texte', (select left(m.texte, 400) from plateforme.message_support m where m.demande = d.id and m.cote = case when x.nous then 'equipe' else 'client' end order by m.ecrit_le, m.id limit 1))
        from plateforme.demande_support d cross join lateral (select d.canal = 'skanfact' nous) x where d.entreprise = p_entreprise
      union all
      select 'k' || d.id, d.close_le, 'echanges', 'demande_close', d.close_par, d.close_cote, jsonb_build_object('demande', d.id, 'numero', d.numero, 'sujet', d.sujet)
        from plateforme.demande_support d where d.entreprise = p_entreprise and d.close_le is not null
      union all
      select 'r' || md5(r.echeance::text || r.rang), r.partie_le, 'echanges', 'relance', null, 'systeme', jsonb_build_object('rang', r.rang, 'echeance', r.echeance)
        from plateforme.relance_abonnement r where r.entreprise = p_entreprise
      union all
      select 's' || x.id || x.sorte, x.le, 'echanges', x.sorte, x.qui, x.cote, x.v from plateforme.acces_support s cross join lateral (values
          (s.id, 'acces_demande', s.demande_le, s.demandeur, 'equipe', jsonb_build_object('motif', s.motif)),
          (s.id, 'acces_accorde', s.accorde_le, s.accorde_par, 'client', jsonb_build_object('heures', s.heures)),
          (s.id, 'acces_refuse', s.refuse_le, s.refuse_par, 'client', '{}'::jsonb),
          (s.id, 'acces_retire', s.retire_le, s.retire_par, 'client', '{}'::jsonb)) x (id, sorte, le, qui, cote, v)
       where s.entreprise = p_entreprise and x.le is not null
      union all
      select 'p' || x.id || x.sorte, x.instant, 'echanges', x.sorte, x.qui, 'equipe', jsonb_build_object('texte', x.texte, 'pour', x.jour) from plateforme.rappel_client c cross join lateral (values
          (c.id, 'rappel', c.pose_le, c.pose_par, c.texte, c.le),
          (c.id, case when c.retire then 'rappel_retire' else 'rappel_fait' end, c.fait_le, c.fait_par, c.texte, c.le)) x (id, sorte, instant, qui, texte, jour)
       where c.entreprise = p_entreprise and x.instant is not null
      union all
      -- L'argent : une facture (préparée, puis émise), son avoir, chaque règlement, une contestation et sa fin.
      select 'f' || a.id, coalesce(a.emise_le, a.prepare_le), 'argent', case when a.emise_le is null then 'facture_preparee' else 'facture' end,
             case when a.emise_le is null then a.prepare_par end, case when a.emise_le is null and a.prepare_par is not null then 'equipe' else 'systeme' end,
             jsonb_build_object('numero', a.numero_texte, 'net', a.net_a_payer::text, 'devise', a.devise, 'decimales', a.decimales, 'ht', a.montant_ht::text, 'debut', a.debut, 'fin', a.fin, 'offre', a.offre, 'periodicite', a.periodicite,
               'editeur', a.editeur, 'piece', a.piece_v10)
        from abo a
      union all
      select 'v' || v.id, coalesce(v.emise_le, v.cree_le), 'argent', 'avoir', null, 'systeme', jsonb_build_object('numero', v.numero_texte, 'net', v.net_a_payer::text, 'devise', v.devise, 'decimales', a.decimales, 'facture', a.numero_texte)
        from abo a join ventes.piece v on v.entreprise = a.editeur and v.corrige = a.piece and v.type = 'avoir' and v.statut = 'emise'
      union all
      -- Un règlement compte à son jour ; noté un autre jour, son heure ne veut rien dire (`jourSeul`).
      select 'm' || r.id, case when z.meme then r.cree_le else (r.date_reglement + time '12:00') at time zone 'Africa/Tunis' end, 'argent', case when r.montant < 0 then 'rejet' else 'reglement' end, null, 'client',
             jsonb_build_object('montant', abs(r.montant)::text, 'devise', a.devise, 'decimales', a.decimales, 'numero', a.numero_texte, 'moyen', case when v_role = 'direction' then r.mode end, 'jourSeul', not z.meme)
        from abo a join ventes.reglement r on r.entreprise = a.editeur and r.piece = a.piece
        cross join lateral (select (r.cree_le at time zone 'Africa/Tunis')::date = r.date_reglement meme) z
      union all
      select 'c' || c.id, c.ouverte_le, 'argent', 'contestation', c.ouverte_par, 'equipe', jsonb_build_object('dit', c.dit, 'canal', c.canal, 'numero', a.numero_texte)
        from plateforme.contestation c left join abo a on a.id = c.facture where c.entreprise = p_entreprise
      union all
      select 'q' || c.id, c.close_le, 'argent', 'contestation_close', c.close_par, 'equipe', jsonb_build_object('issue', c.issue, 'numero', a.numero_texte, 'motif', c.close_motif)
        from plateforme.contestation c left join abo a on a.id = c.facture where c.entreprise = p_entreprise and c.close_le is not null
      union all
      -- L'abonnement : chaque événement, avec ce qu'il change, son motif et son auteur.
      select 'e' || e.id, e.le, 'abonnement', 'abonnement', g.qui, case when g.qui is not null then 'equipe' when e.par = 'abonne' then 'client' when e.par = 'systeme' then 'systeme' else 'outil' end,
             jsonb_build_object('nature', e.nature, 'par', e.par, 'motif', e.motif, 'avant', e.avant, 'apres', e.apres, 'role', g.role)
        from plateforme.evenement_abonnement e left join lateral (select g.qui, g.role from plateforme.geste_console g where g.evenement = e.id limit 1) g on true
       where e.entreprise = p_entreprise
      union all
      -- Les autres gestes de l'équipe sur ce client. Une réponse au support est un échange.
      select 'g' || g.id, g.le, case when g.geste = 'support.repondre' then 'echanges' else 'equipe' end, 'geste', g.qui, 'equipe', jsonb_build_object('geste', g.geste, 'motif', g.motif, 'avant', g.avant, 'apres', g.apres, 'role', g.role)
        from plateforme.geste_console g
       where g.entreprise = p_entreprise and g.evenement is null and (v_role = 'direction' or g.qui = socle.moi())
         and g.geste not in ('clients.appel', 'clients.note', 'clients.ecrit', 'clients.rappel_pose', 'clients.rappel_fait', 'clients.rappel_retire', 'factures.preparer', 'paiements.contester', 'paiements.regulariser',
                             'support.acces_demander', 'support.noter', 'support.clore')),
    page as (select f.* from faits f where (p_famille is null or f.famille = p_famille) and (f.le, f.id) < (coalesce(p_avant_le, 'infinity'), coalesce(p_avant_id, '~')) order by f.le desc, f.id desc limit v_n + 1)
    select jsonb_build_object(
      'lignes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'le', x.le, 'curseur', x.le::text, 'famille', x.famille, 'sorte', x.sorte, 'cote', x.cote,
                   'qui', (select u.nom from socle.utilisateur u where u.id = x.qui)) || x.v order by x.le desc, x.id desc), '[]'::jsonb) from (select * from page order by le desc, id desc limit v_n) x),
      'suite', (select count(*) > v_n from page),
      'comptes', (select jsonb_build_object('tout', count(*), 'echanges', count(*) filter (where famille = 'echanges'), 'argent', count(*) filter (where famille = 'argent'),
                   'abonnement', count(*) filter (where famille = 'abonnement'), 'equipe', count(*) filter (where famille = 'equipe')) from faits)));
end $$;

revoke execute on function plateforme.exiger_client(uuid), plateforme.console_noter(uuid, text, timestamptz), plateforme.console_epingler(uuid, text, timestamptz), plateforme.console_poser_rappel(uuid, date, text, timestamptz),
  plateforme.console_clore_rappel(uuid, boolean, timestamptz), plateforme.console_rappels(uuid, date), plateforme.console_fiche_a_cote(uuid, timestamptz),
  plateforme.console_histoire(uuid, text, timestamptz, text, int) from public;
grant execute on function plateforme.console_noter(uuid, text, timestamptz), plateforme.console_epingler(uuid, text, timestamptz), plateforme.console_poser_rappel(uuid, date, text, timestamptz),
  plateforme.console_clore_rappel(uuid, boolean, timestamptz), plateforme.console_rappels(uuid, date), plateforme.console_fiche_a_cote(uuid, timestamptz),
  plateforme.console_histoire(uuid, text, timestamptz, text, int) to skanfact_app;
