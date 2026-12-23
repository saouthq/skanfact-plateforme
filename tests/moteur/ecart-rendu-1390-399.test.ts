// L'écart d'arrondi après l'encaissement (1.390.399 ; docs/facture-details.md). Lotfi a donné 86 pour une facture de 86,001, le
// millime est soldé. Il rapporte tout : on lui rend 86, pas 86,001, et le compte retombe à zéro. Et un seul paiement pour plusieurs
// factures solde l'arrondi de CHACUNE, jamais le tout sur la dernière cochée. Enfin, la clause de contrat qu'une personne a tapée.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const societe = { name: 'Garage Mongi', currency: 'DT', stampFee: 1, taxRegime: 'reel' };
const facture = (plus: Obj = {}): Obj => ({ id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', clientId: 'c1', currency: 'DT', applyStamp: true, stampFee: 1, calcul: 2, discountRate: 0, withholdingRate: 0,
  date: '2026-12-01', dueDate: '2026-12-15', lines: [{ label: 'Vidange', qty: 1, unitPrice: 71.429, vatRate: 19 }], payments: [], ...plus });
const especes = (amount: number, id = 'p1', date = '2026-12-05'): Obj => ({ id, date, amount, method: 'especes', accountId: 'caisse' });
const payee = (recu: number, ecart: number, plus: Obj = {}): Obj => { const p = especes(recu); return facture({ payments: [p, C.reglementEcart?.(p, ecart, p.date)], ...plus }); };
const avoir = (plus: Obj = {}): Obj => ({ ...facture(), id: 'a1', type: 'avoir', number: 'AV-2026-001', creditOf: 'f1', creditOfNumber: 'FAC-2026-001', date: '2026-12-10', ...plus });
const dossier = (...documents: Obj[]): Obj => ({ clients: [{ id: 'c1', name: 'Lotfi' }], documents, purchases: [], accounts: [{ id: 'caisse', kind: 'caisse', name: 'Caisse', opening: 0 }], movements: [] });
const solde = (f: Obj, ...autres: Obj[]) => C.invoiceBalance?.(f, dossier(f, ...autres), societe) as Obj;
const compte411 = (d: Obj) => C.round3?.((C.journalEntries?.(d, societe, { from: '2026-01-01', to: '2026-12-31' }) as Obj[]).filter((l) => String(l.account).startsWith('411')).reduce((s, l) => s + l.debit - l.credit, 0));

