// (1.390.451, le premier importateur qui essaie SkanFact, 26/12/2026 : « Mars, c'est pas juin ») La déclaration annuelle de
// résultat suit la forme juridique (code de l'IRPP et de l'IS, art. 60) : le 25 mars pour une société, d'avril à juillet en nom
// propre selon l'activité. Les acomptes : le 28 pour une société, le 25 en nom propre (art. 51, IV). La TCL part sur la
// déclaration du mois : son jour est celui de la TVA. Et le nom d'un achat dont le numéro n'est pas tapé.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Regle = { id: string; day: number; month?: number; note: string; active?: boolean };
type Venue = { id: string; date: string; note: string };
const C = ecranDeLaPlateforme('core.js') as {
  fiscalDeadlines: (d: Obj) => Regle[]; upcomingFiscal: (d: Obj, t: string, jours: number) => Venue[]; sansMention: (t: string) => { texte: string };
  nomAchat: (p: Obj) => string; referenceAchat: (p: Obj, d: Obj) => string; piecesAVirer: (d: Obj, c: Obj, t: string) => { pieces: { piece: string }[] };
};
const dossier = (formeJuridique: string, plus: Obj = {}): Obj => ({ company: { name: 'Atelier Zitouna', formeJuridique }, ...plus });
const regle = (d: Obj, id: string) => C.fiscalDeadlines(d).find((r) => r.id === id) as Regle;
const prochaine = (d: Obj, id: string, t: string) => C.upcomingFiscal(d, t, 400).find((x) => x.id === id)?.date;

describe('1.390.451 : le calendrier fiscal suit la forme juridique', () => {
  it('la déclaration annuelle d\'une société tombe le 25 mars, jamais en juin ; en nom propre, le 25 avril ; sans forme dite, mars', () => {
    expect([prochaine(dossier('morale'), 'bilan', '2026-12-27'), prochaine(dossier('physique'), 'bilan', '2026-12-27'), prochaine(dossier(''), 'bilan', '2026-12-27')])
      .toEqual(['2027-03-25', '2027-04-25', '2027-03-25']);
    // La raison sociale d'une société suffit, comme pour la TVA ; le 25 mars passé, c'est l'an d'après.
    expect(prochaine({ company: { name: 'Zitouna Import SARL' } }, 'bilan', '2027-03-26')).toBe('2028-03-25');
    // La note dit la règle telle que la loi l'écrit, et ce qui la change.
    const note = (f: string) => C.sansMention(regle(dossier(f), 'bilan').note).texte;
    expect(note('morale')).toBe('Dépôt du bilan et de la déclaration d\'impôt sur les sociétés : le 25 mars au plus tard, pour un exercice arrêté au 31 décembre. Avec un commissaire aux comptes, la déclaration de mars est provisoire et se corrige jusqu\'au 25 juin.');
    expect(note('physique')).toMatch(/le 25 avril pour un commerçant, le 25 mai pour des services.*le 25 juillet pour un artisan/);
    expect(note('')).toMatch(/le 25 mars pour une société ; en nom propre \(personne physique\), entre avril et juillet/);
  });

  it('le mois et le jour choisis dans le réglage l\'emportent, sans toucher aux autres échéances', () => {
    const d = dossier('physique', { fiscalDeadlines: [{ id: 'bilan', month: 5 }] });
    expect(prochaine(d, 'bilan', '2026-12-27')).toBe('2027-05-25');
    expect(prochaine(d, 'employeur', '2026-12-27')).toBe('2027-04-30');
    // Un réglage d'avant (le jour seul) garde son jour et prend le bon mois.
    expect(prochaine(dossier('morale', { fiscalDeadlines: [{ id: 'bilan', day: 20 }] }), 'bilan', '2026-12-27')).toBe('2027-03-20');
  });

  it('les acomptes d\'une société sont au 28, ceux d\'une entreprise en nom propre au 25', () => {
    expect([prochaine(dossier('morale'), 'acompte', '2027-01-04'), prochaine(dossier('physique'), 'acompte', '2027-01-04'), prochaine(dossier(''), 'acompte', '2027-01-04')])
      .toEqual(['2027-06-28', '2027-06-25', '2027-06-28']);
  });

  it('la TCL part avec la déclaration du mois : son jour suit celui de la TVA, sauf si on lui donne le sien', () => {
    const jours = (d: Obj) => [regle(d, 'tva').day, regle(d, 'tcl').day];
    expect(jours(dossier('morale'))).toEqual([28, 28]);
    expect(jours(dossier('physique'))).toEqual([15, 15]);
    // Une société qui déclare et paie en ligne règle le 20 une fois.
    expect(jours(dossier('morale', { fiscalDeadlines: [{ id: 'tva', day: 20 }, { id: 'tcl', active: true }] }))).toEqual([20, 20]);
    expect(jours(dossier('morale', { fiscalDeadlines: [{ id: 'tva', day: 20 }, { id: 'tcl', day: 10 }] }))).toEqual([20, 10]);
  });
});

describe('1.390.451 : le nom d\'un achat', () => {
  const p = (plus: Obj): Obj => ({ id: 'p1', kind: 'facture', date: '2026-12-23', number: '', ...plus });
  it('sans numéro tapé, un achat s\'appelle par ce qu\'il est et son jour ; son code des écritures reste à la comptabilité', () => {
    expect([p({}), p({ kind: 'depense' }), p({ kind: 'avoir' }), p({ kind: 'acompte' }), p({ kind: undefined }), p({ number: ' FA-7 ' })].map(C.nomAchat))
      .toEqual(['Facture du 23/12/2026', 'Dépense du 23/12/2026', 'Avoir du 23/12/2026', 'Acompte du 23/12/2026', 'Facture du 23/12/2026', 'FA-7']);
    expect(C.referenceAchat(p({}), { purchases: [p({})] })).toBe('SN-20261223');
  });

  it('l\'ordre de virement remis à la banque nomme la pièce comme le fournisseur la connaît', () => {
    const d: Obj = { company: { currency: 'DT' }, suppliers: [{ id: 'f1', name: 'Câbles de Sfax' }], purchases: [p({ supplierId: 'f1', currency: 'DT', payments: [], lines: [{ label: 'Gaine', qty: 1, unitPrice: 100, vatRate: 19 }] })] };
    expect(C.piecesAVirer(d, d.company as Obj, '2026-12-27').pieces.map((x) => x.piece)).toEqual(['Facture du 23/12/2026']);
  });
});
