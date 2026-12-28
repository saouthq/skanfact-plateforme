// (1.390.290, essai C) L'aide citait « Comptabilité › Retenues à la source », un onglet qui n'existe pas (les attestations
// à recevoir sont un panneau de l'onglet Ventes), et « Comptabilité → Résultat simplifié » (un panneau de « TVA à payer »).
// Chaque « Comptabilité → … » de l'aide nomme maintenant un onglet de la page Comptabilité.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.resolve(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');

describe('l\'aide et les onglets de la Comptabilité', () => {
  it('chaque « Comptabilité → … » de l\'aide nomme un onglet qui existe', () => {
    const tabs = /const COMPTA_TABS = (\[.*?\]);/.exec(lire('modules/socle/ecrans/entreprise/app-1.js'))?.[1] ?? '[]';
    const noms = [...tabs.matchAll(/\['[a-z]+', '((?:[^'\\]|\\.)*)'\]/g)].map((m) => (m[1] ?? '').replace(/\\'/g, '\''));
    expect(noms).toContain('Ventes');
    const aide = lire('modules/socle/aide/guide.js');
    // (1.390.460) Les journaux, la TVA, les écritures et les clôtures sont sous « Livres » : l'aide y passe, et nulle part ailleurs.
    const cites = [...aide.matchAll(/Comptabilité\s*(?:<\/b>)?\s*[→›]\s*(?:<b>)?\s*([^<,.;:]+)/g)].map((m) => (m[1] ?? '').trim());
    const livres = (/const COMPTA_LIVRES = (\[.*?\]);/.exec(lire('modules/socle/ecrans/entreprise/app-1.js'))?.[1] ?? '').match(/[a-z]+/g) ?? [];
    const nomDe = (id: string) => (new RegExp(`\\['${id}', '((?:[^'\\\\]|\\\\.)*)'\\]`).exec(tabs)?.[1] ?? '').replace(/\\'/g, '\'');
    expect(livres.map(nomDe)).toContain('Clôtures');
    expect(cites.filter((c) => livres.some((l) => c.startsWith(nomDe(l))))).toEqual([]);
    expect(cites.length).toBeGreaterThan(0);
    const inconnus = cites.map((c) => c.replace(/^Livres\s*→\s*/, '')).filter((c) => !noms.some((n) => c.startsWith(n)));
    expect(inconnus).toEqual([]);
  });
});
