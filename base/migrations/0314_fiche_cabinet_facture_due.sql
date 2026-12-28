-- 0314 — La fiche d'un cabinet dit la facture qui attend, pas celle de l'an prochain (1.390.471).
--
-- Tant que l'entreprise SkanFact n'est pas désignée, la facture de la période qui court attend ; la fiche de la console annonçait celle de l'année
-- SUIVANTE (« Prochaine facture le 28/12/2027 ») pendant que la fenêtre de désignation disait « il en recevra une tout de suite ». Le même défaut
-- avait été corrigé chez l'associé (0246), pas ici.

create or replace function plateforme.console_abonnement_cabinet(p_cabinet uuid, p_jour date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare
  v_a plateforme.abonnement_cabinet; v_periode date; v_prochain date;
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_f plateforme.faveur_cabinet;
  v_etat jsonb := plateforme.etat_cabinet(p_cabinet, p_jour);
  v_offert boolean := plateforme.cabinet_offert(p_cabinet, p_jour);
  v_gestes text[] := '{}';
begin
  select * into v_a from plateforme.abonnement_cabinet a where a.cabinet = p_cabinet;
  select * into v_f from plateforme.faveur_cabinet f where f.cabinet = p_cabinet;
  v_periode := plateforme.periode_cabinet(p_cabinet, p_jour);
  -- La facture à venir est celle que le facturier fera (0246, la même règle que chez l'associé) : la période qui court tant qu'elle n'est pas faite.
  v_prochain := case when v_etat ->> 'etat' = 'a_facturer' then coalesce(v_periode, p_jour) else (v_periode + interval '1 year')::date end;
  if v_role = 'direction' then
    v_gestes := array['gratuits'];
    if v_f.gratuits is not null then v_gestes := v_gestes || 'gratuits-retirer'::text; end if;
    v_gestes := v_gestes || (case when v_offert then 'retirer-offert' else 'offrir' end);
    if v_etat ->> 'etat' in ('a_payer', 'lecture_seule') and v_etat ->> 'raison' is null then v_gestes := v_gestes || 'delai'::text; end if;
    if not v_offert then v_gestes := v_gestes || 'reporter'::text; end if;
    if v_f.sans_facture_avant > p_jour then v_gestes := v_gestes || 'reporter-retirer'::text; end if;
    v_gestes := v_gestes || (case when v_f.suspendu_le is not null then 'reprendre' else 'suspendre' end);
    v_gestes := v_gestes || 'prix'::text;
    if v_f.prix_dossier is not null then v_gestes := v_gestes || 'prix-retirer'::text; end if;
    v_gestes := v_gestes || 'plafond'::text;
    if v_f.plafond is not null then v_gestes := v_gestes || 'plafond-retirer'::text; end if;
  end if;
  return jsonb_build_object(
    'etat', v_etat, 'depuis', v_a.depuis, 'payeJusquAu', v_a.paye_jusqu_au,
    'tenus', (select count(*) from plateforme.dossiers_du_cabinet(p_cabinet, p_jour)),
    'payants', (select count(*) from plateforme.dossiers_du_cabinet(p_cabinet, p_jour) d where d.payant),
    'faveur', plateforme.faveur_du_cabinet(p_cabinet, p_jour),
    'regles', jsonb_build_object('gratuits', plateforme.regle_du_cabinet(p_cabinet, 'gratuits', p_jour),
                'prixHt', plateforme.regle_du_cabinet(p_cabinet, 'prix_dossier', p_jour)::text,
                'plafondHt', plateforme.regle_du_cabinet(p_cabinet, 'plafond', p_jour)::text,
                'gratuitsDeTous', plateforme.regle_cabinet_du_jour('gratuits', p_jour),
                'prixDeTousHt', plateforme.regle_cabinet_du_jour('prix_dossier', p_jour)::text,
                'plafondDeTousHt', plateforme.regle_cabinet_du_jour('plafond', p_jour)::text),
    'gestes', to_jsonb(v_gestes),
    'histoire', (select coalesce(jsonb_agg(jsonb_build_object('le', g.le, 'geste', g.geste, 'motif', g.motif, 'apres', g.apres,
                   'qui', (select u.nom from socle.utilisateur u where u.id = g.qui)) order by g.le desc, g.id desc), '[]'::jsonb)
                   from (select * from plateforme.geste_console g where g.cabinet = p_cabinet order by g.le desc, g.id desc limit 20) g),
    'prochaine', case when v_prochain is null then null else plateforme.calcul_facture_cabinet(p_cabinet, v_prochain, p_jour) end,
    'factures', (select coalesce(jsonb_agg(jsonb_build_object('debut', f.debut, 'fin', f.fin, 'echeance', f.echeance, 'montantHt', f.montant_ht::text,
                   'numero', p.numero_texte, 'net', p.net_a_payer::text, 'reste', plateforme.reste_piece(f.editeur, f.piece_v10)::text,
                   'payeeLe', f.payee_le, 'dossiers', cardinality(f.dossiers), 'rattrapes', cardinality(f.rattrapes)) order by f.debut desc), '[]'::jsonb)
                   from plateforme.facture_cabinet f
                   left join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'
                  where f.cabinet = p_cabinet),
    'refus', (select r.motif from plateforme.facture_cabinet_refus r where r.cabinet = p_cabinet and r.debut = v_periode and not r.vide));
end $$;
