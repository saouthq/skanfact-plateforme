// Les mouvements libres de la trésorerie tenus par le serveur (1.79.0 ; docs/ecritures.md, « Les mouvements de
// trésorerie »). Deux chemins, un chiffre : les mouvements de l'exemple de cinq ans, et ceux qui piègent (chaque nature,
// une contrepartie choisie, un virement banque → caisse, un virement dont le départ a disparu, un virement d'un compte
// vers lui-même, un salaire d'un mois avec et sans bulletin, un montant à trois décimales, un montant négatif), enregistrés
// comme l'écran les envoie : la v10 les écrit (`journalEntries`, partie « tresorerie ») ; le serveur écrit les mêmes
// lignes, pièce, journal, compte et libellé compris. Un mouvement supprimé quitte le brouillard.

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import pg from 'pg';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { appliquer, type Changement } from '../../serveur/v10/dossier.ts';
import { demo, ecranDeLaPlateforme, entier, exiger, v10, type Societe } from '../moteur/v10.ts';

type LigneJournal = { date: string; journal: string; piece: string; account: string; debit: number; credit: number; label?: string };
type Mouvement10 = { id: string; date: string; kind: string; amount: number; accountId?: string; versAccountId?: string; compte?: string; label?: string; reference?: string; method?: string };
type Reglages = Record<string, unknown>;
type Salarie10 = { id: string; [k: string]: unknown };
type Bulletin10 = { id: string; employeeId: string; year: number; month: number; computed?: Record<string, unknown>; [k: string]: unknown };
const core = exiger('../../banc/v10/core.js') as {
  journalEntries: (data: unknown, societe: Societe, periode: object, options: object) => LigneJournal[];
  payrollSettings: (d: unknown) => Reglages;
};
const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: Salarie10, i: unknown, s: Reglages) => Record<string, unknown> };
const ecranCore = ecranDeLaPlateforme('core.js') as { compteAvantDepart: (d: unknown, id: string, mode: string, date: string) => { id: string } | null };

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const donnees = demo.buildDemoData({ ...v10.DEFAULT_COMPANY }, '2026-09-28') as unknown as {
  company: Societe; accounts: { id: string; name: string; kind: string; isDefault?: boolean }[]; movements: Mouvement10[];
  employees: Salarie10[]; payslips: Bulletin10[];
};
const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
const nouveaux = <T extends { id: string }>(collection: string, objets: T[]): Changement[] =>
  objets.map((o, rang) => ({ collection, cle: o.id, rang, revision: null, contenu: encoder(o) }));

// Les comptes de l'exemple, et ceux qui piègent.
const banque = donnees.accounts.find((a) => a.kind !== 'caisse')?.id ?? '';
const caisse = { id: 'caisse-test', name: 'Caisse du comptoir', kind: 'caisse', opening: 0 };
const moisAvecBulletin = donnees.payslips.map((b) => `${b.year}-${String(b.month).padStart(2, '0')}`).sort()[0] ?? '2022-01';
const pieges: Mouvement10[] = [
  { id: 'p-banque', date: '2026-09-03', kind: 'banque', amount: 7.125, accountId: banque, method: 'virement' },
  { id: 'p-impot', date: '2026-09-04', kind: 'impot', amount: 410.05, accountId: banque, reference: 'QUIT-77', method: 'virement' },
  { id: 'p-tva', date: '2026-09-05', kind: 'impot', amount: 1234.567, accountId: banque, compte: '4365', label: 'TVA d\'août', method: 'virement' },
  { id: 'p-retrait', date: '2026-09-06', kind: 'retrait', amount: 300, accountId: caisse.id, method: 'especes' },
  { id: 'p-emprunt', date: '2026-09-07', kind: 'emprunt', amount: 875.5, accountId: banque, method: 'virement' },
  { id: 'p-sortie', date: '2026-09-08', kind: 'autre-sortie', amount: 0.1, accountId: caisse.id, compte: '658', method: 'especes' },
  { id: 'p-apport', date: '2026-09-09', kind: 'apport', amount: 2500, accountId: banque, method: 'virement' },
  { id: 'p-pret', date: '2026-09-10', kind: 'pret', amount: 10000, accountId: banque, method: 'virement' },
  { id: 'p-entree', date: '2026-09-11', kind: 'autre-entree', amount: 0.05, accountId: caisse.id, compte: '758', method: 'especes' },
  { id: 'p-negatif', date: '2026-09-12', kind: 'banque', amount: -3.2, accountId: banque, method: 'virement' },
  { id: 'p-vers-caisse', date: '2026-09-13', kind: 'virement', amount: 600, accountId: banque, versAccountId: caisse.id, method: 'virement' },
  { id: 'p-sans-depart', date: '2026-09-14', kind: 'virement', amount: 150, accountId: 'compte-supprime', versAccountId: caisse.id, method: 'virement' },
  { id: 'p-vers-soi', date: '2026-09-15', kind: 'virement', amount: 99, accountId: banque, versAccountId: banque, method: 'virement' },
  { id: 'p-salaire-sans', date: '2019-03-28', kind: 'salaire', amount: 1450.75, accountId: banque, method: 'virement' },
  { id: 'p-salaire-avec', date: `${moisAvecBulletin}-28`, kind: 'salaire', amount: 980, accountId: banque, method: 'virement' },
  { id: 'p-nul', date: '2026-09-16', kind: 'banque', amount: 0, accountId: banque, method: 'virement' },
];
const tousLesMouvements = [...donnees.movements, ...pieges];

