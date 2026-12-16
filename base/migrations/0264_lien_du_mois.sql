-- Le lien du mois, pour un comptable qui n'est pas sur SkanFact (1.390.320 ; décidé avec Skander le 13/12/2026,
-- docs/cadrage/00-les-trois-parcours.md § 4 ter). La gérante crée, pour un mois, un lien qu'elle envoie elle-même (e-mail,
-- WhatsApp) ; son comptable l'ouvre sans compte et télécharge ce qu'elle sait déjà exporter : les PDF des factures et avoirs
-- du mois, les journaux, les écritures et leur FEC, l'état des impayés. Le lien vaut 30 jours, se retire d'un geste, et
-- chaque ouverture se note et se montre à la gérante. Le jeton est long et tiré au hasard ; la base n'en garde que
-- l'empreinte.
--
-- Les fichiers sont faits par son navigateur au moment où elle crée le lien (les exports qu'elle a déjà), puis déposés ici :
-- le lien montre CE QU'ELLE A ENVOYÉ ce jour-là, figé, comme une pièce jointe ; un mois corrigé ensuite se renvoie par un
-- nouveau lien. Le lien ne s'ouvre qu'une fois publié (tous ses fichiers déposés). Retiré, ses fichiers s'effacent.
-- Le visiteur n'est pas un utilisateur : il ne lit que par les deux fonctions ci-dessous, jamais par les tables.

create table socle.lien_du_mois (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise(id),
  mois text not null check (mois ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  jeton_empreinte text not null unique,
  cree_par uuid not null references socle.utilisateur(id),
  cree_le timestamptz not null,
  expire_le timestamptz not null,
  publie_le timestamptz,
  retire_le timestamptz,
  retire_par uuid references socle.utilisateur(id),
  check (expire_le > cree_le),
  check ((retire_le is null) = (retire_par is null))
);
create index lien_du_mois_entreprise on socle.lien_du_mois (entreprise, cree_le);
alter table socle.lien_du_mois enable row level security;
alter table socle.lien_du_mois force row level security;
-- Les personnes de l'entreprise (pas son cabinet : c'est un lien vers un comptable qui n'y est pas).
create policy visible on socle.lien_du_mois using (entreprise in (select socle.mes_entreprises_entieres()));
grant select, insert, update on socle.lien_du_mois to skanfact_app;

create table socle.lien_du_mois_fichier (
  lien uuid not null references socle.lien_du_mois(id) on delete cascade,
  entreprise uuid not null references socle.entreprise(id),
  nom text not null check (length(nom) between 1 and 160 and nom !~ '[/\\]' and nom !~ '^\.'),
  type text not null check (type in ('text/csv', 'application/pdf', 'text/plain')),
  contenu bytea not null check (octet_length(contenu) between 1 and 10485760),
  primary key (lien, nom)
);
alter table socle.lien_du_mois_fichier enable row level security;
alter table socle.lien_du_mois_fichier force row level security;
create policy visible on socle.lien_du_mois_fichier using (entreprise in (select socle.mes_entreprises_entieres()));
grant select, insert, update, delete on socle.lien_du_mois_fichier to skanfact_app;

-- Chaque ouverture : la page (quoi null), un fichier (son nom) ou tout (« * »). Ni adresse, ni appareil : la date suffit
-- à la gérante pour savoir que son comptable l'a reçu.
create table socle.lien_du_mois_ouverture (
  id bigint generated always as identity primary key,
  lien uuid not null references socle.lien_du_mois(id) on delete cascade,
  entreprise uuid not null references socle.entreprise(id),
  le timestamptz not null,
  quoi text check (quoi is null or length(quoi) between 1 and 160)
);
create index lien_du_mois_ouverture_lien on socle.lien_du_mois_ouverture (lien, le);
alter table socle.lien_du_mois_ouverture enable row level security;
alter table socle.lien_du_mois_ouverture force row level security;
create policy visible on socle.lien_du_mois_ouverture for select using (entreprise in (select socle.mes_entreprises_entieres()));
grant select on socle.lien_du_mois_ouverture to skanfact_app;

-- Ce que montre le lien (le serveur seul le demande, par l'empreinte du jeton présenté), l'ouverture notée. Null si le lien
-- n'existe pas, n'est pas publié, est retiré ou a expiré.
create function socle.lien_du_mois_voir(p_jeton_empreinte text, p_maintenant timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare l record;
begin
  select * into l from socle.lien_du_mois where jeton_empreinte = p_jeton_empreinte
    and publie_le is not null and retire_le is null and expire_le > p_maintenant;
  if not found then return null; end if;
  insert into socle.lien_du_mois_ouverture (lien, entreprise, le, quoi) values (l.id, l.entreprise, p_maintenant, null);
  return jsonb_build_object(
    'mois', l.mois, 'expireLe', l.expire_le, 'publieLe', l.publie_le,
    'entreprise', coalesce((select d.contenu ->> 'name' from socle.dossier_v10 d
      where d.entreprise = l.entreprise and d.collection = '_racine' and d.cle = 'company'), ''),
    'fichiers', coalesce((select jsonb_agg(jsonb_build_object('nom', f.nom, 'type', f.type, 'taille', octet_length(f.contenu)) order by f.nom)
      from socle.lien_du_mois_fichier f where f.lien = l.id), '[]'::jsonb));
end $$;

-- Un fichier du lien (p_nom), ou tous (p_nom null) ; l'ouverture notée. Rien si le lien ne s'ouvre pas.
create function socle.lien_du_mois_fichiers(p_jeton_empreinte text, p_maintenant timestamptz, p_nom text)
returns table (nom text, type text, contenu bytea)
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare l record;
begin
  select * into l from socle.lien_du_mois where jeton_empreinte = p_jeton_empreinte
    and publie_le is not null and retire_le is null and expire_le > p_maintenant;
  if not found then return; end if;
  if p_nom is not null and not exists (select 1 from socle.lien_du_mois_fichier f where f.lien = l.id and f.nom = p_nom) then return; end if;
  insert into socle.lien_du_mois_ouverture (lien, entreprise, le, quoi) values (l.id, l.entreprise, p_maintenant, coalesce(p_nom, '*'));
  return query select f.nom, f.type, f.contenu from socle.lien_du_mois_fichier f
    where f.lien = l.id and (p_nom is null or f.nom = p_nom) order by f.nom;
end $$;

revoke execute on function socle.lien_du_mois_voir(text, timestamptz), socle.lien_du_mois_fichiers(text, timestamptz, text) from public;
grant execute on function socle.lien_du_mois_voir(text, timestamptz), socle.lien_du_mois_fichiers(text, timestamptz, text) to skanfact_app;
