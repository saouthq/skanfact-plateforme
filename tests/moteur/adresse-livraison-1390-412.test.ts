// 1.390.412 — L'adresse de livraison : un client a un siège et des chantiers. La pièce garde une copie de celle qu'on a choisie ; elle suit le
// devis jusqu'à la facture, s'imprime sous le nom du client, et ne change plus quand la fiche change.
import { describe, expect, it } from 'vitest';
import { nettoyerClient, nettoyerPiece } from '../../serveur/ventes/espace.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const JOUR = '2026-12-24';
const societe = { ...C.DEFAULT_COMPANY, name: 'Menuiserie Sahel', currency: 'DT', stampFee: 1 };
const MARSA = { id: 'a1', nom: 'Chantier La Marsa', adresse: '12 route de la Plage\nderrière la mosquée', ville: 'La Marsa', contact: 'Sami, chef de chantier', telephone: '22 333 444' };
const SFAX = { id: 'a2', nom: 'Agence de Sfax', adresse: '', ville: 'Sfax' };
const client = (): Obj => ({ id: 'c1', name: 'Hôtel Dar El Marsa', address: '3 rue de Marseille', city: 'Tunis', phone: '71 000 000', adresses: [{ ...MARSA }, { ...SFAX }] });
const piece = (type: string, plus: Obj = {}): Obj => ({ id: `${type}1`, type, number: '', status: 'brouillon', date: JOUR, clientId: 'c1', currency: 'DT', regimeTva: 'reel', calcul: 2, applyStamp: false, withholdingRate: 0, discountRate: 0, payments: [],
  lines: [{ label: 'Porte en hêtre', description: '', qty: 2, unit: '', unitPrice: 400, vatRate: 19 }], ...plus });
const texte = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/[\u202f\u00a0\s]+/g, ' ').trim();
const imprime = (d: Obj, c: Obj = client()) => texte(C.documentHtml(d, c, societe, {}));

