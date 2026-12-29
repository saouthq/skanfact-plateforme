// (1.390.453, l'écran « Coût de revient de l'arrivage ») Ce qu'un importateur paie à la douane, dans les deux moteurs : ses droits et taxes
// (un coût), sa TVA recopiée de la déclaration (jamais recalculée, jamais un coût quand elle se récupère), et l'avance d'impôt (payée avec
// le reste, à son compte, ni coût ni TVA). Une pièce ordinaire, elle, garde ses montants d'avant au millime.
import { describe, expect, it } from 'vitest';
import { TND } from '../../moteur/argent.ts';
import { calculerAchat, ecritureDAchat, type Achat, type LigneAchat, type NatureAchat } from '../../moteur/achats.ts';
import { achatAuHasard, convertirAchat, type AchatV10 } from './v10-achats.ts';
import { ecranDeLaPlateforme, hasard } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const societe = { ...C.DEFAULT_COMPANY, currency: 'DT', regimeTva: 'reel' };
const COMPTES = { fournisseurs: '401', charges: '606', achatsStock: '607', immobilisations: '22', fraisAccessoires: '608', tvaDeductible: '4366', avancesFournisseurs: '409',
  gainsChange: '755', pertesChange: '655', retenueOperee: '4352', impots: '434' };

// La quittance : 7 212,000 de droits et taxes, 7 638,000 de TVA, 4 783,800 d'avance d'impôt ; et, sur la même pièce, le travail du transitaire.
type Cas = { kind?: string; tva?: boolean; taux?: number; seuil?: number; honoraires?: boolean };
const pieceEcran = ({ kind = 'facture', tva = true, taux = 0, seuil, honoraires = false }: Cas = {}) => ({ id: 'q1', number: 'IM4-118204', kind, date: '2026-12-10', currency: 'DT', exchangeRate: 1, supplierId: 'douane',
  tvaRecuperable: tva, withholdingRate: taux, ...(seuil ? { seuilRetenue: seuil } : {}), fees: 0, avanceImpot: 4783.8, payments: [] as unknown[], lines: [
    { label: 'Droits de douane', qty: 1, unitPrice: 7212, vatRate: 0, destination: 'charge', douane: 'droits' },
    { label: 'TVA à la douane', qty: 1, unitPrice: 0, vatRate: 19, destination: 'charge', douane: 'tva', tvaDouane: 7638 },
    ...(honoraires ? [{ label: 'Transitaire', qty: 1, unitPrice: 680, vatRate: 19, destination: 'charge' }] : []),
  ] });
const pieceServeur = ({ kind = 'facture', tva = true, taux = 0, seuil, honoraires = false }: Cas = {}): Achat => ({ nature: kind as NatureAchat, devise: TND, tvaRecuperable: tva, tauxRetenue: BigInt(taux * 10_000),
  seuilRetenue: seuil ? BigInt(seuil * 1000) : null, avanceImpot: 4_783_800n, lignes: [
    { quantite: 1000n, prixUnitaire: 7_212_000_000n, tauxTva: 0n, destination: 'charge', douane: 'droits' },
    { quantite: 1000n, prixUnitaire: 0n, tauxTva: 190_000n, destination: 'charge', douane: 'tva', tvaDouane: 7_638_000n },
    ...(honoraires ? [{ quantite: 1000n, prixUnitaire: 680_000_000n, tauxTva: 190_000n, destination: 'charge' } as LigneAchat] : []),
  ] });
const deux = (cas?: Cas) => {
  const e = C.purchaseTotals(pieceEcran(cas), societe), s = calculerAchat(pieceServeur(cas), TND);
  const m = (v: number) => BigInt(Math.round(v * 1000));
  expect([e.totalHT, e.totalVAT, e.deductibleVAT, e.fees, e.avanceImpot, e.totalTTC, e.withholding, e.netToPay].map(m))
    .toEqual([s.totalHT, s.totalTVA, s.tvaDeductible, s.frais, s.avanceImpot, s.totalTTC, s.retenue, s.netAPayer]);
  expect([e.base.cout.charge, e.base.avanceImpot, e.base.avance, e.base.totalTTC].map(m)).toEqual([s.base.cout.charge, s.base.avanceImpot, s.base.avance, s.base.totalTTC]);
  return { e, s };
};

