// 1.390.424 — le relevé de banque propose la facture ouverte que chaque ligne reçue paie. Seul ce que la banque NOMME et qui
// tombe juste se présente coché ; un montant seul se propose, décoché ; et ce qui s'écrit se défait en entier.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const CO = { currency: 'DT', stampDefault: 0 };
const clients = [
  { id: 'cA', name: 'Hôtel Marhaba' }, { id: 'cB', name: 'Société Carthage Distribution' }, { id: 'cC', name: 'Mohamed Ben Ali' }, { id: 'cD', name: 'Clinique El Amen' },
];
// Une facture d'un seul montant, sans TVA ni timbre : `rs`, le taux que le client retient.
const fac = (n: number, clientId: string, net: number, date: string, plus: Obj = {}) => ({ id: `f${n}`, type: 'facture', status: 'envoyée', number: `FAC-2026-${String(n).padStart(3, '0')}`, date, dueDate: '', clientId,
  currency: 'DT', applyStamp: false, stampFee: 0, lines: [{ label: 'Travaux', qty: 1, unitPrice: net, vatRate: 0 }], payments: [], ...plus });
const dossier = (documents: Obj[], ventesAvant: Obj[] = []) => ({ clients, documents, ventesAvant, accounts: [{ id: 'bq', name: 'Banque', kind: 'banque', isDefault: true }], movements: [], purchases: [], payslips: [] });
const ligne = (libelle: string, montant: number, date = '2026-12-05', plus: Obj = {}) => ({ date, libelle, montant, reference: '', ...plus });
const dire = (r: Obj) => (r ? [r.parce, r.sur, r.choix.map((c: Obj) => c.parts.map((p: Obj) => `${p.piece.numero.slice(-3)}:${p.montant}`).join('+')).join(' | ')] : null);
const lire = (d: Obj, l: Obj[], mouvements: Obj[] = []) => { const r = C.facturesDuReleve(d, CO, l, mouvements) as Obj[]; return l.map((_, i) => dire(r.find((x) => x.i === i) as Obj)); };

