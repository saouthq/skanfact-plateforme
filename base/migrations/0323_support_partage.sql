-- 0323 — Le support, une boîte partagée (1.390.476).
--
-- Cinq choses manquaient à qui répond aux clients :
--   - « je le rappelle lundi » : une demande se reporte à un jour. Elle quitte la file, y revient ce jour-là, et plus tôt si le client réécrit ;
--   - « il m'a écrit la semaine dernière » : on la cherche par son numéro, son client, sa personne, ou un mot de la conversation, close comprise ;
--   - ce que l'équipe a fait sur elle (qui la suit, reportée, close, et pourquoi) se lit dans la conversation, plus seulement au journal de la direction ;
--   - quand quelqu'un quitte l'équipe, ses demandes changent de main au lieu de rester à son nom ;
--   - ce que ce client nous a demandé avant, le mot que l'équipe a épinglé chez lui, et le téléphone de sa propriétaire, à côté de ce qu'on lui répond.

-- Le report : le jour où elle revient, qui l'a reportée, et pourquoi.
alter table plateforme.demande_support
  add column reportee_au date, add column reportee_le timestamptz, add column reportee_par uuid references socle.utilisateur (id), add column reportee_motif text,
  add constraint demande_report check ((reportee_au is null) = (reportee_le is null) and (reportee_au is null) = (reportee_par is null) and (reportee_au is null) = (reportee_motif is null));

-- Un mot du client la fait revenir aussitôt ; le nôtre répond : dans les deux cas, le report a fini de servir. Close, elle n'attend plus aucun jour.
create function plateforme.report_fini_au_message() returns trigger
language plpgsql security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  update plateforme.demande_support set reportee_au = null, reportee_le = null, reportee_par = null, reportee_motif = null where id = new.demande and reportee_au is not null;
  return null;
end $$;
create trigger message_support_fin_du_report after insert on plateforme.message_support for each row execute function plateforme.report_fini_au_message();
create function plateforme.report_fini_a_la_cloture() returns trigger
language plpgsql as $$
begin
  new.reportee_au := null; new.reportee_le := null; new.reportee_par := null; new.reportee_motif := null;
  return new;
end $$;
create trigger demande_support_fin_du_report before update of close_le on plateforme.demande_support for each row when (new.close_le is not null and new.reportee_au is not null)
  execute function plateforme.report_fini_a_la_cloture();

