-- (1.390.354) Les comptes du cabinet (0272) lisent le jour par l'horloge de la base, comme toute fonction : la boîte
-- d'essai avance le temps, et un mandat qui commence ou finit se juge au jour de l'essai (tests/socle/horloge-essai).
create or replace function socle.comptes_du_cabinet(p_entreprise uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, cabinet as $$
  select f.contenu -> 'rolesCabinet'
    from socle.mandat d
    join cabinet.fiche f on f.cabinet = d.cabinet and f.entreprise = d.entreprise
   where d.entreprise = p_entreprise and d.statut = 'actif' and 'comptabilite' = any(d.perimetre)
     and d.debut <= socle.aujourdhui() and (d.fin is null or d.fin >= socle.aujourdhui())
     and jsonb_typeof(f.contenu -> 'rolesCabinet') = 'object'
     -- Le cabinet qui arrête le mandat rend d'abord au brouillard le plan de l'entreprise (serveur/cabinet/routes.ts).
     and coalesce(current_setting('app.sans_comptes_cabinet', true), '') <> '1'
   limit 1
$$;
