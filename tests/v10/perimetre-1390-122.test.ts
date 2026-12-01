// 1.390.122 — La revue indépendante du 30/11/2026 : PONT-12 (les déclarations non confiées ne se réclament plus), CAB2-3
// (« aucun dossier encore » chez un collaborateur), CAB2-9 (les noms à la tablette), PONT-11 (« TC » sans nom).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const ICI = path.dirname(new URL(import.meta.url).pathname);
type Echeance = { id: string; label: string; restants: string[] };
const bac: { CabCore?: { echeances: (etat: object, jour: string, opts: object) => Echeance[] } } = {};
vm.createContext(bac);
vm.runInContext(fs.readFileSync(path.join(ICI, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
const K = bac.CabCore as { echeances: (etat: object, jour: string, opts: object) => Echeance[] };

describe('1.390.122 — ce que le mandat confie', () => {
  it('un client qui n\'a pas confié ses déclarations ne se voit réclamer aucune TVA (PONT-12)', () => {
    const dossiers = [
      { id: 'a', name: 'Atelier Confie', manual: false, from: '2026-05', perimetre: ['comptabilite', 'declarations'] },
      { id: 'b', name: 'Boutique Garde', manual: false, from: '2026-05', perimetre: ['comptabilite'] },
      { id: 'c', name: 'Cabinet Tient', manual: true, from: '2026-05', perimetre: ['comptabilite'] },
    ];
    const l = K.echeances({ dossiers, settings: {} }, '2026-11-30', { tenus: {}, declares: {} }).filter((e) => e.id === 'tva-m');
    expect(l.length).toBeGreaterThan(0);
    const vus = new Set(l.flatMap((e) => e.restants));
    expect(vus.has('Atelier Confie')).toBe(true);
    expect(vus.has('Boutique Garde')).toBe(false);
    // Un dossier tenu au cabinet : tout lui est confié.
    expect(vus.has('Cabinet Tient')).toBe(true);
  });

  it('la fiche dit que le client dépose lui-même (PONT-12)', () => {
    const app = lireEcran('v10/cabinet/app.js');
    expect(app).toMatch(/!d\.manual && Array\.isArray\(d\.perimetre\) && !d\.perimetre\.includes\('declarations'\) \? \['ok', 'TVA', 'déposée par le client lui-même/);
  });

  it('un collaborateur sans dossier lit qu\'aucun ne lui est confié, pas que le cabinet n\'en a pas (CAB2-3)', () => {
    const app = lireEcran('v10/cabinet/app.js');
    expect(app).toMatch(/estAssocie\(\) \? 'Cabinet · aucun dossier encore' : 'Cabinet · aucun dossier ne t\\'est encore confié'/);
    expect(app).toMatch(/!n \? \(!estAssocie\(\) \? 'aucun dossier ne t\\'est encore confié'/);
  });

  it('à la tablette, le nom d\'un dossier passe sur deux lignes au lieu d\'être coupé (CAB2-9)', () => {
    const css = fs.readFileSync(path.join(ICI, '../../web/public/plateforme/tableau-de-bord.css'), 'utf8');
    const bloc = css.slice(css.indexOf('@media (max-width: 1100px)'), css.indexOf('@media (max-width: 760px)'));
    expect(bloc).toMatch(/#page-bord \.lf table\.tb-t td\.cl b \{ white-space: normal;[^}]*-webkit-line-clamp: 2;/);
  });

  it('sans cabinet, l\'en-tête de « Mon comptable » ne pose pas d\'initiales qui ne désignent personne (PONT-11)', () => {
    const m = fs.readFileSync(path.join(ICI, '../../web/public/plateforme/messagerie.js'), 'utf8');
    expect(m).toMatch(/\$\{entreprise && !\(f && f\.cabinetNom\) \? '' \/\*[^*]*\*\/ : `<span class="msg-avatar" aria-hidden="true">/);
  });
});
