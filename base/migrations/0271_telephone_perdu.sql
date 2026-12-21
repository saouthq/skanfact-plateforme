-- Le téléphone perdu, ET les codes de secours avec (1.390.350 ; proposition A, décidée par Skander le 21/12/2026).
-- Sur l'écran du code, après le mot de passe : « J'ai perdu mon téléphone et mes codes ». Un lien part à l'adresse du
-- compte ; ouvert, et confirmé d'un clic (un lien ouvert seul par un antivirus ne décide rien), il fait courir 48 heures.
-- Pendant ce temps, la personne et la gérante de chacune de ses entreprises reçoivent un e-mail « Si ce n'est pas toi,
-- annule ». Passé ce délai, le code du téléphone est retiré : la connexion revient au code par e-mail. Tout se trace.
-- Le support ne retire jamais un code lui-même : il n'y a pas d'autre chemin que celui-ci.
--
-- Trois garanties : il faut le mot de passe (un défi de connexion ouvert), la boîte e-mail du compte (le lien), et que
-- personne n'annule pendant 48 heures. Une demande à la fois ; trois au plus par jour.

create table socle.retrait_code (
  id uuid primary key default socle.uuidv7(),
  utilisateur uuid not null references socle.utilisateur(id) on delete cascade,
  -- Le lien envoyé à la personne (l'empreinte, jamais le jeton) ; il confirme la demande.
  lien_empreinte text not null unique,
  -- Le lien « ce n'est pas moi », posé à la confirmation : envoyé à la personne et aux gérantes.
  annuler_empreinte text unique,
  demande_le timestamptz not null,
  lien_expire_le timestamptz not null,
  confirme_le timestamptz,
  effet_le timestamptz,
  annule_le timestamptz,
  fait_le timestamptz,
  check ((confirme_le is null) = (effet_le is null) and (confirme_le is null) = (annuler_empreinte is null))
);
create index on socle.retrait_code (utilisateur, demande_le);
create index on socle.retrait_code (effet_le) where fait_le is null and annule_le is null and effet_le is not null;
alter table socle.retrait_code enable row level security;
alter table socle.retrait_code force row level security;

-- La demande, depuis l'écran du code : le défi prouve le mot de passe. Rend l'adresse du compte à qui écrire, ou rien
-- (pas de code du téléphone, une demande déjà en cours, trois demandes en un jour : l'écran dit la même chose).
create function socle.demander_retrait_code(p_defi uuid, p_empreinte text, p_maintenant timestamptz, p_duree interval)
returns table (a_email text)
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare v_u uuid; v_email text; v_methode text;
begin
  select d.utilisateur, u.email, u.code_methode into v_u, v_email, v_methode
    from socle.defi_connexion d join socle.utilisateur u on u.id = d.utilisateur
   where d.id = p_defi and d.resolu_le is null and d.expire_le > p_maintenant and d.erreurs < 5;
  if v_u is null or v_methode not in ('sms', 'application') then return; end if;
  if exists (select 1 from socle.retrait_code r where r.utilisateur = v_u and r.annule_le is null and r.fait_le is null
              and (r.effet_le is not null or r.lien_expire_le > p_maintenant)) then return; end if;
  if (select count(*) from socle.retrait_code r where r.utilisateur = v_u and r.demande_le > p_maintenant - interval '1 day') >= 3 then return; end if;
  insert into socle.retrait_code (utilisateur, lien_empreinte, demande_le, lien_expire_le) values (v_u, p_empreinte, p_maintenant, p_maintenant + p_duree);
  perform socle.tracer(null, 'compte.code.perdu.demander', 'utilisateur', v_u, null, null);
  return query select v_email;
end $$;

-- Le lien ouvert, puis « Confirmer » : le délai court. Rend la personne, son adresse, le jour où le code tombe, et
-- l'adresse de la gérante de chacune de ses entreprises (une ligne par gérante, la personne d'abord).
create function socle.confirmer_retrait_code(p_empreinte text, p_annuler_empreinte text, p_maintenant timestamptz, p_attente interval)
returns table (a_email text, a_nom text, nom_demandeur text, effet timestamptz, gerante boolean)
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare r record; v_email text; v_nom text;
begin
  update socle.retrait_code set confirme_le = p_maintenant, effet_le = p_maintenant + p_attente, annuler_empreinte = p_annuler_empreinte
   where lien_empreinte = p_empreinte and confirme_le is null and annule_le is null and lien_expire_le > p_maintenant
   returning * into r;
  if r.id is null then return; end if;
  select u.email, u.nom into v_email, v_nom from socle.utilisateur u where u.id = r.utilisateur;
  perform socle.tracer(null, 'compte.code.perdu.confirmer', 'utilisateur', r.utilisateur, null, jsonb_build_object('effet', r.effet_le));
  return query
    select v_email, v_nom, v_nom, r.effet_le, false
    union all
    select distinct g.email, g.nom, v_nom, r.effet_le, true
      from socle.membre m
      join socle.membre p on p.entreprise = m.entreprise and p.actif and 'proprietaire' = any(p.roles)
      join socle.utilisateur g on g.id = p.utilisateur
     where m.utilisateur = r.utilisateur and m.actif and m.entreprise is not null and p.utilisateur <> r.utilisateur;
end $$;

-- « Ce n'est pas moi » : la demande s'arrête, le code reste. Rend l'adresse de la personne (on la prévient).
create function socle.annuler_retrait_code(p_annuler_empreinte text, p_maintenant timestamptz)
returns table (a_email text)
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare r record;
begin
  update socle.retrait_code set annule_le = p_maintenant
   where annuler_empreinte = p_annuler_empreinte and annule_le is null and fait_le is null
   returning * into r;
  if r.id is null then return; end if;
  perform socle.tracer(null, 'compte.code.perdu.annuler', 'utilisateur', r.utilisateur, null, null);
  return query select u.email from socle.utilisateur u where u.id = r.utilisateur;
end $$;

-- Les demandes dont le délai est passé : le code du téléphone et les codes de secours tombent (comme `retirer_code`),
-- la connexion revient au code par e-mail (sur un appareil inconnu). Rend l'adresse de chaque personne (on la prévient).
create function socle.executer_retraits_code(p_maintenant timestamptz)
returns table (a_email text)
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare r record; v_email text; v_methode text;
begin
  for r in select * from socle.retrait_code where effet_le <= p_maintenant and fait_le is null and annule_le is null order by effet_le for update skip locked loop
    select u.email, u.code_methode into v_email, v_methode from socle.utilisateur u where u.id = r.utilisateur;
    -- Le compte reste protégé : le code par e-mail prend la place du téléphone sur un appareil inconnu (`code_courriel`,
    -- 0219), jusqu'à ce que la personne remette un code sur son nouveau téléphone.
    update socle.utilisateur set code_methode = null, code_secret = null, code_sms_preuve = null, code_sms_preuve_le = null, code_courriel = true where id = r.utilisateur;
    delete from socle.code_secours where utilisateur = r.utilisateur;
    update socle.retrait_code set fait_le = p_maintenant where id = r.id;
    perform socle.tracer(null, 'compte.code.perdu.retirer', 'utilisateur', r.utilisateur, jsonb_build_object('methode', v_methode), null);
    a_email := v_email;
    return next;
  end loop;
end $$;

revoke execute on function socle.demander_retrait_code(uuid, text, timestamptz, interval), socle.confirmer_retrait_code(text, text, timestamptz, interval),
  socle.annuler_retrait_code(text, timestamptz), socle.executer_retraits_code(timestamptz) from public;
grant execute on function socle.demander_retrait_code(uuid, text, timestamptz, interval), socle.confirmer_retrait_code(text, text, timestamptz, interval),
  socle.annuler_retrait_code(text, timestamptz), socle.executer_retraits_code(timestamptz) to skanfact_app;
