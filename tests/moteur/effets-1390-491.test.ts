// Une traite (ou un chèque à échéance) reçue avant son jour, au livre de l'ENTREPRISE (1.390.491, constats 55 et 56 du 29/12/2026).
// L'Hôtel Mouradi règle 477 DT par une traite à trois semaines : l'accueil et les livres disaient « encaissé » le jour même, la banque du grand livre avait
// l'argent, et le compte 411 de l'hôtel gardait la facture que son lettrage disait réglée. Le Cabinet, lui, l'écrit juste depuis la 1.361.0 (413, puis la
// banque à l'échéance). Deux chemins, un chiffre : chaque écriture de l'entreprise se compare à celle du serveur, au millime, et le lettrage au 411 et au 401.
import { describe, expect, it } from 'vitest';
import { TND, type Devise } from '../../moteur/argent.ts';
import { ecritureDEffetRemis, ecritureDeReglementFournisseur } from '../../moteur/achats.ts';
import { ecritureDEffetRecu, ecritureDEncaissement } from '../../moteur/reglements.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1 };
const jour = (n: number): string => C.addDays(C.today(), n);
const ligne = (unitPrice: number): Obj => ({ label: 'Séminaire', qty: 1, unitPrice, vatRate: 19, destination: 'charge', deductible: true });
const traite = (amount: number, recu: number, echeance: number, plus: Obj = {}): Obj => ({ id: 't1', date: jour(echeance), amount, method: 'traite', reference: 'T-88', accountId: 'b', effet: { recuLe: jour(recu) }, ...plus });
const facture = (prix: number, payments: Obj[], plus: Obj = {}): Obj => ({ id: 'f1', type: 'facture', number: 'FAC-1', status: 'envoyée', date: jour(-10), dueDate: jour(30), clientId: 'c1', currency: 'DT', applyStamp: false, payments, lines: [ligne(prix)], ...plus });
const achat = (prix: number, payments: Obj[], plus: Obj = {}): Obj => ({ id: 'a1', kind: 'facture', number: 'M-7', date: jour(-10), dueDate: jour(30), supplierId: 's1', currency: 'DT', fees: 0, payments, attachments: [], lines: [ligne(prix)], ...plus });
const dossier = (documents: Obj[], purchases: Obj[] = []): Obj => ({ company: co, clients: [{ id: 'c1', name: 'Hôtel Mouradi' }], suppliers: [{ id: 's1', name: 'Minoterie du Cap' }], catalog: [], movements: [], employees: [], payslips: [],
  accounts: [{ id: 'b', kind: 'banque', isDefault: true, opening: 1000, openingDate: jour(-60), name: 'BIAT' }], documents, purchases });
const ecritures = (d: Obj): Obj[] => C.journalEntries(d, co, { from: jour(-400), to: jour(400) }, { sections: ['encaissements', 'reglements'] });
// « compte débit/crédit » en millimes, comme le serveur ; rangées par compte pour ne comparer que les montants.
const dites = (L: Obj[]) => L.map((e) => `${String(e.account)} ${Math.round(e.debit * 1000)}/${Math.round(e.credit * 1000)}`).sort();
const duServeur = (e: { lignes: { compte: string; debit: bigint; credit: bigint }[] }) => e.lignes.map((l) => `${l.compte} ${l.debit}/${l.credit}`).sort();
const du = (L: Obj[], date: string) => dites(L.filter((e) => e.date === date));
// Le solde d'un compte : cette année et ses à-nouveaux. (Sur deux années de suite, ce que la première laisse se compterait deux fois : en janvier, l'essai rougissait.)
const ANNEE: string = C.today().slice(0, 4);
const solde = (d: Obj, compte: string) => C.round3((C.journalEntries(d, co, { from: `${ANNEE}-01-01`, to: `${ANNEE}-12-31` }, {}) as Obj[]).filter((e) => String(e.account).startsWith(compte)).reduce((s, e) => s + e.debit - e.credit, 0));
const COMPTES = { clients: '411', tresorerie: '532', retenueSubie: '4358', gainsChange: '755', pertesChange: '655', effets: '413' };
const FOURNISSEURS = { fournisseurs: '401', tresorerie: '532', retenueOperee: '4352', gainsChange: '755', pertesChange: '655', effets: '403' };

