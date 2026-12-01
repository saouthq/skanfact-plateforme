// 1.390.183 — Les repères sous une ligne de pièce (« prix négatif », « remise de 100 % ») se posent pendant la frappe :
// le gestionnaire ne les rafraîchissait que pour la quantité, et ils n'apparaissaient qu'au redessin suivant.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const RAFRAICHIR = 'rp.innerHTML = reperesCharte(l, ventes, i)';

describe('1.390.183 — les repères d\'une ligne suivent la frappe du prix et de la remise', () => {
  it('la quantité et le prix HT rafraîchissent les repères', () => {
    expect(app).toContain("if (el.dataset.k === 'qty' || el.dataset.k === 'unitPrice') { const rp = $(`[data-reperes=\"${i}\"]`, linesBody); if (rp) " + RAFRAICHIR + '; }');
  });
  it('la remise et le prix TTC aussi, avant leur retour anticipé', () => {
    const debut = app.indexOf("if (el.dataset.k === 'discount') {");
    expect(debut).toBeGreaterThan(0);
    const remise = app.slice(debut, app.indexOf('touch(); refreshTotals(); return;', debut));
    expect(remise).toContain(RAFRAICHIR);
    const ttc = app.indexOf("if (el.dataset.k === 'puTtc') {");
    expect(app.slice(ttc, app.indexOf('touch(); refreshTotals(); return;', ttc))).toContain(RAFRAICHIR);
  });
});
