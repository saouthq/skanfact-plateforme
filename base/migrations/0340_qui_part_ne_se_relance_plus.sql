-- 0340 — Qui s'en va ne se relance plus (1.390.519 ; docs/abonnement.md ; docs/console.md).
--
-- Un client dit qu'il part : la console ouvre sa sortie (0131), et l'équipe ne l'appelle plus pour son échéance (0320). Le serveur, lui, continuait : « ton
-- abonnement se termine dans 7 jours, renouvelle-le », tant que son contrat n'était pas résilié. Une sortie en cours arrête ses relances ; si elle se clôt parce
-- qu'il reste, celles qui viennent repartent. Rien d'autre ne change dans la lecture de 0313.
--
-- Et un client qui vient de choisir son offre se lisait « aucune offre choisie » dans les échéances, tant que sa facture n'était pas née : seule la direction lisait
-- les choix (0171). La lecture des échéances les porte, pour les deux rôles : l'offre et sa période, rien de plus.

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
     and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
     and not exists (select 1 from plateforme.sortie s where s.entreprise = e.id and s.close_le is null)
     and (x.echeance >= p_jour - (coalesce((plateforme.regle_du_jour('grace', x.echeance + 1))[1], 0) + 1)
          or (a.delai_echeance = x.echeance and a.delai_jusqu_au >= p_jour - 1)
          or exists (select 1 from plateforme.offre_choisie c where c.entreprise = a.entreprise and c.le >= p_jour - 60))
     and x.echeance <= p_jour + coalesce((select max(j) from unnest(plateforme.regle_du_jour('relances', p_jour)) j), 0)
$$;

-- 0084, avec les offres choisies.
create or replace function plateforme.console_echeances() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return jsonb_build_object(
    -- Pour chaque entreprise, les relances de son échéance d'aujourd'hui (la même que serveur/abonnement/etat.ts,
    -- `echeanceDe` : la fin de l'essai, ou celle de la période payée si elle va plus loin), rang par rang, avec l'instant
    -- du départ.
    'relances', (select coalesce(jsonb_agg(jsonb_build_object('entreprise', x.entreprise, 'echeance', x.echeance, 'rangs', x.rangs)), '[]'::jsonb)
                   from (select r.entreprise, r.echeance, jsonb_object_agg(r.rang, r.partie_le) rangs
                           from plateforme.relance_abonnement r
                           join plateforme.abonnement a on a.entreprise = r.entreprise
                           join socle.entreprise e on e.id = r.entreprise and not e.essai
                          where r.echeance = greatest(a.essai_jusqu_au, coalesce(a.paye_jusqu_au, a.essai_jusqu_au))
                          group by r.entreprise, r.echeance) x),
    -- Le dernier événement de chaque sorte racontée, par entreprise : son motif (une note de SkanFact, que l'entreprise
    -- ne voit jamais) et son auteur dans l'équipe (aucun : l'outil de l'exploitation, ou le serveur lui-même).
    'evenements', (select coalesce(jsonb_agg(jsonb_build_object('entreprise', v.entreprise, 'nature', v.nature, 'le', v.le, 'motif', v.motif,
                       'jours', v.apres->'jours',
                       'qui', (select jsonb_build_object('nom', u.nom, 'role', g.role) from plateforme.geste_console g
                                 join socle.utilisateur u on u.id = g.qui where g.evenement = v.id))), '[]'::jsonb)
                     from (select distinct on (v.entreprise, v.nature) v.* from plateforme.evenement_abonnement v
                             join socle.entreprise e on e.id = v.entreprise and not e.essai
                            where v.nature in ('essai_prolonge', 'offert', 'suspendu')
                            order by v.entreprise, v.nature, v.le desc, v.id desc) v),
    -- L'offre choisie dans l'application, tant que sa facture n'est pas née (0171, `offre_choisie_en_attente`).
    'choisies', (select coalesce(jsonb_agg(jsonb_build_object('entreprise', x.entreprise, 'offre', x.choix->>'offre', 'periodicite', x.choix->>'periodicite')), '[]'::jsonb)
                   from (select c.entreprise, plateforme.offre_choisie_en_attente(c.entreprise) choix
                           from (select distinct entreprise from plateforme.offre_choisie) c
                           join socle.entreprise e on e.id = c.entreprise and not e.essai) x
                  where x.choix is not null));
end $$;
