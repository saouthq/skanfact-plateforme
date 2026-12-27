// Ce que l'essai joué par les agents (docs/essai-semaine.md, 12/12/2026) a trouvé dans l'import d'un tableur, et ce que
// les règles tiennent depuis 1.390.219 :
//   - l'export d'un ancien logiciel qui commence par une ligne de titre (« EXPORT GESTCOM 2019 … ») se lit quand même :
//     son séparateur se reconnaît, les lignes au-dessus des titres sont laissées de côté et le plan le dit ;
//   - « P.A HT » est le prix d'achat, « P.V HT » le prix de vente, « Réf. » la référence : par leur titre ;
//   - un stock négatif ne refuse plus l'article : il entre suivi en stock, à zéro, et la ligne le dit ;
//   - un doublon dit ce qui est pareil (le code, ou la désignation), jamais « même prestation » ;
//   - un client reprend sa retenue, son délai, son plafond, sa catégorie de prix et sa ville ; deux homonymes de deux
//     villes sont deux clients ; une condition illisible se dit sans refuser le client ;
//   - un fournisseur reprend sa retenue et son délai, sa ville reste dans son adresse.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Ligne = { n: number; statut: string; motifs: string[]; avert: string[]; complete: string[]; objet: Record<string, unknown> };
type Plan = { sep: string | null; entete: boolean; sautees: string[]; colonnes: string[]; lignes: Ligne[]; nouveaux: number; completes: number; doublons: number; refus: number };
type Donnees = { clients: Record<string, unknown>[]; suppliers?: Record<string, unknown>[]; catalog: Record<string, unknown>[]; company: Record<string, unknown> };
const C = ecranDeLaPlateforme('core.js') as {
  planImport: (type: string, texte: string, data: Donnees, company: unknown, choix?: unknown) => Plan;
  appliquerImport: (data: Donnees, plan: Plan, company: unknown) => { crees: string[]; completes: number };
};
const societe = { currency: 'DT', regimeTva: 'reel' };
const vide = (): Donnees => ({ clients: [], suppliers: [], catalog: [], company: societe });

