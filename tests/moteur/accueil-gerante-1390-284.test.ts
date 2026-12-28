// (1.390.284, essai A de novembre 2028 à janvier 2029) Ce que l'accueil de la gérante dit, et qui doit être vrai :
//   - des salaires établis et pas payés une semaine après la fin de leur mois montent en tête (28 jours passaient
//     inaperçus, simple sous-titre de « Tu dois ») ;
//   - une échéance de TVA dont la période est déposée ailleurs (par le cabinet) ne se réannonce plus.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const dossier = (payslips: Obj[] = []): Obj => ({ company: { currency: 'TND', name: 'Électro Nour' }, accounts: [], employees: [{ id: 'e1', name: 'Walid' }, { id: 'e2', name: 'Sana' }],
  payslips, leaves: [], advances: [], timesheets: [], socialFilings: [], documents: [], purchases: [], movements: [], payrollSettings: {}, fiscalDeadlines: [], fiscalFilings: [] });
const bulletin = (id: string, employeeId: string, month: number, net: number, paidDate = ''): Obj => ({ id, employeeId, year: 2028, month, computed: { net }, ...(paidDate ? { paidDate } : {}) });

describe('l\'accueil de la gérante (1.390.284)', () => {
  it('des salaires d\'octobre pas payés le 28/11 : en tête, avec leur montant et leur retard ; payés, plus rien', () => {
    const d = dossier([bulletin('b1', 'e1', 10, 1165.536), bulletin('b2', 'e2', 10, 744.124), bulletin('b3', 'e1', 9, 1000, '2028-10-02')]);
    const x = C.todoList(d, d.company, '2028-11-28').find((i: Obj) => i.id === 'salaires-retard');
    expect([x?.label, x?.level, x?.amount, x?.route]).toEqual(['Salaires d\'octobre 2028 pas encore payés', 'danger', 1909.66, '#/paie']);
    expect(x?.detail).toMatch(/^1\s909,660\sTND dus à 2 salariés, 28 jours après la fin du mois\. Ils se paient dans la Paie\.$/);
    // Le 06/11 : le mois vient de finir (6 jours), ce n'est pas encore un retard.
    expect(C.todoList(d, d.company, '2028-11-06').some((i: Obj) => i.id === 'salaires-retard')).toBe(false);
    d.payslips.forEach((b: Obj) => { b.paidDate = '2028-11-28'; });
    expect(C.todoList(d, d.company, '2028-11-28').some((i: Obj) => i.id === 'salaires-retard')).toBe(false);
  });
  it('la TVA d\'octobre déposée par le cabinet : l\'échéance du 28/11 ne se réannonce plus, celle d\'après reste', () => {
    const d = dossier();
    const avant = C.upcomingFiscal(d, '2028-11-20', 14).filter((f: Obj) => f.id === 'tva').map((f: Obj) => f.date);
    expect(avant).toEqual(['2028-11-28']);
    const ailleurs = (regle: string, date: string) => regle === 'tva' && date === '2028-11-28';
    expect(C.upcomingFiscal(d, '2028-11-20', 14, ailleurs).filter((f: Obj) => f.id === 'tva')).toEqual([]);
    expect(C.upcomingFiscal(d, '2028-11-20', 45, ailleurs).filter((f: Obj) => f.id === 'tva').map((f: Obj) => f.date)).toEqual(['2028-12-28']);
    const ligne = (o?: Obj) => (C.todoList(d, d.company, '2028-11-20', o).find((i: Obj) => i.id === 'fiscal') || {}).detail || '';
    // Elle porte son mois depuis la 1.390.470.
    expect(ligne()).toContain('Déclaration d\'octobre le 28/11/2028');
    expect(ligne({ deposeeAilleurs: ailleurs })).not.toContain('Déclaration d\'octobre');
  });
});
