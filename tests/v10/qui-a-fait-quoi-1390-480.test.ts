// Qui a fait quoi sur une pièce (1.390.480 ; constat 96 de la session des vidéos, 29/12/2026 ; base 0327 ; serveur/v10/qui.ts ; docs/equipe.md). La page de
// l'équipe promettait que chaque geste porte le nom de qui l'a fait, et l'historique d'une facture n'en montrait aucun. Ce que le serveur garantit :
//   - la création, l'émission, chaque envoi, chaque règlement et chaque fichier joint ont leur auteur, un seul, le vrai ;
//   - ce qu'on ne sait pas ne se devine pas, sauf quand une seule personne a touché la pièce ;
//   - la trace dit quel geste, jamais ce que la pièce contient ; et l'historique se lit par qui lit la pièce.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesPiecesJointes } from '../../serveur/v10/pieces-jointes.ts';
import { faitsDeLaPiece, routesQui } from '../../serveur/v10/qui.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Json = Record<string, unknown>;
type Objet = { collection: string; cle: string; contenu: Json; revision: number };
type Qui = { seul: string | null; gestes: { quoi: string; nom: string; le: string | null }[] };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() as Json };
}
let n = 0;
async function personne(nom: string) {
  const email = `qui-${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
  return { nom, email, jeton: String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton) };
}
const aujourdhui = new Date().toISOString().slice(0, 10);
const facture = (id: string) => ({ id, type: 'facture', number: '', status: 'brouillon', date: aujourdhui, clientId: 'c1', createdAt: 1,
  lines: [{ label: 'Pose', description: '', qty: 1, unit: 'u', unitPrice: 100, vatRate: 19 }], discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'DT', payments: [] });

async function magasin() {
  const nadia = await personne('Nadia Trabelsi'), karim = await personne('Karim Jlassi');
  const ent = String((await appeler('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
  await appeler('POST', '/moi/code', nadia.jeton, { methode: 'application' });
  const inviter = async (p: { email: string; jeton: string }, roles: string[]) => {
    const invitation = String((await appeler('POST', `/entreprises/${ent}/invitations`, nadia.jeton, { email: p.email, roles })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: invitation })).statut).toBe(200);
  };
  await inviter(karim, ['commercial']);
  const objet = async (collection: string, cle: string) => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, nadia.jeton)).corps.objets as Objet[]).find((o) => o.collection === collection && o.cle === cle);
  const poser = async (jeton: string, collection: string, contenu: Json) => {
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection, cle: contenu.id, rang: 1, revision: (await objet(collection, String(contenu.id)))?.revision ?? null, contenu }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  };
  const changer = async (jeton: string, collection: string, cle: string, plus: Json) => poser(jeton, collection, { ...(await objet(collection, cle))?.contenu, ...plus });
  await poser(nadia.jeton, 'clients', { id: 'c1', name: 'Chantier Ennasr' });
  const emettre = async (jeton: string, cle: string) => {
    const o = await objet('documents', cle);
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { document: o?.contenu, client: (await objet('clients', 'c1'))?.contenu, revision: o?.revision ?? null, rang: 1, netAPayer: '119.000' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  };
  const qui = async (partie: 'documents' | 'purchases', cle: string, jeton = nadia.jeton) => appeler('GET', `/entreprises/${ent}/dossier-v10/qui/${partie}/${cle}`, jeton);
  const lus = async (partie: 'documents' | 'purchases', cle: string) => {
    const r = await qui(partie, cle); expect(r.statut).toBe(200);
    const c = r.corps as unknown as Qui;
    return { seul: c.seul, de: Object.fromEntries(c.gestes.map((g) => [g.quoi, g.nom])), le: Object.fromEntries(c.gestes.map((g) => [g.quoi, g.le])) };
  };
  return { ent, nadia, karim, inviter, objet, poser, changer, emettre, qui, lus };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesV10(ctx), ...routesPiecesJointes(), ...routesQui()]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('qui a fait quoi sur une pièce (1.390.480)', () => {
  it('à deux sur la même facture, chaque geste a son auteur : créée, émise, envoyée, relancée, encaissée, jointe', async () => {
    const m = await magasin(), { nadia, karim, ent } = m;
    await m.poser(nadia.jeton, 'documents', facture('f0')); await m.emettre(nadia.jeton, 'f0');
    await m.poser(karim.jeton, 'documents', facture('f1'));
    // Une seule personne l'a touchée : ce que rien d'autre ne dit est d'elle.
    expect(await m.lus('documents', 'f1')).toMatchObject({ seul: 'Karim Jlassi', de: { creee: 'Karim Jlassi' } });
    await m.emettre(nadia.jeton, 'f1');
    const avant = Date.now();
    await m.changer(karim.jeton, 'documents', 'f1', { emails: [{ date: aujourdhui, to: 'client@exemple.tn', kind: 'facture' }] });
    await m.changer(karim.jeton, 'documents', 'f1', { reminders: [{ date: aujourdhui, level: 1, channel: 'telephone', note: 'rappelle lundi' }] });
    await m.changer(nadia.jeton, 'documents', 'f1', { payments: [{ id: 'p1', date: aujourdhui, amount: 50, method: 'especes', reference: '', note: '' }] });
    const pdf = await appeler('POST', `/entreprises/${ent}/pieces-jointes`, karim.jeton, { nom: 'bon signé.pdf', contenu: Buffer.from('%PDF-1.4\n%%EOF').toString('base64') });
    expect(pdf.statut).toBe(201);
    await m.changer(nadia.jeton, 'documents', 'f1', { attachments: [{ name: 'bon signé.pdf', file: pdf.corps.file, date: aujourdhui }] });
    const r = await m.lus('documents', 'f1');
    expect(r.de).toEqual({ creee: 'Karim Jlassi', emise: 'Nadia Trabelsi', 'envoi:0': 'Karim Jlassi', 'relance:0': 'Karim Jlassi', 'reglement:p1': 'Nadia Trabelsi', [`jointe:${pdf.corps.file}`]: 'Karim Jlassi' });
    // Deux personnes y ont touché : ce qui resterait inconnu ne se devine pas.
    expect(r.seul).toBe(null);
    expect(new Date(String(r.le['envoi:0'])).getTime()).toBeGreaterThanOrEqual(avant - 1000);
    // Un envoi annulé (« Annuler »), puis refait par quelqu'un d'autre au même rang : le dernier.
    await m.changer(karim.jeton, 'documents', 'f1', { emails: [] });
    await m.changer(nadia.jeton, 'documents', 'f1', { emails: [{ date: aujourdhui, to: '+21698123456', kind: 'facture', canal: 'whatsapp' }] });
    expect((await m.lus('documents', 'f1')).de['envoi:0']).toBe('Nadia Trabelsi');
    // La trace garde le geste, jamais ce que la pièce contient (ni adresse, ni montant).
    const traces = (await admin.query(`select apres from socle.audit where entreprise = $1 and geste = 'v10.piece.modifier' and apres ->> 'cle' = 'f1'`, [ent])).rows.map((x) => x.apres as Json);
    expect(traces.length).toBeGreaterThan(5);
    expect([...new Set(traces.flatMap((t) => Object.keys(t)))].sort()).toEqual(['cle', 'faits']);
    expect(traces.flatMap((t) => (t.faits as string[] | undefined) ?? [])).toEqual(expect.arrayContaining(['envoi:0', 'relance:0']));
  }, 60_000);

  it('un achat : qui l\'a saisi, qui l\'a réglé', async () => {
    const m = await magasin(), { nadia } = m;
    const ines = await personne('Ines Gharbi');
    await m.inviter(ines, ['comptabilite_interne']);
    await m.poser(nadia.jeton, 'suppliers', { id: 's1', name: 'Béton du Nord' });
    await m.poser(ines.jeton, 'purchases', { id: 'a1', kind: 'facture', supplierId: 's1', number: 'BN-12', date: aujourdhui, createdAt: 1, currency: 'DT', payments: [], attachments: [], withholdingRate: 0,
      lines: [{ label: 'Ciment', qty: 1, unitPrice: 100, vatRate: 19, destination: 'charge' }] });
    await m.changer(nadia.jeton, 'purchases', 'a1', { payments: [{ id: 'r1', date: aujourdhui, amount: 119, method: 'virement', reference: '', note: '' }] });
    expect((await m.lus('purchases', 'a1')).de).toEqual({ creee: 'Ines Gharbi', 'reglement:r1': 'Nadia Trabelsi' });
  }, 60_000);

  it('l\'historique se lit par qui lit la pièce, dans son entreprise seulement', async () => {
    const m = await magasin(), { nadia, karim, ent } = m;
    await m.poser(nadia.jeton, 'documents', facture('f1'));
    const caissier = await personne('Sami Ferchichi'), ailleurs = await personne('Leïla Ailleurs');
    await m.inviter(caissier, ['caissier']);
    expect((await m.qui('documents', 'f1', karim.jeton)).statut).toBe(200);
    // Un commercial ne lit pas les achats, un caissier ne lit pas les factures, une personne d'une autre entreprise ne lit rien.
    expect((await m.qui('purchases', 'a1', karim.jeton)).statut).toBe(403);
    expect((await m.qui('documents', 'f1', caissier.jeton)).statut).toBe(403);
    await appeler('POST', '/entreprises', ailleurs.jeton, { raisonSociale: 'Autre maison' });
    expect((await m.qui('documents', 'f1', ailleurs.jeton)).statut).toBe(404);
    const moi = (await appeler('GET', '/moi', ailleurs.jeton)).corps.id;
    await admin.query('begin');
    try {
      await admin.query(`select set_config('app.utilisateur', $1, true)`, [moi]);
      await expect(admin.query('select * from socle.qui_sur_la_piece($1, $2, $3)', [ent, 'documents', 'f1'])).rejects.toThrow(/pas membre de cette entreprise/);
    } finally { await admin.query('rollback'); }
    // Une pièce qui n'existe pas n'a rien à dire.
    expect((await m.qui('documents', 'inconnue')).corps).toEqual({ seul: null, gestes: [] });
  }, 60_000);

  it('ce qu\'un enregistrement ajoute se dit en mots courts, et rien quand rien ne s\'ajoute', () => {
    const vide = { id: 'x', number: '', status: 'brouillon', emails: [], reminders: [] };
    expect(faitsDeLaPiece(null, vide)).toEqual([]);
    expect(faitsDeLaPiece(vide, { ...vide, notes: 'autre' })).toEqual([]);
    expect(faitsDeLaPiece(vide, { ...vide, number: 'DEV-2026-004', emails: [{}, {}] })).toEqual(['emise', 'envoi:0', 'envoi:1']);
    expect(faitsDeLaPiece({ ...vide, emails: [{}] }, { ...vide, emails: [{}, {}], reminders: [{}] })).toEqual(['envoi:1', 'relance:0']);
    expect(faitsDeLaPiece(vide, { ...vide, status: 'annulée', withholdingCertificate: true, remindAfter: '2027-01-15' })).toEqual(['annulee', 'attestation', 'report']);
    expect(faitsDeLaPiece({ ...vide, status: 'annulée' }, { ...vide, status: 'annulée' })).toEqual([]);
    expect(faitsDeLaPiece(vide, null)).toEqual([]);
  });
});
