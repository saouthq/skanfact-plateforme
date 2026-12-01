// 1.390.153 — La revue indépendante (ENTSOCLE-21) : « L'exemple est prêt » n'avait qu'une porte, « Commencer la visite ».
// Qui voulait d'abord regarder seul n'avait pas de chemin. Une seconde porte, discrète, ouvre l'exemple sans la visite.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const ecran = fs.readFileSync('web/src/ecrans/ExemplePrepare.tsx', 'utf8');
const textes = fs.readFileSync('web/src/textes.ts', 'utf8');

describe('1.390.153 — l\'exemple prêt s\'ouvre aussi sans la visite', () => {
  it('le second bouton n\'existe que quand une visite était prévue, et ouvre l\'exemple seul', () => {
    expect(ecran).toMatch(/\{pret && etat\.essai && avecVisite \? \(\s*<Bouton discret onClick=\{\(\) => \{ if \(parti\.current \|\| !etat\.essai\) return; parti\.current = true; ouvrir\(etat\.essai, 'exemple'\); \}\}>\{titre\('ecran\.exemple\.sans_visite'\)\}<\/Bouton>/);
  });

  it('son texte dit ce qu\'il fait', () => {
    expect(textes).toMatch(/'ecran\.exemple\.sans_visite': 'explorer seul, sans la visite',/);
  });
});
