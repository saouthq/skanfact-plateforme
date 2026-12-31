// Ce que les réglages de la console savent dire (web/console/src/reglages.ts, docs/console.md § 1.390.520) : tous les changements préparés, d'où qu'ils viennent, chacun avec ce
// qu'il remplace ; qui a posé chaque règle ; où en est une règle fiscale, et le message qui part au comptable. Pur : sans base ni page.
import { describe, expect, it } from 'vitest';
import '../../web/console/src/textes.ts';
import {
  type Donnees, type Regle, auLieuDe, changementsPrepares, etatDeRegle, grilleDepuis, joursDesRelances, naturesDe, quiADecide, reglesAEnvoyer,
} from '../../web/console/src/reglages.ts';

const net = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const LE = '2026-12-01T09:00:00Z', depart = (motif: string) => ({ aPartirDu: '2026-09-28', motif, par: null, le: null });
const contenu = { caisses: 1, etablissements: 1, salaries: 10, paie: 0, compta: 0, stock: 1, pilotage: 1 };
const D = {
  aujourdhui: '2026-12-31', role: 'direction', titulaire: true,
  grille: [
    { offre: 'essentiel', annuel: { ht: '390.000', depuis: '2026-09-28' }, mensuel: { ht: '39.000', depuis: '2026-09-28' }, aVenir: [], abonnes: { annuel: 4, mensuel: 5 } },
    { offre: 'complet', annuel: { ht: '690.000', depuis: '2026-09-28' }, mensuel: { ht: '69.000', depuis: '2026-11-02' }, abonnes: { annuel: 5, mensuel: 2 },
      // Deux prix d'affilée pour la même ligne : le second remplace le premier, pas celui d'aujourd'hui.
      aVenir: [{ periodicite: 'mensuel', ht: '75.000', aPartirDu: '2027-06-01', motif: 'La suite', par: 'Skander', le: LE }, { periodicite: 'mensuel', ht: '72.000', aPartirDu: '2027-02-01', motif: 'Rentrée', par: 'Skander', le: LE }] },
  ],
  ajouts: [{ option: 'caisse', annuel: null, mensuel: { ht: '12.000', depuis: '2026-10-05' }, achetes: null, aVenir: [{ periodicite: 'annuel', ht: '130.000', aPartirDu: '2027-03-01', motif: null, par: null, le: null }] }],
  preavis: { jours: 30, aPartirDu: '2026-10-14', motif: 'Trente jours', par: 'Skander', le: LE },
  essai: { jours: 30, enCours: 10 }, echeance: { relances: [1, 15, 7], grace: 7, enGrace: 0 },
  regles: { essai: { jours: [30], ...depart('Trente jours d\'essai'), le: LE }, relances: { jours: [15, 7, 1], ...depart('Trois relances'), le: LE }, grace: null },
  contenu: { duJour: { essentiel: contenu, complet: { ...contenu, caisses: 2, paie: 1 } }, aVenir: [{ offre: 'complet', quoi: 'caisses', nombre: 3, aPartirDu: '2027-02-01', motif: 'Trois caisses', par: 'Skander', le: LE }] },
  remises: { duJour: { groupe: { taux: 20, mois: null, ...depart('Moins vingt') }, cabinet: { taux: 20, mois: 12, ...depart('Un an') } }, groupes: 1, enGroupe: 2,
    aVenir: [{ code: 'cabinet', taux: 25, mois: 6, aPartirDu: '2027-01-30', motif: 'Six mois', par: 'Skander', le: LE }] },
  cabinets: { duJour: { prix_dossier: { valeur: '60000', ...depart('Soixante') }, gratuits: { valeur: '3', ...depart('Trois') }, plafond: null, delai: { valeur: '15', ...depart('Quinze') } }, cabinets: 2,
    aVenir: [{ code: 'gratuits', valeur: '5', aPartirDu: '2027-02-01', motif: 'Cinq gratuits', par: 'Skander', le: LE }] },
} as unknown as Donnees;

