-- Le devis qu'un envoi vient de porter (1.390.388 ; docs/espace-client.md, E9). Par e-mail, le lien se crée quand le message
-- s'ouvre dans la messagerie, et le devis ne passe « envoyé » que sur « Je l'ai envoyé » : entre les deux, ou si la personne
-- oublie de le dire, le client qui avait reçu le message lisait « Cette pièce n'est pas encore envoyée ».
--
-- Le lien d'UN devis né d'un envoi le montre donc aussi en brouillon, TANT QU'AUCUN ENVOI N'EST NOTÉ sur lui ; il se rend
-- « envoyé », ce qu'il est pour celui qui le lit. Un devis repris en brouillon après un envoi noté reste fermé : on le
-- retouche, son client ne lit pas ligne après ligne. Le lien du compte et le lien donné à la main ne montrent jamais un
-- brouillon, comme avant. (Remplace la définition de 0073.)
create or replace function ventes.devis_du_lien(p_lien uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, ventes as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.cle, 'numero', d.contenu ->> 'number',
        'document', case when coalesce(d.contenu ->> 'status', 'brouillon') = 'brouillon' then d.contenu || '{"status": "envoyé"}'::jsonb else d.contenu end)
      order by d.contenu ->> 'date' desc, d.cle desc), '[]'::jsonb)
    from ventes.lien l
    join socle.dossier_v10 d on d.entreprise = l.entreprise and d.collection = 'documents'
   where l.id = p_lien
     and d.contenu ->> 'type' = 'devis'
     and d.contenu ->> 'clientId' = l.client_v10
     and (coalesce(d.contenu ->> 'status', 'brouillon') <> 'brouillon'
       or (l.piece_v10 = d.cle and l.canal is not null
         and case when jsonb_typeof(d.contenu -> 'emails') = 'array' then jsonb_array_length(d.contenu -> 'emails') else 0 end = 0))
     and (l.piece_v10 is null or d.cle = l.piece_v10)
$$;
revoke execute on function ventes.devis_du_lien(uuid) from public;

-- « Vu le … » se compte quand la page a quelque chose à montrer : un lien ouvert sur « pas encore envoyée » faisait croire
-- que le client avait lu le devis. Le lien du compte compte toujours (il dit ce que le client doit, même rien).
create or replace function ventes.espace(p_jeton_empreinte text, p_maintenant timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, socle, ventes as $$
declare l ventes.lien; v_pieces jsonb; v_devis jsonb;
begin
  l := ventes.lien_valable(p_jeton_empreinte);
  if l.id is null then return null; end if;
  v_pieces := ventes.pieces_du_lien(l.id);
  v_devis := ventes.devis_du_lien(l.id);
  if l.piece_v10 is null or v_pieces <> '[]'::jsonb or v_devis <> '[]'::jsonb then
    update ventes.lien set vu_le = p_maintenant, vues = vues + 1 where id = l.id;
  end if;
  return jsonb_build_object(
    'lien', case when l.piece_v10 is null then 'compte' else 'piece' end,
    'entreprise', (select d.contenu from socle.dossier_v10 d where d.entreprise = l.entreprise and d.collection = '_racine' and d.cle = 'company'),
    'client', (select d.contenu from socle.dossier_v10 d where d.entreprise = l.entreprise and d.collection = 'clients' and d.cle = l.client_v10),
    'paiement', exists (select 1 from ventes.prestataire pr where pr.entreprise = l.entreprise),
    'pieces', v_pieces,
    'devis', v_devis);
end $$;
