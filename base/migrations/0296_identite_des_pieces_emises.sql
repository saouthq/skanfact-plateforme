-- 0296 — Une facture ou un avoir déjà émis se réimprime avec l'identité que l'émission a scellée (1.390.392, Y28 ;
-- docs/facture-details.md).
--
-- Une pièce émise se réimprimait avec la fiche du client et les réglages du jour. Depuis cette version, l'émission range
-- l'identité entière dans la pièce du dossier (`identite`). Celles d'avant reprennent ce que leur copie scellée sait
-- (`ventes.piece.copie`) : le nom, l'identifiant et l'adresse du client, le nom et le matricule de l'entreprise. Le reste (le
-- téléphone, le RIB, le slogan…) n'a été gardé nulle part : il suit la fiche du jour, comme avant. Rien ne s'invente :
--   - une case vide de la copie ne dit rien, elle ne se reprend pas (« — » est le nom d'une fiche sans nom) ;
--   - l'entreprise d'essai garde au serveur son nom de départ, que sa fiche ne change pas (0071) : son côté ne se reprend pas ;
--   - une facture de passage porte le nom tapé sur elle, et un ticket s'imprime à la caisse : ni l'un ni l'autre ici ;
--   - le pays de la copie est toujours « TN » : il ne se reprend pas. Avant la 1.390.388, une pièce n'imprimait que la case
--     « adresse » : la ville et le pays rangés dans leurs cases n'y étaient pas. Elle se réimprime comme elle est partie.
--
-- La pièce scellée (`ventes.piece`), son empreinte et son fichier El Fatoora ne bougent pas. Rejouable : une pièce qui a son
-- identité est laissée. La révision monte : un onglet resté ouvert relit la pièce.
with scelle as (
  select v.entreprise, v.ref_v10 as cle, jsonb_strip_nulls(jsonb_build_object(
      'societe', case when not e.essai and btrim(coalesce(v.copie #>> '{societe,raisonSociale}', '')) not in ('', '—') then jsonb_build_object(
        'name', v.copie #>> '{societe,raisonSociale}', 'matricule', nullif(v.copie #>> '{societe,matriculeFiscal}', '')) end,
      'client', case when x.contenu ->> 'clientId' <> '' and btrim(coalesce(v.copie #>> '{client,raisonSociale}', '')) not in ('', '—') then jsonb_build_object(
        'name', v.copie #>> '{client,raisonSociale}', 'matricule', nullif(v.copie #>> '{client,identifiant}', ''), 'adresseFigee', nullif(v.copie #>> '{client,adresse}', '')) end)) as identite
    from ventes.piece v
    join socle.entreprise e on e.id = v.entreprise
    join socle.dossier_v10 x on x.entreprise = v.entreprise and x.collection = 'documents' and x.cle = v.ref_v10
   where v.statut = 'emise' and v.type in ('facture', 'avoir')
     and coalesce(x.contenu ->> 'ticket', '') <> 'true' and not x.contenu ? 'identite')
update socle.dossier_v10 d
   set contenu = d.contenu || jsonb_build_object('identite', s.identite), revision = d.revision + 1, modifie_le = now()
  from scelle s
 where d.entreprise = s.entreprise and d.collection = 'documents' and d.cle = s.cle and s.identite <> '{}'::jsonb;
