-- 0318 — Le pouls du service, en haut de chaque page de la console (1.390.473).
--
-- Les trois rôles le lisent : le support, qui n'ouvre pas la page Service, sait s'il se passe quelque chose avant de répondre à un client.
-- Il n'y a donc ici ni nom de client, ni titre d'alerte, ni mesure de la machine : seulement, par demi-heure, combien de minutes ont été
-- relevées et combien sans réponse, quand une alerte grave a été ouverte, et la version que le dernier relevé a vue (0085, 0086).

create function plateforme.console_pouls(p_depuis timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support', 'technique']);
  return jsonb_build_object(
    'demi', (select coalesce(jsonb_agg(jsonb_build_array(debut, relevees, sans_reponse) order by debut), '[]'::jsonb) from (
               select date_bin(interval '30 minutes', minute, timestamptz '2000-01-01 00:00:00+00') debut, count(*)::int relevees,
                      (count(*) filter (where not repond))::int sans_reponse
                 from plateforme.service_releve where minute >= p_depuis group by 1) x),
    'graves', (select coalesce(jsonb_agg(jsonb_build_array(debut, fin) order by debut), '[]'::jsonb)
                 from plateforme.service_alerte where a_ete_grave and (fin is null or fin >= p_depuis)),
    'version', (select version from plateforme.service_releve order by minute desc limit 1));
end $$;
revoke execute on function plateforme.console_pouls(timestamptz) from public;
grant execute on function plateforme.console_pouls(timestamptz) to skanfact_app;
