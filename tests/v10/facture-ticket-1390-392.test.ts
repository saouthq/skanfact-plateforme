// La facture tirée d'un ticket déjà payé (1.390.392 ; docs/caisse.md, « La facture d'un ticket »), côté serveur. Le ticket reste LA vente :
//   - la facture prend son numéro à la suite des factures, porte le client, redit les lignes scellées du ticket, et n'ajoute que son
//     timbre : le livre ne bouge que du 4368 et de la trésorerie, le Z que du timbre, les points et les ventes de rien ;
//   - un ticket n'a qu'une facture, même demandée deux fois au même instant ; un refus ne prend aucun numéro ;
//   - rendu avant ou après, les mêmes sommes ; l'avoir cite la facture ;
//   - le timbre d'un ticket (`timbre.ticket`, 0,100) n'est pas celui d'une facture : les deux se cumulent.

import path from 'node:path';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { declarerGestesCaisse } from '../../serveur/caisse/gestes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
import { routesCaisse } from '../../serveur/caisse/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { relireLesContenus } from '../../serveur/service/contenus.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { commeLaV10 } from '../../serveur/v10/teif.ts';
import { nettoyerClient, nettoyerPiece, nettoyerSociete } from '../../serveur/ventes/espace.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Json = Record<string, unknown>;
type Objet = { collection: string; cle: string; rang: number | null; revision: number; contenu: Json };
type Reponse = { statut: number; corps: Json };
type Ecriture = { lines?: unknown; account: string; debit: number; credit: number };
const C = ecranDeLaPlateforme('core.js') as { documentHtml(d: Json, c: Json | null, s: Json, o: Json): string; journalEntries(d: Json, c: Json, p: Json, o: Json): Ecriture[]; salesJournal(d: Json, c: Json, p: Json): Json[]; computeTotals(d: Json, c: Json): { netToPay: number; totalVAT: number } };
const pool = creerPool(inject('pgApp'));
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const annee = aujourdhui.slice(0, 4);
// Un jour du mois passé, dans la même année ou non : la vente et sa facture ne sont pas du même mois.
const jadis = (() => { const d = new Date(`${aujourdhui.slice(0, 7)}-01T12:00:00Z`); d.setUTCDate(0); return `${d.toISOString().slice(0, 7)}-28`; })();
const motif = (r: Reponse) => String(r.corps.motif);
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `facture-ticket-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}

beforeAll(async () => {
  await admin.connect();
  for (const [code, valeur, debut] of [['timbre.facture', '1000', '2000-01-01'], ['timbre.ticket', '100', '2022-02-01']]) {
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source) select $1, $2::jsonb, $3::date, 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = $1)`, [code, valeur, debut]);
  }
  declarerGestesVentes();
  declarerGestesCaisse();
  declarerGestesCompta();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesCompta(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

// Le ticket d'essai : quatre taux, des prix d'étiquette dont le HT ne tombe pas juste, une remise de ligne, une remise globale. 72,103.
const LIGNES = [
  { itemId: 'i1', label: 'Biscuit', unit: 'u', qty: 3, unitPrice: { '~n': '1.008403' }, vatRate: 19, nature: 'marchandises' },
  { itemId: 'i2', label: 'Jus', unit: 'u', qty: 2, unitPrice: { '~n': '2.196262' }, vatRate: 7, discount: 5 },
  { itemId: 'i3', label: 'Ceinture', unit: 'u', qty: 1, unitPrice: { '~n': '41.176471' }, vatRate: 19 },
  { itemId: 'i4', label: 'Pain', unit: 'u', qty: 4, unitPrice: { '~n': '0.25' }, vatRate: 0 },
  { itemId: 'i5', label: 'Cahier', unit: 'u', qty: 7, unitPrice: { '~n': '2.787611' }, vatRate: 13 },
];
type Vente = { id: string; date?: string; clientId?: string; payments?: [string, string][]; surCompte?: string; net?: string; timbre?: string; lignes?: unknown[]; remise?: number };

// Une boutique : Nadia la tient depuis son bureau, Amine vend aux entreprises, Sami encaisse au comptoir (la caisse est ouverte sur son poste).
async function boutique(o: { societe?: Json; compteurs?: Json } = {}) {
  const nadia = await personne('Nadia', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Maison Essai' })).corps.id);
  await appeler('POST', '/moi/code', nadia.jeton, { methode: 'application' });
  const equipe = async (prenom: string, poste: string, role: string) => {
    const p = await personne(prenom, poste);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, nadia.jeton, { email: p.email, roles: [role] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p;
  };
  const sami = await equipe('Sami', 'Caisse du comptoir', 'caissier');
  const amine = await equipe('Amine', 'Portable', 'commercial');
  const objets = async (jeton = nadia.jeton) => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
  const envoyer = (changements: unknown[], jeton = nadia.jeton) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
  const co = (await objets()).find((x) => x.collection === '_racine' && x.cle === 'company') as Objet;
  const compte = (id: string, kind: string, plus: Json = {}) => ({ id, name: id, kind, opening: 0, openingDate: `${Number(annee) - 1}-01-01`, ...plus });
  const r = await envoyer([
    { collection: '_racine', cle: 'company', rang: null, revision: co.revision, contenu: { ...co.contenu, name: 'Maison Essai', currency: 'DT', fideliteActive: true, remiseCaisseAuDela: 20, ...o.societe } },
    ...(o.compteurs ? [{ collection: '_racine', cle: 'counters', rang: null, revision: null, contenu: o.compteurs }] : []),
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: compte('k-caisse', 'caisse') },
    { collection: 'accounts', cle: 'k-banque', rang: 1, revision: null, contenu: compte('k-banque', 'banque', { isDefault: true }) },
    { collection: 'clients', cle: 'c-hotel', rang: 0, revision: null, contenu: { id: 'c-hotel', name: 'Hôtel Carthage', matricule: '1234567A/A/M/000', address: '12 rue de Rome\nTunis', email: 'compta@exemple.tn', creditLimit: 500 } },
    { collection: 'clients', cle: 'c-export', rang: 1, revision: null, contenu: { id: 'c-export', name: 'Usine Export', matricule: '7654321B/A/M/000', address: 'Zone franche\nBizerte', stampExempt: true } },
    { collection: 'clients', cle: 'c-vide', rang: 2, revision: null, contenu: { id: 'c-vide', name: 'Garage Ben Ali', matricule: '', address: '' } },
  ]);
  expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  const etat = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, sami.jeton, { fond: '20.000' });
  expect(etat.statut, JSON.stringify(etat.corps)).toBe(200);
  expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia.jeton, { code: '4826' })).statut).toBe(200);

  const document = (v: Vente) => ({ id: v.id, type: 'facture', ticket: true, prixTtc: true, number: '', date: v.date ?? aujourdhui, dueDate: v.date ?? aujourdhui, clientId: v.clientId ?? '', subject: '', reference: '',
    lines: v.lignes ?? LIGNES, discountRate: v.remise ?? 10, applyStamp: v.timbre !== undefined, stampFee: v.timbre ? { '~n': v.timbre } : 0, status: 'envoyée', notes: '', withholdingRate: 0, lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(),
    regimeTva: 'reel', caisse: { mode: 'especes', recu: null, rendu: null, ...(v.surCompte ? { surCompte: { '~n': v.surCompte }, comptant: 0 } : {}) },
    payments: (v.payments ?? [['50', 'especes'], ['22.103', 'carte']]).map(([m, mode], i) => ({ id: `p-${v.id}-${i}`, date: v.date ?? aujourdhui, amount: Number.isInteger(Number(m)) ? Number(m) : { '~n': m }, method: mode, accountId: mode === 'especes' ? 'k-caisse' : 'k-banque', reference: '', note: 'Encaissé en caisse' })) });
  const vendre = async (v: Vente, plus: Json = {}) => {
    const t = await appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, sami.jeton, { document: document(v), rang: 0, netAPayer: v.net ?? '72.103', ...plus });
    expect(t.statut, JSON.stringify(t.corps)).toBe(200);
    return String(t.corps.numero);
  };
  const facturer = (ticket: string, plus: Json, jeton = nadia.jeton) => appeler('POST', `/entreprises/${ent}/dossier-v10/facturer-ticket`, jeton, { id: `f-${ticket}-${++n}`, ticket, mode: 'especes', compte: 'k-caisse', total: '73.103', ...plus });
  const preparer = async (ticket: string, plus = '', jeton = nadia.jeton) => (await appeler('GET', `/entreprises/${ent}/dossier-v10/facturer?ticket=${ticket}${plus}`, jeton)).corps;
  const sql = async (q: string, ...v: unknown[]) => (await admin.query(q, [ent, ...v])).rows as Json[];
  // Le livre : le solde de chaque compte, au millime.
  const livre = async () => Object.fromEntries((await sql(`select l.compte, sum(l.debit - l.credit)::text s from compta.ligne l join compta.ecriture e on e.id = l.ecriture where e.entreprise = $1 group by 1 order by 1`)).map((l) => [String(l.compte), Number(l.s)]));
  const rendre = async (id: string, ticket: string, lignes: [number, number][], net: string) => {
    const r2 = await appeler('POST', `/entreprises/${ent}/dossier-v10/rendre`, sami.jeton, { ticket, rang: null, netAPayer: net, responsable: { utilisateur: nadia.id, code: '4826' },
      avoir: { id, type: 'avoir', number: '', status: 'émis', date: aujourdhui, dueDate: '', clientId: '', subject: '', reference: '', creditOf: ticket, creditReason: 'Rendu', lines: lignes.map(([i, qty]) => ({ ...LIGNES[i], qty, ligneTicket: i })), discountRate: 10, applyStamp: false, stampFee: 0, notes: '', withholdingRate: 0, lang: 'fr', currency: 'DT', exchangeRate: '', payments: [], createdAt: 1, issuedTs: Date.now() },
      paiement: { id: `r-${id}`, date: aujourdhui, amount: { '~n': `-${net}` }, method: 'especes', accountId: 'k-caisse', reference: '', note: 'Rendu' } });
    return r2;
  };
  return { ent, nadia, sami, amine, objets, envoyer, vendre, facturer, preparer, sql, livre, rendre, document };
}
type Boutique = Awaited<ReturnType<typeof boutique>>;
const facture = (r: Reponse) => (r.corps.facture as { contenu: Json; revision: number; cle: string; rang: number });
const ecart = (avant: Record<string, number>, apres: Record<string, number>) => Object.fromEntries([...new Set([...Object.keys(avant), ...Object.keys(apres)])].map((k) => [k, (apres[k] ?? 0) - (avant[k] ?? 0)] as const).filter(([, v]) => v !== 0));