describe('ce qui se paie à la douane, dans les deux moteurs', () => {
  it('la TVA est celle de la déclaration, l\'avance d\'impôt se paie sans rien coûter', () => {
    const { e } = deux();
    expect([e.totalHT, e.totalVAT, e.deductibleVAT, e.avanceImpot, e.totalTTC]).toEqual([7212, 7638, 7638, 4783.8, 19633.8]);
    // Le coût de la marchandise ne prend que les droits et taxes.
    expect([C.coutAchat(e), e.base.cout.charge]).toEqual([7212, 7212]);
  });
  it('sans récupération de TVA, elle entre dans le coût ; l\'avance d\'impôt, jamais', () => {
    const { e } = deux({ tva: false });
    expect([e.deductibleVAT, C.coutAchat(e), e.avanceImpot, e.totalTTC]).toEqual([0, 14850, 4783.8, 19633.8]);
  });
  it('la retenue à la source ne regarde que le travail du transitaire, pas ce qu\'il a payé à la douane', () => {
    // 809,200 TTC d'honoraires à 1,5 % ; et sous un seuil de 1 000, rien (la pièce entière, elle, passe 20 000).
    expect(deux({ honoraires: true, taux: 1.5 }).e.withholding).toBe(12.138);
    expect(deux({ honoraires: true, taux: 1.5, seuil: 1000 }).e.withholding).toBe(0);
    expect(deux({ taux: 1.5 }).e.withholding).toBe(0);
  });
  it('l\'attestation et l\'état annuel donnent l\'assiette sans la douane', () => {
    const p = { ...pieceEcran({ honoraires: true, taux: 1.5 }), payments: [{ id: 'r', date: '2026-12-12', amount: 20430.862 }] };
    const data = { company: societe, purchases: [p], suppliers: [{ id: 'douane', name: 'Transit Radès' }], documents: [], employees: [], payslips: [] };
    expect(C.assietteRetenueAchat(p, societe, data)).toBe(809.2);
    expect(C.employerAnnual(data, 2026, societe).held.map((x: Obj) => [x.base, x.amount])).toEqual([[809.2, 12.138]]);
  });
  it('l\'écriture : la charge, la TVA, l\'avance d\'impôt à son compte, et la dette entière', () => {
    const attendu = ['606 7212000 0', '434 4783800 0', '4366 7638000 0', '401 0 19633800'];
    const a = pieceServeur();
    expect(ecritureDAchat(calculerAchat(a, TND), a, TND, COMPTES).lignes.map((l) => `${l.compte} ${l.debit} ${l.credit}`)).toEqual(attendu);
    const lignes = C.journalEntries({ company: societe, purchases: [pieceEcran()], suppliers: [{ id: 'douane', name: 'Recette des douanes' }], documents: [] }, societe, {}, { achats: true }) as Obj[];
    // Les lignes de la pièce : passé le 31 décembre, le journal porte aussi l'ouverture de l'année suivante.
    expect(lignes.filter((l) => l.date === '2026-12-10').map((l) => `${l.account} ${Math.round(l.debit * 1000)} ${Math.round(l.credit * 1000)}`)).toEqual(attendu);
    // Un avoir (la douane rend le trop-perçu) écrit tout à l'envers.
    const b = pieceServeur({ kind: 'avoir' });
    expect(ecritureDAchat(calculerAchat(b, TND), b, TND, COMPTES).lignes.map((l) => `${l.compte} ${l.debit} ${l.credit}`)).toEqual(['606 0 7212000', '434 0 4783800', '4366 0 7638000', '401 19633800 0']);
  });
  it('la TVA du mois la compte avec les autres et sait ce qui a été payé à la douane ; l\'année additionne les avances d\'impôt', () => {
    const avoir = { ...pieceEcran({ kind: 'avoir' }), id: 'q2', date: '2026-12-20', avanceImpot: 1000 };
    const data = { company: societe, purchases: [pieceEcran({ honoraires: true }), { ...pieceEcran(), id: 'q3', date: '2025-12-31' }], suppliers: [], documents: [] };
    const mois = { from: '2026-12-01', to: '2026-12-31' };
    expect(C.vatReturn(data, societe, mois)).toMatchObject({ deductible: 7767.2, payeeALaDouane: 7638, collected: 0, carryOut: 7767.2 });
    expect(C.purchaseJournal(data, societe, mois)[0]).toMatchObject({ ht: 7892, tva: 7767.2, fees: 0, avanceImpot: 4783.8, ttc: 20443 });
    expect([C.avancesDImpot(data, 2026), C.avancesDImpot(data, 2025), C.avancesDImpot({ ...data, purchases: [...data.purchases, avoir] }, 2026)]).toEqual([4783.8, 4783.8, 3783.8]);
  });
  it('une pièce ordinaire n\'a rien de la douane : deux mille achats au hasard, au millime dans les deux moteurs', () => {
    const h = hasard(453);
    for (let i = 0; i < 2000; i++) {
      const p = achatAuHasard(h) as AchatV10, a = convertirAchat(p, societe);
      if (typeof a === 'string') continue;
      const e = C.purchaseTotals(p, societe), s = calculerAchat(a, TND), d = 10 ** (a.devise.decimales);
      expect([Math.round(e.totalTTC * d), Math.round(e.withholding * d), e.avanceImpot, e.aLaDouane], JSON.stringify(p)).toEqual([Number(s.totalTTC), Number(s.retenue), 0, 0]);
    }
  });
});