describe('ce que la banque nomme', () => {
  it('RF1 — le numéro d\'une facture dans le libellé : cochée quand le montant tombe juste ; en partie ou trop, montrée sans être cochée', () => {
    const d = dossier([fac(41, 'cA', 11782.25, '2026-11-20'), fac(4, 'cB', 11782.25, '2026-11-20'), fac(44, 'cB', 1786.4, '2026-11-01')]);
    expect(lire(d, [ligne('VIR RECU FAC-2026-041', 11782.25)])).toEqual([['numero', true, '041:11782.25']]);
    // Les séparateurs de la banque, ou aucun ; et « 004 » n'est pas cité par « 0044 ».
    expect(lire(d, [ligne('VIR FAC 2026/044 SOLDE', 1786.4), ligne('VIRFAC2026004', 11782.25)])).toEqual([['numero', true, '044:1786.4'], ['numero', true, '004:11782.25']]);
    const r = C.facturesDuReleve(d, CO, [ligne('VIR FAC-2026-044', 1000)], []) as Obj[];
    expect([dire(r[0] as Obj), r[0]?.enPartie, r[0]?.choix[0].parts[0].reste]).toEqual([['numero', false, '044:1000'], true, 786.4]);
    const trop = C.facturesDuReleve(d, CO, [ligne('VIR FAC-2026-044', 1800)], []) as Obj[];
    expect([trop[0]?.sur, trop[0]?.depasse]).toEqual([false, 13.6]);
    // Le numéro ENTIER : « FAC-2026-04 » n'est pas dans « FAC-2026-041 », ni « F-12 » dans « REF-12 ».
    const court = dossier([fac(1, 'cA', 300.5, '2026-11-01', { number: 'FAC-2026-04' }), fac(2, 'cC', 300.5, '2026-11-01', { number: 'F-12' })]);
    expect(['VIR FAC-2026-041', 'VIR REF-12', 'VIR F-12'].map((l) => lire(court, [ligne(l, 300.5)])[0]?.slice(0, 2))).toEqual([['montant', false], ['montant', false], ['numero', true]]);
    // Deux numéros, leur somme exacte ; un seul cité, et l'autre facture du même client fait le reste : proposée, décochée.
    const deux = dossier([fac(44, 'cB', 1786.4, '2026-11-01'), fac(46, 'cB', 596.155, '2026-11-15'), fac(47, 'cA', 596.155, '2026-11-15')]);
    expect(lire(deux, [ligne('VIR FAC-2026-044 ET FAC-2026-046', 2382.555)])).toEqual([['numero', true, '044:1786.4+046:596.155']]);
    // Les deux citées, l'argent s'arrête avant la fin : la plus ancienne en entier, la suivante de ce qui reste.
    expect(lire(deux, [ligne('VIR FAC-2026-044 ET FAC-2026-046', 2000)])).toEqual([['numero', false, '044:1786.4+046:213.6']]);
    const autre = C.facturesDuReleve(deux, CO, [ligne('VIR FAC-2026-044 ET AUTRE', 2382.555)], []) as Obj[];
    expect([dire(autre[0] as Obj), autre[0]?.avec]).toEqual([['numero', false, '044:1786.4+046:596.155'], true]);
  });

  it('RF2 — le client nommé, même coupé par la banque : sa facture, ses deux factures, tout ce qu\'il doit ; un prénom seul ne nomme personne', () => {
    const d = dossier([fac(44, 'cB', 1786.4, '2026-11-01'), fac(46, 'cB', 596.155, '2026-11-15'), fac(48, 'cB', 310.7, '2026-11-18'), fac(50, 'cA', 596.155, '2026-11-10'), fac(51, 'cC', 420.35, '2026-11-12')]);
    expect(lire(d, [ligne('VIR STE CARTHAGE DISTRIB', 596.155)])).toEqual([['client', true, '046:596.155']]);
    // Les deux mots coupés : c'est leur début qui le nomme.
    expect(lire(d, [ligne('VIR STE CARTHA DISTRIB', 596.155)])).toEqual([['client', true, '046:596.155']]);
    expect(lire(d, [ligne('VIR CARTHAGE DISTRIBUTION', 2382.555)])).toEqual([['client', true, '044:1786.4+046:596.155']]);
    expect(lire(d, [ligne('VIR CARTHAGE DISTRIBUTION', 2693.255)])).toEqual([['client', true, '044:1786.4+046:596.155+048:310.7']]);
    // « Mohamed » est un prénom courant : le montant seul propose, décoché. Le nom entier suffit.
    expect(lire(d, [ligne('VIR MOHAMED TRABELSI', 420.35)])).toEqual([['montant', false, '051:420.35']]);
    expect(lire(d, [ligne('VIR BEN ALI MOHAMED', 420.35)])).toEqual([['client', true, '051:420.35']]);
    // Nommé, il doit de l'argent, mais rien ne fait ce montant : on le dit, sans deviner.
    const r = C.facturesDuReleve(d, CO, [ligne('VIR CARTHAGE DISTRIBUTION', 1000)], []) as Obj[];
    expect([r[0]?.choix, r[0]?.suite]).toEqual([[], { factures: 3, total: 2693.255, retenue: 0 }]);
    // La banque nomme la clinique, qui ne doit rien : la facture d'un autre au même montant ne se propose pas.
    expect(lire(d, [ligne('VIR CLINIQUE EL AMEN', 596.155)])).toEqual([null]);
  });

  it('RF3 — deux factures au même montant : la personne choisit ; la ligne qui cite la sienne la prend, même lue après', () => {
    const d = dossier([fac(60, 'cB', 500.5, '2026-10-01'), fac(61, 'cB', 500.5, '2026-11-01')]);
    expect(lire(d, [ligne('VIR CARTHAGE DISTRIBUTION', 500.5)])).toEqual([['client', false, '060:500.5 | 061:500.5']]);
    expect(lire(d, [ligne('VIR CARTHAGE DISTRIBUTION', 500.5), ligne('VIR FAC-2026-061', 500.5, '2026-12-08')])).toEqual([['client', true, '060:500.5'], ['numero', true, '061:500.5']]);
  });

  it('RF4 — la retenue à la source : le net tombe juste ; le brut dépasse, et la phrase saura dire que c\'est elle', () => {
    const d = dossier([fac(41, 'cA', 11900, '2026-11-20', { withholdingRate: 1 })]);
    expect(lire(d, [ligne('VIR HOTEL MARHABA FAC-2026-041', 11781)])).toEqual([['numero', true, '041:11781']]);
    const r = C.facturesDuReleve(d, CO, [ligne('VIR HOTEL MARHABA FAC-2026-041', 11900)], []) as Obj[];
    expect([r[0]?.sur, r[0]?.depasse, r[0]?.retenue]).toEqual([false, 119, 119]);
  });

  it('RF5 — le millime d\'arrondi : 86 reçus pour 86,001 dus, la facture se solde avec son écart', () => {
    const d = dossier([fac(70, 'cA', 86.001, '2026-11-20')]);
    const r = C.facturesDuReleve(d, CO, [ligne('VIR HOTEL MARHABA', 86)], []) as Obj[];
    expect([dire(r[0] as Obj), r[0]?.choix[0].ecart]).toEqual([['client', true, '070:86'], 0.001]);
    const w = C.noterPaiementsDuReleve(d, CO, [{ ligne: r[0]?.ligne, choix: r[0]?.choix[0] }], { accountId: 'bq' }) as Obj;
    expect(C.invoiceBalance(d.documents[0], d, CO).remaining).toBe(0);
    expect((d.documents[0]?.payments as Obj[]).map((p) => [p.amount, p.method])).toEqual([[86, 'virement'], [0.001, 'ecart']]);
    w.defaire(d);
    expect(d.documents[0]?.payments).toEqual([]);
  });
});

