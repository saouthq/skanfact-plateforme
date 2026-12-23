// 1.390.394 (M51, quatrième essai) — un artisan n'a que sa caisse ; il crée son compte en banque depuis la fenêtre d'un
// paiement, et 912 DT d'espèces des mois passés changent de compte d'un coup, dans la Trésorerie et dans les écritures.
// Ce que ce fichier tient, sur des dossiers qui mêlent tout ce qui se paie (factures, factures d'avant, achats, salaires,
// avances, déclarations, saisies, mouvements), la moitié sans compte écrit :
//   - le solde de CHAQUE compte, à CHAQUE date passée, est le même avant et après avoir créé un compte, changé le compte par
//     défaut, supprimé un compte vide ;
//   - l'écran (`cashMovements`), les écritures (`journalEntries`) et le serveur (plan.ts) rangent chaque flux au même compte ;
//   - un règlement qu'on enregistre écrit son compte, des espèces jamais à la banque quand une caisse existe ;
//   - les dossiers déjà touchés : la Trésorerie le dit avec les deux soldes, et ce qui est clôturé ou pointé ne bouge pas.
import { describe, expect, it } from 'vitest';
import { compteAEcrire, compteDeTresorerie, journalDeCompte, type PlanDuDossier } from '../../serveur/compta/plan.ts';
import { ecranDeLaPlateforme, hasard } from './v10.ts';

type Compte = { id: string; name: string; kind: string; isDefault: boolean; opening: number; openingDate: string; sansCompte?: boolean };
type Flux = { id: string; date: string; amount?: number; method?: string; accountId?: string; reconciled?: boolean; [k: string]: unknown };
type Mouvement = { id: string; amount: number; accountId: string; date: string; method: string; source: string };
type Dossier = { accounts: Compte[]; closedUntil?: string; [k: string]: unknown };
type Especes = { lignes: Mouvement[]; figes: number; caisse: Compte; banque: Compte; avant: Record<string, number>; apres: Record<string, number> } | null;
const core = ecranDeLaPlateforme('core.js') as {
  cashMovements: (d: unknown, c: unknown, p: object, a: string | null) => Mouvement[];
  accountBalance: (d: unknown, c: unknown, a: string, t: string) => { balance: number };
  journalEntries: (d: unknown, c: unknown, p: object, o: object) => { account: string; debit: number; credit: number }[];
  poserCompteParDefaut: (l: Compte[], id: string) => void;
  retirerCompte: (l: Compte[], id: string) => Compte[];
  compteAEcrire: (d: unknown, id: string, mode: string) => string;
  porteursDesMouvements: (d: unknown) => Map<string, Flux>;
  especesALaBanque: (d: unknown, c: unknown, t: string) => Especes;
  DEFAULT_ACCOUNTS: { banque: string; caisse: string };
};
const A = core.DEFAULT_ACCOUNTS, co = { currency: 'DT', name: 'Mongi Plomberie', stampFee: 1 };
const compte = (id: string, kind: string, plus: Partial<Compte> = {}): Compte => ({ id, name: id, kind, isDefault: false, opening: 0, openingDate: '2029-01-01', ...plus });
const DATES = ['2029-01-31', '2029-02-28', '2029-03-31', '2029-04-30', '2029-05-31', '2029-12-31'];
const MODES = ['especes', 'virement', 'cheque', 'carte'];
const plan = (d: Dossier) => ({ plan: { caisse: A.caisse, banque: A.banque }, auxiliaires: false, codesClients: new Map(), codesFournisseurs: new Map(),
  tresorerie: d.accounts.map((c) => ({ id: c.id, caisse: c.kind === 'caisse', parDefaut: c.isDefault, depart: c.openingDate, sansNom: c.sansCompte === true })) }) as unknown as PlanDuDossier;

