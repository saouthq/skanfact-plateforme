// Les commandes, les bons, les contrats et les acomptes (1.390.490 ; les constats P6 et 72 des vidéos). Le calcul seul, sans écran : une commande dont quelque chose est
// parti est reçue ; elle ne réclame au stock que ce qui lui reste à livrer ; un bon signé qu'on change le dit ; un contrat a un terme. Données inventées.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Besoin = { itemId: string; have: number; need: number };
const C = ecranDeLaPlateforme('core.js') as {
  effectiveStatus: (d: unknown, data: unknown, company: unknown, jour?: string) => string;
  commandeRecue: (data: unknown, d: unknown) => boolean;
  promessesDuStock: (data: unknown) => Map<string, unknown> | Obj;
  commandesOuvertes: (data: unknown) => { piece: { id: string }; lignes: { reste: number }[] }[];
  stockDeLaPiece: (doc: unknown, data: unknown) => Map<string, Besoin> | Besoin[];
  bonSigneChange: (avant: unknown, apres: unknown) => string[];
  termeDuContrat: (c: unknown) => { mois: number; debut: string; signe: boolean; fin: string; reconduit: boolean } | null;
  settlementLines: (devis: unknown, acomptes: unknown[], data: unknown, company: unknown) => Obj[];
  sousTotauxDeSections: (doc: unknown, company: unknown) => Record<string, number>;
  computeTotals: (doc: unknown, company: unknown) => { totalHT: number };
  convertDoc: (doc: unknown, vers: string, company: unknown, jour: string, client: unknown) => Obj;
  documentHistory: (doc: unknown, data: unknown, company: unknown) => { date: string; label: string }[];
};
const CO = { currency: 'DT', regime: 'reel', country: 'Tunisie', activity: 'commerce' };
const JOUR = '2026-12-20';
const sac = (qty: number, plus: Obj = {}): Obj => ({ itemId: 'sac', label: 'Ciment gris 50 kg', qty, unit: 'sac', unitPrice: 20, vatRate: 19, ...plus });
const piece = (id: string, type: string, status: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, type, status, number: `${id.toUpperCase()}-1`, date: '2026-12-10', clientId: 'cap', lines, payments: [], discountRate: 0, ...plus });
const bon = (id: string, status: string, qty: number) => piece(id, 'livraison', status, [sac(qty, { ligneCommande: 0 })], { fromDocId: 'co', fromDocType: 'commande' });
const chez = (documents: Obj[], stock = 27) => ({ company: CO, clients: [{ id: 'cap', name: 'Matériaux du Cap' }], documents, purchases: [], receptions: [], suppliers: [], accounts: [],
  catalog: [{ id: 'sac', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 20, vatRate: 19, tracked: true, initialQty: 0, initialCost: 0 }],
  stockAdjustments: [{ id: 'e1', itemId: 'sac', qty: stock, date: '2026-12-01', unitCost: 15, source: 'manuel', createdAt: 1 }] });
const besoin = (doc: Obj, data: unknown) => { const r = C.stockDeLaPiece(doc, data); const l = [...(r instanceof Map ? r.values() : r)]; return l.map((x) => [x.have, x.need]); };