describe('la facture d\'un ticket : la vente compte une fois', () => {
  it('Sami la fait pour un ticket du mois passé : le livre, le Z et la Trésorerie ne bougent que du timbre ; tout le reste est identique', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1', date: jadis, clientId: 'c-hotel' });
    const avant = await b.livre();
    const ventesAvant = await b.sql(`select type, count(*)::int n, sum(net_a_payer)::text net from ventes.piece where entreprise = $1 and type = 'facture' group by 1`);
    const points = await b.sql('select nature, points::text from caisse.fidelite where entreprise = $1 order by 1');
    expect(points.length).toBeGreaterThan(0);
    // Ce que la fenêtre dit d'avance : le client du ticket, le timbre dû, le code à demander.
    const p = await b.preparer('t1', '', b.sami.jeton);
    expect(p).toMatchObject({ code: true, caisseIci: true, total: '73.103', aEncaisser: '1.000', timbre: { montant: '1.000', raison: 'du' }, client: { cle: 'c-hotel', nom: 'Hôtel Carthage', manque: [] } });
    // Un ticket du mois passé, par un caissier : le code d'un responsable présent, sinon rien.
    expect(motif(await b.facturer('t1', { client: 'c-hotel' }, b.sami.jeton))).toContain('avec le code d\'un responsable présent');
    expect(motif(await b.facturer('t1', { client: 'c-hotel', responsable: { utilisateur: b.nadia.id, code: '1111' } }, b.sami.jeton))).toContain('ne correspond pas');
    const r = await b.facturer('t1', { client: 'c-hotel', responsable: { utilisateur: b.nadia.id, code: '4826' } }, b.sami.jeton);
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    const f = facture(r).contenu;
    // Son numéro est le premier des factures (les refus n'en ont pris aucun), ses deux dates sont dites, son client est le sien.
    expect(f).toMatchObject({ number: `FAC-${annee}-001`, date: aujourdhui, dueDate: '', client: { name: 'Hôtel Carthage', matricule: '1234567A/A/M/000', address: '12 rue de Rome\nTunis' }, stampFee: 1, withholdingRate: 0,
      duTicket: { id: 't1', date: jadis, net: { '~n': '72.103' }, reste: 0, paiements: [{ mode: 'especes', montant: 50 }, { mode: 'carte', montant: { '~n': '22.103' } }] } });
    expect(f.lines).toEqual(LIGNES);
    expect(C.computeTotals(commeLaV10(f) as Json, { currency: 'DT' }).netToPay).toBe(73.103);
    // Le livre : le timbre (4368) et la caisse, rien d'autre ; le client reste soldé.
    expect(ecart(avant, await b.livre())).toEqual({ 4368: -1000, 54: 1000 });
    // Les ventes de la maison, ses points : inchangés.
    expect(await b.sql(`select type, count(*)::int n, sum(net_a_payer)::text net from ventes.piece where entreprise = $1 and type = 'facture' group by 1`)).toEqual(ventesAvant);
    expect(await b.sql('select nature, points::text from caisse.fidelite where entreprise = $1 order by 1')).toEqual(points);
    // La pièce scellée : son timbre à la date du jour, la TVA du ticket par taux, le ticket qu'elle redit.
    const [scellee] = await b.sql(`select p.type, p.date_piece::text date, p.net_a_payer::text net, p.timbre::text timbre, p.total_tva::text tva, p.tva_par_taux taux, t.net_a_payer::text ticket, t.total_tva::text "tvaTicket", t.tva_par_taux "tauxTicket", p.copie->'client'->>'raisonSociale' client
      from ventes.piece p join ventes.piece t on t.id = p.reprend where p.entreprise = $1`);
    expect(scellee).toMatchObject({ type: 'facture_ticket', date: aujourdhui, net: '73103', timbre: '1000', tva: '10104', ticket: '72103', tvaTicket: '10104', client: 'Hôtel Carthage' });
    expect(scellee?.taux).toEqual(scellee?.tauxTicket);
    expect(Object.fromEntries(Object.entries(scellee?.taux as Record<string, { tva: string }>).map(([k, v]) => [k, v.tva]))).toEqual({ 0: '0', 70000: '263', 130000: '2283', 190000: '7558' });
    // Le Z : un ticket, son total, et le timbre nommé. Le tiroir : 20 + 50 + 1.
    const z = (await appeler('POST', `/entreprises/${b.ent}/caisse/fermer`, b.sami.jeton, { compte: '71.000' })).corps.z as Json;
    expect(z).toMatchObject({ nombre: 1, total: '72.103', autresEntrees: '1.000', attendu: '71.000', ecart: '0.000' });
    expect(z.tiroir).toMatchObject([{ nature: 'timbre', montant: '1.000', motif: `FAC-${annee}-001`, mode: 'especes', qui: 'Sami' }]);
    // La chaîne se relit, contenu compris.
    const relu = await relireLesContenus(pool, new Date(), { lot: 5000 });
    expect(JSON.stringify(relu)).not.toContain('contenu_change');
    expect(relu.pieces).toBeGreaterThan(0);
  });

  it('deux chemins, un chiffre : les écritures du serveur sont celles de l\'écran, compte par compte ; la facture suivante prend le numéro suivant', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1' });
    await b.vendre({ id: 't2' });
    expect((await b.facturer('t1', { client: 'c-hotel', mode: 'carte' }, b.amine.jeton)).statut).toBe(201);
    // Un particulier, sans fiche : son nom et son adresse restent sur la pièce.
    const p = await b.facturer('t2', { client: undefined, passage: { nom: 'Sami Trabelsi', adresse: '3 rue du Lac, Tunis', cin: '09876543' } });
    expect(facture(p).contenu).toMatchObject({ number: `FAC-${annee}-002`, clientId: '', passage: { nom: 'Sami Trabelsi' }, client: { name: 'Sami Trabelsi', matricule: '09876543', address: '3 rue du Lac, Tunis' } });
    const o = await b.objets(), data: Json = {};
    for (const x of o) if (x.collection !== '_racine') ((data[x.collection] ??= []) as unknown[]).push(commeLaV10(x.contenu));
    const societe = commeLaV10(o.find((x) => x.collection === '_racine' && x.cle === 'company')?.contenu ?? {}) as Json;
    const ecran: Record<string, number> = {};
    for (const l of C.journalEntries(data, societe, { from: '', to: '9999-12-31' }, { sections: ['ventes', 'encaissements'] })) ecran[l.account] = Math.round(((ecran[l.account] ?? 0) + l.debit - l.credit) * 1000) / 1000;
    const serveur = Object.fromEntries(Object.entries(await b.livre()).map(([k, v]) => [k, v / 1000]));
    expect(ecran).toEqual(serveur);
    expect(serveur[4368]).toBe(-2);
    // Le journal des ventes : la série n'a pas de trou, chaque facture de ticket a sa ligne, sans vente.
    const lignes = C.salesJournal(data, societe, { from: aujourdhui, to: aujourdhui }).filter((x) => String(x.number).startsWith('FAC-'));
    expect(lignes.map((x) => [x.number, x.client, x.ht, x.tva, x.timbre])).toEqual([[`FAC-${annee}-001`, 'Hôtel Carthage', 0, 0, 1], [`FAC-${annee}-002`, 'Sami Trabelsi', 0, 0, 1]]);
    // Une facture ordinaire suit.
    const doc = { id: 'f9', type: 'facture', number: '', status: 'brouillon', date: aujourdhui, dueDate: aujourdhui, clientId: 'c-hotel', lines: [{ label: 'Pose', qty: 1, unitPrice: 100, vatRate: 19 }], discountRate: 0, withholdingRate: 0, applyStamp: true, stampFee: 1, currency: 'DT', payments: [] };
    expect((await appeler('POST', `/entreprises/${b.ent}/dossier-v10/emettre`, b.nadia.jeton, { document: doc, client: null, revision: null, rang: 0, netAPayer: '120.000' })).corps.numero).toBe(`FAC-${annee}-003`);
  });

  it('deux demandes au même instant : une seule facture, un seul timbre, aucun numéro perdu ; redemandée, la même revient', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1' });
    const rs = await Promise.all([b.facturer('t1', { client: 'c-hotel' }), b.facturer('t1', { client: 'c-hotel' }, b.amine.jeton), b.facturer('t1', { client: 'c-hotel' }, b.sami.jeton)]);
    expect(rs.map((r) => r.statut).sort()).toEqual([200, 200, 201]);
    expect(new Set(rs.map((r) => String(facture(r).contenu.number)))).toEqual(new Set([`FAC-${annee}-001`]));
    expect(await b.sql(`select (select count(*)::int from ventes.piece where entreprise = $1 and type = 'facture_ticket') pieces, (select count(*)::int from socle.dossier_v10 where entreprise = $1 and collection = 'facturesDeTickets') dossier,
      (select coalesce(sum(-montant), 0)::text from caisse.sortie where entreprise = $1) tiroir, (select c.dernier::int from socle.compteur c join socle.serie s on s.id = c.serie where s.entreprise = $1 and s.prefixe = 'FAC') numero`)).toEqual([{ pieces: 1, dossier: 1, tiroir: '1000', numero: 1 }]);
    // Redemandée au nom d'un autre : c'est la même facture, le ticket n'en a qu'une.
    const encore = await b.facturer('t1', { client: 'c-export' });
    expect(encore.corps).toMatchObject({ dejaFaite: true, facture: { contenu: { number: `FAC-${annee}-001`, client: { name: 'Hôtel Carthage' } } } });
    expect((await b.preparer('t1')).facture).toMatchObject({ contenu: { number: `FAC-${annee}-001` } });
    // La base elle-même ne garderait pas une seconde facture du même ticket.
    await expect(admin.query(`insert into ventes.piece (entreprise, type, tiers, date_piece, cree_par, reprend) select entreprise, type, tiers, date_piece, cree_par, reprend from ventes.piece where entreprise = $1 and type = 'facture_ticket'`, [b.ent])).rejects.toThrow('piece_reprend');
  });

  it('un refus ne prend aucun numéro : total faux, client incomplet, matricule faux ou déjà connu, caisse fermée, ticket tout rendu', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1' });
    const refuse = async (plus: Json, phrase: string, jeton = b.nadia.jeton, ticket = 't1') => {
      const r = await b.facturer(ticket, plus, jeton);
      expect(r.statut, phrase).toBe(403);
      expect(motif(r)).toContain(phrase);
      return r.corps;
    };
    await refuse({ client: 'c-hotel', total: '72.103' }, '73,103');
    await refuse({ client: 'c-hotel', mode: undefined }, 'dis comment le timbre est payé'.slice(4));
    expect(await refuse({ client: 'c-vide' }, 'l\'adresse du client')).toMatchObject({ bouton: 'champ:adresse' });
    expect(await refuse({ client: 'c-vide', complement: { adresse: '5 rue de Sfax' } }, 'le matricule fiscal du client')).toMatchObject({ bouton: 'champ:matricule' });
    await refuse({ client: 'c-vide', complement: { adresse: '5 rue de Sfax', matricule: '12' } }, 'n\'a pas la forme d\'un matricule');
    await refuse({ client: undefined, nouveau: { nom: 'Carthage SA', matricule: '1234567 / A', adresse: 'Tunis' } }, 'déjà celui de « Hôtel Carthage »');
    await refuse({ client: undefined, passage: { nom: 'Sami', adresse: '' } }, 'l\'adresse du client');
    await refuse({ client: 'c-hotel' }, 'pas encore enregistré', b.nadia.jeton, 'inconnu');
    // Rien ne s'est écrit : ni pièce, ni série, ni fiche à moitié complétée.
    expect(await b.sql(`select (select count(*)::int from ventes.piece where entreprise = $1 and type = 'facture_ticket') p, (select count(*)::int from socle.compteur c join socle.serie s on s.id = c.serie where s.entreprise = $1 and s.prefixe = 'FAC') c`)).toEqual([{ p: 0, c: 0 }]);
    expect((await b.objets()).find((o) => o.cle === 'c-vide')?.contenu).toMatchObject({ matricule: '', address: '' });
    // Tout rendu : il ne reste rien à facturer, dit dès l'ouverture de la fenêtre.
    expect((await b.rendre('a1', 't1', [[0, 3], [1, 2], [2, 1], [3, 4], [4, 7]], '72.103')).statut).toBe(200);
    expect((await b.preparer('t1')).refus).toMatchObject({ cle: 'caisse.facture_tout_rendu' });
    await refuse({ client: 'c-hotel' }, 'ont été rendus');
    // Le caissier, la caisse fermée : le timbre n'a pas de tiroir.
    await b.vendre({ id: 't2' });
    await appeler('POST', `/entreprises/${b.ent}/caisse/fermer`, b.sami.jeton, { compte: '70.000' });
    await refuse({ client: 'c-hotel' }, 'la caisse est fermée'.slice(3), b.sami.jeton, 't2');
    // La fiche complétée garde ce qu'on a tapé ; le numéro est le premier.
    const r = await b.facturer('t2', { client: 'c-vide', complement: { adresse: '5 rue de Sfax', matricule: '2345678C/A/M/000' } });
    expect(facture(r).contenu).toMatchObject({ number: `FAC-${annee}-001`, client: { name: 'Garage Ben Ali', matricule: '2345678C/A/M/000' } });
    expect((await b.objets()).find((o) => o.cle === 'c-vide')?.contenu).toMatchObject({ matricule: '2345678C/A/M/000', address: '5 rue de Sfax' });
  });
});