// Un dossier au hasard (la graine est fixe) : quarante flux, un sur deux sans compte écrit.
function dossier(tirer: () => number, comptes: Compte[]): Dossier {
  const un = <T>(l: T[]) => l[Math.floor(tirer() * l.length)] as T;
  const jour = () => `2029-0${1 + Math.floor(tirer() * 5)}-${String(2 + Math.floor(tirer() * 26)).padStart(2, '0')}`;
  const montant = () => Math.round(5000 + tirer() * 900_000) / 1000;
  const flux = (id: string, plus: Record<string, unknown> = {}) => ({ id, date: jour(), amount: montant(), method: un(MODES), accountId: tirer() < 0.5 ? '' : un(comptes).id, reference: '', ...plus });
  const d: Dossier = { accounts: comptes, company: co, clients: [{ id: 'c', name: 'Nejla' }], suppliers: [{ id: 'f', name: 'Bricola' }], catalog: [], timesheets: [], leaves: [],
    documents: Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, type: 'facture', number: `FAC-${i}`, status: 'envoyée', date: '2029-01-02', clientId: 'c', currency: 'DT',
      lines: [{ qty: 1, unitPrice: 5000, vatRate: 19 }], payments: [flux(`dp${i}`)] })),
    purchases: Array.from({ length: 8 }, (_, i) => ({ id: `a${i}`, kind: 'facture', number: `ACH-${i}`, date: '2029-01-02', supplierId: 'f', currency: 'DT', lines: [{ qty: 1, unitPrice: 5000, vatRate: 19 }], payments: [flux(`ap${i}`)] })),
    ventesAvant: [{ id: 'va', number: 'V-1', date: '2028-12-01', clientId: 'c', montant: 9000, reste: 0, payments: [flux('vp0'), flux('vp1')] }],
    employees: [{ id: 'e', name: 'Bilel', grossSalary: 1200, saisies: [{ id: 's', creancier: 'Greffe', versements: [flux('v0')] }] }],
    payslips: [1, 2, 3].map((m) => { const x = flux(`b${m}`); return { ...x, employeeId: 'e', year: 2029, month: m, paidDate: x.date, computed: { net: x.amount, gross: 0, cnssEmployer: 0, accident: 0, cnssEmployee: 0, irpp: 0, css: 0, otherDeductions: 0 } }; }),
    advances: [flux('av0', { employeeId: 'e' }), flux('av1', { employeeId: 'e' })],
    socialFilings: [flux('cnss-2029-T1')].map((x) => ({ ...x, paidDate: x.date, label: 'La déclaration CNSS T1 2029' })),
    movements: [...['banque', 'autre-entree', 'autre-sortie', 'apport', 'salaire'].map((kind, i) => flux(`m${i}`, { kind })), flux('mv', { kind: 'virement', versAccountId: un(comptes).id })],
  };
  return d;
}
const millimes = (n: number) => Math.round(n * 1000);
const soldes = (d: Dossier) => Object.fromEntries(d.accounts.map((a) => [a.id, DATES.map((t) => millimes(core.accountBalance(d, co, a.id, t).balance))]));
const livres = (d: Dossier) => {
  const s: Record<string, number> = {};
  core.journalEntries(d, co, {}, { sections: ['encaissements', 'reglements', 'tresorerie', 'paie'] }).forEach((l) => { s[l.account] = (s[l.account] ?? 0) + millimes(l.debit) - millimes(l.credit); });
  return s;
};
// Chaque flux sans compte écrit : le serveur le range là où l'écran le montre.
const serveurCommeLEcran = (d: Dossier) => {
  const p = plan(d), par = core.porteursDesMouvements(d);
  for (const m of core.cashMovements(d, co, {}, null)) {
    const porteur = par.get(m.id);
    if (!porteur || porteur.kind === 'virement' || !('date' in porteur || 'paidDate' in porteur)) continue;
    expect(compteDeTresorerie(p, porteur.accountId || null, porteur.method || '')?.id ?? '', m.id).toBe(m.accountId);
    const j = journalDeCompte(p, porteur.accountId || null, porteur.method || '');
    expect(j.journal, m.id).toBe(d.accounts.find((a) => a.id === m.accountId)?.kind === 'caisse' ? 'CA' : 'BQ');
  }
};

