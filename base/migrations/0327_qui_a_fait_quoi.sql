-- 0327 — Qui a fait quoi sur une pièce (1.390.480 ; constat 96 de la session des vidéos, 29/12/2026 ; 03 § 7, « Tout le monde, sur une pièce : l'historique de la pièce »).
--
-- La page de l'équipe promettait que chaque geste porte le nom de qui l'a fait ; l'historique d'une facture n'en montrait aucun. La base le savait déjà : qui a
-- créé la pièce (0058), qui l'a émise (ventes.piece), qui a noté chaque règlement, qui a joint chaque fichier. Ce qu'elle ne gardait pas (un envoi, une relance
-- par téléphone, une annulée), la trace le dit désormais (`faits`, serveur/v10/qui.ts).

-- La trace d'une pièce se cherche par sa clé.
create index audit_piece_v10 on socle.audit (entreprise, (apres ->> 'cle')) where geste = 'v10.piece.modifier';

-- `quoi` : creee, emise, reglement:<id>, jointe:<fichier>, reception:<id>, et ce que la trace a gardé (envoi:<rang>, relance:<rang>, annulee, attestation, report).
-- `seul` : une seule personne a touché cette pièce ; ce que rien d'autre ne dit est donc d'elle. Dès qu'une autre y a touché, ce qu'on ne sait pas ne se devine pas.
create function socle.qui_sur_la_piece(p_entreprise uuid, p_partie text, p_cle text)
returns table (quoi text, nom text, instant timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, achats as $$
declare o socle.dossier_v10; v_piece uuid; v_seul uuid; n integer; v_inconnu boolean;
begin
  if p_entreprise is null or p_entreprise not in (select socle.mes_entreprises()) then perform socle.refus('tu n''es pas membre de cette entreprise'); end if;
  if p_partie not in ('documents', 'purchases') then perform socle.refus('cette partie du dossier n''a pas d''historique'); end if;
  select d.* into o from socle.dossier_v10 d where d.entreprise = p_entreprise and d.collection = p_partie and d.cle = p_cle;
  if not found then return; end if;
  if p_partie = 'documents' then
    select p.id into v_piece from ventes.piece p where p.entreprise = p_entreprise and p.ref_v10 = p_cle and p.statut = 'emise';
  else
    select p.id into v_piece from achats.piece p where p.entreprise = p_entreprise and p.ref_v10 = p_cle;
  end if;
  return query
    with faits as (
      select 'creee'::text q, o.cree_par u, null::timestamptz i
      union all select 'emise', p.emise_par, p.emise_le from ventes.piece p where p_partie = 'documents' and p.id = v_piece
      union all select 'reglement:' || r.ref_v10, r.cree_par, r.cree_le from ventes.reglement r where p_partie = 'documents' and r.piece = v_piece and r.ref_v10 is not null
      union all select 'reglement:' || r.ref_v10, r.cree_par, r.cree_le from achats.reglement r where p_partie = 'purchases' and r.piece = v_piece and r.ref_v10 is not null
      union all select 'jointe:' || j.id, j.depose_par, j.depose_le from socle.piece_jointe j
        where j.entreprise = p_entreprise and jsonb_typeof(o.contenu -> 'attachments') = 'array'
          and j.id::text in (select x ->> 'file' from jsonb_array_elements(o.contenu -> 'attachments') x)
      union all select 'reception:' || d.cle, d.cree_par, null from socle.dossier_v10 d
        where p_partie = 'purchases' and d.entreprise = p_entreprise and d.collection = 'receptions' and jsonb_typeof(o.contenu -> 'receptions') = 'array'
          and d.cle in (select x ->> 'id' from jsonb_array_elements(o.contenu -> 'receptions') x)
      -- Un envoi annulé puis refait au même rang : le dernier.
      union all (select distinct on (f.q) f.q, a.utilisateur, a.instant from socle.audit a
          cross join lateral jsonb_array_elements_text(case when jsonb_typeof(a.apres -> 'faits') = 'array' then a.apres -> 'faits' else '[]'::jsonb end) f(q)
        where p_partie = 'documents' and a.entreprise = p_entreprise and a.geste = 'v10.piece.modifier' and a.apres ->> 'cle' = p_cle
        order by f.q, a.instant desc, a.id desc))
    -- Une pièce que le serveur a émise lui-même porte l'émission qu'il a scellée, pas celle que la trace en raconte.
    select distinct on (faits.q) faits.q, u.nom, faits.i from faits join socle.utilisateur u on u.id = faits.u
     order by faits.q, (faits.q = 'emise' and faits.u is distinct from (select p.emise_par from ventes.piece p where p.id = v_piece)), faits.i desc nulls last;
  if p_partie = 'documents' then
    select count(distinct x.u), coalesce(bool_or(x.u is null), true), (array_agg(x.u))[1] into n, v_inconnu, v_seul from (
      select a.utilisateur u from socle.audit a where a.entreprise = p_entreprise and a.geste = 'v10.piece.modifier' and a.apres ->> 'cle' = p_cle
      union all select o.cree_par
      union all select p.emise_par from ventes.piece p where p.id = v_piece
      union all select r.cree_par from ventes.reglement r where r.piece = v_piece) x;
    if n = 1 and not v_inconnu then return query select 'seul'::text, u.nom, null::timestamptz from socle.utilisateur u where u.id = v_seul; end if;
  end if;
end $$;
revoke all on function socle.qui_sur_la_piece(uuid, text, text) from public;
grant execute on function socle.qui_sur_la_piece(uuid, text, text) to skanfact_app;
