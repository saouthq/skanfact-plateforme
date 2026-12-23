// 1.390.399 (V46) — la Banque du Cabinet et les écritures contre-passées : ni l'original ni son miroir ne sont des pièces à payer.
// Un règlement contre-passé revenait en « facture » à son propre numéro (BQ-1), pendant que la vraie facture restait soldée ; et
// de deux factures du même montant, c'est l'annulée que la Banque proposait de payer.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { compte: string; debit: number; credit: number; tiers?: string; libelle?: string };
type Ecriture = { id: string; date: string; journal: string; piece: string; libelle: string; statut: string; contrepasseDe?: string; lignes: Ligne[] };
type Face = { ecritureId: string; ligne: number };
type LigneReleve = { id: string; date: string; libelle: string; reference: string; montant: number; rapprochement?: Face & { niveau: string; autres?: Face[] } };
type Livre = { ecritures: Ecriture[]; releves: { id: string; compte: string; lignes: LigneReleve[] }[] };
type Piece = { piece: string; reste: number; entiere: boolean };
type Candidat = Face & { annulee?: boolean };
const KC = ecranDeLaPlateforme('compta.js') as {
  candidatsDeLigne: (livre: Livre, releve: string, ligne: string) => { niveau: string; meilleur: Candidat | null; candidats: Candidat[]; libres: Candidat[] };
  rapprocherAuto: (livre: Livre, releve: string) => { compte: Record<string, number> };
  remiseDeLigne: (livre: Livre, releve: string, ligne: string) => { ecritures: Face[]; combinaisons: number };
  piecesOuvertes: (livre: Livre, sens: number) => Piece[];
  reponsesDeLigne: (livre: Livre, releve: string, ligne: string) => { proposees: Piece[] };
  ecritureDeReglement: (ligne: LigneReleve, pieces: Piece[], opts: { compte: string }) => { journal: string; date: string; piece: string; libelle: string; lignes: Ligne[] };
};
const ecr = (id: string, date: string, journal: string, piece: string, lignes: [string, number, number, string?][]): Ecriture => ({ id, date, journal, piece, libelle: piece, statut: 'validee',
  lignes: lignes.map(([compte, debit, credit, tiers = '']) => ({ compte, debit, credit, tiers, libelle: piece })) });
const achat = (id: string, date: string, piece: string, ttc: number) => ecr(id, date, 'AC', piece, ttc > 0 ? [['601', ttc, 0], ['401', 0, ttc, 'Medequip']] : [['401', -ttc, 0, 'Medequip'], ['609', 0, -ttc]]);
const vente = (id: string, date: string, piece: string, ttc: number) => ecr(id, date, 'VT', piece, [['411', ttc, 0, 'Hôtel Ulysse'], ['706', 0, ttc]]);
// Ce que fait le geste « Contre-passer » : l'original change d'état, son miroir porte la même pièce, débit et crédit échangés.
const contrepassee = (e: Ecriture, date: string): Ecriture[] => [{ ...e, statut: 'contrepassee' },
  { ...e, id: `cp-${e.id}`, date, libelle: `Contre-passation — ${e.libelle}`, statut: 'validee', contrepasseDe: e.id, lignes: e.lignes.map((l) => ({ ...l, debit: l.credit, credit: l.debit })) }];
const livre = (ecritures: Ecriture[], montant = -1, libelle = 'VIR EMIS'): Livre => ({ ecritures, releves: [{ id: 'r', compte: '532', lignes: [{ id: 'l1', date: '2029-03-20', libelle, reference: '', montant }] }] });
const ouvertes = (E: Ecriture[], sens = -1) => KC.piecesOuvertes(livre(E), sens).map((p) => [p.piece, p.reste, p.entiere]).sort();
const payer = (E: Ecriture[], montant: number, id: string): Ecriture => {
  const l = livre(E, montant).releves[0]?.lignes[0] as LigneReleve;
  return { ...KC.ecritureDeReglement(l, KC.piecesOuvertes(livre(E), Math.sign(montant)), { compte: '532' }), id, piece: 'BQ-1', statut: 'validee' };
};

