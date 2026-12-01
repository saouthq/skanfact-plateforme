// 1.390.169 — La revue indépendante (IFACE-11) : dans la découverte, chapitre « Vendre », le compte passait de « 8 / 11 »
// à « 10 / 11 » quand une étape facultative était sautée. Le compte d'un chapitre se fait maintenant, comme celui d'une
// visite sans chapitres, sur les étapes MONTRÉES.
import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Compte = { dansChap: number; tailleChap: number };
type Api = { compteDuChapitre: (e: object[], c: object, i: number, m: Set<number> | null) => Compte };
const ctx: { console: Console; Visite?: Api } = { console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('web/public/v10/visite.js', 'utf8'), ctx);
const V = ctx.Visite as Api;

// Un chapitre de cinq étapes (rangs 10 à 14) dont la troisième ne s'applique pas : elle sera sautée.
const etapes = Array.from({ length: 20 }, (_, j) => (j === 12 ? { titre: 'facultative', si: () => false } : { titre: 'e' + j }));
const chap = { titre: 'Vendre', debut: 10, fin: 14 };

describe('1.390.169 — le compte d\'un chapitre ne saute plus une étape', () => {
  it('avant l\'étape sautée : « 2 / 4 », pas « 2 / 5 »', () => {
    expect(V.compteDuChapitre(etapes, chap, 11, new Set([10, 11]))).toEqual({ dansChap: 2, tailleChap: 4 });
  });

  it('après l\'étape sautée : « 3 / 4 », pas « 4 / 5 »', () => {
    expect(V.compteDuChapitre(etapes, chap, 13, new Set([10, 11, 13]))).toEqual({ dansChap: 3, tailleChap: 4 });
  });

  it('une étape déjà montrée compte, même si sa condition ne vaut plus', () => {
    expect(V.compteDuChapitre(etapes, chap, 13, new Set([10, 11, 12, 13]))).toEqual({ dansChap: 4, tailleChap: 5 });
  });

  it('l\'en-tête de la bulle passe par ce compte', () => {
    const src = fs.readFileSync('web/public/v10/visite.js', 'utf8');
    const t = src.slice(src.indexOf('function enTete('), src.indexOf('function enTete(') + 2500);
    expect(t).toMatch(/compteDuChapitre\(p\.etapes, c, cur\.i, cur\.montrees\)/);
  });
});
