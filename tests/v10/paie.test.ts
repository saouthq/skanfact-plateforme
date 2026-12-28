// La paie du dossier v10, tenue par le serveur (0014, brique 31 ; docs/paie.md). Ce que le serveur
// garantit, quel que soit ce que l'interface lui envoie :
//   - chaque bulletin se recalcule au serveur au même millime que l'écran de la v10, chacun de ses
//     montants (deux chemins, un chiffre), et la déclaration CNSS de chaque trimestre est la sienne ;
//   - un bulletin garde le barème qui l'a calculé : une loi de finances plus tard, il se relit et se
//     paie sans changer d'un millime ;
//   - un bulletin qui ne tombe pas juste, sans son barème, au brut nul ou au net négatif se refuse,
//     et rien de l'envoi n'est écrit ;
//   - chaque geste a sa trace, chaque LECTURE aussi (03 D10) ; la base elle-même ne montre la paie
//     qu'à ceux qui la font, et la masse salariale se lit sans un nom.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue, requetes } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { declarerGestesPaie } from '../../serveur/paie/gestes.ts';
import { routesPaie } from '../../serveur/paie/routes.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { MONTANTS } from '../../serveur/v10/paie.ts';
import { texteConnu } from '../../textes/index.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';
import { demo, ecranDeLaPlateforme, entier, exiger, hasard, type Societe } from '../moteur/v10.ts';

