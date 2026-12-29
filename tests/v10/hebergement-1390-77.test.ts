// 1.390.77 — Où vivent les données, dit par l'Aide des deux applications. La décision du 18/11/2026
// (docs/cadrage/06-securite-et-hebergement.md) remplace « tout en Tunisie » : l'hébergement reste en France,
// conforme au RGPD. Quatre phrases de l'Aide disaient encore « le serveur de SkanFact, en Tunisie ».
// 1.390.480 (constats 100 et 119 de la session des vidéos) : l'essai ne lisait que l'Aide, et deux ÉCRANS disaient toujours la Tunisie (Réglages › Aide de l'entreprise,
// Réglages › Données et sécurité du Cabinet). Il lit maintenant tout ce qu'une personne peut lire.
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

  it('les écrans non plus : rien de ce qui se lit ne place les données ailleurs qu\'en France', () => {
    const lus = ['modules', 'web/public', 'web/src', 'web/console/src', 'serveur', 'textes'].flatMap((d) => (fs.readdirSync(d, { recursive: true }) as string[]).map((f) => `${d}/${f}`))
      .filter((f) => /\.(js|ts|tsx|html|json)$/.test(f) && !/\/(tiers|node_modules)\//.test(f));
    expect(lus.length).toBeGreaterThan(300);
    const faux = lus.flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').map((l, i) => [`${f}:${i + 1}`, l] as const))
      .filter(([, l]) => /(héberg[^.<]{0,40}|serveurs?( de SkanFact)?(<\/b>)?,?|données[^.<]{0,40}(vivent|restent|sont)[^.<]{0,20}) en Tunisie/i.test(l));
    expect(faux.map(([ou]) => ou)).toEqual([]);
    const dit = (f: string) => (fs.readFileSync(f, 'utf8').match(/hébergé en France \(conforme au RGPD\)/g) || []).length;
    expect([dit('modules/socle/ecrans/entreprise/reglages.js'), dit('modules/socle/ecrans/cabinet/app-2.js')]).toEqual([1, 1]);
  });
});