describe('1.390.399 : l\'arrondi soldé, puis l\'argent rendu', () => {
  it('on ne rend que ce que le client a donné : 86,000 partout, puis la facture et son compte à zéro', () => {
    const f = payee(86, 0.001), a = avoir(), d = dossier(f, a);
    expect(C.apresAvoir?.(f, 86.001, dossier(f), societe)).toMatchObject({ aRendre: 86, depasse: 0 });
    expect(solde(f, a)).toMatchObject({ remaining: -86, ecartDefait: 0.001 });
    expect(C.clientSummary?.(d, societe, 'c1')).toMatchObject({ aRendre: 86, net: -86 });
    expect(C.releveClient?.(d, 'c1', societe).lignes.map((l: Obj) => l.reste)).toEqual([-86]);
    // Une partie rendue, puis tout : ce qui reste à rendre suit l'argent.
    expect(solde({ ...f, payments: [...f.payments, especes(-40, 'r1', '2026-12-11')] }, a).remaining).toBe(-46);
    const rendu = especes(-86, 'r1', '2026-12-11'), vide = { ...f, payments: [...f.payments, rendu] };
    expect(solde(vide, a)).toMatchObject({ remaining: 0, ecartDefait: 0.001 });
    // Le remboursement porte l'écart inverse : plus rien n'est à défaire, et le client est soldé dans le livre.
    expect(C.ecartASolder?.(vide, -0.001, societe)).toBe(-0.001);
    const inverse = C.reglementEcart?.(rendu, -0.001, rendu.date) as Obj, fini = { ...vide, payments: [...vide.payments, inverse] };
    expect(solde(fini, a)).toMatchObject({ remaining: 0, ecartDefait: 0 });
    expect([compte411(dossier(vide, a)), compte411(dossier(fini, a))]).toEqual([-0.001, 0]);
    expect([C.ecartDefaisant?.(fini, inverse), C.ecartDefaisant?.(fini, f.payments[1])]).toEqual([true, false]);
    expect(C.documentHistory?.(fini, dossier(fini, a), societe).filter((e: Obj) => /^Écart/.test(e.label)).map((e: Obj) => e.label.replace(/\s/g, ' '))).toEqual(['Écart d\'arrondi de 0,001 DT soldé', 'Écart d\'arrondi de 0,001 DT défait']);
  });

  it('un avoir sans le timbre laisse 85,000 à rendre ; un avoir partiel, son montant ; un millime gardé se rend avec le reste', () => {
    const f = payee(86, 0.001);
    expect(solde(f, avoir({ applyStamp: false })).remaining).toBe(-85);
    // Dix dinars repris : dix dinars rendus, l'arrondi soldé reste soldé.
    const dix = avoir({ applyStamp: false, lines: [{ label: 'Repris', qty: 1, unitPrice: 10, vatRate: 0 }] });
    expect(solde(f, dix)).toMatchObject({ remaining: -10, ecartDefait: 0 });
    // 86 donnés pour 85,999 : le millime gardé lui revient quand il rapporte tout.
    const garde = payee(86, -0.001, { lines: [{ label: 'Vidange', qty: 1, unitPrice: 84.999, vatRate: 0 }] });
    expect(solde(garde).remaining).toBe(0);
    expect(solde(garde, avoir({ lines: garde.lines })).remaining).toBe(-86);
    expect(solde(payee(86.002, -0.001), avoir()).remaining).toBe(-86.002);
    expect(solde(payee(86.002, -0.001), avoir({ lines: dix.lines, applyStamp: false }))).toMatchObject({ remaining: -10, ecartDefait: 0 });
    // Sans avoir, rien ne change : payée ; et sans écart, un trop-perçu reste ce qu'il est.
    expect(solde(f)).toMatchObject({ remaining: 0, ecartDefait: 0 });
    expect(solde(facture({ payments: [especes(86.004)] })).remaining).toBe(-0.003);
  });

  it('un paiement pour plusieurs factures : à chacune son arrondi, sur un vrai paiement, ou rien', () => {
    const vieille = facture({ dueDate: '2026-11-01' }), presque = facture({ id: 'f2', number: 'FAC-2026-002', payments: [especes(86, 'q1')] }), pleine = facture({ id: 'f3', number: 'FAC-2026-003' });
    const repartir = (l: Obj[], montant: number, solder = true) => { const r = C.repartirEnsemble?.(l, montant, dossier(...l), societe, solder) as Obj; return [r.ecart, ...r.parts.map((x: Obj) => [x.d.id, x.montant, x.ecart, x.porteur && x.porteur.id])]; };
    // La seconde ne devait qu'un vieux millime et ne reçoit rien : le sien s'accroche à son paiement d'avant.
    expect(repartir([vieille, presque], 86)).toEqual([0.002, ['f1', 86, 0.001, null], ['f2', 0, 0.001, 'q1']]);
    expect(repartir([vieille, presque], 86, false)).toEqual([0.002, ['f1', 86, 0, null], ['f2', 0, 0, null]]);
    // Deux factures entières : la plus ancienne est payée au millime, l'arrondi des deux tombe sur la dernière.
    expect(repartir([vieille, pleine], 172)).toEqual([0.002, ['f1', 86.001, 0, null], ['f3', 85.999, 0.002, null]]);
    // Un millime de trop reste sur la dernière qui a reçu.
    expect(repartir([vieille, pleine], 172.003)).toEqual([-0.001, ['f1', 86.001, 0, null], ['f3', 86.002, -0.001, null]]);
    // L'une resterait due pour de bon, ou n'a aucun paiement où accrocher son arrondi : la case ne se propose pas.
    expect(repartir([vieille, pleine], 86)[0]).toBe(0);
    const deja = payee(85.995, 0.005, { id: 'f4', number: 'FAC-2026-004', lines: [{ label: 'Vidange', qty: 1, unitPrice: 85.001, vatRate: 0 }] });
    expect(solde(deja).remaining).toBe(0.001);
    expect(repartir([vieille, deja], 86)[0]).toBe(0);
  });
});

describe('1.390.399 : la clause que la personne a tapée', () => {
  it('reste la sienne, même quand elle redit mot pour mot une variante de SkanFact ; sans la marque, le texte proposé suit', () => {
    const contrat = (plus: Obj = {}): Obj => ({ id: 'k1', type: 'contrat', status: 'brouillon', lang: 'fr', lines: [{ label: 'Maintenance', qty: 12, unit: 'mois', unitPrice: 300, vatRate: 19 }], ...plus });
    const proposee = C.clausesProposees?.(contrat(), societe).paiement as string, annuelle = proposee.replace('mensuellement', 'annuellement');
    expect(proposee).toContain('mensuellement');
    const lue = (d: Obj) => C.clausesDuContrat?.(d, societe).paiement as string;
    expect(lue(contrat({ clauses: { paiement: annuelle }, clausesTapees: ['paiement'] }))).toBe(annuelle);
    expect(lue(contrat({ clauses: { paiement: annuelle }, clausesTapees: ['objet'] }))).toBe(proposee);
    expect(lue(contrat({ clauses: { paiement: annuelle } }))).toBe(proposee);
    // Vidée de sa main, elle reste vide.
    expect(lue(contrat({ clauses: { paiement: '' }, clausesTapees: ['paiement'] }))).toBe('');
  });
});
