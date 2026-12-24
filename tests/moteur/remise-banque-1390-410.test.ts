// 1.390.410 — la remise de chèques et de traites à la banque. Un chèque reçu se note sur sa facture, puis se dépose avec les
// autres sur un bordereau : le règlement ne bouge pas (sa date, son montant), la remise se range à côté de lui. Une seule
// lecture dit ce qui est en main, ce qui est remis, et ce que la banque crédite en une ligne.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const JOUR = '2026-12-24';
const co = (extra: Obj = {}) => ({ ...C.DEFAULT_COMPANY, name: 'Menuiserie Sahel', currency: 'DT', stampFee: 1, ...extra });
const base = (): Obj => ({
  company: co(), clients: [{ id: 'c1', name: 'Hôtel Amilcar' }, { id: 'c2', name: 'Café Ennour' }], suppliers: [],
  accounts: [{ id: 'b1', name: 'BIAT', kind: 'banque', opening: 1000, openingDate: '2026-01-01', isDefault: true }, { id: 'b2', name: 'Attijari', kind: 'banque', opening: 0, openingDate: '2026-01-01' },
    { id: 'k1', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: '2026-01-01' }],
  documents: [], facturesDeTickets: [], ventesAvant: [], purchases: [], movements: [], employees: [], payslips: [], recurring: [], fiscalFilings: [], socialFilings: [], fiscalDeadlines: [],
});
const facture = (id: string, client: string, payments: Obj[], extra: Obj = {}) =>
  ({ id, type: 'facture', status: 'envoyée', number: id.toUpperCase(), date: '2026-09-01', dueDate: '2026-10-01', clientId: client, currency: 'DT', issuedTs: 1, lines: [{ label: 'Pose', qty: 1, unitPrice: 5000, vatRate: 19 }], payments, ...extra });
const cheque = (id: string, date: string, amount: number, extra: Obj = {}) => ({ id, date, amount, method: 'cheque', accountId: 'b1', ...extra });
const ids = (l: Obj[]) => l.map((c) => c.id);

