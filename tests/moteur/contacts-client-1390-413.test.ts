// 1.390.413 — Plusieurs contacts par client : la comptable reçoit les factures, le responsable des achats les devis. Ici, à qui part une
// pièce si l'on ne touche à rien, et ce qui n'en sort jamais (rien ne s'imprime, rien ne part au client).
import { describe, expect, it } from 'vitest';
import { CHAMPS_CLIENT, nettoyerClient } from '../../serveur/ventes/espace.ts';
import { filtrer } from '../../serveur/v10/droits.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const LEILA = { id: 'k1', nom: 'Mme Leïla Mansour', role: 'Comptable', email: 'compta@darelmarsa.tn', phone: '71 111 222 / 98 111 222', recoit: ['factures', 'relances'] };
const SAMI = { id: 'k2', nom: 'Sami Trabelsi', role: 'Achats', email: 'achats@darelmarsa.tn', recoit: ['devis'] };
const NEJI = { id: 'k3', nom: 'Néji', phone: '22 333 444', recoit: ['bons'] };
const ALIA = { id: 'k4', nom: 'Alia', email: 'alia@darelmarsa.tn' };
const client = (plus: Obj = {}): Obj => ({ id: 'c1', name: 'Hôtel Dar El Marsa', contact: 'M. Karim', email: 'direction@darelmarsa.tn', phone: '71 000 000', contacts: [ALIA, LEILA, SAMI, NEJI].map((x) => ({ ...x })), ...plus });
const pour = (kind: string, c: Obj = client()) => C.destinatairesPour(c, kind) as Obj;
const mails = (kind: string, c?: Obj) => pour(kind, c).mails.filter((x: Obj) => x.coche).map((x: Obj) => x.valeur);

