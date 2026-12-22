// L'échange à la caisse (1.390.374 ; docs/caisse.md, « L'échange ») : l'article repris paie le suivant. Plus cher, il reste la
// différence ; moins cher, elle se rend ; et le tiroir électrique ne s'ouvre que si des espèces bougent.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Doc = { caisse: Record<string, unknown>; payments: { method: string; amount: number; note: string }[] };
type Parts = { verses: { mode: string; montant: number; echange?: boolean }[]; couvre: boolean; recu?: number; aRendre: number };
const C = ecranDeLaPlateforme('core.js') as {
  paiementDEchange(l: unknown, co: unknown, o: unknown): Parts; ticketDeCaisse(d: unknown, co: unknown, l: unknown, o: unknown): Doc;
  tiroirALaVente(d: unknown): boolean; ticketHtml(d: unknown, co: unknown): string;
};
const co = { currency: 'DT' };
const data = { counters: {}, clients: [], documents: [], accounts: [{ id: 'k', kind: 'caisse', name: 'Caisse' }, { id: 'b', kind: 'banque', name: 'Banque', isDefault: true }] };
const ligne = (prix: number) => [{ itemId: 'x', label: 'Chemise', qty: 1, unitPrice: prix, vatRate: 0 }];
const echange = { avoir: 'AVO-2026-001', montant: 25 };
const vendre = (prix: number, o: Record<string, unknown>) => {
  const p = C.paiementDEchange(ligne(prix), co, { echange });
  return C.ticketDeCaisse(structuredClone(data), co, ligne(prix), { verses: p.verses, echange, ...(p.couvre ? { mode: 'especes', recu: p.recu } : o) });
};
const texte = (d: Doc) => C.ticketHtml(d, co).replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u202f\u00a0]+/g, ' ');

describe('l\'échange, dans le moteur', () => {
  it('plus cher : l\'article repris est la première part, le client complète par carte, le tiroir reste fermé', () => {
    expect(C.paiementDEchange(ligne(40), co, { echange })).toMatchObject({ verses: [{ mode: 'especes', montant: 25 }], couvre: false });
    const t = vendre(40, { mode: 'carte' });
    expect(t.payments.map((p) => [p.method, p.amount, p.note])).toEqual([['especes', 25, 'Échange, avoir AVO-2026-001'], ['carte', 15, 'Encaissé en caisse']]);
    expect(C.tiroirALaVente(t)).toBe(false);
    expect(texte(t)).toContain('Article repris (avoir AVO-2026-001) 25,000 DT Carte 15,000 DT');
    expect(C.tiroirALaVente(vendre(40, { mode: 'especes', recu: 20 }))).toBe(true);
  });

  it('moins cher : la vente est payée par l\'article repris, et la différence se rend ; au même prix, rien ne bouge', () => {
    expect(C.paiementDEchange(ligne(18), co, { echange })).toMatchObject({ couvre: true, recu: 25, aRendre: 7, verses: [] });
    const t = vendre(18, {});
    expect(t.payments.map((p) => [p.method, p.amount])).toEqual([['especes', 18]]);
    expect(t.caisse).toMatchObject({ mode: 'especes', recu: 25, rendu: 7, echange });
    expect(texte(t)).toContain('Article repris (avoir AVO-2026-001) 25,000 DT Rendu 7,000 DT');
    expect(C.tiroirALaVente(t)).toBe(true);
    expect(C.tiroirALaVente(vendre(25, {}))).toBe(false);
  });

  it('sans échange, rien ne change : les parts sont celles du client, le tiroir s\'ouvre pour des espèces', () => {
    expect(C.paiementDEchange(ligne(18), co, { verses: [{ mode: 'carte', montant: 5 }] })).toEqual({ verses: [{ mode: 'carte', montant: 5 }], couvre: false, aRendre: 0 });
    const t = C.ticketDeCaisse(structuredClone(data), co, ligne(18), { mode: 'especes', recu: 18 });
    expect(t.caisse.echange).toBeUndefined();
    expect(C.tiroirALaVente(t)).toBe(true);
  });
});