describe('ce que la banque ne nomme pas', () => {
  it('RF6 — un montant seul propose sans cocher ; des chèques déposés font la somme de plusieurs clients ; les cartes, rien', () => {
    const d = dossier([fac(41, 'cA', 1782.25, '2026-11-20'), fac(44, 'cB', 1786.4, '2026-11-01'), fac(46, 'cC', 881.105, '2026-11-15')]);
    expect(lire(d, [ligne('VIR RECU 0098812', 1782.25)])).toEqual([['montant', false, '041:1782.25']]);
    expect(lire(d, [ligne('REMISE CHEQUES 3 CHQ', 4449.755)])).toEqual([['cheques', false, '044:1786.4+046:881.105+041:1782.25']]);
    expect(lire(d, [ligne('VIR RECU 0098812', 4449.755), ligne('REMISE TPE CARTES', 1782.25), ligne('FRAIS TENUE DE COMPTE', -1782.25)])).toEqual([null, null, null]);
    // Une facture faite après le paiement : la banque ne la nommait pas, on ne la propose pas.
    expect(lire(d, [ligne('VIR RECU 0098812', 1782.25, '2026-11-19')])).toEqual([null]);
  });

  it('RF7 — l\'argent est peut-être déjà là : la case ne se coche pas d\'office ; un paiement noté pour un AUTRE client ne gêne pas', () => {
    const d = dossier([fac(41, 'cA', 1782.25, '2026-11-20')]);
    const mv = (plus: Obj) => ({ id: 'm1', date: '2026-11-25', amount: 1782.25, method: 'virement', label: 'Virement', party: '—', reference: '', source: 'mouvement', ...plus });
    const l = [ligne('VIR HOTEL MARHABA', 1782.25)];
    expect(lire(d, l)).toEqual([['client', true, '041:1782.25']]);
    expect(lire(d, l, [mv({})])).toEqual([['client', false, '041:1782.25']]);
    expect(lire(d, l, [mv({ source: 'vente', party: 'Mohamed Ben Ali' })])).toEqual([['client', true, '041:1782.25']]);
    // Datée après le paiement : nommée, donc montrée, mais pas cochée.
    const r = C.facturesDuReleve(d, CO, [ligne('VIR HOTEL MARHABA', 1782.25, '2026-11-10')], []) as Obj[];
    expect([r[0]?.sur, r[0]?.plusTard]).toEqual([false, true]);
  });

  it('RF8 — une facture annulée, un brouillon, une facture en euros, une facture payée ne se proposent jamais ; celle d\'avant SkanFact, oui', () => {
    const d = dossier([fac(1, 'cA', 100.5, '2026-11-01', { status: 'annulée' }), fac(2, 'cA', 100.5, '2026-11-01', { status: 'brouillon' }), fac(3, 'cA', 100.5, '2026-11-01', { currency: 'EUR', exchangeRate: 3.4 }),
      fac(4, 'cA', 100.5, '2026-11-01', { payments: [{ id: 'p', date: '2026-11-02', amount: 100.5, method: 'virement' }] })],
    [{ id: 'v1', number: 'A-118', date: '2026-03-01', clientId: 'cA', ttc: 300.25, reste: 100.5, payments: [] }]);
    const l = [ligne('VIR HOTEL MARHABA', 100.5)], r = C.facturesDuReleve(d, CO, l, []) as Obj[];
    expect(dire(r[0] as Obj)).toEqual(['client', true, '118:100.5']);
    const w = C.noterPaiementsDuReleve(d, CO, [{ ligne: l[0], choix: r[0]?.choix[0] }], { accountId: 'bq' }) as Obj, v = d.ventesAvant[0] as Obj;
    expect([v.reste, v.paye, v.payments[0].reconciled, v.payments[0].accountId, v.payments[0].date]).toEqual([0, true, true, 'bq', '2026-12-05']);
    w.defaire(d);
    expect([v.reste, v.paye, v.payments]).toEqual([100.5, false, []]);
  });
});

