// 1.390.115 — La revue indépendante du 30/11/2026 (FISC-1) : la facture d'acompte d'un devis de produits fabriqués
// porte sa part de FODEC, et le solde la déduit : acompte + solde retombent sur la facture directe.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Ligne = { label?: string; qty: number; unitPrice: number; vatRate: number; fodec?: boolean; noDiscount?: boolean };
type Doc = { id?: string; type: string; number?: string; currency: string; fodecRate?: number; calcul?: number; lines: Ligne[]; status?: string };
type Tot = { fodec: number; totalVAT: number; netHT: number; totalTTC: number; stamp: number };
const C = ecranDeLaPlateforme('core.js') as {
  computeTotals: (d: Doc, c: unknown) => Tot;
  depositLines: (q: Doc, p: number, c: unknown) => Ligne[];
  depositLinesMontant: (q: Doc, m: number, c: unknown) => Ligne[];
  settlementLines: (q: Doc, deps: Doc[], data: unknown, c: unknown) => Ligne[];
  acompteRestantTtc: (inv: Doc, data: unknown, c: unknown) => number;
};
const company = { currency: 'DT', stampFee: 0 };
const devis: Doc = { type: 'devis', number: 'DEV-2026-001', currency: 'DT', fodecRate: 1, calcul: 2,
  lines: [{ label: 'Portail', qty: 1, unitPrice: 2500, vatRate: 19, fodec: true }, { label: 'Pose', qty: 1, unitPrice: 500, vatRate: 19 }] };
const facture = (lines: Ligne[], id: string): Doc => ({ id, type: 'facture', number: id, currency: 'DT', fodecRate: 1, calcul: 2, lines, status: 'envoyée' });

describe('1.390.115 — la FODEC de l\'acompte', () => {
  it('l\'acompte de 30 % porte sa part de FODEC, et le solde la déduit (FISC-1)', () => {
    const direct = C.computeTotals(devis, company);
    expect(direct.fodec).toBe(25);
    const lignes = C.depositLines(devis, 30, company);
    expect(lignes.filter(l => l.fodec).map(l => l.unitPrice)).toEqual([750]);
    const ac = facture(lignes, 'FAC-A');
    const ta = C.computeTotals(ac, company);
    expect(ta.fodec).toBe(7.5);
    expect(ta.netHT).toBe(900);
    const so = facture(C.settlementLines(devis, [ac], { documents: [ac] }, company), 'FAC-S');
    const ts = C.computeTotals(so, company);
    expect(ts.fodec).toBe(17.5);
    expect(+(ta.fodec + ts.fodec).toFixed(3)).toBe(direct.fodec);
    expect(+(ta.totalVAT + ts.totalVAT).toFixed(3)).toBe(direct.totalVAT);
    expect(C.acompteRestantTtc(ac, { documents: [ac] }, company)).toBe(+(ta.netHT + ta.fodec + ta.totalVAT).toFixed(3));
  });

  it('un acompte en montant tombe juste ET porte sa FODEC (FISC-1, ACP-01)', () => {
    const lignes = C.depositLinesMontant(devis, 1000, company);
    const t = C.computeTotals(facture(lignes, 'FAC-M'), company);
    expect(t.fodec).toBeGreaterThan(0);
    expect(+(t.netHT + t.fodec + t.totalVAT).toFixed(3)).toBe(1000);
  });

  it('un devis sans FODEC garde une ligne par taux, comme avant', () => {
    const sans: Doc = { ...devis, lines: devis.lines.map(l => ({ ...l, fodec: false })) };
    expect(C.depositLines(sans, 30, company).length).toBe(1);
    expect(C.depositLines(sans, 30, company)[0]?.fodec).toBeUndefined();
  });
});
