// 1.390.141 — La revue indépendante du 30/11/2026 (N5, N6, N7) : une adresse coupée en plein domaine, l'invite de Ctrl K
// coupée au téléphone et son pied qui parle de touches, la pastille « +10 » illisible en sombre.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.141 — trois finitions du Cabinet', () => {
  it('une adresse e-mail se coupe à son « @ », un numéro reste sur une ligne (N5)', () => {
    expect(cab).toMatch(/\['mail', 'E-mail', D\.email \? `<span class="ec-adr">\$\{String\(D\.email\)\.split\('@'\)\.map\(esc\)\.join\('<wbr>@'\)\}<\/span>`/);
    expect(cab).toMatch(/\['whatsapp', 'WhatsApp', tel \? `<span class="nw">\$\{esc\(D\.phone\)\}<\/span>`/);
  });

  it('au téléphone, Ctrl K a une invite qui tient et un pied sans touches (N6)', () => {
    expect(cab).toMatch(/const palTel = matchMedia\('\(max-width: 760px\)'\)\.matches;/);
    expect(cab).toMatch(/placeholder="\$\{palTel \? 'Un dossier, une pièce, une action…' : 'Chercher un dossier, une pièce reçue, ou taper une action…'\}"/);
    // (02/01/2027) Une tablette non plus n'a pas de touches, quelle que soit sa largeur.
    expect(cab).toMatch(/const palDoigt = palTel \|\| matchMedia\('\(pointer: coarse\)'\)\.matches;/);
    expect(cab).toMatch(/<div class="hint">\$\{palDoigt \? 'Touche un résultat pour l\\'ouvrir' : '↑ ↓ pour choisir/);
    // L'invite du téléphone tient dans une case de 300 px (≈ 36 signes à 16 px).
    expect('Un dossier, une pièce, une action…'.length).toBeLessThanOrEqual(36);
  });

  it('la pastille « +N » a la couleur du papier sur l\'encre, dans les deux thèmes (N7)', () => {
    const css = fs.readFileSync('web/public/plateforme/tableau-de-bord.css', 'utf8');
    expect(css).toMatch(/#page-bord \.tb-av-plus \{ background: var\(--sb-encre\); color: var\(--sb-papier\);/);
  });
});
