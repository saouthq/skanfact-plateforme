// 1.266.3, puis 1.390.421 — la contribution sociale de solidarité est datée (cadrage 16 § 10.1, point 1). La loi (loi 2017-66
// art. 53, texte consolidé de l'administration fiscale) : un point sur l'imposable de l'année, sans date de fin ; un demi-point
// de 2023 à 2026 par exception ; la loi de finances 2027 ne prolonge pas l'exception. Et rien n'est dû quand l'imposable de
// l'année, déductions familiales retirées, ne dépasse pas 5 000 DT. Chaque bulletin prend le taux de son mois ; le serveur
// recalcule avec le même barème (tests/v10/paie.test.ts).
//
// Les montants discriminent : Sonia, 1 234,567 de brut, chef de famille, deux enfants, une prime imposable de 150,555
// (le bulletin calculé à la main dans tests/v10/paie.test.ts) : 13 011,254 d'imposable à l'année, donc 5,421 et un net de
// 1 120,386 en décembre 2026 ; 10,843 et 1 114,964 en janvier 2027 ; l'impôt (125,235) et le coût (1 668,655) inchangés.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Calcul = Record<string, number> & { cssExoneree?: number; regime?: Obj | null; rates: Record<string, number>; bareme: Record<string, number> };
const compta = ecranDeLaPlateforme('compta.js') as {
  computePayslip: (e: Obj, i: Obj, s: Obj) => Calcul;
  baremesPaie: (r: Obj) => Obj;
  tauxSolidarite: (regle: unknown, a?: unknown, m?: unknown) => number;
  solidariteQuiChange: (a: number, m: number) => { avant: number; taux: number } | null;
  phraseSolidarite: (a: number, m: number) => string;
  baremesNonRelus: (a: unknown, m: unknown) => { annee: number; relusJusquAu: string } | null;
  phraseCss: (calcul: Obj) => string;
  phraseBaremes: (a: number, m: number, autres?: string) => { titre: string; dit: string } | null;
  regimeDuMois: (baremes: Obj, contrat: string, a: number, m: number) => Obj;
  livreVide: (dossier: string, annee: number) => Obj & { salaries: Obj[]; bulletins: Obj[] };
  ajouterBulletin: (livre: unknown, b: unknown, baremes: Obj, qui: string, quand: number) => { ok: boolean; motif?: string; bulletin: { calcul: Calcul } };
};
const core = ecranDeLaPlateforme('core.js') as {
  payslipHtml: (slip: Obj, data: Obj, company: Obj) => string;
  payslipInputFor: (d: Obj, e: Obj, y: number, m: number) => Obj;
  controlesDuMois: (d: Obj, y: number, m: number) => { id: string; ok: boolean; titre?: string; dit?: string }[];
  DEFAULT_COMPANY: Obj;
  payrollSettings: (d: Obj) => Obj; saisieDeLaFiche: (e: Obj, s: Obj, mois?: Obj) => Obj; today: () => string;
  declarationMensuelleSalaires: (d: Obj, y: number, m: number) => { lignes: { cle: string; base: number; taux: number | null; montant: number }[] };
  cashForecast: (d: Obj, c: Obj, jours: number, jour: string, o: Obj) => { events: { kind: string; amount: number }[] };
};

