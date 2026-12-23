// L'identité d'une pièce émise, tenue par le serveur (1.390.392, Y28 ; docs/facture-details.md) : il l'écrit en émettant, d'après
// SES fiches ; un écran ne la pose, ne la change ni ne la retire ; un brouillon, un devis et un ticket n'en ont pas. La 0296 rend
// aux pièces d'avant ce que leur copie scellée sait, sans toucher ce qui est scellé.

import fs from 'node:fs';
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

const lunara: Obj = { id: 'c-lun', name: 'Lunara Café', matricule: '7654321B/A/M/000', contact: 'Selma Haddad', email: 'selma@lunara.tn', phone: '98 111 222', address: '3 rue de Marseille', city: '1000 Tunis', currency: 'DT', notes: 'paie tard' };
const SOCIETE = { name: 'Studio Kairos SUARL', matricule: '1234567A/A/M/000', address: '12 rue du Lac\n1053 Tunis', phone: '71 000 111', bank: 'BIAT', rib: '08001000000001234538', tagline: 'Des sites qui vendent' };
const piece = (id: string, plus: Obj = {}): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', date: '2026-10-01', dueDate: '2026-10-31', clientId: 'c-lun', subject: 'Site vitrine',
  lines: [{ label: 'Site vitrine', description: '', qty: 1, unit: '', unitPrice: 1000, vatRate: 19 }], discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, payments: [], ...plus });

let n = 0;
async function entreprise(essai = true) {
  const email = `identite-${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: 'Youssef', motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  const ent = String((await appeler('POST', essai ? '/entreprises-essai' : '/entreprises', jeton, essai ? undefined : { raisonSociale: SOCIETE.name })).corps.id);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  const objet = async (collection: string, cle: string) => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.collection === collection && o.cle === cle);
  // Un objet écrit par l'écran, tel quel : `contenu` remplace le tout.
  const ecrire = async (collection: string, cle: string, faire: (contenu: Obj) => Obj) => {
    const o = await objet(collection, cle);
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection, cle, rang: o?.rang ?? null, revision: o?.revision ?? null, contenu: faire(o?.contenu ?? {}) }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  };
  const emettre = async (cle: string, netAPayer: string, o: { route?: string; envoye?: Obj; client?: Obj } = {}) => {
    const d = await objet('documents', cle);
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10/${o.route ?? 'emettre'}`, jeton, { document: { ...d?.contenu, ...o.envoye }, client: o.client ?? lunara, revision: d?.revision ?? null, rang: d?.rang ?? 0, netAPayer });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    return r.corps.contenu as Obj;
  };
  const identite = async (cle: string) => (await objet('documents', cle))?.contenu.identite as { entiere?: boolean; societe?: Obj; client?: Obj } | undefined;
  await ecrire('_racine', 'company', (c) => ({ ...c, ...SOCIETE }));
  await ecrire('clients', 'c-lun', () => lunara);
  return { ent, jeton, objet, ecrire, emettre, identite };
}
const FIGEE = { entiere: true, societe: SOCIETE, client: { name: 'Lunara Café', matricule: '7654321B/A/M/000', contact: 'Selma Haddad', email: 'selma@lunara.tn', phone: '98 111 222', currency: 'DT', adresseFigee: '3 rue de Marseille\n1000 Tunis' } };

