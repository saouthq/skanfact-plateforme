// (1.390.41, issue 5 ENTACHATS-24) Le « Stock négatif » de la fiche article était un panneau posé à la main (une bordure
// rouge, un titre de section) : il ne se lisait pas comme les autres alertes. C'est le bandeau d'alerte commun, à côté du
// bouton « Saisir l'achat oublié… » de l'en-tête.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-2.js'), 'utf8');
const i = src.indexOf('${st.negative ? `<div class="banner danger" id="art-negatif">');
const gabarit = i < 0 ? '' : src.slice(i, src.indexOf('\n', i)).trim();

describe('le stock négatif de la fiche article est un bandeau d\'alerte (1.390.41)', () => {
  it('la ligne jouée est celle de la fiche', () => {
    expect(gabarit).toContain('art-negatif');
    expect(src).toContain("['art-achat', 'Saisir l\\'achat oublié…']");
  });
  it('un stock négatif pose le bandeau rouge, un stock juste rien', () => {
    const jouer = (st: Record<string, unknown>) => {
      const c: Record<string, unknown> = { st, pct: (n: number) => String(n).replace('.', ',') };
      vm.runInNewContext(`this.r = \`${gabarit}\`;`, c);
      return String(c.r);
    };
    const r = jouer({ negative: true, qty: -3 });
    expect(r.startsWith('<div class="banner danger" id="art-negatif"><span><b>Stock négatif</b> — d\'après les pièces saisies, il en reste <b>-3</b>, ce qui est impossible.')).toBe(true);
    expect(r).not.toContain('<h2');
    expect(jouer({ negative: false, qty: 4 })).toBe('');
  });
});