type Reglages = Record<string, unknown>;
type Salarie10 = { id: string; name: string; contract?: string; grossSalary?: number; headOfFamily?: boolean; children?: number; [k: string]: unknown };
type Saisie10 = { year?: number; month?: number; gross?: number; workedDays?: number; absentDays?: number; bonuses?: { label?: string; amount: number; taxable?: boolean }[]; deductions?: { label?: string; amount: number }[]; prorata?: Record<string, unknown> | null };
type Calcul10 = Record<string, unknown>;
type Bulletin10 = Saisie10 & { id: string; employeeId: string; year: number; month: number; computed: Calcul10; paidDate?: string; [k: string]: unknown };
// L'écran de la PLATEFORME (la v10 et ses adaptations : un bulletin y fige son barème), et la v10 telle
// qu'elle est (le banc), pour ce qu'elle dit d'un dossier entier.
const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: Salarie10, i: Saisie10, s: Reglages) => Calcul10; baremesPaie: (r: Reglages) => Reglages; tauxSolidarite: (regle: unknown, a: number, m: number) => number };
const banc = exiger('../../banc/v10/compta.js') as { computePayslip: (e: Salarie10, i: Saisie10, s: Reglages) => Calcul10 };
const core = exiger('../../banc/v10/core.js') as {
  payrollSettings: (d: unknown) => Reglages;
  payrollCost: (d: unknown, periode: { from: string; to: string }) => number;
  cnssDeclaration: (d: unknown, annee: number, trimestre: number) => { slips: number; base: number; employee: number; employer: number; accident: number; total: number;
    rows: { employeeId: string; months: number; days: number; base: number; employee: number; employer: number; accident: number; total: number }[] };
  DEFAULT_COMPANY: Societe;
};

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
// Ce que le point de contact envoie : un nombre non entier en texte exact (web/public/plateforme/pont.js).
function encoder(v: unknown): unknown {
  if (typeof v === 'number' && !Number.isInteger(v)) return { '~n': String(v) };
  if (Array.isArray(v)) return v.map(encoder);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)]));
  return v;
}
async function personne(prefixe: string) {
  const email = `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prefixe, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton };
}
async function essai() {
  const { jeton } = await personne('paie');
  const ent = String((await appeler('POST', '/entreprises-essai', jeton)).corps.id);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton);   // le dossier naît au premier chargement
  const revisions = new Map<string, number>();
  // Envoie des objets du dossier (null : le retirer), avec la révision que l'interface en connaît.
  const envoyer = async (collection: string, objets: [string, unknown][], rang = 0) => {
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, {
      changements: objets.map(([cle, contenu], i) => ({ collection, cle, rang: contenu === null ? null : rang + i, revision: revisions.get(`${collection}/${cle}`) ?? null, contenu: contenu === null ? null : encoder(contenu) })),
    });
    if (r.statut === 200) {
      for (const [i, x] of (r.corps.revisions as { revision: number | null }[]).entries()) {
        const k = `${collection}/${objets[i]?.[0]}`;
        if (x.revision === null) revisions.delete(k); else revisions.set(k, x.revision);
      }
    }
    return r;
  };
  const idDe = async (ref: string) => String((await admin.query('select id from paie.bulletin where entreprise = $1 and ref_v10 = $2', [ent, ref])).rows[0]?.id ?? '');
  const lire = async (ref: string) => (await appeler('GET', `/entreprises/${ent}/paie/bulletins/${await idDe(ref)}`, jeton)).corps;
  const trace = async () => (await admin.query(`select geste from socle.audit where entreprise = $1 and geste like 'paie.%' and not lecture order by instant, id`, [ent])).rows.map((x) => String(x.geste));
  const inviter = async (role: string) => {
    const p = await personne(role);
    const invitation = String((await appeler('POST', `/entreprises/${ent}/invitations`, jeton, { email: p.email, roles: [role] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', p.jeton, { jeton: invitation });
    await appeler('POST', '/moi/code', p.jeton, { methode: 'application' });
    const utilisateur = String((await admin.query('select id from socle.utilisateur where email = $1', [p.email])).rows[0].id);
    return { ...p, utilisateur };
  };
  return { jeton, ent, envoyer, idDe, lire, trace, inviter };
}

// Un salarié tel que la fiche de la v10 l'écrit.
const salarie = (id: string, x: Partial<Salarie10> = {}): Salarie10 => ({
  id, name: 'Sonia Trabelsi', cin: '09876543', cnss: '223344-55', position: 'Comptable', contract: 'cdi', hireDate: '2025-03-01', endDate: '',
  grossSalary: 1234.567, headOfFamily: true, children: 2, method: 'virement', iban: 'TN59 1000 6035 1835 9847 8831', notes: '', ...x,
});
const REGLAGES = ecran.baremesPaie({});
// Un bulletin tel que l'écran de la plateforme l'établit : la saisie du mois, et son calcul (barème figé).
const bulletin = (id: string, e: Salarie10, annee: number, mois: number, saisie: Saisie10 = {}, reglages: Reglages = REGLAGES, x: Partial<Bulletin10> = {}): Bulletin10 => {
  const i = { gross: e.grossSalary ?? 0, workedDays: 26, absentDays: 0, bonuses: [], deductions: [], ...saisie };
  // (1.266.3) Le mois passe au calcul, comme l'écran l'établit : la CSS est datée.
  return { id, employeeId: e.id, year: annee, month: mois, ...i, computed: ecran.computePayslip(e, { year: annee, month: mois, ...i }, reglages), paidDate: '', accountId: '', method: 'virement', reference: '', issuedAt: `${annee}-${String(mois).padStart(2, '0')}-28`, ...x };
};
const periode = (a: number, t: number) => ({ from: `${a}-${String((t - 1) * 3 + 1).padStart(2, '0')}-01`, to: `${a}-${String(t * 3).padStart(2, '0')}-${t === 1 || t === 4 ? 31 : 30}` });

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  declarerGestesPaie();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesPaie(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('la paie du dossier v10, tenue par le serveur', () => {
  it('les bulletins de l\'exemple de cinq ans se recalculent au serveur au millime de l\'écran, et chaque déclaration CNSS est celle de la v10', async () => {
    const e = await essai();
    const d = demo.buildDemoData({ ...core.DEFAULT_COMPANY }, '2026-09-28') as unknown as { employees: Salarie10[]; payslips: Bulletin10[] };
    const reglages = core.payrollSettings(d);
    // L'écran de la plateforme calcule chaque bulletin comme la v10 (ses montants n'ont pas bougé d'un
    // millime), et fige en plus le barème et la situation qui l'ont calculé. Une chose a changé, la solidarité (1.390.421) :
    // la v10 prenait le même taux tous les mois, la plateforme prend celui de la loi, et rien jusqu'à 5 000 DT par an.
    let exoneres = 0;
    for (const p of d.payslips) {
      const s = d.employees.find((x) => x.id === p.employeeId) as Salarie10;
      const avant = banc.computePayslip(s, p, { ...reglages, solidarity: ecran.tauxSolidarite(reglages.solidarity, p.year, p.month) });
      if (Number(avant.annualTaxable) <= 5000) { exoneres++; avant.net = Math.round((Number(avant.net) + Number(avant.css)) * 1000) / 1000; avant.css = 0; }
      p.computed = ecran.computePayslip(s, p, reglages);
      for (const [, a] of MONTANTS) expect(p.computed[a], `${p.id} ${a}`).toBe(avant[a]);
      expect(p.computed.bareme).toBeTruthy();
    }
    expect(exoneres).toBeLessThan(d.payslips.length / 2);
    expect((await e.envoyer('employees', d.employees.map((s) => [s.id, s]))).statut).toBe(200);
    const envoi = await e.envoyer('payslips', d.payslips.map((p) => [p.id, p]));
    expect(envoi.statut, JSON.stringify(envoi.corps)).toBe(200);

    const faux: string[] = [];
    for (const p of d.payslips) {
      const lu = await e.lire(p.id);
      const montants = lu.montants as Record<string, string>;
      for (const [n, a] of MONTANTS) {
        if (n === 'brutDeBase' || n === 'apresCnss') continue;   // la saisie, et un montant qui ne se garde pas
        if (entier(montants[n], 3) !== entier(p.computed[a] as number, 3)) faux.push(`${p.id} ${n} : écran ${String(p.computed[a])}, serveur ${montants[n]}`);
      }
    }
    expect(faux).toEqual([]);
    expect(d.payslips.length).toBeGreaterThan(70);
    // Chaque trimestre : la déclaration du serveur est celle de la v10, salarié par salarié.
    const refs = new Map((await admin.query('select id, ref_v10 from paie.salarie where entreprise = $1', [e.ent])).rows.map((r) => [String(r.id), String(r.ref_v10)]));
    let trimestres = 0;
    for (const annee of [...new Set(d.payslips.map((p) => p.year))]) {
      for (const t of [1, 2, 3, 4]) {
        const v = core.cnssDeclaration(d, annee, t);
        if (!v.slips) continue;
        trimestres++;
        const s = (await appeler('GET', `/entreprises/${e.ent}/paie/cnss?annee=${annee}&trimestre=${t}`, e.jeton)).corps as {
          bulletins: number; totaux: Record<string, string>; lignes: { salarie: { id: string }; mois: number; jours: string; assiette: string; total: string }[] };
        expect(s.bulletins, `${annee} T${t}`).toBe(v.slips);
        expect([s.totaux.assiette, s.totaux.partSalarie, s.totaux.partEmployeur, s.totaux.accident, s.totaux.total].map((x) => entier(x, 3)), `${annee} T${t}`)
          .toEqual([v.base, v.employee, v.employer, v.accident, v.total].map((x) => entier(x, 3)));
        expect(s.lignes.map((l) => [refs.get(l.salarie.id), l.mois, entier(l.jours, 3), entier(l.assiette, 3), entier(l.total, 3)]).sort(), `${annee} T${t}`)
          .toEqual(v.rows.map((r) => [r.employeeId, r.months, entier(r.days, 3), entier(r.base, 3), entier(r.total, 3)]).sort());
        // La masse salariale du trimestre : le coût employeur que la v10 compte sur la même période.
        const masse = (await appeler('GET', `/entreprises/${e.ent}/paie/masse?du=${periode(annee, t).from}&au=${periode(annee, t).to}`, e.jeton)).corps;
        expect(entier(String(masse.coutEmployeur), 3), `${annee} T${t}`).toBe(entier(core.payrollCost(d, periode(annee, t)), 3));
        expect(masse.bulletins).toBe(v.slips);
      }
    }
    expect(trimestres).toBeGreaterThan(15);
    // Chaque bulletin, chaque salarié a laissé sa trace, une seule fois.
    const traces = await e.trace();
    expect(traces.filter((g) => g === 'paie.bulletin.etablir')).toHaveLength(d.payslips.length);
    expect(traces.filter((g) => g === 'paie.salarie.enregistrer')).toHaveLength(d.employees.length);
  });

  it('200 bulletins tirés au hasard (barèmes, régimes de contrat, absences, primes, retenues, familles) : les mêmes montants qu\'à l\'écran', async () => {
    const e = await essai();
    const h = hasard(20260929);
    const salaries: Salarie10[] = [];
    const bulletins: Bulletin10[] = [];
    while (bulletins.length < 200) {
      const k = bulletins.length;
      const reglages = ecran.baremesPaie({
        cnssEmployee: h.parmi([9.18, 9.18, 8.5]), cnssEmployer: h.parmi([16.57, 12.5]), accidentRate: h.parmi([0.4, 1.2, 4]),
        tfpRate: h.parmi([2, 1, 0]), foprolosRate: h.parmi([1, 0]), solidarity: h.parmi([1, 0.5, 0]), proRate: h.parmi([10, 5]),
        proCap: h.parmi([2000, 1500]), headOfFamily: h.parmi([300, 150]), perChild: h.parmi([100, 90]), maxChildren: h.parmi([4, 3]),
        ...(h.suivant() < 0.3 ? { brackets: [{ upTo: 5000, rate: 0 }, { upTo: 20000, rate: 26 }, { upTo: 30000, rate: 28 }, { upTo: 50000, rate: 32 }, { upTo: null, rate: 35 }] } : {}),
        regimesContrat: { civp: { cnssEmployee: 0, cnssEmployer: 0, sansIrpp: true }, cdd: { cnssEmployer: 12.5 }, saisonnier: { solidarity: 0.5 } },
      });
      const s = salarie(`s${k}`, {
        name: `Salarié ${k}`, contract: h.parmi(['cdi', 'cdd', 'civp', 'saisonnier']), headOfFamily: h.suivant() < 0.5, children: h.entre(0, 6),
        grossSalary: h.parmi([450, 1200.5, 2345.678, h.decimal(9000, 3)]),
      });
      const b = bulletin(`b${k}`, s, 2026, h.entre(1, 12), {
        workedDays: h.parmi([26, 22, 25.5]), absentDays: h.parmi([0, 0, 1, 0.5, 3.5]),
        bonuses: Array.from({ length: h.parmi([0, 1, 2]) }, () => ({ label: 'Prime', amount: h.parmi([400, 55.555, h.decimal(1000, 3)]), taxable: h.suivant() < 0.7 })),
        deductions: Array.from({ length: h.parmi([0, 0, 1]) }, () => ({ label: 'Avance', amount: h.parmi([200, 33.333]) })),
      }, reglages);
      // Seuls les bulletins que le formulaire de la v10 laisse enregistrer (un brut, un net positif).
      if (!(Number(b.computed.gross) > 0 && Number(b.computed.net) >= 0)) continue;
      salaries.push(s);
      bulletins.push(b);
    }
    // (1.390.91) Les régimes de contrat vivent dans les réglages de paie du dossier, comme chez un client : le serveur y
    // lit qu'un CIVP ne cotise pas et ne paie pas d'impôt.
    expect((await e.envoyer('_racine', [['payrollSettings', { regimesContrat: { civp: { cnssEmployee: 0, cnssEmployer: 0, sansIrpp: true }, cdd: { cnssEmployer: 12.5 }, saisonnier: { solidarity: 0.5 } } }]])).statut).toBe(200);
    expect((await e.envoyer('employees', salaries.map((s) => [s.id, s]))).statut).toBe(200);
    const envoi = await e.envoyer('payslips', bulletins.map((b) => [b.id, b]));
    expect(envoi.statut, JSON.stringify(envoi.corps)).toBe(200);
    const lignes = new Map((await admin.query('select ref_v10, net, irpp, css, cout_employeur, frais_pro from paie.bulletin where entreprise = $1', [e.ent])).rows.map((r) => [String(r.ref_v10), r]));
    const faux: string[] = [];
    for (const b of bulletins) {
      const r = lignes.get(b.id);
      const paires: [string, unknown, unknown][] = [['net', b.computed.net, r?.net], ['irpp', b.computed.irpp, r?.irpp], ['css', b.computed.css, r?.css], ['coût', b.computed.employerCost, r?.cout_employeur], ['frais pro', b.computed.pro, r?.frais_pro]];
      for (const [nom, v, s] of paires) if (entier(v as number, 3) !== BigInt(String(s))) faux.push(`${b.id} ${nom} : écran ${String(v)}, serveur ${String(s)}`);
    }
    expect(faux).toEqual([]);
    // Le banc a mesuré quelque chose : des régimes sans IRPP, des familles au plafond, des primes libres.
    expect(bulletins.filter((b) => (b.computed.regime as { sansIrpp?: boolean } | null)?.sansIrpp).length).toBeGreaterThan(10);
    expect(bulletins.filter((b) => Number(b.computed.freeBonus) > 0).length).toBeGreaterThan(10);
  });

  it('un bulletin calculé sans la CNSS ou sans l\'impôt que l\'entreprise applique est refusé, rien n\'est écrit (BACK-2)', async () => {
    const e = await essai();
    const s = salarie('s1', { name: 'Sonia Khelifi', contract: 'cdi', grossSalary: 1500 });
    expect((await e.envoyer('employees', [[s.id, s]])).statut).toBe(200);
    // Le poste envoie un barème sans CNSS ni impôt : la déclaration CNSS aurait dit 0.
    const sansRien = ecran.baremesPaie({ cnssEmployee: 0, cnssEmployer: 0, brackets: [{ upTo: null, rate: 0 }] });
    const faux = await e.envoyer('payslips', [['b1', bulletin('b1', s, 2026, 10, {}, sansRien)]]);
    expect(faux.statut).toBe(403);
    expect(String(faux.corps.motif)).toBe('Le bulletin de Sonia Khelifi (10/2026) a été calculé sans la CNSS ou sans l\'impôt que l\'entreprise applique : recharge la page et refais le bulletin — rien n\'a été enregistré.');
    expect((await admin.query('select count(*) n from paie.bulletin where entreprise = $1', [e.ent])).rows[0].n).toBe(0n);
    // Le barème de l'entreprise passe ; un taux de CNSS d'un autre mois (non nul) aussi.
    const juste = await e.envoyer('payslips', [['b1', bulletin('b1', s, 2026, 10, {}, ecran.baremesPaie({}))], ['b2', bulletin('b2', s, 2026, 9, {}, ecran.baremesPaie({ cnssEmployee: 8.5 }))]]);
    expect(juste.statut, JSON.stringify(juste.corps)).toBe(200);
  });

  it('un bulletin garde son barème : une loi de finances plus tard, il se relit et se paie au même millime', async () => {
    const e = await essai();
    const s = salarie('s1');
    await e.envoyer('employees', [['s1', s]]);
    const janvier = bulletin('b1', s, 2026, 1, { bonuses: [{ label: 'Rendement', amount: 150.555, taxable: true }] });
    expect((await e.envoyer('payslips', [['b1', janvier]])).statut).toBe(200);
    // Calculé à la main (barème livré, celui de 2026 depuis la 1.59.0 : CNSS 9,68 % et 17,07 %, frais pro
    // 10 % plafonnés à 2 000 par an, chef de famille 300, 100 par enfant, tranches 0 % jusqu'à 5 000, 15 %
    // jusqu'à 10 000, 25 % jusqu'à 20 000, CSS 0,5 %, accident 0,4 %) : brut 1 234,567 + 150,555 =
    // 1 385,122 ; CNSS 134,080 ; après CNSS 1 251,042, soit 15 012,504 par an ; frais pro 1 501,250 ;
    // famille 500 ; imposable 13 011,254 ; IRPP 750 + 25 % × 3 011,254 = 1 502,814 par an, 125,235 par
    // mois ; CSS 5,421 ; net 1 120,386 ; charges 236,440 + 5,540 + 27,702 + 13,851 = 283,533 ; coût 1 668,655.
    expect(await e.lire('b1')).toMatchObject({
      montants: { brut: '1385.122', cnssSalarie: '134.080', fraisPro: '1501.250', imposableAnnuel: '13011.254', irppAnnuel: '1502.814', irpp: '125.235', css: '5.421', net: '1120.386', chargesPatronales: '283.533', coutEmployeur: '1668.655' },
      bareme: { cnssSalarie: '9.6800', plafondFraisPro: '2000.000', chefDeFamille: '300.000', parEnfant: '100.000' },
      situation: { chefDeFamille: true, enfants: 2 },
    });
    // Une loi de finances (inventée) : un autre barème de l'IRPP, une autre CNSS. Les bulletins de février
    // se calculent avec lui ; celui de janvier ne bouge pas, même quand on le marque payé.
    const nouvelle = ecran.baremesPaie({ cnssEmployee: 9.93, brackets: [{ upTo: 5000, rate: 0 }, { upTo: 20000, rate: 26 }, { upTo: 30000, rate: 28 }, { upTo: 50000, rate: 32 }, { upTo: null, rate: 35 }] });
    const fevrier = bulletin('b2', s, 2026, 2, { bonuses: [{ label: 'Rendement', amount: 150.555, taxable: true }] }, nouvelle);
    expect((await e.envoyer('payslips', [['b1', { ...janvier, paidDate: '2026-02-03' }], ['b2', fevrier]])).statut).toBe(200);
    expect(await e.lire('b1')).toMatchObject({ montants: { net: '1120.386' }, bareme: { cnssSalarie: '9.6800' }, paiement: { payeLe: '2026-02-03' } });
    const lu = await e.lire('b2');
    expect(lu).toMatchObject({ bareme: { cnssSalarie: '9.9300' }, montants: { net: Number(fevrier.computed.net).toFixed(3) } });
    expect((lu.montants as { net: string }).net).not.toBe('1120.386');
    expect(await e.trace()).toEqual(['paie.salarie.enregistrer', 'paie.bulletin.etablir', 'paie.bulletin.modifier', 'paie.bulletin.etablir']);
  });

  it('un bulletin qui ne tombe pas juste, sans son barème, au brut nul ou au net négatif : refusé, et rien de l\'envoi n\'est écrit', async () => {
    const e = await essai();
    const s = salarie('s1');
    await e.envoyer('employees', [['s1', s]]);
    const bon = bulletin('ok', s, 2026, 3);
    const refus = async (b: Bulletin10) => {
      const r = await e.envoyer('payslips', [['ok', bon], [b.id, b]]);
      expect(r.statut).toBe(403);
      return r.corps.motif;
    };
    // Le bulletin de janvier (calculé à la main plus bas), avec un millime de plus sur l'impôt et de
    // moins sur le net : le serveur dit lequel ne tombe pas juste.
    const faux = bulletin('x', s, 2026, 4, { bonuses: [{ label: 'Rendement', amount: 150.555, taxable: true }] });
    expect([faux.computed.irpp, faux.computed.net]).toEqual([125.235, 1120.386]);
    faux.computed = { ...faux.computed, irpp: 125.236, net: 1120.385 };
    // Chaque montant a son nom au catalogue (le refus le nomme par une clé calculée).
    expect(MONTANTS.filter(([n]) => !texteConnu(`paie.montant.${n}`))).toEqual([]);
    expect(await refus(faux)).toBe('Le serveur ne trouve pas les mêmes montants que l\'écran pour le bulletin de Sonia Trabelsi (04/2026) : l\'impôt sur le revenu du mois vaut 125.236 à l\'écran, 125.235 au serveur. Rien n\'a été enregistré.');
    const sansBareme = bulletin('x', s, 2026, 4);
    delete sansBareme.computed.bareme;
    expect(await refus(sansBareme)).toBe('Le bulletin de Sonia Trabelsi (04/2026) n\'a pas gardé le barème qui l\'a calculé : ouvre-le et enregistre-le à nouveau. Rien n\'a été enregistré.');
    expect(await refus(bulletin('x', s, 2026, 4, { deductions: [{ label: 'Avance', amount: 5000 }] }))).toMatch(/^Le bulletin de Sonia Trabelsi \(04\/2026\) aurait un net négatif/);
    expect(await refus(bulletin('x', s, 2026, 4, { absentDays: 26 }))).toMatch(/^Le bulletin de Sonia Trabelsi \(04\/2026\) a un salaire brut nul/);
    expect(await refus(bulletin('x', s, 2026, 4, {}, ecran.baremesPaie({ cnssEmployee: 9.18345 })))).toMatch(/^Le barème du bulletin de Sonia Trabelsi \(04\/2026\) est illisible/);
    expect(await refus(bulletin('x', salarie('s1', { children: 2.5 }), 2026, 4))).toMatch(/compte des enfants à charge qui ne sont pas un nombre entier/);
    expect(await refus(bulletin('x', salarie('s9'), 2026, 4))).toBe('Un bulletin de 04/2026 nomme un salarié qui n\'existe plus : rien n\'a été enregistré.');
    expect(await refus(bulletin('x', s, 2026, 4, {}, REGLAGES, { paidDate: '2026-02-30' }))).toBe('La date de paiement du bulletin de Sonia Trabelsi (04/2026) n\'est pas une date valable : rien n\'a été enregistré.');
    expect(await refus(bulletin('x', s, 2026, 13))).toBe('Un bulletin de Sonia Trabelsi n\'a pas de mois valable : rien n\'a été enregistré.');
    // Un salarié illisible se refuse aussi, avant ses bulletins.
    expect((await e.envoyer('employees', [['s2', salarie('s2', { name: 'Karim', children: -1 })]])).corps.motif).toBe('Le nombre d\'enfants à charge de Karim doit être un nombre entier entre 0 et 99 : rien n\'a été enregistré.');
    expect((await admin.query('select count(*)::int n from paie.bulletin where entreprise = $1', [e.ent])).rows[0].n).toBe(0);
    expect((await admin.query(`select count(*)::int n from socle.dossier_v10 where entreprise = $1 and collection = 'payslips'`, [e.ent])).rows[0].n).toBe(0);
  });

  // 1.266.3, puis 1.390.421 (cadrage 16 § 10.1, point 1 ; docs/paie.md) : la solidarité est datée, 0,5 % jusqu'en décembre
  // 2026, 1 % à partir de janvier 2027, et rien jusqu'à 5 000 DT d'imposable par an. L'écran et le serveur tombent au même
  // millime. Une page ouverte avant cette version ne la retenait pas en 2027 : son bulletin est refusé, avec le geste qui
  // débloque ; celui déjà enregistré ainsi se garde, et se paie, sans changer.
  it('la solidarité de son mois, au même millime à l\'écran et au serveur ; un nouveau bulletin de 2027 qui ne la connaît pas encore est refusé, celui d\'avant se garde', async () => {
    const e = await essai();
    const s = salarie('s1'), l = salarie('l1', { name: 'Latifa Ayari', headOfFamily: false, children: 0, grossSalary: 510 });
    await e.envoyer('employees', [['s1', s], ['l1', l]]);
    const prime = { bonuses: [{ label: 'Rendement', amount: 150.555, taxable: true }] };
    const b12 = bulletin('b12', s, 2026, 12, prime), b01 = bulletin('b01', s, 2027, 1, prime), bl = bulletin('bl', l, 2027, 1);
    expect((await e.envoyer('payslips', [['b12', b12], ['b01', b01], ['bl', bl]])).statut).toBe(200);
    expect(await e.lire('b12')).toMatchObject({ montants: { css: '5.421', net: '1120.386' }, bareme: { solidarite: '0.5000' } });
    expect(await e.lire('b01')).toMatchObject({ montants: { css: '10.843', net: '1114.964', irpp: '125.235', coutEmployeur: '1668.655' }, bareme: { solidarite: '1.0000', seuilSolidarite: '5000.000' } });
    expect([bl.computed.annualTaxable, bl.computed.net]).toEqual([4974.826, 460.632]);
    expect(await e.lire('bl')).toMatchObject({ montants: { css: '0.000', net: '460.632' } });
    // Le calcul d'une page ouverte avant cette version : solidarité 0, et sa raison d'alors.
    const sansElle = (b: Bulletin10): Bulletin10 => {
      const bareme = Object.fromEntries(Object.entries(b.computed.bareme as Reglages).filter(([k]) => k !== 'solidariteSeuil'));
      return { ...b, computed: { ...b.computed, css: 0, cssFinie: '2026-12-31', net: 1125.807, bareme: { ...bareme, solidarity: 0 } } };
    };
    const ancien = sansElle(bulletin('b02', s, 2027, 2, prime));
    const r = await e.envoyer('payslips', [['b02', ancien]]);
    expect(r.statut).toBe(403);
    expect(r.corps.motif).toBe('Le bulletin de Sonia Trabelsi (02/2027) est calculé sans la contribution sociale de solidarité de 2027, que cette page ne connaît pas encore : recharge la page, puis enregistre-le à nouveau (il se recalcule avec elle). Rien n\'a été enregistré.');
    expect((await admin.query('select count(*)::int n from paie.bulletin where entreprise = $1', [e.ent])).rows[0].n).toBe(3);
    // Celui que la version d'avant avait déjà enregistré ainsi se marque payé sans se recalculer.
    const garde = sansElle(b01);
    await admin.query(`update socle.dossier_v10 set contenu = $2 where entreprise = $1 and collection = 'payslips' and cle = 'b01'`, [e.ent, JSON.stringify(encoder(garde))]);
    const paye = await e.envoyer('payslips', [['b01', { ...garde, paidDate: '2027-02-01' }]]);
    expect(paye.statut, JSON.stringify(paye.corps)).toBe(200);
    expect(await e.lire('b01')).toMatchObject({ montants: { css: '0.000', net: '1125.807' } });
  });

  // 1.266.4 (cadrage 16 § 10.1, point 7 ; 04 § 5.1 et § 6 ; docs/paie.md, « Les corrections urgentes du Personnel ») : la
  // période close ne protégeait la paie qu'à l'écran. Le serveur refuse désormais un bulletin, un congé, une avance ou un
  // pointage daté dans la période close ; un fait d'argent arrivé après (une avance versée, un salaire payé) passe, à sa date.
  it('la période close tient au serveur : bulletin, congé, avance et pointage d\'un mois clos refusés, rien d\'écrit ; une avance versée ou un salaire payé passent, à leur vraie date', async () => {
    const e = await essai();
    const s = salarie('s1');
    const prime = { bonuses: [{ label: 'Rendement', amount: 150.555, taxable: true }] };
    const b09 = bulletin('b09', s, 2026, 9, prime);
    const t09 = { id: 't09', employeeId: 's1', year: 2026, month: 9, jours: { 10: 'A' }, hs: {} };
    const t10 = { id: 't10', employeeId: 's1', year: 2026, month: 10, jours: { 5: 'A' }, hs: {} };
    const a08 = { id: 'a08', employeeId: 's1', date: '2026-08-20', amount: 200.555, monthly: 50, accountId: '', method: 'especes' };
    const l09 = { id: 'l09', employeeId: 's1', kind: 'conges', from: '2026-09-10', to: '2026-09-12', statut: 'accepte' };
    expect((await e.envoyer('employees', [['s1', s]])).statut).toBe(200);
    for (const [c, o] of [['payslips', b09], ['timesheets', t09], ['timesheets', t10], ['advances', a08], ['leaves', l09]] as [string, { id: string }][]) {
      expect((await e.envoyer(c, [[o.id, o]])).statut, `${c} ${o.id}`).toBe(200);
    }
    expect((await e.envoyer('_racine', [['closedUntil', '2026-09-30']])).statut).toBe(200);
    const rev = async (c: string, cle: string) => Number((await admin.query('select revision from socle.dossier_v10 where entreprise = $1 and collection = $2 and cle = $3', [e.ent, c, cle])).rows[0].revision);
    const net = async () => (await admin.query('select net::text n, paye_le from paie.bulletin where entreprise = $1 and ref_v10 = $2', [e.ent, 'b09'])).rows[0];
    const avant = await net();
    const refus = (partie: string, jour: string, jusqua = '30/09/2026') => `${partie} : ce que tu enregistres touche le ${jour}, dans la période close jusqu'au ${jusqua}. Rien n'a été enregistré. Rouvre la période (Comptabilité › Livres › Clôtures, avec un motif), ou recharge la page pour reprendre ce que le serveur a ; une avance versée ou un salaire payé depuis s'enregistrent toujours.`;

    // 1. Ce qui change un mois clos : refusé, avec la partie, le jour et la clôture ; rien de l'envoi n'est écrit (le
    //    pointage d'octobre, ouvert, envoyé avec le bulletin de septembre, ne change pas non plus).
    const r1 = await appeler('POST', `/entreprises/${e.ent}/dossier-v10`, e.jeton, { changements: [
      { collection: 'timesheets', cle: 't10', rang: 1, revision: await rev('timesheets', 't10'), contenu: { ...t10, jours: { 5: 'A', 20: 'A' } } },
      { collection: 'payslips', cle: 'b09', rang: 0, revision: await rev('payslips', 'b09'), contenu: encoder(bulletin('b09', s, 2026, 9, { bonuses: [{ label: 'Rendement', amount: 99.999, taxable: true }] })) },
    ] });
    expect(r1.statut).toBe(403);
    expect(r1.corps.motif).toBe(refus('Les bulletins de paie', '30/09/2026'));
    expect(await net()).toEqual(avant);
    expect((await admin.query(`select contenu from socle.dossier_v10 where entreprise = $1 and collection = 'timesheets' and cle = 't10'`, [e.ent])).rows[0].contenu.jours).toEqual({ 5: 'A' });
    const tombe = async (c: string, cle: string, contenu: unknown, partie: string, jour: string) => {
      const r = await e.envoyer(c, [[cle, contenu]]);
      expect(r.statut, `${c} ${cle}`).toBe(403);
      expect(r.corps.motif).toBe(refus(partie, jour));
    };
    await tombe('payslips', 'b09', null, 'Les bulletins de paie', '30/09/2026');
    await tombe('payslips', 'b09b', bulletin('b09b', s, 2026, 9), 'Les bulletins de paie', '30/09/2026');
    await tombe('leaves', 'l09', { ...l09, to: '2026-09-11' }, 'Les congés', '10/09/2026');
    await tombe('leaves', 'l09b', { ...l09, id: 'l09b', from: '2026-09-29', to: '2026-10-02' }, 'Les congés', '29/09/2026');
    await tombe('advances', 'a08', { ...a08, amount: 210.555 }, 'Les avances sur salaire', '20/08/2026');
    await tombe('advances', 'a08', null, 'Les avances sur salaire', '20/08/2026');
    await tombe('timesheets', 't09', { ...t09, jours: { 10: 'P', 11: 'A' } }, 'Le pointage des salariés', '10/09/2026');
    await tombe('timesheets', 't09', { ...t09, hs: { 25: 4.5 } }, 'Le pointage des salariés', '30/09/2026');
    // (1.390.426) Les heures tapées sur un jour (un salarié payé à l'heure) sont à leur jour.
    await tombe('timesheets', 't09', { ...t09, heures: { 12: 7.5 } }, 'Le pointage des salariés', '12/09/2026');
    // (1.390.457) L'horaire posé dans « La semaine » et les heures faites aussi.
    await tombe('timesheets', 't09', { ...t09, prevu: { 14: ['S'] } }, 'Le pointage des salariés', '14/09/2026');
    await tombe('timesheets', 't09', { ...t09, faits: { 15: { S: { a: '1:00' } } } }, 'Le pointage des salariés', '15/09/2026');
    expect(await net()).toEqual(avant);

    // 2. Les faits d'argent (04 § 5.1) : le salaire de septembre payé après la fermeture, daté du 29 (un poste sans réseau),
    //    une avance versée en espèces le 25 septembre. Acceptés, à leur vraie date ; pointer le salaire sur le relevé aussi.
    const paye = { ...b09, paidDate: '2026-09-29', method: 'especes' };
    expect((await e.envoyer('payslips', [['b09', paye]])).statut).toBe(200);
    expect((await e.envoyer('payslips', [['b09', { ...paye, reconciled: true }]])).statut).toBe(200);
    expect((await e.envoyer('advances', [['a09', { ...a08, id: 'a09', date: '2026-09-25', amount: 120.375 }]])).statut).toBe(200);
    expect((await net()).paye_le).toBe('2026-09-29');
    const ecritures = (await admin.query(`select journal, to_char(date_ecriture, 'YYYY-MM-DD') d, origine_type from compta.ecriture where entreprise = $1 and origine_type in ('salaires', 'avance') order by date_ecriture`, [e.ent])).rows;
    expect(ecritures).toEqual([{ journal: 'CA', d: '2026-08-20', origine_type: 'avance' }, { journal: 'CA', d: '2026-09-25', origine_type: 'avance' }, { journal: 'CA', d: '2026-09-29', origine_type: 'salaires' }]);
    // Un paiement déjà fait ne se change plus dans la période close : il se rouvre.
    await tombe('payslips', 'b09', { ...paye, paidDate: '', reconciled: true }, 'Les bulletins de paie', '29/09/2026');

    // 3. La clôture vue est la plus courte d'avant et d'après l'envoi : rouvrir et corriger dans le même envoi passe ;
    //    corriger puis clôturer aussi (un envoi gardé sans réseau).
    const ensemble = async (jusqua: string, conge: Record<string, unknown>) => appeler('POST', `/entreprises/${e.ent}/dossier-v10`, e.jeton, { changements: [
      { collection: '_racine', cle: 'closedUntil', rang: null, revision: await rev('_racine', 'closedUntil'), contenu: jusqua },
      { collection: 'leaves', cle: 'l09', rang: 0, revision: await rev('leaves', 'l09'), contenu: conge },
    ] });
    const r3 = await ensemble('2026-08-31', { ...l09, to: '2026-09-11' });
    expect(r3.statut, JSON.stringify(r3.corps)).toBe(200);
    const r4 = await ensemble('2026-10-15', { ...l09, to: '2026-09-10' });
    expect(r4.statut, JSON.stringify(r4.corps)).toBe(200);

    // 4. Clos jusqu'au 15 octobre : le pointage se juge jour par jour (le 20 passe, le 5 non) ; un congé à cheval se refuse.
    const pointer = async (jours: Record<string, string>) => appeler('POST', `/entreprises/${e.ent}/dossier-v10`, e.jeton, { changements: [
      { collection: 'timesheets', cle: 't10', rang: 1, revision: await rev('timesheets', 't10'), contenu: { ...t10, jours } }] });
    expect((await pointer({ 5: 'A', 20: 'A' })).statut).toBe(200);
    const r5 = await pointer({ 5: 'P', 20: 'A' });
    expect(r5.statut).toBe(403);
    expect(r5.corps.motif).toBe(refus('Le pointage des salariés', '05/10/2026', '15/10/2026'));
    expect((await e.envoyer('leaves', [['l10', { ...l09, id: 'l10', from: '2026-10-16', to: '2026-10-17' }]])).statut).toBe(200);
    const r6 = await e.envoyer('leaves', [['l10b', { ...l09, id: 'l10b', from: '2026-10-14', to: '2026-10-16' }]]);
    expect(r6.statut).toBe(403);
    expect(r6.corps.motif).toBe(refus('Les congés', '14/10/2026', '15/10/2026'));
  });

  // 1.62.0 (docs/paie.md, « L'absence du mois d'une entrée ») : le brut d'un mois d'entrée est déjà proratisé ; une absence
  // sans solde s'en retirait encore au prorata (le salarié touchait trop).
  it('le mois d\'une entrée, une absence sans solde se retire au taux du salaire du contrat : l\'écran et le serveur au même millime, et le bulletin garde ce salaire', async () => {
    const e = await essai();
    // Entré le mardi 8 septembre 2026 pour 612 : 20 jours sur 26 sous contrat, un brut proratisé de 470,769 ; absent deux
    // jours sans solde : 18 jours payés, 612 × 18 / 26 = 423,692 de base (la retenue : 612 × 2 / 26 = 47,077).
    const s = salarie('s1', { grossSalary: 612, hireDate: '2026-09-08' });
    const prorata = { jours: 20, sur: 26, motif: 'entrée le 08/09/2026', brutFiche: 612, brut: 470.769 };
    const b = bulletin('b1', s, 2026, 9, { gross: 470.769, absentDays: 2, prorata });
    expect([b.computed.absenceCut, Math.round((Number(b.computed.baseGross) - Number(b.computed.absenceCut)) * 1000) / 1000, b.computed.brutDuMois]).toEqual([47.077, 423.692, 612]);
    await e.envoyer('employees', [['s1', s]]);
    const envoi = await e.envoyer('payslips', [['b1', b]]);
    expect(envoi.statut, JSON.stringify(envoi.corps)).toBe(200);
    const ligne = async (ref: string) => (await admin.query('select brut_de_base, brut_du_mois, retenue_absence, net from paie.bulletin where entreprise = $1 and ref_v10 = $2', [e.ent, ref])).rows[0];
    expect(await ligne('b1')).toEqual({ brut_de_base: 470769n, brut_du_mois: 612000n, retenue_absence: 47077n, net: entier(b.computed.net as number, 3) });
    expect((await e.lire('b1')).saisie).toMatchObject({ brutDeBase: '470.769', brutDuMois: '612.000', joursAbsence: '2.000' });
    // Un brut retouché à la main n'est plus proratisé : l'absence se retire de lui, et le bulletin ne garde rien de plus.
    const c = bulletin('b2', s, 2026, 10, { gross: 600, absentDays: 2, prorata });
    expect([c.computed.absenceCut, c.computed.brutDuMois]).toEqual([46.154, 600]);
    expect((await e.envoyer('payslips', [['b2', c]], 1)).statut).toBe(200);
    expect((await ligne('b2'))?.brut_du_mois).toBeNull();
    // Le serveur refait le bulletin avec le salaire que le calcul a gardé : un calcul qui dirait l'avoir retirée d'un autre
    // salaire ne tombe pas juste.
    const faux = { ...b, id: 'b3', month: 11, computed: { ...b.computed, brutDuMois: 470.769 } };
    const r = await e.envoyer('payslips', [['b3', faux]], 2);
    expect(r.statut).toBe(403);
    expect(r.corps.motif).toMatch(/la retenue pour absence vaut 47\.077 à l'écran, 36\.213 au serveur/);
  });

  // (1.390.426) Payé à la journée ou à l'heure : le brut est le nombre au taux, au millime. 24,5 journées à 45,123 font
  // 1 105,513 5, arrondis à 1 105,514 ; la déclaration CNSS dit les jours payés.
  it('payé à la journée : le serveur refait la multiplication, refuse un brut qui n\'est pas le nombre au taux, et la CNSS compte les jours payés', async () => {
    const e = await essai();
    const s = salarie('s1', { payeAu: 'jour', taux: 45.123, grossSalary: 1173.198 });
    await e.envoyer('employees', [['s1', s]]);
    const temps = { unite: 'jour', taux: 45.123, nombre: 24.5, jours: 24.5, heuresParJour: 8 };
    const b = bulletin('b1', s, 2026, 9, { gross: 1105.514, workedDays: 24.5 }, REGLAGES, { temps });
    const envoi = await e.envoyer('payslips', [['b1', b]]);
    expect(envoi.statut, JSON.stringify(envoi.corps)).toBe(200);
    expect((await e.lire('b1')).saisie).toMatchObject({ brutDeBase: '1105.514', joursAbsence: '0.000' });
    const cnss = (await appeler('GET', `/entreprises/${e.ent}/paie/cnss?annee=2026&trimestre=3`, e.jeton)).corps as { lignes: { jours: string; assiette: string }[] };
    expect(cnss.lignes.map((l) => [entier(l.jours, 3), l.assiette])).toEqual([[24500n, '1105.514']]);
    const motif = async (x: Partial<Bulletin10>, saisie: Saisie10 = { gross: 1105.514, workedDays: 24.5 }) => {
      const r = await e.envoyer('payslips', [['b2', bulletin('b2', s, 2026, 10, saisie, REGLAGES, x)]], 1);
      expect(r.statut).toBe(403);
      return String(r.corps.motif);
    };
    const attendu = /^Le bulletin de Sonia Trabelsi \(10\/2026\), payé à la journée ou à l'heure, a un brut qui n'est pas son nombre/;
    // Un millime de moins, un autre taux, une unité inconnue, un nombre nul : refusés, rien d'écrit.
    expect(await motif({ temps }, { gross: 1105.513, workedDays: 24.5 })).toMatch(attendu);
    expect(await motif({ temps: { ...temps, taux: 45.124 } })).toMatch(attendu);
    expect(await motif({ temps: { ...temps, unite: 'semaine' } })).toMatch(attendu);
    expect(await motif({ temps: { ...temps, nombre: 0 } })).toMatch(attendu);
    expect(await e.idDe('b2')).toBe('');
    // À l'heure : 142,75 heures à 2,667 font 380,714 25, arrondis à 380,714.
    const h = { unite: 'heure', taux: 2.667, nombre: 142.75, jours: 18, heuresParJour: 8 };
    const r = await e.envoyer('payslips', [['b2', bulletin('b2', s, 2026, 10, { gross: 380.714, workedDays: 18 }, REGLAGES, { temps: h })]], 1);
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  });

  it('modifier, supprimer, chacun avec sa trace ; un bulletin seulement déplacé ne se recalcule pas ; le salarié garde sa fiche', async () => {
    const e = await essai();
    const s = salarie('s1');
    await e.envoyer('employees', [['s1', s]]);
    const b1 = bulletin('b1', s, 2026, 5), b2 = bulletin('b2', s, 2026, 6);
    await e.envoyer('payslips', [['b1', b1], ['b2', b2]]);
    // Un bulletin ajouté avant les autres : ils reviennent dans l'envoi, déplacés, sans avoir changé.
    const b0 = bulletin('b0', s, 2026, 4);
    expect((await e.envoyer('payslips', [['b0', b0], ['b1', b1], ['b2', b2]])).statut).toBe(200);
    expect(await e.trace()).toEqual(['paie.salarie.enregistrer', 'paie.bulletin.etablir', 'paie.bulletin.etablir', 'paie.bulletin.etablir']);
    // Une prime ajoutée : le bulletin se recalcule, sa trace dit ce qu'il était.
    const avecPrime = bulletin('b1', s, 2026, 5, { bonuses: [{ label: 'Prime de fin de mois', amount: 99.999, taxable: false }] });
    await e.envoyer('payslips', [['b1', avecPrime]], 1);
    // Une prime non imposable passe telle quelle au net : ni CNSS, ni impôt.
    expect(entier(avecPrime.computed.net as number, 3)).toBe((entier(b1.computed.net as number, 3) ?? 0n) + 99_999n);
    expect(await e.lire('b1')).toMatchObject({ montants: { primesNonImposables: '99.999', net: Number(avecPrime.computed.net).toFixed(3) }, saisie: { primes: [{ libelle: 'Prime de fin de mois', montant: '99.999', imposable: false }] } });
    const modif = (await admin.query(`select avant, apres from socle.audit where entreprise = $1 and geste = 'paie.bulletin.modifier'`, [e.ent])).rows[0];
    expect([modif.avant.net, modif.apres.net]).toEqual([String(entier(b1.computed.net as number, 3)), String(entier(avecPrime.computed.net as number, 3))]);
    // Retiré : il disparaît du serveur, avec sa trace.
    await e.envoyer('payslips', [['b2', null]]);
    expect(await e.idDe('b2')).toBe('');
    // Le RIB du salarié change : sa fiche au serveur ne le garde pas, elle ne bouge pas. Ses enfants
    // changent : elle suit, avec sa trace. Retiré du dossier, il garde sa fiche.
    await e.envoyer('employees', [['s1', { ...s, iban: 'TN59 0000' }]]);
    await e.envoyer('employees', [['s1', { ...s, children: 3 }]]);
    expect((await admin.query('select enfants from paie.salarie where entreprise = $1', [e.ent])).rows[0].enfants).toBe(3);
    expect(await e.trace()).toEqual(['paie.salarie.enregistrer', 'paie.bulletin.etablir', 'paie.bulletin.etablir', 'paie.bulletin.etablir', 'paie.bulletin.modifier', 'paie.bulletin.supprimer', 'paie.salarie.modifier']);
    // Le bulletin de mai garde la situation du mois où il a été calculé.
    expect(await e.lire('b1')).toMatchObject({ situation: { enfants: 2 } });
  });

  it('la paie ne se lit qu\'avec son geste, chaque lecture se trace ; la base la cache aux autres rôles ; la masse salariale se lit sans un nom', async () => {
    const e = await essai();
    // Deux salariés, trois mois : deux bulletins par mois (une page peut s'arrêter au milieu d'un mois).
    const s1 = salarie('s1'), s2 = salarie('s2', { name: 'Karim Jlassi', grossSalary: 987.654, headOfFamily: false, children: 0 });
    await e.envoyer('employees', [['s1', s1], ['s2', s2]]);
    const bulletins = [1, 2, 3].flatMap((mois) => [bulletin(`a${mois}`, s1, 2026, mois), bulletin(`b${mois}`, s2, 2026, mois)]);
    await e.envoyer('payslips', bulletins.map((b) => [b.id, b]));
    // La liste, page après page, du mois le plus récent au plus ancien : aucun sauté, aucun vu deux fois.
    const vus: { id: string; mois: number; net: string }[] = [];
    let suite: string | null = null;
    do {
      const r = await appeler('GET', `/entreprises/${e.ent}/paie/bulletins?annee=2026&limite=3${suite ? `&avant=${suite}` : ''}`, e.jeton);
      vus.push(...(r.corps.lignes as { id: string; mois: number; net: string }[]));
      expect(r.corps.total).toBe(6);
      suite = r.corps.suite as string | null;
    } while (suite);
    expect(vus.map((l) => l.mois)).toEqual([3, 3, 2, 2, 1, 1]);
    expect(new Set(vus.map((l) => l.id)).size).toBe(6);
    // Lire un bulletin se trace, avec le bulletin lu (03 D10) ; lire la liste aussi.
    await appeler('GET', `/entreprises/${e.ent}/paie/bulletins/${vus[0]?.id}`, e.jeton);
    const lecture = (await admin.query(`select objet_type, objet_id from socle.audit where entreprise = $1 and lecture and objet_id is not null`, [e.ent])).rows;
    expect(lecture).toEqual([{ objet_type: 'bulletin', objet_id: vus[0]?.id }]);
    expect((await admin.query(`select count(*)::int n from socle.audit where entreprise = $1 and lecture and geste = 'paie.bulletins.voir'`, [e.ent])).rows[0].n).toBe(4);

    // La comptabilité interne tient les livres sans lire un salaire ; le commercial ne voit rien.
    const compta = await e.inviter('comptabilite_interne');
    const commercial = await e.inviter('commercial');
    expect((await appeler('GET', `/entreprises/${e.ent}/paie/bulletins`, compta.jeton)).statut).toBe(403);
    expect((await appeler('GET', `/entreprises/${e.ent}/paie/cnss?annee=2026&trimestre=1`, compta.jeton)).statut).toBe(403);
    const masse = await appeler('GET', `/entreprises/${e.ent}/paie/masse?du=2026-01-01&au=2026-03-31`, compta.jeton);
    expect(masse.statut).toBe(200);
    const somme = (k: string, l = bulletins) => (l.reduce((a, b) => a + Math.round(Number(b.computed[k]) * 1000), 0) / 1000).toFixed(3);
    expect(masse.corps).toEqual({
      du: '2026-01-01', au: '2026-03-31', bulletins: 6,
      brut: somme('gross'), net: somme('net'), chargesPatronales: somme('employerCharges'), coutEmployeur: somme('employerCost'),
    });
    expect(JSON.stringify(masse.corps)).not.toMatch(/Sonia|Karim/);
    // Un bulletin compte au dernier jour de son mois, comme dans la v10 : jusqu'au 30 mars, mars n'y est pas.
    const avantFin = (await appeler('GET', `/entreprises/${e.ent}/paie/masse?du=2026-01-01&au=2026-03-30`, compta.jeton)).corps;
    expect(avantFin).toMatchObject({ bulletins: 4, coutEmployeur: core.payrollCost({ payslips: bulletins }, { from: '2026-01-01', to: '2026-03-30' }).toFixed(3) });
    // Refusée par la porte (celle qui dit qui peut la voir), pas seulement par la base.
    const refusee = await appeler('GET', `/entreprises/${e.ent}/paie/masse?du=2026-01-01&au=2026-03-31`, commercial.jeton);
    expect(refusee.statut).toBe(403);
    expect(refusee.corps.qui).toEqual(expect.arrayContaining([expect.objectContaining({ roles: expect.arrayContaining(['proprietaire']) })]));
    expect((await appeler('GET', `/entreprises/${e.ent}/paie/masse?du=2026-03-31&au=2026-01-01`, e.jeton)).statut).toBe(400);
    // La base elle-même : la comptabilité interne n'y voit aucun bulletin ni aucun salarié, même par
    // une requête directe ; la masse salariale par sa fonction, oui ; le commercial, pas même elle.
    const voit = (u: string) => enTantQue(pool, u, async (tx) => ({
      bulletins: (await requetes(tx).selectFrom('paie.bulletin').select('id').execute()).length,
      salaries: (await requetes(tx).selectFrom('paie.salarie').select('id').execute()).length,
    }));
    expect(await voit(compta.utilisateur)).toEqual({ bulletins: 0, salaries: 0 });
    const proprietaire = String((await admin.query(`select utilisateur from socle.membre where entreprise = $1 and 'proprietaire' = any(roles)`, [e.ent])).rows[0].utilisateur);
    expect(await voit(proprietaire)).toEqual({ bulletins: 6, salaries: 2 });
    await expect(enTantQue(pool, commercial.utilisateur, (tx) => tx.query(`select * from paie.masse_salariale($1, '2026-01-01', '2026-12-31')`, [e.ent])))
      .rejects.toThrow(/ton rôle ne permet pas de voir la masse salariale/);
    // Le rôle Paie, lui, fait la paie.
    const paie = await e.inviter('paie');
    expect((await appeler('GET', `/entreprises/${e.ent}/paie/bulletins`, paie.jeton)).corps.total).toBe(6);
    expect(await voit(paie.utilisateur)).toEqual({ bulletins: 6, salaries: 2 });
  });

  it('la base refuse elle-même un bulletin d\'un salarié d\'une autre entreprise, qui change de salarié, ou dont les montants ne se tiennent pas', async () => {
    const e = await essai();
    const autre = await essai();
    await e.envoyer('employees', [['s1', salarie('s1')], ['s2', salarie('s2', { name: 'Karim Jlassi' })]]);
    await autre.envoyer('employees', [['s1', salarie('s1')]]);
    await e.envoyer('payslips', [['b1', bulletin('b1', salarie('s1'), 2026, 7)]]);
    const salarieDe = async (x: typeof e, ref: string) => (await admin.query('select id from paie.salarie where entreprise = $1 and ref_v10 = $2', [x.ent, ref])).rows[0].id;
    const id = await e.idDe('b1');
    await expect(admin.query('update paie.bulletin set salarie = $1 where id = $2', [await salarieDe(autre, 's1'), id])).rejects.toThrow(/un bulletin ne change pas de salarié/);
    await expect(admin.query('update paie.bulletin set salarie = $1 where id = $2', [await salarieDe(e, 's2'), id])).rejects.toThrow(/un bulletin ne change pas de salarié/);
    const proprietaire = (await admin.query('select utilisateur from socle.membre where entreprise = $1', [e.ent])).rows[0].utilisateur;
    await expect(admin.query(`insert into paie.bulletin (entreprise, salarie, annee, mois, brut_de_base, jours_ouvrables, chef_de_famille, enfants, bareme,
      retenue_absence, primes_imposables, primes_non_imposables, brut, assiette_cnss, cnss_salarie, frais_pro, deductions_famille, imposable_annuel,
      irpp_annuel, irpp, css, autres_retenues, net, cnss_employeur, accident_travail, tfp, foprolos, charges_patronales, cout_employeur, cree_par)
      select $1, $2, 2026, 8, 1000000, 26000, false, 0, '{}', 0, 0, 0, 1000000, 1000000, 91800, 0, 0, 0, 0, 0, 0, 0, 908200, 0, 0, 0, 0, 0, 1000000, $3`,
    [e.ent, await salarieDe(autre, 's1'), proprietaire])).rejects.toThrow(/un bulletin appartient à l'entreprise de son salarié/);
    // Un net qui ne dit pas ce que le brut moins les retenues donne, un coût qui oublie une charge.
    await expect(admin.query('update paie.bulletin set net = net + 1 where id = $1', [id])).rejects.toThrow(/bulletin_check/);
    await expect(admin.query('update paie.bulletin set tfp = tfp + 1 where id = $1', [id])).rejects.toThrow(/bulletin_check/);
    await expect(admin.query('update paie.bulletin set tfp = tfp + 1, charges_patronales = charges_patronales + 1 where id = $1', [id])).rejects.toThrow(/bulletin_check/);
    await expect(admin.query(`update paie.bulletin set bareme = '{"cnssSalarie": 9.18}' where id = $1`, [id])).rejects.toThrow(/bulletin_bareme_check/);
  });

  // 1.274.0, audit du 04/11/2026 (docs/audit-global-suivi.md) : G05, G06, G07.
  it('G05 : un bulletin payé ne change plus de montant ni ne se retire ; validé, il ne bouge plus, et seul le cabinet pose ou retire la validation', async () => {
    const e = await essai();
    const s = salarie('s1');
    await e.envoyer('employees', [['s1', s]]);
    const paye = bulletin('b', s, 2026, 9, {}, REGLAGES, { paidDate: '2026-09-30' });
    expect((await e.envoyer('payslips', [['b', paye]])).statut).toBe(200);
    // La sonde de l'audit : le même bulletin, payé, avec un brut de 2 000 DT et un calcul qui tombe juste.
    const r1 = await e.envoyer('payslips', [['b', bulletin('b', s, 2026, 9, { gross: 2000 }, REGLAGES, { paidDate: '2026-09-30' })]]);
    expect([r1.statut, r1.corps.motif]).toEqual([403, expect.stringMatching(/^Le bulletin de 09\/2026 est payé : ses montants ne changent plus/)]);
    // Ni changé de mois, ni retiré.
    expect((await e.envoyer('payslips', [['b', { ...paye, month: 10 }]])).statut).toBe(403);
    expect((await e.envoyer('payslips', [['b', null]])).corps.motif).toMatch(/est payé : il ne se supprime pas/);
    expect((await e.lire('b'))).toMatchObject({ montants: { brut: Number(paye.computed.gross).toFixed(3) } });
    // Le paiement lui-même se corrige ; annulé (un virement rejeté), le bulletin redevient à payer et se corrige.
    expect((await e.envoyer('payslips', [['b', { ...paye, paidDate: '2026-09-29' }]])).statut).toBe(200);
    expect((await e.envoyer('payslips', [['b', { ...paye, paidDate: '' }]])).statut).toBe(200);
    const corrige = bulletin('b', s, 2026, 9, { gross: 2000 });
    expect((await e.envoyer('payslips', [['b', corrige]])).statut).toBe(200);
    // L'entreprise n'écrit pas « validé par ton cabinet » sur son propre bulletin.
    const r2 = await e.envoyer('payslips', [['b', { ...corrige, valideLe: '2026-10-29' }]]);
    expect([r2.statut, r2.corps.motif]).toEqual([403, 'La validation du bulletin de 09/2026 ne se pose ou ne se retire que par ton cabinet : rien n\'a été enregistré.']);
    // Validé par le cabinet (la marque posée comme son envoi la pose) : il ne change plus, ne se retire pas, la marque reste.
    await admin.query(`update socle.dossier_v10 set contenu = contenu || '{"valideLe": "2026-10-29"}' where entreprise = $1 and collection = 'payslips' and cle = 'b'`, [e.ent]);
    const valide = { ...corrige, valideLe: '2026-10-29' };
    expect((await e.envoyer('payslips', [['b', bulletin('b', s, 2026, 9, { gross: 2100 }, REGLAGES, { valideLe: '2026-10-29' })]])).corps.motif).toMatch(/^Le bulletin de 09\/2026 est validé par ton cabinet : il ne change plus/);
    expect((await e.envoyer('payslips', [['b', null]])).corps.motif).toMatch(/est validé par ton cabinet : il ne se supprime pas/);
    expect((await e.envoyer('payslips', [['b', { ...valide, valideLe: '' }]])).statut).toBe(403);
    // Ce qui ne touche ni l'argent ni le mois passe toujours : la remise au salarié.
    expect((await e.envoyer('payslips', [['b', { ...valide, remisLe: '2026-10-30' }]])).statut).toBe(200);
    expect((await e.lire('b'))).toMatchObject({ montants: { brut: '2000.000' } });
  });

  it('G06 : un salarié n\'a qu\'un bulletin par mois, même envoyé deux fois en même temps ; retirer puis refaire, ou changer de mois, passent', async () => {
    const e = await essai();
    const s = salarie('s1');
    await e.envoyer('employees', [['s1', s]]);
    expect((await e.envoyer('payslips', [['b1', bulletin('b1', s, 2026, 10)]])).statut).toBe(200);
    // La sonde de l'audit : une seconde référence pour le même salarié et le même mois.
    const r = await e.envoyer('payslips', [['b2', bulletin('b2', s, 2026, 10)]]);
    expect([r.statut, r.corps.motif]).toEqual([403, expect.stringMatching(/^Sonia Trabelsi a déjà un bulletin pour 10\/2026 : un salarié n'a qu'un bulletin par mois/)]);
    const n = async () => (await admin.query('select count(*)::int n from paie.bulletin where entreprise = $1', [e.ent])).rows[0].n as number;
    expect(await n()).toBe(1);
    // Retiré puis refait dans le même envoi (le nouveau d'abord dans la liste) : un seul.
    expect((await e.envoyer('payslips', [['b2', bulletin('b2', s, 2026, 10)], ['b1', null]])).statut).toBe(200);
    // Un bulletin qui passe à novembre libère octobre, pour un nouveau du même envoi.
    expect((await e.envoyer('payslips', [['b3', bulletin('b3', s, 2026, 10)], ['b2', bulletin('b2', s, 2026, 11)]])).statut).toBe(200);
    expect(await n()).toBe(2);
    // Deux postes qui établissent décembre au même instant : la base n'en garde qu'un, l'autre reçoit la phrase.
    const [x, y] = await Promise.all([e.envoyer('payslips', [['c1', bulletin('c1', s, 2026, 12)]]), e.envoyer('payslips', [['c2', bulletin('c2', s, 2026, 12)]])]);
    expect([x.statut, y.statut].sort()).toEqual([200, 403]);
    expect([x, y].find((z) => z.statut === 403)?.corps.motif).toMatch(/a déjà un bulletin pour 12\/2026/);
    expect((await admin.query('select count(*)::int n from paie.bulletin where entreprise = $1 and mois = 12', [e.ent])).rows[0].n).toBe(1);
  });

  it('G07 : la régularisation d\'un trop-perçu, une prime négative, s\'enregistre au même millime ; une retenue négative reste refusée', async () => {
    const e = await essai();
    const s = salarie('s1');
    await e.envoyer('employees', [['s1', s]]);
    const regul = bulletin('r', s, 2026, 8, { bonuses: [{ label: 'Régularisation : payé en trop en juillet', amount: -12.5, taxable: true }] });
    expect(Number(regul.computed.gross)).toBeCloseTo(1234.567 - 12.5, 3);
    expect((await e.envoyer('payslips', [['r', regul]])).statut).toBe(200);
    expect(await e.lire('r')).toMatchObject({ montants: { brut: Number(regul.computed.gross).toFixed(3), net: Number(regul.computed.net).toFixed(3) }, saisie: { primes: [{ montant: '-12.500', imposable: true }] } });
    const r = await e.envoyer('payslips', [['x', bulletin('x', s, 2026, 7, { deductions: [{ label: 'Avance', amount: -10 }] })]]);
    expect([r.statut, r.corps.motif]).toEqual([403, expect.stringMatching(/une prime ou une retenue illisible/)]);
  });
});