let proprio = '';
let ent = '';
beforeAll(async () => {
  await admin.connect();
  proprio = (await admin.query(`insert into socle.utilisateur (email, nom) values ('compta-mouvements@exemple.tn', 'Compta') returning id`)).rows[0].id;
  const org = (await admin.query(`insert into socle.organisation (type, nom) values ('independant', 'Exemple v10') returning id`)).rows[0].id;
  ent = (await admin.query(`insert into socle.entreprise (organisation, raison_sociale) values ($1, 'Exemple des mouvements') returning id`, [org])).rows[0].id;
  await admin.query(`insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, '{proprietaire}')`, [proprio, ent]);
  // Les bulletins de l'exemple, figés comme l'écran de la plateforme les fige (leurs mois disent le compte d'un salaire).
  const reglages = core.payrollSettings(donnees);
  for (const p of donnees.payslips) p.computed = ecran.computePayslip(donnees.employees.find((x) => x.id === p.employeeId) as Salarie10, p, reglages);
}, 240_000);
let enregistre: Promise<unknown> | null = null;
const exemple = () => (enregistre ??= enTantQue(pool, proprio, (tx) => appliquer(tx, ent, proprio, [
  ...nouveaux('accounts', [...donnees.accounts, caisse]), ...nouveaux('employees', donnees.employees), ...nouveaux('payslips', donnees.payslips),
  ...nouveaux('movements', tousLesMouvements),
])));
afterAll(async () => { await admin.end(); await pool.end(); });

const tenues = async () => (await admin.query(`select e.journal, e.date_ecriture::text date, e.piece, e.libelle, e.statut, l.compte, l.debit::text debit, l.credit::text credit, l.libelle ligne
  from compta.ecriture e join compta.ligne l on l.ecriture = e.id where e.entreprise = $1 and e.origine_type = 'mouvement' order by e.date_ecriture, e.piece, l.compte`, [ent])).rows;
const cleDe = (l: { date: string; journal: string; piece: string; compte: string; libelle: string; debit: bigint; credit: bigint }) =>
  `${l.date} ${l.journal} ${l.piece} ${l.compte} ${l.libelle} D${l.debit} C${l.credit}`;