describe('l\'adresse de livraison', () => {
  it('la pièce prend une copie, sans ses cases vides ; la fiche change, la pièce non', () => {
    const c = client(), d = piece('livraison', { livraisonA: C.copieDeLAdresse(c.adresses[0]) });
    expect(d.livraisonA).toEqual({ adresseId: 'a1', nom: MARSA.nom, adresse: MARSA.adresse, ville: 'La Marsa', contact: MARSA.contact, telephone: MARSA.telephone });
    expect(C.copieDeLAdresse({ ...SFAX, contact: '  ' })).toEqual({ adresseId: 'a2', nom: 'Agence de Sfax', ville: 'Sfax' });
    c.adresses[0].adresse = 'Ailleurs'; c.adresses[0].nom = 'Autre chantier';
    expect(imprime(d, c)).toContain('Adresse de livraison Chantier La Marsa 12 route de la Plage derrière la mosquée La Marsa Sami, chef de chantier · 22 333 444');
    expect(imprime(d, c)).not.toContain('Ailleurs');
    // Une fiche sans autre adresse, ou une ligne abîmée : rien, jamais une erreur.
    expect([C.adressesDuClient(null), C.adressesDuClient({ adresses: 'x' }), C.adressesDuClient({ adresses: [null, { nom: 'sans id' }, SFAX] })]).toEqual([[], [], [SFAX]]);
    expect([C.livraisonLue(null), C.livraisonLue({}), C.livraisonLue({ contact: 'Sami' })]).toEqual([null, null, null]);
  });

  it('elle s\'écrit en une ligne, la ville une seule fois', () => {
    expect(C.livraisonCourte(MARSA)).toBe('Chantier La Marsa, 12 route de la Plage, derrière la mosquée, La Marsa');
    expect(C.livraisonCourte({ nom: 'Dépôt', adresse: 'Zone industrielle, 3000 Sfax', ville: 'Sfax' })).toBe('Dépôt, Zone industrielle, 3000 Sfax');
    expect(C.livraisonCourte(SFAX)).toBe('Agence de Sfax, Sfax');
    expect(C.livraisonCourte(undefined)).toBe('');
  });

  it('devis, commande, bon, facture : elle suit la pièce ; un avoir et un contrat ne livrent rien', () => {
    let d = piece('devis', { number: 'DEV-2026-001', status: 'accepté', livraisonA: C.copieDeLAdresse(MARSA) });
    for (const type of ['commande', 'livraison', 'facture']) {
      d = C.convertDoc(d, type, societe, JOUR, client());
      expect(d.livraisonA, type).toEqual(C.copieDeLAdresse(MARSA));
      expect(imprime(d), type).toContain('Adresse de livraison Chantier La Marsa');
    }
    for (const type of ['devis', 'proforma']) expect(imprime(piece(type, { livraisonA: C.copieDeLAdresse(MARSA) })), type).toContain('Adresse de livraison');
    for (const type of ['avoir', 'contrat']) expect(imprime(piece(type, { livraisonA: C.copieDeLAdresse(MARSA) })), type).not.toContain('Chantier La Marsa');
    expect(imprime(piece('facture', { lang: 'en', livraisonA: C.copieDeLAdresse(SFAX) }))).toContain('Delivery address Agence de Sfax Sfax');
    // Le siège reste celui de la fiche, au-dessus ; sans autre adresse, la feuille ne change pas.
    expect(imprime(d)).toMatch(/Hôtel Dar El Marsa 3 rue de Marseille Tunis .*Adresse de livraison/);
    expect(imprime(piece('facture'))).not.toContain('Adresse de livraison');
    expect(C.documentHtml(piece('facture'), client(), societe, {}).replace(/<style>[\s\S]*?<\/style>/, '')).toBe(C.documentHtml(piece('facture', { livraisonA: undefined }), { ...client(), adresses: undefined }, societe, {}).replace(/<style>[\s\S]*?<\/style>/, ''));
  });

  it('ce qui vient de la fiche s\'imprime tel quel, jamais comme du code', () => {
    const html = C.documentHtml(piece('livraison', { livraisonA: { nom: '<b>X</b>', adresse: '<i>rue</i>', contact: '<u>Sami</u>' } }), client(), societe, {});
    expect(html).toContain('&lt;b&gt;X&lt;/b&gt;');
    expect(html).not.toMatch(/<b>X<\/b>|<i>rue<\/i>|<u>Sami<\/u>/);
  });

  it('une facture pour plusieurs bons : la même adresse s\'imprime, deux chantiers non', () => {
    const bon = (id: string, a?: Obj) => piece('livraison', { id, number: `BL-${id}`, status: 'signé', ...(a ? { livraisonA: C.copieDeLAdresse(a) } : {}) });
    const facture = (...bons: Obj[]) => C.factureDeBons(bons, societe, JOUR, client());
    expect(facture(bon('1', MARSA), bon('2', { ...MARSA, contact: 'Nadia' })).livraisonA).toEqual(C.copieDeLAdresse(MARSA));
    for (const f of [facture(bon('1', MARSA), bon('2', SFAX)), facture(bon('1', MARSA), bon('2')), facture(bon('1'), bon('2', MARSA)), facture(bon('1'), bon('2'))]) expect(f).not.toHaveProperty('livraisonA');
  });

  it('« À livrer » : le bon préparé part au chantier de sa commande', () => {
    const data = { company: societe, clients: [client()], catalog: [], documents: [piece('commande', { id: 'bc1', number: 'BC-2026-001', status: 'reçue', livraisonA: C.copieDeLAdresse(MARSA) })], purchases: [], receptions: [], stockMoves: [], serials: [] };
    const part = C.repartirStock(data, JOUR)[0];
    expect(C.bonDeLaPart(data, part, societe, JOUR, client()).livraisonA).toEqual(C.copieDeLAdresse(MARSA));
  });

  it('le lien du client montre l\'adresse de sa pièce, pas les autres de sa fiche', () => {
    const d = nettoyerPiece(piece('livraison', { livraisonA: { ...C.copieDeLAdresse(MARSA), secret: 'x' } })) as Obj;
    expect(d.livraisonA).toEqual({ nom: MARSA.nom, adresse: MARSA.adresse, ville: 'La Marsa', contact: MARSA.contact, telephone: MARSA.telephone });
    expect(JSON.stringify(nettoyerClient(client()))).not.toMatch(/Sfax|adresses|Sami/);
    expect(texte(C.documentHtml(d, nettoyerClient(client()), societe, {}))).toBe(imprime(piece('livraison', { livraisonA: C.copieDeLAdresse(MARSA) })));
  });
});
