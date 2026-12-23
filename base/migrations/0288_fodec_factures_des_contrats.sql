-- 0288 — Le taux de la FODEC des factures émises seules par un contrat (1.390.388 ; docs/facture-details.md).
--
-- La facture qu'un contrat « Émise seule » fabrique porte des lignes FODEC sans leur taux : le serveur le lisait à la date de
-- la pièce et scellait un montant juste (1 202,900), mais la pièce du dossier ne le gardait pas, et l'écran comme le PDF
-- disaient 1 191,000. L'émission le garde depuis la 1.390.388 ; ici, les pièces d'avant reçoivent celui que le serveur a
-- appliqué : la règle en vigueur à la date de la pièce. Jumelle de la 0222 (le seuil de la retenue).
--
-- Ne touche jamais :
--   - une pièce scellée sans FODEC (sa règle n'était pas connue : zéro reste zéro) ;
--   - une pièce qui porte déjà son taux (rejouable : rien ne bouge au second passage) ;
--   - une règle qui n'est pas un pour cent entier (l'écran la garde autrement ; il n'y en a pas : 1 %, À VÉRIFIER).
-- La révision monte : un onglet resté ouvert relit la pièce au lieu de renvoyer l'ancienne (déclencheur de la 0059).
update socle.dossier_v10 d
   set contenu = jsonb_set(d.contenu, '{fodecRate}', to_jsonb((s.valeur #>> '{}')::bigint / 10000)),
       revision = d.revision + 1, modifie_le = now()
  from ventes.piece v
  cross join lateral socle.regle(v.entreprise, 'fodec.taux', v.date_piece) s
 where d.entreprise = v.entreprise and d.collection = 'documents' and d.cle = v.ref_v10
   and v.statut = 'emise' and v.type in ('facture', 'avoir')
   and coalesce(v.fodec, 0) <> 0
   and coalesce(d.contenu ->> 'fodecRate', '') = ''
   and (s.valeur #>> '{}') ~ '^[0-9]+$' and (s.valeur #>> '{}')::bigint > 0 and (s.valeur #>> '{}')::bigint % 10000 = 0;
