-- (1.390.383 ; docs/cabinet.md, « L'équipe ») Un collaborateur a un rôle au cabinet, recopié sur chaque dossier qu'on lui
-- confie, où il peut être plus étroit ou plus large. Quand le rôle change au cabinet, ses dossiers suivent dans la même
-- transaction : celui qui portait l'ancien rôle prend le nouveau, et un rôle qui BAISSE baisse partout ; un rôle qui monte
-- laisse un dossier ouvert plus largement comme il est. Le rôle « paie » d'un dossier n'est pas dans cette échelle : il ne
-- bouge pas.
create function socle.rang_de_role(p_role text) returns int
language sql immutable as $$ select case p_role when 'supervision' then 3 when 'revision' then 2 when 'saisie' then 1 else 0 end $$;
revoke execute on function socle.rang_de_role(text) from public;

create or replace function socle.changer_role_cabinet(p_cabinet uuid, p_membre uuid, p_role text) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare m socle.membre; v_avant text; v_dossiers int := 0;
begin
  if not socle.role_de_cabinet_valide(p_role) then perform socle.refus('ce rôle n''existe pas au cabinet'); end if;
  m := socle.membre_du_cabinet(p_cabinet, p_membre);
  select r into v_avant from unnest(m.roles) r order by socle.rang_de_role(r) desc limit 1;
  update socle.membre set roles = array[p_role] where id = p_membre;
  if v_avant is distinct from p_role then
    update socle.mandat_affectation a set role = p_role
     where a.membre = p_membre and a.role in ('supervision', 'revision', 'saisie') and a.role <> p_role
       and (a.role = v_avant or (socle.rang_de_role(p_role) < socle.rang_de_role(v_avant) and socle.rang_de_role(a.role) > socle.rang_de_role(p_role)));
    get diagnostics v_dossiers = row_count;
  end if;
  perform socle.tracer(null, 'cabinet.equipe.changer_role', 'cabinet', p_cabinet, jsonb_build_object('membre', p_membre, 'roles', m.roles),
    jsonb_build_object('membre', p_membre, 'roles', array[p_role], 'dossiers', v_dossiers));
end $$;

-- Une personne qui quitte le cabinet rend ses dossiers : réinvitée un jour, elle entre avec le rôle de son invitation, et
-- l'associé lui confie ce qu'il veut. Un déclencheur, pour que chaque chemin qui retire quelqu'un le fasse.
create function socle.rendre_les_dossiers() returns trigger
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
begin
  delete from socle.mandat_affectation where membre = new.id;
  return null;
end $$;
revoke execute on function socle.rendre_les_dossiers() from public;
create trigger rendre_les_dossiers after update of actif on socle.membre
  for each row when (old.actif and not new.actif) execute function socle.rendre_les_dossiers();
delete from socle.mandat_affectation a using socle.membre m where m.id = a.membre and not m.actif;

-- Les dossiers déjà confiés s'alignent : une copie du rôle d'avant (la trace dit lequel) prend le rôle d'aujourd'hui, et un
-- rôle plus large que le dernier donné aussi ; un dossier reconfié depuis garde ce qu'on y a posé.
update socle.mandat_affectation a set role = m.roles[1]
  from socle.membre m
 where m.id = a.membre and m.organisation is not null and cardinality(m.roles) = 1
   and a.role in ('supervision', 'revision', 'saisie') and a.role <> m.roles[1] and socle.rang_de_role(m.roles[1]) > 0
   and exists (
     select 1 from socle.audit c
      where c.geste = 'cabinet.equipe.changer_role' and c.objet_id = m.organisation and c.apres->>'membre' = m.id::text
        and (c.avant->'roles'->>0 = a.role or (c.apres->'roles' = to_jsonb(m.roles) and socle.rang_de_role(c.avant->'roles'->>0) > socle.rang_de_role(m.roles[1])
             and socle.rang_de_role(a.role) > socle.rang_de_role(m.roles[1])))
        and not exists (
          select 1 from socle.audit f
           where f.geste = 'cabinet.dossier.confier' and f.objet_id = a.mandat and f.apres->>'membre' = m.id::text and f.instant > c.instant));

-- Une seule invitation attend à une adresse, comme chez l'entreprise (0079) : inviter de nouveau remplace la précédente, et
-- une invitation qui attend ne survit pas à l'entrée de la personne dans le cabinet.
create function socle.une_seule_invitation() returns trigger
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
begin
  update socle.invitation set annulee_le = now()
   where organisation = new.organisation and lower(email) = lower(new.email) and id <> new.id and acceptee_le is null and annulee_le is null;
  return null;
end $$;
revoke execute on function socle.une_seule_invitation() from public;
create trigger une_seule_invitation after insert on socle.invitation
  for each row when (new.organisation is not null) execute function socle.une_seule_invitation();
create trigger une_seule_invitation_acceptee after update of acceptee_le on socle.invitation
  for each row when (new.organisation is not null and old.acceptee_le is null and new.acceptee_le is not null) execute function socle.une_seule_invitation();
update socle.invitation i set annulee_le = now()
 where i.organisation is not null and i.acceptee_le is null and i.annulee_le is null
   and (exists (select 1 from socle.invitation j where j.organisation = i.organisation and lower(j.email) = lower(i.email) and j.id > i.id and j.annulee_le is null)
     or exists (select 1 from socle.membre m join socle.utilisateur u on u.id = m.utilisateur where m.organisation = i.organisation and m.actif and lower(u.email) = lower(i.email)));
