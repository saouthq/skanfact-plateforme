// Ce qu'on devait à ses fournisseurs avant SkanFact, au serveur (1.390.498 ; base 0334 ; docs/avant-skanfact.md), et la retenue qu'un client garde sur une ancienne facture.
// Deux chemins, un chiffre : ce que le cabinet lit dans les livres du serveur est ce que l'écran calcule.
//   - une facture d'avant n'écrit QUE ses règlements : le fournisseur soldé, la banque ou la caisse, la retenue, l'écart de change ; sa charge et sa TVA sont dans les comptes d'avant ;
//   - sa retenue entre dans celles du mois (le fichier TEJ), au hors taxe et à la TVA de ce qu'on a réglé ;
//   - elle n'est pas dans la liste des achats ; un avoir s'en déduit, comme à l'écran, un acompte non ; retirée, il ne reste rien d'elle ;
//   - la retenue gardée par un client sur une facture d'avant solde son compte et se met au compte de l'État.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import pg from 'pg';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { routesAchats } from '../../serveur/achats/routes.ts';
import { vueDuMois } from '../../serveur/achats/tej.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { ecranDeLaPlateforme, entier, type Societe } from '../moteur/v10.ts';

type Json = Record<string, unknown>;
type LigneJournal = { date: string; journal: string; piece: string; account: string; debit: number; credit: number; label?: string };
const C = ecranDeLaPlateforme('core.js') as {
  ajouterAchatAvant(d: Json, c: Societe, f: string, champs: Json, jour: string): { achat: Json & { id: string; payments: Json[] }; refus?: string };
  journalEntries(d: Json, c: Societe, periode: object, options: object): LigneJournal[];
};

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Json }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() };
}
const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);

const societe = { currency: 'DT', stampFee: 1, name: 'Menuiserie du Lac' } as unknown as Societe;
const fournisseurs = [{ id: 'f-bois', name: 'Bois du Sahel', compteAux: '003' }, { id: 'f-ningbo', name: 'Ningbo Lamp Co', currency: 'USD', compteAux: '009' }];
const comptes = [{ id: 'bq', kind: 'banque', isDefault: true, opening: 0, name: 'BIAT' }, { id: 'cs', kind: 'caisse', isDefault: false, opening: 0, name: 'Caisse' }];
// 1 190,000 chez le marchand de bois, timbre d'un dinar compris, 1 % de retenue, payés en deux fois ; 1 500 $ qui restaient sur 4 500, repris à 3,100 et payés à 3,200.
const dossier = (): Json => {
  const d: Json = { company: societe, auxiliaires: true, clients: [{ id: 'c-lac', name: 'Hôtel du Lac', compteAux: '007' }], suppliers: fournisseurs, accounts: comptes, documents: [], movements: [], achatsAvant: [],
    purchases: [{ id: 'a-9', kind: 'facture', supplierId: 'f-bois', number: 'F-9', date: '2026-12-01', dueDate: '2027-01-30', currency: 'DT', exchangeRate: 1, withholdingRate: 0, fees: 0, tvaRecuperable: true, achatLie: '',
      lines: [{ label: 'Chêne', qty: 1, unitPrice: 500, vatRate: 19, destination: 'charge' }], payments: [] }],
    ventesAvant: [{ id: 'va-118', number: 'F-118', date: '2026-10-16', dueDate: '2026-11-15', clientId: 'c-lac', ttc: 1190, reste: 0, paye: true, payments: [
      { id: 'e1', date: '2027-01-09', amount: 1178.1, rs: 11.9, method: 'virement', reference: 'VIR 12', accountId: 'bq' }] }] };
  const bois = C.ajouterAchatAvant(d, societe, 'f-bois', { number: 'A-118', date: '2026-10-16', dueDate: '2026-12-15', ttc: 1190, reste: 1190, withholdingRate: 1, vatRate: 19, fees: 1, subject: 'Portes' }, '2026-12-30').achat;
  const ningbo = C.ajouterAchatAvant(d, societe, 'f-ningbo', { number: 'NB-7', date: '2026-11-05', dueDate: '2027-01-04', ttc: 4500, reste: 1500, currency: 'USD', exchangeRate: 3.1 }, '2026-12-30').achat;
  bois.payments = [{ id: 'r1', date: '2027-01-08', amount: 500, method: 'virement', reference: '', accountId: 'bq' }, { id: 'r2', date: '2027-01-20', amount: 678.11, method: 'especes', reference: '', accountId: 'cs' }];
  ningbo.payments = [{ id: 'r3', date: '2027-01-12', amount: 1500, exchangeRate: 3.2, method: 'virement', reference: '', accountId: 'bq' }];
  return d;
};

