// 1.390.145 — La revue indépendante (ENTSOCLE-13) : le bouton « Précédent » du navigateur ramène au même endroit de la
// liste, comme la flèche de l'application ; la page rouverte sort de la pile au lieu d'y remettre celle qu'on quitte.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

describe('1.390.145 — « Précédent » du navigateur', () => {
  it('chaque entrée de l\'historique reçoit un numéro à son premier dessin', () => {
    expect(app).toMatch(/if \(!\(history\.state && history\.state\.skEntree\)\) \{ try \{ history\.replaceState\(\{ \.\.\.\(history\.state \|\| \{\}\), skEntree: \+\+entreeSuivante \}, ''\); \} catch \(_\) \{\} \}/);
    expect(app).toMatch(/entreeCourante = \(history\.state && history\.state\.skEntree\) \|\| entreeCourante;/);
  });

  it('une entrée plus ancienne que celle qu\'on quitte rend son défilement, et sort de la pile', () => {
    const i = app.indexOf('const entreeRouverte = history.state && history.state.skEntree;');
    expect(i).toBeGreaterThan(-1);
    const bloc = app.slice(i, app.indexOf('pushHistory(currentHash);', i));
    expect(bloc).toMatch(/entreeRouverte < entreeCourante/);
    expect(bloc).toMatch(/defilementARendre = \{ hash: location\.hash, \.\.\.defilementQuitte\.get\(location\.hash\) \}/);
    expect(bloc).toMatch(/navStack\.pop\(\); goingBack = true;/);
    // Le numéro se lit AVANT d'empiler la page qu'on quitte, et le défilement se rend après le dessin.
    expect(i).toBeLessThan(app.indexOf('const rendu = defilementARendre; defilementARendre = null;'));
  });
});
