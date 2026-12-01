// 1.390.143 — La revue indépendante du 30/11/2026 (ENTACHATS-15) : au téléphone, une rangée d'onglets qui déborde le dit
// et suit le doigt ; « Enregistrer n écarts » de l'inventaire colle au-dessus de la barre du bas. Le parcours réel :
// tests/web/stock-telephone-1390-143.test.ts.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const tel = fs.readFileSync('web/public/plateforme/telephone.js', 'utf8');
const telCss = fs.readFileSync('web/public/plateforme/telephone.css', 'utf8');
const charte = fs.readFileSync('web/public/plateforme/charte.css', 'utf8');

describe('1.390.143 — les onglets et l\'inventaire au téléphone', () => {
  it('une rangée qui déborde porte son bord, et se relit quand elle défile ou que la fenêtre change', () => {
    expect(tel).toMatch(/r\.classList\.toggle\('deborde-fin', plus && r\.scrollLeft \+ r\.clientWidth < r\.scrollWidth - 1\);/);
    expect(tel).toMatch(/r\.classList\.toggle\('deborde-debut', plus && r\.scrollLeft > 1\);/);
    expect(tel).toMatch(/document\.addEventListener\('scroll', \(e\) => \{[^\n]*bords\(r\);/);
    expect(tel).toMatch(/function nommer\(\) \{ nomsPrevus = 0; rangees\(\);/);
    expect(charte).toMatch(/#view \.deborde-fin \{[^}]*mask-image: linear-gradient\(to right, #000 calc\(100% - 36px\), transparent\);/);
  });

  it('l\'onglet touché vient au milieu, l\'onglet ouvert est amené à l\'écran', () => {
    expect(tel).toMatch(/r\.scrollTo\(\{ left: Math\.max\(0, b\.offsetLeft - \(r\.clientWidth - b\.offsetWidth\) \/ 2\), behavior: 'smooth' \}\);/);
    expect(tel).toMatch(/const ouvert = r\.querySelector\(':scope > \[aria-selected="true"\], :scope > \.active'\);/);
  });

  it('« Enregistrer n écarts » colle : la carte rogne sans devenir son cadre, et il passe au-dessus de la barre du bas', () => {
    expect(telCss).toMatch(/\.cf-carte:has\(> #st-body\) \{ overflow: clip; \}/);
    expect(telCss).toMatch(/body\.avec-barre:not\(\.sans-onglets\) #st-body \.inline:has\(> #inv-apply\) \{ bottom: calc\(84px \+ env\(safe-area-inset-bottom, 0px\)\); \}/);
  });
});
