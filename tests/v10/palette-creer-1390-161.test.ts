// 1.390.161 — La revue indépendante (IFACE-6) : Ctrl K « creer facture » ne trouvait aucun geste, seulement des articles
// d'aide : on dit le geste avec son verbe, l'écran le nomme « Nouvelle facture ». Chaque geste « Nouveau … » se cherche
// aussi par « créer » et « ajouter ».
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

describe('1.390.161 — « créer » trouve le geste « Nouveau … »', () => {
  it('les gestes « Nouveau », « Nouvel », « Nouvelle » se cherchent aussi par créer et ajouter, les autres non', () => {
    const i = app.indexOf(".map(a => (/^nouve(au|l|lle)\\b/i.test(a.main)");
    expect(i).toBeGreaterThan(-1);
    const regle = app.slice(i + '.map('.length, app.indexOf(');\n', i));
    const f = vm.runInNewContext(`(${regle})`) as (a: { main: string; text: string }) => { text: string };
    const plier = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (const main of ['Nouvelle facture', 'Nouveau client', 'Nouvel avoir']) {
      const t = plier(f({ main, text: main.toLowerCase() }).text);
      expect(t, main).toMatch(/creer/);
      expect(t, main).toMatch(/ajouter/);
    }
    expect(f({ main: 'Achats et dépenses', text: 'achats et dépenses' }).text).toBe('achats et dépenses');
    // « creer facture » : les deux mots sont dans le texte du geste.
    const t = plier(f({ main: 'Nouvelle facture', text: 'nouvelle facture' }).text);
    expect(['creer', 'facture'].every((m) => t.includes(m))).toBe(true);
  });
});
