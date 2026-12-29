-- 0324 — « À encaisser » (1.390.477 ; le dessin du 25/12/2026 ; docs/console.md).
--
-- L'argent se lisait sur trois pages, et aucune ne répondait à « qui me doit, quelqu'un l'a-t-il déjà appelé, et quand passe-t-il en lecture seule ? ».
--   - le dernier mot de l'équipe à chaque client : un appel noté, ou un message écrit depuis la console (sa réponse revient au Support) ; et qui appeler ;
--   - ce qui est entré et ce que ça a coûté, plusieurs mois d'une seule lecture : les mêmes lignes que console_paiements lit mois par mois
--     (tests/console/encaisser.test.ts compare les deux) ;
--   - « Exporter pour le comptable » : la direction seule, avec son motif ; le hors taxes, la TVA et le timbre de nos pièces, que la console ne montre nulle part
--     ailleurs ; le journal garde la période et le nombre de lignes, jamais les lignes.

create function plateforme.console_derniers_contacts(p_entreprises uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_object_agg(e.id, jsonb_build_object('contact', c.v, 'personne', p.nom, 'telephone', p.telephone)), '{}'::jsonb)
    from (select distinct x id from unnest(p_entreprises) x) e
    left join lateral (
      select jsonb_build_object('le', x.le, 'sorte', x.sorte, 'resultat', x.resultat, 'qui', u.nom) v
        from (select n.le, 'appel' sorte, n.resultat, n.qui from plateforme.note_appel n where n.entreprise = e.id
              union all
              -- Un message que l'équipe a commencé : une réponse à une demande du client parle d'autre chose.
              select m.ecrit_le, 'message', null, m.auteur from plateforme.demande_support d join plateforme.message_support m on m.demande = d.id
               where d.entreprise = e.id and d.canal = 'skanfact' and m.cote = 'equipe') x
        join socle.utilisateur u on u.id = x.qui
       order by x.le desc limit 1) c on true
    -- Son numéro, vérifié seulement (la règle de la fiche, 0110).
    left join lateral (
      select u.nom, case when u.telephone_verifie_le is not null then u.telephone end telephone
        from socle.membre m join socle.utilisateur u on u.id = m.utilisateur
       where m.entreprise = e.id and m.actif and 'proprietaire' = any(m.roles) order by m.depuis limit 1) p on true);
end $$;
revoke execute on function plateforme.console_derniers_contacts(uuid[]) from public;
grant execute on function plateforme.console_derniers_contacts(uuid[]) to skanfact_app;

create function plateforme.console_encaisses_des_mois(p_du date, p_au date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_editeur uuid := (select d.entreprise from plateforme.editeur d);
begin
  if p_du is null or p_au is null or p_au < p_du or p_au > p_du + 400 then perform socle.refus('cette période ne se lit pas'); end if;
  return jsonb_build_object(
    'recus', (select coalesce(jsonb_agg(jsonb_build_object('date', r.date_reglement, 'montant', r.montant::text, 'devise', p.devise, 'decimales', dv.decimales)), '[]'::jsonb)
                from plateforme.nos_factures_d_abonnement() f
                join ventes.piece p on p.entreprise = f.editeur and p.ref_v10 = f.piece_v10 and p.type = 'facture' and p.statut = 'emise'
                join ventes.reglement r on r.entreprise = p.entreprise and r.piece = p.id
                left join socle.devise dv on dv.code = p.devise
               where f.editeur = v_editeur and r.date_reglement between p_du and p_au),
    'horsPlateforme', (select coalesce(jsonb_agg(jsonb_build_object('date', v.apres->>'le', 'montant', v.apres->>'montant')), '[]'::jsonb)
                         from plateforme.evenement_abonnement v
                        where v.nature = 'paye' and v.par = 'exploitation' and v.apres->>'le' ~ '^\d{4}-\d{2}-\d{2}$' and v.apres->>'montant' ~ '^[0-9]+$'
                          and (v.apres->>'le')::date between p_du and p_au and v.apres->>'editeur' = v_editeur::text),
    'couts', (select coalesce(jsonb_agg(jsonb_build_object('mois', to_char(c.mois, 'YYYY-MM'), 'montant', c.montant::text)), '[]'::jsonb)
                from plateforme.cout_du_mois c where c.retire_le is null and c.mois between p_du and p_au));
end $$;
revoke execute on function plateforme.console_encaisses_des_mois(date, date) from public;
grant execute on function plateforme.console_encaisses_des_mois(date, date) to skanfact_app;

-- Ce qu'un livre des ventes demande de chaque pièce émise : hors taxes, TVA, timbre, retenue. Par référence, comme console_nos_factures.
create function plateforme.console_montants_de_nos_factures(p_du date, p_au date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, ventes, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_editeur uuid := (select d.entreprise from plateforme.editeur d);
begin
  if p_du is null or p_au is null or p_au < p_du or p_au > p_du + 400 then perform socle.refus('cette période ne se lit pas'); end if;
  return (select coalesce(jsonb_object_agg(p.ref_v10, jsonb_build_object('ht', p.net_ht::text, 'tva', p.total_tva::text, 'timbre', coalesce(p.timbre, 0)::text, 'retenue', coalesce(p.retenue, 0)::text)), '{}'::jsonb)
            from ventes.piece p left join ventes.piece fp on p.type = 'avoir' and fp.id = p.corrige
            join plateforme.nos_factures_d_abonnement() f on f.editeur = p.entreprise and f.piece_v10 = case when p.type = 'facture' then p.ref_v10 else fp.ref_v10 end
           where p.entreprise = v_editeur and p.statut = 'emise' and p.type in ('facture', 'avoir') and p.date_piece between p_du and p_au);
end $$;
revoke execute on function plateforme.console_montants_de_nos_factures(date, date) from public;
grant execute on function plateforme.console_montants_de_nos_factures(date, date) to skanfact_app;

create function plateforme.console_noter_export_argent(p_du date, p_au date, p_lignes jsonb, p_motif text) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  insert into plateforme.geste_console (qui, role, geste, motif, avant, apres)
    values (socle.moi(), v_role, 'paiements.exporte', left(btrim(p_motif), 500), null,
            jsonb_build_object('du', to_char(p_du, 'YYYY-MM'), 'au', to_char(p_au, 'YYYY-MM'), 'lignes', p_lignes));
end $$;
revoke execute on function plateforme.console_noter_export_argent(date, date, jsonb, text) from public;
grant execute on function plateforme.console_noter_export_argent(date, date, jsonb, text) to skanfact_app;
