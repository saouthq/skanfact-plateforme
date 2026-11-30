// 1.390.107 — La revue indépendante du 30/11/2026, issue #39 (VIFACE) : la tablette debout et le téléphone.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const css = fs.readFileSync(path.resolve(import.meta.dirname, '../../web/public/plateforme/liste.css'), 'utf8');
// Le bloc @media qui contient `regle`, accolades équilibrées.
const blocDe = (regle: string) => {
  const i = css.indexOf(regle); expect(i, regle).toBeGreaterThan(0);
  const d = css.lastIndexOf('@media', i);
  let n = 0, j = css.indexOf('{', d);
  for (; j < css.length; j++) { if (css[j] === '{') n++; else if (css[j] === '}' && --n === 0) break; }
  return css.slice(d, j + 1);
};

describe('1.390.107 — la tablette et le téléphone (VIFACE)', () => {
  it('à la tablette debout, les marges se lisent en lignes compactes, la marge comprise (VIFACE-2)', () => {
    const bloc = blocDe('.lf.mg table.mg-table thead { display: none; }');
    expect(bloc.startsWith('@media (max-width: 1023px)')).toBe(true);
    expect(bloc).toContain('.lf.mg table.mg-table td.mg-barre { display: none; }');
    expect(bloc).toContain('.lf.mg table.mg-table td[data-l]::before');
  });

  it('la liste des fournisseurs ne coupe pas « en retard » à la tablette (VIFACE-2)', () => {
    const bloc = blocDe('.lc.lfo table.lfo-table thead th:nth-child(7) { width: 15% !important; }');
    expect(bloc.startsWith('@media (min-width: 761px) and (max-width: 1100px)')).toBe(true);
    expect(bloc).toContain('.lc.lfo table.lfo-table td small { white-space: normal; overflow: visible; text-overflow: clip; }');
  });

  it('au téléphone, « Nouvelle prestation » et « Nouvelle proforma » restent quand le « + » ne les propose pas (VIFACE-1)', () => {
    const bloc = blocDe('html[data-creer~="article"] .lf-tete[data-nouveau="article"] #new { display: none; }');
    expect(bloc).not.toMatch(/\.lf-tete #new[ ,{]/);
    expect(bloc).toContain('.lf-tete #new-avoir { display: none; }');
  });
});
