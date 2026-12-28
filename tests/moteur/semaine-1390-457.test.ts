// 1.390.457 — « La semaine », le calcul (docs/paie.md) : qui doit faire quoi, jour par jour, et ce que la paie en lit.
//   - ce qui est posé pour quelqu'un gagne sur son rythme, son rythme sur l'horaire de son équipe, son équipe sur l'entreprise ;
//   - les cinq erreurs dites à Skander le 27/12/2026 : la coupure et la nuit (1.390.456), l'équipe changée en cours de mois qui effaçait
//     la nuit d'avant, les gardes de 24 heures, le samedi matin compté comme une journée moyenne ;
//   - absent à un seul de ses deux services, une demi-journée ; resté plus tard, des heures majorées ; tout se défait ;
//   - recopier une semaine, la répéter, faire tourner les équipes, continuer un jour de garde sur trois.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Geste =
  'anomaliesPointage' | 'caseDuJour' | 'changerEquipe' | 'cyclesDeLaSemaine' | 'dater' | 'equipeDe' | 'equipesDe' | 'equipesQuiTournent' |
  'heuresDeNuitDuMois' | 'heuresPrevuesLe' | 'heuresSupDuJour' | 'heuresSupDuMois' | 'horaireLe' | 'journeeBadges' | 'joursReposDe' | 'mergeData' | 'moisPointe' |
  'payrollSettings' | 'payslipInputFor' | 'plagesDe' | 'planSeul' | 'pointageAServi' | 'pointageDuMois' | 'pointageFait' | 'poserFait' |
  'poserHeuresSupDuJour' | 'poserJoursEntreprise' | 'poserPointage' | 'poserPrevu' | 'poserRetard' | 'poserRythme' | 'prevuDuJour' |
  'recopierSemaine' | 'retirerEquipe' | 'rythmeLu' | 'tempsPaye';
