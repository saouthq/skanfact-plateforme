// 1.390.79 — Le jeu d'exemple de l'app entreprise vient toujours du serveur (`bridge.exemple`). La branche qui le
// fabriquait dans le navigateur, le refaisait à chaque version (« Il vient d'être refait ») et prévenait des mois
// clôturés qu'il effaçait ne pouvait jamais s'exécuter : elle est retirée, avec le moteur qu'elle seule appelait.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

describe('1.390.79 — l\'exemple vient du serveur, sans repli local', () => {
  const app = lireEcran('v10/app.js') + lireEcran('v10/paie.js');

  it('charger l\'exemple ne fait qu\'appeler le serveur', () => {
    const f = app.slice(app.indexOf('async function loadDemo(visite) {'), app.indexOf('async function loadDemo(visite) {') + 400);
    expect(f).toContain("const r = await bridge.exemple({ visite: typeof visite === 'string' ? visite : '' });");
    expect(f).toContain('return !!(r && r.pret);');
    expect(f).not.toMatch(/buildDemoData|closedWipeOk|if \(bridge\.exemple\)/);
  });

  it('les restes du repli local sont partis de l\'écran, du moteur et du pont', () => {
    for (const nom of ['rafraichirExemple', 'marquerExemple', 'exempleRefait', 'closedWipeOk', 'Il vient d\'être refait', 'bridge.dataPath']) {
      expect(app, nom).not.toContain(nom);
    }
    const C = ecranDeLaPlateforme('core.js') as Record<string, unknown>;
    expect(C.exemplePerime).toBeUndefined();
    expect(C.verdictMotDePasse).toBeUndefined();
    expect(lireEcran('plateforme/pont.js')).not.toContain('dataPath');
  });
});
