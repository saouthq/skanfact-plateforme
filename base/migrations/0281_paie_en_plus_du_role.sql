-- (1.390.385 ; docs/cabinet.md, « L'équipe » ; docs/cadrage/03-droits.md § 3.1 et D7) Qui fait la paie au cabinet. La paie
-- montre le salaire de chacun : un rôle de saisie ou de validation ne l'ouvre pas. Un associé la donne EN PLUS du rôle, par
-- personne, sur les dossiers qu'il lui confie et dont le mandat comprend la paie. Personne ne l'a au départ ; elle ne bouge
-- pas quand le rôle change, et elle tombe quand la personne quitte le cabinet. La supervision voit la paie sans elle.
alter table socle.membre add column paie boolean not null default false;
alter table socle.invitation add column paie boolean not null default false;

-- Les rôles d'une personne sur une entreprise (0019), avec une branche de plus : la paie, sur un dossier confié.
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
  ) t
$$;

-- Donner ou retirer la paie à une personne de l'équipe : un associé, jamais pour lui-même (`membre_du_cabinet`, 0030).
create function socle.confier_la_paie(p_cabinet uuid, p_membre uuid, p_oui boolean) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare m socle.membre;
begin
  m := socle.membre_du_cabinet(p_cabinet, p_membre);
  if m.paie is not distinct from p_oui then return; end if;
  update socle.membre set paie = p_oui where id = p_membre;
  perform socle.tracer(null, 'cabinet.equipe.paie', 'cabinet', p_cabinet, jsonb_build_object('membre', p_membre, 'paie', m.paie),
    jsonb_build_object('membre', p_membre, 'paie', p_oui));
end $$;

-- La même case, sur une invitation qui attend : la personne entre avec.
create function socle.paie_a_l_invitation(p_invitation uuid, p_oui boolean) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare i socle.invitation;
begin
  select * into i from socle.invitation where id = p_invitation and organisation is not null for update;
  if not found or not socle.suis_associe(i.organisation) or i.acceptee_le is not null or i.annulee_le is not null then
    perform socle.refus('cette invitation n''existe pas');
  end if;
  if i.paie is not distinct from p_oui then return; end if;
  update socle.invitation set paie = p_oui where id = p_invitation;
  perform socle.tracer(null, 'cabinet.equipe.paie', 'cabinet', i.organisation, null, jsonb_build_object('email', i.email, 'invitation', i.id, 'paie', p_oui));
end $$;

-- L'invitation acceptée dit seule si la personne fait la paie : réinvitée sans la case, elle ne la retrouve pas.
create function socle.paie_de_l_invitation() returns trigger
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
begin
  update socle.membre m set paie = new.paie
    from socle.utilisateur u
   where u.id = m.utilisateur and m.organisation = new.organisation and lower(u.email) = lower(new.email);
  return null;
end $$;
create trigger paie_de_l_invitation after update of acceptee_le on socle.invitation
  for each row when (new.organisation is not null and old.acceptee_le is null and new.acceptee_le is not null) execute function socle.paie_de_l_invitation();

create function socle.paie_rendue_au_depart() returns trigger
language plpgsql volatile set search_path = pg_catalog, socle as $$
begin
  new.paie := false;
  return new;
end $$;
create trigger paie_rendue_au_depart before update of actif on socle.membre
  for each row when (old.actif and not new.actif) execute function socle.paie_rendue_au_depart();

revoke execute on function socle.confier_la_paie(uuid, uuid, boolean), socle.paie_a_l_invitation(uuid, boolean),
  socle.paie_de_l_invitation(), socle.paie_rendue_au_depart() from public;
grant execute on function socle.confier_la_paie(uuid, uuid, boolean), socle.paie_a_l_invitation(uuid, boolean) to skanfact_app;