const C = ecranDeLaPlateforme('core.js') as Record<Geste, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const K = ecranDeLaPlateforme('compta.js') as Record<'importerBadges', (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// Décembre 2026 : les lundis 7, 14, 21 et 28 ; trente et un jours, le 1er est un mardi.
const D = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
const MIDI = { id: 'M', nom: 'Midi', plages: [['11:00', '15:00']], pause: 0, couleur: 'j', minimum: 4 }, SOIR = { id: 'S', nom: 'Soir', plages: [['18:30', '23:00']], pause: 0, couleur: 'i' };
const personne = (id: string, x: Obj = {}): Obj => ({ id, name: id, grossSalary: 1500, hireDate: '2024-01-08', ...x });
const dossier = (gens: Obj[], reglages: Obj = {}): Obj => ({ employees: gens, timesheets: [], leaves: [], payslips: [], advances: [], payrollSettings: { heuresMois: 208, workedDays: 26, hsMaj1: 25, offDays: [0], ...reglages } });
const noms = (d: Obj, e: Obj, iso: string) => C.prevuDuJour(d, e, iso).blocs.map((b: Obj) => b.nom);
const code = (d: Obj, e: Obj, n: number) => C.pointageDuMois(d, e, 2026, 12).jours[n - 1].code;
const resto = (x: Obj = {}) => { const e = personne('chokri', x); return { e, d: dossier([e], { horaires: [MIDI, SOIR], auPlanning: true }) }; };

describe('la semaine : ce que chacun doit faire (1.390.457)', () => {
  it('ce qui est posé gagne sur le rythme, le rythme sur l\'équipe, l\'équipe sur l\'entreprise ; un horaire a ses heures du jour', () => {
    const e = personne('amel', { equipeId: 'q' }), d = dossier([e], { equipes: [{ id: 'q', nom: 'La salle', debut: '9:00', fin: '18:00', jours: [2, 3, 4, 5, 6, 0] }], horaires: [MIDI, SOIR] });
    expect([noms(d, e, D(14)), noms(d, e, D(15)), C.prevuDuJour(d, e, D(15)).source]).toEqual([[], ['La salle'], 'equipe']);
    expect(C.poserRythme(d, [e], D(14), { amel: [['S'], [], ['M', 'S'], ['M'], ['M'], [], []] })).toEqual({ poses: 1, remplace: 0, repete: 0 });
    expect([noms(d, e, D(13)), noms(d, e, D(14)), noms(d, e, D(16)), noms(d, e, D(28)), noms(d, e, '2027-03-03')]).toEqual([['La salle'], ['Soir'], ['Midi', 'Soir'], ['Soir'], ['Midi', 'Soir']]);
    // Le mercredi 16, seulement le soir ; puis il reprend son rythme. Un repos se pose aussi.
    C.poserPrevu(d, e, D(16), ['S']); C.poserPrevu(d, e, D(17), []);
    expect([noms(d, e, D(16)), noms(d, e, D(17)), code(d, e, 17)]).toEqual([['Soir'], [], 'R']);
    C.poserPrevu(d, e, D(16), null); C.poserPrevu(d, e, D(17), ['M']);
    expect([noms(d, e, D(16)), d.timesheets[0].prevu]).toEqual([['Midi', 'Soir'], {}]);
    // Les heures changent le 21 : les jours d'avant gardent les leurs. Une garde de 8 h à 8 h dure 24 heures ; une nuit finit le lendemain.
    d.payrollSettings.horaires[1] = C.dater(SOIR, { ...SOIR, plages: [['19:00', '0:30']] }, D(21), ['plages', 'pause']);
    expect([D(14), D(20), D(21)].map((j) => C.horaireLe(C.payrollSettings(d), 'S', j).minutes)).toEqual([270, 270, 330]);
    expect([C.plagesDe([['8:00', '8:00']]), C.plagesDe([['22:00', '6:00']]), C.plagesDe([['11:00', '15:00'], ['18:30', '1:00']]), C.plagesDe([['20:00', '23:00'], ['0:30', '3:00']])]).toEqual([[[480, 1920]], [[1320, 1800]], [[660, 900], [1110, 1500]], [[1200, 1380], [1470, 1620]]]);
    // Corrigé « depuis toujours » : rien ne se garde.
    expect(C.dater(d.payrollSettings.horaires[1], SOIR, '', ['plages', 'pause']).avant).toBeUndefined();
  });

  it('une période prend d\'office la place d\'un horaire, le temps de Ramadan, puis s\'efface', () => {
    const e = personne('leila'), d = dossier([e], { horaires: [{ id: 'J', nom: 'Journée', plages: [['8:00', '17:00']], pause: 60, minimum: 2 }, { id: 'R', nom: 'Ramadan', plages: [['8:00', '14:30']], pause: 0, du: '2027-02-08', au: '2027-03-09', remplace: 'J' }] });
    C.poserRythme(d, [e], D(28), { leila: [['J'], ['J'], ['J'], ['J'], ['J'], [], []] });
    expect([['2027-02-05', 'Journée', 480], ['2027-02-08', 'Ramadan', 390], ['2027-03-09', 'Ramadan', 390], ['2027-03-10', 'Journée', 480]].map(([j]) => { const b = C.prevuDuJour(d, e, j).blocs[0]; return [j, b.nom, b.minutes]; }))
      .toEqual([['2027-02-05', 'Journée', 480], ['2027-02-08', 'Ramadan', 390], ['2027-03-09', 'Ramadan', 390], ['2027-03-10', 'Journée', 480]]);
    expect(C.prevuDuJour(d, e, '2027-02-08').blocs[0]).toMatchObject({ h: 'J', periode: 'R', minimum: 2 });
  });

  it('au planning, rien n\'est compté d\'avance : seuls les jours posés comptent, un congé et l\'arrivée en cours de mois restent justes', () => {
    const { d, e } = resto({ payeAu: 'jour', taux: 45.125, hireDate: '2026-06-01' });
    expect([C.tempsPaye(d, e, 2026, 12).nombre, C.pointageDuMois(d, e, 2026, 12).pointe]).toEqual([0, false]);
    [2, 3, 9, 10, 11].forEach((n) => C.poserPrevu(d, e, D(n), ['M']));
    expect(C.tempsPaye(d, e, 2026, 12).nombre).toBe(5);
    // Des horaires posés d'avance ne font pas un mois pointé ; une journée validée, si.
    expect([C.pointageDuMois(d, e, 2026, 12).pointe, C.planSeul(d.timesheets[0]), C.pointageFait(d, 'chokri', 2026, 12), C.moisPointe(d, e, 2026, 12)]).toEqual([false, true, null, false]);
    d.joursValides = [{ iso: D(2), le: '2026-12-02T20:00:00Z' }];
    expect(C.moisPointe(d, e, 2026, 12)).toBe(true);
    // Au mois, arrivé le lundi 14 : seize jours de travail sur vingt-six, que la semaine soit remplie ou non.
    const neuf = personne('neuf', { hireDate: D(14) }), n = dossier([neuf], { auPlanning: true, horaires: [MIDI] });
    expect(C.pointageDuMois(n, neuf, 2026, 12).payes).toBe(15);
    // Un congé sans solde du lundi 21 au samedi 26, sur une semaine que personne n'a remplie : six jours retenus.
    n.leaves = [{ id: 'l', employeeId: 'neuf', kind: 'sans-solde', from: D(21), to: D(26), paid: false }];
    expect([C.pointageDuMois(n, neuf, 2026, 12).absences, code(n, neuf, 24)]).toEqual([6, 'A']);
  });
});

describe('la semaine : ce qui s\'est passé (1.390.457)', () => {
  it('absent à un de ses deux services, une demi-journée ; aux deux, une absence ; en retard, resté plus tard ; et tout se défait', () => {
    const { d, e } = resto();
    C.poserPrevu(d, e, D(17), ['S', 'M']); C.poserPrevu(d, e, D(18), ['S']);
    expect(noms(d, e, D(17))).toEqual(['Midi', 'Soir']);
    C.poserFait(d, e, D(17), 'M', { absent: true });
    expect([code(d, e, 17), C.pointageDuMois(d, e, 2026, 12).absences, C.caseDuJour(d, e, D(17)).blocs.map((b: Obj) => [b.nom, b.etat, b.faites])]).toEqual(['D', 0.5, [['Midi', 'absent', 0], ['Soir', '', 270]]]);
    C.poserFait(d, e, D(17), 'S', { absent: true });
    expect([code(d, e, 17), C.pointageDuMois(d, e, 2026, 12).absences]).toEqual(['A', 1]);
    C.poserFait(d, e, D(17), 'M', null); C.poserFait(d, e, D(17), 'S', null);
    expect([code(d, e, 17), d.timesheets[0].faits, d.timesheets[0].jours]).toEqual(['P', undefined, {}]);
    // Arrivé un quart d'heure en retard, parti à une heure du matin : le retard se note, deux heures à +25 %.
    C.poserFait(d, e, D(17), 'S', { de: '18:45', a: '1:00' });
    const x = C.caseDuJour(d, e, D(17));
    expect([x.retard, x.plus, x.faites, x.blocs[1].de, x.blocs[1].a, C.heuresSupDuJour(d, e, 2026, 12, 17)]).toEqual([15, 120, 240 + 270 - 15 + 120, '18:45', '1:00', { majoration: 25, heures: 2 }]);
    expect(C.heuresSupDuMois(d, e, 2026, 12).map((b: Obj) => b.amount)).toEqual([18.029]);   // 1 500 / 208 × 2 × 1,25
    // Un choix du jour entier, dans « La journée », remplace ces heures : elles ne reviennent pas toutes seules.
    C.poserPointage(d, e, 2026, 12, 17, 'M'); C.poserRetard(d, e, 2026, 12, 17, 0); C.poserHeuresSupDuJour(d, e, 2026, 12, 17, 0, 0);
    expect([C.caseDuJour(d, e, D(17)).blocs.map((b: Obj) => b.etat), d.timesheets[0].faits]).toEqual([['malade', 'malade'], undefined]);
    // Son horaire retiré emporte ce qui y était noté : un repos ne se manque pas.
    C.poserFait(d, e, D(18), 'S', { de: '19:00' });
    expect(d.timesheets[0].retards['18']).toBe(30);
    C.poserPrevu(d, e, D(18), []);
    expect([code(d, e, 18), d.timesheets[0].retards, d.timesheets[0].faits]).toEqual(['R', {}, undefined]);
    // Un horaire qu'il n'a pas ce jour-là, ou un jour d'avant son contrat : refusé, rien ne s'écrit.
    expect([C.poserFait(d, e, D(18), 'S', { absent: true }), C.poserPrevu(d, e, '2023-12-31', ['S'])]).toEqual([false, false]);
  });

  it('sans majoration réglée, les heures en plus se notent ; à l\'heure, elles se paient au prix normal au lieu de se perdre', () => {
    const { d, e } = resto({ payeAu: 'heure', taux: 3.125 });
    d.payrollSettings.hsMaj1 = 0;
    C.poserPrevu(d, e, D(17), ['S']);
    C.poserFait(d, e, D(17), 'S', { de: '19:00', a: '0:00' });
    expect([C.heuresSupDuJour(d, e, 2026, 12, 17), C.caseDuJour(d, e, D(17)).plus, C.tempsPaye(d, e, 2026, 12).heures]).toEqual([null, 60, 5]);
    // Avec une majoration, l'heure en plus se paie à part : quatre heures ici, une heure à +25 % là.
    d.payrollSettings.hsMaj1 = 25; C.poserFait(d, e, D(17), 'S', { de: '19:00', a: '0:00' });
    expect([C.tempsPaye(d, e, 2026, 12).heures, C.heuresSupDuMois(d, e, 2026, 12)[0]]).toMatchObject([4, { heures: 1, amount: 3.906 }]);
    // Parti une heure plus tôt : à l'heure, elle n'est pas payée.
    C.poserFait(d, e, D(17), 'S', { a: '22:00' });
    expect(C.tempsPaye(d, e, 2026, 12).heures).toBe(3.5);
  });

  it('changer d\'équipe le 20 garde la majoration de nuit du 1er au 19 ; une équipe qui change d\'heures garde les anciennes', () => {
    const e = personne('karim', { equipeId: 'n', grossSalary: 1040 }), J = [1, 2, 3, 4, 5, 6];
    const d = dossier([e], { nuitDebut: '21:00', nuitFin: '5:00', nuitMajoration: 25, equipes: [{ id: 'n', nom: 'La nuit', debut: '22:00', fin: '6:00', jours: J }, { id: 'j', nom: 'Le jour', debut: '8:00', fin: '16:00', jours: J }] });
    const nuits = () => C.heuresDeNuitDuMois(d, e, 2026, 12).minutes / 60;
    expect(nuits()).toBe(27 * 7);   // vingt-sept nuits de 22 h à 5 h
    C.changerEquipe(e, 'j', D(20));
    expect([e.equipeId, e.equipesDatees, nuits()]).toEqual(['j', [{ des: D(20), equipe: 'j', avant: 'n' }], 17 * 7]);
    expect([C.equipeDe(C.payrollSettings(d), e, D(19)).id, C.equipeDe(C.payrollSettings(d), e, D(20)).id, C.equipeDe(C.payrollSettings(d), e).id]).toEqual(['n', 'j', 'j']);
    // Revenu le même jour sur ce choix : il ne reste rien. La toute première équipe vaut depuis toujours ; sorti de toute équipe, daté aussi.
    C.changerEquipe(e, 'n', D(20));
    expect([e.equipeId, e.equipesDatees, nuits()]).toEqual(['n', undefined, 27 * 7]);
    expect(C.changerEquipe(personne('x'), 'n', D(20))).toMatchObject({ equipeId: 'n' });
    C.changerEquipe(e, '', D(28));
    expect([e.equipeId, nuits()]).toEqual([undefined, 23 * 7]);
    C.changerEquipe(e, 'n', ''); expect(e.equipesDatees).toBeUndefined();
    // La nuit commence à 23 h à partir du 15 : douze nuits de sept heures, puis quinze de six.
    d.payrollSettings.equipes[0] = C.dater(d.payrollSettings.equipes[0], { ...d.payrollSettings.equipes[0], debut: '23:00' }, D(15), ['debut', 'fin', 'jours']);
    expect(nuits()).toBe(12 * 7 + 15 * 6);
  });

  it('un gardien d\'un jour sur trois : onze gardes de 24 heures font 264 heures, et sa nuit se compte sans une seule absence notée', () => {
    const e = personne('fathi', { payeAu: 'heure', taux: 2.75, hireDate: '2026-12-01' });
    const d = dossier([e], { auPlanning: true, horaires: [{ id: 'G', nom: 'Garde', plages: [['8:00', '8:00']], pause: 0 }], nuitDebut: '21:00', nuitFin: '6:00', nuitMajoration: 10 });
    C.poserRythme(d, [e], D(1), { fathi: [['G'], [], []] });
    expect(C.tempsPaye(d, e, 2026, 12)).toMatchObject({ heures: 264, jours: 11 });
    expect(C.heuresDeNuitDuMois(d, e, 2026, 12).minutes).toBe(11 * 9 * 60);
    // Au mois, sans rien à noter : son bulletin porte sa majoration de nuit dès que le mois est validé, pas avant.
    const m = personne('ridha', { grossSalary: 900 }); d.employees.push(m); C.poserRythme(d, [m], D(1), { ridha: [['G'], [], []] });
    const lignes = () => C.payslipInputFor(d, m, 2026, 12).bonuses.filter((b: Obj) => b.nuit).map((b: Obj) => b.amount);
    expect(lignes()).toEqual([]);
    d.pointageVersions = [{ id: 'v', ym: '2026-12' }];
    expect(lignes()).toEqual([42.837]);   // 99 h à 10 % de 900 / 208
  });

  it('un samedi matin vaut quatre heures, pas une journée moyenne', () => {
    const e = personne('sami', { payeAu: 'heure', taux: 3, weeklyHours: 44 });
    const d = dossier([e], { horaires: [{ id: 'J', nom: 'Journée', plages: [['8:00', '17:00']], pause: 60 }, { id: 'D', nom: 'Matinée', plages: [['8:00', '12:00']], pause: 0 }] });
    C.poserRythme(d, [e], '2026-11-30', { sami: [['J'], ['J'], ['J'], ['J'], ['J'], ['D'], []] });
    expect(C.tempsPaye(d, e, 2026, 12)).toMatchObject({ heures: 23 * 8 + 4 * 4, jours: 27 });
    C.poserPointage(d, e, 2026, 12, 5, 'A');
    expect(C.tempsPaye(d, e, 2026, 12).heures).toBe(23 * 8 + 3 * 4);
  });

  it('payé à l\'heure dans une équipe, ses heures sont celles de l\'équipe, moins la pause ; une pause jamais dite ne se paie pas sans le savoir', () => {
    // Décembre a vingt-sept jours du lundi au samedi. `h` : les heures du mois ; `j` : une case ; `p` : ce que retire une absence.
    const lire = (q: Obj, x: Obj = {}) => {
      const e = personne('samia', { payeAu: 'heure', taux: 4.5, equipeId: 'b', ...x }), d = dossier([e], { equipes: [{ id: 'b', nom: 'La boutique', debut: '8:00', fin: '17:00', jours: [1, 2, 3, 4, 5, 6], ...q }] });
      return { d, e, h: C.tempsPaye(d, e, 2026, 12)?.heures, j: C.caseDuJour(d, e, D(15)).faites, p: C.heuresPrevuesLe(d, e, D(15)) };
    };
    // De 8 h à 17 h, la pause pas dite : une journée moyenne (208 h sur vingt-six jours), comme avant. Dite : les heures de l'équipe.
    expect(lire({})).toMatchObject({ h: 27 * 8, j: 480, p: 8 });
    expect(lire({ pause: 60 })).toMatchObject({ h: 27 * 8, j: 480, p: 8 });
    expect(lire({ pause: 30 })).toMatchObject({ h: 27 * 8.5, j: 510, p: 8.5 });
    expect(lire({ pause: 0 })).toMatchObject({ h: 27 * 9, j: 540, p: 9 });
    // Une équipe de six heures se payait huit.
    expect(lire({ fin: '14:00' })).toMatchObject({ h: 27 * 6, j: 360, p: 6 });
    // Le même horaire, posé un dimanche : les mêmes heures que les autres jours.
    const { d, e } = lire({}); C.poserPrevu(d, e, D(13), ['eq:b']);
    expect(C.tempsPaye(d, e, 2026, 12).heures).toBe(28 * 8);
    // Une demi-heure de pause à partir du 15 : treize jours d'avant (une journée moyenne), quinze de huit heures et demie.
    d.payrollSettings.equipes[0] = C.dater(d.payrollSettings.equipes[0], { ...d.payrollSettings.equipes[0], pause: 30 }, D(15), ['debut', 'fin', 'pause', 'jours']);
    expect(C.tempsPaye(d, e, 2026, 12).heures).toBe(13 * 8 + 15 * 8.5);
    // Au mois, la case montre l'horaire tel qu'il est écrit.
    expect(C.caseDuJour(...(() => { const m = lire({}, { payeAu: '' }); return [m.d, m.e, D(15)] as const; })()).faites).toBe(540);
  });

  it('la pointeuse compare chaque moment au sien : le retard du soir se voit, et la sortie proposée est celle du service commencé', () => {
    const { d, e } = resto({ badge: '7' });
    e.equipeId = 'q'; d.payrollSettings.equipes = [{ id: 'q', nom: 'La salle', pointe: 'pointeuse', jours: [0, 1, 2, 3, 4, 5, 6], auPlanning: true }];
    [15, 16, 17].forEach((n) => C.poserPrevu(d, e, D(n), ['M', 'S'])); C.poserPrevu(d, e, D(19), ['S']);
    const badger = (L: string[]) => K.importerBadges(d, L.map((x) => ({ badge: '7', iso: D(Number(x.slice(0, 2))), heure: x.slice(3) })), true);
    // Mardi : dix minutes de retard au soir seulement, resté vingt minutes de plus au midi. Mercredi : entré à 11 h, plus rien. Jeudi :
    // entré le soir, pas de sortie. Samedi : la soirée finit à deux heures et demie, et dimanche est son repos.
    badger(['15 11:00', '15 15:20', '15 18:40', '15 23:00', '16 11:00', '17 11:00', '17 15:00', '17 18:30', '19 18:30', '20 02:30']);
    expect(C.journeeBadges(d, e, D(15))).toMatchObject({ retard: 10, auDela: 20, tot: 0, travaille: 520, prevu: 510 });
    expect(C.anomaliesPointage(d, 2026, 12, D(20)).map((a: Obj) => [a.sorte, a.jour, a.proposee])).toEqual([['sortie', 16, '15:00'], ['sortie', 17, '23:00']]);
    expect([C.journeeBadges(d, e, D(19)), C.journeeBadges(d, e, D(20))]).toMatchObject([{ depart: '02:30', travaille: 480 }, null]);
    // Sa case dit ce qui a été badgé, moment par moment.
    expect(C.caseDuJour(d, e, D(15)).blocs.map((b: Obj) => [b.de, b.a, b.retard, b.plus])).toEqual([['11:00', '15:20', 0, 20], ['18:40', '23:00', 10, 0]]);
  });

  it('la pause qui ne se compte pas se retire, sauf s\'il l\'a badgée', () => {
    const e = personne('rim', { badge: '7' }), d = dossier([e], { horaires: [{ id: 'J', nom: 'Journée', plages: [['8:00', '17:00']], pause: 60 }] });
    [15, 16].forEach((n) => C.poserPrevu(d, e, D(n), ['J']));
    K.importerBadges(d, [['15', '08:00'], ['15', '17:00'], ['16', '08:00'], ['16', '12:00'], ['16', '12:45'], ['16', '17:00']].map(([n, heure]) => ({ badge: '7', iso: D(Number(n)), heure })), true);
    expect([C.journeeBadges(d, e, D(15)), C.journeeBadges(d, e, D(16))]).toMatchObject([{ travaille: 480, pause: 60, prevu: 480 }, { travaille: 495 }]);
  });
});

describe('la semaine : recopier, répéter, tourner (1.390.457)', () => {
  const equipe = () => { const G = [personne('chokri'), personne('amel'), personne('tarek')], [chokri, amel, tarek] = G as [Obj, Obj, Obj]; return { G, chokri, amel, tarek, d: dossier(G, { horaires: [MIDI, SOIR], auPlanning: true, feries: [{ date: D(25), nom: 'Un férié' }] }) }; };

  it('recopier une semaine laisse un congé, un férié, une journée validée et le passé déjà rempli, et dit d\'avance ce qu\'elle remplace', () => {
    const { d, G, chokri, amel, tarek } = equipe();
    [14, 15, 16, 17, 18, 19].forEach((n) => { C.poserPrevu(d, chokri, D(n), ['M', 'S']); C.poserPrevu(d, amel, D(n), ['M']); });
    C.poserPrevu(d, tarek, D(16), ['S']);
    d.leaves = [{ id: 'l', employeeId: 'amel', kind: 'conges', from: D(22), to: D(23), paid: true }];
    C.poserPrevu(d, chokri, D(21), ['S']); C.poserPrevu(d, tarek, D(24), ['M']);
    const o = { aujourdhui: D(18), fige: (iso: string) => iso === D(26) };
    const avant = JSON.stringify(d), compte = C.recopierSemaine(d, G, D(14), D(21), { ...o, sec: true });
    expect([compte, JSON.stringify(d) === avant]).toEqual([{ poses: 8, remplace: 2, feries: [D(25)] }, true]);
    expect(C.recopierSemaine(d, G, D(14), D(21), o)).toEqual(compte);
    expect([21, 22, 23, 24, 25, 26, 27].map((n) => G.map((e) => noms(d, e, D(n)).join('+')))).toEqual([
      ['Midi+Soir', 'Midi', ''], ['Midi+Soir', '', ''], ['Midi+Soir', '', 'Soir'], ['Midi+Soir', 'Midi', ''], ['', '', ''], ['', '', ''], ['', '', '']]);
    // Une seconde fois : tout y est déjà. Sur la semaine en cours : vendredi 18 est passé et rempli, samedi se remplit.
    expect(C.recopierSemaine(d, G, D(14), D(21), o).poses).toBe(0);
    C.poserPrevu(d, tarek, D(7), ['M']); C.poserPrevu(d, tarek, D(12), ['M']);
    C.recopierSemaine(d, [tarek], D(7), D(14), o);
    expect([14, 16, 19].map((n) => noms(d, tarek, D(n)))).toEqual([['Midi'], ['Soir'], ['Midi']]);
  });

  it('répéter une semaine, puis l\'arrêter ; une semaine pareille à celle de l\'équipe ne fige rien', () => {
    const { d, G, chokri } = equipe();
    C.poserPrevu(d, chokri, D(14), ['M']); C.poserPrevu(d, chokri, D(29), ['S']); C.poserPrevu(d, chokri, D(25), ['M']);
    const cycles = C.cyclesDeLaSemaine(d, G, D(14));
    expect(cycles.chokri).toEqual([['M'], [], [], [], [], [], []]);
    expect(C.poserRythme(d, G, D(21), cycles, { sec: true })).toEqual({ poses: 3, remplace: 1, repete: 0 });
    C.poserRythme(d, G, D(21), cycles);
    // Le mardi 29, posé à la main, reprend la répétition ; le férié où il vient reste posé.
    expect([D(21), D(28), D(29), D(25), '2027-06-07'].map((j) => noms(d, chokri, j))).toEqual([['Midi'], ['Midi'], [], ['Midi'], ['Midi']]);
    expect([code(d, chokri, 25), C.poserRythme(d, G, '2027-01-04', { chokri: [], amel: [], tarek: [] }).repete]).toEqual(['P', 1]);
    expect([noms(d, chokri, D(28)), noms(d, chokri, '2027-01-04'), C.prevuDuJour(d, chokri, '2027-01-04').source]).toEqual([['Midi'], [], 'aPoser']);
    // Une équipe aux jours fixes : recopier sa propre semaine ne lui donne pas de rythme, l'équipe pourra changer sans lui.
    const e = personne('leila', { equipeId: 'q' }), b = dossier([e], { equipes: [{ id: 'q', nom: 'Le bureau', debut: '8:00', fin: '17:00', jours: [1, 2, 3, 4, 5] }] });
    C.poserRythme(b, [e], D(21), C.cyclesDeLaSemaine(b, [e], D(14)));
    expect(e.rythmes).toBeUndefined();
  });

  it('les trois équipes tournent chaque lundi, celle du jour ne bouge pas ; un restaurant ne tourne pas', () => {
    const H = [['A', 'Matin', '6:00', '14:00'], ['B', 'Après-midi', '14:00', '22:00'], ['C', 'Nuit', '22:00', '6:00'], ['J', 'Journée', '8:00', '17:00']].map(([id, nom, a, b]) => ({ id, nom, plages: [[a, b]], pause: 0 }));
    const G = ['un', 'deux', 'trois', 'jour'].map((x) => personne(x)), d = dossier(G, { horaires: H, auPlanning: true });
    [14, 15, 16, 17, 18, 19].forEach((n) => G.forEach((e, i) => C.poserPrevu(d, e, D(n), [(H[i] as Obj).id])));
    const t = C.equipesQuiTournent(d, G, D(14));
    expect(t.noms).toEqual(['Matin', 'Après-midi', 'Nuit']);
    C.poserRythme(d, G, D(21), t.cycles);
    expect([D(14), D(21), D(28), '2027-01-04', '2027-01-11'].map((j) => G.map((e) => noms(d, e, j)[0]))).toEqual([['Matin', 'Après-midi', 'Nuit', 'Journée'], ['Après-midi', 'Nuit', 'Matin', 'Journée'], ['Nuit', 'Matin', 'Après-midi', 'Journée'],
      ['Matin', 'Après-midi', 'Nuit', 'Journée'], ['Après-midi', 'Nuit', 'Matin', 'Journée']]);
    expect(noms(d, G[0] as Obj, D(27))).toEqual([]);   // le dimanche reste un repos
    const r = equipe(); [14, 15].forEach((n) => { C.poserPrevu(r.d, r.amel, D(n), ['M']); C.poserPrevu(r.d, r.tarek, D(n), ['S']); });
    expect(C.equipesQuiTournent(r.d, r.G, D(14))).toBeNull();
  });

  it('un jour de garde et deux de repos se continue d\'une semaine à l\'autre, sans sauter un jour ; quatre et deux demande deux semaines', () => {
    const G = ['un', 'deux', 'trois'].map((x) => personne(x)), d = dossier(G, { horaires: [{ id: 'G', nom: 'Garde', plages: [['8:00', '8:00']] }, MIDI], auPlanning: true });
    G.forEach((e, i) => [14, 15, 16, 17, 18, 19, 20].forEach((n) => { if ((n + i) % 3 === 0) C.poserPrevu(d, e, D(n), ['G']); }));
    const r = C.rythmeLu(d, G, D(14));
    expect([r.travail, r.repos, r.des]).toEqual([1, 2, D(21)]);
    C.poserRythme(d, G, r.des, r.cycles);
    const gardes = Array.from({ length: 18 }, (_, k) => k + 14).map((n) => G.filter((e) => noms(d, e, D(n)).length).map((e) => e.id));
    expect(gardes.every((x) => x.length === 1)).toBe(true);
    expect(gardes.every((x, k) => k < 3 || x[0] === gardes[k - 3]?.[0])).toBe(true);
    // Quatre jours de travail, deux de repos : sept jours ne suffisent pas à le lire, quatorze si. Une semaine ordinaire n'est pas un rythme.
    const e = personne('x'), q = dossier([e], { horaires: [MIDI], auPlanning: true });
    const poser = (de: number, a: number) => { for (let n = de; n <= a; n++) if ((n - 7) % 6 < 4) C.poserPrevu(q, e, D(n), ['M']); };
    poser(14, 20); expect(C.rythmeLu(q, [e], D(14))).toBeNull();
    poser(7, 13); expect(C.rythmeLu(q, [e], D(14))).toMatchObject({ n: 6, travail: 4, repos: 2 });
    const b = personne('b'), o = dossier([b]); expect(C.rythmeLu(o, [b], D(14))).toBeNull();
  });
});

describe('la semaine : deux chemins, un chiffre (1.390.457)', () => {
  it('le temps montré case par case est celui que la paie compte, sur trois cents mois tirés au hasard', () => {
    // Un tirage qui se refait : le même à chaque fois.
    let g = 20261228; const tirer = (n: number) => { g = (g * 1103515245 + 12345) % 2147483648; return Math.floor(g / 65536) % n; };
    const HOR = [MIDI, SOIR, { id: 'N', nom: 'Nuit', plages: [['22:00', '6:00']], pause: 30 }, { id: 'G', nom: 'Garde', plages: [['8:00', '8:00']], pause: 0 }, { id: 'J', nom: 'Journée', plages: [['8:00', '17:00']], pause: 60 }];
    let compares = 0;
    for (let k = 0; k < 300; k++) {
      // Un tirage sur trois : quelqu'un d'une équipe, sa pause dite ou non, dont on ne change que quelques jours.
      const eq = k % 3 === 2, Q = { id: 'q', nom: 'La boutique', debut: ['8:00', '6:00'][tirer(2)], fin: ['17:00', '12:30'][tirer(2)], jours: [1, 2, 3, 4, 5, 6], ...[{}, { pause: 0 }, { pause: 45 }][tirer(3)] };
      const e = personne('x', { payeAu: 'heure', taux: 2.875, ...(eq ? { equipeId: 'q' } : {}) }), d = dossier([e], { horaires: HOR, ...(eq ? { equipes: [Q] } : { auPlanning: true }), hsMaj1: k % 2 ? 25 : 0 });
      for (let n = 1; n <= 31; n++) {
        const quoi = (eq ? [null, null, null, ['eq:q'], [], ['S'], ['M']] : [[], ['M'], ['S'], ['M', 'S'], ['N'], ['G'], ['J']])[tirer(7)];
        if (quoi) C.poserPrevu(d, e, D(n), quoi);
        const ids = C.prevuDuJour(d, e, D(n)).blocs.map((b: Obj) => b.h) as string[], h = ids[tirer(Math.max(1, ids.length))]; if (!h) continue;
        const f = tirer(5);
        if (f === 1) C.poserFait(d, e, D(n), h, { absent: true });
        if (f > 1) {
          const P = C.horaireLe(C.payrollSettings(d), h, D(n)).plages as [number, number][], hm = (m: number) => `${Math.floor(((m + 1440) % 1440) / 60)}:${String((m + 1440) % 60).padStart(2, '0')}`;
          C.poserFait(d, e, D(n), h, { de: hm((P[0] as [number, number])[0] + tirer(9) * 5 - 20), a: hm((P[P.length - 1] as [number, number])[1] + tirer(25) * 5 - 60) });
        }
      }
      const cases = Array.from({ length: 31 }, (_, i) => C.caseDuJour(d, e, D(i + 1)));
      const montre = cases.reduce((a: number, c: Obj) => a + c.faites, 0), sup = C.heuresSupDuMois(d, e, 2026, 12).reduce((a: number, b: Obj) => a + b.heures, 0);
      expect(Math.abs(montre / 60 - C.tempsPaye(d, e, 2026, 12).heures - sup), `tirage ${k}`).toBeLessThan(0.02);
      expect(cases.reduce((a: number, c: Obj) => a + c.retard, 0), `retards ${k}`).toBe(C.pointageDuMois(d, e, 2026, 12).retards);
      compares += cases.filter((c: Obj) => c.blocs.length).length;
    }
    expect(compares).toBeGreaterThan(7000);
  });

  it('une équipe supprimée se lit encore dans les jours d\'avant ; les jours de l\'entreprise se datent aussi', () => {
    const e = personne('karim', { equipeId: 'q', badge: '7' }), amel = personne('amel'), d = dossier([e, amel], { equipes: [{ id: 'q', nom: 'Le fournil', debut: '22:00', fin: '6:00', jours: [1, 2, 3, 4, 5], pointe: 'pointeuse' }] });
    expect(C.pointageAServi(d)).toBe(false);
    C.retirerEquipe(d, 'q', D(21));
    const s = () => C.payrollSettings(d);
    expect([C.equipesDe(s()), C.equipeDe(s(), e, D(18)).nom, C.equipeDe(s(), e, D(21)), noms(d, e, D(18)), noms(d, e, D(19)), noms(d, e, D(26))]).toEqual([[], 'Le fournil', null, ['Le fournil'], [], ['Journée']]);
    // Supprimée « depuis toujours » : une erreur, personne ne garde un jour avec elle, et ses autres équipes restent.
    d.payrollSettings.equipes = [{ id: 'a', nom: 'A', debut: '7:00', fin: '15:00', jours: [1] }, { id: 'b', nom: 'B', debut: '8:00', fin: '16:00', jours: [2] }];
    delete e.equipesDatees; e.equipeId = 'a'; C.changerEquipe(e, 'b', D(10)); C.changerEquipe(e, 'a', D(20));
    C.retirerEquipe(d, 'b', '');
    expect([d.payrollSettings.equipes.map((q: Obj) => q.id), e.equipeId, e.equipesDatees]).toEqual([['a'], 'a', [{ des: D(10), equipe: '', avant: 'a' }, { des: D(20), equipe: 'a', avant: '' }]]);
    // Le samedi fermé à partir du 14 : les samedis d'avant restent travaillés, une absence du 5 reste une absence.
    C.poserPointage(d, amel, 2026, 12, 5, 'A');
    C.poserJoursEntreprise(d, { offDays: [0, 6] }, D(14));
    expect([code(d, amel, 5), code(d, amel, 12), code(d, amel, 19), C.pointageDuMois(d, amel, 2026, 12).absences]).toEqual(['A', 'P', 'R', 1]);
    C.poserJoursEntreprise(d, { auPlanning: true }, D(28));
    expect([noms(d, amel, D(21)), C.prevuDuJour(d, amel, D(28)).source, s().offDays]).toEqual([['Journée'], 'aPoser', [0, 6]]);
    C.poserJoursEntreprise(d, { offDays: [0], auPlanning: false }, '');
    expect([code(d, amel, 19), C.prevuDuJour(d, amel, D(28)).source, d.payrollSettings.joursAvant]).toEqual(['P', 'entreprise', undefined]);
  });

  it('arrivé à la pointeuse le 21, il ne lui manque aucun badge avant ; passé à la main, ses jours validés comptent', () => {
    const e = personne('karim', { badge: '7' }), d = dossier([e], { equipes: [{ id: 'p', nom: 'Le fournil', debut: '8:00', fin: '16:00', jours: [1, 2, 3, 4, 5, 6], pointe: 'pointeuse' }, { id: 'm', nom: 'La boutique', debut: '8:00', fin: '16:00', jours: [1, 2, 3, 4, 5, 6], pointe: 'main' }] });
    e.equipeId = 'm'; C.changerEquipe(e, 'p', D(21));
    K.importerBadges(d, [['1', '08:00'], ['1', '16:00'], ['21', '08:00'], ['21', '16:00'], ['23', '08:00'], ['23', '16:00']].map(([n, heure]) => ({ badge: '7', iso: D(Number(n)), heure })), true);
    expect(C.anomaliesPointage(d, 2026, 12, D(23)).map((a: Obj) => [a.sorte, a.jours])).toEqual([['sansBadge', [22]]]);
    // Le mois est « pointé » par une journée validée à la main, pas par une journée validée du temps de la pointeuse.
    d.timesheets = []; d.joursValides = [{ iso: D(22), le: '2026-12-22T20:00:00Z' }];
    expect(C.moisPointe(d, e, 2026, 12)).toBe(false);
    d.joursValides = [{ iso: D(3), le: '2026-12-03T20:00:00Z' }];
    expect(C.moisPointe(d, e, 2026, 12)).toBe(true);
  });

  it('deux postes qui remplissent le même mois gardent chacun leurs jours', () => {
    const { d, e } = resto(); C.poserPrevu(d, e, D(14), ['M']);
    const anc = JSON.parse(JSON.stringify(d)), a = JSON.parse(JSON.stringify(d)), b = JSON.parse(JSON.stringify(d));
    C.poserPrevu(a, a.employees[0], D(15), ['S']); C.poserFait(a, a.employees[0], D(14), 'M', { absent: true });
    C.poserPrevu(b, b.employees[0], D(16), ['M', 'S']); C.poserRythme(b, b.employees, '2027-01-04', { chokri: [['M'], [], [], [], [], [], []] });
    const m = C.mergeData(a, b, anc).data;
    expect(m.timesheets[0].prevu).toEqual({ 14: ['M'], 15: ['S'], 16: ['M', 'S'] });
    expect([m.timesheets[0].faits, m.employees[0].rythmes]).toEqual([{ 14: { M: { absent: true } } }, [{ des: '2027-01-04', jours: [['M'], [], [], [], [], [], []] }]]);
  });
});
