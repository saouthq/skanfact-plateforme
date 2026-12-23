-- 0290 — Le taux de la FODEC d'une pièce émise est celui que le serveur a scellé (1.390.390 ; docs/facture-details.md).
--
-- La 0288 a rendu leur taux aux factures émises seules par un contrat en relisant la règle en vigueur à la date de la pièce.
-- Une règle de l'entreprise posée après coup, avec un début plus ancien, l'aurait changé : l'écran aurait dit 1 214,800 d'une
-- facture scellée à 1 202,900. L'émission garde la règle qui a servi (`ventes.piece.copie`, regles.fodec.valeur) : c'est elle
-- qui fait foi, et seules les pièces du dossier qui disent un autre taux (ou aucun) sont réalignées.
--
-- Ne touche jamais une pièce sans FODEC, une pièce déjà juste (rejouable : rien ne bouge au second passage), ni une règle qui
-- n'est pas un pour cent entier (comme la 0288). La révision monte : un onglet resté ouvert relit la pièce.
update socle.dossier_v10 d
   set contenu = jsonb_set(d.contenu, '{fodecRate}', to_jsonb(s.scelle / 10000)),
       revision = d.revision + 1, modifie_le = now()
  from ventes.piece v
  cross join lateral (select case when v.copie #>> '{regles,fodec,valeur}' ~ '^[0-9]{1,9}$' then (v.copie #>> '{regles,fodec,valeur}')::bigint end as scelle) s
 where d.entreprise = v.entreprise and d.collection = 'documents' and d.cle = v.ref_v10
   and v.statut = 'emise' and v.type in ('facture', 'avoir')
   and coalesce(v.fodec, 0) <> 0
   and s.scelle > 0 and s.scelle % 10000 = 0
   -- Un taux à virgule s'écrit { "~n": "1.5" } dans le dossier : comparé en nombre, jamais en texte (« 1 » et « 1.0 »).
   and (case when coalesce(d.contenu #>> '{fodecRate,~n}', d.contenu ->> 'fodecRate') ~ '^[0-9]+([.][0-9]+)?$'
     then coalesce(d.contenu #>> '{fodecRate,~n}', d.contenu ->> 'fodecRate')::numeric end) is distinct from s.scelle / 10000;