describe('les mouvements de trésorerie, tenus par le serveur, contre la v10', () => {
  it('chaque mouvement : le même journal, la même pièce, les mêmes comptes, libellés et montants que la v10', async () => {
    await exemple();
    const donneesV10 = { ...donnees, accounts: [...donnees.accounts, caisse], movements: tousLesMouvements };
    const v = core.journalEntries(donneesV10, donnees.company, {}, { sections: ['tresorerie'] });
    // (1.356.0) Le solde de départ d'un compte est une famille à part, au compte d'attente là où la v10 écrit l'à-nouveau :
    // il a son test plus bas.
    const t = (await tenues()).filter((l) => l.piece !== 'OUVERTURE');
    // (1.357.7) Un mouvement daté avant le solde de départ de son compte y est déjà compris (le salaire sans bulletin de
    // 2019, avant le départ du compte de l'exemple) : la v10 figée l'écrit à la banque, le serveur au compte d'attente où
    // arrive le solde de départ, en opération diverse (tests/moteur/emprunt-1357.test.ts). Le reste ne change pas.
    const avantDepart = new Set(tousLesMouvements.filter((m) => m.kind !== 'virement' && ecranCore.compteAvantDepart(donneesV10, m.accountId ?? '', m.method ?? '', m.date)).map((m) => m.id));
    expect([...avantDepart]).toEqual(['p-salaire-sans']);
    const tresorerieV10 = new Set(['532', '54']);
    const v2 = v.map((l) => (avantDepart.has(String((l as { docId?: string }).docId)) ? { ...l, journal: 'OD', account: tresorerieV10.has(l.account) ? '471' : l.account } : l));
    const attendu = v2.map((l) => cleDe({ date: l.date, journal: l.journal, piece: l.piece, compte: l.account, libelle: l.label ?? '', debit: entier(l.debit, 3) ?? -1n, credit: entier(l.credit, 3) ?? -1n })).sort();
    const tenu = t.map((l) => cleDe({ date: l.date, journal: l.journal, piece: l.piece ?? '', compte: l.compte, libelle: l.ligne, debit: BigInt(l.debit), credit: BigInt(l.credit) })).sort();
    expect(tenu).toEqual(attendu);
    // Le banc a mesuré quelque chose : l'exemple, et chaque piège.
    expect(t.length).toBeGreaterThan(100);
    const lignes = (piece: string) => t.filter((l) => l.piece === piece).map((l) => `${l.journal} ${l.compte} ${l.debit}/${l.credit}`).sort();
    expect(lignes('QUIT-77')).toEqual(['BQ 434 410050/0', 'BQ 532 0/410050']);
    expect(t.filter((l) => l.ligne === 'TVA d\'août').map((l) => `${l.compte} ${l.debit}/${l.credit}`).sort()).toEqual(['4365 1234567/0', '532 0/1234567']);
    expect(t.some((l) => l.compte === '658' && l.debit === '100') && t.some((l) => l.compte === '758' && l.credit === '50')).toBe(true);
    // Le virement vers la caisse : 54 au débit, 532 au crédit, au journal de la banque ; le départ disparu : 471.
    expect(t.filter((l) => l.ligne === 'Virement vers Caisse du comptoir').map((l) => `${l.journal} ${l.compte} ${l.debit}/${l.credit}`).sort()).toEqual(['BQ 532 0/600000', 'BQ 54 600000/0']);
    expect(t.filter((l) => l.ligne.includes('compte de départ supprimé')).map((l) => `${l.journal} ${l.compte} ${l.debit}/${l.credit}`).sort()).toEqual(['CA 471 0/150000', 'CA 54 150000/0']);
    expect(t.some((l) => l.debit === '99000' || l.credit === '99000')).toBe(false);
    // Le salaire d'un mois sans bulletin : 640 ; avec un bulletin : 425 ; le montant négatif garde son sens.
    expect(t.some((l) => l.date === '2019-03-28' && l.compte === '640' && l.debit === '1450750')).toBe(true);
    expect(t.some((l) => l.date === `${moisAvecBulletin}-28` && l.compte === '425' && l.debit === '980000')).toBe(true);
    expect(t.some((l) => l.date === '2026-09-12' && l.compte === '627' && l.debit === '3200')).toBe(true);
    expect(t.every((l) => l.statut === 'brouillard')).toBe(true);
  }, 240_000);

  it('un mouvement corrigé se réécrit ; supprimé, il quitte le brouillard', async () => {
    await exemple();
    const rev = async (cle: string) => Number((await admin.query(`select revision from socle.dossier_v10 where entreprise = $1 and collection = 'movements' and cle = $2`, [ent, cle])).rows[0].revision);
    const frais = pieges[0] as Mouvement10;
    await enTantQue(pool, proprio, async (tx) => appliquer(tx, ent, proprio, [{ collection: 'movements', cle: frais.id, rang: 0, revision: await rev(frais.id), contenu: encoder({ ...frais, amount: 8.5 }) }]));
    expect((await tenues()).filter((l) => l.date === frais.date && l.compte === '627').map((l) => l.debit)).toEqual(['8500']);
    await enTantQue(pool, proprio, async (tx) => appliquer(tx, ent, proprio, [{ collection: 'movements', cle: frais.id, rang: 0, revision: await rev(frais.id), contenu: null }]));
    expect((await tenues()).filter((l) => l.date === frais.date && l.compte === '627')).toEqual([]);
  }, 240_000);
});

