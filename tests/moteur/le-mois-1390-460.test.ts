// 1.390.460 — « Le mois » de la Comptabilité : où en est chaque mois, ce qu'il fait verser, et d'où vient chaque dinar.
//
// Le dessin accepté par Skander le 27/12/2026 : une bande des douze mois, quatre étapes, un seul montant à verser. Ce qui se lit ici doit dire
// la même chose que « À faire », le calendrier et la TVA à payer : les mêmes fonctions, et la somme des lignes au millime.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const JOUR = '2026-12-27';
const vente = (id: string, date: string, ht: number, plus: Obj = {}): Obj => ({ id, type: 'facture', status: 'envoyée', number: `FAC-${id}`, clientId: 'c1', date, dueDate: date, issuedTs: 1, applyStamp: true, stampFee: 1, withholdingRate: 0, payments: [], lines: [{ label: 'Site', qty: 1, unitPrice: ht, vatRate: 19 }], ...plus });
const achat = (id: string, date: string, ht: number, plus: Obj = {}): Obj => ({ id, kind: 'facture', number: `A-${id}`, date, dueDate: date, supplierId: 's1', currency: 'DT', fees: 0, withholdingRate: 0, payments: [], attachments: [{ id: `p${id}`, name: 'facture.pdf' }], lines: [{ label: 'Papier', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge' }], ...plus });
const studio = (plus: Obj = {}): Obj => ({
  company: { ...C.DEFAULT_COMPANY, name: 'Studio', currency: 'DT', stampFee: 1, regime: 'reel' }, clients: [{ id: 'c1', name: 'Hôtel' }], suppliers: [{ id: 's1', name: 'Bureau' }],
  movements: [], accounts: [], recurring: [], fiscalFilings: [], socialFilings: [], payslips: [], employees: [], closedUntil: '2026-06-30',
  documents: [vente('1', '2026-03-09', 900), vente('2', '2026-08-11', 1200), vente('3', '2026-09-10', 1300.4), vente('4', '2026-10-08', 1500), vente('5', '2026-11-04', 1215.5), vente('6', '2026-11-21', 1249.5), vente('7', '2026-12-05', 800)],
  purchases: [achat('1', '2026-11-06', 1000, { attachments: [] }), achat('2', '2026-11-18', 620)],
  fiscalDeadlines: C.DEFAULT_FISCAL_DEADLINES.map((r: Obj) => ({ ...r, active: r.id === 'tva' })), ...plus,
});
const annee = (d: Obj, an: number, o: Obj = {}) => (C.moisDeLAnnee(d, d.company, an, { today: JOUR, ...o }) as Obj[]);
const etats = (d: Obj, an: number, o: Obj = {}) => annee(d, an, o).map((x) => x.etat);
const mois = (d: Obj, m: string, o: Obj = {}) => C.leMois(d, d.company, m, { today: JOUR, ...o }) as Obj;

describe('1.390.460 — où en est chaque mois', () => {
  it('clos, en retard, à déclarer, en cours, à venir ; déposé, il se dit déclaré ; avant la première pièce, rien', () => {
    const d = studio();
    // Juillet, échu depuis plus de trois mois, n'est plus réclamé : il lui reste d'être clôturé.
    expect(etats(d, 2026)).toEqual(['clos', 'clos', 'clos', 'clos', 'clos', 'clos', 'a-cloturer', 'retard', 'retard', 'retard', 'a-declarer', 'en-cours']);
    // Les retards sont ceux que « À faire » et le calendrier réclament, ni plus ni moins.
    expect(annee(d, 2026).filter((x) => x.etat === 'retard').map((x) => [x.periode, x.verser])).toEqual((C.tvaEchue(d, d.company, JOUR) as Obj[]).map((x) => [x.mois, x.amount]));
    // Marquée déposée au calendrier (l'occurrence du 28/11) : octobre est déclaré.
    expect(etats({ ...d, fiscalFilings: [{ id: 'tva@2026-11-28', at: 1 }] }, 2026).slice(8)).toEqual(['retard', 'declare', 'a-declarer', 'en-cours']);
    // Sans rien de clôturé, les mois d'avant la première pièce n'ont rien à dire ; ceux d'après, à venir.
    expect(etats({ ...d, closedUntil: '' }, 2026).slice(0, 4)).toEqual(['rien', 'rien', 'a-cloturer', 'a-cloturer']);
    expect(etats(d, 2027)).toEqual(Array(12).fill('avenir'));
  });

  it('le jour limite n\'est pas un retard, le lendemain si ; un mois sans rien à verser n\'est jamais réclamé', () => {
    // Novembre est en crédit et sans timbre : il se déclare jusqu'au 28, puis il ne crie pas.
    const d = studio({ documents: [vente('5', '2026-11-04', 1215.5, { applyStamp: false, stampFee: 0 })], purchases: [achat('9', '2026-11-06', 9000)] });
    expect([annee(d, 2026, { today: '2026-12-28' })[10]?.etat, annee(d, 2026, { today: '2026-12-29' })[10]?.etat]).toEqual(['a-declarer', 'a-cloturer']);
    const p = studio();
    expect([annee(p, 2026, { today: '2026-12-28' })[10]?.etat, annee(p, 2026, { today: '2026-12-29' })[10]?.etat]).toEqual(['a-declarer', 'retard']);
  });

  it('clôturé sans être déclaré, un mois reste à déclarer, puis en retard ; déclaré et clôturé, il est clos ; au forfait, rien à déclarer', () => {
    const d = studio({ closedUntil: '2026-11-30' });
    expect(etats(d, 2026).slice(6)).toEqual(['clos', 'retard', 'retard', 'retard', 'a-declarer', 'en-cours']);
    const faites = ['2026-09-28', '2026-10-28', '2026-11-28', '2026-12-28'].map((j) => ({ id: `tva@${j}`, at: 1 }));
    expect(etats({ ...d, fiscalFilings: faites }, 2026).slice(6)).toEqual(['clos', 'clos', 'clos', 'clos', 'clos', 'en-cours']);
    const f = studio({ closedUntil: '', documents: [vente('5', '2026-11-04', 500, { applyStamp: false, stampFee: 0, lines: [{ id: 'l', label: 'Pain', qty: 1, unitPrice: 500, vatRate: 0 }] })], purchases: [] });
    f.company = { ...f.company, taxRegime: 'forfaitaire' };
    expect(etats(f, 2026).slice(9)).toEqual(['rien', 'a-cloturer', 'en-cours']);
    expect(etats({ ...f, company: { ...f.company, taxRegime: 'reel' } }, 2026).slice(9)).toEqual(['rien', 'a-declarer', 'en-cours']);
  });

  it('appelés d\'une fenêtre, hors du dessin de la page, ces calculs ne relisent pas toutes les pièces pour chaque pièce', () => {
    // Combien de fois les pièces sont relues, avec dix factures puis avec quarante : le même nombre.
    const lectures = (combien: number, f: (d: Obj) => unknown) => {
      const s = studio({ documents: Array.from({ length: combien }, (_, i) => vente(String(100 + i), '2026-11-04', 100.1 + i)) }), toutes = s.documents as Obj[];
      let n = 0;
      delete s.documents;
      Object.defineProperty(s, 'documents', { enumerable: true, get: () => { n++; return toutes; } });
      f(s);
      return n;
    };
    const calculs: [string, (d: Obj) => unknown][] = [['moisDeLAnnee', (d) => annee(d, 2026)], ['leMois', (d) => mois(d, '2026-11')], ['declarationARecopier', (d) => C.declarationARecopier(d, d.company, '2026-11', { today: JOUR })]];
    for (const [nom, f] of calculs) expect([nom, lectures(40, f)]).toEqual([nom, lectures(10, f)]);
  });

  it('le mois qui s\'ouvre est le dernier fini tant qu\'il n\'est pas clôturé, puis celui en cours', () => {
    const d = studio();
    expect(C.moisAOuvrir(d, JOUR)).toBe('2026-11');
    expect(C.moisAOuvrir({ ...d, closedUntil: '2026-11-30' }, JOUR)).toBe('2026-12');
    expect(C.moisAOuvrir(d, '2027-01-03')).toBe('2026-12');
    // Une entreprise née ce mois-ci : rien avant.
    expect(C.moisAOuvrir(studio({ documents: [vente('7', '2026-12-05', 800)], purchases: [] }), JOUR)).toBe('2026-12');
    expect(C.moisAOuvrir(studio({ documents: [], purchases: [] }), JOUR)).toBe('2026-12');
  });

  it('chez le cabinet, ses dépôts et ses retards à lui ; un mois dont le jour limite tombait avant son mandat n\'en est pas un', () => {
    const d = studio(), D = [{ type: 'mensuelle', periode: '2026-10', deposee: { le: '2026-11-25' }, payee: { le: '' }, cases: { aDecaisser: '286.000' } }];
    const cabinet = new Map((C.declarationsDuCabinet(d, d.company, '2026', D, JOUR) as Obj[]).map((x) => [x.periode, x]));
    expect(etats(d, 2026, { cabinet, debut: '2026-01-05' }).slice(7)).toEqual(['retard', 'retard', 'declare', 'a-declarer', 'en-cours']);
    expect(etats(d, 2026, { cabinet, debut: '2026-10-10' }).slice(7)).toEqual(['a-cloturer', 'retard', 'declare', 'a-declarer', 'en-cours']);
    expect(annee(d, 2026, { cabinet, debut: '2026-01-05' })[9]).toMatchObject({ deposee: true, deposeeLe: '2026-11-25', parCabinet: true });
  });
});

describe('1.390.460 — ce qu\'un mois fait verser, et d\'où ça vient', () => {
  it('chaque ligne dit son montant, leur somme est le total de « À faire » au millime, et le mois dit ce qui manque', () => {
    // Une retenue de 1,5 % opérée en payant un fournisseur, un brouillon, un avoir.
    const d = studio({ purchases: [achat('1', '2026-11-06', 1000, { attachments: [], withholdingRate: 1.5, payments: [{ id: 'r', date: '2026-11-20', amount: 1172.15, method: 'virement' }] }), achat('2', '2026-11-18', 620)] });
    d.documents.push(vente('8', '2026-11-28', 500, { status: 'brouillon', number: '' }), vente('9', '2026-11-29', 100, { type: 'avoir', applyStamp: false, stampFee: 0, creditOf: '5', creditOfNumber: 'FAC-5' }));
    const x = mois(d, '2026-11'), V = C.versementDuMois(d, d.company, 2026, 11) as Obj;
    expect(x.lignes.map((l: Obj) => [l.cle, l.montant])).toEqual([['tva', V.tva], ['timbres', V.timbres], ['retenues', V.retenues]]);
    expect([x.verser, x.juste, x.limite]).toEqual([V.total, true, '2026-12-28']);
    expect(x.lignes[0]).toMatchObject({ collectee: C.round3(0.19 * (1215.5 + 1249.5 - 100)), deductible: 307.8, repris: 0 });
    expect(x.lignes[1]).toMatchObject({ n: 2 });
    expect([x.ventes, x.achats]).toEqual([{ n: 2, tickets: 0, avoirs: 1, ht: 2365, brouillons: 1, suivies: 2, manquants: ['FAC-8'] }, { n: 2, ht: 1620, sansPiece: 1 }]);
    expect([x.paye, x.payeLe, x.reste, x.attestations]).toEqual([0, '', V.total, { n: 0, montant: 0 }]);
    // Vendu moins dépensé fait le résultat des Marges, au millime.
    const r = C.simpleResult(d, d.company, { from: '2026-11-01', to: '2026-11-30' }, JOUR) as Obj;
    expect([x.vendu, C.round3(x.vendu - x.depense), x.dontPaie]).toEqual([r.produits, r.resultat, 0]);
    expect((x.controles as Obj[]).map((c) => c.id)).toEqual(expect.arrayContaining(['brouillons', 'justificatifs']));
    // Sans pièces jointes en ligne, rien à réclamer.
    expect(mois(d, '2026-11', { sansPiecesJointes: true }).achats.sansPiece).toBe(0);
  });

  it('un crédit ne se verse pas : il passe au mois suivant, et la ligne de TVA reste, à zéro', () => {
    const d = studio({ purchases: [achat('9', '2026-11-06', 9000)] }), x = mois(d, '2026-11');
    expect(x.lignes.map((l: Obj) => [l.cle, l.montant])).toEqual([['tva', 0], ['timbres', 2]]);
    expect([x.verser, x.credit]).toEqual([2, C.round3(1710 - 0.19 * 2465)]);
    // Un mois sans vente ni achat ni crédit : aucune ligne.
    expect(mois(studio(), '2026-06').lignes).toEqual([]);
  });

  it('la part paie se détaille quand le Personnel la donne ; déposée depuis la Paie, elle reste à payer tant qu\'elle n\'est pas notée payée', () => {
    const d = studio({ employees: [{ id: 'e1', name: 'Amel', grossSalary: 1500, hireDate: '2024-01-01', active: true }], payrollSettings: { tfpRate: 2, foprolosRate: 1 } });
    d.payslips = [{ id: 'b1', employeeId: 'e1', year: 2026, month: 11, gross: 1500, computed: C.computePayslip(d.employees[0], { gross: 1500, year: 2026, month: 11 }, C.payrollSettings(d)) }];
    const total = (C.versementDuMois(d, d.company, 2026, 11) as Obj).paie as number;
    expect(total).toBeGreaterThan(0);
    expect((C.montantSocial(d, 'dm-2026-11') as Obj).parts.tfp).toBeGreaterThan(0);
    const parts = (C.montantSocial(d, 'dm-2026-11') as Obj).parts as { irpp: number; tfp: number };
    const x = mois(d, '2026-11', { paie: { irpp: parts.irpp, taxes: parts.tfp, bulletins: 1 } });
    expect(x.lignes.slice(-2)).toEqual([{ cle: 'irpp', montant: parts.irpp, n: 1 }, { cle: 'taxes', montant: parts.tfp, n: 1 }]);
    expect([x.juste, x.paie, x.dontPaie > 1500]).toEqual([true, total, true]);
    // Sans le détail, une seule ligne, au même montant.
    expect(mois(d, '2026-11').lignes.slice(-1)).toEqual([{ cle: 'paie', montant: total }]);
    // Déposée depuis la Paie, « À faire » ne la réclame plus ; la page garde son montant, qui reste à payer.
    const avant = mois(d, '2026-11'), P = { paie: { irpp: parts.irpp, taxes: parts.tfp, bulletins: 1 } };
    d.socialFilings = [{ id: 'dm-2026-11', filedAt: '2026-12-20' }];
    const dep = mois(d, '2026-11', P);
    expect([dep.verser, dep.total, dep.reste, dep.paieDue, dep.juste]).toEqual([C.round3(avant.verser - total), avant.verser, avant.verser, total, true]);
    expect(dep.lignes.map((l: Obj) => l.cle)).toEqual(['tva', 'timbres', 'irpp', 'taxes']);
    // Payée, elle reste une ligne de la déclaration ; un montant noté qui n'est pas celui des bulletins se dit d'une ligne.
    d.socialFilings = [{ id: 'dm-2026-11', filedAt: '2026-12-20', paidDate: '2026-12-22', amount: total }];
    const payee = mois(d, '2026-11', P);
    expect([payee.total, payee.paye, payee.paieDue, payee.juste, payee.lignes.map((l: Obj) => l.cle)]).toEqual([avant.verser, total, 0, true, ['tva', 'timbres', 'irpp', 'taxes']]);
    d.socialFilings = [{ id: 'dm-2026-11', filedAt: '2026-12-20', paidDate: '2026-12-22', amount: 12.5 }];
    expect(mois(d, '2026-11', P).lignes.slice(-1)).toEqual([{ cle: 'payee', montant: 12.5, le: '2026-12-22' }]);
    // Et l'année dit la même somme que le mois.
    expect((annee(d, 2026)[10] as Obj).total).toBe(mois(d, '2026-11', P).total);
  });

  it('un dépôt du cabinet qui n\'écrit que son total : le total est le sien, et les lignes ne prétendent pas le faire', () => {
    const d = studio(), D = [{ type: 'mensuelle', periode: '2026-10', deposee: { le: '2026-11-25' }, payee: { le: '' }, cases: { aDecaisser: '400.000' } }];
    const cabinet = new Map((C.declarationsDuCabinet(d, d.company, '2026', D, JOUR) as Obj[]).map((x) => [x.periode, x]));
    expect(mois(d, '2026-10', { cabinet, creditDepose: (m: string) => C.tvaDuDepot(D, m) })).toMatchObject({ verser: 400, juste: false, etat: 'declare' });
  });
});

describe('1.390.460 — la déclaration à recopier', () => {
  const avecPaie = (): Obj => {
    const d = studio({ employees: [{ id: 'e1', name: 'Amel', grossSalary: 1500, hireDate: '2024-01-01', active: true }], payrollSettings: { tfpRate: 2, foprolosRate: 1 },
      purchases: [achat('1', '2026-11-06', 1000, { withholdingRate: 1.5, payments: [{ id: 'r', date: '2026-11-20', amount: 1172.15, method: 'virement' }] }), achat('2', '2026-11-18', 620)] });
    d.payslips = [{ id: 'b1', employeeId: 'e1', year: 2026, month: 11, gross: 1500, computed: C.computePayslip(d.employees[0], { gross: 1500, year: 2026, month: 11 }, C.payrollSettings(d)) }];
    return d;
  };
  const paieDe = (d: Obj) => { const p = C.declarationMensuelleSalaires(d, 2026, 11) as Obj, q = (C.montantSocial(d, 'dm-2026-11') as Obj).parts; return { lignes: p.lignes, bulletins: p.salaries, irpp: q.irpp, taxes: q.tfp }; };

  it('dans l\'ordre du formulaire, chaque chiffre avec sa base et son taux, et le total est celui du mois au millime', () => {
    const d = avecPaie(), paie = paieDe(d), x = C.declarationARecopier(d, d.company, '2026-11', { today: JOUR, paie }) as Obj, m = mois(d, '2026-11', { paie });
    expect(x.rubriques.map((r: Obj) => r.titre)).toEqual(['Retenue à la source', 'Taxe de formation professionnelle (TFP)', 'FOPROLOS', 'TVA', 'Droit de timbre']);
    expect(x.total).toBe(m.verser);
    const rs = x.rubriques[0].lignes as Obj[], tva = x.rubriques[3].lignes as Obj[];
    // 1,5 % de 1 190 toutes taxes : 17,850. Les lignes du formulaire, comme au Cabinet.
    expect(rs.map((l) => [l.ref, l.base, l.taux, l.montant]).slice(-1)).toEqual([['lignes 4 à 31', 1190, 1.5, 17.85]]);
    expect(rs.map((l) => l.cle)).toEqual(['irpp', 'css', 'rs-1.5']);
    expect(x.rubriques.slice(1, 3).map((r: Obj) => [r.lignes[0].base, r.lignes[0].taux, r.lignes[0].montant])).toEqual([[1500, 2, 30], [1500, 1, 15]]);
    expect(tva.map((l) => [l.cle, l.base, l.montant])).toEqual([['tva-19', 2465, 468.35], ['collectee', null, 468.35], ['deductible', 1620, 307.8], ['tva', null, 160.55]]);
    expect(x.rubriques[4].lignes[0]).toMatchObject({ n: 2, montant: 2 });
  });

  it('un crédit s\'écrit à part et ne se paie pas ; le crédit d\'octobre se déduit de novembre', () => {
    const d = studio({ purchases: [achat('8', '2026-10-06', 9000), achat('9', '2026-11-06', 2000)] });
    const x = C.declarationARecopier(d, d.company, '2026-11', { today: JOUR }) as Obj, tva = (x.rubriques[0].lignes as Obj[]);
    const repris = tva.find((l) => l.cle === 'repris') as Obj, credit = tva.find((l) => l.cle === 'credit') as Obj;
    expect(repris.montant).toBeGreaterThan(0);
    expect(credit.montant).toBe(C.round3(repris.montant + 380 - 468.35));
    expect([x.total, mois(d, '2026-11').verser]).toEqual([2, 2]);
  });

  it('ce qui est payé se retranche, la TVA par la banque et la part paie par la Paie', () => {
    const d = avecPaie(), total = mois(d, '2026-11').verser as number, paie = (C.montantSocial(d, 'dm-2026-11') as Obj).montant as number, tva = C.round3(total - paie) as number;
    d.movements = [{ id: 'm1', kind: 'impot', date: '2026-12-22', amount: tva, tvaPeriode: '2026-11' }];
    expect(mois(d, '2026-11')).toMatchObject({ verser: total, paye: tva, payeLe: '2026-12-22', reste: paie });
    d.socialFilings = [{ id: 'dm-2026-11', filedAt: '2026-12-23', paidDate: '2026-12-23', amount: paie }];
    expect(mois(d, '2026-11')).toMatchObject({ verser: tva, total, paye: total, payeLe: '2026-12-23', reste: 0 });
    // Un seul mouvement pour tout : la part paie n'est pas réclamée une seconde fois.
    expect(mois({ ...d, socialFilings: [], movements: [{ id: 'm1', kind: 'impot', date: '2026-12-22', amount: total, tvaPeriode: '2026-11' }] }, '2026-11')).toMatchObject({ paye: total, reste: 0 });
  });

  it('un numéro qui manque se nomme ; pris ailleurs, par la facture d\'un ticket, ou dans une série par date, il ne manque pas', () => {
    const n = (num: string, date: string, plus: Obj = {}) => vente(num, date, 100, { number: num, ...plus });
    const manque = (docs: Obj[], plus: Obj = {}) => C.numerosManquants({ documents: docs, ...plus }, '2026-11-01', '2026-11-30') as string[];
    const l = [n('FAC-2026-011', '2026-11-02'), n('FAC-2026-012', '2026-11-05'), n('FAC-2026-014', '2026-11-09'), n('FAC-2026-015', '2026-11-20')];
    expect(manque(l)).toEqual(['FAC-2026-013']);
    expect(manque([...l, n('FAC-2026-013', '2026-12-01')])).toEqual([]);
    expect(manque(l, { facturesDeTickets: [{ id: 'f', type: 'facture', number: 'FAC-2026-013', date: '2026-11-08' }] })).toEqual([]);
    expect(manque([n('20261102', '2026-11-02'), n('20261121', '2026-11-21')])).toEqual([]);
    expect(manque([n('FAC-2026-011', '2026-11-02'), n('', '2026-11-03', { status: 'brouillon' })])).toEqual([]);
  });
});