describe('une écriture contre-passée ne se paie pas', () => {
  it('le règlement contre-passé rouvre SA facture, et n\'en devient pas une', () => {
    const E = [achat('a1', '2029-02-10', 'ME-340', 1200.125)], b = payer(E, -1200.125, 'b1');
    expect(ouvertes([...E, b])).toEqual([]);
    expect(ouvertes([...E, ...contrepassee(b, '2029-03-22')])).toEqual([['ME-340', -1200.125, true]]);
    // Payé au net de son avoir : la facture et l'avoir reviennent, et la ligne de la banque les retrouve ensemble.
    const F = [...E, achat('av', '2029-03-05', 'AV-12', -487.5)], n = payer(F, -712.625, 'b2'), apres = [...F, ...contrepassee(n, '2029-03-22')];
    expect(ouvertes([...F, n])).toEqual([]);
    expect(ouvertes(apres)).toEqual([['AV-12', 487.5, true], ['ME-340', -1200.125, true]]);
    expect(KC.reponsesDeLigne(livre(apres, -712.625, 'VIR MEDEQUIP'), 'r', 'l1').proposees.map((p) => p.piece).sort()).toEqual(['AV-12', 'ME-340']);
    // Du côté des clients, pareil.
    const V = [vente('v1', '2029-02-10', 'FAC-044', 903.118)], c = payer(V, 903.118, 'b3');
    expect(ouvertes([...V, c], 1)).toEqual([]);
    expect(ouvertes([...V, ...contrepassee(c, '2029-03-22')], 1)).toEqual([['FAC-044', 903.118, true]]);
  });

  it('de deux factures du même montant, l\'annulée ne se propose plus à la place de l\'autre', () => {
    const E = [achat('a1', '2029-02-10', 'ME-311', 1000.5), ...contrepassee(achat('a2', '2029-03-01', 'ME-340', 1000.5), '2029-03-02')];
    expect(ouvertes(E)).toEqual([['ME-311', -1000.5, true]]);
    expect(KC.reponsesDeLigne(livre(E, -1000.5, 'VIR MEDEQUIP'), 'r', 'l1').proposees.map((p) => p.piece)).toEqual(['ME-311']);
  });

  it('un miroir dont l\'original est dans l\'exercice d\'avant compte toujours : il solde ce que l\'ouverture a rouvert', () => {
    const an = ecr('an', '2029-01-01', 'AN', 'AN-2029', [['401', 0, 1000.5, 'Medequip'], ['401', 0, 300.25, 'Medequip'], ['890', 1300.75, 0]]);
    an.lignes = an.lignes.map((l, i) => ({ ...l, libelle: ['Medequip — ME-298 du 10/12/2028', 'Medequip — ME-305 du 20/12/2028', ''][i] ?? '' }));
    const miroir = contrepassee(achat('avant', '2028-12-10', 'ME-298', 1000.5), '2029-01-15').slice(1);
    expect(ouvertes([an, ...miroir])).toEqual([['ME-305', -300.25, true]]);
  });
});

