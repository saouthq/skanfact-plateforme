-- (1.390.354, essai B n° 1 et n° 97) La comptabilité confiée au cabinet : les écritures que le serveur écrit pour
-- l'entreprise (ventes, achats, banque, caisse, paie, opérations) prennent les comptes que le cabinet a choisis pour ce
-- dossier à la reprise (Clients 41100000 au lieu de 411, Banque 53200000 au lieu de 532…), gardés dans sa fiche
-- (`rolesCabinet`, 1.390.282). Sans eux, un dossier repris de Sage vivait sur deux comptes : l'à-nouveau sur 53200000,
-- les mouvements de l'année sur 532.
--
-- Seulement par un mandat ACTIF qui comprend la comptabilité (1.390.244 : le cabinet tient les livres, l'entreprise
-- les lit). La paie seule, ou aucun mandat : rien ne change chez le client. Ce que la fonction rend : des numéros de
-- compte par rôle, rien d'autre de la fiche ; le serveur ne la lit que pour l'entreprise dont il écrit les livres.
create function socle.comptes_du_cabinet(p_entreprise uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, cabinet as $$
  select f.contenu -> 'rolesCabinet'
    from socle.mandat d
    join cabinet.fiche f on f.cabinet = d.cabinet and f.entreprise = d.entreprise
   where d.entreprise = p_entreprise and d.statut = 'actif' and 'comptabilite' = any(d.perimetre)
     and d.debut <= current_date and (d.fin is null or d.fin >= current_date)
     and jsonb_typeof(f.contenu -> 'rolesCabinet') = 'object'
     -- Le cabinet qui arrête le mandat rend d'abord au brouillard le plan de l'entreprise (serveur/cabinet/routes.ts).
     and coalesce(current_setting('app.sans_comptes_cabinet', true), '') <> '1'
   limit 1
$$;
revoke execute on function socle.comptes_du_cabinet(uuid) from public;
grant execute on function socle.comptes_du_cabinet(uuid) to skanfact_app;
