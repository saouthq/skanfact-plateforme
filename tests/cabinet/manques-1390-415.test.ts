// La demande du mois (1.390.415 ; serveur/cabinet/manques.ts). Ce que le serveur garantit au cabinet, dossier par dossier :
//   - l'achat saisi sans justificatif manque, avec son numéro, son fournisseur, son jour et son montant ; justifié, il ne
//     manque plus, et un achat d'un autre mois n'en est pas ;
//   - le relevé d'une banque manque quand ses livres ont déjà un relevé d'avant, et rien ce mois-là ; une banque dont le
//     premier relevé arrive après n'est pas due ; un relevé reçu et pas encore importé se compte à part ;
//   - le paiement débité manque quand rien ne l'explique : jamais avant que le rapprochement ait commencé, jamais s'il est
//     rapproché, si une écriture libre porte son montant, ou si une question l'attend déjà ;
//   - un autre cabinet ne lit rien, un mois mal écrit se refuse.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { routesClasseur } from '../../serveur/cabinet/classeur.ts';
import { routesManques } from '../../serveur/cabinet/manques.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { declarerGestesMessagerie } from '../../serveur/messagerie/gestes.ts';
import { routesMessagerie } from '../../serveur/messagerie/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Corps = Record<string, unknown> & { id?: string; jeton?: string; code?: string; mandat?: string };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Corps }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prefixe: string) {
  const email = `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prefixe, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  return jeton;
}
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// Les mois, comptés depuis celui d'aujourd'hui (le mois de Tunis) : M, celui de la demande, est le dernier mois fini.
const auj = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Tunis' });
const mois = (n: number) => new Date(Date.UTC(Number(auj.slice(0, 4)), Number(auj.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 7);
const M = mois(1), AVANT = mois(2), CE = mois(0);

type Dossier = { entreprise: string; livre: boolean; banqueSuivie: boolean; banques: number; releves: { compte: string; banque: string }[]; relevesRecus: number;
  achats: { ecriture: string; piece: string | null; tiers: string | null; le: string; montant: string }[];
  paiements: { ligne: string; libelle: string; reference: string; le: string; montant: string; banque: string }[] };

const achat = (id: string, numero: string, date: string, ht: number) => ({ id, kind: 'facture', supplierId: 's1', number: numero, date, currency: 'DT', exchangeRate: 1, fees: 0, tvaRecuperable: true,
  lines: [{ label: 'Électricité', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge', deductible: true }], payments: [] });

// Une entreprise qui saisit ses achats, confiée à un cabinet ; un second cabinet, qui n'a rien.
async function unDossier() {
  const client = await personne('client');
  const ent = String((await appeler('POST', '/entreprises-essai', client)).corps.id);
  await appeler('POST', '/moi/code', client, { methode: 'application' });
  const envoyer = async (collection: string, cle: string, contenu: unknown) => {
    const lus = (await appeler('GET', `/entreprises/${ent}/dossier-v10`, client)).corps.objets as { collection: string; cle: string; revision: number }[];
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, client, { changements: [{ collection, cle, rang: contenu === null ? null : 0, revision: lus.find((o) => o.collection === collection && o.cle === cle)?.revision ?? null, contenu }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  };
  await envoyer('suppliers', 's1', { id: 's1', name: 'STEG' });
  const associe = await personne('associe');
  const cab = (await appeler('POST', '/cabinets', associe, { nom: 'Jlassi Conseil' })).corps;
  const mandat = String((await appeler('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.code) })).corps.mandat);
  expect((await appeler('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
  const lire = async (m = M) => {
    const r = await appeler('GET', `/cabinets/${String(cab.id)}/manques?mois=${m}`, associe);
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const d = (r.corps.dossiers as Dossier[]).find((x) => x.entreprise === ent);
    if (!d) throw new Error('le dossier manque à la réponse');
    return d;
  };
  let empreintes = 0;
  const releve = async (banque: string, compte: string, lignes: { date: string; libelle: string; reference?: string; montant: string }[]) => {
    const somme = lignes.reduce((t, l) => t + Math.round(Number(l.montant.replace(',', '.')) * 1000), 1_000_000);
    const r = await appeler('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: Number(lignes[0]?.date.slice(0, 4)), compte, banque, fichier: 'releve.csv', empreinte: String(++empreintes).padStart(64, '0'), soldeDebut: '1000,000', soldeFin: (somme / 1000).toFixed(3).replace('.', ','), lignes });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    return String(r.corps.id);
  };
  return { client, ent, associe, cab: String(cab.id), envoyer, lire, releve };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes(); declarerGestesCompta(); declarerGestesMessagerie();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesCompta(ctx), ...routesV10(ctx), ...routesCabinet(ctx), ...routesMessagerie(ctx), ...routesClasseur(ctx), ...routesManques()]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('ce qui manque au mois d\'un client (1.390.415)', () => {
  it('les achats sans justificatif du mois, nommés ; un achat justifié ou d\'un autre mois n\'en est pas', async () => {
    const d = await unDossier();
    expect(await d.lire()).toMatchObject({ livre: false, banqueSuivie: false, banques: 0, releves: [], relevesRecus: 0, achats: [], paiements: [] });
    await d.envoyer('purchases', 'a1', achat('a1', 'FF-1', `${M}-03`, 100));
    await d.envoyer('purchases', 'a2', achat('a2', 'FF-2', `${M}-19`, 57));
    await d.envoyer('purchases', 'a3', achat('a3', 'FF-3', `${AVANT}-19`, 31));
    const lu = await d.lire();
    // 100,000 HT à 19 % : 119,000 ; 57,000 HT : 67,830. Au millime, en millimes.
    expect(lu.achats.map((x) => [x.piece, x.tiers, x.le, x.montant])).toEqual([['FF-1', 'STEG', `${M}-03`, '119000'], ['FF-2', 'STEG', `${M}-19`, '67830']]);
    expect(lu.livre).toBe(true);
    expect((await d.lire(AVANT)).achats.map((x) => x.piece)).toEqual(['FF-3']);

    // Le client envoie la photo de FF-1, le cabinet la joint à l'écriture : elle ne manque plus.
    const depot = await appeler('POST', `/entreprises/${d.ent}/messages/fichiers`, d.client, { cote: 'entreprise', nom: 'facture-steg.png', contenu: PNG });
    const msg = String((await appeler('POST', `/entreprises/${d.ent}/messages`, d.client, { cote: 'entreprise', texte: '', fichier: depot.corps.id })).corps.id);
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${msg}/jointe`, d.associe, { ecriture: lu.achats[0]?.ecriture })).statut).toBe(200);
    const apres = await d.lire();
    expect(apres.achats.map((x) => x.piece)).toEqual(['FF-2']);
    // Cette photo n'est pas un relevé.
    expect(apres.relevesRecus).toBe(0);

    // Le client corrige un achat déjà validé : l'écriture d'avant est contre-passée, une autre la remplace. La facture se
    // demande une fois, à son montant d'aujourd'hui (60,000 HT : 71,400), jamais à l'ancien.
    const fin = new Date(Date.parse(`${CE}-01T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    expect((await appeler('POST', `/entreprises/${d.ent}/compta/valider`, d.associe, { jusqua: fin })).statut).toBe(200);
    await d.envoyer('purchases', 'a2', achat('a2', 'FF-2', `${M}-19`, 60));
    expect((await d.lire()).achats.map((x) => [x.piece, x.le, x.montant])).toEqual([['FF-2', `${M}-19`, '71400']]);
    // L'écriture de la correction se date du mois d'après (celui d'avant est validé) : la facture, elle, reste de son mois.
    expect((await d.lire(CE)).achats).toEqual([]);
    // Puis il le retire : plus personne n'a de facture à chercher.
    await d.envoyer('purchases', 'a2', null);
    expect((await d.lire()).achats).toEqual([]);
  });

  it('le relevé d\'une banque suivie, absent du mois ; une banque nouvelle n\'est pas due ; un relevé reçu, pas encore importé, se compte à part', async () => {
    const d = await unDossier();
    await d.releve('BIAT', '532', [{ date: `${AVANT}-04`, libelle: 'VIR CLIENT', montant: '250,500' }]);
    await d.releve('Attijari', '5321', [{ date: `${CE}-01`, libelle: 'VIR CLIENT', montant: '80,000' }]);
    const lu = await d.lire();
    expect([lu.releves, lu.banques, lu.relevesRecus]).toEqual([[{ compte: '532', banque: 'BIAT' }], 1, 0]);
    // Le client l'envoie par la conversation, en réponse à la demande : reçu, à importer. Le fichier ne se nomme pas « relevé » :
    // c'est la demande à laquelle il répond qui le dit.
    const demande = String((await appeler('POST', `/entreprises/${d.ent}/messages`, d.associe, { cote: 'cabinet', texte: '', demande: 'Le relevé BIAT du mois' })).corps.id);
    const depot = await appeler('POST', `/entreprises/${d.ent}/messages/fichiers`, d.client, { cote: 'entreprise', nom: 'IMG_1204.png', contenu: PNG });
    expect((await appeler('POST', `/entreprises/${d.ent}/messages`, d.client, { cote: 'entreprise', texte: '', fichier: depot.corps.id, repondA: demande })).statut).toBe(201);
    expect((await d.lire()).relevesRecus).toBe(1);
    // Importé : plus rien ne manque, et la banque reste une banque qu'il envoie.
    await d.releve('BIAT', '532', [{ date: `${M}-12`, libelle: 'VIR CLIENT', montant: '90,000' }]);
    const apres = await d.lire();
    expect([apres.releves, apres.banques]).toEqual([[], 1]);
  });

  it('le paiement que rien n\'explique, une fois le rapprochement commencé ; ni l\'écriture libre au même montant, ni la question déjà posée', async () => {
    const d = await unDossier();
    const saisir = async (date: string, piece: string, lignes: [string, string, string][]) => String((await appeler('POST', `/entreprises/${d.ent}/compta/ecritures`, d.associe, { date, journal: 'BQ', piece, libelle: piece, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) })).corps.id);
    const e1 = await saisir(`${M}-02`, 'VIR-1', [['532', '1190,250', ''], ['411', '', '1190,250']]);
    const e2 = await saisir(`${M}-05`, 'STEG-3', [['6061', '85,125', ''], ['532', '', '85,125']]);
    const id = await d.releve('BIAT', '532', [
      { date: `${M}-02`, libelle: 'VIR CLIENT', montant: '1190,250' }, { date: `${M}-05`, libelle: 'PRLV STEG', montant: '-85,125' },
      { date: `${M}-10`, libelle: 'CHQ 1234', reference: '1234', montant: '-700' }, { date: `${M}-12`, libelle: 'STE EL AMEL', montant: '-340' }]);
    // Rien n'est encore rapproché : on ne demande pas au client d'expliquer tout son relevé.
    expect((await d.lire()).paiements).toEqual([]);
    const lignes = ((await appeler('GET', `/entreprises/${d.ent}/compta/releves?annee=${M.slice(0, 4)}`, d.associe)).corps.releves as { lignes: { id: string }[] }[])[0]?.lignes ?? [];
    const face = ((await appeler('GET', `/entreprises/${d.ent}/compta/ecritures?limite=50`, d.associe)).corps.ecritures as { id: string; lignes: { id: string }[] }[]).find((e) => e.id === e1)?.lignes[0]?.id;
    expect((await appeler('POST', `/entreprises/${d.ent}/compta/releves/${id}/rapprochements`, d.associe, { poses: [{ ligne: lignes[0]?.id, ecritureLigne: face, niveau: 'certain' }] })).corps).toEqual({ poses: 1 });
    // STEG a son écriture, à rapprocher : elle n'est pas demandée. Le chèque et le virement n'ont rien.
    const lu = await d.lire();
    expect(lu.paiements.map((x) => [x.libelle, x.reference, x.le, x.montant, x.banque])).toEqual([['CHQ 1234', '1234', `${M}-10`, '700000', 'BIAT'], ['STE EL AMEL', '', `${M}-12`, '340000', 'BIAT']]);
    // STEG rapproché avec elle : la ligne est expliquée, même si aucune écriture libre ne porte plus son montant.
    const steg = ((await appeler('GET', `/entreprises/${d.ent}/compta/ecritures?limite=50`, d.associe)).corps.ecritures as { id: string; lignes: { id: string; compte: string }[] }[]).find((e) => e.id === e2)?.lignes.find((l) => l.compte === '532')?.id;
    expect((await appeler('POST', `/entreprises/${d.ent}/compta/releves/${id}/rapprochements`, d.associe, { poses: [{ ligne: lignes[1]?.id, ecritureLigne: steg, niveau: 'certain' }] })).corps).toEqual({ poses: 1 });
    expect((await d.lire()).paiements.map((x) => x.libelle)).toEqual(['CHQ 1234', 'STE EL AMEL']);
    // Une question est déjà posée sur le chèque : elle suffit.
    expect((await appeler('POST', `/entreprises/${d.ent}/compta/questions`, d.associe, { periode: M, compte: '532', montant: '-700', objet: 'CHQ 1234', texte: 'À qui ce chèque ?', attendu: 'explication' })).statut).toBe(201);
    expect((await d.lire()).paiements.map((x) => x.libelle)).toEqual(['STE EL AMEL']);
    // Un autre mois n'en parle pas.
    expect((await d.lire(AVANT)).paiements).toEqual([]);
  });

  it('un autre cabinet ne lit rien de ce dossier ; un mois mal écrit se refuse en le disant', async () => {
    const d = await unDossier();
    await d.envoyer('purchases', 'a1', achat('a1', 'FF-1', `${M}-03`, 100));
    const autre = await personne('autre');
    const cab2 = String((await appeler('POST', '/cabinets', autre, { nom: 'Cabinet Ennour' })).corps.id);
    expect((await appeler('GET', `/cabinets/${cab2}/manques?mois=${M}`, autre)).corps).toEqual({ mois: M, dossiers: [] });
    const chez = await appeler('GET', `/cabinets/${d.cab}/manques?mois=${M}`, autre);
    expect(JSON.stringify(chez.corps)).not.toContain(d.ent);
    const mal = await appeler('GET', `/cabinets/${d.cab}/manques?mois=2026-13`, d.associe);
    expect([mal.statut, mal.corps.champ]).toEqual([400, 'mois']);
  });
});
