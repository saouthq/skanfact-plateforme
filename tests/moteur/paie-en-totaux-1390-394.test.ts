// 1.390.394 — ce qu'on donne à un comptable suit son mandat. Sans la paie : les salaires d'un mois tiennent en une ligne à la
// banque, et les écritures (le livre-journal, le grand livre, le fichier FEC) portent la paie en totaux. Ni un nom, ni un net,
// nulle part ; et pas un millime ni un numéro de pièce ne change (deux chemins, un chiffre).
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Mouvement = { id: string; label: string; party: string; reference: string; amount: number; date: string; au?: string };
type Ligne = { date: string; journal: string; piece: string; account: string; label: string; tiers: string; debit: number; credit: number; numero?: number };
type Fec = { ok: boolean; texte: string; pieces: number };
type Core = {
  cashMovements: (d: unknown, co: unknown, p: unknown, a?: string) => Mouvement[];
  mouvementsSansNoms: (d: unknown, m: Mouvement[]) => Mouvement[];
  livreJournal: (d: unknown, co: unknown, p: unknown, o: unknown) => Ligne[];
  grandLivre: (d: unknown, co: unknown, p: unknown, o: unknown) => { comptes: { account: string; solde: number; lignes: Ligne[] }[] };
  fecEntreprise: (d: unknown, co: unknown, p: unknown, o?: unknown) => Fec;
  computePayslip: (e: unknown, i: unknown, s: unknown) => { net: number };
  payrollSettings: (d: unknown) => unknown;
};
const charger = (f: string, req: (n: string) => unknown) => {
  const m = { exports: {} as unknown };
  vm.runInNewContext(lireEcran(f), { module: m, exports: m.exports, require: req, console });
  return m.exports;
};
const compta = charger('v10/compta.js', () => { throw new Error('compta.js ne charge rien'); });
const core = charger('v10/core.js', () => compta) as Core;

// Trois salariés d'avril (dont un au nom à tiret long, un nom que personne ne doit pouvoir deviner), payés en deux fois ; une
// avance, une saisie versée, et un salaire noté à la main avec le nom dans son libellé.
const NOMS = ['Karim Ayadi', 'Ben Salah — Nour', 'Hela Trabelsi'];
const co = { name: 'Youssef Services', currency: 'DT', matricule: '1111111A/B/M/000' };
const donnees = () => {
  const d: Record<string, unknown> & { payslips: Record<string, unknown>[] } = {
    company: co, settings: {}, accounts: [{ id: 'b', name: 'BIAT', kind: 'banque', opening: 0, openingDate: '2029-01-01', isDefault: true }],
    employees: NOMS.map((name, i) => ({ id: `e${i}`, name, grossSalary: 1500.375 + i * 371.125, hireDate: '2026-01-01', contract: 'cdi', active: true, method: 'virement',
      ...(i === 2 ? { saisies: [{ id: 's1', creancier: 'Greffe du tribunal', versements: [{ id: 'v1', date: '2029-04-12', amount: 120.5, accountId: 'b', method: 'virement' }] }] } : {}) })),
    payslips: [], advances: [{ id: 'av1', employeeId: 'e0', date: '2029-04-10', amount: 200, accountId: 'b', method: 'virement', reference: 'AV KARIM' }],
    movements: [{ id: 'm1', date: '2029-04-20', kind: 'salaire', amount: 333.333, accountId: 'b', method: 'virement', label: 'Extra Karim Ayadi', reference: 'Salaire Karim Ayadi' },
      { id: 'm2', date: '2029-04-21', kind: 'banque', amount: 11.9, accountId: 'b', method: 'virement', label: 'Frais avril' }],
    documents: [], purchases: [], clients: [], suppliers: [], timesheets: [], leaves: [], socialFilings: [], catalog: [],
  };
  const s = core.payrollSettings(d);
  (d.employees as { id: string; grossSalary: number }[]).forEach((e, i) => {
    const x = { gross: e.grossSalary, workedDays: 26 };
    d.payslips.push({ id: `p${i}`, employeeId: e.id, year: 2029, month: 4, ...x, computed: core.computePayslip(e, x, s), paidDate: i < 2 ? '2029-05-03' : '2029-05-05', accountId: 'b', method: 'virement', reference: 'ORDRE 7' });
  });
  return d;
};
const nets = (d: ReturnType<typeof donnees>) => d.payslips.map((p) => (p.computed as { net: number }).net);
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const AN = { from: '2029-01-01', to: '2029-12-31' };
// Un nom, un prénom, un créancier ou un net : rien de cela dans ce qui part.
const rienDUnSalarie = (texte: string, d: ReturnType<typeof donnees>) => {
  for (const mot of [...NOMS.flatMap((n) => n.split(/[ —]+/)), 'KARIM', 'Greffe', 'Extra']) expect(texte).not.toContain(mot);
  for (const n of nets(d)) for (const ecrit of [String(n), n.toFixed(3), n.toFixed(3).replace('.', ',')]) expect(texte).not.toContain(ecrit);
};

