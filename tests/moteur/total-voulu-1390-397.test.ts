// Le « Total voulu » (1.390.397, M58 ; docs/facture-details.md) : « fais-moi 600 tout rond ». Un pour cent n'y mène qu'à
// tâtons, et passé 1 000 DT il saute des millimes : la remise se garde en montant, avec la base qui l'a donnée. L'écran et le
// serveur font le même calcul, au millime ; et quand aucun hors taxe ne redonne le total, l'écran rend celui qu'il tient, jamais
// celui qu'on a demandé.

import { describe, expect, it } from 'vitest';
import { calculerPiece } from '../../moteur/piece.ts';
import { convertir, ecranDeLaPlateforme, hasard, type DocV10, type Societe } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const societe = { name: 'Garage Mongi', currency: 'DT', stampFee: 1, taxRegime: 'reel' };
const piece = (lines: Obj[], plus: Obj = {}): Obj => ({ id: 'f1', type: 'facture', currency: 'DT', applyStamp: true, calcul: 2, discountRate: 0, withholdingRate: 0, date: '2026-12-01', lines, payments: [], ...plus });
const ligne = (unitPrice: number, vatRate = 19, plus: Obj = {}): Obj => ({ label: 'Pose', qty: 1, unitPrice, vatRate, ...plus });
const total = (d: Obj) => C.computeTotals?.(d, societe) as Obj;

// La même pièce au moteur du serveur.
function auServeur(d: Obj) {
  const p = convertir(d as unknown as DocV10, societe as unknown as Societe);
  if (typeof p === 'string') throw new Error(p);
  const f = 10 ** p.devise.decimales, en = (x: number) => BigInt(Math.round(x * f));
  const t = calculerPiece({ ...p, calcul: 2, ...(d.discountAmount ? { remiseMontant: { montant: en(d.discountAmount), sur: en(d.discountOn) } } : {}) });
  return [t.remise, t.netHT, t.totalTVA, t.totalTTC, t.netAPayer].map((x) => Number(x) / f);
}
const aLEcran = (d: Obj) => { const t = total(d); return [t.discount, t.netHT, t.totalVAT, t.totalTTC, t.netToPay]; };

