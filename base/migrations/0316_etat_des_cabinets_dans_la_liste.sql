-- 0316 — Ce que chaque cabinet paie, dans la liste des clients (1.390.471).
--
-- La liste disait « Cabinet, gratuit » de tous les cabinets, pendant que « Nos factures » annonçait une facture à l'un d'eux. L'état et les dossiers
-- payants viennent des fonctions de sa fiche (0220) ; ce qu'il paie par an, du calcul de sa prochaine facture (la période qui court tant qu'elle
-- n'est pas faite), sans le rattrapage, qui ne se paie qu'une fois : la règle des abonnements des entreprises (0113). Un cabinet sans dossier tenu,
-- sans faveur et sans facture n'y est pas : il ne paie rien. Un cabinet d'essai non plus (0313) : son argent n'en est pas.

create function plateforme.console_etats_cabinets(p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_sans_editeur boolean;
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  v_sans_editeur := not exists (select 1 from plateforme.editeur);
  return (select coalesce(jsonb_object_agg(o.id, e.etat || jsonb_build_object('payants', n.payants, 'parAnHt', f.par_an::text, 'sansEditeur', v_sans_editeur)), '{}'::jsonb)
    from socle.organisation o
    cross join lateral (select plateforme.etat_cabinet(o.id, p_jour) etat, plateforme.periode_cabinet(o.id, p_jour) periode) e
    cross join lateral (select count(*) payants from plateforme.dossiers_du_cabinet(o.id, p_jour) d where d.payant) n
    left join lateral (
      -- `least` ne regarde pas un plafond absent : le prix des dossiers payants, au plafond s'il en a un.
      select least(n.payants * (c.v ->> 'prixHt')::bigint, (c.v ->> 'plafondHt')::bigint) par_an
        from (select plateforme.calcul_facture_cabinet(o.id,
                case when e.etat ->> 'etat' = 'a_facturer' then coalesce(e.periode, p_jour) else coalesce((e.periode + interval '1 year')::date, p_jour) end, p_jour) v) c
       where n.payants > 0) f on true
   where o.type = 'cabinet' and not exists (select 1 from plateforme.cabinet_test t where t.cabinet = o.id)
     and (exists (select 1 from socle.entreprise x where x.tenue_par = o.id)
          or exists (select 1 from plateforme.faveur_cabinet v where v.cabinet = o.id)
          or exists (select 1 from plateforme.facture_cabinet v where v.cabinet = o.id)));
end $$;
revoke execute on function plateforme.console_etats_cabinets(date) from public;
grant execute on function plateforme.console_etats_cabinets(date) to skanfact_app;
