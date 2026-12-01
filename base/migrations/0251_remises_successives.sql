-- (1.390.208) Une seconde remise de la même session s'ajoute à celle qui attend une décision, au lieu d'être perdue.
-- Jusqu'ici la remise d'une session était unique : la seconde répondait « reçue » (le poste effaçait alors ce qu'il
-- gardait) sans être rangée nulle part. Désormais, tant que la remise de cette session attend sa décision, les
-- changements nouveaux s'y ajoutent à la suite (un changement déjà reçu, remis une seconde fois par un poste qui
-- réessaie, ne s'ajoute pas deux fois) ; une remise déjà décidée reste telle quelle, et la suivante en ouvre une autre.

alter table socle.quarantaine drop constraint quarantaine_session_entreprise_key;
create unique index quarantaine_une_en_attente on socle.quarantaine (session, entreprise) where decision is null;

-- Une remise reçue ne se réécrit pas : seule sa décision s'ajoute, une fois. Et, tant qu'elle attend, des changements
-- s'ajoutent à sa suite (ceux d'avant restent, à leur place).
create or replace function socle.quarantaine_intouchable() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.decision is null and new.decision is not null
     and (to_jsonb(new) - 'decision' - 'decidee_le' - 'decidee_par' - 'mis_de_cote') = (to_jsonb(old) - 'decision' - 'decidee_le' - 'decidee_par' - 'mis_de_cote') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.decision is null and new.decision is null
     and (to_jsonb(new) - 'changements') = (to_jsonb(old) - 'changements')
     and jsonb_array_length(new.changements) >= jsonb_array_length(old.changements)
     and coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(new.changements) with ordinality t(x, i)
                    where i <= jsonb_array_length(old.changements)), '[]'::jsonb) = old.changements then
    return new;
  end if;
  raise exception 'une remise en quarantaine ne se modifie pas et ne s''efface pas' using errcode = '42501';
end $$;

-- Les changements de la demande qui ne sont pas déjà dans la remise.
create function socle.changements_nouveaux(p_deja jsonb, p_recus jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_agg(e order by i), '[]'::jsonb) from jsonb_array_elements(p_recus) with ordinality t(e, i)
   where not exists (select 1 from jsonb_array_elements(p_deja) d where d = e)
$$;

create or replace function socle.mettre_en_quarantaine(p_jeton_empreinte text, p_entreprise uuid, p_changements jsonb, p_maintenant timestamptz)
returns integer
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare s record;
begin
  select se.id, se.utilisateur, se.appareil, a.nom into s
    from socle.session se join socle.appareil a on a.id = se.appareil
   where se.jeton_empreinte = p_jeton_empreinte and a.revoque_le is not null and se.fermee_le = a.revoque_le;
  if not found then return null; end if;
  if not exists (select 1 from socle.membre m where m.utilisateur = s.utilisateur and m.entreprise = p_entreprise) then return null; end if;
  insert into socle.quarantaine as q (entreprise, session, appareil, appareil_nom, utilisateur, recue_le, changements)
    values (p_entreprise, s.id, s.appareil, s.nom, s.utilisateur, p_maintenant, p_changements)
    on conflict (session, entreprise) where decision is null
    do update set changements = q.changements || socle.changements_nouveaux(q.changements, excluded.changements);
  return socle.changements_faits(p_changements);
end $$;

create or replace function socle.remettre_d_un_membre_retire(p_session uuid, p_entreprise uuid, p_changements jsonb, p_maintenant timestamptz)
returns integer
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare s record;
begin
  select se.id, se.utilisateur, se.appareil, a.nom into s
    from socle.session se join socle.appareil a on a.id = se.appareil where se.id = p_session;
  if not found then return null; end if;
  if not exists (select 1 from socle.membre m where m.utilisateur = s.utilisateur and m.entreprise = p_entreprise and not m.actif) then
    return null;
  end if;
  insert into socle.quarantaine as q (entreprise, session, appareil, appareil_nom, utilisateur, recue_le, changements)
    values (p_entreprise, s.id, s.appareil, s.nom, s.utilisateur, p_maintenant, p_changements)
    on conflict (session, entreprise) where decision is null
    do update set changements = q.changements || socle.changements_nouveaux(q.changements, excluded.changements);
  return socle.changements_faits(p_changements);
end $$;
