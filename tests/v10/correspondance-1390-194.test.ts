// (1.390.194) La correspondance des comptes traduisait les comptes d'un paquet importé vers ceux du cabinet. En ligne, le
// client et son cabinet tiennent les mêmes livres (docs/cabinet.md, C4) : plus rien ne l'écrivait ni ne la lisait. Sa
// fonction de contrôle, que personne n'appelait, et les deux champs que le chargement gardait sont retirés.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.194) plus de correspondance des comptes', () => {
  it('le moteur ne contrôle plus une table que personne n\'écrit', () => {
    const moteur = ['modules/socle/moteur/compta-1.js', 'modules/socle/moteur/compta-2.js'].map(lire).map(sansCommentaires).join('\n');
    expect(moteur).not.toMatch(/correspondanceValide|compteCorrespondant/);
  });
  it('le chargement du Cabinet ne garde plus les champs de la correspondance', () => {
    expect(sansCommentaires(lire('web/public/v10/cabinet/cabcore.js'))).not.toMatch(/\bcorrespondance\b/);
  });
});
