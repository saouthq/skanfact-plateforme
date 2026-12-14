-- Les organisations de test, la suite (1.390.247, 14/12/2026). Le premier rangement de la console de production (0225)
-- a sorti 28 essais des listes, et en a laissé deux sortes :
--   - les ESSAIS QUI ONT ÉMIS une facture (« test vide », « Boulangerie d'essai (fictive) »…) : la règle les refusait,
--     parce qu'une entreprise qui a émis n'est plus un essai et que la sortir des listes cacherait un vrai client. Ici,
--     c'est la direction qui sait que la pièce émise était un essai : elle le CONFIRME (`p_meme_emise`), le journal garde
--     combien de pièces et de règlements elle avait. Jamais une entreprise qui a reçu une facture d'abonnement de
--     SkanFact : celle-là a payé, ou doit payer.
--   - les CABINETS de test (« Cabinet du Lac (essai) », « Testcabinet18 »…) : le geste ne connaissait que les
--     entreprises. Un cabinet se range de la même façon, tant qu'aucun de ses dossiers (tenu, ou client sous mandat
--     proposé ou actif) n'est une entreprise restée dans les listes : ranger un cabinet ne cache jamais un vrai client.
-- Toujours un classement, jamais un effacement : rien ne s'écrit dans les dossiers, tout se remet d'un geste.

create table plateforme.cabinet_test (
  cabinet uuid primary key references socle.organisation(id) on delete cascade,
  motif text not null check (length(btrim(motif)) between 3 and 500),
  le timestamptz not null,
  par uuid not null references socle.utilisateur(id)
);
alter table plateforme.cabinet_test enable row level security;
alter table plateforme.cabinet_test force row level security;

drop function plateforme.console_classer_test(uuid, text, timestamptz);
create function plateforme.console_classer_test(p_entreprise uuid, p_motif text, p_maintenant timestamptz, p_meme_emise boolean default false) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_nom text;
  v_pieces integer;
  v_reglements integer;
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  perform plateforme.motif_sans_secret(p_motif);
  select raison_sociale into v_nom from socle.entreprise where id = p_entreprise for update;
  if not found then perform socle.refus('cette entreprise n''existe pas'); end if;
  if exists (select 1 from plateforme.facture_abonnement f where f.editeur = p_entreprise) then
    perform socle.refus('l''entreprise de SkanFact n''est pas une organisation de test');
  end if;
  if exists (select 1 from plateforme.facture_abonnement f where f.entreprise = p_entreprise) then
    perform socle.refus('cette entreprise a reçu une facture d''abonnement de SkanFact : c''est un client, elle reste dans la liste');
  end if;
  select count(*) into v_pieces from ventes.piece p where p.entreprise = p_entreprise and p.statut = 'emise';
  select count(*) into v_reglements from ventes.reglement r where r.entreprise = p_entreprise;
  if (v_pieces > 0 or v_reglements > 0) and not coalesce(p_meme_emise, false) then
    perform socle.refus('cette entreprise a émis une pièce ou reçu un règlement : confirme que c''étaient des essais pour la ranger');
  end if;
  if exists (select 1 from plateforme.organisation_test where entreprise = p_entreprise) then
    perform socle.refus('cette organisation est déjà rangée avec les organisations de test');
  end if;
  insert into plateforme.organisation_test (entreprise, motif, le, par) values (p_entreprise, btrim(p_motif), p_maintenant, socle.moi());
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.test_classee', p_entreprise, btrim(p_motif), null,
            jsonb_build_object('nom', v_nom) || case when v_pieces > 0 or v_reglements > 0
              then jsonb_build_object('piecesEmises', v_pieces, 'reglements', v_reglements) else '{}'::jsonb end);
end $$;

create function plateforme.console_classer_cabinet_test(p_cabinet uuid, p_motif text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_nom text;
  v_reste text;
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  perform plateforme.motif_sans_secret(p_motif);
  select nom into v_nom from socle.organisation where id = p_cabinet and type = 'cabinet' for update;
  if not found then perform socle.refus('ce cabinet n''existe pas'); end if;
  -- Ses dossiers, comme la console les compte (0084) : tenus, ou clients sous un mandat proposé ou actif.
  select e.raison_sociale into v_reste
    from socle.entreprise e
   where not e.essai
     and (e.tenue_par = p_cabinet
          or exists (select 1 from socle.mandat d where d.cabinet = p_cabinet and d.entreprise = e.id and d.statut in ('propose', 'actif')))
     and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
   order by e.raison_sociale, e.id limit 1;
  if v_reste is not null then
    perform socle.refus(format('ce cabinet suit « %s », qui est encore dans la liste : range d''abord ce dossier avec les tests, ou garde le cabinet', v_reste));
  end if;
  if exists (select 1 from plateforme.cabinet_test where cabinet = p_cabinet) then
    perform socle.refus('ce cabinet est déjà rangé avec les organisations de test');
  end if;
  insert into plateforme.cabinet_test (cabinet, motif, le, par) values (p_cabinet, btrim(p_motif), p_maintenant, socle.moi());
  insert into plateforme.geste_console (qui, role, geste, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.test_classee', p_cabinet, btrim(p_motif), null, jsonb_build_object('nom', v_nom));
end $$;

create function plateforme.console_declasser_cabinet_test(p_cabinet uuid, p_motif text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction']);
  v_nom text;
begin
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  perform plateforme.motif_sans_secret(p_motif);
  select o.nom into v_nom from socle.organisation o where o.id = p_cabinet;
  delete from plateforme.cabinet_test where cabinet = p_cabinet;
  if not found then perform socle.refus('ce cabinet n''est pas rangé avec les organisations de test'); end if;
  insert into plateforme.geste_console (qui, role, geste, cabinet, motif, avant, apres)
    values (socle.moi(), v_role, 'clients.test_remise', p_cabinet, btrim(p_motif), null, jsonb_build_object('nom', v_nom));
end $$;

-- La liste à part : les entreprises puis les cabinets, chacun avec sa sorte (pour le geste qui le remet).
create or replace function plateforme.console_organisations_test() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support']);
begin
  return coalesce((select jsonb_agg(x.o order by x.cabinet, x.nom, x.id) from (
      select false as cabinet, e.raison_sociale as nom, t.entreprise as id,
             jsonb_build_object('id', t.entreprise, 'sorte', 'entreprise', 'nom', e.raison_sociale, 'motif', t.motif, 'le', t.le,
               'par', (select u.nom from socle.utilisateur u where u.id = t.par)) as o
        from plateforme.organisation_test t join socle.entreprise e on e.id = t.entreprise
      union all
      select true, o.nom, t.cabinet,
             jsonb_build_object('id', t.cabinet, 'sorte', 'cabinet', 'nom', o.nom, 'motif', t.motif, 'le', t.le,
               'par', (select u.nom from socle.utilisateur u where u.id = t.par))
        from plateforme.cabinet_test t join socle.organisation o on o.id = t.cabinet) x), '[]'::jsonb);
end $$;

revoke execute on function plateforme.console_classer_test(uuid, text, timestamptz, boolean),
  plateforme.console_classer_cabinet_test(uuid, text, timestamptz), plateforme.console_declasser_cabinet_test(uuid, text, timestamptz) from public;
grant execute on function plateforme.console_classer_test(uuid, text, timestamptz, boolean),
  plateforme.console_classer_cabinet_test(uuid, text, timestamptz), plateforme.console_declasser_cabinet_test(uuid, text, timestamptz) to skanfact_app;
