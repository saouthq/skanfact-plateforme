-- 0299 — Un salaire noté à la main se lit au livre sous sa nature, ceux d'avant aussi (1.390.396 ; docs/cabinet.md, C7).
--
-- 1. Depuis cette version, l'écriture d'un mouvement « Salaires et charges » porte « Salaires et charges », jamais le libellé ni
--    la référence tapés : le livre se lit sous un mandat de comptabilité, qui ne comprend pas toujours la paie. Celles d'avant ne
--    changeaient que si l'on retouchait le mouvement. Au brouillard seulement : une écriture validée est scellée, elle ne bouge pas.
--    L'écriture tient à son mouvement par `origine`, que le serveur tire de sa clé (serveur/compta/mouvements.ts, `identifiant`).
with salaires as (
  select d.entreprise, left(encode(sha256(convert_to(d.entreprise::text, 'UTF8') || '\x00'::bytea || convert_to('mouvement', 'UTF8') || '\x00'::bytea || convert_to(d.cle, 'UTF8')), 'hex'), 32)::uuid as origine
    from socle.dossier_v10 d
   where d.collection = 'movements' and d.contenu ->> 'kind' = 'salaire'
), touchees as (
  update compta.ecriture e set libelle = 'Salaires et charges', piece = 'Salaires et charges'
    from salaires s
   where e.entreprise = s.entreprise and e.origine = s.origine and e.origine_type = 'mouvement' and e.statut = 'brouillard'
     and (e.libelle, coalesce(e.piece, '')) is distinct from ('Salaires et charges', 'Salaires et charges')
  returning e.id)
update compta.ligne l set libelle = 'Salaires et charges' from touchees t where l.ecriture = t.id;

-- 2. Parmi les pièces de vente d'un livre, celles qui redisent un ticket : leur écriture ne porte que leur timbre, et la vente ne
--    se compte qu'une fois (docs/caisse.md, « La facture d'un ticket »). Le cabinet ne lit pas `ventes.piece` : seul ce nombre
--    sort, pour une entreprise dont la personne lit les livres, comme `compta.achats_justifies` (0173).
create function compta.factures_de_tickets(p_entreprise uuid, p_pieces uuid[]) returns bigint
language sql stable security definer set search_path = pg_catalog, socle as $$
  select count(*) from ventes.piece p
   where p.entreprise = p_entreprise and p.id = any(p_pieces) and p.type = 'facture_ticket'
     and p_entreprise in (select compta.mes_entreprises())
$$;
revoke all on function compta.factures_de_tickets(uuid, uuid[]) from public;
grant execute on function compta.factures_de_tickets(uuid, uuid[]) to skanfact_app;