describe('ce qui est encore en main', () => {
  it('les chèques et les traites pas encore remis, d’où qu’ils viennent ; ni les espèces, ni ce qui est remis, pointé ou revenu impayé', () => {
    const d = base();
    d.documents.push(
      facture('f1', 'c1', [cheque('p1', '2026-12-10', 420.125), cheque('p2', '2026-12-11', 60, { reconciled: true }), { id: 'p3', date: '2026-12-11', amount: 70, method: 'especes' }]),
      facture('f2', 'c2', [cheque('p4', '2026-12-12', 238), { id: 'r4', date: '2026-12-15', amount: -238, method: 'cheque', rejetDe: 'p4' }, cheque('p5', '2026-12-13', 81.5, { remiseBanque: { id: 'r1', le: '2026-12-14' } })]),
      facture('f3', 'c1', [cheque('p6', '2026-12-28', 300.001, { effet: { recuLe: '2026-12-02' } }), cheque('p7', '2027-02-28', 900, { method: 'traite', effet: { recuLe: '2026-12-02' } })]),
      facture('tic', '', [cheque('p8', '2026-12-20', 45.7, { reference: '7788123' })], { caisse: true, ticket: { numero: 1 } }),
      facture('f4', 'c1', [cheque('p9', '2026-12-05', 10, { remiseBanque: { deja: true } })]),
    );
    // Le timbre d'une facture tirée d'un ticket : écrit par le serveur seul, il ne se range pas dans une remise.
    d.facturesDeTickets.push({ id: 'ft', type: 'facture', number: 'FT-1', clientId: 'c2', date: '2026-12-20', payments: [cheque('p10', '2026-12-20', 1)] });
    d.ventesAvant.push({ id: 'v1', number: 'ANC-7', clientId: 'c2', payments: [cheque('p11', '2026-12-22', 512.25)] });
    const r = C.chequesARemettre(d, d.company, JOUR);
    expect(ids(r.cheques)).toEqual(['p1', 'p8', 'p11', 'p6', 'p7']);
    expect(r.cheques.map((c: Obj) => c.presse)).toEqual([true, true, true, true, false]);
    expect([ids(r.presses), r.total]).toEqual([['p1', 'p8', 'p11', 'p6'], 1278.076]);
    expect(r.cheques[1]).toMatchObject({ numero: '7788123', pieces: ['TIC'], montant: 45.7 });
    expect(r.cheques[2]).toMatchObject({ tiers: 'Café Ennour', pieces: ['ANC-7'], montant: 512.25, recuLe: '2026-12-22', echeance: '' });
    expect(r.cheques[3]).toMatchObject({ recuLe: '2026-12-02', echeance: '2026-12-28', montant: 300.001 });
  });

  it('un chèque de plus de soixante jours se montre à part et ne presse plus ; une échéance passée hier se propose encore, sans presser', () => {
    const d = base();
    d.documents.push(facture('f1', 'c1', [cheque('vieux', '2026-10-24', 100), cheque('juste', '2026-10-25', 200), cheque('futur', '2026-12-30', 50),
      cheque('hier', '2026-12-23', 300, { effet: { recuLe: '2026-11-01' } }), cheque('loin', '2026-11-24', 400, { effet: { recuLe: '2026-11-01' } }), cheque('bord', '2026-11-25', 500, { effet: { recuLe: '2026-11-01' } }), cheque('fait', '2026-11-26', 5, { remiseBanque: { id: 'r0', le: '2026-11-27' } })]));
    const r = C.chequesARemettre(d, d.company, JOUR);
    expect(ids(r.anciens)).toEqual(['vieux']);
    expect(ids(r.cheques)).toEqual(['juste', 'bord', 'hier']);
    expect(r.cheques.map((c: Obj) => [c.presse, c.passe])).toEqual([[true, false], [false, true], [false, true]]);
    expect([ids(r.presses), r.total]).toEqual([['juste'], 200]);
    // L'entreprise n'a jamais noté une remise : ses chèques se proposent, sans rien réclamer. Une échéance proche, elle, presse toujours.
    d.documents[0].payments.pop();
    d.documents[0].payments.push(cheque('proche', '2026-12-29', 7, { effet: { recuLe: '2026-12-01' } }), cheque('apres', '2026-12-30', 8, { effet: { recuLe: '2026-12-01' } }));
    const s = C.chequesARemettre(d, d.company, JOUR);
    expect([ids(s.cheques), ids(s.presses), s.total]).toEqual([['juste', 'bord', 'hier', 'proche', 'apres'], ['proche'], 7]);
    expect([C.direLesCheques(s.cheques), C.direLesCheques([{ type: 'traite' }]), C.direLesCheques([{ type: 'cheque' }, { type: 'traite' }, { type: 'traite' }]), C.direLesCheques([])]).toEqual(['5 chèques', '1 traite', '1 chèque et 2 traites', '0 chèque']);
  });

  it('un chèque pour trois factures est UN papier : même numéro, ou même note ; deux chèques sans numéro restent deux', () => {
    const d = base(), note = 'Un chèque de 900,000 DT pour 2 factures : F3, F4';
    d.documents.push(
      facture('f1', 'c1', [cheque('a1', '2026-12-10', 100.1, { reference: '0042137' })]), facture('f2', 'c1', [cheque('a2', '2026-12-10', 200.2, { reference: '0042 137' })]),
      facture('f3', 'c1', [cheque('b1x', '2026-12-10', 400, { note })]), facture('f4', 'c1', [cheque('b2x', '2026-12-10', 500, { note })]),
      facture('f5', 'c1', [cheque('c1x', '2026-12-10', 7)]), facture('f6', 'c1', [cheque('c2x', '2026-12-10', 8)]),
      facture('f7', 'c2', [cheque('d1x', '2026-12-10', 9, { reference: '0042137' })]),
    );
    const r = C.chequesARemettre(d, d.company, JOUR).cheques;
    expect(r.map((c: Obj) => [c.ids.join('+'), c.montant, c.pieces.join('+')]).sort()).toEqual([['a1+a2', 300.3, 'F1+F2'], ['b1x+b2x', 900, 'F3+F4'], ['c1x', 7, 'F5'], ['c2x', 8, 'F6'], ['d1x', 9, 'F7']]);
  });
});

