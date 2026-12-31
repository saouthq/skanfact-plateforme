// 1.390.180 — La revue indépendante (DIR-20) : une commande fournisseur neuve s'ouvrait sur « Total TTC 0,000 DT » et sans
// le bloc « Avant d'enregistrer » de la facture d'achat. Le total attend le premier prix, et le bloc dit ce qui manque.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/commandes.js');   // la page d'une commande vit dans son fichier depuis la 1.390.512

describe('1.390.180 — la commande fournisseur dit ce qui manque avant d\'enregistrer', () => {
  it('sans aucun prix, la commande ne montre pas de total à zéro, quel que soit son statut', () => {
    expect(app).toContain('if (!o.lines.some(l => Number(l.unitPrice) > 0)) {');
    expect(app).toContain('Le total se calcule dès qu\\\'une ligne a son prix.');
    expect(app).toContain('const t = !o.lines.some(l => Number(l.unitPrice) > 0) ? null : C.computeTotals(o, company());');
  });

  it('une commande neuve porte « Avant d\'enregistrer », relu à chaque saisie et au choix du fournisseur', () => {
    expect(app).toContain('${isNew ? \'<div class="panel ed-avant" id="cf-avant"></div>\' : \'\'}');
    expect(app).toMatch(/const totaux = \(\) => \{[\s\S]{0,400}avantCF\(\);/);
    // (1.390.401) Le fournisseur apporte aussi sa devise et son taux : les lignes se redessinent, et le total (donc le bloc) avec elles.
    expect(app).toContain('placeholder: \'— Choisir un fournisseur —\', onPick: prendreFournisseur,');
    expect(app).toMatch(/const prendreFournisseur = v => \{[\s\S]{0,160}o\.supplierId = v; touch\(\);\s+if \(figee \|\| !sup\) return avantCF\(\);[\s\S]{0,480}else dessinerLignes\(\);/);
    expect(app).toMatch(/const prendreDevise = [\s\S]{0,700}dessinerLignes\(\);/);
  });
});