describe('ce qui s\'écrit', () => {
  it('RF9 — un paiement par facture, au jour de la ligne, pointé, sur le compte du relevé ; « Annuler » ne retire que ceux-là', () => {
    const d = dossier([fac(44, 'cB', 1786.4, '2026-11-01', { payments: [{ id: 'avant', date: '2026-11-02', amount: 86.4, method: 'especes' }] }), fac(46, 'cB', 596.155, '2026-11-15')]);
    const l = [ligne('CHQ 118 CARTHAGE DISTRIBUTION', 2296.155, '2026-12-05', { reference: '118' })], r = C.facturesDuReleve(d, CO, l, []) as Obj[];
    expect(dire(r[0] as Obj)).toEqual(['client', true, '044:1700+046:596.155']);
    const w = C.noterPaiementsDuReleve(d, CO, [{ ligne: l[0], choix: r[0]?.choix[0] }], { accountId: 'bq' }) as Obj;
    const p = (d.documents[1]?.payments as Obj[])[0] as Obj;
    expect([p.date, p.amount, p.method, p.accountId, p.reference, p.reconciled, p.dejaAuLivre]).toEqual(['2026-12-05', 596.155, 'cheque', 'bq', '118', true, undefined]);
    expect(p.note).toBe('Un chèque de 2 296,155 DT pour 2 factures : FAC-2026-044, FAC-2026-046'.replace(/ (?=\d{3},)/, C.money(2296.155, 'DT').charAt(1)).replace(/ DT/, C.money(1, 'DT').charAt(5) + 'DT'));
    expect(d.documents.map((x) => C.invoiceBalance(x, d, CO).remaining)).toEqual([0, 0]);
    expect([w.ecrits.length, w.refus]).toEqual([2, []]);
    w.defaire(d);
    expect(d.documents.map((x: Obj) => x.payments.map((y: Obj) => y.id))).toEqual([['avant'], []]);
  });

  it('RF10 — un autre poste a encaissé entre-temps : la ligne n\'écrit rien, ni sur sa deuxième facture, et se dit', () => {
    const d = dossier([fac(44, 'cB', 1786.4, '2026-11-01'), fac(46, 'cB', 596.155, '2026-11-15')]);
    const l = [ligne('VIR CARTHAGE DISTRIBUTION', 2382.555)], r = C.facturesDuReleve(d, CO, l, []) as Obj[];
    (d.documents[0] as Obj).payments = [{ id: 'x', date: '2026-12-04', amount: 1, method: 'virement' }];
    const w = C.noterPaiementsDuReleve(d, CO, [{ ligne: l[0], choix: r[0]?.choix[0] }], { accountId: 'bq' }) as Obj;
    expect([w.ecrits, w.refus.length, d.documents[1]?.payments]).toEqual([[], 1, []]);
  });

  it('RF11 — déjà au livre du cabinet : le paiement se marque, sans second encaissement ; au-delà de ce qu\'il porte, jamais', () => {
    const d = dossier([fac(41, 'cA', 1782.25, '2026-11-20')]), l = [ligne('VIR HOTEL MARHABA', 1782.25)];
    const r = C.facturesDuReleve(d, CO, l, []) as Obj[], ecrire = (auLivre: Obj) => { const w = C.noterPaiementsDuReleve(d, CO, [{ ligne: l[0], choix: r[0]?.choix[0] }], { accountId: 'bq', auLivre }) as Obj;
      const p = { ...(d.documents[0]?.payments as Obj[])[0] }; w.defaire(d); return p.dejaAuLivre; };
    expect([ecrire({ 'FAC-2026-041': { montant: 1782.25 } }), ecrire({ 'FAC-2026-041': { montant: 1000 } }), ecrire({})]).toEqual([true, undefined, undefined]);
  });

  it('RF12 — cinq cents lignes devant deux mille factures ouvertes et cinq mille mouvements : la fenêtre ne fait pas attendre', () => {
    const docs = Array.from({ length: 2000 }, (_, i) => fac(1000 + i, clients[i % 4]?.id as string, 100 + i * 1.237, '2026-10-01'));
    const mvts = Array.from({ length: 5000 }, (_, i) => ({ id: `m${i}`, date: `2026-1${1 + (i % 2)}-${String(1 + (i % 28)).padStart(2, '0')}`, amount: (i % 2 ? 1 : -1) * (50 + i * 0.913), method: 'virement', label: 'x', party: 'y', source: 'mouvement' }));
    const lignes = Array.from({ length: 500 }, (_, i) => ligne(i % 3 ? `VIR FAC-2026-${1000 + i}` : 'VIR RECU 00', 100 + i * 1.237));
    const t = performance.now(), r = C.facturesDuReleve(dossier(docs), CO, lignes, mvts) as Obj[], ms = performance.now() - t;
    expect(r.length).toBeGreaterThan(300);
    expect(ms).toBeLessThan(4000);
  });

  it('RF13 — au journal : la banque reçoit la ligne une fois, au jour du relevé, et la retenue que le client garde à part', () => {
    const d = dossier([fac(41, 'cA', 11900, '2026-11-20', { withholdingRate: 1 }), fac(44, 'cB', 1786.4, '2026-11-01'), fac(46, 'cB', 596.155, '2026-11-15')]);
    const l = [ligne('VIR HOTEL MARHABA FAC-2026-041', 11781), ligne('VIR CARTHAGE DISTRIBUTION', 2382.555, '2026-12-09')], r = C.facturesDuReleve(d, CO, l, []) as Obj[];
    C.noterPaiementsDuReleve(d, CO, r.map((x) => ({ ligne: x.ligne, choix: x.choix[0] })), { accountId: 'bq' });
    const journal = (C.journalEntries(d, CO, { from: '2026-12-01', to: '2026-12-31' }, {}) as Obj[]).map((x) => [x.date, x.docId, x.account, x.debit || 0, x.credit || 0]);
    expect(journal).toEqual([['2026-12-05', 'f41', '532', 11781, 0], ['2026-12-05', 'f41', '411', 0, 11900], ['2026-12-05', 'f41', '4358', 119, 0],
      ['2026-12-09', 'f44', '532', 1786.4, 0], ['2026-12-09', 'f44', '411', 0, 1786.4], ['2026-12-09', 'f46', '532', 596.155, 0], ['2026-12-09', 'f46', '411', 0, 596.155]]);
  });
});
