// 1.390.494 — « Versions et modules » en une page (docs/console.md § 1.390.494 ; base 0332). Ce que la page dit se calcule ici : comment va la version
// en ligne, ce qu'attend la prochaine, la courbe des pannes coupée à la mise en ligne, et à qui une part de plus ouvrirait un module. L'écran se
// regarde dans tests/web/console-versions-modules-1390-494.test.ts.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe, titulaire as designerTitulaire } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { CHEMIN_MODULE, moduleConnu, PARTS_MODULE, rangModule } from '../../serveur/modules-pilotes.ts';
import { routesDuServeur } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import {
  barreDe, bouge, controles, CRANS, cranDe, etatDuCran, pannesAutour, PARTS, sante, type EffetLu, type Nommee, type Ouverture,
} from '../../web/console/src/versions-modules.ts';

const H = 3_600_000;

describe('la version en ligne et la prochaine', () => {
  const effet = (version: string, requetes: number, part: number | null, pire: EffetLu['pire'] = []): EffetLu => ({ version, requetes, part, pire });
  it('« Se porte bien » demande assez de requêtes ; ce que le serveur dit à regarder passe avant tout', () => {
    expect(sante([effet('c', 99, 0)], 'c')).toEqual({ etat: 'tot', pire: [], pannes: null });
    expect(sante([effet('c', 100, 0)], 'c')).toEqual({ etat: 'bien', pire: [], pannes: 'aucune' });
    expect(sante([effet('c', 5, null, ['demandes'])], 'c')).toEqual({ etat: 'regarder', pire: ['demandes'], pannes: null });
    // Les mesures ne parlent pas encore de celle qui vient d'arriver : on ne lui prête pas celles d'avant.
    expect(sante([effet('b', 5000, 0)], 'c')).toEqual({ etat: 'tot', pire: [], pannes: null });
    expect(sante([], 'c').etat).toBe('tot');
  });
  it('moins, autant ou plus de pannes que celle d\'avant : un écart d\'un cinquième au moins', () => {
    const face = (part: number, avant: number | null) => sante([effet('c', 5000, part), effet('b', 5000, avant)], 'c').pannes;
    expect([face(0.1, 0.2), face(0.16, 0.2), face(0.17, 0.2), face(0.24, 0.2), face(0.25, 0.2), face(0.1, null), face(0, 0.2)]).toEqual(['moins', 'moins', 'autant', 'autant', 'plus', null, 'aucune']);
    expect(sante([effet('c', 5000, 0.1)], 'c').pannes).toBeNull();
  });
  it('la prochaine compte les contrôles que ce serveur demande, pas les autres', () => {
    const p = { verification: 'vert', preuves: 'en_cours' } as const;
    expect(controles(p, 'toutes')).toEqual({ passes: 1, sur: 2, rouge: false });
    expect(controles(p, 'github')).toEqual({ passes: 1, sur: 1, rouge: false });
    expect(controles(p, 'aucune')).toEqual({ passes: 0, sur: 0, rouge: false });
    expect(controles({ verification: 'vert', preuves: 'rouge' }, null)).toEqual({ passes: 1, sur: 2, rouge: true });
  });
});

describe('la courbe des pannes', () => {
  const debut = Date.UTC(2026, 11, 27, 3), points = [[200, 1], [100, 2], [19, 1], [400, 2], [0, 0], [200, 1]].map(([n = 0, pannes = 0], i) => ({ debut: new Date(debut + i * 3 * H).toISOString(), n, pannes }));
  const a = (h: number) => new Date(debut + h * H).toISOString();
  it('se coupe au pas de la mise en ligne, qui reste aux deux ; sous vingt requêtes, un point se dit sans se tracer', () => {
    const x = pannesAutour(points, 3 * H, a(4));
    expect(x).toEqual({ avant: [0.5, 2, null, null, null, null], apres: [null, 2, null, 0.5, null, 0.5], peu: [false, false, true, false, false, false], ligne: 1, mesures: 4 });
  });
  it('une version arrivée avant ces trois jours a toute la courbe ; sans date, rien ne se coupe', () => {
    const toute = [0.5, 2, null, 0.5, null, 0.5];
    expect(pannesAutour(points, 3 * H, a(-1))).toMatchObject({ avant: points.map(() => null), apres: toute, ligne: null });
    expect(pannesAutour(points, 3 * H, null)).toMatchObject({ avant: points.map(() => null), apres: toute, ligne: null });
    expect(pannesAutour([], 3 * H, a(1))).toEqual({ avant: [], apres: [], peu: [], ligne: null, mesures: 0 });
  });
});

