// (1.390.387) Le modèle LIT la pièce, le code CALCULE et vérifie (modules/socle/moteur/lecture-piece.js ; docs/achats.md).
// Essai comptable du 23/12/2026 : un ticket de quincaillerie dont les prix sont TTC enregistré 19 % trop cher, sans une
// question ; une facture allemande et une facture au forfait, sans TVA, remplies à « 19 % · lue » ; le net à payer imprimé
// jamais comparé. Ce que ces essais tiennent, sans aucun appel à l'IA :
//   - les prix sont TTC quand leur somme retombe sur le total TTC et non sur le hors taxes, quoi qu'en dise l'IA ;
//   - l'achat enregistré tombe au millime sur le net à payer, à l'écran (`purchaseTotals`) ET au serveur (`calculerAchat`) ;
//   - un taux que la pièce n'écrit pas n'est jamais « lu » : il se propose, et se tranche ;
//   - ce qui ne retombe pas se dit, avec le montant qui diffère ; jamais « juste » sans total à payer.

import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { calculerAchat } from '../../moteur/achats.ts';
import { TND } from '../../moteur/argent.ts';
import { propositionDeLIA, type ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { codeDeLEcran } from '../../serveur/v10/teif.ts';
import { rendreTout } from '../../textes/index.ts';

type Ligne = { label: string; qty: number; unitPrice: number; vatRate: number; ttcTicket?: number; ttcLu?: true };
type Doute = { cle: string; champ: string; ligne: number | null; lignes?: number[]; valeurs: { valeur: string; juste: boolean | null }[]; ouvert: boolean; choisi: string | null; source: string };
type Ecart = { quoi: string; lu: number; calcule: number };
type Examen = {
  prep: { head: { number: string; kind: string; supplierId: string; fees: number }; lines: Ligne[] }; doutes: Doute[];
  calcul: { base: string | null; juste: boolean | null; ecarts: Ecart[]; arrondi: number; lignes: { ecrit?: { prix: string; total: string } }[]; lu: Record<string, unknown> };
};
const C = codeDeLEcran<{
  examenLecture: (lue: unknown, choix: Record<string, string>, data: unknown, jour?: string) => Examen;
  controleLecture: (achat: unknown, lu: unknown, societe: unknown) => { juste: boolean | null; ecarts: Ecart[]; arrondi: number };
  purchaseTotals: (p: unknown, societe: unknown) => { totalHT: number; totalVAT: number; totalTTC: number; fees: number };
}>('lecture-piece.js');

type L = [string, string, string | null, string | null, string?, string?];
const piece = (lignes: L[], o: Partial<ReponseIA> = {}): ReponseIA => ({
  estUneFacture: true, vu: 'une facture', nature: 'facture', fournisseur: 'Droguerie du Port', matricules: [], numero: 'D-118', date: '2026-10-05', echeance: null, objet: null, refFacture: null, devise: 'TND', prixLignes: '',
  lignes: lignes.map(([designation, quantite, prixUnitaire, montant, tauxTva, remise]) => ({ designation, quantite, prixUnitaire, montant, tauxTva: tauxTva || null, remise: remise || null })),
  totalHT: null, totalTVA: null, tvas: [], remiseTotale: null, timbre: null, fodec: null, retenue: null, totalTTC: null, netAPayer: null, ou: [], doutes: [], ...o,
});
const SOCIETE = { currency: 'DT' };
// La lecture telle que l'écran la reçoit du serveur, puis l'achat qu'il en fait.
const lue = (r: ReponseIA) => { const p = propositionDeLIA(r); return rendreTout({ ...p.lecture, doutes: p.doutes, remarques: p.remarques, moteur: 'ia' }, 'fr') as Record<string, unknown>; };
const examen = (r: ReponseIA, choix: Record<string, string> = {}, data: unknown = { suppliers: [], company: SOCIETE }) => C.examenLecture(lue(r), choix, data, '2026-12-23');
const entier = (x: number, d: number) => { const [e = '0', f = ''] = x.toFixed(d).split('.'); return BigInt(e + f); };
// Les deux moteurs, sur les mêmes lignes : l'écran, puis le serveur en entiers. Ils doivent dire pareil.
function totaux(e: Examen, devise = 'DT') {
  const t = C.purchaseTotals({ currency: devise, fees: e.prep.head.fees, lines: e.prep.lines }, SOCIETE);
  if (devise === 'DT') {
    const s = calculerAchat({ nature: 'facture', devise: TND, lignes: e.prep.lines.map((l) => ({ quantite: entier(l.qty, 3), prixUnitaire: entier(l.unitPrice, 6), tauxTva: BigInt(l.vatRate) * 10_000n, ttcTicket: l.ttcTicket == null ? null : entier(l.ttcTicket, 3) })), frais: entier(e.prep.head.fees, 3), tvaRecuperable: true }, TND);
    expect([s.totalHT, s.totalTVA, s.totalTTC]).toEqual([entier(t.totalHT, 3), entier(t.totalVAT, 3), entier(t.totalTTC, 3)]);
  }
  return [t.totalHT, t.totalVAT, t.totalTTC];
}

const TICKET = piece([['Robinet', '1', '64.300', '64.300'], ['Colliers', '3', '5.900', '17.700'], ['Joints', '4', '2.750', '11.000']],
  { nature: 'ticket', totalHT: '78.151', totalTVA: '14.849', tvas: [{ taux: '19', base: null, montant: '14.849' }], totalTTC: '93.000' });

describe('le modèle lit, le code calcule', () => {
  it('un ticket dont les prix sont TTC s\'enregistre à ce qu\'il a coûté : 93,000, pas 110,670', () => {
    const e = examen(TICKET);
    expect(e.calcul).toMatchObject({ base: 'TTC', juste: true, ecarts: [] });
    expect(totaux(e)).toEqual([78.151, 14.849, 93]);
    expect(e.calcul.lignes[1]?.ecrit).toEqual({ prix: '5.9', total: '17.700' });
    expect(e.doutes).toEqual([]);
    // L'indice de l'IA ne décide rien : elle dirait « HT », le calcul garde ce qui retombe.
    expect(totaux(examen({ ...TICKET, prixLignes: 'HT' }))).toEqual([78.151, 14.849, 93]);
    expect(rendreTout(propositionDeLIA(TICKET).remarques, 'fr')).toContain('Les prix de la pièce sont TTC : 93,000\u00a0DT = 78,151\u00a0DT hors taxes + 14,849\u00a0DT de TVA.');
  });

  it('un seul total, et « TVA 19 % incluse » au pied, sans montant : le gasoil fait 70,000, la quantité arrondie comprise', () => {
    // 31,75 L × 2,205 = 70,009 : la pompe arrondit les litres, la pièce dit 70,000.
    const pompe = piece([['Gasoil 50', '31.75', '2.205', null]], { nature: 'ticket', tvas: [{ taux: '19', base: null, montant: null }], totalTTC: '70.000' });
    const e = examen(pompe);
    expect(e.calcul).toMatchObject({ base: 'TTC', juste: true });
    expect(totaux(e)).toEqual([58.824, 11.176, 70]);
    expect(e.prep.lines[0]).toMatchObject({ qty: 31.75, vatRate: 19 });
    // Une quantité à une seule décimale n'absorbe rien : 1,5 × 48,900 face à 75,000 reste un doute.
    const court = examen(piece([['Tuyau', '1.5', '48.900', null, '0']], { totalTTC: '75.000' }));
    expect(court.calcul).toMatchObject({ juste: false, ecarts: [{ quoi: 'total', lu: 75, calcule: 73.35 }] });
  });

  it('une facture hors taxes ne change pas : elle retombe sur son hors taxes, sa TVA, son timbre et son net à payer', () => {
    const e = examen(piece([['Chauffe-eau', '1', '389.000', '389.000'], ['Flexible', '2', '35.000', '70.000']],
      { totalHT: '459.000', tvas: [{ taux: '19', base: '459.000', montant: '87.210' }], totalTVA: '87.210', timbre: '1.000', totalTTC: '547.210', netAPayer: '547.210' }));
    expect(e.calcul).toMatchObject({ base: 'HT', juste: true });
    expect(totaux(e)).toEqual([459, 87.21, 547.21]);
    expect(e.prep.lines.map((l) => [l.unitPrice, l.ttcTicket])).toEqual([[389, undefined], [35, undefined]]);
    expect(e.doutes).toEqual([]);
    // La citerne : 3 975,273 L × 2,200 font 8 745,601, la facture imprime 8 745,600 ; le net à payer reste le sien.
    const citerne = examen(piece([['Gasoil', '3975.273', '2.200', '8745.600', '19']], { totalHT: '8745.600', totalTVA: '1661.664', timbre: '1.000', totalTTC: '10408.264' }));
    expect(citerne.calcul.juste).toBe(true);
    expect(totaux(citerne)[2]).toBe(10408.264);
    // « Total TTC » écrit avant le timbre : l'achat vaut le net à payer, timbre compris.
    const aPart = examen(piece([['Papier', '1', '100.000', '100.000', '19']], { totalHT: '100.000', totalTVA: '19.000', totalTTC: '119.000', timbre: '1.000', netAPayer: '120.000' }));
    expect([aPart.calcul.juste, totaux(aPart)[2]]).toEqual([true, 120]);
  });

  it('plusieurs taux, une remise en pied, une retenue déduite, la FODEC dans la base de la TVA : le calcul retombe, ou le doute reste', () => {
    const deux = examen(piece([['Savon', '1', '11.900', '11.900', '19'], ['Lait', '2', '10.700', '21.400', '7']], { nature: 'ticket', totalTTC: '33.300' }));
    expect([deux.calcul.base, totaux(deux)]).toEqual(['TTC', [30, 3.3, 33.3]]);
    const remise = piece([['A', '1', '100.000', '100.000', '7'], ['B', '2', '10.000', '20.000', '7']], { remiseTotale: '20.000', totalHT: '100.000', totalTVA: '7.000', timbre: '1.100', totalTTC: '108.100' });
    expect([examen(remise).calcul.juste, totaux(examen(remise))]).toEqual([true, [100, 7, 108.1]]);
    // La même, la remise non lue : rien ne retombe, et l'écart se dit.
    expect(examen({ ...remise, remiseTotale: null }).calcul).toMatchObject({ base: null, juste: false });
    const retenue = examen(piece([['Étude', '1', '1000.000', '1000.000', '19']], { totalHT: '1000.000', totalTVA: '190.000', timbre: '1.000', totalTTC: '1191.000', retenue: '11.900', netAPayer: '1179.100' }));
    expect([retenue.calcul.juste, totaux(retenue)[2]]).toEqual([true, 1191]);
    const fodec = piece([['Carton', '1', '1000.000', '1000.000', '19']], { fodec: '10.000', totalHT: '1000.000', timbre: '1.000', totalTVA: '191.900', totalTTC: '1202.900' });
    expect(totaux(examen(fodec))).toEqual([1010, 191.9, 1202.9]);
    expect(totaux(examen({ ...fodec, totalTVA: '190.000', totalTTC: '1201.000' }))).toEqual([1000, 190, 1201]);
  });

  it('une pièce sans TVA ne reçoit pas 19 % : 0 % se propose, et le taux reste à trancher', () => {
    // (1.390.446) Une facture en euros d'un fournisseur d'ici (son matricule le dit) se tranche ; celle d'un fournisseur étranger ne porte pas de
    // TVA, et ne la demande plus (tests/achats/facture-etrangere-1390-446.test.ts).
    const enEuros = piece([['Licence', '1', '245.00', '245.00'], ['Icônes', '2', '39.50', '79.00']], { devise: 'EUR', totalHT: '324.00', totalTVA: '0.00', tvas: [{ taux: null, base: null, montant: '0.00' }], netAPayer: '324.00', matricules: [{ valeur: '1390022T/A/M/000', de: 'emetteur' }] });
    const forfait = piece([['Portraits', '1', '350.000', '350.000'], ['Retouches', '10', '8.500', '85.000']], { totalHT: '435.000', timbre: '1.000', netAPayer: '436.000' });
    for (const [r, net, devise] of [[enEuros, 324, 'EUR'], [forfait, 436, 'DT']] as const) {
      const e = examen(r);
      expect(e.prep.lines.map((l) => l.vatRate)).toEqual([0, 0]);
      expect(totaux(e, devise)[2]).toBe(net);
      const [d] = e.doutes;
      expect(d).toMatchObject({ cle: 'taux', champ: 'tauxTva', lignes: [0, 1], ouvert: true, valeurs: [{ valeur: '0', juste: true }, { valeur: '7', juste: false }, { valeur: '13', juste: false }, { valeur: '19', juste: false }] });
      expect(propositionDeLIA(r).lecture.lines.map((l) => l.tauxLu)).toEqual([false, false]);
      // Confirmé d'un clic, il n'est plus à trancher ; un autre taux garde le total payé, et la pièce dit l'écart.
      expect(examen(r, { taux: '0' }).doutes[0]).toMatchObject({ choisi: '0', ouvert: false });
      const autre = examen(r, { taux: '19' });
      expect(totaux(autre, devise)[2]).toBe(net);
      expect([autre.calcul.juste, autre.doutes[0]?.ouvert]).toEqual([false, true]);
    }
    // Un ticket sans aucune TVA écrite : 0 % proposé, rien ne se déduit ; à 19 %, il coûte toujours 8,500.
    const cafe = piece([['Cafés', '2', '4.250', '8.500']], { nature: 'ticket', totalTTC: '8.500' });
    expect([totaux(examen(cafe)), examen(cafe).doutes[0]?.ouvert]).toEqual([[8.5, 0, 8.5], true]);
    expect(totaux(examen(cafe, { taux: '19' }))).toEqual([7.143, 1.357, 8.5]);
  });

  it('un taux que rien n\'écrit mais que les totaux donnent se propose, sans se dire « lu » ; sans aucun total, 19 % reste proposé', () => {
    const e = examen(piece([['Pneus', '4', '200.000', '800.000']], { totalHT: '800.000', totalTVA: '104.000', totalTTC: '904.000' }));
    expect(e.prep.lines[0]?.vatRate).toBe(13);
    expect(e.doutes[0]).toMatchObject({ cle: 'taux', ouvert: true });
    expect(e.doutes[0]?.valeurs.filter((v) => v.juste)).toEqual([{ valeur: '13', juste: true }]);
    const rien = examen(piece([['Pneus', '4', '200.000', '800.000']]));
    expect([rien.prep.lines[0]?.vatRate, rien.calcul.juste, rien.doutes[0]?.ouvert]).toEqual([19, null, true]);
  });

  it('le net à payer imprimé compte : un acompte déduit, un arrondi au dixième, un total lu de travers restent un doute', () => {
    const facture = piece([['Papier', '1', '100.000', '100.000', '19']], { totalHT: '100.000', totalTVA: '19.000', timbre: '1.000', totalTTC: '120.000', netAPayer: '70.000' });
    expect(examen(facture).calcul).toMatchObject({ juste: false, ecarts: [{ quoi: 'net', lu: 70, calcule: 120 }] });
    const dixieme = examen(piece([['Pain', '1', '19.630', '19.630', '0']], { totalTTC: '19.600' }));
    expect(dixieme.calcul).toMatchObject({ juste: false, ecarts: [{ quoi: 'total', lu: 19.6, calcule: 19.63 }] });
    // Le hors taxes lu de travers : le total et la TVA suffisent à remplir juste, et c'est lui qui se dit.
    const travers = examen({ ...TICKET, totalHT: '78.751' });
    expect(totaux(travers)[2]).toBe(93);
    expect(travers.calcul.ecarts).toEqual([{ quoi: 'ht', lu: 78.751, calcule: 78.151 }]);
  });

  it('un prix qui ne donne pas le total de sa ligne se recalcule de ce total, et se montre', () => {
    const e = examen(piece([['Peinture', '4', '12.500', '40.000', '19']], { totalHT: '40.000', totalTVA: '7.600', totalTTC: '47.600' }));
    expect(e.prep.lines[0]).toMatchObject({ qty: 4, unitPrice: 10 });
    expect(e.doutes).toMatchObject([{ cle: 'ligne:0', source: 'ligne', ouvert: true }]);
    // Une colonne hors taxes et une colonne TTC : c'est le prix hors taxes qui compte, rien n'est à revoir.
    const mixte = examen(piece([['Peinture', '2', '100.000', '238.000', '19']], { totalHT: '200.000', totalTVA: '38.000', totalTTC: '238.000' }));
    expect([mixte.calcul.juste, mixte.doutes, totaux(mixte)]).toEqual([true, [], [200, 38, 238]]);
  });

  it('un choix se pose sur la bonne ligne (la première compte) et refait tout le calcul, en TTC compris', () => {
    const r = piece([['Ramettes', '20', '12.500', null, '19'], ['Cartouches', '8', '48.900', null, '19']], { totalHT: '543.400', totalTVA: '103.246', timbre: '1.000', totalTTC: '647.646',
      doutes: [{ champ: 'quantite', ligne: 2, valeurs: ['8', '6'], raison: 'tachée' }, { champ: 'quantite', ligne: 1, valeurs: ['20', '26'], raison: 'floue' }] });
    const choisi = examen(r, { d0: '6' });
    expect(choisi.prep.lines.map((l) => l.qty)).toEqual([20, 6]);
    expect(choisi.calcul.juste).toBe(true);
    expect(examen(r).doutes.map((d) => [d.ligne, d.valeurs.map((v) => v.juste)])).toEqual([[1, [false, true]], [0, [null, null]]]);
    // Sur un ticket TTC, la valeur choisie est un prix TTC : 5,900, soit 4,958 hors taxes.
    const flou = { ...TICKET, doutes: [{ champ: 'prixUnitaire' as const, ligne: 2, valeurs: ['5.900', '8.900'], raison: 'floue' }] };
    expect(examen(flou, { d0: '5.900' }).prep.lines[1]).toMatchObject({ ttcTicket: 17.7, ttcLu: true });
    expect(totaux(examen(flou, { d0: '5.900' }))[2]).toBe(93);
    expect(examen(flou, { d0: '8.900' })).toMatchObject({ calcul: { juste: false }, doutes: [{ ouvert: true }] });
    // Un total tranché change le total de référence ; le matricule choisi reconnaît le fournisseur.
    const total = { ...TICKET, totalTTC: '98.000', doutes: [{ champ: 'totalTTC' as const, ligne: null, valeurs: ['93.000', '98.000'], raison: 'le 3 ou le 8' }, { champ: 'matricule' as const, ligne: null, valeurs: ['1234567A/M/000', '1234561A/M/000'], raison: 'flou' }] };
    expect(examen(total).calcul.juste).toBe(false);
    const data = { suppliers: [{ id: 'port', name: 'Autre nom', matricule: '1234567A/M/000' }], company: SOCIETE };
    const t2 = examen(total, { d0: '93.000', d1: '1234567A/M/000' }, data);
    expect([t2.calcul.juste, t2.prep.head.supplierId]).toEqual([true, 'port']);
    // Une seule valeur, déjà lue (« prix TVA incluse ») : le calcul qui tombe juste la confirme, elle ne demande rien.
    expect(examen({ ...TICKET, doutes: [{ champ: 'prixUnitaire', ligne: 1, valeurs: ['64.300'], raison: 'prix TVA incluse' }] }).doutes).toEqual([]);
  });

  it('une lecture faite avant la 1.390.387 (déjà dans la pile) se recalcule comme une neuve', () => {
    const ancienne = { moteur: 'ia', supplier: 'Droguerie du Port', number: 'D-118', date: '2026-10-05', fees: null, totalHT: '78.151', totalTTC: '93.000',
      lines: [{ label: 'Robinet', qty: '1', unitPrice: '64.3', vatRate: '19' }, { label: 'Colliers', qty: '3', unitPrice: '5.9', vatRate: '19' }, { label: 'Joints', qty: '4', unitPrice: '2.75', vatRate: '19' }], doutes: [] };
    const e = C.examenLecture(ancienne, {}, { suppliers: [], company: SOCIETE }, '2026-12-23');
    expect([e.calcul.base, totaux(e)]).toEqual(['TTC', [78.151, 14.849, 93]]);
  });

  it('un avoir en photo est un avoir, ses montants en positif, à confirmer ; dit « facture », il redevient une facture', () => {
    const avoir = piece([['Retour colliers', '-3', '5.000', '-15.000', '19']], { nature: 'avoir', refFacture: 'D-090', totalHT: '-15.000', totalTVA: '-2.850', totalTTC: '-17.850' });
    const e = examen(avoir);
    expect([e.prep.head.kind, totaux(e), e.calcul.juste]).toEqual(['avoir', [15, 2.85, 17.85], true]);
    expect(e.doutes).toMatchObject([{ cle: 'nature', ouvert: true }]);
    expect(propositionDeLIA(avoir).lecture).toMatchObject({ kind: 'avoir', refFacture: 'D-090' });
    expect(examen(avoir, { nature: 'facture' }).prep.head.kind).toBe('facture');
  });

  it('ce qu\'une personne change sur la pièce se recompare : le doute s\'éteint seul quand le total retombe', () => {
    const e = examen(TICKET);
    const controle = (o: Partial<Ligne>) => C.controleLecture({ currency: 'DT', fees: 0, lines: e.prep.lines.map((l, i) => (i === 0 ? { ...l, ...o } : l)) }, e.calcul.lu, SOCIETE);
    expect(controle({}).juste).toBe(true);
    expect(controle({ unitPrice: 60 })).toMatchObject({ juste: false, ecarts: [{ quoi: 'total', lu: 93 }, { quoi: 'ht' }, { quoi: 'tva' }] });
  });

  // ── (1.390.390) La relecture du 23/12/2026 : ce que le calcul disait « juste » à tort, et ce qu'il disait faux à tort. ──

  it('des montants négatifs font un avoir à confirmer, quoi que l\'IA en dise ; dit « facture », la case reste ouverte', () => {
    const data = { suppliers: [], company: SOCIETE };
    const negative = (nature: ReponseIA['nature']) => piece([['Régularisation 2025', '-2', '50.000', '-100.000', '19']], { nature, totalHT: '-100.000', totalTVA: '-19.000', totalTTC: '-119.000' });
    for (const nature of ['facture', 'autre', 'ticket', ''] as const) {
      const e = examen(negative(nature));
      expect([nature, e.prep.head.kind, totaux(e), e.calcul.juste]).toEqual([nature, 'avoir', [100, 19, 119], true]);
      expect(e.doutes).toMatchObject([{ cle: 'nature', ouvert: true, valeurs: [{ valeur: 'avoir', juste: true }, { valeur: 'facture', juste: false }] }]);
      expect(propositionDeLIA(negative(nature)).lecture.kind).toBe('avoir');
      expect(examen(negative(nature), { nature: 'avoir' }).doutes[0]?.ouvert).toBe(false);
      const facture = examen(negative(nature), { nature: 'facture' });
      expect([facture.prep.head.kind, facture.doutes[0]?.ouvert]).toEqual(['facture', true]);
    }
    expect(rendreTout(propositionDeLIA(negative('facture')).remarques, 'fr')).toContain('Les montants de la pièce sont négatifs, elle se compte en avoir : confirme-le, il diminue ce que tu dois au fournisseur.');
    // La même, lue avant la 1.390.387 et restée dans la pile, sans nature ni faits bruts.
    const ancienne = { moteur: 'ia', supplier: 'Droguerie du Port', number: 'R-7', date: '2026-10-05', fees: null, totalHT: '-100.000', totalTTC: '-119.000', lines: [{ label: 'Régularisation', qty: '-2', unitPrice: '50', vatRate: '19' }], doutes: [] };
    const a = C.examenLecture(ancienne, {}, data, '2026-12-23');
    expect([a.prep.head.kind, totaux(a)[2], a.doutes.map((d) => [d.cle, d.ouvert])]).toEqual(['avoir', 119, [['nature', true]]]);
  });

  it('un avoir aux lignes négatives se compte en positif, que ses totaux soient absents, réduits à la TVA ou imprimés en positif', () => {
    const lignes: L[] = [['Retour colliers', '-3', '5.000', '-15.000', '19']];
    for (const [o, juste] of [[{}, null], [{ totalTVA: '-2.850' }, null], [{ totalHT: '15.000', totalTVA: '2.850', totalTTC: '17.850' }, true]] as const) {
      const e = examen(piece(lignes, { nature: 'avoir', ...o }));
      expect([e.prep.head.kind, totaux(e), e.calcul.juste]).toEqual(['avoir', [15, 2.85, 17.85], juste]);
    }
    // Des frais de reprise gardés par le fournisseur : l'avoir garde ses signes entre ses lignes.
    const mele = examen(piece([['Retour pompe', '-1', '80.000', '-80.000', '19'], ['Frais de reprise', '1', '12.000', '12.000', '19']], { nature: 'avoir', totalHT: '-68.000', totalTVA: '-12.920', totalTTC: '-80.920' }));
    expect([totaux(mele), mele.calcul.juste]).toEqual([[68, 12.92, 80.92], true]);
  });

  it('le timbre lu aussi comme une ligne ne se compte qu\'une fois, et ne s\'ajoute au total que si la pièce le prouve', () => {
    const ticket = piece([['Courses', '1', '45.400', '45.400', '19'], ['Timbre fiscal', '1', '0.100', '0.100']], { nature: 'ticket', timbre: '0.100', totalTTC: '45.500',
      doutes: [{ champ: 'prixUnitaire', ligne: 1, valeurs: ['45.400', '46.400'], raison: 'floue' }] });
    const e = examen(ticket);
    expect([totaux(e)[2], e.calcul.juste, e.prep.lines.map((l) => l.label)]).toEqual([45.5, true, ['Courses']]);
    const forfait = examen(piece([['Timbre', '1', '1.000', '1.000', '0'], ['Pose', '1', '100.000', '100.000', '0']], { timbre: '1.000', totalTTC: '101.000' }));
    expect([totaux(forfait)[2], forfait.calcul.juste]).toEqual([101, true]);
    // Une lecture gardée dans la pile avec sa ligne de timbre : le doute de la ligne suivante suit sa ligne.
    const brut = { ...propositionDeLIA(piece([['Pose', '1', '100.000', '100.000', '0']], { timbre: '1.000', totalTTC: '101.000' })).lecture.brut };
    brut.lignes = [{ label: 'Droit de timbre', qty: '1', prix: '1.000', remise: null, taux: null, total: '1.000' }, ...brut.lignes];
    const pile = C.examenLecture({ moteur: 'ia', brut, doutes: [{ champ: 'prixUnitaire', ligne: 1, valeurs: ['100.000', '160.000'], raison: '' }] }, {}, { suppliers: [], company: SOCIETE }, '2026-12-23');
    expect([totaux(pile)[2], pile.prep.lines.length, pile.doutes.map((d) => d.ligne)]).toEqual([101, 1, [0]]);
    // « Dont timbre 0,100 », déjà dans les lignes : rien ne prouve un total de 45,600. Le total imprimé reste, et l'écart se dit.
    const dont = examen(piece([['Courses', '1', '45.500', '45.500', '19']], { nature: 'ticket', timbre: '0.100', totalTTC: '45.500' }));
    expect(dont.calcul).toMatchObject({ juste: false, lu: { total: '45.500' }, ecarts: [{ quoi: 'total', lu: 45.5, calcule: 45.6, timbre: 0.1 }] });
    // Vidé d'un geste (« Timbre et frais » à zéro), l'écart s'éteint.
    expect(C.controleLecture({ currency: 'DT', fees: 0, lines: dont.prep.lines }, dont.calcul.lu, SOCIETE).juste).toBe(true);
    // Un carnet de timbres au prix du timbre fiscal reste un article.
    expect(examen(piece([['Timbres-poste', '1', '1.000', '1.000', '0'], ['Papier', '1', '9.000', '9.000', '0']], { timbre: '1.000', totalTTC: '11.000' })).prep.lines.length).toBe(2);
    // Un « Total TTC » écrit avant le timbre : la phrase nomme les deux montants, elle ne prête pas leur somme à la pièce.
    const avant = propositionDeLIA(piece([['Papier', '1', '100.000', '100.000', '19']], { totalHT: '100.000', totalTVA: '19.000', totalTTC: '119.000', timbre: '1.000' }));
    expect((rendreTout(avant.remarques, 'fr') as string[])[0]).toBe('Recompté depuis les montants lus, le total fait 120,000\u00a0DT : le total TTC de la pièce, 119,000\u00a0DT, plus son timbre de 1,000\u00a0DT.');
  });

  it('une remise en pied, le hors taxes écrit avant elle ou lu de travers : le total de la pièce reste le sien', () => {
    const remise = piece([['Carrelage', '1', '100.000', '100.000', '19']], { remiseTotale: '10.000', totalHT: '100.000', totalTVA: '17.100', timbre: '1.000', totalTTC: '108.100' });
    expect([examen(remise).calcul.juste, totaux(examen(remise))]).toEqual([true, [90, 17.1, 108.1]]);
    expect(totaux(examen({ ...remise, remiseTotale: '-10.000' }))).toEqual([90, 17.1, 108.1]);
    const travers = examen(piece([['Carrelage', '1', '100.000', '100.000', '19']], { totalHT: '180.000', totalTVA: '19.000', timbre: '1.000', totalTTC: '120.000' }));
    expect(totaux(travers)).toEqual([100, 19, 120]);
    expect(travers.calcul.ecarts).toEqual([{ quoi: 'ht', lu: 180, calcule: 100 }]);
  });

  it('un prix mal lu de quelques centimes n\'est pas un arrondi : rien ne s\'étale sur les autres lignes, et le doute se dit', () => {
    const dix = (prix: string, faux: string, t: string): L[] => Array.from({ length: 10 }, (_, i) => [`Article ${i + 1}`, '1', i === 4 ? faux : prix, null, t]);
    for (const [r, devise, ecart] of [
      [piece(dix('9.99', '9.94', '0'), { devise: 'EUR', totalHT: '99.90', totalTTC: '99.90', netAPayer: '99.90' }), 'EUR', { quoi: 'total', lu: 99.9, calcule: 99.85 }],
      [piece(dix('9.99', '9.94', '0'), { devise: 'EUR', totalTTC: '99.90' }), 'EUR', { quoi: 'total', lu: 99.9, calcule: 99.85 }],
      [piece(dix('9.99', '9.94', '19'), { devise: 'EUR', totalHT: '99.90', totalTVA: '18.98', totalTTC: '118.88' }), 'EUR', { quoi: 'total', lu: 118.88, calcule: 118.84 }],
      [piece(dix('9.99', '9.94', '19'), { devise: 'EUR', totalTTC: '118.88' }), 'EUR', { quoi: 'total', lu: 118.88, calcule: 118.84 }],
      [piece(dix('9.990', '9.985', '0'), { totalHT: '99.900', totalTTC: '99.900' }), 'DT', { quoi: 'total', lu: 99.9, calcule: 99.895 }],
    ] as const) {
      const e = examen(r);
      expect(e.prep.lines.map((l) => l.unitPrice), JSON.stringify(ecart)).toEqual(dix('9.99', '9.94', '0').map((_, i) => (i === 4 ? (devise === 'DT' ? 9.985 : 9.94) : 9.99)));
      expect(e.calcul.juste).toBe(false);
      expect(e.calcul.ecarts[0]).toEqual(ecart);
    }
    // La vraie pièce, elle, tombe juste ; sa TVA comptée ligne par ligne (19,00) aussi, au centime d'arrondi près.
    expect(examen(piece(dix('9.99', '9.99', '19'), { devise: 'EUR', totalHT: '99.90', totalTVA: '18.98', totalTTC: '118.88' })).calcul.juste).toBe(true);
    expect(examen(piece(dix('9.99', '9.99', '19'), { devise: 'EUR', totalHT: '99.90', totalTVA: '19.00', totalTTC: '118.90' })).calcul.juste).toBe(true);
  });

  it('un seul taux au pied, qui ne couvre pas toute la pièce : la base désigne les lignes taxées, chacune se tranche', () => {
    const r = piece([['Tuiles', '10', '10.000', '100.000'], ['Transport', '1', '30.000', '30.000']], { totalHT: '130.000', totalTVA: '19.000', tvas: [{ taux: '19', base: '100.000', montant: '19.000' }], timbre: '1.000', totalTTC: '150.000', netAPayer: '150.000' });
    const e = examen(r);
    expect([totaux(e), e.calcul.juste, e.prep.lines.map((l) => l.vatRate)]).toEqual([[130, 19, 150], true, [19, 0]]);
    expect(e.doutes.map((d) => [d.cle, d.ouvert, d.valeurs])).toEqual([
      ['taux:0', true, [{ valeur: '0', juste: false }, { valeur: '19', juste: true }]], ['taux:1', true, [{ valeur: '0', juste: true }, { valeur: '19', juste: false }]]]);
    expect(examen(r, { 'taux:0': '19', 'taux:1': '0' }).doutes.map((d) => d.ouvert)).toEqual([false, false]);
    expect(rendreTout(propositionDeLIA(r).remarques, 'fr')).toContain('La pièce écrit sa TVA au pied, pas sur chaque ligne : choisis le taux des lignes qui ne le portent pas avant de valider.');
    // La base couvre toute la pièce : rien ne se demande, comme avant.
    expect(examen({ ...r, totalTVA: '24.700', tvas: [{ taux: '19', base: '130.000', montant: '24.700' }], totalTTC: '155.700', netAPayer: '155.700' }).doutes).toEqual([]);
  });

  it('la FODEC d\'une pièce à deux taux entre dans la base que la pièce imprime', () => {
    const e = examen(piece([['Carton', '1', '1000.000', '1000.000', '19'], ['Livre', '1', '100.000', '100.000', '7']], { totalHT: '1100.000', fodec: '10.000', totalTVA: '198.900', tvas: [{ taux: '19', base: '1010.000', montant: '191.900' }, { taux: '7', base: '100.000', montant: '7.000' }], timbre: '1.000', totalTTC: '1309.900', netAPayer: '1309.900' }));
    expect([totaux(e), e.calcul.juste, e.prep.lines.map((l) => [l.label, l.vatRate])]).toEqual([[1110, 198.9, 1309.9], true, [['Carton', 19], ['Livre', 7], ['FODEC', 19]]]);
  });

  it('un bon de réduction sur un ticket en TTC : le total tombe au millime, l\'écart que le moteur ne tient pas va à une autre ligne', () => {
    const e = examen(piece([['Casque', '1', '1752.895', '1752.895', '7'], ['Remise fidélité', '1', '-35.058', '-35.058', '7']], { nature: 'ticket', totalTTC: '1717.837' }));
    expect([e.calcul.base, totaux(e)[2], e.calcul.juste]).toEqual(['TTC', 1717.837, true]);
    // Ce que la pièce écrit se montre tel quel.
    expect(e.calcul.lignes[0]?.ecrit).toEqual({ prix: '1752.895', total: '1752.895' });
  });

  // (1.390.488) Une facture d'usine imprime des dollars au millième ; l'achat, lui, se compte au centime. Le reste, plus petit qu'un centime, n'est à aucune ligne :
  // il se dit. Une lecture prend quelques millièmes de seconde : `vm` la chronomètre.
  const chrono = (r: ReponseIA) => vm.runInNewContext('examen(r)', { examen, r }, { timeout: 5_000 }) as Examen;
  it('des dollars et des euros imprimés au millième : la pièce se lit, et dit son arrondi', () => {
    const pompe = (devise: ReponseIA['devise']) => piece([['Pompe', '7', '12.345', '86.415', '19']], { devise, totalHT: '86.415', totalTVA: '16.419', totalTTC: '102.834' });
    for (const devise of ['EUR', 'USD'] as const) {
      const e = chrono(pompe(devise));
      expect([devise, e.calcul.juste, e.calcul.ecarts, Math.abs(e.calcul.arrondi) < 0.01, e.prep.lines.map((l) => [l.qty, l.unitPrice])]).toEqual([devise, true, [], true, [[7, 12.345]]]);
    }
    // En dinars, la même tombe au millime.
    expect(chrono(pompe('TND')).calcul).toMatchObject({ juste: true, arrondi: 0 });
  });

  it('trois mille pièces dans toutes les monnaies, à zéro, deux, trois ou quatre décimales, complètes ou non : chacune se lit aussi vite', () => {
    let g = 20261230;
    const rnd = () => { g = (g * 1_103_515_245 + 12_345) % 2_147_483_648; return g / 2_147_483_648; }, un = <T,>(l: readonly T[]) => l[Math.floor(rnd() * l.length)] as T, peut = <T,>(p: number, v: T) => (rnd() < p ? v : null);
    for (let i = 0; i < 3_000; i++) {
      const dec = un([0, 2, 3, 4]), taux = un([['19'], ['19', '7'], [null], ['19', null]] as const);
      const lignes: L[] = Array.from({ length: un([0, 1, 2, 3, 8, 30]) }, () => {
        const q = peut(0.9, un(['1', '7', '12', '3.125', '-2'])), pu = peut(0.9, (rnd() * 500).toFixed(dec));
        return ['L', q ?? '', pu, peut(0.8, ((Number(q ?? 1) * Number(pu ?? 9)) * (rnd() < 0.9 ? 1 : 1.1)).toFixed(dec)), un(taux) ?? undefined, peut(0.1, '5') ?? undefined] as L;
      });
      const ht = lignes.reduce((s, l) => s + Number(l[3] ?? 0), 0), tva = lignes.reduce((s, l) => s + Number(l[3] ?? 0) * Number(l[4] ?? 0) / 100, 0);
      chrono(piece(lignes, { devise: un(['TND', 'EUR', 'USD', 'GBP', 'CHF']), nature: un(['facture', 'avoir', 'ticket']), prixLignes: un(['', 'HT', 'TTC']), totalHT: peut(0.8, ht.toFixed(dec)), totalTVA: peut(0.7, tva.toFixed(dec)), timbre: peut(0.3, '1.000'),
        remiseTotale: peut(0.1, '3.5'), fodec: peut(0.1, (ht / 100).toFixed(dec)), totalTTC: peut(0.8, (ht + tva).toFixed(dec)), netAPayer: peut(0.3, (ht + tva).toFixed(dec)) }));
    }
  }, 60_000);

  // Le tirage : des pièces HT et TTC, d'un à soixante lignes, un ou plusieurs taux, timbre ou non, un à trois totaux lus. La
  // base des prix se retrouve toujours, et l'achat tombe au millime sur le total de la pièce, sur les deux moteurs.
  it('six mille pièces au hasard : la bonne base à chaque fois, et le total au millime', () => {
    let g = 20261223;
    const rnd = () => { g = (g * 1_103_515_245 + 12_345) % 2_147_483_648; return g / 2_147_483_648; };
    const ent = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
    const f3 = (n: number) => (n / 1000).toFixed(3);
    const faux: string[] = [];
    for (let i = 0; i < 6_000; i++) {
      const ttc = rnd() < 0.5, taux = ([[19], [19, 7], [19, 13, 7], [0, 19]] as const)[ent(0, 3)] ?? [19];
      const par = new Map<number, number>();
      const lignes: L[] = Array.from({ length: i % 10 === 0 ? ent(30, 60) : ent(1, 12) }, (_, k) => {
        const q = ent(1, 30), pu = ent(100, 90_000), t = taux[ent(0, taux.length - 1)] ?? 19;
        par.set(t, (par.get(t) ?? 0) + q * pu);
        return [`L${k}`, String(q), f3(pu), rnd() < 0.8 ? f3(q * pu) : null, String(t)];
      });
      let ht = 0, tva = 0;
      const tvas: { taux: string; base: string; montant: string }[] = [];
      for (const [t, s] of par) { const h = ttc ? Math.round(s * 100 / (100 + t)) : s, v = ttc ? s - h : Math.round(h * t / 100); ht += h; tva += v; if (t) tvas.push({ taux: String(t), base: f3(h), montant: f3(v) }); }
      const timbre = rnd() < 0.5 ? 1000 : 0, lus = ent(0, 2), total = ht + tva + timbre;
      const e = examen(piece(lignes, { timbre: timbre ? f3(timbre) : null, totalHT: lus > 0 ? f3(ht) : null, totalTVA: lus > 1 ? f3(tva) : null, tvas: lus > 1 ? tvas : [], totalTTC: f3(total) }));
      if (entier(totaux(e)[2] ?? 0, 3) !== BigInt(total) || e.calcul.juste !== true || (tva > 0 && e.calcul.base !== (ttc ? 'TTC' : 'HT'))) faux.push(`${i} ${e.calcul.base} ${totaux(e)[2]} ${total}`);
    }
    expect(faux).toEqual([]);
  }, 60_000);
});
