// Le dossier v10 tenu par le serveur (0011 ; décision de Skander, 28/09/2026 : la plateforme reprend
// le CODE de l'interface v10 et ne change que son branchement). Ce que le serveur garantit, quel que
// soit ce que l'interface lui envoie :
//   - le premier chargement naît de ce que le serveur sait (la fiche, les clients) ;
//   - un objet changé ailleurs n'est jamais écrasé, et un envoi refusé n'écrit RIEN ;
//   - jamais un nombre à virgule en base ;
//   - une facture ne devient émise que par le serveur, avec son numéro, au millime de l'écran ;
//   - une facture émise ne change plus ce qui a été scellé, et ne s'efface pas, ni ne s'annule ;
//   - un avoir s'émet par le serveur, lié à sa facture (0012) ;
//   - les règlements d'une facture émise sont tenus par le serveur, avec leur trace (0012).

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { controler } from '../../serveur/journal.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { relirePourChaine } from '../../serveur/ventes/pieces.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Objet = { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number };
let n = 0;
// Une personne, son entreprise d'essai (trois clients d'exemple) et le code du téléphone en place.
async function essai() {
  const email = `dossier-${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `Dossier ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  const ent = String((await appeler('POST', '/entreprises-essai', jeton)).corps.id);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  const lire = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
  const envoyer = (changements: unknown[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
  return { jeton, ent, lire, envoyer };
}
// Une facture v10 en brouillon, telle que l'éditeur de la v10 l'écrit (nombres non entiers en texte exact).
const brouillon = (id: string, clientId: string) => ({
  id, type: 'facture', number: '', date: '2026-10-01', dueDate: '2026-10-31', clientId, subject: 'Mobilier', status: 'brouillon',
  lines: [{ label: 'Table en chêne massif', description: '', qty: 2, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 }],
  discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 1,
});

beforeAll(async () => {
  await admin.connect();
  await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
    select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('le dossier v10 tenu par le serveur', () => {
  it('le premier chargement naît de la fiche de l\'entreprise et de ses clients, dans leur ordre ; le suivant relit la même chose', async () => {
    const e = await essai();
    const objets = await e.lire();
    expect(objets.find((o) => o.collection === '_racine' && o.cle === 'company')?.contenu).toMatchObject({ name: expect.stringMatching(/^Entreprise d'essai de Dossier/) });
    const clients = objets.filter((o) => o.collection === 'clients');
    expect(clients.map((c) => c.contenu.name).sort()).toEqual(['Amel Ben Salah (exemple)', 'Atelier Lumière (exemple)', 'Menuiserie du Lac (exemple)']);
    expect(clients.map((c) => c.rang)).toEqual([0, 1, 2]);
    // Un client amorcé porte l'identifiant de sa fiche du serveur, qui le reconnaît.
    const lies = (await admin.query('select count(*)::int n from socle.tiers where entreprise = $1 and ref_v10 = id::text', [e.ent])).rows[0].n;
    expect(lies).toBe(3);
    expect(await e.lire()).toEqual(objets);
  });

  it('la ville donnée à la création ouvre l\'adresse de la fiche ; sans ville, la fiche n\'a pas d\'adresse', async () => {
    const email = `ville-${++n}-${Date.now()}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: `Ville ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await appeler('POST', '/moi/code', jeton, { methode: 'application' });
    const fiche = async (corps: Record<string, string>) => {
      const ent = String((await appeler('POST', '/entreprises', jeton, corps)).corps.id);
      const objets = (await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
      return objets.find((o) => o.collection === '_racine' && o.cle === 'company')?.contenu;
    };
    expect(await fiche({ raisonSociale: 'Menuiserie de Sfax', ville: 'Sfax' })).toEqual({ name: 'Menuiserie de Sfax', matricule: '', address: 'Sfax' });
    expect(await fiche({ raisonSociale: 'Menuiserie sans ville' })).toEqual({ name: 'Menuiserie sans ville', matricule: '' });
  });

  it('un objet changé ailleurs n\'est jamais écrasé, et un envoi refusé n\'écrit rien, pas même ses autres objets', async () => {
    const e = await essai();
    expect((await e.envoyer([{ collection: 'catalog', cle: 'a1', rang: 0, revision: null, contenu: { id: 'a1', label: 'Pose', unitPrice: 85 } }])).statut).toBe(200);
    expect((await e.envoyer([{ collection: 'catalog', cle: 'a1', rang: 0, revision: 1, contenu: { id: 'a1', label: 'Pose et réglage', unitPrice: 90 } }])).statut).toBe(200);
    // Un second poste, resté sur la révision 1, écrit l'article ET un nouvel objet : tout est refusé.
    const refus = await e.envoyer([
      { collection: 'catalog', cle: 'b2', rang: 1, revision: null, contenu: { id: 'b2', label: 'Livraison', unitPrice: 30 } },
      { collection: 'catalog', cle: 'a1', rang: 0, revision: 1, contenu: { id: 'a1', label: 'Pose (ancienne)', unitPrice: 85 } },
    ]);
    expect(refus).toMatchObject({ statut: 409, corps: { bouton: 'recharger' } });
    const catalogue = (await e.lire()).filter((o) => o.collection === 'catalog');
    expect(catalogue).toHaveLength(1);
    expect(catalogue[0]).toMatchObject({ revision: 2, contenu: { label: 'Pose et réglage', unitPrice: 90 } });
  });

  it('jamais un nombre à virgule en base : il arrive en texte exact, ou il est refusé', async () => {
    const e = await essai();
    expect((await e.envoyer([{ collection: 'catalog', cle: 'c3', rang: 0, revision: null, contenu: { id: 'c3', unitPrice: 12.5 } }])).statut).toBe(400);
    expect((await e.envoyer([{ collection: 'catalog', cle: 'c3', rang: 0, revision: null, contenu: { id: 'c3', unitPrice: { '~n': '12.5' } } }])).statut).toBe(200);
    // Et la base elle-même le refuse, même si un chemin oubliait la vérification de la route.
    await expect(admin.query(`insert into socle.dossier_v10 (entreprise, collection, cle, contenu) values ($1, 'catalog', 'd4', '{"prix": 2.5}')`, [e.ent]))
      .rejects.toThrow(/dossier_v10_contenu_check/);
  });

  it('une facture ou un avoir ne devient émis que par le serveur', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients')?.cle ?? '';
    const motif = 'Une facture ou un avoir ne s\'émet qu\'avec le bouton « Émettre » : c\'est le serveur qui lui donne son numéro.';
    const faux = { ...brouillon('f1', client), number: 'FAC-2026-001', status: 'envoyée' };
    expect(await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: faux }])).toMatchObject({ statut: 403, corps: { motif } });
    const avoir = { ...brouillon('a1', client), type: 'avoir', number: 'AVO-2026-001', status: 'émis' };
    expect((await e.envoyer([{ collection: 'documents', cle: 'a1', rang: 0, revision: null, contenu: avoir }])).corps.motif).toBe(motif);
    expect((await e.lire()).filter((o) => o.collection === 'documents')).toEqual([]);
  });

  it('l\'émission : le numéro du serveur, le net à payer de l\'écran au millime, la fiche du client, la chaîne ; un écart n\'émet rien et ne prend aucun numéro', async () => {
    const e = await essai();
    const objets = await e.lire();
    const client = objets.find((o) => o.collection === 'clients' && String(o.contenu.name).startsWith('Menuiserie'));
    if (!client) throw new Error('client d\'exemple absent');
    // Le client a changé de nom dans l'application : c'est ce nom que la facture emporte.
    const renomme = { ...client.contenu, name: 'Menuiserie du Lac SARL' };
    await e.envoyer([{ collection: 'clients', cle: client.cle, rang: client.rang, revision: client.revision, contenu: renomme },
      { collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: brouillon('f1', client.cle) }]);
    const emettre = (netAPayer: string, revision: number | null) => appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton,
      { document: brouillon('f1', client.cle), client: renomme, revision, rang: 0, netAPayer });
    // 2 × 450,500 = 901,000 ; TVA 19 % = 171,190 ; timbre 1,000 → 1 073,190. L'écran annonce 1 073,19 : écart d'un arrondi ? Non,
    // un autre chiffre (1 073,180) : refusé, rien d'émis, aucun numéro pris.
    const ecart = await emettre('1073.180', 1);
    expect(ecart).toMatchObject({ statut: 403 });
    expect(String(ecart.corps.motif)).toContain('1073,180 DT à l\'écran, 1073,190 DT au serveur');
    expect((await admin.query('select count(*)::int n from ventes.piece where entreprise = $1', [e.ent])).rows[0].n).toBe(0);
    const ok = await emettre('1073.190', 1);
    expect(ok).toMatchObject({ statut: 200, corps: { numero: 'FAC-2026-001', revision: 2, contenu: { number: 'FAC-2026-001', status: 'envoyée', stampFee: 1 } } });
    const piece = (await admin.query('select id, statut, numero_texte, net_a_payer, ref_v10, copie from ventes.piece where entreprise = $1', [e.ent])).rows[0];
    expect(piece).toMatchObject({ statut: 'emise', numero_texte: 'FAC-2026-001', net_a_payer: 1073190n, ref_v10: 'f1', copie: { client: { raisonSociale: 'Menuiserie du Lac SARL' } } });
    const stocke = (await e.lire()).find((o) => o.collection === 'documents' && o.cle === 'f1');
    expect(stocke).toMatchObject({ revision: 2, contenu: { number: 'FAC-2026-001', status: 'envoyée' } });
    const serie = (await admin.query(`select id from socle.serie where entreprise = $1 and prefixe = 'FAC'`, [e.ent])).rows[0].id as string;
    expect(await enTantQue(pool, (await admin.query('select utilisateur from socle.membre where entreprise = $1', [e.ent])).rows[0].utilisateur,
      (tx) => controler(tx, e.ent, `serie:${serie}`, (o) => relirePourChaine(tx, e.ent, o.id)))).toEqual({ ok: true });
    // Une seconde émission de la même pièce est refusée : jamais deux numéros pour une facture.
    expect((await emettre('1073.190', 2)).statut).toBe(403);
    expect((await admin.query('select count(*)::int n from ventes.piece where entreprise = $1 and statut = $2', [e.ent, 'emise'])).rows[0].n).toBe(1);
  });

  it('une facture émise ne change plus ce qui a été scellé et ne s\'efface pas ; ses règlements et son heure d\'émission, oui', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients');
    if (!client) throw new Error('client d\'exemple absent');
    await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: brouillon('f1', client.cle) }]);
    const r = await appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton, { document: brouillon('f1', client.cle), client: client.contenu, revision: 1, rang: 0, netAPayer: '1073.190' });
    const emise = r.corps.contenu as Record<string, unknown>;
    const changer = (contenu: unknown, revision = 2) => e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision, contenu }]);
    // Les lignes, le client, la date : scellés. Même l'ordre des champs d'une ligne, rangés autrement par
    // la base, ne compte pas : seul le contenu compte.
    expect((await changer({ ...emise, lines: [{ label: 'Table en chêne massif', qty: 3, unitPrice: { '~n': '450.5' }, vatRate: 19, description: '', unit: '' }] })).corps.motif)
      .toBe('La facture FAC-2026-001 est émise : elle ne se modifie plus, on la corrige par un avoir.');
    expect((await changer({ ...emise, date: '2026-10-02' })).statut).toBe(403);
    // Les bons de livraison qu'elle regroupe s'impriment sur elle (brique 86) : scellés aussi.
    expect((await changer({ ...emise, bonsLivraison: [{ id: 'bl9', number: 'BL-2026-009' }] })).statut).toBe(403);
    expect((await changer(null)).corps.motif).toBe('La facture FAC-2026-001 est émise : elle ne s\'efface jamais, on la corrige par un avoir.');
    const lignesRangees = (emise.lines as Record<string, unknown>[]).map((l) => Object.fromEntries(Object.entries(l).reverse()));
    expect((await changer({ ...emise, lines: lignesRangees, issuedTs: 1790628906757, payments: [{ id: 'p1', date: '2026-10-05', amount: { '~n': '500.5' } }] })).statut).toBe(200);
    expect((await e.lire()).find((o) => o.cle === 'f1')?.contenu).toMatchObject({ number: 'FAC-2026-001', payments: [{ id: 'p1' }] });
    // Elle ne s'annule pas non plus : un avoir la corrige (01 § 7).
    expect((await changer({ ...emise, status: 'annulée' }, 3)).corps.motif)
      .toBe('La facture FAC-2026-001 est émise : elle ne s\'annule pas, on la corrige par un avoir (un avoir total la solde).');
  });

  // Lot facture (05/10/2026 ; docs/facture-details.md, D7) : une facture émise avec la retenue choisie dans la liste de
  // l'écran (« 1 », en texte) revient en nombre à chaque chargement de la page (`migrateData` de la v10 : Number(x) || 0) ;
  // le serveur y voyait un champ scellé changé et refusait TOUT enregistrement suivant du dossier, la fiche société comprise.
  it('une facture émise avec la retenue en texte reste la même une fois relue en nombre : ses règlements s\'enregistrent ; un autre taux, non', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients');
    if (!client) throw new Error('client d\'exemple absent');
    // 901,000 + TVA 19 % (171,190) + timbre 1,000 = 1 073,190 ; retenue 1 % de 1 072,190 (hors timbre) = 10,722 → 1 062,468.
    const doc = { ...brouillon('f1', client.cle), withholdingRate: '1' };
    await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: doc }]);
    const r = await appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton, { document: doc, client: client.contenu, revision: 1, rang: 0, netAPayer: '1062.468' });
    expect(r.statut).toBe(200);
    const emise = r.corps.contenu as Record<string, unknown>;
    expect(emise.withholdingRate).toBe('1');
    // Relue par la page : le taux en nombre, et un premier règlement.
    const relue = { ...emise, withholdingRate: 1, payments: [{ id: 'p1', date: '2026-10-05', amount: 200 }] };
    expect((await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: Number(r.corps.revision), contenu: relue }])).statut).toBe(200);
    expect((await e.lire()).find((o) => o.cle === 'f1')?.contenu).toMatchObject({ withholdingRate: 1, payments: [{ id: 'p1' }] });
    // Un autre taux reste un changement de ce qui a été scellé.
    const f1 = (await e.lire()).find((o) => o.cle === 'f1') as Objet;
    expect((await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: f1.revision, contenu: { ...f1.contenu, withholdingRate: { '~n': '1.5' } } }])).corps.motif)
      .toBe('La facture FAC-2026-001 est émise : elle ne se modifie plus, on la corrige par un avoir.');
  });

  // (1.300.0, revue des Marges) Une facture émise avec ses prix écrits « 450.500 » (un appel de l'API, un import) revient de la
  // page en « 450.5 » ou en nombre, comme `encoder` les écrit : c'est le même prix. Comparé en texte, l'envoi entier du dossier
  // était refusé (« elle ne se modifie plus ») et plus rien ne s'enregistrait. Un autre prix reste refusé.
  it('une facture émise dont les prix sont écrits « 450.500 » reste la même relue « 450.5 » : le dossier s\'enregistre ; un autre prix, non', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients');
    if (!client) throw new Error('client d\'exemple absent');
    const doc = { ...brouillon('f1', client.cle), lines: [{ label: 'Table en chêne massif', description: '', qty: { '~n': '2.000' }, unit: '', unitPrice: { '~n': '450.500' }, vatRate: 19 }] };
    await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: doc }]);
    // 901,000 + TVA 19 % (171,190) + timbre 1,000 = 1 073,190.
    const r = await appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton, { document: doc, client: client.contenu, revision: 1, rang: 0, netAPayer: '1073.190' });
    expect(r.statut).toBe(200);
    const emise = r.corps.contenu as Record<string, unknown>;
    expect((emise.lines as { unitPrice: unknown }[])[0]?.unitPrice).toEqual({ '~n': '450.500' });
    // Relue par la page : la quantité en nombre entier, le prix sans ses zéros, et la fiche société avec elle dans le même envoi.
    const relue = { ...emise, lines: [{ label: 'Table en chêne massif', description: '', qty: 2, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 }], payments: [{ id: 'p1', date: '2026-10-05', amount: 200 }] };
    expect((await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: Number(r.corps.revision), contenu: relue }])).statut).toBe(200);
    expect((await e.lire()).find((o) => o.cle === 'f1')?.contenu).toMatchObject({ payments: [{ id: 'p1' }] });
    const f1 = (await e.lire()).find((o) => o.cle === 'f1') as Objet;
    expect((await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: f1.revision, contenu: { ...f1.contenu, lines: [{ label: 'Table en chêne massif', description: '', qty: 2, unit: '', unitPrice: { '~n': '450.51' }, vatRate: 19 }] } }])).corps.motif)
      .toBe('La facture FAC-2026-001 est émise : elle ne se modifie plus, on la corrige par un avoir.');
  });

  // Une facture émise par le serveur, telle que le parcours de l'interface la laisse.
  async function factureEmise(e: Awaited<ReturnType<typeof essai>>, cle: string, doc: Record<string, unknown>, netAPayer: string) {
    const client = (await e.lire()).find((o) => o.collection === 'clients' && o.cle === doc.clientId);
    await e.envoyer([{ collection: 'documents', cle, rang: 0, revision: null, contenu: doc }]);
    const r = await appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton, { document: doc, client: client?.contenu, revision: 1, rang: 0, netAPayer });
    if (r.statut !== 200) throw new Error(`émission refusée : ${JSON.stringify(r.corps)}`);
    const piece = String((await admin.query('select id from ventes.piece where entreprise = $1 and ref_v10 = $2', [e.ent, cle])).rows[0].id);
    return { contenu: r.corps.contenu as Record<string, unknown>, revision: Number(r.corps.revision), piece };
  }
  const avoirDe = (id: string, clientId: string, creditOf: string | undefined, lignes = [{ label: 'Table en chêne massif', description: '', qty: 1, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 }]) => ({
    id, type: 'avoir', number: '', date: '2026-10-10', clientId, ...(creditOf ? { creditOf } : {}), creditReason: 'Une table rendue', status: 'brouillon',
    lines: lignes, discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [],
  });

  it('un avoir ne rend pas plus que la facture n\'a vendu, moins ses avoirs déjà émis (BACK-5)', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients' && String(o.contenu.name).startsWith('Menuiserie'));
    if (!client) throw new Error('client d\'exemple absent');
    await factureEmise(e, 'f1', brouillon('f1', client.cle), '1073.190');
    const emettreAvoir = (doc: Record<string, unknown>, netAPayer: string, rang: number) =>
      appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre-avoir`, e.jeton, { document: doc, client: client.contenu, revision: null, rang, netAPayer });
    const table = (qty: number) => [{ label: 'Table en chêne massif', description: '', qty, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 }];
    // La facture a vendu 1 072,190 hors timbre. Trois tables (1 608,285) : refusé, avant le numéro.
    const trop = await emettreAvoir(avoirDe('a1', client.cle, 'f1', table(3)), '1608.285', 1);
    expect(trop.statut).toBe(403);
    expect(trop.corps.motif).toBe('Cet avoir rend 1608,285 ; la facture FAC-2026-001 n\'a plus que 1072,190 à corriger (ce qu\'elle a vendu, moins ses avoirs déjà émis) : un avoir ne rend pas plus — un trop-perçu se rembourse.');
    expect((await admin.query(`select count(*)::int n from ventes.piece where entreprise = $1 and type = 'avoir' and statut = 'emise'`, [e.ent])).rows[0].n).toBe(0);
    // Une table (536,095), puis une autre : 1 072,190 en tout, juste ce que la facture a vendu.
    expect((await emettreAvoir(avoirDe('a2', client.cle, 'f1'), '536.095', 2)).statut).toBe(200);
    expect((await emettreAvoir(avoirDe('a3', client.cle, 'f1'), '536.095', 3)).statut).toBe(200);
    // Une troisième ne corrige plus rien.
    const encore = await emettreAvoir(avoirDe('a4', client.cle, 'f1'), '536.095', 4);
    expect(String(encore.corps.motif)).toMatch(/n'a plus que 0,000 à corriger/);
  });

  it('ce que le poste envoie de travers à l\'émission est refusé en le nommant, jamais une erreur 500 (BACK-6)', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients' && String(o.contenu.name).startsWith('Menuiserie'));
    if (!client) throw new Error('client d\'exemple absent');
    const ligne = { label: 'Table en chêne massif', description: '', qty: 2, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 };
    let n = 0;
    const essayer = async (changement: Record<string, unknown>) => {
      const cle = `t${++n}`;
      const doc = { ...brouillon(cle, client.cle), ...changement };
      expect((await e.envoyer([{ collection: 'documents', cle, rang: n, revision: null, contenu: doc }])).statut).toBe(200);
      const r = await appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton, { document: doc, client: client.contenu, revision: 1, rang: n, netAPayer: '1073.190' });
      expect(r.statut).toBe(403);
      return String(r.corps.motif);
    };
    expect(await essayer({ lines: [{ ...ligne, discount: 150 }] })).toBe('La remise de la ligne « Table en chêne massif » va de 0 à 100 % : corrige-la avant d\'émettre.');
    expect(await essayer({ lines: [{ ...ligne, discount: -10 }] })).toMatch(/^La remise de la ligne/);
    expect(await essayer({ lines: [{ ...ligne, vatRate: 150 }] })).toMatch(/porte une TVA de 150 %, un taux qui n'existe pas/);
    expect(await essayer({ lines: [{ ...ligne, vatRate: -19 }] })).toMatch(/porte une TVA de -19 %/);
    expect(await essayer({ lines: [{ ...ligne, qty: { '~n': '1.2345' } }] })).toBe('La quantité de la ligne « Table en chêne massif » (1.2345) n\'est pas un nombre à 3 décimales au plus : corrige-le avant d\'émettre.');
    expect(await essayer({ lines: [{ ...ligne, unitPrice: { '~n': '1.1234567' } }] })).toMatch(/^Le prix de la ligne .* 6 décimales au plus/);
    expect(await essayer({ lines: [{ ...ligne, qty: 999999999, unitPrice: 999999999999 }] })).toMatch(/dépasse ce qu'une pièce peut porter/);
    expect(await essayer({ withholdingRate: 150 })).toMatch(/^Une retenue à la source de 150 % n'existe pas/);
    expect(await essayer({ currency: 'EUR', exchangeRate: '' })).toMatch(/a besoin de son cours/);
    expect(await essayer({ currency: 'EUR', exchangeRate: 0 })).toMatch(/a besoin de son cours/);
    expect(await essayer({ currency: 'XYZ', exchangeRate: 3 })).toBe('La devise « XYZ » n\'est pas connue : choisis-en une de la liste avant d\'émettre.');
    expect(await essayer({ date: '2026-02-31' })).toBe('La date de la pièce (2026-02-31) n\'est pas un jour du calendrier : corrige-la avant d\'émettre.');
    expect(await essayer({ date: 'pas-une-date' })).toMatch(/n'est pas un jour du calendrier/);
    expect(await essayer({ lines: [] })).toBe('Une facture sans ligne ne s\'émet pas.');
    expect((await admin.query(`select count(*)::int n from ventes.piece where entreprise = $1 and statut = 'emise'`, [e.ent])).rows[0].n).toBe(0);
    // Un paiement de cent mille milliards, sur une facture émise : refusé, rien n'est gardé.
    const f = await factureEmise(e, 'f1', brouillon('f1', client.cle), '1073.190');
    const geant = await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: f.revision, contenu: { ...f.contenu, payments: [{ id: 'p1', date: '2026-10-05', amount: { '~n': '99999999999999999' } }] } }]);
    expect(geant.statut).toBe(403);
    expect(String(geant.corps.motif)).toMatch(/^Un paiement de la facture FAC-2026-001 dépasse ce qu'une pièce peut porter/);
  });

  it('l\'avoir s\'émet par le serveur : série AVO, lié à sa facture et scellé avec elle ; refusé sans facture émise ; seulement par sa route', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients' && String(o.contenu.name).startsWith('Menuiserie'));
    if (!client) throw new Error('client d\'exemple absent');
    const f = await factureEmise(e, 'f1', brouillon('f1', client.cle), '1073.190');
    const emettreAvoir = (doc: Record<string, unknown>, netAPayer: string, route = 'emettre-avoir', revision: number | null = null) =>
      appeler('POST', `/entreprises/${e.ent}/dossier-v10/${route}`, e.jeton, { document: doc, client: client.contenu, revision, rang: 1, netAPayer });
    // 1 × 450,500 ; TVA 19 % : 85,595 ; sans timbre : 536,095.
    expect((await emettreAvoir(avoirDe('a1', client.cle, undefined), '536.095')).corps.motif).toBe('Un avoir corrige une facture : indique laquelle.');
    expect((await emettreAvoir(avoirDe('a1', client.cle, 'f9'), '536.095')).corps.motif).toBe('Un avoir ne corrige qu\'une facture émise.');
    // Un avoir ne passe pas par la route de la facture (dont le geste est ouvert au commercial).
    expect((await emettreAvoir(avoirDe('a1', client.cle, 'f1'), '536.095', 'emettre')).statut).toBe(403);
    expect((await admin.query(`select count(*)::int n from ventes.piece where entreprise = $1 and type = 'avoir'`, [e.ent])).rows[0].n).toBe(0);
    const ok = await emettreAvoir(avoirDe('a1', client.cle, 'f1'), '536.095');
    expect(ok).toMatchObject({ statut: 200, corps: { numero: 'AVO-2026-001', contenu: { number: 'AVO-2026-001', status: 'émis', creditOf: 'f1' } } });
    const avoir = (await admin.query(`select numero_texte, corrige, net_a_payer, statut from ventes.piece where entreprise = $1 and type = 'avoir'`, [e.ent])).rows[0];
    expect(avoir).toEqual({ numero_texte: 'AVO-2026-001', corrige: f.piece, net_a_payer: 536095n, statut: 'emise' });
    // La chaîne de la série des avoirs est intègre, et elle scelle la facture corrigée.
    const serie = (await admin.query(`select id from socle.serie where entreprise = $1 and prefixe = 'AVO' and type = 'avoir'`, [e.ent])).rows[0].id as string;
    const proprietaire = (await admin.query('select utilisateur from socle.membre where entreprise = $1', [e.ent])).rows[0].utilisateur;
    const controle = () => enTantQue(pool, proprietaire, (tx) => controler(tx, e.ent, `serie:${serie}`, (o) => relirePourChaine(tx, e.ent, o.id)));
    expect(await controle()).toEqual({ ok: true });
    // La facture corrigée est scellée avec l'avoir : la changer en contournant la base (ses règles
    // tues, comme le ferait une restauration trafiquée) se voit au contrôle de la chaîne.
    const autre = (await factureEmise(e, 'f2', brouillon('f2', client.cle), '1073.190')).piece;
    const avoirId = (await admin.query(`select id from ventes.piece where entreprise = $1 and type = 'avoir'`, [e.ent])).rows[0].id;
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query('update ventes.piece set corrige = $1 where id = $2', [autre, avoirId]);
    await admin.query('commit');
    expect(await controle()).toMatchObject({ ok: false });
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query('update ventes.piece set corrige = $1 where id = $2', [f.piece, avoirId]);
    await admin.query('commit');
    expect(await controle()).toEqual({ ok: true });
    // Émis, il ne change plus de facture ni de motif, et ne s'efface pas.
    const emis = ok.corps.contenu as Record<string, unknown>;
    const changer = (contenu: unknown) => e.envoyer([{ collection: 'documents', cle: 'a1', rang: 1, revision: 1, contenu }]);
    expect((await changer({ ...emis, creditOf: 'f2' })).corps.motif).toBe('L\'avoir AVO-2026-001 est émis : il ne se modifie plus.');
    expect((await changer({ ...emis, creditReason: 'autre chose' })).statut).toBe(403);
    expect((await changer(null)).corps.motif).toBe('L\'avoir AVO-2026-001 est émis : il ne s\'efface jamais.');
    // La facture lue par l'API : l'avoir la crédite, le reste le dit. (1.308.0) Un avoir n'est pas un paiement : rien n'étant
    // reçu, la facture échue est en retard, pas « payée en partie » (décision D6 de docs/avoirs-reglements.md).
    const lue = (await appeler('GET', `/entreprises/${e.ent}/ventes/${f.piece}`, e.jeton)).corps;
    expect(lue.suivi).toMatchObject({ credite: '536.095', reste: '537.095', statut: 'en_retard', avoirs: [{ numero: 'AVO-2026-001', netAPayer: '536.095' }] });
  });

  it('1.81.0 : une pièce négative ne se scelle pas — ni une facture négative, ni un avoir nul ou négatif — et aucun numéro n\'est pris', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients' && String(o.contenu.name).startsWith('Menuiserie'));
    if (!client) throw new Error('client d\'exemple absent');
    // Une facture négative (une remise seule) : refusée, même quand le dinar du timbre rendrait son total positif.
    const remise = { ...brouillon('fn', client.cle), lines: [{ label: 'Remise', description: '', qty: 1, unit: '', unitPrice: { '~n': '-0.5' }, vatRate: 19 }] };
    await e.envoyer([{ collection: 'documents', cle: 'fn', rang: 0, revision: null, contenu: remise }]);
    expect((await appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton, { document: remise, client: client.contenu, revision: 1, rang: 0, netAPayer: '0.405' })).corps.motif)
      // (1.390.95, BACK-4) Le montant s'écrit comme à l'écran.
      .toBe('Cette facture fait −0,595 : une facture négative ne s\'émet pas ; pour rendre de l\'argent, on fait un avoir.');
    await factureEmise(e, 'f1', brouillon('f1', client.cle), '1073.190');
    const emettreAvoir = (doc: Record<string, unknown>, netAPayer: string) =>
      appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre-avoir`, e.jeton, { document: doc, client: client.contenu, revision: null, rang: 1, netAPayer });
    // L'avoir d'une facture de solde : la ligne de l'acompte déduit plus que la ligne corrigée (10 − 24 = −14 HT).
    const negatif = avoirDe('a1', client.cle, 'f1', [{ label: 'Pose', description: '', qty: 1, unit: '', unitPrice: { '~n': '10' }, vatRate: 19 },
      { label: 'Acompte déjà facturé', description: '', qty: 1, unit: '', unitPrice: { '~n': '-24' }, vatRate: 19 }]);
    expect((await emettreAvoir(negatif, '-16.660')).corps.motif).toMatch(/^Cet avoir fait −16,660 : un avoir rend de l'argent, son montant est positif/);
    expect((await emettreAvoir(avoirDe('a1', client.cle, 'f1', [{ label: 'Pose', description: '', qty: 1, unit: '', unitPrice: { '~n': '0' }, vatRate: 19 }]), '0.000')).statut).toBe(403);
    expect((await admin.query(`select count(*)::int n from ventes.piece where entreprise = $1 and type = 'avoir' and statut = 'emise'`, [e.ent])).rows[0].n).toBe(0);
    expect((await admin.query(`select count(*)::int n from socle.compteur c join socle.serie s on s.id = c.serie where s.entreprise = $1 and s.prefixe = 'AVO'`, [e.ent])).rows[0].n).toBe(0);
    // Un vrai avoir passe, et prend le premier numéro de la série.
    expect((await emettreAvoir(avoirDe('a1', client.cle, 'f1'), '536.095')).corps.numero).toBe('AVO-2026-001');
  });

  it('une facture que ses avoirs couvrent en entier se lit « annulée » : c\'est déduit, jamais saisi', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients');
    if (!client) throw new Error('client d\'exemple absent');
    const sansTimbre = { ...brouillon('f1', client.cle), applyStamp: false };
    const f = await factureEmise(e, 'f1', sansTimbre, '1072.190');
    const toutes = [{ label: 'Table en chêne massif', description: '', qty: 2, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 }];
    const r = await appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre-avoir`, e.jeton, { document: avoirDe('a1', client.cle, 'f1', toutes), client: client.contenu, revision: null, rang: 1, netAPayer: '1072.190' });
    expect(r.statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${e.ent}/ventes/${f.piece}`, e.jeton)).corps.suivi).toMatchObject({ reste: '0.000', statut: 'annulee' });
  });

  it('les règlements d\'une facture émise sont tenus par le serveur : ajoutés, modifiés, retirés, chacun avec sa trace ; la retenue naît à chacun', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients');
    if (!client) throw new Error('client d\'exemple absent');
    // Retenue 1,5 % sur 1 072,190 (TTC hors timbre) : 16,083 ; net à payer 1 073,190 − 16,083 = 1 057,107.
    const f = await factureEmise(e, 'f1', { ...brouillon('f1', client.cle), withholdingRate: { '~n': '1.5' } }, '1057.107');
    let revision = f.revision;
    const payer = async (payments: unknown[]) => {
      const r = await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision, contenu: { ...f.contenu, payments } }]);
      if (r.statut === 200) revision = Number((r.corps.revisions as { revision: number }[])[0]?.revision);
      return r;
    };
    const auServeur = async () => (await admin.query(`select ref_v10, rang, date_reglement, montant, mode, revision from ventes.reglement where entreprise = $1 order by rang`, [e.ent])).rows;
    const trace = async () => (await admin.query(`select geste from socle.audit where entreprise = $1 and geste like 'ventes.reglement.%' order by instant, id`, [e.ent])).rows.map((x) => x.geste);
    const suivi = async () => (await appeler('GET', `/entreprises/${e.ent}/ventes/${f.piece}`, e.jeton)).corps.suivi as Record<string, unknown>;

    const p1 = { id: 'p1', date: '2026-10-05', amount: { '~n': '528.554' }, method: 'virement', reference: 'VIR 17' };
    expect((await payer([p1])).statut).toBe(200);
    expect(await auServeur()).toEqual([{ ref_v10: 'p1', rang: 0, date_reglement: '2026-10-05', montant: 528554n, mode: 'virement', revision: 1n }]);
    // 16 083 × 528 554 / 1 057 107 = 8 041,5… : 8,042 de retenue nées de ce règlement.
    expect(await suivi()).toMatchObject({ paye: '528.554', reste: '528.553', statut: 'partielle', retenueOperee: '8.042', reglements: [{ montant: '528.554', retenue: '8.042' }] });

    // Un second règlement ; puis le premier corrigé (le client avait versé 300,000 de plus).
    const p2 = { id: 'p2', date: '2026-10-20', amount: 300, method: 'cheque' };
    expect((await payer([p1, p2])).statut).toBe(200);
    expect((await suivi()).reglements).toMatchObject([{ retenue: '8.042' }, { retenue: '4.564' }]);
    expect((await payer([{ ...p1, amount: { '~n': '228.554' } }, p2])).statut).toBe(200);
    expect(await auServeur()).toMatchObject([{ ref_v10: 'p1', montant: 228554n, revision: 2n }, { ref_v10: 'p2', montant: 300000n, revision: 1n }]);
    // Le premier retiré : le second prend sa place.
    expect((await payer([p2])).statut).toBe(200);
    expect(await auServeur()).toMatchObject([{ ref_v10: 'p2', rang: 0 }]);
    expect(await trace()).toEqual(['ventes.reglement.enregistrer', 'ventes.reglement.enregistrer', 'ventes.reglement.modifier', 'ventes.reglement.supprimer']);
    // Le règlement qui solde prend le reste de la retenue : 16,083 en tout.
    expect((await payer([p2, { id: 'p3', date: '2026-11-02', amount: { '~n': '757.107' }, method: 'virement' }])).statut).toBe(200);
    expect(await suivi()).toMatchObject({ reste: '0.000', statut: 'payee', retenueOperee: '16.083', retenueDue: '16.083' });
    // La liste des factures dit le même reste que la lecture de la facture (une seule fonction).
    expect((await appeler('GET', `/entreprises/${e.ent}/ventes`, e.jeton)).corps.lignes).toMatchObject([{ numero: 'FAC-2026-001', netAPayer: '1057.107', reste: '0.000' }]);

    // Un seul paiement illisible, et rien n'est écrit.
    const avant = await auServeur();
    const refus = async (payments: unknown[]) => (await payer(payments)).corps.motif;
    expect(await refus([p2, { id: 'p4', date: '2026-11-03', amount: 0 }])).toBe('Un paiement de la facture FAC-2026-001 n\'a pas de montant : rien n\'a été enregistré.');
    expect(await refus([p2, { id: 'p4', date: '2026-13-01', amount: 5 }])).toBe('Un paiement de la facture FAC-2026-001 n\'a pas de date valable (avant l\'an 2000 ou à plus d\'un an d\'aujourd\'hui : une faute de frappe ?) : rien n\'a été enregistré.');
    // (1.390.212) Un jour qui n'existe pas mais que Date lit quand même (le 30 février devient le 2 mars).
    expect(await refus([p2, { id: 'p4', date: '2026-02-30', amount: 5 }])).toBe('Un paiement de la facture FAC-2026-001 n\'a pas de date valable (avant l\'an 2000 ou à plus d\'un an d\'aujourd\'hui : une faute de frappe ?) : rien n\'a été enregistré.');
    expect(await refus([p2, { ...p2 }])).toBe('Deux paiements de la facture FAC-2026-001 portent le même identifiant : rien n\'a été enregistré.');
    expect(await refus([p2, { id: 'p4', date: '2026-11-03', amount: { '~n': '1.2345' } }])).toBe('Un paiement en TND se compte à 3 décimales au plus (1.2345) : rien n\'a été enregistré.');
    expect(await auServeur()).toEqual(avant);
  });

  it('un paiement ne se saisit que sur une facture émise ; la base refuse elle-même un règlement ailleurs', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients');
    if (!client) throw new Error('client d\'exemple absent');
    const payeTot = { ...brouillon('f1', client.cle), payments: [{ id: 'p1', date: '2026-10-05', amount: 10 }] };
    expect((await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: payeTot }])).corps.motif)
      .toBe('Un paiement ne s\'enregistre que sur une facture émise : émets-la d\'abord.');
    // Un brouillon au serveur : la base refuse qu'un règlement s'y rattache.
    await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: brouillon('f1', client.cle) }]);
    const proprietaire = (await admin.query('select utilisateur from socle.membre where entreprise = $1', [e.ent])).rows[0].utilisateur;
    const tiers = (await admin.query('select id from socle.tiers where entreprise = $1 limit 1', [e.ent])).rows[0].id;
    const b = (await admin.query(`insert into ventes.piece (entreprise, type, tiers, date_piece, cree_par) values ($1, 'facture', $2, '2026-10-01', $3) returning id`, [e.ent, tiers, proprietaire])).rows[0].id;
    await expect(admin.query(`insert into ventes.reglement (entreprise, piece, rang, date_reglement, montant, mode, cree_par) values ($1, $2, 0, '2026-10-05', 1000, 'virement', $3)`, [e.ent, b, proprietaire]))
      .rejects.toThrow(/un règlement porte sur une facture émise/);
    // Et un avoir ne corrige qu'une facture de son entreprise.
    await expect(admin.query(`insert into ventes.piece (entreprise, type, tiers, date_piece, cree_par, corrige) values ($1, 'devis', $2, '2026-10-01', $3, $4)`, [e.ent, tiers, proprietaire, b]))
      .rejects.toThrow(/corrige_seulement_avoir/);
  });

  // (1.273.0, audit du 04/11/2026, G01) Une facture émise se juge sur ce qu'elle était : renvoyée en devis (sans numéro,
  // sans lignes), elle passait le contrôle, puis s'effaçait comme un devis, sa pièce restée émise au serveur.
  it('G01 : une facture émise ne devient pas un devis, ni autre chose, et ne se glisse pas dans une liste à la racine', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients');
    if (!client) throw new Error('client d\'exemple absent');
    await e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: brouillon('f1', client.cle) }]);
    const emise = (await appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton, { document: brouillon('f1', client.cle), client: client.contenu, revision: 1, rang: 0, netAPayer: '1073.190' })).corps.contenu as Record<string, unknown>;
    const changer = (contenu: unknown) => e.envoyer([{ collection: 'documents', cle: 'f1', rang: 0, revision: 2, contenu }]);
    for (const autre of [{ ...emise, type: 'devis', status: 'brouillon', number: '', lines: [] }, { ...emise, type: 'proforma' }, { ...emise, type: undefined }, 'une chaîne', [emise]]) {
      expect((await changer(autre)).statut).toBe(403);
    }
    // La liste des pièces à la racine : seulement la liste vide que l'écran y écrit.
    expect((await e.envoyer([{ collection: '_racine', cle: 'documents', rang: null, revision: null, contenu: [{ ...emise, lines: [] }] }])).corps.motif)
      .toBe('Les pièces de vente s\'enregistrent une à une, pour que chacune soit contrôlée : rien n\'a été enregistré.');
    expect((await e.envoyer([{ collection: '_racine', cle: 'documents', rang: null, revision: null, contenu: [] }])).statut).toBe(200);
    // Rien n'a bougé : la facture est là, émise, dans le dossier et au serveur.
    expect((await e.lire()).find((o) => o.collection === 'documents' && o.cle === 'f1')?.contenu).toMatchObject({ type: 'facture', number: 'FAC-2026-001', status: 'envoyée' });
    expect((await admin.query(`select count(*)::int n from ventes.piece where entreprise = $1 and statut = 'emise'`, [e.ent])).rows[0].n).toBe(1);
    // Un brouillon, lui, change de nature comme on veut.
    await e.envoyer([{ collection: 'documents', cle: 'f2', rang: 1, revision: null, contenu: brouillon('f2', client.cle) }]);
    expect((await e.envoyer([{ collection: 'documents', cle: 'f2', rang: 1, revision: 1, contenu: { ...brouillon('f2', client.cle), type: 'devis' } }])).statut).toBe(200);
  });

  // (1.275.0, audit G04) La règle de calcul part avec la pièce : la facture neuve (règle 2) s'émet au millime de l'écran, celle
  // d'avant (sans règle) comme la v10 ; émise, sa règle est scellée.
  it('G04 : la remise répartie exactement — la facture en règle 2 s\'émet à son montant, celle d\'avant au sien ; la règle ne change plus', async () => {
    const e = await essai();
    const client = (await e.lire()).find((o) => o.collection === 'clients');
    if (!client) throw new Error('client d\'exemple absent');
    // L'exemple de l'audit : 100 lignes à 0,101 DT, 50 % de remise, TVA 19 %, timbre 1 DT.
    const cent = Array.from({ length: 100 }, (_, i) => ({ label: `Vis ${i + 1}`, description: '', qty: 1, unit: '', unitPrice: { '~n': '0.101' }, vatRate: 19 }));
    const piece = (id: string, regle: object) => ({ ...brouillon(id, client.cle), discountRate: 50, lines: cent, ...regle });
    const emettre = (id: string, regle: object, net: string, rang: number) => appeler('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.jeton, { document: piece(id, regle), client: client.contenu, revision: 1, rang, netAPayer: net });
    await e.envoyer([{ collection: 'documents', cle: 'g2', rang: 0, revision: null, contenu: piece('g2', { calcul: 2 }) }, { collection: 'documents', cle: 'g1', rang: 1, revision: null, contenu: piece('g1', {}) }]);
    // Règle 2 : 5,050 de HT net, 0,960 de TVA (19 % de 5,050), 1 de timbre. La règle de la v10 dirait 7,050 : refusé.
    expect((await emettre('g2', { calcul: 2 }, '7.050', 0)).corps.motif).toMatch(/7,010 DT/);
    const r2 = await emettre('g2', { calcul: 2 }, '7.010', 0);
    expect(r2.statut).toBe(200);
    // Une pièce d'avant (sans règle) : la TVA arrondie ligne à ligne, comme la v10 l'a toujours émise.
    expect((await emettre('g1', {}, '7.050', 1)).statut).toBe(200);
    const regles = (await admin.query(`select ref_v10, calcul from ventes.piece where entreprise = $1 and statut = 'emise' order by ref_v10`, [e.ent])).rows;
    expect(regles).toEqual([{ ref_v10: 'g1', calcul: 1 }, { ref_v10: 'g2', calcul: 2 }]);
    // Émise, sa règle est scellée : la remettre à celle d'avant (ou la retirer) se refuse.
    const emise = r2.corps.contenu as Record<string, unknown>;
    for (const autre of [{ ...emise, calcul: 1 }, { ...emise, calcul: undefined }]) {
      expect((await e.envoyer([{ collection: 'documents', cle: 'g2', rang: 0, revision: 2, contenu: autre }])).statut).toBe(403);
    }
  });

  // (1.273.0, audit G02) Une version écartée est une copie : elle se lit et s'écrit avec les droits de ce qu'elle copie.
  it('G02 : un commercial ne lit pas la paie dans les versions écartées, et n\'efface pas celles qu\'il ne voit pas', async () => {
    const e = await essai();
    const salarie = { at: '2026-10-01T08:00:00.000Z', kind: 'employees', id: 'x', label: 'SALARIE_CONFIDENTIEL', record: { id: 'x', name: 'SALARIE_CONFIDENTIEL', grossSalary: 7345, cin: '01234567', saisies: [{ creancier: 'Banque du Sud', montant: 120 }] } };
    const devis = { at: '2026-10-01T08:00:00.000Z', kind: 'documents', id: 'd9', label: 'DEV-2026-009', record: { id: 'd9', type: 'devis', subject: 'Cuisine' } };
    expect((await e.envoyer([
      { collection: 'conflictArchive', cle: 'a1', rang: 0, revision: null, contenu: salarie },
      { collection: 'conflictArchive', cle: 'a2', rang: 1, revision: null, contenu: devis },
      { collection: '_racine', cle: 'conflictArchive', rang: null, revision: null, contenu: [salarie, devis] },
    ])).statut).toBe(200);
    const email = `commercial-g02-${Date.now()}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: 'Commercial', motDePasse: 'Un-bon-mot-de-passe' });
    const jc = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const invitation = String((await appeler('POST', `/entreprises/${e.ent}/invitations`, e.jeton, { email, roles: ['commercial'] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', jc, { jeton: invitation });
    const lu = await appeler('GET', `/entreprises/${e.ent}/dossier-v10`, jc);
    expect(lu.statut).toBe(200);
    const texte = JSON.stringify(lu.corps);
    for (const secret of ['SALARIE_CONFIDENTIEL', '7345', 'Banque du Sud']) expect(texte).not.toContain(secret);
    // Ce qui copie sa propre part, il le lit.
    const objets = lu.corps.objets as Objet[];
    expect(objets.find((o) => o.collection === 'conflictArchive' && o.cle === 'a2')).toBeTruthy();
    expect(objets.find((o) => o.collection === '_racine' && o.cle === 'conflictArchive')?.contenu).toEqual([devis]);
    // Il n'efface ni ne réécrit la copie d'un salarié ; la liste qu'il renvoie garde ce qu'il ne voyait pas.
    const ecrire = (changements: unknown[]) => appeler('POST', `/entreprises/${e.ent}/dossier-v10`, jc, { changements });
    expect((await ecrire([{ collection: 'conflictArchive', cle: 'a1', rang: 0, revision: 1, contenu: null }])).statut).toBe(403);
    expect((await ecrire([{ collection: 'conflictArchive', cle: 'a3', rang: 2, revision: null, contenu: salarie }])).statut).toBe(403);
    const racine = objets.find((o) => o.collection === '_racine' && o.cle === 'conflictArchive');
    expect((await ecrire([{ collection: '_racine', cle: 'conflictArchive', rang: null, revision: racine?.revision ?? null, contenu: [] }])).statut).toBe(200);
    const proprietaire = (await e.lire()).find((o) => o.collection === '_racine' && o.cle === 'conflictArchive')?.contenu as unknown as { label: string }[];
    expect(proprietaire.map((x) => x.label)).toEqual(['SALARIE_CONFIDENTIEL']);
  });

  it('les droits : une autre entreprise n\'y lit rien ; un commercial n\'y lit et n\'y écrit que sa part (brique 99)', async () => {
    const e = await essai();
    const autre = await essai();
    // Pour qui n'en est pas membre, l'entreprise n'existe pas (03 D3) : 404, pas 403.
    expect((await appeler('GET', `/entreprises/${e.ent}/dossier-v10`, autre.jeton)).statut).toBe(404);
    // Un commercial de l'entreprise : il ouvre le dossier, mais n'écrit pas le catalogue (ses prix sont au responsable).
    const email = `commercial-${Date.now()}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: 'Commercial', motDePasse: 'Un-bon-mot-de-passe' });
    const jc = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const invitation = String((await appeler('POST', `/entreprises/${e.ent}/invitations`, e.jeton, { email, roles: ['commercial'] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', jc, { jeton: invitation });
    expect((await appeler('GET', `/entreprises/${e.ent}/dossier-v10`, jc)).statut).toBe(200);
    expect((await appeler('POST', `/entreprises/${e.ent}/dossier-v10`, jc, { changements: [{ collection: 'catalog', cle: 'x', rang: 0, revision: null, contenu: { id: 'x' } }] })).statut).toBe(403);
  });
});
