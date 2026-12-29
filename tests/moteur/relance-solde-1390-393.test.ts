// 1.390.393 (essai de l'agence, Y37) : la relance d'une facture payée EN PARTIE. « Notre facture FAC-2029-018 d'un montant de
// 5 253,493 DT… n'a pas été réglée à ce jour » partait au client qui en avait payé 5 000 sur 10 253,493. Le rappel dit ce que la
// facture vaut, ce qui en est déduit (règlements, avoirs) et ce qui reste ; une facture jamais payée garde sa phrase d'avant.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
const sp = (s: unknown) => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ');
const co: Obj = { ...C.DEFAULT_COMPANY, name: 'Studio Kairos SUARL', currency: 'DT', stampFee: 1 };
const client = { id: 'c1', name: 'Carthage Textile', email: 'compta@exemple.tn' };
// 8 615,540 HT à 19 % et le timbre : 10 253,493.
const facture = (plus: Obj = {}): Obj => ({ id: 'f1', type: 'facture', status: 'envoyée', number: 'FAC-2029-018', clientId: 'c1', date: '2029-04-06', dueDate: '2029-04-20', issuedTs: 1, applyStamp: true, stampFee: 1, currency: 'DT',
  lines: [{ label: 'Site', qty: 1, unitPrice: 8615.54, vatRate: 19 }], payments: [], ...plus });
const virement = (id: string, amount: number): Obj => ({ id, date: '2029-04-10', amount, method: 'virement' });
const donnees = (f: Obj, plus: Obj[] = []): Obj => ({ company: co, clients: [client], documents: [f, ...plus], purchases: [], recurring: [] });
const corps = (kind: string, f: Obj, o: { societe?: Obj; autres?: Obj[] } = {}) => sp(C.emailFor(kind, f, client, o.societe ?? co, { jours: 12 }, donnees(f, o.autres)).body);
const RELANCEE = { reminders: [{ date: '2029-04-25', level: 1 }] };

describe('1.390.393 — la relance d\'une facture payée en partie', () => {
  it('dit ce que la facture vaut, ce qui est déduit et ce qui reste, sur les trois tons', () => {
    const f = facture({ payments: [virement('p1', 5000)], ...RELANCEE });
    expect(corps('relance1', f)).toContain('Sauf erreur de notre part, une fois déduit votre règlement de 5 000,000 DT, il reste 5 253,493 DT à régler sur la facture FAC-2029-018 de 10 253,493 DT, arrivée à échéance le 20/04/2029.');
    expect(corps('relance2', f)).toContain('Notre facture FAC-2029-018 de 10 253,493 DT, échue le 20/04/2029, n\'est pas entièrement réglée : une fois déduit votre règlement de 5 000,000 DT, il reste 5 253,493 DT (12 jours de retard).');
    expect(corps('relance3', f)).toContain('Malgré nos précédents rappels, la facture FAC-2029-018 de 10 253,493 DT, échue le 20/04/2029, n\'est pas soldée après 12 jours : une fois déduit votre règlement de 5 000,000 DT, il reste 5 253,493 DT.');
    for (const k of ['relance1', 'relance2', 'relance3']) expect(corps(k, f)).not.toMatch(/n'a pas été réglée|reste impayée|\{/);
    // Jamais relancée : aucun rappel inventé, la phrase commence à la facture.
    expect(corps('relance3', { ...f, reminders: [] })).toContain('\n\nLa facture FAC-2029-018 de 10 253,493 DT');
  });

  it('compte les règlements et les avoirs, au singulier et au pluriel ; un chèque revenu impayé ne compte pas', () => {
    const avoir = { ...facture({ id: 'a1', type: 'avoir', number: 'AVO-2029-003', creditOf: 'f1', applyStamp: false, lines: [{ label: 'Site', qty: 1, unitPrice: 100, vatRate: 19 }] }) };
    expect(corps('relance2', facture({ payments: [virement('p1', 2000), virement('p2', 3000)] }))).toContain('une fois déduits vos règlements de 5 000,000 DT, il reste 5 253,493 DT');
    expect(corps('relance2', facture(), { autres: [avoir] })).toContain('une fois déduit notre avoir de 119,000 DT, il reste 10 134,493 DT');
    expect(corps('relance2', facture({ payments: [virement('p1', 5000)] }), { autres: [avoir] })).toContain('une fois déduits votre règlement de 5 000,000 DT et notre avoir de 119,000 DT, il reste 5 134,493 DT');
    const rejet = facture({ payments: [{ ...virement('p1', 5000), method: 'cheque' }, { id: 'r1', date: '2029-04-18', amount: -5000, method: 'cheque', rejetDe: 'p1' }] });
    expect(corps('relance2', rejet)).toContain('d\'un montant de 10 253,493 DT');
    expect(corps('relance2', rejet)).toContain('nous est revenu impayé le 18/04/2029');
  });

  it('jamais payée, elle garde sa phrase ; en anglais et en note d\'honoraires, les mêmes mots justes', () => {
    expect(corps('relance2', facture())).toContain('Notre facture FAC-2029-018 d\'un montant de 10 253,493 DT, échue le 20/04/2029, n\'a pas été réglée à ce jour');
    const en = corps('relance2', facture({ lang: 'en', payments: [virement('p1', 5000)] }));
    expect(en).toContain('Our invoice FAC-2029-018 of 10,253.493 TND, due on 20 April 2029, is not fully paid: after your payment of 5,000.000 TND, 5,253.493 TND remains outstanding (12 days overdue).');
    expect(en).not.toMatch(/\{|facture|règlement/);
  });

  it('un modèle réécrit par la personne reste le sien ; une phrase dit ce qui est déduit', () => {
    const societe = { ...co, emailTemplates: { relance2: { subject: 'Coucou {numero}', body: 'Bonjour {client},\n\nPensez à nous.\n\nYoussef' } } };
    expect(corps('relance2', facture({ payments: [virement('p1', 5000)] }), { societe })).toBe('Bonjour Carthage Textile,\n\nUne fois déduit votre règlement de 5 000,000 DT, il reste 5 253,493 DT à régler sur la facture FAC-2029-018 de 10 253,493 DT.\n\nPensez à nous.\n\nYoussef');
    expect(corps('relance2', facture(), { societe })).toBe('Bonjour Carthage Textile,\n\nPensez à nous.\n\nYoussef');
  });

  it('la relance groupée : la ligne dit le reste sur le total, et la phrase du haut ne dit plus « impayées »', () => {
    const f = facture({ payments: [virement('p1', 5000)], ...RELANCEE }), g = facture({ id: 'f2', number: 'FAC-2029-019' });
    const item = (d: Obj) => ({ doc: d, remaining: C.invoiceBalance(d, donnees(d), co).remaining, daysLate: 12, reminders: d.reminders ?? [] });
    const deux = sp(C.relanceGroupee([item(f), item(g)], client, co, 3).body);
    expect(deux).toContain('Malgré nos précédentes relances, ces factures ne sont pas soldées :');
    expect(deux).toContain('- FAC-2029-018 du 06/04/2029, échue le 20/04/2029 : il reste 5 253,493 DT sur 10 253,493 DT (12 jours de retard)');
    expect(deux).toContain('- FAC-2029-019 du 06/04/2029, échue le 20/04/2029 : 10 253,493 DT (12 jours de retard)');
    expect(sp(C.relanceGroupee([item(g)], client, co, 2).body)).toContain('cette facture n\'a pas encore été réglée :');
  });
});
