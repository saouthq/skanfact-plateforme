// Reporter ou confier une ligne de l'accueil (1.390.473 ; 0319) : chacun sur ce qu'IL y lit, jamais sur ce qui empêche
// quelqu'un de travailler ; reportée, elle quitte la liste et son compte jusqu'à son jour ; confiée, elle porte le nom de qui
// s'en occupe, et cette personne la lit ; chaque geste entre au journal.
import fs from 'node:fs';
import os from 'node:os';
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
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const MDP = 'Un-bon-mot-de-passe', k = Date.now().toString(36);
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
// Le fichier de la veille : absent, sauf quand un essai la fait se taire.
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'taches-')), veille = path.join(dossier, 'veille.json');
let app: FastifyInstance;
type Obj = Record<string, unknown>;
type Ligne = { sorte: string; repere: string; gravite: number; reportMax: string | null; groupe: string; a: { id: string; nom: string } | null; report: { au: string; par: string } | null; entreprise?: { id: string }; demande?: { id: string } };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj & { motif?: string } }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const email = `taches-${prenom}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Tâches`, motDePasse: MDP });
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
let direction: Awaited<ReturnType<typeof membre>>, support: typeof direction, technique: typeof direction, client: string, entreprise: string, jour: string;
const accueil = async (jeton: string) => (await appeler('GET', '/console/accueil', jeton)).corps as { decider: Ligne[]; reportees: Ligne[]; equipe: { id: string; confiees: number; suivies: number; vu: string | null }[]; tableau: Obj };
const laLigne = async (jeton: string, sorte = 'essai_sans_usage') => (await accueil(jeton)).decider.find((l) => l.sorte === sorte && l.entreprise?.id === entreprise);
const reporter = (jeton: string, repere: string, au: string | null, motif?: string) => appeler('POST', '/console/taches/reporter', jeton, { repere, au, ...(motif ? { motif } : {}) });
const confier = (jeton: string, repere: string, membre_: string | null) => appeler('POST', '/console/taches/confier', jeton, { repere, membre: membre_ });
const auJournal = async (geste: string) => (await admin.query('select geste, entreprise, motif, avant, apres from plateforme.geste_console where geste = $1 and qui = any($2) order by le desc', [geste, [direction.id, support.id, technique.id]])).rows as Obj[];

beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille })]);
  await app.ready();
  direction = await membre('Skander', 'direction'); support = await membre('Nour', 'support'); technique = await membre('Anis', 'technique');
  const email = `taches-client-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: 'Salma Cliente', motDePasse: MDP });
  client = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  entreprise = String((await appeler('POST', '/entreprises', client, { raisonSociale: `Boulangerie des Tâches ${k}` })).corps.id);
  // Son essai finit après-demain, et rien n'a été créé : une ligne d'« Aujourd'hui », pour la direction et le support.
  jour = aujourdhuiATunis(horloge);
  await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date where entreprise = $1', [entreprise, plusJours(jour, 2)]);
}, 120_000);
afterAll(async () => {
  await admin.query('delete from plateforme.console_tache where confiee_a = any($1) or reportee_par = any($1)', [[direction.id, support.id, technique.id]]);
  await app.close(); await admin.end(); await pool.end();
  fs.rmSync(dossier, { recursive: true, force: true });
});

describe('reporter une ligne de l\'accueil', () => {
  it('elle quitte la liste et son compte, attend dans « Reportées », et revient seule à son jour ; le journal le garde, sur la fiche du client', async () => {
    const l = await laLigne(support.jeton), avant = (await accueil(support.jeton)).decider.length;
    expect(l).toMatchObject({ groupe: 'aujourdhui', gravite: 2, reportMax: plusJours(jour, 30), report: null, a: null });
    const demain = plusJours(jour, 1);
    expect((await reporter(support.jeton, l?.repere ?? '', demain)).statut).toBe(200);
    const apres = await accueil(support.jeton);
    expect([apres.decider.length, apres.decider.some((x) => x.repere === l?.repere)]).toEqual([avant - 1, false]);
    expect(apres.reportees.find((x) => x.repere === l?.repere)?.report).toEqual({ au: demain, par: 'Nour Tâches' });
    // La même liste pour toute l'équipe : la direction ne la relit pas non plus.
    expect(await laLigne(direction.jeton)).toBeUndefined();
    expect((await auJournal('tache.reportee'))[0]).toEqual({ geste: 'tache.reportee', entreprise, motif: 'reportée depuis l\'accueil', avant: { repere: l?.repere, au: null }, apres: { repere: l?.repere, au: demain } });
    const histoire = (await appeler('GET', `/console/journal?entreprise=${entreprise}`, direction.jeton)).corps as { lignes?: { geste: string }[] };
    expect(JSON.stringify(histoire)).toContain('tache.reportee');
    // Son jour arrivé, elle est revenue sans qu'on y touche ; l'histoire du report reste au journal.
    await admin.query('update plateforme.console_tache set reportee_au = $2::date where repere = $1', [l?.repere, jour]);
    expect(await laLigne(direction.jeton)).toMatchObject({ report: null });
    await admin.query('update plateforme.console_tache set reportee_au = $2::date where repere = $1', [l?.repere, demain]);
    // Remise dans la liste, avec le mot qu'on laisse ; deux fois, c'est refusé.
    expect((await reporter(direction.jeton, l?.repere ?? '', null, 'elle a rappelé')).statut).toBe(200);
    expect(await laLigne(support.jeton)).toBeDefined();
    expect((await auJournal('tache.reprise'))[0]).toMatchObject({ motif: 'elle a rappelé' });
    expect([await reporter(direction.jeton, l?.repere ?? '', null)].map((r) => [r.statut, r.corps.motif])).toEqual([[403, 'Cette ligne n\'était pas reportée.']]);
  });

  it('demain au plus tôt, trente jours au plus ; jamais une ligne qu\'on ne lit pas, ni une qui n\'existe pas', async () => {
    const r = (await laLigne(direction.jeton))?.repere ?? '';
    for (const au of [jour, plusJours(jour, -1)]) expect([(await reporter(direction.jeton, r, au)).statut, (await reporter(direction.jeton, r, au)).corps.motif]).toEqual([403, 'Une ligne se reporte à demain au plus tôt, et dans trente jours au plus.']);
    expect((await reporter(direction.jeton, r, plusJours(jour, 31))).corps.motif).toMatch(/^Cette ligne ne se reporte pas après le /);
    // La technique ne lit aucune donnée de client : la ligne d'un client n'est pas dans sa liste, elle ne la reporte pas.
    for (const [qui, repere] of [[technique.jeton, r], [direction.jeton, 'en_retard:nexiste:pas']] as const) {
      const x = await reporter(qui, repere, plusJours(jour, 1));
      expect([x.statut, x.corps.motif]).toEqual([403, 'Cette ligne n\'est plus dans ta liste : elle vient d\'être réglée. Relis l\'accueil.']);
    }
    expect((await appeler('POST', '/console/taches/reporter', direction.jeton, { repere: 'Boulangerie El Fourn', au: null })).statut).toBe(400);
    expect((await reporter(client, r, plusJours(jour, 1))).statut).toBe(401);
  });

  it('une demande urgente ne se reporte pas : ni à l\'écran, ni par la base ; une veille qui se tait non plus', async () => {
    const d = String((await admin.query('insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le, priorite) select $1, m.utilisateur, \'application\', \'La caisse est arrêtée\', now(), \'urgente\' from socle.membre m where m.entreprise = $1 limit 1 returning id', [entreprise])).rows[0].id);
    await admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) select $1, \'client\', m.utilisateur, \'Bonjour\', now() from socle.membre m where m.entreprise = $2 limit 1', [d, entreprise]);
    const l = await laLigne(support.jeton, 'support');
    expect(l).toMatchObject({ groupe: 'maintenant', gravite: 0, reportMax: null, repere: `support:${d}` });
    const r = await reporter(support.jeton, l?.repere ?? '', plusJours(jour, 1));
    // La même règle qu'au Support (0323) : on lui répond d'abord.
    expect([r.statut, r.corps.motif]).toEqual([403, 'Une demande urgente attend ta réponse : écris-lui un mot avant de la reporter.']);
    fs.writeFileSync(veille, '{}');
    const tue = new Date(horloge.getTime() - 10 * 60_000);
    fs.utimesSync(veille, tue, tue);
    const v = (await accueil(direction.jeton)).decider.find((x) => x.sorte === 'veille_silencieuse');
    expect(v).toMatchObject({ groupe: 'maintenant', gravite: 0, reportMax: null });
    const s = await reporter(direction.jeton, v?.repere ?? '', plusJours(jour, 1));
    fs.rmSync(veille);
    expect([s.statut, s.corps.motif]).toEqual([403, 'Ce qui empêche quelqu\'un de travailler ne se reporte pas.']);
  });
});

describe('confier une ligne de l\'accueil', () => {
  it('à quelqu\'un qui la lit : elle porte son nom, et compte dans ce qu\'il fait ; reprise à soi, puis à personne', async () => {
    const r = (await laLigne(direction.jeton))?.repere ?? '';
    const de = async (id: string) => (await accueil(direction.jeton)).equipe.find((m) => m.id === id);
    const avant = Number((await de(support.id))?.confiees);
    expect((await confier(direction.jeton, r, support.id)).statut).toBe(200);
    expect((await laLigne(support.jeton))?.a).toEqual({ id: support.id, nom: 'Nour Tâches' });
    expect((await de(support.id))?.confiees).toBe(avant + 1);
    expect((await auJournal('tache.confiee'))[0]).toMatchObject({ entreprise, motif: 'confiée depuis l\'accueil', avant: { repere: r, a: null }, apres: { repere: r, a: 'Nour Tâches' } });
    // Reportée, elle garde son nom ; confiée une seconde fois à la même personne, rien ne s'écrit.
    await reporter(support.jeton, r, plusJours(jour, 1));
    expect((await accueil(support.jeton)).reportees.find((x) => x.repere === r)?.a?.nom).toBe('Nour Tâches');
    const n = (await auJournal('tache.confiee')).length;
    expect((await confier(direction.jeton, r, support.id)).statut).toBe(200);
    expect((await auJournal('tache.confiee')).length).toBe(n);
    await reporter(support.jeton, r, null);
    expect((await confier(support.jeton, r, null)).statut).toBe(200);
    expect((await laLigne(direction.jeton))?.a).toBeNull();
    // La dernière visite de chacun : la direction seule la lit.
    expect((await de(support.id))?.vu).toMatch(/^\d{4}-/);
    expect((await accueil(support.jeton)).equipe.every((m) => m.vu === null)).toBe(true);
  });

  it('jamais à qui ne la lit pas ; une demande de support se confie par son suivi, et garde toujours quelqu\'un', async () => {
    const r = (await laLigne(direction.jeton))?.repere ?? '';
    for (const id of [technique.id, '01a00000-0000-7000-8000-000000000009']) {
      const x = await confier(direction.jeton, r, id);
      expect([x.statut, x.corps.motif]).toEqual([403, 'Cette personne ne lit pas cette ligne sur son accueil : confie-la à quelqu\'un dont le rôle l\'ouvre.']);
    }
    const d = await laLigne(direction.jeton, 'support');
    expect((await confier(direction.jeton, d?.repere ?? '', support.id)).statut).toBe(200);
    expect((await admin.query('select suivie_par from plateforme.demande_support where id = $1', [d?.demande?.id])).rows[0].suivie_par).toBe(support.id);
    expect((await laLigne(direction.jeton, 'support'))?.a?.id).toBe(support.id);
    expect((await admin.query('select count(*)::int n from plateforme.console_tache where repere = $1', [d?.repere])).rows[0].n).toBe(0);
    expect((await confier(direction.jeton, d?.repere ?? '', null)).corps.motif).toBe('Une demande de support garde toujours quelqu\'un : confie-la à un autre membre.');
  });
});

describe('le pouls du service (0318)', () => {
  it('les trois rôles le lisent : quarante-huit demi-heures, l\'état d\'en ce moment ; un client, jamais', async () => {
    for (const m of [direction, support, technique]) {
      const r = await appeler('GET', '/console/pouls', m.jeton);
      expect(r.statut).toBe(200);
      expect(r.corps.demi as unknown[]).toHaveLength(48);
      // Aucune veille sur ce serveur d'essai : « non mesuré », jamais « bon » (C2).
      expect(r.corps.service).toEqual({ etat: 'non_mesure', raison: 'pas_de_veille' });
    }
    expect((await appeler('GET', '/console/pouls', client)).statut).toBe(401);
  });

  it('un incident ouvert s\'y lit par les trois rôles, le plus grave d\'abord ; clos, il n\'y est plus ; l\'accueil du support, lui, ne le liste pas', async () => {
    const ouvrir = async (titre: string, gravite: string) => String((await appeler('POST', '/console/service/incidents', technique.jeton, { titre, gravite, fiche: null, public: null, motif: 'essai du pouls' })).corps.id);
    const lus = async (jeton: string) => ((await appeler('GET', '/console/pouls', jeton)).corps.incidents as { id: string; titre: string; gravite: string; public: boolean; ref: string }[]);
    const avant = (await lus(direction.jeton)).map((i) => i.id);
    const petit = await ouvrir('Les relances partent en retard', 'mineur'), gros = await ouvrir('La base ne répond plus', 'critique');
    try {
      for (const m of [direction, support, technique]) {
        const l = (await lus(m.jeton)).filter((i) => !avant.includes(i.id));
        expect(l.map((i) => [i.id, i.titre, i.gravite, i.public])).toEqual([[gros, 'La base ne répond plus', 'critique', false], [petit, 'Les relances partent en retard', 'mineur', false]]);
        expect(l[0]?.ref).toMatch(/^INC-\d{4}-\d+$/);
      }
      const lignes = async (jeton: string) => ((await accueil(jeton)).decider as { sorte: string; id?: string }[]).filter((l) => l.sorte === 'incident').map((l) => l.id);
      expect((await lignes(technique.jeton)).filter((id) => id === gros || id === petit)).toEqual([gros, petit]);
      expect(await lignes(support.jeton)).toEqual([]);
    } finally {
      for (const id of [petit, gros]) await appeler('POST', `/console/service/incidents/${id}/clore`, technique.jeton, { fin: horloge.toISOString(), effet: 'Aucun effet chez un client.', cause: 'Un essai du pouls.', change: 'Rien à changer.', suites: [], motif: 'compte rendu écrit' });
    }
    expect((await lus(direction.jeton)).map((i) => i.id)).toEqual(avant);
  });
});