describe('à qui part une pièce, chez un client à plusieurs contacts', () => {
  it('chaque sorte va à qui la reçoit ; personne de désigné : à la fiche', () => {
    for (const k of ['facture', 'avoir', 'relance1', 'relance3', 'releve']) expect(mails(k), k).toEqual(['compta@darelmarsa.tn']);
    for (const k of ['devis', 'proforma', 'relanceDevis', 'devisModifie']) expect(mails(k), k).toEqual(['achats@darelmarsa.tn']);
    // Néji reçoit les bons, mais n'a pas d'e-mail : par e-mail, c'est la fiche ; par WhatsApp, c'est lui.
    for (const k of ['commande', 'livraison']) { expect(mails(k), k).toEqual(['direction@darelmarsa.tn']); expect(pour(k).tel, k).toBe('22 333 444'); }
    // Une sorte que personne ne connaît ne part à aucun contact.
    expect(mails('autre')).toEqual(['direction@darelmarsa.tn']);
    expect(mails('facture', client({ contacts: [ALIA] }))).toEqual(['direction@darelmarsa.tn']);
    expect(mails('facture', client({ contacts: undefined }))).toEqual(['direction@darelmarsa.tn']);
    // Deux personnes pour la même chose : les deux.
    expect(pour('facture', client({ contacts: [LEILA, { ...SAMI, recoit: ['factures'] }] })).to).toBe('compta@darelmarsa.tn, achats@darelmarsa.tn');
  });

  it('tous restent proposés, ceux qui reçoivent d\'abord ; une adresse ne paraît qu\'une fois', () => {
    const f = pour('facture');
    expect(f.sorte).toBe('factures');
    expect(f.mails.map((x: Obj) => [x.nom, x.role, x.valeur, x.recoit, x.principal])).toEqual([
      ['Mme Leïla Mansour', 'Comptable', 'compta@darelmarsa.tn', true, false],
      ['M. Karim', '', 'direction@darelmarsa.tn', false, true],
      ['Alia', '', 'alia@darelmarsa.tn', false, false],
      ['Sami Trabelsi', 'Achats', 'achats@darelmarsa.tn', false, false]]);
    // La fiche porte deux adresses, dont celle d'un contact, écrite autrement ; une case mal remplie ne fait pas d'adresse.
    const deux = pour('facture', client({ email: 'direction@darelmarsa.tn, COMPTA@darelmarsa.tn', contacts: [LEILA, { ...ALIA, email: 'alia chez darelmarsa' }] }));
    expect(deux.mails.map((x: Obj) => x.valeur)).toEqual(['compta@darelmarsa.tn', 'direction@darelmarsa.tn']);
    // Sans adresse sur la fiche ni contact désigné : rien n'est coché d'office, la personne reste proposée.
    const sans = pour('facture', client({ email: '', contacts: [ALIA] }));
    expect([sans.to, sans.mails.length, sans.mails[0].coche]).toEqual(['', 1, false]);
    // Sans nom de contact sur la fiche, c'est le nom du client.
    expect(pour('facture', client({ contact: ' ', contacts: [] })).mails[0].nom).toBe('Hôtel Dar El Marsa');
    expect(C.destinatairesPour(null, 'facture')).toMatchObject({ mails: [], tels: [], to: '', tel: '' });
  });

  it('WhatsApp prend un portable plutôt qu\'un fixe, chez celle qui reçoit la pièce', () => {
    expect(pour('facture').tel).toBe('98 111 222');
    expect(pour('facture').tels.map((x: Obj) => x.valeur)).toEqual(['71 111 222', '98 111 222', '71 000 000', '22 333 444']);
    // Le devis : Sami n'a pas de numéro, celui de la fiche sert (un fixe, faute de mieux).
    expect(pour('devis').tel).toBe('71 000 000');
    expect(pour('devis', client({ phone: '71 000 000 / 55 666 777' })).tel).toBe('55 666 777');
  });

  it('l\'e-mail préparé part à la bonne personne', () => {
    const societe = { ...C.DEFAULT_COMPANY, name: 'Menuiserie Sahel' };
    const piece = (type: string) => ({ id: type, type, number: 'X-1', status: 'envoyé', date: '2026-12-24', dueDate: '2027-01-23', clientId: 'c1', lines: [], payments: [] });
    const data = { ...C.emptyData?.(), documents: [], clients: [client()] };
    expect(C.emailFor('facture', piece('facture'), client(), societe, undefined, data).to).toBe('compta@darelmarsa.tn');
    expect(C.emailFor('devis', piece('devis'), client(), societe, undefined, data).to).toBe('achats@darelmarsa.tn');
    expect(C.emailFor('relance2', piece('facture'), client(), societe, { jours: 12 }, data).to).toBe('compta@darelmarsa.tn');
  });

  it('une recherche lit ses contacts ; aucun document ne les imprime, et le client ne les reçoit pas', () => {
    expect(C.texteContacts(client())).toContain('Mme Leïla Mansour Comptable compta@darelmarsa.tn');
    expect(C.texteContacts(client())).toContain('22333444');
    expect(C.texteContacts({})).toBe('');
    const d = { id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'émise', date: '2026-12-24', clientId: 'c1', currency: 'DT', regimeTva: 'reel', calcul: 2, applyStamp: true, stampFee: 1, withholdingRate: 0, discountRate: 0, payments: [],
      lines: [{ label: 'Porte', description: '', qty: 1, unit: '', unitPrice: 100, vatRate: 19 }] };
    const html = String(C.documentHtml(d, client(), { ...C.DEFAULT_COMPANY, name: 'Menuiserie Sahel', currency: 'DT', stampFee: 1 }, {}));
    expect(html).toContain('M. Karim');
    for (const x of ['Leïla', 'compta@', 'Sami', 'achats@', '98 111 222']) expect(html, x).not.toContain(x);
    expect(CHAMPS_CLIENT).not.toContain('contacts');
    expect(JSON.stringify(nettoyerClient(client()))).not.toContain('Leïla');
    expect(JSON.stringify(C.identiteALEmission(client(), { name: 'Menuiserie Sahel' }))).not.toContain('Leïla');
  });

  it('le commercial et la comptabilité lisent les contacts du client avec sa fiche', () => {
    for (const role of ['commercial', 'comptabilite_interne']) {
      const lus = filtrer([role], [{ collection: 'clients', cle: 'c1', rang: 0, revision: 1, contenu: client() }] as never).objets as unknown as { contenu: Obj }[];
      expect(lus[0]?.contenu.contacts?.length, role).toBe(4);
    }
  });
});
