// Les reprises dans les livres du serveur, ceux que le cabinet lit (1.390.344 ; essai comptable T3, T16, T35).
// Une gérante démarre SkanFact avec ses comptes auxiliaires (411 + le code du client). Deux chemins, un chiffre :
//   - l'opération diverse de reprise qui nomme la Clinique au 411 et la Droguerie au 401 s'écrit, au serveur, aux comptes
//     auxiliaires 411007 et 401003, comme la v10 ; une opération qui ne nomme qu'un tiers nomme sa fiche (créée au besoin) ;
//   - l'encaissement d'une facture d'avant SkanFact (F-118 de la Clinique, 846,275 DT par virement, puis 1 000 en espèces)
//     s'écrit au serveur : la banque, puis la caisse, contre le client, au même journal, à la même pièce et au même libellé
//     que la v10 ; un règlement annulé quitte le brouillard.

import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import pg from 'pg';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { appliquer, type Changement } from '../../serveur/v10/dossier.ts';
import { ecranDeLaPlateforme, entier, type Societe } from '../moteur/v10.ts';

type LigneJournal = { date: string; journal: string; piece: string; account: string; debit: number; credit: number; label?: string; venteAvant?: string };
const core = ecranDeLaPlateforme('core.js') as { journalEntries: (data: unknown, societe: Societe, periode: object, options: object) => LigneJournal[] };

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
const societe = { currency: 'TND', stampFee: 1, name: 'Papeterie El Amal' } as unknown as Societe;

const clients = [{ id: 'c-oli', name: 'Clinique Les Oliviers', compteAux: '007' }, { id: 'c-cafe', name: 'Café Errachid', compteAux: '002' }];
const fournisseurs = [{ id: 'f-dro', name: 'Droguerie du Sahel', compteAux: '003' }];
const comptes = [{ id: 'bq', kind: 'banque', isDefault: true, opening: 0, name: 'BIAT' }, { id: 'cs', kind: 'caisse', isDefault: false, opening: 0, name: 'Caisse' }];
const reprise = { id: 'od-reprise', date: '2026-12-31', piece: 'OUV-2027', journal: 'OD', label: 'Reprise du bilan au 31/12/2026', lignes: [
  { compte: '411', label: 'Clinique, F-097', debit: 2480.15, credit: 0, tiers: 'Clinique Les Oliviers', tiersId: 'c-oli' },
  { compte: '532', label: 'Banque', debit: 1000.5, credit: 0 },
  { compte: '401', label: 'Droguerie', debit: 0, credit: 733.475, tiers: 'Droguerie du Sahel', tiersId: 'f-dro' },
  { compte: '101', label: 'Capital', debit: 0, credit: 2747.175 }] };
const seule = { id: 'od-seule', date: '2027-01-05', piece: 'OD-2027-001', journal: 'OD', label: 'Créance du Café reprise', lignes: [
  { compte: '411', debit: 312.6, credit: 0, tiers: 'Café Errachid', tiersId: 'c-cafe' }, { compte: '471', debit: 0, credit: 312.6 }] };
const f118 = { id: 'va-118', number: 'F-118', date: '2026-11-12', dueDate: '2026-12-12', clientId: 'c-oli', ttc: 2346.275, reste: 500, paye: false, source: 'saisie', payments: [
  { id: 'r1', date: '2027-01-08', amount: 846.275, method: 'virement', reference: 'VIR 4471', accountId: 'bq' },
  { id: 'r2', date: '2027-01-20', amount: 1000, method: 'especes', reference: '', accountId: 'cs' }] };

// (1.390.345) Le Café règle à la banque la créance reprise ; la Droguerie est payée en espèces de ce qu'on lui devait.
const mouvements = [
  { id: 'mv-cafe', date: '2027-01-10', kind: 'autre-entree', amount: 312.6, accountId: 'bq', method: 'virement', label: 'Le Café règle sa créance reprise', reference: 'VIR 4490', compte: '411', tiersId: 'c-cafe', tiers: 'Café Errachid' },
  { id: 'mv-dro', date: '2027-01-12', kind: 'autre-sortie', amount: 733.475, accountId: 'cs', method: 'especes', label: 'Solde de la Droguerie', reference: '', compte: '401', tiersId: 'f-dro', tiers: 'Droguerie du Sahel' }];
