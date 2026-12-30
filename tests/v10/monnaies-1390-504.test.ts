// (1.390.504) Les monnaies : l'écran en proposait sept, la base en connaissait trois. Un achat en livres sterling, en francs suisses, en dirhams ou en dinars
// algériens se tapait jusqu'au bout, puis se refusait. Ce que ces essais tiennent :
//   - l'écran, la lecture des factures, la base et la facture électronique ont LA MÊME liste, les mêmes décimales ;
//   - un achat et une facture s'enregistrent dans chacune, au même chiffre qu'à l'écran, et se comptent en dinars au cours donné ;
//   - une monnaie que SkanFact ne tient pas se refuse en la nommant : jamais comptée comme des dinars.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { routesAchats } from '../../serveur/achats/routes.ts';
import { lireEfacture } from '../../serveur/cabinet/porte.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { decimalesDe, DEVISES_TENUES } from '../../serveur/devises.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { teifDe } from '../teif-recu.ts';

type Json = Record<string, unknown>;
type Totaux = { totalHT: number; totalVAT: number; totalTTC: number; netToPay: number; base: { netToPay: number } };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  CURRENCIES: string[]; decimalsFor(c: string): number; nomDeDevise(c: string): string; purchaseTotals(p: Json, co: Json): Totaux; computeTotals(d: Json, co: Json): Totaux;
};
const T = ecranDeLaPlateforme('teif.js') as unknown as { deviseIso(c: string): string };
const SOCIETE = { currency: 'DT', taxRegime: 'reel' };

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance, jeton = '', ent = '';

async function appeler(methode: 'GET' | 'POST', url: string, corps?: unknown): Promise<{ statut: number; corps: Json }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() };
}
// Ce que la page envoie : un nombre à virgule en texte exact.
function enc(v: unknown): unknown {
  if (typeof v === 'number' && !Number.isInteger(v)) return { '~n': String(v) };
  if (Array.isArray(v)) return v.map(enc);
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v;
}
const ecrire = (objets: [string, string, Json][]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, { changements: objets.map(([collection, cle, contenu], rang) => ({ collection, cle, rang, revision: null, contenu: enc(contenu) })) });
const jour = new Date().toISOString().slice(0, 10);
// Des prix qui laissent un reste à la TVA, à la précision de chaque monnaie.
const PRIX: Record<number, number> = { 0: 1237, 2: 12.37, 3: 12.345 };
const prixDe = (d: string) => PRIX[C.decimalsFor(d)] ?? 0;
const coursDe = (i: number) => Number((0.2207 + i * 0.3151).toFixed(4));
const achat = (d: string, i: number, x: Json = {}): Json => ({ id: `a-${d}`, kind: 'facture', supplierId: 'four', number: `FA-${d}`, date: jour, dueDate: jour, subject: 'Pièces', category: '', notes: '', fees: 0, achatLie: '', withholdingRate: 0,
  tvaRecuperable: true, currency: d, exchangeRate: d === 'DT' ? 1 : coursDe(i), lines: [{ label: 'Lampe de bureau', qty: 7, unitPrice: prixDe(d), vatRate: 19, destination: 'charge', deductible: true }], payments: [], ...x });