-- Reporter une demande (demain au plus tôt, dans trente jours au plus), ou la reprendre tout de suite (`p_au` absent).
create function plateforme.console_reporter_demande(p_demande uuid, p_au date, p_motif text, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_jour date := (p_maintenant at time zone 'Africa/Tunis')::date; v_motif text := btrim(coalesce(p_motif, '')); v plateforme.demande_support;
begin
  if length(v_motif) < 3 then perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal'); end if;
  if p_au is not null and (p_au <= v_jour or p_au > v_jour + 30) then perform socle.refus('une demande se reporte à demain au plus tôt, et dans trente jours au plus'); end if;
  select * into v from plateforme.demande_support where id = p_demande for update;
  if not found then perform socle.refus('cette demande n''existe pas'); end if;
  if v.close_le is not null then perform socle.refus('cette demande est close : rouvre-la d''abord'); end if;
  if p_au is null and v.reportee_au is null then perform socle.refus('cette demande n''était pas reportée'); end if;
  -- Un client qui attend notre réponse ne se fait pas oublier : urgente, on lui répond d'abord ; sinon, à demain au plus.
  if p_au is not null and (select m.cote from plateforme.message_support m where m.demande = v.id order by m.ecrit_le desc, m.id desc limit 1) = 'client' then
    if v.priorite = 'urgente' then perform socle.refus('une demande urgente attend ta réponse : écris-lui un mot avant de la reporter'); end if;
    if p_au > v_jour + 1 then perform socle.refus('ce client attend ta réponse : écris-lui un mot, ou reporte sa demande à demain au plus'); end if;
  end if;
  update plateforme.demande_support
     set reportee_au = p_au, reportee_le = case when p_au is not null then p_maintenant end, reportee_par = case when p_au is not null then socle.moi() end,
         reportee_motif = case when p_au is not null then left(v_motif, 500) end
   where id = p_demande;
  insert into plateforme.geste_console (qui, role, geste, entreprise, motif, avant, apres)
    values (socle.moi(), v_role, case when p_au is null then 'support.reprise' else 'support.reportee' end, v.entreprise, v_motif,
            jsonb_build_object('demande', v.id, 'numero', v.numero, 'au', v.reportee_au), jsonb_build_object('demande', v.id, 'numero', v.numero, 'au', p_au));
end $$;

-- La ligne d'une demande : comme en 0206, avec son report.
create or replace function plateforme.support_ligne(d plateforme.demande_support) returns jsonb
language sql stable security definer set search_path = pg_catalog, socle, plateforme as $$
  select jsonb_build_object('id', d.id, 'numero', d.numero, 'sujet', d.sujet, 'canal', d.canal, 'ouverteLe', d.ouverte_le,
    'entreprise', jsonb_build_object('id', coalesce(e.id, o.id), 'nom', coalesce(e.raison_sociale, o.nom), 'essai', coalesce(e.essai, false),
      'cabinet', d.cabinet is not null),
    'demandeur', jsonb_build_object('id', p.id, 'nom', p.nom),
    'noteePar', (select u.nom from socle.utilisateur u where u.id = d.notee_par),
    'suiviePar', (select u.nom from socle.utilisateur u where u.id = d.suivie_par), 'suivieParId', d.suivie_par, 'priorite', d.priorite,
    'technique', case when d.technique_le is null then null else jsonb_build_object('le', d.technique_le, 'motif', d.technique_motif) end,
    'report', case when d.reportee_au is null then null else jsonb_build_object('au', d.reportee_au, 'le', d.reportee_le, 'motif', d.reportee_motif,
      'par', (select u.nom from socle.utilisateur u where u.id = d.reportee_par)) end,
    'dernierClientLe', (select max(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'client'),
    -- 0124 (l'audit C08) : le premier mot du client resté sans réponse — après notre dernier mot, et (s'il a réécrit pendant
    -- l'attente de la technique) après le début de cette attente. Une relance du client ne remet rien à zéro.
    'attendClientLe', (select min(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'client'
        and m.ecrit_le > coalesce((select max(e.ecrit_le) from plateforme.message_support e where e.demande = d.id and e.cote = 'equipe'), '-infinity')),
    'attendClientApresTechniqueLe', (select min(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'client'
        and m.ecrit_le > greatest(coalesce((select max(e.ecrit_le) from plateforme.message_support e where e.demande = d.id and e.cote = 'equipe'), '-infinity'),
                                  coalesce(d.technique_le, '-infinity'))),
    'dernierEquipeLe', (select max(m.ecrit_le) from plateforme.message_support m where m.demande = d.id and m.cote = 'equipe'),
    'dernierCote', (select m.cote from plateforme.message_support m where m.demande = d.id order by m.ecrit_le desc, m.id desc limit 1),
    'messages', (select count(*) from plateforme.message_support m where m.demande = d.id),
    -- 0126 : l'incident auquel elle est liée, et la version qui la corrige.
    'incident', (select jsonb_build_object('id', i.id, 'ref', plateforme.ref_incident(i.id), 'titre', i.titre, 'gravite', i.gravite, 'closLe', i.clos_le)
                   from plateforme.service_incident i where i.id = d.incident),
    'correction', case when d.correction is null then null else jsonb_build_object('version', d.correction, 'le', d.correction_le) end,
    'close', case when d.close_le is null then null else jsonb_build_object('le', d.close_le, 'cote', d.close_cote,
               'par', (select u.nom from socle.utilisateur u where u.id = d.close_par), 'motif', d.close_motif) end)
    from socle.utilisateur p left join socle.entreprise e on e.id = d.entreprise left join socle.organisation o on o.id = d.cabinet
   where p.id = d.demandeur
$$;

-- Chercher dans les demandes : son numéro, ou des mots, tous présents, dans son objet, le nom du client ou de la personne, et la conversation. Ouvertes
-- d'abord, puis closes, la plus récente en tête ; cinquante au plus, avec le compte de toutes. `extrait` : ce qui s'est dit autour de ces mots, dans le message
-- qui en a le plus.
create function plateforme.console_chercher_demandes(p_texte text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare
  v_role text := plateforme.exiger_role_console(array['direction', 'support']);
  v_brut text := btrim(coalesce(p_texte, ''));
  v_mots text[] := array(select m from regexp_split_to_table(btrim(messagerie.plier(v_brut)), '\s+') m where m <> '');
  v_numero int := case when v_brut ~* '^s?\s*-?\s*0*\d{1,7}$' then regexp_replace(v_brut, '\D', '', 'g')::int end;
begin
  if length(v_brut) < 2 and v_numero is null then return jsonb_build_object('n', 0, 'lignes', '[]'::jsonb); end if;
  return (with trouvees as materialized (
      select d.id, d.close_le, d.ouverte_le from plateforme.demande_support d join socle.utilisateur p on p.id = d.demandeur
        left join socle.entreprise e on e.id = d.entreprise left join socle.organisation o on o.id = d.cabinet
        -- Plié une fois par demande, quel que soit le nombre de mots tapés.
        cross join lateral (select messagerie.plier(concat_ws(' ', d.sujet, p.nom, e.raison_sociale, o.nom,
            (select string_agg(m.texte, ' ') from plateforme.message_support m where m.demande = d.id))) texte offset 0) z
       where d.numero = v_numero or (cardinality(v_mots) > 0 and (select bool_and(position(q in z.texte) > 0) from unnest(v_mots) q)))
    select jsonb_build_object('n', (select count(*) from trouvees), 'lignes', (select coalesce(jsonb_agg(plateforme.support_ligne(d) || jsonb_build_object('extrait',
          (select substring(m.texte from greatest(1, c.ici - 60) for 170) from plateforme.message_support m
             cross join lateral (select count(*) n, min(position(q in messagerie.plier(m.texte))) ici from unnest(v_mots) q where position(q in messagerie.plier(m.texte)) > 0) c
            where m.demande = d.id and c.n > 0 order by c.n desc, m.ecrit_le, m.id limit 1)) order by x.rang), '[]'::jsonb)
        from (select t.id, row_number() over (order by (t.close_le is not null), coalesce(t.close_le, t.ouverte_le) desc, t.id) rang from trouvees t) x
        join plateforme.demande_support d on d.id = x.id where x.rang <= 50)));
end $$;

-- Ce que l'équipe a fait sur une demande, dans l'ordre : qui la suit, sa priorité, ce qu'elle attend, reportée, close, rouverte, et pourquoi. Chacun de ceux
-- qui répondent le lit : c'est le travail en cours, pas la surveillance de quelqu'un.
create index geste_console_support on plateforme.geste_console (coalesce(apres ->> 'demande', avant ->> 'demande')) where geste like 'support.%';
create function plateforme.console_faits_demande(p_demande uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'le', f.le, 'geste', f.geste, 'qui', u.nom, 'motif', f.motif, 'apres', f.apres) order by f.le, f.id), '[]'::jsonb)
    from (select g.id, g.le, g.geste, g.qui, g.motif, g.apres from plateforme.geste_console g
           where g.geste like 'support.%' and coalesce(g.apres ->> 'demande', g.avant ->> 'demande') = p_demande::text
             and g.geste in ('support.confiee', 'support.priorite', 'support.technique', 'support.technique_levee', 'support.reportee', 'support.reprise', 'support.incident',
                             'support.correction', 'support.clore', 'support.rouvrir')
          -- Son changement de main au départ de quelqu'un : qui la suivait et qui la reprend. Pourquoi cette personne part, c'est l'affaire de la direction.
          union all
          select g.id, g.le, 'support.releve', g.qui, '', jsonb_build_object('suiviePar', g.apres ->> 'a', 'de', d.nom)
            from plateforme.geste_console g left join socle.utilisateur d on d.id = g.membre
           where g.geste = 'equipe.releve' and g.avant -> 'demandes' @> to_jsonb(p_demande::text)) f join socle.utilisateur u on u.id = f.qui);
end $$;

-- Quelqu'un quitte l'équipe, ou passe à la technique, qui ne lit pas les demandes des clients : ses demandes ouvertes vont à qui la direction choisit, ou
-- redeviennent à prendre (`p_a` absent) ; les lignes de l'accueil qu'on lui avait confiées reviennent à tous. Une seule ligne au journal, avec leurs numéros.
-- Rend combien de demandes ont changé de main.
create index geste_console_releve on plateforme.geste_console (le) where geste = 'equipe.releve';
create function plateforme.console_passer_la_main(p_de uuid, p_a uuid, p_motif text) returns int
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction']); v_ids jsonb; v_numeros jsonb; v_n int;
begin
  perform plateforme.verrou_equipe();
  if length(btrim(coalesce(p_motif, ''))) < 3 then perform socle.refus('un geste sur l''équipe demande son motif (trois caractères au moins)'); end if;
  if p_a is not null and (p_a = p_de or not exists (select 1 from plateforme.equipe e where e.utilisateur = p_a and e.actif and e.role in ('direction', 'support'))) then
    perform socle.refus('une demande se confie à un membre de l''équipe qui répond au support : la direction ou le support');
  end if;
  update plateforme.console_tache set confiee_a = null, confiee_par = null, confiee_le = null where confiee_a = p_de;
  with d as (update plateforme.demande_support set suivie_par = p_a where suivie_par = p_de and close_le is null returning id, numero)
    select count(*), jsonb_agg(d.id order by d.numero), jsonb_agg(d.numero order by d.numero) into v_n, v_ids, v_numeros from d;
  if v_n > 0 then
    insert into plateforme.geste_console (qui, role, geste, membre, motif, avant, apres)
      values (socle.moi(), v_role, 'equipe.releve', p_de, btrim(p_motif), jsonb_build_object('demandes', v_ids, 'numeros', v_numeros),
              jsonb_build_object('a', (select u.nom from socle.utilisateur u where u.id = p_a)));
  end if;
  return v_n;
end $$;
-- Combien de demandes ouvertes chacun suit : la direction le lit avant de retirer quelqu'un.
create function plateforme.console_qui_suit() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction']);
  return (select coalesce(jsonb_object_agg(x.suivie_par, x.n), '{}'::jsonb)
    from (select d.suivie_par, count(*) n from plateforme.demande_support d where d.close_le is null and d.suivie_par is not null group by d.suivie_par) x);
end $$;

-- À côté de la réponse : ce que le même client nous a demandé avant (les trois dernières, et combien en tout), le mot épinglé sur sa fiche, et le téléphone de
-- la personne qui écrit, si elle est propriétaire (la fiche le montre déjà ; celui d'un autre membre, jamais). `luLe` : quand elle a ouvert la conversation
-- pour la dernière fois ; notre mot d'avant cet instant est lu.
create function plateforme.console_cote_demande(p_demande uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
declare v plateforme.demande_support;
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  select * into v from plateforme.demande_support where id = p_demande;
  if not found then return null; end if;
  return jsonb_build_object('luLe', v.lu_le,
    'avant', (select jsonb_build_object('n', count(*), 'lignes', coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'sujet', x.sujet, 'ouverteLe', x.ouverte_le, 'closeLe', x.close_le)
                        order by x.rang) filter (where x.rang <= 3), '[]'::jsonb))
      from (select d.id, d.numero, d.sujet, d.ouverte_le, d.close_le, row_number() over (order by d.ouverte_le desc, d.id desc) rang from plateforme.demande_support d
             where d.id <> v.id and (d.entreprise = v.entreprise or d.cabinet = v.cabinet)) x),
    'epingle', (select jsonb_build_object('texte', n.texte, 'par', u.nom, 'le', n.le) from plateforme.note_epinglee n join socle.utilisateur u on u.id = n.par where n.entreprise = v.entreprise),
    'telephone', (select u.telephone from socle.utilisateur u join socle.membre m on m.utilisateur = u.id
      where u.id = v.demandeur and u.telephone_verifie_le is not null and m.actif and 'proprietaire' = any(m.roles) and (m.entreprise = v.entreprise or m.organisation = v.cabinet) limit 1));
end $$;

revoke execute on function plateforme.console_reporter_demande(uuid, date, text, timestamptz), plateforme.console_chercher_demandes(text), plateforme.console_faits_demande(uuid),
  plateforme.console_cote_demande(uuid), plateforme.console_passer_la_main(uuid, uuid, text), plateforme.console_qui_suit(), plateforme.report_fini_au_message(),
  plateforme.report_fini_a_la_cloture() from public;
grant execute on function plateforme.console_reporter_demande(uuid, date, text, timestamptz), plateforme.console_chercher_demandes(text), plateforme.console_faits_demande(uuid),
  plateforme.console_cote_demande(uuid), plateforme.console_passer_la_main(uuid, uuid, text), plateforme.console_qui_suit() to skanfact_app;
