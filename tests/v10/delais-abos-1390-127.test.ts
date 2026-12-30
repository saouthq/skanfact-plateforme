// 1.390.127 — La revue indépendante du 30/11/2026 (ENTACHATS-18, CABSAISIE-12) : le délai d'un fournisseur se dit d'une seule
// façon, et une écriture qui revient ne reste plus « à générer » pour des mois qu'elle ne peut pas écrire.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.127 — deux restes de la revue', () => {
  it('le délai d\'un fournisseur sans délai se dit « 30 jours par défaut », dans la liste comme sur sa fiche (ENTACHATS-18)', () => {
    expect(app).toMatch(/const lfoDelai = f => \(f\.paymentTermsDays === '' \|\| f\.paymentTermsDays == null \? `\$\{pl\(delaiAchat\(\), 'jour'\)\} par défaut` :/);
    const i = app.indexOf('const delaiDit = s.paymentTermsDays');
    const ligne = app.slice(i, app.indexOf('\n', i));
    expect(ligne).toMatch(/\$\{pl\(delaiAchat\(\), 'jour'\)\} <span class="mu">par défaut<\/span>/);
    expect(ligne).not.toMatch(/non précisé/);
  });

  it('les mois de la période validée ne comptent plus « à générer » : ils se disent à part (CABSAISIE-12)', () => {
    const i = cab.indexOf("const vj = String(((livresState.livre || {}).exercice || {}).valideJusqua || '');");
    expect(i).toBeGreaterThan(-1);
    const fin = cab.indexOf('\n', cab.indexOf('const aGenerer = a =>', i));
    const code = cab.slice(i, fin);
    const KC = { occurrencesAGenerer: () => ['2026-09-01', '2026-10-01', '2026-11-01'] };
    const jouer = (vj: string, exercice: { du?: string; au?: string } = {}) => vm.runInNewContext(`${code}; JSON.stringify(aGenerer({}))`, { KC, K: { today: () => '2026-11-30' }, livresState: { livre: { exercice: { valideJusqua: vj, ...exercice } } } }) as string;
    const dit = (reste: number, validees: number, autres: string[] = []) => JSON.stringify({ reste, validees, autres });
    expect(jouer('2026-10-31')).toBe(dit(1, 2));
    expect(jouer('')).toBe(dit(3, 0));
    // (1.390.493) Ce qui tombe dans un autre exercice ne se compte pas ici : après sa fin, comme avant son début.
    expect(jouer('', { du: '2025-11-01', au: '2026-10-31' })).toBe(dit(2, 0, ['2026-11-01']));
    expect(jouer('', { du: '2026-11-01', au: '2027-10-31' })).toBe(dit(1, 0, ['2026-09-01', '2026-10-01']));
    expect(cab).toMatch(/\$\{abos\.some\(a => a\.actif && aGenerer\(a\)\.reste\)/);
    expect(cab).toMatch(/: aLaMain \? `<span class="muted">\$\{aLaMain\}<\/span>` : '<span class="muted">à jour<\/span>'/);
  });
});
