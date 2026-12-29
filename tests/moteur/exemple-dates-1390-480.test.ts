// L'exemple de cinq ans ne raconte rien de demain (1.390.480). Vu le 29/12/2026 en jouant janvier d'avance : du 1er janvier à la fin d'avril, il disait la déclaration
// annuelle de l'année finie « déposée le 27/04 », un jour à venir, et elle manquait à « Ce que tu verses, et quand ». Ce qui est prévu garde sa date : une échéance, une
// relance reportée, la prochaine facture d'un contrat.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

const C = ecranDeLaPlateforme('core.js') as { DEFAULT_COMPANY: object; socialDue: (d: unknown, jour: string) => { id: string; late: boolean }[] };
const D = ecranDeLaPlateforme('demo.js') as { buildDemoData: (c: object, jour: string) => { socialFilings: { id: string; filedAt: string }[] } };
const PREVU = new Set(['dueDate', 'remindAfter', 'nextDate']);

describe('l\'exemple au premier trimestre (1.390.480)', () => {
  it('rien n\'y est daté d\'un jour à venir, à aucun moment de l\'année', () => {
    for (const jour of ['2026-12-29', '2027-01-01', '2027-01-04', '2027-01-31', '2027-02-28', '2027-03-15', '2027-04-20', '2027-04-29', '2027-06-30', '2027-10-01']) {
      const demain: string[] = [];
      let lues = 0;
      const lire = (v: unknown, ou: string, cle: string): void => {
        if (Array.isArray(v)) { v.forEach((x) => { lire(x, ou, cle); }); return; }
        if (v && typeof v === 'object') { Object.entries(v).forEach(([k, x]) => { lire(x, ou ? `${ou}.${k}` : k, k); }); return; }
        const le = typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v) ? v.slice(0, 10) : '';
        if (!le) return;
        lues += 1;
        if (le > jour && !PREVU.has(cle)) demain.push(`${ou} : ${le}`);
      };
      lire(D.buildDemoData({ ...C.DEFAULT_COMPANY }, jour), '', '');
      expect(lues, jour).toBeGreaterThan(1000);
      expect(demain, jour).toEqual([]);
    }
  });

  it('la déclaration annuelle de l\'année finie attend, jusqu\'à ce que son jour vienne', () => {
    const faite = (jour: string) => D.buildDemoData({ ...C.DEFAULT_COMPANY }, jour).socialFilings.some((x) => x.id === 'employeur-2026');
    const due = (jour: string) => C.socialDue(D.buildDemoData({ ...C.DEFAULT_COMPANY }, jour), jour).find((x) => x.id === 'employeur-2026');
    expect([faite('2027-01-04'), due('2027-01-04')]).toMatchObject([false, { late: false }]);
    expect([faite('2027-04-29'), due('2027-04-29')]).toEqual([true, undefined]);
  });
});
