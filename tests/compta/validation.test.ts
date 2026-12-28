// La validation des livres (brique 35 ; docs/ecritures.md), par le vrai chemin : l'écran de la v10
// enregistre un achat et son règlement ; la comptabilité valide une période. Ce que le serveur
// garantit :
//   - valider donne à chaque écriture de la période son numéro (par journal et par année) et son
//     maillon dans la chaîne des livres, et ferme la période ; jamais l'avenir, jamais à reculons ;
//   - une pièce qui change après la validation ne réécrit pas le passé : l'écriture validée reste,
//     sa contre-passation et la nouvelle s'écrivent au premier jour ouvert ; si rien ne change dans
//     ses montants, rien ne s'écrit ;
//   - la chaîne se contrôle : une ligne retouchée par-dessous la base se voit ;
//   - seuls le propriétaire, l'administrateur et la comptabilité interne valident, même dans la base.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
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
async function personne(prefixe: string) {
  const email = `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prefixe, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  const utilisateur = String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id);
  return { email, jeton, utilisateur };
}
type Objet = { collection: string; cle: string; revision: number };
async function essai() {
  const moi = await personne('validation');
  const ent = String((await appeler('POST', '/entreprises-essai', moi.jeton)).corps.id);
  await appeler('POST', '/moi/code', moi.jeton, { methode: 'application' });
  const lire = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, moi.jeton)).corps.objets as Objet[];
  await lire();
  const envoyer = async (collection: string, cle: string, contenu: unknown, rang: number | null = 0) => {
    const revision = (await lire()).find((o) => o.collection === collection && o.cle === cle)?.revision ?? null;
    return appeler('POST', `/entreprises/${ent}/dossier-v10`, moi.jeton, { changements: [{ collection, cle, rang: contenu === null ? null : rang, revision, contenu }] });
  };
  const inviter = async (role: string) => {
    const p = await personne(role);
    const invitation = String((await appeler('POST', `/entreprises/${ent}/invitations`, moi.jeton, { email: p.email, roles: [role] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', p.jeton, { jeton: invitation });
    await appeler('POST', '/moi/code', p.jeton, { methode: 'application' });
    return p;
  };
  // Les écritures, en clair : « journal date statut numéro | lignes ».
  const ecritures = async () => (await admin.query(`select e.origine_type, e.journal, e.date_ecriture::text date, e.statut, e.numero,
      string_agg(l.compte || ' ' || l.debit || ' ' || l.credit, ' | ' order by l.rang) lignes
    from compta.ecriture e join compta.ligne l on l.ecriture = e.id where e.entreprise = $1
    group by e.id order by e.date_ecriture, e.statut desc, e.rang`, [ent])).rows as { origine_type: string; journal: string; date: string; statut: string; numero: string | null; lignes: string }[];
  const valider = (jusqua: string, jeton = moi.jeton) => appeler('POST', `/entreprises/${ent}/compta/valider`, jeton, { jusqua });
  const cloture = async () => (await appeler('GET', `/entreprises/${ent}/compta/cloture`, moi.jeton)).corps as { jusqua: string | null; controle: { ok: boolean; numero: string | null; motif: string | null } };
  return { ...moi, ent, envoyer, inviter, ecritures, valider, cloture };
}

// 1 000,000 HT à 19 %, 1,000 de frais, retenue 1,5 % de 1 190,000 = 17,850 ; réglé 600,000 le 10/08.
const ligne = (prix: number) => ({ label: 'Papier', qty: 1, unitPrice: prix, vatRate: 19, destination: 'charge', deductible: true });
const achat = (prix: number, x: Record<string, unknown> = {}) => ({
  id: 'a1', kind: 'facture', supplierId: 's1', number: 'FF-1', date: '2026-08-03', currency: 'DT', exchangeRate: 1, fees: 1, withholdingRate: { '~n': '1.5' },
  tvaRecuperable: true, lines: [ligne(prix)], payments: [{ id: 'r1', date: '2026-08-10', amount: 600, method: 'especes' }], ...x,
});
const AC_1000 = '606 1000000 0 | 608 1000 0 | 4366 190000 0 | 401 0 1191000';

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  declarerGestesCompta();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesCompta(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('la validation des livres', () => {
  // 1.390.459 — l'onglet « Cabinet » de la Comptabilité : où en est le cabinet, mois par mois.
  it('les livres mois par mois disent ce qui attend, ce qui est validé et le jour à Tunis ; qui ne lit pas les livres ne les a pas', async () => {
    const e = await essai();
    const mois = async (q = '', jeton = e.jeton) => appeler('GET', `/entreprises/${e.ent}/compta/mois${q}`, jeton);
    expect((await mois()).corps).toEqual({ mois: [] });
    await e.envoyer('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' });
    // Août : l'achat et son règlement ; septembre : un second achat.
    await e.envoyer('purchases', 'a1', achat(1000));
    await e.envoyer('purchases', 'a2', achat(300, { id: 'a2', number: 'FF-2', date: '2026-09-02', payments: [] }));
    expect((await mois()).corps).toEqual({ mois: [{ mois: '2026-08', validees: 0, brouillard: 2, valideeLe: null }, { mois: '2026-09', validees: 0, brouillard: 1, valideeLe: null }] });
    // Validé jusqu'au 5 août : l'achat, pas le règlement du 10. Puis tout août ; le jour est celui de Tunis (à 23 h 30 à Greenwich, c'est demain).
    expect((await e.valider('2026-08-05')).statut).toBe(200);
    expect((await mois()).corps.mois).toMatchObject([{ mois: '2026-08', validees: 1, brouillard: 1 }, { mois: '2026-09', validees: 0, brouillard: 1 }]);
    expect((await e.valider('2026-08-31')).statut).toBe(200);
    await admin.query('set session_replication_role = replica');
    await admin.query("update compta.ecriture set validee_le = '2026-09-17T23:30:00Z' where entreprise = $1 and statut = 'validee' and date_ecriture > '2026-08-05'", [e.ent]);
    await admin.query("update compta.ecriture set validee_le = '2026-09-02T10:00:00Z' where entreprise = $1 and statut = 'validee' and date_ecriture <= '2026-08-05'", [e.ent]);
    await admin.query('set session_replication_role = origin');
    const aout = { mois: '2026-08', validees: 2, brouillard: 0, valideeLe: '2026-09-18' };
    expect((await mois()).corps.mois).toEqual([aout, { mois: '2026-09', validees: 0, brouillard: 1, valideeLe: null }]);
    // Entre deux jours ; un jour qui n'en est pas un, ou une fin avant le début, se refusent.
    expect((await mois('?du=2026-08-01&au=2026-08-31')).corps.mois).toEqual([aout]);
    expect((await mois('?du=2026-09-01')).corps.mois).toMatchObject([{ mois: '2026-09' }]);
    expect((await mois('?du=2026-02-30')).corps.champ).toBe('du');
    expect((await mois('?du=2026-09-01&au=2026-08-01')).corps.champ).toBe('au');
    // Qui lit les livres les a ; qui ne les lit pas, non ; la voisine non plus.
    expect((await mois('', (await e.inviter('lecture')).jeton)).corps.mois).toHaveLength(2);
    expect((await mois('', (await e.inviter('commercial')).jeton)).statut).toBe(403);
    const voisine = await essai();
    expect((await mois('', voisine.jeton)).statut).toBeGreaterThanOrEqual(403);
    expect((await appeler('GET', `/entreprises/${voisine.ent}/compta/mois`, voisine.jeton)).corps).toEqual({ mois: [] });
  });

  it('valider numérote et ferme la période ; une pièce changée ensuite se contre-passe au premier jour ouvert ; retirée, elle se contre-passe entière', async () => {
    const e = await essai();
    expect((await e.envoyer('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' })).statut).toBe(200);
    expect((await e.envoyer('purchases', 'a1', achat(1000))).statut).toBe(200);
    const REGLEMENT = '401 609129 0 | 54 0 600000 | 4352 0 9129';
    expect((await e.ecritures()).map((x) => x.lignes)).toEqual([AC_1000, REGLEMENT]);

    // Valider jusqu'au 5 août : l'achat prend son numéro ; le règlement du 10 reste en brouillard.
    const v = await e.valider('2026-08-05');
    expect(v.statut, JSON.stringify(v.corps)).toBe(200);
    expect(v.corps.validees).toBe(1);
    expect(await e.ecritures()).toEqual([
      { origine_type: 'achat', journal: 'AC', date: '2026-08-03', statut: 'validee', numero: 'AC-2026-000001', lignes: AC_1000 },
      { origine_type: 'reglement_fournisseur', journal: 'CA', date: '2026-08-10', statut: 'brouillard', numero: null, lignes: REGLEMENT },
    ]);
    expect(await e.cloture()).toMatchObject({ jusqua: '2026-08-05', controle: { ok: true } });
    // Jamais à reculons, jamais l'avenir, jamais un jour qui n'en est pas un.
    const recul = await e.valider('2026-08-04');
    expect(recul.statut).toBe(403);
    expect(String(recul.corps.motif)).toContain('05/08/2026');
    expect((await e.valider('2099-01-31')).corps.motif).toMatch(/pas finie/);
    expect((await e.valider('2026-02-30')).statut).toBe(400);

    // Changer ce qui n'entre pas dans les montants (l'objet de l'achat) : rien ne s'écrit.
    expect((await e.envoyer('purchases', 'a1', achat(1000, { subject: 'Rames A4' }))).statut).toBe(200);
    expect((await e.ecritures()).map((x) => `${x.origine_type} ${x.statut}`)).toEqual(['achat validee', 'reglement_fournisseur brouillard']);

    // Le prix corrigé à 1 200,000 : l'écriture validée reste ; sa contre-passation et la nouvelle
    // s'écrivent au 6 août, premier jour ouvert ; la retenue du règlement devient
    // 21,420 × 600 / 1 407,580 = 9,131.
    expect((await e.envoyer('purchases', 'a1', achat(1200))).statut).toBe(200);
    const AC_1200 = '606 1200000 0 | 608 1000 0 | 4366 228000 0 | 401 0 1429000';
    const CP_1000 = '606 0 1000000 | 608 0 1000 | 4366 0 190000 | 401 1191000 0';
    const REGLEMENT_1200 = '401 609131 0 | 54 0 600000 | 4352 0 9131';
    expect((await e.ecritures()).map((x) => `${x.origine_type} ${x.date} ${x.statut} ${x.lignes}`)).toEqual([
      `achat 2026-08-03 validee ${AC_1000}`,
      `contre_passation 2026-08-06 brouillard ${CP_1000}`,
      `achat 2026-08-06 brouillard ${AC_1200}`,
      `reglement_fournisseur 2026-08-10 brouillard ${REGLEMENT_1200}`,
    ]);
    // Réécrite encore (un autre changement), la famille ne double rien.
    expect((await e.envoyer('purchases', 'a1', achat(1200, { subject: 'Rames A3' }))).statut).toBe(200);
    expect((await e.ecritures()).length).toBe(4);

    // Valider le mois : les numéros se suivent, par journal ; la chaîne tient.
    expect((await e.valider('2026-08-31')).corps.validees).toBe(3);
    expect((await e.ecritures()).map((x) => `${x.origine_type} ${x.numero}`)).toEqual([
      'achat AC-2026-000001', 'contre_passation AC-2026-000002', 'achat AC-2026-000003', 'reglement_fournisseur CA-2026-000001',
    ]);
    expect((await e.cloture()).controle).toEqual({ ok: true, numero: null, motif: null });

    // Un achat daté dans la période close s'écrit au premier jour ouvert.
    expect((await e.envoyer('purchases', 'a2', { ...achat(100), id: 'a2', number: 'FF-2', date: '2026-08-20', payments: [], withholdingRate: 0, fees: 0 }, 1)).statut).toBe(200);
    expect((await e.ecritures()).filter((x) => x.statut === 'brouillard').map((x) => `${x.origine_type} ${x.date}`)).toEqual(['achat 2026-09-01']);

    // L'achat FF-1 retiré : ce qui compte encore de lui (la nouvelle écriture et le règlement) se
    // contre-passe au 1er septembre ; l'ancienne, déjà contre-passée et validée, ne bouge pas.
    expect((await e.envoyer('purchases', 'a1', null)).statut).toBe(200);
    const apres = await e.ecritures();
    expect(apres.filter((x) => x.statut === 'brouillard').map((x) => `${x.origine_type} ${x.date} ${x.lignes}`).sort()).toEqual([
      'achat 2026-09-01 606 100000 0 | 4366 19000 0 | 401 0 119000',
      `contre_passation 2026-09-01 606 0 1200000 | 608 0 1000 | 4366 0 228000 | 401 1429000 0`,
      'contre_passation 2026-09-01 401 0 609131 | 54 600000 0 | 4352 9131 0',
    ].sort());
    // FF-1 ne pèse plus rien : chaque compte, sans FF-2, revient à zéro.
    const soldes = (await admin.query(`select l.compte, sum(l.debit - l.credit)::text solde from compta.ligne l join compta.ecriture e on e.id = l.ecriture
      where e.entreprise = $1 and not (e.origine_type = 'achat' and e.date_ecriture = '2026-09-01') group by l.compte having sum(l.debit - l.credit) <> 0`, [e.ent])).rows;
    expect(soldes).toEqual([]);
  });

  it('la chaîne des livres se contrôle : une ligne retouchée par-dessous la base se voit', async () => {
    const e = await essai();
    await e.envoyer('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' });
    await e.envoyer('purchases', 'a1', achat(1000));
    expect((await e.valider('2026-08-31')).corps.validees).toBe(2);
    expect((await e.cloture()).controle.ok).toBe(true);
    // Par-dessous : les déclencheurs coupés (ce que seul un administrateur de la base peut faire).
    await admin.query('begin');
    await admin.query(`set local session_replication_role = replica`);
    await admin.query(`update compta.ligne set debit = debit + 1 where entreprise = $1 and compte = '606'`, [e.ent]);
    await admin.query('commit');
    expect((await e.cloture()).controle).toEqual({ ok: false, numero: 'AC-2026-000001', motif: 'contenu changé depuis la validation' });
  });

  it('valider : le propriétaire, l\'administrateur, la comptabilité interne ; ni le commercial ni la lecture, même dans la base', async () => {
    const e = await essai();
    await e.envoyer('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' });
    await e.envoyer('purchases', 'a1', achat(1000));
    const commercial = await e.inviter('commercial');
    const lecture = await e.inviter('lecture');
    const compta = await e.inviter('comptabilite_interne');
    const refus = await e.valider('2026-08-05', commercial.jeton);
    expect(refus.statut).toBe(403);
    // Le refus dit qui peut valider : les personnes de l'entreprise qui en ont le rôle.
    expect((refus.corps.qui as { roles: string[] }[]).flatMap((q) => q.roles).sort()).toEqual(['comptabilite_interne', 'proprietaire']);
    expect((await e.valider('2026-08-05', lecture.jeton)).statut).toBe(403);
    // La base refuse aussi, sans passer par la porte.
    await expect(enTantQue(pool, commercial.utilisateur, (tx) => tx.query('select compta.valider($1, $2::date)', [e.ent, '2026-08-05'])))
      .rejects.toThrow(/réservé au propriétaire/);
    expect((await admin.query(`select count(*)::int n from compta.ecriture where entreprise = $1 and statut = 'validee'`, [e.ent])).rows[0].n).toBe(0);
    const ok = await e.valider('2026-08-05', compta.jeton);
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);
    expect(ok.corps.validees).toBe(1);
  });

  // (1.124.0) La carte « Ce mois-ci » de « Mon comptable » : ce que le cabinet a validé du mois, ce qui attend au
  // brouillard, et le jour de la dernière validation (jour de Tunis).
  it('le résumé d\'un mois : validées, au brouillard, le jour de la dernière validation ; rien hors du mois ; la lecture le lit', async () => {
    const e = await essai();
    await e.envoyer('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' });
    await e.envoyer('purchases', 'a1', achat(1000));
    const resume = async (du: string, au: string, jeton = e.jeton) => appeler('GET', `/entreprises/${e.ent}/compta/resume?du=${du}&au=${au}`, jeton);
    expect((await resume('2026-08-01', '2026-08-31')).corps).toEqual({ validees: 0, brouillard: 2, valideeLe: null, ventes: 0, achats: 1, sansJustificatif: 1, tvaSansJustificatif: '190.000' });
    await e.valider('2026-08-05');
    const aujourdhui = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date());
    expect((await resume('2026-08-01', '2026-08-31')).corps).toEqual({ validees: 1, brouillard: 1, valideeLe: aujourdhui, ventes: 0, achats: 1, sansJustificatif: 1, tvaSansJustificatif: '190.000' });
    // Les bornes comptent : le 10 août seul (le règlement), et juillet, vide.
    expect((await resume('2026-08-10', '2026-08-10')).corps).toEqual({ validees: 0, brouillard: 1, valideeLe: null, ventes: 0, achats: 0, sansJustificatif: 0, tvaSansJustificatif: '0.000' });
    expect((await resume('2026-07-01', '2026-07-31')).corps).toEqual({ validees: 0, brouillard: 0, valideeLe: null, ventes: 0, achats: 0, sansJustificatif: 0, tvaSansJustificatif: '0.000' });
    const lecture = await e.inviter('lecture');
    expect((await resume('2026-08-01', '2026-08-31', lecture.jeton)).corps).toMatchObject({ validees: 1, brouillard: 1 });
    expect((await resume('2026-08-01', '2026-02-30')).statut).toBe(400);
  });

  // (1.125.0) L'écriture née d'un achat dit si l'achat porte un justificatif : oui ou non, rien d'autre ; la base ne le
  // dit qu'à qui lit les livres de l'entreprise (points 7 et 8 de la revue du mois d'un client).
  it('une écriture d\'achat dit si l\'achat a un justificatif, oui ou non ; la base ne le dit qu\'à qui lit les livres', async () => {
    const e = await essai();
    await e.envoyer('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' });
    await e.envoyer('purchases', 'a1', achat(1000));
    const lire = async () => ((await appeler('GET', `/entreprises/${e.ent}/compta/ecritures`, e.jeton)).corps.ecritures as { journal: string; justificatif: boolean | null }[])
      .map((x) => `${x.journal} ${x.justificatif}`);
    // L'achat sans pièce jointe : non ; son règlement (une écriture qui n'est pas un achat) : on ne dit rien.
    expect(await lire()).toEqual(['AC false', 'CA null']);
    // Une liste de pièces jointes vide : toujours non.
    await e.envoyer('purchases', 'a1', achat(1000, { attachments: [] }));
    expect(await lire()).toEqual(['AC false', 'CA null']);
    const r = await e.envoyer('purchases', 'a1', achat(1000, { attachments: [{ name: 'facture-papier.pdf', file: 'f1', size: 1200, date: '2026-08-03' }] }));
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    expect(await lire()).toEqual(['AC true', 'CA null']);
    const tout = JSON.stringify((await appeler('GET', `/entreprises/${e.ent}/compta/ecritures`, e.jeton)).corps);
    expect(tout).not.toContain('facture-papier');
    // Une personne d'une autre entreprise, en appelant la base elle-même : rien.
    const autre = await personne('autre');
    const pieces = (await admin.query(`select origine from compta.ecriture where entreprise = $1 and origine_type = 'achat'`, [e.ent])).rows.map((x) => x.origine as string);
    expect(pieces.length).toBe(1);
    const vu = await enTantQue(pool, autre.utilisateur, (tx) => tx.query('select * from compta.achats_justifies($1, $2::uuid[])', [e.ent, pieces]));
    expect(vu.rows).toEqual([]);
    const moi = await enTantQue(pool, e.utilisateur, (tx) => tx.query('select justifie from compta.achats_justifies($1, $2::uuid[])', [e.ent, pieces]));
    expect(moi.rows).toEqual([{ justifie: true }]);
  });

  // (1.135.0) Le justificatif lui-même, pour qui lit les livres : ceux de la pièce d'où naît l'écriture, rien d'autre ; la
  // base le redit (0174). Le cabinet sous mandat passe par la même porte (tests/web/mois-client.test.ts).
  it('les justificatifs d\'une écriture : ceux de son achat, octet pour octet ; ni un autre fichier, ni un règlement, ni une autre personne', async () => {
    const e = await essai();
    await e.envoyer('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' });
    const deposer = async (nom: string, octets: Buffer) => String((await admin.query(
      `insert into socle.piece_jointe (entreprise, nom, type, taille, contenu, empreinte, depose_par) values ($1, $2, 'application/pdf', $3, $4, repeat('a', 64), $5) returning id`,
      [e.ent, nom, octets.length, octets, e.utilisateur])).rows[0].id);
    const pdf = Buffer.from('%PDF-1.4 facture papier 12,600');
    const joint = await deposer('facture-papier.pdf', pdf);
    const ailleurs = await deposer('devis-signe.pdf', Buffer.from('%PDF-1.4 un autre fichier'));
    const r = await e.envoyer('purchases', 'a1', achat(1000, { attachments: [{ name: 'facture-papier.pdf', file: joint, size: pdf.length, date: '2026-08-03' }] }));
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const ecritures = (await appeler('GET', `/entreprises/${e.ent}/compta/ecritures`, e.jeton)).corps.ecritures as { id: string; journal: string }[];
    const ac = ecritures.find((x) => x.journal === 'AC')?.id ?? '';
    const ca = ecritures.find((x) => x.journal === 'CA')?.id ?? '';
    const liste = async (ecriture: string, jeton = e.jeton) => appeler('GET', `/entreprises/${e.ent}/compta/ecritures/${ecriture}/justificatifs`, jeton);
    expect((await liste(ac)).corps.justificatifs).toEqual([{ fichier: joint, nom: 'facture-papier.pdf', type: 'application/pdf', taille: pdf.length }]);
    expect((await liste(ca)).corps.justificatifs).toEqual([]);
    const lu = await appeler('GET', `/entreprises/${e.ent}/compta/ecritures/${ac}/justificatifs/${joint}`, e.jeton);
    expect(lu.statut).toBe(200);
    expect(Buffer.from(String(lu.corps.contenu), 'base64').equals(pdf)).toBe(true);
    expect(lu.corps).toMatchObject({ nom: 'facture-papier.pdf', type: 'application/pdf' });
    // Un fichier de l'entreprise qui n'est pas joint à cette pièce, par cette écriture : introuvable.
    expect((await appeler('GET', `/entreprises/${e.ent}/compta/ecritures/${ac}/justificatifs/${ailleurs}`, e.jeton)).statut).toBe(404);
    expect((await appeler('GET', `/entreprises/${e.ent}/compta/ecritures/${ca}/justificatifs/${joint}`, e.jeton)).statut).toBe(404);
    // Une autre personne : la porte ne connaît pas l'entreprise, et la base, appelée elle-même, ne rend rien.
    const autre = await personne('autre');
    expect((await liste(ac, autre.jeton)).statut).toBe(404);
    expect((await enTantQue(pool, autre.utilisateur, (tx) => tx.query('select * from compta.justificatifs_ecriture($1, $2)', [e.ent, ac]))).rows).toEqual([]);
    expect((await enTantQue(pool, autre.utilisateur, (tx) => tx.query('select * from compta.justificatif_ecriture($1, $2, $3)', [e.ent, ac, joint]))).rows).toEqual([]);
  });
});
