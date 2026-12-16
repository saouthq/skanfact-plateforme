-- Les factures d'achat à lire par le serveur (1.390.312, 16/12/2026). Skander (« Prends la décision à ma place, go »), pour
-- le dossier de son frère : près de mille photos de factures, une demi-minute chacune ; lues par le navigateur, il fallait
-- garder l'ordinateur allumé huit heures. Ici, le navigateur ne fait plus qu'ENVOYER chaque photo (une pièce jointe, 0160) et
-- demander sa lecture ; le serveur les lit une à une, au nom de qui l'a demandée, et pose chaque résultat dans la pile
-- « À vérifier » de l'entreprise (le dossier v10, `aVerifier`). L'ordinateur peut être fermé.
--
-- Une ligne par facture à lire, retirée quand sa lecture est posée dans la pile (lue, ou pas lue avec sa raison). Elle ne
-- garde ni le fichier (il est dans socle.piece_jointe) ni ce qui a été lu. `fiche` : la pièce telle que la pile la montre
-- (nom, identifiant du fichier, taille, date), petite et sans contenu. `essais` et `prochain_essai` : une IA surchargée se
-- réessaie plus tard (trois fois au plus), sans bloquer les autres.

create table achats.lecture_attente (
  id uuid primary key default socle.uuidv7(),
  entreprise uuid not null references socle.entreprise(id) on delete cascade,
  piece uuid not null references socle.piece_jointe(id),
  nom text not null check (length(nom) between 1 and 200),
  lot text not null check (length(lot) between 1 and 60),
  rang integer not null check (rang >= 0),
  fiche jsonb not null check (jsonb_typeof(fiche) = 'object' and octet_length(fiche::text) <= 2000),
  demande_par uuid not null references socle.utilisateur(id),
  demande_le timestamptz not null default now(),
  essais integer not null default 0 check (essais between 0 and 10),
  prochain_essai timestamptz not null default now(),
  unique (entreprise, piece)
);
create index lecture_attente_suivante on achats.lecture_attente (prochain_essai, demande_le, rang);

-- Qui voit l'entreprise en entier (comme ses pièces jointes) demande une lecture, voit ce qui attend, et le retire ; le
-- serveur, agissant au nom de qui a demandé, note un essai de plus.
alter table achats.lecture_attente enable row level security;
alter table achats.lecture_attente force row level security;
create policy lire on achats.lecture_attente for select using (entreprise in (select socle.mes_entreprises_entieres()));
create policy demander on achats.lecture_attente for insert with check (entreprise in (select socle.mes_entreprises_entieres()) and demande_par = socle.moi());
create policy reessayer on achats.lecture_attente for update using (entreprise in (select socle.mes_entreprises_entieres()))
  with check (entreprise in (select socle.mes_entreprises_entieres()));
create policy retirer on achats.lecture_attente for delete using (entreprise in (select socle.mes_entreprises_entieres()));
grant select, insert, update, delete on achats.lecture_attente to skanfact_app;

-- Le lecteur du serveur : la prochaine facture à lire, toutes entreprises confondues (la plus ancienne demande d'abord, dans
-- l'ordre du lot). Il ne voit que de quoi agir au nom de qui a demandé : jamais le nom, la pièce ni l'entreprise lue.
create function achats.lecture_suivante(p_maintenant timestamptz)
returns table (id uuid, entreprise uuid, demande_par uuid)
language sql stable security definer set search_path = pg_catalog, achats as $$
  select l.id, l.entreprise, l.demande_par from achats.lecture_attente l
   where l.prochain_essai <= p_maintenant
   order by l.demande_le, l.rang limit 1;
$$;
revoke execute on function achats.lecture_suivante(timestamptz) from public;
grant execute on function achats.lecture_suivante(timestamptz) to skanfact_app;

-- Une demande que plus personne ne peut servir (qui l'a faite a quitté l'entreprise) se retire, sinon elle passerait devant
-- toutes les autres à chaque tour.
create function achats.lecture_abandonner(p_id uuid)
returns void
language sql volatile security definer set search_path = pg_catalog, achats as $$
  delete from achats.lecture_attente where id = p_id;
$$;
revoke execute on function achats.lecture_abandonner(uuid) from public;
grant execute on function achats.lecture_abandonner(uuid) to skanfact_app;
