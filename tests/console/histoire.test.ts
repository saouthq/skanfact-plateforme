// L'histoire d'un client d'un seul tenant, le mot épinglé, les rappels, et qui attend de pouvoir entrer (1.390.475 ; 0322) :
//   - chaque fait une seule fois, à sa famille ; les comptes des filtres sont ceux des lignes ; page par page, rien ne manque ni ne se répète ;
//   - le support n'y lit, des gestes de l'équipe, que les siens ; la technique, rien ;
//   - un mot épinglé se change et se retire, et le journal ne garde jamais ce qu'il disait ;
//   - un rappel vient dans « Aujourd'hui » à son jour, et y reste jusqu'à « C'est fait » ;
//   - une note de l'équipe se range dans l'histoire, ne se modifie pas, et le journal n'en garde pas les mots ;
//   - un membre freiné se dit, avec l'heure où il pourra réessayer.
// L'argent (factures, avoirs, règlements) : nosfactures.test.ts.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { lireACote, lireHistoire, lireRappels, pageDepuis } from '../../serveur/console/histoire.ts';
import { graviteDe, groupeDe, repereDe, rolesDe } from '../../serveur/console/accueil.ts';

const MDP = 'Un-bon-mot-de-passe', k = Date.now().toString(36);
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
let horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
let app: FastifyInstance;
type Obj = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj & { motif?: string } }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const email = `histoire-${prenom}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Histoire`, motDePasse: MDP });
  const c = await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
  const qui = await quiEst(ctx, String(c.corps.jeton));
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const v = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), horloge.getTime()) });
  expect(v.corps.etat, JSON.stringify(v.corps)).toBe('connecte');
  return { id: qui.utilisateur, jeton: String(v.corps.jeton), app: String(c.corps.jeton) };
}
type Fait = { id: string; le: string; famille: string; sorte: string; cote: string; qui: string | null } & Record<string, unknown>;
type Histoire = { lignes: Fait[]; suite: string | null; comptes: Record<string, number> };
type Fiche = { epingle: { texte: string; par: string; le: string } | null; freines: { email: string; erreurs: number; jusquAu: string }[]; rappels: { id: string; le: string; texte: string }[]; histoire: Histoire; attend: { sorte: string; id?: string }[] };
type Accueil = { decider: { sorte: string; groupe: string; repere: string; texte?: string; jours?: number; entreprise?: { id: string } }[]; reportees: { repere: string }[] };
let direction: Awaited<ReturnType<typeof membre>>, support: typeof direction, technique: typeof direction, client: string, entreprise: string;
const nom = `Clinique de l'Histoire ${k}`, email = `histoire-ines-${k}@exemple.tn`;
const fiche = async (jeton = support.jeton) => { const r = await appeler('GET', `/console/entreprises/${entreprise}`, jeton); expect(r.statut, JSON.stringify(r.corps).slice(0, 300)).toBe(200); return r.corps as unknown as Fiche; };
const histoire = async (q = '', jeton = support.jeton) => { const r = await appeler('GET', `/console/entreprises/${entreprise}/histoire${q}`, jeton); expect(r.statut, JSON.stringify(r.corps).slice(0, 300)).toBe(200); return r.corps as unknown as Histoire; };
const accueil = async (jeton = support.jeton) => (await appeler('GET', '/console/accueil', jeton)).corps as unknown as Accueil;
const jourDe = (d: Date) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);
const dansJours = (n: number) => jourDe(new Date(horloge.getTime() + n * 86_400_000));
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
  direction = await membre('Skander', 'direction'); support = await membre('Nour', 'support'); technique = await membre('Anis', 'technique');
  await appeler('POST', '/inscription', undefined, { email, nom: `Inès Histoire${k}`, motDePasse: MDP });
  client = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  entreprise = String((await appeler('POST', '/entreprises', client, { raisonSociale: nom })).corps.id);
}, 120_000);
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('l\'histoire d\'un client, d\'un seul tenant', () => {
  it('chaque fait y est une fois, à sa famille, le plus récent d\'abord ; les filtres comptent ce qu\'ils montrent', async () => {
    // Un appel, une demande de la cliente puis sa fin, un essai prolongé, un rappel posé puis fait : chacun par sa route, comme à l'écran.
    expect((await appeler('POST', `/console/entreprises/${entreprise}/appels`, support.jeton, { resultat: 'parle', resume: 'Elle demande le prix de la paie.' })).statut).toBe(201);
    const d = (await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le, priorite, close_le, close_cote, close_par)
      select $1, m.utilisateur, 'application', 'Mon virement est parti', now() - interval '2 hours', 'urgente', now() - interval '1 hour', 'equipe', $2 from socle.membre m where m.entreprise = $1 returning id, demandeur`, [entreprise, support.id])).rows[0];
    await admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, \'client\', $2, \'Bonjour, vous pouvez vérifier ?\', now() - interval \'2 hours\')', [d.id, d.demandeur]);
    await admin.query('insert into plateforme.relance_abonnement (entreprise, echeance, rang, partie_le) values ($1, $2, \'j7\', now() - interval \'3 days\')', [entreprise, dansJours(4)]);
    const prolonge = await appeler('POST', `/console/entreprises/${entreprise}/abonnement/prolonger`, direction.jeton, { motif: 'Elle hésite encore', jours: 10, ligne: (await fiche(direction.jeton) as unknown as { ligne: unknown }).ligne });
    expect([200, 201], JSON.stringify(prolonge.corps)).toContain(prolonge.statut);
    const r = await appeler('POST', `/console/entreprises/${entreprise}/rappels`, support.jeton, { le: dansJours(0), texte: 'Le virement est-il passé ?' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    expect((await appeler('POST', `/console/rappels/${String(r.corps.id)}/clore`, support.jeton, {})).statut).toBe(200);
    expect((await appeler('POST', `/console/entreprises/${entreprise}/epingle`, direction.jeton, { texte: 'Appeler après 14 h.' })).statut).toBe(200);

    const h = await histoire('', direction.jeton);
    const sortes = h.lignes.map((l) => l.sorte);
    for (const s of ['appel', 'demande', 'demande_close', 'relance', 'rappel', 'rappel_fait']) expect(sortes.filter((x) => x === s), s).toHaveLength(1);
    expect(h.lignes.filter((l) => l.sorte === 'abonnement').map((l) => l.nature)).toEqual(['essai_prolonge', 'essai_commence']);
    // Un geste dont le fait a sa ligne ne s'y redit pas : du journal, il ne reste ici que le mot épinglé.
    expect(h.lignes.filter((l) => l.sorte === 'geste').map((l) => l.geste)).toEqual(['clients.epingle']);
    expect(h.lignes.map((l) => l.le)).toEqual([...h.lignes.map((l) => l.le)].sort().reverse());
    expect(h.lignes.find((l) => l.sorte === 'demande')).toMatchObject({ famille: 'echanges', cote: 'client', qui: `Inès Histoire${k}`, sujet: 'Mon virement est parti', texte: 'Bonjour, vous pouvez vérifier ?', urgente: true });
    expect(h.lignes.find((l) => l.sorte === 'demande_close')).toMatchObject({ cote: 'equipe', qui: 'Nour Histoire' });
    expect(h.lignes.find((l) => l.sorte === 'appel')).toMatchObject({ resultat: 'parle', resume: 'Elle demande le prix de la paie.', qui: 'Nour Histoire' });
    expect(h.lignes.find((l) => l.nature === 'essai_prolonge')).toMatchObject({ cote: 'equipe', qui: 'Skander Histoire', motif: 'Elle hésite encore' });
    // Les comptes des filtres sont ceux des lignes, et chaque filtre ne montre que sa famille.
    expect(h.comptes.tout).toBe(h.lignes.length);
    for (const f of ['echanges', 'argent', 'abonnement', 'equipe']) {
      const seule = await histoire(`?famille=${f}`, direction.jeton);
      expect(seule.lignes.map((l) => l.id), f).toEqual(h.lignes.filter((l) => l.famille === f).map((l) => l.id));
      expect(h.comptes[f], f).toBe(seule.lignes.length);
    }
    // Un filtre inconnu : tout. Et la fiche porte déjà le début de l'histoire.
    expect((await histoire('?famille=nimporte', direction.jeton)).lignes.length).toBe(h.lignes.length);
    expect((await fiche(direction.jeton)).histoire).toEqual(h);
  });

  it('page par page, rien ne manque et rien ne se répète', async () => {
    await admin.query(`insert into plateforme.note_appel (entreprise, resultat, resume, qui, le) select $1, 'sans_reponse', null, $2, date_trunc('hour', now()) - interval '10 days' - (n / 3) * interval '1 hour' from generate_series(1, 70) n`, [entreprise, support.id]);
    const vues: string[] = [];
    let q = '', pages = 0;
    for (;;) {
      const h = await histoire(q);
      vues.push(...h.lignes.map((l) => l.id)); pages++;
      if (!h.suite) { expect(h.comptes.tout).toBe(vues.length); break; }
      expect(h.lignes).toHaveLength(30);
      q = `?avant=${encodeURIComponent(h.suite)}`;
    }
    expect(pages).toBe(3);
    expect(new Set(vues).size).toBe(vues.length);
  });

  it('le support n\'y lit, des gestes de l\'équipe, que les siens, comme au journal ; la technique, rien', async () => {
    const gestes = async (jeton: string) => (await histoire('?famille=equipe', jeton)).lignes.map((l) => l.geste);
    expect(await gestes(direction.jeton)).toEqual(['clients.epingle']);
    expect(await gestes(support.jeton)).toEqual([]);
    expect((await appeler('GET', `/console/entreprises/${entreprise}/histoire`, technique.jeton)).statut).toBe(403);
    expect((await appeler('GET', '/console/entreprises/00000000-0000-4000-8000-000000000000/histoire', support.jeton)).statut).toBeGreaterThanOrEqual(400);
  });
});

describe('une note de l\'équipe', () => {
  const noter = (texte: string, jeton = support.jeton) => appeler('POST', `/console/entreprises/${entreprise}/notes`, jeton, { texte });
  it('ce qui vient de se passer se range dans son histoire ; elle ne se modifie pas, et le journal n\'en garde pas les mots', async () => {
    const r = await noter('  Virement vu sur le relevé : 47,410 DT.  ');
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    const l = (await histoire('?famille=echanges')).lignes.filter((x) => x.sorte === 'note');
    expect(l).toMatchObject([{ texte: 'Virement vu sur le relevé : 47,410 DT.', qui: 'Nour Histoire', cote: 'equipe' }]);
    // Son geste au journal ne la redit pas dans l'histoire, et ne dit pas ce qu'elle disait.
    expect((await histoire('?famille=equipe')).lignes.map((x) => x.geste)).not.toContain('clients.note');
    const j = (await admin.query(`select motif, avant, apres from plateforme.geste_console where entreprise = $1 and geste = 'clients.note'`, [entreprise])).rows;
    expect(j).toHaveLength(1);
    expect(JSON.stringify(j)).not.toMatch(/Virement|47,410/);
    await expect(admin.query('update plateforme.note_client set texte = \'Autre chose\' where entreprise = $1', [entreprise])).rejects.toThrow(/une note de l'équipe ne se modifie pas/);
    await expect(admin.query('delete from plateforme.note_client where entreprise = $1', [entreprise])).rejects.toThrow(/une note de l'équipe ne se modifie pas/);
  });
  it('elle dit quelque chose, et la technique n\'en pose pas ; elle ne compte jamais comme un appel', async () => {
    expect((await noter(' a ')).corps.motif).toBe('Une note tient entre trois et mille caractères.');
    expect((await noter('Un mot de la technique', technique.jeton)).statut).toBe(403);
    const f = await fiche() as unknown as { identite: { dernierAppel: { resultat: string } | null }; notes: unknown[] };
    const avant = f.notes.length;
    expect((await noter('Vu au salon, il veut la paie')).statut).toBe(201);
    const apres = await fiche() as unknown as typeof f;
    expect([apres.notes.length, apres.identite.dernierAppel]).toEqual([avant, f.identite.dernierAppel]);
  });
});

describe('un message que nous écrivons', () => {
  it('il est à celui ou celle qui l\'a écrit, dit à qui, et n\'est là qu\'une fois ; sa demande dit si elle est close', async () => {
    const a = (await admin.query('select m.utilisateur id from socle.membre m where m.entreprise = $1', [entreprise])).rows[0].id as string;
    expect((await appeler('POST', `/console/entreprises/${entreprise}/ecrire`, support.jeton, { destinataire: a, sujet: 'Votre essai se termine', texte: 'Bonjour Inès, tout va bien ?' })).statut).toBe(201);
    const h = await histoire('?famille=echanges');
    expect(h.lignes.filter((l) => l.sujet === 'Votre essai se termine')).toMatchObject([{ sorte: 'message', cote: 'equipe', qui: 'Nour Histoire', a: `Inès Histoire${k}`, texte: 'Bonjour Inès, tout va bien ?', close: false }]);
    expect(h.lignes.find((l) => l.sorte === 'demande')).toMatchObject({ sujet: 'Mon virement est parti', close: true, a: null });
    expect((await histoire('?famille=equipe')).lignes.map((x) => x.geste)).not.toContain('clients.ecrit');
  });
});

describe('le mot épinglé', () => {
  it('il se change, il se retire, et le journal ne garde jamais ce qu\'il disait', async () => {
    const poser = (texte: string | null, jeton = support.jeton) => appeler('POST', `/console/entreprises/${entreprise}/epingle`, jeton, { texte });
    expect((await poser('Passer par sa fille : elle tient la caisse.')).statut).toBe(200);
    expect((await fiche()).epingle).toMatchObject({ texte: 'Passer par sa fille : elle tient la caisse.', par: 'Nour Histoire' });
    expect((await poser('ab')).corps.motif).toBe('Un mot épinglé tient entre trois et quatre cents caractères.');
    expect((await poser('Appeler après 14 h.', technique.jeton)).statut).toBe(403);
    expect((await poser('')).statut).toBe(200);
    expect((await fiche()).epingle).toBeNull();
    const j = (await admin.query(`select geste, motif, avant, apres from plateforme.geste_console where entreprise = $1 and geste like 'clients.epingle%' order by le`, [entreprise])).rows;
    expect(j.map((x) => x.geste)).toEqual(['clients.epingle', 'clients.epingle', 'clients.epingle_retiree']);
    expect(JSON.stringify(j)).not.toMatch(/fille|14 h/);
  });
});

describe('les rappels', () => {
  it('un rappel attend son jour, vient dans « Aujourd\'hui » avec ce qu\'il disait, et part avec « C\'est fait »', async () => {
    const depart = horloge;
    try {
      const pose = await appeler('POST', `/console/entreprises/${entreprise}/rappels`, support.jeton, { le: dansJours(1), texte: 'Voir si la paie lui convient' });
      expect(pose.statut, JSON.stringify(pose.corps)).toBe(201);
      const id = String(pose.corps.id), jour = dansJours(1), repere = `rappel:${entreprise}:${id}`;
      const laLigne = async (jeton = support.jeton) => (await accueil(jeton)).decider.find((l) => l.repere === repere);
      expect(await laLigne()).toBeUndefined();
      expect((await fiche()).rappels).toMatchObject([{ id, le: jour, texte: 'Voir si la paie lui convient' }]);
      expect((await fiche()).attend.filter((a) => a.sorte === 'rappel')).toEqual([]);
      horloge = new Date(depart.getTime() + 86_400_000);
      // Une nuit est passée : chacun rouvre sa session.
      await admin.query(`update plateforme.session_console set expire_le = $1::timestamptz + interval '6 hours', derniere_activite = $1 where utilisateur = any($2)`, [horloge, [direction.id, support.id, technique.id]]);
      for (const j of [support.jeton, direction.jeton]) expect(await laLigne(j)).toMatchObject({ sorte: 'rappel', groupe: 'aujourdhui', texte: 'Voir si la paie lui convient', jours: 0, entreprise: { id: entreprise } });
      expect(await laLigne(technique.jeton)).toBeUndefined();
      expect((await fiche()).attend.filter((a) => a.sorte === 'rappel').map((a) => a.id)).toEqual([id]);
      // Il se reporte comme toute ligne : il attend alors dans « Reportées ».
      expect((await appeler('POST', '/console/taches/reporter', support.jeton, { repere, au: dansJours(3) })).statut).toBe(200);
      expect((await accueil()).reportees.map((l) => l.repere)).toContain(repere);
      expect((await appeler('POST', `/console/rappels/${id}/clore`, direction.jeton, {})).statut).toBe(200);
      const apres = await accueil();
      expect([...apres.decider, ...apres.reportees].filter((l) => l.repere === repere)).toEqual([]);
      const encore = await appeler('POST', `/console/rappels/${id}/clore`, support.jeton, {});
      expect([encore.statut, encore.corps.motif]).toEqual([403, 'Ce rappel n\'attend plus : quelqu\'un de l\'équipe s\'en est occupé.']);
    } finally { horloge = depart; }
  });

  it('il se pose à partir d\'aujourd\'hui, dit pourquoi, et ne se pose pas par la technique ; retiré, l\'histoire dit qu\'il l\'a été', async () => {
    const poser = (corps: Obj, jeton = support.jeton) => appeler('POST', `/console/entreprises/${entreprise}/rappels`, jeton, corps);
    for (const n of [-1, 400]) expect((await poser({ le: dansJours(n), texte: 'Trop tard ou trop loin' })).corps.motif).toBe('Un rappel se pose à partir d\'aujourd\'hui, et dans un an au plus.');
    expect((await poser({ le: dansJours(2), texte: ' ' })).corps.motif).toBe('Un rappel dit en une phrase pourquoi rappeler : de trois à trois cents caractères.');
    expect((await poser({ le: dansJours(2), texte: 'Un mot' }, technique.jeton)).statut).toBe(403);
    const id = String((await poser({ le: dansJours(2), texte: 'Finalement non' })).corps.id);
    expect((await appeler('POST', `/console/rappels/${id}/clore`, support.jeton, { retire: true })).statut).toBe(200);
    expect((await histoire('?famille=echanges')).lignes.filter((l) => l.texte === 'Finalement non').map((l) => l.sorte).sort()).toEqual(['rappel', 'rappel_retire']);
  });

  it('un client rangé avec les tests ne revient plus dans la liste', async () => {
    const id = String((await appeler('POST', `/console/entreprises/${entreprise}/rappels`, support.jeton, { le: dansJours(0), texte: 'Un essai de l\'équipe' })).corps.id);
    const la = async () => (await accueil()).decider.some((l) => l.repere === `rappel:${entreprise}:${id}`);
    expect(await la()).toBe(true);
    await admin.query('insert into plateforme.organisation_test (entreprise, motif, le, par) values ($1, \'essai\', now(), $2)', [entreprise, direction.id]);
    expect(await la()).toBe(false);
    await admin.query('delete from plateforme.organisation_test where entreprise = $1', [entreprise]);
    await appeler('POST', `/console/rappels/${id}/clore`, support.jeton, { retire: true });
  });

  it('sa place à l\'accueil : aujourd\'hui, à la direction et au support, sous un repère qui ne dit pas ce qu\'il dit', () => {
    const l = { sorte: 'rappel' as const, ouvre: 'fiche' as const, entreprise: { id: 'e1', nom: 'Azur' }, id: 'r1', le: '2026-12-20', texte: 'Le virement', par: 'Nour', jours: 8 };
    expect([groupeDe(l, '2026-12-28'), graviteDe(l, '2026-12-28'), rolesDe(l), repereDe(l)]).toEqual(['aujourdhui', 2, ['direction', 'support'], 'rappel:e1:r1']);
  });
});

describe('qui attend de pouvoir entrer', () => {
  it('un membre freiné se dit, avec l\'heure où il pourra réessayer ; passée, plus rien', async () => {
    expect((await fiche()).freines).toEqual([]);
    for (let i = 0; i < 5; i++) await appeler('POST', '/connexion', undefined, { email, motDePasse: 'pas-le-bon', appareil: { nom: 'Poste', type: 'navigateur' } });
    const f = (await fiche()).freines;
    expect(f).toMatchObject([{ email, erreurs: 5 }]);
    expect(Date.parse(f[0]?.jusquAu ?? '')).toBeGreaterThan(horloge.getTime());
    await admin.query('update socle.tentative set attente_jusqu_au = $2 where cle = $1', [email, new Date(horloge.getTime() - 1000)]);
    expect((await fiche()).freines).toEqual([]);
    await admin.query('delete from socle.tentative where cle = $1', [email]);
  });
});

describe('ce que la base rend, lu prudemment', () => {
  it('une ligne illisible ne compte pas ; un montant repart dans sa devise ; la pièce mène à son écran', () => {
    const bon = { id: 'f1', le: '2026-12-22T09:00:00Z', curseur: '2026-12-22 09:00:00+00', famille: 'argent', sorte: 'facture', cote: 'systeme', qui: null, net: '47410', ht: '39000', decimales: 3, devise: 'TND', editeur: 'ed', piece: 'p1', numero: 'FAC-1' };
    const h = lireHistoire({ lignes: [bon, { ...bon, id: 'f2', famille: 'autre' }, { ...bon, id: 'm1', sorte: 'reglement', montant: '1250', decimales: 2, net: null }, 3], suite: true, comptes: { tout: 9, argent: 2 } });
    expect(h.lignes.map((l) => [l.id, l.net, l.ht, l.montant, typeof l.ecran])).toEqual([['f1', '47.410', '39.000', undefined, 'string'], ['m1', null, '390.00', '12.50', 'string']]);
    expect(JSON.stringify(h.lignes)).not.toMatch(/curseur|editeur|decimales/);
    expect([h.suite, h.comptes]).toEqual(['2026-12-22 09:00:00+00|m1', { tout: 9, echanges: 0, argent: 2, abonnement: 0, dossiers: 0, equipe: 0 }]);
    expect(lireHistoire(null)).toEqual({ lignes: [], suite: null, comptes: { tout: 0, echanges: 0, argent: 0, abonnement: 0, dossiers: 0, equipe: 0 } });
  });

  it('un curseur qu\'on n\'a pas écrit rend la première page ; un rappel ou un mot illisible ne se montre pas', () => {
    expect(pageDepuis('2026-12-22 09:00:00.123456+00|a01-b')).toBeNull();
    expect(pageDepuis('2026-12-22 09:00:00.123456+00|a01a2be87-c408')).toEqual({ le: '2026-12-22 09:00:00.123456+00', id: 'a01a2be87-c408' });
    for (const x of [undefined, '', 'hier|a1', '2026-12-22 09:00:00+00|A; drop']) expect(pageDepuis(x), String(x)).toBeNull();
    expect([lireRappels([{ id: 'r' }, null]), lireRappels('x')]).toEqual([[], []]);
    expect(lireACote({ epingle: { texte: '' }, freines: [{ email: 'a@b.tn' }] })).toEqual({ epingle: null, freines: [], habitude: null, paye: null });
  });
});