describe('1.390.490 : les commandes et leurs bons', () => {
  const co = (status: string, qty = 20) => piece('co', 'commande', status, [sac(qty)]);
  it('une commande dont un bon est parti est reçue sans qu\'on l\'ait dit ; livrée en deux fois, elle se lit livrée ; ce qu\'on a choisi reste', () => {
    const etat = (l: Obj[]) => C.effectiveStatus(l[0], chez(l), CO, JOUR);
    // Rien n'est parti : un bon en préparation ne prouve rien.
    expect([etat([co('brouillon')]), etat([co('brouillon'), bon('b1', 'brouillon', 12)])]).toEqual(['brouillon', 'brouillon']);
    // Douze sur vingt, puis le reste.
    expect([etat([co('brouillon'), bon('b1', 'émis', 12)]), etat([co('brouillon'), bon('b1', 'signé', 12), bon('b2', 'émis', 8)])]).toEqual(['partielle', 'livrée']);
    // Facturée sans bon : elle est reçue aussi.
    expect(C.commandeRecue(chez([co('brouillon'), piece('fa', 'facture', 'émise', [sac(5)], { fromDocId: 'co', fromDocType: 'commande' })]), co('brouillon'))).toBe(true);
    expect(C.commandeRecue(chez([co('brouillon'), piece('fa', 'facture', 'brouillon', [sac(5)], { number: '', fromDocId: 'co', fromDocType: 'commande' })]), co('brouillon'))).toBe(false);
    // Close ou annulée à la main, un bon ne la rouvre pas.
    expect([etat([co('livrée'), bon('b1', 'émis', 12)]), etat([co('annulée'), bon('b1', 'émis', 12)])]).toEqual(['livrée', 'annulée']);
    // Elle compte dans ce qui reste à livrer : huit sacs.
    const ouvertes = C.commandesOuvertes(chez([co('brouillon'), bon('b1', 'émis', 12)]));
    expect(ouvertes.map((x) => [x.piece.id, x.lignes.map((l) => l.reste)])).toEqual([['co', [8]]]);
  });

  it('le stock d\'une commande se compare à ce qui lui reste à livrer ; celui d\'un bon déjà parti, à ce qu\'on lui ajoute', () => {
    // Vingt-sept sacs, douze partis : il en reste quinze, et la commande n'en attend plus que huit.
    const docs = [co('reçue'), bon('b1', 'émis', 12)], data = chez(docs);
    expect(besoin(docs[0] ?? {}, data)).toEqual([[15, 8]]);
    // Trente sur l'écran : dix-huit restent à partir, et là il en manque vraiment.
    expect(besoin(co('reçue', 30), data)).toEqual([[15, 18]]);
    // Close, elle ne réclame plus rien.
    expect(besoin(co('livrée'), chez([co('livrée'), bon('b1', 'émis', 12)])).every(([, n]) => n === 0)).toBe(true);
    // Le bon parti a déjà quitté le stock : rien à redire tant qu'on n'y ajoute rien.
    expect(besoin(bon('b1', 'signé', 12), chez([co('reçue'), bon('b1', 'signé', 12)]))).toEqual([[15, 0]]);
    expect(besoin(bon('b1', 'signé', 30), chez([co('reçue'), bon('b1', 'signé', 12)]))).toEqual([[15, 18]]);
    // En préparation, il réclame tout ce qu'il porte.
    expect(besoin(bon('b1', 'brouillon', 12), chez([co('reçue'), bon('b1', 'brouillon', 12)]))).toEqual([[27, 12]]);
  });

  it('un bon signé qu\'on change dit ce qui change ; sa note ou l\'ordre de ses lignes ne changent rien', () => {
    const signe = piece('b1', 'livraison', 'signé', [sac(10), { label: 'Sable', qty: 3, unit: 'm3', unitPrice: 40, vatRate: 19 }]);
    const change = (plus: Obj) => C.bonSigneChange(signe, { ...signe, ...plus });
    expect(change({ notes: 'à la porte B', lines: [...(signe.lines as Obj[])].reverse() })).toEqual([]);
    expect(change({ lines: [sac(9), { label: 'Gravier', qty: 1.5, unit: 'm3', unitPrice: 35, vatRate: 19 }] })).toEqual(['« Ciment gris 50 kg » passe de 10 à 9', '« Sable » (3) n\'y est plus', '« Gravier » (1,5) s\'ajoute']);
    expect(change({ clientId: 'autre', date: '2026-12-11', depotId: 'bureau' })).toEqual(['le client change', 'la date change', 'le dépôt change']);
    // Pas encore signé : il se modifie sans question.
    expect(C.bonSigneChange({ ...signe, status: 'émis' }, { ...signe, lines: [] })).toEqual([]);
  });

  it('le jour de la signature se lit dans l\'histoire du bon, et la pièce qui en sort n\'est pas signée', () => {
    const signe = piece('b1', 'livraison', 'signé', [sac(10)], { signeLe: '2026-12-12' });
    expect(C.documentHistory(signe, chez([signe]), CO).filter((x) => x.label === 'Signé par le client').map((x) => x.date)).toEqual(['2026-12-12']);
    expect('signeLe' in C.convertDoc(signe, 'facture', CO, JOUR, { id: 'cap' })).toBe(false);
  });
});