// La ligne du relevé, en face : une écriture contre-passée ne se propose que si la banque a passé les DEUX mouvements, et jamais d'office.
describe('la ligne du relevé et l\'écriture contre-passée', () => {
  const cheque = (id: string, date: string, piece: string, m: number): Ecriture => ({ ...ecr(id, date, 'BQ', piece, m > 0 ? [['532', m, 0], ['411', 0, m, 'Hôtel Ulysse']] : [['401', -m, 0, 'Medequip'], ['532', 0, -m]]), id });
  const releve = (id: string, ...lignes: [string, string, number][]) => ({ id, compte: '532', lignes: lignes.map(([l, date, montant]) => ({ id: l, date, libelle: 'CHQ', reference: '', montant })) });
  const dit = (L: Livre, r: string, l: string) => { const x = KC.candidatsDeLigne(L, r, l); return [x.niveau, x.meilleur?.ecritureId ?? '']; };
  const pose = (L: Livre, l: string) => L.releves.flatMap((r) => r.lignes).find((x) => x.id === l)?.rapprochement?.ecritureId ?? '';
  const confirmer = (L: Livre, l: string, ...faces: string[]) => { const x = L.releves.flatMap((r) => r.lignes).find((y) => y.id === l) as LigneReleve;
    const [une, ...autres] = faces.map((ecritureId) => ({ ecritureId, ligne: 0 })) as [Face, ...Face[]]; x.rapprochement = { ...une, niveau: 'manuel', autres }; };

  it('contre-passée par erreur, elle ne répond plus à la ligne : c\'est la facture rouverte qui se propose', () => {
    const E = [achat('a1', '2029-02-10', 'ME-340', 1200.125)], b = { ...payer(E, -1200.125, 'b1'), date: '2029-03-20' };
    const L = livre([...E, ...contrepassee(b, '2029-03-21')], -1200.125, 'VIR MEDEQUIP');
    expect(dit(L, 'r', 'l1')).toEqual(['aucun', '']);
    expect(KC.reponsesDeLigne(L, 'r', 'l1').proposees.map((p) => p.piece)).toEqual(['ME-340']);
    // À la main, elle reste là.
    expect(KC.candidatsDeLigne(L, 'r', 'l1').libres.map((c) => c.ecritureId)).toEqual(['b1', 'cp-b1']);
    expect(KC.rapprocherAuto(L, 'r').compte).toMatchObject({ certain: 0, probable: 0, aucun: 1 });
  });

  it('le chèque revenu impayé : chaque ligne trouve la sienne, et attend qu\'on la confirme', () => {
    const L: Livre = { ecritures: contrepassee(cheque('b1', '2029-01-10', 'CHQ-44', 903.118), '2029-01-15'), releves: [releve('jan', ['depot', '2029-01-11', 903.118], ['impaye', '2029-01-15', -903.118])] };
    expect([dit(L, 'jan', 'depot'), dit(L, 'jan', 'impaye')]).toEqual([['probable', 'b1'], ['probable', 'cp-b1']]);
    expect(KC.rapprocherAuto(L, 'jan').compte).toMatchObject({ certain: 0, probable: 2 });
    expect([pose(L, 'depot'), pose(L, 'impaye')]).toEqual(['', '']);
    confirmer(L, 'impaye', 'cp-b1');
    expect(dit(L, 'jan', 'depot')).toEqual(['probable', 'b1']);
  });

  it('représenté le mois suivant : le nouveau dépôt se pose, l\'ancien et son retour restent à confirmer, d\'un relevé à l\'autre', () => {
    const L: Livre = { ecritures: [...contrepassee(cheque('b1', '2029-01-30', 'CHQ-44', 903.118), '2029-02-02'), cheque('b2', '2029-02-20', 'CHQ-44', 903.118)],
      releves: [releve('jan', ['depot', '2029-01-31', 903.118]), releve('fev', ['impaye', '2029-02-02', -903.118], ['encore', '2029-02-21', 903.118])] };
    expect([dit(L, 'jan', 'depot'), dit(L, 'fev', 'impaye'), dit(L, 'fev', 'encore')]).toEqual([['probable', 'b1'], ['probable', 'cp-b1'], ['certain', 'b2']]);
    KC.rapprocherAuto(L, 'jan'); KC.rapprocherAuto(L, 'fev');
    expect([pose(L, 'depot'), pose(L, 'impaye'), pose(L, 'encore')]).toEqual(['', '', 'b2']);
    // Représenté dès le lendemain, les deux dépôts se ressemblent : rien n'est certain.
    const vite: Livre = { ecritures: [...contrepassee(cheque('b1', '2029-01-10', 'CHQ-44', 903.118), '2029-01-11'), cheque('b2', '2029-01-12', 'CHQ-44', 903.118)],
      releves: [releve('jan', ['depot', '2029-01-10', 903.118], ['impaye', '2029-01-11', -903.118], ['encore', '2029-01-12', 903.118])] };
    expect(KC.rapprocherAuto(vite, 'jan').compte).toMatchObject({ certain: 0 });
  });

  it('dans une remise de chèques : l\'annulé par erreur n\'y compte pas ; le chèque revenu y compte, et son retour suit', () => {
    const deux = [cheque('k1', '2029-01-08', 'CHQ-1', 1011.5), cheque('k2', '2029-01-09', 'CHQ-2', 1755.845)], k3 = cheque('k3', '2029-01-09', 'CHQ-3', 728.578);
    const refait: Livre = { ecritures: [...deux, ...contrepassee(k3, '2029-01-09'), cheque('k4', '2029-01-09', 'CHQ-3', 728.578)], releves: [releve('jan', ['remise', '2029-01-10', 3495.923])] };
    const r = KC.remiseDeLigne(refait, 'jan', 'remise');
    expect([r.combinaisons, r.ecritures.map((c) => c.ecritureId)]).toEqual([1, ['k1', 'k2', 'k4']]);
    const revenu: Livre = { ecritures: [...deux, ...contrepassee(k3, '2029-01-16')], releves: [releve('jan', ['remise', '2029-01-10', 3495.923], ['impaye', '2029-01-16', -728.578])] };
    expect(KC.remiseDeLigne(revenu, 'jan', 'remise').ecritures.map((c) => c.ecritureId)).toEqual(['k1', 'k2', 'k3']);
    expect(dit(revenu, 'jan', 'impaye')).toEqual(['aucun', '']);
    confirmer(revenu, 'remise', 'k1', 'k2', 'k3');
    expect(dit(revenu, 'jan', 'impaye')).toEqual(['probable', 'cp-k3']);
  });
});
