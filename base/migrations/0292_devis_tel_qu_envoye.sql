-- 0292 — Le lien d'un devis en brouillon montre ce qui a été envoyé, jamais une retouche en cours (1.390.391 ;
-- docs/espace-client.md, E9). Le lien qu'un envoi porte montre le devis avant « Je l'ai envoyé » (0289) ; il le montrait
-- aussi une fois retouché, tant qu'aucun envoi n'était noté.
--
-- Le lien garde donc l'empreinte du devis au moment où il part, et un brouillon ne se montre que s'il est resté le même. Ni la
-- date ni la révision ne suffisent : elles bougent aussi quand une autre pièce change de rang dans la liste. Ne comptent pas
-- l'état du devis, ni ce que l'entreprise note pour elle (ses envois, ses relances, ses pièces jointes, l'affaire) ; tout le
-- reste compte, un champ neuf compris : dans le doute, le brouillon ne se montre pas.
alter table ventes.lien add column devis_empreinte text;
comment on column ventes.lien.devis_empreinte is 'L''empreinte du devis au moment où le lien est parti : un brouillon ne se montre au client que s''il est resté le même.';

create function ventes.empreinte_devis(p_contenu jsonb) returns text
language sql immutable set search_path = pg_catalog as $$
  select encode(sha256(convert_to((p_contenu - array['status', 'emails', 'reminders', 'remindAfter', 'attachments', 'projectId', 'modifieApresEnvoi'])::text, 'UTF8')), 'hex')
$$;
revoke execute on function ventes.empreinte_devis(jsonb) from public;
grant execute on function ventes.empreinte_devis(jsonb) to skanfact_app;

-- Les liens déjà partis avec un devis que personne n'a touché depuis gardent ce qu'ils montrent ; les autres attendent l'envoi.
update ventes.lien l set devis_empreinte = ventes.empreinte_devis(d.contenu)
  from socle.dossier_v10 d
 where d.entreprise = l.entreprise and d.collection = 'documents' and d.cle = l.piece_v10
   and l.canal is not null and d.contenu ->> 'type' = 'devis' and d.modifie_le <= l.cree_le;

-- (Remplace la définition de 0289.)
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
         and l.devis_empreinte = ventes.empreinte_devis(d.contenu)
         and case when jsonb_typeof(d.contenu -> 'emails') = 'array' then jsonb_array_length(d.contenu -> 'emails') else 0 end = 0))
     and (l.piece_v10 is null or d.cle = l.piece_v10)
$$;
revoke execute on function ventes.devis_du_lien(uuid) from public;
