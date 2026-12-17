-- Demander l'accès à une entreprise déjà sur SkanFact (1.390.331 ; décision de Skander du 17/12/2026 : « on va faire les
-- trois »). Celui qui veut créer une entreprise dont le matricule fiscal est déjà celui d'une autre (le fils qui gère la
-- société que son père a créée, un associé) recevait un refus qui le croyait en faute de frappe, et n'avait aucun chemin :
-- ni demande, ni moyen de prévenir. Désormais il peut DEMANDER L'ACCÈS :
--   - la personne qui gère l'entreprise (son propriétaire, ses administrateurs) reçoit un e-mail, et la demande dans
--     Réglages › L'équipe, avec « Accepter » (elle choisit les rôles : une invitation part, comme toujours) ou « Refuser » ;
--   - celui qui demande n'apprend RIEN de plus sur l'entreprise ni sur qui la gère (ni nom, ni adresse) : il savait déjà,
--     par le refus, que le matricule est pris ;
--   - les abus sont bornés : une demande qui attend par entreprise et par personne, cinq demandes par personne et par jour,
--     dix demandes qui attendent par entreprise, et une demande refusée ne se refait pas avant trente jours.

create table socle.demande_acces (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise(id),
  demandeur uuid not null references socle.utilisateur(id),
  cree_le timestamptz not null,
  etat text not null default 'attente' check (etat in ('attente', 'acceptee', 'refusee')),
  traitee_le timestamptz,
  traitee_par uuid references socle.utilisateur(id),
  check ((etat = 'attente') = (traitee_le is null))
);
create unique index demande_acces_une_qui_attend on socle.demande_acces (entreprise, demandeur) where etat = 'attente';
create index demande_acces_par_demandeur on socle.demande_acces (demandeur, cree_le);
alter table socle.demande_acces enable row level security;
alter table socle.demande_acces force row level security;
-- Rien ne se lit directement : les fonctions ci-dessous disent à chacun ce qu'il peut savoir.
revoke all on socle.demande_acces from public;

-- Demander l'accès à l'entreprise qui porte ce matricule (déjà mis sous sa forme lisible par le serveur). Rend ce qu'il faut
-- au SERVEUR pour prévenir ceux qui gèrent l'entreprise (leurs adresses, le nom de l'entreprise, celui qui demande) ;
-- l'écran de celui qui demande n'en reçoit rien.
create function socle.demander_acces(p_matricule text, p_maintenant timestamptz)
returns table (demande uuid, entreprise text, demandeur text, demandeur_email text, a text[])
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare v_moi uuid := socle.moi(); v_ent socle.entreprise; v uuid;
begin
  if v_moi is null then perform socle.refus('personne n''est connecté : impossible de demander l''accès'); end if;
  select * into v_ent from socle.entreprise e where e.matricule_fiscal = p_matricule and e.active and not e.essai;
  if not found then perform socle.refus('aucune entreprise de SkanFact ne porte ce matricule fiscal'); end if;
  if exists (select 1 from socle.membre m where m.entreprise = v_ent.id and m.utilisateur = v_moi and m.actif) then
    perform socle.refus('tu fais déjà partie de cette entreprise : elle est dans ta liste');
  end if;
  if exists (select 1 from socle.demande_acces d where d.entreprise = v_ent.id and d.demandeur = v_moi and d.etat = 'attente') then
    perform socle.refus('ta demande attend déjà sa réponse : la personne qui gère cette entreprise l''a reçue par e-mail');
  end if;
  if exists (select 1 from socle.demande_acces d where d.entreprise = v_ent.id and d.demandeur = v_moi and d.etat = 'refusee'
              and d.traitee_le > p_maintenant - interval '30 days') then
    perform socle.refus('cette entreprise a refusé ta demande il y a moins de trente jours : demande-lui directement de t''inviter');
  end if;
  if (select count(*) from socle.demande_acces d where d.demandeur = v_moi and d.cree_le > p_maintenant - interval '1 day') >= 5 then
    perform socle.refus('tu as déjà envoyé cinq demandes d''accès aujourd''hui : réessaie demain');
  end if;
  if (select count(*) from socle.demande_acces d where d.entreprise = v_ent.id and d.etat = 'attente') >= 10 then
    perform socle.refus('cette entreprise a déjà trop de demandes d''accès qui attendent : demande-lui directement de t''inviter');
  end if;
  insert into socle.demande_acces (entreprise, demandeur, cree_le) values (v_ent.id, v_moi, p_maintenant) returning id into v;
  perform socle.tracer(v_ent.id, 'socle.equipe.demande_acces', 'demande_acces', v, null, jsonb_build_object('demandeur', v_moi));
  return query
    select v, v_ent.raison_sociale, coalesce(nullif(btrim(u.nom), ''), u.email), u.email,
           array(select lower(x.email) from socle.membre m join socle.utilisateur x on x.id = m.utilisateur
                  where m.entreprise = v_ent.id and m.actif and m.roles && array['proprietaire', 'administrateur']::text[]
                  order by 'proprietaire' = any(m.roles) desc, x.email)
      from socle.utilisateur u where u.id = v_moi;