// (1.356.0) Le solde de départ d'un compte de trésorerie arrive au Cabinet : la caisse de la boulangerie, ouverte le 11/11 avec
// 50 DT de fond, valait 51,900 DT chez Sarra et 1,900 DT dans le livre du cabinet. Au brouillard, contre le compte d'attente
// (ce que ce solde représente se décide au cabinet) ; jamais pour un compte ouvert avant le premier jour du livre (il est dans
// les soldes d'ouverture repris) ; un découvert change de colonne.
describe('le solde de départ d\'un compte de trésorerie, au brouillard du Cabinet', () => {
  const PS = 'le solde de départ arrive au brouillard contre 471, sauf avant le premier jour du livre ; un découvert change de colonne';
  it(PS, async () => {
    await exemple();
    const ouvertures = async () => (await tenues()).filter((l) => l.piece === 'OUVERTURE').map((l) => `${l.date} ${l.journal} ${l.compte} ${l.debit}/${l.credit} ${l.statut}`).sort();
    const rev = async (cle: string) => Number((await admin.query(`select revision from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and cle = $2`, [ent, cle])).rows[0].revision);
    // Sans livre au cabinet : les deux comptes de l'exemple (ouverts le 01/09/2021) arrivent, au compte d'attente.
    const biat = donnees.accounts.find((a) => a.kind !== 'caisse') as { id: string; name: string }, especes = donnees.accounts.find((a) => a.kind === 'caisse') as { id: string; name: string };
    expect(await ouvertures()).toEqual(['2021-09-01 BQ 471 0/6000000 brouillard', '2021-09-01 BQ 532 6000000/0 brouillard', '2021-09-01 CA 471 0/300000 brouillard', '2021-09-01 CA 54 300000/0 brouillard']);
    expect((await tenues()).find((l) => l.piece === 'OUVERTURE' && l.compte === '54')?.ligne).toBe(`Solde de départ — ${especes.name} (à affecter : apport, retrait de la banque ou solde déjà repris)`);
    // Le livre du cabinet commence le 01/01/2026 : un compte ouvert avant est dans ses soldes d'ouverture, il quitte le brouillard.
    await admin.query(`insert into compta.exercice (entreprise, annee, du, au) values ($1, 2026, '2026-01-01', '2026-12-31')`, [ent]);
    const b = donnees.accounts.find((a) => a.id === biat.id) as Record<string, unknown>;
    await enTantQue(pool, proprio, async (tx) => appliquer(tx, ent, proprio, [{ collection: 'accounts', cle: biat.id, rang: 0, revision: await rev(biat.id), contenu: encoder({ ...b, name: 'BIAT — courant' }) }]));
    expect(await ouvertures()).toEqual(['2021-09-01 CA 471 0/300000 brouillard', '2021-09-01 CA 54 300000/0 brouillard']);
    // Une caisse ouverte en cours d'année, avec son fond : elle arrive ; à découvert, les colonnes s'inversent ; supprimée, elle part.
    const marche = { id: 'caisse-marche', name: 'Caisse du marché', kind: 'caisse', opening: 50, openingDate: '2026-11-11' };
    await enTantQue(pool, proprio, (tx) => appliquer(tx, ent, proprio, nouveaux('accounts', [marche])));
    expect((await ouvertures()).filter((l) => l.startsWith('2026-11-11'))).toEqual(['2026-11-11 CA 471 0/50000 brouillard', '2026-11-11 CA 54 50000/0 brouillard']);
    await enTantQue(pool, proprio, async (tx) => appliquer(tx, ent, proprio, [{ collection: 'accounts', cle: marche.id, rang: 0, revision: await rev(marche.id), contenu: encoder({ ...marche, opening: -20 }) }]));
    expect((await ouvertures()).filter((l) => l.startsWith('2026-11-11'))).toEqual(['2026-11-11 CA 471 20000/0 brouillard', '2026-11-11 CA 54 0/20000 brouillard']);
    await enTantQue(pool, proprio, async (tx) => appliquer(tx, ent, proprio, [{ collection: 'accounts', cle: marche.id, rang: 0, revision: await rev(marche.id), contenu: null }]));
    expect((await ouvertures()).filter((l) => l.startsWith('2026-11-11'))).toEqual([]);
    // Un compte ouvert dans la période close n'arrive pas non plus : ni à son jour, ni repoussé au premier jour ouvert (où
    // vont les pièces d'une période close) — son solde est dans ce que le cabinet a déjà arrêté.
    await admin.query(`insert into compta.cloture (entreprise, jusqua) values ($1, '2026-11-30')`, [ent]);
    const avantSalon = await ouvertures();
    const salon = { id: 'caisse-salon', name: 'Caisse du salon', kind: 'caisse', opening: 80, openingDate: '2026-11-20' };
    await enTantQue(pool, proprio, (tx) => appliquer(tx, ent, proprio, nouveaux('accounts', [salon])));
    expect(await ouvertures()).toEqual(avantSalon);
  }, 240_000);

  // (1.390.240, essai B du 19/09/2028) Un solde de départ VALIDÉ dans la période close ne se contre-passe pas quand son compte
  // change : créer la caisse de Dar Jerba en 2028 contre-passait au 01/01/2028 l'ouverture validée de la banque de 2026.
  it('un solde de départ validé dans la période close reste quand son compte change (ni contre-passé, ni proposé à nouveau)', async () => {
    await exemple();
    // Toutes les écritures de pièce « OUVERTURE », contre-passations comprises (`tenues` ne lit que les mouvements).
    const ouvertures = async () => (await admin.query(`select e.journal, e.date_ecriture::text date, e.statut, l.compte, l.debit::text debit, l.credit::text credit
      from compta.ecriture e join compta.ligne l on l.ecriture = e.id where e.entreprise = $1 and e.piece = 'OUVERTURE'`, [ent])).rows
      .map((l) => `${l.date} ${l.journal} ${l.compte} ${l.debit}/${l.credit} ${l.statut}`).sort();
    const rev = async (cle: string) => Number((await admin.query(`select revision from socle.dossier_v10 where entreprise = $1 and collection = 'accounts' and cle = $2`, [ent, cle])).rows[0].revision);
    const marche = { id: 'caisse-marche', name: 'Caisse du marché', kind: 'caisse', opening: 50, openingDate: '2026-12-05' };
    await enTantQue(pool, proprio, (tx) => appliquer(tx, ent, proprio, nouveaux('accounts', [marche])));
    // (le cas précédent a clos jusqu'au 30/11 : on valide la suite, jusqu'au 10/12)
    await enTantQue(pool, proprio, (tx) => tx.query(`select compta.valider($1, '2026-12-10')`, [ent]));
    const validees = await ouvertures();
    expect(validees.filter((l) => l.startsWith('2026-12-05'))).toEqual(['2026-12-05 CA 471 0/50000 validee', '2026-12-05 CA 54 50000/0 validee']);
    // Le compte change (un nom, comme la caisse créée à côté touchait la banque) : rien ne bouge au livre.
    await enTantQue(pool, proprio, async (tx) => appliquer(tx, ent, proprio, [{ collection: 'accounts', cle: marche.id, rang: 0, revision: await rev(marche.id), contenu: encoder({ ...marche, name: 'Caisse du marché central' }) }]));
    expect(await ouvertures()).toEqual(validees);
    // Une caisse de plus, ouverte après la clôture : elle seule arrive au brouillard.
    const terrasse = { id: 'caisse-terrasse', name: 'Caisse de la terrasse', kind: 'caisse', opening: 80, openingDate: '2026-12-12' };
    await enTantQue(pool, proprio, (tx) => appliquer(tx, ent, proprio, nouveaux('accounts', [terrasse])));
    expect((await ouvertures()).filter((l) => !validees.includes(l))).toEqual(['2026-12-12 CA 471 0/80000 brouillard', '2026-12-12 CA 54 80000/0 brouillard']);
  }, 240_000);
});

