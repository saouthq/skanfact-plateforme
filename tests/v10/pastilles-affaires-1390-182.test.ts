// 1.390.182 — La revue indépendante (DIR-21, le reste) : depuis la 1.390.44 toute pastille de statut commence par une
// majuscule — sauf celles des affaires (« en cours », « terminée », dans Marges, sur la fiche d'une affaire et sur la fiche
// d'un client) et celles des listes de prix (« en vigueur », « à venir »), écrites à la main, sous des filtres « En cours ».
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');

describe('1.390.182 — les pastilles des affaires et des listes de prix commencent par une majuscule', () => {
  it('une pastille d\'affaire passe par statutEnTete, partout où elle se dessine', () => {
    expect(app).toContain('<span class="badge ${badgeSt}">${h(statutEnTete(p.status))}</span>');
    expect(app).toContain("x.status === 'terminée' ? 'b-paid' : ''}\">${h(statutEnTete(x.status))}</span>");
    expect(app).toContain("p.status === 'terminée' ? 'payée' : 'brouillon'}\">${h(statutEnTete(p.status))}</span>");
    expect(app).not.toMatch(/'b-paid' : ''\}">\$\{h\(x\.status\)\}/);
  });

  it('les états d\'une liste de prix s\'écrivent avec leur majuscule', () => {
    expect(app).toContain('<span class="badge envoyée">En vigueur</span>');
    expect(app).toContain('<span class="badge">À venir</span>');
    expect(app).toContain('<span class="badge annulée">Terminée</span>');
  });
});
