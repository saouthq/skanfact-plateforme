// 1.390.133 — La revue indépendante du 30/11/2026 (CP-32) : un téléphone illisible ne s'enregistre plus nulle part au
// Cabinet, l'explication du nom du cabinet vit sous le nom, et « Découvrir la barre » ne promet pas une demande de pièce
// à un client qui n'est pas sur SkanFact.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const ligne = (debut: string) => { const i = cab.indexOf(debut); expect(i).toBeGreaterThan(-1); return cab.slice(i, cab.indexOf('\n', i)); };

describe('1.390.133 — le téléphone, le nom, la barre', () => {
  it('la règle du téléphone : des chiffres, au moins huit ; vide, rien à dire', () => {
    const lisible = vm.runInNewContext(`${ligne('const telephoneLisible = ')}; telephoneLisible`) as (t: string) => boolean;
    expect(lisible('')).toBe(true);
    expect(lisible('+216 71 234 567')).toBe(true);
    expect(lisible('22 345 678')).toBe(true);
    expect(lisible('abc')).toBe(false);
    expect(lisible('71 23')).toBe(false);
    expect(lisible('22 345 678 poste 4')).toBe(false);
  });

  it('la création d\'un client, sa fiche et le cabinet appliquent la même règle', () => {
    expect(cab).toMatch(/if \(!telephoneLisible\(f\.phone\)\) return refus\(\$\('#f-phone', layer\), TELEPHONE_FORME\);/);
    expect(cab).toMatch(/if \(!telephoneLisible\(f\.phone\)\) faute\('#f-phone', TELEPHONE_FORME\);/);
    expect(cab).toMatch(/if \(!telephoneLisible\(\$\('#c-phone'\)\.value\.trim\(\)\)\) return refus\('#c-phone', TELEPHONE_FORME\);/);
  });

  it('« Ce nom apparaît en bas des relances » se lit sous le nom, pas sous les jours de dépôt', () => {
    const i = cab.indexOf('id="c-name"');
    const j = cab.indexOf('Ce nom apparaît en bas des relances');
    expect(i).toBeGreaterThan(-1);
    expect(j - i).toBeGreaterThan(0);
    expect(j - i).toBeLessThan(400);
  });

  it('« Découvrir la barre » ne promet la demande de pièce qu\'à un client sur SkanFact', () => {
    const barre = readFileSync('web/public/plateforme/barre.js', 'utf8');
    expect(barre).toMatch(/une écriture, un relevé et, pour un client sur SkanFact, une pièce à lui demander <kbd>N<\/kbd>/);
  });
});
