// (1.390.504) Les monnaies, sans écran ni serveur : ce que dit la table unique (`MONNAIES`, core-1.js) et ce qui la lit.
//   - un fichier qui nomme sa monnaie n'est pas lu dans une autre : « dinars algériens » ne sont pas les nôtres, « CA$ » n'est pas le dollar américain ;
//   - un montant en lettres dit de quels dinars, de quels dollars il s'agit ;
//   - chaque monnaie a ses décimales : trois pour le dinar libyen, aucune pour le yen, et rien ne s'arrondit au centime par habitude ;
//   - la Banque centrale cote dix dirhams marocains, mille yens : le cours recopié pour un compterait dix ou mille fois trop.

import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { teifDe } from '../teif-recu.ts';
import { ecranDeLaPlateforme } from './v10.ts';

type Json = Record<string, unknown>;
type Totaux = { totalHT: number; totalVAT: number; totalTTC: number };
const C = ecranDeLaPlateforme('core.js') as unknown as {
  CURRENCIES: string[]; DEFAULT_COMPANY: Json; devisesDans(v: unknown): string[]; decimalsFor(c?: string): number; arrondiDevise(c: string): (n: number) => number; money(n: number, c?: string): string;
  amountToWords(n: number, c: string, lang?: string): string; libelleDevise(c: string): string; nomsDeDevise(c: string): string; uneDevise(c: string): string; auPlusPres(c: string): string; noteDuCours(c: string): string;
  depositLinesMontant(q: Json, m: number, co: Json): Json[]; computeTotals(d: Json, co: Json): Totaux; planImport(type: string, texte: string, data: Json, co: Json, choix?: Json): { colonnes: string[]; monnaie: { code: string; autrePrix: boolean } | null; lignes: { objet?: Json }[] };
};
const LP = ecranDeLaPlateforme('lecture-piece.js') as unknown as { calculLecture(b: Json): { juste: boolean | null; base: string | null; ecarts: Json[]; lignes: { unitPrice: string }[]; lu: { devise: string } } };
const T = ecranDeLaPlateforme('teif.js') as unknown as { lireTeif(xml: string, company: Json | null): { remarques: string[] } };
const co = { ...C.DEFAULT_COMPANY, currency: 'DT' };
const net = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