describe('1.390.392 : l\'identité d\'une pièce émise, au serveur', () => {
  it('l\'émission l\'écrit d\'après les fiches du serveur, jamais d\'après l\'écran ; la pièce suivante prend les nouvelles', async () => {
    const e = await entreprise();
    // Un brouillon ne fige rien, même si un écran lui en donne une.
    await e.ecrire('documents', 'f1', () => ({ ...piece('f1'), identite: { entiere: true, client: { name: 'Un faux nom' } } }));
    expect(await e.identite('f1')).toBeUndefined();
    const emise = await e.emettre('f1', '1191.000', { envoye: { identite: { entiere: true, client: { name: 'Un faux nom' }, societe: { rib: '00000' } } }, client: { ...lunara, name: 'Un autre faux nom' } });
    expect(emise.identite).toMatchObject(FIGEE);
    expect((emise.identite as { client: Obj }).client).toEqual(FIGEE.client);
    expect(await e.identite('f1')).toEqual(emise.identite);
    // Un devis envoyé lit toujours la fiche du jour.
    await e.ecrire('documents', 'd1', () => piece('d1', { type: 'devis', number: 'DEV-2026-001', status: 'envoyé', identite: { entiere: true } }));
    expect(await e.identite('d1')).toBeUndefined();

    // Le client change de nom et l'entreprise de banque : la facture émise ne bouge pas, la suivante et l'avoir prennent les fiches du jour.
    await e.ecrire('clients', 'c-lun', (c) => ({ ...c, name: 'Lunara International', address: '9 rue Neuve', city: 'Sfax' }));
    await e.ecrire('_racine', 'company', (c) => ({ ...c, bank: 'Attijari', phone: '' }));
    expect(await e.identite('f1')).toEqual(emise.identite);
    await e.ecrire('documents', 'f2', () => piece('f2'));
    await e.emettre('f2', '1191.000');
    expect(await e.identite('f2')).toMatchObject({ entiere: true, societe: { bank: 'Attijari' }, client: { name: 'Lunara International', adresseFigee: '9 rue Neuve\nSfax' } });
    expect((await e.identite('f2'))?.societe).not.toHaveProperty('phone');
    // Une pièce préparée sans réseau, émise au retour sans avoir jamais été rangée : la même règle.
    await e.emettre('f3', '1191.000', { envoye: piece('f3') });
    expect((await e.identite('f3'))?.client).toMatchObject({ name: 'Lunara International' });
    await e.ecrire('documents', 'a1', () => piece('a1', { type: 'avoir', creditOf: 'f1', creditReason: 'Remise', applyStamp: false }));
    await e.emettre('a1', '1190.000', { route: 'emettre-avoir' });
    expect(await e.identite('a1')).toMatchObject({ entiere: true, client: { name: 'Lunara International' } });
  });

  it('une fois émise, elle reste telle quelle : un écran qui la change, ou une page ouverte avant qui la perd, n\'y fait rien', async () => {
    const e = await entreprise();
    await e.ecrire('documents', 'f1', () => piece('f1'));
    const { identite } = await e.emettre('f1', '1191.000');
    await e.ecrire('documents', 'f1', (d) => ({ ...d, emails: [{ a: 'x@exemple.tn' }], identite: { entiere: true, client: { name: 'Un faux nom' } } }));
    expect(await e.identite('f1')).toEqual(identite);
    await e.ecrire('documents', 'f1', (d) => { const sans: Obj = { ...d, remiseLe: '2026-10-05' }; delete sans.identite; return sans; });
    expect((await e.objet('documents', 'f1'))?.contenu).toMatchObject({ remiseLe: '2026-10-05', emails: [{ a: 'x@exemple.tn' }], identite });
    // Une pièce d'avant, sans identité : l'écran ne lui en invente pas une.
    await admin.query(`update socle.dossier_v10 set contenu = contenu - 'identite' where entreprise = $1 and cle = 'f1'`, [e.ent]);
    await e.ecrire('documents', 'f1', (d) => ({ ...d, identite: { entiere: true, client: { name: 'Un faux nom' } } }));
    expect(await e.identite('f1')).toBeUndefined();
  });

  it('une facture de passage n\'en garde que l\'entreprise ; un ticket de caisse, rien', async () => {
    const e = await entreprise();
    await e.emettre('p1', '1191.000', { envoye: piece('p1', { clientId: '', passage: { nom: 'Mme Trabelsi', matricule: '' } }), client: { id: '' } });
    expect((await e.identite('p1'))?.societe).toMatchObject(SOCIETE);
    expect(await e.identite('p1')).not.toHaveProperty('client');
    expect((await appeler('POST', `/entreprises/${e.ent}/caisse/ouvrir`, e.jeton, { fond: '0' })).statut).toBe(200);
    const t1 = piece('t1', { ticket: true, applyStamp: false, status: 'envoyée', payments: [{ id: 'p', date: '2026-10-01', amount: 1190, method: 'especes', accountId: '', reference: '', note: '' }] });
    // (1.390.396) Un ticket ne porte pas le timbre d'une facture : il a son tarif, éteint tant que l'entreprise ne l'allume pas (`applyStamp`). Allumé
    // ici, il valait 0 ou 0,100 selon qu'un autre essai avait déjà posé ce tarif dans la base (GitHub, 23/12/2026).
    expect((await appeler('POST', `/entreprises/${e.ent}/dossier-v10/ticket`, e.jeton, { document: t1, rang: 4, netAPayer: '1190.000' })).statut).toBe(200);
    expect(await e.identite('t1')).toBeUndefined();
  });

  it('la 0296 rend aux pièces d\'avant ce que leur copie scellée sait, une seule fois ; rien de scellé ne bouge', async () => {
    const e = await entreprise();
    for (const [cle, plus] of [['f1', {}], ['f2', {}], ['p1', { clientId: '', passage: { nom: 'Mme Trabelsi', matricule: '' } }]] as [string, Obj][]) {
      await e.ecrire('documents', cle, () => piece(cle, plus));
      await e.emettre(cle, '1191.000', cle === 'p1' ? { client: { id: '' } } : {});
    }
    const f2 = await e.identite('f2');
    await e.ecrire('documents', 'd1', () => piece('d1', { type: 'devis', number: 'DEV-2026-001', status: 'envoyé' }));
    await e.ecrire('documents', 'b1', () => piece('b1'));
    // Des pièces comme celles d'avant : sans identité.
    await admin.query(`update socle.dossier_v10 set contenu = contenu - 'identite' where entreprise = $1 and cle in ('f1', 'p1')`, [e.ent]);
    await e.ecrire('clients', 'c-lun', (c) => ({ ...c, name: 'Lunara International', address: '9 rue Neuve', city: 'Sfax' }));
    const scelle = async () => (await admin.query('select ref_v10, to_jsonb(p) p from ventes.piece p where entreprise = $1 order by ref_v10', [e.ent])).rows as { ref_v10: string; p: { copie: { societe: Obj; client: Obj } } }[];
    const avant = await scelle(), copie = avant.find((x) => x.ref_v10 === 'f1')?.p.copie;
    expect(copie?.client).toMatchObject({ raisonSociale: 'Lunara Café', identifiant: '7654321B/A/M/000', adresse: '3 rue de Marseille\n1000 Tunis' });
    const revision = (await e.objet('documents', 'f1'))?.revision ?? 0;

    const migration = fs.readFileSync(path.join(import.meta.dirname, '../../base/migrations/0296_identite_des_pieces_emises.sql'), 'utf8');
    await admin.query(migration);
    const client = { name: 'Lunara Café', matricule: '7654321B/A/M/000', adresseFigee: '3 rue de Marseille\n1000 Tunis' };
    // L'entreprise d'essai garde au serveur le nom de son ouverture : son côté ne se reprend pas.
    expect(await e.identite('f1')).toEqual({ client });
    expect((await e.objet('documents', 'f1'))?.revision).toBe(revision + 1);
    expect(await e.identite('p1')).toBeUndefined();
    expect(await e.identite('f2')).toEqual(f2);
    expect([await e.identite('d1'), await e.identite('b1')]).toEqual([undefined, undefined]);
    // Rejouée, elle ne touche plus rien ; et rien de scellé n'a bougé.
    const f1 = await e.objet('documents', 'f1');
    await admin.query(migration);
    expect(await e.objet('documents', 'f1')).toEqual(f1);
    expect(await scelle()).toEqual(avant);

    // Une vraie entreprise : le nom et le matricule scellés aussi, sur la facture d'un client comme sur celle d'un passant.
    const v = await entreprise(false);
    for (const [cle, plus] of [['f1', {}], ['p1', { clientId: '', passage: { nom: 'Mme Trabelsi', matricule: '' } }]] as [string, Obj][]) {
      await v.ecrire('documents', cle, () => piece(cle, plus));
      await v.emettre(cle, '1191.000', cle === 'p1' ? { client: { id: '' } } : {});
    }
    await admin.query(`update socle.dossier_v10 set contenu = contenu - 'identite' where entreprise = $1 and collection = 'documents'`, [v.ent]);
    await v.ecrire('_racine', 'company', (c) => ({ ...c, name: 'Kairos & Associés', matricule: '9999999Z/B/M/000' }));
    await admin.query(migration);
    const societe = { name: SOCIETE.name, matricule: SOCIETE.matricule };
    expect([await v.identite('f1'), await v.identite('p1')]).toEqual([{ client, societe }, { societe }]);
  });
});
