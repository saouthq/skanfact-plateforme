// (1.390.200) Les restes des contre-vérifications des issues 12 et 16 : la barre du Cabinet qui gardait l'ancien dossier
// après Ctrl K vers les pièces d'un autre (K-N2), un livre neuf qui n'offrait pas d'importer ses écritures (K-N4), le refus
// de « Régulariser… » qui poussait « Porter sur octobre » sous le curseur (GEST-23), et les phrases des volets du menu
// encore coupées à deux lignes dans 340 px (GEST-24).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.200) les restes du Cabinet et de l\'entreprise', () => {
  it('la barre du Cabinet suit le dossier des pièces et des messages, pas seulement celui de sa fiche', () => {
    const c = sansCommentaires(lire('modules/socle/ecrans/cabinet/app-1.js'));
    expect(c).toContain("if (['dossier', 'pieces', 'messages'].includes(route) && arg && (S.dossiers || []).some(d => d.id === decodeURIComponent(arg))) prefs.set('dossierOuvert', decodeURIComponent(arg));");
  });
  it('un livre neuf et vide propose d\'importer un tableur ou un FEC, à côté de la première saisie', () => {
    const c = lire('modules/socle/ecrans/cabinet/app-1.js');
    expect(c).toContain('id="lv-vers-saisie">Saisir une première pièce</button><button class="btn btn-sm" id="lv-reimport">Importer un tableur ou un FEC…</button>');
    // Le même identifiant que la barre du livre-journal : le branchement de la vue le prend en charge.
    expect(lire('modules/socle/ecrans/cabinet/app-2.js')).toContain("const ri = $('#lv-reimport', el); if (ri) ri.onclick = () => importerTableur(root, dossier);");
  });
  it('le refus de « Régulariser… » a sa place réservée au-dessus des boutons', () => {
    const p = lire('modules/personnel/ecrans/entreprise/paie.js');
    expect(p).toContain('<div class="small refus-stable"><p class="small warn-text" id="rg-refus" role="status" aria-live="polite" hidden></p></div>');
    const css = sansCommentaires(lireEcran('v10/style.css'));
    expect(css).toMatch(/\.refus-stable \{ min-height: 2lh;/);
  });
  it('un volet du menu fait 400 px, et sa phrase tient sur trois lignes', () => {
    const css = sansCommentaires(lire('web/public/plateforme/barre.css'));
    expect(css).toMatch(/\.sb-panneau \{ position: fixed; top: 10px; left: 288px; width: 400px;/);
    expect(css).toMatch(/\.sb-panneau \.pl-t span\.d \{[^}]*-webkit-line-clamp: 3;/);
  });
});