const changements = (): Changement[] => [
  { collection: '_racine', cle: 'auxiliaires', rang: 0, revision: null, contenu: true },
  ...clients.map((c, rang) => ({ collection: 'clients', cle: c.id, rang, revision: null, contenu: c })),
  ...fournisseurs.map((c, rang) => ({ collection: 'suppliers', cle: c.id, rang, revision: null, contenu: c })),
  ...comptes.map((c, rang) => ({ collection: 'accounts', cle: c.id, rang, revision: null, contenu: c })),
  ...[reprise, seule].map((o, rang) => ({ collection: 'ecrituresOD', cle: o.id, rang, revision: null, contenu: encoder(o) })),
  { collection: 'ventesAvant', cle: f118.id, rang: 0, revision: null, contenu: encoder(f118) },
  ...mouvements.map((m, rang) => ({ collection: 'movements', cle: m.id, rang, revision: null, contenu: encoder(m) })),
];
const donnees = (avant = f118) => ({ company: societe, auxiliaires: true, clients, suppliers: fournisseurs, accounts: comptes, documents: [], purchases: [], movements: mouvements,
  ecrituresOD: [reprise, seule], ventesAvant: [avant] });

const tenues = async (e: string, types: string[]) => (await admin.query(`select e.journal, e.date_ecriture::text date, e.piece, e.origine_type, t.ref_v10 tiers, l.compte, l.debit::text debit, l.credit::text credit, l.libelle ligne
  from compta.ecriture e join compta.ligne l on l.ecriture = e.id left join socle.tiers t on t.id = e.tiers
  where e.entreprise = $1 and e.origine_type = any($2) order by e.date_ecriture, e.piece, l.compte`, [e, types])).rows as { journal: string; date: string; piece: string; origine_type: string; tiers: string | null; compte: string; debit: string; credit: string; ligne: string }[];
const cle = (l: { date: string; journal: string; piece: string; compte: string; libelle: string; debit: bigint; credit: bigint }) => `${l.date} ${l.journal} ${l.piece} ${l.compte} ${l.libelle} D${l.debit} C${l.credit}`;
const attendues = (v: LigneJournal[]) => v.map((l) => cle({ date: l.date, journal: l.journal, piece: l.piece, compte: l.account, libelle: l.label ?? '', debit: entier(l.debit, 3) ?? -1n, credit: entier(l.credit, 3) ?? -1n })).sort();
const lues = (t: Awaited<ReturnType<typeof tenues>>) => t.map((l) => cle({ date: l.date, journal: l.journal, piece: l.piece ?? '', compte: l.compte, libelle: l.ligne, debit: BigInt(l.debit), credit: BigInt(l.credit) })).sort();

let proprio = '';
let ent = '';
beforeAll(async () => {
  await admin.connect();
  proprio = (await admin.query(`insert into socle.utilisateur (email, nom) values ('compta-reprise-344@exemple.tn', 'Sana') returning id`)).rows[0].id;
  const org = (await admin.query(`insert into socle.organisation (type, nom) values ('independant', 'Reprise 344') returning id`)).rows[0].id;
  ent = (await admin.query(`insert into socle.entreprise (organisation, raison_sociale) values ($1, 'Papeterie El Amal') returning id`, [org])).rows[0].id;
  await admin.query(`insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, '{proprietaire}')`, [proprio, ent]);
}, 240_000);
// Le dossier s'envoie dans le premier test qui le lit (pas dans `beforeAll`) : une base qui le refuse fait TOMBER le test.
let envoi: Promise<unknown> | null = null;
const pret = () => (envoi ??= enTantQue(pool, proprio, (tx) => appliquer(tx, ent, proprio, changements())));
afterAll(async () => { await admin.end(); await pool.end(); });

