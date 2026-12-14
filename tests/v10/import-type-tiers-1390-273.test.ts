// (1.390.273, l'essai du comptable qui garde Sage, n° 10) Sage exporte ses tiers en une seule liste, clients et
// fournisseurs mêlés, avec une colonne « Type ». Collée dans les clients, chaque fournisseur devenait un client ; la
// colonne se lit maintenant : l'autre moitié est laissée de côté, et le plan dit où elle va.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Ligne = { n: number; statut: string; motifs: string[]; objet: Record<string, unknown> };
type Plan = { colonnes: string[]; lignes: Ligne[]; nouveaux: number; autres: number; autreGenre: string };
type Donnees = { clients: Record<string, unknown>[]; suppliers: Record<string, unknown>[]; catalog: Record<string, unknown>[]; company: Record<string, unknown> };
const C = ecranDeLaPlateforme('core.js') as {
  planImport: (type: string, texte: string, data: Donnees, company: unknown) => Plan;
  appliquerImport: (data: Donnees, plan: Plan, company: unknown) => { crees: string[] };
};
const societe = { currency: 'DT', regimeTva: 'reel' };
const vide = (): Donnees => ({ clients: [], suppliers: [], catalog: [], company: societe });
const tiers = [
  'Code;Intitulé;Type;Matricule fiscal;Ville',
  'C0001;Hôtel Ulysse;Client;1234567A/A/M/000;Houmt Souk',
  'F0001;Poissonnerie El Bahr;Fournisseur;7654321B/A/M/000;Ajim',
  'C0002;Restaurant Haroun;Client;;Houmt Souk',
  'F0002;Minoterie du Sud;Frs;;Gabès',
].join('\n');

describe('une liste de tiers mêlés, avec sa colonne « Type »', () => {
  it('dans les clients : les fournisseurs sont laissés de côté et le plan dit où ils vont', () => {
    const d = vide();
    const p = C.planImport('clients', tiers, d, societe);
    expect(p.lignes.map((l) => [l.objet.name, l.statut])).toEqual([['Hôtel Ulysse', 'nouveau'], ['Poissonnerie El Bahr', 'autre'], ['Restaurant Haroun', 'nouveau'], ['Minoterie du Sud', 'autre']]);
    expect([p.nouveaux, p.autres, p.autreGenre]).toEqual([2, 2, 'fournisseurs']);
    expect(p.lignes[1]?.motifs).toEqual(['un fournisseur : il va dans tes fournisseurs']);
    // « Type » n'est pas devenu la catégorie de prix des clients.
    expect(p.lignes[0]?.objet.categorieTarif).toBeUndefined();
    C.appliquerImport(d, p, societe);
    expect(d.clients.map((c) => c.name)).toEqual(['Hôtel Ulysse', 'Restaurant Haroun']);
  });
  it('dans les fournisseurs : le même fichier, l\'autre moitié', () => {
    const d = vide();
    const p = C.planImport('fournisseurs', tiers, d, societe);
    expect(p.colonnes[2]).toBe('tiersType');
    expect(p.lignes.filter((l) => l.statut === 'nouveau').map((l) => l.objet.name)).toEqual(['Poissonnerie El Bahr', 'Minoterie du Sud']);
    expect([p.autres, p.autreGenre]).toEqual([2, 'clients']);
  });
  it('une vraie catégorie de prix sous « Type » reste une catégorie, et une liste sans type entre entière', () => {
    const p = C.planImport('clients', 'Nom;Type\nHôtel Ulysse;Grossiste\nRestaurant Haroun;Détail', vide(), societe);
    expect(p.lignes.map((l) => [l.statut, l.objet.categorieTarif])).toEqual([['nouveau', 'Grossiste'], ['nouveau', 'Détail']]);
    expect(C.planImport('clients', 'Nom;Ville\nHôtel Ulysse;Houmt Souk', vide(), societe).autres).toBe(0);
  });
});
