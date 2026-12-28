// 1.390.456 — la pointeuse lit la journée de TRAVAIL, pas le jour du calendrier (docs/paie.md) :
//   - une coupure badgée ne se compte pas : midi et soir au restaurant se lisaient 11 h 30 au lieu de 8 h ;
//   - une nuit appartient au soir où l'on prend son poste : elle se lisait « arrivé à 6:00, parti à 22:00 », 16 h au lieu de 8 ;
//   - un service du soir qui déborde après minuit aussi ; deux passages à moins de trois minutes n'en font qu'un ;
//   - l'entrée oubliée d'une nuit se dit et se pose, comme la sortie.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Journee = { arrivee: string; depart: string; sortieMain: boolean; travaille: number | null; prevu: number | null; retard: number; auDela: number; passages: number; plages: [number, number][]; attend?: string };
type Anomalie = { sorte: string; jour?: number; jours?: number[]; entree?: string; sortie?: string; proposee?: string };
const C = ecranDeLaPlateforme('compta.js') as {
  pointageDuMois: (d: Obj, e: Obj, y: number, m: number) => { jours: { jour: number; code: string; badge?: boolean; retard?: number }[] };
  importerBadges: (d: Obj, p: { badge: string; iso: string; heure: string }[], ecrire: boolean) => { deja: number };
  journeeBadges: (d: Obj, e: Obj, iso: string) => Journee | null;
  anomaliesPointage: (d: Obj, y: number, m: number, jour?: string) => Anomalie[];
  poserSortie: (d: Obj, e: Obj, y: number, m: number, j: number, h: string) => boolean;
  poserEntree: (d: Obj, e: Obj, y: number, m: number, j: number, h: string) => boolean;
  heuresDeNuitDuMois: (d: Obj, e: Obj, y: number, m: number) => { minutes: number };
  tempsPaye: (d: Obj, e: Obj, y: number, m: number) => { heures: number } | null;
};
const equipe = (debut: string, fin: string) => ({ id: 'q', nom: 'L\'équipe', debut, fin, jours: [1, 2, 3, 4, 5, 6], pointe: 'pointeuse' });
const dossier = (q: Obj | null, ps: Obj = {}, fiche: Obj = {}) => {
  const e: Obj = { id: 'mt', name: 'Mourad Trabelsi', hireDate: '2019-04-01', badge: '7', grossSalary: 1450.375, ...(q ? { equipeId: 'q' } : {}), ...fiche };
  return { e, d: { payrollSettings: { ...(q ? { equipes: [q] } : {}), ...ps }, employees: [e], timesheets: [], leaves: [], payslips: [] } as Obj };
};
const badger = (d: Obj, L: string[]) => C.importerBadges(d, L.map((x) => ({ badge: '7', iso: `2026-${x.slice(0, 5)}`, heure: x.slice(6) })), true);
const lue = (b: Journee | null) => b && [b.arrivee, b.depart, b.travaille, b.retard, b.auDela];

