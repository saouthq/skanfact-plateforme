-- 0325 — Un même geste sur plusieurs clients à la fois (1.390.478 ; docs/console.md).
--
-- Relancer, écrire, prolonger, confier : le serveur rejoue pour chacun le geste d'un seul client, avec tous ses contrôles (0110, 0121, 0319). Ici, ce qui
-- n'appartient qu'au lot : sa clé (un double clic, ou une réponse perdue en route, n'envoie pas deux fois), son motif, et ce qu'il est advenu de chacun.
-- La direction seule. La liste des gestes est fermée : suspendre, résilier ou offrir ne se fait jamais en lot.

create table plateforme.lot_console (
  id uuid primary key default gen_random_uuid(),
  qui uuid not null references socle.utilisateur (id), cle uuid not null,
  geste text not null check (geste in ('relancer', 'ecrire', 'prolonger', 'confier')),
  motif text not null check (length(btrim(motif)) between 3 and 500),
  clients int not null check (clients between 1 and 100),
  ouvert_le timestamptz not null, clos_le timestamptz, resultat jsonb,
  unique (qui, cle),
  check ((clos_le is null) = (resultat is null))
);
alter table plateforme.lot_console enable row level security;
alter table plateforme.lot_console force row level security;

-- Ouvrir un lot, ou retrouver celui que cette clé a déjà fait : `resultat` y est, et rien ne se refait. Deux demandes en même temps : la seconde attend la
-- première, puis lit son résultat. Une demande refusée avant d'agir (un champ à corriger) laisse le lot ouvert : la suivante le reprend, avec ses mots à elle.
create function plateforme.console_ouvrir_lot(p_cle uuid, p_geste text, p_motif text, p_clients int, p_maintenant timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_id uuid; v_resultat jsonb;
begin
  perform plateforme.exiger_role_console(array['direction']);
  if p_geste is null or p_geste not in ('relancer', 'ecrire', 'prolonger', 'confier') then perform socle.refus('ce geste ne se fait pas sur plusieurs clients à la fois'); end if;
  if length(btrim(coalesce(p_motif, ''))) < 3 then
    perform socle.refus('un geste de la console demande son motif (trois caractères au moins) : il reste dans le journal');
  end if;
  if p_clients is null or p_clients < 1 or p_clients > 100 then perform socle.refus('un même geste porte sur cent clients au plus à la fois'); end if;
  insert into plateforme.lot_console as l (qui, cle, geste, motif, clients, ouvert_le)
    values (socle.moi(), p_cle, p_geste, left(btrim(p_motif), 500), p_clients, p_maintenant)
    on conflict (qui, cle) do update set geste = excluded.geste, motif = excluded.motif, clients = excluded.clients, ouvert_le = excluded.ouvert_le where l.clos_le is null
    returning l.id into v_id;
  if v_id is not null then return jsonb_build_object('id', v_id, 'resultat', null); end if;
  select l.id, l.resultat into v_id, v_resultat from plateforme.lot_console l where l.qui = socle.moi() and l.cle = p_cle;
  return jsonb_build_object('id', v_id, 'resultat', v_resultat);
end $$;

-- Le clore, avec ce qu'il est advenu de chacun. Le geste de chaque client a déjà sa ligne au journal, sur sa fiche ; celle-ci dit le geste d'ensemble et son
-- motif, avec deux comptes, jamais la liste.
create function plateforme.console_clore_lot(p_lot uuid, p_resultat jsonb, p_maintenant timestamptz) returns void
language plpgsql volatile security definer set search_path = pg_catalog, socle, plateforme as $$
declare v_role text := plateforme.exiger_role_console(array['direction']); v_lot plateforme.lot_console;
begin
  update plateforme.lot_console l set resultat = p_resultat, clos_le = p_maintenant
   where l.id = p_lot and l.qui = socle.moi() and l.clos_le is null and jsonb_typeof(p_resultat) = 'array' returning * into v_lot;
  if v_lot.id is null then perform socle.refus('ce geste est déjà fait'); end if;
  insert into plateforme.geste_console (qui, role, geste, motif, avant, apres)
    values (socle.moi(), v_role, 'lot.' || v_lot.geste, v_lot.motif, null,
            jsonb_build_object('lot', v_lot.id, 'clients', v_lot.clients,
              'faits', (select count(*) from jsonb_array_elements(p_resultat) r where (r ->> 'fait')::boolean)));
end $$;

-- À qui écrire dans chaque entreprise : la propriétaire, sinon le plus ancien membre actif (la règle de « Écrire au contact »). Personne : elle n'y est pas.
create function plateforme.console_destinataires(p_entreprises uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, socle, plateforme as $$
begin
  perform plateforme.exiger_role_console(array['direction', 'support']);
  return (select coalesce(jsonb_object_agg(d.entreprise, jsonb_build_object('id', d.id, 'nom', d.nom)), '{}'::jsonb)
    from (select distinct on (m.entreprise) m.entreprise, u.id, u.nom
            from socle.membre m join socle.utilisateur u on u.id = m.utilisateur join socle.entreprise e on e.id = m.entreprise
           where m.entreprise = any(p_entreprises) and m.actif and not e.essai
           order by m.entreprise, ('proprietaire' = any(m.roles)) desc, m.depuis, u.id) d);
end $$;

revoke execute on function plateforme.console_ouvrir_lot(uuid, text, text, int, timestamptz), plateforme.console_clore_lot(uuid, jsonb, timestamptz),
  plateforme.console_destinataires(uuid[]) from public;
grant execute on function plateforme.console_ouvrir_lot(uuid, text, text, int, timestamptz), plateforme.console_clore_lot(uuid, jsonb, timestamptz),
  plateforme.console_destinataires(uuid[]) to skanfact_app;

-- Au journal, un geste d'ensemble est de la famille « clients » (la 0319, une ligne de plus).
create or replace function plateforme.sorte_du_geste(p_geste text) returns text
language sql immutable set search_path = pg_catalog as $$
  select case
    when p_geste like 'support.acces%' then 'acces'
    when p_geste like 'abonnement.%' or p_geste like 'groupes.%' then 'abonnements'
    when p_geste like 'service.%' or p_geste like 'versions.%' or p_geste like 'console.%' then 'service'
    when p_geste like 'modules.%' then 'reglages'
    when p_geste like 'systeme.%' then 'systeme'
    when p_geste like 'tache.%' then 'equipe'
    when p_geste like 'lot.%' then 'clients'
    else split_part(p_geste, '.', 1) end
$$;
