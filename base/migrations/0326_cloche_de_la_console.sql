-- 0326 — La cloche de la console (1.390.479 ; docs/console.md).
--
-- Un client écrivait, et personne ne le savait tant que la console n'était pas ouverte. Chacun lit maintenant ce qui le concerne : un client qui attend sa
-- réponse, ce qu'on lui a confié, une entreprise qui s'inscrit ou choisit son offre. Rien n'est recopié : chaque fait se lit où il est, et quitte la cloche dès
-- qu'il est réglé. Un e-mail prévient qui n'a pas la console sous les yeux ; il dit combien de choses l'attendent, jamais quel client ni ce qu'il a écrit (la règle
-- des alertes de la messagerie, 09/10/2026 : serveur/console/postier.ts).

-- Ce que chacun a déjà vu en ouvrant sa cloche, et ce qui lui arrive aussi par e-mail.
create table plateforme.avis_reglage (
  qui uuid primary key references socle.utilisateur (id),
  vus_le timestamptz not null,
  courriel_client boolean not null default true, courriel_confie boolean not null default true, courriel_nouveau boolean not null default false
);
alter table plateforme.avis_reglage enable row level security;
alter table plateforme.avis_reglage force row level security;
-- Ce qui est parti par e-mail : chaque fait une fois.
create table plateforme.avis_courriel (qui uuid not null references socle.utilisateur (id), cle text not null, le timestamptz not null, primary key (qui, cle));
alter table plateforme.avis_courriel enable row level security;
alter table plateforme.avis_courriel force row level security;
-- L'équipe d'aujourd'hui : ce qui est arrivé avant n'est pas nouveau, et n'envoie rien.
insert into plateforme.avis_reglage (qui, vus_le) select e.utilisateur, now() from plateforme.equipe e;

