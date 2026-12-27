// 1.390.389 — Une case où l'on tape un nombre se sélectionne en entier quand on y entre : « 500 » tapé sur « 0,000 » donnait
// 5 000 dans la case « Prix HT » du téléphone, qui avait oublié son étiquette (essai du plombier, M2). La règle lit
// désormais le clavier que la case demande (`inputmode="decimal"`), des deux côtés : une case neuve est couverte d'office.
// Le toucher réel est dans tests/web/telephone-saisie.test.ts.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cotes = { entreprise: lireEcran('v10/app.js') + lireEcran('v10/paie.js') + lireEcran('v10/lecture.js') + lireEcran('v10/caisse.js') + lireEcran('v10/facture-ticket.js') + lireEcran('v10/remise.js') + lireEcran('v10/releve.js') + lireEcran('v10/lignes-achat.js') + lireEcran('v10/virement.js') + lireEcran('v10/scannette.js') + lireEcran('v10/scanner-photo.js'), cabinet: lireEcran('v10/cabinet/app.js') };

const regle = (source: string) => {
  const m = /const estNombre = (el => !!el && el\.tagName === 'INPUT'[\s\S]*?\)\));/.exec(source);
  if (!m?.[1]) throw new Error('la règle « estNombre » ne se retrouve plus');
  // La règle telle que la page l'exécute, sur une fausse case.
  return new Function(`return (${m[1]});`)() as (e: unknown) => boolean;
};
const champ = (plus: Record<string, unknown>, classes: string[] = []) => ({ tagName: 'INPUT', type: 'text', readOnly: false, disabled: false, inputMode: '',
  classList: { contains: (c: string) => classes.includes(c) }, hasAttribute: () => false, ...plus });

describe('1.390.389 — la case chiffrée se remplace, elle ne se complète pas', () => {
  for (const [cote, source] of Object.entries(cotes)) {
    it(`${cote} : le clavier à chiffres suffit à la reconnaître ; une date, un code et un texte restent dehors`, () => {
      const est = regle(source);
      expect(est(champ({ inputMode: 'decimal' }))).toBe(true);
      expect(est(champ({ type: 'number' }))).toBe(true);
      expect(est(champ({}, ['num']))).toBe(true);
      expect(est(champ({ inputMode: 'numeric' }))).toBe(false);
      expect(est(champ({}))).toBe(false);
      expect(est(champ({ inputMode: 'decimal', readOnly: true }))).toBe(false);
    });

    it(`${cote} : aucune case préremplie à zéro n'a un clavier de lettres`, () => {
      const muettes = [...source.matchAll(/<input[^>]*value="0,0+"[^>]*>/g)].map((m) => m[0]).filter((x) => !/inputmode="decimal"|type="number"/.test(x));
      expect(muettes).toEqual([]);
    });
  }

  it('la liste de taux d\'une banque n\'est pas UN nombre : un clic ne la sélectionne pas toute', () => {
    const taux = /<input id="bq-taux"[^>]*>/.exec(cotes.cabinet)?.[0] ?? '';
    expect(taux).not.toBe('');
    expect(taux).not.toContain('inputmode');
  });
});
