// (1.390.59) La visite au téléphone, jouée comme un premier visiteur :
//   - « Les relances », reprise au téléphone : la cible était encore sous le bas de l'écran (la page n'avait pas fini de
//     se dessiner), et la bulle se posait « dessus », à moitié hors de l'écran — « Suivant » ne se touchait plus ;
//   - « Tout trouver » (la recherche du menu, replié au téléphone) paraissait une seconde au milieu de l'écran, sans
//     rien éclairer, avant d'être sautée : un doigt sur « Suivant » à ce moment-là la faisait lire.
//   - le titre d'un mois dans une liste en cartes s'affichait dans un cadre, avec les titres de trois cases vides.
import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Pos = { x: number; y: number; cote: string };
type Api = { placerBulle: (c: object, b: object, e: object, o: object) => Pos; attendSaZone: (e: object, p: boolean, v: boolean) => boolean };
const ctx: { console: Console; Visite?: Api } = { console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('web/public/v10/visite.js', 'utf8'), ctx);
const V = ctx.Visite as Api;
const code = fs.readFileSync('web/public/v10/visite.js', 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const ecran = { w: 390, h: 664 };
const bulle = { w: 366, h: 374 };
const dans = (p: Pos) => p.y >= 12 && p.y + bulle.h <= ecran.h - 12 && p.x >= 12 && p.x + bulle.w <= ecran.w - 12;

describe('la visite au téléphone (1.390.59)', () => {
  it('une bulle ne se pose jamais hors de l\'écran, même quand sa cible y est encore', () => {
    for (const pref of ['dessus', 'dessous', 'droite', 'gauche']) {
      // La cible sous le bas de l'écran (Les relances, 925 px pour 664).
      expect(dans(V.placerBulle({ l: 20, t: 925, r: 370, b: 1045 }, bulle, ecran, { pref })), pref).toBe(true);
      // Au-dessus du haut de l'écran.
      expect(dans(V.placerBulle({ l: 20, t: -400, r: 370, b: -250 }, bulle, ecran, { pref })), pref).toBe(true);
    }
    // Une cible à l'écran garde le côté qui tient (on ne casse pas le cas ordinaire).
    expect(V.placerBulle({ l: 20, t: 100, r: 370, b: 200 }, bulle, ecran, { pref: 'dessous' }).cote).toBe('dessous');
  });

  it('une cible repoussée sous l\'écran pendant que la page se dessine est ramenée, une fois', () => {
    // (1.390.70) La règle, pas la forme : depuis la 1.390.68 la reprise est un COMPTE (une grande zone redescendue se
    // reprend aussi), borné — jamais une boucle. Une cible entièrement sortie de l'écran se ramène, et l'entrée dans
    // une étape remet le compte à zéro.
    const garde = /if \(cur\.defile && cur\.redefile < (\d) && !cur\.mini && Date\.now\(\) - cur\.t0 < 3000\) \{/.exec(code);
    expect(garde).not.toBeNull();
    expect(Number(garde?.[1])).toBeLessThanOrEqual(2);
    const suite = code.slice(code.indexOf(garde?.[0] ?? '\u0000'), code.indexOf(garde?.[0] ?? '\u0000') + 1400);
    expect(suite).toMatch(/if \(rr\.bottom < 0 \|\| rr\.top > H\b[^{]*\) \{ cur\.defile = false; cur\.redefile\+\+; \}/);
    expect(code).toMatch(/cur\.defile = false; cur\.redefile = 0;/);
  });

  it('une étape facultative dont la zone manque ne se montre pas', () => {
    expect(V.attendSaZone({ facultatif: true, cible: '#nav-search' }, false, false)).toBe(true);
    expect(V.attendSaZone({ facultatif: true, cible: '#nav-search' }, true, false)).toBe(false);
    // Une zone déjà vue puis vidée (une recherche) : l'étape reste lisible.
    expect(V.attendSaZone({ facultatif: true, cible: '#nav-search' }, false, true)).toBe(false);
    // Une étape ordinaire n'attend pas : elle dit qu'on s'est perdus de vue.
    expect(V.attendSaZone({ cible: '#x' }, false, false)).toBe(false);
    expect(code).toMatch(/els\.bulle\.classList\.toggle\('vb-attend', attendSaZone\(e, !!el, cur\.vu\)\)/);
    expect(code).toMatch(/\(attendSaZone\(e, !!cibleDe\(e\), cur\.vu\) \? ' vb-attend' : ''\)/);
    expect(fs.readFileSync('web/public/v10/style.css', 'utf8')).toMatch(/\.visite-bulle\.vb-attend \{ visibility: hidden; \}/);
  });

  it('le titre d\'un mois, dans une liste en cartes, est un intertitre', () => {
    const tel = fs.readFileSync('web/public/plateforme/telephone.css', 'utf8');
    expect(tel).toMatch(/table\.list\[data-cartes\] > tbody > tr\.mois \{ display: block;[^}]*border: 0;[^}]*box-shadow: none; \}/);
    expect(tel).toMatch(/table\.list\[data-cartes\] > tbody > tr\.mois > td\[data-tel="vide"\] \{ display: none; \}/);
  });
});

describe('la carte d\'un brouillon au téléphone (1.390.59)', () => {
  it('teinte la carte entière et ne titre pas le bouton « ••• »', () => {
    const tel = fs.readFileSync('web/public/plateforme/telephone.css', 'utf8');
    expect(tel).toMatch(/\.lf table\.list\.lf-table\[data-cartes\] > tbody > tr\.brl > td \{ background: none; \}/);
    expect(tel).toMatch(/table\.list\[data-cartes\] > \* > tr > td\.row-actions\[data-label\]::before \{ content: none; \}/);
    expect(tel).toMatch(/table\.list\[data-cartes\] > \* > tr > td\.row-actions \{ box-shadow: none; background: none; \}/);
  });
});

describe('les filtres d\'une liste au téléphone (1.390.59)', () => {
  it('les onglets du bureau ne doublent pas les pastilles ni le volet « Filtres »', () => {
    const tel = fs.readFileSync('web/public/plateforme/telephone.css', 'utf8');
    expect(tel).toMatch(/#view \.lf:is\(\.lc, :has\(#lf-feuille\)\) #lf-filtres \.segment \{ display: none; \}/);
  });
});

describe('l\'éditeur d\'une pièce au téléphone (1.390.59)', () => {
  it('« Nouveau client » sans rien tapé ne cite pas « … »', () => {
    const app = fs.readFileSync('modules/socle/ecrans/entreprise/app-1.js', 'utf8');
    expect(app).not.toMatch(/Nouveau client « \$\{h\(brut \|\| '…'\)\} »/);
    expect(app).toMatch(/\$\{brut \? `Nouveau client « \$\{h\(brut\)\} »` : 'Nouveau client'\}/);
  });
});

describe('l\'entrée d\'un premier visiteur (1.390.59)', () => {
  it('la page de connexion ne dit pas « bon retour » à qui vient pour la première fois', () => {
    const t = fs.readFileSync('web/src/textes.ts', 'utf8');
    expect(t).toMatch(/'ecran\.connexion\.titre': 'bienvenue sur SkanFact',/);
    expect(t).not.toMatch(/'ecran\.connexion\.titre': 'bon retour'/);
  });
  it('au téléphone, « ton compte est créé » se pose sous « Se déconnecter », pas dessus', () => {
    const css = fs.readFileSync('web/src/entree.css', 'utf8');
    expect(css).toMatch(/@media \(max-width: 760px\) \{ #toast \{ top: calc\(env\(safe-area-inset-top, 0px\) \+ 122px\); \} \}/);
  });
});
