// 1.390.241 (essai A du 26/10/2028) — Qui voit le stock sans lire les ventes ni les achats (le magasinier, le caissier ; le
// commercial pour les achats) lisait un stock qui ne les retranchait pas : Chauffe-eau 5 chez le magasinier, 1 chez la
// gérante, et son comptage devenait un faux écart. Il reçoit de ces pièces ce que le stock en lit (date, numéro, état,
// article, quantité), sans client, fournisseur, prix ni total ; et le même moteur lui donne le même stock.
import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Objet = { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number };
let n = 0;
async function personne(prenom: string) {
  const email = `droits-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton };
}

// Une entreprise avec un peu de tout, et une personne par rôle.
async function entreprise() {
  const proprio = await personne('Nadia');
  const ent = String((await appeler('POST', '/entreprises', proprio.jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
  await appeler('POST', '/moi/code', proprio.jeton, { methode: 'application' });
  const membres: Record<string, { jeton: string }> = {};
  for (const role of ['magasinier', 'comptabilite_interne', 'commercial']) {
    const p = await personne(role);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, proprio.jeton, { email: p.email, roles: [role] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv });
    // La paie demande le code du téléphone.
    if (role === 'paie') await appeler('POST', '/moi/code', p.jeton, { methode: 'application' });
    membres[role] = p;
  }
  const lire = async (jeton: string, depuis = '') => (await appeler('GET', `/entreprises/${ent}/dossier-v10${depuis}`, jeton)).corps as { objets: Objet[]; droits: { cachees: string[]; lectureSeule: string[]; ecrivables: string[]; tout: boolean; responsable: boolean }; marque: string; profil: string; partiel?: boolean };
  const envoyer = (jeton: string, changements: unknown[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
  await lire(proprio.jeton);
  expect((await envoyer(proprio.jeton, [
    { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unitPrice: 21 } },
    { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Sami Trabelsi', cin: '01234567' } },
    { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte' } },
    { collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: { smig: 528 } },
    { collection: '_racine', cle: 'counters', rang: null, revision: null, contenu: {} },
  ])).statut).toBe(200);
  return { ent, proprio, membres, lire, envoyer };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

type Core = { stockOf: (data: unknown, itemId: string, date?: string) => { qty: number; cmp: number }; achatsEnRoute: (data: unknown) => { reste: number; attendueLe: string }[]; commandesEnCoursDeLArticle: (data: unknown, itemId: string) => { reste: number; achat?: boolean }[] };
const moduleCore = { exports: {} as unknown };
(vm.runInThisContext(`(function (module, exports, require) {${lireEcran('v10/core.js')}\n})`, { filename: 'core.js' }) as (m: unknown, e: unknown, r: unknown) => void)(moduleCore, moduleCore.exports, () => ({}));
const C = moduleCore.exports as Core;
// Le dossier tel que l'écran le reconstruit : une liste par collection, les champs de la racine à la racine.
const dossierDe = (objets: Objet[]) => {
  const d: Record<string, unknown> = {};
  for (const o of objets) {
    if (o.collection === '_racine') d[o.cle] = o.contenu;
    else ((d[o.collection] ??= []) as unknown[]).push(o.contenu);
  }
  return d;
};

describe('1.390.241 — le stock de qui ne lit pas les pièces', () => {
  it('le magasinier et le commercial lisent le même stock que la gérante ; des pièces, rien que ce que le stock en lit', async () => {
    const e = await entreprise();
    const mag = e.membres.magasinier?.jeton ?? '', com = e.membres.commercial?.jeton ?? '';
    const rev = (await e.lire(e.proprio.jeton)).objets.find((o) => o.collection === 'catalog' && o.cle === 'ciment')?.revision ?? null;
    const r0 = await e.envoyer(e.proprio.jeton, [
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: rev, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unitPrice: 21, tracked: true, initialQty: 40, initialCost: 13, initialDate: '2026-01-02' } },
      { collection: 'purchases', cle: 'a1', rang: 0, revision: null, contenu: { id: 'a1', kind: 'facture', supplierId: 's1', supplierName: 'Ciments de Bizerte', number: 'FF-0917', date: '2026-02-03', status: 'payée',
        lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 13, unitPrice: 14, vatRate: 19, destination: 'stock' }], payments: [{ id: 'r1', date: '2026-02-05', amount: { '~n': '216.580' }, method: 'virement' }] } },
      { collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: { id: 'f1', type: 'livraison', status: 'livré', number: 'BL-2026-0042', date: '2026-02-10', clientId: 'c1', clientName: 'Quincaillerie Ennour',
        lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 17, unitPrice: 21, vatRate: 19, discount: 5 }], notes: 'Livraison à Sfax', payments: [{ id: 'r2', date: '2026-02-12', amount: 400, method: 'especes' }] } },
    ]);
    expect(r0.statut).toBe(200);

    const attendu = C.stockOf(dossierDe((await e.lire(e.proprio.jeton)).objets), 'ciment').qty;
    expect(attendu).toBe(36);
    for (const [qui, jeton] of [['magasinier', mag], ['commercial', com]] as const) {
      const l = await e.lire(jeton);
      expect([qui, C.stockOf(dossierDe(l.objets), 'ciment').qty]).toEqual([qui, attendu]);
    }
    const m = await e.lire(mag);
    const facture = m.objets.find((o) => o.collection === 'documents' && o.cle === 'f1')?.contenu ?? {};
    expect(facture).toEqual({ id: 'f1', type: 'livraison', status: 'livré', date: '2026-02-10', lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 17 }] });
    const achat = m.objets.find((o) => o.collection === 'purchases' && o.cle === 'a1')?.contenu ?? {};
    expect(achat).toEqual({ id: 'a1', kind: 'facture', date: '2026-02-03', lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 13, destination: 'stock' }] });
    // Les pièces restent cachées à son écran : il ne les montre pas et ne les renvoie pas.
    expect(m.droits.cachees).toEqual(expect.arrayContaining(['documents', 'purchases', 'receptions']));
    // Le commercial voit les coûts : l'achat lui arrive avec son prix (le coût moyen du stock), jamais avec le fournisseur.
    const ac = (await e.lire(com)).objets.find((o) => o.collection === 'purchases' && o.cle === 'a1')?.contenu ?? {};
    expect(ac).toMatchObject({ lines: [{ qty: 13, unitPrice: 14, vatRate: 19 }] });
    expect(ac).not.toHaveProperty('supplierName');
    expect(ac).not.toHaveProperty('payments');
    // (1.390.401) La douane, le fret et la réception entrent dans ce coût : il lit celui de la gérante, sinon sa facture garderait le
    // coût moyen sans la douane. Il n'en apprend ni le fournisseur, ni les numéros ; le magasinier, aucun montant.
    const r1 = await e.envoyer(e.proprio.jeton, [
      { collection: 'suppliers', cle: 's2', rang: 1, revision: null, contenu: { id: 's2', name: 'Transit de Radès' } },
      { collection: 'supplierOrders', cle: 'o1', rang: 0, revision: null, contenu: { id: 'o1', number: 'BCF-2026-0007', status: 'envoyée', date: '2026-02-14', supplierId: 's1', lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 20, unitPrice: 14, vatRate: 19 }] } },
      { collection: 'receptions', cle: 'b1', rang: 0, revision: null, contenu: { id: 'b1', number: 'BR-2026-0003', status: 'validée', date: '2026-02-15', orderId: 'o1', supplierId: 's1', lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 20, unitPrice: 14, ligneCommande: 0 }] } },
      { collection: 'purchases', cle: 'a2', rang: 1, revision: null, contenu: { id: 'a2', kind: 'facture', supplierId: 's1', number: 'FF-0931', date: '2026-02-16', receptions: [{ id: 'b1', number: 'BR-2026-0003', date: '2026-02-15' }],
        lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 20, unitPrice: 15, vatRate: 19, destination: 'stock', recue: true, origine: { commande: 'o1', ligne: 0 }, poids: 50, volume: 2, tauxDouane: 20 }], payments: [] } },
      { collection: 'purchases', cle: 't1', rang: 2, revision: null, contenu: { id: 't1', kind: 'facture', supplierId: 's2', number: 'TR-7', date: '2026-02-17', approchePour: 'a2', fees: 1,
        lines: [{ label: 'Transit et manutention', qty: 1, unitPrice: 59, vatRate: 19, destination: 'charge', repartir: 'poids' }], payments: [] } },
    ]);
    expect(r1.statut).toBe(200);
    const vrai = C.stockOf(dossierDe((await e.lire(e.proprio.jeton)).objets), 'ciment');
    // 20 sacs à 15, plus 60 de transit et de timbre : 18 le sac.
    expect(vrai.qty).toBe(56);
    const vus = (await e.lire(com)).objets;
    expect(C.stockOf(dossierDe(vus), 'ciment')).toMatchObject({ qty: 56, cmp: vrai.cmp });
    expect(vus.find((o) => o.cle === 't1')?.contenu).toEqual({ id: 't1', kind: 'facture', date: '2026-02-17', approchePour: 'a2', fees: 1, lines: [{ label: 'Transit et manutention', qty: 1, unitPrice: 59, vatRate: 19, destination: 'charge', repartir: 'poids' }] });
    expect(vus.find((o) => o.cle === 'a2')?.contenu.receptions).toEqual([{ id: 'b1' }]);
    // (1.390.502) Comment un frais se partage fait partie du coût : sans la clé, ni le poids, ni le taux de l'article, il lirait un autre coût que la gérante.
    expect((vus.find((o) => o.cle === 'a2')?.contenu.lines as Record<string, unknown>[])[0]).toMatchObject({ poids: 50, volume: 2, tauxDouane: 20 });
    // (1.390.503) Un second achat dans le même arrivage prend sa part de ces 60 : sans savoir avec qui il est arrivé, le commercial lirait un autre coût que la gérante.
    const r2 = await e.envoyer(e.proprio.jeton, [{ collection: 'purchases', cle: 'a3', rang: 3, revision: null, contenu: { id: 'a3', kind: 'facture', supplierId: 's1', number: 'FF-0940', date: '2026-02-16', arrivageDe: 'a2',
      lines: [{ itemId: 'sable', label: 'Sable de Bizerte', qty: 10, unitPrice: 30, vatRate: 19, destination: 'stock', poids: 100 }], payments: [] } }, { collection: 'catalog', cle: 'sable', rang: 1, revision: null, contenu: { id: 'sable', label: 'Sable de Bizerte', unitPrice: 40, tracked: true } }]);
    expect(r2.statut).toBe(200);
    // 20 sacs de 50 kg et 10 de 100 : la moitié de 60 chacun, 3 le sac de sable.
    const chezElle = dossierDe((await e.lire(e.proprio.jeton)).objets), chezLui = dossierDe((await e.lire(com)).objets);
    expect(C.stockOf(chezElle, 'sable').cmp).toBe(33);
    expect(['sable', 'ciment'].map((id) => C.stockOf(chezLui, id).cmp)).toEqual(['sable', 'ciment'].map((id) => C.stockOf(chezElle, id).cmp));
    const chezMag = (await e.lire(mag)).objets;
    expect(chezMag.find((o) => o.cle === 'a3')?.contenu).not.toHaveProperty('arrivageDe');
    expect(chezMag.find((o) => o.cle === 't1')?.contenu).toEqual({ id: 't1', kind: 'facture', date: '2026-02-17', lines: [{ label: 'Transit et manutention', qty: 1, destination: 'charge' }] });
    // Ce qu'il renvoie d'une pièce qu'il ne lit pas est refusé, comme avant.
    expect((await e.envoyer(mag, [{ collection: 'documents', cle: 'f1', rang: 0, revision: m.objets.find((o) => o.cle === 'f1')?.revision ?? null, contenu: { ...facture, status: 'annulée' } }])).statut).not.toBe(200);
  });

  it('un conteneur en route (1.390.508) : le magasinier et le commercial ne le comptent pas avant son arrivée, et ne perdent pas ce qui n\'est jamais venu', async () => {
    const e = await entreprise(), mag = e.membres.magasinier?.jeton ?? '', com = e.membres.commercial?.jeton ?? '';
    const poser = async (collection: string, cle: string, contenu: Record<string, unknown>) => {
      const deja = (await e.lire(e.proprio.jeton)).objets.find((o) => o.collection === collection && o.cle === cle);
      expect((await e.envoyer(e.proprio.jeton, [{ collection, cle, rang: deja?.rang ?? 0, revision: deja?.revision ?? null, contenu }])).statut).toBe(200);
    };
    const vus = async () => Promise.all([e.proprio.jeton, mag, com].map(async (j) => { const d = dossierDe((await e.lire(j)).objets); return [C.stockOf(d, 'lampe').qty, C.stockOf(d, 'lampe').cmp]; }));
    const attend = async () => Promise.all([mag, com].map(async (j) => C.achatsEnRoute(dossierDe((await e.lire(j)).objets)).map((x) => [x.reste, x.attendueLe])));
    await poser('catalog', 'lampe', { id: 'lampe', label: 'Lampe', unitPrice: 60, tracked: true });
    const ligne = { itemId: 'lampe', label: 'Lampe', qty: 100, unitPrice: 30, vatRate: 0, destination: 'stock' };
    const facture = { id: 'yt', kind: 'facture', supplierId: 's1', number: 'YT-88', date: '2026-03-02', enRoute: true, attendueLe: '2026-04-10', lines: [ligne], payments: [] };
    await poser('purchases', 'yt', facture);
    // En mer : personne ne la compte, et tous savent quand elle arrive.
    expect([await vus(), await attend()]).toEqual([[[0, 0], [0, 0], [0, 0]], [[[100, '2026-04-10']], [[100, '2026-04-10']]]]);
    // 60 arrivées. Le commercial en lit le coût ; le magasinier, les quantités seules.
    const arrivee = { id: 'br1', number: 'BR-2026-0001', status: 'validée', date: '2026-04-12', achat: 'yt', achatNumero: 'YT-88', supplierId: 's1', lines: [{ itemId: 'lampe', ligneAchat: 0, label: 'Lampe', qty: 60, unitPrice: 30, vatRate: 0 }], notes: 'Conteneur rouge' };
    await poser('receptions', 'br1', arrivee);
    expect([await vus(), await attend()]).toEqual([[[60, 30], [60, 0], [60, 30]], [[[40, '2026-04-10']], [[40, '2026-04-10']]]]);
    const chezMag = (await e.lire(mag)).objets;
    expect([chezMag.find((o) => o.cle === 'yt')?.contenu, chezMag.find((o) => o.cle === 'br1')?.contenu]).toEqual([
      { id: 'yt', kind: 'facture', date: '2026-03-02', enRoute: true, attendueLe: '2026-04-10', lines: [{ itemId: 'lampe', label: 'Lampe', qty: 100, destination: 'stock' }] },
      { id: 'br1', status: 'validée', date: '2026-04-12', achat: 'yt', lines: [{ itemId: 'lampe', label: 'Lampe', qty: 60 }] }]);
    // Les 40 autres ne viendront pas : plus rien n'est attendu ; l'avoir qui les rembourse ne sort rien du stock.
    await poser('purchases', 'yt', { ...facture, soldeLe: '2026-04-20' });
    await poser('purchases', 'av', { id: 'av', kind: 'avoir', supplierId: 's1', number: 'AV-3', date: '2026-04-22', achatLie: 'yt', lines: [{ ...ligne, qty: 40, sansRetour: true }], payments: [] });
    expect([await vus(), await attend()]).toEqual([[[60, 30], [60, 0], [60, 30]], [[], []]]);
    // La même chose, dite en validant ce qu'on a compté : c'est l'arrivée qui la porte.
    await poser('purchases', 'yt', facture);
    expect(await attend()).toEqual([[[40, '2026-04-10']], [[40, '2026-04-10']]]);
    await poser('receptions', 'br1', { ...arrivee, soldeLe: '2026-04-12' });
    expect(await attend()).toEqual([[], []]);
  });

  it('une commande et sa facture en route (1.390.509) : le magasinier et le commercial n\'attendent la marchandise qu\'une fois, comme la gérante', async () => {
    const e = await entreprise(), mag = e.membres.magasinier?.jeton ?? '', com = e.membres.commercial?.jeton ?? '';
    const l = { itemId: 'lampe', label: 'Lampe', qty: 100, unit: 'pièce', unitPrice: 30, vatRate: 0 };
    expect((await e.envoyer(e.proprio.jeton, ([['catalog', { id: 'lampe', label: 'Lampe', unitPrice: 60, tracked: true }], ['supplierOrders', { id: 'cf', number: 'BCF-4', status: 'envoyée', date: '2026-02-01', dueDate: '2026-04-15', supplierId: 's1', estimation: { coef: 4, retenu: 4 }, lines: [l] }],
      ['purchases', { id: 'yt', kind: 'facture', supplierId: 's1', number: 'YT-88', date: '2026-03-02', enRoute: true, attendueLe: '2026-04-10', payments: [], lines: [{ ...l, qty: 60, destination: 'stock', origine: { commande: 'cf', ligne: 0 } }] }]] as [string, Record<string, unknown>][])
      .map(([collection, contenu]) => ({ collection, cle: contenu.id, rang: 1, revision: null, contenu })))).statut).toBe(200);
    // 60 facturées, en mer ; les 40 autres, encore à l'usine. Sans le lien, le magasinier en attendait 160.
    const attend = async (j: string) => C.commandesEnCoursDeLArticle(dossierDe((await e.lire(j)).objets), 'lampe').map((x) => [x.reste, x.achat === true]);
    expect(await Promise.all([e.proprio.jeton, mag, com].map(attend))).toEqual(Array.from({ length: 3 }, () => [[40, false], [60, true]]));
    // Du lien, le rang et l'identifiant ; ni le numéro de la commande, ni son prix, ni ce qu'on pense qu'elle coûtera (1.390.510).
    expect((await e.lire(mag)).objets.filter((o) => ['yt', 'cf'].includes(o.cle)).map((o) => o.contenu)).toEqual(expect.arrayContaining([
      { id: 'yt', kind: 'facture', date: '2026-03-02', enRoute: true, attendueLe: '2026-04-10', lines: [{ itemId: 'lampe', label: 'Lampe', qty: 60, destination: 'stock', origine: { commande: 'cf', ligne: 0 } }] },
      { id: 'cf', status: 'envoyée', dueDate: '2026-04-15', lines: [{ itemId: 'lampe', label: 'Lampe', qty: 100 }] }]));
  });
});