describe('à qui l\'ouvrir', () => {
  const nom = (id: string, volontaire = false): Nommee => ({ id, nom: `Maison ${id}`, volontaire });
  // Dix entreprises : deux volontaires et une au rang bas dans la première tranche, puis deux, trois, une et une.
  const o: Ouverture = { total: 10, volontaires: 2, tranches: [
    { a: 10, n: 3, noms: [nom('v1', true), nom('v2', true), nom('a')] }, { a: 25, n: 2, noms: [nom('b'), nom('c')] },
    { a: 50, n: 3, noms: [nom('d'), nom('e'), nom('f')] }, { a: 75, n: 1, noms: [nom('g')] }, { a: 100, n: 1, noms: [nom('h')] }] };
  const vu = (x: ReturnType<typeof bouge>) => `${x.avant}>${x.apres} ${x.sens} garde ${x.gardent.noms.map((y) => y.id).join('')} change ${x.changent.n}:${x.changent.noms.map((y) => y.id).join('')}`;
  it('monter garde les mêmes et en ajoute, descendre retire les dernières', () => {
    expect(vu(bouge(o, 10, 50))).toBe('3>8 plus garde v1v2a change 5:bcdef');
    expect(vu(bouge(o, 50, 10))).toBe('8>3 moins garde v1v2a change 5:bcdef');
    expect(vu(bouge(o, 100, 0))).toBe('10>0 moins garde  change 10:v1v2abcdefgh');
    expect(vu(bouge(o, 25, 25))).toBe('5>5 pareil garde v1v2abc change 0:');
  });
  it('depuis les volontaires seuls : ils restent, et la part s\'ajoute ; à personne, ils le perdent', () => {
    expect(vu(bouge(o, 'volontaires', 25))).toBe('2>5 plus garde v1v2 change 3:abc');
    expect(vu(bouge(o, 'volontaires', 0))).toBe('2>0 moins garde  change 2:v1v2');
    const seuls: Ouverture = { total: 2, volontaires: 2, tranches: [{ a: 10, n: 2, noms: [nom('v1', true), nom('v2', true)] }, { a: 100, n: 0, noms: [] }] };
    expect(bouge(seuls, 'volontaires', 10).sens).toBe('pareil');
  });
  it('un cran pose un état et le relit ; « Tous » garde la bêta, « personne » garde fermé un module fermé', () => {
    expect(CRANS).toEqual([0, 10, 25, 50, 75, 100]);
    for (const c of CRANS) { const e = etatDuCran(c, 'progressif'); expect(cranDe(e.etat, e.part), String(c)).toBe(c); }
    expect(['ouvert', 'beta', 'a_venir', 'ferme', 'volontaires'].map((e) => cranDe(e as 'ouvert'))).toEqual([100, 100, 0, 0, null]);
    expect(cranDe('progressif', 33)).toBeNull();
    expect([etatDuCran(100, 'beta').etat, etatDuCran(100, 'ferme').etat, etatDuCran(0, 'ferme').etat, etatDuCran(0, 'ouvert').etat]).toEqual(['beta', 'ouvert', 'ferme', 'a_venir']);
    expect([barreDe('ouvert', null, 0, 9), barreDe('ferme', null, 0, 9), barreDe('progressif', 25, 0, 9), barreDe('volontaires', null, 3, 12), barreDe('volontaires', null, 0, 0)]).toEqual([100, 0, 25, 25, 0]);
  });
  it('la console propose les parts que le serveur coupe', () => { expect([...PARTS]).toEqual([...PARTS_MODULE]); });
  it('les pannes d\'un module se cherchent sous le chemin de ses vraies routes', () => {
    const chemins = routesDuServeur({} as Contexte, { veille: null }).map((r) => r.chemin);
    for (const [id, debut] of Object.entries(CHEMIN_MODULE)) {
      expect(moduleConnu(id), id).toBe(true);
      expect(chemins.filter((c) => c.startsWith(debut)).length, debut).toBeGreaterThan(0);
    }
  });
});