describe('le compte par défaut (1.390.394)', () => {
  it('créer un compte, changer le compte par défaut, supprimer un compte vide : le solde de chaque compte, à chaque date passée, ne bouge pas', () => {
    const tirer = hasard(51).suivant;
    let essais = 0, sansNom = 0;
    for (let n = 0; n < 60; n++) {
      // La caisse d'abord, ou la banque d'abord ; une caisse et une banque au moins (le premier virement a où aller).
      const deux = [compte('caisse', 'caisse', { opening: 400 }), compte('biat', 'banque', { opening: 301 })];
      if (n % 2) deux.reverse();
      (deux[0] as Compte).isDefault = true;
      const d = dossier(tirer, deux);
      sansNom += core.cashMovements(d, co, {}, null).filter((m) => !core.porteursDesMouvements(d).get(m.id)?.accountId).length;
      const avant = soldes(d), livre = livres(d);
      for (let geste = 0; geste < 6; geste++) {
        const quoi = Math.floor(tirer() * 3), vides = d.accounts.filter((a) => a.id.startsWith('neuf'));
        if (quoi === 0) { const neuf = compte(`neuf${n}-${geste}`, tirer() < 0.4 ? 'caisse' : 'banque'); d.accounts.push(neuf); if (tirer() < 0.5) core.poserCompteParDefaut(d.accounts, neuf.id); }
        else if (quoi === 1) core.poserCompteParDefaut(d.accounts, (d.accounts[Math.floor(tirer() * d.accounts.length)] as Compte).id);
        else if (vides.length) d.accounts = core.retirerCompte(d.accounts, (vides[0] as Compte).id);
        const la = `dossier ${n}, geste ${geste} (${quoi})`;
        expect(d.accounts.filter((a) => a.isDefault), la).toHaveLength(1);
        const apres = soldes(d);
        for (const id of ['caisse', 'biat']) expect(apres[id], `${la} : ${id}`).toEqual(avant[id]);
        for (const a of d.accounts) if (a.id.startsWith('neuf')) expect(apres[a.id], `${la} : ${a.id}`).toEqual(DATES.map(() => 0));
        expect(livres(d), la).toEqual(livre);
        serveurCommeLEcran(d);
        essais++;
      }
    }
    expect([essais, sansNom > 800]).toEqual([360, true]);
  });

  it('supprimer la caisse vide qui portait les flux sans compte laisse les virements à leur banque', () => {
    const d = dossier(hasard(7).suivant, [compte('caisse', 'caisse', { isDefault: true }), compte('biat', 'banque'), compte('stb', 'banque')]);
    // Aucune espèce sans compte : la caisse est vide.
    for (const p of core.porteursDesMouvements(d).values()) { if (p.accountId === 'caisse') p.accountId = 'stb'; if (!p.accountId && p.method === 'especes') p.method = 'virement'; if (p.kind === 'virement') { p.accountId = 'biat'; p.versAccountId = 'stb'; } }
    core.poserCompteParDefaut(d.accounts, 'stb');
    const avant = soldes(d);
    expect(avant.caisse).toEqual(DATES.map(() => 0));
    d.accounts = core.retirerCompte(d.accounts, 'caisse');
    expect(soldes(d)).toEqual({ biat: avant.biat, stb: avant.stb });
    serveurCommeLEcran(d);
  });

  it('un règlement enregistré écrit son compte : des espèces à la caisse, le reste à la banque ; l\'écran et le serveur disent le même', () => {
    const caisse = compte('caisse', 'caisse', { isDefault: true }), biat = compte('biat', 'banque'), stb = compte('stb', 'banque', { isDefault: true });
    const cas: [Compte[], string, string][] = [
      [[], 'especes', ''], [[caisse], 'especes', 'caisse'], [[caisse], 'virement', ''], [[biat], 'especes', 'biat'], [[caisse, biat], 'virement', 'biat'],
      [[caisse, biat], 'cheque', 'biat'], [[stb, { ...caisse, isDefault: false }], 'especes', 'caisse'], [[biat, stb], 'carte', 'stb'], [[{ ...caisse, isDefault: false }, biat, stb], '', 'stb'],
    ];
    for (const [accounts, mode, attendu] of cas) {
      const la = `${accounts.map((a) => a.id).join('+')} ${mode}`;
      expect(core.compteAEcrire({ accounts }, '', mode), la).toBe(attendu);
      expect(compteAEcrire(plan({ accounts }), mode), la).toBe(attendu);
    }
    // Choisi, ou de la poche du gérant : on n'y touche pas. Un compte supprimé, si.
    expect(core.compteAEcrire({ accounts: [caisse, biat] }, 'caisse', 'virement')).toBe('caisse');
    expect(core.compteAEcrire({ accounts: [caisse, biat] }, '@poche', 'carte')).toBe('@poche');
    expect(core.compteAEcrire({ accounts: [caisse, biat] }, 'parti', 'carte')).toBe('biat');
  });

  it('un dossier déjà touché : la Trésorerie dit les espèces comptées à la banque, avec les soldes d\'avant et d\'après ; clôturées ou pointées, elles ne bougent pas', () => {
    const especes = (id: string, date: string, amount: number, plus: Record<string, unknown> = {}) => ({ id: `d-${id}`, type: 'facture', number: id, status: 'envoyée', date, clientId: 'c', currency: 'DT', lines: [{ qty: 1, unitPrice: 5000, vatRate: 19 }],
      payments: [{ id, date, amount, method: 'especes', accountId: '', ...plus }] });
    const d: Dossier = { accounts: [compte('caisse', 'caisse', { opening: 400, openingDate: '2029-03-01' }), compte('biat', 'banque', { opening: 301, openingDate: '2029-03-01', isDefault: true })],
      clients: [{ id: 'c', name: 'Nejla' }], suppliers: [], purchases: [], payslips: [], employees: [{ id: 'e', name: 'Bilel' }], movements: [], closedUntil: '2029-03-31',
      documents: [especes('avril-1', '2029-04-03', 341), especes('avril-2', '2029-04-20', 599.994), especes('mars', '2029-03-12', 61), especes('fevrier', '2029-02-10', 75), especes('pointe', '2029-04-08', 90, { reconciled: true }),
        especes('nomme', '2029-04-09', 86, { accountId: 'biat' }), especes('virement', '2029-04-10', 110, { method: 'virement' })],
      advances: [{ id: 'av', employeeId: 'e', date: '2029-04-15', amount: 100, method: 'especes', accountId: '' }] };
    const x = core.especesALaBanque(d, co, '2029-05-02');
    expect(x?.lignes.map((m) => [m.id, m.amount])).toEqual([['avril-1', 341], ['av-av', -100], ['avril-2', 599.994]]);
    expect([x?.figes, x?.caisse.id, x?.banque.id]).toEqual([1, 'caisse', 'biat']);
    expect(x?.avant).toEqual({ caisse: 400, banque: 1488.994 }); // 301 + 341 + 599,994 + 61 + 90 + 86 + 110 − 100
    expect(x?.apres).toEqual({ caisse: 1240.994, banque: 648 });
    // Rangées comme la page le fait, les deux soldes sont ceux qu'elle avait annoncés, et elle n'a plus rien à dire.
    const par = core.porteursDesMouvements(d);
    x?.lignes.forEach((m) => { (par.get(m.id) as Flux).accountId = 'caisse'; });
    expect([core.accountBalance(d, co, 'caisse', '2029-05-02').balance, core.accountBalance(d, co, 'biat', '2029-05-02').balance]).toEqual([1240.994, 648]);
    expect(core.especesALaBanque(d, co, '2029-05-02')).toBeNull();
    // Sans caisse, il n'y a nulle part où les remettre.
    expect(core.especesALaBanque({ ...d, accounts: d.accounts.filter((a) => a.id === 'biat') }, co, '2029-05-02')).toBeNull();
  });
});
