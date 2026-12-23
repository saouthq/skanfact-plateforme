// Ce que la caisse dit (1.390.397, relecture ; docs/caisse.md) :
//   - un Z fermé avant cette version ne garde pas ce que son ouverture avait trouvé : la réponse « mal tapé », donnée depuis, le porte. La
//     phrase accusait la vendeuse du montant que la patronne venait d'annuler ;
//   - l'aide envoyait faire deux tickets, et refuser un crédit, quand l'écran fait les deux : elle nomme ses boutons, tels qu'ils sont.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as { phraseDuFond(z: unknown, co: unknown): string };
const net = (t: string) => t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

describe('ce que la caisse dit', () => {
  it('le Z d\'avant et la réponse donnée depuis : le vrai écart, cinq millimes', () => {
    const dit = { par: 'Salma', le: '2026-12-23', ecart: '90.000' }, co = { currency: 'DT' };
    const phrase = 'Le fond était mal tapé à l\'ouverture (dit par Salma le 23/12/2026) : il ne manquait que 0,005 DT.';
    expect(net(C.phraseDuFond({ ecart: '-90.005', fondMalTape: dit }, co))).toBe(phrase);
    // Le Z qui le garde fait foi.
    expect(net(C.phraseDuFond({ ecart: '-90.005', fondEcart: '90.000', fondMalTape: { ...dit, ecart: '1.000' } }, co))).toBe(phrase);
  });

  it('l\'aide de la Caisse dit ce que l\'écran fait', () => {
    const { ARTICLES } = ecranDeLaPlateforme('guide.js') as { ARTICLES: { id: string; body: string }[] };
    const aide = net(ARTICLES.find((x) => x.id === 'caisse')?.body ?? '');
    expect(aide).not.toMatch(/deux tickets|pas de vente « sur le compte »|Pas de paiement en plusieurs/i);
    const ecran = fs.readFileSync(path.join(import.meta.dirname, '../../modules/caisse/ecrans/entreprise/caisse.js'), 'utf8').replaceAll('\\\'', '\'');
    for (const bouton of ['Payer en plusieurs fois', 'Sur son compte', 'Encaisser ce qu\'un client doit…']) {
      expect(ecran, bouton).toContain(bouton);
      expect(aide, bouton).toContain(bouton);
    }
  });
});
