// 1.390.84 — Un bon de livraison facturé en partie reste à facturer pour ce qui reste (revue indépendante du 30/11/2026,
// CALCV-4). BL-2026-003 livre 10 poutrelles ; la facture tirée du bon n'en reprend que 4 : le bon disait « facturé »,
// la tuile « À facturer 0 », et les 6 autres (1 500 DT HT) n'étaient plus jamais réclamées.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Ligne = { label: string; qty: number; unitPrice: number; vatRate: number; fromBon?: string; itemId?: string };
type Doc = { id: string; type: string; status: string; number?: string; clientId?: string; lines: Ligne[]; fromDocId?: string; fromDocType?: string; bonsLivraison?: { id: string; number: string }[] };
const C = ecranDeLaPlateforme('core.js') as {
  resteDuBon: (data: unknown, bon: Doc) => Doc | null;
  resteAFacturerDit: (reste: Doc | null) => string;
  bonsAFacturer: (data: unknown) => Doc[];
  todoList: (data: unknown, company: unknown, t?: string) => { id: string; amount?: number; count?: number }[];
};
const societe = { currency: 'DT', stampFee: 1 };
const bon = (id: string, number: string, qty: number): Doc => ({ id, type: 'livraison', status: 'signé', number, clientId: 'c1',
  lines: [{ label: 'Poutrelle', qty, unitPrice: 250, vatRate: 19 }] });
const facture = (id: string, b: Doc, qty: number, extra: Partial<Doc> = {}): Doc => ({ id, type: 'facture', status: 'envoyée', number: `FAC-${id}`,
  clientId: 'c1', fromDocId: b.id, fromDocType: 'livraison', lines: [{ label: 'Poutrelle', qty, unitPrice: 250, vatRate: 19, fromBon: b.number ?? '' }], ...extra });

describe('1.390.84 — un bon facturé en partie reste à facturer pour ce qui reste', () => {
  it('4 poutrelles facturées sur 10 : le bon reste à facturer pour 6, la tuile et « À faire » le comptent', () => {
    const b3 = bon('b3', 'BL-2026-003', 10);
    const data = { company: societe, clients: [{ id: 'c1', name: 'Acier Sud' }], documents: [b3, facture('f23', b3, 4)] };
    const r = C.resteDuBon(data, b3);
    expect(r?.lines.map((l) => l.qty)).toEqual([6]);
    expect(C.resteAFacturerDit(r)).toBe('Reste à facturer : Poutrelle (6)');
    expect(C.bonsAFacturer(data).map((b) => [b.id, b.lines[0]?.qty])).toEqual([['b3', 6]]);
    const ligne = C.todoList(data, societe, '2026-11-30').find((x) => x.id === 'bons-a-facturer');
    expect(ligne?.amount).toBeCloseTo(1500, 3);
  });

  it('le reste facturé à son tour : plus rien à facturer', () => {
    const b3 = bon('b3', 'BL-2026-003', 10);
    const data = { company: societe, documents: [b3, facture('f23', b3, 4), facture('f30', b3, 6)] };
    expect(C.resteDuBon(data, b3)).toBeNull();
    expect(C.bonsAFacturer(data)).toEqual([]);
  });

  it('une facture qui reprend tout, ou une facture d\'avant `fromBon`, couvre le bon en entier', () => {
    const b3 = bon('b3', 'BL-2026-003', 10);
    expect(C.resteDuBon({ company: societe, documents: [b3, facture('f1', b3, 10)] }, b3)).toBeNull();
    const ancienne = { ...facture('f1', b3, 4), lines: [{ label: 'Poutrelle', qty: 4, unitPrice: 250, vatRate: 19 }] };
    expect(C.resteDuBon({ company: societe, documents: [b3, ancienne] }, b3)).toBeNull();
  });

  it('une ligne qui regroupe deux bons se répartit dans leur ordre', () => {
    const b1 = bon('b1', 'BL-2026-001', 5);
    const b2 = bon('b2', 'BL-2026-002', 5);
    const f: Doc = { id: 'f9', type: 'facture', status: 'envoyée', number: 'FAC-9', clientId: 'c1', bonsLivraison: [{ id: 'b1', number: 'BL-2026-001' }, { id: 'b2', number: 'BL-2026-002' }],
      lines: [{ label: 'Poutrelle', qty: 7, unitPrice: 250, vatRate: 19, fromBon: 'BL-2026-001, BL-2026-002' }] };
    const data = { company: societe, documents: [b1, b2, f] };
    expect(C.resteDuBon(data, b1)).toBeNull();
    expect(C.resteDuBon(data, b2)?.lines.map((l) => l.qty)).toEqual([3]);
  });

  it('l\'écran facture le reste, et le dit (« Facturer le reste », « facturé en partie »)', () => {
    const app = lireEcran('v10/app.js');
    const t = app.indexOf('function transformerPiece(');
    const corps = app.slice(t, app.indexOf('\n  }\n', t));
    expect(corps).toMatch(/src\.type === 'livraison' && t === 'facture' && C\.resteDuBon\(data, src\)/);
    expect(app).toContain("C.resteDuBon(data, doc) ? 'facturé en partie' : 'facturé'");
    expect(app).toContain("label: 'Facturer le reste', hint: C.resteAFacturerDit(resteBon)");
  });
});
