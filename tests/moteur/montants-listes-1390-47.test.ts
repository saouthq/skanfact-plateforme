// (1.390.47, issue 8 DIR-22) Les montants des listes n'avaient pas un seul format : la liste des factures écrit
// « 1 190,000 » (la devise de l'entreprise se dit une fois, au pied), celles des devis, des autres pièces, de la fiche
// d'un client ou d'un contrat écrivaient « 1 190,000 DT » sur chaque ligne. Elles passent par le même `lfMontant`.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-1.js'), 'utf8');
const tranche = (debut: string, fin: string) => { const i = src.indexOf(debut); return i < 0 ? '' : src.slice(i, src.indexOf(fin, i)); };
const colonnes = tranche('function docColumns(opts)', 'return { cols, amountOf, restOf };');
const table = tranche('function docTable(', '</tfoot>`}</table>');

describe('les listes de pièces écrivent leurs montants comme celle des factures (1.390.47)', () => {
  it('les colonnes Net à payer et Reste passent par lfMontant, jamais par C.money', () => {
    expect(colonnes.length).toBeGreaterThan(500);
    expect(colonnes).toContain('get: d => lfMontant(amountOf(d), cur(d)) }');
    expect(colonnes).toContain('? lfMontant(x, cur(d)) :');
    expect(colonnes).not.toMatch(/C\.money\((amountOf\(d\)|x), cur\(d\)\)/);
  });
  it('le pied dit la devise une fois, à côté du total', () => {
    expect(table.length).toBeGreaterThan(500);
    expect(table).toContain('${lfMontant(totalAmount, cur)} <small class="dv">${h(symboleDevise(cur))}</small>');
    expect(table).toContain('lfMontant(totalRest, cur)');
  });
});
