// 1.390.415 — La demande du mois ne demande que ce qui manque.
//
// Le cabinet refaisait chaque mois la même demande, à tout le monde. `demandeDuMois` prend ce que le serveur a lu des livres d'un
// client et rend ce qu'on lui demande, coché d'avance. Ici, ses règles une à une :
//   - un client à jour ne donne rien ;
//   - le relevé porte le nom de sa banque ; reçu mais pas importé, c'est au cabinet de travailler, pas au client ;
//   - un achat sans justificatif se nomme par son numéro, sinon par son montant et son jour ;
//   - ce que la banque ou l'État prélève n'a pas de facture ; un libellé que le cabinet connaît non plus ;
//   - ce qui est déjà demandé reste là, décoché, avec sa date ; une demande d'un autre mois, ou d'une autre banque, n'y change rien ;
//   - dix pièces au plus par message ;
//   - et le message : le prénom, les ventes et les achats qui s'enregistrent, l'élision (« d'octobre »).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const bac: Obj = {};
bac.self = bac;
vm.createContext(bac);
vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac);
const K = bac.CabCore as Obj;

const LU = { livre: true, banqueSuivie: true, banques: 1, releves: [], relevesRecus: 0, achats: [], paiements: [] };
const net = (s: string) => s.replace(/\s+/g, ' ');
const demande = (lu: Obj = {}, o: Obj = {}) => (K.demandeDuMois({ ...LU, ...lu }, { mois: '2026-11', ...o }) as Obj[]).map((x) => [net(x.texte), x.coche, x.pourquoi]);
const paiement = (libelle: string, plus: Obj = {}) => ({ ligne: libelle, libelle, reference: '', le: '2026-11-12', montant: '340000', banque: 'BIAT', ...plus });
const BIAT = { compte: '532', banque: 'BIAT' }, ATTIJARI = { compte: '5321', banque: 'Attijari' };

