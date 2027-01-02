// Ce qu'une personne a le droit de voir se calcule une fois, et garde son plan (migration 0343 ; docs/mise-en-ligne.md B12). Chaque requête de l'application passe par
// ces fonctions : elles vont plus vite, et ne doivent RIEN changer à ce que chacun voit.
//   - le nouveau calcul dit la même chose que l'ancien (son texte est gardé dans tests/donnees/droits-avant-0343.sql), sur des personnes, des groupes, des cabinets, des
//     mandats, des clés et des interventions tirés au hasard : membre d'une entreprise ET de son cabinet, mandat proposé, fini ou à venir, rôle de paie sans paie au mandat… ;
//   - un cabinet de cent clients ne recompte plus ses rôles client par client ;
//   - la liste de toutes les entreprises, ou de tous les membres, ne se relit pas pour répondre à une personne ;
//   - une règle d'accès n'appelle que des fonctions qui gardent leur plan, demain comme aujourd'hui.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerPool } from '../../serveur/base.ts';

const ANCIEN = fs.readFileSync(path.join(import.meta.dirname, '../donnees/droits-avant-0343.sql'), 'utf8');

describe('les droits se calculent une fois', () => {
  let c: pg.Client;
  beforeAll(async () => { c = new pg.Client({ connectionString: inject('pgAdmin') }); await c.connect(); await c.query('begin'); await c.query('set local session_replication_role = replica'); });
  afterAll(async () => { await c.query('rollback'); await c.end(); });

  // Une suite de nombres qui se refait : un échec se rejoue avec la même graine.
  const suite = (graine: number) => { let s = graine >>> 0; return (n: number) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); }; };
  const jour = (n: number) => `current_date + (${String(n)})`;

  // Un petit monde : des personnes, des groupes et des cabinets, des entreprises (chacune dans une organisation, parfois celle d'un cabinet qui la tient), des mandats.
  async function monde(graine: number, o: { personnes: number; entreprises: number }) {
    const de = suite(graine), un = <T>(l: readonly T[]): T => l[de(l.length)] as T, parmi = <T>(l: readonly T[], p: number) => { const r = l.filter(() => de(100) < p); return r.length ? r : [un(l)]; };
    const personnes: string[] = Array.from({ length: o.personnes }, () => randomUUID());
    const cabinets: string[] = Array.from({ length: 4 }, () => randomUUID()), groupes: string[] = Array.from({ length: 4 }, () => randomUUID()), seules: string[] = [];
    const organisation = async (id: string, type: string) => { await c.query(`insert into socle.organisation (id, type, nom) values ($1, $2, 'Monde')`, [id, type]); };
    for (const x of cabinets) await organisation(x, 'cabinet');
    for (const x of groupes) await organisation(x, 'groupe');
    const entreprises: string[] = [], tenues = new Map<string, string>();
    for (let i = 0; i < o.entreprises; i++) {
      const id = randomUUID(), sort = de(10);
      let org = sort < 3 ? un(groupes) : sort < 5 ? un(cabinets) : '';
      if (!org) { org = randomUUID(); await organisation(org, 'independant'); seules.push(org); }
      await c.query('insert into socle.entreprise (id, organisation, raison_sociale, tenue_par) values ($1, $2, $3, $4)', [id, org, `Monde ${String(i)}`, cabinets.includes(org) ? org : null]);
      entreprises.push(id);
      if (cabinets.includes(org)) tenues.set(id, org);
    }
    const ROLES_ENT = ['proprietaire', 'administrateur', 'commercial', 'caissier', 'magasinier', 'comptabilite_interne', 'paie', 'lecture'] as const, ROLES_CAB = ['supervision', 'revision', 'saisie', 'paie'] as const;
    const membres: { id: string; cabinet: string }[] = [];
    for (const u of personnes) {
      const membre = async (ou: { ent?: string; org?: string }, roles: readonly string[]) => {
        const id = randomUUID();
        await c.query('insert into socle.membre (id, utilisateur, entreprise, organisation, roles, actif, paie) values ($1, $2, $3, $4, $5, $6, $7)', [id, u, ou.ent ?? null, ou.org ?? null, roles, de(10) > 1, de(3) === 0]);
        if (ou.org && cabinets.includes(ou.org)) membres.push({ id, cabinet: ou.org });
      };
      for (const e of new Set(Array.from({ length: de(4) }, () => un(entreprises)))) await membre({ ent: e }, parmi(ROLES_ENT, 25));
      for (const g of new Set(Array.from({ length: de(3) }, () => un([...groupes, ...seules])))) await membre({ org: g }, parmi(ROLES_ENT, 25));
      for (const k of new Set(Array.from({ length: de(3) }, () => un(cabinets)))) await membre({ org: k }, parmi(ROLES_CAB, 35));
    }
    for (const e of entreprises) {
      // Un cabinet à la fois (`un_cabinet_a_la_fois`) : au plus un mandat actif par entreprise, et d'autres proposés ou terminés.
      const quand = [[-400, null], [-30, 60], [-90, -5], [5, null], [-400, 300]] as const;
      for (const statut of ['actif', ...(de(3) ? [] : ['propose']), ...(de(3) ? [] : ['termine'])]) {
        if (statut === 'actif' && de(4) === 0) continue;
        const id = randomUUID(), sien = tenues.get(e), cab = sien && de(6) ? sien : un(cabinets), [d, f] = un(quand), perimetre = parmi(['comptabilite', 'declarations', 'saisie_achats', 'paie'], 60);
        await c.query(`insert into socle.mandat (id, cabinet, entreprise, debut, fin, statut, perimetre) values ($1, $2, $3, ${jour(d)}, ${f === null ? 'null' : jour(f)}, $4, $5)`, [id, cab, e, statut, perimetre]);
        for (const m of membres.filter((x) => x.cabinet === cab && de(2))) await c.query('insert into socle.mandat_affectation (mandat, membre, role) values ($1, $2, $3)', [id, m.id, un(ROLES_CAB)]);
      }
      if (de(3) === 0) await c.query('insert into messagerie.fil (entreprise, cabinet) values ($1, $2)', [e, un(cabinets)]);
    }
    const cles: string[] = [], interventions: { id: string; qui: string }[] = [];
    for (let i = 0; i < 14; i++) {
      const id = randomUUID();
      await c.query(`insert into socle.cle_api (id, entreprise, nom, prefixe, empreinte, gestes, cree_par, cree_le, expire_le, revoquee_le) values ($1, $2, 'Monde', $3, $4, $5, $6, now() - interval '9 days', now() + make_interval(days => $7), $8)`,
        [id, un(entreprises), `skf_${id.slice(0, 6)}`, (id + id).replace(/-/g, '').slice(0, 64), parmi(['compta.ecritures.voir', 'compta.declarations.preparer', 'paie.bulletins.voir', 'ventes.pieces.voir'], 45), un(personnes), de(4) ? 30 : -2, de(5) ? null : new Date()]);
      cles.push(id);
    }
    for (const [i, u] of personnes.slice(0, 12).entries()) {
      await c.query('insert into plateforme.equipe (utilisateur, role, actif, retire_le) values ($1, $2, $3, $4) on conflict do nothing', [u, i % 4 ? 'direction' : 'support', i % 5 !== 0, i % 5 ? null : new Date()]);
      const id = randomUUID(), fini = de(4) === 0;
      await c.query(`insert into plateforme.acces_support (id, entreprise, demandeur, motif, demande_le, accorde_le, accorde_par, heures, fin, modifier, modifier_accorde)
        values ($1, $2, $3, 'Une aide', now() - interval '20 hours', ${fini ? "now() - interval '19 hours'" : "now() - interval '1 hour'"}, $4, 8, ${fini ? "now() - interval '11 hours'" : "now() + interval '7 hours'"}, true, $5)`, [id, un(entreprises), u, un(personnes), de(4) > 0]);
      interventions.push({ id, qui: u });
    }
    return { personnes, cabinets, entreprises, cles, interventions };
  }
  const agir = (qui: string | null, cle: string | null, intervention: string | null) => c.query(`select set_config('app.utilisateur', $1, true), set_config('app.cle_api', $2, true), set_config('app.intervention', $3, true)`, [qui ?? '', cle ?? '', intervention ?? '']);

  // Chaque fonction, sous ses deux noms, rendue en lignes comparables.
  const ENSEMBLES = ['socle.mes_organisations()', 'socle.mes_entreprises()', 'socle.mes_entreprises_entieres()', ...['comptabilite', 'declarations', 'saisie_achats', 'paie'].flatMap((p) => [`socle.mes_entreprises_au_perimetre('${p}')`, `socle.mes_dossiers_tenus_au_perimetre('${p}')`]),
    'compta.mes_entreprises()', 'paie.mes_entreprises()', 'socle.mes_collegues()', 'messagerie.mes_fils()'];
  const PAR_ENTREPRISE = ['socle.perimetre_cabinet', 'socle.mes_roles', 'compta.peut_declarer', 'messagerie.cote_entreprise'];
  const avant = (f: string) => f.replace(/^(\w+)\.(\w+)/, 'avant.$1_$2');
  const lignes = (f: string) => `(select coalesce(array_agg(x::text order by x::text), '{}') from ${f} x)`;
  const COMPARER = [...ENSEMBLES.map((f) => `select '${f.replace(/'/g, '"')}' f, ${lignes(avant(f))} ancien, ${lignes(f)} neuf`),
    ...PAR_ENTREPRISE.map((f) => { const par = (g: string) => `(select coalesce(array_agg(e || ' ' || coalesce(${g}(e)::text, 'rien') order by e), '{}') from unnest($1::uuid[]) e)`; return `select '${f}' f, ${par(avant(f))} ancien, ${par(f)} neuf`; }),
    `select 'plateforme.entreprise_de_l_intervention' f, array[avant.plateforme_entreprise_de_l_intervention()::text] ancien, array[plateforme.entreprise_de_l_intervention()::text] neuf`].join('\nunion all\n');

  it('le nouveau calcul dit la même chose que l\'ancien, sur des personnes et des mandats tirés au hasard', async () => {
    await c.query(ANCIEN);
    const vus = new Map<string, number>(); let cas = 0;
    for (const graine of [20270102, 7, 530]) {
      const m = await monde(graine, { personnes: 24, entreprises: 30 });
      const qui: [string | null, string | null, string | null][] = [[null, null, null], ...m.personnes.map((u): [string, null, null] => [u, null, null]),
        ...m.cles.map((k, i): [string | null, string, null] => [i % 2 ? null : (m.personnes[i] ?? null), k, null]),
        ...m.interventions.flatMap((i, n): [string, null, string][] => [[i.qui, null, i.id], [m.personnes[(n + 5) % m.personnes.length] as string, null, i.id]])];
      for (const [u, k, i] of qui) {
        await agir(u, k, i);
        const r = (await c.query<{ f: string; ancien: string[]; neuf: string[] }>(COMPARER, [m.entreprises])).rows;
        expect(r.filter((x) => JSON.stringify(x.ancien) !== JSON.stringify(x.neuf)), `graine ${String(graine)}, personne ${String(u)}, clé ${String(k)}, intervention ${String(i)}`).toEqual([]);
        for (const x of r) if (x.ancien.some((l) => l && !/ (rien|f|\{\})$/.test(l))) vus.set(x.f, (vus.get(x.f) ?? 0) + 1);
        // Tout d'un coup, ou entreprise par entreprise : les mêmes rôles, le même périmètre.
        const d = await c.query(`select d.entreprise from socle.mes_droits() d where d.roles is distinct from socle.mes_roles(d.entreprise) or d.perimetre is distinct from socle.perimetre_cabinet(d.entreprise)`);
        expect(d.rows).toEqual([]);
        cas++;
      }
    }
    expect(cas).toBeGreaterThan(180);
    // Chaque fonction a eu de quoi répondre, souvent : deux listes vides ne se comparent pas.
    expect([...ENSEMBLES.map((f) => f.replace(/'/g, '"')), ...PAR_ENTREPRISE, 'plateforme.entreprise_de_l_intervention'].filter((f) => (vus.get(f) ?? 0) < 8).map((f) => [f, vus.get(f) ?? 0])).toEqual([]);
  }, 240_000);

  it('un cabinet de cent clients ne recompte plus ses rôles client par client', async () => {
    const u = randomUUID(), cab = randomUUID(), membre = randomUUID(), org = randomUUID();
    await c.query(`insert into socle.organisation (id, type, nom) values ($1, 'cabinet', 'Cent clients'), ($2, 'groupe', 'Leur groupe')`, [cab, org]);
    await c.query(`insert into socle.membre (id, utilisateur, organisation, roles) values ($1, $2, $3, '{revision}')`, [membre, u, cab]);
    await c.query(`with e as (insert into socle.entreprise (organisation, raison_sociale) select $1, 'Client ' || n from generate_series(1, 100) n returning id),
      d as (insert into socle.mandat (cabinet, entreprise, debut, statut, perimetre) select $2, e.id, current_date - 9, 'actif', '{comptabilite,paie}' from e returning id)
      insert into socle.mandat_affectation (mandat, membre, role) select d.id, $3, 'revision' from d`, [org, cab, membre]);
    await agir(u, null, null);
    await c.query(`set local track_functions = 'all'`);
    const appels = async (question: string) => {
      const f = ['socle.mes_roles(uuid)', 'socle.perimetre_cabinet(uuid)', 'socle.mes_entreprises()', 'socle.mes_droits()'];
      const lu = async () => (await c.query<{ n: string }>(`select coalesce(pg_stat_get_xact_function_calls(f::regprocedure::oid), 0)::text n from unnest($1::text[]) with ordinality t(f, r) order by r`, [f])).rows.map((x) => Number(x.n));
      const a = await lu(); const n = Number((await c.query<{ n: string }>(question)).rows[0]?.n); const b = await lu();
      return [n, ...b.map((x, i) => x - (a[i] ?? 0))];
    };
    expect(await appels('select count(*)::text n from compta.mes_entreprises()')).toEqual([100, 0, 0, 1, 1]);
    expect(await appels('select count(*)::text n from paie.mes_entreprises()')).toEqual([0, 0, 0, 1, 1]);
    expect(await appels(`select count(*)::text n from socle.mes_entreprises_au_perimetre('paie')`)).toEqual([100, 0, 0, 1, 0]);
    // Aucune entreprise à lui en entier : il n'a pas à parcourir ses cent clients pour le dire.
    expect(await appels('select count(*)::text n from socle.mes_entreprises_entieres()')).toEqual([0, 0, 0, 0, 0]);
  }, 60_000);

  it('répondre à une personne ne relit ni toutes les entreprises, ni tous les membres, ni tous les mandats', async () => {
    // La clientèle des autres, assez nombreuse pour que tout relire se paie ; la base choisit ses plans comme en service, sur une connexion neuve du serveur
    // (`creerPool`, avec ses réglages). (Interdire de tout relire ne prouvait rien : elle posait alors la question autrement, par un index, et une relecture de tous
    // les membres est passée.)
    const unique = creerPool(inject('pgAdmin'), 1), n = await unique.connect();
    try {
      await n.query('begin'); await n.query('set local session_replication_role = replica');
      const u = randomUUID(), g = randomUUID(), cab = randomUUID(), seule = randomUUID();
      await n.query(`with o as (insert into socle.organisation (type, nom) select 'independant', 'Autre ' || n from generate_series(1, 4000) n returning id),
          e as (insert into socle.entreprise (organisation, raison_sociale) select id, 'Autre' from o returning id),
          k as (insert into socle.membre (utilisateur, organisation, roles) select gen_random_uuid(), o.id, '{administrateur}' from o),
          m as (insert into socle.membre (utilisateur, entreprise, roles) select gen_random_uuid(), e.id, '{proprietaire}' from e),
          c as (insert into socle.organisation (type, nom) select 'cabinet', 'Cabinet ' || n from generate_series(1, 400) n returning id)
        insert into socle.mandat (cabinet, entreprise, debut, statut, perimetre) select k.id, e.id, current_date - 9, 'actif', '{comptabilite}'
          from (select id, row_number() over () r from e) e join (select id, row_number() over () r from c) k on k.r = 1 + e.r % 400`);
      await n.query(`insert into socle.organisation (id, type, nom) values ($1, 'groupe', 'Un groupe'), ($2, 'cabinet', 'Un cabinet'), ($3, 'independant', 'Seule')`, [g, cab, seule]);
      await n.query(`insert into socle.entreprise (organisation, raison_sociale) select $1, 'Groupe ' || n from generate_series(1, 3) n`, [g]);
      await n.query(`insert into socle.membre (utilisateur, organisation, roles) values ($1, $2, '{administrateur}'), ($1, $3, '{supervision}')`, [u, g, cab]);
      await n.query(`with e as (insert into socle.entreprise (organisation, raison_sociale) values ($2, 'Seule') returning id) insert into socle.membre (utilisateur, entreprise, roles) select $1, id, '{proprietaire}' from e`, [u, seule]);
      for (const x of ['organisation', 'entreprise', 'membre', 'mandat', 'mandat_affectation']) await n.query(`analyze socle.${x}`);
      await n.query(`select set_config('app.utilisateur', $1, true)`, [u]);
      const relues = async () => Object.fromEntries((await n.query<{ t: string; n: string }>(`select relname t, seq_tup_read::text n from pg_stat_xact_user_tables where schemaname = 'socle' and relname in ('organisation', 'entreprise', 'membre', 'mandat') order by 1`)).rows.map((x) => [x.t, Number(x.n)]));
      const a = await relues();
      // Chacune à part : une question qui en cite plusieurs laisse la base les mêler.
      const rendu: Record<string, number> = {}, tropLues: string[] = [];
      for (const f of ['socle.mes_organisations()', 'socle.mes_entreprises()', 'socle.mes_entreprises_entieres()', 'socle.mes_droits()', 'socle.mes_collegues()', `socle.mes_entreprises_au_perimetre('comptabilite')`, 'compta.mes_entreprises()', 'paie.mes_entreprises()', 'messagerie.mes_fils()']) {
        const avant = await relues();
        rendu[f] = Number((await n.query<{ n: string }>(`select count(*)::text n from ${f}`)).rows[0]?.n);
        for (const [table, lues] of Object.entries(await relues())) if (lues - (avant[table] ?? 0) > 100) tropLues.push(`${f} relit ${table}`);
      }
      expect(rendu).toMatchObject({ 'socle.mes_entreprises()': 4, 'socle.mes_droits()': 4, 'compta.mes_entreprises()': 4, 'paie.mes_entreprises()': 4, 'messagerie.mes_fils()': 0 });
      expect(tropLues).toEqual([]);
      expect(Object.keys(a)).toEqual(['entreprise', 'mandat', 'membre', 'organisation']);
      // Par leur index à eux : un autre, parcouru en entier, ne se compterait pas comme une relecture.
      const servi = async (index: string) => Number((await n.query<{ n: string }>('select pg_stat_get_xact_numscans(to_regclass($1)::oid)::text n', [`socle.${index}`])).rows[0]?.n ?? 0);
      for (const x of ['entreprise_organisation', 'membre_organisation', 'membre_utilisateur']) expect(await servi(x), x).toBeGreaterThan(0);
    } finally { await n.query('rollback'); n.release(); await unique.end(); }
  }, 60_000);

  it('une règle d\'accès n\'appelle que des fonctions qui gardent leur plan', async () => {
    // Une fonction écrite en SQL que la base ne peut pas déplier (elle a ses droits à elle, ou son chemin) refait son plan à chaque requête, et celui de toutes celles qu'elle appelle.
    const r = await c.query<{ nom: string }>(`with recursive f as (select n.nspname || '.' || p.proname nom, l.lanname = 'sql' and (p.prosecdef or p.proconfig is not null) refait, p.prosrc
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang where n.nspname !~ '^(pg_|information_schema|public|avant)' and l.lanname in ('sql', 'plpgsql')),
      regles as (select coalesce(pg_get_expr(polqual, polrelid), '') || ' ' || coalesce(pg_get_expr(polwithcheck, polrelid), '') x from pg_policy),
      suite as (select f.nom, f.refait, f.prosrc from f join (select distinct m[1] nom from regles, regexp_matches(x, '([a-z_]+\\.[a-z_0-9]+)\\(', 'g') m) a on a.nom = f.nom
        union select g.nom, g.refait, g.prosrc from suite s, regexp_matches(s.prosrc, '([a-z_]+\\.[a-z_0-9]+)\\s*\\(', 'g') m join f g on g.nom = m[1])
      select distinct nom, refait from suite order by nom`);
    expect(r.rows.length).toBeGreaterThan(15);
    expect(r.rows.filter((x) => (x as unknown as { refait: boolean }).refait).map((x) => x.nom)).toEqual([]);
  });
});
