// (1.390.212) Le rouge de la vérification du 07/12/2026 : des preuves que leurs tests ne pouvaient plus voir (le mois en
// cours ne les mettait pas en scène), du code mort autour de l'invitation de visite au téléphone, et deux redessins
// rapprochés des Réglages du Cabinet qui perdaient la place du lecteur.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');

describe('(1.390.212) le rouge du 07/12', () => {
  it('deux redessins rapprochés des Réglages gardent la place du lecteur jusqu\'au dernier', () => {
    const c = lire('modules/socle/ecrans/cabinet/app-2.js');
    expect(c).toContain('let reglagesLieu = null, reglagesDessin = 0;');
    expect(c).toContain("? (reglagesLieu || { haut: defileur.scrollTop, page: window.scrollY }) : null;");
    expect(c).toContain('const dessin = ++reglagesDessin;');
    expect(c).toContain('if (lieu && dessin === reglagesDessin) { defileur.scrollTop = lieu.haut; window.scrollTo(0, lieu.page); reglagesLieu = null; }');
  });

  it('l\'invitation de visite ne se pose pas au téléphone, et son code « téléphone » est parti', () => {
    const cab = lire('modules/socle/ecrans/cabinet/app-2.js');
    const ent = lire('modules/socle/ecrans/entreprise/app-2.js');
    for (const c of [cab, ent]) expect(c).toContain("if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) return;");
    expect(cab).not.toContain('const couvre = window.innerWidth <= 760');
    expect(cab).not.toContain("window.addEventListener('scroll', defile");
    expect(lire('web/public/plateforme/barre-cabinet.css')).not.toMatch(/\.guide-appel \.ga-txt, \.guide-appel \.ga-note \{ display: none; \}/);
    expect(lire('web/public/plateforme/barre.css')).not.toMatch(/\.guide-appel\.ga-coin \{ bottom: calc\(96px/);
  });

  it('un seul chemin refuse un retour plus grand que la commande : l\'avoir, à son émission', () => {
    expect(lire('serveur/v10/boutique.ts')).not.toContain('retour_trop');
    expect(lire('serveur/v10/textes.ts')).not.toContain('boutique.retour_trop');
  });

  it('le paquet d\'exemple du Cabinet ne porte plus le champ « livre » que personne ne lit', () => {
    const c = lireEcran('plateforme/pont-cabinet.js');
    expect(c).toContain("receivedAt: Date.parse(m.dernier) || null, figures: { ca: Number(m.ca), devise: 'DT' },");
    expect(c).not.toMatch(/\blivre: true,/);
  });

  it('la première quinzaine du comptoir de l\'exemple s\'arrête à aujourd\'hui', () => {
    const c = lire('web/public/plateforme/exemple-cabinet.js');
    expect(c).toContain('const j = j0 === 15 ? Math.min(15, fin) : j0;');
  });
});
