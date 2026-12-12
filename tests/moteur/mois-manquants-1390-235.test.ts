// Les mois manquants d'un dossier, dits en une ligne (1.390.235, essai B du 11/07/2028). « 12 mois sans écriture : Dar Jerba,
// de février 2027 à février 2028 » : « de… à » affirmait la suite, et cachait janvier 2028, saisi. Les mois se disent par
// plages qui se suivent ; au-delà de trois plages, « entre » ; le mail de relance dit la même chose.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

function cabcore() {
  const bac: Record<string, unknown> = {};
  bac.self = bac;
  vm.createContext(bac);
  vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
  return bac.CabCore as { missingLabel: (m: string[]) => string; relanceMail: (c: unknown, r: unknown, j?: string) => { sujet?: string; subject?: string } & Record<string, unknown> };
}
const K = cabcore();
const mois = (de: string, n: number) => Array.from({ length: n }, (_, i) => { const t = Number(de.slice(0, 4)) * 12 + Number(de.slice(5, 7)) - 1 + i; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; });

describe('les mois manquants d\'un dossier', () => {
  it('un trou dans la suite se dit : janvier 2028, saisi, n\'est pas dans « de février 2027 à février 2028 »', () => {
    const manquent = [...mois('2027-02', 11), '2028-02'];
    expect(K.missingLabel(manquent)).toBe('12 mois, de février à décembre 2027 et février 2028');
    const mail = JSON.stringify(K.relanceMail({ name: 'Cabinet' }, { missingMonths: manquent, name: 'Dar Jerba' }, '2028-07-11'));
    expect(mail).toContain('Il me manque 12 mois de pièces (de février à décembre 2027 et février 2028)');
  });
  it('une suite sans trou garde « de… à », d\'une année sur l\'autre', () => {
    expect(K.missingLabel(mois('2027-11', 5))).toBe('5 mois, de novembre 2027 à mars 2028');
    expect(K.missingLabel(mois('2027-04', 4))).toBe('4 mois, d\'avril à juillet 2027');
  });
  it('au-delà de trois plages, « entre », qui n\'affirme aucune suite', () => {
    expect(K.missingLabel(['2027-01', '2027-03', '2027-05', '2027-07'])).toBe('4 mois, entre janvier 2027 et juillet 2027');
  });
});
