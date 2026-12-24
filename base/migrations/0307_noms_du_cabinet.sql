-- (1.390.420) Le nom que le cabinet a donné à chaque compte d'un dossier (`planCabinet`, 1.390.281), pour la liasse : quand son plan
-- n'est pas le nôtre, c'est le nom d'un compte qui dit sa ligne. L'entreprise et son cabinet la calculent chacun de leur côté : sans
-- cette lecture, le 706 du même livre irait sur deux lignes différentes.
--
-- Comme les comptes du cabinet (0272) : par un mandat actif qui comprend la comptabilité. Et seulement pour qui lit déjà ces livres.
-- Ce que la fonction rend : des numéros et leurs noms, rien d'autre de la fiche.
create function socle.noms_du_cabinet(p_entreprise uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, cabinet, compta as $$
  select f.contenu -> 'planCabinet'
    from socle.mandat d
    join cabinet.fiche f on f.cabinet = d.cabinet and f.entreprise = d.entreprise
   where d.entreprise = p_entreprise and d.statut = 'actif' and 'comptabilite' = any(d.perimetre)
     and d.debut <= socle.aujourdhui() and (d.fin is null or d.fin >= socle.aujourdhui())
     and p_entreprise in (select compta.mes_entreprises())
     and jsonb_typeof(f.contenu -> 'planCabinet') = 'object'
   limit 1
$$;
revoke execute on function socle.noms_du_cabinet(uuid) from public;
grant execute on function socle.noms_du_cabinet(uuid) to skanfact_app;
