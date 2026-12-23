// Ce qui appartient à UNE pièce ne passe pas à celles qu'on en tire (1.390.391) : le taux qu'une ligne avait avant « Vente à
// l'exportation » (`vatAvantExport`), gardé pour le lui rendre.

import { describe, expect, it } from 'vitest';
import { factureDuContrat } from '../../serveur/v10/contrats.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
const C = ecranDeLaPlateforme('core.js') as {
  convertDoc: (d: Obj, type: string, s: Obj, jour: string, client: Obj) => Obj; buildRecurringInvoice: (r: Obj, jour: string, s: Obj, client: Obj) => Obj;
};
const societe = { name: 'Studio Kairos SUARL', matricule: '1234567A/A/M/000', currency: 'DT', stampFee: 1 };
const client = { id: 'c1', name: 'Maison Olivier', currency: 'EUR' };
const lines = [{ label: 'Hébergement', description: '', qty: 1, unit: '', unitPrice: 1000, vatRate: 0, vatAvantExport: 7 }];
const devis = { id: 'd1', type: 'devis', number: 'DEV-2026-001', status: 'accepté', date: '2026-12-01', clientId: 'c1', currency: 'EUR', exchangeRate: 3.4, export: true, lines };

describe('1.390.391 : une pièce tirée d\'une autre', () => {
  it('n\'emporte pas le taux gardé en passant en vente à l\'exportation ; la pièce d\'origine le garde', () => {
    for (const type of ['facture', 'proforma', 'livraison']) {
      expect(Object.keys((C.convertDoc(devis, type, societe, '2026-12-23', client).lines as Obj[])[0] ?? {}), type).not.toContain('vatAvantExport');
    }
    const contrat = { id: 'r1', clientId: 'c1', subject: 'Hébergement', every: 'month', day: 1, nextDate: '2027-01-01', currency: 'EUR', exchangeRate: 3.4, export: true, lines };
    const [ecran, serveur] = [C.buildRecurringInvoice(contrat, '2027-01-01', societe, client), factureDuContrat(contrat as never, '2027-01-01', societe as never, client as never)];
    for (const f of [ecran, serveur] as Obj[]) {
      // Telles que le dossier les garde (du JSON).
      expect((JSON.parse(JSON.stringify(f.lines)) as Obj[]).map((l) => [l.vatRate, Object.keys(l).includes('vatAvantExport')])).toEqual([[0, false]]);
    }
    expect(lines[0]?.vatAvantExport).toBe(7);
  });

  it('ne se dit pas « remise au client » parce que l\'autre l\'a été', () => {
    const facture = { ...devis, id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', remiseLe: '2026-12-10' };
    expect(Object.keys(C.convertDoc(facture, 'livraison', societe, '2026-12-23', client))).not.toContain('remiseLe');
  });
});
