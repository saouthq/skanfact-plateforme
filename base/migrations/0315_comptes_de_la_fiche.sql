-- 0315 — Les quatre comptes que la fiche d'un client disait « pas encore mesurés » (1.390.471) : la base les avait.
--
-- Des nombres, jamais ce qu'ils comptent : les codes partis par SMS vers ses membres ce mois-ci, la place de ses fichiers, les documents que la lecture
-- automatique a lus ce mois-ci, ses clés de l'API et leur dernier passage. Ni un nom, ni une adresse, ni un fichier.

create function plateforme.console_comptes_mesures(p_entreprise uuid, p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_du timestamptz := date_trunc('month', p_jour::timestamp) at time zone 'Africa/Tunis';
begin
  return jsonb_build_object(
    'sms', (select count(*) from socle.sms_envoye s
             where s.le >= v_du and s.utilisateur in (select m.utilisateur from socle.membre m where m.entreprise = p_entreprise and m.actif)),
    'fichiers', (select count(*) from socle.piece_jointe x where x.entreprise = p_entreprise) + (select count(*) from messagerie.fichier x where x.entreprise = p_entreprise),
    'octets', coalesce((select sum(x.taille::bigint) from socle.piece_jointe x where x.entreprise = p_entreprise), 0)
            + coalesce((select sum(x.taille::bigint) from messagerie.fichier x where x.entreprise = p_entreprise), 0),
    'lus', (select count(*) from plateforme.lecture_ia l where l.entreprise = p_entreprise and l.le >= v_du and l.issue = 'lue'),
    'cles', (select count(*) from socle.cle_api c where c.entreprise = p_entreprise and c.revoquee_le is null and c.expire_le > now()),
    'cleServie', (select max(c.derniere_utilisation) from socle.cle_api c where c.entreprise = p_entreprise));
end $$;
revoke execute on function plateforme.console_comptes_mesures(uuid, date) from public;
grant execute on function plateforme.console_comptes_mesures(uuid, date) to skanfact_app;