describe('la facture d\'un ticket au livre du cabinet', () => {
  it('« Ce mois-ci » compte deux ventes, avant la facture comme après : elle redit un ticket (1.390.396, 0299)', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1' }); await b.vendre({ id: 't2' });
    const ventes = async () => { const r = await appeler('GET', `/entreprises/${b.ent}/compta/resume?du=${aujourdhui.slice(0, 7)}-01&au=${aujourdhui}`, b.nadia.jeton); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps.ventes; };
    expect(await ventes()).toBe(2);
    expect((await b.facturer('t1', { client: 'c-hotel' })).statut).toBe(201);
    expect((await b.sql(`select 1 from compta.ecriture where entreprise = $1 and origine_type = 'vente'`)).length).toBeGreaterThan(2);
    expect(await ventes()).toBe(2);
    // Une autre personne, qui ne lit pas ces livres, n'en apprend rien.
    const autre = await personne('Inconnu', 'Ailleurs');
    const compte = (await enTantQue(pool, autre.id, (tx) => tx.query(`select compta.factures_de_tickets($1, (select array_agg(id) from (select $2::uuid id) x)) n`, [b.ent, '00000000-0000-0000-0000-000000000000']))).rows[0];
    expect(Number(compte?.n)).toBe(0);
  });
});

