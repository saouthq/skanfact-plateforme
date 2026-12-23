// (1.390.295) « Importer avec l'IA » : les lignes que le serveur a lues et recomptées deviennent des achats (core-2.js,
// planImportAchats et appliquerImportAchats). Ce qui est garanti :
//   - un achat déjà saisi (même fournisseur, même numéro) ne s'importe pas une seconde fois : sa TVA compterait deux fois ;
//   - le taux de TVA se déduit du hors-taxes et de la TVA s'il tombe sur un taux connu ; sinon 0 et la ligne est à vérifier ;
//     seul le TTC connu : à vérifier aussi (jamais un taux inventé) ;
//   - un mois clôturé, une date à venir, la même pièce deux fois dans le fichier : à vérifier ;
//   - un fournisseur se reconnaît au matricule, puis au nom ; sinon il se crée UNE fois, même s'il porte plusieurs lignes ;
//   - un avoir (TTC négatif) devient un avoir, aux montants positifs ;
//   - « payé » ne règle un achat que depuis le compte choisi, à la date du paiement lue.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = Record<string, unknown>;
type Plan = { lignes: { ou: string; statut: string; raisons: string[]; achat: Record<string, any>; fournisseur: string; fournisseurNeuf: boolean; jumeau: string }[]; fournisseursNeufs: { name: string; matricule: string }[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
const core = ecranDeLaPlateforme('core.js') as {
  planImportAchats: (p: unknown, data: unknown, company: unknown, jour: string) => Plan;
  appliquerImportAchats: (data: any, plan: Plan, choisis: number[], o?: { compte?: string; toutPaye?: boolean }) => { fournisseurs: string[]; achats: string[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
  purchaseTotals: (a: unknown, c: unknown) => { totalTTC: number; netToPay: number };
};

const ligne = (x: Ligne): Ligne => ({ ou: 'Achats!2', date: '2026-10-01', fournisseur: '', matricule: '', numero: '', objet: '', echeance: null, ht: null, tva: null, timbre: null, ttc: null, paye: null, payeLe: null, doutes: [], ...x });
const company = { currency: 'TND', name: 'Quincaillerie Amira' };
const donnees = () => ({
  company, closedUntil: '2026-08-31',
  accounts: [{ id: 'biat', name: 'BIAT', kind: 'banque' }, { id: 'caisse', name: 'Caisse', kind: 'caisse' }],
  suppliers: [{ id: 's-global', name: 'Ste Global Quincaillerie', matricule: '1234567A/M/000' }, { id: 's-glacon', name: 'Le Glaçon', matricule: '' }],
  purchases: [{ id: 'p-deja', kind: 'facture', supplierId: 's-glacon', number: 'FA-12', date: '2026-09-20', lines: [], payments: [] }],
});

describe('les lignes lues deviennent des achats', () => {
  it('le plan : neuf, déjà saisi, à vérifier — chacun avec sa raison', () => {
    const lignes = [
      ligne({ fournisseur: 'STE GLOBAL', matricule: '1234567/A/M/000', numero: 'F-881', ht: '225.020', tva: '42.756', timbre: '1.000', ttc: '268.776' }),
      ligne({ ou: 'Achats!3', fournisseur: 'le glaçon', numero: 'fa-12', ht: '100.000', tva: '19.000', ttc: '119.000' }),
      ligne({ ou: 'Achats!4', fournisseur: 'Fontana Events', numero: '77', ht: '1000.000', tva: '150.000', ttc: '1150.000' }),
      ligne({ ou: 'Achats!5', fournisseur: 'Fontana Events', numero: '78', ttc: '595.000' }),
      ligne({ ou: 'Achats!6', date: '2026-08-15', fournisseur: 'SKA', numero: '9', ht: '10.000', tva: '0.700', ttc: '10.700' }),
      ligne({ ou: 'Achats!7', date: '2027-02-01', fournisseur: 'SKA', numero: '10', ht: '10.000', tva: '1.300', ttc: '11.300' }),
      ligne({ ou: 'Achats!8', fournisseur: 'SKA', numero: '10', ht: '-50.000', tva: '-9.500', ttc: '-59.500' }),
      ligne({ ou: 'Achats!9', fournisseur: 'SKA', numero: '11', ht: '10.000', tva: '1.300', ttc: '11.300' }),
      ligne({ ou: 'Achats!10', fournisseur: 'SKA', numero: '11', ht: '10.000', tva: '1.300', ttc: '11.300', doutes: ['payé ? (« bof »)'] }),
    ];
    const p = core.planImportAchats({ lignes }, donnees(), company, '2026-12-16');
    expect(p.lignes.map((l) => [l.ou, l.statut, l.raisons, l.achat.supplierId, l.achat.kind, l.achat.lines[0].vatRate, l.achat.lines[0].unitPrice, l.achat.fees])).toEqual([
      // Reconnu au matricule (écrit autrement) ; 19 % : la TVA calculée (42,754) diffère de deux millimes, ça se dit.
      ['Achats!2', 'verifier', ['à 19 %, la TVA fait 42,754 ; le fichier dit 42,756'], 's-global', 'facture', 19, 225.02, 1],
      // Le même numéro chez le même fournisseur (la casse n'y fait rien) : déjà saisi.
      ['Achats!3', 'deja', [], 's-glacon', 'facture', 19, 100, 0],
      // 150 de TVA sur 1 000 : 15 %, aucun taux connu.
      ['Achats!4', 'verifier', ['la TVA (150,000) ne tombe sur aucun taux (0, 7, 13 ou 19 %) du hors taxes'], '', 'facture', 0, 1000, 0],
      ['Achats!5', 'verifier', ['seul le TTC est connu : choisis le taux de TVA'], '', 'facture', 0, 595, 0],
      ['Achats!6', 'verifier', ['son mois est clôturé'], '', 'facture', 7, 10, 0],
      ['Achats!7', 'verifier', ['sa date est à venir'], '', 'facture', 13, 10, 0],
      // Un avoir au même numéro qu'une facture : une autre série, pas un doublon ; ses montants en positif.
      ['Achats!8', 'nouveau', [], '', 'avoir', 19, 50, 0],
      ['Achats!9', 'nouveau', [], '', 'facture', 13, 10, 0],
      ['Achats!10', 'verifier', ['payé ? (« bof »)', 'la même pièce est deux fois dans le fichier'], '', 'facture', 13, 10, 0],
    ]);
    expect(p.lignes[1]?.jumeau).toBe('p-deja');
    expect(p.fournisseursNeufs).toEqual([{ name: 'Fontana Events', matricule: '' }, { name: 'SKA', matricule: '' }]);
  });

  // (1.390.387) Le plan regarde l'achat qu'il va créer : HT 100,000 et TTC 119,000 entraient à 100,000, cochés d'office ; un
  // classeur qui n'a que le hors taxes s'importait tout entier à 0 % de TVA, sans un mot.
  it('sans colonne de TVA : le TTC écrit la donne ; le hors taxes seul demande son taux ; un total qui ne tombe pas se dit', () => {
    const F = { fournisseur: 'SKA', ttcEcrit: true };
    const lignes = [
      ligne({ ...F, numero: '1', ht: '100.000', ttc: '119.000' }),
      ligne({ ...F, numero: '2', ht: '100.000', timbre: '1.000', ttc: '108.000' }),
      // Un TTC écrit égal au hors taxes : une vraie facture sans TVA, rien à vérifier.
      ligne({ ...F, numero: '3', ht: '100.000', ttc: '100.000' }),
      ligne({ ...F, numero: '4', ht: '100.000', ttc: '100.000', ttcEcrit: false }),
      ligne({ ...F, numero: '5', ht: '100.000', ttc: '125.000' }),
      ligne({ ...F, numero: '6', ht: '100.000', tva: '19.000', timbre: '1.000', ttc: '119.000' }),
    ];
    const dit = (societe: unknown) => core.planImportAchats({ lignes }, donnees(), societe, '2026-12-16').lignes.map((l) => [l.statut, l.raisons, l.achat.lines[0].vatRate, core.purchaseTotals(l.achat, societe).totalTTC]);
    expect(dit(company)).toEqual([
      ['nouveau', [], 19, 119],
      ['nouveau', [], 7, 108],
      ['nouveau', [], 0, 100],
      ['verifier', ['la TVA n\'est pas dans le fichier : choisis le taux'], 0, 100],
      ['verifier', ['la TVA (25,000) ne tombe sur aucun taux (0, 7, 13 ou 19 %) du hors taxes'], 0, 100],
      ['verifier', ['l\'achat ferait 120,000, le fichier dit 119,000'], 19, 120],
    ]);
    // Une entreprise qui ne récupère pas la TVA : son registre n'a que des montants payés, rien n'est à choisir.
    expect(dit({ ...company, taxRegime: 'forfaitaire' })[3]?.[0]).toBe('nouveau');
  });

  it('écrire : chaque fournisseur neuf une fois, un achat par ligne cochée, un déjà saisi jamais ; payé depuis le compte choisi', () => {
    const data = donnees();
    const lignes = [
      ligne({ fournisseur: 'Fontana Events', numero: '77', ht: '1000.000', tva: '190.000', timbre: '1.000', ttc: '1191.000', paye: true, payeLe: '2026-10-12' }),
      ligne({ ou: 'Achats!3', fournisseur: 'Fontana Events', numero: '78', ht: '100.000', tva: '19.000', ttc: '119.000', paye: true }),
      ligne({ ou: 'Achats!4', fournisseur: 'le glaçon', numero: 'FA-12', ht: '100.000', tva: '19.000', ttc: '119.000' }),
    ];
    const plan = core.planImportAchats({ lignes }, data, company, '2026-12-16');
    const crees = core.appliquerImportAchats(data, plan, [0, 1, 2], { compte: 'biat' });
    expect(crees.fournisseurs).toHaveLength(1);
    expect(crees.achats).toHaveLength(2);
    const fontana = data.suppliers.find((s) => s.name === 'Fontana Events');
    const neufs = data.purchases.filter((a) => crees.achats.includes(a.id)) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(neufs.every((a) => a.supplierId === fontana?.id)).toBe(true);
    expect(neufs.map((a) => [a.number, core.purchaseTotals(a, company).totalTTC, a.payments.map((r: any) => [r.date, r.amount, r.method, r.accountId])])).toEqual([ // eslint-disable-line @typescript-eslint/no-explicit-any
      ['77', 1191, [['2026-10-12', 1191, 'virement', 'biat']]],
      ['78', 119, [['2026-10-01', 119, 'virement', 'biat']]],
    ]);
    // Sans compte choisi, rien ne se règle : la trésorerie ne bouge pas d'un paiement qu'on n'a pas situé.
    const autre = donnees();
    core.appliquerImportAchats(autre, core.planImportAchats({ lignes }, autre, company, '2026-12-16'), [0]);
    expect((autre.purchases.at(-1) as any).payments).toEqual([]); // eslint-disable-line @typescript-eslint/no-explicit-any
  });

  it('(1.390.317) un registre qui ne dit pas ce qui est payé : « tous payés, depuis la caisse », à la date de chaque pièce', () => {
    const data = donnees();
    const lignes = [
      ligne({ fournisseur: 'STEG', numero: '884512', date: '2026-01-16', ht: '312.400', tva: '59.356', ttc: '371.756' }),
      ligne({ ou: 'Achats!3', fournisseur: 'SONEDE', numero: 'E-77120', date: '2026-03-09', ht: '48.712', tva: '3.410', ttc: '52.122' }),
    ];
    const plan = core.planImportAchats({ lignes }, data, company, '2026-12-16');
    const crees = core.appliquerImportAchats(data, plan, [0, 1], { compte: 'caisse', toutPaye: true });
    const neufs = data.purchases.filter((a) => crees.achats.includes(a.id)) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(neufs.map((a) => a.payments.map((r: any) => [r.date, r.amount, r.method, r.accountId]))).toEqual([ // eslint-disable-line @typescript-eslint/no-explicit-any
      [['2026-01-16', 371.756, 'especes', 'caisse']],
      [['2026-03-09', 52.122, 'especes', 'caisse']],
    ]);
    // Sans « tous payés », ils restent à payer.
    const autre = donnees();
    core.appliquerImportAchats(autre, core.planImportAchats({ lignes }, autre, company, '2026-12-16'), [0, 1], { compte: 'caisse' });
    expect(autre.purchases.slice(-2).map((a: any) => a.payments)).toEqual([[], []]); // eslint-disable-line @typescript-eslint/no-explicit-any
  });
});

// (1.390.298, décision du 16/12/2026) Les factures de vente d'avant SkanFact : une liste à part, jamais des pièces émises.
type PlanV = { lignes: { ou: string; statut: string; raisons: string[]; vente: Record<string, any>; client: string; clientNeuf: boolean; jumeau: string }[]; clientsNeufs: { name: string; matricule: string }[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
const ventes = ecranDeLaPlateforme('core.js') as {
  planImportVentesAvant: (p: unknown, data: unknown, jour: string, payees: boolean) => PlanV;
  appliquerImportVentesAvant: (data: any, plan: PlanV, choisis: number[]) => { clients: string[]; ventes: string[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
  ventesAvantDuClient: (data: unknown, id: string) => { liste: unknown[]; total: number; reste: number };
};
describe('les factures de vente d\'avant SkanFact', () => {
  const base = () => ({ company, clients: [{ id: 'c-port', name: 'Café du Port', matricule: '' }],
    documents: [{ id: 'd1', type: 'facture', number: 'FAC-2026-001', clientId: 'c-port', status: 'payée', date: '2026-11-02', lines: [] }],
    ventesAvant: [{ id: 'v0', clientId: 'c-port', number: 'F-2025-120', date: '2025-12-20', ttc: 500, reste: 0 }] });
  const lignes = [
    ligne({ fournisseur: 'café du port', numero: 'F-2025-121', date: '2025-12-28', ht: '1000.000', tva: '190.000', timbre: '1.000', ttc: '1191.000' }),
    ligne({ ou: 'V!3', fournisseur: 'Café du Port', numero: 'F-2025-120', ttc: '500.000' }),
    ligne({ ou: 'V!4', fournisseur: 'Hôtel Mahdia', numero: 'FAC-2026-001', ttc: '300.000', paye: false }),
    ligne({ ou: 'V!5', fournisseur: 'Hôtel Mahdia', numero: '77', ttc: '250.000', paye: false }),
  ];
  it('déjà importée, ou au numéro d\'une facture émise dans SkanFact : déjà là ; « payée » choisie quand le fichier ne le dit pas', () => {
    const p = ventes.planImportVentesAvant({ lignes }, base(), '2026-12-16', true);
    expect(p.lignes.map((l) => [l.ou, l.statut, l.raisons, l.vente.clientId, l.vente.ttc, l.vente.paye, l.vente.reste])).toEqual([
      ['Achats!2', 'nouveau', [], 'c-port', 1191, true, 0],
      ['V!3', 'deja', [], 'c-port', 500, true, 0],
      ['V!4', 'deja', ['ce numéro est celui d\'une facture émise dans SkanFact'], '', 300, false, 300],
      ['V!5', 'nouveau', [], '', 250, false, 250],
    ]);
    // Le fichier ne disait rien de la première : « elles restent toutes à encaisser » la laisse à encaisser.
    expect(ventes.planImportVentesAvant({ lignes }, base(), '2026-12-16', false).lignes[0]?.vente.reste).toBe(1191);
    expect(p.clientsNeufs).toEqual([{ name: 'Hôtel Mahdia', matricule: '' }]);
  });
  it('écrire : à part des pièces émises (rien dans `documents`), le client neuf une fois ; la fiche du client les additionne', () => {
    const data = base();
    const plan = ventes.planImportVentesAvant({ lignes }, data, '2026-12-16', true);
    const crees = ventes.appliquerImportVentesAvant(data, plan, [0, 1, 2, 3]);
    expect(crees.ventes).toHaveLength(2);
    expect(crees.clients).toHaveLength(1);
    expect(data.documents).toHaveLength(1);
    expect(ventes.ventesAvantDuClient(data, 'c-port')).toMatchObject({ total: 1691, reste: 0 });
    const mahdia = (data.clients as { id: string; name: string }[]).find((c) => c.name === 'Hôtel Mahdia');
    expect(ventes.ventesAvantDuClient(data, mahdia?.id ?? '')).toMatchObject({ total: 250, reste: 250 });
  });
});
