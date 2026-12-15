// 1.390.179 — La revue indépendante (DIR-10) : le mandat du cabinet se dessinait en entier dans Paramètres › Envoi des
// e-mails, et une seconde fois dans Comptabilité › Cabinet, où mènent « Inviter mon comptable » et la messagerie. Un
// réglage a une porte : les Paramètres gardent une phrase et le chemin, la recherche continue de les trouver.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const panneauParametres = (() => {
  // (maquette des Réglages, 14/12/2026) La carte du cabinet vit dans la page « Comptable » : elle va jusqu'à la fin de sa section.
  const i = app.indexOf("${rgCarte('p-cabinet'");
  return i < 0 ? '' : app.slice(i, app.indexOf("ordre('comptable')", i));
})();

describe('1.390.179 — le cabinet comptable a une seule porte', () => {
  it('les Paramètres ne dessinent plus le mandat : ils mènent à Comptabilité › Cabinet', () => {
    expect(panneauParametres.length).toBeGreaterThan(50);
    expect(panneauParametres).not.toContain('id="cab-pair"');
    expect(panneauParametres).toContain('id="go-cabinet"');
    expect(panneauParametres).toContain('Comptabilité › Cabinet');
    expect(app).toMatch(/\$\('#go-cabinet'\)\.onclick = \(\) => \{ comptaState\.tab = 'cabinet'; navigate\('#\/compta'\); \};/);
  });

  it('le mandat ne se dessine plus qu\'à un endroit de l\'application', () => {
    expect(app.match(/bridge\.dessinerMandat\(/g)?.length).toBe(1);
  });

  it('la phrase sous l\'e-mail du comptable désigne la même porte', () => {
    expect(app).toContain('Relie-le plutôt dans Comptabilité › Cabinet :');
    expect(app).not.toContain('« Ton cabinet comptable », plus bas');
  });
});
