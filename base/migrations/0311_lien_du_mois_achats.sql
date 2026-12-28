-- Les papiers des achats dans le lien du mois (1.390.470 ; constat 158 de Skander, 28/12/2026 ; suite de 0264 à 0266). La carte
-- promettait « les factures, les achats et les écritures », et le lien ne portait des achats que leur journal : la facture du
-- fournisseur, ce que le comptable réclame en premier, n'y était pas.
--
-- Un papier d'achat est déjà gardé par l'entreprise (0160) et ne se réécrit jamais : le lien le NOMME (`piece`), il ne le recopie pas. La
-- base ne grossit pas d'un lien à l'autre, et rien ne repart du navigateur de la gérante. Un fichier du lien est donc soit un contenu
-- déposé, soit une pièce de cette même entreprise. Le papier joint par erreur et retiré le jour même quitte aussi le lien.
alter table socle.piece_jointe add constraint piece_jointe_de_l_entreprise unique (id, entreprise);

alter table socle.lien_du_mois_fichier
  alter column contenu drop not null,
  add column piece uuid,
  drop constraint lien_du_mois_fichier_type_check,
  add constraint lien_du_mois_fichier_type_check check (type in ('text/csv', 'application/pdf', 'text/plain', 'image/jpeg', 'image/png', 'image/webp', 'application/xml')),
  add constraint lien_du_mois_fichier_source check (num_nonnulls(contenu, piece) = 1),
  add constraint lien_du_mois_fichier_piece foreign key (piece, entreprise) references socle.piece_jointe (id, entreprise) on delete cascade;
create index lien_du_mois_fichier_par_piece on socle.lien_du_mois_fichier (piece) where piece is not null;

-- Les deux lectures du comptable, avec la pièce quand le fichier en est une. Le reste est celui de 0264.
create or replace function socle.lien_du_mois_voir(p_jeton_empreinte text, p_maintenant timestamptz) returns jsonb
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
    'fichiers', coalesce((select jsonb_agg(jsonb_build_object('nom', f.nom, 'type', f.type, 'taille', coalesce(octet_length(f.contenu), p.taille),
        'achat', f.piece is not null) order by f.nom)
      from socle.lien_du_mois_fichier f left join socle.piece_jointe p on p.id = f.piece and p.entreprise = f.entreprise
      where f.lien = l.id), '[]'::jsonb));
end $$;

create or replace function socle.lien_du_mois_fichiers(p_jeton_empreinte text, p_maintenant timestamptz, p_nom text)
returns table (nom text, type text, contenu bytea)
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare l record;
begin
  select * into l from socle.lien_du_mois where jeton_empreinte = p_jeton_empreinte
    and publie_le is not null and retire_le is null and expire_le > p_maintenant;
  if not found then return; end if;
  if p_nom is not null and not exists (select 1 from socle.lien_du_mois_fichier f where f.lien = l.id and f.nom = p_nom) then return; end if;
  insert into socle.lien_du_mois_ouverture (lien, entreprise, le, quoi) values (l.id, l.entreprise, p_maintenant, coalesce(p_nom, '*'));
  return query select f.nom, f.type, coalesce(f.contenu, p.contenu) from socle.lien_du_mois_fichier f
    left join socle.piece_jointe p on p.id = f.piece and p.entreprise = f.entreprise
    where f.lien = l.id and (p_nom is null or f.nom = p_nom) order by f.nom;
end $$;
