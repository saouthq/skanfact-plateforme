-- (1.390.400) L'espace du client lit à part les écarts d'arrondi d'une facture (`compte = '@ecart'`, 1.390.394) : un écart solde la
-- facture sans que personne ne donne d'argent. Payée 86 pour 86,001, puis annulée par son avoir, la page disait au client qu'on lui
-- devait 86,001 ; la facture, elle, disait 86,000 (docs/facture-details.md, 1.390.399). `reglements` ne change pas : ils y sont compris.
create or replace function ventes.pieces_du_lien(p_lien uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, ventes as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'type', p.type, 'numero', p.numero_texte, 'date', p.date_piece, 'echeance', p.echeance,
      'devise', p.devise, 'decimales', dv.decimales, 'net', p.net_a_payer::text,
      'avoirs', (select coalesce(jsonb_agg(a.net_a_payer::text), '[]') from ventes.piece a
                  where a.entreprise = p.entreprise and a.corrige = p.id and a.statut = 'emise'),
      'reglements', (select coalesce(jsonb_agg(r.montant::text), '[]') from ventes.reglement r
                      where r.entreprise = p.entreprise and r.piece = p.id),
      'ecarts', (select coalesce(jsonb_agg(r.montant::text), '[]') from ventes.reglement r
                  where r.entreprise = p.entreprise and r.piece = p.id and r.compte = '@ecart'),
      'document', d.contenu) order by p.date_piece desc, p.id desc), '[]'::jsonb)
    from ventes.lien l
    join ventes.piece p on p.entreprise = l.entreprise
    join socle.tiers t on t.id = p.tiers and t.ref_v10 = l.client_v10
    join socle.devise dv on dv.code = p.devise
    join socle.dossier_v10 d on d.entreprise = p.entreprise and d.collection = 'documents' and d.cle = p.ref_v10
   where l.id = p_lien and p.statut = 'emise' and p.type in ('facture', 'avoir')
     -- Un ticket de caisse se remet au comptoir : il n'est pas de l'espace client (docs/espace-client.md).
     and (d.contenu -> 'ticket') is distinct from 'true'::jsonb
     and (l.piece_v10 is null or p.ref_v10 = l.piece_v10)
$$;
