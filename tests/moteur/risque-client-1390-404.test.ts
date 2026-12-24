// Le vrai risque d'un client (1.390.404 ; docs/encours.md, E5). « Il me doit 4 200, il est permis jusqu'à 10 000 » : le
// commercial livrait. Le client avait payé 3 000 par une traite de février, et attendait 100 sacs commandés. L'encours compte
// maintenant quatre parts : ce qu'il doit, ce qui est livré, ses chèques et traites à venir, ce qu'il a commandé.
// L'exemple est celui du plan (« Matériaux du Cap ») : chaque part a son chiffre, aucune ne se devine d'une autre.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Encours = { du: number; livre: number; effets: number; prochainEffet: string; commande: number; total: number };
type Ouverte = { piece: Obj; client: string; lignes: { i: number; itemId: string; label: string; reste: number }[] };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  encoursClient: (d: Obj, c: string, co: Obj, jour: string) => Encours;
  depassementEncours: (d: Obj, doc: Obj, co: Obj, jour: string) => null | { plafond: number; encours: number; piece: number; apres: number; depasse: number };
  commandesOuvertes: (d: Obj) => Ouverte[];
  bonsAFacturer: (d: Obj) => Obj[];
};

const JOUR = '2026-12-24';
const co: Obj = { name: 'Essai', currency: 'DT', regime: 'reel' };
const sac = (qty: number, unitPrice: number, plus: Obj = {}) => ({ itemId: 'ciment', label: 'Ciment gris 50 kg', qty, unit: 'sac', unitPrice, vatRate: 19, ...plus });
const piece = (id: string, type: string, status: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, type, status, number: status === 'brouillon' ? '' : id.toUpperCase(), date: '2026-12-10', clientId: 'cap', currency: 'DT', lines, payments: [], ...plus });
// 4 200 dus ; 3 000 payés par une traite du 12/02/2027 ; un bon de 37 sacs à 25 (1 100,750) ; une commande de 100 à 21 (2 499).
const due = piece('f1', 'facture', 'envoyée', [{ label: 'Livraisons de novembre', qty: 1, unitPrice: 4200, vatRate: 0 }]);
const traite = piece('f2', 'facture', 'envoyée', [{ label: 'Livraisons d\'octobre', qty: 1, unitPrice: 3000, vatRate: 0 }],
  { payments: [{ id: 'p1', date: '2027-02-12', amount: 3000, method: 'traite', effet: { recuLe: '2026-12-01' } }] });
const bon = piece('bl1', 'livraison', 'émis', [sac(37, 25)]);
const commande = piece('bc1', 'commande', 'reçue', [sac(100, 21)]);
const dossier = (documents: Obj[] = [due, traite, bon, commande], plus: Obj = {}): Obj => ({ company: co, clients: [{ id: 'cap', name: 'Matériaux du Cap', creditLimit: 10000 }, { id: 'autre', name: 'Un autre' }], documents, ventesAvant: [], ...plus });
const encours = (d: Obj, client = 'cap') => C.encoursClient(d, client, co, JOUR);
const total = (...docs: Obj[]) => encours(dossier(docs)).total;

