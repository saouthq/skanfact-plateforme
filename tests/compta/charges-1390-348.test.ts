// Un compte de charge par catégorie (1.390.348 ; essai comptable T22). Loyer, téléphone, publicité : tout allait au 606, et
// l'état de résultat ne distinguait rien. Deux chemins, un chiffre :
//   - une entreprise qui a ses comptes par catégorie (`comptesCharges`) écrit le loyer au 613 et le téléphone au 626, au
//     serveur comme dans la v10 ; l'avoir du loyer, sans catégorie, suit sa facture ; les fournitures (hors de la
//     proposition) restent au 606, et la marchandise destinée au stock au 607 ;
//   - le compte d'une catégorie changé (613 → 6132), le brouillard le suit ; retiré, tout revient au compte des charges ;
//   - sans `comptesCharges`, rien ne change (une entreprise qui tient déjà ses livres garde les siens) ;
//   - l'assistant de démarrage pose la proposition à une entreprise qui commence, jamais à une qui a déjà des achats, ni
//     en le rejouant.

import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import pg from 'pg';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { appliquer, type Changement } from '../../serveur/v10/dossier.ts';
import { ecranDeLaPlateforme, entier, type Societe } from '../moteur/v10.ts';

type LigneJournal = { date: string; journal: string; piece: string; docId: string; account: string; debit: number; credit: number };
const core = ecranDeLaPlateforme('core.js') as {
  journalEntries: (data: unknown, societe: Societe, periode: object, options: object) => LigneJournal[];
  DEFAULT_COMPTES_CHARGES: Record<string, string>;
};
const onboarding = ecranDeLaPlateforme('onboarding.js') as { applySetup: (data: unknown, a: object, o?: object) => unknown };

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
const societe = { currency: 'TND', stampFee: 1, name: 'Atelier Ben Salah' } as unknown as Societe;

const fournisseurs = [{ id: 's-imm', name: 'SCI Les Jasmins' }, { id: 's-tel', name: 'Ooredoo' }, { id: 's-pap', name: 'Papeterie El Amal' }];
const ligne = (label: string, unitPrice: number, destination = 'charge') => ({ label, qty: 1, unitPrice, vatRate: 19, destination });
const achats = [
  { id: 'a-loyer', kind: 'facture', number: 'LOY-2027-03', date: '2027-03-01', supplierId: 's-imm', category: 'Loyer et charges locatives', lines: [ligne('Loyer de mars', 1250.375)] },
  { id: 'a-avoir', kind: 'avoir', number: 'AV-2027-01', date: '2027-03-05', supplierId: 's-imm', achatLie: 'a-loyer', lines: [ligne('Charges trop perçues', 80.125)] },
  { id: 'a-tel', kind: 'depense', number: 'OOR-552', date: '2027-03-09', supplierId: 's-tel', category: 'Téléphone et internet', lines: [ligne('Forfait internet', 84.034)] },
  { id: 'a-pap', kind: 'depense', number: 'T-0091', date: '2027-03-11', supplierId: 's-pap', category: 'Fournitures de bureau', lines: [ligne('Ramettes', 37.815)] },
  { id: 'a-mar', kind: 'facture', number: 'FM-17', date: '2027-03-12', supplierId: 's-pap', category: 'Achats de marchandises', lines: [ligne('Cahiers à revendre', 412.6, 'stock')] },
];
const changements = (avecComptes: boolean): Changement[] => [
  ...(avecComptes ? [{ collection: '_racine', cle: 'comptesCharges', rang: 0, revision: null, contenu: { ...core.DEFAULT_COMPTES_CHARGES } }] : []),
  ...fournisseurs.map((c, rang) => ({ collection: 'suppliers', cle: c.id, rang, revision: null, contenu: c })),
  ...achats.map((a, rang) => ({ collection: 'purchases', cle: a.id, rang, revision: null, contenu: encoder(a) })),
];
const donnees = (comptesCharges?: Record<string, string>) => ({ company: societe, suppliers: fournisseurs, purchases: achats, documents: [], ...(comptesCharges ? { comptesCharges } : {}) });

type Tenue = { piece: string; compte: string; debit: string; credit: string };
const tenues = async (e: string) => (await admin.query(`select p.ref_v10 piece, l.compte, l.debit::text debit, l.credit::text credit
  from compta.ecriture e join compta.ligne l on l.ecriture = e.id join achats.piece p on p.id = e.origine
  where e.entreprise = $1 and e.origine_type = 'achat' order by p.ref_v10, l.compte, l.debit, l.credit`, [e])).rows as Tenue[];
const cle = (piece: string, compte: string, debit: bigint, credit: bigint) => `${piece} ${compte} D${debit} C${credit}`;
const attendues = (v: LigneJournal[]) => v.filter((l) => l.journal === 'AC').map((l) => cle(l.docId, l.account, entier(l.debit, 3) ?? -1n, entier(l.credit, 3) ?? -1n)).sort();
const lues = (t: Tenue[]) => t.map((l) => cle(l.piece, l.compte, BigInt(l.debit), BigInt(l.credit))).sort();
// Le compte débité d'une pièce, hors TVA (4366) et hors fournisseur (401).
const charge = (t: Tenue[], piece: string) => [...new Set(t.filter((l) => l.piece === piece && BigInt(l.debit) > 0n && l.compte !== '4366').map((l) => l.compte))];
const avoir = (t: Tenue[]) => [...new Set(t.filter((l) => l.piece === 'a-avoir' && BigInt(l.credit) > 0n && l.compte !== '4366').map((l) => l.compte))];

