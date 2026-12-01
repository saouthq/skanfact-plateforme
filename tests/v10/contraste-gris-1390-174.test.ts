// 1.390.174 — La revue indépendante (IFACE-5) : en clair, le second gris de texte (#6b7685) tombait sous les 4,5 : 1
// d'un texte courant — en-têtes de colonnes et « Ctrl K » à 4,37 sur #f7f9fb, « Tout le reste » et « Propriétaire » à
// 4,22 sur le fond de la barre. Le contraste se CALCULE, il ne se juge pas à l'œil.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const lum = (h: string) => {
  const v = [0, 2, 4].map((i) => parseInt(h.slice(1 + i, 3 + i), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (v[0] ?? 0) + 0.7152 * (v[1] ?? 0) + 0.0722 * (v[2] ?? 0);
};
const contraste = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const barre = fs.readFileSync('web/public/plateforme/barre.css', 'utf8');
const jeton = (nom: string) => (barre.match(new RegExp(`--${nom}:\\s*(#[0-9a-f]{6})`, 'i')) ?? [])[1] ?? '';

describe('1.390.174 — le second gris de texte se lit sur tous les fonds clairs', () => {
  it('les valeurs de référence (calculées à la main)', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contraste('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  it('--sb-gris-2 tient 4,5 : 1 sur le papier, l\'en-tête des tableaux et le fond de la barre', () => {
    const gris = jeton('sb-gris-2');
    expect(gris).not.toBe('');
    for (const fond of [jeton('sb-papier'), jeton('sb-papier-2'), jeton('sb-barre')]) {
      expect(fond).not.toBe('');
      expect(contraste(gris, fond)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('les copies de ce gris (saisie, espace) ont suivi', () => {
    expect(fs.readFileSync('web/public/plateforme/saisie.css', 'utf8')).not.toContain('#6b7685');
    expect(fs.readFileSync('web/public/espace/espace.css', 'utf8')).not.toContain('#6b7685');
  });
});
