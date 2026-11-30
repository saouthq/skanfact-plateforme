// 1.390.78 — La fiche d'un dossier n'a plus d'onglet « Paquets ». En ligne, ses « paquets » n'étaient que les mois des
// livres (aucun fichier, aucune empreinte) : l'onglet était caché par une règle de style, ses alertes d'empreinte et ses
// « points signalés » ne pouvaient jamais s'afficher. Il est retiré, pas caché.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

describe('1.390.78 — la fiche d\'un dossier sans onglet « Paquets »', () => {
  const app = lireEcran('v10/cabinet/app.js');

  it('la fiche n\'a que deux onglets, et rien ne mène plus à un troisième', () => {
    expect(app).toContain("const ONGLETS_DOSSIER = ['suivi', 'comptabilite'];");
    expect(app).not.toContain('data-onglet="paquets"');
    expect(app).not.toMatch(/ongletBtn\('paquets'/);
    expect(app).not.toContain('data-vers="paquets"');
    // Ni le graphique du chiffre d'affaires tiré des paquets, ni les alertes d'empreinte.
    expect(app).not.toMatch(/function caChart\(|function caSansChiffre\(/);
    expect(app).not.toContain('Au moins un paquet de ce client contient un fichier');
  });

  it('la plateforme ne cache plus rien sur la fiche : la règle qui masquait l\'onglet est partie', () => {
    expect(fs.readFileSync('web/public/plateforme/cabinet.css', 'utf8')).not.toContain('data-tab="paquets"');
  });
});
