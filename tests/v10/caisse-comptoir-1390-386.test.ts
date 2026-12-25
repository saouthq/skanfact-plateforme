// Le comptoir, vu du serveur (1.390.386 ; docs/caisse.md) : une caisse s'appelle comme on l'a nommée ; un ticket d'une autre
// caisse se retrouve par son numéro entier et se rend ici ; le code d'un responsable se vérifie quand il approuve ; et un
// ticket garde qui a vendu, et où.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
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

type Obj = Record<string, unknown>;
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() as Obj };
}
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `comptoir-${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const an = aujourdhui.slice(0, 4);

beforeAll(async () => {
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await pool.end(); });

// La boutique de Salma, sur deux niveaux : sa première caisse s'appelle « Rez-de-chaussée ».
async function boutique() {
  const salma = await personne('Salma', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Boutique Essai' })).corps.id);
  await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
  expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements: [
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Rez-de-chaussée', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
  ] })).statut).toBe(200);
  const caissier = async (prenom: string, poste: string) => {
    const p = await personne(prenom, poste);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p;
  };
  const caisses = `/entreprises/${ent}/caisse/caisses`;
  const etat = async (jeton: string) => (await appeler('GET', `/entreprises/${ent}/caisse`, jeton)).corps as { caisses: { id: string; nom: string }[] };
  const compte = async (cle: string) => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, salma.jeton)).corps.objets as { collection: string; cle: string; revision: number; contenu: Obj }[]).find((o) => o.collection === 'accounts' && o.cle === cle);
  const ouvrir = (jeton: string, fond: string, caisse?: string) => appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond, ...(caisse ? { caisse } : {}) });
  const vendre = (jeton: string, id: string, qty: number) => appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, jeton, { rang: 0, netAPayer: `${35 * qty}.000`, document: {
    id, type: 'facture', ticket: true, number: '', date: aujourdhui, dueDate: aujourdhui, clientId: '', subject: '', reference: '',
    lines: [{ itemId: '', label: 'Sandale', unit: '', qty, unitPrice: 35, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', notes: '', withholdingRate: 0,
    lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(), caisse: { mode: 'especes', recu: null, rendu: null },
    payments: [{ id: `p-${id}`, date: aujourdhui, amount: 35 * qty, method: 'especes', accountId: 'k-caisse', reference: '', note: '' }] } });
  return { salma, ent, caisses, etat, compte, ouvrir, vendre, caissier };
}

describe('une caisse porte le nom qu\'on lui a donné (S7)', () => {
  it('avant sa première ouverture elle se montre, se compte et se renomme ; son compte suit', async () => {
    const { salma, caisses, etat, compte, ouvrir } = await boutique();
    // Rien n'a encore ouvert : la première se montre quand même, sous son nom, et la suivante a son prix.
    const avant = (await appeler('GET', caisses, salma.jeton)).corps as { caisses: { id: string; nom: string; prefixe: string; depot: string | null }[] };
    expect(avant.caisses).toEqual([{ id: 'premiere', nom: 'Rez-de-chaussée', prefixe: 'TIC', depot: null }]);
    // Renommée avant de naître : elle naît sous ce nom, et la Trésorerie le lit aussi.
    const r = await appeler('PUT', `${caisses}/premiere`, salma.jeton, { nom: 'Comptoir du bas' });
    expect(r.corps).toMatchObject({ ok: true, compte: { cle: 'k-caisse', contenu: { name: 'Comptoir du bas', kind: 'caisse' } } });
    const k = await compte('k-caisse');
    expect([k?.contenu.name, k?.revision]).toEqual(['Comptoir du bas', (r.corps.compte as Obj).revision]);
    expect((await ouvrir(salma.jeton, '0')).statut).toBe(200);
    expect((await etat(salma.jeton)).caisses.map((c) => c.nom)).toEqual(['Comptoir du bas']);
  });

  it('un compte nommé autrement que sa caisse garde son nom', async () => {
    const { salma, caisses, etat, compte } = await boutique();
    const t = (await appeler('POST', caisses, salma.jeton, { nom: 'Étage' })).corps as { compte: { cle: string } };
    const [rdc, etage] = (await etat(salma.jeton)).caisses;
    expect([rdc?.nom, etage?.nom]).toEqual(['Rez-de-chaussée', 'Étage']);
    // Salma a nommé le tiroir de l'étage à sa façon dans la Trésorerie.
    const k = await compte(t.compte.cle);
    expect((await appeler('POST', `${caisses.replace('/caisse/caisses', '/dossier-v10')}`, salma.jeton, { changements: [{ collection: 'accounts', cle: t.compte.cle, rang: 1, revision: k?.revision, contenu: { ...k?.contenu, name: 'Tiroir de Rania' } }] })).statut).toBe(200);
    const r = await appeler('PUT', `${caisses}/${etage?.id}`, salma.jeton, { nom: 'Premier étage' });
    expect(r.corps).toEqual({ ok: true });
    expect((await compte(t.compte.cle))?.contenu.name).toBe('Tiroir de Rania');
    expect((await etat(salma.jeton)).caisses.map((c) => c.nom)).toEqual(['Rez-de-chaussée', 'Premier étage']);
  });
});

describe('un ticket d\'une autre caisse (S23)', () => {
  it('le numéro entier le donne, avec ses retours ; l\'argent rendu sort du tiroir de qui rend, et de son Z', async () => {
    const { salma, ent, caisses, etat, ouvrir, vendre, caissier } = await boutique();
    expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, salma.jeton, { code: '1357' })).statut).toBe(200);
    await appeler('POST', caisses, salma.jeton, { nom: 'Étage' });
    const [rdc, etage] = (await etat(salma.jeton)).caisses;
    const olfa = await caissier('Olfa', 'Poste du bas'), rania = await caissier('Rania', 'Poste de l\'étage');
    expect((await ouvrir(olfa.jeton, '0', rdc?.id)).statut).toBe(200);
    expect((await ouvrir(rania.jeton, '100', etage?.id)).statut).toBe(200);
    const v = await vendre(olfa.jeton, 't1', 2);
    expect(v.corps.numero).toBe(`TIC-${an}-001`);
    // (S26) Le ticket garde qui a vendu, et à quelle caisse puisqu'il y en a deux.
    expect((v.corps.contenu as Obj).vendu).toEqual({ par: 'Olfa', caisse: 'Rez-de-chaussée' });

    const chercher = (numero: string) => appeler('GET', `/entreprises/${ent}/caisse/ticket?numero=${encodeURIComponent(numero)}`, rania.jeton);
    // Rania ne le lit pas dans son dossier : ce n'est pas une de ses ventes.
    const lus = ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, rania.jeton)).corps.objets as { cle: string; contenu: Obj }[]).filter((o) => o.cle === 't1');
    expect(lus.some((o) => o.contenu.number)).toBe(false);
    const t = await chercher(` tic-${an}-001 `);
    expect(t.corps).toMatchObject({ qui: 'Olfa', caisse: 'Rez-de-chaussée', avoirs: [], ticket: { cle: 't1', contenu: { number: `TIC-${an}-001` } } });
    // Un numéro coupé, ou qui n'existe pas : rien, et la phrase dit de le relire.
    for (const faux of ['001', `TIC-${an}`, `TIC-${an}-009`, '']) {
      const r = await chercher(faux);
      expect([r.statut >= 400, String(r.corps.motif)]).toEqual([true, `Aucun ticket ne porte le numéro ${faux} : relis-le en haut du ticket.`]);
    }

    // Elle en rend une, avec le code de Salma : l'avoir est à elle, l'argent sort de SON tiroir.
    const rendre = (id: string) => appeler('POST', `/entreprises/${ent}/dossier-v10/rendre`, rania.jeton, { ticket: 't1', rang: null, netAPayer: '35.000', responsable: { utilisateur: salma.id, code: '1357' },
      avoir: { id, type: 'avoir', number: '', status: 'émis', date: aujourdhui, dueDate: '', clientId: '', subject: 'Retour sur le ticket', reference: '', creditOf: 't1', creditReason: 'Trop petite',
        lines: [{ itemId: '', label: 'Sandale', unit: '', qty: 1, unitPrice: 35, vatRate: 0, ligneTicket: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, notes: '', withholdingRate: 0, lang: 'fr', currency: 'DT', exchangeRate: '', payments: [], createdAt: 1, issuedTs: Date.now() },
      paiement: { id: `p-${id}`, date: aujourdhui, amount: -35, method: 'especes', accountId: 'k-caisse', reference: '', note: 'Rendu sur le ticket' } });
    expect((await rendre('a1')).corps).toMatchObject({ numero: `AVO-${an}-001`, avoir: { contenu: { retourCaisse: { faitPar: 'Rania', approuvePar: 'Salma' } } } });
    // Relu, il porte son retour : l'écran ne propose que ce qui reste.
    expect(((await chercher(`TIC-${an}-001`)).corps.avoirs as { cle: string }[]).map((a) => a.cle)).toEqual(['a1']);
    const fermer = async (jeton: string, compte: string) => (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte })).corps.z;
    expect(await fermer(rania.jeton, '65')).toMatchObject({ caisse: 'Étage', nombre: 0, retours: 1, retoursTtc: '35.000', attendu: '65.000', ecart: '0.000' });
    expect(await fermer(olfa.jeton, '70')).toMatchObject({ caisse: 'Rez-de-chaussée', nombre: 1, retours: 0, attendu: '70.000', ecart: '0.000' });
  });
});

describe('le code d\'un responsable (S25)', () => {
  it('se vérifie quand il approuve, n\'ouvre rien, et la vente le revérifie', async () => {
    const { salma, ent, ouvrir, caissier } = await boutique();
    expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, salma.jeton, { code: '1357' })).statut).toBe(200);
    const olfa = await caissier('Olfa', 'Poste du bas');
    expect((await ouvrir(olfa.jeton, '0')).statut).toBe(200);
    const accord = (utilisateur: string, code: string) => appeler('POST', `/entreprises/${ent}/caisse/accord`, olfa.jeton, { responsable: { utilisateur, code } });
    expect((await accord(salma.id, '1358')).corps.motif).toBe('Ce code de responsable ne correspond pas : retape-le.');
    expect((await accord(olfa.id, '1357')).corps.motif).toContain('ette personne n\'approuve pas à la caisse');
    expect(await accord(salma.id, '1357')).toEqual({ statut: 200, corps: { nom: 'Salma' } });
  });
});
