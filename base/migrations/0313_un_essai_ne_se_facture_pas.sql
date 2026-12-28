-- 0313 — Une organisation rangée avec les tests ne se facture pas et ne reçoit plus de relance (1.390.471). Skander, 28/12/2026 : en désignant sa vraie
-- entreprise, deux factures allaient partir, en son nom, à des cabinets d'essai.
--
-- Le rangement (0225, 0256) sortait un essai des listes de la console, et de là seulement : le facturier (0171, 0220), le relanceur (0082) et ce que la
-- fenêtre de désignation annonce (0241) ne le regardaient pas. Une facture émise est une pièce fiscale : elle ne part jamais à un essai.
--
-- Et un cabinet d'essai se range avec les dossiers qu'il tient, d'un seul geste (`p_avec_dossiers`) : il fallait ranger chaque dossier avant lui, et la
-- console ne le proposait pas sur un dossier tenu. Un client qui lui a donné un mandat est une vraie entreprise : lui se range à part, ou empêche le geste.
-- Un cabinet qui a déjà reçu une facture d'abonnement est un client : il ne se range plus.

-- 0248, sans les essais : le choix d'offre d'un client à facturer.
create or replace function plateforme.choix_a_facturer(p_entreprise uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select coalesce(jsonb_agg(jsonb_build_object('entreprise', c.entreprise, 'choix', c.id, 'proprietaire', p.utilisateur) order by c.le), '[]'::jsonb)
    from (select distinct on (entreprise) * from plateforme.offre_choisie order by entreprise, le desc) c
    join plateforme.editeur d on true
    join socle.entreprise e on e.id = c.entreprise
    join plateforme.abonnement a on a.entreprise = c.entreprise
    cross join lateral (select m.utilisateur from socle.membre m where m.entreprise = d.entreprise and m.actif and 'proprietaire' = any(m.roles)
                         order by m.utilisateur limit 1) p
   where socle.moi() is null and (p_entreprise is null or c.entreprise = p_entreprise) and e.id <> d.entreprise and e.active and not e.essai and e.tenue_par is null
     and not a.offert and a.suspendu_le is null
     and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
     and not (a.resilie_le is not null and a.paye_jusqu_au is not null and a.paye_jusqu_au >= socle.aujourdhui())
     and not exists (select 1 from plateforme.facture_abonnement f where f.entreprise = c.entreprise and f.prepare_le >= c.le)
     and not exists (select 1 from plateforme.evenement_abonnement ev where ev.entreprise = c.entreprise and ev.nature = 'paye' and ev.par = 'exploitation' and ev.le >= c.le)
     and not exists (select 1 from plateforme.choix_refuse r where r.choix = c.id and r.le > now() - interval '1 day')
$$;

-- 0220, sans les essais : la période d'un cabinet à facturer.
create or replace function plateforme.cabinets_a_facturer(p_cabinet uuid, p_jour date) returns jsonb
language plpgsql security definer set search_path = pg_catalog, socle, plateforme as $$
declare v jsonb;
begin
  if socle.moi() is not null then return '[]'::jsonb; end if;
  insert into plateforme.abonnement_cabinet (cabinet, depuis)
    select c.cabinet, p_jour
      from (select distinct e.tenue_par cabinet from socle.entreprise e
             where e.tenue_par is not null and e.active and not e.exemple and (p_cabinet is null or e.tenue_par = p_cabinet)) c
     where not exists (select 1 from plateforme.abonnement_cabinet a where a.cabinet = c.cabinet)
       and not exists (select 1 from plateforme.cabinet_test t where t.cabinet = c.cabinet)
       and exists (select 1 from plateforme.dossiers_du_cabinet(c.cabinet, p_jour) d where d.payant)
  on conflict (cabinet) do nothing;
  select coalesce(jsonb_agg(jsonb_build_object('cabinet', x.cabinet, 'debut', x.debut, 'proprietaire', p.utilisateur) order by x.debut), '[]'::jsonb)
    into v
    from (select a.cabinet, plateforme.periode_cabinet(a.cabinet, p_jour) debut from plateforme.abonnement_cabinet a
           where (p_cabinet is null or a.cabinet = p_cabinet) and a.depuis <= p_jour) x
    join plateforme.editeur d on true
    cross join lateral (select m.utilisateur from socle.membre m where m.entreprise = d.entreprise and m.actif and 'proprietaire' = any(m.roles)
                         order by m.utilisateur limit 1) p
   where not plateforme.cabinet_offert(x.cabinet, p_jour)
     and not exists (select 1 from plateforme.cabinet_test t where t.cabinet = x.cabinet)
     and not exists (select 1 from plateforme.faveur_cabinet f where f.cabinet = x.cabinet and f.sans_facture_avant > p_jour)
     and not exists (select 1 from plateforme.facture_cabinet f where f.cabinet = x.cabinet and f.debut = x.debut)
     and not exists (select 1 from plateforme.facture_cabinet_refus r where r.cabinet = x.cabinet and r.debut = x.debut
                       and ((r.vide and not exists (select 1 from plateforme.dossiers_du_cabinet(x.cabinet, p_jour) dd where dd.payant))
                            or (not r.vide and r.le > now() - interval '1 day')));
  return v;
end $$;

-- 0248, sans les essais : ce qui partirait si une entreprise SkanFact était désignée ; un cabinet dit combien de dossiers il tient.
create or replace function plateforme.factures_en_attente_d_editeur(p_jour date) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select coalesce(jsonb_agg(x.v order by x.cabinet, x.nom, x.id), '[]'::jsonb) from (
    select false cabinet, e.raison_sociale nom, e.id,
           jsonb_build_object('sorte', 'client', 'id', e.id, 'nom', e.raison_sociale, 'offre', c.offre, 'periodicite', c.periodicite) v
      from (select distinct on (entreprise) * from plateforme.offre_choisie order by entreprise, le desc) c
      join socle.entreprise e on e.id = c.entreprise
      join plateforme.abonnement a on a.entreprise = c.entreprise
     where e.active and not e.essai and e.tenue_par is null
       and not a.offert and a.suspendu_le is null
       and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
       and not (a.resilie_le is not null and a.paye_jusqu_au is not null and a.paye_jusqu_au >= p_jour)
       and not exists (select 1 from plateforme.facture_abonnement f where f.entreprise = c.entreprise and f.prepare_le >= c.le)
     and not exists (select 1 from plateforme.evenement_abonnement ev where ev.entreprise = c.entreprise and ev.nature = 'paye' and ev.par = 'exploitation' and ev.le >= c.le)
    union all
    select true, o.nom, o.id, jsonb_build_object('sorte', 'cabinet', 'id', o.id, 'nom', o.nom,
             'tenus', (select count(*) from socle.entreprise d where d.tenue_par = o.id and not d.essai))
      from (select distinct e.tenue_par cabinet from socle.entreprise e where e.tenue_par is not null and e.active and not e.exemple) t
      join socle.organisation o on o.id = t.cabinet
     where not plateforme.cabinet_offert(t.cabinet, p_jour)
       and not exists (select 1 from plateforme.cabinet_test z where z.cabinet = t.cabinet)
       and exists (select 1 from plateforme.dossiers_du_cabinet(t.cabinet, p_jour) d where d.payant)
       and not exists (select 1 from plateforme.faveur_cabinet f where f.cabinet = t.cabinet and f.sans_facture_avant > p_jour)
       and not exists (select 1 from plateforme.facture_cabinet f where f.cabinet = t.cabinet
                         and f.debut = coalesce(plateforme.periode_cabinet(t.cabinet, p_jour), p_jour))
  ) x
$$;

-- 0278, sans les essais : ceux que le relanceur examine.
create or replace function plateforme.relances_a_examiner(p_jour date) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'entreprise', a.entreprise,
    'faits', jsonb_build_object('connu', true, 'essaiJusquAu', a.essai_jusqu_au, 'payeJusquAu', a.paye_jusqu_au, 'offre', a.offre,
      'periodicite', a.periodicite, 'resilieLe', a.resilie_le, 'suspenduLe', a.suspendu_le, 'offert', a.offert,
      'bacASable', e.essai, 'tenuParCabinet', e.tenue_par is not null, 'regles', plateforme.regles_abonnement_histoire()) || plateforme.faits_en_plus(a),
    'parties', (select coalesce(jsonb_agg(jsonb_build_object('echeance', r.echeance, 'rang', r.rang)), '[]'::jsonb)
                  from plateforme.relance_abonnement r where r.entreprise = a.entreprise),
    'adresses', (select coalesce(jsonb_agg(distinct u.email), '[]'::jsonb) from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
                  where m.entreprise = a.entreprise and m.actif and m.roles && array['proprietaire', 'administrateur']))), '[]'::jsonb)
    from plateforme.abonnement a join socle.entreprise e on e.id = a.entreprise
    cross join lateral (select greatest(a.essai_jusqu_au, coalesce(a.paye_jusqu_au, a.essai_jusqu_au)) echeance) x
   where e.active
     and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
     and (x.echeance >= p_jour - (coalesce((plateforme.regle_du_jour('grace', x.echeance + 1))[1], 0) + 1)
          or (a.delai_echeance = x.echeance and a.delai_jusqu_au >= p_jour - 1)
          or exists (select 1 from plateforme.offre_choisie c where c.entreprise = a.entreprise and c.le >= p_jour - 60))
     and x.echeance <= p_jour + coalesce((select max(j) from unnest(plateforme.regle_du_jour('relances', p_jour)) j), 0)
