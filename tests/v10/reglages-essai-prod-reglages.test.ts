// Essai en production du 14/12/2026 (Yasmine, « Réglages ») — ce qui se lit dans le code : la recherche des réglages qui
// surlignait le milieu des mots, l'icône des Paramètres dessinée comme un soleil, et les phrases fausses ou d'informaticien.
import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const reglages = fs.readFileSync('web/public/v10/reglages.js', 'utf8');
const ctx: { window: { Reglages?: { surligner: (t: string, m: string[]) => string } } } = { window: {} };
vm.runInNewContext(reglages, ctx);
const R = ctx.window.Reglages ?? { surligner: () => '' };
const SOLEIL = 'M4.9 4.9 7 7M17 17l2.1 2.1';

describe('Essai en production du 14/12/2026 : les réglages, dans le code', () => {
  it('la recherche des réglages ne surligne un mot que là où un mot commence', () => {
    // « Recommandé » porte « de » au milieu : il ne se surligne pas ; « Délai de paiement » le porte en tête de mot.
    expect(R.surligner('Recommandé : un code par e-mail', ['de'])).not.toContain('<mark>');
    expect(R.surligner('Délai de paiement', ['de'])).toBe('<mark>Dé</mark>lai <mark>de</mark> paiement');
    expect(R.surligner('Mot de passe', ['mot', 'passe'])).toBe('<mark>Mot</mark> de <mark>passe</mark>');
    expect(R.surligner('Le compte du gérant', ['compte'])).toBe('Le <mark>compte</mark> du gérant');
  });

  it('les petits mots de liaison ne cherchent ni ne surlignent rien, sauf s\'ils sont seuls', () => {
    const i = reglages.indexOf('const motsDe = q => {');
    expect(i).toBeGreaterThan(-1);
    const motsDe = vm.runInNewContext(`const sansAccents = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
      const MOTS_LIEN = ${reglages.slice(reglages.indexOf('new Set([', reglages.indexOf('const MOTS_LIEN')), reglages.indexOf(']);', reglages.indexOf('const MOTS_LIEN')) + 2)};
      (${reglages.slice(i + 'const motsDe = '.length, reglages.indexOf('\n  };', i) + 4)})`) as (q: string) => string[];
    expect(motsDe('mot de passe')).toEqual(['mot', 'passe']);
    expect(motsDe('changer mon e-mail')).toEqual(['changer', 'e-mail']);
    expect(motsDe('de')).toEqual(['de']);
  });

  it('l\'icône des Paramètres est une roue dentée, jamais le soleil d\'un thème', () => {
    expect(fs.readFileSync('web/public/v10/index.html', 'utf8')).not.toContain(SOLEIL);
    expect(lireEcran('plateforme/barre.js')).not.toContain(SOLEIL);
    expect(lireEcran('v10/app.js')).not.toContain(SOLEIL);
    // Le Cabinet aussi (1.390.262) : sa barre et ses Réglages dessinaient le même soleil.
    expect(fs.readFileSync('web/public/v10/cabinet/index.html', 'utf8')).not.toContain(SOLEIL);
    expect(lireEcran('v10/cabinet/app.js')).not.toContain(SOLEIL);
  });

  it('les aides et les phrases disent ce qui est à l\'écran, en mots de commerçant', () => {
    const guide = lireEcran('v10/guide.js');
    // L'écran dit « Couleur du texte » : l'aide et l'alerte aussi.
    expect(guide).not.toMatch(/couleur principale/i);
    expect(lireEcran('v10/core.js')).not.toContain('Ta couleur principale');
    expect(lireEcran('v10/core.js')).toContain('Ta couleur du texte est très claire');
    expect(guide).toContain('La couleur du texte est celle de TOUT le texte de tes documents');
    // « Ce serveur », « du JSON », « hors de la machine » : des mots d'informaticien.
    const compte = fs.readFileSync('web/public/plateforme/compte.js', 'utf8');
    expect(compte).not.toMatch(/Ce serveur n\\'envoie/);
    expect(lireEcran('plateforme/pont.js')).not.toMatch(/du JSON, une ligne/);
    expect(fs.readFileSync('modules/socle/sauvegardes/etat.js', 'utf8')).not.toMatch(/Copie hors de la machine/);
    // La facture électronique « À venir » n'a pas de case : depuis la maquette des Réglages (14/12/2026), sa page entière
    // reste cachée tant qu'elle est à venir, et sa bulle avec elle.
    expect(lireEcran('v10/app.js')).toContain("if (id === 'efacture') return !aVenir('efacture');");
  });
});
