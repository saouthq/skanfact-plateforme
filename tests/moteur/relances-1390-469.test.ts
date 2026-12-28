// Les relances et leurs dates (1.390.469 ; docs/relances.md) : le jour donné par le client décide de son retour, une promesse passée se redit, une
// facture d'avant SkanFact se met de côté et se conteste comme une autre ; ce qui arrive à échéance et les devis sans réponse ont chacun leur
// liste ; un numéro trop court est dit trop court.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const co = { ...C.DEFAULT_COMPANY, name: 'Menuiserie du Sahel', currency: 'DT', stampFee: 0 };
const T = '2026-11-06';
const piece = (type: string, id: string, dueDate: string, extra: Obj = {}) => ({ id, type, status: 'envoyée', number: `N-${id}`, date: C.addDays(dueDate, -30), dueDate, clientId: 'c1', currency: 'DT', issuedTs: 1,
  lines: [{ label: 'Travaux', qty: 1, unitPrice: 725.5, vatRate: 19 }], payments: [], applyStamp: false, ...extra });
const base = (documents: Obj[], plus: Obj = {}): Obj => ({ company: co, clients: [{ id: 'c1', name: 'Bâtiments Ezzahra' }], documents, purchases: [], ...plus });
const etat = (l: Obj[], id: string) => { const x = l.find((y) => y.doc.id === id) as Obj; return [x.snoozed, x.attente, x.remontre, C.aRelancer(x)]; };

describe('les dates des relances (1.390.469)', () => {
  it('le jour donné avec l\'appel décide du retour, pas la semaine d\'attente', () => {
    const d = base([
      piece('facture', 'rappeler', '2026-10-17', { remindAfter: '2026-11-08', reminders: [{ date: T, level: 1, channel: 'tel' }] }),
      piece('facture', 'passee', '2026-10-17', { remindAfter: '2026-11-04', reminders: [{ date: '2026-11-05', level: 1, channel: 'email' }] }),
      piece('facture', 'sans', '2026-10-17', { reminders: [{ date: T, level: 1, channel: 'tel' }] }),
    ]);
    const le = (t: string) => C.overdueInvoices(d, co, t) as Obj[];
    expect(etat(le(T), 'rappeler')).toEqual([true, false, '', false]);
    // Il a dit « rappelle le 8 » : le 8, il est là. Il ne revenait que le 13, une semaine après l'appel.
    expect(etat(le('2026-11-08'), 'rappeler')).toEqual([false, false, '', true]);
    // Une date d'avant le dernier message ne compte plus : on attend la semaine de ce message-là.
    expect(etat(le(T), 'passee')).toEqual([false, true, '2026-11-12', false]);
    expect(etat(le(T), 'sans')).toEqual([false, true, '2026-11-13', false]);
    expect(etat(le('2026-11-13'), 'sans')).toEqual([false, false, '', true]);
  });

  it('une promesse se tait tant qu\'elle court, et se redit le lendemain du jour promis', () => {
    const d = base([piece('facture', 'p', '2026-10-17', { remindAfter: '2026-11-10', reminders: [{ date: '2026-10-28', level: 1, channel: 'tel', promis: '2026-11-02' }, { date: T, level: 2, channel: 'tel', promis: '2026-11-09' }] }),
      piece('facture', 'q', '2026-10-17')]);
    const p = (t: string) => (C.overdueInvoices(d, co, t) as Obj[]).find((x) => x.doc.id === 'p') as Obj;
    // La dernière promesse compte, pas la première.
    expect([p(T).promesse, C.aRelancer(p(T))]).toEqual([{ le: '2026-11-09', manquee: false }, false]);
    expect([p('2026-11-09').promesse, C.aRelancer(p('2026-11-09'))]).toEqual([{ le: '2026-11-09', manquee: false }, false]);
    expect([p('2026-11-10').promesse, C.aRelancer(p('2026-11-10'))]).toEqual([{ le: '2026-11-09', manquee: true }, true]);
    expect((C.overdueInvoices(d, co, T) as Obj[]).find((x) => x.doc.id === 'q')?.promesse).toBe(null);
  });

  it('une facture d\'avant SkanFact se met de côté, se promet et se conteste comme une autre', () => {
    const avant = (id: string, extra: Obj) => ({ id, number: `F-2025-${id}`, date: '2025-12-20', dueDate: '2026-01-20', clientId: 'c1', ttc: 1191.25, reste: 1191.25, ...extra });
    const d = base([], { ventesAvant: [avant('a', { remindAfter: '2026-11-20', reminders: [{ date: T, level: 1, channel: 'tel', promis: '2026-11-19' }] }), avant('b', { litige: { depuis: '2026-11-01', note: 'une porte rayée' } }), avant('c', {})] });
    const l = C.relancesAvant(d, T) as Obj[];
    expect([etat(l, 'a'), etat(l, 'b'), etat(l, 'c')]).toEqual([[true, false, '', false], [false, false, '', false], [false, false, '', true]]);
    expect([l.find((x) => x.doc.id === 'a')?.promesse, l.find((x) => x.doc.id === 'b')?.litige]).toEqual([{ le: '2026-11-19', manquee: false }, { depuis: '2026-11-01', note: 'une porte rayée' }]);
  });

  it('les échéances de la semaine et les devis sans réponse : chacun sa liste, et « À faire » compte la première', () => {
    const d = base([
      piece('facture', 'hier', '2026-11-05'), piece('facture', 'jour', T), piece('facture', 'sept', '2026-11-13'), piece('facture', 'huit', '2026-11-14'),
      piece('facture', 'payee', '2026-11-10', { payments: [{ id: 'x', date: '2026-11-01', amount: 863.345, method: 'virement' }] }), piece('facture', 'brouillon', '2026-11-10', { status: 'brouillon', number: '', issuedTs: null }),
      piece('devis', 'dix', '2026-11-26', { status: 'envoyé', date: '2026-10-27' }), piece('devis', 'onze', '2026-11-25', { status: 'envoyé', date: '2026-10-26' }),
      piece('devis', 'expire', '2026-10-30', { status: 'envoyé', date: '2026-09-30' }), piece('devis', 'dit-oui', '2026-10-30', { status: 'accepté', date: '2026-09-20' }),
    ]);
    const bientot = C.bientotEchues(d, co, T) as Obj[];
    expect(bientot.map((x) => x.id).sort()).toEqual(['jour', 'sept']);
    expect((C.todoList(d, co, T) as Obj[]).find((x) => x.id === 'echeances')?.count).toBe(bientot.length);
    // Le plus ancien d'abord ; dix jours tout juste n'y est pas encore, un devis expiré y est toujours.
    expect((C.devisSansReponse(d, co, T) as Obj[]).map((x) => x.id)).toEqual(['expire', 'onze']);
  });

  it('un numéro trop court est dit trop court, sans demander l\'indicatif d\'un pays', () => {
    expect(C.numeroWhatsApp('5512')).toMatchObject({ ok: false, motif: '« 5512 » est trop court : un numéro tunisien a huit chiffres' });
    expect(C.numeroWhatsApp('98 412 63').motif).toBe('« 98 412 63 » est trop court : un numéro tunisien a huit chiffres');
    expect(C.numeroWhatsApp('98 412 630')).toMatchObject({ ok: true, numero: '21698412630' });
    expect(C.numeroWhatsApp('06 12 34 56 78').motif).not.toContain('trop court');
  });
});
