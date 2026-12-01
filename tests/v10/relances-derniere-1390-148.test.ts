// 1.390.148 — La revue indépendante (CP-32) : juste après une relance notée à un client tenu au cabinet, la page Relances
// disait « Personne à relancer » sans un mot de la relance. Elle dit la dernière, et son nom mène à la fiche qui la garde.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.148 — la dernière relance, sur la page Relances vide', () => {
  it('la phrase « Personne à relancer » porte la dernière relance des dossiers vus, la plus récente', () => {
    const i = cab.indexOf('const phraseRienARelancer = () => {');
    expect(i).toBeGreaterThan(-1);
    const f = cab.slice(i, cab.indexOf('\n    };', i));
    expect(f).toMatch(/\.map\(d => \(\{ d, r: derniereRelance\(d\) \}\)\)\.filter\(x => x\.r\)/);
    expect(f).toMatch(/\.sort\(\(a, b\) => Number\(b\.r\.at\) - Number\(a\.r\.at\)\)\[0\]/);
    expect(f).toMatch(/Ta dernière relance : <a href="#\/dossier\/\$\{encodeURIComponent\(derniere\.d\.id\)\}">/);
    // Les deux phrases (personne n'envoie, tout le monde est à jour) la portent.
    expect(f.match(/\$\{suite\}<\/div>/g)?.length).toBe(2);
    // Un client tenu au cabinet peut recevoir une demande de pièces : ce qui ne lui est pas réclamé, c'est un mois.
    expect(f).not.toMatch(/rien ne lui(r)? est réclamé|rien ne leur est réclamé/);
  });
});