describe('l\'import d\'un tableur, tel que les agents d\'essai l\'ont joué', () => {
  // (1.390.450) « Brake pad », une ligne vide, « front » dans la même case : la désignation se collait dans sa case (« padfront »).
  it('une case écrite sur plusieurs lignes tient en une désignation, l\'adresse garde les siennes, et « Ligne 5 » est la ligne 5 du fichier', () => {
    const p = C.planImport('catalogue', 'Désignation;Prix HT;Description\n"Plaquette\n\navant";12,500;"Jeu de 4\nAcier"\n;;\n\n"Filtre";x;', vide(), societe);
    expect(p.lignes.map((l) => l.n)).toEqual([2, 5]);
    expect(p.lignes[0]?.objet).toMatchObject({ label: 'Plaquette avant', unitPrice: 12.5, description: 'Jeu de 4\nAcier' });
    expect(p.lignes[1]?.motifs[0]).toMatch(/^Ligne 5 \(Filtre, x\) : /);
    const c = C.planImport('clients', 'Nom;Adresse\n"Atelier\nHedi";"12 rue des Oliviers\n2080 Ariana"', vide(), societe);
    expect(c.lignes[0]?.objet).toMatchObject({ name: 'Atelier Hedi', address: '12 rue des Oliviers\n2080 Ariana' });
  });

  it('l\'export d\'un ancien logiciel : la ligne de titre est laissée de côté, les colonnes se lisent à leurs titres', () => {
    const texte = [
      'EXPORT GESTCOM 2019 - Quincaillerie - le 08/12/2026',
      'Réf.;Désignation;P.A HT;P.V HT;TVA;Stock',
      'RB-012;Robinet mélangeur;18,199;24,650;19;5',
      'CL-100;Clou 100 mm (kg);4,020;5,375;19%;-2',
    ].join('\n');
    const p = C.planImport('catalogue', texte, vide(), societe);
    expect(p.sep).toBe(';');
    expect(p.sautees).toEqual(['EXPORT GESTCOM 2019 - Quincaillerie - le 08/12/2026']);
    expect(p.entete).toBe(true);
    expect(p.colonnes).toEqual(['code', 'label', 'unitCost', 'unitPrice', 'vatRate', 'initialQty']);
    expect(p.lignes.map((l) => l.n)).toEqual([3, 4]);
    const [robinet, clou] = p.lignes as [Ligne, Ligne];
    expect(robinet.objet).toMatchObject({ code: 'RB-012', label: 'Robinet mélangeur', unitCost: 18.199, unitPrice: 24.65, vatRate: 19, initialQty: 5 });
    // Le stock négatif : l'article entre, suivi, à zéro, et la ligne le dit.
    expect(clou.statut).toBe('nouveau');
    expect(clou.objet).toMatchObject({ tracked: true, initialQty: 0, unitPrice: 5.375 });
    expect(clou.avert.join(' ')).toMatch(/« -2 » négatif/);
    expect(p.refus).toBe(0);
  });

  it('dire « pas de titres » ne saute aucune ligne', () => {
    const texte = 'Robinet mélangeur;24,650\nClou 100 mm;5,375\nVis 4x40;0,120';
    const p = C.planImport('catalogue', texte, vide(), societe, { entete: false });
    expect(p.sautees).toEqual([]);
    expect(p.lignes.length).toBe(3);
  });

  it('un doublon dit ce qui est pareil', () => {
    const texte = [['Code', 'Désignation', 'Prix'], ['A1', 'Coude PVC 40', '1,250'], ['A1', 'Coude PVC 40 mm', '1,250'], ['', 'Té PVC 40', '1,500'], ['', 'Té PVC 40', '1,600']]
      .map((l) => l.join('\t')).join('\n');
    const p = C.planImport('catalogue', texte, vide(), societe);
    const motifs = p.lignes.filter((l) => l.statut === 'doublon').map((l) => l.motifs[0]);
    expect(motifs).toEqual(['même code que la ligne 2', 'même désignation que la ligne 4, sans deux codes différents pour les distinguer']);
    expect(motifs.join(' ')).not.toMatch(/prestation/);
  });

  it('un client reprend ses conditions et sa ville ; deux homonymes de deux villes sont deux clients', () => {
    const data = vide();
    data.clients.push({ id: 'c-btp', name: 'Société Sfax BTP', matricule: '1234567A/A/M/000', withholdingRate: '', city: '' });
    const texte = [
      ['Nom client', 'Matricule fiscal', 'Ville', 'Retenue à la source', 'Délai', 'Plafond crédit', 'Type de client'],
      ['Taoufik Masmoudi', '', 'Sfax', '', '30 j', '5 000', 'Artisan'],
      ['Taoufik Masmoudi', '', 'Gabès', '0,015', 'comptant', '', 'Revendeur'],
      ['Société Sfax BTP', '1234567A/A/M/000', 'Sfax', '1,5 %', '60 jours', '20 000,000', 'Revendeur'],
      ['Commune de Sakiet Ezzit', '', 'Sakiet Ezzit', 'beaucoup', '90', '', ''],
    ].map((l) => l.join('\t')).join('\n');
    const p = C.planImport('clients', texte, data, societe);
    expect(p.colonnes).toEqual(['name', 'matricule', 'city', 'withholdingRate', 'paymentTermsDays', 'creditLimit', 'categorieTarif']);
    expect(p.nouveaux).toBe(3);
    const [sfax, gabes, btp, commune] = p.lignes as [Ligne, Ligne, Ligne, Ligne];
    expect(sfax.objet).toMatchObject({ name: 'Taoufik Masmoudi', city: 'Sfax', paymentTermsDays: 30, creditLimit: 5000, categorieTarif: 'Artisan' });
    expect(sfax.objet.address).toBe('');
    expect(gabes.statut).toBe('nouveau');
    expect(gabes.objet).toMatchObject({ city: 'Gabès', withholdingRate: 1.5, paymentTermsDays: 0, categorieTarif: 'Revendeur' });
    // La fiche qui existe se complète : sa retenue et sa ville étaient vides, elles se remplissent.
    expect(btp.statut).toBe('existe');
    expect(btp.complete).toEqual(expect.arrayContaining(['city', 'categorieTarif', 'withholdingRate', 'paymentTermsDays', 'creditLimit']));
    // Une retenue illisible se dit, le client entre quand même.
    expect(commune.statut).toBe('nouveau');
    expect(commune.objet.withholdingRate).toBeUndefined();
    expect(commune.avert.join(' ')).toMatch(/retenue à la source « beaucoup » illisible/);
    C.appliquerImport(data, p, societe);
    expect(data.clients.find((c) => c.id === 'c-btp')).toMatchObject({ withholdingRate: 1.5, paymentTermsDays: 60, creditLimit: 20000, city: 'Sfax', categorieTarif: 'Revendeur' });
    expect(data.clients.filter((c) => c.name === 'Taoufik Masmoudi').map((c) => c.city)).toEqual(['Sfax', 'Gabès']);
  });

  it('un fournisseur reprend sa retenue et son délai ; sa ville reste dans son adresse', () => {
    const texte = [['Fournisseur', 'Adresse', 'Ville', 'Taux RS', 'Délai de paiement'], ['Sanitaire Import', 'Route de Tunis km 4', 'Sfax', '1', '45']]
      .map((l) => l.join('\t')).join('\n');
    const p = C.planImport('fournisseurs', texte, vide(), societe);
    expect(p.colonnes).toEqual(['name', 'address', 'complement', 'withholdingRate', 'paymentTermsDays']);
    expect(p.lignes[0]?.objet).toMatchObject({ address: 'Route de Tunis km 4\nSfax', withholdingRate: 1, paymentTermsDays: 45 });
    expect(p.lignes[0]?.objet.city).toBeUndefined();
  });
});
