-- Le relevé des lectures par l'IA (1.390.292, 15/12/2026). Skander : « pleins de fois je reçois ce message (« Le PDF n'a
-- pas pu être lu ») : pourquoi elle n'arrive pas ? » ; une lecture qui échouait ne laissait qu'une ligne dans le journal du
-- serveur, sans total ni raison comptable. Chaque lecture, réussie ou non, se note ici : quand, pour quelle entreprise,
-- d'où (achats, cabinet), son issue (lue, pas une facture, refus, ou la raison de l'échec), le modèle qui a répondu, sa
-- durée, le poids et la sorte du fichier. JAMAIS la pièce, son nom ni ce qui a été lu. Gardé 180 jours.
create table plateforme.lecture_ia (
  id bigint generated always as identity primary key,
  le timestamptz not null default now(),
  entreprise uuid references socle.entreprise(id) on delete cascade,
  depuis text not null check (depuis in ('achats', 'cabinet')),
  issue text not null check (issue in ('lue', 'pas-facture', 'refus', 'surcharge', 'delai', 'reseau', 'trop-longue', 'reponse', 'panne', 'sans-cle')),
  modele text check (modele is null or length(modele) <= 80),
  duree_ms integer not null check (duree_ms >= 0),
  octets integer not null check (octets >= 0),
  sorte text not null check (sorte in ('jpeg', 'png', 'webp', 'pdf'))
);
create index lecture_ia_le on plateforme.lecture_ia (le);
alter table plateforme.lecture_ia enable row level security;
alter table plateforme.lecture_ia force row level security;

-- Le serveur note une lecture (hors de la requête de la personne : une note ratée ne fait jamais échouer la lecture).
create function plateforme.lecture_ia_noter(p_entreprise uuid, p_depuis text, p_issue text, p_modele text, p_duree_ms integer, p_octets integer, p_sorte text)
returns void
language sql volatile security definer set search_path = pg_catalog, plateforme as $$
  delete from plateforme.lecture_ia where le < now() - interval '180 days';
  insert into plateforme.lecture_ia (entreprise, depuis, issue, modele, duree_ms, octets, sorte)
    values (p_entreprise, p_depuis, p_issue, left(p_modele, 80), greatest(p_duree_ms, 0), greatest(p_octets, 0), p_sorte);
$$;
revoke execute on function plateforme.lecture_ia_noter(uuid, text, text, text, integer, integer, text) from public;
grant execute on function plateforme.lecture_ia_noter(uuid, text, text, text, integer, integer, text) to skanfact_app;