describe('la pointeuse : la journée de travail (1.390.456)', () => {
  it('la coupure badgée ne se compte pas : midi et soir au restaurant, le déjeuner du bureau', () => {
    const { d, e } = dossier(equipe('11:00', '23:00'));
    // Le mardi 1er : 11:00–15:00 puis 18:30–22:30, 8 h. Le mercredi 2 : le badge passé deux fois à l'entrée. Le jeudi 3, sans coupure.
    badger(d, ['12-01 11:00', '12-01 15:00', '12-01 18:30', '12-01 22:30', '12-02 11:00', '12-02 11:02', '12-02 15:10', '12-02 18:30', '12-02 23:17', '12-03 11:20', '12-03 23:00']);
    const a = C.journeeBadges(d, e, '2026-12-01');
    expect(lue(a)).toEqual(['11:00', '22:30', 480, 0, 0]);
    expect(a?.plages).toEqual([[660, 900], [1110, 1350]]);
    expect(lue(C.journeeBadges(d, e, '2026-12-02'))).toEqual(['11:00', '23:17', 537, 0, 17]);
    expect(lue(C.journeeBadges(d, e, '2026-12-03'))).toEqual(['11:20', '23:00', 700, 20, 0]);
    expect(C.anomaliesPointage(d, 2026, 12, '2026-12-03')).toEqual([]);
    // Payé à l'heure, sans équipe : le temps de ses badges, sans la coupure (4 h 20, sous sa journée).
    const h = dossier(null, {}, { payeAu: 'heure', taux: 5.25, hireDate: '2026-12-31', weeklyHours: 48 });
    badger(h.d, ['12-31 08:00', '12-31 10:20', '12-31 14:00', '12-31 16:00']);
    expect(C.tempsPaye(h.d, h.e, 2026, 12)?.heures).toBe(4.33);
  });

  it('une nuit appartient au soir où l\'on prend son poste, jusque sur le mois d\'après', () => {
    const { d, e } = dossier(equipe('22:00', '06:00'), { nuitDebut: '21:00', nuitFin: '05:00' });
    // Lundi 28 au soir, mardi 29 au soir (arrivé après minuit), jeudi 31 au soir : la sortie est le 1er janvier.
    badger(d, ['12-28 21:58', '12-29 06:04', '12-30 00:20', '12-30 06:00', '12-31 22:00']);
    C.importerBadges(d, [{ badge: '7', iso: '2027-01-01', heure: '07:30' }], true);
    expect(lue(C.journeeBadges(d, e, '2026-12-28'))).toEqual(['21:58', '06:04', 486, 0, 4]);
    expect(lue(C.journeeBadges(d, e, '2026-12-29'))).toEqual(['00:20', '06:00', 340, 140, 0]);
    expect(C.journeeBadges(d, e, '2026-12-30')).toBeNull();
    expect(lue(C.journeeBadges(d, e, '2026-12-31'))).toEqual(['22:00', '07:30', 570, 0, 90]);
    expect(C.journeeBadges(d, e, '2027-01-01')).toBeNull();
    // Les nuits lues sur ses badges : 21:58 → 5:00, 0:20 → 5:00, 22:00 → 5:00. Les autres jours, son horaire (22:00 → 5:00).
    const autres = C.pointageDuMois(d, e, 2026, 12).jours.filter((j) => j.code === 'P' && !j.badge).length;
    expect(C.heuresDeNuitDuMois(d, e, 2026, 12).minutes).toBe(422 + 280 + 420 + autres * 420);
    // Le mercredi 30 n'a pas de badge : lui seul se demande.
    expect(C.anomaliesPointage(d, 2026, 12, '2026-12-31')).toEqual([{ sorte: 'sansBadge', employeeId: 'mt', jours: [30] }]);
  });

  it('la pause badgée au milieu d\'une nuit n\'est pas une heure de nuit', () => {
    const { d, e } = dossier({ ...equipe('22:00', '06:00'), pointe: 'main', jours: [4] }, { nuitDebut: '21:00', nuitFin: '05:00', offDays: [0, 1, 2, 3, 5, 6] });
    // Les jeudis de décembre 2026 : le 3, badgé avec une pause de 1:00 à 1:45 ; les 10, 17, 24 et 31, son horaire (22:00 → 5:00).
    badger(d, ['12-03 22:00', '12-04 01:00', '12-04 01:45', '12-04 06:00']);
    expect(lue(C.journeeBadges(d, e, '2026-12-03'))).toEqual(['22:00', '06:00', 435, 0, 0]);
    expect(C.heuresDeNuitDuMois(d, e, 2026, 12).minutes).toBe(180 + 195 + 4 * 420);
  });

  it('un service du soir qui finit après minuit : la sortie est à lui, pas à la journée d\'après', () => {
    const { d, e } = dossier(equipe('18:30', '23:00'));
    badger(d, ['12-01 18:32', '12-02 01:05', '12-02 18:30', '12-02 23:00']);
    expect(lue(C.journeeBadges(d, e, '2026-12-01'))).toEqual(['18:32', '01:05', 393, 2, 125]);
    expect(lue(C.journeeBadges(d, e, '2026-12-02'))).toEqual(['18:30', '23:00', 270, 0, 0]);
    expect(C.anomaliesPointage(d, 2026, 12, '2026-12-02')).toEqual([]);
  });

  it('trois passages : la dernière entrée attend sa sortie, ou c\'est un passage du milieu qui manque', () => {
    const { d, e } = dossier(equipe('11:00', '23:00'));
    badger(d, ['12-01 11:00', '12-01 15:00', '12-01 18:30', '12-02 11:00', '12-02 15:00', '12-02 23:00']);
    expect(C.journeeBadges(d, e, '2026-12-01')).toMatchObject({ depart: '', travaille: null, attend: '18:30', plages: [[660, 900]] });
    expect(lue(C.journeeBadges(d, e, '2026-12-02'))).toEqual(['11:00', '23:00', 720, 0, 0]);
    expect(C.anomaliesPointage(d, 2026, 12, '2026-12-02')).toEqual([{ sorte: 'sortie', employeeId: 'mt', jour: 1, entree: '18:30', proposee: '23:00' }]);
    expect(C.poserSortie(d, e, 2026, 12, 1, '23:00')).toBe(true);
    expect(C.journeeBadges(d, e, '2026-12-01')).toMatchObject({ depart: '23:00', travaille: 510, sortieMain: true });
    expect(C.anomaliesPointage(d, 2026, 12, '2026-12-02')).toEqual([]);
  });

  it('l\'entrée oubliée d\'une nuit se dit, se pose, et le fichier relu ne la perd pas', () => {
    const { d, e } = dossier(equipe('22:00', '06:00'));
    badger(d, ['12-01 22:00', '12-02 06:00', '12-03 06:03', '12-03 22:05', '12-04 06:00', '12-04 22:00']);
    // Mercredi 2 : sorti le jeudi à 6:03, jamais entré. Vendredi 4 : entré, pas encore de sortie.
    expect(C.anomaliesPointage(d, 2026, 12, '2026-12-04')).toEqual([
      { sorte: 'entree', employeeId: 'mt', jour: 2, sortie: '06:03', proposee: '22:00' }, { sorte: 'sortie', employeeId: 'mt', jour: 4, entree: '22:00', proposee: '06:00' }]);
    expect(C.pointageDuMois(d, e, 2026, 12).jours[1]?.badge).toBeUndefined();
    expect(C.poserEntree(d, e, 2026, 12, 2, '22:00')).toBe(true);
    expect(lue(C.journeeBadges(d, e, '2026-12-02'))).toEqual(['22:00', '06:03', 483, 0, 3]);
    badger(d, ['12-02 06:00', '12-02 14:31']);
    expect(((d.timesheets as Obj[])[0]?.badges as Record<string, Obj>)['2']).toEqual({ h: ['06:00', '14:31', '22:00'], entreeMain: '22:00' });
    // La sortie posée sur une nuit est au matin d'après.
    C.poserSortie(d, e, 2026, 12, 4, '06:00');
    expect(lue(C.journeeBadges(d, e, '2026-12-04'))).toEqual(['22:00', '06:00', 480, 0, 0]);
  });
});
