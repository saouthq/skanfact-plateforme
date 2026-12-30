// (1.390.446, l'essai d'un importateur, 26/12/2026) Une facture de l'étranger lue par l'IA : cent vingt lignes en dollars se lisaient sans
// une erreur, puis demandaient cent vingt fois leur TVA. Ce que ces essais tiennent, sans aucun appel à l'IA (docs/achats.md) :
//   - en devise, sans matricule d'ici et sans un mot de TVA, une pièce est à 0 %, sans rien demander ; tout le reste se tranche encore ;
//   - la référence d'une ligne se lit à part de son nom ;
//   - le net à payer plus petit que le total d'une pièce qui tombe juste est un acompte versé, pas une erreur de lecture ;
//   - le yuan et les autres entrent dans leur monnaie (1.390.504) ; une que SkanFact ne tient pas se dit : elle entrait en dinars, avec 19 % proposés.

import { describe, expect, it } from 'vitest';
import { CONSIGNE, propositionDeLIA, type ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { DEVISES_TENUES } from '../../serveur/devises.ts';
import { detailDeLecture } from '../../serveur/cabinet/detail-lecture.ts';
import { codeDeLEcran } from '../../serveur/v10/teif.ts';
import { rendreTout } from '../../textes/index.ts';

type Ecart = { quoi: string; lu: number; calcule: number; acompte?: number };
type Examen = {
  prep: { head: { supplierId: string; fees: number; currency?: string }; lines: { label: string; ref?: string; qty: number; unitPrice: number; vatRate: number }[] }; doutes: { cle: string; ouvert: boolean }[];
  calcul: { juste: boolean | null; ecarts: Ecart[]; etranger: boolean; deviseInconnue: string; lu: { devise: string }; lignes: { tauxSrc: string }[] };
};
const C = codeDeLEcran<{ examenLecture: (lue: unknown, choix: Record<string, string>, data: unknown, jour?: string) => Examen }>('lecture-piece.js');

type L = [string, string, string, string, (string | null)?, string?];
const ningbo = (lignes: L[], o: Partial<ReponseIA> = {}): ReponseIA => ({
  estUneFacture: true, vu: 'une facture', nature: 'facture', fournisseur: 'Ningbo Sunrise Trading', matricules: [], numero: 'NB-26118', date: '2026-12-10', echeance: null, objet: null, refFacture: null, devise: 'USD', prixLignes: '',
  lignes: lignes.map(([designation, quantite, prixUnitaire, montant, reference, tauxTva]) => ({ reference, designation, quantite, prixUnitaire, montant, tauxTva: tauxTva || null, remise: null })),
  totalHT: null, totalTVA: null, tvas: [], remiseTotale: null, timbre: null, fodec: null, retenue: null, totalTTC: '1590.00', netAPayer: '1590.00', ou: [], doutes: [], ...o,
});
const DEUX: L[] = [['Poulie de 80', '100', '12.50', '1250.00', 'PL-1001'], ['Courroie', '40', '8.50', '340.00', 'BT-22']];
const texte = (x: unknown) => String(typeof x === 'string' ? x : rendreTout(x, 'fr')).replace(/[\u00a0\u202f]/g, ' ');
const lue = (r: ReponseIA) => { const p = propositionDeLIA(r); return rendreTout({ ...p.lecture, doutes: p.doutes, remarques: p.remarques, moteur: 'ia' }, 'fr') as Record<string, unknown>; };
const relire = (l: Record<string, unknown>, choix: Record<string, string> = {}) => C.examenLecture(l, choix, { suppliers: [], company: { currency: 'DT' } }, '2026-12-23');
const examen = (r: ReponseIA, choix: Record<string, string> = {}) => relire(lue(r), choix);

describe('une facture de l\'étranger', () => {
  it('en devise et sans un mot de TVA, ses lignes sont à 0 %, sans rien à trancher', () => {
    const r = ningbo(DEUX), e = examen(r), p = propositionDeLIA(r);
    expect([e.calcul.etranger, e.calcul.juste, e.doutes]).toEqual([true, true, []]);
    expect(e.calcul.lignes.map(l => l.tauxSrc)).toEqual(['etranger', 'etranger']);
    expect(e.prep.lines.map(l => [l.unitPrice, l.vatRate])).toEqual([[12.5, 0], [8.5, 0]]);
    expect(p.lecture.lines.map(l => l.tauxLu)).toEqual([undefined, undefined]);
    expect(p.remarques.map(texte).join(' | ')).toMatch(/^Recompté depuis les montants lus, le total fait 1 590,00 USD : c'est celui de la pièce\. \| La pièce vient de l'étranger et n'écrit aucune TVA/i);
    // Au Cabinet non plus : la fiche ne demande pas un taux que la pièce n'a pas.
    expect(detailDeLecture(p)).toMatchObject({ taux: 'nulle', tva: [], juste: true });
  });

  it('un matricule d\'ici, un timbre, un taux ou une TVA écrits, des dinars : le taux se tranche ou se lit comme avant', () => {
    const cas: [string, Partial<ReponseIA>, L[]?][] = [
      ['un matricule tunisien', { matricules: [{ valeur: '1390022 T/A/M/000', de: 'emetteur' }] }],
      ['un timbre', { timbre: '1.00', totalTTC: '1591.00', netAPayer: '1591.00' }],
      ['la TVA au pied', { totalHT: '1590.00', totalTVA: '302.10', totalTTC: '1892.10', netAPayer: '1892.10' }],
      ['des dinars', { devise: 'TND' }],
      ['aucune devise', { devise: null }],
    ];
    for (const [nom, o, l] of cas) expect([nom, examen(ningbo(l ?? DEUX, o)).calcul.etranger]).toEqual([nom, false]);
    const taxee = examen(ningbo([['Poulie de 80', '100', '12.50', '1250.00', null, '20'], ['Courroie', '40', '8.50', '340.00']], { totalTTC: null, netAPayer: null }));
    expect(taxee.calcul.etranger).toBe(false);
    // Le matricule du CLIENT (nous) n'en fait pas une pièce d'ici ; celui que la personne a corrigé compte.
    expect(examen(ningbo(DEUX, { matricules: [{ valeur: '7654321B/A/M/000', de: 'client' }] })).calcul.etranger).toBe(true);
    const l = lue(ningbo(DEUX));
    expect(C.examenLecture({ ...l, matricule: '1390022T/A/M/000' }, {}, { suppliers: [], company: { currency: 'DT' } }, '2026-12-23').calcul.etranger).toBe(false);
  });

  it('la référence se lit à part, et la désignation la dit devant, une seule fois', () => {
    const p = propositionDeLIA(ningbo([['Poulie de 80', '100', '12.50', '1250.00', 'PL-1001'], ['Courroie bt-22', '40', '8.50', '340.00', 'BT-22'], ['Vis', '1', '0', '0', '3'], ['', '1', '0', '0', 'ZX 9'], ['Clou', '1', '0', '0', null]]));
    expect(p.lecture.lines.map(l => [l.label, l.ref])).toEqual([['PL-1001 Poulie de 80', 'PL-1001'], ['Courroie bt-22', 'BT-22'], ['Vis', undefined], ['ZX 9', 'ZX 9'], ['Clou', undefined]]);
    expect(p.lecture.brut.lignes.map(l => l.ref)).toEqual(['PL-1001', 'BT-22', undefined, 'ZX 9', undefined]);
    expect(CONSIGNE).toContain('"reference"');
  });
});

describe('ce que la pièce demande de payer', () => {
  it('moins que son total, quand tout tombe : un acompte déjà versé, avec son montant', () => {
    const r = ningbo(DEUX, { netAPayer: '1113.00' }), p = propositionDeLIA(r);
    expect(p.calcul).toMatchObject({ juste: false, ecarts: [{ quoi: 'net', lu: 1113, calcule: 1590, acompte: 477 }] });
    expect(texte(p.remarques[0])).toMatch(/le total fait 1 590,00 USD : c'est celui de la pièce, et elle demande 1 113,00 USD\. Les 477,00 USD de moins sont sans doute un acompte déjà versé : enregistre/);
    // Ici, une retenue à la source que la pièce n'écrit pas fait le même écart : la phrase nomme les deux.
    expect(texte(propositionDeLIA(ningbo(DEUX, { devise: 'TND', netAPayer: '1431.00' })).remarques[0])).toMatch(/Les 159,000 DT de moins sont sans doute un acompte déjà versé, ou une retenue à la source : enregistre/);
  });

  it('un petit écart, un total qui ne tombe pas ou un net plus grand restent des écarts', () => {
    const ecarts = (o: Partial<ReponseIA>) => propositionDeLIA(ningbo(DEUX, o)).calcul.ecarts;
    expect(ecarts({ netAPayer: '1580.00' })).toEqual([{ quoi: 'net', lu: 1580, calcule: 1590 }]);
    expect(ecarts({ netAPayer: '2590.00' }).some(x => x.acompte)).toBe(false);
    expect(ecarts({ totalTTC: '1690.00', netAPayer: '1113.00' }).some(x => x.acompte)).toBe(false);
  });
});

describe('la monnaie de la pièce', () => {
  // (1.390.504) Le yuan, la livre turque et les autres sont tenus : la pièce y entre, elle ne demande que son cours.
  it('le yuan, la livre et le franc entrent dans leur monnaie, jamais en « DT »', () => {
    const p = propositionDeLIA(ningbo(DEUX, { devise: 'CNY' })), phrases = p.remarques.map(texte).join(' | ');
    expect([p.lecture.currency, p.lecture.brut.deviseInconnue]).toEqual(['CNY', undefined]);
    expect(phrases).toContain('1 590,00 CNY');
    expect(phrases).toMatch(/la pièce est en CNY : saisis le taux de change sur l'achat/i);
    expect(phrases).not.toMatch(/\bDT\b|ne tient pas/);
    expect(examen(ningbo(DEUX, { devise: 'CNY' })).calcul).toMatchObject({ deviseInconnue: '', etranger: true });
    for (const d of ['GBP', 'CHF', 'MAD', 'DZD', 'TRY', 'AED'] as const) expect(propositionDeLIA(ningbo(DEUX, { devise: d })).lecture).toMatchObject({ currency: d });
    // Au millième pour un dinar libyen, sans centimes pour un yen ; un prix au millième se garde, quelle que soit sa monnaie.
    const dit = (devise: ReponseIA['devise']) => propositionDeLIA(ningbo(DEUX, { devise })).remarques.map(texte)[0];
    expect([dit('LYD'), dit('JPY')]).toEqual([expect.stringContaining('1 590,000 LYD'), expect.stringContaining('1 590 JPY')]);
  });

  it('la consigne de lecture nomme chaque monnaie qu\'on tient, et « autre » pour les autres', () => {
    const dite = CONSIGNE.split('\n').find((l) => l.startsWith('- "devise"')) ?? '';
    expect(DEVISES_TENUES.filter((d) => !new RegExp(`\\b${d}\\b`).test(dite))).toEqual([]);
    expect(dite).toMatch(/"autre" si la pièce en nomme une autre ; vide \(""\) si elle n'en nomme aucune/);
  });

  it('une pièce lue quand le yuan n\'était pas tenu entre en yuans, elle aussi', () => {
    const l = lue(ningbo(DEUX, { devise: 'CNY' })), avant = { ...l, currency: null, brut: { ...(l.brut as object), devise: null, deviseInconnue: 'CNY' } };
    const X = relire(avant);
    expect([X.prep.head.currency, X.calcul.deviseInconnue, X.calcul.lu.devise]).toEqual(['CNY', '', 'CNY']);
    // « Autre » reste sans nom : ses prix ne passent pas pour des dinars en silence.
    const Y = relire({ ...avant, brut: { ...avant.brut, deviseInconnue: 'autre' } });
    expect([Y.prep.head.currency, Y.calcul.deviseInconnue]).toEqual(['', 'autre']);
  });

  it('une monnaie que rien ne nomme (« autre ») ne reçoit pas de nom, ni celui du dinar', () => {
    const phrases = propositionDeLIA(ningbo(DEUX, { devise: 'autre' })).remarques.map(texte).join(' | ');
    expect(phrases).toMatch(/le total fait 1 590,00 : c'est celui de la pièce/);
    expect(phrases).toMatch(/dans une monnaie que SkanFact ne tient pas : demande-la en dollars/);
    expect(phrases).not.toMatch(/\bDT\b|autre,/);
  });
});
