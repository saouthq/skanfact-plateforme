// 1.390.177 — La revue indépendante (DIR-15, DIR-20) : au téléphone, l'étiquette de chaque case d'une carte s'écrivait en
// capitales espacées (« NET À PAYER » coupé en « NET Á » dans une demi-carte, « RESTE », « ACTIONS ») ; les lignes d'un
// achat, d'une commande et d'une facture aussi (« DÉSIGNATION / QTÉ »). Elles s'écrivent comme les en-têtes de la
// charte : 12 px, sans capitales.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const tel = fs.readFileSync('web/public/plateforme/telephone.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('1.390.177 — au téléphone, les étiquettes des cases ne crient plus', () => {
  it('aucune étiquette en capitales dans la feuille du téléphone', () => {
    expect(tel).not.toMatch(/text-transform:\s*uppercase/);
  });

  it('l\'étiquette d\'une case de carte : 12 px, sans capitales, et elle passe à la ligne au besoin', () => {
    const r = tel.match(/td\[data-label\]::before \{([^}]*)\}/);
    expect(r).not.toBeNull();
    const regle = r ? r[1] : '';
    expect(regle).toMatch(/font-size: 12px/);
    expect(regle).toMatch(/text-transform: none/);
    expect(regle).toMatch(/overflow-wrap: anywhere/);
  });
});