const tenues = async (e: string, types: string[]) => (await admin.query(`select e.journal, e.date_ecriture::text date, e.piece, l.compte, l.debit::text debit, l.credit::text credit, l.libelle
  from compta.ecriture e join compta.ligne l on l.ecriture = e.id where e.entreprise = $1 and e.origine_type = any($2) order by e.date_ecriture, e.piece, l.compte`, [e, types])).rows as
  { journal: string; date: string; piece: string | null; compte: string; debit: string; credit: string; libelle: string }[];
const cle = (l: { date: string; journal: string; piece: string; compte: string; libelle: string; debit: bigint; credit: bigint }) => `${l.date} ${l.journal} ${l.piece} ${l.compte} ${l.libelle} D${l.debit} C${l.credit}`;
const attendues = (v: LigneJournal[]) => v.map((l) => cle({ date: l.date, journal: l.journal, piece: l.piece, compte: l.account, libelle: l.label ?? '', debit: entier(l.debit, 3) ?? -1n, credit: entier(l.credit, 3) ?? -1n })).sort();
const lues = (t: Awaited<ReturnType<typeof tenues>>) => t.map((l) => cle({ date: l.date, journal: l.journal, piece: l.piece ?? '', compte: l.compte, libelle: l.libelle, debit: BigInt(l.debit), credit: BigInt(l.credit) })).sort();