describe('(1.390.504) une monnaie se reconnaît dans un fichier', () => {
  it('chaque monnaie se lit sous son code, son nom et son signe, et jamais sous ceux d\'une autre', () => {
    const CAS: [string, string[]][] = [
      ['Unit price USD', ['USD']], ['$12.50', ['USD']], ['US$ 12', ['USD']], ['CA$ 40', ['CAD']], ['C$40', ['CAD']], ['CAD $40', ['CAD']], ['1 200 dollars canadiens', ['CAD']], ['Prix USD et CAD', ['CAD', 'USD']],
      ['¥120', ['CNY']], ['RMB 40', ['CNY']], ['yuans', ['CNY']], ['JPY ¥1200', ['JPY']], ['1 200 yens', ['JPY']], ['£12', ['GBP']], ['12 livres sterling', ['GBP']], ['EGP £12', ['EGP']], ['E£ 40', ['EGP']], ['12 livres de farine', []],
      ['1 200 dinars algériens', ['DZD']], ['Prix en dinars (DZD)', ['DZD']], ['40 dinars libyens', ['LYD']], ['dinar koweïtien', ['KWD']], ['40 dinars', ['DT']], ['40 DT', ['DT']], ['tnd', ['DT']],
      ['50 dirhams (AED)', ['AED']], ['dirhams des Émirats', ['AED']], ['50 dirhams', ['MAD']], ['1.250,00 TL', ['TRY']], ['TRY 40', ['TRY']], ['livres turques', ['TRY']], ['SAR 12', ['SAR']], ['Riyal saoudien', ['SAR']],
      // Un code qui est aussi un mot ne vaut qu'en capitales, ou seul dans sa case.
      ['please try again', []], ['try', ['TRY']], ['prix cad', []], ['cad', ['CAD']], ['nok', ['NOK']], ['contrôle nok', []], ['S.A.R.L', []], ['XOF', []], ['', []],
    ];
    expect(CAS.filter(([texte, attendu]) => C.devisesDans(texte).join() !== attendu.join()).map(([texte]) => [texte, C.devisesDans(texte)])).toEqual([]);
  });

  it('dans un catalogue, un prix titré dans une autre monnaie n\'est jamais un prix en dinars', () => {
    const prix = (titre: string) => { const p = C.planImport('catalogue', [['Désignation', titre], ['Lanterne', '5,15'], ['Plateau', '12,50'], ['Miroir', '7,00']].map((r) => r.join('\t')).join('\n'), { catalog: [], company: co }, co); return [p.monnaie?.code ?? null, p.lignes.map((l) => l.objet?.unitPrice)]; };
    for (const d of ['CNY', 'GBP', 'MAD', 'LYD', 'TRY', 'SAR']) expect([d, prix(`Prix ${d}`)]).toEqual([d, [d, [0, 0, 0]]]);
    expect(prix('Prix DT')).toEqual([null, [5.15, 12.5, 7]]);
    // Deux prix : le sien en dinars entre, où que soit sa colonne ; celui de l'usine attend son cours, et devient un coût.
    const deux = (titres: string[], choix: Json = {}) => { const p = C.planImport('catalogue', [titres, ['Lanterne', '5,15', '15,45'], ['Plateau', '12,50', '37,50'], ['Miroir', '7,00', '21,00']].map((r) => r.join('\t')).join('\n'), { catalog: [], company: co }, co, choix); return [p.monnaie, p.lignes.map((l) => [l.objet?.unitPrice, l.objet?.unitCost])]; };
    expect(deux(['Désignation', 'Prix CNY', 'Prix HT'])).toEqual([expect.objectContaining({ code: 'CNY', titre: 'Prix CNY', autrePrix: true }), [[15.45, 0], [37.5, 0], [21, 0]]]);
    expect(deux(['Désignation', 'Prix HT', 'Prix CNY'])).toEqual([expect.objectContaining({ code: 'CNY', autrePrix: true }), [[5.15, 0], [12.5, 0], [7, 0]]]);
    expect(deux(['Désignation', 'Prix CNY', 'Prix HT'], { cours: 0.4634 })).toEqual([expect.objectContaining({ autrePrix: true }), [[15.45, 2.387], [37.5, 5.793], [21, 3.244]]]);
    expect(deux(['Désignation', 'Prix CNY', 'Poids'])[0]).toEqual(expect.objectContaining({ code: 'CNY', autrePrix: false }));
  });

  it('une facture électronique dans une monnaie qu\'on ne tient pas le dit, au lieu d\'entrer en dinars sans un mot', () => {
    const dit = (devise: string) => T.lireTeif(teifDe({ numero: 'FA-1', date: '2026-12-10', fournisseur: { mf: '1234567A/A/M/000', nom: 'Maison du Port' }, acheteur: { mf: '7654321B/A/M/000', nom: 'Studio' }, devise, lignes: [{ code: 'A', nom: 'Lampe', qte: 3, pu: 12.345, taux: 0 }] }).xml, null)
      .remarques.map(net).find((r) => / est en /.test(r));
    expect(dit('GBP')).toBe('La facture est en GBP : saisis le taux de change sur l\'achat avant de l\'enregistrer.');
    expect(dit('XOF')).toBe('Cette facture est en XOF, une monnaie que SkanFact ne tient pas : ses prix entreraient comme des dinars. Convertis-les avant de l\'enregistrer.');
    expect(dit('TND')).toBeUndefined();
  });
});