// ── Le serveur ─────────────────────────────────────────────────────────────────
const MDP = 'Un-bon-mot-de-passe', MODULE = 'immos';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Corps = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: Corps): Promise<{ statut: number; corps: Corps }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps ? { payload: corps } : {}) });
  return { statut: r.statusCode, corps: r.json() };
}
async function membre(role: 'direction' | 'support' | 'technique'): Promise<{ console: string; id: string }> {
  const email = `vm494-${role}-${Math.random().toString(36).slice(2, 8)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${role} vm`, motDePasse: MDP });
  const qui = await quiEst(ctx, String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton));
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, email, role, 'mise en place des essais');
  // La première de la direction pilote déjà les modules ; sinon, on la désigne.
  if (role === 'direction' && !(await admin.query('select titulaire from plateforme.equipe where utilisateur = $1', [qui.utilisateur])).rows[0]?.titulaire) await designerTitulaire(admin, email, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  return { console: String((await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), Date.now()) })).corps.jeton), id: qui.utilisateur };
}
let direction: Awaited<ReturnType<typeof membre>>, support: typeof direction, technique: typeof direction;
const crees: { id: string; nom: string }[] = [];
let essai: string;
type Reponse = Ouverture & { exceptions: number; servent: number; depuis: { le: string; demandes: number; reussis: { ok: number; n: number } | null; pannes: { pannes: number; n: number } | null } | null };
const ouverture = async (module = MODULE, jeton = direction.console) => (await appeler('GET', `/console/modules/${module}/ouverture`, jeton)).corps as unknown as Reponse;
const poser = (corps: Corps) => appeler('POST', '/console/modules', direction.console, { module: MODULE, entreprise: null, motif: 'mise en place de l\'essai', ...corps });
// Les vraies entreprises de la base (d'autres essais en ont laissé), sans exception pour ce module, chacune avec son rang calculé ici.
const vraies = async (module = MODULE) => ((await admin.query(`select e.id, e.volontaire_beta is not null volontaire from socle.entreprise e
  where not e.essai and not exists (select 1 from plateforme.organisation_test t where t.entreprise = e.id)
    and not exists (select 1 from plateforme.module_etat m where m.module = $1 and m.entreprise = e.id and (m.debut is null or m.debut <= now()) and (m.fin is null or m.fin > now()))`, [module])).rows as { id: string; volontaire: boolean }[])
  .map((e) => ({ ...e, rang: rangModule(module, e.id) }));

beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, routesDuServeur(ctx, { veille: null }));
  await app.ready();
  direction = await membre('direction'); support = await membre('support'); technique = await membre('technique');
  const org = (await admin.query(`insert into socle.organisation (type, nom) values ('independant', 'Maisons de l''essai 494') returning id`)).rows[0].id as string;
  for (let i = 0; i < 30; i++) {
    const nom = `Maison 494 n° ${i + 1}`;
    crees.push({ id: (await admin.query('insert into socle.entreprise (organisation, raison_sociale) values ($1, $2) returning id', [org, nom])).rows[0].id as string, nom });
  }
  // Une entreprise d'essai naît d'essai : elle ne compte nulle part ici.
  essai = (await admin.query(`insert into socle.entreprise (organisation, raison_sociale, essai) values ($1, 'Maison d''essai 494', true) returning id`, [org])).rows[0].id as string;
});
afterAll(async () => {
  await admin.query('delete from plateforme.module_etat where module = any($1)', [[MODULE, 'ia', 'caisse']]);
  await app.close(); await admin.end(); await pool.end();
});

