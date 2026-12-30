// Deux caisses, deux chemins, un chiffre (1.390.391 ; docs/caisse.md, « Le fond de l'ouverture entre dans la Trésorerie »). De
// l'argent passe d'un tiroir à l'autre sans être noté : avant l'ouverture, pendant la journée, après un Z. La patronne le dit tout
// de suite, le soir, ou l'a déjà tapé dans la Trésorerie. Dans TOUS les ordres : chaque tiroir compté est ce que la Trésorerie en
// dit, par le calcul du serveur et par celui de l'écran ; rien ne reste à préciser ; aucune perte, aucun gain inventé.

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
import { commeLaV10 } from '../../serveur/v10/teif.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Json = Record<string, unknown>;
type Mouvement = { cle: string; revision: number; contenu: Json };
const C = ecranDeLaPlateforme('core.js') as { accountBalance(d: Json, c: Json, compte: string, jour: string): { balance: number } };
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Json }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const hier = (n: number) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const enTexte = (millimes: number) => (millimes / 1000).toFixed(3);
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `deux-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  return { email, jeton: String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
}

beforeAll(async () => {
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await pool.end(); });

// La boutique de Salma : le rez-de-chaussée (Ines, B) et l'étage (Rania, E). Les tiroirs contiennent `reel`, en millimes.
type Caisse = 'B' | 'E';
async function boutique() {
  const salma = await personne('Salma', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Maison Yasmine' })).corps.id);
  await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
  const envoyer = async (changements: unknown[]) => { const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); };
  await envoyer([
    { collection: 'accounts', cle: 'k-bas', rang: 0, revision: null, contenu: { id: 'k-bas', name: 'Rez-de-chaussée', kind: 'caisse', opening: 150, openingDate: aujourdhui } },
    { collection: 'accounts', cle: 'k-biat', rang: 1, revision: null, contenu: { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: aujourdhui, isDefault: true } },
  ]);
  const jetons = {} as Record<Caisse, string>;
  for (const [k, prenom, poste] of [['B', 'Ines', 'Comptoir du bas'], ['E', 'Rania', 'Comptoir du haut']] as const) {
    const p = await personne(prenom, poste);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    jetons[k] = p.jeton;
  }
  const reel: Record<Caisse, number> = { B: 150_000, E: 0 };
  // La première caisse naît à son ouverture ; la seconde se crée ensuite, avec son tiroir.
  expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jetons.B, { fond: '150', origine: 'a_preciser' })).corps).not.toHaveProperty('aPreciser');
  await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jetons.B, { compte: '150' });
  const etage = String((await appeler('POST', `/entreprises/${ent}/caisse/caisses`, salma.jeton, { nom: 'Étage' })).corps.id);
  const comptes: Record<Caisse, string> = { B: 'k-bas', E: `caisse-${etage}` };
  const caisses = (await appeler('GET', `/entreprises/${ent}/caisse`, salma.jeton)).corps.caisses as { id: string; nom: string }[];
  const ids: Record<Caisse, string> = { B: caisses.find((k) => k.id !== etage)?.id ?? '', E: etage };

  const objets = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, salma.jeton)).corps.objets as { collection: string; cle: string; revision: number; contenu: Json }[];
  const mouvements = async (): Promise<Mouvement[]> => (await objets()).filter((o) => o.collection === 'movements');
  const ouvrir = async (k: Caisse) => {
    const r = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jetons[k], { fond: enTexte(reel[k]), origine: 'a_preciser', caisse: ids[k] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    return r.corps;
  };
  const fermer = async (k: Caisse) => {
    const r = await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jetons[k], { compte: enTexte(reel[k]) });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    return Math.round(Number((r.corps.z as Json).ecart) * 1000);
  };
  type Fond = { session: string; entree: boolean; montant: string; compte: string; date: string; deja: { cle: string }[] };
  const fonds = async () => ((await appeler('GET', `/entreprises/${ent}/caisse`, salma.jeton)).corps.fonds ?? []) as Fond[];
  const dire = (session: string, origine: string) => appeler('PUT', `/entreprises/${ent}/caisse/fond/${session}`, salma.jeton, { origine });
  // Ce que la Trésorerie dit d'un tiroir : par le serveur (la carte d'ouverture) et par l'écran, sur le dossier entier.
  const deuxChemins = async () => {
    const g = (await appeler('GET', `/entreprises/${ent}/caisse/garde`, jetons.B)).corps.caisses as { id: string; garde: string }[];
    const o = await objets(), data: Json = {};
    for (const x of o) if (x.collection !== '_racine') ((data[x.collection] ??= []) as unknown[]).push(commeLaV10(x.contenu));
    const societe = commeLaV10(o.find((x) => x.collection === '_racine' && x.cle === 'company')?.contenu ?? {}) as Json;
    const un = (k: Caisse) => [g.find((x) => x.id === ids[k])?.garde, C.accountBalance(data, societe, comptes[k], aujourdhui).balance.toFixed(3)];
    // Les pertes et les gains écrits par la caisse (658, 758), l'un moins l'autre.
    const resultat = o.filter((x) => x.collection === 'movements' && ['658', '758'].includes(String(x.contenu.compte)))
      .reduce((s, x) => s + (x.contenu.kind === 'autre-entree' ? 1 : -1) * Number(commeLaV10(x.contenu.amount)), 0);
    return { B: un('B'), E: un('E'), resultat: Math.round(resultat * 1000) };
  };
  return { ent, salma: salma.jeton, jetons, ids, comptes, reel, envoyer, objets, mouvements, ouvrir, fermer, fonds, dire, deuxChemins };
}
const autreQue = (k: Caisse): Caisse => (k === 'B' ? 'E' : 'B');

describe('deux caisses, deux chemins, un chiffre', () => {
  // Les trente ordres de : ouvrir et fermer chaque caisse, et l'argent qui passe (P).
  type Geste = 'oB' | 'fB' | 'oE' | 'fE' | 'P';
  const ordres: Geste[][] = [];
  const poser = (fait: Geste[], reste: Geste[][]) => {
    if (reste.every((l) => !l.length)) { ordres.push(fait); return; }
    reste.forEach((l, i) => { if (l.length) poser([...fait, l[0] as Geste], reste.map((m, j) => (j === i ? m.slice(1) : m))); });
  };
  poser([], [['oB', 'fB'], ['oE', 'fE'], ['P']]);
  // Quand, et comment, la patronne le dit : dès qu'elle le lit, le soir (l'une ou l'autre question d'abord) ; ou elle a tapé son
  // virement dans la Trésorerie, sur le moment ou le soir, et répond « déjà noté ».
  const FACONS = ['tout de suite', 'le soir, la plus récente', 'le soir, la plus ancienne', 'tapé tout de suite', 'tapé le soir'] as const;

  // (Dans l'autre sens, trois façons suffisent : les mêmes chemins, au 758 au lieu du 658.)
  it.each([['B', FACONS], ['E', [FACONS[0], FACONS[2], FACONS[4]]]] as const)('de l\'argent sort de %s et entre dans l\'autre tiroir : trente ordres, chaque façon de le dire, et chaque tiroir est la Trésorerie', async (de, facons) => {
    const vers = autreQue(de);
    // Le tiroir qui donne reçoit d'abord de quoi donner : apporté par le gérant, noté. Une boutique neuve toutes les vingt-cinq
    // journées : le dossier reste petit, et l'essai court.
    const garnie = async () => {
      const x = await boutique();
      x.reel[de] = 900_000;
      const o = await x.ouvrir(de);
      expect((await x.dire(String(o.id), 'apport')).statut).toBe(200);
      expect(await x.fermer(de)).toBe(0);
      return x;
    };
    let la = await garnie();
    expect(ordres).toHaveLength(30);
    let k = 0;
    const faux: string[] = [];
    for (const ordre of ordres) for (const facon of facons) {
      if (k && k % 25 === 0) la = await garnie();
      const { reel, comptes, envoyer, ouvrir, fermer, fonds, dire, deuxChemins } = la;
      // Une somme à soi, pour chaque journée : aucune ne se confond avec une autre.
      const somme = 2_000 + 7 * ++k;
      const nom = `${ordre.join(' ')} · ${facon}`;
      let tape = '';
      const repondre = async () => {
        for (let l = await fonds(); l.length; l = await fonds()) {
          const f = facon === 'le soir, la plus ancienne' ? l[l.length - 1] : l[0];
          if (!f) break;
          if (facon.startsWith('tapé') && !tape) {
            tape = `v-${de}-${k}`;
            await envoyer([{ collection: 'movements', cle: tape, rang: 5_000 + k, revision: null, contenu: { id: tape, date: aujourdhui, kind: 'virement', amount: { '~n': enTexte(somme) }, accountId: comptes[de], versAccountId: comptes[vers], method: 'especes', label: 'Passé d\'un tiroir à l\'autre' } }]);
            continue;
          }
          const deja = f.deja.some((d) => d.cle === tape) ? `deja:${tape}` : `compte:${comptes[f.compte === comptes[de] ? vers : de]}`;
          const r = await dire(f.session, deja);
          if (r.statut !== 200) { faux.push(`${nom} : ${JSON.stringify(r.corps)}`); return; }
        }
      };
      const ecarts: Partial<Record<Caisse, number>> = {}, i = (g: Geste) => ordre.indexOf(g);
      // Un tiroir fermé avant le passage ne l'a pas encore compté : il s'ouvre et se ferme le lendemain.
      const lendemain = (['B', 'E'] as const).filter((c) => i(`f${c}`) < i('P')).flatMap((c): Geste[] => [`o${c}`, `f${c}`]);
      for (const g of [...ordre, ...lendemain]) {
        if (g === 'P') { reel[de] -= somme; reel[vers] += somme; }
        else if (g[0] === 'o') await ouvrir(g[1] as Caisse);
        else { const c = g[1] as Caisse, e = await fermer(c); ecarts[c] ??= e; }
        if (facon.endsWith('tout de suite')) await repondre();
      }
      await repondre();
      const { B, E, resultat } = await deuxChemins();
      const attendu = JSON.stringify({ B: [enTexte(reel.B), enTexte(reel.B)], E: [enTexte(reel.E), enTexte(reel.E)], resultat: 0 });
      if (JSON.stringify({ B, E, resultat }) !== attendu) { faux.push(`${nom} : ${JSON.stringify({ B, E, resultat })} pour ${attendu}`); break; }
      // Dit avant le Z, l'argent ne manque pas au Z : seul un tiroir ouvert pendant le passage, et fermé avant que l'autre ne
      // s'ouvre, annonce un écart (personne ne pouvait encore le dire).
      if (facon.endsWith('tout de suite')) for (const c of ['B', 'E'] as const) {
        const p = i('P');
        const pendant = i(`o${c}`) < p && p < i(`f${c}`), ditAvant = p < i(`o${autreQue(c)}`) && i(`o${autreQue(c)}`) < i(`f${c}`);
        const voulu = pendant && !ditAvant ? (c === de ? -somme : somme) : 0;
        if (ecarts[c] !== voulu) faux.push(`${nom} : le Z de ${c} dit ${ecarts[c]} pour ${voulu}`);
      }
    }
    expect(faux.slice(0, 6)).toEqual([]);
  }, 300_000);

  it('l\'autre caisse compte 99,900 pour cent dinars pris : le même argent, et les cent millimes restent à préciser', async () => {
    const { reel, comptes, ouvrir, fermer, fonds, dire, mouvements, deuxChemins } = await boutique();
    // La nuit, cent dinars montent à l'étage ; au matin, le rez-de-chaussée en compte dix pièces de travers.
    reel.E = 100_000; const haut = await ouvrir('E');
    reel.B = 50_100; await ouvrir('B');
    expect((await dire(String(haut.id), `compte:${comptes.B}`)).statut).toBe(200);
    expect(await fonds()).toMatchObject([{ entree: true, montant: '0.100', compte: comptes.B }]);
    expect((await mouvements()).filter((m) => m.contenu.kind === 'virement')).toHaveLength(1);
    expect([await fermer('B'), await fermer('E')]).toEqual([0, 0]);
    expect(await deuxChemins()).toEqual({ B: ['50.100', '50.100'], E: ['100.000', '100.000'], resultat: 0 });
  });

  it('un mois clôturé ne bouge plus : la réponse est refusée, rien n\'a changé ; rouvert, elle passe', async () => {
    const { reel, envoyer, objets, mouvements, ouvrir, fonds, dire } = await boutique();
    reel.E = 100_000; const o = await ouvrir('E');
    // L'ouverture date d'il y a deux jours, et la période est close jusqu'à hier.
    const cle = `fond-${String(o.id)}`, m = (await mouvements()).find((x) => x.cle === cle);
    await envoyer([{ collection: 'movements', cle, rang: 7, revision: m?.revision, contenu: { ...m?.contenu, date: hier(2) } }]);
    await envoyer([{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: hier(1) }]);
    expect((await fonds())[0]).toMatchObject({ date: hier(2) });
    const avant = JSON.stringify(await mouvements());
    const r = await dire(String(o.id), 'apport');
    expect(r.statut).toBeGreaterThanOrEqual(400);
    expect(String(r.corps.motif)).toContain(`dans une période clôturée jusqu'au ${hier(1).split('-').reverse().join('/')}`);
    expect(JSON.stringify(await mouvements())).toBe(avant);
    const c = (await objets()).find((x) => x.collection === '_racine' && x.cle === 'closedUntil');
    await envoyer([{ collection: '_racine', cle: 'closedUntil', rang: null, revision: c?.revision, contenu: hier(9) }]);
    expect((await dire(String(o.id), 'apport')).statut).toBe(200);
    expect(await fonds()).toEqual([]);
  });

  it('le solde additionné par la base est celui de l\'écran : tickets, factures en euros, achats, avances, avant et après le départ du compte', async () => {
    const { ent, salma, jetons, reel, envoyer, ouvrir, fermer, deuxChemins } = await boutique();
    reel.E = 0;
    await ouvrir('B');
    const ticket = async (id: string, montants: [string, string][]) => {
      const total = montants.reduce((s, [m]) => s + Math.round(Number(m) * 1000), 0);
      const r = await appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, jetons.B, { rang: 0, netAPayer: enTexte(total), document: { id, type: 'facture', ticket: true, number: '', date: aujourdhui, clientId: '',
        lines: [{ label: 'Foulard', unit: 'u', qty: 1, unitPrice: { '~n': enTexte(total) }, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', withholdingRate: 0, currency: 'DT', caisse: { mode: 'especes', recu: null, rendu: null },
        payments: montants.map(([m, mode], i) => ({ id: `${id}-${i}`, date: aujourdhui, amount: { '~n': m }, method: mode, accountId: mode === 'especes' ? 'k-bas' : 'k-biat', reference: '', note: '' })) } });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    };
    await ticket('t1', [['12.345', 'especes']]);
    await ticket('t2', [['0.001', 'especes'], ['7.777', 'carte']]);
    await ticket('t3', [['33.333', 'especes']]);
    reel.B += 12_345 + 1 + 33_333;
    expect(await fermer('B')).toBe(0);
    // Hors de la caisse : une facture en euros réglée en espèces au taux du jour, un achat, une avance, et un achat d'avant le compte.
    const paiement = (id: string, amount: string, plus: Json = {}) => ({ id, date: aujourdhui, amount: { '~n': amount }, method: 'especes', accountId: 'k-bas', ...plus });
    await envoyer([
      { collection: 'purchases', cle: 'a1', rang: 0, revision: null, contenu: { id: 'a1', kind: 'facture', number: 'F-1', date: aujourdhui, supplierId: '', currency: 'EUR', exchangeRate: { '~n': '3.4' }, lines: [{ label: 'Sacs', qty: 1, unitPrice: 10, vatRate: 0 }], payments: [paiement('p1', '2.5', { exchangeRate: { '~n': '3.415' } })] } },
      { collection: 'purchases', cle: 'a2', rang: 1, revision: null, contenu: { id: 'a2', kind: 'depense', number: 'F-2', date: hier(3), supplierId: '', lines: [{ label: 'Taxi', qty: 1, unitPrice: 9, vatRate: 0 }], payments: [paiement('p2', '9', { date: hier(3) })] } },
      { collection: 'movements', cle: 'm1', rang: 800, revision: null, contenu: { id: 'm1', date: aujourdhui, kind: 'apport', amount: { '~n': '1.5' }, accountId: 'k-bas', method: 'especes', label: 'Monnaie' } },
      // (1.390.498) Et ce qu'on devait à un fournisseur avant SkanFact, réglé du même tiroir.
      { collection: 'achatsAvant', cle: 'aa1', rang: 0, revision: null, contenu: { id: 'aa1', avant: true, kind: 'facture', number: 'F-0', date: '2020-10-16', supplierId: '', lines: [{ label: 'Avant', qty: 1, unitPrice: 9, vatRate: 0, destination: 'charge' }], payments: [paiement('p3', '4.004')] } },
    ]);
    reel.B += -8_538 + 1_500 - 4_004; // 2,5 € à 3,415 : 8,5375, soit 8,538
    const { B } = await deuxChemins();
    expect(B).toEqual([enTexte(reel.B), enTexte(reel.B)]);
    // L'état de la caisse, relu à chaque geste, n'additionne plus rien.
    const etat = JSON.stringify((await appeler('GET', `/entreprises/${ent}/caisse`, salma)).corps);
    expect(etat).not.toContain('garde');
  });
});