$$;

drop function plateforme.console_classer_cabinet_test(uuid, text, timestamptz);
create function plateforme.console_classer_cabinet_test(p_cabinet uuid, p_motif text, p_maintenant timestamptz, p_avec_dossiers boolean default false) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_nom text;
  v_reste text;
  v_tenus integer;
  v_d record;
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  perform plateforme.motif_sans_secret(p_motif);
  select nom into v_nom from socle.organisation where id = p_cabinet and type = 'cabinet' for update;
  if not found then perform socle.refus('ce cabinet n''existe pas'); end if;
  if exists (select 1 from plateforme.cabinet_test where cabinet = p_cabinet) then
    perform socle.refus('ce cabinet est déjà rangé avec les organisations de test');
  end if;
  if exists (select 1 from plateforme.facture_cabinet f where f.cabinet = p_cabinet) then
    perform socle.refus('ce cabinet a reçu une facture d''abonnement de SkanFact : c''est un client, il reste dans la liste');
  end if;
  -- Les dossiers qu'il tient, encore dans la liste : ils se rangent avec lui, si la direction l'a dit.
  select count(*) into v_tenus from socle.entreprise e
   where not e.essai and e.tenue_par = p_cabinet and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id);
  if v_tenus > 0 and not coalesce(p_avec_dossiers, false) then
    perform socle.refus(format('ce cabinet tient %s encore dans la liste : confirme que ce sont aussi des essais pour les ranger avec lui',
      case when v_tenus = 1 then 'un dossier' else v_tenus || ' dossiers' end));
  end if;
  -- Un client qui lui a donné un mandat a sa propre entreprise : la ranger ici cacherait un vrai client.
  select e.raison_sociale into v_reste
    from socle.entreprise e
   where not e.essai and e.tenue_par is distinct from p_cabinet
     and exists (select 1 from socle.mandat d where d.cabinet = p_cabinet and d.entreprise = e.id and d.statut in ('propose', 'actif'))
     and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
   order by e.raison_sociale, e.id limit 1;
  if v_reste is not null then
    perform socle.refus(format('« %s », une entreprise de la liste, lui a confié son dossier : range-la d''abord avec les tests, ou garde le cabinet', v_reste));
  end if;
  for v_d in select e.id, e.raison_sociale from socle.entreprise e
              where not e.essai and e.tenue_par = p_cabinet and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
              order by e.raison_sociale, e.id loop
    insert into plateforme.organisation_test (entreprise, motif, le, par) values (v_d.id, btrim(p_motif), p_maintenant, socle.moi());
    insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
      values (socle.moi(), v_role, 'clients.test_classee', v_d.id, btrim(p_motif), null, jsonb_build_object('nom', v_d.raison_sociale, 'cabinet', v_nom));
  end loop;
  insert into plateforme.cabinet_test (cabinet, motif, le, par) values (p_cabinet, btrim(p_motif), p_maintenant, socle.moi());
  insert into plateforme.geste_console (qui, role, geste, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.test_classee', p_cabinet, btrim(p_motif), null,
            jsonb_build_object('nom', v_nom) || case when v_tenus > 0 then jsonb_build_object('dossiers', v_tenus) else '{}'::jsonb end);
