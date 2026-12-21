// (1.390.356, essai C) Une quantité est un nombre dans un export : le dépôt négatif (-27) sortait « '-27 », protégé comme
// une formule, et le tableur ne l'additionnait plus. Un TEXTE qui commence par « - » ou « = » reste protégé.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as { toCsv: (rows: unknown[], cols: { key?: string; label: string; type?: string }[]) => string };

describe('(1.390.356) les quantités d\'un export', () => {
  it('-27 s\'écrit en nombre, 1,5 avec sa virgule, le vide reste vide ; un texte « -27 » ou « =SOMME » garde sa protection', () => {
    const csv = C.toCsv([{ a: 'Disjoncteur', q: -27 }, { a: '-27', q: 1.5 }, { a: '=SOMME(A1)', q: '' }],
      [{ key: 'a', label: 'Article' }, { key: 'q', label: 'Quantité', type: 'qte' }]);
    expect(csv.replace(/^\uFEFF/, '').split('\r\n')).toEqual(['Article;Quantité', 'Disjoncteur;-27', '\'-27;1,5', '\'=SOMME(A1);', '']);
  });
});
