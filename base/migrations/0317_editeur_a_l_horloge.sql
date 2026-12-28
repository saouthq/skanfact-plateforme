-- 0317 — Les factures qui attendent l'entreprise SkanFact se comptent au jour de la maison (1.390.471).
--
-- La 0312 relisait le jour de la machine : une boîte d'essai dont l'horloge a avancé comptait les factures d'un autre jour que le reste.
-- Même fonction, une seule lecture change.

create or replace function plateforme.console_editeur() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return jsonb_build_object(
    'editeur', (select jsonb_build_object('entreprise', e.id, 'raisonSociale', e.raison_sociale, 'matricule', e.matricule_fiscal,
                  'poseLe', d.pose_le, 'posePar', (select u.nom from socle.utilisateur u where u.id = d.pose_par),
                  'aMoi', plateforme.je_tiens(e.id),
                  'factures', (select count(*) from plateforme.nos_factures_d_abonnement() f where f.editeur = e.id),
                  'sansRib', not plateforme.fiche_a_un_rib(e.id))
                  from plateforme.editeur d join socle.entreprise e on e.id = d.entreprise),
    'possibles', (select coalesce(jsonb_agg(jsonb_build_object('entreprise', e.id, 'raisonSociale', e.raison_sociale, 'matricule', e.matricule_fiscal,
                    'sansRib', not plateforme.fiche_a_un_rib(e.id),
                    'role', case when 'proprietaire' = any(m.roles) then 'proprietaire' else 'administrateur' end,
                    'proprietaire', (select u.nom from socle.membre p join socle.utilisateur u on u.id = p.utilisateur
                                      where p.entreprise = e.id and p.actif and 'proprietaire' = any(p.roles) order by p.depuis, p.utilisateur limit 1))
                    order by e.raison_sociale, e.id), '[]'::jsonb)
                    from socle.membre m join socle.entreprise e on e.id = m.entreprise
                   where m.utilisateur = socle.moi() and m.actif and m.roles && array['proprietaire', 'administrateur'] and not e.essai and e.active),
    'monAdresse', (select u.email from socle.utilisateur u where u.id = socle.moi()),
    'enAttente', plateforme.factures_en_attente_d_editeur(socle.aujourdhui()));
end $$;
