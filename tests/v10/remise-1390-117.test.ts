// 1.390.117 — La revue indépendante du 30/11/2026 (ROB-8) : une remise hors bornes ne s'émet plus sans un mot.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.117 — la remise hors bornes', () => {
  const app = lireEcran('v10/app.js');
  it('la case de remise d\'une ligne se marque, et la ligne le dit (ROB-8)', () => {
    expect(app).toMatch(/const horsBornes = !videCh && \(Number\(el\.value\) > 100 \|\| Number\(el\.value\) < 0\);\s*el\.classList\.toggle\('champ-faute', horsBornes\);/);
    expect(app).toMatch(/\(Number\(l\.discount\) \|\| 0\) >= 100\) r\.push\('<span class="alerte">remise de 100 %/);
    expect(app).toMatch(/er\.classList\.toggle\('champ-faute', borne !== lu\);/);
  });
  it('la fenêtre d\'émission redit une remise de 100 % avant le numéro (ROB-8)', () => {
    expect(app).toMatch(/const gratuites = \(doc\.lines \|\| \[\]\)\.filter\(l => !l\.noDiscount && !C\.estTitre\(l\) && \(Number\(l\.discount\) \|\| 0\) >= 100\);/);
    expect(app).toMatch(/if \(gratuites\.length\) w\.push\(/);
    expect(app).toMatch(/if \(\(Number\(doc\.discountRate\) \|\| 0\) >= 100\) w\.push\('La remise sur toute la pièce est de 100 %/);
  });
});