describe('(1.390.491) une traite reçue avant son échéance, au livre de l\'entreprise', () => {
  it('avant l\'échéance, le client ne doit plus rien et la banque n\'a rien : ni « encaissé », ni solde après, ni écriture de banque', () => {
    const d = dossier([facture(400.840336, [traite(477, -5, 12)])]);
    expect(ecritures(d).map((e) => [e.date, e.journal])).toEqual([[jour(-5), 'OD'], [jour(-5), 'OD']]);
    expect(du(ecritures(d), jour(-5))).toEqual(['411 0/477000', '413 477000/0']);
    expect(String(ecritures(d)[0]?.label)).toBe(`Effet reçu FAC-1 — Hôtel Mouradi (échéance le ${C.fmtDate(jour(12))})`);
    expect([solde(d, '411'), solde(d, '413'), solde(d, '532')]).toEqual([0, 477, 1000]);
    expect(C.encaisseSur(d, co, jour(-60), jour(60))).toEqual({ montant: 0, reglements: 0 });
    // Les douze mois de l'accueil, au 10 décembre puis au 21 : reçue le 5, payée le 20, elle est dans les mois du graphique les deux jours.
    const dec = dossier([facture(400.840336, [{ ...traite(477, 0, 0), date: '2026-12-20', effet: { recuLe: '2026-12-05' } }], { date: '2026-12-01', dueDate: '2026-12-31' })]);
    const encaisse = (au: string) => (C.monthlySeries(dec, co, au, 12) as Obj[]).reduce((s, m) => s + m.collected, 0);
    expect([encaisse('2026-12-10'), encaisse('2026-12-21')]).toEqual([0, 477]);
    expect((C.cashMovements(d, co, { from: jour(-60), to: jour(60) }, null) as Obj[]).map((m) => [m.amount, m.date, m.aVenir])).toEqual([[477, jour(12), true]]);
    expect(C.accountBalance(d, co, 'b', C.today()).balance).toBe(solde(d, '532'));
  });

  it('à l\'échéance, la banque solde l\'effet : elle a l\'argent, le 413 retombe à zéro, et c\'est encaissé', () => {
    const d = dossier([facture(400.840336, [traite(477, -9, -1)])]);
    expect(du(ecritures(d), jour(-9))).toEqual(['411 0/477000', '413 477000/0']);
    expect(du(ecritures(d), jour(-1))).toEqual(['413 0/477000', '532 477000/0']);
    expect(String(ecritures(d).find((e) => e.date === jour(-1))?.label)).toBe('Effet encaissé FAC-1 — Hôtel Mouradi (T-88)');
    expect([solde(d, '411'), solde(d, '413'), solde(d, '532')]).toEqual([0, 0, 1477]);
    expect(C.encaisseSur(d, co, jour(-60), jour(60))).toEqual({ montant: 477, reglements: 1 });
    // Le jour même compte : la banque paie ce jour-là.
    expect(C.encaisseSur(dossier([facture(400.840336, [traite(477, -9, 0)])]), co, jour(-60), jour(60)).montant).toBe(477);
  });

  it('chaque écriture est celle du serveur, au millime : la retenue, l\'euro, et la traite remise à un fournisseur', () => {
    const EUR: Devise = { code: 'EUR', decimales: 2 };
    // 1 190 DT, 3 % de retenue : la traite porte 1 154,300, le client garde 35,700 pour l'État.
    const rs = dossier([facture(1000, [traite(1154.3, -9, -1)], { withholdingRate: 3 })]), t = { cle: 't1', date: jour(-1), montant: 1_154_300n };
    expect(du(ecritures(rs), jour(-9))).toEqual(duServeur(ecritureDEffetRecu({ devise: TND }, t, TND, { clients: '411', effets: '413' })));
    expect(du(ecritures(rs), jour(-1))).toEqual(duServeur(ecritureDEncaissement({ devise: TND }, t, 35_700n, TND, COMPTES)));
    // 2 500 € au cours de 3,412 ; la banque les reçoit à 3,380 : la perte de change naît à l'échéance.
    const eu = dossier([facture(2500, [traite(2500, -9, -1, { exchangeRate: 3.38 })], { currency: 'EUR', exchangeRate: 3.412, lines: [{ ...ligne(2500), vatRate: 0 }] })]);
    const e = { cle: 't1', date: jour(-1), montant: 250_000n, cours: 3_380_000n }, piece = { devise: EUR, cours: 3_412_000n };
    expect(du(ecritures(eu), jour(-9))).toEqual(duServeur(ecritureDEffetRecu(piece, e, TND, { clients: '411', effets: '413' })));
    expect(du(ecritures(eu), jour(-1))).toEqual(duServeur(ecritureDEncaissement(piece, e, 0n, TND, COMPTES)));
    // Un achat de 1 190 DT à 1,5 % : la traite remise porte 1 172,150.
    const four = dossier([], [achat(1000, [traite(1172.15, -9, -1)], { withholdingRate: 1.5 })]), r = { cle: 't1', date: jour(-1), montant: 1_172_150n };
    expect(du(ecritures(four), jour(-9))).toEqual(duServeur(ecritureDEffetRemis({ devise: TND, nature: 'facture' }, r, TND, { fournisseurs: '401', effets: '403' })));
    expect(du(ecritures(four), jour(-1))).toEqual(duServeur(ecritureDeReglementFournisseur({ devise: TND, nature: 'facture' }, r, 17_850n, TND, FOURNISSEURS)));
    expect(ecritures(four).map((x) => String(x.label).split(' ').slice(0, 2).join(' '))).toEqual(['Effet remis', 'Effet remis', 'Effet payé', 'Effet payé', 'Effet payé', 'Retenue à']);
  });

  it('le lettrage dit ce que portent le 411 et le 401, avant comme après l\'échéance, retenue comprise', () => {
    for (const echeance of [12, -1]) {
      const d = dossier([facture(1000, [traite(1154.3, -9, echeance)], { withholdingRate: 3 }), { ...facture(260.5, []), id: 'f2', number: 'FAC-2' }],
        [achat(1000, [traite(1172.15, -9, echeance)], { withholdingRate: 1.5 }), { ...achat(80.25, []), id: 'a2', number: 'M-8' }]);
      expect(C.lettrage(d, co, 'clients').reste, `clients, échéance ${echeance}`).toBe(solde(d, '411'));
      expect(C.lettrage(d, co, 'fournisseurs').reste, `fournisseurs, échéance ${echeance}`).toBe(C.round3(-solde(d, '401')));
      const c = C.compteClients(d, co);
      expect(c.solde).toBe(solde(d, '411')); expect(C.round3(c.ouvert + c.retenue - c.enLeurFaveur)).toBe(c.solde);
    }
    // Avant l'échéance, la retenue que le client gardera est encore à son compte : 35,700 ; après, elle ne l'est plus.
    const seule = (echeance: number) => dossier([facture(1000, [traite(1154.3, -9, echeance)], { withholdingRate: 3 })]);
    expect([solde(seule(12), '411'), C.compteClients(seule(12), co).retenue, solde(seule(-1), '411')]).toEqual([35.7, 35.7, 0]);
  });

  it('un virement, un chèque sans échéance et une traite revenue impayée ne changent pas', () => {
    const v = dossier([facture(400.840336, [{ id: 'v', date: jour(-2), amount: 477, method: 'virement', accountId: 'b', reference: 'VIR 3' }])]);
    expect(dites(ecritures(v))).toEqual(['411 0/477000', '532 477000/0']);
    expect(String(ecritures(v)[0]?.label)).toBe('Règlement FAC-1 — Hôtel Mouradi (VIR 3)');
    // Reçu et daté du même jour : pas d'effet, comme au serveur.
    expect(dites(ecritures(dossier([facture(400.840336, [traite(477, -2, -2)])])))).toEqual(['411 0/477000', '532 477000/0']);
    // Revenue impayée : l'argent repart de la banque, et l'hôtel doit de nouveau sa facture.
    const i = dossier([facture(400.840336, [traite(477, -20, -4), { id: 'r', rejetDe: 't1', date: jour(-2), amount: -477, method: 'traite', accountId: 'b' }])]);
    expect([solde(i, '411'), solde(i, '413'), solde(i, '532')]).toEqual([477, 0, 1000]);
    expect(C.lettrage(i, co, 'clients').reste).toBe(477);
    // Même s'il porte le jour où la traite avait été reçue, un impayé n'est pas un effet de plus : ce jour-là n'a que la réception.
    const j = dossier([facture(400.840336, [traite(477, -20, -4), { id: 'r', rejetDe: 't1', date: jour(-2), amount: -477, method: 'traite', accountId: 'b', effet: { recuLe: jour(-20) } }])]);
    expect(du(ecritures(j), jour(-20))).toEqual(['411 0/477000', '413 477000/0']);
    expect([solde(j, '411'), solde(j, '413'), solde(j, '532')]).toEqual([477, 0, 1000]);
  });
});
