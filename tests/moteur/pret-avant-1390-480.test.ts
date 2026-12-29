// Un prêt pris avant SkanFact (1.390.480 ; constat 57 de la session des vidéos, 29/12/2026) : l'échéance payée allait au compte des emprunts, que rien n'avait rempli,
// et le bilan disait « Emprunts − 310,000 ». Ce que le moteur tient : il voit ce qui manque, il écrit ce qu'il restait à rembourser contre le report à nouveau, comme le
// solde de départ d'un compte en banque, et il refuse ce que les échéances déjà notées démentent.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;
const C = ecranDeLaPlateforme('core.js') as Obj;
const societe = { ...C.DEFAULT_COMPANY, currency: 'DT' };
const ech = (id: string, date: string, amount: number, interets = 0): Obj => ({ id, date, kind: 'emprunt', amount, ...(interets ? { interets } : {}), accountId: 'b', label: 'Échéance du prêt', method: 'virement' });
const dossier = (o: Obj = {}): Obj => C.migrateData({ company: societe, accounts: [{ id: 'b', name: 'Banque', kind: 'banque', isDefault: true, opening: 5000, openingDate: '2026-09-01' }], movements: [], ...o });
const emprunts = (d: Obj) => (C.etatsFinanciers(d, societe, '2026', '2026-12-29', {}).passif as Obj[]).find((g) => /emprunts/.test(g.titre))?.total;

describe('un prêt d\'avant SkanFact (1.390.480)', () => {
  it('une échéance d\'un prêt inconnu se voit ; dire ce qu\'il restait remet le bilan d\'aplomb', () => {
    const d = dossier({ movements: [ech('m1', '2026-11-05', 400, 90), ech('m2', '2026-12-05', 400, 87.654)] });
    // 310 et 312,346 de capital : les intérêts sont une charge, ils ne diminuent pas la dette.
    expect(C.pretSansDepart(d, societe, '2026-11-30')).toEqual({ manque: 310, depuis: '2026-11-05' });
    expect(C.pretSansDepart(d, societe, '2026-12-29')).toEqual({ manque: 622.346, depuis: '2026-11-05' });
    expect(emprunts(d)).toBe(-622.346);
    const r = C.reprendreUnPret(d, societe, { montant: 9500.5, date: '2026-09-01', nom: 'Prêt BIAT, camion' }, '2026-12-29');
    expect([r.refus, r.reste, r.od.piece, r.od.label]).toEqual([undefined, 8878.154, 'OD-2026-001', 'Prêt BIAT, camion : ce qu\'il restait à rembourser']);
    expect(r.od.lignes.map((l: Obj) => [l.compte, l.debit, l.credit])).toEqual([['12', 9500.5, 0], ['16', 0, 9500.5]]);
    expect(C.odValide(r.od, societe).ok).toBe(true);
    expect(emprunts(d)).toBe(8878.154);
    expect(C.pretSansDepart(d, societe, '2026-12-29')).toBe(null);
    const e = C.etatsFinanciers(d, societe, '2026', '2026-12-29', {});
    expect([e.equilibre, e.totalActif]).toEqual([true, e.totalPassif]);
    // Le résultat ne bouge pas : une dette reprise n'est ni une charge ni un produit.
    expect(e.resultat).toBe(-177.654);
  });

  it('un prêt reçu, ou repris par une opération diverse à un sous-compte, ne manque pas', () => {
    const recu = { id: 'm0', date: '2026-10-01', kind: 'pret', amount: 1000, accountId: 'b', label: 'Prêt', method: 'virement' };
    expect(C.pretSansDepart(dossier({ movements: [recu, ech('m1', '2026-11-05', 400, 90)] }), societe, '2026-12-29')).toBe(null);
    const od = { id: 'o1', date: '2026-09-01', piece: 'OD-2026-001', label: 'Reprise', lignes: [{ compte: '12', debit: 5000, credit: 0 }, { compte: '162', debit: 0, credit: 5000 }] };
    expect(C.pretSansDepart(dossier({ movements: [ech('m1', '2026-11-05', 400, 90)], ecrituresOD: [od] }), societe, '2026-12-29')).toBe(null);
    // Remboursé au-delà de ce qui était connu : il manque la différence.
    expect(C.pretSansDepart(dossier({ movements: [recu, ech('m1', '2026-11-05', 1200, 90)] }), societe, '2026-12-29')).toEqual({ manque: 110, depuis: '2026-11-05' });
    expect(C.pretSansDepart(dossier(), societe, '2026-12-29')).toBe(null);
  });

  it('chaque refus dit ce qui ne va pas, et n\'écrit rien', () => {
    const d = dossier({ movements: [ech('m1', '2026-11-05', 400, 90)] });
    const refus = (f: Obj) => { const r = C.reprendreUnPret(d, societe, f, '2026-12-29'); return [String(r.refus).replace(/[\u00a0\u202f]/g, ' '), r.champ]; };
    expect(refus({ montant: 0, date: '2026-09-01' })).toEqual(['Écris ce qu\'il te restait à rembourser, en chiffres : par exemple 9 500,000.', 'montant']);
    expect(refus({ montant: 9000, date: '' })).toEqual(['Choisis le jour de ce montant.', 'date']);
    expect(refus({ montant: 9000, date: '2027-01-02' })).toEqual(['Ce jour est à venir : c\'est ce qu\'il te restait à rembourser avant aujourd\'hui.', 'date']);
    expect(refus({ montant: 9000, date: '2026-11-20' })).toEqual(['Ta première échéance notée ici est du 05/11/2026 : dis ce qu\'il te restait à rembourser avant elle.', 'date']);
    expect(refus({ montant: 200, date: '2026-09-01' })).toEqual(['Tu as déjà remboursé 310,000 DT depuis : il te restait au moins cette somme.', 'montant']);
    expect(d.ecrituresOD).toEqual([]);
  });

  it('un prêt repris ne réclame pas l\'acompte de l\'impôt à une entreprise née cette année ; un vrai report, si', () => {
    const d = dossier({ movements: [ech('m1', '2026-11-05', 400, 90)] });
    expect(C.acompteReclame(d, '2026-12-29')).toBe(false);
    C.reprendreUnPret(d, societe, { montant: 9000, date: '2026-09-01' }, '2026-12-29');
    expect(C.acompteReclame(d, '2026-12-29')).toBe(false);
    d.ecrituresOD.push({ id: 'o2', date: '2026-09-01', piece: 'OD-2026-002', label: 'Reprise', lignes: [{ compte: '532', debit: 100, credit: 0 }, { compte: '12', debit: 0, credit: 100 }] });
    expect(C.acompteReclame(d, '2026-12-29')).toBe(true);
  });
});
