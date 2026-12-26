// 1.390.165 — La revue indépendante (GEST-5) : le bulletin A4 remis au salarié portait « À faire valider par votre
// comptable… faites contrôler les premiers bulletins avant de les remettre », et le solde de tout compte « faites relire
// ce document avant signature ». Rien de tel sur un document remis au salarié : la réserve se dit à l'écran, une fois
// par écran (le bulletin, l'étape « Déclarer »).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const core = readFileSync('modules/personnel/moteur/core-paie.js', 'utf8');
const ecran = readFileSync('modules/personnel/ecrans/entreprise/paie.js', 'utf8');
const cab = readFileSync('modules/personnel/ecrans/cabinet/paie.js', 'utf8');
const tranche = (s: string, debut: string) => {
  const i = s.indexOf(debut); expect(i).toBeGreaterThan(-1);
  const fin = `\n${' '.repeat(debut.length - debut.trimStart().length)}function `;
  return s.slice(i, s.indexOf(fin, i + debut.length));
};

describe('1.390.165 — rien à faire valider sur le document remis au salarié', () => {
  it('le bulletin A4 ne porte plus l\'encadré, et plus personne ne le demande', () => {
    const f = tranche(core, '  function payslipHtml(');
    expect(f).not.toContain('À faire valider');
    expect(f).not.toContain('class="warn"');
    expect(f).toMatch(/^ {2}function payslipHtml\(slip, data, company\) \{/);
    expect(`${ecran}\n${cab}`).not.toMatch(/payslipHtml\([^)]*,\s*\{/);
  });

  it('le solde de tout compte A4 ne demande plus de le faire relire', () => {
    expect(core).not.toContain('faites relire ce document avant signature');
  });

  it('l\'étape « Déclarer » porte une seule mention « À VÉRIFIER »', () => {
    const d = sansCommentaires(tranche(ecran, '    function drawDeclarations('));
    expect(d.match(/À VÉRIFIER/g)?.length).toBe(1);
    expect(d).toContain('À VÉRIFIER\\u2060 avec ton comptable, pour tout cet écran');
  });

  it('la feuille du bulletin porte une seule mention « À VÉRIFIER »', () => {
    const i = ecran.indexOf("<th>Ce qui est retenu</th>");
    expect(i).toBeGreaterThan(-1);
    const bloc = ecran.slice(i, ecran.indexOf('</p>', ecran.indexOf('À garder sans limite de durée', i)) + 4);
    expect(bloc.match(/À VÉRIFIER/g)?.length).toBe(1);
  });
});