let jeton = '', qui = '', ent = '';
const D = dossier();
const PARTIES = ['clients', 'suppliers', 'accounts', 'purchases', 'achatsAvant', 'ventesAvant'];
const envoyer = (changements: Json[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
const revisionDe = async (collection: string, x: string) => Number((await admin.query('select revision from socle.dossier_v10 where entreprise = $1 and collection = $2 and cle = $3', [ent, collection, x])).rows[0]?.revision);
beforeAll(async () => {
  await admin.connect();
  declarerGestesAchats();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesAchats(ctx), ...routesV10(ctx)]);
  await app.ready();
  const email = `avant-fournisseurs-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: 'Sana', motDePasse: 'Un-bon-mot-de-passe' });
  jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau', type: 'navigateur' } })).corps.jeton);
  qui = String((await appeler('GET', '/moi', jeton)).corps.id);
  ent = String((await appeler('POST', '/entreprises', jeton, { raisonSociale: 'Menuiserie du Lac' })).corps.id);
}, 240_000);
// Le dossier s'envoie dans le premier test qui le lit (pas dans `beforeAll`) : une base qui le refuse fait TOMBER le test.
let envoi: Promise<unknown> | null = null;
const pret = () => (envoi ??= envoyer([{ collection: '_racine', cle: 'auxiliaires', rang: 0, revision: null, contenu: true },
  ...PARTIES.flatMap((collection) => (D[collection] as { id: string }[]).map((x, rang) => ({ collection, cle: x.id, rang, revision: null, contenu: encoder(x) })))]).then((r) => expect(r.statut, JSON.stringify(r.corps)).toBe(200)));
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('ce qu\'on devait à ses fournisseurs avant SkanFact, dans les livres du serveur (1.390.498)', () => {
  it('seuls ses règlements s\'écrivent, comme à l\'écran : le fournisseur, l\'argent, la retenue, l\'écart de change', async () => {
    await pret();
    const t = await tenues(ent, ['reglement_fournisseur']);
    expect(lues(t)).toEqual(attendues(C.journalEntries(D, societe, {}, { sections: ['reglements'] })));
    // Le banc a mesuré : 505,046 soldés pour 500,000 versés et 5,046 gardés ; 684,954 pour 678,110 et 6,844. Les 1 500 $ repris à 3,100 et payés à 3,200 : 150,000 de perte de change.
    expect(t.filter((l) => l.piece === 'A-118').map((l) => `${l.date.slice(8)} ${l.journal} ${l.compte} ${l.debit}/${l.credit}`)).toEqual([
      '08 BQ 401003 505046/0', '08 BQ 4352 0/5046', '08 BQ 532 0/500000', '20 CA 401003 684954/0', '20 CA 4352 0/6844', '20 CA 54 0/678110']);
    expect(t.filter((l) => l.piece === 'NB-7').map((l) => [l.compte.slice(0, 3), l.debit, l.credit])).toEqual([['401', '4650000', '0'], ['532', '0', '4800000'], ['655', '150000', '0']]);
    // La facture, jamais : ni sa charge, ni sa TVA, ni la dette une seconde fois. Celle achetée ici, si.
    expect((await tenues(ent, ['achat'])).map((l) => `${l.piece} ${l.compte.slice(0, 3)} ${l.debit}/${l.credit}`)).toEqual(['F-9 401 0/595000', 'F-9 436 95000/0', 'F-9 606 500000/0']);
    expect([...new Set(C.journalEntries(D, societe, {}, { sections: ['achats'] }).map((l) => l.piece))]).toEqual(['F-9']);
  }, 240_000);

  it('sa retenue est dans celles du mois, au hors taxe et à la TVA de ce qu\'on a réglé', async () => {
    await pret();
    const v = await enTantQue(pool, qui, (tx) => vueDuMois(tx, ent, '2027-01'));
    expect(v.certificats.map((c) => [c.piece.numero, c.date, c.ttc, c.retenue])).toEqual([['A-118', '2027-01-08', '504.622', '5.046'], ['A-118', '2027-01-20', '684.379', '6.844']]);
    // Chaque certificat dit sa TVA au taux de la facture, arrondie sur ce qui a été réglé : 80,570 puis 109,271.
    expect(v.certificats.map((c) => [c.ht, c.tva])).toEqual([['424.052', '80.570'], ['575.108', '109.271']]);
    expect([v.total.ht, v.total.retenue, v.retenueDuMois]).toEqual(['999.160', '11.890', '11.890']);
  }, 240_000);

  it('elle n\'est pas dans la liste des achats ; un avoir s\'en déduit comme à l\'écran, un acompte non, et rien d\'autre qu\'une facture n\'y entre', async () => {
    await pret();
    const l = (await appeler('GET', `/entreprises/${ent}/achats`, jeton)).corps as { achats?: Json[]; lignes?: Json[]; total?: unknown };
    expect(JSON.stringify(l)).toContain('F-9');
    expect(JSON.stringify(l)).not.toMatch(/A-118|NB-7/);
    const bois = (D.achatsAvant as { id: string; number: string }[]).find((x) => x.number === 'A-118') ?? { id: '' };
    const piece = (id: string, plus: Json) => encoder({ id, kind: 'facture', supplierId: 'f-bois', number: id, date: '2026-12-20', currency: 'DT', exchangeRate: 1, withholdingRate: 0, fees: 0, tvaRecuperable: false, achatLie: '',
      lines: [{ label: 'Retour', qty: 1, unitPrice: 100, vatRate: 0, destination: 'charge' }], payments: [], ...plus });
    const rattache = await envoyer([{ collection: 'purchases', cle: 'AC-1', rang: 5, revision: null, contenu: piece('AC-1', { kind: 'acompte', achatLie: bois.id }) }]);
    expect([rattache.statut, String(rattache.corps.motif)]).toEqual([403, expect.stringContaining('L\'acompte AC-1 se rattache à une facture d\'avant SkanFact : baisse plutôt ce qu\'il en reste à payer')]);
    expect((await envoyer([{ collection: 'achatsAvant', cle: 'AC-1', rang: 5, revision: null, contenu: piece('AC-1', { kind: 'acompte' }) }])).statut).toBe(403);
    expect((await admin.query(`select count(*)::int n from achats.piece where entreprise = $1 and ref_v10 = 'AC-1'`, [ent])).rows[0].n).toBe(0);
    // L'avoir : 1 % de sa retenue avec lui. Mêmes comptes et mêmes sommes qu'à l'écran, et la retenue du second règlement baisse des deux côtés.
    const lignes = [{ label: 'Porte rendue', qty: 1, unitPrice: 100, vatRate: 19, destination: 'charge' }], av = { kind: 'avoir', achatLie: bois.id, withholdingRate: 1, tvaRecuperable: true, lines: lignes };
    expect((await envoyer([{ collection: 'purchases', cle: 'AV-1', rang: 5, revision: null, contenu: piece('AV-1', av) }])).statut).toBe(200);
    const avec = { ...D, purchases: [...(D.purchases as Json[]), { id: 'AV-1', supplierId: 'f-bois', number: 'AV-1', date: '2026-12-20', currency: 'DT', exchangeRate: 1, fees: 0, payments: [], ...av }] };
    const sansMot = (l: string[]) => l.map((x) => x.replace(/ (?:Achat|Avoir) .* (D\d+ C\d+)$/, ' $1')).sort();
    const v10 = C.journalEntries(avec, societe, {}, { sections: ['achats', 'reglements'] });
    expect(sansMot(lues((await tenues(ent, ['achat', 'reglement_fournisseur'])).filter((x) => x.piece !== 'F-9')))).toEqual(sansMot(attendues(v10.filter((x) => x.piece !== 'F-9'))));
    expect((await tenues(ent, ['achat'])).filter((x) => x.piece === 'AV-1').map((x) => `${x.compte.slice(0, 3)} ${x.debit}/${x.credit}`)).toEqual(['401 119000/0', '436 0/19000', '606 0/100000']);
    const reponse = await envoyer([{ collection: 'purchases', cle: 'AV-1', rang: null, revision: await revisionDe('purchases', 'AV-1'), contenu: null }]);
    expect(reponse.statut).toBe(200);
  }, 240_000);

  it('un règlement retiré quitte les livres ; la facture retirée ne laisse rien', async () => {
    await pret();
    const ningbo = (D.achatsAvant as { id: string; number: string }[]).find((x) => x.number === 'NB-7') as Json & { id: string };
    const changer = async (contenu: unknown) => { const r = await envoyer([{ collection: 'achatsAvant', cle: ningbo.id, rang: contenu === null ? null : 1, revision: await revisionDe('achatsAvant', ningbo.id), contenu }]); expect(r.statut, JSON.stringify(r.corps)).toBe(200); };
    await changer(encoder({ ...ningbo, payments: [] }));
    expect((await tenues(ent, ['reglement_fournisseur'])).filter((l) => l.piece === 'NB-7')).toEqual([]);
    const pieces = async () => (await admin.query('select numero_fournisseur n, avant from achats.piece where entreprise = $1 order by 1', [ent])).rows.map((x) => [x.n, x.avant]);
    expect(await pieces()).toEqual([['A-118', true], ['F-9', false], ['NB-7', true]]);
    await changer(null);
    expect(await pieces()).toEqual([['A-118', true], ['F-9', false]]);
  }, 240_000);

  it('le client qui garde une retenue sur une facture d\'avant : son compte soldé, l\'État doit la différence', async () => {
    await pret();
    const t = await tenues(ent, ['encaissement_avant']);
    expect(lues(t)).toEqual(attendues(C.journalEntries(D, societe, {}, { sections: ['encaissements'] })));
    expect(t.map((l) => `${l.compte.slice(0, 6)} ${l.debit}/${l.credit}`)).toEqual(['411007 0/1190000', expect.stringMatching(/^4[34]\d* 11900\/0$/), '532 1178100/0']);
  }, 240_000);
});