describe('qui a le module, qui l\'aurait en plus', () => {
  it('les tranches du serveur sont celles du rang, les volontaires d\'abord, une exception à part', async () => {
    const [volontaire, exception, test] = [...crees].sort((a, b) => rangModule(MODULE, b.id) - rangModule(MODULE, a.id));
    if (!volontaire || !exception || !test) throw new Error('trois entreprises attendues');
    // Le rang le plus haut, et pourtant dans la première tranche : une volontaire a toujours une ouverture progressive.
    await admin.query('update socle.entreprise set volontaire_beta = now() where id = $1', [volontaire.id]);
    await admin.query(`insert into plateforme.organisation_test (entreprise, motif, le, par) values ($1, 'essai 494', now(), $2)`, [test.id, direction.id]);
    expect((await poser({ entreprise: exception.id, etat: 'ferme' })).statut).toBe(200);
    expect((await poser({ etat: 'progressif', part: 33 })).statut).toBe(200);
    const o = await ouverture(), v = await vraies();
    expect(o).toMatchObject({ total: v.length, volontaires: v.filter((e) => e.volontaire).length });
    // La part posée coupe aussi, même si elle n'est pas une de celles qu'on propose.
    expect(o.tranches.map((t) => t.a)).toEqual([10, 25, 33, 50, 75, 100]);
    let de = 0;
    for (const t of o.tranches) {
      const siennes = v.filter((e) => (e.volontaire ? de === 0 : e.rang >= de && e.rang < t.a)).sort((a, b) => Number(b.volontaire) - Number(a.volontaire) || a.rang - b.rang);
      expect(t.n, `jusqu'à ${t.a} %`).toBe(siennes.length);
      expect(t.noms.length).toBe(Math.min(8, siennes.length));
      expect(t.noms.map((x) => rangModule(MODULE, x.id)), `jusqu'à ${t.a} %`).toEqual(siennes.slice(0, 8).map((e) => e.rang));
      de = t.a;
    }
    expect(v.some((e) => e.id === volontaire.id && e.rang >= 10)).toBe(true);
    expect(o.tranches[0]?.noms.find((x) => x.id === volontaire.id)).toEqual({ id: volontaire.id, nom: volontaire.nom, volontaire: true });
    for (const e of [exception.id, essai, test.id]) expect(v.map((x) => x.id)).not.toContain(e);
    expect(o.exceptions).toBeGreaterThanOrEqual(1);
    // Le compte à côté des parts (la fenêtre « Changer… ») ne compte pas l'exception non plus.
    const l = (await appeler('GET', '/console/modules', direction.console)).corps as { progressif: Record<string, { total: number; p50: number }> };
    expect(l.progressif[MODULE]).toMatchObject({ total: v.length, p50: v.filter((e) => e.volontaire || e.rang < 50).length });
  });

  it('le support le lit, sans les pannes du serveur ; la technique non ; un module inconnu n\'existe pas', async () => {
    expect((await poser({ module: 'paie', etat: 'progressif', part: 10 })).statut).toBe(200);
    const [d, s] = [await ouverture('paie'), await ouverture('paie', support.console)];
    expect(d.depuis?.pannes).toMatchObject({ pannes: expect.any(Number), n: expect.any(Number) });
    expect(s.depuis).toMatchObject({ le: d.depuis?.le, pannes: null });
    expect(s.tranches).toEqual(d.tranches);
    expect((await appeler('GET', '/console/modules/paie/ouverture', technique.console)).statut).toBe(403);
    expect((await appeler('GET', '/console/modules/inconnu/ouverture', direction.console)).statut).toBe(404);
    await admin.query(`delete from plateforme.module_etat where module = 'paie' and entreprise is null`);
    // Rien de posé : il n'y a pas de « dernier changement », et rien ne se compte depuis.
    expect((await ouverture('paie')).depuis).toBeNull();
  });

  it('depuis le dernier changement : les demandes de celles qui l\'ont, et les lectures qui ont réussi', async () => {
    // Parmi celles qui comptent : l'une des trente est rangée parmi les entreprises de test, une autre est volontaire (elle a tout).
    const comptent = new Set((await vraies('ia')).filter((e) => !e.volontaire).map((e) => e.id));
    const trie = crees.filter((c) => comptent.has(c.id)).sort((a, b) => rangModule('ia', a.id) - rangModule('ia', b.id)), dedans = trie[0], dehors = trie.at(-1);
    if (!dedans || !dehors) throw new Error('deux entreprises attendues');
    const demande = (e: string, le: string) => admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le) values ($1, $2, 'application', 'Une question de l''essai', $3)`, [e, direction.id, le]);
    const lecture = (e: string, issue: string, le: string) => admin.query(`insert into plateforme.lecture_ia (le, entreprise, depuis, issue, duree_ms, octets, sorte) values ($1, $2, 'achats', $3, 900, 5000, 'pdf')`, [le, e, issue]);
    // Assez large pour prendre la première des siennes, jamais la dernière : ce qu'on compte dépend de la part.
    const part = PARTS_MODULE.find((x) => x > rangModule('ia', dedans.id)) ?? 75;
    expect(rangModule('ia', dehors.id)).toBeGreaterThanOrEqual(part);
    expect((await poser({ module: 'ia', etat: 'progressif', part })).statut).toBe(200);
    const avant = await ouverture('ia'), hier = new Date(Date.now() - 86_400_000).toISOString(), apres = new Date(Date.now() + 1000).toISOString();
    // La base est commune aux essais : une demande qu'un autre a datée de tout à l'heure compte aussi. Ce qui s'ajoute se compte depuis elle.
    const d0 = avant.depuis, r0 = d0?.reussis;
    if (!d0 || !r0) throw new Error('un changement vient d\'être posé');
    await demande(dedans.id, hier); await demande(dedans.id, apres); await demande(dehors.id, apres);
    // Un papier qui n'est pas une facture n'est pas un échec : il ne compte ni d'un côté ni de l'autre.
    await lecture(dedans.id, 'lue', hier); await lecture(dedans.id, 'lue', apres); await lecture(dedans.id, 'delai', apres); await lecture(dedans.id, 'pas-facture', apres);
    const o = await ouverture('ia');
    expect(o.depuis).toMatchObject({ demandes: d0.demandes + 1, reussis: { ok: r0.ok + 1, n: r0.n + 2 } });
    // S'en sert : elle a lu une facture ; la liste des modules dit le même nombre que son volet.
    expect(o.servent).toBe(avant.servent + 1);
    const liste = (await appeler('GET', '/console/modules', support.console)).corps as { modules: { id: string; usage: number }[] };
    expect(liste.modules.find((m) => m.id === 'ia')?.usage).toBe(o.servent);
  });

  it('une caisse mise en service compte dans l\'usage ; celle d\'une entreprise d\'essai non', async () => {
    const usage = async () => ((await appeler('GET', '/console/modules', direction.console)).corps as { modules: { id: string; usage: number }[] }).modules.find((m) => m.id === 'caisse')?.usage ?? -1;
    const avant = await usage(), deTest = (await admin.query('select entreprise from plateforme.organisation_test where entreprise = any($1)', [crees.map((c) => c.id)])).rows.map((x) => x.entreprise as string);
    const vraie = crees.find((c) => !deTest.includes(c.id));
    // Deux caisses chez la même : elle ne compte qu'une fois.
    await admin.query(`insert into caisse.caisse (entreprise, nom, prefixe) values ($1, 'Comptoir', default), ($1, 'Réserve', 'TIC2'), ($2, 'Comptoir', default)`, [vraie?.id, essai]);
    expect(await usage()).toBe(avant + 1);
    expect((await ouverture('caisse')).servent).toBe(avant + 1);
  });
});

describe('la page des versions porte sa courbe', () => {
  it('trois jours, un point toutes les trois heures, les pannes de chacun', async () => {
    const heure = new Date(Math.floor(Date.now() / H) * H - 30 * H);
    await admin.query(`insert into plateforme.service_heure (heure, exemplaire, sorte, n, pannes, seaux) values ($1, 'vm494', 'lecture', 400, 3, array_fill(0, array[47]))
      on conflict (heure, exemplaire, sorte) do update set n = 400, pannes = 3`, [heure.toISOString()]);
    const lu = (await appeler('GET', '/console/service/versions', technique.console)).corps as { courbe: { pas: number; points: { debut: string; n: number; pannes: number }[] } };
    expect(lu.courbe.pas).toBe(3 * H);
    expect(lu.courbe.points.length).toBe(24);
    const debuts = lu.courbe.points.map((p) => Date.parse(p.debut));
    expect(debuts.every((d, i) => i === 0 || d - (debuts[i - 1] ?? 0) === 3 * H)).toBe(true);
    expect(debuts.at(-1)).toBeGreaterThan(Date.now() - 3 * H);
    const p = lu.courbe.points.find((_, i) => (debuts[i] ?? 0) <= heure.getTime() && heure.getTime() < (debuts[i] ?? 0) + 3 * H);
    expect(p?.n).toBeGreaterThanOrEqual(400);
    expect(p?.pannes).toBeGreaterThanOrEqual(3);
    await admin.query(`delete from plateforme.service_heure where exemplaire = 'vm494'`);
  });
});
