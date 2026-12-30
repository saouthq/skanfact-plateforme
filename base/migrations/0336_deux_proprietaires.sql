-- 0336 — Deux propriétaires (1.390.501 ; docs/equipe.md E10 ; docs/cadrage/03-droits.md D4).
--
-- Un père ouvre l'entreprise à la place de son fils ; deux associés la tiennent à parts égales. L'administrateur a presque tout, mais l'abonnement, le
-- comptable et la propriété restaient à un seul. Un propriétaire en nomme un second : c'est le MÊME rôle (« proprietaire »), donc les mêmes écrans et les mêmes
-- droits, partout, sans une ligne de plus dans les gardes. Ce qui départage les deux, c'est l'ancienneté : le plus ancien peut reprendre la propriété à celui qui
-- l'a reçue après lui, jamais l'inverse (sinon nommer quelqu'un serait lui donner le pouvoir de prendre l'entreprise). Chacun peut y renoncer tant qu'il en reste un.

-- 1. La base ne tient plus « un seul » ; elle tient toujours « au moins un » (les gestes plus bas). L'ancienneté : depuis quand cette personne est
--    propriétaire. Vide pour qui l'est depuis son entrée (« depuis ») : le créateur, et toutes les lignes d'avant.
drop index socle.membre_un_proprietaire;
create index membre_proprietaires on socle.membre (entreprise) where actif and entreprise is not null and 'proprietaire' = any (roles);
alter table socle.membre add column proprietaire_depuis timestamptz;

-- 2. Les gestes. La propriété d'une entreprise change par un geste à la fois : deux propriétaires qui renoncent au même instant ne la laissent pas sans personne.
create function socle.verrou_propriete(p_entreprise uuid) returns void
language sql volatile security definer set search_path = pg_catalog, socle as $$
  select pg_advisory_xact_lock(hashtext('socle.propriete:' || p_entreprise::text));
$$;
revoke execute on function socle.verrou_propriete(uuid) from public;

