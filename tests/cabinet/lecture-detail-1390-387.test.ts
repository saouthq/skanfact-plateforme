// (1.390.387) Ce qu'une photo lue par l'IA garde pour le cabinet, en plus de son total (serveur/cabinet/detail-lecture.ts,
// base 0287). Essai comptable du 23/12/2026 : l'IA lisait le timbre et la TVA de la facture, le cabinet les jetait, et la
// fiche refaisait la TVA depuis le total timbré (0,160 de trop). Ce que ces essais tiennent, sans aucun appel à l'IA :
//   - le timbre, la TVA de chaque taux et leur total sont ceux que la pièce IMPRIME, au millime ;
//   - `juste` ne vaut que quand tout retombe, net à payer compris ; sinon les écarts se gardent ;
//   - un taux que la pièce n'écrit pas n'est jamais dit écrit ; une pièce sans TVA n'en a aucune ;
//   - les hésitations de la lecture se gardent, sauf celles que le calcul tranche.

import { describe, expect, it } from 'vitest';
import { propositionDeLIA, type ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { detailDeLecture } from '../../serveur/cabinet/detail-lecture.ts';

type L = [string, string, string | null, string | null, string?];
const piece = (lignes: L[], o: Partial<ReponseIA> = {}): ReponseIA => ({
  estUneFacture: true, vu: 'une facture', nature: 'facture', fournisseur: 'Station du Lac', matricules: [], numero: 'L-2204', date: '2026-09-12', echeance: null, objet: null, refFacture: null, devise: 'TND', prixLignes: '',
  lignes: lignes.map(([designation, quantite, prixUnitaire, montant, tauxTva]) => ({ designation, quantite, prixUnitaire, montant, tauxTva: tauxTva || null, remise: null })),
  totalHT: null, totalTVA: null, tvas: [], remiseTotale: null, timbre: null, fodec: null, retenue: null, totalTTC: null, netAPayer: null, ou: [], doutes: [], ...o,
});
const detail = (r: ReponseIA) => detailDeLecture(propositionDeLIA(r));

describe('ce que la photo lue garde pour le cabinet', () => {
  it('le timbre et la TVA de la facture, au millime : 1 598,337, pas 1 598,497', () => {
    const D = detail(piece([['Gasoil', '3505.125', '2.400', '8412.300', '19']], { totalHT: '8412.300', totalTVA: '1598.337', timbre: '1.000', totalTTC: '10011.637', netAPayer: '10011.637' }));
    expect(D).toEqual({ nature: 'facture', avoir: false, refFacture: null, ht: '8412.300', timbre: '1.000', fodec: null, totalTva: '1598.337',
      tva: [{ taux: '19', base: '8412.300', montant: '1598.337' }], taux: 'ecrit', juste: true, ecarts: [], doutes: [] });
  });

  it('une facture d\'épicerie : la TVA de chaque taux, que les lignes disent leur taux ou non', () => {
    const pied = { totalHT: '1694.600', totalTVA: '175.841', timbre: '1.000', totalTTC: '1871.441', netAPayer: '1871.441',
      tvas: [{ taux: '7', base: '1120.400', montant: '78.428' }, { taux: '19', base: '512.700', montant: '97.413' }, { taux: '0', base: '61.500', montant: '0' }] };
    const attendu = [{ taux: '19', base: '512.700', montant: '97.413' }, { taux: '7', base: '1120.400', montant: '78.428' }];
    const lignes: L[] = [['Lait', '1', '61.500', '61.500', '0'], ['Conserves', '1', '1120.400', '1120.400', '7'], ['Boissons', '1', '512.700', '512.700', '19']];
    expect(detail(piece(lignes, pied))).toMatchObject({ juste: true, taux: 'ecrit', timbre: '1.000', totalTva: '175.841', tva: attendu });
    // Sans taux sur les lignes : le pied de la pièce suffit, il tombe juste tout seul.
    const sans = lignes.map(([a, b, c, d]): L => [a, b, c, d]);
    expect(detail(piece(sans, pied))).toMatchObject({ juste: true, taux: 'ecrit', tva: attendu, ecarts: [] });
    // Un pied qui ne tombe pas n'est pas « juste », même quand les lignes n'ont rien à dire.
    expect(detail(piece(sans, { ...pied, totalTTC: '1871.541', netAPayer: '1871.541' })).juste).not.toBe(true);
    expect(detail(piece(sans, { ...pied, tvas: [{ taux: '13', base: '1120.400', montant: '78.428' }, ...pied.tvas.slice(1)] })).juste).not.toBe(true);
  });

  it('(1.390.390) le pied qui tombe juste tout seul suffit : une ligne exonérée muette, une FODEC, un ticket sans hors taxes ; pas un acompte', () => {
    // Une ligne exonérée qui ne le dit pas : 130 + 19 + 1 = 150, et 19 % de la base imprimée (100,000) font 19,000.
    const tuiles: L[] = [['Tuiles', '10', '10.000', '100.000'], ['Transport', '1', '35.000', '35.000']];
    const pied = { totalHT: '130.000', totalTVA: '19.000', tvas: [{ taux: '19', base: '100.000', montant: '19.000' }], timbre: '1.000', totalTTC: '150.000', netAPayer: '150.000' };
    expect(detail(piece(tuiles, pied))).toMatchObject({ juste: true, taux: 'ecrit', totalTva: '19.000', tva: [{ taux: '19', base: '100.000', montant: '19.000' }], ecarts: [] });
    // Un acompte déduit : le total tombe juste, le net à payer non. Le doute reste.
    expect(detail(piece(tuiles, { ...pied, netAPayer: '80.000' })).juste).toBe(false);
    // Deux taux et une FODEC, les bases non imprimées.
    expect(detail(piece([['Carton', '1', '1000.000', '1000.000', '19'], ['Livre', '1', '100.000', '100.000', '7']], { totalHT: '1100.000', fodec: '10.000', totalTVA: '198.900', tvas: [{ taux: '19', base: null, montant: '191.900' }, { taux: '7', base: null, montant: '7.000' }], timbre: '1.000', totalTTC: '1309.900', netAPayer: '1309.900' })))
      .toMatchObject({ juste: true, fodec: '10.000', totalTva: '198.900', tva: [{ taux: '19', montant: '191.900' }, { taux: '7', montant: '7.000' }] });
    // Un ticket de restaurant : des prix TTC sans taux, deux taux au pied, aucun hors taxes imprimé.
    expect(detail(piece([['Plat du jour', '2', '26.750', '53.500'], ['Boissons', '3', '6.500', '19.500']], { nature: 'ticket', tvas: [{ taux: '7', base: '50.000', montant: '3.500' }, { taux: '19', base: '16.387', montant: '3.113' }], totalTTC: '73.000' })))
      .toMatchObject({ juste: true, taux: 'ecrit', totalTva: '6.613', tva: [{ taux: '19', montant: '3.113' }, { taux: '7', montant: '3.500' }] });
  });

  it('(1.390.390) des montants négatifs se disent avoir, même quand l\'IA lit « facture »', () => {
    expect(detail(piece([['Régularisation', '-2', '50.000', '-100.000', '19']], { totalHT: '-100.000', totalTVA: '-19.000', totalTTC: '-119.000' }))).toMatchObject({ avoir: true, juste: true, ht: '100.000', totalTva: '19.000' });
  });

  it('« TVA 19 % incluse » sans montant : la TVA se calcule, au millime du total', () => {
    const D = detail(piece([['Huile', '2', '14.280', '28.560']], { nature: 'ticket', prixLignes: 'TTC', tvas: [{ taux: '19', base: null, montant: null }], totalTTC: '28.560' }));
    expect(D).toMatchObject({ nature: 'ticket', juste: true, taux: 'ecrit', totalTva: '4.560', tva: [{ taux: '19', base: '24.000', montant: '4.560' }] });
  });

  it('un total mal lu : rien n\'est « juste », l\'écart et ce que la pièce imprime se gardent', () => {
    const D = detail(piece([['Pneus', '4', '210.000', '840.000', '19']], { totalHT: '840.000', totalTVA: '159.600', timbre: '1.000', totalTTC: '1080.600', netAPayer: '1080.600' }));
    expect(D).toMatchObject({ juste: false, timbre: '1.000', totalTva: '159.600', tva: [{ taux: '19', montant: '159.600' }] });
    expect(D.ecarts[0]).toEqual({ quoi: 'total', lu: 1080.6, calcule: 1000.6 });
  });

  it('un taux que la pièce n\'écrit pas ne se dit pas écrit ; une pièce sans TVA n\'en porte aucune', () => {
    // Le montant de la TVA est imprimé, son taux non : il s'en déduit.
    expect(detail(piece([['Réparation', '1', '100.000', '100.000']], { totalHT: '100.000', totalTVA: '19.000', totalTTC: '119.000' }))).toMatchObject({ taux: 'deduit', totalTva: '19.000', tva: [{ taux: '19', montant: '19.000' }], juste: true });
    // Rien n'est écrit que des prix et un total plus grand : à trancher, sans montant.
    expect(detail(piece([['Réparation', '1', '100.000', '100.000']], { totalTTC: '119.000' }))).toMatchObject({ taux: 'absent', totalTva: null, tva: [] });
    // Un fournisseur au forfait : aucune TVA nulle part.
    expect(detail(piece([['Pose', '1', '250.000', '250.000']], { totalTTC: '250.000', netAPayer: '250.000' }))).toMatchObject({ taux: 'nulle', tva: [], juste: true });
    // Sans total à payer, rien ne s'affirme.
    expect(detail(piece([['Pose', '1', '250.000', '250.000', '19']])).juste).toBe(null);
  });

  it('un avoir se dit avoir, en montants positifs, avec la facture qu\'il diminue', () => {
    expect(detail(piece([['Pneu rendu', '1', '-210.000', '-210.000', '19']], { nature: 'avoir', refFacture: 'F-88', totalHT: '-210.000', totalTVA: '-39.900', totalTTC: '-249.900', netAPayer: '-249.900' })))
      .toMatchObject({ avoir: true, nature: 'avoir', refFacture: 'F-88', ht: '210.000', totalTva: '39.900', juste: true, tva: [{ taux: '19', montant: '39.900' }] });
  });

  it('les hésitations de la lecture se gardent, sauf celles que le calcul tranche', () => {
    const doute = (champ: string, valeurs: string[], ligne: number | null = null) => ({ champ, ligne, valeurs, raison: 'taché' }) as ReponseIA['doutes'][number];
    const r = piece([['Pneus', '4', '210.000', '840.000', '19']], { totalHT: '840.000', totalTVA: '159.600', totalTTC: '999.600', netAPayer: '999.600',
      doutes: [doute('numero', ['L-2204', 'L-2284']), doute('totalTTC', ['999.600', '989.600']), doute('quantite', ['4', '9'], 1)] });
    expect(detail(r)).toMatchObject({ juste: true, doutes: [{ champ: 'numero', valeurs: ['L-2204', 'L-2284'], raison: 'taché' }] });
  });
});