describe('les remises et leur bordereau', () => {
  const depose = (d: Obj) => {
    d.documents.push(
      facture('f1', 'c1', [cheque('p1', '2026-11-10', 420.125, { reference: '0042137', remiseBanque: { id: 'r1', le: '2026-12-14' }, cheque: { banque: 'STB' } })]),
      facture('f2', 'c2', [cheque('p2', '2026-12-12', 238.5, { accountId: 'b1', remiseBanque: { id: 'r1', le: '2026-12-14' }, cheque: { banque: 'BH', tireur: 'Ennour SARL' } }), { id: 'x2', date: '2026-12-18', amount: -238.5, method: 'cheque', rejetDe: 'p2' }]),
      facture('f3', 'c1', [cheque('p3', '2027-01-20', 900, { method: 'traite', remiseBanque: { id: 'r1', le: '2026-12-14' }, effet: { recuLe: '2026-12-01', remisLe: '2026-12-14' } })]),
      // Une remise d'avant ce lot : deux effets déposés le même jour sur Attijari, un troisième sur la BIAT.
      facture('f4', 'c1', [cheque('v1', '2026-11-06', 100, { accountId: 'b2', effet: { recuLe: '2026-10-30', remisLe: '2026-11-02' } }), cheque('v2', '2026-11-09', 50, { accountId: 'b2', effet: { recuLe: '2026-10-30', remisLe: '2026-11-02' } }),
        cheque('v3', '2026-11-09', 25, { effet: { recuLe: '2026-10-30', remisLe: '2026-11-02' } })]),
    );
    return d;
  };
  it('la dernière d’abord ; un impayé reste sur son bordereau ; une remise d’avant ce lot se refait par son jour et son compte', () => {
    const d = depose(base()), r = C.remisesDeBanque(d, d.company);
    expect(r.map((x: Obj) => [x.le, x.compte, ids(x.cheques).join('+'), x.total, x.impayes, x.ancienne])).toEqual([
      ['2026-12-14', 'b1', 'p1+p2+p3', 1558.625, 1, false], ['2026-11-02', 'b2', 'v1+v2', 150, 0, true], ['2026-11-02', 'b1', 'v3', 25, 0, true]]);
    expect(C.chequesARemettre(d, d.company, JOUR).cheques).toEqual([]);
    // La banque du dernier chèque de ce client se propose au suivant.
    expect([C.banqueDuDernierCheque(d, 'c1'), C.banqueDuDernierCheque(d, 'c2'), C.banqueDuDernierCheque(d, '')]).toEqual(['STB', 'BH', '']);
  });
  it('une feuille par nature et par devise, chacune avec son nombre et son total ; un chèque en euros se compte en euros', () => {
    const d = depose(base());
    d.documents.push(facture('f9', 'c2', [cheque('p9', '2026-12-13', 250.5, { exchangeRate: 3.4, remiseBanque: { id: 'r1', le: '2026-12-14' } })], { currency: 'EUR', exchangeRate: 3.4 }));
    const r = C.remisesDeBanque(d, d.company)[0], f = C.feuillesDeRemise(r);
    expect(f.map((x: Obj) => [x.type, x.devise, x.cheques.length, x.total])).toEqual([['cheque', 'DT', 2, 658.625], ['cheque', C.normCurrency('EUR'), 1, 250.5], ['traite', 'DT', 1, 900]]);
    expect(r.total).toBe(2410.325);
    const html = C.bordereauDeRemiseHtml({ ...d.company, matricule: '1234567A/A/M/000', managerName: 'Sami <b>' }, r, { bank: 'BIAT', rib: '08006000123456789012' }).replace(/[\u00a0\u202f]/g, ' ');
    expect(html.match(/<div class="page">/g)).toHaveLength(3);
    expect(html).toContain('Bordereau de remise de chèques');
    expect(html).toContain('Bordereau de remise de traites');
    expect(html).toContain('Total (2 chèques)');
    expect(html).toContain('658,625');
    expect(html).toContain(C.amountToWords(658.625, 'DT'));
    expect(html).toContain('Ennour SARL');
    expect(html).toContain('08006000123456789012');
    expect(html).toContain('20/01/2027');
    expect(html).toContain('Sami &lt;b&gt;');
    expect(html).not.toContain('<b>Sami');
  });
});

