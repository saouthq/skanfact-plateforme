// Encaisser une facture d'avant SkanFact (1.390.302 ; suite de l'import des ventes d'avant, lot 298).
// Une gérante importe ses factures de 2025 ; l'une, à la Pâtisserie Ben Yedder (1 187,450 DT TTC), n'est pas payée. Le
// client verse 500,125 DT par virement, puis le reste en espèces. Ce que ce fichier tient :
//   - le règlement se range dans la facture d'avant ; son reste baisse ; elle est payée quand il tombe à zéro ;
//   - la Trésorerie (`cashMovements`) et les écritures (`journalEntries`, via `paymentsJournal`) disent le même montant
//     (deux chemins, un chiffre) ; le client (411) est crédité, la banque ou la caisse débitée ;
//   - le contrôle passe AVANT d'écrire : trop, une date à venir, une date avant la facture ne touchent à rien ;
//   - « Annuler » remet le reste ; la liste des factures d'avant ouvertes et son total viennent de la même fonction.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Ligne = { account: string; debit: number; credit: number; journal?: string; source?: string };
type Mouvement = { id: string; amount: number; accountId: string; source: string; label: string; party: string };
type Vente = Obj & { id: string; reste: number; paye: boolean; payments?: Obj[] };
const C = ecranDeLaPlateforme('core.js') as {
  encaisserVenteAvant: (d: unknown, id: string, r: Obj, t: string) => { refus?: string; reglement?: Obj & { id: string; amount: number } };
  annulerEncaissementVenteAvant: (d: unknown, id: string, rid: string) => boolean;
  ventesAvantOuvertes: (d: unknown, t: string) => { liste: { v: Vente; reste: number; retard: number; client: string }[]; total: number; enRetard: number };
  cashMovements: (d: unknown, c: unknown, p: object | null, a: string | null) => Mouvement[];
  paymentsJournal: (d: unknown, c: unknown, p: object) => (Obj & { amount: number; venteAvantId?: string })[];
  journalEntries: (d: unknown, c: unknown, p: object, o: object) => Ligne[];
  DEFAULT_ACCOUNTS: { banque: string; caisse: string; clients: string };
};
const A = C.DEFAULT_ACCOUNTS;
const company = { currency: 'TND', stampFee: 1, name: 'Fournitures El Amen' };
const annee = { from: '2026-01-01', to: '2026-12-31' };
const AUJ = '2026-12-16';
const millimes = (n: number) => Math.round(n * 1000);

function dossier() {
  return {
    accounts: [{ id: 'bq', kind: 'banque', isDefault: true, opening: 0, name: 'Compte courant' }, { id: 'cs', kind: 'caisse', isDefault: false, opening: 0, name: 'Caisse' }],
    clients: [{ id: 'c1', name: 'Pâtisserie Ben Yedder' }, { id: 'c2', name: 'Café Errachid' }], suppliers: [], purchases: [], movements: [], documents: [],
    ventesAvant: [
      { id: 'va1', number: 'F-2025-0187', date: '2025-11-03', dueDate: '2025-12-03', clientId: 'c1', ttc: 1187.45, reste: 1187.45, paye: false, payments: [], source: 'import' },
      { id: 'va2', number: 'F-2025-0190', date: '2025-11-20', dueDate: '', clientId: 'c2', ttc: 243.6, reste: 243.6, paye: false, payments: [], source: 'import' },
      { id: 'va3', number: 'F-2025-0102', date: '2025-06-02', dueDate: '', clientId: 'c2', ttc: 98.0, reste: 0, paye: true, payments: [], source: 'import' },
    ] as Vente[],
  };
}
const vente = (d: ReturnType<typeof dossier>, id: string) => d.ventesAvant.find((v) => v.id === id) as Vente;

