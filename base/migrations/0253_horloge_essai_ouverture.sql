-- L'horloge de l'essai, deuxième passage (1.390.226, 12/12/2026). Une entreprise créée sur le serveur d'essai quand
-- l'horloge avait passé le jour vrai naissait en lecture seule : son essai gratuit (plateforme.ouvrir_essai) se comptait
-- depuis le jour vrai, déjà fini au jour de l'horloge. La 0252 ne réécrivait que le jour lu à Tunis ; celui-ci se lit
-- dans le fuseau de l'entreprise. Et le premier jour d'une entreprise sur SkanFact (socle.entreprise.debut_sur_skanfact)
-- prenait le jour vrai par défaut. Sans horloge (production), socle.decalage_jours() vaut 0 : rien ne change.

create or replace function plateforme.ouvrir_essai() returns trigger
language plpgsql security definer set search_path = pg_catalog, plateforme as $$
declare
  v_jour date := (now() at time zone new.fuseau)::date + socle.decalage_jours();
  v_jusqu_au date := v_jour + (plateforme.regle_du_jour('essai', v_jour))[1];
begin
  insert into plateforme.abonnement (entreprise, essai_jusqu_au) values (new.id, v_jusqu_au);
  insert into plateforme.evenement_abonnement (entreprise, nature, par, apres)
    values (new.id, 'essai_commence', 'systeme', jsonb_build_object('essaiJusquAu', v_jusqu_au));
  return new;
end $$;

alter table socle.entreprise alter column debut_sur_skanfact set default socle.aujourdhui();