describe('le relevé de la banque', () => {
  const remis = (extra: Obj = {}) => ({ remiseBanque: { id: 'r1', le: '2026-12-14' }, ...extra });
  const mouvements = (d: Obj) => C.cashMovements(d, d.company, { from: '2026-01-01', to: '2026-12-31' }, 'b1');
  it('une remise notée se retrouve d’une ligne, même reçue un mois plus tôt, et répond seule quand d’autres sommes tombent juste', () => {
    const d = base();
    d.documents.push(facture('f1', 'c1', [cheque('p1', '2026-11-10', 420.125, remis())]), facture('f2', 'c2', [cheque('p2', '2026-12-12', 238.5, remis())]),
      // Deux virements qui font la même somme, au millime : sans la remise, la ligne hésiterait.
      facture('f3', 'c1', [{ id: 'w1', date: '2026-12-14', amount: 600, method: 'virement', accountId: 'b1' }]), facture('f4', 'c2', [{ id: 'w2', date: '2026-12-15', amount: 58.625, method: 'virement', accountId: 'b1' }]));
    const ligne = { date: '2026-12-16', libelle: 'REMISE CHQ 2', montant: 658.625 };
    const r = C.apparierReleve([ligne], mouvements(d));
    expect(r.remises.map((x: Obj) => [x.quoi, ids(x.mouvements).join('+')])).toEqual([['remise à la banque du 14/12/2026, 2 règlements', 'p1+p2']]);
    expect([r.absentes.length, r.aChoisir.length]).toEqual([0, 0]);
    expect(C.sommesPourLigne(ligne, mouvements(d)).choix.map((x: Obj) => ids(x.mouvements).join('+'))).toEqual(['p1+p2']);
    // Trop loin du dépôt, ce n'est pas elle.
    expect(C.apparierReleve([{ ...ligne, date: '2026-12-08' }], mouvements(d)).remises.map((x: Obj) => ids(x.mouvements).join('+'))).not.toContain('p1+p2');
  });
  it('un chèque déposé seul se retrouve autour de sa remise, pas du jour où il a été reçu', () => {
    const d = base();
    d.documents.push(facture('f1', 'c1', [cheque('p1', '2026-11-04', 420.125, remis())]));
    const lu = (date: string) => C.apparierReleve([{ date, libelle: 'REMISE CHQ', montant: 420.125 }], mouvements(d)).paires.map((x: Obj) => [x.mouvement.id, x.jours]);
    expect(lu('2026-12-16')).toEqual([['p1', 2]]);
    expect(lu('2026-12-22')).toEqual([]);
    expect(lu('2026-11-05')).toEqual([['p1', 1]]);
  });
  it('la remise ne change ni un solde ni une date : l’argent reste au jour du règlement', () => {
    const d = base(), avant = () => [C.accountBalance(d, d.company, 'b1', JOUR).balance, mouvements(d).map((m: Obj) => [m.id, m.date, m.amount, m.accountId])];
    d.documents.push(facture('f1', 'c1', [cheque('p1', '2026-12-10', 420.125)]));
    const a = avant();
    Object.assign(d.documents[0].payments[0], remis());
    expect(avant()).toEqual(a);
  });
});