describe('(1.390.504) une monnaie s\'écrit', () => {
  it('en toutes lettres, elle dit de quels dinars il s\'agit ; le millime reste d\'ici, et le yen n\'a pas de centimes', () => {
    const dit = (n: number, d: string, lang?: string) => C.amountToWords(n, d, lang);
    expect(dit(1234.52, 'DZD')).toBe('Mille deux cent trente-quatre dinars algériens et cinquante-deux centimes');
    expect(dit(1234.525, 'DT')).toBe('Mille deux cent trente-quatre dinars et cinq cent vingt-cinq millimes');
    expect(dit(1234.525, 'LYD')).toBe('Mille deux cent trente-quatre dinars libyens et cinq cent vingt-cinq dirhams');
    expect([dit(1234.52, 'USD'), dit(1234.52, 'CAD')]).toEqual(['Mille deux cent trente-quatre dollars et cinquante-deux cents', 'Mille deux cent trente-quatre dollars canadiens et cinquante-deux cents']);
    expect([dit(1235, 'JPY'), dit(1, 'JPY')]).toEqual(['Mille deux cent trente-cinq yens', 'Un yen']);
    // « Deux millions de yuans », « deux millions d'euros ».
    expect([dit(2e6, 'CNY'), dit(2e6, 'EUR'), dit(2e6, 'MRU')]).toEqual(['Deux millions de yuans', 'Deux millions d\'euros', 'Deux millions d\'ouguiyas']);
    expect([dit(1.01, 'GBP', 'en'), dit(3.5, 'SEK', 'en')]).toEqual(['One pound sterling and one penny', 'Three Swedish kronor and fifty öre']);
    // Aucune ne se confond avec une autre, dans les deux langues.
    for (const lang of ['fr', 'en']) expect(new Set(C.CURRENCIES.map((d) => dit(7, d, lang))).size).toBe(C.CURRENCIES.length);
  });

  it('dans une liste, avec le code et l\'autre nom qu\'une facture lui donne ; dans une phrase, au singulier et au pluriel', () => {
    expect([C.libelleDevise('CNY'), C.libelleDevise('GBP')]).toEqual(['CNY — yuan chinois (RMB)', 'GBP — livre sterling']);
    expect(['DT', 'TND', 'USD', 'GBP', 'AED', 'XOF'].map(C.nomsDeDevise)).toEqual(['dinars', 'dinars', 'dollars américains', 'livres sterling', 'dirhams des Émirats', 'XOF']);
    expect(['DT', 'CNY', 'XOF'].map(C.uneDevise)).toEqual(['dinar', 'yuan chinois', 'XOF']);
  });

  it('avec ses décimales, à l\'affichage comme à l\'arrondi', () => {
    expect(['DT', 'EUR', 'LYD', 'KWD', 'JPY', 'XOF'].map((d) => net(C.money(1234.5678, d)))).toEqual(['1 234,568 DT', '1 234,57 EUR', '1 234,568 LYD', '1 234,568 KWD', '1 235 JPY', '1 234,57 XOF']);
    expect(['DT', 'EUR', 'LYD', 'JPY'].map((d) => C.arrondiDevise(d)(-7.4567))).toEqual([-7.457, -7.46, -7.457, -7]);
    expect(['DT', 'TND', 'EUR', 'LYD', 'JPY'].map(C.auPlusPres)).toEqual(['au millime', 'au millime', 'au centime', 'au millième', 'à l\'unité']);
  });

  it('au Cabinet, chaque monnaie a les mêmes décimales que chez l\'entreprise', () => {
    const regle = /const (dinar = cur => [^;]+);/.exec(lireEcran('v10/cabinet/app.js'))?.[1] ?? '';
    const duCabinet = vm.runInThisContext(`(() => { const ${regle}; return decimalesDe; })()`) as (c: string) => number;
    expect([...C.CURRENCIES, 'TND', ''].map((d) => [d, duCabinet(d)])).toEqual([...C.CURRENCIES, 'TND', ''].map((d) => [d, C.decimalsFor(d)]));
  });

  it('la Banque centrale cote dix dirhams, mille yens : le cours se divise, et le dit ; un yuan, un dollar, un euro se cotent à l\'unité', () => {
    expect(net(C.noteDuCours('MAD'))).toBe('La Banque centrale donne le cours de 10 dirhams marocains : divise-le par 10.');
    expect(net(C.noteDuCours('JPY'))).toBe('La Banque centrale donne le cours de 1 000 yens japonais : divise-le par 1 000.');
    expect(['DT', 'TND', 'EUR', 'USD', 'GBP', 'CNY', 'CAD', 'LYD', 'KWD', 'XOF', ''].map(C.noteDuCours).join('')).toBe('');
    // Sa table du 29/12/2026 : ce qu'elle cote par dix, par cent, par mille.
    expect(C.CURRENCIES.filter((d) => C.noteDuCours(d) !== '').map((d) => `${d} ${(/par ([\d\s]+)\./.exec(net(C.noteDuCours(d))) ?? [])[1]}`)).toEqual(['CHF 10', 'MAD 10', 'DZD 10', 'AED 10', 'SAR 10', 'QAR 10', 'MRU 10', 'JPY 1 000', 'SEK 10', 'NOK 100', 'DKK 100']);
  });
});