describe('1.390.415 — la demande du mois', () => {
  it('un client à jour ne reçoit rien ; sans ventes ni achats, on le lui dit, une fois', () => {
    expect(demande()).toEqual([]);
    expect(demande({}, { livres: true })).toEqual([['Ses ventes et ses achats de novembre', true, '']]);
    expect(demande({}, { livres: true, relance: 'le 03/12' })).toEqual([['Ses ventes et ses achats de novembre', false, 'déjà demandé le 03/12']]);
  });

  it('le relevé porte le nom de sa banque ; déjà reçu, il ne se redemande pas', () => {
    expect(demande({ banques: 2, releves: [BIAT, ATTIJARI] })).toEqual([['Le relevé BIAT de novembre', true, ''], ['Le relevé Attijari de novembre', true, '']]);
    expect(demande({ banques: 2, releves: [BIAT, { ...ATTIJARI, banque: 'BIAT' }] }).map((x) => x[0])).toEqual(['Le relevé BIAT de novembre (compte 532)', 'Le relevé BIAT de novembre (compte 5321)']);
    expect(demande({ banques: 1, releves: [BIAT], relevesRecus: 1 })).toEqual([]);
    expect(demande({ banques: 2, releves: [BIAT, ATTIJARI], relevesRecus: 1 }).map((x) => x.slice(1))).toEqual([[false, '1 relevé reçu, à importer'], [false, '1 relevé reçu, à importer']]);
    // Sans banque connue : seulement si la banque bouge dans ses livres, ou s'il n'en a pas encore.
    expect(demande({ banques: 0, banqueSuivie: true })).toEqual([['Le relevé bancaire de novembre', true, '']]);
    expect(demande({ banques: 0, banqueSuivie: false, livre: false })).toEqual([['Le relevé bancaire de novembre', true, '']]);
    expect(demande({ banques: 0, banqueSuivie: false, livre: true })).toEqual([]);
  });

  it('un achat se nomme par son numéro, sinon par son montant et son jour', () => {
    expect(demande({ achats: [{ ecriture: 'a', piece: 'F-123', tiers: 'STEG', le: '2026-11-12', montant: '85400' }, { ecriture: 'b', piece: null, tiers: null, le: '2026-11-03', montant: '1250005' }] }))
      .toEqual([['La facture STEG n° F-123 (85,400 DT, du 12/11)', true, ''], ['Le justificatif de la dépense de 1 250,005 DT du 03/11', true, '']]);
  });

  it('un paiement sans facture se demande ; un prélèvement, un impôt ou un libellé connu, non', () => {
    const dits = demande({ paiements: [paiement('VIR STE ALPHA'), paiement('CHQ 0001234'), paiement('REGLT', { ligne: 'x', montant: '1250500' }),
      ...['FRAIS TENUE DE COMPTE', 'COMMISSION VIREMENT', 'Agios T4', 'INTÉRÊTS DÉBITEURS', 'RETRAIT GAB LAC', 'VIR SALAIRE NOVEMBRE', 'PAIE 11', 'CNSS T3', 'RECETTE DES FINANCES', 'ECHEANCE CREDIT AUTO', 'REMBOURSEMENT PRET'].map((l) => paiement(l)),
      paiement('PRLV TOPNET')] }, { connue: (lib: string, montant: number) => lib === 'PRLV TOPNET' && montant === -340 });
    expect(dits).toEqual([['La facture du paiement de 340,000 DT du 12/11 (VIR STE ALPHA)', true, ''], ['La facture payée par le chèque n° 0001234 de 340,000 DT du 12/11', true, ''],
      ['La facture du paiement de 1 250,500 DT du 12/11 (REGLT)', true, '']]);
    // « PAIEMENT » n'est pas « PAIE », « FRAISES » n'est pas « FRAIS ».
    expect(demande({ paiements: [paiement('PAIEMENT CARTE'), paiement('LES FRAISES DE KORBA')] }).map((x) => x[1])).toEqual([true, true]);
  });

  it('ce qui est déjà demandé reste décoché, avec sa date', () => {
    const lu = { banques: 2, releves: [BIAT, ATTIJARI], achats: [{ ecriture: 'a', piece: 'F-123', tiers: 'STEG', le: '2026-11-12', montant: '85400' }], paiements: [paiement('VIR STE ALPHA')] };
    const coches = (textes: (string | Obj)[]) => demande(lu, { demandes: textes.map((x) => (typeof x === 'string' ? { texte: x, demandeeLe: '2026-12-02T09:00:00Z', pour: '2026-12-05' } : { demandeeLe: '2026-12-02T09:00:00Z', ...x })) }).map((x) => x[1]);
    expect(coches([])).toEqual([true, true, true, true]);
    // La même demande que celle que cette fenêtre envoie, espaces fines comprises.
    expect(coches(['Le relevé BIAT de novembre', 'La facture STEG n° F-123 (85,400 DT, du 12/11)', 'La facture du paiement de 340,000\u00a0DT du 12/11 (VIR STE ALPHA)'])).toEqual([false, true, false, false]);
    expect(demande(lu, { demandes: [{ texte: 'Le relevé BIAT de novembre', demandeeLe: '2026-12-02T09:00:00Z', pour: '2026-12-05' }] })[0]).toEqual(['Le relevé BIAT de novembre', false, 'déjà demandé, pour le 05/12']);
    // Ce que les autres fenêtres écrivent : la relance (« Vos relevés »), la déclaration (« les factures d'achat de… »), le classeur.
    expect(coches(['Vos relevés bancaires de novembre'])).toEqual([false, false, true, true]);
    expect(coches(['Les factures d\'achat de novembre 2026 qui manquent'])).toEqual([true, true, false, true]);
    expect(coches(['la pièce du paiement du 12/11'])).toEqual([true, true, true, false]);
    // Une autre pièce, un autre mois, une demande d'avant ce mois, une demande déjà reçue : rien n'est fait.
    expect(coches(['Vos relevés bancaires d\'octobre', 'la pièce du paiement du 13/11', 'La facture du paiement de 95,000 DT du 12/11 (VIR BETA)', { texte: 'Le relevé BIAT de novembre', demandeeLe: '2025-12-03T09:00:00Z' }, { texte: 'Le relevé Attijari de novembre', recueLe: '2026-12-03T09:00:00Z' }])).toEqual([true, true, true, true]);
  });

  it('ce que le comptable a décoché en envoyant ne se recoche pas tout seul, et laisse sa place aux autres', () => {
    const lu = { banques: 1, achats: [{ ecriture: 'a', piece: 'F-123', tiers: 'STEG', le: '2026-11-12', montant: '85400' }], paiements: [paiement('VIR STE ALPHA')] };
    expect(demande(lu, { laisses: { 'a:a': '2026-12-02' } }).map((x) => x.slice(1))).toEqual([[false, 'laissé de côté le 02/12'], [true, '']]);
    // Demandé depuis : c'est la demande qui se dit.
    expect(demande(lu, { laisses: { 'a:a': '2026-12-02' }, demandes: [{ texte: 'La facture STEG n° F-123', demandeeLe: '2026-12-03T09:00:00Z', pour: '2026-12-05' }] })[0]?.[2]).toBe('déjà demandé, pour le 05/12');
    const achats = Array.from({ length: 11 }, (_, i) => ({ ecriture: `a${i}`, piece: `F-${100 + i}`, tiers: 'STEG', le: '2026-11-12', montant: '85400' }));
    expect(demande({ achats }, { laisses: { 'a:a0': '2026-12-02' } }).filter((x) => x[1])).toHaveLength(10);
  });

  it('dix pièces au plus par message : les suivantes attendent, et le disent', () => {
    const achats = Array.from({ length: 12 }, (_, i) => ({ ecriture: `a${i}`, piece: `F-${100 + i}`, tiers: 'STEG', le: '2026-11-12', montant: '85400' }));
    const dits = demande({ achats }, { livres: true });
    expect(dits.filter((x) => x[1])).toHaveLength(11); // ses ventes et ses achats ne sont pas une pièce
    expect(dits.slice(11)).toEqual([['La facture STEG n° F-110 (85,400 DT, du 12/11)', false, '10 pièces au plus par envoi'], ['La facture STEG n° F-111 (85,400 DT, du 12/11)', false, '10 pièces au plus par envoi']]);
  });

  it('le message : son prénom, ce qui s\'enregistre et ce qui s\'envoie', () => {
    const mot = 'Bonjour {client}, voici ce qu\'il me manque pour tenir votre comptabilité de {mois}.';
    expect(K.messageDuMois(mot, { prenom: 'Sarra', mois: '2026-11', livres: true, pieces: 2 })).toBe('Bonjour Sarra, voici ce qu\'il me manque pour tenir votre comptabilité de novembre. Vos ventes et vos achats de novembre ne sont pas encore dans SkanFact : enregistrez-les, je les vois dès qu\'ils y sont, sans rien avoir à m\'envoyer. Pour chaque pièce demandée ci-dessous, une photo ou un PDF suffit. Merci.');
    expect(K.messageDuMois(mot, { prenom: '', mois: '2026-10', livres: false, pieces: 1 })).toBe('Bonjour, voici ce qu\'il me manque pour tenir votre comptabilité d\'octobre. Pour la pièce demandée ci-dessous, une photo ou un PDF suffit. Merci.');
  });
});