describe('les reprises dans les livres du serveur, contre la v10 (1.390.344)', () => {
  it('l\'opération diverse qui nomme ses tiers : leurs comptes auxiliaires, comme la v10 ; seul tiers nommé, sa fiche', async () => {
    await pret();
    const v = core.journalEntries(donnees(), societe, {}, { sections: ['od'] });
    const t = await tenues(ent, ['operation_diverse']);
    expect(lues(t)).toEqual(attendues(v));
    // Le banc a mesuré : les comptes auxiliaires, pas le 411 nu.
    expect(t.filter((l) => l.piece === 'OUV-2027').map((l) => l.compte).sort()).toEqual(['101', '401003', '411007', '532']);
    // Deux tiers sur la reprise : l'écriture n'en nomme aucun ; un seul (le Café) : sa fiche, créée pour elle.
    expect(new Set(t.filter((l) => l.piece === 'OUV-2027').map((l) => l.tiers))).toEqual(new Set([null]));
    expect(new Set(t.filter((l) => l.piece === 'OD-2027-001').map((l) => l.tiers))).toEqual(new Set(['c-cafe']));
  }, 240_000);

  it('l\'encaissement d\'une facture d\'avant : la banque puis la caisse contre le client, comme la v10 ; annulé, il s\'en va', async () => {
    await pret();
    const avant = (v: LigneJournal[]) => v.filter((l) => l.piece === 'F-118');
    const t = await tenues(ent, ['encaissement_avant']);
    expect(lues(t)).toEqual(attendues(avant(core.journalEntries(donnees(), societe, {}, { sections: ['encaissements'] }))));
    expect(t.map((l) => `${l.date} ${l.journal} ${l.compte} ${l.debit}/${l.credit} ${l.tiers}`)).toEqual([
      '2027-01-08 BQ 411007 0/846275 c-oli', '2027-01-08 BQ 532 846275/0 c-oli', '2027-01-20 CA 411007 0/1000000 c-oli', '2027-01-20 CA 54 1000000/0 c-oli']);
    // Le règlement en espèces annulé : il quitte le brouillard ; la v10 ne l'écrit plus non plus.
    const sans = { ...f118, reste: 1500, payments: f118.payments.slice(0, 1) };
    const rev = Number((await admin.query(`select revision from socle.dossier_v10 where entreprise = $1 and collection = 'ventesAvant' and cle = 'va-118'`, [ent])).rows[0].revision);
    await enTantQue(pool, proprio, (tx) => appliquer(tx, ent, proprio, [{ collection: 'ventesAvant', cle: f118.id, rang: 0, revision: rev, contenu: encoder(sans) }]));
    const t2 = await tenues(ent, ['encaissement_avant']);
    expect(lues(t2)).toEqual(attendues(avant(core.journalEntries(donnees(sans), societe, {}, { sections: ['encaissements'] }))));
    expect(t2.map((l) => l.date)).toEqual(['2027-01-08', '2027-01-08']);
  }, 240_000);

  it('(1.390.345) le mouvement qui nomme un client ou un fournisseur : son compte auxiliaire et sa fiche, comme la v10', async () => {
    await pret();
    const t = await tenues(ent, ['mouvement']);
    expect(lues(t)).toEqual(attendues(core.journalEntries(donnees(), societe, {}, { sections: ['tresorerie'] })));
    expect(t.map((l) => `${l.date} ${l.journal} ${l.compte} ${l.debit}/${l.credit} ${l.tiers}`)).toEqual([
      '2027-01-10 BQ 411002 0/312600 c-cafe', '2027-01-10 BQ 532 312600/0 c-cafe', '2027-01-12 CA 401003 733475/0 f-dro', '2027-01-12 CA 54 0/733475 f-dro']);
  }, 240_000);
});