describe('la paie en totaux, pour un comptable dont le mandat ne la comprend pas (1.390.394)', () => {
  it('à la banque, les salaires d\'un mois tiennent en une ligne : combien, de quel mois, pour combien', () => {
    const d = donnees(), avant = core.cashMovements(d, co, AN, 'b'), apres = core.mouvementsSansNoms(d, avant);
    expect(avant.filter((m) => NOMS.includes(m.party))).toHaveLength(4);
    expect(apres.map((m) => [m.label, m.party, m.reference, m.date, m.au])).toEqual([
      ['1 avance sur salaire d\'avril 2029', '', '', '2029-04-10', '2029-04-10'],
      ['1 versement de saisie sur salaire d\'avril 2029', '', '', '2029-04-12', '2029-04-12'],
      ['Salaires et charges', '', '', '2029-04-20', undefined],
      ['Frais avril', 'Frais bancaires', '', '2029-04-21', undefined],
      ['3 salaires d\'avril 2029', '', '', '2029-05-03', '2029-05-05'],
    ]);
    expect(apres.at(-1)?.amount).toBe(r3(-nets(d).reduce((a, n) => a + n, 0)));
    expect(r3(apres.reduce((a, m) => a + m.amount, 0))).toBe(r3(avant.reduce((a, m) => a + m.amount, 0)));
    rienDUnSalarie(JSON.stringify(apres.map((m) => ({ ...m, id: '', payslipId: '' }))), d);
  });

  it('les écritures portent la paie en totaux : mêmes pièces, mêmes numéros, mêmes soldes, aucun salarié', () => {
    const d = donnees(), nomme = core.livreJournal(d, co, AN, {}), total = core.livreJournal(d, co, AN, { paieEnTotaux: true });
    expect(nomme.some((l) => l.label.includes('Karim'))).toBe(true);
    expect(total.length).toBeLessThan(nomme.length);
    // Le bulletin : une ligne par rubrique, son libellé sans le nom ni le tiret qui le précédait.
    expect([...new Set(total.filter((l) => l.journal === 'PAIE').map((l) => l.label))].sort()).toEqual(['CNSS', 'Charges patronales', 'IRPP et contribution sociale', 'Salaire avril 2029', 'TFP et FOPROLOS', 'TFP et FOPROLOS à payer']);
    expect(total.filter((l) => l.label === 'Paiement salaire avril 2029' && l.debit).map((l) => l.date)).toEqual(['2029-05-03', '2029-05-05']);
    const pieces = (x: Ligne[]) => [...new Set(x.map((l) => `${l.numero} ${l.journal} ${l.piece} ${l.date}`))];
    // La référence d'un salaire noté à la main nomme le salarié : sa nature la remplace.
    expect(pieces(total)).toEqual(pieces(nomme).map((x) => x.replace('Salaire Karim Ayadi', 'Salaires et charges')));
    expect(pieces(nomme).filter((x) => x.includes('Salaire Karim Ayadi'))).toHaveLength(1);
    const soldes = (x: Ligne[]) => { const s: Record<string, number> = {}; x.forEach((l) => { s[l.account] = r3((s[l.account] ?? 0) + l.debit - l.credit); }); return s; };
    expect(soldes(total)).toEqual(soldes(nomme));
    // Hela est payée seule ce jour-là : la banque dit ce qui en sort, comme le livre du serveur ; jamais à qui.
    const sansLaSeule = total.filter((l) => l.date !== '2029-05-05');
    rienDUnSalarie(JSON.stringify(sansLaSeule), d);
    for (const mot of ['Hela', 'Trabelsi', 'Greffe']) expect(JSON.stringify(total)).not.toContain(mot);
  });

  it('le grand livre et le fichier FEC suivent la même règle ; sans elle, ils restent ceux du propriétaire', () => {
    const d = donnees(), gl = core.grandLivre(d, co, AN, { compte: '', paieEnTotaux: true }), glNomme = core.grandLivre(d, co, AN, {});
    expect(gl.comptes.map((c) => [c.account, c.solde])).toEqual(glNomme.comptes.map((c) => [c.account, c.solde]));
    const fec = core.fecEntreprise(d, co, AN, { paieEnTotaux: true }), fecNomme = core.fecEntreprise(d, co, AN);
    expect([fec.ok, fecNomme.ok, fec.pieces]).toEqual([true, true, fecNomme.pieces]);
    expect(fecNomme.texte).toContain('Karim Ayadi');
    for (const texte of [JSON.stringify(gl), fec.texte]) for (const mot of ['Karim', 'Ayadi', 'Nour', 'Salah', 'Hela', 'Trabelsi', 'Greffe']) expect(texte).not.toContain(mot);
  });
});
