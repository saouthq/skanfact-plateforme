// (1.390.385, essai du cabinet « Nejla ») Le moteur du Cabinet (cabcore.js), lu tel que le navigateur le reçoit :
//   - N17 : la même facture écrite « Pneus Express » et « PNEUS EXPRESS SUARL » se reconnaît, et rien d'autre ne lui ressemble ;
//   - N4 : le prénom d'un interlocuteur saute son titre (« Dr Olfa Mansar » : Olfa) ;
//   - N9 : un mois tenu au cabinet dont une écriture attend au brouillard n'est pas « prêt » dans les Échéances.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const ICI = path.dirname(new URL(import.meta.url).pathname);
type Achat = { four: string; numero: string; ttc: number; date: string };
type AuLivre = { tiers: string; piece: string; libelle: string; ttc: number; date: string };
type Echeance = { label: string; provisoires: string[]; prets: number; aSaisir: string[] };
type Moteur = {
  memeAchat: (a: Achat, b: AuLivre) => string;
  prenomDuContact: (nom: unknown) => string;
  echeances: (etat: object, jour: string, opts: object) => Echeance[];
};
const bac: { CabCore?: Moteur } = {};
vm.createContext(bac);
vm.runInContext(fs.readFileSync(path.join(ICI, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
const K = bac.CabCore as Moteur;

describe('le moteur du Cabinet (1.390.385)', () => {
  it('la même facture écrite de deux façons se reconnaît, une voisine jamais', () => {
    const facture = { four: 'Pneus Express', numero: 'PE-552', ttc: 1_190_000, date: '2029-03-04' };
    const livre = { tiers: 'PNEUS EXPRESS SUARL', piece: 'AC-0031', libelle: 'Facture PE-552 pneus', ttc: 1_190_000, date: '2029-03-04' };
    expect(K.memeAchat(facture, livre)).toBe('sur');
    // Le numéro dans la case de la pièce, écrit autrement.
    expect(K.memeAchat(facture, { ...livre, piece: 'pe 552', libelle: 'Pneus' })).toBe('sur');
    // Un nom seulement voisin et un autre total : on demande, on n'affirme pas.
    expect(K.memeAchat(facture, { ...livre, ttc: 400_000 })).toBe('ressemble');
    // Le même numéro n'est pas un morceau d'un autre : « 552 » n'est pas « PE-5521 », « 55 » n'est pas « PE-552 ».
    expect(K.memeAchat(facture, { ...livre, libelle: 'Facture PE-5521', ttc: 400_000 })).toBe('');
    expect(K.memeAchat({ ...facture, numero: '55' }, { ...livre, ttc: 400_000 })).toBe('');
    // (1.390.391) Un numéro d'un ou deux chiffres : la pièce entière suffit, à dix jours d'écart ; dans un libellé, il faut
    // qu'il se dise numéro (« 12 » cartons ne sont pas la facture 12).
    const boulons = { four: 'Boulons Sfax', numero: '12', ttc: 119_000, date: '2029-02-14' }, auLivre = { tiers: 'Boulons Sfax', piece: '12', libelle: 'Boulons', ttc: 119_000, date: '2029-02-04' };
    expect(K.memeAchat(boulons, auLivre)).toBe('sur');
    expect(['Facture n° 12', 'Fact. 12 boulons', '12 cartons'].map((libelle) => K.memeAchat(boulons, { ...auLivre, piece: 'AC-0040', libelle }))).toEqual(['sur', 'sur', '']);
    // Une autre facture du même fournisseur, un autre jour : rien. Le même jour et le même total : ça ressemble (deux tickets existent).
    expect(K.memeAchat({ ...facture, numero: 'PE-588', date: '2029-03-20' }, livre)).toBe('');
    expect(K.memeAchat({ ...facture, numero: 'PE-588' }, livre)).toBe('ressemble');
    // Un autre fournisseur, le même numéro et le même total : rien.
    expect(K.memeAchat({ ...facture, four: 'Garage du Sahel' }, livre)).toBe('');
    // Deux garages de noms voisins : un mot en commun ne suffit pas.
    expect(K.memeAchat({ ...facture, four: 'Garage du Sahel' }, { ...livre, tiers: 'Garage du Lac' })).toBe('');
    // Un nom sans mot parlant n'est jamais celui d'un autre.
    expect(K.memeAchat({ ...facture, four: 'STE' }, livre)).toBe('');
    expect(K.memeAchat({ ...facture, four: '' }, { ...livre, tiers: '' })).toBe('');
  });

  it('le prénom d\'un interlocuteur saute son titre, et ne l\'invente pas', () => {
    expect(K.prenomDuContact('Dr Olfa Mansar')).toBe('Olfa');
    expect(K.prenomDuContact('Mme. Salma Trabelsi · gérante')).toBe('Salma');
    expect(K.prenomDuContact('Hédi Ben Ali')).toBe('Hédi');
    // Un titre et un seul nom : on ne sait pas si c'est un prénom, les deux se disent.
    expect(K.prenomDuContact('Dr Mansar')).toBe('Dr Mansar');
    expect(K.prenomDuContact('M. et Mme Ayari')).toBe('M.');
    expect(K.prenomDuContact('Maha')).toBe('Maha');
    expect(K.prenomDuContact(null)).toBe('');
    // (1.390.493) Le nom qu'un client a tapé lui-même à son inscription : en majuscules, son nom d'abord, sa société, ou son adresse.
    expect(['AHMED BEN SALAH', 'JEAN-PIERRE Haddad', 'Ali', 'ALI', 'Me ZIED'].map((n) => K.prenomDuContact(n))).toEqual(['Ahmed', 'Jean-Pierre', 'Ali', 'Ali', 'Me Zied']);
    expect(['BEN SALAH Ahmed', 'El Fehri', 'Société Ennour', 'Ste. Frigo du Cap'].map((n) => K.prenomDuContact(n))).toEqual(['Ben Salah Ahmed', 'El Fehri', 'Société Ennour', 'Ste. Frigo du Cap']);
    expect(K.prenomDuContact('contact@frigo.exemple.tn')).toBe('');
  });

  it('un mois tenu dont une écriture attend au brouillard n\'est pas prêt à déclarer', () => {
    const etat = { dossiers: [{ id: 'a', name: 'Garage A', manual: true, from: '2026-08' }, { id: 'b', name: 'Café B', manual: true, from: '2026-08' }], settings: {} };
    const livre = (brouillards: number) => ({ exercices: [{ annee: 2026, du: '2026-01-01', au: '2026-12-31', production: {
      '2026-08': { ecritures: 4, validees: 4 - brouillards, brouillards }, '2026-09': { ecritures: 3, validees: 3, brouillards: 0 } } }] });
    const lues = K.echeances(etat, '2026-10-10', { tenus: { a: livre(1), b: livre(0) }, declares: {} });
    const tva = (mois: string) => { const e = lues.find((x) => x.label === mois); return e && [[...e.provisoires], e.prets, [...e.aSaisir]]; };
    expect(tva('TVA d\'août 2026')).toEqual([['Garage A'], 1, []]);
    expect(tva('TVA de septembre 2026')).toEqual([[], 2, []]);
  });
});
