// 1.390.389 — Le quatrième essai (un plombier, un iPhone de 390 × 664 points) : la bulle d'un guide couvrait la case à
// remplir, « Ligne libre », le prix TTC dont elle parlait. Au doigt, une seule règle la place : elle se colle au bord d'une
// bande que rien de gardé n'occupe, raccourcit s'il le faut, et s'efface plutôt que de couvrir. Les fonctions sont pures ;
// chaque guide joué au doigt est dans `tests/web/guides-au-doigt-1390-389.test.ts`.
import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Garde = { t: number; b: number; n: number };
type Ecran = { t: number; b: number; haut: number; bas: number };
type Api = {
  placerAuDoigt: (bh: number, ecran: Ecran, gardes: Garde[], pref: string) => { y: number; h: number } | null;
  viserAuDoigt: (r: { t: number; b: number }, bh: number, ecran: Ecran, pref: string, reserve?: number) => number | null;
  auMotDuDoigt: (t: string, tel: boolean) => string;
};
const ctx: { console: Console; Visite?: Api } = { console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('web/public/v10/visite.js', 'utf8'), ctx);
const V = ctx.Visite as Api;
const lu = <X>(x: X): X => JSON.parse(JSON.stringify(x)) as X; // les objets viennent d'un autre contexte

// L'iPhone tenu debout : 664 points, une barre en haut (64) et les onglets en bas (dès 580). Le clavier en prend 300.
const DEBOUT: Ecran = { t: 0, b: 664, haut: 64, bas: 580 };
const CLAVIER: Ecran = { t: 0, b: 364, haut: 64, bas: 364 };
const couvre = (p: { y: number; h: number }, g: Garde) => p.y < g.b && p.y + p.h > g.t;

describe('1.390.389 — la bulle d\'un guide, au doigt', () => {
  it('elle ne couvre jamais ce qu\'elle demande de toucher, où que ce soit, et reste dans l\'écran', () => {
    let poses = 0;
    for (const ecran of [DEBOUT, CLAVIER]) for (const pref of ['haut', 'bas']) for (const bh of [150, 220, 300]) {
      for (let t = 0; t + 44 <= ecran.b; t += 20) {
        const cible = { t, b: t + 44, n: 0 }, p = V.placerAuDoigt(bh, ecran, [cible], pref);
        if (!p) continue;
        poses++;
        expect(couvre(p, cible)).toBe(false);
        expect([p.y >= 0, p.y + p.h <= ecran.b]).toEqual([true, true]);
      }
    }
    expect(poses).toBe(294); // chaque fois : un bouton seul laisse toujours une place
  });

  it('elle garde libres la case où l\'on écrit et le bouton qu\'elle nomme, tant qu\'il reste une place', () => {
    const cible = { t: 80, b: 124, n: 0 }, nomme = { t: 536, b: 576, n: 1 };
    expect(lu(V.placerAuDoigt(200, DEBOUT, [cible], 'bas'))).toEqual({ y: 372, h: 200 });
    // Le bouton nommé est au bas de l'écran : elle remonte juste au-dessus de lui.
    expect(lu(V.placerAuDoigt(200, DEBOUT, [cible, nomme], 'bas'))).toEqual({ y: 328, h: 200 });
  });

  it('sans place entière, elle raccourcit (son texte défile) ; sans place du tout, elle s\'efface', () => {
    const cible = { t: 200, b: 260, n: 0 };
    expect(lu(V.placerAuDoigt(400, DEBOUT, [cible], 'bas'))).toEqual({ y: 268, h: 388 });
    expect(V.placerAuDoigt(200, CLAVIER, [{ t: 100, b: 300, n: 0 }], 'bas')).toBeNull();
    // Un bouton nommé cède la place quand il n'en reste pas assez, jamais ce qu'on demande de toucher.
    const p = V.placerAuDoigt(200, CLAVIER, [{ t: 72, b: 116, n: 0 }, { t: 240, b: 284, n: 1 }], 'bas');
    expect(lu(p)).toEqual({ y: 156, h: 200 });
  });

  it('la page défile une fois, et seulement s\'il le faut : la cible et la bulle se voient ensemble', () => {
    expect(V.viserAuDoigt({ t: 100, b: 144 }, 200, DEBOUT, 'bas')).toBeNull();
    const vise = V.viserAuDoigt({ t: 1200, b: 1244 }, 200, DEBOUT, 'bas') as number;
    expect(vise).toBeGreaterThanOrEqual(72);
    expect(vise + 44 + 200).toBeLessThan(580);
    // Quand on écrit, la bulle est au-dessus : la case vient juste dessous, au-dessus du clavier.
    const ecrit = V.viserAuDoigt({ t: 1200, b: 1244 }, 150, CLAVIER, 'haut') as number;
    expect([ecrit >= 72 + 150, ecrit + 44 <= 364]).toEqual([true, true]);
    // La liste qui s'ouvre sous la case a sa place réservée.
    expect(V.viserAuDoigt({ t: 380, b: 424 }, 150, DEBOUT, 'haut')).toBeNull();
    expect(V.viserAuDoigt({ t: 380, b: 424 }, 150, DEBOUT, 'haut', 180)).not.toBeNull();
  });

  it('au téléphone on touche ; à l\'ordinateur on clique', () => {
    expect(V.auMotDuDoigt('Clique sur <b>« Enregistrer »</b>.', true)).toBe('Touche <b>« Enregistrer »</b>.');
    expect(V.auMotDuDoigt('Rien n\'est gardé tant que tu n\'as pas cliqué sur « Valider ».', true)).toBe('Rien n\'est gardé tant que tu n\'as pas touché « Valider ».');
    expect(V.auMotDuDoigt('Clique sur <b>« Enregistrer »</b>.', false)).toBe('Clique sur <b>« Enregistrer »</b>.');
  });
});
