// (1.390.217) En ligne, le Cabinet ne reçoit plus de paquets : le pont lui rend les mois d'un client sous leur ancienne forme,
// avec des champs qui valent toujours la même chose (aucun fichier, aucune pièce manquante, aucune empreinte, aucun verdict
// d'intégrité), et des livres sans paquets (`paquets: []`). Tout ce qui lisait ces champs, ou la comptabilité « lue dans les
// paquets reçus », ne pouvait plus rien montrer : c'est retiré.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const cab = () => sansCommentaires(lire('web/public/v10/cabinet/cabcore.js'));
const ecran = () => sansCommentaires(lire('modules/socle/ecrans/cabinet/app-1.js'));

describe('(1.390.217) le Cabinet ne lit plus les paquets', () => {
  it('le pont ne fabrique plus les champs morts d\'un paquet', () => {
    // Le pont du Cabinet assemblé : ses deux morceaux (web/public/plateforme/pont-cabinet.js et modules/socle/pont/cabinet.js).
    const pont = sansCommentaires(lireEcran('plateforme/pont-cabinet.js'));
    expect(pont).not.toMatch(/\b(integrity|sealed|appVersion|digest|bytes): /);
    expect(pont).not.toMatch(/aucunPaquet|paquets: \[\]/);
  });
  it('le Cabinet ne vérifie plus l\'intégrité d\'un paquet', () => {
    expect(cab()).not.toMatch(/sansSignatureIntruse|HORS_MANIFESTE|\.integrity\b|\.missing\b|\.sealed\b/);
  });
  it('le portefeuille ne compte plus de « points signalés » ni de pièces manquantes de paquet', () => {
    expect(cab()).not.toMatch(/\bissues\b/);
    expect(cab()).not.toMatch(/page de garde de/);
    expect(ecran()).not.toMatch(/Points signalés/);
  });
  it('la comptabilité d\'un dossier ne se lit plus dans les paquets reçus', () => {
    const e = ecran();
    expect(e).not.toMatch(/data\.paquets|aucunPaquet|Lu dans les paquets reçus|lues dans les paquets reçus|version d'avant la 8\.8\.0/);
    expect(e).not.toMatch(/\bsource: '(livre|paquets)'|(periode|P|p)\.source [!=]== 'livre'/);
    expect(e).not.toMatch(/'version-inconnue'|livreEtat === 'illisible'/);
  });
});
