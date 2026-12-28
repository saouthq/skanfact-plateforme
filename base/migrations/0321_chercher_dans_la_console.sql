-- 0321 — Trouver par ce que la personne dit au téléphone (1.390.474).
--
-- La recherche de la console ne connaissait que des clients. Un téléphone, un numéro de facture, un numéro de demande ne trouvaient rien : c'est pourtant
-- ce que dit quelqu'un qui appelle. Cette fonction rend, par sorte, les premiers qui répondent :
--   - les personnes des équipes des clients et des cabinets : leur nom, leur adresse, leur téléphone vérifié. Le téléphone entier ne revient que pour un
--     propriétaire, que la fiche montre déjà (0110) : d'un autre membre, on apprend qu'il répond au numéro tapé, pas son numéro ;
--   - les demandes au support : leur numéro (« S-0012 », « 12 »), les mots de leur objet ;
--   - à la direction seule, les factures d'abonnement et leurs avoirs, émis par l'entreprise SkanFact : leur numéro.
-- Jamais une pièce d'un client, ni rien de son dossier. Une entreprise d'exemple ou rangée avec les tests n'y est pas, comme dans les listes.

create function plateforme.console_chercher(p_texte text, p_combien int) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_brut text := btrim(coalesce(p_texte, ''));
  v_mots text[] := array(select m from regexp_split_to_table(btrim(messagerie.plier(v_brut)), '\s+') m where m <> '');
  -- Un téléphone se tape avec ou sans indicatif, avec des espaces : seuls ses chiffres comptent. En dessous de quatre, tout répondrait.
  v_chiffres text := regexp_replace(regexp_replace(v_brut, '\D', '', 'g'), '^00', '');
  v_que_des_chiffres boolean := v_brut ~ '^[\d\s+().-]+$';
  v_demande int := case when v_brut ~* '^s?\s*-?\s*0*\d{1,7}$' then regexp_replace(v_brut, '\D', '', 'g')::int end;
  v_n int := least(greatest(coalesce(p_combien, 6), 1), 20);
  v_editeur uuid;
begin
  if length(v_brut) < 2 then return jsonb_build_object('personnes', '[]'::jsonb, 'demandes', '[]'::jsonb, 'pieces', '[]'::jsonb); end if;
  select d.entreprise into v_editeur from plateforme.editeur d;
  return jsonb_build_object(
    'personnes', (select coalesce(jsonb_agg(x.v order by x.rang, x.nom, x.chez), '[]'::jsonb) from (
        select p.nom, p.chez, case when p.par_telephone then 0 else 1 end rang, jsonb_build_object(
            'nom', p.nom, 'email', p.email, 'par', case when p.par_telephone then 'telephone' else 'nom' end,
            'telephone', case when p.proprietaire then p.telephone end, 'proprietaire', p.proprietaire,
            'entreprise', jsonb_build_object('id', p.id, 'nom', p.chez, 'cabinet', p.cabinet)) v
          from (select u.nom, u.email, u.telephone, coalesce(e.id, o.id) id, coalesce(e.raison_sociale, o.nom) chez, e.id is null cabinet,
                       'proprietaire' = any(m.roles) proprietaire,
                       length(v_chiffres) >= 4 and v_que_des_chiffres and u.telephone_verifie_le is not null
                         and position(v_chiffres in regexp_replace(coalesce(u.telephone, ''), '\D', '', 'g')) > 0 par_telephone,
                       (select bool_and(position(q in z.texte) > 0) from unnest(v_mots) q) par_nom
                  from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
                  -- Plié une fois par personne, quel que soit le nombre de mots tapés (« offset 0 » le garde calculé une seule fois).
                  cross join lateral (select case when v_que_des_chiffres then '' else messagerie.plier(u.nom || ' ' || u.email) end texte offset 0) z
                  left join socle.entreprise e on e.id = m.entreprise
                  left join socle.organisation o on o.id = m.organisation and o.type = 'cabinet'
                 where m.actif and (e.id is not null or o.id is not null) and coalesce(not e.essai, true)
                   and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
                   and not exists (select 1 from plateforme.cabinet_test t where t.cabinet = o.id)) p
         where p.par_telephone or p.par_nom
         order by rang, p.nom, p.chez limit v_n) x),
    'demandes', (select coalesce(jsonb_agg(x.v order by x.rang, x.close, x.ouverte_le desc), '[]'::jsonb) from (
        select d.ouverte_le, d.close_le is not null close, case when d.numero = v_demande then 0 else 1 end rang, jsonb_build_object(
            'id', d.id, 'numero', d.numero, 'sujet', d.sujet, 'close', d.close_le is not null, 'urgente', d.priorite = 'urgente',
            'entreprise', jsonb_build_object('id', coalesce(e.id, o.id), 'nom', coalesce(e.raison_sociale, o.nom), 'cabinet', e.id is null)) v
          from plateforme.demande_support d
          left join socle.entreprise e on e.id = d.entreprise
          left join socle.organisation o on o.id = d.cabinet
          cross join lateral (select case when v_que_des_chiffres then '' else messagerie.plier(d.sujet) end texte offset 0) z
         where coalesce(e.id, o.id) is not null and (d.numero = v_demande or (select bool_and(position(q in z.texte) > 0) from unnest(v_mots) q))
         order by rang, close, d.ouverte_le desc limit v_n) x),
    'pieces', case when v_role = 'direction' and length(v_brut) >= 3 then (select coalesce(jsonb_agg(x.v order by x.date_piece desc, x.numero desc), '[]'::jsonb) from (
        select p.date_piece, p.numero_texte numero, jsonb_build_object(
            'type', p.type, 'numero', p.numero_texte, 'date', p.date_piece, 'echeance', p.echeance, 'piece', p.ref_v10, 'editeur', p.entreprise,
            'devise', p.devise, 'decimales', dv.decimales, 'net', p.net_a_payer::text, 'entreprise', jsonb_build_object('id', f.qui, 'nom', f.nom, 'cabinet', f.cabinet),
            'avoirs', case when p.type = 'facture' then (select coalesce(jsonb_agg(a.net_a_payer::text), '[]'::jsonb) from ventes.piece a
                        where a.entreprise = p.entreprise and a.corrige = p.id and a.statut = 'emise') else '[]'::jsonb end,
            'reglements', case when p.type = 'facture' then (select coalesce(jsonb_agg(r.montant::text), '[]'::jsonb) from ventes.reglement r
                            where r.entreprise = p.entreprise and r.piece = p.id) else '[]'::jsonb end) v
          from ventes.piece p
          left join ventes.piece fp on p.type = 'avoir' and fp.id = p.corrige
          join plateforme.nos_factures_d_abonnement() f on f.editeur = p.entreprise and f.piece_v10 = case when p.type = 'facture' then p.ref_v10 else fp.ref_v10 end
          left join socle.devise dv on dv.code = p.devise
         where p.entreprise = v_editeur and p.statut = 'emise' and p.type in ('facture', 'avoir') and position(upper(v_brut) in upper(p.numero_texte)) > 0
         order by p.date_piece desc, p.numero_texte desc limit v_n) x) else '[]'::jsonb end);
end $$;
revoke execute on function plateforme.console_chercher(text, int) from public;
grant execute on function plateforme.console_chercher(text, int) to skanfact_app;