-- Nommer un copropriétaire : quelqu'un qui est déjà dans l'équipe. Il gagne des droits, personne n'en perd : pas d'accord à attendre (la cession, elle, l'attend).
create function socle.nommer_coproprietaire(p_membre uuid, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare m socle.membre; v_ent uuid;
begin
  select entreprise into v_ent from socle.membre where id = p_membre and entreprise is not null;
  if v_ent is null or v_ent not in (select socle.mes_entreprises()) then perform socle.refus('membre introuvable'); end if;
  perform socle.verrou_propriete(v_ent);
  select * into m from socle.membre where id = p_membre for update;
  if not m.actif then perform socle.refus('membre introuvable'); end if;
  if not ('proprietaire' = any(socle.mes_roles(v_ent))) then perform socle.refus('seul un propriétaire nomme un copropriétaire'); end if;
  if 'proprietaire' = any(m.roles) then perform socle.refus('cette personne est déjà propriétaire'); end if;
  -- Son rang : après tous les propriétaires d'aujourd'hui, même si l'horloge de la base et celle du serveur ne s'accordent pas.
  update socle.membre set roles = array['proprietaire'], proprietaire_depuis = greatest(p_maintenant,
    (select max(coalesce(x.proprietaire_depuis, x.depuis)) from socle.membre x where x.entreprise = v_ent and x.actif and 'proprietaire' = any(x.roles)) + interval '1 microsecond')
   where id = m.id;
  -- La propriété qu'on lui cédait encore n'a plus d'objet : elle la partage.
  update socle.transfert_propriete set annule_le = p_maintenant where entreprise = v_ent and vers = m.utilisateur and accepte_le is null and annule_le is null;
  perform socle.tracer(v_ent, 'socle.propriete.nommer', 'membre', m.id, jsonb_build_object('roles', m.roles), jsonb_build_object('roles', array['proprietaire']));
end $$;

-- Reprendre la propriété à un copropriétaire, ou y renoncer soi-même : la personne redevient administratrice, et garde tout le reste.
create function socle.retirer_coproprietaire(p_membre uuid, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare m socle.membre; moi socle.membre; v_ent uuid;
begin
  select entreprise into v_ent from socle.membre where id = p_membre and entreprise is not null;
  if v_ent is null or v_ent not in (select socle.mes_entreprises()) then perform socle.refus('membre introuvable'); end if;
  perform socle.verrou_propriete(v_ent);
  select * into m from socle.membre where id = p_membre for update;
  if not m.actif or not ('proprietaire' = any(m.roles)) then perform socle.refus('cette personne n''est pas propriétaire'); end if;
  select * into moi from socle.membre x where x.entreprise = v_ent and x.utilisateur = socle.moi() and x.actif and 'proprietaire' = any(x.roles);
  if moi.id is null then perform socle.refus('seul un propriétaire reprend la propriété à un copropriétaire'); end if;
  if m.id = moi.id then
    if not exists (select 1 from socle.membre x where x.entreprise = v_ent and x.actif and x.id <> m.id and 'proprietaire' = any(x.roles)) then
      perform socle.refus('tu es seul propriétaire : nomme d''abord un copropriétaire, ou cède la propriété');
    end if;
  elsif (coalesce(moi.proprietaire_depuis, moi.depuis), moi.id) > (coalesce(m.proprietaire_depuis, m.depuis), m.id) then
    perform socle.refus('cette personne était propriétaire avant toi : elle peut te reprendre la propriété, pas l''inverse');
  end if;
  update socle.membre set roles = array['administrateur'], proprietaire_depuis = null where id = m.id;
  -- La propriété qu'elle cédait à quelqu'un n'est plus la sienne à céder.
  update socle.transfert_propriete set annule_le = p_maintenant where entreprise = v_ent and de = m.utilisateur and accepte_le is null and annule_le is null;
  perform socle.tracer(v_ent, 'socle.propriete.retirer', 'membre', m.id, jsonb_build_object('roles', m.roles), jsonb_build_object('roles', array['administrateur']));
end $$;
revoke execute on function socle.nommer_coproprietaire(uuid, timestamptz), socle.retirer_coproprietaire(uuid, timestamptz) from public;
grant execute on function socle.nommer_coproprietaire(uuid, timestamptz), socle.retirer_coproprietaire(uuid, timestamptz) to skanfact_app;

-- 3. La cession (0003) : chacun cède SA place, avec son ancienneté. Deux propriétaires peuvent en avoir chacun une qui attend : celle de l'un n'efface pas
--    celle de l'autre.
drop index socle.un_transfert_ouvert;
create unique index un_transfert_ouvert on socle.transfert_propriete (entreprise, de) where accepte_le is null and annule_le is null;

create or replace function socle.demander_transfert(p_entreprise uuid, p_vers uuid) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare v uuid;
begin
  if not ('proprietaire' = any(socle.mes_roles(p_entreprise))) then
    perform socle.refus('seul le propriétaire transfère la propriété');
  end if;
  if not exists (select 1 from socle.membre where entreprise = p_entreprise and utilisateur = p_vers and actif) then
    perform socle.refus('la propriété se transfère à un membre de l''équipe');
  end if;
  if p_vers = socle.moi() then perform socle.refus('tu es déjà le propriétaire'); end if;
  if exists (select 1 from socle.membre where entreprise = p_entreprise and utilisateur = p_vers and actif and 'proprietaire' = any(roles)) then
    perform socle.refus('cette personne est déjà propriétaire');
  end if;
  -- Une nouvelle demande remplace celle qui attendait encore.
  update socle.transfert_propriete set annule_le = now() where entreprise = p_entreprise and de = socle.moi() and accepte_le is null and annule_le is null;
  insert into socle.transfert_propriete (entreprise, de, vers) values (p_entreprise, socle.moi(), p_vers) returning id into v;
  perform socle.tracer(p_entreprise, 'socle.propriete.demander_transfert', 'transfert_propriete', v, null, jsonb_build_object('vers', p_vers));
  return v;
end $$;

create or replace function socle.accepter_transfert(p_transfert uuid, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare t record; v_depuis timestamptz;
begin
  perform socle.verrou_propriete(x.entreprise) from socle.transfert_propriete x where x.id = p_transfert;
  select * into t from socle.transfert_propriete where id = p_transfert for update;
  if not found or t.vers <> socle.moi() or t.accepte_le is not null or t.annule_le is not null then
    perform socle.refus('ce transfert n''est plus valable');
  end if;
  -- Il faut être encore membre, et que le demandeur soit encore le propriétaire : sinon
  -- l'entreprise resterait sans propriétaire (D4).
  if not exists (select 1 from socle.membre where entreprise = t.entreprise and utilisateur = t.vers and actif)
     or not exists (select 1 from socle.membre where entreprise = t.entreprise and utilisateur = t.de and actif and 'proprietaire' = any(roles)) then
    perform socle.refus('ce transfert n''est plus valable');
  end if;
  -- Sa place, avec son ancienneté : qui était copropriétaire du premier l'est de celui qui le remplace, et garde son rang.
  select coalesce(m.proprietaire_depuis, m.depuis) into v_depuis from socle.membre m where m.entreprise = t.entreprise and m.utilisateur = t.de;
  update socle.membre set roles = array['administrateur'], proprietaire_depuis = null where entreprise = t.entreprise and utilisateur = t.de and 'proprietaire' = any(roles);
  update socle.membre set roles = array(select distinct r from unnest(array_append(roles, 'proprietaire')) r),
         proprietaire_depuis = least(v_depuis, case when 'proprietaire' = any(roles) then coalesce(proprietaire_depuis, depuis) end)
   where entreprise = t.entreprise and utilisateur = t.vers and actif;
  update socle.transfert_propriete set accepte_le = p_maintenant where id = t.id;
  perform socle.tracer(t.entreprise, 'socle.propriete.accepter_transfert', 'transfert_propriete', t.id,
    jsonb_build_object('proprietaire', t.de), jsonb_build_object('proprietaire', t.vers));
end $$;

-- 4. Le serveur agit parfois au nom du propriétaire (envoyer à la TTN, enregistrer un paiement en ligne, émettre un contrat) : un seul, le plus ancien. Sans
--    cela, deux propriétaires faisaient tomber le tour de TOUTES les entreprises (une sous-requête qui rend deux lignes), ou émettaient deux fois.
create function socle.premier_proprietaire(p_entreprise uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, socle as $$
  select m.utilisateur from socle.membre m where m.entreprise = p_entreprise and m.actif and 'proprietaire' = any(m.roles)
   order by coalesce(m.proprietaire_depuis, m.depuis), m.id limit 1
$$;
revoke execute on function socle.premier_proprietaire(uuid) from public;

create or replace function ventes.envois_ttn_dus(p_maintenant timestamptz) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, ventes as $$
  select coalesce(jsonb_agg(jsonb_build_object('piece', x.piece, 'entreprise', x.entreprise,
      'proprietaire', socle.premier_proprietaire(x.entreprise))
      order by x.prochain_essai), '[]'::jsonb)
    from (select piece, entreprise, prochain_essai from ventes.envoi_ttn
           where statut in ('a_envoyer', 'deposee') and prochain_essai <= p_maintenant and (bail is null or bail < p_maintenant)
           order by prochain_essai limit 50) x
$$;

create or replace function ventes.paiement_a_verifier(p_id uuid, p_ref text) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, ventes as $$
  select jsonb_build_object('id', x.id, 'entreprise', x.entreprise, 'piece', x.piece, 'piece_v10', p.ref_v10, 'numero', p.numero_texte,
      'montant', x.montant::text, 'devise', x.devise, 'decimales', dv.decimales, 'statut', x.statut, 'ref', x.ref,
      'retour_empreinte', x.retour_empreinte, 'portefeuille', pr.portefeuille, 'cle_scellee', pr.cle_scellee, 'compte_v10', pr.compte_v10,
      'proprietaire', socle.premier_proprietaire(x.entreprise))
    from ventes.paiement_en_ligne x
    join ventes.piece p on p.id = x.piece
    join socle.devise dv on dv.code = x.devise
    left join ventes.prestataire pr on pr.entreprise = x.entreprise
   where (p_id is not null and x.id = p_id) or (p_ref is not null and x.ref = p_ref)
$$;

create or replace function ventes.contrats_dus(p_jour date) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle as $$
  select coalesce(jsonb_agg(jsonb_build_object('entreprise', d.entreprise, 'cle', d.cle, 'proprietaire', m.utilisateur) order by d.entreprise, d.cle), '[]'::jsonb)
    from socle.dossier_v10 d
    join lateral (select socle.premier_proprietaire(d.entreprise) utilisateur) m on m.utilisateur is not null
   where d.collection = 'recurring'
     and d.contenu ->> 'emettreSeul' = 'true'
     and coalesce(d.contenu ->> 'active', 'true') <> 'false'
     -- Comparées en texte (AAAA-MM-JJ) : une date mal écrite dans un contrat ne fait jamais tomber le tour de tous.
     and d.contenu ->> 'nextDate' ~ '^\d{4}-\d{2}-\d{2}$'
     and d.contenu ->> 'nextDate' <= p_jour::text
     and not (coalesce(d.contenu ->> 'endDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and d.contenu ->> 'nextDate' > d.contenu ->> 'endDate')
     and coalesce(d.contenu -> 'refusServeur' ->> 'le', '') <> p_jour::text
$$;

-- 5. Une entreprise d'essai par personne : celle qu'elle a ouverte. Être copropriétaire de l'essai d'un autre ne prive pas du sien.
create or replace function socle.creer_entreprise_essai() returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare v_org uuid; v_ent uuid; v_nom text;
begin
  if socle.moi() is null then perform socle.refus('personne n''est connecté'); end if;
  if exists (select 1 from socle.entreprise e join socle.membre m on m.entreprise = e.id
              where e.essai and m.utilisateur = socle.moi() and m.actif and 'proprietaire' = any(m.roles) and m.proprietaire_depuis is null) then
    perform socle.refus('tu as déjà une entreprise d''essai');
  end if;
  select nom into v_nom from socle.utilisateur where id = socle.moi();
  insert into socle.organisation (type, nom) values ('independant', 'Essai de ' || v_nom) returning id into v_org;
  insert into socle.entreprise (organisation, raison_sociale, essai) values (v_org, 'Entreprise d''essai de ' || v_nom, true) returning id into v_ent;
  insert into socle.etablissement (entreprise, code, nom, type) values (v_ent, '000', 'Siège', 'siege');
  insert into socle.membre (utilisateur, entreprise, roles) values (socle.moi(), v_ent, array['proprietaire']);
  insert into socle.serie (entreprise, type, prefixe, legale) values (v_ent, 'facture', 'FAC', true);
  insert into socle.tiers (entreprise, nature, raison_sociale, identifiant, type_identifiant, adresse, email) values
    (v_ent, 'societe', 'Menuiserie du Lac (exemple)', '1234567A', 'matricule', '12 rue du Lac, Tunis', 'contact@exemple.tn'),
    (v_ent, 'personne', 'Amel Ben Salah (exemple)', null, null, 'Sfax', null),
    (v_ent, 'etranger', 'Atelier Lumière (exemple)', null, null, 'Lyon', null);
  update socle.tiers set pays = 'FR', devise = 'EUR' where entreprise = v_ent and nature = 'etranger';
  perform socle.tracer(v_ent, 'socle.entreprise.creer', 'entreprise', v_ent, null, jsonb_build_object('essai', true));
  return v_ent;
end $$;

-- 6. La console nomme UN propriétaire par client (la liste, à qui écrire, qui appeler) : le plus ancien propriétaire, pas le plus ancien membre. Le père qui a
--    ouvert l'entreprise, puis cédé la propriété, y est entré le premier.
create or replace function plateforme.console_entreprises(p_entreprise uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'raisonSociale', e.raison_sociale, 'matricule', e.matricule_fiscal, 'active', e.active,
      'creeLe', (e.cree_le at time zone e.fuseau)::date,
      'organisation', jsonb_build_object('id', o.id, 'type', o.type, 'nom', o.nom),
      'tenuePar', (select c.nom from socle.organisation c where c.id = e.tenue_par),
      'faits', jsonb_build_object('connu', a.entreprise is not null, 'essaiJusquAu', a.essai_jusqu_au, 'payeJusquAu', a.paye_jusqu_au,
        'offre', a.offre, 'periodicite', a.periodicite, 'resilieLe', a.resilie_le, 'suspenduLe', a.suspendu_le,
        'offert', coalesce(a.offert, false), 'bacASable', e.essai, 'tenuParCabinet', e.tenue_par is not null),
      'proprietaire', (select jsonb_build_object('nom', u.nom, 'email', u.email) from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
                        where m.entreprise = e.id and m.actif and 'proprietaire' = any(m.roles) order by coalesce(m.proprietaire_depuis, m.depuis), m.id limit 1),
      'membres', (select count(*) from socle.membre m where m.entreprise = e.id and m.actif),
      -- Le dernier instant où quelqu'un a travaillé DANS cette entreprise (socle.activite) : ni ailleurs, ni une connexion.
      'derniereActivite', (select max(a.derniere) from socle.activite a where a.entreprise = e.id),
      'pieces', coalesce((select k.n from socle.compte_pieces k where k.entreprise = e.id), 0)
    ) order by e.cree_le desc, e.id), '[]'::jsonb)
    from socle.entreprise e join socle.organisation o on o.id = e.organisation
    left join plateforme.abonnement a on a.entreprise = e.id
   where not e.essai and (p_entreprise is null or e.id = p_entreprise));
end
$$;

create or replace function plateforme.console_derniers_contacts(p_entreprises uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_object_agg(e.id, jsonb_build_object('contact', c.v, 'personne', p.nom, 'telephone', p.telephone)), '{}'::jsonb)
    from (select distinct x id from unnest(p_entreprises) x) e
    left join lateral (
      select jsonb_build_object('le', x.le, 'sorte', x.sorte, 'resultat', x.resultat, 'qui', u.nom) v
        from (select n.le, 'appel' sorte, n.resultat, n.qui from plateforme.note_appel n where n.entreprise = e.id
              union all
              -- Un message que l'équipe a commencé : une réponse à une demande du client parle d'autre chose.
              select m.ecrit_le, 'message', null, m.auteur from plateforme.demande_support d join plateforme.message_support m on m.demande = d.id
               where d.entreprise = e.id and d.canal = 'skanfact' and m.cote = 'equipe') x
        join socle.utilisateur u on u.id = x.qui
       order by x.le desc limit 1) c on true
    -- Son numéro, vérifié seulement (la règle de la fiche, 0110).
    left join lateral (
      select u.nom, case when u.telephone_verifie_le is not null then u.telephone end telephone
        from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
       where m.entreprise = e.id and m.actif and 'proprietaire' = any(m.roles) order by coalesce(m.proprietaire_depuis, m.depuis), m.id limit 1) p on true);
end $$;

create or replace function plateforme.console_destinataires(p_entreprises uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_object_agg(d.entreprise, jsonb_build_object('id', d.id, 'nom', d.nom)), '{}'::jsonb)
    from (select distinct on (m.entreprise) m.entreprise, u.id, u.nom
            from socle.membre m join socle.utilisateur u on u.id = m.utilisateur join socle.entreprise e on e.id = m.entreprise
           where m.entreprise = any(p_entreprises) and m.actif and not e.essai
           order by m.entreprise, ('proprietaire' = any(m.roles)) desc, coalesce(m.proprietaire_depuis, m.depuis), u.id) d);
end $$;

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
                                      where p.entreprise = e.id and p.actif and 'proprietaire' = any(p.roles) order by coalesce(p.proprietaire_depuis, p.depuis), p.utilisateur limit 1))
                    order by e.raison_sociale, e.id), '[]'::jsonb)
                    from socle.membre m join socle.entreprise e on e.id = m.entreprise
                   where m.utilisateur = socle.moi() and m.actif and m.roles && array['proprietaire', 'administrateur'] and not e.essai and e.active),
    'monAdresse', (select u.email from socle.utilisateur u where u.id = socle.moi()),
    'enAttente', plateforme.factures_en_attente_d_editeur(socle.aujourdhui()));