describe('la facture d\'un ticket et le retour', () => {
  // Un biscuit, un jus, deux cahiers : 8,759 rendus, dont 0,955 de TVA.
  const RENDU: [number, number][] = [[0, 1], [1, 1], [4, 2]];
  it.each([['après', false], ['avant', true]] as const)('rendu %s la facture : les mêmes sommes, la facture toujours entière', async (_quand, dabord) => {
    const b = await boutique();
    await b.vendre({ id: 't1' });
    const depart = await b.livre();
    const rendre = async () => { const r = await b.rendre('a1', 't1', RENDU, '8.759'); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r; };
    const avoir0 = dabord ? await rendre() : null;
    const f = facture(await b.facturer('t1', { client: 'c-hotel' })).contenu;
    const avoir = (avoir0 ?? await rendre()).corps.avoir as { contenu: Json };
    expect(f.number).toBe(`FAC-${annee}-001`);
    expect(C.computeTotals(commeLaV10(f) as Json, { currency: 'DT' }).netToPay).toBe(73.103);
    expect((f.duTicket as Json).avoirs).toEqual(dabord ? [{ number: `AVO-${annee}-001`, date: aujourdhui, net: { '~n': '8.759' } }] : undefined);
    // L'avoir cite la facture quand elle existe, au nom de son client ; il reste rattaché au ticket.
    expect(avoir.contenu.creditOf).toBe('t1');
    expect(avoir.contenu.factureDuTicket).toEqual(dabord ? undefined : { id: f.id, number: f.number, date: aujourdhui, client: f.client });
    const [scelle] = await b.sql(`select net_a_payer::text net, total_tva::text tva, copie->'factureDuTicket'->>'numero' facture from ventes.piece where entreprise = $1 and type = 'avoir'`);
    expect(scelle).toEqual({ net: '8759', tva: '955', facture: dabord ? null : f.number });
    // Le livre : la vente (à 72,103) moins le rendu (8,759) plus le timbre. Le client reste soldé.
    const e = ecart(depart, await b.livre());
    expect(e[54]).toBe(-8759 + 1000);
    expect(e[4368]).toBe(-1000);
    expect(e[411]).toBeUndefined();
  });

  it('un retour et une facture au même instant : l\'un voit l\'autre, jamais un avoir qui ignore la facture qu\'il suit', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1' });
    const [f, r] = await Promise.all([b.facturer('t1', { client: 'c-hotel' }), b.rendre('a1', 't1', RENDU, '8.759')]);
    expect([f.statut, r.statut]).toEqual([201, 200]);
    const cite = Boolean((r.corps.avoir as { contenu: Json }).contenu.factureDuTicket), citee = Boolean((facture(f).contenu.duTicket as Json).avoirs);
    expect([cite, citee].filter(Boolean)).toHaveLength(1);
  });
});

