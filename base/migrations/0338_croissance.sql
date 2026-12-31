-- 0338 — « Croissance » (1.390.517 ; docs/console.md).
--
-- « Est-ce que SkanFact grandit, et pourquoi on le quitte ? » n'avait pas de réponse : la mesure disait le mois en cours, jamais la suite des mois. Tout est
-- déjà dans la base, et rien ne s'écrit de plus : l'histoire de chaque abonnement ne s'efface jamais, une facture émise ne change plus. L'état d'un mois passé
-- se relit donc tel qu'il était, au même chiffre demain (serveur/console/croissance.ts, qui déduit l'état par la fonction de partout, `etatAbonnement`).
-- Une lecture de la direction seule : des jours, des offres, des montants d'abonnement ; jamais ce qu'un client a écrit dans son dossier.

create function plateforme.console_croissance(p_du date, p_au date, p_rattrapages text[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction']);
  if p_du is null or p_au is null or p_au < p_du or p_au > p_du + 430 then perform socle.refus('cette période ne se lit pas'); end if;
  return jsonb_build_object(
    -- L'histoire des abonnements : ce qui s'est passé pendant la période, et, d'avant elle, le dernier fait et le dernier paiement (l'état du premier jour).
    -- `ht` : la facture que le paiement règle ; un rattrapage ne se paie qu'une fois, il se dit à part. Un paiement noté à la main n'a pas de facture ici :
    -- `grilleHt`, le prix de son offre et de ses modules le premier jour de sa période.
    'evenements', (select coalesce(jsonb_agg(x.v order by x.quand, x.id), '[]'::jsonb) from (
        select v.le quand, v.id, jsonb_build_object('entreprise', v.entreprise, 'le', (v.le at time zone e.fuseau)::date, 'nature', v.nature,
                 'apres', (select jsonb_object_agg(k.cle, v.apres->k.cle) from unnest(array['essaiJusquAu', 'essai_jusqu_au', 'paye_jusqu_au', 'offre', 'periodicite', 'resilie_le', 'suspendu_le',
                             'offert', 'delai_echeance', 'delai_jusqu_au', 'debut', 'fin']) k(cle) where v.apres ? k.cle),
                 'ht', f.montant_ht::text, 'remiseHt', f.remise_ht::text, 'remiseTaux', f.remise_taux,
                 'rattrapageHt', case when f.id is not null then (select sum(l.ht)::text from ventes.piece p join ventes.ligne l on l.piece = p.id
                                    where p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and l.designation = any(p_rattrapages)) end,
                 'grilleHt', case when f.id is null and v.nature = 'paye' then
                     (plateforme.prix_de(v.apres->>'offre', v.apres->>'periodicite', d.jour)
                      + case when v.apres->>'offre' = 'essentiel' and jsonb_typeof(v.apres->'modules') = 'array'
                             then (select coalesce(sum(plateforme.prix_de('module_' || m, v.apres->>'periodicite', d.jour)), 0) from jsonb_array_elements_text(v.apres->'modules') m) else 0 end)::text end) v
          from socle.entreprise e
          cross join lateral (
            select * from plateforme.evenement_abonnement a where a.entreprise = e.id and a.le >= (p_du::timestamp at time zone e.fuseau)
            union
            (select * from plateforme.evenement_abonnement a where a.entreprise = e.id and a.le < (p_du::timestamp at time zone e.fuseau) order by a.le desc, a.id desc limit 1)
            union
            (select * from plateforme.evenement_abonnement a where a.entreprise = e.id and a.le < (p_du::timestamp at time zone e.fuseau) and a.nature = 'paye' order by a.le desc, a.id desc limit 1)
          ) v
          left join plateforme.facture_abonnement f on f.evenement = v.id
          cross join lateral (select case when v.apres->>'debut' ~ '^\d{4}-\d{2}-\d{2}$' then (v.apres->>'debut')::date else (v.le at time zone e.fuseau)::date end jour) d
         where not e.essai) x),
    -- Les cabinets qui paient leurs dossiers : leurs périodes payées, et le jour jusqu'où la suivante peut encore se régler.
    'cabinets', (select coalesce(jsonb_agg(jsonb_build_object('cabinet', f.cabinet, 'nom', o.nom, 'payeLe', (f.payee_le at time zone 'Africa/Tunis')::date, 'debut', f.debut, 'fin', f.fin,
                     'jusquAu', f.fin + coalesce(plateforme.regle_cabinet_du_jour('delai', f.fin + 1), 0)::integer, 'ht', f.montant_ht::text,
                     'rattrapageHt', (select sum(l.ht)::text from ventes.piece p join ventes.ligne l on l.piece = p.id
                                       where p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and l.designation = any(p_rattrapages))) order by f.debut, f.id), '[]'::jsonb)
                   from plateforme.facture_cabinet f join socle.organisation o on o.id = f.cabinet
                  where f.payee_le is not null and f.fin >= p_du - 60 and not exists (select 1 from plateforme.cabinet_test t where t.cabinet = f.cabinet)),
    -- Qui s'en est servi, mois par mois : une vente émise (une facture, un avoir, un ticket) ou un achat enregistré. Un oui ou un non, jamais combien.
    'servent', (select coalesce(jsonb_agg(jsonb_build_object('entreprise', e.id, 'mois', to_char(m.debut, 'YYYY-MM')) order by m.debut, e.id), '[]'::jsonb)
                  from socle.entreprise e
                  cross join generate_series(date_trunc('month', p_du::timestamp), date_trunc('month', p_au::timestamp), interval '1 month') m(debut)
                 where not e.essai
                   and (exists (select 1 from ventes.piece p where p.entreprise = e.id and p.statut = 'emise' and p.emise_le >= (m.debut at time zone e.fuseau)
                                   and p.emise_le < ((m.debut + interval '1 month') at time zone e.fuseau))
                     or exists (select 1 from achats.piece a where a.entreprise = e.id and a.cree_le >= (m.debut at time zone e.fuseau)
                                   and a.cree_le < ((m.debut + interval '1 month') at time zone e.fuseau)))),
    -- Pourquoi on part : la sortie notée avec le client. Une sortie close parce qu'il reste n'est pas un départ.
    'sorties', (select coalesce(jsonb_agg(jsonb_build_object('entreprise', s.entreprise, 'cause', s.cause, 'dit', s.dit, 'le', (s.ouverte_le at time zone 'Africa/Tunis')::date) order by s.ouverte_le, s.id), '[]'::jsonb)
                  from plateforme.sortie s where s.issue is distinct from 'reste'));
end $$;
revoke execute on function plateforme.console_croissance(date, date, text[]) from public;
grant execute on function plateforme.console_croissance(date, date, text[]) to skanfact_app;
