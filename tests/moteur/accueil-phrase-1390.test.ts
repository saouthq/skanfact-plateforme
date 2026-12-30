// (1.390.33, issue 4 ENTREE-19) La phrase de l'Accueil : « '' + '.' » n'est jamais vide, et l'Accueil d'une entreprise
// qui n'avait que des choses « quand tu peux » disait « . ». La liste d'abord, le repli quand elle est vide.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const source = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-1.js'), 'utf8');
const debut = source.indexOf('    const phrase = bienvenue ? ');
const fin = source.indexOf(" + '.';\n", debut) + 8;
const tranche = source.slice(debut, fin);
const pl = (n: number, un: string, plusieurs?: string) => `${n} ${n > 1 ? (plusieurs ?? `${un}s`) : un}`;
const dire = (ctx: Record<string, unknown>) => {
  const c = { pl, h: (x: string) => x, company: () => ({ name: 'Boulangerie' }), bienvenue: false, quandItems: [], coute: 0, attend: 0, lateAmount: 0, voitFactures: true, voitAchats: true, ...ctx } as Record<string, unknown>;
  vm.runInNewContext(`${tranche.replace('const phrase', 'this.phrase')}`, c);
  return c.phrase as string;
};

describe('la phrase de l\'Accueil n\'est jamais réduite à « . » (1.390.33)', () => {
  it('la tranche est la phrase, et elle seule', () => {
    expect(debut).toBeGreaterThan(0);
    expect(tranche.length).toBeGreaterThan(200);
    expect(tranche.length).toBeLessThan(1600);
  });
  it('seulement des choses « quand tu peux » : elles se comptent ; sinon ce qui coûte et ce qui attend', () => {
    expect(dire({ quandItems: [1, 2] })).toBe('2 choses quand tu peux.');
    expect(dire({ quandItems: [1], attend: 1 })).toBe('1 geste t\'attend.');
    expect(dire({ quandItems: [1, 2, 3], coute: 2, attend: 1 })).toBe('2 choses coûtent maintenant, 1 geste t\'attend.');
    expect(dire({ quandItems: [] })).toBe('Rien ne t\'attend aujourd\'hui. Tout ce qui devait partir est parti, tout ce qui est échu est payé.');
    // (1.390.422, constat 109) Une facture contestée ou reportée reste due, une d'avant SkanFact aussi (1.390.497) : l'écran ne dit pas que tout ce qui est échu est payé.
    expect(dire({ quandItems: [], lateAmount: 700.5 })).toBe('Rien ne t\'attend aujourd\'hui.');
    // (1.390.386, S14) Une caissière ne lit ni les ventes ni les achats : l'écran ne lui affirme pas que tout est payé.
    expect(dire({ quandItems: [], voitFactures: false, voitAchats: false })).toBe('Rien ne t\'attend aujourd\'hui.');
  });
});
