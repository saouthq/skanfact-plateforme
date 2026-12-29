// 1.390.481 : ce que la session des vidéos a relevé dans les calculs (constats 27, 32, 34, 65, 78, 87, 116 du 29/12/2026).
//   - le coût prévu d'une affaire : celui du devis, sinon son budget, sinon « inconnu », jamais zéro ;
//   - une semaine d'heures coûte ce que dira le dossier de l'affaire, au millime ;
//   - rouvrir : on choisit un mois, et rien de ce mois ne reste fermé ;
//   - une pièce en anglais écrit ses dates en lettres ; les cadres du relevé ne s'emboîtent pas ;
//   - une contre-passation annonce le premier jour ouvert.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj, KC = ecranDeLaPlateforme('compta.js') as Obj;
const co: Obj = { ...C.DEFAULT_COMPANY, name: 'Menuiserie Ben Salah', currency: 'DT', stampFee: 1, regimeTva: 'reel' };
const lisible = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ');

describe('1.390.481 : le coût prévu d\'une affaire', () => {
  const devis = (projectId: string, lignes: Obj[]): Obj => ({ id: `q${projectId}`, type: 'devis', status: 'accepté', number: `DEV-${projectId}`, date: '2026-11-02', projectId, clientId: 'c1', currency: 'DT', lines: lignes });
  const ligne = (unitPrice: number, unitCost?: number): Obj => ({ label: 'Pose', qty: 1, unitPrice, vatRate: 19, ...(unitCost === undefined ? {} : { unitCost }) });
  const achat = (projectId: string, ht: number): Obj => ({ id: `a${projectId}`, kind: 'facture', number: `F-${projectId}`, date: '2026-11-20', supplierId: 's1', projectId, currency: 'DT', payments: [], lines: [{ label: 'Bois', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge' }] });
  const dossier = (): Obj => ({ company: co, clients: [{ id: 'c1', name: 'Café El Walima' }], suppliers: [{ id: 's1', name: 'Bois du Sahel' }], catalog: [], stockAdjustments: [], employees: [], payslips: [], projectTime: [], payrollSettings: { heuresMois: 208 },
    projects: [{ id: 'B', name: 'Avec budget', budget: 1500 }, { id: 'S', name: 'Sans budget' }, { id: 'P', name: 'En partie' }, { id: 'D', name: 'Devis chiffré', budget: 9000 }, { id: 'R', name: 'Sans devis', budget: 700 }].map((p) => ({ clientId: 'c1', status: 'en cours', startDate: '2026-11-01', ...p })),
    documents: [devis('B', [ligne(2600)]), devis('S', [ligne(2600)]), devis('P', [ligne(1000, 400), ligne(1600)]), devis('D', [ligne(2600, 1800.5)])],
    purchases: [achat('B', 1201), achat('S', 1201), achat('P', 500), achat('D', 900.25), achat('R', 300)] });
  const prevu = (id: string) => { const p = C.projectMargin(dossier(), co, id).planned; return p && [p.source, p.cost, p.margin, p.complete]; };

  it('les lignes du devis quand toutes ont un coût, sinon le budget, sinon inconnu : jamais « prévu 0 »', () => {
    expect(prevu('B')).toEqual(['budget', 1500, 1100, false]);
    expect(prevu('S')).toEqual(['', null, null, false]);
    expect(C.projectMargin(dossier(), co, 'S').planned.rate).toBeNull();
    // Des lignes chiffrées, d'autres non, et pas de budget : ce qu'elles disent, trop bas, et dit.
    expect(prevu('P')).toEqual(['partiel', 400, 2200, false]);
    // Un devis entièrement chiffré l'emporte sur le budget.
    expect(prevu('D')).toEqual(['devis', 1800.5, 799.5, true]);
    expect(prevu('R')).toBeNull();
  });

  it('l\'avancement se lit sur le coût prévu, budget compris ; inconnu, il ne se calcule pas ; l\'état des chantiers dit lequel manque', () => {
    const d = dossier();
    expect(C.avancementAffaire(C.projectMargin(d, co, 'B'))).toMatchObject({ pourcent: 80.1, prevuCout: 1500, attendue: 1100 });
    expect(C.avancementAffaire(C.projectMargin(d, co, 'S'))).toBeNull();
    const e = C.etatDesChantiers(d, co, '2026-11-30');
    expect(e.chantiers.map((c: Obj) => [c.id, c.avecDevis, !!c.av]).sort()).toEqual([['B', true, true], ['D', true, true], ['P', true, true], ['R', false, false], ['S', true, false]]);
    expect(e.sansDevis).toBe(2);
  });

  it('la feuille de l\'affaire dit d\'où vient le prévu, et un tiret quand il est inconnu', () => {
    const avec = lisible(C.affaireHtml(dossier(), co, 'B')), sans = lisible(C.affaireHtml(dossier(), co, 'S'));
    expect(avec).toContain('Prévu (devis et budget)');
    expect(avec).toMatch(/Coût 1.500,000 1.201,000/);
    expect(sans).toContain('Prévu (devis)');
    expect(sans).toMatch(/Coût — 1.201,000/);
    expect(sans).toMatch(/Marge — /);
  });

  it('une semaine d\'heures, comptée jour par jour, coûte ce que le dossier de l\'affaire affichera', () => {
    const d = dossier();
    d.employees = [{ id: 'e1', name: 'Karim', grossSalary: 1187.35, contract: 'cdi', hireDate: '2025-01-01' }];
    const ch = C.coutHoraire(d, 'e1', 2026, 11);
    expect(ch.coutMois).toBeGreaterThan(0);
    // Des heures où la somme des jours arrondis et l'arrondi de la somme diffèrent : sans elles, l'essai ne prouverait rien.
    const heures = Array.from({ length: 32 }, (_, i) => (i + 1) / 4).find((h) => C.round3(5 * h * ch.coutMois / ch.heuresMois) !== C.round3(5 * C.coutDesHeures(ch, h)));
    expect(heures).toBeDefined();
    d.projectTime = [9, 10, 11, 12, 13].map((j) => ({ id: `t${j}`, projectId: 'B', employeeId: 'e1', date: `2026-11-${String(j).padStart(2, '0')}`, hours: heures }));
    expect(C.projectMargin(d, co, 'B').mainOeuvre).toBe(C.round3(5 * C.coutDesHeures(ch, heures)));
    expect(C.coutDesHeures({ coutMois: 900, heuresMois: 0 }, 8)).toBe(0);
  });
});

describe('1.390.481 : rouvrir un mois clôturé', () => {
  const clos = (jusqua: string, dates: string[]): Obj => ({ closedUntil: jusqua, closureLog: [{ action: 'cloture', until: jusqua, previous: '' }], documents: dates.map((date) => ({ date })) });
  it('les mois clôturés, le dernier d\'abord, chacun avec ce qui reste fermé une fois qu\'il est rouvert', () => {
    expect(C.closedMonths(clos('2026-12-31', ['2026-10-05', '2027-01-03'])).map((m: Obj) => [m.month, m.label, m.until])).toEqual([['2026-12', 'décembre 2026', '2026-11-30'], ['2026-11', 'novembre 2026', '2026-10-31'], ['2026-10', 'octobre 2026', '']]);
    expect(C.closedMonths({ documents: [{ date: '2026-10-05' }] })).toEqual([]);
    // Fermé au milieu d'un mois (une date écrite avant, « 01/12 ») : ce mois se rouvre en entier.
    expect(C.closedMonths(clos('2026-12-01', ['2026-11-05'])).map((m: Obj) => m.until)).toEqual(['2026-11-30', '']);
    // Vingt ans fermés d'un coup : dix ans se proposent, et le dernier de la liste laisse le reste fermé.
    const long = C.closedMonths(clos('2026-12-31', ['2005-01-10']));
    expect([long.length, long[119].until]).toEqual([120, '2016-12-31']);
  });
  it('le mois choisi se rouvre du premier jour au dernier, ceux d\'avant restent fermés', () => {
    const d = clos('2026-12-31', ['2026-10-05']);
    const decembre = C.closedMonths(d)[0];
    expect(C.reopenPeriod(d, decembre.until, { reason: 'Facture oubliée' })).toEqual({ ok: true, until: '2026-11-30' });
    expect(['2026-11-30', '2026-12-01', '2026-12-31'].map((j) => C.isClosedDate(d, j))).toEqual([true, false, false]);
  });
});

describe('1.390.481 : une date dans la langue de la pièce', () => {
  it('en anglais, le mois s\'écrit ; en français, rien ne change', () => {
    expect([C.fmtDateLangue('2027-04-08', 'en'), C.fmtDateLangue('2027-04-08', 'fr'), C.fmtDateLangue('', 'en'), C.fmtDateLangue('2026-12-31')]).toEqual(['8 April 2027', '08/04/2027', '', '31/12/2026']);
  });
  it('le relevé, son message et ses relances en anglais n\'ont plus une date en chiffres', () => {
    const f: Obj = { id: 'f1', type: 'facture', number: 'FAC-2027-004', status: 'envoyée', lang: 'en', date: '2027-03-09', dueDate: '2027-04-08', clientId: 'c1', currency: 'DT', regimeTva: 'reel', applyStamp: false, calcul: 2, lines: [{ label: 'Website', qty: 1, unitPrice: 100, vatRate: 19 }],
      payments: [{ id: 'p1', date: '2027-03-20', amount: 20, method: 'cheque', reference: 'CH-7' }, { id: 'p2', date: '2027-03-25', amount: -20, method: 'cheque', rejetDe: 'p1' }] };
    const client: Obj = { id: 'c1', name: 'Blue Lantern Books', lang: 'en', email: 'emma@example.com' }, d: Obj = { company: co, clients: [client], documents: [f] };
    const r = C.releveClient(d, 'c1', co, { natif: true, date: '2027-05-02' });
    const releve = lisible(C.releveHtml(r, co)), mail = C.mailReleve(r, co), relance = C.emailFor('relance1', f, client, co, { jours: 24 }, d), groupe = C.relanceGroupee([{ doc: f, remaining: 119, daysLate: 24, level: 1 }], client, co, 1, d);
    expect(releve).toContain('9 March 2027');
    expect(releve).toContain('8 April 2027');
    expect(mail.body).toContain('as at 2 May 2027');
    expect(relance.body).toContain('due on 8 April 2027');
    expect(relance.body).toContain('Your cheque CH-7 of 20 March 2027');
    expect(relance.body).toContain('returned unpaid on 25 March 2027');
    expect(JSON.stringify(groupe)).toContain('of 9 March 2027, due 8 April 2027');
    for (const t of [releve, mail.subject, mail.body, relance.body, JSON.stringify(groupe)]) expect(t).not.toMatch(/\d\d\/\d\d\/\d{4}/);
  });
  it('« Échu » et « À échoir » du relevé : un cadre chacun', () => {
    const css = C.releveHtml({ lignes: [], currency: 'DT', lang: 'fr', client: {}, date: '2026-12-01', total: 0, echu: 0, aVenir: 0 }, co);
    expect(css).toContain('.recap > div { border');
    expect(css).not.toMatch(/\.recap div \{/);
  });
});

describe('1.390.481 : la contre-passation annonce le premier jour ouvert', () => {
  const livre = (valideJusqua: string): Obj => ({ exercice: { annee: 2026, du: '2026-01-01', au: '2026-12-31', valideJusqua }, ecritures: [] });
  const e = { date: '2026-11-15', source: 'saisie' };
  it('l\'exercice validé en entier : l\'exercice suivant, dès l\'ouverture de la fenêtre ; sinon, après la période validée', () => {
    expect(KC.dateDuMiroir(livre('2026-12-31'), e, '2026-12-31')).toBe('2027-01-01');
    // Le jour choisi dans l'exercice suivant se garde.
    expect(KC.dateDuMiroir(livre('2026-12-31'), e, '2027-01-08')).toBe('2027-01-08');
    expect(KC.dateDuMiroir(livre('2026-11-30'), e, '2026-11-20')).toBe('2026-12-01');
    expect(KC.dateDuMiroir(livre('2026-11-30'), e, '2027-02-01')).toBe('2026-12-31');
    // Rien de validé : comme avant, dans l'exercice et jamais avant l'écriture.
    expect(['2026-10-01', '2026-12-05', '2027-02-01'].map((j) => KC.dateDuMiroir(livre(''), e, j))).toEqual(['2026-11-15', '2026-12-05', '2026-12-31']);
    expect([KC.dateDuMiroir(livre(''), { date: '2026-01-01', source: 'an' }, '2026-06-01'), KC.dateDuMiroir(livre('2026-03-31'), { date: '2026-01-01', source: 'an' }, '2026-06-01')]).toEqual(['2026-01-01', '2026-04-01']);
  });
});