describe('ce que les réglages savent dire', () => {
  it('tous les changements préparés tiennent dans une liste, rangée par date, et chacun dit ce qu\'il remplace', () => {
    expect(changementsPrepares(D).map((c) => [c.jour, net(c.quoi), net(c.dit), c.avant === null ? null : net(c.avant)])).toEqual([
      ['2027-01-30', 'Remise du cabinet', '25 % pendant 6 mois', '20 % pendant 12 mois'],
      ['2027-02-01', 'Complet, au mois', '72,000 DT', '69,000 DT'],
      ['2027-02-01', 'Complet', '3 caisses comprises', '2 caisses comprises'],
      ['2027-02-01', 'Cabinets, dossiers tenus gratuits', '5 dossiers', '3 dossiers'],
      // Aucun prix à l'année aujourd'hui : rien à remplacer, et rien d'inventé.
      ['2027-03-01', 'Une caisse de plus, à l\'année', '130,000 DT', null],
      ['2027-06-01', 'Complet, au mois', '75,000 DT', '72,000 DT'],
    ]);
  });

  it('ce qu\'un changement remplace se lit bien devant une voyelle', () => {
    expect(['une caisse comprise', '2 caisses comprises', '69,000 DT', 'aucun salarié compris', '20 %'].map((x) => net(auLieuDe(x)))).toEqual([
      'au lieu d\'une caisse comprise', 'au lieu de 2 caisses comprises', 'au lieu de 69,000 DT', 'au lieu d\'aucun salarié compris', 'au lieu de 20 %']);
  });

  it('le geste de chaque ligne retire ce changement-là, et sa clé ne sert qu\'une fois', () => {
    const l = changementsPrepares(D);
    expect(l.map((c) => c.geste.sorte)).toEqual(['retirer_remise', 'retirer_prix', 'retirer_contenu', 'retirer_cabinet', 'retirer_prix', 'retirer_prix']);
    expect(l[1]?.geste).toEqual({ sorte: 'retirer_prix', quoi: 'complet', v: D.grille[1]?.aVenir[1] });
    expect(new Set(l.map((c) => c.cle)).size).toBe(l.length);
    expect(changementsPrepares({ ...D, grille: D.grille.map((g) => ({ ...g, aVenir: [] })), ajouts: [], contenu: { ...D.contenu, aVenir: [] }, remises: { ...D.remises, aVenir: [] }, cabinets: { ...D.cabinets, aVenir: [] } })).toEqual([]);
  });

  it('qui a posé chaque règle, et pourquoi ; une règle qui n\'est pas posée ne s\'invente pas de raison', () => {
    expect(quiADecide(D).map((x) => [net(x.nom), x.motif, x.par])).toEqual([
      ['Le préavis d\'un changement', 'Trente jours', 'Skander'], ['L\'essai', 'Trente jours d\'essai', null], ['Les relances', 'Trois relances', null],
      ['Remise de groupe', 'Moins vingt', null], ['Remise du cabinet', 'Un an', null], ['Cabinets, prix d\'un dossier tenu', 'Soixante', null], ['Cabinets, dossiers tenus gratuits', 'Trois', null], ['Cabinets, délai pour régler', 'Quinze', null],
    ]);
  });

  it('les jours des relances et le dernier changement de la grille', () => {
    expect(['7,1,15', '3', '1', ''].map((x) => net(joursDesRelances(x ? x.split(',').map(Number) : [])))).toEqual(['15 jours, 7 jours et la veille', '3 jours', 'la veille', '']);
    expect(grilleDepuis(D)).toBe('2026-11-02');
    expect(grilleDepuis({ ...D, grille: [], ajouts: [] })).toBeNull();
  });
});

const regle = (plus: Partial<Regle>): Regle => ({ id: 'r', code: 'timbre.facture', debut: '2023-01-01', fin: null, source: 'La loi de finances pour 2023', poseeLe: LE, relectures: [], enVigueur: true, valeurLue: { connue: true, texte: '1.000' }, aRelire: true, ...plus });
const relue = (avis: 'juste' | 'a_corriger') => [{ reluePar: 'Mehdi Gharbi', avis, dit: null, motif: 'm', par: 'Skander', le: '2026-12-20T09:00:00Z' }];
describe('une règle fiscale', () => {
  it('dit où elle en est : à relire, à corriger, relue ; une règle finie ou à venir le dit, même relue', () => {
    const e = (plus: Partial<Regle>) => { const x = etatDeRegle(regle(plus), '2026-12-31'); return [net(x.dit), x.ton]; };
    expect([e({}), e({ relectures: relue('a_corriger') }), e({ relectures: relue('juste') }), e({ fin: '2026-12-30', relectures: relue('juste') }), e({ debut: '2027-01-01' })]).toEqual([
      ['à relire', 'attend'], ['à corriger', 'mal'], ['relue le 20/12/2026', 'bon'], ['finie le 30/12/2026', 'calme'], ['à venir, dès le 01/01/2027', 'calme']]);
    // Son dernier jour, elle vaut encore.
    expect(e({ fin: '2026-12-31' })).toEqual(['à relire', 'attend']);
  });

  it('les natures de retenue se lisent une par une, avec leur taux ; une autre règle n\'en a pas', () => {
    const n = regle({ code: 'retenue.natures', valeurLue: { connue: true, texte: 'Honoraires (régime réel) 3 % ; Loyers 10 % ; Achats, au-delà du seuil 1.5 %' } });
    expect(naturesDe(n)?.map((x) => [x.nom, net(x.taux)])).toEqual([['Honoraires (régime réel)', '3 %'], ['Loyers', '10 %'], ['Achats, au-delà du seuil', '1,5 %']]);
    expect(naturesDe(regle({}))).toBeNull();
    expect(naturesDe(regle({ code: 'retenue.natures', valeurLue: { connue: false, texte: '[]' } }))).toBeNull();
  });

  it('le message au comptable porte chaque règle, sa valeur, sa date et sa source, puis la question', () => {
    const natures = regle({ code: 'retenue.natures', debut: '2026-01-01', source: 'Le cahier TEJ', valeurLue: { connue: true, texte: 'Loyers 10 % ; Honoraires 3 %' } });
    expect(net(reglesAEnvoyer([regle({}), natures]))).toBe([
      'Règles fiscales appliquées par SkanFact, à relire', '',
      '1. Le timbre fiscal d\'une facture : 1,000 DT par facture, depuis le 01/01/2023', '   Source : La loi de finances pour 2023', '',
      '2. Les natures de retenue à la source, et leurs taux : 2 natures, chacune son taux, depuis le 01/01/2026', '   - Loyers : 10 %', '   - Honoraires : 3 %', '   Source : Le cahier TEJ', '',
      'Pour chacune : est-ce juste ? Sinon, quelle est la bonne valeur, d\'après quel texte, et depuis quand ?'].join('\n'));
  });
});
