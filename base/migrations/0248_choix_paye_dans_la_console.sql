-- 0248 — Un paiement noté dans la console clôt le choix d'offre qui l'attendait (1.390.93 ; revue du 30/11, NCONS-1).
--
-- Le client choisit « Essentiel à l'année » ; la direction reçoit le virement d'une facture faite ailleurs et le note
-- (« Noter un paiement reçu », geste `payer` : il paie la période qui vient). Seule une facture préparée APRÈS le choix
-- l'écartait : la console proposait encore « Préparer sa facture… » pour une seconde année, le client lisait « SkanFact
-- prépare ta facture sur ce choix », et le facturier l'aurait préparée seul dès le lendemain. Un paiement noté par
-- l'exploitation après le choix le clôt, dans chaque lecture du choix qui attend.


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
     and not (a.resilie_le is not null and a.paye_jusqu_au is not null and a.paye_jusqu_au >= (now() at time zone 'Africa/Tunis')::date)
     and not exists (select 1 from plateforme.facture_abonnement f where f.entreprise = c.entreprise and f.prepare_le >= c.le)
     and not exists (select 1 from plateforme.evenement_abonnement ev where ev.entreprise = c.entreprise and ev.nature = 'paye' and ev.par = 'exploitation' and ev.le >= c.le)
     and not exists (select 1 from plateforme.choix_refuse r where r.choix = c.id and r.le > now() - interval '1 day')
$$;

create or replace function plateforme.choix_pour_facture(p_entreprise uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_editeur uuid := plateforme.editeur_de_mes_factures();
  v_choix plateforme.offre_choisie;
begin
  select c.* into v_choix from plateforme.offre_choisie c
   where c.entreprise = p_entreprise and not exists (select 1 from plateforme.facture_abonnement f where f.entreprise = c.entreprise and f.prepare_le >= c.le)
     and not exists (select 1 from plateforme.evenement_abonnement ev where ev.entreprise = c.entreprise and ev.nature = 'paye' and ev.par = 'exploitation' and ev.le >= c.le)
   order by c.le desc limit 1;
  if not found or p_entreprise = v_editeur then return null; end if;
  return jsonb_build_object(
    'choix', jsonb_build_object('id', v_choix.id, 'offre', v_choix.offre, 'periodicite', v_choix.periodicite, 'le', v_choix.le),
    'faits', plateforme.faits_pour_facture(p_entreprise),
    'abonne', (select jsonb_build_object('raisonSociale', e.raison_sociale, 'matricule', e.matricule_fiscal,
                 'email', (select u.email from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
                            where m.entreprise = e.id and m.actif and 'proprietaire' = any(m.roles) order by m.utilisateur limit 1))
                 from socle.entreprise e where e.id = p_entreprise),
    'factures', (select coalesce(jsonb_agg(jsonb_build_object('client', f.client_v10, 'editeur', f.editeur, 'piece', f.piece_v10, 'moisOffert', f.mois_offert)
                   order by f.debut desc, f.prepare_le desc), '[]'::jsonb)
                   from plateforme.facture_abonnement f where f.entreprise = p_entreprise));
end $$;

create or replace function plateforme.console_offres_choisies() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction']);
  return (select coalesce(jsonb_agg(x.v order by x.le), '[]'::jsonb) from (
    select c.le, jsonb_build_object('entreprise', jsonb_build_object('id', e.id, 'nom', e.raison_sociale), 'offre', c.offre,
             'periodicite', c.periodicite, 'le', c.le, 'par', u.nom,
             'refus', (select r.motif from plateforme.choix_refuse r where r.choix = c.id)) v
      from (select distinct on (entreprise) * from plateforme.offre_choisie order by entreprise, le desc) c
      join socle.entreprise e on e.id = c.entreprise
      join socle.utilisateur u on u.id = c.par
     where not exists (select 1 from plateforme.facture_abonnement f where f.entreprise = c.entreprise and f.prepare_le >= c.le)
     and not exists (select 1 from plateforme.evenement_abonnement ev where ev.entreprise = c.entreprise and ev.nature = 'paye' and ev.par = 'exploitation' and ev.le >= c.le)) x);
end $$;

create or replace function plateforme.offre_choisie_en_attente(p_entreprise uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select jsonb_build_object('id', c.id, 'offre', c.offre, 'periodicite', c.periodicite, 'le', c.le, 'par', u.nom,
           'refuse', exists (select 1 from plateforme.choix_refuse r where r.choix = c.id))
    from plateforme.offre_choisie c join socle.utilisateur u on u.id = c.par
   where c.entreprise = p_entreprise
     and not exists (select 1 from plateforme.facture_abonnement f where f.entreprise = c.entreprise and f.prepare_le >= c.le)
     and not exists (select 1 from plateforme.evenement_abonnement ev where ev.entreprise = c.entreprise and ev.nature = 'paye' and ev.par = 'exploitation' and ev.le >= c.le)
   order by c.le desc limit 1
$$;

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
       and not (a.resilie_le is not null and a.paye_jusqu_au is not null and a.paye_jusqu_au >= p_jour)
       and not exists (select 1 from plateforme.facture_abonnement f where f.entreprise = c.entreprise and f.prepare_le >= c.le)
     and not exists (select 1 from plateforme.evenement_abonnement ev where ev.entreprise = c.entreprise and ev.nature = 'paye' and ev.par = 'exploitation' and ev.le >= c.le)
    union all
    select true, o.nom, o.id, jsonb_build_object('sorte', 'cabinet', 'id', o.id, 'nom', o.nom)
      from (select distinct e.tenue_par cabinet from socle.entreprise e where e.tenue_par is not null and e.active and not e.exemple) t
      join socle.organisation o on o.id = t.cabinet
     where not plateforme.cabinet_offert(t.cabinet, p_jour)
       and exists (select 1 from plateforme.dossiers_du_cabinet(t.cabinet, p_jour) d where d.payant)
       and not exists (select 1 from plateforme.faveur_cabinet f where f.cabinet = t.cabinet and f.sans_facture_avant > p_jour)
       and not exists (select 1 from plateforme.facture_cabinet f where f.cabinet = t.cabinet
                         and f.debut = coalesce(plateforme.periode_cabinet(t.cabinet, p_jour), p_jour))
  ) x
$$;