end $$;

-- La facture d'abonnement que le serveur prépare seul part à la même adresse que celle préparée depuis la console : à deux, l'une des deux venait au hasard
--    des identifiants.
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
                 'email', (select u.email from socle.utilisateur u where u.id = socle.premier_proprietaire(e.id)))
                 from socle.entreprise e where e.id = p_entreprise),
    'factures', (select coalesce(jsonb_agg(jsonb_build_object('client', f.client_v10, 'editeur', f.editeur, 'piece', f.piece_v10, 'moisOffert', f.mois_offert)
                   order by f.debut desc, f.prepare_le desc), '[]'::jsonb)
                   from plateforme.facture_abonnement f where f.entreprise = p_entreprise));
end $$;

create or replace function plateforme.console_entreprise(p_entreprise uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_fuseau text;
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  select e.fuseau into v_fuseau from socle.entreprise e where e.id = p_entreprise and not e.essai;
  if v_fuseau is null then return null; end if;
  return (select jsonb_build_object(
      'id', e.id, 'raisonSociale', e.raison_sociale, 'matricule', e.matricule_fiscal, 'formeJuridique', e.forme_juridique,
      'active', e.active, 'devise', e.devise_base, 'creeLe', (e.cree_le at time zone e.fuseau)::date,
      'organisation', jsonb_build_object('id', o.id, 'type', o.type, 'nom', o.nom),
      'tenuePar', (select c.nom from socle.organisation c where c.id = e.tenue_par),
      'faits', jsonb_build_object('connu', a.entreprise is not null, 'essaiJusquAu', a.essai_jusqu_au, 'payeJusquAu', a.paye_jusqu_au,
        'offre', a.offre, 'periodicite', a.periodicite, 'resilieLe', a.resilie_le, 'suspenduLe', a.suspendu_le,
        'offert', coalesce(a.offert, false), 'bacASable', e.essai, 'tenuParCabinet', e.tenue_par is not null),
      'ligne', plateforme.ligne_abonnement(a),
      'membres', (select coalesce(jsonb_agg(jsonb_build_object('nom', u.nom, 'email', u.email, 'roles', m.roles, 'depuis', m.depuis,
                     'derniereConnexion', (select max(s.derniere_activite) from socle.session s where s.utilisateur = u.id),
                     -- Son dernier geste dans CETTE entreprise (une personne peut en tenir plusieurs).
                     'derniereIci', (select a.derniere from socle.activite a where a.entreprise = e.id and a.utilisateur = u.id))
                     order by ('proprietaire' = any(m.roles)) desc, case when 'proprietaire' = any(m.roles) then coalesce(m.proprietaire_depuis, m.depuis) end, u.nom), '[]'::jsonb)
                    from socle.membre m join socle.utilisateur u on u.id = m.utilisateur where m.entreprise = e.id and m.actif),
      'comptes', jsonb_build_object(
        'etablissements', (select count(*) from socle.etablissement t where t.entreprise = e.id and t.actif),
        'caisses', (select count(*) from caisse.caisse k where k.entreprise = e.id and k.active),
        'salaries', (select count(*) from paie.salarie s where s.entreprise = e.id and s.date_sortie is null),
        'piecesCreees', plateforme.pieces_creees(e.id),
        -- Les pièces émises, mois par mois, sur les douze derniers mois (jour de l'entreprise).
        'piecesEmises', (select coalesce(jsonb_agg(jsonb_build_object('mois', x.mois, 'n', x.n) order by x.mois), '[]'::jsonb) from (
            select to_char(p.emise_le at time zone e.fuseau, 'YYYY-MM') mois, count(*) n from ventes.piece p
             where p.entreprise = e.id and p.statut = 'emise' and p.emise_le > now() - interval '12 months'
             group by 1) x)),
      'derniereActivite', (select max(a.derniere) from socle.activite a where a.entreprise = e.id),
      'prolongeDejaUneFois', exists (select 1 from plateforme.evenement_abonnement v where v.entreprise = e.id and v.nature = 'essai_prolonge'),
      'evenements', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'le', v.le, 'nature', v.nature, 'par', v.par, 'motif', v.motif,
                        'avant', v.avant, 'apres', v.apres,
                        'qui', (select jsonb_build_object('nom', u.nom, 'role', g.role) from plateforme.geste_console g
                                  join socle.utilisateur u on u.id = g.qui where g.evenement = v.id))
                        order by v.le desc, v.id desc), '[]'::jsonb)
                       from plateforme.evenement_abonnement v where v.entreprise = e.id))
    from socle.entreprise e join socle.organisation o on o.id = e.organisation
    left join plateforme.abonnement a on a.entreprise = e.id
   where e.id = p_entreprise);
