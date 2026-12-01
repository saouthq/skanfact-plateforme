// (1.390.197) Les restes des contre-vérifications des issues 11 et 16 : le signe d'un montant du relevé détaché du chiffre
// (CABSAISIE-24), le libellé d'une ligne de guide à 79 px et la « Période » d'un dossier sans livre (CABSAISIE-28), et
// « Mon comptable » qui parlait au gérant du « code de ton cabinet », sans fil d'Ariane quand la messagerie ne se lit pas
// (GEST-21).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.197) les finitions du relevé, des guides et de « Mon comptable »', () => {
  it('le signe d\'un montant du relevé colle au chiffre, comme partout ailleurs', () => {
    const c = sansCommentaires(lire('modules/socle/ecrans/cabinet/app-2.js'));
    const ligne = c.slice(c.indexOf('const montantSigne = m =>'), c.indexOf('const montantSigne = m =>') + 300);
    expect(ligne).toContain("Number(m) >= 0 ? '+' : '\u2212'}");
    expect(ligne).not.toMatch(/'[+\u2212][\s\u00a0\u202f]'/);
  });
  it('le libellé d\'une ligne de guide prend la place, et un dossier sans livre ne montre pas de période', () => {
    const c = lire('modules/socle/ecrans/cabinet/app-2.js');
    expect(c).toContain('<td class="g-lib"><input data-k="libelle"');
    const css = sansCommentaires(lireEcran('v10/cabinet/cabinet.css'));
    expect(css).toMatch(/\.sa-table td\.g-lib \{ min-width: 200px;/);
    expect(css).toMatch(/\.c-barre\.c-sans-livre > \.f-lab, \.c-barre\.c-sans-livre > select/);
    const app = sansCommentaires(lire('modules/socle/ecrans/cabinet/app-1.js'));
    // Retirée à chaque dessin, posée seulement sans livre : un dossier qui en ouvre un retrouve sa période.
    expect(app).toMatch(/if \(bandePeriode\) bandePeriode\.classList\.remove\('c-sans-livre'\);/);
    const branche = app.slice(app.indexOf("if (s.data.aucunPaquet && s.livreEtat === 'absent') {"));
    expect(branche.slice(0, 300)).toContain("b.classList.add('c-sans-livre')");
  });
  it('« Mon comptable » parle du code du cabinet de son comptable, et garde son fil quand la messagerie ne se lit pas', () => {
    const pont = lireEcran('plateforme/pont.js');
    expect(pont).not.toContain('le code de ton cabinet : rien');
    expect(pont.match(/le code du cabinet de ton comptable : rien/g)?.length).toBe(2);
    const msg = lireEcran('plateforme/messagerie.js');
    // Chaque en-tête de la page « Mon comptable » porte le fil, y compris les deux états où la messagerie n'a pas pu se lire.
    const tetes = msg.match(/<header class="msg-tete">[\s\S]{0,200}?<\/header>|<header class="msg-tete">\n[\s\S]{0,400}?<h1 title=/g) ?? [];
    expect(tetes.length).toBeGreaterThanOrEqual(3);
    for (const t of tetes) expect(t, t.slice(0, 120)).toContain('CHEMIN_COMPTABLE');
    expect(pont).toMatch(/<header class="msg-tete"><span class="msg-tete-txt"><span class="chemin msg-chemin"[^>]*><a href="#\/dashboard">Accueil<\/a>/);
  });
});