end $$;
revoke execute on function plateforme.console_classer_cabinet_test(uuid, text, timestamptz, boolean) from public;
grant execute on function plateforme.console_classer_cabinet_test(uuid, text, timestamptz, boolean) to skanfact_app;

-- 0256 : remettre un cabinet remet aussi les dossiers rangés avec lui (le même geste : le même instant). Ceux qu'on avait rangés à part y restent.
create or replace function plateforme.console_declasser_cabinet_test(p_cabinet uuid, p_motif text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_nom text;
  v_le timestamptz;
  v_d record;
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  perform plateforme.motif_sans_secret(p_motif);
  select o.nom into v_nom from socle.organisation o where o.id = p_cabinet;
  delete from plateforme.cabinet_test where cabinet = p_cabinet returning le into v_le;
  if not found then perform socle.refus('ce cabinet n''est pas rangé avec les organisations de test'); end if;
  for v_d in select e.id, e.raison_sociale from plateforme.organisation_test t join socle.entreprise e on e.id = t.entreprise
              where e.tenue_par = p_cabinet and t.le = v_le order by e.raison_sociale, e.id loop
    delete from plateforme.organisation_test where entreprise = v_d.id;
    insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
      values (socle.moi(), v_role, 'clients.test_remise', v_d.id, btrim(p_motif), null, jsonb_build_object('nom', v_d.raison_sociale, 'cabinet', v_nom));
  end loop;
  insert into plateforme.geste_console (qui, role, geste, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.test_remise', p_cabinet, btrim(p_motif), null, jsonb_build_object('nom', v_nom));
end $$;
