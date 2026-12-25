// La caisse vend depuis son magasin (1.390.423 ; docs/caisse.md). Ce que le serveur garantit : le dépôt d'un ticket est celui de la caisse
// qui l'a fait, quoi que dise l'écran ; un article rapporté rentre là où on le rapporte ; et sans rien choisir, tout reste comme avant.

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

const pool = creerPool(inject('pgApp'));
const admin = creerPool(inject('pgAdmin'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `magasin-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

beforeAll(async () => {
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await pool.end(); await admin.end(); });

// La maison : un magasin à Tunis (le dépôt principal), un à Sfax, un camion. Nadia la patronne, Sami le caissier de Tunis, Mouna celle de Sfax.
type Session = { id: string; ici: boolean } | null;
type Etat = { session: Session; caisses: { id: string; nom: string; depot: string | null; session: Session }[]; numerotation: { depot?: string } | null };
type Contenu = { depotId?: string; number: string };
async function maison() {
  const nadia = await personne('Nadia', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Maison Essai' })).corps.id);
  await appeler('POST', '/moi/code', nadia.jeton, { methode: 'application' });
  const ecrire = async (changements: unknown[], qui = nadia) => {
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, qui.jeton, { changements });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  };
  await ecrire([
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
    { collection: 'depots', cle: 'sfax', rang: 0, revision: null, contenu: { id: 'sfax', nom: 'Magasin Sfax' } },
    { collection: 'depots', cle: 'cam', rang: 1, revision: null, contenu: { id: 'cam', nom: 'Camion 1', vehicule: true, plaque: '123 TU 4567' } },
    { collection: 'catalog', cle: 'sandale', rang: 0, revision: null, contenu: { id: 'sandale', label: 'Sandale', tracked: true, initialQty: 10, initialCost: 20, unitPrice: 45, vatRate: 0 } },
  ]);
  const caissier = async (prenom: string, poste: string) => {
    const p = await personne(prenom, poste);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, nadia.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p;
  };
  const sami = await caissier('Sami', 'Comptoir Tunis'), mouna = await caissier('Mouna', 'Comptoir Sfax');
  const caisses = `/entreprises/${ent}/caisse/caisses`;
  const etat = async (jeton: string) => (await appeler('GET', `/entreprises/${ent}/caisse`, jeton)).corps as unknown as Etat;
  const ouvrir = async (jeton: string, caisse?: string) => { const r = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50', ...(caisse ? { caisse } : {}) }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r; };
  // `depot` : ce que dit l'écran. Le serveur n'en tient pas compte : c'est la caisse qui sait où elle est.
  // `coupure` : vendu sans réseau, le ticket arrive après.
  const vendre = async (jeton: string, id: string, depot?: string, coupure?: { session: string; numero: string }) => {
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, jeton, { rang: 0, netAPayer: '45.000',
      ...(coupure ? { poste: { ...coupure, precedente: '0'.repeat(64), empreinte: 'a'.repeat(63) + id.slice(-1), encaisseLe: new Date().toISOString(), horsLigne: true } } : {}), document: {
      id, type: 'facture', ticket: true, number: '', date: aujourdhui, dueDate: aujourdhui, clientId: '', subject: '', reference: '', ...(depot ? { depotId: depot } : {}),
      lines: [{ itemId: 'sandale', label: 'Sandale', unit: '', qty: 1, unitPrice: 45, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', notes: '', withholdingRate: 0,
      lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(), caisse: { mode: 'especes', recu: null, rendu: null },
      payments: [{ id: `p-${id}`, date: aujourdhui, amount: 45, method: 'especes', accountId: 'k-caisse', reference: '', note: '' }] } });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    return r.corps as unknown as { contenu: Contenu; caisse: { depot?: string } };
  };
  const nouveautes = async (jeton: string, depuis = '1') => (await appeler('GET', `/entreprises/${ent}/caisse/nouveautes?depuis=${depuis}`, jeton)).corps as unknown as { magasin?: string | null; marque: string; objets: { collection: string; cle: string }[] };
  return { nadia, sami, mouna, ent, caisses, etat, ouvrir, vendre, ecrire, nouveautes };
}

describe('la caisse vend depuis son magasin, au serveur', () => {
  it('MCS1 · Sfax a sa caisse : ses tickets sortent de Sfax, ceux de Tunis du dépôt principal, quoi que dise l\'écran', async () => {
    const { nadia, sami, mouna, caisses, etat, ouvrir, vendre } = await maison();
    await ouvrir(sami.jeton);
    // Personne n'a rien choisi : la caisse vend le stock principal, comme avant, et un écran qui se trompe n'y change rien.
    const a = await vendre(sami.jeton, 'a', 'sfax');
    expect(a.contenu).not.toHaveProperty('depotId');
    expect(a.caisse).not.toHaveProperty('depot');

    // La caisse de Sfax, ajoutée avec son magasin. Un dépôt inconnu se refuse en disant quoi faire ; un caissier ne choisit pas.
    expect((await appeler('POST', caisses, nadia.jeton, { nom: 'Sfax', depot: 'parti' })).corps.motif).toBe('Ce dépôt n\'existe plus : recharge la page, puis choisis-le dans la liste.');
    expect((await appeler('POST', caisses, sami.jeton, { nom: 'Sfax', depot: 'sfax' })).statut).toBe(403);
    expect((await appeler('POST', caisses, nadia.jeton, { nom: 'Sfax', depot: 'sfax' })).statut).toBe(200);
    const libre = (await etat(mouna.jeton)).caisses;
    expect(libre.map((k) => [k.nom, k.depot])).toEqual([['Caisse', null], ['Sfax', 'sfax']]);
    await ouvrir(mouna.jeton, libre[1]?.id);
    expect((await etat(mouna.jeton)).numerotation?.depot).toBe('sfax');
    for (const [id, dit] of [['b', undefined], ['c', 'principal'], ['d', 'cam']] as const) expect((await vendre(mouna.jeton, id, dit)).contenu.depotId, id).toBe('sfax');
    expect((await vendre(mouna.jeton, 'e')).caisse.depot).toBe('sfax');
    // Celle de Tunis n'a pas bougé.
    expect((await vendre(sami.jeton, 'f')).contenu).not.toHaveProperty('depotId');
  });

  it('MCS2 · le propriétaire change le magasin d\'une caisse ouverte : au ticket suivant ; les ventes d\'avant restent où elles sont', async () => {
    const { nadia, sami, ent, caisses, etat, ouvrir, vendre, nouveautes } = await maison();
    await ouvrir(sami.jeton);
    await vendre(sami.jeton, 'a');
    const k = (await etat(sami.jeton)).caisses[0]?.id;
    expect((await nouveautes(sami.jeton)).magasin).toBeNull();
    expect((await appeler('PUT', `${caisses}/${k}`, sami.jeton, { depot: 'sfax' })).statut).toBe(403);
    expect((await appeler('PUT', `${caisses}/${k}`, nadia.jeton, { depot: 'parti' })).corps.motif).toBe('Ce dépôt n\'existe plus : recharge la page, puis choisis-le dans la liste.');
    expect((await nouveautes(sami.jeton)).magasin).toBeNull();
    expect((await appeler('PUT', `${caisses}/${k}`, nadia.jeton, { depot: 'sfax' })).statut).toBe(200);
    // La caisse ouverte l'apprend sans se recharger ; Nadia, qui n'en tient aucune, n'a pas de magasin.
    expect((await nouveautes(sami.jeton)).magasin).toBe('sfax');
    expect(await nouveautes(nadia.jeton)).not.toHaveProperty('magasin');
    expect((await vendre(sami.jeton, 'b')).contenu.depotId).toBe('sfax');
    // Son nom changé seul ne touche pas à son magasin.
    expect((await appeler('PUT', `${caisses}/${k}`, nadia.jeton, { nom: 'Médina' })).statut).toBe(200);
    expect((await etat(sami.jeton)).caisses.map((x) => [x.nom, x.depot])).toEqual([['Médina', 'sfax']]);
    const docs = ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, nadia.jeton)).corps.objets as { collection: string; cle: string; contenu: Contenu }[]).filter((o) => o.collection === 'documents');
    expect(Object.fromEntries(docs.map((o) => [o.cle, o.contenu.depotId ?? null]))).toEqual({ a: null, b: 'sfax' });
    // Le retour au dépôt principal ne laisse rien sur le ticket.
    expect((await appeler('PUT', `${caisses}/${k}`, nadia.jeton, { depot: 'principal' })).statut).toBe(200);
    expect((await vendre(sami.jeton, 'c')).contenu).not.toHaveProperty('depotId');
    // Le journal dit qui, et d'où à où.
    const trace = (await admin.query(`select avant, apres from socle.audit where entreprise = $1 and geste = 'caisse.caisses.gerer' order by instant, id`, [ent])).rows as { avant: { depot?: string | null }; apres: { depot?: string | null } }[];
    expect(trace.map((t) => [t.avant?.depot, t.apres?.depot])).toEqual([[null, 'sfax'], [undefined, undefined], ['sfax', null]]);
  });

  it('MCS3 · un magasin retiré du dossier : la caisse vend de nouveau le stock principal, sans se bloquer', async () => {
    const { nadia, sami, ent, caisses, etat, ouvrir, vendre, ecrire, nouveautes } = await maison();
    await ouvrir(sami.jeton);
    const k = (await etat(sami.jeton)).caisses[0]?.id;
    expect((await appeler('PUT', `${caisses}/${k}`, nadia.jeton, { depot: 'sfax' })).statut).toBe(200);
    const sfax = ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, nadia.jeton)).corps.objets as { cle: string; revision: number }[]).find((o) => o.cle === 'sfax');
    await ecrire([{ collection: 'depots', cle: 'sfax', rang: null, revision: sfax?.revision, contenu: null }]);
    expect((await vendre(sami.jeton, 'a')).contenu).not.toHaveProperty('depotId');
    expect((await nouveautes(sami.jeton)).magasin).toBeNull();
    expect((await etat(sami.jeton)).caisses[0]?.depot).toBeNull();
  });

  it('MCS4 · un article acheté à Sfax et rapporté à Tunis rentre à Tunis ; et l\'inverse', async () => {
    const { nadia, sami, mouna, ent, caisses, etat, ouvrir, vendre } = await maison();
    await ouvrir(sami.jeton);
    await vendre(sami.jeton, 'tunis');
    expect((await appeler('POST', caisses, nadia.jeton, { nom: 'Sfax', depot: 'sfax' })).statut).toBe(200);
    await ouvrir(mouna.jeton, (await etat(mouna.jeton)).caisses[1]?.id);
    await vendre(mouna.jeton, 'sfax-1');
    expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia.jeton, { code: '1357' })).statut).toBe(200);
    const rendre = async (ticket: string, avoir: string, dit?: string) => {
      const r = await appeler('POST', `/entreprises/${ent}/dossier-v10/rendre`, avoir.endsWith('tunis') ? sami.jeton : mouna.jeton, { ticket, rang: 0, netAPayer: '45.000', responsable: { utilisateur: nadia.id, code: '1357' },
        paiement: { id: `r-${avoir}`, date: aujourdhui, amount: -45, method: 'especes', accountId: 'k-caisse' }, avoir: {
          id: avoir, type: 'avoir', number: '', status: 'émis', date: aujourdhui, dueDate: '', clientId: '', subject: '', reference: '', creditOf: ticket, creditReason: '', ...(dit ? { depotId: dit } : {}),
          lines: [{ itemId: 'sandale', label: 'Sandale', unit: '', qty: 1, unitPrice: 45, vatRate: 0, ligneTicket: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, notes: '', withholdingRate: 0,
          lang: 'fr', currency: 'DT', exchangeRate: '', payments: [], createdAt: 1, issuedTs: Date.now() } });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
      return (r.corps.avoir as { contenu: Contenu }).contenu;
    };
    expect(await rendre('sfax-1', 'av-tunis', 'sfax')).not.toHaveProperty('depotId');
    expect((await rendre('tunis', 'av-sfax')).depotId).toBe('sfax');
  });

  it('MCS6 · vendu pendant une coupure : le ticket garde le magasin d\'où la marchandise est partie, s\'il existe', async () => {
    const { nadia, sami, caisses, etat, ouvrir, vendre } = await maison();
    await ouvrir(sami.jeton);
    const { caisses: [k], session } = await etat(sami.jeton), annee = aujourdhui.slice(0, 4);
    expect((await appeler('PUT', `${caisses}/${k?.id}`, nadia.jeton, { depot: 'sfax' })).statut).toBe(200);
    // Pendant la coupure, la caisse vendait encore le stock principal, puis (rechargée) celui du camion.
    const coupure = (n: number) => ({ session: String(session?.id), numero: `TIC-${annee}-00${n}` });
    expect((await vendre(sami.jeton, 'a', undefined, coupure(1))).contenu).not.toHaveProperty('depotId');
    expect((await vendre(sami.jeton, 'b', 'cam', coupure(2))).contenu.depotId).toBe('cam');
    // Un dépôt que le dossier n'a pas ne s'écrit jamais.
    expect((await vendre(sami.jeton, 'c', 'parti', coupure(3))).contenu).not.toHaveProperty('depotId');
    // Le réseau revenu, la caisse vend le stock de Sfax.
    expect((await vendre(sami.jeton, 'd', 'cam')).contenu.depotId).toBe('sfax');
  });

  it('MCS5 · ce qui arrive au magasin rejoint la caisse ouverte : une réception, un achat, un transfert, un nouveau dépôt', async () => {
    const { sami, ouvrir, ecrire, nouveautes } = await maison();
    await ouvrir(sami.jeton);
    const { marque } = await nouveautes(sami.jeton);
    await ecrire([
      { collection: 'stockAdjustments', cle: 'tr-entree', rang: 0, revision: null, contenu: { id: 'tr-entree', date: aujourdhui, itemId: 'sandale', qty: 4, depotId: 'sfax', source: 'transfert', transfertId: 'tr', note: 'depuis Dépôt principal' } },
      { collection: 'depots', cle: 'sousse', rang: 2, revision: null, contenu: { id: 'sousse', nom: 'Magasin Sousse' } },
      { collection: 'purchases', cle: 'ach', rang: 0, revision: null, contenu: { id: 'ach', kind: 'facture', number: 'F-1', date: aujourdhui, supplierId: '', payments: [], lines: [{ itemId: 'sandale', label: 'Sandale', qty: 6, unitPrice: 20, vatRate: 0 }] } },
    ]);
    const { objets } = await nouveautes(sami.jeton, marque);
    expect(objets.map((o) => `${o.collection}/${o.cle}`)).toEqual(expect.arrayContaining(['stockAdjustments/tr-entree', 'depots/sousse', 'purchases/ach']));
    // Le caissier reçoit ce que le stock en lit, comme au chargement : ni le numéro de la pièce, ni le fournisseur, ni ses règlements.
    const achat = JSON.stringify(objets.find((o) => o.cle === 'ach'));
    expect(achat).toContain('"qty":6');
    expect(achat).not.toMatch(/F-1|supplierId|payments/);
  });
});
