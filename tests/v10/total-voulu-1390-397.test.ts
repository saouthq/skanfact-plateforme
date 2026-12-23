// Le « Total voulu », au serveur (1.390.397, M58 ; docs/facture-details.md) : une facture dont la remise est un montant s'émet au
// total convenu, se scelle avec ce montant et sa base (0297), se corrige par un avoir à sa part, et se lit chez le client. Un
// montant de travers se refuse avant le numéro ; un ticket de caisse, lui, ne se remise qu'en pour cent.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { declarerGestesCaisse } from '../../serveur/caisse/gestes.ts';
import { routesCaisse } from '../../serveur/caisse/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { MOTIFS, relireLeContenu } from '../../serveur/service/contenus.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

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
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

const dec = (n: number) => (Number.isInteger(n) ? n : { '~n': String(n) });
const ligne = (label: string, unitPrice: number, plus: Obj = {}): Obj => ({ label, description: '', qty: 1, unit: '', unitPrice: dec(unitPrice), vatRate: 19, ...plus });

describe('1.390.397 : la remise en montant d\'un « Total voulu », au serveur', () => {
  it('la facture fait 600 tout rond, se scelle avec sa remise ; l\'avoir en porte la part ; un montant de travers se refuse', async () => {
    const email = `total-${Date.now()}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: 'Mongi', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const ent = String((await appeler('POST', '/entreprises-essai', jeton)).corps.id);
    await appeler('POST', '/moi/code', jeton, { methode: 'application' });
    const objet = async (cle: string) => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.cle === cle);
    const ecrire = (changements: Obj[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
    const client = { id: 'c-lot', name: 'Lotfi', currency: 'DT' };
    await ecrire([{ collection: 'clients', cle: 'c-lot', rang: 0, revision: null, contenu: client }]);
    const doc = (id: string, plus: Obj): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', date: '2026-10-01', dueDate: '2026-10-31', clientId: 'c-lot', lines: [ligne('Vidange', 300), ligne('Freins', 230)],
      discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', calcul: 2, payments: [], ...plus });
    const emettre = (route: string, document: Obj, netAPayer: string) => appeler('POST', `/entreprises/${ent}/dossier-v10/${route}`, jeton, { document, client, revision: null, rang: 0, netAPayer });
    const remise = { discountAmount: dec(26.639), discountOn: 530 };

    // Ce qui n'est pas une remise : plus que ses lignes, un montant négatif, une décimale que le dinar n'a pas.
    for (const [quoi, plus, motif] of [
      ['plus que tout', { discountAmount: 531, discountOn: 530 }, 'Une remise va de 0 à 100 % : corrige-la avant d\'émettre.'],
      ['une hausse', { discountAmount: -10, discountOn: 530 }, 'Une remise va de 0 à 100 % : corrige-la avant d\'émettre.'],
      ['un dixième de millime', { discountAmount: dec(26.6391), discountOn: 530 }, 'La remise de la pièce (26.6391) n\'est pas un nombre à 3 décimales au plus : corrige-le avant d\'émettre.'],
    ] as [string, Obj, string][]) {
      const r = await emettre('emettre', doc('f0', plus), '600.000');
      expect([r.statut, r.corps.motif], quoi).toEqual([403, motif]);
    }

    const r = await emettre('emettre', doc('f1', remise), '600.000');
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const enBase = async (ref: string) => (await admin.query('select id, remise_montant::text m, remise_sur::text s, taux_remise::text t, remise::text r, net_ht::text ht, total_ttc::text ttc, serie from ventes.piece where entreprise = $1 and ref_v10 = $2', [ent, ref])).rows[0] as Record<string, string>;
    expect(await enBase('f1')).toMatchObject({ m: '26639', s: '530000', t: '0', r: '26639', ht: '503361', ttc: '600000' });

    // Une fois émise, le montant est scellé : ni l'écran ni la base ne le changent, et la relecture de la chaîne le retrouve.
    const f1 = await objet('f1');
    expect(f1?.contenu).toMatchObject({ number: 'FAC-2026-001', discountAmount: { '~n': '26.639' }, discountOn: 530 });
    const change = await ecrire([{ collection: 'documents', cle: 'f1', rang: f1?.rang ?? null, revision: f1?.revision ?? null, contenu: { ...f1?.contenu, discountAmount: 30 } }]);
    expect([change.statut, String(change.corps.motif)]).toEqual([403, expect.stringContaining('FAC-2026-001')]);
    const { serie } = await enBase('f1');
    const relire = () => relireLeContenu(pool, ent, `serie:${serie}`, 1, new Date());
    expect(await relire()).toEqual({ ok: true, pieces: 1 });
    await expect(admin.query('update ventes.piece set remise_montant = 30000 where entreprise = $1 and ref_v10 = $2', [ent, 'f1'])).rejects.toThrow();
    // Retouché par-dessous la base, il se voit : l'empreinte de la pièce le porte.
    const parDessous = async (montant: number) => {
      await admin.query('set session_replication_role = replica');
      try { await admin.query('update ventes.piece set remise_montant = $3 where entreprise = $1 and ref_v10 = $2', [ent, 'f1', montant]); } finally { await admin.query('set session_replication_role = origin'); }
    };
    await parDessous(30000);
    expect(await relire()).toEqual({ ok: false, pieces: 1, rang: 1, motif: MOTIFS.modifiee });
    await parDessous(26639);
    expect(await relire()).toEqual({ ok: true, pieces: 1 });

    // Un avoir d'une seule des deux lignes : la part de la remise qui lui revient (26,639 × 300 / 530), au millime de l'écran.
    const avoir = await emettre('emettre-avoir', doc('a1', { ...remise, type: 'avoir', dueDate: '', applyStamp: false, creditOf: 'f1', creditOfNumber: 'FAC-2026-001', creditReason: 'Geste commercial', lines: [ligne('Vidange', 300)] }), '339.056');
    expect(avoir.statut, JSON.stringify(avoir.corps)).toBe(200);
    expect(await enBase('a1')).toMatchObject({ m: '26639', s: '530000', r: '15079', ht: '284921', ttc: '339056' });

    // Le client lit la même remise.
    const lien = await appeler('POST', `/entreprises/${ent}/espace/liens`, jeton, { client: 'c-lot', piece: 'f1' });
    const vue = (await appeler('POST', '/espace', undefined, { jeton: lien.corps.jeton })).corps as { pieces: { net: string; document: Obj }[] };
    expect(vue.pieces[0]).toMatchObject({ net: '600.000', document: { discountAmount: { '~n': '26.639' }, discountOn: 530 } });

    // Au comptoir, la limite du caissier se lit sur un pour cent : une remise en montant ne passe pas.
    expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '0' })).statut).toBe(200);
    const ticket = await appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, jeton, { document: doc('t1', { ...remise, ticket: true, status: 'envoyée', dueDate: '2026-10-01', applyStamp: false,
      payments: [{ id: 'p1', date: '2026-10-01', amount: dec(599), method: 'especes', accountId: '', reference: '', note: '' }] }), rang: 5, netAPayer: '599.000' });
    expect([ticket.statut, ticket.corps.motif]).toEqual([403, 'Une remise va de 0 à 100 % : corrige-la avant d\'émettre.']);
  });
});
