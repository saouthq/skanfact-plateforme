// Le classeur d'un dossier au Cabinet, côté serveur (1.172.0, base 0180 ; serveur/cabinet/classeur.ts). Ce que le serveur
// garantit :
//   - une pièce reçue du client se JOINT à l'écriture de son achat saisi sans justificatif : elle est classée « jointe »,
//     l'écriture la porte comme justificatif, l'achat n'est plus « sans justificatif » ; la détacher défait les trois ;
//   - « jointe » ne s'obtient que par ce geste, qui nomme l'écriture (classer avec la raison « jointe » est refusé) ;
//   - la liste des pièces classées d'UN dossier porte l'écriture jointe ;
//   - un document déposé par le cabinet (une pièce d'un mois, le dossier permanent) se range, se lit octet pour octet, se
//     joint et se détache de même ; un format inconnu, une période absente ou une catégorie manquante sont refusés ;
//   - ni un autre cabinet ni un dossier hors du portefeuille ne lisent rien.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { routesClasseur } from '../../serveur/cabinet/classeur.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
import type { ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import type { Courriel } from '../../serveur/courriel.ts';
import { declarerGestesMessagerie } from '../../serveur/messagerie/gestes.ts';
import { routesMessagerie } from '../../serveur/messagerie/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
// L'IA et le relais d'e-mails, simulés : ce qui leur part se garde ici, pour le compter.
const versIA: Buffer[] = [];
const envoyes: Courriel[] = [];
// Combien de connexions à la base la demande tient pendant qu'ils répondent (docs/mise-en-ligne.md B13) ; le relais, refusé à la demande.
const tenues: number[] = [], relais = { refuse: false };
// Ce qui arrive pendant que l'IA lit.
let pendantLaLecture: (() => Promise<unknown>) | null = null;
const noterTenues = () => { tenues.push(pool.totalCount - pool.idleCount); };
const LU: ReponseIA = { estUneFacture: true, fournisseur: 'STEG', matricules: [], numero: '0298 4471', date: '2026-09-30', echeance: null, objet: null, devise: 'TND',
  lignes: [], totalHT: '1000.000', totalTVA: '190.000', timbre: '1.000', fodec: null, retenue: null, totalTTC: '1191.000', netAPayer: '1191.000', ou: [], doutes: [{ champ: 'numero', ligne: null, valeurs: ['0298 4471', '0298 4477'], raison: 'pli' }] };
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
// Ce que l'IA répond à la prochaine lecture.
let reponse = LU;
// Les routes du classeur ont l'IA et le relais d'e-mails ; l'application des tests n'a pas de relais (l'inscription
// demanderait alors un code par e-mail), comme tests/messagerie.
const ctxClasseur: Contexte = { ...ctx,
  lecteurIA: { disponible: true, lire: async (f) => { noterTenues(); versIA.push(f); await pendantLaLecture?.(); return reponse; } },
  courriel: { envoi: { envoyer: async (c) => { noterTenues(); if (relais.refuse) throw new Error('le relais refuse'); envoyes.push(c); } }, adresse: () => 'https://app.exemple.tn' } };
let app: FastifyInstance;

type Corps = Record<string, unknown> & { id?: string; motif?: string; jeton?: string; code?: string; mandat?: string };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Corps }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prefixe: string) {
  const email = `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prefixe, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  const utilisateur = String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id);
  return { email, jeton, utilisateur };
}
// Une vraie photo PNG d'un pixel, un PDF minimal, et des octets qui ne sont ni l'un ni l'autre.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');
const TEXTE = Buffer.from('ceci n\'est pas une pièce').toString('base64');

// Un achat de 1 190,000 DT (1 000,000 HT, TVA 19 %), saisi par le client SANS justificatif.
const achat = { id: 'a1', kind: 'facture', supplierId: 's1', number: 'FF-1', date: '2026-08-03', currency: 'DT', exchangeRate: 1, fees: 0, tvaRecuperable: true,
  lines: [{ label: 'Électricité', qty: 1, unitPrice: 1000, vatRate: 19, destination: 'charge', deductible: true }], payments: [] };

// Une entreprise qui saisit ses achats, confiée à un cabinet ; un second cabinet, qui n'a rien.
async function unDossier() {
  const client = await personne('client');
  const ent = String((await appeler('POST', '/entreprises-essai', client.jeton)).corps.id);
  await appeler('POST', '/moi/code', client.jeton, { methode: 'application' });
  const lire = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, client.jeton)).corps.objets as { collection: string; cle: string; revision: number }[];
  const envoyer = async (collection: string, cle: string, contenu: unknown) => {
    const revision = (await lire()).find((o) => o.collection === collection && o.cle === cle)?.revision ?? null;
    return appeler('POST', `/entreprises/${ent}/dossier-v10`, client.jeton, { changements: [{ collection, cle, rang: 0, revision, contenu }] });
  };
  expect((await envoyer('suppliers', 's1', { id: 's1', name: 'STEG' })).statut).toBe(200);
  expect((await envoyer('purchases', 'a1', achat)).statut).toBe(200);
  const associe = await personne('associe');
  const cab = (await appeler('POST', '/cabinets', associe.jeton, { nom: 'Jlassi Conseil' })).corps;
  const mandat = String((await appeler('POST', `/entreprises/${ent}/mandat`, client.jeton, { codeCabinet: String(cab.code) })).corps.mandat);
  expect((await appeler('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe.jeton)).statut).toBe(200);
  const autre = await personne('autre');
  const cab2 = (await appeler('POST', '/cabinets', autre.jeton, { nom: 'Cabinet Ennour' })).corps;
  const ecriture = String((await admin.query(`select id from compta.ecriture where entreprise = $1 and journal = 'AC'`, [ent])).rows[0].id);
  const origine = String((await admin.query(`select origine from compta.ecriture where id = $1`, [ecriture])).rows[0].origine);
  return { client, ent, associe, cab: String(cab.id), mandat, autre, cab2: String(cab2.id), ecriture, origine, envoyer };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes(); declarerGestesCompta(); declarerGestesMessagerie();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesCompta(ctx), ...routesV10(ctx), ...routesCabinet(ctx), ...routesMessagerie(ctx), ...routesClasseur(ctxClasseur)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('le classeur d\'un dossier', () => {
  it('une pièce reçue se joint à l\'achat saisi sans justificatif : classée « jointe », justificatif de l\'écriture, achat justifié ; détachée, tout se défait', async () => {
    const d = await unDossier();
    const justifie = async () => (await enTantQue(pool, d.client.utilisateur, (tx) => tx.query('select justifie from compta.achats_justifies($1, $2::uuid[])', [d.ent, [d.origine]]))).rows;
    const justificatifs = async () => ((await appeler('GET', `/entreprises/${d.ent}/compta/ecritures/${d.ecriture}/justificatifs`, d.associe.jeton)).corps.justificatifs as { nom: string }[]).map((x) => x.nom);
    expect(await justifie()).toEqual([{ justifie: false }]);
    // Le client envoie la photo de sa facture dans la conversation.
    const depot = await appeler('POST', `/entreprises/${d.ent}/messages/fichiers`, d.client.jeton, { cote: 'entreprise', nom: 'facture-electricite.png', contenu: PNG });
    const msg = String((await appeler('POST', `/entreprises/${d.ent}/messages`, d.client.jeton, { cote: 'entreprise', texte: '', fichier: depot.corps.id })).corps.id);
    // « jointe » ne se pose pas en classant : seulement en joignant, l'écriture nommée.
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${msg}/classee`, d.associe.jeton, { classee: true, raison: 'jointe' })).statut).toBe(400);
    // Ni le client lui-même, ni l'autre cabinet ne joignent.
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${msg}/jointe`, d.client.jeton, { ecriture: d.ecriture })).statut).toBe(403);
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${msg}/jointe`, d.autre.jeton, { ecriture: d.ecriture })).statut).toBeGreaterThanOrEqual(403);
    // Le cabinet la joint.
    const j = await appeler('POST', `/entreprises/${d.ent}/messages/${msg}/jointe`, d.associe.jeton, { ecriture: d.ecriture });
    expect(j.statut, JSON.stringify(j.corps)).toBe(200);
    expect(await justifie()).toEqual([{ justifie: true }]);
    expect(await justificatifs()).toEqual(['facture-electricite.png']);
    // La liste des pièces classées DE CE DOSSIER porte l'écriture jointe.
    const classees = (await appeler('GET', `/cabinets/${d.cab}/pieces?classees=1&entreprise=${d.ent}`, d.associe.jeton)).corps.pieces as { id: string; raison: string; jointe: string | null }[];
    expect(classees.map((x) => [x.id, x.raison, x.jointe])).toEqual([[msg, 'jointe', d.ecriture]]);
    // Joindre une seconde fois : la base refuse, la pièce est déjà classée, et le dit.
    const encore = await appeler('POST', `/entreprises/${d.ent}/messages/${msg}/jointe`, d.associe.jeton, { ecriture: d.ecriture });
    expect([encore.statut, typeof encore.corps.motif]).toEqual([403, 'string']);
    expect((await admin.query('select count(*)::int n from messagerie.message where id = $1 and jointe_ecriture = $2', [msg, d.ecriture])).rows).toEqual([{ n: 1 }]);
    // Détacher : la remettre à classer.
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${msg}/classee`, d.associe.jeton, { classee: false })).statut).toBe(200);
    expect(await justifie()).toEqual([{ justifie: false }]);
    expect(await justificatifs()).toEqual([]);
    expect((await admin.query('select jointe_ecriture from messagerie.message where id = $1', [msg])).rows).toEqual([{ jointe_ecriture: null }]);
  });

  it('un document déposé par le cabinet : rangé, relu octet pour octet, joint puis détaché ; ce qui ne va pas est refusé ; personne d\'autre ne le lit', async () => {
    const d = await unDossier();
    const deposer = (corps: Record<string, unknown>, jeton = d.associe.jeton, cab = d.cab) => appeler('POST', `/cabinets/${cab}/classeur/${d.ent}/documents`, jeton, corps);
    // Les refus : un format inconnu, une pièce sans son mois, le dossier permanent sans sa catégorie.
    expect((await deposer({ rubrique: 'piece', periode: '2026-08', titre: 'Note', nom: 'note.txt', contenu: TEXTE })).statut).toBe(415);
    expect((await deposer({ rubrique: 'piece', titre: 'Facture', nom: 'f.pdf', contenu: PDF })).corps.champ).toBe('periode');
    expect((await deposer({ rubrique: 'permanent', titre: 'Statuts', nom: 's.pdf', contenu: PDF })).corps.champ).toBe('categorie');
    // L'autre cabinet n'a pas ce dossier : il ne range ni ne lit rien.
    expect((await deposer({ rubrique: 'piece', periode: '2026-08', titre: 'Facture', nom: 'f.pdf', contenu: PDF }, d.autre.jeton, d.cab2)).statut).toBe(404);
    // Une pièce d'août et les statuts, rangés.
    const piece = await deposer({ rubrique: 'piece', periode: '2026-08', titre: 'Facture STEG', provenance: 'WhatsApp de Sarra', nom: 'steg.pdf', contenu: PDF });
    expect(piece.statut, JSON.stringify(piece.corps)).toBe(201);
    expect(piece.corps.type).toBe('application/pdf');
    expect((await deposer({ rubrique: 'permanent', categorie: 'juridique', titre: 'Statuts', echeance: '2027-01-31', nom: 'statuts.png', contenu: PNG })).statut).toBe(201);
    const liste = async () => (await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/documents`, d.associe.jeton)).corps as { lectureSeule: unknown; documents: { id: string; rubrique: string; titre: string; raison: string | null; jointe: string | null; provenance: string | null }[] };
    expect((await liste()).lectureSeule).toBeNull();
    expect((await liste()).documents.map((x) => `${x.rubrique} ${x.titre}`).sort()).toEqual(['permanent Statuts', 'piece Facture STEG']);
    expect((await appeler('GET', `/cabinets/${d.cab2}/classeur/${d.ent}/documents`, d.autre.jeton)).statut).toBe(404);
    // Relu octet pour octet.
    const id = String(piece.corps.id);
    expect((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/documents/${id}`, d.associe.jeton)).corps.contenu).toBe(PDF);
    expect((await appeler('GET', `/cabinets/${d.cab2}/classeur/${d.ent}/documents/${id}`, d.autre.jeton)).statut).toBe(404);
    // Joint à l'achat : l'écriture la porte, l'achat est justifié ; « jointe » sans écriture est refusé.
    const classer = (corps: Record<string, unknown>) => appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents/${id}/classement`, d.associe.jeton, corps);
    expect((await classer({ classee: true, raison: 'jointe' })).statut).toBe(400);
    expect((await classer({ classee: true, raison: 'jointe', ecriture: d.ecriture })).statut).toBe(200);
    expect((await liste()).documents.find((x) => x.id === id)).toMatchObject({ raison: 'jointe', jointe: d.ecriture, provenance: 'WhatsApp de Sarra' });
    expect(((await appeler('GET', `/entreprises/${d.ent}/compta/ecritures/${d.ecriture}/justificatifs`, d.associe.jeton)).corps.justificatifs as { nom: string }[]).map((x) => x.nom)).toEqual(['steg.pdf']);
    expect((await enTantQue(pool, d.client.utilisateur, (tx) => tx.query('select justifie from compta.achats_justifies($1, $2::uuid[])', [d.ent, [d.origine]]))).rows).toEqual([{ justifie: true }]);
    // Détaché : plus rien.
    expect((await classer({ classee: false })).statut).toBe(200);
    expect((await liste()).documents.find((x) => x.id === id)).toMatchObject({ raison: null, jointe: null });
    expect((await enTantQue(pool, d.client.utilisateur, (tx) => tx.query('select justifie from compta.achats_justifies($1, $2::uuid[])', [d.ent, [d.origine]]))).rows).toEqual([{ justifie: false }]);
    // Un document ne s'efface pas : la base le refuse même au cabinet.
    await expect(enTantQue(pool, d.associe.utilisateur, (tx) => tx.query('delete from cabinet.document where id = $1', [id]))).rejects.toThrow();
  });

  // (1.173.0, 0181) Ce que le classeur laissait de côté.
  const piece = async (d: Awaited<ReturnType<typeof unDossier>>, nom: string) => {
    const depot = await appeler('POST', `/entreprises/${d.ent}/messages/fichiers`, d.client.jeton, { cote: 'entreprise', nom, contenu: PNG });
    return String((await appeler('POST', `/entreprises/${d.ent}/messages`, d.client.jeton, { cote: 'entreprise', texte: '', fichier: depot.corps.id })).corps.id);
  };
  const classees = async (d: Awaited<ReturnType<typeof unDossier>>) => (await appeler('GET', `/cabinets/${d.cab}/pieces?classees=1&entreprise=${d.ent}`, d.associe.jeton)).corps.pieces as { id: string; raison: string }[];

  it('une pièce en double nomme sa jumelle ; une pièce se range dans un autre mois ; défaire efface la jumelle', async () => {
    const d = await unDossier();
    const a = await piece(d, 'facture.png'), b = await piece(d, 'facture-encore.png');
    // Sa jumelle : une autre pièce de CE dossier, jamais elle-même.
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${b}/double`, d.associe.jeton, { sorte: 'message', jumelle: b })).statut).toBe(403);
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${b}/double`, d.associe.jeton, { sorte: 'document', jumelle: a })).statut).toBe(403);
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${b}/double`, d.associe.jeton, { sorte: 'message', jumelle: a })).statut).toBe(200);
    expect((await admin.query('select classee_raison, double_de, double_de_sorte from messagerie.message where id = $1', [b])).rows).toEqual([{ classee_raison: 'double', double_de: a, double_de_sorte: 'message' }]);
    expect((await classees(d)).map((x) => [x.id, x.raison])).toEqual([[b, 'double']]);
    // Défaire : plus de jumelle.
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${b}/classee`, d.associe.jeton, { classee: false })).statut).toBe(200);
    expect((await admin.query('select double_de from messagerie.message where id = $1', [b])).rows).toEqual([{ double_de: null }]);
    // Le mois choisi, puis retour au mois de l'arrivée ; ni le client ni l'autre cabinet ne rangent.
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${a}/mois`, d.associe.jeton, { mois: '2026-08' })).statut).toBe(200);
    expect((await admin.query('select mois_classeur from messagerie.message where id = $1', [a])).rows).toEqual([{ mois_classeur: '2026-08' }]);
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${a}/mois`, d.associe.jeton, { mois: '2026-13' })).statut).toBe(400);
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${a}/mois`, d.client.jeton, { mois: '2026-07' })).statut).toBe(403);
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${a}/mois`, d.associe.jeton, { mois: null })).statut).toBe(200);
    expect((await admin.query('select mois_classeur from messagerie.message where id = $1', [a])).rows).toEqual([{ mois_classeur: null }]);
    // Un document déposé : en double d'une pièce reçue, puis dans un autre mois.
    const doc = String((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents`, d.associe.jeton, { rubrique: 'piece', periode: '2026-09', titre: 'Facture STEG', nom: 'steg.pdf', contenu: PDF })).corps.id);
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents/${doc}/mois`, d.associe.jeton, { mois: '2026-08' })).statut).toBe(200);
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents/${doc}/double`, d.associe.jeton, { sorte: 'document', jumelle: doc })).statut).toBe(400);
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents/${doc}/double`, d.associe.jeton, { sorte: 'message', jumelle: a })).statut).toBe(200);
    expect((await admin.query('select periode, classee_raison, double_de from cabinet.document where id = $1', [doc])).rows).toEqual([{ periode: '2026-08', classee_raison: 'double', double_de: a }]);
  });

  it('la lecture d\'une pièce par l\'IA : avec l\'accord du client et la confirmation pour ce fichier ; gardée pour le cabinet seul', async () => {
    const d = await unDossier();
    const a = await piece(d, 'facture-electricite.png');
    versIA.length = 0; tenues.length = 0;
    const lectures = async (jeton = d.associe.jeton, cab = d.cab) => appeler('GET', `/cabinets/${cab}/classeur/${d.ent}/lectures`, jeton);
    expect((await lectures()).corps).toEqual({ ia: true, coupee: false, lectures: [] });
    // Sans la confirmation pour ce fichier : rien ne part.
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/lectures`, d.associe.jeton, { message: a, ia: false })).statut).toBe(409);
    expect(versIA.length).toBe(0);
    const lu = await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/lectures`, d.associe.jeton, { message: a, ia: true });
    expect(lu.statut, JSON.stringify(lu.corps)).toBe(200);
    // (1.390.387) Son détail se garde aussi (tests/cabinet/lecture-detail-1390-387) : la TVA et le timbre que la pièce écrit, et
    // ce que la lecture n'a pas su lire sûrement.
    const detail = expect.objectContaining({ ht: '1000.000', timbre: '1.000', totalTva: '190.000', juste: true, doutes: [{ champ: 'numero', valeurs: ['0298 4471', '0298 4477'], raison: 'pli' }] });
    expect(lu.corps).toEqual({ fournisseur: 'STEG', numero: '0298 4471', date: '2026-09-30', total: '1191.000', devise: 'TND', source: 'ia', detail });
    // Le fichier lui-même est parti, rien d'autre : ce que reçoit l'IA, ce sont ses octets. Et pendant qu'elle lit (jusqu'à cinq minutes), la base n'attend pas.
    expect(versIA.map((x) => x.toString('base64'))).toEqual([PNG]);
    expect(tenues).toEqual([0]);
    expect((await lectures()).corps.lectures).toEqual([expect.objectContaining({ message: a, fournisseur: 'STEG', total: '1191.000', source: 'ia', detail })]);
    // L'autre cabinet ne lit ni ne lance rien.
    expect((await lectures(d.autre.jeton, d.cab2)).statut).toBe(404);
    expect((await appeler('POST', `/cabinets/${d.cab2}/classeur/${d.ent}/lectures`, d.autre.jeton, { message: a, ia: true })).statut).toBe(404);
    // Le client coupe la lecture de ses photos : le cabinet ne la lance plus.
    expect((await d.envoyer('_racine', 'company', { lectureIA: false })).statut).toBe(200);
    expect((await lectures()).corps).toEqual(expect.objectContaining({ ia: false, coupee: true }));
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/lectures`, d.associe.jeton, { message: a, ia: true })).statut).toBe(409);
    expect(versIA.length).toBe(1);
  });

  it('le mandat arrêté pendant que l\'IA lit : la lecture ne se garde pas, et rien de la pièce ne revient', async () => {
    const d = await unDossier();
    const a = await piece(d, 'facture-electricite.png');
    pendantLaLecture = async () => { expect((await appeler('POST', `/cabinets/${d.cab}/mandats/${d.mandat}/arreter`, d.associe.jeton)).statut).toBe(200); };
    try {
      const r = await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/lectures`, d.associe.jeton, { message: a, ia: true });
      expect([r.statut, Object.keys(r.corps)]).toEqual([404, ['motif']]);
    } finally { pendantLaLecture = null; }
    expect((await admin.query('select count(*)::int n from cabinet.lecture where entreprise = $1', [d.ent])).rows).toEqual([{ n: 0 }]);
  });

  it('(1.390.446) la devise d\'une pièce lue se garde telle qu\'elle est : en livres, en yuans, ou sans nom ; jamais vide, donc jamais en dinars', async () => {
    const d = await unDossier();
    const lire = async (nom: string, devise: ReponseIA['devise']) => {
      reponse = { ...LU, fournisseur: 'Kaner', devise, totalTVA: null, timbre: null, totalHT: '9000.00', totalTTC: '9000.00', netAPayer: '9000.00' };
      const r = await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/lectures`, d.associe.jeton, { message: await piece(d, nom), ia: true });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
      return [Number(r.corps.total), r.corps.devise, (r.corps.detail as { taux: string }).taux];
    };
    try {
      expect([await lire('londres.png', 'GBP'), await lire('ningbo.png', 'CNY'), await lire('osaka.png', 'autre')]).toEqual([[9000, 'GBP', 'nulle'], [9000, 'CNY', 'nulle'], [9000, 'XXX', 'nulle']]);
      // Une pièce qui n'écrit pas sa monnaie n'en reçoit pas une : elle se lit comme avant.
      expect((await lire('sans-monnaie.png', null))[1]).toBeNull();
    } finally { reponse = LU; }
    const gardees = (await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/lectures`, d.associe.jeton)).corps.lectures as { devise: string | null }[];
    expect(gardees.map((x) => x.devise).sort()).toEqual(['CNY', 'GBP', 'XXX', null]);
  });

  it('l\'export gardé sept jours : un lien pour le cabinet ; passé sept jours, il ne s\'ouvre plus', async () => {
    const d = await unDossier();
    const zip = Buffer.from('PK\u0003\u0004 un export').toString('base64');
    const e = await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/exports`, d.associe.jeton, { nom: 'classeur-2026.zip', quoi: 'L\'exercice 2026', contenu: zip });
    expect(e.statut, JSON.stringify(e.corps)).toBe(201);
    const id = String(e.corps.id);
    expect(Date.parse(String(e.corps.expireLe)) - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
    expect(((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/exports`, d.associe.jeton)).corps.exports as { id: string }[]).map((x) => x.id)).toEqual([id]);
    expect((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/exports/${id}`, d.associe.jeton)).corps.contenu).toBe(zip);
    expect((await appeler('GET', `/cabinets/${d.cab2}/classeur/${d.ent}/exports/${id}`, d.autre.jeton)).statut).toBe(404);
    // Noté dans l'historique du dossier : qui, et ce que l'export contient.
    expect((await admin.query(`select utilisateur, apres->>'nom' nom from socle.audit where geste = 'cabinet.export' and objet_id = $1`, [id])).rows).toEqual([{ utilisateur: d.associe.utilisateur, nom: 'classeur-2026.zip' }]);
    // Passé sept jours : 410, il sort de la liste, et le prochain export l'efface.
    await admin.query(`update cabinet.export set expire_le = now() - interval '1 minute' where id = $1`, [id]);
    expect((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/exports/${id}`, d.associe.jeton)).statut).toBe(410);
    expect((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/exports`, d.associe.jeton)).corps.exports).toEqual([]);
    await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/exports`, d.associe.jeton, { nom: 'b.zip', quoi: 'septembre', contenu: zip });
    expect((await admin.query('select count(*)::int n from cabinet.export where id = $1', [id])).rows).toEqual([{ n: 0 }]);
  });

  it('une demande envoyée par e-mail à l\'adresse de la fiche : le texte de la demande et le lien, rien d\'autre', async () => {
    const d = await unDossier();
    const dem = String((await appeler('POST', `/entreprises/${d.ent}/messages`, d.associe.jeton, { cote: 'cabinet', texte: 'Bonjour Sarra, il me manque la facture STEG de septembre.', demande: 'la facture STEG' })).corps.id);
    const courriel = () => appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/demandes/${dem}/courriel`, d.associe.jeton);
    envoyes.length = 0;
    // Sans adresse, ni sur la fiche ni chez le client : refusé, et rien ne part.
    expect((await courriel()).statut).toBe(409);
    // L'adresse que le client a donnée sur sa société sert quand la fiche n'en dit rien. Le relais refuse : rien ne dit qu'elle est partie, et un second essai passe.
    expect((await d.envoyer('_racine', 'company', { email: 'contact@elamal.tn' })).statut).toBe(200);
    tenues.length = 0; relais.refuse = true;
    const partieLe = async () => (await admin.query('select courriel_le from messagerie.message where id = $1', [dem])).rows[0]?.courriel_le as Date | null;
    try { expect([(await courriel()).statut, await partieLe()]).toEqual([500, null]); } finally { relais.refuse = false; }
    expect((await courriel()).statut).toBe(200);
    expect(await partieLe()).toBeInstanceOf(Date);
    expect(envoyes.map((x) => x.a)).toEqual(['contact@elamal.tn']);
    expect(tenues, 'la base n\'attend pas le relais').toEqual([0, 0]);
    // (Vérification du Cabinet) Un second clic le même jour ne renvoie pas le même e-mail : refusé en le disant.
    const encore = await courriel();
    expect([encore.statut, encore.corps.motif]).toEqual([403, 'Cette demande est déjà partie par e-mail aujourd\'hui : le client l\'a reçue.']);
    expect(envoyes.length).toBe(1);
    await admin.query(`update messagerie.message set courriel_le = now() - interval '25 hours' where id = $1`, [dem]);
    envoyes.length = 0;
    expect((await appeler('PUT', `/cabinets/${d.cab}/fiches/${d.ent}`, d.associe.jeton, { contenu: { email: 'sarra@boulangerie.tn' }, revision: null })).statut).toBeLessThan(300);
    expect((await courriel()).statut).toBe(200);
    expect(envoyes.length).toBe(1);
    const c = envoyes[0] as Courriel;
    expect(c.a).toBe('sarra@boulangerie.tn');
    expect(c.objet).toBe('Jlassi Conseil te demande une pièce');
    expect(c.texte).toContain('« Bonjour Sarra, il me manque la facture STEG de septembre. »');
    expect(c.texte).toContain('https://app.exemple.tn/');
    // L'autre cabinet n'envoie rien au nom de celui-ci.
    expect((await appeler('POST', `/cabinets/${d.cab2}/classeur/${d.ent}/demandes/${dem}/courriel`, d.autre.jeton)).statut).toBe(404);
    expect(envoyes.length).toBe(1);
  });

  it('la présence sur une pièce du classeur, entre personnes du même cabinet', async () => {
    const d = await unDossier();
    const anis = await personne('anis');
    const m = String((await admin.query('insert into socle.membre (utilisateur, organisation, roles) values ($1, $2, $3) returning id', [anis.utilisateur, d.cab, ['revision']])).rows[0].id);
    expect((await appeler('PUT', `/cabinets/${d.cab}/mandats/${d.mandat}/affectations/${m}`, d.associe.jeton, { role: 'revision' })).statut).toBe(200);
    const voir = (jeton: string, cab = d.cab) => appeler('GET', `/cabinets/${cab}/classeur/${d.ent}/presence?piece=cab-p-1`, jeton);
    expect((await voir(d.associe.jeton)).corps.autres).toEqual([]);
    const vu = await voir(anis.jeton);
    expect(vu.statut, JSON.stringify(vu.corps)).toBe(200);
    expect((vu.corps.autres as { nom: string }[]).map((x) => x.nom)).toEqual(['associe']);
    expect((await voir(d.autre.jeton, d.cab2)).statut).toBe(404);
  });

  // 16 § 10.1, point 12 (03/11/2026, 0187) : la règle du classeur ne regardait ni le rôle ni le mandat ; un bulletin de paie
  // déposé par « Les envoyer » se lisait par tout membre du cabinet qui voit le dossier, et par la comptabilité interne du
  // client. Il suit désormais la règle des bulletins eux-mêmes (paie.mes_entreprises).
  it('un bulletin de paie au classeur : lu par le rôle Paie et l\'associé sous un mandat Paie, jamais par la saisie ni sans le mandat', async () => {
    const d = await unDossier();
    expect((await appeler('PUT', `/entreprises/${d.ent}/mandat/perimetre`, d.client.jeton, { perimetre: ['comptabilite', 'declarations', 'saisie_achats', 'paie'] })).statut).toBe(200);
    const collegue = async (prefixe: string, role: string) => {
      const p = await personne(prefixe);
      const m = String((await admin.query('insert into socle.membre (utilisateur, organisation, roles) values ($1, $2, $3) returning id', [p.utilisateur, d.cab, [role === 'paie' ? 'revision' : role]])).rows[0].id);
      expect((await appeler('PUT', `/cabinets/${d.cab}/mandats/${d.mandat}/affectations/${m}`, d.associe.jeton, { role })).statut).toBe(200);
      return p;
    };
    const rim = await collegue('rim', 'paie'), anis = await collegue('anis', 'saisie');
    const deposer = (jeton: string, x: Record<string, unknown>) => appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents`, jeton, { rubrique: 'piece', periode: '2026-10', contenu: PDF, ...x });
    const r = await deposer(rim.jeton, { titre: 'Bulletin de paie · Sami Trabelsi · octobre 2026', provenance: 'la Paie du cabinet', detail: 'bulletin validé', nom: 'Bulletin_Sami-Trabelsi_2026-10.pdf', paie: true });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    const b = String(r.corps.id);
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents/${b}/classement`, rim.jeton, { classee: true, raison: 'rien' })).statut).toBe(200);
    // Une pièce du même mois, au titre voisin, sans la marque : c'est la marque qui réserve, pas le titre.
    const soins = String((await deposer(anis.jeton, { titre: 'Bulletin de soins CNAM · octobre 2026', nom: 'soins.pdf' })).corps.id);
    const liste = async (jeton: string) => ((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/documents`, jeton)).corps.documents as { id: string; paie: boolean }[]).map((x) => x.id).sort();
    expect(await liste(rim.jeton)).toEqual([b, soins].sort());
    expect(await liste(d.associe.jeton)).toEqual([b, soins].sort());
    expect(await liste(anis.jeton)).toEqual([soins]);
    expect(((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/documents`, rim.jeton)).corps.documents as { id: string; paie: boolean }[]).find((x) => x.id === b)?.paie).toBe(true);
    const pdf = (jeton: string) => appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/documents/${b}`, jeton);
    expect((await pdf(rim.jeton)).statut).toBe(200);
    expect((await pdf(d.associe.jeton)).statut).toBe(200);
    expect((await pdf(anis.jeton)).statut).toBe(404);
    // (Vérification du Cabinet) Un export du classeur fait par qui lit les bulletins suit leur règle : la saisie ne le liste
    // ni ne l'ouvre ; celui que fait la saisie (qui ne voit aucun bulletin) reste à tout le cabinet.
    const unZip = Buffer.from('PK\u0003\u0004export').toString('base64');
    const exp = String((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/exports`, rim.jeton, { nom: 'paie.zip', quoi: 'octobre', contenu: unZip })).corps.id);
    const expSaisie = String((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/exports`, anis.jeton, { nom: 'pieces.zip', quoi: 'octobre', contenu: unZip })).corps.id);
    const exportsDe = async (jeton: string) => ((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/exports`, jeton)).corps.exports as { id: string }[]).map((x) => x.id).sort();
    expect(await exportsDe(d.associe.jeton)).toEqual([exp, expSaisie].sort());
    expect(await exportsDe(anis.jeton)).toEqual([expSaisie]);
    expect((await appeler('GET', `/cabinets/${d.cab}/classeur/${d.ent}/exports/${exp}`, anis.jeton)).statut).toBe(404);
    // Pièces reçues › classées, sur tout le portefeuille (le classeur d'UN dossier lit ses documents à part) : le bulletin
    // n'y est pas pour la saisie.
    const classeesDe = async (jeton: string) => ((await appeler('GET', `/cabinets/${d.cab}/pieces?classees=1`, jeton)).corps.pieces as { id: string }[] | undefined ?? []).map((x) => x.id);
    expect(await classeesDe(rim.jeton)).toContain(b);
    expect(await classeesDe(anis.jeton)).not.toContain(b);
    // La saisie ne fait rien du bulletin : ni l'envoyer à l'IA, ni le changer de mois, ni le remplacer, ni en déposer un.
    versIA.length = 0;
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/lectures`, anis.jeton, { document: b, ia: true })).statut).toBe(404);
    expect(versIA.length).toBe(0);
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents/${b}/mois`, anis.jeton, { mois: '2026-09' })).statut).toBe(404);
    expect((await deposer(anis.jeton, { titre: 'Autre', nom: 'autre.pdf', remplace: b })).statut).toBe(409);
    // Le refus n'a rien écrit : pas de « remplaçant » rangé derrière le 409.
    expect(Number((await admin.query('select count(*) n from cabinet.document where entreprise = $1 and titre = $2', [d.ent, 'Autre'])).rows[0].n)).toBe(0);
    const refus = await deposer(anis.jeton, { titre: 'Bulletin de paie · Faux', nom: 'faux.pdf', paie: true });
    expect([refus.statut, refus.corps.motif]).toEqual([403, 'Un bulletin de paie se range par qui fait la paie de ce dossier au cabinet (le rôle Paie ou la supervision), sous un mandat qui comprend la paie.']);
    const enBase = (await admin.query('select periode, remplace_par from cabinet.document where id = $1', [b])).rows[0];
    expect([enBase.periode, enBase.remplace_par]).toEqual(['2026-10', null]);
    expect(Number((await admin.query('select count(*) n from cabinet.document where entreprise = $1 and paie', [d.ent])).rows[0].n)).toBe(1);
    // Chez le client : le propriétaire lit le bulletin que son cabinet a rangé ; sa comptabilité interne, non.
    const ci = await personne('ci');
    const inv = String((await appeler('POST', `/entreprises/${d.ent}/invitations`, d.client.jeton, { email: ci.email, roles: ['comptabilite_interne'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', ci.jeton, { jeton: inv })).statut).toBe(200);
    const range = async (jeton: string) => ((await appeler('GET', `/entreprises/${d.ent}/cabinet/range`, jeton)).corps.pieces as { id: string }[] | undefined ?? []).map((x) => x.id);
    expect(await range(d.client.jeton)).toContain(b);
    expect(await range(ci.jeton)).toEqual(expect.arrayContaining([soins]));
    expect(await range(ci.jeton)).not.toContain(b);
    expect((await appeler('GET', `/entreprises/${d.ent}/cabinet/range/${b}`, d.client.jeton)).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${d.ent}/cabinet/range/${b}`, ci.jeton)).statut).toBe(404);
    // Le client retire la paie du mandat : plus personne au cabinet ne lit le bulletin.
    expect((await appeler('PUT', `/entreprises/${d.ent}/mandat/perimetre`, d.client.jeton, { perimetre: ['comptabilite', 'declarations', 'saisie_achats'] })).statut).toBe(200);
    expect(await liste(d.associe.jeton)).toEqual([soins]);
    expect(await liste(rim.jeton)).toEqual([soins]);
    expect((await pdf(d.associe.jeton)).statut).toBe(404);
  });

  it('le client lit ce que son cabinet a rangé : les documents déposés, la pièce jointe à son achat ; le cabinet ne passe pas par là', async () => {
    const d = await unDossier();
    const a = await piece(d, 'facture-electricite.png');
    expect((await appeler('POST', `/entreprises/${d.ent}/messages/${a}/jointe`, d.associe.jeton, { ecriture: d.ecriture })).statut).toBe(200);
    const doc = String((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents`, d.associe.jeton, { rubrique: 'permanent', categorie: 'juridique', titre: 'Statuts', nom: 'statuts.pdf', contenu: PDF })).corps.id);
    const range = async (jeton = d.client.jeton) => appeler('GET', `/entreprises/${d.ent}/cabinet/range`, jeton);
    const l = (await range()).corps.pieces as { sorte: string; id: string; titre: string; achat: string | null; cabinet: string }[];
    expect(l.map((x) => [x.sorte, x.titre, x.achat, x.cabinet]).sort()).toEqual([['document', 'Statuts', null, 'Jlassi Conseil'], ['message', 'facture-electricite.png', 'a1', 'Jlassi Conseil']]);
    expect((await appeler('GET', `/entreprises/${d.ent}/cabinet/range/${doc}`, d.client.jeton)).corps.contenu).toBe(PDF);
    // Le cabinet a ses propres routes ; ici, il ne lit rien (ce n'est pas son côté), et une autre personne non plus.
    expect(((await range(d.associe.jeton)).corps.pieces as unknown[] | undefined) ?? []).toEqual([]);
    expect((await range(d.autre.jeton)).statut).toBeGreaterThanOrEqual(403);
  });

  // (1.390.240, essai B point 75) Les accusés CNSS rangés, pour tout le portefeuille : le dossier et le dernier mois du
  // trimestre, lus par les Échéances ; une autre pièce du mois n'en est pas un ; un autre cabinet ne les lit pas.
  it('les accusés CNSS rangés du portefeuille : un par dossier et trimestre ; rien d\'autre ; pas pour un autre cabinet', async () => {
    const d = await unDossier();
    const deposer = (corps: Record<string, unknown>) => appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents`, d.associe.jeton, { nom: 'accuse.pdf', contenu: PDF, ...corps });
    const lire = async (jeton = d.associe.jeton, cab = d.cab) => appeler('GET', `/cabinets/${cab}/accuses-cnss`, jeton);
    expect((await lire()).corps.accuses).toEqual([]);
    expect((await deposer({ rubrique: 'accuse', periode: '2026-06', titre: 'L\'accusé CNSS du 2e trimestre 2026' })).statut).toBe(201);
    expect((await deposer({ rubrique: 'accuse', periode: '2026-07', titre: 'L\'accusé de la déclaration de juillet' })).statut).toBe(201);
    expect((await deposer({ rubrique: 'piece', periode: '2026-09', titre: 'L\'accusé CNSS du 3e trimestre 2026' })).statut).toBe(201);
    expect((await lire()).corps.accuses).toEqual([{ dossier: d.ent, periode: '2026-06', par: 'accuse', le: null }]);
    // Une personne d'un autre cabinet qui vise celui-ci : rien (la liste vide, comme le portefeuille qu'elle n'a pas).
    const etranger = await lire(d.autre.jeton, d.cab);
    expect(etranger.statut >= 403 || JSON.stringify(etranger.corps.accuses) === '[]').toBe(true);
    expect((await lire(d.autre.jeton, d.cab2)).corps.accuses).toEqual([]);
  });

  it('(1.390.319) et les trimestres que la gérante a notés déposés elle-même : seulement la CNSS, jamais pour un autre cabinet', async () => {
    const d = await unDossier();
    const lire = async (jeton = d.associe.jeton, cab = d.cab) => appeler('GET', `/cabinets/${cab}/accuses-cnss`, jeton);
    // Essai A du 12/01/2029 : Amira déclare et paie la CNSS du 4e trimestre le 05/01 ; les Échéances du cabinet disaient « à faire ».
    expect((await d.envoyer('socialFilings', 'cnss-2028-T4', { id: 'cnss-2028-T4', filedAt: '2029-01-05', label: 'CNSS du 4e trimestre' })).statut).toBe(200);
    expect((await d.envoyer('socialFilings', 'employeur-2028', { id: 'employeur-2028', filedAt: '2029-01-20', label: 'Déclaration d\'employeur' })).statut).toBe(200);
    // (1.390.425, constat 150) Par qui, et son jour : l'écran attribuait au cabinet ce que la cliente avait noté.
    expect((await lire()).corps.accuses).toEqual([{ dossier: d.ent, periode: '2028-12', par: 'client', le: '2029-01-05' }]);
    expect((await lire(d.autre.jeton, d.cab2)).corps.accuses).toEqual([]);
    // Un jour illisible ne s'invente pas ; l'accusé, rangé ensuite au classeur, passe devant ce que la cliente a noté, et garde son jour.
    expect((await d.envoyer('socialFilings', 'cnss-2028-T3', { id: 'cnss-2028-T3', filedAt: 'hier', label: 'CNSS du 3e trimestre' })).statut).toBe(200);
    expect((await lire()).corps.accuses).toEqual([{ dossier: d.ent, periode: '2028-09', par: 'client', le: null }, { dossier: d.ent, periode: '2028-12', par: 'client', le: '2029-01-05' }]);
    expect((await appeler('POST', `/cabinets/${d.cab}/classeur/${d.ent}/documents`, d.associe.jeton, { nom: 'accuse.pdf', contenu: PDF, rubrique: 'accuse', periode: '2028-12', titre: 'L\'accusé CNSS du 4e trimestre 2028' })).statut).toBe(201);
    expect((await lire()).corps.accuses).toEqual([{ dossier: d.ent, periode: '2028-09', par: 'client', le: null }, { dossier: d.ent, periode: '2028-12', par: 'accuse', le: '2029-01-05' }]);
    // Le cabinet ne lit que cela du dossier : ni ses pièces, ni ses réglages.
    const vus = await enTantQue(pool, d.associe.utilisateur, (tx) => tx.query(`select collection from socle.dossier_v10 where entreprise = $1 and collection in ('socialFilings', 'purchases') order by 1`, [d.ent]));
    expect(vus.rows.map((r) => r.collection)).toEqual(['socialFilings', 'socialFilings', 'socialFilings']);
  });
});
