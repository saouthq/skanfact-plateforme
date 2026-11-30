// 1.390.77 — Où vivent les données, dit par l'Aide des deux applications. La décision du 18/11/2026
// (docs/cadrage/06-securite-et-hebergement.md) remplace « tout en Tunisie » : l'hébergement reste en France,
// conforme au RGPD. Quatre phrases de l'Aide disaient encore « le serveur de SkanFact, en Tunisie ».
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const AIDES = ['modules/socle/aide/guide.js', 'modules/socle/aide/cabguide.js'];

describe('1.390.77 — l\'Aide dit où vivent les données', () => {
  it('aucune phrase ne place le serveur de SkanFact en Tunisie', () => {
    for (const f of AIDES) {
      const s = fs.readFileSync(f, 'utf8');
      expect(s, f).not.toMatch(/serveur de SkanFact(<\/b>)?,? en Tunisie/);
    }
  });

  it('chaque phrase qui dit où vivent les données dit « hébergé en France »', () => {
    const n = (f: string) => (fs.readFileSync(f, 'utf8').match(/serveur de SkanFact(<\/b>)?, hébergé en France \(conforme au RGPD\)/g) || []).length;
    // L'Aide de l'entreprise : « Démarrer » et « Tes données » ; celle du Cabinet : la bulle et l'article des données.
    expect(n('modules/socle/aide/guide.js')).toBe(2);
    expect(n('modules/socle/aide/cabguide.js')).toBe(2);
  });
});
