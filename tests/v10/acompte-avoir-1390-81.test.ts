// 1.390.81 — Un acompte vaut ce qu'il porte ENCORE (revue indépendante du 30/11/2026, CALCV-1). Un avoir partiel sur un
// acompte laissait la facture de solde déduire l'acompte en entier (357 DT que le client ne paierait jamais), un acompte
// annulé par son avoir restait compté comme payé, et un solde annulé fermait le devis pour toujours (« Refacturer la
// totalité » seul). Les montants sont ceux de la revue, refaits à la main.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Ligne = { label?: string; qty: number; unitPrice: number; vatRate: number; noDiscount?: boolean };
type Doc = { id?: string | undefined; type: string; status: string; number?: string; lines: Ligne[]; creditOf?: string; currency?: string; deposit?: unknown; settles?: unknown; fromQuoteId?: string };
const C = ecranDeLaPlateforme('core.js') as {
  settlementLines: (q: Doc, acomptes: Doc[], data: unknown, company: unknown) => Ligne[];
  baseRestanteParTaux: (inv: Doc, data: unknown, company: unknown) => Record<string, number>;
  acompteRestantTtc: (inv: Doc, data: unknown, company: unknown) => number;
  pieceDefaite: (inv: Doc, data: unknown, company: unknown) => boolean;
  todoList: (data: unknown, company: unknown, t?: unknown) => { id: string; amount?: number; count?: number }[];
};
const societe = { currency: 'DT', stampFee: 1 };
const devis: Doc = { id: 'q6', type: 'devis', status: 'accepté', number: 'DEV-2026-006', lines: [{ label: 'Poste', qty: 40, unitPrice: 33.333, vatRate: 19 }] };
// L'acompte de 50 % : 666,660 HT + 126,665 de TVA + 1 de timbre = 794,325.
const acompte: Doc = { id: 'a20', type: 'facture', status: 'envoyée', number: 'FAC-2026-020', fromQuoteId: 'q6', deposit: { quoteId: 'q6', percent: 50 },
  lines: [{ label: 'Acompte de 50 %', qty: 1, unitPrice: 666.66, vatRate: 19, noDiscount: true }] };
const avoir = (id: string, ht: number): Doc => ({ id, type: 'avoir', status: 'envoyée', number: id, creditOf: 'a20', lines: [{ label: 'Erreur de prix', qty: 1, unitPrice: ht, vatRate: 19 }] });

describe('1.390.81 — un acompte compte pour ce qu\'il porte encore', () => {
  it('sans avoir, le solde déduit l\'acompte tel qu\'émis (rien ne change)', () => {
    const data = { documents: [devis, acompte] };
    const l = C.settlementLines(devis, [acompte], data, societe);
    expect(l.map((x) => x.unitPrice)).toEqual([33.333, -666.66]);
    expect(C.acompteRestantTtc(acompte, data, societe)).toBeCloseTo(793.325, 3);
    expect(C.pieceDefaite(acompte, data, societe)).toBe(false);
  });

  it('un avoir partiel de 300 HT : l\'acompte ne déduit plus que 366,660 HT (436,325 TTC)', () => {
    const data = { documents: [devis, acompte, avoir('AVO-2026-002', 300)] };
    const l = C.settlementLines(devis, [acompte], data, societe);
    expect(l[1]?.unitPrice).toBeCloseTo(-366.66, 3);
    expect(l[1]?.vatRate).toBe(19);
    expect(C.acompteRestantTtc(acompte, data, societe)).toBeCloseTo(436.325, 3);
    expect(C.pieceDefaite(acompte, data, societe)).toBe(false);
  });

  it('un avoir de tout le HT défait l\'acompte, même s\'il laisse son dinar de timbre', () => {
    const data = { documents: [devis, acompte, avoir('AVO-2026-001', 666.66)] };
    expect(C.pieceDefaite(acompte, data, societe)).toBe(true);
    expect(C.settlementLines(devis, [acompte], data, societe)).toHaveLength(1);
    expect(C.acompteRestantTtc(acompte, data, societe)).toBe(0);
  });

  it('un avoir en brouillon ne compte pas, et une pièce sans identifiant ne ramasse pas les avoirs libres', () => {
    const brouillon = { ...avoir('AVO-B', 300), status: 'brouillon' };
    const libre = { ...avoir('AVO-L', 500), creditOf: undefined };
    const data = { documents: [devis, acompte, brouillon, libre] };
    expect(C.acompteRestantTtc(acompte, data, societe)).toBeCloseTo(793.325, 3);
    const enPreparation = { ...acompte, id: undefined };
    expect(C.baseRestanteParTaux(enPreparation, data, societe)).toEqual({ 19: 666.66 });
  });

  it('un solde annulé par un avoir ne ferme plus le devis : « À faire » le réclame, acompte déduit', () => {
    const solde: Doc = { id: 's1', type: 'facture', status: 'envoyée', number: 'FAC-2026-021', fromQuoteId: 'q6', settles: { quoteNumber: 'DEV-2026-006' },
      lines: [{ qty: 40, unitPrice: 33.333, vatRate: 19 }, { qty: 1, unitPrice: -666.66, vatRate: 19, noDiscount: true }] };
    const annule: Doc = { id: 'av9', type: 'avoir', status: 'envoyée', number: 'AVO-2026-003', creditOf: 's1', lines: solde.lines.map((x) => ({ ...x })) };
    const data = { documents: [devis, acompte, solde, annule] };
    expect(C.pieceDefaite(solde, data, societe)).toBe(true);
    const ligne = C.todoList(data, societe, '2026-11-30').find((x) => x.id === 'devis-acceptes');
    // 1 586,651 TTC du devis − 793,325 de l'acompte (hors timbre) = 793,326.
    expect(ligne?.amount).toBeCloseTo(793.326, 3);
  });

  it('« À faire » retranche ce que l\'acompte porte encore, pas l\'acompte émis', () => {
    const data = { documents: [devis, acompte, avoir('AVO-2026-002', 300)] };
    const ligne = C.todoList(data, societe, '2026-11-30').find((x) => x.id === 'devis-acceptes');
    expect(ligne?.amount).toBeCloseTo(1586.651 - 436.325, 3);
  });

  it('chaque facture de solde de l\'écran passe les données (sans elles, l\'acompte serait déduit en entier)', () => {
    const app = lireEcran('v10/app.js');
    const appels = [...app.matchAll(/C\.settlementLines\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map((m) => m[1] ?? '');
    expect(appels.length).toBeGreaterThanOrEqual(3);
    for (const a of appels) expect(a).toMatch(/, data, company\(\)$/);
  });

  it('la page du devis écarte les pièces défaites, des factures comme des acomptes', () => {
    const app = lireEcran('v10/app.js');
    const debut = app.indexOf('function piecesDuDevis(');
    const corps = app.slice(debut, app.indexOf('\n  }\n', debut));
    expect(corps.length).toBeGreaterThan(300);
    expect(corps.length).toBeLessThan(3000);
    expect(corps).toContain('C.pieceDefaite(d, data, company())');
    expect(corps).toMatch(/const totales = tirees\.filter\(d => !defaite\(d\)\)/);
    expect(corps).toMatch(/const acomptes = tous\.filter\(d => d\.status !== 'brouillon' && !defaite\(d\)\)/);
  });
});