describe('1.390.490 : le terme d\'un contrat', () => {
  const contrat = (duree: string, reconduction = '', plus: Obj = {}) => ({ type: 'contrat', date: '2027-01-05', clauses: { duree, reconduction }, ...plus });
  it('la clause « Durée » se lit en chiffres ou en lettres, en français ou en anglais ; rien de clair, rien d\'inventé', () => {
    const mois = (t: string) => C.termeDuContrat(contrat(t))?.mois ?? 0;
    expect(['Le contrat dure douze (12) mois.', '24 mois', 'Durée : un an.', 'two years', 'dix-huit mois à compter de la signature'].map(mois)).toEqual([12, 24, 12, 24, 18]);
    expect(['', 'selon l\'avancement du chantier', 'jusqu\'à la fin des travaux', '0 mois'].map(mois)).toEqual([0, 0, 0, 0]);
  });
  it('il court depuis la signature, ou depuis la date du contrat ; ses clauses disent s\'il continue après', () => {
    expect(C.termeDuContrat(contrat('12 mois'))).toEqual({ mois: 12, debut: '2027-01-05', signe: false, fin: '2028-01-04', reconduit: false });
    expect(C.termeDuContrat(contrat('12 mois', 'Il se renouvelle par tacite reconduction.', { signeLe: '2027-02-01' }))).toEqual({ mois: 12, debut: '2027-02-01', signe: true, fin: '2028-01-31', reconduit: true });
    // « Sans reconduction » n'est pas une reconduction.
    expect(['Le contrat prend fin sans reconduction.', 'Il n\'est pas renouvelable.', 'Il ne se renouvelle pas.'].map((r) => C.termeDuContrat(contrat('12 mois', r))?.reconduit)).toEqual([false, false, false]);
  });
});

describe('1.390.490 : la facture de solde d\'un devis en sections', () => {
  const devis = (lines: Obj[]) => piece('dv', 'devis', 'accepté', lines);
  const acompte = (id: string, montant: number) => piece(id, 'facture', 'émise', [{ label: 'Acompte', qty: 1, unitPrice: montant, vatRate: 19 }], { deposit: true, fromDocId: 'dv' });
  it('l\'acompte déjà facturé a son propre titre, et chaque sous-total dit vrai ; un devis sans section garde ses lignes', () => {
    const d = devis([{ kind: 'titre', label: 'Gros œuvre' }, sac(20), { kind: 'titre', label: 'Finitions' }, { label: 'Pose', qty: 1, unit: 'forfait', unitPrice: 300, vatRate: 19 }]), f = acompte('ac', 140);
    const lines = C.settlementLines(d, [f], chez([d, f]), CO), solde = piece('so', 'facture', 'brouillon', lines);
    expect(lines.filter((l) => l.kind === 'titre').map((l) => l.label)).toEqual(['Gros œuvre', 'Finitions', 'Acompte déjà facturé']);
    const st = C.sousTotauxDeSections(solde, CO);
    expect(Object.keys(st).map((i) => [lines[Number(i)]?.label, st[i]])).toEqual([['Gros œuvre', 400], ['Finitions', 300], ['Acompte déjà facturé', -140]]);
    // Les sous-totaux font le total.
    expect(Object.values(st).reduce((s, x) => s + x, 0)).toBe(C.computeTotals(solde, CO).totalHT);
    const deux = C.settlementLines(d, [f, acompte('ac2', 60)], chez([d, f, acompte('ac2', 60)]), CO);
    expect(deux.filter((l) => l.deduction).map((l) => l.label)).toEqual(['Acomptes déjà facturés']);
    const simple = devis([sac(20)]);
    expect(C.settlementLines(simple, [f], chez([simple, f]), CO).filter((l) => l.kind === 'titre')).toEqual([]);
  });
});
