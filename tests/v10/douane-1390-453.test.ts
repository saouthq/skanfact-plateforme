// 1.390.453 : ce qu'un importateur paie à la douane, tel que le serveur le garde (0310 ; docs/achats.md). La TVA est celle de la déclaration,
// jamais recalculée ; l'avance d'impôt a son compte ; un montant illisible ou une pièce en devise se refuse ; et qui ne lit que le stock
// reçoit de quoi calculer le même coût que la gérante, jamais l'avance d'impôt.
import path from 'node:path';
import vm from 'node:vm';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { routesAchats } from '../../serveur/achats/routes.ts';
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
type Obj = Record<string, unknown>;
type Objet = { collection: string; cle: string; contenu: Obj; revision: number };

async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
// Ce que le point de contact envoie : un nombre non entier en texte exact.
function encoder(v: unknown): unknown {
  if (typeof v === 'number' && !Number.isInteger(v)) return { '~n': String(v) };
  if (Array.isArray(v)) return v.map(encoder);
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v;
}
const decoder = (v: unknown): unknown => (Array.isArray(v) ? v.map(decoder) : v && typeof v === 'object'
  ? ('~n' in v ? Number((v as { '~n': string })['~n']) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decoder(x)]))) : v);
let n = 0;
async function personne(prenom: string) {
  const email = `douane-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  return { email, jeton: String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton) };
}
async function entreprise() {
  const moi = await personne('Nadia');
  const ent = String((await appeler('POST', '/entreprises', moi.jeton, { raisonSociale: 'Luminaires du Lac' })).corps.id);
  await appeler('POST', '/moi/code', moi.jeton, { methode: 'application' });
  const lire = async (jeton = moi.jeton) => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).map((o) => ({ ...o, contenu: decoder(o.contenu) as Obj }));
  await lire();
  const envoyer = async (collection: string, objets: Obj[]) => {
    const la = await lire();
    return appeler('POST', `/entreprises/${ent}/dossier-v10`, moi.jeton, { changements: objets.map((contenu, i) => ({
      collection, cle: contenu.id, rang: i, revision: la.find((o) => o.collection === collection && o.cle === contenu.id)?.revision ?? null, contenu: encoder(contenu) })) });
  };
  const motif = async (piece: Obj) => { const r = await envoyer('purchases', [piece]); return [r.statut, r.corps.motif]; };
  expect((await envoyer('suppliers', [{ id: 's1', name: 'Éclat Lyon' }, { id: 'dn', name: 'Recette des douanes', douane: true }])).statut).toBe(200);
  return { moi, ent, lire, envoyer, motif };
}
// La marchandise : 10 lampes à 100 € au cours de 3,400. La quittance : 714,300 de droits, 763,801 de TVA (qu'aucun taux ne retrouve), 478,900 d'avance.
const marchandise = { id: 'f1', kind: 'facture', supplierId: 's1', number: 'EL-4417', date: '2026-12-03', currency: 'EUR', exchangeRate: 3.4, tvaRecuperable: false, fees: 0, withholdingRate: 0, payments: [],
  lines: [{ itemId: 'lampe', label: 'Lampe', qty: 10, unitPrice: 100, vatRate: 0, destination: 'stock', deductible: true }] };
const quittance = (x: Obj = {}, tva: Obj = {}): Obj => ({ id: 'q1', kind: 'facture', supplierId: 'dn', number: 'IM4-118204', date: '2026-12-10', dueDate: '2026-12-10', currency: 'DT', exchangeRate: 1, tvaRecuperable: true, fees: 0, withholdingRate: 0,
  approchePour: 'f1', avanceImpot: 478.9, payments: [], lines: [
    { label: 'Droits de douane', qty: 1, unitPrice: 714.3, vatRate: 0, destination: 'charge', deductible: true, douane: 'droits' },
    { label: 'TVA à la douane', qty: 1, unitPrice: 0, vatRate: 19, destination: 'charge', deductible: true, douane: 'tva', tvaDouane: 763.801, ...tva }], ...x });

type Core = { stockOf: (data: unknown, id: string) => { qty: number; cmp: number } };
const moduleCore = { exports: {} as unknown };
(vm.runInThisContext(`(function (module, exports, require) {${lireEcran('v10/core.js')}\n})`, { filename: 'core.js' }) as (m: unknown, e: unknown, r: unknown) => void)(moduleCore, moduleCore.exports, () => ({}));
const C = moduleCore.exports as Core;
const dossierDe = (objets: Objet[]) => {
  const d: Obj = {};
  for (const o of objets) { if (o.collection === '_racine') d[o.cle] = o.contenu; else ((d[o.collection] ??= []) as unknown[]).push(o.contenu); }
  return d;
};

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes(); declarerGestesAchats();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesAchats(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('ce qui se paie à la douane, gardé par le serveur (1.390.453)', () => {
  it('la pièce garde la TVA de la déclaration et l\'avance d\'impôt ; son écriture les range à leurs comptes', async () => {
    const e = await entreprise();
    expect((await e.envoyer('purchases', [marchandise, quittance()])).statut).toBe(200);
    const id = String((await admin.query(`select id from achats.piece where entreprise = $1 and ref_v10 = 'q1'`, [e.ent])).rows[0].id);
    expect((await admin.query('select nature_douane n, tva_douane::text d, tva::text t from achats.ligne where piece = $1 order by rang', [id])).rows)
      .toEqual([{ n: 'droits', d: null, t: '0' }, { n: 'tva', d: '763801', t: '763801' }]);
    expect((await appeler('GET', `/entreprises/${e.ent}/achats/${id}`, e.moi.jeton)).corps.totaux)
      .toMatchObject({ totalHT: '714.300', totalTVA: '763.801', tvaDeductible: '763.801', avanceImpot: '478.900', totalTTC: '1957.001', netAPayer: '1957.001' });
    const ecriture = async () => (await admin.query(`select l.compte, l.libelle, l.debit::int d, l.credit::int c from compta.ecriture e join compta.ligne l on l.ecriture = e.id
      where e.entreprise = $1 and e.origine = $2 and e.statut = 'brouillard' order by l.rang`, [e.ent, id])).rows.map((l) => `${l.compte} ${l.d}/${l.c} ${l.libelle}`);
    expect((await ecriture()).slice(0, 3)).toEqual(['606 714300/0 Achat IM4-118204 — Recette des douanes', '434 478900/0 Avance d\'impôt à la douane IM4-118204', '4366 763801/0 TVA payée à la douane IM4-118204']);
    // Avec le travail du transitaire sur la même pièce, la TVA n'est plus toute à la douane : le libellé ne le dit plus.
    const q = quittance();
    expect((await e.envoyer('purchases', [{ ...q, lines: [...q.lines as Obj[], { label: 'Transitaire', qty: 1, unitPrice: 200, vatRate: 19, destination: 'charge', deductible: true }] }])).statut).toBe(200);
    expect((await ecriture()).find((l) => l.startsWith('4366'))).toBe('4366 801801/0 TVA déductible IM4-118204');
  });

  it('un montant illisible ou négatif se refuse, une pièce de douane en euros aussi ; rien ne s\'enregistre', async () => {
    const e = await entreprise();
    const refus = 'Ce que l\'achat IM4-118204 paie à la douane (la TVA, l\'avance d\'impôt) s\'écrit en dinars, au millime, sans signe moins : rien n\'a été enregistré.';
    expect(await e.motif(quittance({ avanceImpot: -5 }))).toEqual([403, refus]);
    expect(await e.motif(quittance({}, { tvaDouane: 'sept cents' }))).toEqual([403, refus]);
    expect(await e.motif(quittance({}, { tvaDouane: 763.8014 }))).toEqual([403, refus]);
    expect(await e.motif(quittance({ currency: 'EUR', exchangeRate: 3.4, avanceImpot: 0 })))
      .toEqual([403, 'L\'achat IM4-118204 est en EUR, mais la douane se paie en dinars : passe la pièce en dinars. Rien n\'a été enregistré.']);
    expect((await admin.query('select count(*)::int n from achats.piece where entreprise = $1', [e.ent])).rows[0].n).toBe(0);
    // Vidée, l'avance d'impôt vaut zéro.
    expect((await e.envoyer('purchases', [marchandise, quittance({ avanceImpot: '' })])).statut).toBe(200);
  });

  it('le commercial calcule le même coût que la gérante, TVA non récupérée comprise ; l\'avance d\'impôt ne part ni chez lui ni chez le magasinier', async () => {
    const e = await entreprise();
    const jetons: Record<string, string> = {};
    for (const role of ['commercial', 'magasinier']) {
      const p = await personne(role);
      const inv = String((await appeler('POST', `/entreprises/${e.ent}/invitations`, e.moi.jeton, { email: p.email, roles: [role] })).corps.jeton);
      await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv });
      jetons[role] = p.jeton;
    }
    expect((await e.envoyer('catalog', [{ id: 'lampe', label: 'Lampe', unitPrice: 600, tracked: true, initialQty: 0, initialCost: 0, initialDate: '2026-01-02' }])).statut).toBe(200);
    expect((await e.envoyer('purchases', [marchandise, quittance({ tvaRecuperable: false })])).statut).toBe(200);
    // 3 400,000 de marchandise + 714,300 de droits + 763,801 de TVA qui ne se récupère pas : 487,8101 la lampe. L'avance d'impôt n'y est pas.
    const vrai = C.stockOf(dossierDe(await e.lire()), 'lampe');
    expect([vrai.qty, Math.round(vrai.cmp * 1000)]).toEqual([10, 487810]);
    const chez = async (role: string) => (await e.lire(jetons[role])).filter((o) => o.collection === 'purchases');
    expect(C.stockOf(dossierDe(await e.lire(jetons.commercial)), 'lampe')).toMatchObject({ qty: 10, cmp: vrai.cmp });
    for (const role of ['commercial', 'magasinier']) expect([role, JSON.stringify(await chez(role)).includes('avanceImpot')]).toEqual([role, false]);
    expect(JSON.stringify(await chez('magasinier'))).not.toMatch(/tvaDouane|unitPrice/);
  });
});

// Dix lampes à 100 € et 50 € de fret sur la même facture, au cours de 3,400 : 340,000 DT la lampe, 357,000 le fret compté.
describe('le transport écrit sur la facture de l\'usine, gardé par le serveur (1.390.499)', () => {
  const fret = (prix: number, plus: Obj = {}): Obj => ({ label: 'Ocean freight', qty: 1, unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
  const usine = (plus: Obj = {}): Obj => ({ ...marchandise, tvaRecuperable: true, lines: [...marchandise.lines, fret(50, plus), fret(8, { label: 'Insurance' })] });
  const lampe = { id: 'lampe', label: 'Lampe', unitPrice: 600, tracked: true, initialQty: 0, initialCost: 0, initialDate: '2026-01-02' };

  it('compté dans le coût des articles, il ne change ni les totaux de la facture, ni son écriture', async () => {
    const e = await entreprise();
    expect((await e.envoyer('catalog', [lampe])).statut).toBe(200);
    const lu = async (piece: Obj) => {
      expect((await e.envoyer('purchases', [piece])).statut).toBe(200);
      const id = String((await admin.query(`select id from achats.piece where entreprise = $1 and ref_v10 = 'f1'`, [e.ent])).rows[0].id);
      const ecriture = (await admin.query(`select l.compte, l.libelle, l.debit::int d, l.credit::int c from compta.ecriture e join compta.ligne l on l.ecriture = e.id
        where e.entreprise = $1 and e.origine = $2 and e.statut = 'brouillard' order by l.rang`, [e.ent, id])).rows;
      return { totaux: (await appeler('GET', `/entreprises/${e.ent}/achats/${id}`, e.moi.jeton)).corps.totaux, ecriture, cmp: C.stockOf(dossierDe(await e.lire()), 'lampe').cmp };
    };
    const sans = await lu(usine()), avec = await lu(usine({ approche: true }));
    expect([sans.cmp, avec.cmp, sans.ecriture.length > 1]).toEqual([340, 357, true]);
    expect([avec.totaux, avec.ecriture]).toEqual([sans.totaux, sans.ecriture]);
  });

  it('le commercial lit le même coût que la gérante, l\'avoir qui en rend une part compris, sans lire la facture ; le magasinier, aucun montant', async () => {
    const e = await entreprise(), jetons: Record<string, string> = {};
    for (const role of ['commercial', 'magasinier']) {
      const p = await personne(role);
      await appeler('POST', '/invitations/accepter', p.jeton, { jeton: String((await appeler('POST', `/entreprises/${e.ent}/invitations`, e.moi.jeton, { email: p.email, roles: [role] })).corps.jeton) });
      jetons[role] = p.jeton;
    }
    expect((await e.envoyer('catalog', [lampe])).statut).toBe(200);
    const avoir = { ...marchandise, id: 'av1', kind: 'avoir', number: 'EL-AV-2', date: '2026-12-12', tvaRecuperable: true, achatLie: 'f1', lines: [fret(20, { approche: true })] };
    expect((await e.envoyer('purchases', [usine({ approche: true }), avoir])).statut).toBe(200);
    // 50 € moins 20 € rendus : 102,000 DT sur dix lampes.
    expect(C.stockOf(dossierDe(await e.lire()), 'lampe').cmp).toBe(350.2);
    expect(C.stockOf(dossierDe(await e.lire(jetons.commercial)), 'lampe')).toMatchObject({ qty: 10, cmp: 350.2 });
    const chez = async (role: string) => JSON.stringify((await e.lire(jetons[role])).filter((o) => o.collection === 'purchases').map((o) => o.contenu));
    expect(await chez('commercial')).not.toMatch(/EL-4417|EL-AV-2|supplierId/);
    expect(await chez('magasinier')).not.toMatch(/unitPrice|achatLie|approche/);
  });
});
