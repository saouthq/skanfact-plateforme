// Un tiroir compté ne bouge plus (1.390.399, relecture ; docs/caisse.md, « Un tiroir compté ne bouge plus »). De l'argent passe d'une caisse à
// l'autre. On le note à l'heure, en retard, de travers, ou par erreur ; on le corrige ou on l'annule dans la Trésorerie, avant ou après que l'un des
// deux tiroirs s'est ouvert ou fermé. Chaque côté du passage appartient au premier comptage qui l'a vu : quand tout est dit, chaque tiroir est ce
// qu'il contient, la Trésorerie dit la même chose, et ni perte ni gain n'est resté.
//   - d'abord les trois histoires de la relecture, au millime ;
//   - puis des journées tirées au hasard (tirage fixe), tous ordres mêlés.

import { randomUUID } from 'node:crypto';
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

type Obj = Record<string, unknown>;
type Mouvement = { cle: string; rang: number | null; revision: number; contenu: Obj };
const C = ecranDeLaPlateforme('core.js') as { accountBalance(d: Obj, c: Obj, compte: string, jour: string): { balance: number } };
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `compte-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const enTexte = (millimes: number) => (millimes / 1000).toFixed(3);

beforeAll(async () => {
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await pool.end(); });

// La boutique de Salma : le rez-de-chaussée de Sami (B) et l'étage de Mouna (E). `reel` : ce que chaque tiroir contient vraiment, en millimes.
type Caisse = 'B' | 'E';
const autreQue = (k: Caisse): Caisse => (k === 'B' ? 'E' : 'B');
async function boutique(depart: number) {
  const salma = await personne('Salma', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Maison Essai' })).corps.id);
  await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
  const envoyer = async (changements: unknown[]) => { const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps; };
  await envoyer([{ collection: 'accounts', cle: 'k-bas', rang: 0, revision: null, contenu: { id: 'k-bas', name: 'Rez-de-chaussée', kind: 'caisse', opening: { '~n': enTexte(depart) }, openingDate: aujourdhui } }]);
  const jetons = {} as Record<Caisse, string>;
  for (const [k, prenom] of [['B', 'Sami'], ['E', 'Mouna']] as const) {
    const p = await personne(prenom, `Poste de ${prenom}`);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    jetons[k] = p.jeton;
  }
  expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, salma.jeton, { code: '1357' })).statut).toBe(200);
  const reel: Record<Caisse, number> = { B: depart, E: 0 };
  // La première caisse naît à son ouverture ; la seconde se crée ensuite, avec son tiroir.
  await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jetons.B, { fond: enTexte(depart), origine: 'a_preciser' });
  await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jetons.B, { compte: enTexte(depart) });
  const etage = (await appeler('POST', `/entreprises/${ent}/caisse/caisses`, salma.jeton, { nom: 'Étage' })).corps as { id: string; compte: { cle: string } };
  const comptes: Record<Caisse, string> = { B: 'k-bas', E: etage.compte.cle };
  const ids: Record<Caisse, string> = { B: ((await appeler('GET', `/entreprises/${ent}/caisse`, salma.jeton)).corps.caisses as { id: string }[]).find((k) => k.id !== etage.id)?.id ?? '', E: etage.id };

  const objets = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, salma.jeton)).corps.objets as (Mouvement & { collection: string })[];
  const mouvements = async (): Promise<Mouvement[]> => (await objets()).filter((o) => o.collection === 'movements');
  const ouvrir = async (k: Caisse) => { const r = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jetons[k], { fond: enTexte(reel[k]), origine: 'a_preciser', caisse: ids[k] }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return String(r.corps.id); };
  const fermer = async (k: Caisse) => { const r = await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jetons[k], { compte: enTexte(reel[k]) }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps.z as Obj; };
  const passer = (qui: Caisse, nature: 'vers_caisse' | 'de_caisse', montant: number, plus: Obj = {}) =>
    appeler('POST', `/entreprises/${ent}/caisse/tiroir`, jetons[qui], { id: randomUUID(), nature, montant: enTexte(montant), caisse: ids[autreQue(qui)], responsable: { utilisateur: salma.id, code: '1357' }, ...plus });
  // Dans la Trésorerie, par la patronne : changer la somme d'un mouvement (nul : le retirer), ou le remettre.
  const changer = async (cle: string, montant: number | null) => {
    const m = (await mouvements()).find((x) => x.cle === cle) as Mouvement;
    return { avant: m, reponse: await envoyer([{ collection: 'movements', cle, rang: m.rang, revision: m.revision, contenu: montant === null ? null : { ...m.contenu, amount: { '~n': enTexte(montant) } } }]) };
  };
  const remettre = (m: Mouvement) => envoyer([{ collection: 'movements', cle: m.cle, rang: m.rang, revision: null, contenu: m.contenu }]);
  const fonds = async () => ((await appeler('GET', `/entreprises/${ent}/caisse`, salma.jeton)).corps.fonds ?? []) as { session: string; entree: boolean; montant: string }[];
  const dire = (session: string, origine: string) => appeler('PUT', `/entreprises/${ent}/caisse/fond/${session}`, salma.jeton, { origine });
  // Ce que la Trésorerie dit de chaque tiroir (le calcul de l'écran, sur le dossier entier), et ce que la caisse a passé en perte et en gain.
  const livres = async () => {
    const o = await objets(), data: Obj = {};
    for (const x of o) if (x.collection !== '_racine') ((data[x.collection] ??= []) as unknown[]).push(commeLaV10(x.contenu));
    const societe = commeLaV10(o.find((x) => x.collection === '_racine' && x.cle === 'company')?.contenu ?? {}) as Obj;
    const solde = (k: Caisse) => Math.round(C.accountBalance(data, societe, comptes[k], aujourdhui).balance * 1000);
    const net = (compte: string) => o.filter((x) => x.collection === 'movements' && x.contenu.compte === compte).reduce((s, x) => s + (x.contenu.kind === 'autre-entree' ? 1 : -1) * Math.round(Number(commeLaV10(x.contenu.amount)) * 1000), 0);
    return { B: solde('B'), E: solde('E'), perte: net('658'), gain: net('758') };
  };
  return { ent, reel, comptes, jetons, ids, mouvements, ouvrir, fermer, passer, changer, remettre, fonds, dire, livres };
}
const cleDe = (r: { corps: Obj }) => (r.corps.mouvement as { cle: string }).cle;
const justes = (reel: Record<Caisse, number>) => ({ ...reel, perte: 0, gain: 0 });

describe('un tiroir compté ne bouge plus', () => {
  it('l\'argent déjà compté à l\'ouverture, puis noté : une question, et les deux Z tombent juste', async () => {
    // Sami donne 50 à l'étage, encore fermé, et ne note rien : l'étage s'ouvre avec 50 de plus.
    for (const [qui, nature] of [['E', 'de_caisse'], ['B', 'vers_caisse']] as const) {
      const { reel, ouvrir, fermer, passer, fonds, livres, mouvements } = await boutique(200_000);
      await ouvrir('B');
      reel.B -= 50_000; reel.E += 50_000;
      await ouvrir('E');
      const question = await passer(qui, nature, 50_000);
      expect(question.corps.bouton).toBe('caisse.tiroir.meme');
      expect(String(question.corps.motif).replace(/\s/g, ' ')).toMatch(qui === 'E' ? /ce tiroir avait 50,000 de plus que prévu.*Rien n'est encore noté/ : /« Étage » avait 50,000 de plus que prévu.*Rien n'est encore noté/);
      expect((await mouvements()).filter((m) => m.cle.startsWith('tiroir-'))).toEqual([]);
      const note = await passer(qui, nature, 50_000, { meme: true });
      expect(note.statut).toBe(200);
      // Plus rien à préciser ; un caissier ne reçoit pas ce que la Trésorerie a repris.
      expect([await fonds(), note.corps.suite]).toEqual([[], undefined]);
      expect(await fermer('E')).toMatchObject({ attendu: '50.000', ecart: '0.000' });
      expect(await fermer('B')).toMatchObject({ attendu: '150.000', ecart: '0.000' });
      expect(await livres()).toEqual(justes(reel));
    }
  });

  it('la patronne l\'a déjà dit : la même somme se dit, et un vrai second passage se note', async () => {
    const { reel, comptes, ouvrir, fermer, passer, dire, livres } = await boutique(200_000);
    await ouvrir('B');
    reel.B -= 50_000; reel.E += 50_000;
    const haut = await ouvrir('E');
    expect((await dire(haut, `compte:${comptes.B}`)).statut).toBe(200);
    for (const [qui, nature] of [['B', 'vers_caisse'], ['E', 'de_caisse']] as const) {
      const r = await passer(qui, nature, 50_000);
      expect([r.statut, r.corps.bouton]).toEqual([403, 'caisse.tiroir.encore']);
      expect(String(r.corps.motif).replace(/\s/g, ' ')).toContain('l\'ouverture de « Étage », ces 50,000 ont déjà été notés');
    }
    expect((await passer('B', 'vers_caisse', 50_000, { encore: true })).statut).toBe(200);
    reel.B -= 50_000; reel.E += 50_000;
    expect([await fermer('E'), await fermer('B')]).toMatchObject([{ attendu: '100.000', ecart: '0.000' }, { attendu: '100.000', ecart: '0.000' }]);
    expect(await livres()).toEqual(justes(reel));
  });

  it('un passage corrigé après l\'ouverture d\'en face : l\'ouverture se resserre, son Z n\'attend rien de plus', async () => {
    const { reel, ouvrir, fermer, passer, changer, fonds, livres } = await boutique(200_000);
    await ouvrir('B');
    // 35 donnés, 30 tapés ; l'étage compte 35, cinq de plus.
    reel.B -= 35_000; reel.E += 35_000;
    const cle = cleDe(await passer('B', 'vers_caisse', 30_000));
    await ouvrir('E');
    expect(await fonds()).toMatchObject([{ entree: true, montant: '5.000' }]);
    // La réponse porte ce que le serveur a repris : le mouvement de l'ouverture s'en va.
    expect((await changer(cle, 35_000)).reponse.suite).toMatchObject([{ contenu: null }]);
    expect(await fonds()).toEqual([]);
    expect([await fermer('E'), await fermer('B')]).toMatchObject([{ attendu: '35.000', ecart: '0.000' }, { attendu: '165.000', ecart: '0.000' }]);
    expect(await livres()).toEqual(justes(reel));
  });

  it('dans l\'autre sens : 40 notés pour 45 pris, l\'étage rouvert entre-temps', async () => {
    const { reel, ouvrir, fermer, passer, changer, livres } = await boutique(200_000);
    await ouvrir('B');
    reel.B -= 100_000; reel.E += 100_000;
    await passer('B', 'vers_caisse', 100_000);
    reel.B += 45_000; reel.E -= 45_000;
    const cle = cleDe(await passer('B', 'de_caisse', 40_000));
    await ouvrir('E');
    await changer(cle, 45_000);
    expect(await fermer('E')).toMatchObject({ attendu: '55.000', ecart: '0.000' });
    expect(await fermer('B')).toMatchObject({ attendu: '145.000', ecart: '0.000' });
    expect(await livres()).toEqual(justes(reel));
  });

  it('un passage annulé après le Z d\'en face : son écart se reprend, le tiroir garde ce qu\'on y a compté', async () => {
    const { reel, ouvrir, fermer, passer, changer, remettre, mouvements, livres } = await boutique(210_000);
    await ouvrir('B');
    reel.B -= 10_000; reel.E += 10_000;
    await passer('B', 'vers_caisse', 10_000);
    await ouvrir('E');
    // Noté par erreur : rien n'a bougé. Le Z de l'étage montre l'erreur, et la perte part au 658.
    const cle = cleDe(await passer('B', 'vers_caisse', 50_000));
    expect(await fermer('E')).toMatchObject({ attendu: '60.000', compte: '10.000', ecart: '-50.000' });
    const { avant, reponse } = await changer(cle, null);
    const repris = (reponse.suite as Mouvement[])[0];
    expect(repris?.contenu).toMatchObject({ kind: 'autre-entree', amount: 50, compte: '658', label: 'Écart d\'un Z repris : l\'argent passé par le tiroir a été corrigé après lui' });
    expect(await livres()).toEqual(justes(reel));
    // L'étage rouvre avec ses dix dinars : rien à préciser. Le passage remis, puis retiré de nouveau : la perte revient, puis repart.
    await ouvrir('E');
    expect((await mouvements()).filter((m) => m.cle.startsWith('fond-'))).toEqual([]);
    await remettre(avant);
    expect(await livres()).toEqual({ B: 150_000, E: 10_000, perte: -50_000, gain: 0 });
    await changer(cle, null);
    expect(await livres()).toEqual(justes(reel));
    expect([await fermer('E'), await fermer('B')]).toMatchObject([{ attendu: '10.000', ecart: '0.000' }, { attendu: '200.000', ecart: '0.000' }]);
  });

  it('noté le lendemain, après le Z qui l\'avait déjà vu : la question nomme le Z, et la fausse perte s\'annule', async () => {
    const { reel, ouvrir, fermer, passer, livres } = await boutique(200_000);
    await ouvrir('B');
    reel.B -= 50_000; reel.E += 50_000;
    expect(await fermer('B')).toMatchObject({ ecart: '-50.000' });
    await ouvrir('B');
    // L'étage, jamais rouvert, ne l'a pas compté : lui, le voit entrer.
    const r = await passer('B', 'vers_caisse', 50_000);
    expect(String(r.corps.motif).replace(/\s/g, ' ')).toMatch(/au Z de cette caisse du .*, il manquait 50,000/i);
    expect((await passer('B', 'vers_caisse', 50_000, { meme: true })).statut).toBe(200);
    expect(await livres()).toEqual(justes(reel));
    await ouvrir('E');
    expect([await fermer('E'), await fermer('B')]).toMatchObject([{ attendu: '50.000', ecart: '0.000' }, { attendu: '150.000', ecart: '0.000' }]);
    expect(await livres()).toEqual(justes(reel));
  });

  it('un code-barres n\'est un montant nulle part : ni à l\'ouverture, ni au fond corrigé, ni dans le tiroir', async () => {
    const { ent, ids, jetons, ouvrir } = await boutique(200_000), code = '6194100002034';
    const poster = (geste: string, corps: Obj) => appeler('POST', `/entreprises/${ent}/caisse/${geste}`, jetons.B, corps);
    const refus = [await poster('ouvrir', { fond: code, caisse: ids.B })];
    await ouvrir('B');
    refus.push(await poster('corriger-fond', { fond: code }), await poster('tiroir', { id: randomUUID(), nature: 'apport', montant: code }), await poster('fermer', { compte: code }));
    for (const r of refus) expect([r.statut, r.corps.motif]).toEqual([403, `« ${code} » est un code-barres, pas un montant : rien n'a été enregistré. Tape la somme, comme 150 ou 150,500.`]);
    // Sept chiffres, ou une virgule : une somme, si grande soit-elle.
    expect(await poster('ouvrir', { fond: '1234567' })).not.toMatchObject({ corps: { motif: expect.stringContaining('code-barres') } });
  });

  it('trois oublis vus par deux comptages : le dernier s\'explique par ce qui reste des deux', async () => {
    const { reel, ouvrir, fermer, passer, fonds, livres } = await boutique(200_000);
    const donner = (m: number) => { reel.B -= m; reel.E += m; };
    // Trente et vingt-cinq avant le Z, quarante-cinq entre le Z et l'ouverture.
    await ouvrir('B');
    donner(30_000); donner(25_000);
    expect(await fermer('B')).toMatchObject({ ecart: '-55.000' });
    donner(45_000);
    await ouvrir('B');
    for (const m of [30_000, 45_000, 25_000]) {
      expect((await passer('B', 'vers_caisse', m)).corps.bouton).toBe('caisse.tiroir.meme');
      expect((await passer('B', 'vers_caisse', m, { meme: true })).statut).toBe(200);
      expect((await livres()).B).toBe(reel.B);
    }
    // Un vrai second passage n'a plus d'écart où se cacher : il se note sans question.
    expect(await fonds()).toEqual([]);
    donner(5_000);
    expect((await passer('B', 'vers_caisse', 5_000)).statut).toBe(200);
    await ouvrir('E');
    expect([await fermer('E'), await fermer('B')]).toMatchObject([{ ecart: '0.000' }, { ecart: '0.000' }]);
    expect(await livres()).toEqual(justes(reel));
  });

  // Ce que personne ne pourrait deviner n'est pas ici : deux passages oubliés le même jour (quel comptage a vu lequel ?), ou deux erreurs qui se
  // compensent dans un tiroir. Ils restent « à préciser », comme avant. On dit d'abord ce qui se corrige (le serveur en sait l'heure), puis l'oubli.
  it.each([1, 2, 3, 4])('des journées au hasard (tirage %i) : une fois tout dit, chaque tiroir est ce qu\'il contient', async (graine) => {
    let g = graine * 7919;
    const hasard = (max: number) => { g = (g * 1_103_515_245 + 12_345) % 2_147_483_648; return Math.floor((g / 2_147_483_648) * max); };
    const parmi = <T,>(l: readonly T[]) => l[hasard(l.length)] as T;
    const x = await boutique(5_000_000), { reel } = x;
    const ouverte: Record<Caisse, boolean> = { B: false, E: false }, histoire: string[] = [];
    let k = 0;
    // Ce qu'il reste à dire : un passage pas noté (`compte` : un des deux tiroirs a été compté depuis), une somme fausse, un passage qui n'a pas eu lieu.
    type Reste = { genre: 'oublie' | 'faux' | 'invente' | 'retire'; de: Caisse; montant: number; cle: string; compte: boolean; objet?: Mouvement };
    let restes: Reste[] = [];
    const compter = async (c: Caisse) => {
      if (ouverte[c]) await x.fermer(c); else await x.ouvrir(c);
      ouverte[c] = !ouverte[c]; restes.forEach((r) => { r.compte = true; });
      histoire.push(`${ouverte[c] ? 'ouvre' : 'ferme'} ${c}`);
    };
    // Un passage noté par une caisse ouverte, celle qui donne ou celle qui reçoit.
    const noter = async (de: Caisse, montant: number, meme: boolean) => {
      const qui = parmi((['B', 'E'] as const).filter((c) => ouverte[c])), nature = qui === de ? 'vers_caisse' : 'de_caisse';
      let r = await x.passer(qui, nature, montant);
      if (r.statut !== 200) r = await x.passer(qui, nature, montant, r.corps.bouton === 'caisse.tiroir.meme' && meme ? { meme: true } : { encore: true });
      expect(r.statut, `${histoire.join(' · ')} : ${JSON.stringify(r.corps)}`).toBe(200);
      return cleDe(r);
    };
    const dire = async (r: Reste) => {
      histoire.push(`dit ${r.genre} ${r.montant}`);
      if (r.genre === 'oublie') await noter(r.de, r.montant, r.compte);
      else if (r.genre === 'retire') await x.remettre(r.objet as Mouvement);
      else await x.changer(r.cle, r.genre === 'faux' ? r.montant : null);
      restes = restes.filter((y) => y !== r);
    };
    const prochain = () => { const cles = restes.filter((r) => r.genre !== 'oublie'); return parmi(cles.length ? cles : restes); };
    const verifier = async () => { expect(await x.livres(), histoire.join(' · ')).toEqual(justes(reel)); };
    await x.ouvrir('B'); ouverte.B = true;
    // L'étage reçoit de quoi donner.
    await noter('B', 2_500_000, false); reel.B -= 2_500_000; reel.E += 2_500_000;
    for (let jour = 0; jour < 6; jour++) {
      const de = parmi(['B', 'E'] as const);
      for (let i = 0; i < 9; i++) {
        const geste = hasard(10), une = (['B', 'E'] as const).some((c) => ouverte[c]);
        // Une somme à soi : aucune ne se confond avec une autre.
        const montant = 20_000 + 1_009 * ++k;
        if (geste < 4 || !une) { await compter(parmi(['B', 'E'] as const)); continue; }
        if (geste < 5) { const d = parmi(['B', 'E'] as const); histoire.push(`passe ${d} ${montant}`); await noter(d, montant, false); reel[d] -= montant; reel[autreQue(d)] += montant; }
        else if (geste < 6 && !restes.some((r) => r.genre === 'oublie')) { histoire.push(`oublie ${de} ${montant}`); reel[de] -= montant; reel[autreQue(de)] += montant; restes.push({ genre: 'oublie', de, montant, cle: '', compte: false }); }
        else if (geste < 7) { histoire.push(`de travers ${de} ${montant}`); const cle = await noter(de, montant - 1_000, false); reel[de] -= montant; reel[autreQue(de)] += montant; restes.push({ genre: 'faux', de, montant, cle, compte: false }); }
        // Inventé dans l'autre sens : il fausse chaque tiroir du même côté que les oublis du jour.
        else if (geste < 8) { const a = autreQue(de); histoire.push(`invente ${a} ${montant}`); restes.push({ genre: 'invente', de: a, montant, cle: await noter(a, montant, false), compte: false }); }
        else if (geste < 9) { histoire.push(`passe et retire ${de} ${montant}`); const cle = await noter(de, montant, false); reel[de] -= montant; reel[autreQue(de)] += montant; if (hasard(2)) await compter(parmi(['B', 'E'] as const)); restes.push({ genre: 'retire', de, montant, cle, compte: false, objet: { ...(await x.changer(cle, null)).avant } }); }
        else if (restes.length) { const r = prochain(); if (r.genre !== 'oublie' || une) await dire(r); }
      }
      if (!ouverte.B && !ouverte.E) await compter(parmi(['B', 'E'] as const));
      while (restes.length) await dire(prochain());
      await verifier();
    }
    // Le dernier soir : aucun Z ne trouve d'écart, rien ne reste à préciser.
    for (const c of ['B', 'E'] as const) { if (!ouverte[c]) await x.ouvrir(c); expect((await x.fermer(c)).ecart, histoire.join(' · ')).toBe('0.000'); }
    expect(await x.fonds()).toEqual([]);
    await verifier();
  }, 240_000);
});
