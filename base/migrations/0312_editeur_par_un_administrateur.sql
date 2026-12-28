-- 0312 — L'entreprise SkanFact se désigne et facture par qui la tient : son propriétaire ou un de ses administrateurs (1.390.471 ;
-- docs/abonnement.md, B1). Skander, 28/12/2026 : l'entreprise a été créée par une autre personne de la famille, qui en est propriétaire ; lui,
-- administrateur, ne la voyait pas dans « Désigner l'entreprise SkanFact », et ne voyait que l'entreprise d'essai qu'il ne voulait pas.
--
-- Un administrateur fait déjà, dans cette entreprise, tout ce que nos factures demandent : écrire une pièce, l'émettre, encaisser. La règle ne
-- change donc rien à ce qu'il peut y faire ; elle cesse de l'exiger deux fois. Un autre rôle (un commercial, la comptabilité, la lecture) ne
-- suffit pas. Ce qui part seul (0171, 0220) s'écrit toujours au nom du propriétaire : rien n'y change.

-- Tient-on cette entreprise ? Propriétaire ou administrateur, et actif.
create function plateforme.je_tiens(p_entreprise uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, socle as $$
  select exists (select 1 from socle.membre m
                  where m.entreprise = p_entreprise and m.utilisateur = socle.moi() and m.actif and m.roles && array['proprietaire', 'administrateur'])
$$;
revoke execute on function plateforme.je_tiens(uuid) from public;

-- 0097, avec cette règle : l'entreprise SkanFact est désignée, et je la tiens ; sinon, rien ne se facture.
create or replace function plateforme.editeur_de_mes_factures() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v uuid;
begin
  select d.entreprise into v from plateforme.editeur d;
  if v is null then perform socle.refus('l''entreprise SkanFact n''est pas désignée : la direction la désigne dans les Réglages, « Nos factures »'); end if;
  if not plateforme.je_tiens(v) then
    perform socle.refus('nos factures s''écrivent dans l''entreprise SkanFact : il faut en être propriétaire ou administrateur');
  end if;
  return v;
end $$;

-- 0241, avec cette règle : `aMoi` dit si je tiens celle qui est désignée ; chaque entreprise qu'on peut désigner dit qui en est propriétaire et
-- le rôle que j'y ai. Mon adresse, pour savoir quel compte faire inviter quand la bonne entreprise n'est pas dans la liste.
create or replace function plateforme.console_editeur() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return jsonb_build_object(
    'editeur', (select jsonb_build_object('entreprise', e.id, 'raisonSociale', e.raison_sociale, 'matricule', e.matricule_fiscal,
                  'poseLe', d.pose_le, 'posePar', (select u.nom from socle.utilisateur u where u.id = d.pose_par),
                  'aMoi', plateforme.je_tiens(e.id),
                  'factures', (select count(*) from plateforme.nos_factures_d_abonnement() f where f.editeur = e.id),
                  'sansRib', not plateforme.fiche_a_un_rib(e.id))
                  from plateforme.editeur d join socle.entreprise e on e.id = d.entreprise),
    'possibles', (select coalesce(jsonb_agg(jsonb_build_object('entreprise', e.id, 'raisonSociale', e.raison_sociale, 'matricule', e.matricule_fiscal,
                    'sansRib', not plateforme.fiche_a_un_rib(e.id),
                    'role', case when 'proprietaire' = any(m.roles) then 'proprietaire' else 'administrateur' end,
                    'proprietaire', (select u.nom from socle.membre p join socle.utilisateur u on u.id = p.utilisateur
                                      where p.entreprise = e.id and p.actif and 'proprietaire' = any(p.roles) order by p.depuis, p.utilisateur limit 1))
                    order by e.raison_sociale, e.id), '[]'::jsonb)
                    from socle.membre m join socle.entreprise e on e.id = m.entreprise
                   where m.utilisateur = socle.moi() and m.actif and m.roles && array['proprietaire', 'administrateur'] and not e.essai and e.active),
    'monAdresse', (select u.email from socle.utilisateur u where u.id = socle.moi()),
    'enAttente', plateforme.factures_en_attente_d_editeur((now() at time zone 'Africa/Tunis')::date));
end $$;

-- 0240, avec cette règle : la direction désigne une entreprise qu'elle tient. Tout le reste est à l'identique.
create or replace function plateforme.console_poser_editeur(p_entreprise uuid, p_motif text) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_nom text;
  v_avant uuid;
  v_ligne plateforme.abonnement;
  v_evenement uuid;
  v_geste uuid;
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  select e.raison_sociale into v_nom from socle.entreprise e
   where e.id = p_entreprise and not e.essai and e.active
     and plateforme.je_tiens(e.id);
  if v_nom is null then perform socle.refus('nos factures naissent dans une entreprise dont tu es propriétaire ou administrateur : ce n''est pas le cas de celle-ci'); end if;
  select d.entreprise into v_avant from plateforme.editeur d for update;
  if v_avant = p_entreprise then perform socle.refus('c''est déjà l''entreprise de nos factures'); end if;
  if v_avant is not null and exists (select 1 from plateforme.nos_factures_d_abonnement() f where f.editeur = v_avant) then
    perform socle.refus('des factures sont déjà préparées dans l''entreprise SkanFact désignée : elles y vivent, et elle ne se change plus');
  end if;
  insert into plateforme.editeur (seul, entreprise, pose_par) values (true, p_entreprise, socle.moi())
    on conflict (seul) do update set entreprise = excluded.entreprise, pose_le = now(), pose_par = excluded.pose_par;
  -- Elle ne se facture pas à elle-même.
  select * into v_ligne from plateforme.abonnement a where a.entreprise = p_entreprise for update;
  if found and not v_ligne.offert then
    update plateforme.abonnement set offert = true, modifie_le = now() where entreprise = p_entreprise;
    insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, avant, apres)
      values (p_entreprise, 'offert', 'exploitation', 'l''entreprise de SkanFact : elle ne se facture pas à elle-même',
              plateforme.ligne_abonnement(v_ligne), plateforme.ligne_abonnement(v_ligne) || jsonb_build_object('offert', true))
      returning id into v_evenement;
  end if;
  insert into plateforme.geste_console (qui, role, geste, entreprise, evenement, motif, avant, apres)
    values (socle.moi(), v_role, 'factures.editeur', p_entreprise, v_evenement, btrim(p_motif),
            case when v_avant is null then null else jsonb_build_object('entreprise', v_avant,
              'raisonSociale', (select e.raison_sociale from socle.entreprise e where e.id = v_avant)) end,
            jsonb_build_object('entreprise', p_entreprise, 'raisonSociale', v_nom))
    returning id into v_geste;
  return v_geste;
end $$;
