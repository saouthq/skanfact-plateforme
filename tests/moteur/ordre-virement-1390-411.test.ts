// 1.390.411 — « Payer par virement » : plusieurs fournisseurs réglés d'un coup, et la lettre à remettre à la banque. Un règlement
// par pièce, une ligne par fournisseur sur la feuille ; ce que la banque a signé (nom, RIB, compte, total) se garde sur le règlement.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const JOUR = '2026-12-24';
// Un RIB à la clé juste : dix-huit chiffres, et les deux qui les contrôlent.
const rib = (n: string) => { let r = 0; for (const c of `${n}00`) r = (r * 10 + Number(c)) % 97; return n + String(97 - r).padStart(2, '0'); };
const RIB_PAP = rib('080060001234567890'), RIB_BOIS = rib('070400058101111296'), RIB_GAZ = rib('100040051046222788');
const co = (extra: Obj = {}) => ({ ...C.DEFAULT_COMPANY, name: 'Menuiserie Sahel', currency: 'DT', stampFee: 1, ...extra });
const base = (): Obj => ({
  company: co(), clients: [], suppliers: [
    { id: 's1', name: 'Papeterie du Lac', rib: RIB_PAP, bank: 'BIAT' }, { id: 's2', name: 'Bois et Dérivés', rib: `TN59 ${RIB_BOIS}`, bank: 'Amen Bank' },
    { id: 's3', name: 'Gaz Service', rib: '' }, { id: 's4', name: 'Transport Ennasr', rib: `${RIB_GAZ.slice(0, 18)}00` },
    { id: 's5', name: 'Holz GmbH', rib: 'DE89370400440532013000', country: 'Allemagne' }, { id: 's6', name: 'Shenzhen Tools', rib: '', country: 'Chine' }],
  accounts: [{ id: 'b1', name: 'BIAT', kind: 'banque', opening: 9000, openingDate: '2026-01-01', isDefault: true, bank: 'BIAT', rib: RIB_GAZ }],
  documents: [], facturesDeTickets: [], ventesAvant: [], purchases: [], movements: [], employees: [], payslips: [], recurring: [], fiscalFilings: [], socialFilings: [], fiscalDeadlines: [],
});
const achat = (id: string, supplierId: string, ht: number, extra: Obj = {}) => ({ id, kind: 'facture', number: id.toUpperCase(), supplierId, date: '2026-11-20', dueDate: '2026-12-20', currency: 'DT', fees: 1,
  lines: [{ label: 'Fourniture', qty: 1, unitPrice: ht, vatRate: 19 }], payments: [], ...extra });
// Trois pièces, deux fournisseurs : 1 179,100 et 3 535,300 gardent 1 % pour l'État ; 596,000 ne garde rien.
const troisPieces = () => {
  const d = base();
  d.purchases.push(achat('f1', 's1', 1000, { withholdingRate: 1 }), achat('f2', 's1', 500, { dueDate: '2026-12-30' }), achat('f3', 's2', 3000, { withholdingRate: 1, dueDate: '2027-01-15' }));
  return d;
};
const payer = (d: Obj, ids: string[], ordre: Obj = {}, extra: Obj = {}) => {
  const { pieces } = C.piecesAVirer(d, d.company, JOUR), choix = pieces.filter((x: Obj) => ids.includes(x.id)).map((x: Obj) => ({ ...x, montant: x.reste }));
  const total = C.round3(choix.reduce((s: number, x: Obj) => s + x.montant, 0));
  choix.forEach((x: Obj) => { d.purchases.find((p: Obj) => p.id === x.id).payments.push({ id: `r-${x.id}`, date: JOUR, amount: x.montant, method: 'virement', accountId: 'b1', reference: 'VIR-20261224',
    ordre: { id: 'o1', le: JOUR, nom: x.nom, rib: x.rib, banque: x.banque, compteRib: RIB_GAZ, compteBanque: 'BIAT', total, ...ordre }, ...extra }); });
  return choix;
};
const texte = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/[\u202f\u00a0\s]+/g, ' ');

