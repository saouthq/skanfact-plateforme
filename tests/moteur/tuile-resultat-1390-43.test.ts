// (1.390.43, issue 8 DIR-27) États financiers : la tuile « Produits − charges » se cassait en « 45 132,000 DT − » puis
// « 49 508,692 DT » — le signe restait seul en bout de ligne. Chaque montant se lit d'un bloc, et le signe part avec
// celui qu'il retranche.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-2.js'), 'utf8');
const i = src.indexOf('<div class="k-label">Produits − charges</div>');
const tuile = i < 0 ? '' : src.slice(i, src.indexOf('</div></div>', i) + '</div></div>'.length);

describe('la tuile « Produits − charges » ne coupe pas son signe (1.390.43)', () => {
  it('le signe moins est collé au montant qu\'il retranche, chaque montant d\'un bloc', () => {
    expect(tuile.length).toBeGreaterThan(40);
    const c: Record<string, unknown> = { e: { produits: { total: 45132 }, charges: { total: 49508.692 } }, cur: 'DT', C: { money: (n: number) => `${n.toFixed(3).replace('.', ',')}\u00a0DT` } };
    vm.runInNewContext(`this.r = \`${tuile}\`;`, c);
    expect(c.r).toBe('<div class="k-label">Produits − charges</div><div class="v"><span class="nw">45132,000\u00a0DT</span> <span class="nw">−\u00a049508,692\u00a0DT</span></div></div>');
  });
});
