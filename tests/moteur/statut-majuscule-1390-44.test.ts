// (1.390.44, issue 8 DIR-21) Les statuts changeaient de casse d'un écran à l'autre : « brouillon », « validée », « envoyée »
// en minuscules dans les pastilles des commandes, réceptions et proformas, à côté de « Payée » et « Émise » sur les
// factures. Toute pastille commence par une majuscule ; la valeur rangée ne change pas.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const a1 = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-1.js'), 'utf8');
const ligne = (motif: string) => { const i = a1.indexOf(motif); return i < 0 ? '' : a1.slice(a1.lastIndexOf('\n', i) + 1, a1.indexOf('\n', i)); };

describe('une pastille de statut commence par une majuscule (1.390.44)', () => {
  it('brouillon, validée, envoyée (proforma) et livrée en partie prennent leur majuscule ; la classe garde la valeur', () => {
    const c: Record<string, unknown> = {
      h: (x: string) => x,
      C: { statusLabel: (s: string, type: string) => (s === 'envoyée' && type !== 'proforma' ? 'émise' : s === 'partielle' && type === 'commande' ? 'livrée en partie' : s) },
    };
    vm.runInNewContext(`${ligne('const statutEnTete = s =>')}\n${ligne('function badge(status, type) {')}\nthis.r = [badge('brouillon', 'commande'), badge('validée'), badge('envoyée', 'proforma'), badge('partielle', 'commande'), badge('envoyée', 'facture')];`, c);
    expect(c.r).toEqual([
      '<span class="badge brouillon">Brouillon</span>',
      '<span class="badge validée">Validée</span>',
      '<span class="badge envoyée">Envoyée</span>',
      '<span class="badge partielle">Livrée en partie</span>',
      '<span class="badge envoyée">Émise</span>',
    ]);
  });
});