describe('ce qui se paie par virement', () => {
  it('les pièces à payer, un fournisseur après l’autre, avec ce qui reste une fois la retenue gardée', () => {
    const d = troisPieces();
    const { pieces, devises } = C.piecesAVirer(d, d.company, JOUR);
    expect(pieces.map((x: Obj) => [x.nom, x.piece, x.reste, x.presse, x.retard, x.sansRib])).toEqual([
      ['Bois et Dérivés', 'F3', 3535.3, false, 0, ''], ['Papeterie du Lac', 'F1', 1179.1, true, 4, ''], ['Papeterie du Lac', 'F2', 596, true, 0, '']]);
    expect(devises).toEqual([]);
    const garde = pieces.map((x: Obj) => C.retenueDUnReglement(d, d.company, d.purchases.find((p: Obj) => p.id === x.id), x.reste, JOUR));
    expect(garde).toEqual([35.7, 11.9, 0]);
    // Une partie versée ne garde que sa part.
    expect(C.retenueDUnReglement(d, d.company, d.purchases[2], 1767.65, JOUR)).toBe(17.85);
  });
  it('un RIB vide, un RIB faux, un compte à l’étranger, une pièce sans fournisseur : chacun dit pourquoi ; un avoir et une pièce réglée n’y sont pas', () => {
    const d = base();
    d.purchases.push(achat('a', 's3', 100), achat('b', 's4', 100), achat('c', 's5', 100), achat('e', 's6', 100), achat('f', '', 100, { kind: 'depense', number: '' }), achat('g', 's2', 100),
      achat('h', 's1', 100, { kind: 'avoir' }), achat('i', 's1', 100, { payments: [{ id: 'p', date: '2026-12-01', amount: 120, method: 'cheque' }] }), achat('j', 's5', 100, { currency: 'EUR', exchangeRate: 3.4 }));
    const { pieces, devises } = C.piecesAVirer(d, d.company, JOUR);
    expect(pieces.map((x: Obj) => [x.id, x.sansRib])).toEqual([['g', ''], ['a', 'vide'], ['c', 'etranger'], ['e', 'etranger'], ['b', 'faux'], ['f', 'fournisseur']]);
    expect(devises).toEqual(['j']);
  });
});

describe('la feuille de la banque', () => {
  it('une ligne par fournisseur : la somme de ses pièces, leur motif, le RIB par groupes ; le total et les lettres', () => {
    const d = troisPieces();
    const lignes = C.lignesDOrdre(payer(d, ['f1', 'f2', 'f3']));
    expect(lignes.map((l: Obj) => [l.name, l.net, l.motif])).toEqual([['Bois et Dérivés', 3535.3, 'F3'], ['Papeterie du Lac', 1775.1, 'F1, F2']]);
    expect(lignes[0].rib).toMatch(/^TN59 07 040 0058101111296 \d\d$/);
    expect(lignes[1].rib).toMatch(/^08 006 0001234567890 \d\d$/);
    const html = C.ordreDeVirementHtml(co({ matricule: '1234567A/A/M/000' }), { objet: 'règlement de nos fournisseurs', titre: 'fournisseurs', reference: 'VIR-1 <b>', date: JOUR, compte: { bank: 'BIAT', rib: RIB_GAZ }, lignes });
    const t = texte(html);
    for (const x of ['Objet : règlement de nos fournisseurs', 'Notre référence : VIR-1 &lt;b&gt;', 'Motif', 'F1, F2', '1 775,100', 'Total (2 virements) 5 310,400', 'Cinq mille trois cent dix dinars']) expect(t.toLowerCase()).toContain(x.toLowerCase());
    expect(t).not.toContain('salaires');
  });
  it('la lettre des salaires ne change pas : ni motif, ni référence', () => {
    const t = texte(C.ordreDeVirementHtml(co(), { year: 2026, month: 12, date: '2026-12-31', compte: { bank: 'BIAT', rib: RIB_GAZ }, lignes: [{ name: 'Salma B.', rib: RIB_PAP, net: 1234.567 }] }));
    expect(t).toContain('Objet : virement des salaires de décembre 2026');
    expect(t).toContain('N° Bénéficiaire RIB / IBAN Montant (DT) 1 Salma B. ');
    expect(t).toContain('Total (1 virement) 1 234,567');
    expect(t).not.toMatch(/Motif|référence/);
  });
});

