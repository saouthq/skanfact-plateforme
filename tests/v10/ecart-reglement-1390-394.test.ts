// L'écart de règlement, tenu par le serveur (1.390.394, M52 ; docs/facture-details.md) : dix millimes au plus par facture, sur un
// vrai paiement, en dinars ; il solde la facture sans argent, et son écriture va aux charges (63) ou aux produits (73) divers.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { ECART } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Obj = Record<string, unknown>;
type Objet = { collection: string; cle: string; rang: number | null; contenu: Obj; revision: number };
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() as Obj };
}
beforeAll(async () => {
  await admin.connect();
  await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
    select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx)]);
  await app.ready();
});
// La console de ce test n'existe pas : ses avis ne restent pas à livrer pour les tests qui suivent.
const entreprises: string[] = [];
afterAll(async () => {
  await admin.query('update socle.avis set abandonne_le = now() where entreprise = any($1) and livre_le is null and abandonne_le is null', [entreprises]);
  await app.close(); await admin.end(); await pool.end();
});

const dec = (n: number) => (Number.isInteger(n) ? n : { '~n': String(n) });
const paiement = (id: string, amount: number, plus: Obj = {}): Obj => ({ id, date: '2026-10-05', amount: dec(amount), method: 'especes', accountId: '', reference: '', note: '', ...plus });
const ecart = (id: string, amount: number, ecartDe: string | undefined, plus: Obj = {}): Obj => paiement(id, amount, { method: 'ecart', accountId: ECART, ...(ecartDe ? { ecartDe } : {}), ...plus });