end $$;
revoke execute on function socle.demander_acces(text, timestamptz) from public;
grant execute on function socle.demander_acces(text, timestamptz) to skanfact_app;

-- Les demandes qui attendent, pour qui gère l'équipe de l'entreprise (le propriétaire, un administrateur) ; rien pour
-- les autres (l'écran de l'équipe ne leur montre pas les invitations non plus).
create function socle.demandes_acces(p_entreprise uuid)
returns table (id uuid, nom text, email text, cree_le timestamptz)
language sql stable security definer set search_path = pg_catalog, socle as $$
  select d.id, coalesce(nullif(btrim(u.nom), ''), u.email), u.email, d.cree_le
    from socle.demande_acces d join socle.utilisateur u on u.id = d.demandeur
   where d.entreprise = p_entreprise and d.etat = 'attente'
     and p_entreprise in (select socle.mes_entreprises()) and cardinality(socle.roles_donnables(p_entreprise)) > 0
   order by d.cree_le
$$;
revoke execute on function socle.demandes_acces(uuid) from public;
grant execute on function socle.demandes_acces(uuid) to skanfact_app;

-- Répondre à une demande : accepter (le serveur invite alors la personne, avec les rôles choisis, par socle.inviter) ou
-- refuser. Une demande d'une autre entreprise, ou que l'on ne gère pas, « n'existe pas » ; déjà traitée, elle le dit.
create function socle.repondre_demande_acces(p_entreprise uuid, p_demande uuid, p_accepter boolean, p_maintenant timestamptz)
returns table (email text, nom text, entreprise text)
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare d socle.demande_acces;
begin
  select * into d from socle.demande_acces x where x.id = p_demande and x.entreprise = p_entreprise for update;
  if not found or p_entreprise not in (select socle.mes_entreprises()) or cardinality(socle.roles_donnables(p_entreprise)) = 0 then
    perform socle.refus('cette demande d''accès n''existe pas');
  end if;
  if d.etat <> 'attente' then perform socle.refus('cette demande d''accès a déjà reçu sa réponse'); end if;
  update socle.demande_acces set etat = case when p_accepter then 'acceptee' else 'refusee' end, traitee_le = p_maintenant, traitee_par = socle.moi()
   where id = p_demande;
  perform socle.tracer(p_entreprise, case when p_accepter then 'socle.equipe.demande_acceptee' else 'socle.equipe.demande_refusee' end,
    'demande_acces', p_demande, null, jsonb_build_object('demandeur', d.demandeur));
  return query select lower(u.email), coalesce(nullif(btrim(u.nom), ''), u.email), e.raison_sociale
    from socle.utilisateur u, socle.entreprise e where u.id = d.demandeur and e.id = p_entreprise;
end $$;
revoke execute on function socle.repondre_demande_acces(uuid, uuid, boolean, timestamptz) from public;
grant execute on function socle.repondre_demande_acces(uuid, uuid, boolean, timestamptz) to skanfact_app;