let proprio = '';
async function entreprise(nom: string): Promise<string> {
  const org = (await admin.query(`insert into socle.organisation (type, nom) values ('independant', $1) returning id`, [nom])).rows[0].id;
  const ent = (await admin.query(`insert into socle.entreprise (organisation, raison_sociale) values ($1, $2) returning id`, [org, nom])).rows[0].id;
  await admin.query(`insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, '{proprietaire}')`, [proprio, ent]);
  return ent;
}
let avec = '';
let sans = '';
const revision = async () => Number((await admin.query(`select revision from socle.dossier_v10 where entreprise = $1 and collection = '_racine' and cle = 'comptesCharges'`, [avec])).rows[0].revision);
beforeAll(async () => {
  await admin.connect();
  proprio = (await admin.query(`insert into socle.utilisateur (email, nom) values ('compta-charges-348@exemple.tn', 'Hela') returning id`)).rows[0].id;
  avec = await entreprise('Atelier Ben Salah');
  sans = await entreprise('Atelier sans comptes par catégorie');
}, 240_000);
// Les dossiers s'envoient dans le premier test qui les lit (pas dans `beforeAll`) : une base qui les refuse fait TOMBER le test.
let envoi: Promise<unknown> | null = null;
const pret = () => (envoi ??= enTantQue(pool, proprio, (tx) => appliquer(tx, avec, proprio, changements(true)))
  .then(() => enTantQue(pool, proprio, (tx) => appliquer(tx, sans, proprio, changements(false)))));
afterAll(async () => { await admin.end(); await pool.end(); });

describe('un compte de charge par catégorie, contre la v10 (1.390.348)', () => {
  it('le loyer au 613, le téléphone au 626, l\'avoir du loyer avec sa facture, les fournitures au 606, le stock au 607', async () => {
    await pret();
    const t = await tenues(avec);
    expect(lues(t)).toEqual(attendues(core.journalEntries(donnees(core.DEFAULT_COMPTES_CHARGES), societe, {}, { sections: ['achats'] })));
    expect(charge(t, 'a-loyer')).toEqual(['613']);
    expect(avoir(t)).toEqual(['613']);
    expect(charge(t, 'a-tel')).toEqual(['626']);
    expect(charge(t, 'a-pap')).toEqual(['606']);
    expect(charge(t, 'a-mar')).toEqual(['607']);
  });

  it('le compte d\'une catégorie changé, le brouillard le suit ; retiré, tout revient au 606', async () => {
    await pret();
    const autres = { ...core.DEFAULT_COMPTES_CHARGES, 'Loyer et charges locatives': '6132' };
    const r1 = await revision();
    await enTantQue(pool, proprio, (tx) => appliquer(tx, avec, proprio, [{ collection: '_racine', cle: 'comptesCharges', rang: 0, revision: r1, contenu: autres }]));
    let t = await tenues(avec);
    expect(lues(t)).toEqual(attendues(core.journalEntries(donnees(autres), societe, {}, { sections: ['achats'] })));
    expect(charge(t, 'a-loyer')).toEqual(['6132']);
    expect(avoir(t)).toEqual(['6132']);
    const r2 = await revision();
    await enTantQue(pool, proprio, (tx) => appliquer(tx, avec, proprio, [{ collection: '_racine', cle: 'comptesCharges', rang: 0, revision: r2, contenu: null }]));
    t = await tenues(avec);
    expect(lues(t)).toEqual(attendues(core.journalEntries(donnees(), societe, {}, { sections: ['achats'] })));
    expect([charge(t, 'a-loyer'), charge(t, 'a-tel'), charge(t, 'a-mar')]).toEqual([['606'], ['606'], ['607']]);
  });

  it('sans comptes par catégorie, une entreprise garde le compte des charges', async () => {
    await pret();
    const t = await tenues(sans);
    expect(lues(t)).toEqual(attendues(core.journalEntries(donnees(), societe, {}, { sections: ['achats'] })));
    expect([charge(t, 'a-loyer'), avoir(t), charge(t, 'a-tel')]).toEqual([['606'], ['606'], ['606']]);
  });
});

describe('l\'assistant de démarrage pose la proposition (1.390.348)', () => {
  const vierge = () => ({ company: { ...societe }, purchases: [] as unknown[], documents: [], clients: [] }) as { company: Record<string, unknown>; purchases: unknown[]; comptesCharges?: Record<string, string> };
  it('à une entreprise qui commence ; jamais en cours de route, ni à une qui a déjà des achats, ni en le rejouant', () => {
    const d = vierge();
    onboarding.applySetup(d, { name: 'Atelier Ben Salah' }, { done: false, step: 1 });
    expect(d.comptesCharges).toBeUndefined();
    onboarding.applySetup(d, { name: 'Atelier Ben Salah' });
    expect(d.comptesCharges).toEqual(core.DEFAULT_COMPTES_CHARGES);
    expect(d.comptesCharges?.['Loyer et charges locatives']).toBe('613');
    const dejaAchete = vierge();
    dejaAchete.purchases.push(achats[0]);
    onboarding.applySetup(dejaAchete, { name: 'Atelier' });
    expect(dejaAchete.comptesCharges).toBeUndefined();
    const rejoue = vierge();
    rejoue.company.setupDone = true;
    onboarding.applySetup(rejoue, { name: 'Atelier' });
    expect(rejoue.comptesCharges).toBeUndefined();
  });
});
