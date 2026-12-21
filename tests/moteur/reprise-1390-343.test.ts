// Une facture d'avant SkanFact saisie à la main (1.390.343 ; essai comptable de deux ans, T16 et T35).
// La gérante démarre SkanFact le 1er mars 2027 : le Café Errachid lui doit encore 1 846,275 DT sur sa facture F-118 du
// 12 février (2 346,275 DT TTC, 500 déjà versés). Sans fichier à donner à l'IA, rien ne permettait de le noter, donc ni de
// l'encaisser ni de le relancer. Ce que ce fichier tient :
//   - le contrôle passe AVANT d'écrire, et le refus nomme la case : numéro vide ou déjà là (chez ce client, ou émis dans
//     SkanFact), date à venir, échéance avant la facture, montant nul, reste négatif ou plus grand que la facture ;
//   - la facture ajoutée rejoint les autres : son reste se lit dans la liste des factures ouvertes (et son total), elle
//     s'encaisse, et son règlement crédite le compte du client ;
//   - un reste à zéro la dit payée, sans rien à encaisser.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Vente = Obj & { id: string; number: string; reste: number; ttc: number; paye: boolean; source: string; clientId: string };
const C = ecranDeLaPlateforme('core.js') as {
  ajouterVenteAvant: (d: unknown, cid: string, f: Obj, t: string) => { refus?: string; champ?: string; vente?: Vente };
  encaisserVenteAvant: (d: unknown, id: string, r: Obj, t: string) => { refus?: string; reglement?: Obj & { amount: number } };
  ventesAvantOuvertes: (d: unknown, t: string) => { liste: { v: Vente; reste: number }[]; total: number };
  paymentsJournal: (d: unknown, c: unknown, p: object) => (Obj & { amount: number; venteAvantId?: string })[];
};
const AUJ = '2027-03-01';
const company = { currency: 'TND', stampFee: 1, name: 'Fournitures El Amen' };

function dossier() {
  return {
    accounts: [{ id: 'bq', kind: 'banque', isDefault: true, opening: 0, name: 'Compte courant' }],
    clients: [{ id: 'c1', name: 'Café Errachid' }, { id: 'c2', name: 'Pâtisserie Ben Yedder' }], suppliers: [], purchases: [], movements: [],
    documents: [{ id: 'd1', type: 'facture', number: 'FAC-2027-0001', clientId: 'c2', status: 'émise', date: '2027-03-01', lines: [] }],
    ventesAvant: [{ id: 'va0', number: 'F-097', date: '2026-12-02', dueDate: '', clientId: 'c2', ttc: 410.5, reste: 410.5, paye: false, payments: [], source: 'import' }] as Vente[],
  };
}
const F118 = { number: 'F-118', date: '2027-02-12', dueDate: '2027-03-14', ttc: 2346.275, reste: 1846.275, subject: 'Vitrine réfrigérée' };

describe('une facture d\'avant SkanFact saisie à la main (1.390.343)', () => {
  it('refuse ce qui ne va pas AVANT d\'écrire, et nomme la case', () => {
    const cas: [Obj, string, RegExp][] = [
      [{ ...F118, number: '  ' }, 'number', /numéro/],
      [{ ...F118, number: 'f-097' }, 'number', /déjà là/],
      [{ ...F118, number: 'FAC-2027-0001' }, 'number', /émise dans SkanFact/],
      [{ ...F118, date: '' }, 'date', /date/],
      [{ ...F118, date: '2027-03-02' }, 'date', /à venir/],
      [{ ...F118, dueDate: '2027-02-11' }, 'dueDate', /échéance/],
      [{ ...F118, ttc: 0 }, 'ttc', /plus grand que zéro/],
      [{ ...F118, reste: -1 }, 'reste', /négatif/],
      [{ ...F118, reste: 2346.276 }, 'reste', /dépasse/],
    ];
    for (const [f, champ, motif] of cas) {
      // « f-097 » est déjà là chez la Pâtisserie, pas chez le Café : le doublon se cherche chez le même client.
      const d = dossier();
      const cid = f.number === 'f-097' ? 'c2' : 'c1';
      const avant = JSON.stringify(d);
      const r = C.ajouterVenteAvant(d, cid, f, AUJ);
      expect(r.vente, `${String(f.number)} / ${champ}`).toBeUndefined();
      expect(r.champ).toBe(champ);
      expect(r.refus).toMatch(motif);
      expect(JSON.stringify(d)).toBe(avant);
    }
    // Le même numéro chez un AUTRE client est une autre facture : il passe.
    const d = dossier();
    expect(C.ajouterVenteAvant(d, 'c1', { ...F118, number: 'F-097' }, AUJ).vente).toBeTruthy();
  });

  it('s\'ajoute, se lit parmi les factures ouvertes et s\'encaisse au compte du client', () => {
    const d = dossier();
    const r = C.ajouterVenteAvant(d, 'c1', F118, AUJ);
    const v = r.vente as Vente;
    expect(r.refus).toBeUndefined();
    expect(v).toMatchObject({ number: 'F-118', clientId: 'c1', ttc: 2346.275, reste: 1846.275, paye: false, source: 'saisie', subject: 'Vitrine réfrigérée' });
    expect(d.ventesAvant.map(x => x.id)).toContain(v.id);
    const o = C.ventesAvantOuvertes(d, AUJ);
    expect(o.liste.find(x => x.v.id === v.id)?.reste).toBe(1846.275);
    expect(Math.round(o.total * 1000)).toBe(Math.round((1846.275 + 410.5) * 1000));
    // Elle s'encaisse comme une facture importée : le reste baisse, le règlement va au journal.
    const e = C.encaisserVenteAvant(d, v.id, { date: AUJ, amount: 846.275, method: 'virement', accountId: 'bq' }, AUJ);
    expect(e.refus).toBeUndefined();
    expect(d.ventesAvant.find(x => x.id === v.id)?.reste).toBe(1000);
    const regl = C.paymentsJournal(d, company, { from: '2027-01-01', to: '2027-12-31' }).filter(p => p.venteAvantId === v.id);
    expect(regl.map(p => p.amount)).toEqual([846.275]);
  });

  it('un reste à zéro la dit payée, sans rien à encaisser', () => {
    const d = dossier();
    const v = C.ajouterVenteAvant(d, 'c1', { ...F118, reste: 0 }, AUJ).vente as Vente;
    expect(v).toMatchObject({ paye: true, reste: 0 });
    expect(C.ventesAvantOuvertes(d, AUJ).liste.some(x => x.v.id === v.id)).toBe(false);
    // Sans reste donné, tout le montant reste à encaisser.
    const w = C.ajouterVenteAvant(d, 'c1', { ...F118, number: 'F-119', reste: null }, AUJ).vente as Vente;
    expect(w.reste).toBe(2346.275);
  });
});
