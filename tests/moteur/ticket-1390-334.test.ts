// (1.390.334, essai comptable T18) Une dépense saisie par ce qu'on a payé : le ticket fait foi. 70,000 payés à 19 % : aucun
// hors taxes ne tombe juste (58,823 → 69,999 ; 58,824 → 70,001), et SkanFact sortait 70,001 de la caisse. La ligne garde le
// TTC du ticket (`ttcTicket`) : la TVA est ce qui reste, 11,176. Deux chemins, un chiffre : le moteur de l'écran
// (`purchaseTotals`) et celui du serveur (`calculerAchat`) disent la même chose ; une ligne changée depuis (l'écart dépasse
// celui d'un arrondi) revient au calcul, dans les deux.
import { describe, expect, it } from 'vitest';
import { TND } from '../../moteur/argent.ts';
import { calculerAchat } from '../../moteur/achats.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const societe = { ...C.DEFAULT_COMPANY, currency: 'DT', regimeTva: 'reel' };

const ecran = (unitPrice: number, ttcTicket: number | undefined, vatRate = 19, qty = 1) => {
  const t = C.purchaseTotals({ kind: 'depense', currency: 'DT', fees: 0, withholdingRate: 0, lines: [{ label: 'Carburant', qty, unitPrice, vatRate, destination: 'charge', deductible: true, ...(ttcTicket === undefined ? {} : { ttcTicket }) }] }, societe);
  return [t.totalHT, t.totalVAT, t.totalTTC];
};
const serveur = (prix: bigint, ttcTicket: bigint | null, taux = 190_000n, quantite = 1000n) => {
  const t = calculerAchat({ nature: 'depense', devise: TND, tvaRecuperable: true, lignes: [{ quantite, prixUnitaire: prix, tauxTva: taux, ttcTicket }] }, TND);
  return [t.totalHT, t.totalTVA, t.totalTTC];
};

describe('le ticket fait foi : la TVA d\'une dépense est ce qui reste de ce qu\'on a payé', () => {
  it('70,000 payés à 19 % : 58,824 + 11,176, dans les deux moteurs', () => {
    expect(ecran(58.824, 70)).toEqual([58.824, 11.176, 70]);
    expect(serveur(58_824_000n, 70_000n)).toEqual([58_824n, 11_176n, 70_000n]);
    // Sans le ticket, le calcul d'avant (le hors taxes fois le taux).
    expect(ecran(58.824, undefined)).toEqual([58.824, 11.177, 70.001]);
    expect(serveur(58_824_000n, null)).toEqual([58_824n, 11_177n, 70_001n]);
  });
  it('une ligne changée depuis revient au calcul : l\'écart n\'est plus celui d\'un arrondi', () => {
    // La quantité passée à 2 : 117,648 hors taxes ; le ticket de 70,000 ne dit plus rien.
    expect(ecran(58.824, 70, 19, 2)).toEqual([117.648, 22.353, 140.001]);
    expect(serveur(58_824_000n, 70_000n, 190_000n, 2000n)).toEqual([117_648n, 22_353n, 140_001n]);
    // Le prix retapé à 50,000 sous un ticket de 70,000 : le reste (20,000) n'est pas une TVA, c'est 9,500.
    expect(ecran(50, 70)).toEqual([50, 9.5, 59.5]);
    expect(serveur(50_000_000n, 70_000n)).toEqual([50_000n, 9_500n, 59_500n]);
    // Un taux nul : pas de TVA, quel que soit le ticket.
    expect(ecran(70, 70.002, 0)).toEqual([70, 0, 70]);
    expect(serveur(70_000_000n, 70_002n, 0n)).toEqual([70_000n, 0n, 70_000n]);
  });
});
