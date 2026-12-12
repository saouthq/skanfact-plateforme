-- Le cabinet lit le MATRICULE CNSS EMPLOYEUR de son client (1.390.237, 12/12/2026 ; essai B du 14/07/2028). Le
-- matricule vivait en deux endroits qui ne se parlaient pas : la fiche de l'entreprise (`_racine/company`, `cnss`, que la
-- gérante remplit) et la fiche du dossier au Cabinet (`cnssEmployeur`). Le Cabinet bâtissait le fichier CNSS du
-- trimestre sur la sienne seule, et ne savait rien de l'autre. Il lit désormais CE CHAMP, sous un mandat de paie, par la
-- même fonction que qui fait la paie (0186), et toujours rien d'autre de la fiche.
create or replace function socle.mode_de_paie(p_entreprise uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle as $$
  select jsonb_build_object('paieMode', d.contenu->'paieMode', 'paieModeDes', d.contenu->'paieModeDes', 'paieModeAvant', d.contenu->'paieModeAvant', 'gerant', d.contenu->'managerName',
                            'cnss', d.contenu->'cnss')
    from socle.dossier_v10 d
   where d.entreprise = p_entreprise and d.collection = '_racine' and d.cle = 'company'
     and (p_entreprise in (select socle.mes_entreprises_au_perimetre('paie'))
          or p_entreprise in (select socle.mes_entreprises_entieres()))
$$;
revoke execute on function socle.mode_de_paie(uuid) from public;
grant execute on function socle.mode_de_paie(uuid) to skanfact_app;
