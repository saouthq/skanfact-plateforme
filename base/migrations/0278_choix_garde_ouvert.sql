-- (1.390.377 ; docs/abonnement.md A2) Skander, 22/12/2026 : un client qui a choisi son offre et dont la facture n'est pas
-- encore partie ne passe pas en lecture seule. L'entreprise reste ouverte jusqu'à sept jours après l'envoi de cette facture :
-- on ne ferme pas la caisse de quelqu'un qui veut payer et attend de nous de quoi le faire.
--
-- Le fait que l'état lit (`attente`) : le jour du choix, et le jour où sa facture est partie (vide tant qu'elle attend chez
-- nous, pas préparée ou en brouillon). La facture d'un choix est la première préparée après lui ; payée, il n'y a plus rien à
-- attendre. Une facture qui attend son paiement empêche un nouveau choix : le délai ne se rejoue pas.
create function plateforme.attente_de_facture(p_entreprise uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
  select case
    when plateforme.offre_choisie_en_attente(p_entreprise) is not null then jsonb_build_object('choixLe', (c.le at time zone 'Africa/Tunis')::date, 'factureLe', null)
    when f.id is not null and f.payee_le is null then jsonb_build_object('choixLe', (c.le at time zone 'Africa/Tunis')::date,
      'factureLe', (select (p.emise_le at time zone 'Africa/Tunis')::date from ventes.piece p where p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'))
  end
    from (select id, le from plateforme.offre_choisie where entreprise = p_entreprise order by le desc limit 1) c
    left join lateral (select x.id, x.payee_le, x.editeur, x.piece_v10 from plateforme.facture_abonnement x
                        where x.entreprise = p_entreprise and x.prepare_le >= c.le order by x.prepare_le limit 1) f on true
$$;
revoke execute on function plateforme.attente_de_facture(uuid) from public;

create or replace function plateforme.faits_en_plus(a plateforme.abonnement) returns jsonb
language sql stable set search_path = pg_catalog, plateforme as $$
  select jsonb_build_object(
    'delai', case when a.delai_jusqu_au is null then null else jsonb_build_object('echeance', a.delai_echeance, 'jusquAu', a.delai_jusqu_au) end,
    'offreSuivante', case when a.suivante_offre is null then null
                          else jsonb_build_object('offre', a.suivante_offre, 'periodicite', a.suivante_periodicite, 'aPartirDu', a.suivante_a_partir_du) end,
    'moisOffert', coalesce(a.mois_offerts, 0) > 0,
    'modulesARetirer', coalesce(to_jsonb(a.modules_a_retirer), '[]'::jsonb),
    'aVenir', case when a.a_venir_le is null then null
                   else jsonb_build_object('le', a.a_venir_le, 'offre', a.a_venir_offre, 'periodicite', a.a_venir_periodicite,
                                           'retraits', to_jsonb(a.a_venir_retraits)) end,
    'attente', plateforme.attente_de_facture(a.entreprise))
$$;

create or replace function plateforme.console_faits_en_plus() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_object_agg(a.entreprise, plateforme.faits_en_plus(a)), '{}'::jsonb) from plateforme.abonnement a
           where a.delai_jusqu_au is not null or a.suivante_offre is not null or a.mois_offerts > 0 or cardinality(a.modules_a_retirer) > 0
              or a.a_venir_le is not null or exists (select 1 from plateforme.offre_choisie c where c.entreprise = a.entreprise));
end $$;

-- L'e-mail « ton entreprise passe en lecture seule » part le jour où elle y passe vraiment : les relances lisent les mêmes
-- faits que la porte (un délai accordé, un choix qui attend sa facture), et regardent plus loin quand l'un des deux recule
-- la date.
create or replace function plateforme.relances_a_examiner(p_jour date) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'entreprise', a.entreprise,
    'faits', jsonb_build_object('connu', true, 'essaiJusquAu', a.essai_jusqu_au, 'payeJusquAu', a.paye_jusqu_au, 'offre', a.offre,
      'periodicite', a.periodicite, 'resilieLe', a.resilie_le, 'suspenduLe', a.suspendu_le, 'offert', a.offert,
      'bacASable', e.essai, 'tenuParCabinet', e.tenue_par is not null, 'regles', plateforme.regles_abonnement_histoire()) || plateforme.faits_en_plus(a),
    'parties', (select coalesce(jsonb_agg(jsonb_build_object('echeance', r.echeance, 'rang', r.rang)), '[]'::jsonb)
                  from plateforme.relance_abonnement r where r.entreprise = a.entreprise),
    'adresses', (select coalesce(jsonb_agg(distinct u.email), '[]'::jsonb) from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
                  where m.entreprise = a.entreprise and m.actif and m.roles && array['proprietaire', 'administrateur']))), '[]'::jsonb)
    from plateforme.abonnement a join socle.entreprise e on e.id = a.entreprise
    cross join lateral (select greatest(a.essai_jusqu_au, coalesce(a.paye_jusqu_au, a.essai_jusqu_au)) echeance) x
   where e.active
     and (x.echeance >= p_jour - (coalesce((plateforme.regle_du_jour('grace', x.echeance + 1))[1], 0) + 1)
          or (a.delai_echeance = x.echeance and a.delai_jusqu_au >= p_jour - 1)
          or exists (select 1 from plateforme.offre_choisie c where c.entreprise = a.entreprise and c.le >= p_jour - 60))
     and x.echeance <= p_jour + coalesce((select max(j) from unnest(plateforme.regle_du_jour('relances', p_jour)) j), 0)
$$;
