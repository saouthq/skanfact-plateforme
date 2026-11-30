// 1.390.118 — La revue indépendante du 30/11/2026 (N15-1) : la fenêtre du relevé de compte.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.118 — le relevé de compte', () => {
  const app = lireEcran('v10/app.js');
  const i = app.indexOf('function releveForm(');
  const bloc = app.slice(i, app.indexOf('function manquesTeif(', i));
  it('une ligne ouvre sa pièce fenêtre fermée (N15-1)', () => {
    expect(bloc.length).toBeGreaterThan(1000);
    expect(bloc).toMatch(/tr\.onclick = \(\) => \{ if \(fermer\) fermer\(\); navigate\('#\/doc\/' \+ tr\.dataset\.go\); \}/);
    expect(bloc).toMatch(/fermer = close;/);
  });
  it('Entrée dans la date ne lance pas l\'export (N15-1)', () => {
    expect(bloc).toMatch(/\$\('#rvf', root\)\.addEventListener\('keydown', e => \{ if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); \} \}\);/);
  });
});
