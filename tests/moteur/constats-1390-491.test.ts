// Constats des vidéos sur la paie et la comptabilité (1.390.491 ; constats 37 et 66 du 29/12/2026), côté calcul.
//   - 37 : une déclaration déposée se reconnaît à son MOIS. Son jour limite passé du 28 au 15 dans « Échéances », tout ce qui était noté déposé redevenait « à
//     faire », et « en retard » ;
//   - 66 : un relevé de banque envoyé au cabinet se lisait dans Achats, « ton cabinet la saisit ».
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const JOUR = '2026-12-27';
const vente = (id: string, date: string, ht: number): Obj => ({ id, type: 'facture', status: 'envoyée', number: `FAC-${id}`, clientId: 'c1', date, dueDate: date, issuedTs: 1, applyStamp: true, stampFee: 1, withholdingRate: 0, payments: [],
  lines: [{ label: 'Affiche', qty: 1, unitPrice: ht, vatRate: 19 }] });
const studio = (plus: Obj = {}): Obj => ({ company: { ...C.DEFAULT_COMPANY, name: 'Studio', formeJuridique: 'morale', currency: 'DT', stampFee: 1 }, clients: [{ id: 'c1', name: 'Hôtel' }], suppliers: [], purchases: [], movements: [], accounts: [], recurring: [],
  employees: [], payslips: [], socialFilings: [], closedUntil: '2026-09-30', documents: [vente('1', '2026-10-08', 1500), vente('2', '2026-11-21', 1249.5)], fiscalFilings: [{ id: 'tva@2026-11-28', at: 1 }], ...plus });
// Le jour limite de la TVA, changé dans « Échéances › Changer ».
const auJour = (d: Obj, jour: number): Obj => ({ ...d, fiscalDeadlines: (C.fiscalDeadlines(d) as Obj[]).map((r) => (r.id === 'tva' ? { ...r, day: jour } : r)) });
const page = (d: Obj) => C.pageDesEcheances(d, { today: JOUR, company: d.company }) as { retards: Obj[]; faites: Obj[] };

describe('(1.390.491, constat 37) une déclaration déposée le reste quand son jour limite change', () => {
  it('octobre, déposé au jour limite du 28, reste déposé quand on passe au 15 : ni « à faire », ni « en retard »', () => {
    const d = auJour(studio(), 15);
    // Le réglage a pris : novembre, pas déposé, est en retard depuis le 15 décembre.
    expect(page(d).retards.map((x) => [x.cle, x.limite])).toEqual([['tva-2026-11', '2026-12-15']]);
    expect(page(d).faites.map((x) => x.cle)).toEqual(['tva-2026-10']);
    expect((C.calendrierFiscal(d, JOUR, 60, { company: d.company }) as Obj[]).filter((x) => x.retard).map((x) => x.date)).toEqual(['2026-12-15']);
    // La même chose dans l'autre sens, et pour une note faite après le changement.
    expect(page(studio({ fiscalFilings: [{ id: 'tva@2026-11-15', at: 1 }] })).retards).toEqual([]);
  });
  it('un mois n\'en couvre pas un autre, une règle non plus', () => {
    const fait = C.fiscalDone(studio());
    expect(['tva@2026-11-15', 'tva@2026-11-28', 'tva@2026-12-28', 'tva@2025-11-28', 'acompte@2026-11-28'].map((id) => fait.has(id))).toEqual([true, true, false, false, false]);
    expect(C.fiscalDone({}).has('tva@2026-11-28')).toBe(false);
  });
});

describe('(1.390.491, constat 66) ce qui part au cabinet n\'est pas toujours une facture à saisir', () => {
  const m = (nom: string, plus: Obj = {}): Obj => ({ id: 'm1', cote: 'entreprise', fichier: { nom }, piece: null, texte: '', ...plus });
  const demande = (texte: string) => [{ id: 'd1', cote: 'cabinet', demande: { texte }, texte: '' }, m('IMG_2231.jpg', { repondA: 'd1' })];
  const vu = (L: Obj[]) => C.envoiDAchat(L[1], L) as boolean;
  it('un relevé, un contrat, un bulletin : non ; le mot, le nom du fichier ou la demande suffisent à le dire', () => {
    expect(['Releve_BIAT_novembre.pdf', 'relevé-de-banque.pdf', 'Extrait de compte 11-2026.pdf', 'Contrat de bail.pdf', 'Bulletin novembre.pdf', 'Statuts.pdf'].filter((n) => C.envoiDAchat(m(n), []))).toEqual([]);
    expect(C.envoiDAchat(m('scan0004.pdf', { texte: 'Voici le relevé de la BIAT' }), [])).toBe(false);
    expect([vu(demande('Le relevé de banque de novembre')), vu(demande('L\'état du stock au 31/12')), vu(demande('La facture du gasoil du 12'))]).toEqual([false, false, true]);
  });
  it('une photo sans un mot, une facture, un ticket : oui ; « facture » l\'emporte, et une pièce déjà rattachée à un achat aussi', () => {
    expect(['IMG_2231.jpg', 'facture STEG.pdf', 'Ticket gasoil.jpg', 'relevement-coffre.jpg'].map((n) => C.envoiDAchat(m(n), []))).toEqual([true, true, true, true]);
    expect(C.envoiDAchat(m('Contrat maintenance.pdf', { texte: 'la facture du contrat' }), [])).toBe(true);
    expect(C.envoiDAchat(m('Releve.pdf', { achat: { id: 'a1', libelle: 'BN-12' } }), [])).toBe(true);
    // Une facture de vente jointe, un message sans fichier : jamais un achat.
    expect([C.envoiDAchat(m('x.pdf', { piece: { genre: 'facture', id: 'f1' } }), []), C.envoiDAchat({ id: 'm2', texte: 'Merci' }, [])]).toEqual([false, false]);
  });
});
