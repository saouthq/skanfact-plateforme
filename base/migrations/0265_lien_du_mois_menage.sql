-- Le ménage des liens du mois (1.390.323 ; suite de 0264). Passé ses 30 jours, un lien ne s'ouvre plus : ses fichiers
-- s'effacent (des copies d'exports que l'entreprise garde dans son dossier), le lien et ses ouvertures restent, pour que la
-- gérante voie encore à qui elle a envoyé quoi, et quand il a été ouvert. Un lien commencé et jamais publié (la page fermée
-- au milieu des dépôts) s'efface avec ses fichiers au bout d'un jour. Le serveur l'appelle chaque heure (le tour « liens »).
create function socle.menage_liens_du_mois(p_maintenant timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, socle as $$
declare n_fichiers integer; n_brouillons integer;
begin
  delete from socle.lien_du_mois_fichier f using socle.lien_du_mois l
   where f.lien = l.id and l.publie_le is not null and l.expire_le <= p_maintenant;
  get diagnostics n_fichiers = row_count;
  delete from socle.lien_du_mois where publie_le is null and cree_le < p_maintenant - interval '1 day';
  get diagnostics n_brouillons = row_count;
  return jsonb_build_object('fichiers', n_fichiers, 'brouillons', n_brouillons);
end $$;
revoke execute on function socle.menage_liens_du_mois(timestamptz) from public;
grant execute on function socle.menage_liens_du_mois(timestamptz) to skanfact_app;