describe('les ordres déjà faits', () => {
  it('l’ordre se refait de ses règlements, avec le nom et le RIB du jour où il est parti', () => {
    const d = troisPieces();
    payer(d, ['f1', 'f2', 'f3']);
    d.suppliers[0].name = 'Autre nom'; d.suppliers[0].rib = RIB_GAZ;
    const [o, ...reste] = C.ordresDeVirement(d);
    expect(reste).toEqual([]);
    expect(o).toMatchObject({ id: 'o1', le: JOUR, reference: 'VIR-20261224', compte: 'b1', total: 5310.4, montant: 5310.4, change: false });
    expect(o.lignes.map((l: Obj) => [l.name, l.net, l.motif])).toEqual([['Bois et Dérivés', 3535.3, 'F3'], ['Papeterie du Lac', 1775.1, 'F1, F2']]);
    expect(o.lignes[1].rib.replace(/ /g, '')).toBe(RIB_PAP);
    expect(o.reglements.map((x: Obj) => [x.id, x.purchaseId, x.pointe])).toEqual([['r-f1', 'f1', false], ['r-f2', 'f2', false], ['r-f3', 'f3', false]]);
    // Un règlement corrigé depuis : la feuille le dit, elle ne se tait pas.
    d.purchases[1].payments[0].amount = 500;
    expect(C.ordresDeVirement(d)[0]).toMatchObject({ total: 5310.4, montant: 5214.4, change: true });
  });
  it('la référence prend un numéro quand ce jour en a déjà une', () => {
    const d = troisPieces();
    expect(C.referenceDOrdre(d, JOUR)).toBe('VIR-20261224');
    payer(d, ['f1']);
    expect(C.referenceDOrdre(d, JOUR)).toBe('VIR-20261224-2');
    payer(d, ['f2'], { id: 'o2' }, { reference: 'VIR-20261224-2' });
    expect([C.referenceDOrdre(d, JOUR), C.referenceDOrdre(d, '2026-12-25')]).toEqual(['VIR-20261224-3', 'VIR-20261225']);
    expect(C.ordresDeVirement(d).map((o: Obj) => o.id)).toEqual(['o2', 'o1']);
  });
});

describe('le relevé de la banque', () => {
  const mouvements = (d: Obj) => C.cashMovements(d, d.company, { from: '2026-01-01', to: '2026-12-31' }, 'b1');
  it('l’ordre entier se retrouve d’une ligne, et répond seul quand d’autres sommes tombent juste', () => {
    const d = troisPieces();
    payer(d, ['f1', 'f2', 'f3']);
    // Deux règlements qui font la même somme, au millime : sans l'ordre, la ligne hésiterait.
    d.purchases.push(achat('x1', 's4', 100, { payments: [{ id: 'w1', date: '2026-12-26', amount: 5000, method: 'virement', accountId: 'b1' }] }), achat('x2', 's3', 100, { payments: [{ id: 'w2', date: '2026-12-26', amount: 310.4, method: 'virement', accountId: 'b1' }] }));
    const ligne = { date: '2026-12-26', libelle: 'VIR MULTIPLE', montant: -5310.4 };
    const r = C.apparierReleve([ligne], mouvements(d));
    expect(r.remises.map((x: Obj) => [x.quoi, x.mouvements.map((m: Obj) => m.id).sort().join('+')])).toEqual([['ordre de virement du 24/12/2026, 3 règlements', 'r-f1+r-f2+r-f3']]);
    expect([r.absentes.length, r.aChoisir.length]).toEqual([0, 0]);
  });
  it('débité fournisseur par fournisseur, chaque ligne retrouve ses pièces', () => {
    const d = troisPieces();
    payer(d, ['f1', 'f2', 'f3']);
    const r = C.apparierReleve([{ date: '2026-12-26', libelle: 'VIR PAPETERIE', montant: -1775.1 }, { date: '2026-12-26', libelle: 'VIR BOIS', montant: -3535.3 }], mouvements(d));
    expect([r.remises.map((x: Obj) => x.quoi), r.paires.map((x: Obj) => x.mouvement.id), r.absentes.length]).toEqual([['ordre de virement du 24/12/2026, 2 règlements'], ['r-f3'], 0]);
  });
  it('l’ordre ne change ni un solde ni une date', () => {
    const d = troisPieces();
    payer(d, ['f1', 'f2', 'f3']);
    const etat = () => [C.accountBalance(d, d.company, 'b1', JOUR).balance, mouvements(d).map((m: Obj) => [m.id, m.date, m.amount, m.accountId])];
    const avec = etat();
    d.purchases.forEach((p: Obj) => p.payments.forEach((y: Obj) => { delete y.ordre; }));
    expect(etat()).toEqual(avec);
    expect(avec[0]).toBe(3689.6);
  });
});