describe('encaisser une facture d\'avant SkanFact', () => {
  it('en deux fois : le reste baisse, puis la facture est payée', () => {
    const d = dossier();
    const r1 = C.encaisserVenteAvant(d, 'va1', { date: '2026-12-10', amount: 500.125, method: 'virement', reference: 'VIR 4471' }, AUJ);
    expect(r1.refus).toBeUndefined();
    expect(millimes(vente(d, 'va1').reste)).toBe(687_325);
    expect(vente(d, 'va1').paye).toBe(false);
    const r2 = C.encaisserVenteAvant(d, 'va1', { date: '2026-12-15', amount: 687.325, method: 'especes' }, AUJ);
    expect(r2.refus).toBeUndefined();
    expect(vente(d, 'va1').reste).toBe(0);
    expect(vente(d, 'va1').paye).toBe(true);
    expect(vente(d, 'va1').payeLe).toBe('2026-12-15');
  });

  it('la Trésorerie et les écritures disent le même montant, au bon compte', () => {
    const d = dossier();
    C.encaisserVenteAvant(d, 'va1', { date: '2026-12-10', amount: 500.125, method: 'virement' }, AUJ);
    C.encaisserVenteAvant(d, 'va1', { date: '2026-12-15', amount: 687.325, method: 'especes', accountId: 'cs' }, AUJ);
    const mv = C.cashMovements(d, company, annee, null).filter((m) => m.source === 'venteAvant');
    expect(mv.map((m) => [m.accountId, millimes(m.amount)])).toEqual([['bq', 500_125], ['cs', 687_325]]);
    expect(mv[0]?.party).toBe('Pâtisserie Ben Yedder');
    expect(mv[0]?.label).toContain('F-2025-0187');
    const pj = C.paymentsJournal(d, company, annee).filter((r) => r.venteAvantId === 'va1');
    expect(pj.reduce((s, r) => s + millimes(r.amount), 0)).toBe(mv.reduce((s, m) => s + millimes(m.amount), 0));
    const lignes = C.journalEntries(d, company, annee, {});
    const somme = (compte: string, cote: 'debit' | 'credit') => lignes.filter((l) => l.account === compte).reduce((s, l) => s + millimes(l[cote]), 0);
    expect(somme(A.banque, 'debit')).toBe(500_125);
    expect(somme(A.caisse, 'debit')).toBe(687_325);
    expect(lignes.filter((l) => String(l.account).startsWith('411')).reduce((s, l) => s + millimes(l.credit), 0)).toBe(1_187_450);
    // Rien n'entre au journal des ventes ni à la TVA : la facture est d'avant SkanFact.
    expect(lignes.some((l) => l.journal === 'VT')).toBe(false);
  });

  it('le contrôle passe avant d\'écrire : trop, à venir, avant la facture, rien ne bouge', () => {
    const d = dossier();
    const avant = JSON.stringify(d);
    expect(C.encaisserVenteAvant(d, 'va2', { date: '2026-12-10', amount: 243.601, method: 'especes' }, AUJ).refus).toMatch(/dépasse ce qui reste/);
    expect(C.encaisserVenteAvant(d, 'va2', { date: '2026-12-17', amount: 10, method: 'especes' }, AUJ).refus).toMatch(/à venir/);
    expect(C.encaisserVenteAvant(d, 'va2', { date: '2025-11-19', amount: 10, method: 'especes' }, AUJ).refus).toMatch(/avant celle de la facture/);
    expect(C.encaisserVenteAvant(d, 'va2', { date: '2026-12-10', amount: 0, method: 'especes' }, AUJ).refus).toMatch(/plus grand que zéro/);
    expect(C.encaisserVenteAvant(d, 'va3', { date: '2026-12-10', amount: 1, method: 'especes' }, AUJ).refus).toMatch(/déjà payée/);
    expect(JSON.stringify(d)).toBe(avant);
  });

  it('« Annuler » remet le reste, et la trésorerie ne voit plus rien', () => {
    const d = dossier();
    const r = C.encaisserVenteAvant(d, 'va2', { date: '2026-12-10', amount: 243.6, method: 'especes' }, AUJ);
    expect(vente(d, 'va2').paye).toBe(true);
    expect(C.annulerEncaissementVenteAvant(d, 'va2', String(r.reglement?.id))).toBe(true);
    expect(millimes(vente(d, 'va2').reste)).toBe(243_600);
    expect(vente(d, 'va2').paye).toBe(false);
    expect(C.cashMovements(d, company, annee, null).filter((m) => m.source === 'venteAvant')).toEqual([]);
  });

  it('la liste des factures d\'avant ouvertes : la plus en retard d\'abord, son total est la somme de ses lignes', () => {
    const d = dossier();
    const o = C.ventesAvantOuvertes(d, AUJ);
    expect(o.liste.map((x) => x.v.number)).toEqual(['F-2025-0187', 'F-2025-0190']);
    expect(o.liste[0]?.retard).toBe(378);
    expect(o.liste[1]?.retard).toBe(0);
    expect(millimes(o.total)).toBe(o.liste.reduce((s, x) => s + millimes(x.reste), 0));
    expect(millimes(o.total)).toBe(1_431_050);
    expect(millimes(o.enRetard)).toBe(1_187_450);
    C.encaisserVenteAvant(d, 'va2', { date: '2026-12-10', amount: 243.6, method: 'especes' }, AUJ);
    expect(C.ventesAvantOuvertes(d, AUJ).liste.map((x) => x.v.number)).toEqual(['F-2025-0187']);
  });
});