-- Ce qui concerne quelqu'un, selon son rôle, depuis quatorze jours. La cloche et l'e-mail lisent cette seule fonction.
--   client   le dernier mot d'une demande est celui du client ; suivie, elle ne prévient que la personne qui la suit. Reportée, elle attend son jour.
--   confie   une demande, ou une ligne d'« Aujourd'hui », que quelqu'un d'autre lui a confiée ; il y a répondu, il l'a reportée, ou elle a changé de main : elle
--            n'en est plus une.
--   inscrit  une entreprise ou un cabinet qui s'inscrit (un dossier ouvert par un cabinet n'en est pas une) ;   offre   une entreprise qui choisit son offre.
--            Rangés avec les organisations de test, ils se taisent.
-- `le` : quand c'est arrivé, pour la cloche ; `depuis` : quand le client a commencé d'attendre, pour l'e-mail. `cle` : un seul e-mail par attente, même s'il réécrit.
create function plateforme.avis_de(p_qui uuid, p_role text, p_maintenant timestamptz)
returns table (cle text, sorte text, le timestamptz, depuis timestamptz, demande uuid, numero int, urgente boolean, client uuid, cabinet boolean, nom text, par text, sujet text, repere text)
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  with d as materialized (
    select d.id, d.numero, d.priorite = 'urgente' urgente, d.suivie_par, d.sujet, coalesce(d.entreprise, d.cabinet) client, d.cabinet is not null cabinet,
           coalesce(e.raison_sociale, o.nom) nom, p.nom personne, d.reportee_au
      from plateforme.demande_support d join socle.utilisateur p on p.id = d.demandeur
      left join socle.entreprise e on e.id = d.entreprise left join socle.organisation o on o.id = d.cabinet
     where d.close_le is null and p_role in ('direction', 'support'))
  select 'client:' || a.id, 'client', m.ecrit_le, a.ecrit_le, d.id, d.numero, d.urgente, d.client, d.cabinet, d.nom, d.personne, d.sujet, null::text
    from d
    cross join lateral (select x.cote, x.note_par, x.ecrit_le from plateforme.message_support x where x.demande = d.id order by x.ecrit_le desc, x.id desc limit 1) m
    cross join lateral (select x.id, x.ecrit_le from plateforme.message_support x where x.demande = d.id and x.cote = 'client'
        and x.ecrit_le > coalesce((select max(y.ecrit_le) from plateforme.message_support y where y.demande = d.id and y.cote = 'equipe'), '-infinity') order by x.ecrit_le, x.id limit 1) a
   where m.cote = 'client' and m.note_par is distinct from p_qui and (d.suivie_par is null or d.suivie_par = p_qui)
     and (d.reportee_au is null or d.reportee_au <= (p_maintenant at time zone 'Africa/Tunis')::date) and m.ecrit_le > p_maintenant - interval '14 days'
  union all
  select 'confie:' || g.id, 'confie', g.le, g.le, d.id, d.numero, d.urgente, d.client, d.cabinet, d.nom, u.nom, d.sujet, null
    from d
    cross join lateral (select x.id, x.le, x.qui from (
        select g.id, g.le, g.qui from plateforme.geste_console g where g.geste like 'support.%' and g.geste = 'support.confiee' and coalesce(g.apres ->> 'demande', g.avant ->> 'demande') = d.id::text
        union all
        select g.id, g.le, g.qui from plateforme.geste_console g where g.geste = 'equipe.releve' and g.le > p_maintenant - interval '14 days' and g.avant -> 'demandes' @> to_jsonb(d.id::text)) x
      order by x.le desc, x.id desc limit 1) g
    join socle.utilisateur u on u.id = g.qui
   where d.suivie_par = p_qui and g.qui <> p_qui and g.le > p_maintenant - interval '14 days' and (d.reportee_au is null or d.reportee_au <= (p_maintenant at time zone 'Africa/Tunis')::date)
     and not exists (select 1 from plateforme.message_support m where m.demande = d.id and m.cote = 'equipe' and m.auteur = p_qui and m.ecrit_le > g.le)
  union all
  select 'tache:' || t.repere || ':' || extract(epoch from t.confiee_le)::bigint, 'confie', t.confiee_le, t.confiee_le, null, null, false, e.id, false, e.raison_sociale, u.nom, null, t.repere
    from plateforme.console_tache t join socle.utilisateur u on u.id = t.confiee_par left join socle.entreprise e on e.id = plateforme.tache_entreprise(t.repere)
   where t.confiee_a = p_qui and t.confiee_par <> p_qui and t.confiee_le > p_maintenant - interval '14 days'
  union all
  select 'inscrit:' || e.id, 'inscrit', e.cree_le, e.cree_le, null, null, false, e.id, false, e.raison_sociale, null, null, null
    from socle.entreprise e where p_role = 'direction' and not e.essai and e.tenue_par is null and e.cree_le > p_maintenant - interval '14 days'
     and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
  union all
  select 'inscrit:' || o.id, 'inscrit', o.cree_le, o.cree_le, null, null, false, o.id, true, o.nom, null, null, null
    from socle.organisation o where p_role = 'direction' and o.type = 'cabinet' and o.cree_le > p_maintenant - interval '14 days'
     and not exists (select 1 from plateforme.cabinet_test t where t.cabinet = o.id)
  union all
  select 'offre:' || c.entreprise || ':' || extract(epoch from c.le)::bigint, 'offre', c.le, c.le, null, null, false, e.id, false, e.raison_sociale, null, null, null
    from (select distinct on (x.entreprise) x.entreprise, x.le from plateforme.offre_choisie x order by x.entreprise, x.le desc) c join socle.entreprise e on e.id = c.entreprise
   where p_role = 'direction' and not e.essai and c.le > p_maintenant - interval '14 days' and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
$$;

