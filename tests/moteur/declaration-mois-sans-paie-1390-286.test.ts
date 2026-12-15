// (1.390.286, essai A n° 7) Un mois sans paie dans un dossier qui en a une : la ligne de la retenue disait « Aucune retenue
// ce mois : ni salaire… », la déclaration se déposait à zéro, et la paie faite ensuite la rendait fausse sans que rien ne
// l'ait annoncé. La ligne nomme maintenant le mois d'avant et ses bulletins, et dit quoi faire avant de déposer.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type LigneF = { cle?: string; libelle: string; montant: number | null; note: string };
type Livre = { bulletins?: { id: string; annee: number; mois: number; salarieId: string }[] };
const KC = ecranDeLaPlateforme('compta.js') as {
  livreVide: (id: string, annee: number) => Livre;
  declarationMensuelle: (livre: unknown, periode: string) => unknown;
  formulaireMensuel: (livre: unknown, decl: unknown) => { rubriques: { id: string; lignes: LigneF[] }[] };
};
const retenue = (livre: Livre, periode: string) => KC.formulaireMensuel(livre, KC.declarationMensuelle(livre, periode)).rubriques
  .flatMap((r) => r.lignes).find((l) => l.cle === 'rs0');
const bulletins = (annee: number, mois: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `b${annee}${mois}${i}`, annee, mois, salarieId: `s${i}` }));

describe('la déclaration d\'un mois sans paie', () => {
  it('nomme la paie du mois d\'avant et dit de la faire avant de déposer', () => {
    const livre = KC.livreVide('d1', 2028);
    livre.bulletins = [...bulletins(2028, 7, 2), ...bulletins(2028, 8, 3)];
    const l = retenue(livre, '2028-09');
    expect(l?.libelle).toBe('Aucune paie ce mois : août 2028 en avait 3 bulletins');
    expect(l?.montant).toBe(0);
    expect(l?.note).toMatch(/^Des salaires versés ce mois \? Fais la paie avant de déposer/);
    // Deux mois sans paie : la plus proche dans les trois mois d'avant.
    expect(retenue(livre, '2028-10')?.libelle).toBe('Aucune paie ce mois : août 2028 en avait 3 bulletins');
    // Au-delà de trois mois, le dossier n'a plus de paie : rien à annoncer.
    expect(retenue(livre, '2028-12')?.libelle).toBe('Aucune retenue ce mois : ni salaire, ni honoraires, loyers ou achats retenus');
  });

  it('un dossier sans paie garde sa phrase ; un mois de janvier lit la paie de décembre', () => {
    const vide = KC.livreVide('d2', 2028);
    expect(retenue(vide, '2028-09')?.libelle).toBe('Aucune retenue ce mois : ni salaire, ni honoraires, loyers ou achats retenus');
    const livre = KC.livreVide('d3', 2028);
    livre.bulletins = bulletins(2027, 12, 1);
    expect(retenue(livre, '2028-01')?.libelle).toBe('Aucune paie ce mois : décembre 2027 en avait 1 bulletin');
  });
});

// (1.390.286, essai B n° 105) Dix jours de caisse sur trente et un : la déclaration d'octobre du Café se déposait exacte sur
// ce qui avait été envoyé, et rien ne disait que vingt Z manquaient. Le formulaire compare au mois d'avant.
type Ecr = { id: string; date: string; journal: string; statut: string; lignes: { compte: string; debit: number; credit: number }[] };
const KZ = KC as unknown as { formulaireMensuel: (livre: unknown, decl: unknown) => { alerteCaisse: string } };
const z = (date: string, i: number): Ecr => ({ id: `z${date}${i}`, date, journal: 'CA', statut: 'validee', lignes: [
  { compte: '54', debit: 214, credit: 0 }, { compte: '706', debit: 0, credit: 200 }, { compte: '4367', debit: 0, credit: 14 }] });
const jours = (mois: string, n: number) => Array.from({ length: n }, (_, i) => z(`${mois}-${String(i + 1).padStart(2, '0')}`, i));
describe('les jours de caisse d\'un mois', () => {
  it('dix jours de Z après vingt-six se disent ; un mois complet, ou un commerce qui envoie un Z par semaine, se taisent', () => {
    const livre = KC.livreVide('c1', 2028) as Livre & { ecritures: Ecr[] };
    livre.ecritures = [...jours('2028-09', 26), ...jours('2028-10', 10)];
    const alerte = (l: unknown, p: string) => KZ.formulaireMensuel(l, KC.declarationMensuelle(l, p)).alerteCaisse;
    expect(alerte(livre, '2028-10')).toBe('Seulement 10 jours de caisse en octobre 2028, contre 26 en septembre 2028 : les tickets Z qui manquent ne sont pas dans cette TVA.');
    livre.ecritures = [...jours('2028-09', 26), ...jours('2028-10', 25)];
    expect(alerte(livre, '2028-10')).toBe('');
    const hebdo = KC.livreVide('c2', 2028) as Livre & { ecritures: Ecr[] };
    hebdo.ecritures = [...jours('2028-09', 4), ...jours('2028-10', 1)];
    expect(alerte(hebdo, '2028-10')).toBe('');
  });
});