describe('le vrai risque d\'un client', () => {
  it('ce qu\'il doit, ce qui est livré, sa traite à venir, sa commande : 10 799,750 pour 10 000 permis', () => {
    expect(encours(dossier())).toMatchObject({ du: 4200, livre: 1100.75, effets: 3000, prochainEffet: '2027-02-12', commande: 2499, total: 10799.75 });
    // Une facture d'avant SkanFact qu'il n'a pas finie de payer est due elle aussi.
    expect(encours(dossier(undefined, { ventesAvant: [{ id: 'a1', clientId: 'cap', number: 'F-118', date: '2026-01-05', ttc: 900, reste: 412.5 }, { id: 'a2', clientId: 'autre', reste: 77 }] }))).toMatchObject({ du: 4612.5, total: 11212.25 });
    expect(encours(dossier(), 'autre')).toMatchObject({ du: 0, livre: 0, effets: 0, prochainEffet: '', commande: 0, total: 0 });
  });

  it('la traite ne compte plus le jour de son échéance ; revenue impayée, elle est due et ne compte qu\'une fois', () => {
    expect(C.encoursClient(dossier([traite]), 'cap', co, '2027-02-11').total).toBe(3000);
    expect(C.encoursClient(dossier([traite]), 'cap', co, '2027-02-12').total).toBe(0);
    const rejetee = { ...traite, payments: [...(traite.payments as Obj[]), { id: 'p2', date: '2026-12-20', amount: -3000, method: 'traite', rejetDe: 'p1' }] };
    expect(encours(dossier([rejetee]))).toMatchObject({ du: 3000, effets: 0, total: 3000 });
    // Un chèque noté sans date d'échéance est un règlement comme un autre.
    expect(total({ ...traite, payments: [{ id: 'p3', date: '2026-12-02', amount: 3000, method: 'cheque' }] })).toBe(0);
  });

  it('livrer ce qui était commandé ne change pas le total ; la facture du bon n\'ajoute que ce que le bon ne portait pas', () => {
    const quarante = piece('bl2', 'livraison', 'émis', [sac(40, 21, { ligneCommande: 0 })], { fromDocId: 'bc1', fromDocType: 'commande' });
    expect(encours(dossier([due, traite, bon, commande, quarante]))).toMatchObject({ livre: 2100.35, commande: 1499.4, total: 10799.75 });
    // En préparation, il n'a rien emporté.
    expect(encours(dossier([due, traite, bon, commande, { ...quarante, status: 'brouillon' }]))).toMatchObject({ livre: 1100.75, commande: 2499 });
    // La facture du bon, en brouillon : la marchandise est toujours dehors, pas encore due. La liste « à facturer » garde sa règle.
    const facture = piece('f3', 'facture', 'brouillon', [sac(37, 25, { fromBon: 'BL1' })], { fromDocId: 'bl1', fromDocType: 'livraison', bonsLivraison: [{ id: 'bl1', number: 'BL1' }] });
    const avec = dossier([due, traite, bon, commande, facture]);
    expect(encours(avec)).toMatchObject({ du: 4200, livre: 1100.75, total: 10799.75 });
    expect(C.bonsAFacturer(avec)).toEqual([]);
    expect(encours(dossier([due, traite, bon, commande, { ...facture, status: 'envoyée', number: 'F3' }]))).toMatchObject({ du: 5300.75, livre: 0, total: 10799.75 });
  });

  it('une commande facturée sans bon, en tout ou en partie, n\'attend plus ce qui est facturé', () => {
    const tiree = (id: string, qty: number, plus: Obj = {}) => piece(id, 'facture', 'envoyée', [sac(qty, 21)], { fromDocId: 'bc1', fromDocType: 'commande', ...plus });
    expect(encours(dossier([commande, tiree('f4', 100)]))).toMatchObject({ du: 2499, commande: 0 });
    expect(encours(dossier([commande, tiree('f4', 30)]))).toMatchObject({ du: 749.7, commande: 1749.3, total: 2499 });
    expect(encours(dossier([commande, tiree('f4', 30, { status: 'brouillon' })]))).toMatchObject({ du: 0, commande: 2499 });
    // Un bon, puis SA facture : les quarante sacs ne se retranchent qu'une fois.
    const quarante = piece('bl2', 'livraison', 'émis', [sac(40, 21, { ligneCommande: 0 })], { fromDocId: 'bc1', fromDocType: 'commande' });
    const sienne = piece('f5', 'facture', 'envoyée', [sac(40, 21, { fromBon: 'BL2' })], { fromDocId: 'bl2', fromDocType: 'livraison', bonsLivraison: [{ id: 'bl2', number: 'BL2' }] });
    expect(encours(dossier([commande, quarante, sienne]))).toMatchObject({ du: 999.6, livre: 0, commande: 1499.4, total: 2499 });
    // Dix sacs de plus sur cette facture, pris au comptoir : ceux-là aussi sont partis.
    expect(encours(dossier([commande, quarante, { ...sienne, lines: [...(sienne.lines as Obj[]), sac(10, 21)] }]))).toMatchObject({ du: 1249.5, commande: 1249.5 });
    // La désignation réécrite sur la facture (une ligne libre) : c'est toujours sa ligne.
    const libre = piece('bc2', 'commande', 'reçue', [{ label: 'Portail sur mesure', qty: 1, unitPrice: 900, vatRate: 19 }]);
    expect(encours(dossier([libre, piece('f6', 'facture', 'envoyée', [{ label: 'Portail battant, posé', qty: 1, unitPrice: 900, vatRate: 19 }], { fromDocId: 'bc2', fromDocType: 'commande' })]))).toMatchObject({ du: 1071, commande: 0 });
  });

  it('une facture annulée par son avoir rend la commande ; si la marchandise n\'est pas revenue, non', () => {
    const f = piece('f4', 'facture', 'envoyée', [sac(100, 21)], { fromDocId: 'bc1', fromDocType: 'commande' });
    const avoir = (plus: Obj = {}) => piece('av1', 'avoir', 'émis', [sac(100, 21, plus)], { creditOf: 'f4' });
    expect(encours(dossier([commande, f, avoir()]))).toMatchObject({ du: 0, commande: 2499 });
    expect(encours(dossier([commande, f, avoir({ sansRetour: true })]))).toMatchObject({ du: 0, commande: 0 });
  });

  it('une commande close à la main, en brouillon ou annulée ne compte pas ; un devis accepté compte jusqu\'à ce qu\'il en sorte quelque chose', () => {
    for (const status of ['livrée', 'annulée', 'brouillon']) expect(total({ ...commande, status })).toBe(0);
    const devis = piece('d1', 'devis', 'accepté', [sac(100, 21)]);
    expect(encours(dossier([devis])).commande).toBe(2499);
    for (const status of ['envoyé', 'refusé', 'brouillon']) expect(total({ ...devis, status })).toBe(0);
    const sienne = { ...commande, fromDocId: 'd1', fromDocType: 'devis', fromQuoteId: 'd1' };
    expect(encours(dossier([devis, sienne])).commande).toBe(2499);              // une fois, pas deux
    expect(encours(dossier([devis, { ...sienne, status: 'annulée' }])).commande).toBe(0);
    expect(encours(dossier([devis, { ...sienne, status: 'brouillon' }])).commande).toBe(2499);
    // La facture tirée du devis facture la commande tirée du même devis.
    expect(encours(dossier([devis, sienne, piece('f7', 'facture', 'envoyée', [sac(100, 21)], { fromDocId: 'd1', fromDocType: 'devis', fromQuoteId: 'd1' })]))).toMatchObject({ du: 2499, commande: 0 });
    // L'acompte est dû : il sort de ce qui est commandé, il ne ferme pas le devis.
    const acompte = piece('f8', 'facture', 'envoyée', [{ label: 'Acompte de 30 %', qty: 1, unitPrice: 630, vatRate: 19 }], { fromQuoteId: 'd1', deposit: { quoteId: 'd1', percent: 30 } });
    expect(encours(dossier([devis, acompte]))).toMatchObject({ du: 749.7, commande: 1749.3, total: 2499 });
    expect(encours(dossier([devis, sienne, acompte]))).toMatchObject({ du: 749.7, commande: 1749.3, total: 2499 });
  });

  it('ce que les clients attendent, ligne par ligne : les titres et les lignes parties n\'y sont pas', () => {
    const large = piece('bc3', 'commande', 'reçue', [{ kind: 'titre', label: 'Gros œuvre' }, sac(10, 21), { label: 'Sable (m³)', qty: 2.5, unitPrice: 60, vatRate: 19 }]);
    const sable = piece('bl3', 'livraison', 'signé', [{ label: 'Sable (m³)', qty: 2.5, unitPrice: 60, vatRate: 19, ligneCommande: 2 }], { fromDocId: 'bc3', fromDocType: 'commande' });
    expect(C.commandesOuvertes(dossier([large, sable])).map((x) => [x.piece.id, x.client, x.lignes])).toEqual([['bc3', 'cap', [{ i: 1, itemId: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', reste: 10 }]]]);
    expect(C.commandesOuvertes(dossier([bon, due]))).toEqual([]);
  });

  it('un bon à son nom, facturé à la société qui paie : facturé, il ne reste pas « livré » chez lui', () => {
    const payeur = piece('f9', 'facture', 'envoyée', [sac(37, 25, { fromBon: 'BL1' })], { clientId: 'autre', fromDocId: 'bl1', fromDocType: 'livraison' });
    expect(encours(dossier([bon, payeur]))).toMatchObject({ livre: 0, total: 0 });
    expect(encours(dossier([bon, payeur]), 'autre')).toMatchObject({ du: 1100.75, total: 1100.75 });
  });
});

describe('avant d\'émettre, ce que la pièce ferait de son encours', () => {
  const avant = (d: Obj, doc: Obj) => C.depassementEncours(d, doc, co, JOUR);
  it('livrer sa commande prévient avec le vrai total, sans rien y ajouter', () => {
    const quarante = piece('bl2', 'livraison', 'brouillon', [sac(40, 21, { ligneCommande: 0 })], { fromDocId: 'bc1', fromDocType: 'commande' });
    expect(avant(dossier(), quarante)).toEqual({ plafond: 10000, encours: 9800.15, piece: 999.6, apres: 10799.75, depasse: 799.75 });
    // Déjà rangé en brouillon dans le dossier, il ne compte pas deux fois ; et son client changé ne garde rien de l'ancien.
    expect(avant(dossier([due, traite, bon, commande, quarante]), quarante)?.apres).toBe(10799.75);
  });
  it('une commande de plus prévient aussi ; un avoir, un devis, une proforma jamais ; sans plafond, rien', () => {
    const neuve = piece('', 'commande', 'brouillon', [sac(10, 21)]);
    expect(avant(dossier(), neuve)).toMatchObject({ encours: 10799.75, piece: 249.9, apres: 11049.65, depasse: 1049.65 });
    for (const type of ['avoir', 'devis', 'proforma']) expect(avant(dossier(), { ...neuve, type })).toBeNull();
    expect(avant(dossier(), { ...neuve, clientId: 'autre' })).toBeNull();
    expect(avant(dossier([due]), neuve)).toBeNull();
  });
});
