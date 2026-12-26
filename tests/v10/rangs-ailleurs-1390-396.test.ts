// La place des objets dans leurs listes (revue du 23/12/2026, UE10 ; modules/socle/pont/rangs.js). Supprimer une vieille facture
// déplaçait toutes les suivantes : l'enregistrement les renvoyait toutes, et l'autre poste lisait « 281 pièces changées ».
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Rangs = { poser: (cles: string[], connu: (cle: string) => number | null | undefined) => number[]; auBout: (longueur: number, rangs: (number | null)[]) => number; memeContenu: (json: string, contenu: unknown) => boolean };
const bac = { window: {} as { SkanRangs: Rangs } };
vm.runInNewContext(fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/pont/rangs.js'), 'utf8'), bac);
const R = bac.window.SkanRangs;
// Ce que la page envoie : les objets dont le rang n'est pas celui que le serveur a.
const envoyes = (serveur: Record<string, number>, page: string[]) => {
  const rangs = [...R.poser(page, (c) => serveur[c])];
  return Object.fromEntries(page.map((c, i) => [c, rangs[i]] as const).filter(([c, r]) => serveur[c] !== r));
};
const cinq = { a: 0, b: 1, c: 2, d: 3, e: 4 };

describe('un objet garde son rang tant que l\'ordre de la liste tient', () => {
  it('supprimer la première pièce ne renvoie aucune des suivantes ; l\'annulation ne renvoie qu\'elle, à sa place', () => {
    expect(envoyes(cinq, ['b', 'c', 'd', 'e'])).toEqual({});
    expect(envoyes({ b: 1, c: 2, d: 3, e: 4 }, ['a', 'b', 'c', 'd', 'e'])).toEqual({ a: 0 });
    expect(envoyes({ a: 0, b: 1, d: 3, e: 4 }, ['a', 'b', 'c', 'd', 'e'])).toEqual({ c: 2 });
  });
  it('une pièce neuve va au bout, après le plus grand rang ; déplacée au bout, elle seule repart', () => {
    expect(envoyes({ b: 1, c: 2, e: 9 }, ['b', 'c', 'e', 'neuve'])).toEqual({ neuve: 10 });
    expect(envoyes(cinq, ['b', 'c', 'd', 'e', 'a'])).toEqual({ a: 5 });
    expect(R.auBout(3, [1, 2, 9, null])).toBe(10);
    expect(R.auBout(5, [0, 1])).toBe(5);
  });
  it('sans trou, une pièce glissée au milieu pousse les suivantes jusqu\'au premier trou, et l\'ordre reste celui de la page', () => {
    expect(envoyes({ a: 0, b: 1, c: 2, d: 7 }, ['a', 'x', 'b', 'c', 'd'])).toEqual({ x: 1, b: 2, c: 3 });
    // Deux postes ont ajouté au même rang : le serveur départage par la clé, rien ne repart.
    expect(envoyes({ a: 0, b: 1, c: 1, d: 2 }, ['a', 'b', 'c', 'd'])).toEqual({});
    for (const page of [['e', 'd', 'c', 'b', 'a'], ['c', 'a', 'x', 'e', 'b', 'd']]) {
      const r = [...R.poser(page, (c) => (cinq as Record<string, number>)[c])];
      expect(r.every((x, i) => i === 0 || x > (r[i - 1] ?? 0))).toBe(true);
    }
  });
  it('le même contenu se reconnaît dans l\'ordre de champs que la base rend', () => {
    expect(R.memeContenu('{"id":"f1","lines":[{"qty":1,"label":"Pain"}]}', { lines: [{ label: 'Pain', qty: 1 }], id: 'f1' })).toBe(true);
    expect(R.memeContenu('{"id":"f1","lines":[{"qty":1,"label":"Pain"}]}', { lines: [{ label: 'Pain', qty: 2 }], id: 'f1' })).toBe(false);
  });
});
