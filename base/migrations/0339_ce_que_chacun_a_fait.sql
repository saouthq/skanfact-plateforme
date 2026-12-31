-- 0339 — « Ce que chacun a fait » (1.390.518 ; docs/console.md).
--
-- Le journal garde chaque geste ; rien ne disait combien chacun en a fait, ni de quelle sorte : il fallait filtrer, puis compter à la main. Un seul compte répond
-- à deux pages : par personne et par geste, sur une période, avec les filtres de la liste (`console_journal`). Le journal y lit le nombre à côté de chaque filtre ;
-- la page de l'équipe, ce que chacun a répondu, appelé, écrit. Une lecture : rien ne s'écrit de plus. Le support n'y lit que ses propres gestes, comme dans la liste.
-- Ce que SkanFact fait tout seul (une relance partie, un paiement reconnu) se compte à part, pour la direction, sous la sorte « systeme » : les mêmes lignes que la liste.

create function plateforme.console_journal_comptes(p_entreprise uuid, p_depuis timestamptz, p_q text, p_gestes text[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_q text := nullif(lower(btrim(coalesce(p_q, ''))), '');
begin
  -- `qui` vide : l'outil de l'exploitation, sur la machine du serveur ; ou SkanFact tout seul.
  return (select coalesce(jsonb_agg(jsonb_build_object('qui', x.qui, 'geste', x.geste, 'sorte', plateforme.sorte_du_geste(x.geste), 'n', x.n) order by x.n desc, x.geste, x.qui), '[]'::jsonb)
    from (select g.qui, g.geste, count(*) n
            from plateforme.geste_console g
           where (v_role = 'direction' or g.qui = socle.moi()) and (p_entreprise is null or g.entreprise = p_entreprise)
             and (p_depuis is null or g.le >= p_depuis)
             and (p_gestes is null or g.geste = any(p_gestes))
             and (v_q is null or strpos(lower(g.motif), v_q) > 0
                  or exists (select 1 from socle.entreprise e where e.id = g.entreprise and strpos(lower(e.raison_sociale), v_q) > 0)
                  or exists (select 1 from socle.utilisateur u where u.id in (g.qui, g.membre) and strpos(lower(u.nom), v_q) > 0))
           group by g.qui, g.geste
          union all
          -- Quels que soient les gestes demandés : ce nombre-là est celui de la liste qu'on ouvrirait.
          select null, y.geste, count(*)
            from (select r.partie_le le, r.entreprise, 'systeme.relance' geste from plateforme.relance_abonnement r
                  union all
                  select v.le, v.entreprise, 'systeme.paiement' from plateforme.evenement_abonnement v where v.nature = 'paye' and v.par = 'systeme') y
            join socle.entreprise e on e.id = y.entreprise
           where v_role = 'direction' and (p_entreprise is null or y.entreprise = p_entreprise)
             and (p_depuis is null or y.le >= p_depuis) and (v_q is null or strpos(lower(e.raison_sociale), v_q) > 0)
           group by y.geste) x);
end $$;
revoke execute on function plateforme.console_journal_comptes(uuid, timestamptz, text, text[]) from public;
grant execute on function plateforme.console_journal_comptes(uuid, timestamptz, text, text[]) to skanfact_app;