describe('1.390.397 : le total voulu', () => {
  it('« 600 tout rond » : la remise au millime, et le total juste, à l\'écran comme au serveur', () => {
    const d = piece([ligne(530)]);
    expect(total(d).totalTTC).toBe(631.7);
    const r = C.totalVoulu?.(d, 600, societe) as Obj, f = { ...d, ...r.remise };
    expect(r).toEqual({ voulu: 600, total: 600, juste: true, remise: { discountRate: 0, discountAmount: 26.639, discountOn: 530 } });
    expect(total(f)).toMatchObject({ discount: 26.639, netHT: 503.361, totalTTC: 600, discountEnMontant: true, discountRate: 5.0262 });
    expect(auServeur(f)).toEqual(aLEcran(f));
    // Le pour cent que la personne tapait à tâtons ; et passé 1 000 DT, même ses quatre décimales manquent le total.
    expect(total({ ...d, discountRate: 5.03 }).totalTTC).toBe(599.976);
    const grande = piece([ligne(53000)]), g = C.totalVoulu?.(grande, 60000, societe) as Obj;
    expect([g.juste, total({ ...grande, ...g.remise }).totalTTC]).toEqual([true, 60000]);
    expect(total({ ...grande, discountRate: C.tauxDeRemise?.(g.remise) }).totalTTC).not.toBe(60000);
    // Le timbre est dans le total : sans lui, la remise est plus petite d'autant.
    expect((C.totalVoulu?.({ ...d, applyStamp: false }, 600, societe) as Obj).remise.discountAmount).toBe(25.798);
  });

  it('un total que la TVA saute rend le plus proche, à un millime, et le dit', () => {
    // 65,002 et 65,003 hors taxe font 77,352 et 77,354 : à 19 %, aucun hors taxe au millime ne fait 77,353.
    const d = piece([ligne(100)], { applyStamp: false });
    const sauts: number[] = [];
    for (let m = 60000; m < 60100; m++) {
      const r = C.totalVoulu?.(d, m / 1000, societe) as Obj, fait = total({ ...d, ...r.remise }).totalTTC;
      expect(r.total, String(m)).toBe(fait);
      expect(Math.abs(Math.round(fait * 1000) - m), String(m)).toBeLessThanOrEqual(1);
      expect(r.juste, String(m)).toBe(Math.round(fait * 1000) === m);
      if (!r.juste) sauts.push(m - Math.round(fait * 1000));
    }
    // Un total sur six à peu près (19 / 119) ; à égalité, le plus bas des deux : le client ne paie jamais plus que promis.
    expect(sauts.length).toBeGreaterThan(12);
    expect(sauts.every((x) => x === 1)).toBe(true);
  });

  it('trop haut, trop bas, rien à remiser : aucune remise inventée', () => {
    const d = piece([ligne(530)]);
    expect(C.totalVoulu?.(d, 700, societe)).toEqual({ trop: true, plein: 631.7 });
    // Le timbre reste dû : sous lui, aucune remise n'y mène.
    expect(C.totalVoulu?.(d, 0.5, societe)).toEqual({ trop: false, plancher: 1 });
    expect(C.totalVoulu?.(d, 631.7, societe)).toMatchObject({ juste: true, remise: { discountRate: 0, discountAmount: 0, discountOn: 0 } });
    for (const v of [0, -5, NaN, '']) expect(C.totalVoulu?.(d, v, societe), String(v)).toBeNull();
    expect(C.totalVoulu?.(piece([ligne(530, 19, { noDiscount: true })]), 500, societe)).toBeNull();
    // La remise d'avant est remplacée, pas ajoutée.
    expect((C.totalVoulu?.({ ...d, discountRate: 10 }, 600, societe) as Obj).remise.discountAmount).toBe(26.639);
  });

  it('écran et serveur, le même millime : 3 000 pièces tirées au hasard, sur leur base et sur une part (un avoir)', () => {
    const h = hasard(20261223), faux: Obj[] = [];
    let lues = 0;
    for (let n = 0; n < 3000; n++) {
      const currency = h.parmi(['DT', 'DT', 'DT', 'EUR']), dec = currency === 'EUR' ? 2 : 3;
      const lines = Array.from({ length: h.entre(1, 5) }, () => ({ ...ligne(Number((h.decimal(h.parmi([30, 900, 12000]), dec) + 1).toFixed(dec)), h.parmi([19, 19, 19, 13, 7, 0])), qty: h.parmi([1, 1, 2, 3, 0.5]), ...(h.suivant() < 0.06 ? { noDiscount: true } : {}) }));
      const d = piece(lines, { currency, exchangeRate: 3.4, applyStamp: h.parmi([true, false]), withholdingRate: h.parmi([0, 0, 1.5]) });
      const plein = total(d).totalTTC, r = C.totalVoulu?.(d, Math.floor(plein * h.parmi([0.8, 0.95, 0.99])), societe) as Obj;
      if (!r?.remise?.discountAmount) continue;
      lues++;
      const f = { ...d, ...r.remise }, partie = { ...f, type: 'avoir', applyStamp: false, lines: lines.slice(0, Math.max(1, lines.length - 1)) };
      for (const x of [f, partie]) if (JSON.stringify(auServeur(x)) !== JSON.stringify(aLEcran(x))) faux.push({ n, type: x.type, serveur: auServeur(x), ecran: aLEcran(x) });
      if (total(f).totalTTC !== r.total) faux.push({ n, annonce: r.total, fait: total(f).totalTTC });
    }
    expect(lues).toBeGreaterThan(2500);
    expect(faux.slice(0, 5)).toEqual([]);
  });

  it('ce qu\'on tire de la pièce garde la remise : son solde au millime, un avoir partiel à sa part, un pour cent là où il en faut un', () => {
    const d = { ...piece([ligne(300), ligne(230)]), discountAmount: 26.639, discountOn: 530 };
    expect(C.remiseDe?.(d)).toEqual({ discountRate: 0, discountAmount: 26.639, discountOn: 530 });
    expect(C.remiseDe?.(piece([], { discountRate: 5 }))).toEqual({ discountRate: 5 });
    // La moitié d'une vente remisée porte sa part de la remise : 26,639 × 300 / 530.
    expect(total({ ...d, type: 'avoir', applyStamp: false, lines: [ligne(300)] })).toMatchObject({ discount: 15.079, netHT: 284.921 });
    expect(C.tauxDeRemise?.(d)).toBe(5.0262);
    expect(C.tauxDeRemise?.(piece([], { discountRate: 12.5 }))).toBe(12.5);
    // Une remise en montant sans sa base ne vaut rien : la règle qui ne fait rien.
    expect(total({ ...piece([ligne(530)]), discountAmount: 26.639 }).discount).toBe(0);
  });

  it('la pièce imprimée dit la remise en montant, sans pour cent inventé', () => {
    const d = { ...piece([ligne(530)]), number: 'FAC-2026-001', discountAmount: 26.639, discountOn: 530 };
    const lu = (x: Obj) => String(C.documentHtml?.(x, { name: 'Lotfi' }, societe)).replace(/<[^>]*>/g, ' ').replace(/[\s  ]+/g, ' ');
    expect(lu(d)).toMatch(/Remise − 26,639/);
    expect(lu({ ...piece([ligne(530)]), number: 'FAC-2026-002', discountRate: 5 })).toMatch(/Remise 5 % − 26,500/);
  });
});