-- Ma cloche : ce qui me concerne, le plus récent en tête, ce que j'en ai vu, et ce qui me prévient par e-mail. Sans vérifier son adresse, on ne reçoit rien : on le dit.
create function plateforme.console_avis(p_maintenant timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction', 'support', 'technique']);
begin
  return (select jsonb_build_object('vusLe', coalesce(r.vus_le, q.ajoute_le),
      'reglage', jsonb_build_object('client', coalesce(r.courriel_client, true), 'confie', coalesce(r.courriel_confie, true), 'nouveau', coalesce(r.courriel_nouveau, false),
        'adresse', u.email, 'verifiee', u.adresse_verifiee_le is not null),
      'avis', (select coalesce(jsonb_agg(jsonb_build_object('cle', a.cle, 'sorte', a.sorte, 'le', a.le, 'demande', a.demande, 'numero', a.numero, 'urgente', a.urgente, 'client', a.client,
                  'cabinet', a.cabinet, 'nom', a.nom, 'par', a.par, 'sujet', a.sujet, 'repere', a.repere) order by a.le desc, a.cle), '[]'::jsonb)
                 from (select * from plateforme.avis_de(socle.moi(), v_role, p_maintenant) x order by x.le desc, x.cle limit 60) a))
    from plateforme.equipe q join socle.utilisateur u on u.id = q.utilisateur left join plateforme.avis_reglage r on r.qui = q.utilisateur where q.utilisateur = socle.moi());
end $$;

-- J'ai ouvert ma cloche : tout ce qu'elle montrait est vu. L'instant est celui du plus récent des avis montrés : ce qui arrive entre-temps reste nouveau. Jamais
-- plus d'une minute devant nous (l'horloge de la base et celle du serveur) : un instant à venir éteindrait ce qui n'est pas encore arrivé.
create function plateforme.console_avis_vus(p_jusqua timestamptz, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support', 'technique']);
  if p_jusqua is null then return; end if;
  insert into plateforme.avis_reglage as r (qui, vus_le) values (socle.moi(), least(p_jusqua, p_maintenant + interval '1 minute'))
    on conflict (qui) do update set vus_le = greatest(r.vus_le, excluded.vus_le);
end $$;

-- Ce qui me prévient par e-mail : un réglage à moi, comme mon thème ; aucun client n'est concerné, le journal n'en garde rien.
create function plateforme.console_regler_avis(p_sorte text, p_courriel boolean, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support', 'technique']);
  if p_sorte is null or p_sorte not in ('client', 'confie', 'nouveau') or p_courriel is null then perform socle.refus('ce réglage n''existe pas'); end if;
  insert into plateforme.avis_reglage (qui, vus_le) select q.utilisateur, q.ajoute_le from plateforme.equipe q where q.utilisateur = socle.moi() on conflict (qui) do nothing;
  update plateforme.avis_reglage set courriel_client = case when p_sorte = 'client' then p_courriel else courriel_client end,
    courriel_confie = case when p_sorte = 'confie' then p_courriel else courriel_confie end, courriel_nouveau = case when p_sorte = 'nouveau' then p_courriel else courriel_nouveau end
   where qui = socle.moi();
end $$;

-- Qui prévenir maintenant, et de quoi : des sortes et des clés, que le postier compte. Lui seul la lit, hors de toute session : ni un nom de client, ni un numéro, ni
-- un mot de la demande n'en sortent. Déjà vu dans la cloche, déjà parti, ou réglé depuis : rien.
create function plateforme.avis_a_envoyer(p_maintenant timestamptz, p_delai interval) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select coalesce(jsonb_agg(jsonb_build_object('qui', x.qui, 'email', x.email, 'langue', x.langue, 'avis', x.avis) order by x.qui), '[]'::jsonb)
    from (select q.utilisateur qui, u.email, u.langue, jsonb_agg(jsonb_build_object('cle', a.cle, 'sorte', a.sorte, 'demande', a.demande) order by a.cle) avis
            from plateforme.equipe q join socle.utilisateur u on u.id = q.utilisateur and u.adresse_verifiee_le is not null
            left join plateforme.avis_reglage r on r.qui = q.utilisateur
            cross join lateral plateforme.avis_de(q.utilisateur, q.role, p_maintenant) a
           where socle.moi() is null and q.actif and a.depuis <= p_maintenant - p_delai and a.le > coalesce(r.vus_le, q.ajoute_le)
             and case a.sorte when 'client' then coalesce(r.courriel_client, true) when 'confie' then coalesce(r.courriel_confie, true) else coalesce(r.courriel_nouveau, false) end
             and not exists (select 1 from plateforme.avis_courriel c where c.qui = q.utilisateur and c.cle = a.cle)
           group by q.utilisateur, u.email, u.langue) x
$$;
create function plateforme.avis_envoyes(p_qui uuid, p_cles text[], p_maintenant timestamptz) returns void
language sql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
  insert into plateforme.avis_courriel (qui, cle, le) select p_qui, c, p_maintenant from unnest(p_cles) c where socle.moi() is null on conflict do nothing
$$;

revoke execute on function plateforme.avis_de(uuid, text, timestamptz), plateforme.console_avis(timestamptz), plateforme.console_avis_vus(timestamptz, timestamptz),
  plateforme.console_regler_avis(text, boolean, timestamptz), plateforme.avis_a_envoyer(timestamptz, interval), plateforme.avis_envoyes(uuid, text[], timestamptz) from public;
grant execute on function plateforme.console_avis(timestamptz), plateforme.console_avis_vus(timestamptz, timestamptz), plateforme.console_regler_avis(text, boolean, timestamptz),
  plateforme.avis_a_envoyer(timestamptz, interval), plateforme.avis_envoyes(uuid, text[], timestamptz) to skanfact_app;
