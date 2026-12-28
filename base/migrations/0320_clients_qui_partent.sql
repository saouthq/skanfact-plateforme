-- 0320 — Qui s'en va (1.390.473).
--
-- La sortie d'un client (0131) se lit à la direction seule : sa cause, ce qu'on lui rend. Le support n'en savait donc rien : à l'accueil et sur sa fiche,
-- ses lignes d'échéance restaient, et on lui aurait écrit « choisis ton offre » pendant qu'il partait. Le support apprend maintenant qui s'en va, et rien
-- d'autre : ni la cause, ni le jour, ni un montant.

create function plateforme.console_clients_qui_partent() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(s.entreprise order by s.entreprise), '[]'::jsonb) from plateforme.sortie s where s.close_le is null);
end $$;
revoke execute on function plateforme.console_clients_qui_partent() from public;
grant execute on function plateforme.console_clients_qui_partent() to skanfact_app;