const entier = (n: number, dec: number) => String(Math.round(n * 10 ** dec));

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  declarerGestesAchats();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesAchats(ctx), ...routesV10(ctx)]);
  await app.ready();
  const email = `monnaies-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', { email, nom: 'Salma Trabelsi', motDePasse: 'Un-bon-mot-de-passe' });
  jeton = String((await appeler('POST', '/connexion', { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  ent = String((await appeler('POST', '/entreprises-essai')).corps.id);
  await appeler('POST', '/moi/code', { methode: 'application' });
  await appeler('GET', `/entreprises/${ent}/dossier-v10`);
  expect((await ecrire([['suppliers', 'four', { id: 'four', name: 'Lampes du Nord' }], ['clients', 'cli', { id: 'cli', name: 'Maison Rivage' }]])).statut).toBe(200);
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('(1.390.504) les monnaies', () => {
  it('l\'écran, la lecture des factures, la base et la facture électronique tiennent les mêmes', async () => {
    const base = (await admin.query('select code, decimales, nom from socle.devise order by code')).rows as { code: string; decimales: number; nom: string }[];
    const iso = (d: string) => (d === 'DT' ? 'TND' : d), ecran = C.CURRENCIES.map(iso);
    expect(ecran.length).toBe(23);
    expect(base.map((x) => x.code)).toEqual([...ecran].sort());
    expect([...DEVISES_TENUES]).toEqual(ecran);
    expect(C.CURRENCIES.map((d) => T.deviseIso(d))).toEqual(ecran);
    // Les sept d'avant gardent leur place, le yuan vient juste après ; aucune n'a deux noms.
    expect(C.CURRENCIES.slice(0, 8)).toEqual(['DT', 'EUR', 'USD', 'GBP', 'CHF', 'MAD', 'DZD', 'CNY']);
    for (const x of base) {
      const d = x.code === 'TND' ? 'DT' : x.code;
      expect([x.code, x.decimales, decimalesDe(x.code)]).toEqual([x.code, C.decimalsFor(d), C.decimalsFor(d)]);
      if (!['TND', 'USD'].includes(x.code)) expect(x.nom).toBe(C.nomDeDevise(d));
    }
    expect(T.deviseIso('XOF')).toBe('');
  });

  it('au Cabinet, une facture électronique en livres garde sa monnaie et son total ; elle se lisait sans montant, comme une facture d\'ici', () => {
    const lire = (devise: string) => {
      const r = lireEfacture(Buffer.from(teifDe({ numero: 'FA-7', date: '2026-12-10', fournisseur: { mf: '1234567A/A/M/000', nom: 'Maison du Port' }, acheteur: { mf: '7654321B/A/M/000', nom: 'Studio' }, devise, lignes: [{ code: 'A', nom: 'Lampe', qte: 7, pu: 12.35, taux: 0 }] }).xml), null);
      return r.ok ? [r.lu.devise, r.lu.total, r.lu.detail.devise] : r.motif;
    };
    expect([lire('GBP'), lire('USD'), lire('TND')]).toEqual([['GBP', '86.450', 'GBP'], ['USD', '86.450', 'USD'], ['TND', '86.450', 'TND']]);
  });

  it('un achat s\'enregistre dans chacune, au chiffre de l\'écran, et se compte en dinars à son cours', async () => {
    const achats = C.CURRENCIES.map((d, i) => achat(d, i, { payments: [{ id: `r-${d}`, date: jour, amount: prixDe(d), method: 'virement', ...(d === 'DT' ? {} : { exchangeRate: coursDe(i) }) }] }));
    const r = await ecrire(achats.map((p) => ['purchases', String(p.id), p]));
    expect(r.statut, JSON.stringify(r.corps.motif ?? '')).toBe(200);
    const lus = (await admin.query('select ref_v10, devise, total_ht, total_tva, net_a_payer from achats.piece where entreprise = $1', [ent])).rows;
    expect(lus.length).toBe(23);
    const faux: string[] = [];
    for (const [i, p] of achats.entries()) {
      const d = C.CURRENCIES[i] ?? '', dec = C.decimalsFor(d), v = C.purchaseTotals(p, SOCIETE), s = lus.find((x) => x.ref_v10 === p.id);
      const attendu = [d === 'DT' ? 'TND' : d, entier(v.totalHT, dec), entier(v.totalVAT, dec), entier(v.netToPay, dec)].join(' '), lu = [s?.devise, s?.total_ht, s?.total_tva, s?.net_a_payer].join(' ');
      if (attendu !== lu) faux.push(`${d} : écran ${attendu}, serveur ${lu}`);
    }
    expect(faux).toEqual([]);
    // Le yen n'a pas de centimes, le dinar libyen a des millièmes ; en dinars, chacun à son cours.
    const de = (d: string) => C.purchaseTotals(achats[C.CURRENCIES.indexOf(d)] ?? {}, SOCIETE);
    expect([de('JPY').totalVAT, de('LYD').totalVAT, de('CNY').totalVAT]).toEqual([1645, 16.419, 16.45]);
    expect(de('CNY').base.netToPay).toBe(Number((103.04 * coursDe(7)).toFixed(3)));
  });

  it('une facture s\'émet dans chacune ; une monnaie inconnue se refuse en la nommant', async () => {
    const client = ((await appeler('GET', `/entreprises/${ent}/dossier-v10`)).corps.objets as { collection: string; cle: string; contenu: Json }[]).find((o) => o.collection === 'clients' && o.cle === 'cli')?.contenu ?? null;
    const facture = (d: string, i: number): Json => ({ id: `f-${d}`, type: 'facture', number: '', status: 'brouillon', date: jour, clientId: 'cli', createdAt: i + 1, currency: d, exchangeRate: d === 'DT' ? '' : coursDe(i),
      lines: [{ label: 'Étude', description: '', qty: 7, unit: '', unitPrice: prixDe(d), vatRate: 19 }], discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [] });
    const emettre = (doc: Json, net: string) => appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, { document: enc(doc), client, revision: null, rang: 0, netAPayer: net });
    const refus: string[] = [];
    for (const [i, d] of C.CURRENCIES.entries()) {
      const doc = facture(d, i), net = C.computeTotals(doc, SOCIETE).netToPay.toFixed(C.decimalsFor(d));
      const r = await emettre(doc, net);
      if (r.statut !== 200) refus.push(`${d} ${net} : ${JSON.stringify(r.corps.motif)}`);
    }
    expect(refus).toEqual([]);
    const emises = (await admin.query('select devise, net_a_payer from ventes.piece where entreprise = $1 and numero_texte is not null', [ent])).rows;
    expect(emises.length).toBe(23);
    expect(String(emises.find((x) => x.devise === 'JPY')?.net_a_payer)).toBe('10304');
    // Le franc CFA n'est pas tenu : ni la facture, ni l'achat ne passent pour des dinars.
    const fr = await emettre(facture('XOF', 3), '103.04');
    expect([fr.statut, JSON.stringify(fr.corps.motif)]).toEqual([403, expect.stringContaining('La devise « XOF » n\'est pas connue')]);
    const ac = await ecrire([['purchases', 'a-XOF', achat('XOF', 3)]]);
    expect([ac.statut, JSON.stringify(ac.corps.motif)]).toEqual([403, expect.stringContaining('La devise XOF de l\'achat FA-XOF n\'est pas une monnaie que SkanFact tient : choisis-en une de la liste. Rien n\'a été enregistré.')]);
  });
});
