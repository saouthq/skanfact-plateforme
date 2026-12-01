// 1.390.140 — La revue indépendante du 30/11/2026 (CP-24) : « Tenir la fiche d'un client » se perdait dès l'étape 1 sur
// un dossier qui arrive (« Par où commencer »), et la visite en pause se comptait « Étape 7 sur 9 » dans « Me guider »
// quand sa bulle disait « Étape 6 sur 7 ».
import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Rep = { i: number; sur: number; num: number; texte: string };
const moteur = fs.readFileSync('web/public/v10/visite.js', 'utf8');
const bac: { Visite?: { pointDeReprise: (v: object, r: object) => Rep } } = {};
vm.createContext(bac);
vm.runInContext(moteur, bac);
const Visite = bac.Visite as { pointDeReprise: (v: object, r: object) => Rep };
const visites = fs.readFileSync('modules/socle/visites/cabvisites.js', 'utf8');

describe('1.390.140 — la fiche d\'un client qui arrive, et le compte d\'une visite en pause', () => {
  it('« Ce qui attend » éclaire aussi « Par où commencer », dont le titre porte #fd-db', () => {
    const i = visites.indexOf("titre: 'Ce qui attend'");
    const ligne = visites.slice(visites.lastIndexOf('{ page:', i), i);
    for (const id of ['#fd-at', '#fd-bv', '#fd-db', '#fd-ok']) expect(ligne).toContain(`'${id}'`);
    expect(lireEcran('v10/cabinet/app.js')).toMatch(/<h2 id="fd-db">Par où commencer avec/);
  });

  // Neuf étapes, dont deux qui ne se montrent pas : la bulle disait « Étape 6 sur 7 ».
  const neuf = { id: 'production', etapes: Array.from({ length: 9 }, (_, k) => ({ titre: `É${k}`, page: '#/x' })) };

  it('« Me guider » redit le compte de la bulle quand l\'hôte l\'a retenu', () => {
    const r = Visite.pointDeReprise(neuf, { i: 6, titre: 'É6', n: 9, attente: false, vu: 5, nVu: 7 });
    expect(r.i).toBe(6);
    expect(r.sur).toBe(7);
    expect(r.num).toBe(6);
    expect(r.texte).toBe('Étape 6 sur 7');
  });

  it('sans compte retenu (une pause d\'avant), il garde celui de la définition', () => {
    const r = Visite.pointDeReprise(neuf, { i: 6, titre: 'É6', n: 9, attente: false });
    expect(r.texte).toBe('Étape 7 sur 9');
    expect(r.num).toBe(7);
  });

  it('la bulle et « Me guider » comptent par la MÊME fonction, et l\'hôte retient ce compte', () => {
    expect(moteur).toMatch(/const vus = avecChapitres \? null : vusDe\(p, cur\.i, cur\.montrees\);/);
    expect(moteur).toMatch(/const v = vusDe\(c\.p, c\.i, c\.montrees\);\s*return Object\.assign\(base, \{ vu: v\.iVu, nVu: v\.nVu \}\);/);
    for (const f of ['cabinet', 'entreprise']) {
      const app = fs.readFileSync(`modules/socle/ecrans/${f}/app-2.js`, 'utf8');
      expect(app, f).toMatch(/En pause · \$\{rep\.sur \? `\$\{rep\.num\}\/\$\{rep\.sur\}` : `étape \$\{rep\.num\}`\}/);
      expect(app, f).not.toMatch(/repriseI \+ 1\}\/\$\{rep\.sur\}/);
    }
  });
});
