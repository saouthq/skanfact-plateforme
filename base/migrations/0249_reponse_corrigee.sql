-- 0249 — Une réponse corrigée remplace la précédente sans l'effacer (1.390.112 ; revue du 30/11, issue 26, N1).
--
-- « Corriger ma réponse » avec un nouveau fichier : le fil gardait l'ancien message, devenu « Pour ta question … » sans
-- son texte, et le cabinet voyait DEUX pièces à saisir (le chèque périmé et l'avis de virement). Désormais l'ancien
-- message porteur sort des pièces à saisir, classé « en double » de celui qui le remplace (la raison existe déjà, et le
-- cabinet peut le remettre à classer), et la nouvelle réponse dit qu'elle est corrigée (le texte vient du serveur).

create or replace function compta.repondre_question(p_entreprise uuid, p_id uuid, p_reponse text, p_message jsonb) returns uuid
language plpgsql volatile security definer set search_path = pg_catalog, socle, compta as $$
declare q compta.question; v_msg uuid; v_ancien uuid;
begin
  select reponse_message into v_ancien from compta.question where id = p_id and entreprise = p_entreprise;
  perform compta.repondre_question(p_entreprise, p_id, p_reponse);
  select * into q from compta.question where id = p_id;
  if q.cabinet is null or not exists (select 1 from socle.mandat d where d.entreprise = p_entreprise and d.cabinet = q.cabinet and d.statut = 'actif'
                                        and d.debut <= current_date and (d.fin is null or d.fin >= current_date)) then
    perform socle.refus('ce cabinet ne suit plus ton dossier : ta réponse part par écrit seulement');
  end if;
  if p_message->>'fichier' is null and jsonb_typeof(p_message->'piece') is distinct from 'object' then
    perform socle.refus('une réponse jointe porte un fichier ou une pièce du dossier');
  end if;
  v_msg := messagerie.ecrire(p_entreprise, 'entreprise', p_message - 'demande' - 'pour' - 'repondA');
  update compta.question set reponse_message = v_msg where id = p_id;
  if v_ancien is not null and v_ancien <> v_msg then
    update messagerie.message
       set classee_le = clock_timestamp(), classee_par = socle.moi(), classee_raison = 'double',
           classee_note = 'Remplacée par la réponse corrigée', double_de = v_msg, double_de_sorte = 'message'
     where id = v_ancien and entreprise = p_entreprise and cote = 'entreprise' and fichier is not null and classee_le is null;
  end if;
  return v_msg;
end $$;
