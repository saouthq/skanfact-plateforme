-- 0252 — L'horloge de l'essai (1.390.225, 12/12/2026). Les agents qui jouent une entreprise et son cabinet sur le serveur
-- d'essai vivent des mois en quelques heures ; le serveur, lui, était au 12/12/2026 : l'exercice 2026 ne se clôturait pas
-- (« il se clôture à partir du 01/01/2027 »), janvier 2027 ne se validait pas, le jour d'échéance d'un chèque n'arrivait
-- jamais. Skander : « débloque-le, qu'il continue sans blocage ».
--
-- Sur un serveur d'ESSAI qui a une boîte d'essai (serveur/horloge-essai.ts), l'horloge avance d'un nombre de JOURS
-- entiers, jamais en arrière ; le programme le pose dans chaque transaction (`app.decalage_jours`). Ailleurs, rien ne
-- le pose : il vaut zéro, et chaque fonction rend exactement ce qu'elle rendait.
--
-- Le jour de la base passe désormais par deux fonctions : `socle.aujourdhui()` (le jour à Tunis, comme
-- `(now() at time zone 'Africa/Tunis')::date`) et `socle.decalage_jours()` (ajouté à `current_date`, qui garde son sens).
-- Les fonctions qui lisaient le jour directement sont réécrites ici, à l'identique sauf ce jour-là ; un test refuse
-- qu'une fonction nouvelle le relise directement (tests/socle/horloge-essai.test.ts).

create function socle.decalage_jours() returns int
language sql stable as $$
  select coalesce(nullif(current_setting('app.decalage_jours', true), '')::int, 0)
$$;

create function socle.aujourdhui() returns date
language sql stable as $$
  select (now() at time zone 'Africa/Tunis')::date + socle.decalage_jours()
$$;

-- Le décalage gardé : il survit aux redémarrages du serveur d'essai (un par envoi sur `dev`). Une seule ligne.
create table socle.horloge_essai (
  une boolean primary key default true check (une),
  jours int not null check (jours >= 0 and jours <= 3660),
  change_le timestamptz not null default now()
);
alter table socle.horloge_essai enable row level security;
alter table socle.horloge_essai force row level security;

create function socle.horloge_essai_lire() returns int
language sql stable security definer set search_path = pg_catalog, socle as $$
  select coalesce((select jours from socle.horloge_essai), 0)
$$;

-- L'horloge n'avance que vers l'avant : une date déjà vécue (une facture émise, une session ouverte) ne redevient pas
-- l'avenir.
create function socle.horloge_essai_avancer(p_jours int) returns int
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare v_avant int := socle.horloge_essai_lire();
begin
  if p_jours is null or p_jours < 0 or p_jours > 3660 then perform socle.refus('l''horloge de l''essai avance de 0 à 3 660 jours'); end if;
  if p_jours < v_avant then perform socle.refus('l''horloge de l''essai ne recule pas'); end if;
  insert into socle.horloge_essai (une, jours) values (true, p_jours)
  on conflict (une) do update set jours = excluded.jours, change_le = now();
  return p_jours;
end $$;

revoke all on socle.horloge_essai from public;
revoke execute on function socle.horloge_essai_lire(), socle.horloge_essai_avancer(int) from public;
grant execute on function socle.horloge_essai_lire(), socle.horloge_essai_avancer(int), socle.aujourdhui(), socle.decalage_jours() to skanfact_app;

-- Les fonctions qui lisent le jour : réécrites avec le jour de l'horloge, rien d'autre ne change.
do $$
declare f record; def text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname not in ('pg_catalog', 'information_schema') and p.prokind = 'f'
              and p.proname not in ('aujourdhui', 'decalage_jours')
              and (strpos(p.prosrc, '(now() at time zone ''Africa/Tunis'')::date') > 0 or p.prosrc ~* '\mcurrent_date\M')
  loop
    def := pg_get_functiondef(f.oid);
    def := replace(def, '(now() at time zone ''Africa/Tunis'')::date', 'socle.aujourdhui()');
    def := regexp_replace(def, '\mcurrent_date\M', '(current_date + socle.decalage_jours())', 'gi');
    execute def;
  end loop;
end $$;