end
$$;

create or replace function plateforme.console_support_personnes(p_entreprise uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nom', u.nom, 'roles', m.roles)
            order by ('proprietaire' = any(m.roles)) desc, case when 'proprietaire' = any(m.roles) then coalesce(m.proprietaire_depuis, m.depuis) end, u.nom, u.id), '[]'::jsonb)
            from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
           where m.entreprise = p_entreprise and m.actif);
end $$;

-- Son téléphone est le SIEN : à deux propriétaires, celui de l'autre s'affichait à côté de son nom.
create or replace function plateforme.console_identites(p_jour date, p_entreprise uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  if p_jour is null then perform socle.refus('le jour de la liste manque'); end if;
  return jsonb_build_object(
    'entreprises', (select coalesce(jsonb_object_agg(e.id, jsonb_build_object(
        'numero', plateforme.numero_texte(e.id), 'ville', e.ville,
        'telephone', (select case when u.telephone_verifie_le is not null then u.telephone end from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
                       where m.entreprise = e.id and m.actif and 'proprietaire' = any(m.roles)
                       order by coalesce(m.proprietaire_depuis, m.depuis), m.id limit 1),
        'dernierAppel', (select jsonb_build_object('le', n.le, 'resultat', n.resultat, 'qui', (select u.nom from socle.utilisateur u where u.id = n.qui))
                           from plateforme.note_appel n where n.entreprise = e.id order by n.le desc limit 1))), '{}'::jsonb)
      from socle.entreprise e where not e.essai and (p_entreprise is null or e.id = p_entreprise)),
    'cabinets', (select coalesce(jsonb_object_agg(o.id, plateforme.numero_texte(o.id)), '{}'::jsonb) from socle.organisation o where o.type = 'cabinet'),
    -- Les groupes de la console et leurs sociétés ce jour-là (0106 : `depuis <= J < retire_le`) : une ligne de la liste.
    'groupes', (select coalesce(jsonb_object_agg(g.id, jsonb_build_object('numero', plateforme.numero_texte(g.id), 'nom', g.nom,
        'membres', (select coalesce(jsonb_agg(m.entreprise order by m.depuis, m.entreprise), '[]'::jsonb) from plateforme.groupe_membre m
                     where m.groupe = g.id and m.depuis <= p_jour and (m.retire_le is null or p_jour < m.retire_le)))), '{}'::jsonb)
      from plateforme.groupe g));
end $$;

-- 7. La reprise d'une entreprise (0112) : chaque propriétaire qui la perdrait est prévenu et peut s'y opposer, pas seulement le premier. Et l'un des deux peut
--    être le repreneur : au décès de l'autre, il reste seul propriétaire, puis nomme qui il veut.
alter table plateforme.reprise add column aussi uuid[] not null default '{}';
create or replace function plateforme.reprise_lue(r plateforme.reprise, p_jour date) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select jsonb_build_object(
    'id', r.id, 'cause', r.cause, 'repreneur', jsonb_build_object('nom', r.repreneur_nom, 'email', r.repreneur_email,
      'aUnCompte', exists (select 1 from socle.utilisateur u where lower(u.email) = lower(r.repreneur_email))),
    'motif', r.motif, 'ouverteLe', r.ouverte_le, 'ouvertePar', jsonb_build_object('id', r.ouverte_par, 'nom', (select u.nom from socle.utilisateur u where u.id = r.ouverte_par)),
    'prevenue', (select u.nom from socle.utilisateur u where u.id = r.proprietaire), 'demande', r.demande,
    -- Tous ceux qu'elle prévient, le premier en tête (0336).
    'prevenues', (select coalesce(jsonb_agg(u.nom order by x.n), '[]'::jsonb) from unnest(r.proprietaire || r.aussi) with ordinality x(id, n) join socle.utilisateur u on u.id = x.id),
    'demandeNumero', (select d.numero from plateforme.demande_support d where d.id = r.demande),
    'oppositionJusquAu', r.opposition_jusqu_au, 'delaiPasse', p_jour > r.opposition_jusqu_au,
    'pieces', (select coalesce(jsonb_object_agg(k, jsonb_build_object('le', v->>'le', 'par', (select u.nom from socle.utilisateur u where u.id = (v->>'par')::uuid))), '{}'::jsonb)
                 from jsonb_each(r.pieces) as p(k, v)),
    'opposeeLe', r.opposee_le, 'appliqueeLe', r.appliquee_le, 'appliqueePar', (select u.nom from socle.utilisateur u where u.id = r.appliquee_par),
    'closeLe', r.close_le, 'closePar', (select u.nom from socle.utilisateur u where u.id = r.close_par), 'closeMotif', r.close_motif)
$$;

create or replace function plateforme.console_ouvrir_reprise(p_entreprise uuid, p_cause text, p_nom text, p_email text, p_motif text,
                                                  p_sujet text, p_texte text, p_maintenant timestamptz) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_id uuid; v_proprio uuid; v_proprios uuid[]; v_demande uuid; v_une uuid;
  v_jour date := (p_maintenant at time zone 'Africa/Tunis')::date;
begin
  if p_cause is null or p_cause not in ('deces', 'cession', 'depart', 'conflit') then
    perform socle.refus('une reprise a sa cause : décès, cession, départ ou conflit d''associés');
  end if;
  if length(btrim(coalesce(p_nom, ''))) < 3 then perform socle.refus('le repreneur se nomme : son nom et son prénom'); end if;
  if coalesce(p_email, '') !~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then perform socle.refus('l''adresse du repreneur ne ressemble pas à une adresse : nom@domaine.tn'); end if;
  if length(btrim(coalesce(p_motif, ''))) < 3 then perform socle.refus('une reprise dit pourquoi : le motif, en quelques mots'); end if;
  if not exists (select 1 from socle.entreprise e where e.id = p_entreprise and not e.essai) then
    perform socle.refus('cette entreprise n''existe pas, ou c''est une entreprise d''exemple');
  end if;
  if exists (select 1 from plateforme.reprise r where r.entreprise = p_entreprise and r.appliquee_le is null and r.close_le is null) then
    perform socle.refus('une procédure de reprise est déjà en cours pour cette entreprise : on la mène au bout ou on la clôt');
  end if;
  if exists (select 1 from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
              where m.entreprise = p_entreprise and m.actif and 'proprietaire' = any(m.roles) and lower(u.email) = lower(btrim(p_email)))
     and not exists (select 1 from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
              where m.entreprise = p_entreprise and m.actif and 'proprietaire' = any(m.roles) and lower(u.email) <> lower(btrim(p_email))) then
    perform socle.refus('le repreneur est déjà propriétaire de cette entreprise : il n''y a rien à reprendre');
  end if;
  select array_agg(m.utilisateur order by coalesce(m.proprietaire_depuis, m.depuis), m.id) into v_proprios from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
   where m.entreprise = p_entreprise and m.actif and 'proprietaire' = any(m.roles) and lower(u.email) <> lower(btrim(p_email));
  -- La propriétaire est prévenue dans son application (sans contenu dans l'e-mail) ; sans propriétaire, personne à prévenir.
  if v_proprios is not null then
    if length(btrim(coalesce(p_sujet, ''))) < 3 or length(btrim(coalesce(p_texte, ''))) < 3 then
      perform socle.refus('le message à la propriétaire manque');
    end if;
    foreach v_proprio in array v_proprios loop
      insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, notee_par, suivie_par, ouverte_le)
        values (p_entreprise, v_proprio, 'skanfact', btrim(p_sujet), socle.moi(), socle.moi(), p_maintenant) returning id into v_une;
      v_demande := coalesce(v_demande, v_une);
      -- La date limite de l'opposition est celle que la base pose ici (« %JUSQU_AU% » dans le texte du serveur).
      insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le)
        values (v_une, 'equipe', socle.moi(), replace(btrim(p_texte), '%JUSQU_AU%', to_char(v_jour + 15, 'DD/MM/YYYY')), p_maintenant);
    end loop;
  end if;
  insert into plateforme.reprise (entreprise, cause, repreneur_nom, repreneur_email, motif, ouverte_par, ouverte_le, proprietaire, aussi, demande, opposition_jusqu_au)
    values (p_entreprise, p_cause, btrim(p_nom), lower(btrim(p_email)), btrim(p_motif), socle.moi(), p_maintenant, v_proprios[1], coalesce(v_proprios[2:], '{}'), v_demande, v_jour + 15)
    returning id into v_id;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.reprise_ouverte', p_entreprise, btrim(p_motif), null,
            jsonb_build_object('reprise', v_id, 'cause', p_cause, 'repreneur', btrim(p_nom), 'oppositionJusquAu', v_jour + 15));
  return v_id;
end $$;
