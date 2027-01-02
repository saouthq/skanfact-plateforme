// (1.390.320) Le lien du mois, pour un comptable qui n'est pas sur SkanFact (décidé avec Skander le 13/12/2026 ;
// docs/cadrage/00-les-trois-parcours.md § 4 ter ; base 0264). Ce que le serveur garantit :
//   - le lien d'un mois commencé ou fini ; ses fichiers se déposent avant la publication, jamais après ;
//   - publié, le jeton est rendu une fois (la base n'en garde que l'empreinte) ; le comptable, sans compte, voit le nom de
//     l'entreprise, le mois, la fin du lien et les fichiers, et télécharge un fichier ou tout (.zip) ; rien d'autre ;
//   - chaque ouverture se note, et la gérante la voit ; retiré, ou passé ses 30 jours, le lien ne s'ouvre plus ;
//   - une autre personne, ou le cabinet de l'entreprise, ne voit ni ne crée ses liens.

import { createHash } from 'node:crypto';
import path from 'node:path';
import zlib from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { LIMITE_LIEN, menageDesLiens, routesLienDuMois, zipRange } from '../../serveur/lien-du-mois.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesPiecesJointes } from '../../serveur/v10/pieces-jointes.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
let horloge = new Date('2026-12-16T10:00:00Z');
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST' | 'DELETE', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne() {
  const email = `lien-mois-${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `Amira ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  const ent = String((await appeler('POST', '/entreprises-essai', jeton)).corps.id);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  return { jeton, ent };
}
const b64 = (t: string | Buffer) => Buffer.from(t).toString('base64');
const PDF = Buffer.from('%PDF-1.4\n% la facture FAC-2026-118 de novembre\n%%EOF\n');
const CSV = 'Date;Pièce;Client;TTC\n03/11/2026;FAC-2026-118;Café du Port;1 191,000\n';

beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesV10(ctx), ...routesPiecesJointes(), ...routesLienDuMois(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('le lien du mois', () => {
  it('Amira crée le lien de novembre, y dépose ses exports, le publie ; son comptable l\'ouvre sans compte, et elle le voit', async () => {
    horloge = new Date('2026-12-16T10:00:00Z');
    const a = await personne();
    expect((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois`, a.jeton, { mois: '2027-01' })).statut).toBe(400);
    const id = String((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois`, a.jeton, { mois: '2026-11' })).corps.id);
    const deposer = (nom: string, type: string, contenu: string | Buffer) => appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/fichiers`, a.jeton, { nom, type, contenu: b64(contenu) });
    // Rien à envoyer tant qu'aucun fichier n'est déposé.
    expect((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/publier`, a.jeton)).statut).toBe(409);
    expect((await deposer('../etc/passwd', 'text/csv', CSV)).statut).toBe(400);
    { const r = await deposer('journal-ventes-2026-11.csv', 'text/csv', CSV); expect(r.statut, JSON.stringify(r.corps)).toBe(201); }
    expect((await deposer('FAC-2026-118_Cafe_du_Port.pdf', 'application/pdf', PDF)).statut).toBe(201);
    // Un lien pas encore publié ne s'ouvre pas, et ne se liste pas.
    expect(((await appeler('GET', `/entreprises/${a.ent}/liens-du-mois`, a.jeton)).corps.liens as unknown[])).toEqual([]);
    const pub = await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/publier`, a.jeton);
    expect(pub.statut).toBe(200);
    const jeton = String(pub.corps.jeton);
    expect(pub.corps.adresse).toBe(`/lien-du-mois/#${jeton}`);
    expect(pub.corps.expireLe).toBe('2027-01-15T10:00:00.000Z');
    // La base ne garde que l'empreinte.
    expect((await admin.query('select count(*)::int n from socle.lien_du_mois where jeton_empreinte = $1', [jeton])).rows[0].n).toBe(0);
    // Publié, il ne reçoit plus rien.
    expect((await deposer('autre.csv', 'text/csv', CSV)).statut).toBe(409);
    expect((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/publier`, a.jeton)).statut).toBe(409);

    // Le comptable, sans compte, une demi-heure plus tard : la liste, puis un fichier, puis tout.
    horloge = new Date('2026-12-16T10:30:00Z');
    const vue = await appeler('POST', '/lien-du-mois', undefined, { jeton });
    expect(vue.statut).toBe(200);
    expect(Object.keys(vue.corps).sort()).toEqual(['entreprise', 'expireLe', 'fichiers', 'mois', 'publieLe']);
    expect(vue.corps.mois).toBe('2026-11');
    expect(vue.corps.fichiers).toEqual([
      { nom: 'FAC-2026-118_Cafe_du_Port.pdf', type: 'application/pdf', taille: PDF.length, achat: false },
      { nom: 'journal-ventes-2026-11.csv', type: 'text/csv', taille: Buffer.byteLength(CSV), achat: false },
    ]);
    const un = await appeler('POST', '/lien-du-mois/fichier', undefined, { jeton, nom: 'journal-ventes-2026-11.csv' });
    expect(Buffer.from(String(un.corps.contenu), 'base64').toString('utf8')).toBe(CSV);
    expect((await appeler('POST', '/lien-du-mois/fichier', undefined, { jeton, nom: 'absent.csv' })).statut).toBe(404);
    const tout = await appeler('POST', '/lien-du-mois/fichier', undefined, { jeton });
    expect(tout.corps.type).toBe('application/zip');
    const zip = Buffer.from(String(tout.corps.contenu), 'base64');
    expect(zip.includes(PDF)).toBe(true);
    expect(zip.includes(Buffer.from(CSV))).toBe(true);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
    expect(zip.readUInt16LE(zip.length - 12)).toBe(2);

    // Amira voit chaque ouverture, la plus récente d'abord.
    const lus = await appeler('GET', `/entreprises/${a.ent}/liens-du-mois`, a.jeton);
    expect(lus.statut, JSON.stringify(lus.corps)).toBe(200);
    const liens = lus.corps.liens as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(liens).toHaveLength(1);
    expect(liens[0]).toMatchObject({ mois: '2026-11', fichiers: 2, retireLe: null, expireLe: '2027-01-15T10:00:00.000Z' });
    expect(liens[0]?.ouvertures.map((o: { quoi: string | null }) => o.quoi)).toEqual(['*', 'journal-ventes-2026-11.csv', null]);
    expect(liens[0]?.ouvertures[0].le).toBe('2026-12-16T10:30:00.000Z');

    // Passé ses 30 jours, il ne s'ouvre plus.
    horloge = new Date('2027-01-15T10:00:01Z');
    expect((await appeler('POST', '/lien-du-mois', undefined, { jeton })).statut).toBe(404);
    expect((await appeler('POST', '/lien-du-mois/fichier', undefined, { jeton })).statut).toBe(404);
    // (1.390.323) Le ménage de l'heure : ses fichiers s'effacent ; le lien et ses ouvertures restent pour la gérante. Un lien
    // commencé et jamais publié depuis plus d'un jour s'efface ; celui d'il y a une heure attend encore.
    const brouillon = async (avant: string) => String((await admin.query(`insert into socle.lien_du_mois (entreprise, mois, jeton_empreinte, cree_par, cree_le, expire_le)
      select entreprise, '2026-12', md5(random()::text), cree_par, $2::timestamptz - $3::interval, $2::timestamptz + interval '29 days' from socle.lien_du_mois where id = $1 returning id`,
    [id, horloge.toISOString(), avant])).rows[0].id);
    const vieux = await brouillon('2 days'), recent = await brouillon('1 hour');
    const fait = await menageDesLiens(ctx);
    expect(fait.fichiers).toBeGreaterThanOrEqual(2);
    expect(fait.brouillons).toBeGreaterThanOrEqual(1);
    expect((await admin.query('select count(*)::int n from socle.lien_du_mois_fichier where lien = $1', [id])).rows[0].n).toBe(0);
    expect((await admin.query('select id from socle.lien_du_mois where id = any($1::uuid[]) order by id', [[id, vieux, recent]])).rows.map((r) => r.id).sort()).toEqual([id, recent].sort());
    expect((await admin.query('select count(*)::int n from socle.lien_du_mois_ouverture where lien = $1', [id])).rows[0].n).toBe(3);
  });

  it('retiré d\'un geste, il ne s\'ouvre plus et ses fichiers s\'effacent ; personne d\'autre n\'y touche', async () => {
    horloge = new Date('2026-12-16T10:00:00Z');
    const a = await personne(), b = await personne();
    const id = String((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois`, a.jeton, { mois: '2026-12' })).corps.id);
    await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/fichiers`, a.jeton, { nom: 'journal.csv', type: 'text/csv', contenu: b64(CSV) });
    const jeton = String((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/publier`, a.jeton)).corps.jeton);
    // Une autre personne : ni la liste, ni le retrait, ni un dépôt, ni une création chez Amira.
    expect((await appeler('GET', `/entreprises/${a.ent}/liens-du-mois`, b.jeton)).statut).toBeGreaterThanOrEqual(403);
    expect((await appeler('DELETE', `/entreprises/${a.ent}/liens-du-mois/${id}`, b.jeton)).statut).toBeGreaterThanOrEqual(403);
    expect((await appeler('DELETE', `/entreprises/${b.ent}/liens-du-mois/${id}`, b.jeton)).statut).toBe(404);
    expect((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois`, b.jeton, { mois: '2026-11' })).statut).toBeGreaterThanOrEqual(403);
    expect((await appeler('POST', '/lien-du-mois', undefined, { jeton })).statut).toBe(200);
    expect((await appeler('DELETE', `/entreprises/${a.ent}/liens-du-mois/${id}`, a.jeton)).statut).toBe(200);
    expect((await appeler('POST', '/lien-du-mois', undefined, { jeton })).statut).toBe(404);
    expect((await admin.query('select count(*)::int n from socle.lien_du_mois_fichier where lien = $1', [id])).rows[0].n).toBe(0);
    expect(((await appeler('GET', `/entreprises/${a.ent}/liens-du-mois`, a.jeton)).corps.liens as { retireLe: string | null }[])[0]?.retireLe).toBe('2026-12-16T10:00:00.000Z');
    // Un jeton inventé : la même réponse qu'un lien retiré.
    expect((await appeler('POST', '/lien-du-mois', undefined, { jeton: 'x'.repeat(43) })).corps.motif).toBe((await appeler('POST', '/lien-du-mois', undefined, { jeton })).corps.motif);
  });

  it('(1.390.470) un papier d\'achat se nomme, il ne se recopie pas ; celui d\'une autre entreprise est refusé ; retiré le jour même, il quitte le lien', async () => {
    horloge = new Date('2026-12-16T10:00:00Z');
    const a = await personne(), b = await personne(), STEG = Buffer.from('%PDF-1.4\n% la facture STEG-884512\n%%EOF\n');
    const joindre = async (x: { jeton: string; ent: string }, nom: string, contenu: Buffer) => String((await appeler('POST', `/entreprises/${x.ent}/pieces-jointes`, x.jeton, { nom, contenu: b64(contenu) })).corps.file);
    const steg = await joindre(a, 'facture.pdf', STEG), erreur = await joindre(a, 'mauvais.pdf', PDF), chezB = await joindre(b, 'secret.pdf', PDF);
    const id = String((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois`, a.jeton, { mois: '2026-11' })).corps.id);
    const nommer = (nom: string, corps: Record<string, unknown>) => appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/fichiers`, a.jeton, { nom, ...corps });
    expect((await nommer('Achat_STEG-884512.pdf', { piece: steg })).statut).toBe(201);
    expect((await nommer('Achat_erreur.pdf', { piece: erreur })).statut).toBe(201);
    // Ni la pièce d'une autre entreprise, ni les deux à la fois, ni rien.
    expect((await nommer('Achat_autre.pdf', { piece: chezB })).statut).toBe(404);
    expect((await nommer('Achat_deux.pdf', { piece: steg, type: 'application/pdf', contenu: b64(PDF) })).statut).toBe(400);
    expect((await nommer('Achat_rien.pdf', {})).statut).toBe(400);
    // La base le refuse aussi d'elle-même, quel que soit le chemin.
    await expect(admin.query(`insert into socle.lien_du_mois_fichier (lien, entreprise, nom, type, piece) values ($1, $2, 'x.pdf', 'application/pdf', $3)`, [id, a.ent, chezB])).rejects.toThrow('lien_du_mois_fichier_piece');
    // Le lien ne garde aucune copie.
    expect((await admin.query('select nom, contenu is null sans, piece from socle.lien_du_mois_fichier where lien = $1 order by nom', [id])).rows)
      .toEqual([{ nom: 'Achat_erreur.pdf', sans: true, piece: erreur }, { nom: 'Achat_STEG-884512.pdf', sans: true, piece: steg }]);
    const jeton = String((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/publier`, a.jeton)).corps.jeton);
    const fichiers = async () => (await appeler('POST', '/lien-du-mois', undefined, { jeton })).corps.fichiers;
    expect(await fichiers()).toEqual([{ nom: 'Achat_erreur.pdf', type: 'application/pdf', taille: PDF.length, achat: true }, { nom: 'Achat_STEG-884512.pdf', type: 'application/pdf', taille: STEG.length, achat: true }]);
    expect(Buffer.from(String((await appeler('POST', '/lien-du-mois/fichier', undefined, { jeton, nom: 'Achat_STEG-884512.pdf' })).corps.contenu), 'base64').equals(STEG)).toBe(true);
    expect(((await appeler('GET', `/entreprises/${a.ent}/liens-du-mois`, a.jeton)).corps.liens as { taille: number; fichiers: number }[])[0]).toMatchObject({ fichiers: 2, taille: STEG.length + PDF.length });
    // Joint par erreur et retiré le jour même : le comptable ne le voit plus.
    expect((await appeler('DELETE', `/entreprises/${a.ent}/pieces-jointes/${erreur}`, a.jeton)).corps.efface).toBe(true);
    expect((await fichiers() as { nom: string }[]).map((f) => f.nom)).toEqual(['Achat_STEG-884512.pdf']);
    const zip = Buffer.from(String((await appeler('POST', '/lien-du-mois/fichier', undefined, { jeton })).corps.contenu), 'base64');
    expect([zip.includes(STEG), zip.readUInt16LE(zip.length - 12)]).toEqual([true, 1]);
    // Le lien retiré, l'entreprise garde son papier.
    expect((await appeler('DELETE', `/entreprises/${a.ent}/liens-du-mois/${id}`, a.jeton)).statut).toBe(200);
    expect((await admin.query('select count(*)::int n from socle.piece_jointe where id = $1', [steg])).rows[0].n).toBe(1);
  });

  it('(1.390.470) les papiers comptent dans la place du lien : à soixante mégaoctets, le suivant est refusé', async () => {
    horloge = new Date('2026-12-16T10:00:00Z');
    const a = await personne(), DIX = 10 * 1048576;
    // Un papier de dix mégaoctets, nommé six fois : la place est prise, sans copier un octet.
    const gros = String((await admin.query(`insert into socle.piece_jointe (entreprise, nom, type, taille, contenu, empreinte, depose_par)
      select $1, 'scan.pdf', 'application/pdf', $2::int, decode(repeat('20', $2::int), 'hex'), repeat('0', 64), l.utilisateur from socle.membre l where l.entreprise = $1 limit 1 returning id`, [a.ent, DIX])).rows[0].id);
    const petit = String((await appeler('POST', `/entreprises/${a.ent}/pieces-jointes`, a.jeton, { nom: 'petit.pdf', contenu: b64(PDF) })).corps.file);
    const id = String((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois`, a.jeton, { mois: '2026-11' })).corps.id);
    const nommer = (nom: string, piece: string) => appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/fichiers`, a.jeton, { nom, piece });
    for (let i = 1; i <= LIMITE_LIEN / DIX; i++) expect((await nommer(`Achat_${i}.pdf`, gros)).statut).toBe(201);
    const trop = await nommer('Achat_7.pdf', petit);
    expect([trop.statut, trop.corps.motif]).toEqual([413, 'Les fichiers de ce lien dépassent 60 Mo : le lien ne les reçoit pas.']);
  });

  it('(1.390.324) envoyé par le serveur à l\'adresse du comptable : le lien seul ; sans relais ou refusé, rien n\'est publié', async () => {
    horloge = new Date('2026-12-16T10:00:00Z');
    const a = await personne();
    const lienPret = async () => {
      const id = String((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois`, a.jeton, { mois: '2026-11' })).corps.id);
      await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/fichiers`, a.jeton, { nom: 'journal.csv', type: 'text/csv', contenu: b64(CSV) });
      return id;
    };
    const publie = async (id: string) => (await admin.query('select publie_le, envoye_a from socle.lien_du_mois where id = $1', [id])).rows[0] as { publie_le: Date | null; envoye_a: string | null };
    // Sans relais d'e-mails : refusé, et le lien attend toujours.
    const sans = await lienPret();
    const r0 = await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${sans}/publier`, a.jeton, { email: 'cabinet.karim@exemple.tn' });
    expect(r0.statut).toBe(409);
    expect((await publie(sans)).publie_le).toBeNull();
    // Avec un relais : le message part, puis le lien se publie.
    const partis: { a: string; objet: string; texte: string }[] = [];
    let refuser = false;
    // (B13) Combien de connexions à la base la demande tient pendant que le relais répond.
    const tenues: number[] = [];
    ctx.courriel = { envoi: { envoyer: async (c) => { tenues.push(pool.totalCount - pool.idleCount); if (refuser) throw new Error('relais'); partis.push(c); } }, adresse: () => 'https://app.exemple.tn' };
    try {
      const id = await lienPret();
      const r = await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/publier`, a.jeton, { email: ' Cabinet.Karim@exemple.tn ' });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
      expect(r.corps.envoyeA).toBe('cabinet.karim@exemple.tn');
      expect(partis).toHaveLength(1);
      const m = partis[0] as { a: string; objet: string; texte: string };
      expect(m.a).toBe('cabinet.karim@exemple.tn');
      expect(m.texte).toContain(`https://app.exemple.tn/lien-du-mois/#${String(r.corps.jeton)}`);
      expect(m.texte).toContain('jusqu\'au 15/01/2027');
      // Le lien seul : ni l'entreprise, ni la personne, ni le mois.
      expect(`${m.objet} ${m.texte}`).not.toMatch(/Amira|novembre|2026-11|journal\.csv/);
      const liste = (await appeler('GET', `/entreprises/${a.ent}/liens-du-mois`, a.jeton)).corps.liens as { id: string; envoyeA: string | null; envoyeLe: string | null }[];
      expect(liste.find((l) => l.id === id)).toMatchObject({ envoyeA: 'cabinet.karim@exemple.tn', envoyeLe: '2026-12-16T10:00:00.000Z' });
      // Le relais refuse : rien n'est publié, la gérante le lit.
      refuser = true;
      const autre = await lienPret();
      const r2 = await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${autre}/publier`, a.jeton, { email: 'cabinet.karim@exemple.tn' });
      expect(r2.statut).toBe(502);
      expect((await publie(autre)).publie_le).toBeNull();
      expect(tenues, 'la base n\'attend pas le relais').toEqual([0, 0]);
    } finally { delete ctx.courriel; }
  });

  it('deux clics ensemble sur « Publier » : un seul lien, et c\'est lui qui s\'ouvre', async () => {
    horloge = new Date('2026-12-16T10:00:00Z');
    const a = await personne();
    const id = String((await appeler('POST', `/entreprises/${a.ent}/liens-du-mois`, a.jeton, { mois: '2026-11' })).corps.id);
    await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/fichiers`, a.jeton, { nom: 'journal.csv', type: 'text/csv', contenu: b64(CSV) });
    // Les deux demandes se vérifient l'une et l'autre avant que la première n'écrive : la ligne est tenue pendant ce temps.
    const tient = new pg.Client({ connectionString: inject('pgAdmin') });
    await tient.connect();
    let reponses: Awaited<ReturnType<typeof appeler>>[];
    try {
      await tient.query('begin');
      await tient.query('select 1 from socle.lien_du_mois where id = $1 for update', [id]);
      const deux = [1, 2].map(() => appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/publier`, a.jeton));
      await expect.poll(async () => (await admin.query(`select count(*)::int n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query like 'update socle.lien_du_mois%'`)).rows[0].n as number).toBe(2);
      await tient.query('commit');
      reponses = await Promise.all(deux);
    } finally { await tient.end(); }
    const publie = reponses.find((x) => x.statut === 200), refuse = reponses.find((x) => x.statut !== 200);
    expect([publie?.statut, refuse?.statut, refuse?.corps.motif]).toEqual([200, 409, (await appeler('POST', `/entreprises/${a.ent}/liens-du-mois/${id}/publier`, a.jeton)).corps.motif]);
    const empreinte = createHash('sha256').update(String(publie?.corps.jeton)).digest('hex');
    expect((await admin.query('select to_jsonb(l)::text t from socle.lien_du_mois l where id = $1', [id])).rows[0]?.t).toContain(empreinte);
  });

  it('le .zip se relit : chaque fichier à sa place, son nom en UTF-8, son contenu intact', () => {
    const f = [{ nom: 'écritures-2026-11.csv', contenu: Buffer.from('Journal;Pièce\nVE;FAC-1\n') }, { nom: 'b.pdf', contenu: PDF }];
    const z = zipRange(f, new Date('2026-12-16T10:00:00Z'));
    let p = 0;
    for (const x of f) {
      expect(z.readUInt32LE(p)).toBe(0x04034b50);
      const lg = z.readUInt16LE(p + 26), taille = z.readUInt32LE(p + 18);
      expect(z.subarray(p + 30, p + 30 + lg).toString('utf8')).toBe(x.nom);
      const contenu = z.subarray(p + 30 + lg, p + 30 + lg + taille);
      expect(contenu.equals(x.contenu)).toBe(true);
      expect(z.readUInt32LE(p + 14)).toBe(zlib.crc32(x.contenu));
      p += 30 + lg + taille;
    }
    expect(z.readUInt32LE(p)).toBe(0x02014b50);
  });
});