describe('les cas à part', () => {
  it('un client exonéré, un ticket à son propre timbre, un ticket d\'avant au tarif d\'une facture, un ticket sur le compte', async () => {
    const b = await boutique({ societe: { caisseTimbre: true } });
    // Exonéré : rien à encaisser, aucune écriture.
    await b.vendre({ id: 't1' });
    const depart = await b.livre();
    const ex = await b.facturer('t1', { client: 'c-export', total: '72.103' });
    expect(facture(ex).contenu).toMatchObject({ applyStamp: false, stampFee: 0, payments: [] });
    expect(await b.livre()).toEqual(depart);
    // Le timbre d'un ticket est de 0,100 : le client l'a payé, celui de la facture s'ajoute en entier.
    await b.vendre({ id: 't2', timbre: '0.1', net: '72.203', payments: [['72.203', 'especes']] });
    expect(await b.sql(`select timbre::text, copie->'regles'->'timbre'->>'code' code from ventes.piece where entreprise = $1 and ref_v10 = 't2'`)).toEqual([{ timbre: '100', code: 'timbre.ticket' }]);
    expect(await b.preparer('t2')).toMatchObject({ ticket: { net: '72.203', horsTimbre: '72.103', timbre: '0.100' }, total: '73.103', aEncaisser: '1.000' });
    const f2 = facture(await b.facturer('t2', { client: 'c-hotel' })).contenu;
    expect(f2).toMatchObject({ stampFee: 1, duTicket: { net: { '~n': '72.103' }, timbre: { '~n': '0.1' }, reste: 0 } });
    expect(f2.payments).toMatchObject([{ amount: 1, method: 'especes', accountId: 'k-caisse' }]);
    // Encaissé sans réseau avant la règle, au tarif d'une facture : son papier le dit, il le garde, et rien ne se paie une seconde fois.
    const session = String(((await appeler('GET', `/entreprises/${b.ent}/caisse`, b.sami.jeton)).corps.session as Json).id);
    const poste = { session, numero: `TIC-${annee}-003`, precedente: '0'.repeat(64), empreinte: 'a'.repeat(64), encaisseLe: new Date().toISOString(), horsLigne: true };
    await b.vendre({ id: 't3', timbre: '1', net: '73.103', payments: [['73.103', 'especes']] }, { poste });
    const avant3 = await b.livre();
    expect(await b.preparer('t3')).toMatchObject({ timbre: { raison: 'sur_le_ticket', montant: '1.000' }, total: '73.103', aEncaisser: '0.000' });
    expect(facture(await b.facturer('t3', { client: 'c-hotel', mode: undefined })).contenu).toMatchObject({ stampFee: 1, payments: [], duTicket: { timbreRepris: true } });
    expect(await b.livre()).toEqual(avant3);
    // Sur le compte de l'hôtel : sa facture est à son nom, seul le timbre se paie, la dette reste sur le ticket.
    await b.vendre({ id: 't4', clientId: 'c-hotel', payments: [], surCompte: '3.6', net: '3.600', remise: 0, lignes: [{ ...LIGNES[0] as Json }] });
    expect(motif(await b.facturer('t4', { client: 'c-export', total: '3.600' }))).toContain('sur le compte de Hôtel Carthage');
    const avant4 = await b.livre();
    const f4 = facture(await b.facturer('t4', { client: 'c-hotel', total: '4.600' })).contenu;
    expect(f4.duTicket).toMatchObject({ net: { '~n': '3.6' }, reste: { '~n': '3.6' }, paiements: [] });
    expect(ecart(avant4, await b.livre())).toEqual({ 4368: -1000, 54: 1000 });
  });

  // (1.390.397, relecture) Le timbre des tickets autour d'une mise à jour, ou d'un tarif qui change.
  it('imprimé sans réseau, un ticket passe avec le timbre de son papier ; au comptoir, une page qui n\'a pas le bon timbre dit de recharger', async () => {
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, fin, source) select 'timbre.ticket', '80'::jsonb, '2015-01-01', '2016-12-31', 'Un tarif d''avant, des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.ticket' and debut = '2015-01-01')`);
    const b = await boutique({ societe: { caisseTimbre: true } });
    const session = String(((await appeler('GET', `/entreprises/${b.ent}/caisse`, b.sami.jeton)).corps.session as Json).id);
    const essayer = (v: Vente & { net: string }, sansReseau?: number) => appeler('POST', `/entreprises/${b.ent}/dossier-v10/ticket`, b.sami.jeton, { document: b.document({ ...v, payments: [[v.net, 'especes']] }), rang: 0, netAPayer: v.net,
      ...(sansReseau ? { poste: { session, numero: `TIC-${annee}-00${sansReseau}`, precedente: '0'.repeat(64), empreinte: 'a'.repeat(64), encaisseLe: new Date().toISOString(), horsLigne: true } } : {}) });
    // Zéro : la page n'avait pas lu le tarif. Refusé, il retenait tous les suivants. Un tarif d'avant : le papier le dit.
    for (const [i, timbre, net] of [[1, '0', '72.103'], [2, '0.08', '72.183'], [3, '0.1', '72.203']] as const) {
      const r = await essayer({ id: `h${i}`, timbre, net }, i);
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    }
    expect(await b.sql(`select ref_v10 r, timbre::text t, net_a_payer::text n from ventes.piece where entreprise = $1 and type = 'facture' order by ref_v10`)).toEqual([{ r: 'h1', t: '0', n: '72103' }, { r: 'h2', t: '80', n: '72183' }, { r: 'h3', t: '100', n: '72203' }]);
    // Il doit tout le timbre de sa facture : le sien n'était pas celui-là.
    expect(await b.preparer('h1')).toMatchObject({ timbre: { raison: 'du', montant: '1.000' }, aEncaisser: '1.000' });
    // Un timbre que personne n'a jamais fixé ne passe pas.
    expect(motif(await essayer({ id: 'h4', timbre: '0.5', net: '72.603' }, 4))).toContain('le même net à payer');
    // Au comptoir : la page d'avant (un dinar), et celle qui ne connaît pas encore le tarif.
    for (const [timbre, net] of [['1', '73.103'], ['0', '72.103']] as const) expect(motif(await essayer({ id: 'e1', timbre, net }))).toContain('Recharge la page');
    // Un autre écart garde sa phrase.
    expect(motif(await essayer({ id: 'e1', timbre: '0.1', net: '72.303' }))).toContain('le même net à payer');
    expect((await essayer({ id: 'e1', timbre: '0.1', net: '72.203' })).statut).toBe(200);
  });

  it('la fenêtre sait ce que coûte un autre nom que celui d\'un client exonéré ; un commercial fait la facture sans tenir de caisse', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1', clientId: 'c-export' });
    expect(await b.preparer('t1')).toMatchObject({ client: { cle: 'c-export' }, aEncaisser: '0.000', total: '72.103', sansFiche: { timbre: { raison: 'du', montant: '1.000' }, total: '73.103', aEncaisser: '1.000' } });
    const droits = async (jeton: string) => (await appeler('GET', `/entreprises/${b.ent}/dossier-v10`, jeton)).corps.droits as Json;
    expect(await droits(b.amine.jeton)).toMatchObject({ caisse: false, facturerTicket: true });
    expect(await droits(b.sami.jeton)).toMatchObject({ caisse: true, facturerTicket: true });
  });

  it('la première facture de l\'année, faite par un caissier, suit la numérotation annoncée', async () => {
    const b = await boutique({ compteurs: { [`facture-${annee}`]: 47 } });
    await b.vendre({ id: 't1' });
    expect(facture(await b.facturer('t1', { client: 'c-hotel' }, b.sami.jeton)).contenu.number).toBe(`FAC-${annee}-048`);
  });

  it('une entreprise neuve : sa fiche naît avec la facture ; le caissier la fait sans lire les fiches des autres', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1' });
    const r = await b.facturer('t1', { client: undefined, nouveau: { nom: 'Librairie du Port', matricule: '3456789D/A/M/000', adresse: '8 quai Neuf, Bizerte' } }, b.sami.jeton);
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    expect(r.corps.clients).toEqual([]);
    const f = facture(r).contenu;
    expect((await b.objets()).find((o) => o.collection === 'clients' && o.cle === f.clientId)?.contenu).toMatchObject({ name: 'Librairie du Port', matricule: '3456789D/A/M/000' });
    // Sami relit sa facture ; il ne lit aucune fiche. Un ticket perdu se retrouve par son numéro, avec sa facture.
    const siens = await b.objets(b.sami.jeton);
    expect(siens.filter((o) => o.collection === 'facturesDeTickets').map((o) => o.contenu.number)).toEqual([f.number]);
    expect(siens.filter((o) => o.collection === 'clients')).toEqual([]);
    expect((await appeler('GET', `/entreprises/${b.ent}/caisse/ticket?numero=TIC-${annee}-001`, b.sami.jeton)).corps.facture).toMatchObject({ contenu: { number: f.number } });
  });

  it('une facture faite ne change plus : ni ses mots, ni son effacement, ni une seconde écrite par un écran ; son pointage, si', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1' });
    const f = facture(await b.facturer('t1', { client: 'c-hotel' }));
    const changer = (contenu: unknown, revision: number | null = f.revision, cle = f.cle) => b.envoyer([{ collection: 'facturesDeTickets', cle, rang: 0, revision, contenu }]);
    expect(motif(await changer({ ...f.contenu, client: { name: 'Autre' } }))).toContain('ne se modifie plus');
    expect((await changer(null)).statut).toBe(403);
    expect((await changer({ ...f.contenu, id: 'x' }, null, 'x')).statut).toBe(403);
    expect((await b.envoyer([{ collection: '_racine', cle: 'facturesDeTickets', rang: null, revision: null, contenu: [f.contenu] }])).statut).toBe(403);
    const [p] = f.contenu.payments as Json[];
    expect((await changer({ ...f.contenu, payments: [{ ...p, amount: 2 }] })).statut).toBe(403);
    const avant = await b.livre();
    expect((await changer({ ...f.contenu, payments: [{ ...p, reconciled: true }] })).statut).toBe(200);
    expect(await b.livre()).toEqual(avant);
  });

  // (1.390.396, Y28) Une pièce émise garde l'identité du jour de son émission (docs/facture-details.md) : celles de la caisse aussi.
  it('la fiche et les réglages changent après coup : la facture, celle d\'un passant, l\'avoir qui la cite et celui d\'un ticket seul se relisent au texte près', async () => {
    const b = await boutique({ societe: { phone: '71 000 111', tagline: 'Des objets qui durent', matricule: '1111111A/A/M/000', address: '4 avenue de Carthage\n1000 Tunis' } });
    // Vendu au nom de l'usine, facturé au nom de l'hôtel : l'avoir est au nom de la facture qu'il cite.
    await b.vendre({ id: 't1', clientId: 'c-export' });
    await b.vendre({ id: 't2' });
    await b.vendre({ id: 't3', clientId: 'c-hotel' });
    const f1 = facture(await b.facturer('t1', { client: 'c-hotel' })), f2 = facture(await b.facturer('t2', { passage: { nom: 'Rym Trabelsi', adresse: '8 rue des Orangers, Nabeul' }, client: undefined }, b.sami.jeton));
    // Un pain rendu sur le ticket facturé, un autre sur le ticket de l'hôtel, sans facture.
    for (const [id, ticket] of [['a1', 't1'], ['a3', 't3']] as const) { const r = await b.rendre(id, ticket, [[3, 1]], '0.225'); expect(r.statut, JSON.stringify(r.corps)).toBe(200); }
    // Les quatre papiers, tels que l'écran les imprime, et l'avoir tel que l'espace du client le réduit.
    const lire = async (jeton = b.nadia.jeton) => {
      const o = await b.objets(jeton), un = (cle: string) => commeLaV10(o.find((x) => x.cle === cle)?.contenu ?? {}) as Json, fiche = (id: unknown) => (o.some((x) => x.collection === 'clients' && x.cle === id) ? un(String(id)) : null);
      const societe = un('company');
      return Object.fromEntries([f1.cle, f2.cle, 'a1', 'a3'].flatMap((cle, i) => { const d = un(cle), papier = C.documentHtml(d, fiche(d.clientId), societe, {});
        return [[`p${i}`, papier], ...(d.type === 'avoir' ? [[`e${i}`, C.documentHtml(nettoyerPiece(d), nettoyerClient(fiche(d.clientId)), nettoyerSociete(societe), {})]] : [])]; })) as Record<string, string>;
    };
    const avant = await lire();
    expect([avant.p0, avant.p2, avant.p3].map((x) => String(x).includes('Hôtel Carthage') && String(x).includes('1234567A/A/M/000') && String(x).includes('71 000 111'))).toEqual([true, true, true]);
    expect(avant.p1).toContain('Rym Trabelsi');
    expect(avant.p2).toContain(`FAC-${annee}-001 (ticket TIC-${annee}-001)`);
    expect([avant.e2, avant.e3]).toEqual([avant.p2, avant.p3]);
    // Le caissier relit les siennes sans lire les fiches : elles ne portent que ce que le papier dit.
    const siens = (await b.objets(b.sami.jeton)).filter((o) => [f1.cle, f2.cle, 'a1', 'a3'].includes(o.cle));
    expect(siens).toHaveLength(4);
    expect(JSON.stringify(siens)).not.toContain('compta@exemple.tn');

    const o = await b.objets(), un = (cle: string) => o.find((x) => x.cle === cle) as Objet;
    expect((await b.envoyer([['company', { name: 'Maison Essai et Fils', phone: '73 999 999', tagline: 'Autre slogan', matricule: '2222222B/A/M/000', address: 'Sousse' }], ['c-hotel', { name: 'Hôtel Hannibal', matricule: '5555555E/A/M/000', address: 'Sfax', phone: '20 000 000' }]]
      .map(([cle, plus]) => ({ collection: un(String(cle)).collection, cle, rang: null, revision: un(String(cle)).revision, contenu: { ...un(String(cle)).contenu, ...(plus as Json) } })))).statut).toBe(200);
    expect(await lire()).toEqual(avant);
  });

  it('le plan comptable change : le timbre et son encaissement suivent, au même montant', async () => {
    const b = await boutique();
    await b.vendre({ id: 't1' });
    await b.facturer('t1', { client: 'c-hotel' });
    expect((await b.envoyer([{ collection: '_racine', cle: 'chartAccounts', rang: null, revision: null, contenu: { timbre: '43689', caisse: '5411' } }])).statut).toBe(200);
    const l = await b.livre();
    expect([l[4368] ?? 0, l[43689], l[54] ?? 0, l[5411]]).toEqual([0, -1000, 0, 51_000]);
  });

  it('une entreprise soumise à la facture électronique : le fichier de la facture dit la vente du ticket, l\'avoir du retour cite la facture ; un particulier n\'en a pas', async () => {
    const b = await boutique({ societe: { efacture: true, matricule: '1112223E/A/M/000', address: '1 rue de Marseille\nTunis' } });
    await b.vendre({ id: 't1' });
    await b.vendre({ id: 't2' });
    const f = facture(await b.facturer('t1', { client: 'c-hotel' })).contenu;
    await b.facturer('t2', { client: undefined, passage: { nom: 'Mouna', adresse: 'La Marsa' } });
    expect((await b.rendre('a1', 't1', RENDU_TEIF, '8.759')).statut).toBe(200);
    const fichiers = await b.sql(`select p.type, e.xml from ventes.efacture e join ventes.piece p on p.id = e.piece where e.entreprise = $1 order by p.type`);
    expect(fichiers.map((x) => x.type)).toEqual(['avoir', 'facture_ticket']);
    expect(String(fichiers[1]?.xml)).toContain(`ticket TIC-${annee}-001`);
    expect(String(fichiers[0]?.xml)).toContain(String(f.number));
    expect(String(fichiers[0]?.xml)).toContain('Hôtel Carthage');
  });
});
const RENDU_TEIF: [number, number][] = [[0, 1], [1, 1], [4, 2]];
void ((b: Boutique) => b);
void enTantQue;
