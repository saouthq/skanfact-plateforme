// Un total convenu, le même partout (1.390.399 ; docs/facture-details.md, docs/facture-electronique.md) : la facture à l'écran,
// au serveur, dans le fichier El Fatoora (que le schéma de la TTN doit accepter), et l'avoir qui l'annule. Des pièces tirées au
// hasard, toujours les mêmes (la graine est fixe) : plusieurs taux, remise par ligne, ligne hors remise, FODEC, timbre, devise.

import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { calculerPiece, type Piece } from '../../moteur/piece.ts';
import { deviseDe, ecranDeLaPlateforme, entier, hasard } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const T = ecranDeLaPlateforme('teif.js') as Record<string, (...a: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const XSD = path.join(import.meta.dirname, '../donnees/teif/teif-1.8.8-withoutSig.xsd');
const societe = { name: 'Atelier Nour', currency: 'DT', stampFee: 1, taxRegime: 'reel', matricule: '7654321AAM000', address: 'Sfax' };
const client = { id: 'c1', name: 'Menuiserie Ben Salah', matricule: '1234567BAM000', address: 'Sousse' };
const piece = (lines: Obj[], plus: Obj = {}): Obj => ({ id: 'f1', type: 'facture', number: 'FAC-2026-001', status: 'envoyée', currency: 'DT', applyStamp: true, stampFee: 1, calcul: 2, fodecRate: 1, discountRate: 0, withholdingRate: 0, date: '2026-12-01', lines, payments: [], ...plus });
const ligne = (unitPrice: number, vatRate = 19, plus: Obj = {}): Obj => ({ label: 'Pose', qty: 1, unitPrice, vatRate, ...plus });

// La pièce telle que le serveur la lit (tout en entiers), ses remises de ligne et sa FODEC comprises.
function auServeur(d: Obj) {
  const devise = deviseDe(d.currency, societe), dec = devise.decimales;
  const lu = (x: unknown, n: number) => { const v = entier(x as number | undefined, n); if (v === null) throw new Error(`non représentable : ${String(x)}`); return v; };
  const p: Piece = {
    type: d.type, devise, cours: d.currency === 'DT' ? undefined : lu(d.exchangeRate, 6), calcul: 2,
    lignes: (d.lines as Obj[]).map((l) => ({ quantite: lu(l.qty, 3), prixUnitaire: lu(l.unitPrice, 6), tauxTva: lu(l.vatRate, 4), tauxRemise: lu(l.discount, 4), ...(l.noDiscount ? { sansRemise: true } : {}), ...(l.fodec ? { fodec: true } : {}) })),
    tauxRemise: lu(d.discountRate, 4), tauxRetenue: lu(d.withholdingRate, 4), timbre: lu(d.stampFee, 3), tauxFodec: lu(d.fodecRate, 4), appliquerTimbre: d.applyStamp,
    ...(d.discountAmount ? { remiseMontant: { montant: lu(d.discountAmount, dec), sur: lu(d.discountOn, dec) } } : {}),
  };
  const t = calculerPiece(p), n = (x: bigint) => Number(x) / 10 ** dec;
  return { remise: n(t.remise), ht: n(t.netHT), fodec: n(t.fodec), tva: n(t.totalTVA), ttc: n(t.totalTTC) };
}
const aLEcran = (d: Obj) => { const t = C.computeTotals?.(d, societe) as Obj; return { remise: t.discount, ht: t.netHT, fodec: t.fodec, tva: t.totalVAT, ttc: t.totalTTC }; };
// L'avoir qui annule toute la facture (l'écran le tire d'elle : ses lignes, sa remise, sa règle de calcul), timbre compris.
const avoirTotal = (f: Obj): Obj => ({ ...piece(f.lines, { id: 'a1', type: 'avoir', number: 'AV-2026-001', creditOf: f.id, creditOfNumber: f.number, currency: f.currency, exchangeRate: f.exchangeRate, applyStamp: f.applyStamp }), ...C.remiseDe?.(f) });

// Le fichier El Fatoora, relu : ses montants, et ce que ses lignes additionnent.
const montant = (bloc: string, code: string) => Number(new RegExp(`amountTypeCode="${code}">\\s*<Amount[^>]*>(-?[0-9.]+)<`).exec(bloc)?.[1] ?? NaN);
const blocs = (xml: string, nom: string) => xml.match(new RegExp(`<${nom}>[\\s\\S]*?</${nom}>`, 'g')) ?? [];
function auFichier(d: Obj, facture: Obj | null = null) {
  const f = T.teifXml?.(d, client, societe, { facture }) as Obj;
  if (!f.ok) throw new Error(JSON.stringify(f.bloquants));
  return f.xml as string;
}
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'teif-partout-'));
afterAll(() => fs.rmSync(dossier, { recursive: true, force: true }));
// Le schéma officiel, relu par xmllint, tous les fichiers d'un coup : les noms de ceux qu'il refuse, et pourquoi.
function refusDuSchema(fichiers: Map<string, string>): string[] {
  const noms = [...fichiers].map(([nom, xml]) => { const f = path.join(dossier, `${nom}.xml`); fs.writeFileSync(f, xml); return f; });
  const r = cp.spawnSync('xmllint', ['--noout', '--schema', XSD, ...noms], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error('xmllint est introuvable : le schéma TEIF ne serait pas relu');
  const dits = r.stderr.split('\n').filter(Boolean);
  // Chaque fichier est jugé, sinon « aucun refus » ne dirait rien.
  expect(dits.filter((l) => / (validates|fails to validate)$/.test(l)).length).toBe(fichiers.size);
  return dits.filter((l) => !l.endsWith(' validates')).map((l) => l.replace(`${dossier}/`, ''));
}

describe('1.390.399 : un total convenu, le même partout', () => {
  it('écran, serveur, avoir et fichier El Fatoora : 400 factures tirées au hasard', () => {
    const h = hasard(20261224), faux: Obj[] = [], fichiers = new Map<string, string>();
    const vus = { devise: 0, fodec: 0, ligneRemisee: 0, dixOuPlus: 0, plusieursTaux: 0 };
    for (let n = 0; n < 400; n++) {
      const currency = h.parmi(['DT', 'DT', 'DT', 'EUR']), dec = currency === 'EUR' ? 2 : 3;
      const lines = Array.from({ length: h.entre(1, 6) }, () => ligne(Number((h.decimal(h.parmi([30, 900, 12000]), dec) + 1).toFixed(dec)), h.parmi([19, 19, 13, 7, 0]), {
        qty: h.parmi([1, 1, 2, 3, 0.5, 12]), ...(h.suivant() < 0.3 ? { discount: h.parmi([5, 7.5, 10, 12.5, 33.333]) } : {}), ...(h.suivant() < 0.2 ? { fodec: true } : {}), ...(h.suivant() < 0.06 ? { noDiscount: true } : {}),
      }));
      const d = piece(lines, { currency, exchangeRate: currency === 'DT' ? '' : 3.4, applyStamp: h.parmi([true, true, false]) });
      const plein = aLEcran(d).ttc, r = C.totalVoulu?.(d, Math.floor(plein * h.parmi([0.6, 0.8, 0.88, 0.95, 0.99])), societe) as Obj;
      if (!r?.remise?.discountAmount) continue;
      const f = { ...d, ...r.remise }, a = avoirTotal(f), dit = aLEcran(f);
      vus.devise += Number(currency === 'EUR'); vus.fodec += Number(dit.fodec > 0); vus.ligneRemisee += Number(lines.some((l) => l.discount));
      vus.dixOuPlus += Number(C.tauxDeRemise?.(f) >= 10); vus.plusieursTaux += Number(new Set(lines.map((l) => l.vatRate)).size > 1);
      if (dit.ttc !== r.total) faux.push({ n, annonce: r.total, fait: dit.ttc });
      for (const [quoi, x] of [['facture', f], ['avoir', a]] as const) {
        const serveur = auServeur(x), xml = auFichier(x, quoi === 'avoir' ? f : null), rd = (v: number) => Number(v.toFixed(dec));
        const fichier = { ttc: montant(xml, 'I-180'), tva: montant(xml, 'I-181'), ht: montant(xml, 'I-176'), lignes: rd(blocs(xml, 'Lin').reduce((s, b) => s + montant(b, 'I-171'), 0)) };
        fichiers.set(`${quoi}-${n}`, xml);
        // Le même total que la facture, au millime, d'où qu'on le lise ; et les lignes du fichier font son hors taxe.
        for (const [ou, v, attendu] of [['écran', aLEcran(x), dit], ['serveur', serveur, dit], ['fichier', fichier, { ttc: dit.ttc, tva: dit.tva, ht: dit.ht, lignes: dit.ht }]] as const) {
          if (JSON.stringify(v) !== JSON.stringify(attendu)) faux.push({ n, quoi, ou, v, attendu });
        }
        // Chaque taux du fichier : sa base est la somme de ses lignes (et de leur FODEC), sa TVA celle de l'écran.
        const t = C.computeTotals?.(x, societe) as Obj;
        const taxes = blocs(xml, 'InvoiceTaxDetails').filter((b) => b.includes('code="I-1602"')).map((b) => [Number(/<TaxRate>([^<]+)</.exec(b)?.[1]), montant(b, 'I-177'), montant(b, 'I-178')]);
        for (const [taux, base, tva] of taxes as [number, number, number][]) {
          const lues = rd(blocs(xml, 'Lin').filter((b) => new RegExp(`code="I-1602">[^<]*</TaxTypeName>\\s*<TaxDetails>\\s*<TaxRate>${taux}<`).test(b)).reduce((s, b) => s + montant(b, 'I-171'), 0) + (t.vatByRate[taux].fodec || 0));
          if (base !== lues || base !== t.vatByRate[taux].base || tva !== t.vatByRate[taux].vat) faux.push({ n, quoi, taux, base, lues, ecran: t.vatByRate[taux] });
        }
      }
    }
    // Chaque cas est vraiment tiré : sinon « tout tombe juste » ne parlerait que des factures simples.
    expect(Math.min(...Object.values(vus)), JSON.stringify(vus)).toBeGreaterThan(60);
    expect(refusDuSchema(fichiers).slice(0, 4)).toEqual([]);
    expect(faux.slice(0, 5)).toEqual([]);
  });

  it('le pour cent d\'une remise tient dans les cinq signes du schéma, d\'où qu\'il vienne', () => {
    const pourCents = (d: Obj) => [...auFichier(d).matchAll(/<Percentage>([^<]*)</g)].map((m) => m[1]);
    const cas: [string, Obj, string[]][] = [
      ['un total convenu', { ...piece([ligne(530)]), discountAmount: 60.27, discountOn: 530 }, ['11.37']],
      ['un pour cent tapé', piece([ligne(530)], { discountRate: 33.333 }), ['33.33']],
      ['sous dix, ses trois décimales', piece([ligne(530)], { discountRate: 7.125 }), ['7.125']],
      ['la remise de la ligne, puis celle de la facture', piece([ligne(1000, 19, { discount: 7.5 })], { discountRate: 3 }), ['10.28']],
      ['la remise d\'une petite ligne, relue sur ses montants', piece([ligne(1.234, 19, { discount: 15 })]), ['14.99']],
      ['tout offert, le timbre reste', piece([ligne(530)], { discountRate: 100 }), ['100']],
    ];
    for (const [quoi, d, attendu] of cas) expect(pourCents(d), quoi).toEqual(attendu);
    expect(refusDuSchema(new Map(cas.map(([, d], k) => [`cas-${k}`, auFichier(d)])))).toEqual([]);
  });

  it('une ligne qui porte la FODEC : une seule taxe sur la ligne (sa TVA), la FODEC dite en texte et comptée au pied', () => {
    const xml = auFichier(piece([ligne(250, 19, { qty: 4, fodec: true }), ligne(100)]));
    const lignes = blocs(xml, 'Lin').map((b) => [(b.match(/<LinTax>/g) ?? []).length, /<LinFtx>[\s\S]*FODEC 1 %/.test(b)]);
    expect(lignes).toEqual([[1, true], [1, false]]);
    const fodec = blocs(xml, 'InvoiceTaxDetails').filter((b) => b.includes('code="I-1603"'));
    expect(fodec.map((b) => [montant(b, 'I-177'), montant(b, 'I-178')])).toEqual([[1000, 10]]);
    expect(refusDuSchema(new Map([['fodec', xml]]))).toEqual([]);
    // Relu chez celui qui la reçoit : la facture tombe juste, la FODEC à part.
    const lu = (T.lireTeif?.(xml, client) as Obj).lecture;
    expect([lu.totalTTC, lu.autresTaxes]).toEqual([1321.9, [{ nom: 'FODEC', montant: 10 }]]);
  });
});