// (1.390.396 ; docs/cabinet.md, C7) Le livre se lit sous un mandat de comptabilité, qui ne comprend pas toujours la paie : un salaire
// noté à la main y porte sa nature, jamais le libellé ni la référence tapés. La 0299 rend les écritures d'avant pareilles.
describe('un salaire noté à la main se lit au livre sous sa nature', () => {
  it('ni son libellé ni sa référence ; la 0299 reprend les écritures d\'avant au brouillard, jamais une validée ni une autre nature', async () => {
    const org = (await admin.query(`insert into socle.organisation (type, nom) values ('independant', 'Extra') returning id`)).rows[0].id;
    const e = String((await admin.query(`insert into socle.entreprise (organisation, raison_sociale) values ($1, 'Traiteur') returning id`, [org])).rows[0].id);
    await admin.query(`insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, '{proprietaire}')`, [proprio, e]);
    const sal = (id: string, date: string) => ({ id, date, kind: 'salaire', amount: 333.333, accountId: 'b', method: 'virement', label: 'Extra Karim Ayadi', reference: 'Salaire Karim Ayadi' });
    const achats = { id: 'm3', date: '2026-02-05', kind: 'banque', amount: 11.9, accountId: 'b', method: 'virement', label: 'Frais du compte de Karim', reference: 'AVIS 12' };
    await enTantQue(pool, proprio, (tx) => appliquer(tx, e, proprio, [...nouveaux('accounts', [{ id: 'b', name: 'BIAT', kind: 'banque', opening: 0, openingDate: '2025-12-01', isDefault: true }]), ...nouveaux('movements', [sal('m1', '2026-01-28'), sal('m2', '2026-02-27'), achats])]));
    const lire = async () => (await admin.query(`select e.id, e.date_ecriture::text date, e.piece, e.libelle, e.statut, array_agg(distinct l.libelle) lignes from compta.ecriture e join compta.ligne l on l.ecriture = e.id
      where e.entreprise = $1 and e.origine_type = 'mouvement' group by e.id order by 2`, [e])).rows as { id: string; date: string; piece: string; libelle: string; statut: string; lignes: string[] }[];
    const dit = (l: { piece: string; libelle: string; lignes: string[] }) => [l.piece, l.libelle, ...l.lignes];
    const NATURE = ['Salaires et charges', 'Salaires et charges', 'Salaires et charges'], FRAIS = ['AVIS 12', 'Frais du compte de Karim', 'Frais du compte de Karim'];
    expect((await lire()).map(dit)).toEqual([NATURE, FRAIS, NATURE]);

    // Comme les écrivait la version d'avant ; janvier est validé, février est au brouillard.
    const NOMME = ['Salaire Karim Ayadi', 'Extra Karim Ayadi', 'Extra Karim Ayadi'];
    for (const l of (await lire()).filter((x) => x.libelle === 'Salaires et charges')) {
      await admin.query('update compta.ecriture set piece = $2, libelle = $3 where id = $1', [l.id, NOMME[0], NOMME[1]]);
      await admin.query('update compta.ligne set libelle = $2 where ecriture = $1', [l.id, NOMME[2]]);
    }
    await enTantQue(pool, proprio, (tx) => tx.query('select compta.valider($1, $2)', [e, '2026-01-31']));
    expect((await lire()).map((l) => [l.statut, ...dit(l)])).toEqual([['validee', ...NOMME], ['brouillard', ...FRAIS], ['brouillard', ...NOMME]]);
    const migration = fs.readFileSync(path.join(import.meta.dirname, '../../base/migrations/0299_salaires_sans_nom_au_brouillard.sql'), 'utf8').split('-- 2. ')[0] as string;
    await admin.query(migration);
    expect((await lire()).map((l) => [l.statut, ...dit(l)])).toEqual([['validee', ...NOMME], ['brouillard', ...FRAIS], ['brouillard', ...NATURE]]);
  }, 60_000);
});