describe('(1.390.504) une monnaie se compte à sa précision', () => {
  it('une facture en yens ou en dinars libyens tombe juste sur ses propres totaux', () => {
    const lire = (devise: string, prix: string, ht: string, tva: string, ttc: string, qty = '7', total = ht) => LP.calculLecture({ devise, nature: 'facture', prix: '', objet: null, lignes: [{ label: 'Lampe', qty, prix, remise: null, taux: '19', total }], totalHT: ht, totalTVA: tva, tvas: [], timbre: null, fodec: null, remise: null, retenue: null, totalTTC: ttc, net: null });
    expect(lire('JPY', '1237', '8659', '1645', '10304')).toMatchObject({ juste: true, ecarts: [], lu: { devise: 'JPY' } });
    expect(lire('LYD', '12.345', '86.415', '16.419', '102.834')).toMatchObject({ juste: true, ecarts: [] });
    expect(lire('JPY', '1237', '8659', '1645', '10310').juste).toBe(false);
    // Quatre millièmes de trop se voient, comme quatre millimes : ce n'est pas l'arrondi d'un centime.
    expect(lire('LYD', '12.345', '86.415', '16.419', '102.838').juste).toBe(false);
    expect(lire('LYD', '212.568', '212.568', '40.388', '252.956', '1')).toMatchObject({ juste: true, ecarts: [] });
    // Neuf lampes à 4 588 yens, taxe comprise : 34 699 hors taxes, à l'unité ; son prix hors taxes les refait exactement.
    expect(lire('JPY', '4588', '34699', '6593', '41292', '9', '41292')).toMatchObject({ juste: true, base: 'TTC', lignes: [{ unitPrice: '3855.444444' }] });
  });

  it('un acompte demandé en montant fait ce montant, à l\'unité près de la monnaie', () => {
    const acompte = (currency: string, montant: number) => {
      const devis = { type: 'devis', currency, exchangeRate: 1.5, lines: [{ label: 'Étude', qty: 3, unitPrice: 41237, vatRate: 19 }, { label: 'Pose', qty: 1, unitPrice: 7013, vatRate: 7 }], discountRate: 0 };
      return C.computeTotals({ type: 'facture', currency, exchangeRate: 1.5, applyStamp: false, discountRate: 0, lines: C.depositLinesMontant(devis, montant, co) }, co).totalTTC;
    };
    // 50 003 yens ne tombent pas du premier coup : la base bouge d'un yen entier, pas d'un centième.
    expect([acompte('JPY', 50003), acompte('LYD', 50000.125), acompte('EUR', 50000.12)]).toEqual([50003, 50000.125, 50000.12]);
  });
});