const SONIA = { id: 's1', name: 'Sonia Trabelsi', grossSalary: 1234.567, headOfFamily: true, children: 2, contract: 'cdi', hireDate: '2025-03-01', active: true, cnss: '223344-55', method: 'virement' };
const SAISIE = { gross: 1234.567, workedDays: 26, absentDays: 0, bonuses: [{ label: 'Rendement', amount: 150.555, taxable: true }], deductions: [] };
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&nbsp;|[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');

describe('la contribution de solidarité suit la loi du mois', () => {
  it('la solidarité : 0,5 % jusqu\'en décembre 2026, 1 % dès janvier 2027 ; un taux choisi ou une exonération ne bougent pas', () => {
    const calcul = (y: number, m: number, reglages: Obj = {}, salarie: Obj = SONIA) => compta.computePayslip(salarie, { ...SAISIE, year: y, month: m }, compta.baremesPaie(reglages));
    const decembre = calcul(2026, 12), janvier = calcul(2027, 1);
    expect([decembre.css, decembre.net, decembre.bareme.solidarity]).toEqual([5.421, 1120.386, 0.5]);
    expect([janvier.annualTaxable, janvier.css, janvier.net, janvier.irpp, janvier.employerCost]).toEqual([13011.254, 10.843, 1114.964, 125.235, 1668.655]);
    // Le barème figé et les taux du bulletin disent celui qui s'est appliqué : le serveur recalcule avec eux le même net.
    expect([janvier.bareme.solidarity, janvier.rates.solidarity, janvier.bareme.solidariteSeuil]).toEqual([1, 1, 5000]);
    // « Enregistrer les barèmes » écrit chaque taux : 0,5 gardé en 2026, ou 1 gardé d'avant 2023, ne fige pas la loi.
    expect([calcul(2027, 3, { solidarity: 0.5 }).css, calcul(2026, 6, { solidarity: 1 }).css, calcul(2022, 6, { solidarity: 0.5 }).css]).toEqual([10.843, 5.421, 10.843]);
    // Un taux que la loi n'a jamais eu est un choix, comme 0 : il se garde, avant comme après.
    expect([calcul(2026, 12, { solidarity: 0.75 }).css, calcul(2027, 1, { solidarity: 0.75 }).css, calcul(2027, 1, { solidarity: 0 }).css]).toEqual([8.132, 8.132, 0]);
    // Le régime d'un contrat suit la même règle, et rend celui qui s'est appliqué.
    const saisonnier = { regimesContrat: { saisonnier: { solidarity: 0.5 }, civp: { solidarity: 0 } } }, enSaison = { ...SONIA, contract: 'saisonnier' };
    expect([calcul(2026, 6, saisonnier, enSaison), calcul(2027, 6, saisonnier, enSaison)].map((c) => [c.css, c.regime])).toEqual([[5.421, { solidarity: 0.5 }], [10.843, { solidarity: 1 }]]);
    expect([calcul(2027, 6, saisonnier, { ...SONIA, contract: 'civp' })].map((c) => [c.css, c.regime, compta.phraseCss(c)])).toEqual([[0, { solidarity: 0 }, '']]);
    // Sans mois, le calcul nu prend le taux réglé ; un mois lu en texte se lit comme un nombre.
    expect(compta.computePayslip(SONIA, SAISIE, compta.baremesPaie({})).css).toBe(5.421);
    expect([compta.tauxSolidarite(null, '2027', '1'), compta.tauxSolidarite('0.5', 2026, 12), compta.tauxSolidarite(1), compta.tauxSolidarite('', 2027, 1)]).toEqual([1, 0.5, 1, 1]);
  });

  it('rien n\'est dû jusqu\'à 5 000 DT d\'imposable par an, au millime près ; au-dessus, tout l\'imposable la porte', () => {
    const chef = { ...SONIA, children: 1 };   // 400 DT de déductions : 500,000 par mois après CNSS font exactement 5 000,000
    const calcul = (brut: number, y = 2027, reglages: Obj = {}) => compta.computePayslip(chef, { gross: brut, workedDays: 26, year: y, month: 1 }, compta.baremesPaie(reglages));
    expect([553.587, 553.588].map((b) => { const c = calcul(b); return [c.annualTaxable, c.css, c.cssExoneree ?? null, c.irpp]; })).toEqual([[5000, 0, 5000, 0], [5000.011, 4.167, null, 0]]);
    expect(compta.phraseCss(calcul(553.587))).toBe('non due, l\'imposable de l\'année ne dépasse pas 5\u202f000 DT');
    expect([compta.phraseCss(calcul(553.588)), compta.phraseCss(calcul(553.587, 2027, { solidarity: 0 }))]).toEqual(['', '']);
    // En 2026 aussi (l'exonération date de la loi de finances 2020). Un seuil réglé à 0 : pas de seuil.
    expect([calcul(553.587, 2026).css, calcul(553.587, 2027, { solidariteSeuil: 0 }).css]).toEqual([0, 4.167]);
  });

  // (1.390.388, Y17) Une agence de 2029 lisait 2 093,551 sur le bulletin et « Net estimé » 2 081,722 sur la fiche : l'estimation
  // n'avait pas de mois, et retenait une autre solidarité que le bulletin.
  it('le net estimé de la fiche et la prévision suivent la même règle que le bulletin, au mois du jour', () => {
    const reglages = core.payrollSettings({ payrollSettings: {} });
    const bulletin = (y: number, m: number) => compta.computePayslip(SONIA, { ...SAISIE, bonuses: [], year: y, month: m }, reglages).net;
    const estime = (mois?: Obj) => compta.computePayslip(SONIA, core.saisieDeLaFiche(SONIA, reglages, mois), reglages).net;
    expect([estime({ year: 2026, month: 12 }), estime({ year: 2029, month: 4 })]).toEqual([bulletin(2026, 12), bulletin(2029, 4)]);
    expect(estime({ year: 2029, month: 4 })).toBeLessThan(estime({ year: 2026, month: 12 }) as number);
    // Sans mois : celui d'aujourd'hui, jamais « aucun mois ».
    const [y, m] = core.today().split('-').map(Number) as [number, number];
    expect(core.saisieDeLaFiche(SONIA, reglages)).toMatchObject({ year: y, month: m });
    expect(estime()).toBe(bulletin(y, m));
    // La prévision de trésorerie, un an plus tard : le salaire à venir sort au net du bulletin.
    const d = { company: { ...core.DEFAULT_COMPANY }, employees: [SONIA], payslips: [], documents: [], purchases: [], recurring: [], movements: [], accounts: [], advances: [], fiscalDeadlines: [] };
    const prevu = core.cashForecast(d, d.company, 60, '2029-04-06', { impots: false }).events.filter((e) => e.kind === 'salaire-prevu');
    expect(prevu.map((e) => e.amount)).toEqual([-Number(bulletin(2029, 4)), -Number(bulletin(2029, 5))]);
  });

  it('le bulletin imprimé montre la solidarité de son mois, ou dit pourquoi elle n\'est pas due', () => {
    const lu = (salarie: Obj, y: number, m: number) => {
      const slip = { id: `b-${y}-${m}`, employeeId: 's1', year: y, month: m, ...SAISIE, bonuses: [], gross: salarie.grossSalary,
        computed: compta.computePayslip(salarie, { ...SAISIE, bonuses: [], gross: salarie.grossSalary, year: y, month: m }, compta.baremesPaie({})), issuedAt: `${y}-${String(m).padStart(2, '0')}-28` };
      return texte(core.payslipHtml(slip, { employees: [salarie], payslips: [], payrollSettings: {} }, core.DEFAULT_COMPANY));
    };
    expect(lu(SONIA, 2026, 12)).toMatch(/Contribution sociale de solidarité [^:]*0,50? % [^:]*4,809/);
    expect(lu(SONIA, 2027, 1)).toMatch(/Contribution sociale de solidarité [^:]*1(,00)? % [^:]*9,619/);
    expect(lu({ ...SONIA, grossSalary: 540 }, 2027, 1)).toContain('Contribution sociale de solidarité : non due, l\'imposable de l\'année ne dépasse pas 5 000 DT');
  });

  it('(CABPAIE-10) le bulletin imprimé ne dit jamais « Célibataire » : SkanFact ne sait que « chef de famille » ou non', () => {
    const N = { ...SONIA, headOfFamily: false, children: 0 };
    const data = { employees: [N], payslips: [], payrollSettings: {} };
    const slip = { id: 'b-n', employeeId: 's1', year: 2026, month: 6, ...SAISIE, computed: compta.computePayslip(N, { ...SAISIE, year: 2026, month: 6 }, compta.baremesPaie({})), issuedAt: '2026-06-28' };
    const lu = texte(core.payslipHtml(slip, data, core.DEFAULT_COMPANY));
    expect(lu).toContain('Pas chef de famille');
    expect(lu).not.toMatch(/célibataire/i);
  });

  it('le contrôle du mois dit « Barèmes de 2028 pas encore relus », pas en décembre 2027', () => {
    expect(compta.baremesNonRelus(2027, 12)).toBeNull();
    expect(compta.baremesNonRelus(2028, 1)).toEqual({ annee: 2028, relusJusquAu: '2027-12-31' });
    const avec = (y: number, m: number) => {
      const d: Obj = { employees: [SONIA], payslips: [], payrollSettings: {}, timesheets: [], leaves: [], advances: [] };
      const input = { ...core.payslipInputFor(d, SONIA, y, m), year: y, month: m };
      (d.payslips as Obj[]).push({ id: `b-${y}-${m}`, employeeId: 's1', ...input, computed: compta.computePayslip(SONIA, input, compta.baremesPaie({})), paidDate: '' });
      return core.controlesDuMois(d, y, m).find((c) => c.id === 'taux');
    };
    const janvier = avec(2028, 1);
    expect(janvier?.ok).toBe(false);
    expect(JSON.stringify(janvier)).toContain('Barèmes de 2028 pas encore relus : l\'impôt et la contribution de solidarité sont ceux de 2027');
    expect(avec(2027, 1)?.ok).toBe(true);
  });

  it('au Cabinet, un dossier tenu : 0,5 % en décembre 2026, 1 % en janvier 2027', () => {
    const calcul = (annee: number, mois: number) => {
      const l = compta.livreVide('cafe', annee);
      l.salaries = [{ id: 's1', nom: 'Sonia Trabelsi', brut: 1234.567, chefDeFamille: true, enfants: 2, contrat: 'cdi', embauche: '2025-03-01', actif: true }];
      l.bulletins = [];
      const r = compta.ajouterBulletin(l, { id: 'b1', salarieId: 's1', annee, mois, brut: 1234.567, joursTravailles: 26, joursAbsence: 0,
        primes: [{ label: 'Rendement', amount: 150.555, taxable: true }], retenues: [], prorata: null }, {}, 'cabinet', 1);
      expect(r.ok, r.motif).toBe(true);
      return r.bulletin.calcul;
    };
    expect([calcul(2027, 1).css, calcul(2027, 1).net]).toEqual([10.843, 1114.964]);
    expect([calcul(2026, 12).css, calcul(2026, 12).net]).toEqual([5.421, 1120.386]);
  });

  // Un bulletin garde son barème figé (5.0.0) : modifié au Cabinet, il ne prend ni un autre taux, ni un seuil qu'il n'avait pas.
  // Sauf celui de 2027 fait par une version qui n'avait pas lu la loi (`cssFinie`) : il se recalcule à celle de son mois.
  it('un bulletin modifié au Cabinet garde le barème de son calcul ; celui fait avant d\'avoir lu la loi de 2027 prend celui de son mois', () => {
    const livre = (annee: number) => Object.assign(compta.livreVide('cafe', annee), { bulletins: [], salaries: [{ id: 'l1', nom: 'Latifa Ayari', brut: 510, chefDeFamille: false, enfants: 0, contrat: 'cdi', embauche: '2025-03-01', actif: true },
      { id: 's1', nom: 'Sonia Trabelsi', brut: 1234.567, chefDeFamille: true, enfants: 2, contrat: 'cdi', embauche: '2025-03-01', actif: true }] });
    const l = livre(2026), apres = livre(2027);
    const poser = (id: string, salarieId: string, annee: number, mois: number, brut: number) => {
      const r = compta.ajouterBulletin(annee === 2027 ? apres : l, { id, salarieId, annee, mois, brut, joursTravailles: 26, joursAbsence: 0, primes: [], retenues: [], prorata: null }, {}, 'cabinet', 1);
      expect(r.ok, r.motif).toBe(true);
      return r.bulletin.calcul;
    };
    expect(poser('l1', 'l1', 2026, 9, 510)).toMatchObject({ annualTaxable: 4974.826, css: 0, cssExoneree: 5000 });
    // Le même, établi avant le seuil (2,073 retenus), et un bulletin de septembre au taux de 1 % qu'on lui avait réglé.
    const lus = () => [...(l.bulletins as { id: string; calcul: Calcul }[]), ...(apres.bulletins as { id: string; calcul: Calcul }[])];
    const figer = (id: string, retouche: Obj, retire: string[] = []) => {
      const b = lus().find((x) => x.id === id) as { calcul: Calcul };
      b.calcul.bareme = Object.fromEntries(Object.entries({ ...b.calcul.bareme, ...retouche }).filter(([k]) => !retire.includes(k))) as Calcul['bareme'];
      return b.calcul;
    };
    figer('l1', {}, ['solidariteSeuil']);
    expect(poser('l1', 'l1', 2026, 9, 510)).toMatchObject({ css: 2.073 });
    poser('s1', 's1', 2026, 9, 1234.567);
    figer('s1', { solidarity: 1 });
    expect(poser('s1', 's1', 2026, 9, 1234.567)).toMatchObject({ css: 9.619, rates: { solidarity: 1 } });
    // Janvier 2027 fait par l'ancienne version : solidarité 0, et la raison d'alors.
    poser('s2', 's1', 2027, 1, 1234.567);
    Object.assign(figer('s2', { solidarity: 0 }, ['solidariteSeuil']), { css: 0, cssFinie: '2026-12-31' });
    expect(compta.phraseCss((lus().find((x) => x.id === 's2') as { calcul: Obj }).calcul)).toBe('non retenue, sa règle s\'arrête le 31/12/2026');
    const refait = poser('s2', 's1', 2027, 1, 1234.567);
    expect([refait.css, 'cssFinie' in refait, compta.phraseCss(refait)]).toEqual([9.619, false, '']);
  });

  it('les phrases : ce que dit la loi autour d\'un mois, le mois où le taux change, et une loi pas encore relue', () => {
    const loi = '0,5 % jusqu\'en décembre 2026, 1 % à partir de janvier 2027 ; rien jusqu\'à 5\u202f000 DT d\'imposable par an';
    expect([compta.phraseSolidarite(2026, 12), compta.phraseSolidarite(2027, 1), compta.phraseSolidarite(2031, 6)]).toEqual([loi, loi, loi]);
    expect(compta.phraseSolidarite(2022, 12)).toContain('1 % jusqu\'en décembre 2022, 0,5 % à partir de janvier 2023');
    expect([compta.solidariteQuiChange(2027, 1), compta.solidariteQuiChange(2026, 12), compta.solidariteQuiChange(2027, 2)]).toEqual([{ avant: 0.5, taux: 1 }, null, null]);
    const cdd = compta.baremesPaie({ regimesContrat: { cdd: { solidarity: 0.5 } } });
    expect([compta.regimeDuMois(cdd, 'cdd', 2029, 2), compta.regimeDuMois(cdd, 'cdd', 2026, 6), compta.regimeDuMois(cdd, 'civp', 2027, 1)]).toEqual([{ solidarity: 1 }, { solidarity: 0.5 }, {}]);
    expect(compta.phraseBaremes(2029, 2)?.dit).toBe('SkanFact n\'a pas encore lu la loi de finances 2029 : les bulletins de février gardent l\'impôt et la contribution de solidarité de 2027, et les autres taux du dossier.');
    expect(compta.phraseBaremes(2027, 12)).toBeNull();
  });

  it('l\'exemple construit en 2027 : ses bulletins de 2027 à 1 %, ceux de 2026 à 0,5 %, rien sous le seuil', () => {
    const demo = ecranDeLaPlateforme('demo.js') as { buildDemoData: (c: Obj, jour: string) => { payslips: { year: number; computed: Calcul }[] } };
    const d = demo.buildDemoData({ ...core.DEFAULT_COMPANY }, '2027-03-28');
    const taux = (y: number) => [...new Set(d.payslips.filter((p) => p.year === y && Number(p.computed.css) > 0).map((p) => Math.round(1200 * Number(p.computed.css) / Number(p.computed.annualTaxable) * 100) / 100))];
    expect([taux(2027), taux(2026)]).toEqual([[1], [0.5]]);
    expect(d.payslips.filter((p) => (Number(p.computed.css) > 0) !== (Number(p.computed.annualTaxable) > 5000))).toEqual([]);
  });

  it('la déclaration du mois : la base de la solidarité ne compte pas qui n\'en doit pas', () => {
    const latifa = { ...SONIA, id: 'l1', name: 'Latifa Ayari', headOfFamily: false, children: 0 };
    const slip = (e: Obj, brut: number) => ({ id: `b-${String(e.id)}`, employeeId: e.id, year: 2027, month: 1, gross: brut, workedDays: 26, absentDays: 0, bonuses: [], deductions: [], computed: compta.computePayslip(e, { gross: brut, workedDays: 26, year: 2027, month: 1 }, compta.baremesPaie({})) });
    const css = core.declarationMensuelleSalaires({ employees: [SONIA, latifa], payslips: [slip(SONIA, 1234.567), slip(latifa, 510)] }, 2027, 1).lignes.find((x) => x.cle === 'css');
    expect(css).toMatchObject({ base: 961.888, taux: 1, montant: 9.619 });
  });
});