describe('1.390.394 : le millime d\'arrondi d\'une facture, au serveur', () => {
  it('soldé, il paie la facture sans argent ; hors limite, sans son paiement ou sur un achat, il est refusé en entier', async () => {
    const email = `ecart-${Date.now()}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: 'Mongi', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const ent = String((await appeler('POST', '/entreprises-essai', jeton)).corps.id);
    entreprises.push(ent);
    await appeler('POST', '/moi/code', jeton, { methode: 'application' });
    const objet = async (cle: string) => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.cle === cle);
    const ecrire = (changements: Obj[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
    const client = { id: 'c-lot', name: 'Lotfi', currency: 'DT' };
    await ecrire([{ collection: 'clients', cle: 'c-lot', rang: 0, revision: null, contenu: client }, { collection: 'suppliers', cle: 's-1', rang: 0, revision: null, contenu: { id: 's-1', name: 'STEG' } }]);
    const emettre = async (id: string, plus: Obj, net: string) => {
      const r = await appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { document: { id, type: 'facture', number: '', status: 'brouillon', date: '2026-10-01', dueDate: '2026-10-31', clientId: 'c-lot',
        lines: [{ label: 'Vidange', description: '', qty: 1, unit: '', unitPrice: dec(71.429), vatRate: 19 }], discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', calcul: 2, payments: [], ...plus }, client, revision: null, rang: 0, netAPayer: net });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    };
    const payer = async (id: string, payments: Obj[]) => { const o = await objet(id); return ecrire([{ collection: 'documents', cle: id, rang: o?.rang ?? null, revision: o?.revision ?? null, contenu: { ...o?.contenu, payments } }]); };
    const reste = async (id: string) => String(((await appeler('GET', `/entreprises/${ent}/ventes`, jeton)).corps.lignes as { refV10?: string; numero: string; reste: string }[])
      .find((v) => v.numero === (id === 'f1' ? 'FAC-2026-001' : 'FAC-2026-002'))?.reste);
    await emettre('f1', {}, '86.001');

    // Hors de la règle : rien n'est enregistré, le paiement avec lui non plus.
    const p1 = paiement('p1', 85.99);
    for (const [quoi, payments] of Object.entries({
      'plus de dix millimes': [p1, ecart('e1', 0.011, 'p1')], 'sans son paiement': [p1, ecart('e1', 0.001, undefined)], 'un paiement inconnu': [p1, ecart('e1', 0.001, 'p9')],
      'deux écarts, onze millimes en tout': [p1, paiement('p2', 0.5), ecart('e1', 0.005, 'p1'), ecart('e2', 0.006, 'p2')], 'deux sur le même': [p1, ecart('e1', 0.001, 'p1'), ecart('e2', 0.001, 'p1')],
      'un écart d\'écart': [p1, ecart('e1', 0.001, 'p1'), ecart('e2', 0.001, 'e1')],
    })) {
      const r = await payer('f1', payments);
      expect([r.statut, r.corps.motif], quoi).toEqual([403, 'L\'écart d\'arrondi qui solde la facture FAC-2026-001 dépasse la limite, ou ne va avec aucun de ses paiements : recharge la page ; rien n\'a été enregistré.']);
    }
    expect(await reste('f1')).toBe('86.001');

    // Le client donne 86 : payée, un seul règlement annoncé (de 86), la facture réglée, et l'écriture d'un millime en charge.
    expect((await appeler('POST', `/entreprises/${ent}/avis-abonnements`, jeton, { url: 'https://console.exemple.tn/avis', evenements: ['reglement.enregistre', 'facture.reglee'] })).statut).toBe(201);
    expect((await payer('f1', [paiement('p1', 86), ecart('e1', 0.001, 'p1')])).statut).toBe(200);
    expect(await reste('f1')).toBe('0.000');
    const avis = (await admin.query('select evenement from socle.avis where entreprise = $1', [ent])).rows as { evenement: string }[];
    expect(avis.map((x) => x.evenement).sort()).toEqual(['facture.reglee', 'reglement.enregistre']);
    const ecritures = async () => (await admin.query(`select e.journal, e.libelle, json_agg(json_build_array(l.compte, l.debit::text, l.credit::text) order by l.rang) lignes from compta.ecriture e join compta.ligne l on l.ecriture = e.id
      where e.entreprise = $1 and e.origine_type = 'encaissement' group by e.id order by e.rang`, [ent])).rows as { journal: string; libelle: string; lignes: string[][] }[];
    expect((await ecritures()).filter((x) => x.journal === 'OD')).toEqual([{ journal: 'OD', libelle: 'Écart de règlement FAC-2026-001 — Lotfi', lignes: [['63', '1', '0'], ['411', '0', '1']] }]);
    // Le même livre que l'écran, ligne à ligne.
    const C = ecranDeLaPlateforme('core.js') as { journalEntries: (d: Obj, s: Obj, p: Obj, o: Obj) => Obj[]; ECART: string };
    const lue = (await objet('f1'))?.contenu as Obj, sans = (v: unknown): unknown => (Array.isArray(v) ? v.map(sans) : v && typeof v === 'object' ? ('~n' in v ? Number((v as Obj)['~n']) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sans(x)]))) : v);
    const ecran = C.journalEntries({ clients: [client], documents: [sans(lue)], purchases: [], accounts: [], movements: [] }, { currency: 'DT' }, { from: '2026-10-01', to: '2026-10-31' }, { sections: ['encaissements'] });
    expect(ecran.map((l) => [l.journal, l.account, Math.round(Number(l.debit) * 1000), Math.round(Number(l.credit) * 1000)]))
      .toEqual((await ecritures()).flatMap((x) => x.lignes.map(([c, d, k]) => [x.journal, c, Number(d), Number(k)])));
    expect(C.ECART).toBe(ECART);

    // Donné en trop : un produit. Le paiement retiré sans son écart : refusé ; avec lui : la facture redevient due en entier.
    expect((await payer('f1', [paiement('p1', 86.002), ecart('e1', -0.001, 'p1')])).statut).toBe(200);
    expect((await ecritures()).find((x) => x.journal === 'OD')?.lignes).toEqual([['73', '0', '1'], ['411', '1', '0']]);
    expect((await payer('f1', [ecart('e1', 0.001, 'p1')])).statut).toBe(403);
    expect((await payer('f1', [])).statut).toBe(200);
    expect(await reste('f1')).toBe('86.001');

    // (1.390.399) L'argent rendu : l'écart du remboursement défait celui de l'encaissement, la limite se compte avec les signes ;
    // mais chacun s'y tient, sinon deux écarts d'un dinar passeraient en se compensant.
    const rendre = (e: number) => payer('f1', [paiement('p1', 86), ecart('e1', e, 'p1'), paiement('r1', -86), ecart('e2', -e, 'r1')]);
    expect((await rendre(0.006)).statut).toBe(200);
    expect(await reste('f1')).toBe('86.001');
    expect((await rendre(1)).statut).toBe(403);

    // Ni en euros, ni sur un achat.
    await emettre('f2', { currency: 'EUR', exchangeRate: dec(3.4), applyStamp: false, lines: [{ label: 'Site', description: '', qty: 1, unit: '', unitPrice: 100, vatRate: 19 }] }, '119.00');
    expect((await payer('f2', [paiement('p5', 118.99, { exchangeRate: dec(3.4) }), ecart('e5', 0.01, 'p5')])).statut).toBe(403);
    const achat = await ecrire([{ collection: 'purchases', cle: 'a-1', rang: 0, revision: null, contenu: { id: 'a-1', kind: 'facture', number: 'STEG-1', date: '2026-10-02', supplierId: 's-1', currency: 'DT', fees: 0, withholdingRate: 0,
      lines: [{ label: 'Électricité', qty: 1, unitPrice: 100, vatRate: 19, destination: 'charge' }], payments: [paiement('p6', 118.999), ecart('e6', 0.001, 'p6')] } }]);
    expect([achat.statut, String(achat.corps.motif)]).toEqual([403, expect.stringContaining('L\'écart d\'arrondi')]);
  });
});
