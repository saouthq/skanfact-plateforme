// L'espace client (brique 77 ; docs/espace-client.md ; 14 § 2.1), par l'API. Ce que le serveur garantit :
//   - un lien se donne pour un client du dossier, et pour une pièce ÉMISE de ce client seulement ;
//   - le lien d'une pièce montre elle seule ; le lien du compte, les factures et avoirs émis de CE client
//     — jamais un brouillon, jamais le client d'à côté — avec ce que chaque facture doit encore (ses
//     avoirs et ses paiements retranchés, le même chiffre que la liste des ventes) ;
//   - ne part que ce qu'une pièce imprime (des listes fermées) : ni le prix de revient d'une ligne, ni
//     les paiements, les e-mails, les relances, l'affaire, ni ce que la fiche société ou la fiche client
//     gardent pour elles ; et une pièce ainsi réduite s'imprime EXACTEMENT comme la pièce entière ;
//   - un ticket de caisse n'est pas de l'espace client ;
//   - chaque ouverture se compte (« vue le … ») ; un lien retiré ne s'ouvre plus ;
//   - le lien qu'un envoi porte dit par où il part, et « se règle en ligne » selon la règle de l'espace ;
//   - un devis de CE client se partage envoyé (en brouillon, seulement par un envoi), et l'espace le montre à part
//     des factures, jamais en brouillon : il ne compte pas dans ce que le client doit.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { declarerGestesCaisse } from '../../serveur/caisse/gestes.ts';
import { routesCaisse } from '../../serveur/caisse/routes.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { CHAMPS_CLIENT, CHAMPS_LIGNE, CHAMPS_PIECE, CHAMPS_SOCIETE, nettoyerClient, nettoyerPiece, nettoyerSociete } from '../../serveur/ventes/espace.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST' | 'DELETE', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Objet = { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number };
let n = 0;
// Une personne, son entreprise d'essai (trois clients d'exemple) et le code du téléphone en place.
async function essai() {
  const email = `espace-${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `Espace ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  const ent = String((await appeler('POST', '/entreprises-essai', jeton)).corps.id);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  const lire = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
  const envoyer = (changements: unknown[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
  return { jeton, ent, lire, envoyer };
}
// Une facture v10 en brouillon, avec ce que l'entreprise garde pour elle (le prix de revient et
// l'article d'une ligne, l'affaire, une pièce jointe, une relance, un e-mail envoyé, l'abonnement).
const brouillon = (id: string, clientId: string) => ({
  id, type: 'facture', number: '', date: '2026-10-01', dueDate: '2026-10-31', clientId, subject: 'Mobilier', reference: 'BC-4471', status: 'brouillon',
  lines: [{ label: 'Table en chêne massif', description: '', qty: 2, unit: '', unitPrice: { '~n': '450.5' }, unitCost: 300, itemId: 'art-7', vatRate: 19 }],
  discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 1,
  projectId: 'affaire-secrete', attachments: [{ id: 'pj1', nom: 'bon-de-commande.pdf' }], reminders: [{ date: '2026-10-20', note: 'relancer fermement' }],
  emails: [{ a: 'achats@menuiserie.tn', le: '2026-10-01' }], recurringId: 'abonnement-3', createdAt: 1790000000000,
});
const avoir = (id: string, clientId: string, creditOf: string) => ({
  id, type: 'avoir', number: '', date: '2026-10-10', clientId, creditOf, creditReason: 'Une table rendue', status: 'brouillon',
  lines: [{ label: 'Table en chêne massif', description: '', qty: 1, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 }],
  discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [],
});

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

describe('l\'espace client', () => {
  it('le lien d\'une pièce et celui du compte : ses pièces émises seulement, ce qu\'il en doit, rien de ce qui reste dans l\'entreprise ; retiré, il ne s\'ouvre plus', async () => {
    const e = await essai();
    const objets = await e.lire();
    const clients = objets.filter((o) => o.collection === 'clients');
    const menuiserie = clients.find((c) => String(c.contenu.name).startsWith('Menuiserie'));
    const atelier = clients.find((c) => String(c.contenu.name).startsWith('Atelier'));
    if (!menuiserie || !atelier) throw new Error('clients d\'exemple absents');
    // La fiche société et la fiche client gardent chacune un secret.
    const societe = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    await e.envoyer([
      { collection: '_racine', cle: 'company', rang: null, revision: societe?.revision ?? null, contenu: { ...societe?.contenu, accountantEmail: 'comptable@cabinet.tn', revenueTarget: 500000, rib: '08 000 0001234567890 12' } },
      { collection: 'clients', cle: menuiserie.cle, rang: menuiserie.rang, revision: menuiserie.revision, contenu: { ...menuiserie.contenu, notes: 'paie toujours en retard', creditLimit: 2000 } },
    ]);
    const emettre = async (doc: Record<string, unknown>, route: string, netAPayer: string, rang: number) => {
      const client = (await e.lire()).find((o) => o.collection === 'clients' && o.cle === doc.clientId);
      await e.envoyer([{ collection: 'documents', cle: String(doc.id), rang, revision: null, contenu: doc }]);
      const r = await appeler('POST', `/entreprises/${e.ent}/dossier-v10/${route}`, e.jeton, { document: doc, client: client?.contenu, revision: 1, rang, netAPayer });
      if (r.statut !== 200) throw new Error(`émission refusée : ${JSON.stringify(r.corps)}`);
      return r.corps as { contenu: Record<string, unknown>; revision: number };
    };
    // f1 pour la Menuiserie (1 073,190), un avoir d'une table (536,095), un paiement de 200 ; f2 pour
    // l'Atelier ; f3, un brouillon de la Menuiserie ; f4, un ticket de caisse de la Menuiserie.
    const f1 = await emettre(brouillon('f1', menuiserie.cle), 'emettre', '1073.190', 0);
    await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: f1.revision, contenu: { ...f1.contenu, payments: [{ id: 'p1', date: '2026-10-05', amount: 200, method: 'virement', reference: 'VIR-77', accountId: 'banque-zitouna', note: 'client pénible' }] } }]);
    await emettre(avoir('a1', menuiserie.cle, 'f1'), 'emettre-avoir', '536.095', 1);
    await emettre(brouillon('f2', atelier.cle), 'emettre', '1073.190', 2);
    await e.envoyer([{ collection: 'documents', cle: 'f3', rang: 3, revision: null, contenu: brouillon('f3', menuiserie.cle) }]);
    // f4 s'encaisse à la caisse, ouverte sur l'appareil de Nadia (briques 115-116), payé en entier.
    expect((await appeler('POST', `/entreprises/${e.ent}/caisse/ouvrir`, e.jeton, { fond: '0' })).statut).toBe(200);
    // (1.390.396) Sans le timbre d'une facture : un ticket a son tarif, éteint tant que l'entreprise ne l'allume pas (et la
    // pièce le dit, comme la page : un autre essai pose ce tarif dans la même base, et le net changeait selon l'ordre des essais).
    const paye = [{ id: 'p4', date: '2026-10-01', amount: { '~n': '1072.19' }, method: 'especes', accountId: '', reference: '', note: 'Encaissé en caisse' }];
    expect((await appeler('POST', `/entreprises/${e.ent}/dossier-v10/ticket`, e.jeton,
      { document: { ...brouillon('f4', menuiserie.cle), applyStamp: false, stampFee: 0, ticket: true, status: 'envoyée', payments: paye }, rang: 4, netAPayer: '1072.190' })).statut).toBe(200);
    // Le brouillon f3, s'il était aussi une pièce du serveur (pas encore émise) : il reste un brouillon.
    const tiers = String((await admin.query('select id from socle.tiers where entreprise = $1 and ref_v10 = $2', [e.ent, menuiserie.cle])).rows[0].id);
    const aEmettre = await appeler('POST', `/entreprises/${e.ent}/ventes`, e.jeton, { type: 'facture', tiers, datePiece: '2026-10-02',
      lignes: [{ designation: 'Chaise', quantite: '1', prixUnitaire: '80', tauxTva: '19' }] });
    expect((await admin.query('update ventes.piece set ref_v10 = $2 where id = $1 and statut = \'brouillon\'', [aEmettre.corps.id, 'f3'])).rowCount).toBe(1);

    // Donner un lien : pour un client du dossier, et une pièce émise de CE client.
    const donner = (corps: unknown) => appeler('POST', `/entreprises/${e.ent}/espace/liens`, e.jeton, corps);
    expect((await donner({ client: 'inconnu' })).statut).toBe(404);
    expect(await donner({ client: menuiserie.cle, piece: 'f3' })).toMatchObject({ statut: 409, corps: { motif: 'Seuls une facture ou un avoir émis, et un devis envoyé, se partagent avec le client : émets ou envoie la pièce d\'abord.' } });
    expect((await donner({ client: menuiserie.cle, piece: 'f2' })).statut).toBe(409);
    expect((await donner({ client: menuiserie.cle, piece: 'f4' })).statut).toBe(409);
    const dePiece = await donner({ client: menuiserie.cle, piece: 'f1' });
    expect(dePiece).toMatchObject({ statut: 201, corps: { adresse: `/espace/#${String(dePiece.corps.jeton)}` } });
    const duCompte = await donner({ client: menuiserie.cle });
    // La base ne garde que l'empreinte du jeton.
    const gardes = (await admin.query('select jeton_empreinte from ventes.lien where entreprise = $1', [e.ent])).rows.map((r) => r.jeton_empreinte as string);
    expect(gardes).not.toContain(dePiece.corps.jeton);

    const ouvrir = (jeton: unknown) => appeler('POST', '/espace', undefined, { jeton });
    type Vue = {
      lien: string; entreprise: Record<string, unknown>; client: Record<string, unknown>; totaux: { devise: string; du: string; credit: string }[];
      pieces: { type: string; numero: string; net: string; paye: string | null; credite: string | null; reste: string | null; statut: string | null; document: Record<string, unknown> }[];
    };
    // Le lien d'une pièce : elle seule, ce qu'elle doit encore (1 073,190 − 536,095 − 200 = 337,095).
    const piece = (await ouvrir(dePiece.corps.jeton)).corps as Vue;
    expect(piece.lien).toBe('piece');
    expect(piece.pieces.map((p) => [p.type, p.numero, p.net, p.paye, p.credite, p.reste, p.statut])).toEqual([['facture', 'FAC-2026-001', '1073.190', '200.000', '536.095', '337.095', 'partielle']]);
    // Le lien du compte : ses factures et avoirs émis, jamais le brouillon, le ticket de caisse ni la
    // facture de l'Atelier ; ce qu'il doit en tout.
    const compte = (await ouvrir(duCompte.corps.jeton)).corps as Vue;
    expect(compte.lien).toBe('compte');
    expect(compte.pieces.map((p) => [p.type, p.numero, p.reste])).toEqual([['avoir', 'AVO-2026-001', null], ['facture', 'FAC-2026-001', '337.095']]);
    expect(compte.totaux).toEqual([{ devise: 'TND', du: '337.095', credit: '0.000' }]);
    // Le même chiffre que la liste des ventes de l'entreprise.
    const ventes = (await appeler('GET', `/entreprises/${e.ent}/ventes`, e.jeton)).corps.lignes as { numero: string; reste: string }[];
    expect(ventes.find((v) => v.numero === 'FAC-2026-001')?.reste).toBe('337.095');

    // Ne part que ce que la pièce imprime (le prix de revient, l'article, les paiements, l'affaire, les
    // pièces jointes, les relances, les e-mails et l'abonnement restent dans l'entreprise).
    const f = compte.pieces.find((p) => p.type === 'facture')?.document ?? {};
    expect(Object.keys(f).sort()).toEqual(['applyStamp', 'contrat', 'currency', 'date', 'discountRate', 'dueDate', 'exchangeRate', 'identite', 'lines', 'number', 'reference', 'stampFee', 'status', 'subject', 'type', 'withholdingRate']);
    // (1.390.392) L'identité du jour de l'émission : rien que ce que les deux fiches montrent déjà ici.
    const identite = f.identite as { societe: Record<string, unknown>; client: Record<string, unknown> };
    expect(identite).toMatchObject({ entiere: true, societe: { name: compte.entreprise.name, rib: '08 000 0001234567890 12' }, client: { name: menuiserie.contenu.name } });
    expect(Object.keys(identite).sort()).toEqual(['client', 'entiere', 'societe']);
    expect(Object.keys(identite.societe).filter((k) => !(CHAMPS_SOCIETE as readonly string[]).includes(k))).toEqual([]);
    expect(Object.keys(identite.client).filter((k) => ![...CHAMPS_CLIENT, 'adresseFigee'].includes(k))).toEqual([]);
    expect(Object.keys((f.lines as Record<string, unknown>[])[0] ?? {}).sort()).toEqual(['description', 'label', 'qty', 'unit', 'unitPrice', 'vatRate']);
    expect(compte.entreprise).toMatchObject({ rib: '08 000 0001234567890 12' });
    expect(Object.keys(compte.entreprise).filter((k) => !(CHAMPS_SOCIETE as readonly string[]).includes(k))).toEqual([]);
    expect(compte.client).toMatchObject({ name: menuiserie.contenu.name });
    expect(Object.keys(compte.client).filter((k) => !(CHAMPS_CLIENT as readonly string[]).includes(k))).toEqual([]);

    // Chaque ouverture se compte ; un lien retiré ne s'ouvre plus.
    const liens = async () => (await appeler('GET', `/entreprises/${e.ent}/espace/liens?client=${menuiserie.cle}`, e.jeton)).corps.liens as { id: string; piece: string | null; vues: number; vuLe: string | null; retireLe: string | null }[];
    expect((await liens()).map((l) => [l.piece, l.vues, !!l.vuLe])).toEqual([[null, 1, true], ['f1', 1, true]]);
    expect((await appeler('DELETE', `/entreprises/${e.ent}/espace/liens/${String(dePiece.corps.id)}`, e.jeton)).statut).toBe(200);
    expect(await ouvrir(dePiece.corps.jeton)).toEqual({ statut: 404, corps: { motif: 'Ce lien n\'est plus valable : demandez un nouveau lien à l\'entreprise qui vous l\'a envoyé.' } });
    expect((await liens()).find((l) => l.piece === 'f1')?.retireLe).not.toBe(null);
    expect((await ouvrir(duCompte.corps.jeton)).statut).toBe(200);
    // Donner et retirer un lien s'inscrivent dans l'historique de l'entreprise.
    const traces = (await admin.query("select geste, objet_id from socle.audit where entreprise = $1 and geste like 'ventes.lien.%' order by id", [e.ent])).rows;
    expect(traces).toEqual([
      { geste: 'ventes.lien.partager', objet_id: dePiece.corps.id }, { geste: 'ventes.lien.partager', objet_id: duCompte.corps.id },
      { geste: 'ventes.lien.retirer', objet_id: dePiece.corps.id },
    ]);
    // Un jeton inventé : rien.
    expect((await ouvrir('un-jeton-invente-de-toutes-pieces')).statut).toBe(404);
  });

  // Brique 79 : le lien qu'un envoi (e-mail, WhatsApp) porte au client.
  it('le lien qu\'un envoi porte : il dit par où il part, et ne promet le paiement en ligne qu\'à une facture qui se paie en ligne', async () => {
    const e = await essai();
    const menuiserie = (await e.lire()).find((o) => o.collection === 'clients' && String(o.contenu.name).startsWith('Menuiserie'));
    if (!menuiserie) throw new Error('client d\'exemple absent');
    const emettre = async (doc: Record<string, unknown>, route: string, netAPayer: string, rang: number) => {
      await e.envoyer([{ collection: 'documents', cle: String(doc.id), rang, revision: null, contenu: doc }]);
      const r = await appeler('POST', `/entreprises/${e.ent}/dossier-v10/${route}`, e.jeton, { document: doc, client: menuiserie.contenu, revision: 1, rang, netAPayer });
      if (r.statut !== 200) throw new Error(`émission refusée : ${JSON.stringify(r.corps)}`);
      return r.corps as { contenu: Record<string, unknown>; revision: number };
    };
    // f1 (1 073,190), son avoir d'une table (536,095 : il reste 537,095), et f5 en euros.
    await emettre(brouillon('f1', menuiserie.cle), 'emettre', '1073.190', 0);
    await emettre(avoir('a1', menuiserie.cle, 'f1'), 'emettre-avoir', '536.095', 1);
    await emettre({ ...brouillon('f5', menuiserie.cle), currency: 'EUR', exchangeRate: { '~n': '3.35' } }, 'emettre', '1072.49', 2);
    const donner = (corps: unknown) => appeler('POST', `/entreprises/${e.ent}/espace/liens`, e.jeton, corps);
    expect((await donner({ client: menuiserie.cle, piece: 'f1', canal: 'sms' })).statut).toBe(400);
    // Sans paiement en ligne branché, rien ne se règle en ligne.
    expect((await donner({ client: menuiserie.cle, piece: 'f1', canal: 'email' })).corps).toMatchObject({ payable: false });
    // Branché (posé à la main : la clé n'est pas l'objet ici) : la facture qui doit encore, en dinars, se
    // règle en ligne ; ni l'avoir, ni la facture en euros, ni le compte.
    await admin.query(`insert into ventes.prestataire (entreprise, prestataire, portefeuille, cle_scellee, cle_fin, compte_v10, pose_le, pose_par)
      select $1, 'konnect', 'portefeuille-essai', 'v1.a.b.c', 'b3f2', 'konnect', now(), m.utilisateur from socle.membre m where m.entreprise = $1 limit 1`, [e.ent]);
    expect((await donner({ client: menuiserie.cle, piece: 'f1', canal: 'whatsapp' })).corps).toMatchObject({ payable: true });
    expect((await donner({ client: menuiserie.cle, piece: 'a1', canal: 'email' })).corps).toMatchObject({ payable: false });
    expect((await donner({ client: menuiserie.cle, piece: 'f5', canal: 'email' })).corps).toMatchObject({ payable: false });
    expect((await donner({ client: menuiserie.cle })).corps.payable).toBe(false);
    // Réglée (le reste, 537,095) : plus rien à régler en ligne. Le même chiffre que l'espace du client.
    const f1lue = (await e.lire()).find((o) => o.collection === 'documents' && o.cle === 'f1');
    if (!f1lue) throw new Error('facture absente');
    expect((await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: f1lue.revision, contenu: { ...f1lue.contenu, payments: [{ id: 'p1', date: '2026-10-05', amount: { '~n': '537.095' }, method: 'virement' }] } }])).statut).toBe(200);
    const reglee = await donner({ client: menuiserie.cle, piece: 'f1', canal: 'email' });
    expect(reglee.corps).toMatchObject({ payable: false });
    const vue = (await appeler('POST', '/espace', undefined, { jeton: reglee.corps.jeton })).corps as { pieces: { reste: string; payable: boolean }[] };
    expect(vue.pieces[0]).toMatchObject({ reste: '0.000', payable: false });
    // Par où chaque lien est parti (« Lien pour le client… » le dit), et la trace le garde.
    const liens = (await appeler('GET', `/entreprises/${e.ent}/espace/liens?client=${menuiserie.cle}`, e.jeton)).corps.liens as { piece: string | null; canal: string | null }[];
    expect(liens.map((l) => [l.piece, l.canal])).toEqual([['f1', 'email'], [null, null], ['f5', 'email'], ['a1', 'email'], ['f1', 'whatsapp'], ['f1', 'email']]);
    const traces = (await admin.query("select apres ->> 'canal' canal from socle.audit where entreprise = $1 and geste = 'ventes.lien.partager' order by id", [e.ent])).rows.map((x) => x.canal as string | null);
    expect(traces).toEqual(['email', 'whatsapp', 'email', 'email', null, 'email']);
  });

  // Le devis par son lien (06/10/2026) : un devis envoyé par WhatsApp disait « ci-joint » sans rien de joint.
  it('le devis par son lien : un devis de CE client, à part des factures, en brouillon seulement par l\'envoi qui le porte ; il ne compte pas dans ce que le client doit', async () => {
    const e = await essai();
    const objets = await e.lire();
    const clients = objets.filter((o) => o.collection === 'clients');
    const menuiserie = clients.find((c) => String(c.contenu.name).startsWith('Menuiserie'));
    const atelier = clients.find((c) => String(c.contenu.name).startsWith('Atelier'));
    if (!menuiserie || !atelier) throw new Error('clients d\'exemple absents');
    const societe = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    await e.envoyer([{ collection: '_racine', cle: 'company', rang: null, revision: societe?.revision ?? null, contenu: { ...societe?.contenu, quoteTerms: 'Bon pour accord, daté et signé' } }]);
    const devis = (id: string, numero: string, clientId: string, status: string, dueDate: string) => ({
      id, type: 'devis', number: numero, date: '2026-10-01', dueDate, clientId, status, subject: 'Cuisine équipée',
      lines: [{ label: 'Plan de travail en granit', description: '', qty: 3, unit: 'm', unitPrice: { '~n': '312.75' }, unitCost: 180, itemId: 'art-9', vatRate: 19 }],
      discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', projectId: 'affaire-secrete', emails: [{ a: 'x@y.tn' }], createdAt: 1790000000000,
    });
    await e.envoyer([
      { collection: 'documents', cle: 'd1', rang: 0, revision: null, contenu: devis('d1', 'DEV-2026-001', menuiserie.cle, 'envoyé', '2099-12-31') },
      { collection: 'documents', cle: 'd2', rang: 1, revision: null, contenu: devis('d2', 'DEV-2026-002', menuiserie.cle, 'brouillon', '2099-12-31') },
      { collection: 'documents', cle: 'd3', rang: 2, revision: null, contenu: devis('d3', 'DEV-2026-003', atelier.cle, 'envoyé', '2099-12-31') },
      { collection: 'documents', cle: 'd4', rang: 3, revision: null, contenu: devis('d4', 'DEV-2026-004', menuiserie.cle, 'accepté', '2020-01-31') },
      { collection: 'documents', cle: 'd5', rang: 4, revision: null, contenu: devis('d5', 'DEV-2026-005', menuiserie.cle, 'envoyé', '2020-01-31') },
    ]);
    const donner = (corps: unknown) => appeler('POST', `/entreprises/${e.ent}/espace/liens`, e.jeton, corps);
    const ouvrir = async (jeton: unknown) => (await appeler('POST', '/espace', undefined, { jeton })).corps as {
      lien: string; pieces: unknown[]; totaux: unknown[]; entreprise: Record<string, unknown>;
      devis: { numero: string; date: string | null; validite: string | null; statut: string; document: Record<string, unknown> }[];
    };
    // Le devis d'un autre client, un devis inconnu, et un brouillon donné hors d'un envoi : refusés.
    expect((await donner({ client: menuiserie.cle, piece: 'd3' })).statut).toBe(409);
    expect((await donner({ client: menuiserie.cle, piece: 'd9' })).statut).toBe(409);
    expect((await donner({ client: menuiserie.cle, piece: 'd2' })).statut).toBe(409);
    // Le lien d'un devis envoyé : lui seul, à part des factures ; rien à payer, rien de dû.
    const d1 = await donner({ client: menuiserie.cle, piece: 'd1', canal: 'whatsapp' });
    expect(d1).toMatchObject({ statut: 201, corps: { payable: false } });
    const vue = await ouvrir(d1.corps.jeton);
    expect([vue.lien, vue.pieces, vue.totaux]).toEqual(['piece', [], []]);
    expect(vue.devis.map((d) => [d.numero, d.date, d.validite, d.statut])).toEqual([['DEV-2026-001', '2026-10-01', '2099-12-31', 'en_attente']]);
    // Ne part que ce qu'un devis imprime (le prix de revient, l'article, l'affaire, les e-mails restent).
    expect(Object.keys(vue.devis[0]?.document ?? {}).sort()).toEqual(['applyStamp', 'currency', 'date', 'discountRate', 'dueDate', 'exchangeRate', 'lines', 'number', 'status', 'subject', 'type', 'withholdingRate']);
    expect(Object.keys((vue.devis[0]?.document.lines as Record<string, unknown>[])[0] ?? {}).sort()).toEqual(['description', 'label', 'qty', 'unit', 'unitPrice', 'vatRate']);
    // Ses conditions (« Pour accepter ce devis… ») partent avec la fiche société.
    expect(vue.entreprise).toMatchObject({ quoteTerms: 'Bon pour accord, daté et signé' });
    // Un brouillon, par un envoi : le message part de la messagerie AVANT que la personne dise « Je l'ai envoyé »
    // (1.390.388, Y7). Le lien de ce message montre le devis, « envoyé » ; le lien du compte, pas encore.
    const changerD2 = async (plus: Record<string, unknown>) => {
      const lu = (await e.lire()).find((o) => o.collection === 'documents' && o.cle === 'd2');
      if (!lu) throw new Error('devis absent');
      await e.envoyer([{ collection: 'documents', cle: 'd2', rang: 1, revision: lu.revision, contenu: { ...lu.contenu, ...plus } }]);
    };
    const vues = async (id: unknown) => ((await appeler('GET', `/entreprises/${e.ent}/espace/liens?client=${menuiserie.cle}`, e.jeton)).corps.liens as { id: string; vues: number }[]).find((l) => l.id === id)?.vues;
    await changerD2({ emails: [] });
    const d2 = await donner({ client: menuiserie.cle, piece: 'd2', canal: 'email' });
    expect(d2.statut).toBe(201);
    const lu2 = (await ouvrir(d2.corps.jeton)).devis;
    expect(lu2.map((d) => [d.numero, d.statut, d.document.status])).toEqual([['DEV-2026-002', 'en_attente', 'envoyé']]);
    expect(await vues(d2.corps.id)).toBe(1);
    const duCompte = await donner({ client: menuiserie.cle });
    expect((await ouvrir(duCompte.corps.jeton)).devis.map((d) => d.numero)).not.toContain('DEV-2026-002');
    // L'envoi noté : le devis est envoyé, partout.
    await changerD2({ status: 'envoyé', emails: [{ date: '2026-10-02', to: 'achats@menuiserie.tn', kind: 'devis', lien: true }] });
    expect((await ouvrir(d2.corps.jeton)).devis.map((d) => d.numero)).toEqual(['DEV-2026-002']);
    expect((await ouvrir(duCompte.corps.jeton)).devis.map((d) => d.numero)).toContain('DEV-2026-002');
    // Repris en brouillon pour être refait : le client ne le lit pas pendant qu'on le retouche, et « Vu » ne monte pas.
    await changerD2({ status: 'brouillon' });
    expect((await ouvrir(d2.corps.jeton)).devis).toEqual([]);
    expect(await vues(d2.corps.id)).toBe(2);
    await changerD2({ status: 'envoyé' });

    // (1.390.391, 0292) Aucun envoi noté. Cas 1 : « Pas encore », puis le prix retouché : le client ne lit pas la retouche.
    // Remis comme il est parti, il se relit ; ce que l'entreprise note pour elle, ou un autre rang dans la liste, ne ferme rien.
    const prix = (n: string) => ({ lines: [{ label: 'Plan de travail en granit', description: '', qty: 3, unit: 'm', unitPrice: { '~n': n }, unitCost: 180, itemId: 'art-9', vatRate: 19 }] });
    await e.envoyer([{ collection: 'documents', cle: 'd6', rang: 5, revision: null, contenu: { ...devis('d6', 'DEV-2026-006', menuiserie.cle, 'brouillon', '2099-12-31'), emails: [] } }]);
    const changerD6 = async (plus: Record<string, unknown>, rang = 5) => {
      const lu = (await e.lire()).find((o) => o.collection === 'documents' && o.cle === 'd6');
      await e.envoyer([{ collection: 'documents', cle: 'd6', rang, revision: lu?.revision ?? null, contenu: { ...lu?.contenu, ...plus } }]);
    };
    const lien6 = (await donner({ client: menuiserie.cle, piece: 'd6', canal: 'email' })).corps.jeton;
    const lu6 = async () => (await ouvrir(lien6)).devis.map((d) => ((d.document.lines as { unitPrice: unknown }[])[0])?.unitPrice);
    expect(await lu6()).toHaveLength(1);
    const envoyeA = await lu6();
    await changerD6(prix('250.5'));
    expect(await lu6()).toEqual([]);
    await changerD6({ ...prix('312.75'), projectId: 'une autre affaire' }, 7);
    expect(await lu6()).toEqual(envoyeA);
    // Cas 2 : marqué envoyé par son état (sans envoi noté), le lien lit le devis du jour, comme tout devis envoyé ; repris en
    // brouillon et retouché, il se referme.
    await changerD6({ status: 'envoyé' });
    expect(await lu6()).toHaveLength(1);
    await changerD6({ status: 'brouillon', ...prix('199.9') });
    expect(await lu6()).toEqual([]);
    await changerD6({ status: 'refusé' });

    // Le lien du compte : ses devis envoyés (jamais celui de l'Atelier), chacun avec son état ; rien de dû.
    const compte = await ouvrir((await donner({ client: menuiserie.cle })).corps.jeton);
    expect(compte.devis.map((d) => [d.numero, d.statut]).sort()).toEqual([['DEV-2026-001', 'en_attente'], ['DEV-2026-002', 'en_attente'], ['DEV-2026-004', 'accepte'], ['DEV-2026-005', 'expire'], ['DEV-2026-006', 'refuse']]);
    expect(compte.totaux).toEqual([]);
  });

  // Deux chemins, un document : le gabarit d'impression de la v10, sur la pièce entière (ce que
  // l'entreprise imprime) et sur la pièce réduite (ce que le client reçoit). Chaque champ imprimé est
  // présent, avec une valeur qui se voit : un champ oublié dans les listes fermées change le document.
  it('une pièce réduite à ce qu\'elle imprime s\'imprime exactement comme la pièce entière', () => {
    const C = ecranDeLaPlateforme('core.js') as { documentHtml: (d: unknown, c: unknown, s: unknown, o: unknown) => string; identiteALEmission: (c: unknown, s: unknown) => unknown; qrImage: ((texte: string) => string) | null; computeTotals: (d: unknown, s: unknown) => { lines: Record<string, unknown>[] } & Record<string, unknown> };
    const societe = {
      name: 'Atelier Ben Salah', matricule: '1234567/A/M/000', rc: 'B0123452026', capital: '20000', address: '12 rue de Marseille\n1000 Tunis',
      phone: '+216 71 000 000', email: 'contact@atelier.tn', website: 'atelier.tn', rib: '08 000 0001234567890 12', bank: 'Banque de Tunisie',
      logo: 'data:image/png;base64,iVBORw0KGgo=', footer: 'Merci de votre confiance', tagline: 'Mobilier sur mesure', stampImage: 'data:image/png;base64,AAAA',
      stampFee: 1.2, primaryColor: '#123456', accentColor: '#b3541e', currency: 'DT', defaultLang: 'en', paymentTerms: 'Paiement à 30 jours',
      paymentTermsEn: 'Payment within 30 days', activity: 'artisanat', taxRegime: 'forfaitaire',
      quoteTerms: 'Bon pour accord, daté et signé', quoteTermsEn: 'Approved, dated and signed', taglineEn: 'Custom furniture', footerEn: 'Thank you for your trust',
      // Ce que la fiche garde pour elle.
      accountantEmail: 'comptable@cabinet.tn', revenueTarget: 500000, counters: { 'facture-2026': 12 }, exonerationsRS: [{ id: 'x', numero: 'EXO-9', du: '2026-01-01', au: '2026-12-31' }],
    };
    const client = { id: 'c1', name: 'Menuiserie du Lac', matricule: '7654321/B/M/000', rc: 'C77', address: 'Route de la Marsa', city: '2078 La Marsa', country: 'Libye', email: 'achats@menuiserie.tn',
      phone: '+216 98 000 000', contact: 'Mme Trabelsi', lang: 'fr', currency: 'DT', notes: 'paie toujours en retard', creditLimit: 2000 };
    const secrets = {
      id: 'f1', clientId: 'c1', projectId: 'affaire', attachments: [{ id: 'pj' }], reminders: [{ date: '2026-10-20' }], emails: [{ a: 'x@y.tn' }],
      payments: [{ id: 'p1', date: '2026-10-05', amount: 200, method: 'virement', reference: 'VIR', accountId: 'banque', note: 'n' }], caisse: { poste: 1 },
      recurringId: 'r1', createdAt: 1790000000000, issuedTs: 1790000000000, withholdingCertificate: true, fromQuoteId: 'q1', fromDocId: 'd1', fromDocType: 'devis',
    };
    const lignes = [
      { label: 'Table en chêne', description: 'Plateau massif\nFinition huilée', qty: 2.5, unit: 'm²', unitPrice: 450.5, vatRate: 19, unitCost: 300, itemId: 'art-7' },
      { label: 'Livraison', description: '', qty: 1, unit: '', unitPrice: 35, vatRate: 7, unitCost: 10 },
      { label: 'Acompte déjà facturé', description: '', qty: 1, unit: '', unitPrice: -100, vatRate: 19, noDiscount: true },
    ];
    const facture = { ...secrets, type: 'facture', number: 'FAC-2026-012', date: '2026-10-01', dueDate: '2026-10-31', status: 'envoyée', lang: 'fr', currency: 'DT', exchangeRate: '',
      subject: 'Mobilier du salon', reference: 'BC-4471', notes: 'Livraison comprise\nGarantie deux ans', lines: lignes, discountRate: 10, applyStamp: true, stampFee: 1,
      withholdingRate: 1.5, regimeTva: 'reel', exonerationRS: null, deposit: { percent: 30, quoteId: 'q1', quoteNumber: 'DEV-2026-004' },
      // Acceptée par la TTN (brique 83) : sa référence et son code QR s'impriment ; l'heure de l'acceptation, non.
      ttn: { reference: 'TTN260000000042', qr: 'https://elfatoora.tn/verif?ref=TTN260000000042', le: '2026-10-02T09:15:00.000Z' } };
    const pieces = [
      facture,
      // En euros, en anglais, à réception, le solde d'un devis, une exonération de retenue figée.
      { ...facture, lang: 'en', currency: 'EUR', exchangeRate: 3.35, dueDate: '2026-10-01', deposit: undefined, withholdingRate: 0,
        settles: { quoteId: 'q1', quoteNumber: 'DEV-2026-004', depositIds: ['f0'] }, fromQuoteNumber: 'DEV-2026-004', exonerationRS: { numero: 'EXO-12', du: '2026-01-01', au: '2026-12-31' } },
      // Sans langue (celle de la société), sans timbre figé (celui de la société), un acompte en montant ; émise au
      // réel avec des lignes à 0 % (la société est passée au forfait depuis : la pièce garde sa colonne TVA).
      { ...facture, lang: undefined, stampFee: undefined, regimeTva: 'reel', lines: lignes.map((l) => ({ ...l, vatRate: 0 })), deposit: { montant: 150, quoteNumber: 'DEV-2026-005' } },
      { ...facture, deposit: undefined, fromQuoteNumber: 'DEV-2026-006' },
      { ...secrets, type: 'avoir', number: 'AVO-2026-003', date: '2026-10-10', status: 'émis', lang: 'fr', currency: 'DT', exchangeRate: '', creditOfNumber: 'FAC-2026-012',
        creditReason: 'Une table rendue', reference: 'RET-8', notes: 'Remboursé par virement', lines: [{ ...lignes[0], vatRate: 0 }], discountRate: 0, applyStamp: true, stampFee: 1, withholdingRate: 0 },
      // (1.390.396) L'avoir d'un ticket vendu sur le compte d'un client : il dit « ticket », sans la mention du timbre ; et celui
      // d'un ticket qui a sa facture la cite, au nom qu'elle porte. La fiche recopiée sur la facture perd ses secrets.
      { ...secrets, type: 'avoir', number: 'AVO-2026-004', date: '2026-10-11', status: 'émis', lang: 'fr', currency: 'DT', creditOfNumber: 'TIC-2026-031', applyStamp: false, lines: [{ ...lignes[1], ligneTicket: 0 }] },
      { ...secrets, type: 'avoir', number: 'AVO-2026-005', date: '2026-10-11', status: 'émis', lang: 'fr', currency: 'DT', creditOfNumber: 'TIC-2026-032', applyStamp: false, lines: [{ ...lignes[1], ligneTicket: 0 }],
        factureDuTicket: { id: 'f32', number: 'FAC-2026-032', date: '2026-10-10', client: { ...client, name: 'Menuiserie du Lac (siège)' } } },
      // Un devis (le devis par son lien), en français et en anglais : sa validité et les conditions de la société.
      { ...secrets, type: 'devis', number: 'DEV-2026-004', date: '2026-10-01', dueDate: '2026-10-31', status: 'envoyé', lang: 'fr', currency: 'DT', exchangeRate: '',
        subject: 'Cuisine équipée', reference: 'RFQ-12', notes: 'Pose comprise', lines: lignes, discountRate: 5, applyStamp: true, stampFee: 1, withholdingRate: 0 },
      { ...secrets, type: 'devis', number: 'DEV-2026-005', date: '2026-10-01', dueDate: '2026-10-31', status: 'accepté', lang: 'en', currency: 'EUR', exchangeRate: 3.35,
        subject: 'Kitchen', lines: lignes, discountRate: 0, applyStamp: false, withholdingRate: 0 },
      // (1.273.0, audit du 04/11/2026, G03) Ce que le calcul a gagné depuis : la remise d'une ligne, la FODEC et son taux, les
      // titres de section, les prix TTC, l'export et le seuil de la retenue. Retirés par le filtre, la facture de
      // l'espace se recalculait à 119 DT au lieu de 108,171 DT.
      { ...facture, discountRate: 0, fodecRate: 1, seuilRetenue: true, lines: [
        { kind: 'titre', label: 'Fabrication' },
        { ...lignes[0], discount: 10, fodec: true },
        { kind: 'titre', label: 'Pose' },
        { ...lignes[1], discount: 5 },
      ] },
      { ...facture, prixTtc: true, discountRate: 5, lines: [{ ...lignes[0], discount: 10 }, lignes[1]] },
      // (1.390.490) La facture de solde d'un devis à sections : l'acompte se déduit sous son propre titre, et le sous-total le dit des deux côtés.
      { ...facture, discountRate: 0, deposit: undefined, lines: [
        { kind: 'titre', label: 'Fabrication' }, lignes[0],
        { kind: 'titre', label: 'Acompte déjà facturé', deduction: true }, { label: 'Acompte FAC-2026-010', description: '', qty: 1, unit: '', unitPrice: -212.35, vatRate: 19, noDiscount: true },
      ] },
      // (1.390.397) La remise en montant d'un « Total voulu » ; et la facture d'un contrat, en anglais : son mois se traduit.
      { ...facture, discountRate: 0, discountAmount: 26.639, discountOn: 1161.25 },
      { ...facture, lang: 'en', subject: 'Maintenance — janvier 2026' },
      { ...facture, export: true, applyStamp: false, lines: lignes.map((l) => ({ ...l, vatRate: 0 })) },
      // (1.390.388, Y9-c) La règle d'arrondi « 2 » (par taux) et une facture qui regroupe deux bons de livraison.
      { ...facture, discountRate: 0, calcul: 2, deposit: undefined, bonsLivraison: [{ id: 'b1', number: 'BL-2026-031', date: '2026-09-12' }, { id: 'b2', number: 'BL-2026-034', date: '2026-09-20' }],
        lines: [10.013, 20.013, 30.013].map((unitPrice, i) => ({ label: `Article ${i + 1}`, description: '', qty: 1, unit: '', unitPrice, vatRate: 19 })) },
      // (1.390.392) L'identité figée à l'émission, celle d'une autre adresse ; et celle d'une pièce d'avant, moins complète. Un
      // champ qui n'a rien à y faire n'y passe pas.
      { ...facture, identite: C.identiteALEmission({ ...client, name: 'Menuiserie du Port', city: 'Bizerte', phone: '72 000 000' }, { ...societe, name: 'Atelier du Port', phone: '72 111 111', tagline: 'Avant', bank: 'BIAT' }) },
      { ...facture, identite: { societe: { name: 'Atelier du Port', accountantEmail: 'comptable@cabinet.tn' }, client: { name: 'Menuiserie du Port', adresseFigee: '1 quai du Port', notes: 'paie en retard' }, reste: 1 } },
    ];
    // Trois allures : celle par défaut, une profession libérale, et une société qui a tout choisi dans « Factures et devis »
    // (le modèle, l'écriture, le logo à droite qui porte le nom, la colonne des remises cachée). Et (1.390.392) une société, qui
    // paie le timbre sur déclaration, avec son autorisation.
    const societes: Record<string, unknown>[] = [societe, { ...societe, activity: 'juridique' },
      { ...societe, modeleFacture: 'classique', policeFacture: 'elegante', logoPosition: 'droite', logoPorteNom: true, masquerColonneRemise: true },
      { ...societe, formeJuridique: 'morale', autorisationTimbre: '1234 du 12/03/2024' }];
    // Un client étranger, facturé dans sa devise : son numéro se dit « N° fiscal », pas « MF / CIN ». Sans pays sur sa fiche :
    // le pays seul suffit à le dire, et l'essai restait vert quand la devise manquait à l'espace.
    const etranger = { ...client, country: '', name: 'Atelier Rhône', matricule: '552 100 554', currency: 'EUR' };
    let compares = 0;
    // Le code QR se dessine par le point d'extension du moteur : ici, un dessin qui écrit ce qu'il reçoit.
    C.qrImage = (texte: string) => `<svg data-qr="${texte}"></svg>`;
    for (const s of societes) {
      for (const p of pieces) {
        for (const o of [{ preview: true, zoom: 0.8 }, { stampText: 'Payée' }, {}]) {
          expect(C.documentHtml(nettoyerPiece(p), nettoyerClient(client), nettoyerSociete(s), o)).toBe(C.documentHtml(p, client, s, o));
          compares++;
        }
      }
    }
    expect(compares).toBe(216);
    const avoirFacture = pieces.find((p) => p.number === 'AVO-2026-005');
    expect(C.documentHtml(nettoyerPiece(avoirFacture), nettoyerClient(client), nettoyerSociete(societe), {})).toMatch(/FAC-2026-032[^]*Menuiserie du Lac \(siège\)|Menuiserie du Lac \(siège\)[^]*FAC-2026-032/);
    expect(JSON.stringify(nettoyerPiece(avoirFacture))).not.toMatch(/paie toujours en retard|creditLimit|f32/);
    expect(nettoyerPiece(pieces.at(-1))).toMatchObject({ identite: { societe: { name: 'Atelier du Port' }, client: { name: 'Menuiserie du Port', adresseFigee: '1 quai du Port' } } });
    expect(JSON.stringify(nettoyerPiece(pieces.at(-1)))).not.toMatch(/comptable@|paie en retard|reste/);
    expect(C.documentHtml(nettoyerPiece(facture), nettoyerClient(client), nettoyerSociete(societes[3] ?? {}), {})).toContain('Droit de timbre payé sur déclaration,<br>autorisation n° 1234 du 12/03/2024');
    expect(C.documentHtml(facture, etranger, societe, {})).toContain('N° fiscal 552 100 554');
    expect(C.documentHtml(nettoyerPiece(facture), nettoyerClient(etranger), nettoyerSociete(societe), {})).toBe(C.documentHtml(facture, etranger, societe, {}));

    // (1.390.388) Le garde de demain : tout champ que le gabarit ou le calcul LIT est dans une liste, ou dit ici pourquoi il
    // n'y est pas. Un champ neuf que personne n'a ajouté fait tomber l'essai, même s'il ne change rien à ces pièces-ci.
    const lus = { piece: new Set<string>(), ligne: new Set<string>(), client: new Set<string>(), societe: new Set<string>() };
    const noter = (o: Record<string, unknown>, ou: Set<string>): Record<string, unknown> => new Proxy(o, { get: (cible, k) => { if (typeof k === 'string') ou.add(k); return Reflect.get(cible, k) as unknown; } });
    for (const s of societes) {
      // Une pièce qui porte son identité recopie la fiche entière pour y poser l'ancienne : ses secrets y passent sans être lus.
      for (const p of (pieces as unknown as Record<string, unknown>[]).filter((x) => !x.identite)) {
        const copie = { ...p, lines: (p.lines as Record<string, unknown>[]).map((l) => noter(l, lus.ligne)) };
        C.documentHtml(noter(copie, lus.piece), noter({ ...client }, lus.client), noter({ ...s }, lus.societe), {});
      }
    }
    const absents = (vus: Set<string>, liste: readonly string[], dits: string[]) => [...vus].filter((k) => !liste.includes(k) && !dits.includes(k)).sort();
    // Ce que lit le calcul et qui n'imprime rien : le coût et l'article d'une ligne ; ce que seules lisent d'autres pièces (un
    // bon, une proforma, un client de passage, un ticket).
    expect(absents(lus.ligne, CHAMPS_LIGNE, ['itemId', 'unitCost', 'coutBase'])).toEqual([]);
    // « ticket » : un ticket de caisse ne porte pas la mention du timbre ; il ne passe jamais par l'espace (0046).
    // « duTicket » : la facture tirée d'un ticket (type à part, 0293), remise à la caisse, n'y passe pas non plus.
    // « recurringId » : le contrat d'une facture reste dans l'entreprise ; l'espace reçoit seulement « contrat », oui ou non.
    expect(absents(lus.piece, CHAMPS_PIECE, ['ticket', 'duTicket', 'recurringId', 'contrat'])).toEqual([]);
    const abonnement = pieces.find((p) => 'subject' in p && String(p.subject).startsWith('Maintenance'));
    expect(nettoyerPiece(abonnement)).toMatchObject({ contrat: true });
    expect(JSON.stringify(nettoyerPiece(abonnement))).not.toContain('recurringId');
    expect(C.documentHtml(nettoyerPiece(abonnement), nettoyerClient(client), nettoyerSociete(societe), {})).toContain('Maintenance — January 2026');
    // « adresseFigee » : celle de l'identité d'une pièce émise, jamais une case de la fiche.
    expect(absents(lus.client, CHAMPS_CLIENT, ['adresseFigee'])).toEqual([]);
    // La fiche société se copie entière dans le gabarit (`{ ...societe }`) : ses secrets y passent sans être lus. Et son seuil
    // de retenue ne sert qu'à une pièce qui n'en a pas à elle : l'écran ne l'écrit jamais, la pièce le porte.
    expect(absents(lus.societe, CHAMPS_SOCIETE, ['accountantEmail', 'revenueTarget', 'counters', 'exonerationsRS', 'seuilRetenue'])).toEqual([]);
    expect([lus.piece.size, lus.ligne.size, lus.client.size, lus.societe.size].every((x) => x > 5)).toBe(true);
    // Le montant que l'espace imprime est celui de la pièce, au millime, pour chacune.
    // Le coût d'une ligne et son article restent dans l'entreprise : ils ne comptent dans aucun montant.
    type Totaux = { lines: Record<string, unknown>[] } & Record<string, unknown>;
    const montants = (t: Totaux) => ({ ...t, lines: t.lines.map((l) => { const c = { ...l }; delete c.unitCost; delete c.itemId; return c; }) });
    for (const p of pieces) expect(montants(C.computeTotals(nettoyerPiece(p), nettoyerSociete(societe)))).toEqual(montants(C.computeTotals(p, societe)));
    expect(C.documentHtml(facture, client, societe, {})).toContain('<svg data-qr="https://elfatoora.tn/verif?ref=TTN260000000042"></svg>');
    C.qrImage = null;
    expect(nettoyerPiece(facture).ttn).toEqual({ reference: 'TTN260000000042', qr: 'https://elfatoora.tn/verif?ref=TTN260000000042' });
    // Et ce qui reste dans l'entreprise n'est plus là.
    for (const cle of Object.keys(secrets)) expect(nettoyerPiece(facture)).not.toHaveProperty(cle);
    expect(nettoyerPiece(facture).deposit).toEqual({ percent: 30, quoteNumber: 'DEV-2026-004' });
    expect(Object.keys((nettoyerPiece(facture).lines as Record<string, unknown>[])[0] ?? {}).sort()).toEqual(['description', 'label', 'qty', 'unit', 'unitPrice', 'vatRate']);
    for (const cle of ['accountantEmail', 'revenueTarget', 'counters', 'exonerationsRS']) expect(nettoyerSociete(societe)).not.toHaveProperty(cle);
    for (const cle of ['id', 'rc', 'lang', 'notes', 'creditLimit']) expect(nettoyerClient(client)).not.toHaveProperty(cle);
  });
});
