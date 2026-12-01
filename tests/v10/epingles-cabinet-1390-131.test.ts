// 1.390.131 — La revue indépendante du 30/11/2026 (CP-26) : « Équipe » et « Modèles de messages » s'épinglent dans
// « Mon cabinet » comme les autres entrées du volet « Le cabinet ».
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const ligne = (debut: string) => { const i = cab.indexOf(debut); expect(i).toBeGreaterThan(-1); return cab.slice(i, cab.indexOf('\n', i)); };

describe('1.390.131 — tout le volet « Le cabinet » s\'épingle', () => {
  it('l\'équipe et les modèles sont épinglables, et nommés', () => {
    expect(ligne('const EPINGLABLES_CAB = ')).toMatch(/'equipe', 'modeles'/);
    expect(cab).toMatch(/equipe: 'Équipe', modeles: 'Modèles de messages'/);
    expect(cab).toMatch(/equipe: 'Qui tient quel dossier', modeles: 'Les demandes de pièces prêtes'/);
  });

  it('le volet pose une épingle sur l\'équipe et les modèles (plus de ligne sans épingle)', () => {
    expect(cab).toMatch(/\+ \(epinglableDispo\('equipe'\) \? ligneEpinglable\('equipe'\) : ''\)/);
    expect(cab).toMatch(/\+ \(epinglableDispo\('modeles'\) \? ligneEpinglable\('modeles'\) : ''\)/);
    expect(cab).not.toMatch(/ligneVolet\('equipe'|ligneVolet\('modele'/);
  });

  it('épinglée, l\'entrée rejoue son geste au lieu de viser une page qui n\'existe pas', () => {
    expect(cab).toMatch(/const GESTES_CAB = \{ equipe: 'equipe', modeles: 'modeles' \};/);
    expect(cab).toMatch(/<\$\{geste \? `button type="button" data-cab-action="\$\{geste\}"` : `a href="#\/\$\{id\}" data-route="\$\{id\}"`\}/);
    expect(cab).toMatch(/if \(GESTES_CAB\[id\]\) return `<div class="ligne"><button type="button" class="pl-l" data-cab-action=/);
    // Une entrée épinglée vit dans #nav, hors des panneaux `.sb` : le clic la rejoue aussi.
    expect(cab).toMatch(/const a = t\.closest\('\.sb \[data-cab-action\], #nav \[data-cab-action\]'\);/);
  });

  it('une épingle ne survit pas à un droit perdu : l\'équipe reste aux associés', () => {
    // (1.390.192) Les modèles ne se demandaient qu'au pont, qui les porte toujours : ils s'épinglent pour tous.
    expect(ligne('const epinglableDispo = ')).toMatch(/id === 'equipe' \? estAssocie\(\) : true/);
    expect(ligne('const epinglesCab = ')).toMatch(/EPINGLABLES_CAB\.includes\(x\) && epinglableDispo\(x\)/);
  });
});
