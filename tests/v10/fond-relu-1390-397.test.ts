// Le fond d'une ouverture, relu (1.390.397, relecture ; docs/caisse.md, « Un fond mal tapé se corrige »). Le mouvement de l'ouverture vit dans
// la Trésorerie : le propriétaire peut l'y supprimer, y répondre, ou y noter entre-temps le versement de la veille. Ce que le serveur garantit :
//   - corriger le fond remet la Trésorerie d'accord avec le tiroir, jamais une sortie d'argent qui y est encore ; ne rien corriger non plus ;
//   - sans code, le fond ne va qu'entre l'ancien et ce que SkanFact gardait, à un dinar près ; ce qu'un responsable a dit ne se change qu'avec lui ;
//   - la fermeture compte avec le fond du moment, corrigé au même instant ou non ;
//   - l'argent dont on sait d'où il vient ne passe pas pour une faute de frappe.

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

const pool = creerPool(inject('pgApp'));
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Json = Record<string, unknown>;
type Objet = { collection: string; cle: string; rang: number; revision: number; contenu: Json };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Json }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() };
}
const jourDe = (d: number) => new Date(Date.now() + d * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const aujourdhui = jourDe(0), hier = jourDe(-1);
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `fond-relu-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

// La boutique de Salma : le dernier Z a compté 1 120 dinars. Ines tient le comptoir, Rania l'étage (vide).
async function boutique() {
  const salma = await personne('Salma', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Maison Yasmine' })).corps.id);
  await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
  const envoyer = async (changements: unknown[]) => { const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); };
  await envoyer([
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Rez-de-chaussée', kind: 'caisse', opening: 0, openingDate: jourDe(-30) } },
    { collection: 'accounts', cle: 'k-biat', rang: 1, revision: null, contenu: { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: jourDe(-30), isDefault: true } },
  ]);
  const caissiere = async (prenom: string) => {
    const p = await personne(prenom, `Poste de ${prenom}`);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p.jeton;
  };
  const ouvrir = async (jeton: string, fond: string, origine = 'a_preciser', caisse?: string) => {
    const r = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond, origine, ...(caisse ? { caisse } : {}) });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    return String(r.corps.id);
  };
  const fermer = async (jeton: string, compte: string, plus: Json = {}) => (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte, ...plus })).corps as { z: Json; aRecompter?: boolean };
  const fonds = async () => ((await appeler('GET', `/entreprises/${ent}/caisse`, salma.jeton)).corps.fonds ?? []) as Json[];
  // Ce que SkanFact garde pour chaque tiroir fermé, par nom de compte.
  const garde = async () => Object.fromEntries((((await appeler('GET', `/entreprises/${ent}/caisse`, salma.jeton)).corps.caisses as { id: string; nom: string }[]).map((k) => [k.id, k.nom])).map(([id, nom]) => [nom, id])) as Record<string, string>;
  const solde = async (nom: string) => { const id = (await garde())[nom]; return ((await appeler('GET', `/entreprises/${ent}/caisse/garde`, salma.jeton)).corps.caisses as { id: string; garde?: string }[]).find((k) => k.id === id)?.garde; };
  const corriger = (jeton: string, fond: string, code?: string) => appeler('POST', `/entreprises/${ent}/caisse/corriger-fond`, jeton, { fond, ...(code ? { responsable: { utilisateur: salma.id, code } } : {}) });
  const dire = (session: string, origine: string) => appeler('PUT', `/entreprises/${ent}/caisse/fond/${session}`, salma.jeton, { origine });
  const objets = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, salma.jeton)).corps.objets as Objet[];
  const mouvement = async (cle: string) => (await objets()).find((o) => o.collection === 'movements' && o.cle === cle);
  // Le bouton « Supprimer » de la fiche d'un mouvement, et un mouvement tapé à la main.
  const supprimer = async (cle: string) => { const o = await mouvement(cle); await envoyer([{ collection: 'movements', cle, rang: o?.rang, revision: o?.revision, contenu: null }]); };
  const noter = (cle: string, contenu: Json) => envoyer([{ collection: 'movements', cle, rang: 50 + ++n, revision: null, contenu: { id: cle, method: 'especes', reference: '', label: '', ...contenu } }]);
  const vendre = (jeton: string, id: string, prix: number) => appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, jeton, { rang: 0, netAPayer: `${prix}.000`, document: { id, type: 'facture', ticket: true, number: '', date: aujourdhui, dueDate: aujourdhui, clientId: '', subject: '', reference: '',
    lines: [{ itemId: '', label: 'Article', unit: '', qty: 1, unitPrice: prix, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', notes: '', withholdingRate: 0, lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(),
    caisse: { mode: 'especes', recu: null, rendu: null }, payments: [{ id: `p-${id}`, date: aujourdhui, amount: prix, method: 'especes', accountId: 'k-caisse', reference: '', note: '' }] } });
  const livre = async () => Object.fromEntries((await admin.query(`select l.compte, sum(l.debit - l.credit)::text s from compta.ligne l join compta.ecriture e on e.id = l.ecriture where e.entreprise = $1 group by 1 having sum(l.debit - l.credit) <> 0 order by 1`, [ent])).rows.map((l) => [String(l.compte), Number(l.s)]));
  expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, salma.jeton, { code: '4826' })).statut).toBe(200);
  await ouvrir(salma.jeton, '1120', 'apport');
  expect((await fermer(salma.jeton, '1120')).z.ecart).toBe('0.000');
  return { ent, salma: salma.jeton, ines: await caissiere('Ines'), caissiere, envoyer, ouvrir, fermer, fonds, solde, corriger, dire, mouvement, supprimer, noter, vendre, livre };
}

describe('le fond d\'une ouverture, relu', () => {
  it('le virement supprimé, comme le refus le demande : le fond se corrige sans code, et l\'argent du tiroir y reste', async () => {
    const { ent, salma, ines, caissiere, ouvrir, fermer, fonds, solde, corriger, dire, mouvement, supprimer } = await boutique();
    const rania = await caissiere('Rania');
    const etage = String((await appeler('POST', `/entreprises/${ent}/caisse/caisses`, salma, { nom: 'Étage' })).corps.id);
    await ouvrir(ines, '1120');
    const s = await ouvrir(rania, '100', 'a_preciser', etage);
    expect((await dire(s, 'compte:k-caisse')).statut).toBe(200);
    expect((await corriger(rania, '50', '4826')).corps.motif).toContain('supprime d\'abord ce virement dans la Trésorerie, puis corrige le fond');
    await supprimer(`fond-${s}`);
    // SkanFact ne gardait rien pour l'étage : cinquante dinars y sont, il reste à dire d'où ils viennent.
    const r = await corriger(rania, '50');
    expect([r.statut, r.corps.fond, r.corps.aPreciser], JSON.stringify(r.corps)).toEqual([200, '50.000', true]);
    expect((await mouvement(`fond-${s}`))?.contenu).toMatchObject({ kind: 'autre-entree', amount: 50, accountId: (await mouvement(`fond-${s}`))?.contenu.ouvertureDe, compte: '' });
    expect(await fonds()).toMatchObject([{ session: s, entree: true, montant: '50.000' }]);
    expect((await fermer(rania, '50')).z).toMatchObject({ attendu: '50.000', ecart: '0.000' });
    expect([await solde('Étage'), await fermer(ines, '1120').then((x) => x.z.ecart), await solde('Rez-de-chaussée')]).toEqual(['50.000', '0.000', '1120.000']);
  });

  it('« + 90 » supprimé et rien de corrigé : la fermeture le remet, à préciser, et le Z reconnaît un fond mal tapé', async () => {
    const { ines, ouvrir, fermer, fonds, solde, corriger, dire, mouvement, supprimer, livre } = await boutique();
    const avant = await livre();
    const s = await ouvrir(ines, '1210');
    await supprimer(`fond-${s}`);
    // Corrigé, il ne reste rien à dire, et rien ne sort.
    expect((await corriger(ines, '1120')).corps).toEqual({ fond: '1120.000', aPreciser: false });
    expect(await fermer(ines, '1120')).toMatchObject({ z: { ecart: '0.000' } });
    expect([await solde('Rez-de-chaussée'), await livre()]).toEqual(['1120.000', avant]);
    // Pas corrigé : le Z trouve quatre-vingt-dix dinars de moins que ce fond, et le mouvement revient avant lui.
    const s2 = await ouvrir(ines, '1210');
    await expect(admin.query('update caisse.session set garde = 0 where id = $1', [s2])).rejects.toThrow('ne change plus');
    await supprimer(`fond-${s2}`);
    const f = await fermer(ines, '1120', { recompte: 'demander' });
    expect(f, JSON.stringify(f)).toMatchObject({ z: { ecart: '-90.000', fondEcart: '90.000' } });
    expect((await mouvement(`fond-${s2}`))?.contenu).toMatchObject({ kind: 'autre-entree', amount: 90, compte: '', ouverture: true });
    expect(await solde('Rez-de-chaussée')).toBe('1120.000');
    expect(await fonds()).toMatchObject([{ session: s2, malTape: true, ecartZ: '-90.000' }]);
    // Supprimé encore, le Z fait : la réponse se donne toujours, et la perte inventée s'annule.
    await supprimer(`fond-${s2}`);
    expect((await dire(s2, 'mal-tape')).statut).toBe(200);
    expect([await solde('Rez-de-chaussée'), await livre()]).toEqual(['1120.000', avant]);
    expect((await dire(s2, 'mal-tape')).corps.motif).toContain('déjà précisée');
  });

  it('déjà noté autrement : ni la correction ni la fermeture n\'y reviennent, et il faut le code pour y toucher', async () => {
    const { ines, ouvrir, fermer, fonds, solde, corriger, dire, noter, livre } = await boutique();
    // Cent dix dinars portés à la banque hier soir, notés ce matin après l'ouverture.
    const s = await ouvrir(ines, '1010');
    await noter('v-hier', { kind: 'virement', accountId: 'k-caisse', versAccountId: 'k-biat', amount: 110, date: hier });
    expect((await fonds())[0]?.deja).toMatchObject([{ cle: 'v-hier' }]);
    expect((await dire(s, 'deja:v-hier')).statut).toBe(200);
    const refus = await corriger(ines, '1009.500');
    expect([refus.statut, refus.corps.motif]).toEqual([403, expect.stringContaining('Un responsable a déjà dit d\'où vient l\'argent')]);
    // Dix dinars de moins qu'on ne l'avait tapé : dix, pas cent vingt.
    expect((await corriger(ines, '1000', '4826')).statut).toBe(200);
    expect(await fonds()).toMatchObject([{ session: s, entree: false, montant: '10.000' }]);
    expect((await fermer(ines, '1000')).z.ecart).toBe('0.000');
    expect([await solde('Rez-de-chaussée'), (await livre())['658'] ?? 0]).toEqual(['1000.000', 0]);
    // Une ouverture juste, un versement déjà dit : la fermeture n'écrit rien de plus.
    const s2 = await ouvrir(ines, '970');
    await noter('v-hier-2', { kind: 'virement', accountId: 'k-caisse', versAccountId: 'k-biat', amount: 30, date: hier });
    expect((await dire(s2, 'deja:v-hier-2')).statut).toBe(200);
    expect((await fermer(ines, '970')).z.ecart).toBe('0.000');
    expect((await fonds()).filter((f) => f.session === s2)).toEqual([]);
    expect(await solde('Rez-de-chaussée')).toBe('970.000');
  });

  it('le versement de la veille, noté après l\'ouverture : la correction l\'a compris ; noté du jour, il se propose encore', async () => {
    const { ines, ouvrir, fermer, fonds, solde, corriger, dire, noter, vendre } = await boutique();
    // Cent vingt dinars partis hier soir ; il en reste mille, elle tape 1 010.
    const s = await ouvrir(ines, '1010');
    await noter('v-hier', { kind: 'virement', accountId: 'k-caisse', versAccountId: 'k-biat', amount: 120, date: hier });
    // Ce que la caisse a vendu et sorti depuis ne se confond pas avec l'ouverture : un foulard à 30 dinars, un retrait de 5.
    const vente = await vendre(ines, 'foulard', 30);
    expect(vente.statut, JSON.stringify(vente.corps)).toBe(200);
    await noter('r-jour', { kind: 'retrait', accountId: 'k-caisse', amount: 5, date: aujourdhui });
    // Mille : le versement dit tout, il ne reste rien à préciser, ni à sortir une seconde fois.
    expect((await corriger(ines, '1000')).corps).toEqual({ fond: '1000.000', aPreciser: false });
    expect((await fonds()).filter((f) => f.session === s)).toEqual([]);
    expect((await fermer(ines, '1025')).z).toMatchObject({ attendu: '1025.000', ecart: '0.000' });
    expect(await solde('Rez-de-chaussée')).toBe('1025.000');
    // La même histoire, le versement daté d'aujourd'hui : la caisse ouverte le compte dans sa journée. Il se propose, et ne sort qu'une fois.
    const s2 = await ouvrir(ines, '915');
    await noter('v-jour', { kind: 'virement', accountId: 'k-caisse', versAccountId: 'k-biat', amount: 120, date: aujourdhui });
    expect((await corriger(ines, '905', '4826')).corps.aPreciser).toBe(true);
    expect((await fonds())[0]).toMatchObject({ session: s2, montant: '120.000', deja: [{ cle: 'v-jour' }] });
    expect((await dire(s2, 'deja:v-jour')).statut).toBe(200);
    expect((await fermer(ines, '905')).z).toMatchObject({ attendu: '905.000', ecart: '0.000' });
    expect(await solde('Rez-de-chaussée')).toBe('905.000');
  });

  it('sans code, entre l\'ancien fond et ce que SkanFact gardait, à un dinar près ; de l\'autre côté, ou sur une réponse donnée, non', async () => {
    const { ines, ouvrir, fermer, corriger, dire, mouvement } = await boutique();
    const essai = async (fond: string) => { const r = await corriger(ines, fond); return [r.statut, r.corps.bouton ?? null]; };
    const s = await ouvrir(ines, '1210');
    // Quatre-vingts dinars manquent dans la journée : 1 040 est plus près de 1 120 que 1 210, et de l'autre côté.
    expect(await essai('1040')).toEqual([403, 'caisse.responsable']);
    expect(await essai('1118.999')).toEqual([403, 'caisse.responsable']);
    expect(await essai('1210.500')).toEqual([403, 'caisse.responsable']);
    // Le tiroir a quelques millimes de moins que le compte : c'est la même correction.
    expect(await essai('1119.995')).toEqual([200, null]);
    await fermer(ines, '1119.995');
    expect((await mouvement(`fond-${s}`))?.contenu).toMatchObject({ kind: 'autre-sortie', amount: { '~n': '0.005' } });
    // Trois cent quatre-vingts dinars retirés de la banque, dits par Salma : ce virement est celui du relevé.
    const s2 = await ouvrir(ines, '1499.995');
    expect((await dire(s2, 'compte:k-biat')).statut).toBe(200);
    const refus = await corriger(ines, '1419.995');
    expect([refus.statut, refus.corps.bouton, refus.corps.motif]).toEqual([403, 'caisse.responsable', expect.stringContaining('Un responsable a déjà dit')]);
    expect((await mouvement(`fond-${s2}`))?.contenu).toMatchObject({ kind: 'virement', accountId: 'k-biat', amount: 380 });
    expect((await corriger(ines, '1419.995', '4826')).statut).toBe(200);
    expect((await mouvement(`fond-${s2}`))?.contenu).toMatchObject({ kind: 'virement', accountId: 'k-biat', amount: 300 });
  });

  it('corrigé au même instant : la fermeture attend, et compte avec le nouveau fond', async () => {
    const { ent, ines, ouvrir, fermer } = await boutique();
    const s = await ouvrir(ines, '1120');
    const autre = new pg.Client({ connectionString: inject('pgAdmin') });
    await autre.connect();
    try {
      // Une correction en cours sur un autre appareil : quatre dinars, sous l'écart qui fait recompter.
      await autre.query('begin');
      await autre.query('select 1 from caisse.session where id = $1 for update', [s]);
      await autre.query('insert into caisse.fond_corrige (entreprise, session, avant, apres, fait_par) select entreprise, id, fond, fond - 4000, ouverte_par from caisse.session where id = $1', [s]);
      await autre.query('update caisse.session set fond = fond - 4000 where id = $1', [s]);
      const pid = Number((await autre.query('select pg_backend_pid() p')).rows[0].p);
      const fin = fermer(ines, '1116');
      await expect.poll(async () => (await admin.query('select count(*)::int n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [pid])).rows[0].n, { timeout: 10_000 }).toBeGreaterThan(0);
      await autre.query('commit');
      expect((await fin).z).toMatchObject({ fond: '1116.000', attendu: '1116.000', ecart: '0.000' });
    } finally { await autre.end(); }
    expect(ent).toBeTruthy();
  });

  it('retirés de la banque, puis un billet oublié du même montant : la caisse se recompte, le fond n\'est pas en cause', async () => {
    const { ines, ouvrir, fermer, dire } = await boutique();
    const s = await ouvrir(ines, '1170');
    expect((await dire(s, 'compte:k-biat')).statut).toBe(200);
    expect(await fermer(ines, '1120', { recompte: 'demander' })).toEqual({ aRecompter: true });
    const { z } = await fermer(ines, '1120', { recompte: 'fait' });
    expect(z.ecart).toBe('-50.000');
    expect(z).not.toHaveProperty('fondEcart');
  });

  it('un Z d\'avant cette version ne garde pas l\'écart de son ouverture : la réponse le porte', async () => {
    const { ent, salma, ines, ouvrir, fermer, dire } = await boutique();
    const s = await ouvrir(ines, '1210');
    await fermer(ines, '1119.995');
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query(`update caisse.session set z = z - 'fondEcart' where id = $1`, [s]);
    await admin.query('commit');
    expect((await dire(s, 'mal-tape')).statut).toBe(200);
    expect(((await appeler('GET', `/entreprises/${ent}/caisse/z`, salma)).corps.z as Json[])[0]).toMatchObject({ session: s, ecart: '-90.005', fondMalTape: { par: 'Salma', ecart: '90.000' } });
  });
});
