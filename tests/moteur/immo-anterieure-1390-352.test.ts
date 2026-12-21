// 1.390.352 — essai comptable T4 : Sana reprend, au démarrage, le mobilier du magasin (18 450,000 DT, en service depuis le
// 01/07/2020, 10 ans). Sa comptabilité commence dans SkanFact au 01/01/2027 (reprise du bilan au 31/12/2026). Calcul à la
// main, en base 360 : 1 845,000 par an ; 2020 = 922,500 (six mois) ; 2021 à 2026 = 6 × 1 845 = 11 070,000 ; cumul au
// 31/12/2026 = 11 992,500 ; valeur nette 6 457,500. Avant, ces dotations devenaient des charges de 2020 à 2026, et la
// reprise au 01/01/2026 portait 10 147,500 au compte de résultat.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;

const mobilier = (plus: Obj = {}) => ({ id: 'mob', label: 'Mobilier du magasin', date: '2020-07-01', amount: 18450, residual: 0, years: 10, ...plus });
const reprise = { id: 'od-rep', date: '2026-12-31', journal: 'OD', piece: 'REPRISE', label: 'Reprise du bilan au 31/12/2026',
  lignes: [{ compte: '101', credit: 20000 }, { compte: '532', debit: 20000 }] };
const donnees = (assets: Obj[], plus: Obj = {}): Obj => ({ ...C.migrateData({}), assets, ...plus });
const ligne = (l: Obj) => `${l.date} ${l.piece} ${l.account} ${Number(l.debit || 0).toFixed(3)} ${Number(l.credit || 0).toFixed(3)}`;
const ecritures = (d: Obj, today = '2028-02-02') => C.journalEntries(d, d.company, null, { todayIso: today }) as Obj[];

describe('un bien d\'avant SkanFact, repris au démarrage (T4)', () => {
  it('le premier exercice tenu : celui de la plus ancienne opération ; une reprise au 31/12 ouvre l\'exercice suivant', () => {
    expect(C.debutDansSkanFact(donnees([], { ecrituresOD: [reprise] }), '2026-12-17')).toBe('2027-01-01');
    expect(C.debutDansSkanFact(donnees([], { ecrituresOD: [{ ...reprise, date: '2027-01-01' }] }), '2026-12-17')).toBe('2027-01-01');
    expect(C.debutDansSkanFact(donnees([], { ecrituresOD: [{ ...reprise, date: '2026-03-15' }] }), '2026-12-17')).toBe('2026-01-01');
    // Rien d'autre que des biens : l'exercice en cours.
    expect(C.debutDansSkanFact(donnees([mobilier()]), '2026-12-17')).toBe('2026-01-01');
  });

  it('le cumul d\'avant se compte à la main : 11 992,500 de 2020 à 2026', () => {
    expect(C.amortissementsAnterieurs(mobilier({ entreeLe: '2027-01-01' }))).toEqual({ montant: 11992.5, de: 2020, a: 2026 });
    expect(C.amortissementsAnterieurs(mobilier())).toEqual({ montant: 0, de: 0, a: 0 });
  });

  it('entré au 01/01/2027 : le cumul arrive avec lui, aucune charge avant 2027, aucun résultat d\'avant au 13', () => {
    const d = donnees([mobilier({ entreeLe: '2027-01-01' })], { ecrituresOD: [reprise] });
    const tout = ecritures(d);
    const immo = tout.filter((l) => ['immobilisation', 'amortissement'].includes(l.source)).map(ligne);
    expect(immo).toEqual([
      '2027-01-01 IMMO 22 18450.000 0.000', '2027-01-01 IMMO 28 0.000 11992.500', '2027-01-01 IMMO 12 0.000 6457.500',
      '2027-12-31 AMORT-2027 681 1845.000 0.000', '2027-12-31 AMORT-2027 28 0.000 1845.000',
    ]);
    // Aucune charge de classe 6 avant 2027, et la reprise de 2027 ne porte pas de « résultat des exercices antérieurs ».
    expect(tout.filter((l) => /^6/.test(String(l.account)) && l.date < '2027-01-01')).toEqual([]);
    // (AN-2028, elle, porte la dotation 2027 : c'est le résultat de 2027.)
    expect(tout.filter((l) => l.source === 'anouveau' && l.date <= '2027-01-01' && /antérieurs/.test(String(l.label)))).toEqual([]);
    expect(tout.filter((l) => l.piece === 'AN-2028' && l.account === '13').map(ligne)).toEqual(['2028-01-01 AN-2028 13 1845.000 0.000']);
    // L'à-nouveau 2028 rouvre le 22 et le 28 tels quels : 11 992,500 + 1 845,000.
    const an = tout.filter((l) => l.piece === 'AN-2028' && ['22', '28'].includes(String(l.account))).map(ligne);
    expect(an).toEqual(['2028-01-01 AN-2028 22 18450.000 0.000', '2028-01-01 AN-2028 28 0.000 13837.500']);
  });

  it('sans jour d\'entrée (un bien déjà enregistré), rien ne change : les dotations restent dans leurs années', () => {
    const tout = ecritures(donnees([mobilier()], { ecrituresOD: [reprise] }));
    expect(tout.filter((l) => l.source === 'amortissement' && l.date === '2020-12-31').map(ligne))
      .toEqual(['2020-12-31 AMORT-2020 681 922.500 0.000', '2020-12-31 AMORT-2020 28 0.000 922.500']);
  });
});
