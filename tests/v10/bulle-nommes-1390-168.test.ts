// 1.390.168 — La revue indépendante (ENTSOCLE-9) : dans la visite « Transformer un devis en facture », la bulle disait « Tu
// peux aussi facturer un acompte d'abord (le menu à côté) » et se posait justement sur « Facture d'acompte… » et
// « Transformer ▾ ». La bulle évite maintenant les boutons qu'elle nomme quand un autre côté tient, et l'étape nomme le
// bouton (il s'éclaire, et se lit).
import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Pos = { x: number; y: number; cote: string };
type Api = { placerBulle: (c: object, b: object, e: object, o: object) => Pos };
const ctx: { console: Console; Visite?: Api } = { console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('web/public/v10/visite.js', 'utf8'), ctx);
const V = ctx.Visite as Api;
const ecran = { w: 1280, h: 800 };
const bulle = { w: 388, h: 200 };
const chevauche = (p: Pos, z: { l: number; t: number; r: number; b: number }) => p.x < z.r && p.x + bulle.w > z.l && p.y < z.b && p.y + bulle.h > z.t;

describe('1.390.168 — la bulle ne couvre pas le bouton qu\'elle nomme', () => {
  // « Facturer ce devis » en haut à droite ; « Facture d'acompte… » juste dessous (l'en-tête passé sur deux rangées).
  const cible = { l: 1100, t: 90, r: 1260, b: 126 };
  const acompte = { l: 1100, t: 150, r: 1260, b: 186 };

  it('sans bouton nommé, le côté demandé', () => {
    expect(V.placerBulle(cible, bulle, ecran, { pref: 'dessous' }).cote).toBe('dessous');
  });

  it('un bouton nommé sous la cible : la bulle prend un autre côté, qui ne le couvre pas', () => {
    const p = V.placerBulle(cible, bulle, ecran, { pref: 'dessous', evites: [acompte] });
    expect(p.cote).not.toBe('dessous');
    expect(chevauche(p, acompte)).toBe(false);
  });

  it('aucun côté libre : la règle d\'avant, plutôt qu\'une bulle hors de l\'écran', () => {
    const partout = { l: 0, t: 0, r: 1280, b: 800 };
    expect(V.placerBulle(cible, bulle, ecran, { pref: 'dessous', evites: [partout] }).cote).toBe('dessous');
  });

  it('la visite passe les boutons nommés au placement, et l\'étape nomme « Facture d\'acompte… »', () => {
    const moteur = fs.readFileSync('web/public/v10/visite.js', 'utf8');
    expect(moteur).toMatch(/\{ pref: e\.cote, reserveDessous: faire && champ, evites \}\);/);
    const visites = fs.readFileSync('modules/socle/visites/visites.js', 'utf8');
    expect(visites).toContain('Tu peux aussi facturer un acompte d\\\'abord : « Facture d\\\'acompte… », juste à côté.');
  });
});
