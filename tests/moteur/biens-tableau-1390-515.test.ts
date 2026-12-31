// « Reprendre mes biens » (1.390.515, manque n° 14 des vidéos ; docs/immobilisations.md) : le matériel qu'on avait déjà, repris d'un coup depuis un tableur. Ce que ce fichier tient :
//   - le tableau d'un comptable se lit tel quel : ses comptes, ses titres de familles, ses totaux, un taux à la place d'une durée ; et tout tombe au millime sur ce qu'il a déjà amorti ;
//   - rien ne se devine sans le dire : une famille inconnue se demande, une durée absente est « proposée », une année seule part du 1er janvier ;
//   - jamais deux fois le même bien : ni parmi ceux du dossier, ni avec la facture d'achat qui l'attend déjà ; mais trois ordinateurs pareils sont trois ordinateurs ;
//   - le même tableau, collé au Cabinet, donne la même chose.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const B = ecranDeLaPlateforme('biens-tableau.js') as Obj, C = ecranDeLaPlateforme('core.js') as Obj, KC = ecranDeLaPlateforme('compta.js') as Obj;
const T = '2026-12-30', co = { ...C.DEFAULT_COMPANY, currency: 'DT' };
// Une entreprise qui tient ses comptes ici depuis 2026.
const dossier = (plus: Obj = {}): Obj => ({ clients: [], catalog: [], documents: [{ id: 'd1', type: 'devis', date: '2026-02-01', lines: [] }], purchases: [], suppliers: [], assets: [], accounts: [], movements: [], deleted: [], ...plus });
const tab = (rows: (string | number)[][]) => rows.map((r) => r.join('\t')).join('\n');
const net = (s: unknown) => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ');
const plan = (rows: (string | number)[][], choix: Obj = {}, d = dossier(), auj = T): Obj => B.plan(tab(rows), d, co, choix, auj);
const dit = (p: Obj) => p.lignes.map((l: Obj) => [l.n, l.statut, net(l.motif)]);
const biens = (p: Obj) => p.entre.map((l: Obj) => l.bien);
const COMPTABLE = [['TABLEAU DES IMMOBILISATIONS AU 31/12/2025'],
  ['Compte', 'Désignation', 'Date acq.', 'V.O', 'Taux', 'Amort. antérieurs', 'Dotation 2025', 'Amort. cumulés', 'V.C.N'],
  ['', 'Matériel de transport'], ['2244', 'Isuzu 1234 TU 200', '15/03/2023', '62 000,000', '20%', '22 251,111', '12 400,000', '34 651,111', '27 348,889'],
  ['', 'Total matériel de transport', '', '62 000,000', '', '22 251,111', '12 400,000', '34 651,111', '27 348,889'],
  ['', 'Installations techniques, matériel et outillage industriels'], ['2234', 'Four rotatif', '01/01/2023', '45 000,000', '15%', '13 500,000', '6 750,000', '20 250,000', '24 750,000'],
  ['2234', 'Pétrin', '01/07/2024', '9 000,000', '15%', '675,000', '1 350,000', '2 025,000', '6 975,000'],
  ['', 'TOTAL GÉNÉRAL', '', '116 000,000', '', '', '', '56 926,111', '59 073,889']];

describe('reprendre ses biens : lire le tableau (1.390.515)', () => {
  it('le tableau d\'un comptable se lit tel quel, et tombe au millime sur ce qu\'il a déjà amorti', () => {
    const p = plan(COMPTABLE);
    expect(p.champs).toEqual(['compte', 'label', 'achat', 'valeur', 'taux', '', '', 'cumul', 'nette']);
    expect(dit(p)).toEqual([[3, 'titre', ''], [4, 'nouveau', ''], [5, 'total', ''], [6, 'titre', ''], [7, 'nouveau', ''], [8, 'nouveau', ''], [9, 'total', '']]);
    expect(biens(p).map((b: Obj) => [b.label, b.category, b.date, b.amount, b.years, b.entreeLe])).toEqual([['Isuzu 1234 TU 200', 'transport', '2023-03-15', 62000, 5, '2026-01-01'],
      ['Four rotatif', 'outillage', '2023-01-01', 45000, 6.67, '2026-01-01'], ['Pétrin', 'outillage', '2024-07-01', 9000, 6.67, '2026-01-01']]);
    // Ce qui entre, ce qui est déjà amorti la veille de l'entrée, ce que vaut encore l'ensemble, et la part de l'année.
    expect([p.total, p.cumul, p.nette, p.dotation, p.exercice]).toEqual([116000, 56926.111, 59073.889, 20500, 2026]);
    expect([p.annonce, p.comparaison]).toEqual([{ lu: 116000, montant: 116000 }, { au: '2025-12-31', n: 3, dit: 56926.111, calcule: 56926.111, ecarts: [] }]);
    // Ce qui reste de côté se nomme : les deux colonnes que SkanFact calcule lui-même, la ligne au-dessus des titres, les titres de familles.
    expect([p.ignorees, p.avant.length, p.rangent.map((l: Obj) => l.texte), p.delAchat]).toEqual([['Amort. antérieurs', 'Dotation 2025'], 1, ['Matériel de transport', 'Installations techniques, matériel et outillage industriels'], true]);
  });
  it('chaque titre de colonne trouve sa case, abrégé ou non ; ce que SkanFact calcule reste de côté', () => {
    const attendu: [string, string | null][] = [['Désignation des immobilisations', 'label'], ['Libellé', 'label'], ['Bien', 'label'], ['Famille', 'famille'], ['Catégorie', 'famille'], ['N° de compte', 'compte'], ['Cpte', 'compte'], ['Compte d\'amortissement', null],
      ['Date de mise en service', 'mise'], ['MES', 'mise'], ['Date', 'mise'], ['Début d\'amortissement', 'mise'], ['Fin d\'amortissement', null], ['Date d\'acquisition', 'achat'], ['Acquis le', 'achat'], ['Année d\'achat', 'achat'],
      ['Valeur d\'acquisition HT', 'valeur'], ['V.O', 'valeur'], ['Val. brute', 'valeur'], ['Prix d\'achat', 'valeur'], ['Montant', 'valeur'], ['Base amortissable', 'valeur'], ['Durée (ans)', 'duree'], ['Nombre d\'années', 'duree'], ['Durée restante', null],
      ['Taux d\'amort.', 'taux'], ['%', 'taux'], ['Amortissements cumulés', 'cumul'], ['Cumul des amts', 'cumul'], ['Total amort.', 'cumul'], ['Amort. fin d\'exercice', 'cumul'], ['Amortissements antérieurs', 'cumul'], ['Dotation 2025', null], ['Amort. de l\'exercice', null],
      ['Amortissement annuel', null], ['Amort. 2025', null], ['V.C.N', 'nette'], ['VNC au 31/12/2025', 'nette'], ['Valeur nette comptable', 'nette'], ['Reste à amortir', 'nette'], ['Valeur résiduelle', 'residuelle'], ['Fournisseur', 'fournisseur'],
      ['Date de cession', 'sortie'], ['Prix de cession', null], ['N° de série', 'notes'], ['Localisation', 'notes'], ['Observations', 'notes'], ['Qté', null], ['N°', null], ['Code', null], ['Mode d\'amortissement', null], ['12345678', null]];
    expect(attendu.map(([t]) => [t, (B.lireTitre(t) || [null])[0]])).toEqual(attendu);
  });
  it('des titres sur deux rangées se réunissent, une case fusionnée vaut pour les suivantes', () => {
    const p = plan([['Désignation', 'Date', 'Valeur', 'Taux', 'Amortissements', '', '', 'VNC'], ['', '', '', '', 'Antérieurs', 'Exercice', 'Cumulés', ''], ['Armoire', '01/01/2024', '1 200,000', '10', '120', '120', '240', '960']]);
    expect(p.champs).toEqual(['label', 'mise', 'valeur', 'taux', '', '', 'cumul', 'nette']);
    expect(biens(p).map((b: Obj) => [b.label, b.category, b.years])).toEqual([['Armoire', 'mobilier', 10]]);
    expect(p.comparaison.ecarts).toEqual([]);
  });
  it('sans titres, les cases parlent : une date, un taux, une durée, un montant, un nom', () => {
    const p = plan([['Camion benne', '03/2019', '85 000', '20 %'], ['Chaise', '2021', '1 440,000', '10 %']]);
    expect(p.champs).toEqual(['label', 'mise', 'valeur', 'taux']);
    expect(biens(p).map((b: Obj) => [b.label, b.date, b.amount, b.years])).toEqual([['Camion benne', '2019-03-01', 85000, 5], ['Chaise', '2021-01-01', 1440, 10]]);
    expect(p.amortis).toBe(1);
  });
  it('une durée s\'écrit en années, en mois ou en taux', () => {
    const duree = (titre: string, v: string) => (biens(plan([['Bien', 'Famille', 'Date', 'Valeur', titre], ['X', 'Mobilier', '01/01/2025', 1000, v]]))[0] || {}).years;
    expect(['5', '5 ans', '60 mois', '6 ans et 8 mois', '2,5', '20 %'].map((v) => duree('Durée', v))).toEqual([5, 5, 5, 6.67, 2.5, 5]);
    expect(duree('Durée (mois)', '36')).toBe(3);
    // Un tableau arrondit une part ronde : un tiers, un quinzième. « 0,2 » est la case d'un tableur qui montre 20 %.
    expect(['20 %', '20', '0,2', '15%', '33,33 %', '33 %', '6,67 %', '3,33', '100 %'].map((v) => duree('Taux', v))).toEqual([5, 5, 5, 6.67, 3, 3, 15, 30, 1]);
    expect([KC.dureeLue('abc'), KC.dureeLue(''), KC.dureeLue('240'), KC.anneesDuTaux('0 %'), KC.anneesDuTaux('x')]).toEqual([0, 0, 0, 0, 0]);
  });
  it('« 15 % » fait 6 750,000 chaque année sur 45 000, et le dernier jour amorti tombe huit mois après la sixième année', () => {
    const four = { amount: 45000, residual: 0, years: 6.67, date: '2023-01-01' }, r: Obj[] = C.assetSchedule(four);
    expect(r.map((x) => [x.year, x.annuity])).toEqual([[2023, 6750], [2024, 6750], [2025, 6750], [2026, 6750], [2027, 6750], [2028, 6750], [2029, 4500]]);
    expect([r.at(-1)?.to, r.at(-1)?.nbv, C.assetCumulated(four, '2025-12-31')]).toEqual(['2029-08-31', 0, 20250]);
    // 14 % (7,14 ans) : quatre-vingt-cinq mois et vingt et un jours. Une durée que personne n'a tirée d'un taux (6,5 ans) reste ce qu'elle est.
    expect([C.assetSchedule({ amount: 10000, years: 7.14, date: '2023-03-15' }).at(-1).to, C.assetSchedule({ amount: 6500, years: 6.5, date: '2023-01-01' }).slice(0, 2).map((x: Obj) => x.annuity)]).toEqual(['2030-05-05', [1000, 1000]]);
    // Toujours : les annuités font la valeur, et le cumul d'une fin d'année est celui de ce jour-là.
    for (let i = 0; i < 400; i++) {
      const years = [3, 5, 6.67, 8.33, 7.14, 2.5, 6.5, 22.22, 14.29][i % 9] ?? 5, a = { amount: 1000 + i * 137.31, residual: i % 4 ? 0 : 100, years, date: `20${10 + (i % 14)}-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}` };
      const l: Obj[] = C.assetSchedule(a), somme = Math.round(l.reduce((s, x) => s + x.annuity, 0) * 1000) / 1000;
      expect([i, somme]).toEqual([i, Math.round((a.amount - a.residual) * 1000) / 1000]);
      l.slice(0, -1).forEach((x) => expect(Math.abs(x.cumulated - C.assetCumulated(a, `${x.year}-12-31`)), `${i} ${x.year}`).toBeLessThan(0.02));
    }
  });
});

describe('reprendre ses biens : ne rien inventer (1.390.515)', () => {
  it('la famille vient de sa colonne, de son compte, du titre au-dessus, puis du nom ; sinon elle se demande une seule fois', () => {
    const rows = [['Compte', 'Désignation', 'Famille', 'Date', 'Valeur', 'Durée'], ['', 'Bureau directeur', '', '01/02/2024', 900, ''], ['', 'Scanner', 'Matériel de bureau', '01/02/2024', 700, ''], ['2283', 'HP 15', '', '01/02/2024', 1800, ''],
      ['228', 'Divers A', '', '01/02/2024', 300, '4'], ['', 'Coin enfants'], ['', 'Toboggan', '', '01/02/2024', 1500, ''], ['', 'Piscine à balles', '', '01/02/2024', 800, ''], ['', 'Mobilier'], ['', 'Lot du hall', '', '01/02/2024', 400, '']];
    const p = plan(rows);
    // « Bureau » est un meuble ; « Matériel de bureau », une famille. Un compte que deux familles partagent (228) ne dit rien.
    expect(p.lignes.map((l: Obj) => [l.nom, l.statut, l.bien && l.bien.category, l.bien && l.bien.years])).toEqual([['Bureau directeur', 'nouveau', 'mobilier', 10], ['Scanner', 'nouveau', 'bureau', 5], ['HP 15', 'nouveau', 'informatique', 3],
      ['Divers A', 'famille', '', 4], [undefined, 'titre', undefined, undefined], ['Toboggan', 'famille', '', 0], ['Piscine à balles', 'famille', '', 0], [undefined, 'titre', undefined, undefined], ['Lot du hall', 'nouveau', 'mobilier', 10]]);
    expect(p.inconnues.map((x: Obj) => [x.texte, x.n, x.choisie])).toEqual([['Divers A', 1, ''], ['Coin enfants', 2, '']]);
    // Une réponse vaut pour tout ce qui porte ce texte ; la durée absente prend celle de la famille choisie.
    const q = plan(rows, { familles: { 'coin enfants': 'agencement', 'divers a': 'autre' } });
    expect(biens(q).slice(3).map((b: Obj) => [b.label, b.category, b.years])).toEqual([['Divers A', 'autre', 4], ['Toboggan', 'agencement', 10], ['Piscine à balles', 'agencement', 10], ['Lot du hall', 'mobilier', 10]]);
    expect([q.attendent.length, q.proposees]).toEqual([0, [['mobilier', 2], ['bureau', 1], ['informatique', 1], ['agencement', 2]]]);
  });
  it('chaque refus dit ce qui manque ; un terrain ne s\'amortit pas ; un bien vendu reste de côté', () => {
    const p = plan([['Bien', 'Date', 'Valeur', 'Durée', 'Valeur résiduelle', 'Date de cession'], ['Terrain de Sousse', '01/01/2010', 150000, '', '', ''], ['Vieille voiture', '05/05/2018', 32000, 5, '', '12/03/2024'], ['', '05/05/2020', 300, 5, '', ''], ['Bureau A', '05/05/2020', '', 5, '', 'non'],
      ['Bureau B', '05/05/2020', 'cher', 5, '', ''], ['Bureau C', '05/05/2020', '(300)', 5, '', ''], ['Bureau D', '05/05/2020', '300 €', 5, '', ''], ['Bureau E', '', 300, 5, '', ''], ['Bureau F', 'hier', 300, 5, '', ''], ['Bureau G', '05/05/2030', 300, 5, '', ''],
      ['Bureau H', '05/05/2020', 300, 'longtemps', '', ''], ['Bureau I', '05/05/2020', 300, 5, 400, ''], ['Bureau J', '05/05/2020', 300, 5, 50, '-']]);
    expect(dit(p)).toEqual([[2, 'refus', 'il ne s\'use pas : il ne s\'amortit pas, et n\'a pas de fiche ici. Garde-le dans le bilan d\'ouverture'], [3, 'sorti', 'sorti le 12/03/2024'], [4, 'refus', 'son nom manque'], [5, 'refus', 'sa valeur d\'achat manque'],
      [6, 'refus', '« cher » n\'est pas un montant'], [7, 'refus', 'sa valeur est négative'], [8, 'refus', 'sa valeur est en euros : écris-la en dinars, au cours du jour de l\'achat'], [9, 'refus', 'sa date manque : c\'est elle qui fait partir son amortissement'],
      [10, 'refus', '« hier » n\'est pas une date : écris-la jour/mois/année, comme 16/10/2023'], [11, 'refus', 'sa date (05/05/2030) est à venir'], [12, 'refus', '« longtemps » n\'est ni une durée ni un taux'], [13, 'refus', 'sa valeur résiduelle (400) doit rester en dessous de sa valeur'], [14, 'nouveau', '']]);
    expect(biens(p).map((b: Obj) => [b.label, b.residual])).toEqual([['Bureau J', 50]]);
    // Un terrain sous son titre ou à son compte aussi ; avec une durée, c'est un aménagement, et il entre.
    expect(plan([['Compte', 'Bien', 'Date', 'Valeur', 'Taux'], ['', 'Terrains'], ['', 'Route de Sousse', '01/01/2010', 150000, ''], ['2210', 'Lot 14', '01/01/2010', 90000, ''], ['', 'Terrain, clôture', '01/01/2020', 4000, '10 %']]).lignes.map((l: Obj) => l.statut)).toEqual(['titre', 'refus', 'refus', 'famille']);
  });
  it('une année ou un mois seuls partent de leur premier jour, et le disent ; deux chiffres disent le siècle passé', () => {
    const p = plan([['Bien', 'Mise en service', 'Valeur', 'Durée'], ['Table A', '2019', 100, 10], ['Table B', '03/2021', 100, 10], ['Table C', 'mars 2022', 100, 10], ['Table D', '15/03/98', 100, 10], ['Table E', '2024-03-15 00:00', 100, 10], ['Table F', '16 octobre 2023', 100, 10]]);
    expect(biens(p).map((b: Obj) => b.date)).toEqual(['2019-01-01', '2021-03-01', '2022-03-01', '1998-03-15', '2024-03-15', '2023-10-16']);
    expect([p.devinees, p.delAchat]).toEqual([3, false]);
  });
  it('le total écrit se vérifie sur toutes les lignes, y compris un « Total » sous chaque famille', () => {
    const L = (...plus: (string | number)[][]) => plan([['Bien', 'Date', 'Valeur', 'Durée'], ['Table', '01/01/2024', 100, 10], ['Total', '', 100, ''], ['Camion', '01/01/2024', 900, 5], ['Voiture', '01/01/2024', 500, 5], ...plus]);
    expect(L(['Total', '', 1400, '']).annonce).toEqual({ lu: 1500, montant: 1500 });
    expect(L(['Total', '', 1400, ''], ['TOTAL GÉNÉRAL', '', 1500, '']).annonce).toEqual({ lu: 1500, montant: 1500 });
    // Une ligne perdue au collage : le tableau annonce plus que ce qu'on y lit.
    expect(L(['Total', '', 1700, ''], ['TOTAL GÉNÉRAL', '', 1800, '']).annonce).toEqual({ lu: 1500, montant: 1800 });
    expect(plan([['Bien', 'Date', 'Valeur', 'Durée'], ['Table', '01/01/2024', 100, 10], ['À reporter', '', 100, '']]).lignes.map((l: Obj) => l.statut)).toEqual(['nouveau', 'total']);
  });
  it('ce que le tableau dit déjà amorti se compare au jour où il s\'arrête ; les biens qui ne tombent pas pareil sont nommés, le plus gros écart d\'abord', () => {
    const rows = (cumul: string, c1: number, c2: number, titre = '') => [...(titre ? [[titre]] : []), ['Bien', 'Date', 'Valeur', 'Durée', cumul], ['Table', '01/01/2020', 1000, 10, c1], ['Camion', '01/07/2022', 40000, 5, c2], ['Chaise', '01/01/2020', 100, 10, '']];
    // Le jour est dans le titre de la colonne, au-dessus du tableau, ou nulle part : la fin d'année qui colle le mieux.
    expect(plan(rows('Amort. au 31/12/2024', 500, 20000)).comparaison).toEqual({ au: '2024-12-31', n: 2, dit: 20500, calcule: 20500, ecarts: [] });
    expect(plan(rows('Amort. antérieurs', 500, 20000, 'Exercice 2025')).comparaison).toMatchObject({ au: '2024-12-31', ecarts: [] });
    expect(plan(rows('Amort. cumulés', 400, 12000)).comparaison).toMatchObject({ au: '2023-12-31', ecarts: [] });
    expect(plan(rows('Amort. cumulés au 01/01/2025', 500, 20000)).comparaison).toMatchObject({ au: '2024-12-31', ecarts: [] });
    // Une année entière dès l'achat, chez le comptable : quatre mille dinars d'écart sur le camion ; la table, à cinquante dinars près, vient après.
    const p = plan(rows('Amort. au 31/12/2024', 550, 24000)).comparaison;
    expect([p.dit, p.calcule, p.ecarts.map((x: Obj) => [x.n, x.nom, x.dit, x.calcule])]).toEqual([24550, 20500, [[3, 'Camion', 24000, 20000], [2, 'Table', 550, 500]]]);
    // À l'arrondi près, ce n'est pas un écart : le comptable compte 365 jours, SkanFact 360.
    expect(plan(rows('Amort. au 31/12/2024', 500.6, 20050)).comparaison.ecarts).toEqual([]);
    // Une « valeur résiduelle » qui est la valeur moins le cumul, c'est ce que le bien vaut encore : jamais une somme qu'on n'amortirait pas.
    const q = plan([['Bien', 'Date', 'Valeur', 'Durée', 'Amort. cumulés', 'Valeur résiduelle'], ['Table', '01/01/2020', 1000, 10, 500, 500], ['Camion', '01/07/2022', 40000, 5, 20000, 20000]]);
    expect([q.champs, biens(q).map((b: Obj) => b.residual)]).toEqual([['label', 'mise', 'valeur', 'duree', 'cumul', 'nette'], [0, 0]]);
  });
});

describe('reprendre ses biens : jamais deux fois, et dans les livres au bon jour (1.390.515)', () => {
  const TETE = ['Bien', 'Mise en service', 'Valeur', 'Durée', 'Famille'];
  const portable = ['Ordinateur portable', '10/01/2025', 2400, 3, 'Matériel informatique'];
  it('trois ordinateurs pareils sont trois biens ; un seul au dossier n\'en écarte qu\'un ; un voisin qui lui ressemble attend qu\'on le dise', () => {
    const p = plan([TETE, portable, portable, portable]);
    expect([p.entre.length, p.repetes]).toEqual([3, [{ nom: 'Ordinateur portable', n: 3 }]]);
    const un = { id: 'a1', label: 'ORDINATEUR  portable', category: 'informatique', date: '2025-01-10', amount: 2400, residual: 0, years: 3 }, d = dossier({ assets: [un] });
    expect(plan([TETE, portable, portable, portable], {}, d).lignes.map((l: Obj) => l.statut)).toEqual(['deja', 'nouveau', 'nouveau']);
    // Le même jour et le même prix sous un autre nom, ou le même nom et le même prix un autre jour.
    const rows = [TETE, ['PC du bureau', '10/01/2025', 2400, 3, 'Matériel informatique'], ['Imprimante', '10/01/2025', 2300, 3, 'Matériel informatique']];
    const q = plan(rows, {}, d);
    expect([dit(q), q.semblables.length]).toEqual([[[2, 'semblable', 'comme « ORDINATEUR  portable », déjà là, en service depuis le 10/01/2025'], [3, 'nouveau', '']], 1]);
    expect(plan([TETE, ['Ordinateur portable', '11/02/2025', 2400, 3, '']], {}, d).lignes[0].statut).toBe('semblable');
    const r = plan(rows, { semblables: true }, d);
    expect([r.entre.length, r.semblables.length]).toEqual([2, 1]);
  });
  it('un bien dont la facture d\'achat attend sa fiche la prend, et ne compte pas deux fois au bilan', () => {
    const achat = { id: 'p1', kind: 'facture', supplierId: 's1', number: 'F-9', date: '2026-05-04', payments: [], lines: [{ label: 'Four à sole', qty: 1, unitPrice: 12000, vatRate: 19, destination: 'immobilisation' }, { label: 'Pose', qty: 1, unitPrice: 300, vatRate: 19, destination: 'charge' }] };
    const d = dossier({ purchases: [achat], suppliers: [{ id: 's1', name: 'Boulange Équipement' }] }), rows = [TETE, ['Four de la boulangerie', '20/05/2026', 12000, 5, ''], ['Vitrine', '01/01/2024', 3000, 10, '']];
    const p = plan(rows, {}, d);
    expect(biens(p).map((b: Obj) => [b.label, b.purchaseId, b.lineIndex, b.supplierId, b.entreeLe])).toEqual([['Four de la boulangerie', 'p1', 0, 's1', undefined], ['Vitrine', '', null, '', '2026-01-01']]);
    expect(p.factures).toBe(1);
    const ids = B.reprendre(d, p), au22 = (x: Obj) => Math.round(C.journalEntries(x, co, { from: '2026-01-01', to: '2026-12-31' }, { todayIso: T }).filter((e: Obj) => /^22/.test(e.account)).reduce((s: number, e: Obj) => s + (e.debit || 0) - (e.credit || 0), 0) * 1000) / 1000;
    expect([ids.length, C.assetsToCreate(d).length, au22(d)]).toEqual([2, 0, 15000]);
    // Le même montant un autre mois et sous un autre nom n'est pas cette facture.
    expect(plan([TETE, ['Chambre froide', '20/09/2026', 12000, 5, '']], {}, dossier({ purchases: [achat] })).factures).toBe(0);
  });
  it('ce qui est déjà amorti entre avec chaque bien le premier jour que SkanFact tient ; dans un mois clôturé, le premier jour ouvert', () => {
    const rows = [TETE, ['Camion', '01/07/2022', 40000, 5, ''], ['Table', '01/03/2026', 1000, 10, '']], entrees = (p: Obj) => biens(p).map((b: Obj) => b.entreeLe || '');
    expect([plan(rows).depuis, entrees(plan(rows)), plan(rows).cumul, plan(rows).demande]).toEqual(['2026-01-01', ['2026-01-01', ''], 28000, true]);
    expect([entrees(plan(rows, { depuis: '2024-01-01' })), plan(rows, { depuis: '2024-01-01' }).cumul]).toEqual([['2024-01-01', ''], 12000]);
    // « Leur mise en service » : SkanFact tient aussi les années d'avant, chacune aura sa charge.
    expect([entrees(plan(rows, { depuis: '' })), plan(rows, { depuis: '' }).cumul]).toEqual([['', ''], 0]);
    const clos = dossier({ closedUntil: '2026-06-30' }), c = plan(rows, {}, clos);
    expect([entrees(c), c.clos]).toEqual([['2026-07-01', '2026-07-01'], '2026-06-30']);
    // Un exercice à venir : la part de l'année est celle du premier que SkanFact tiendra.
    expect([plan(rows, { depuis: '2027-01-01' }).exercice, plan(rows, { depuis: '2027-01-01' }).cumul]).toEqual([2027, 36083.333]);
    // Dans les livres : la valeur au 22, ce qui est amorti au 28, le reste au report à nouveau.
    const d = dossier(); B.reprendre(d, plan([TETE, ['Camion', '01/07/2022', 40000, 5, '']], {}, d));
    const e = C.journalEntries(d, co, { from: '2026-01-01', to: '2026-01-31' }, { todayIso: T });
    expect(e.map((x: Obj) => [String(x.account).slice(0, 2), x.debit || 0, x.credit || 0])).toEqual([['22', 40000, 0], ['28', 0, 28000], ['12', 0, 12000]]);
  });
  it('un fournisseur connu se relie, un autre se note sur le bien ; une colonne de plus se garde avec son titre', () => {
    const d = dossier({ suppliers: [{ id: 's1', name: 'Garage du Lac' }] });
    const p = plan([['Bien', 'Date', 'Valeur', 'Durée', 'Fournisseur', 'N° de série', 'Observations'], ['Voiture', '01/01/2024', 30000, 5, 'GARAGE DU LAC', 'VF1', 'grise'], ['Chaise', '01/01/2024', 90, 5, 'Meubles Ben Ali', '', '']], {}, d);
    expect(biens(p).map((b: Obj) => [b.supplierId, b.notes])).toEqual([['s1', 'N° de série : VF1 · grise'], ['', 'Fournisseur : Meubles Ben Ali']]);
    expect(p.sansFiche).toEqual(['Meubles Ben Ali']);
  });
  it('« Annuler » retire ce qui vient d\'entrer, sauf un bien sorti du patrimoine depuis', () => {
    const d = dossier({ assets: [{ id: 'a0', label: 'Déjà là', date: '2020-01-01', amount: 10, years: 5 }] });
    const ids = B.reprendre(d, plan([TETE, portable, ['Camion', '01/07/2022', 40000, 5, '']], {}, d));
    expect(d.assets.map((a: Obj) => a.label)).toEqual(['Déjà là', 'Ordinateur portable', 'Camion']);
    d.assets[2].disposal = { date: '2026-12-01', amount: 100 };
    B.defaire(d, ids);
    expect(d.assets.map((a: Obj) => a.label)).toEqual(['Déjà là', 'Camion']);
  });
  it('« Revenir sur un import » retrouve ces biens d\'un coup ; un bien entré dans un mois clôturé ou sorti reste, et l\'achat dont un bien tient sa fiche le dit', () => {
    const I = ecranDeLaPlateforme('defaire-import.js') as Obj, d = dossier();
    B.reprendre(d, plan([TETE, portable, ['Camion', '01/07/2022', 40000, 5, ''], ['Table', '01/03/2026', 1000, 10, '']], {}, d));
    const R = I.entrees(d, {});
    expect([R.map((r: Obj) => I.compter(r.fiches)), I.prevoir(d, R[0].fiches, {}).partent.length]).toEqual([['3 biens'], 3]);
    d.assets[1].disposal = { date: '2026-12-01', amount: 100 };
    d.closedUntil = '2026-01-31';
    expect(I.prevoir(d, R[0].fiches, {}).restent.map((f: Obj) => [f.objet.label, f.raison])).toEqual([['Ordinateur portable', 'il est entré dans un mois clôturé'], ['Camion', 'il est entré dans un mois clôturé']]);
    d.closedUntil = '';
    expect(I.prevoir(d, R[0].fiches, {}).restent.map((f: Obj) => [f.objet.label, f.raison])).toEqual([['Camion', 'sa sortie est notée']]);
    const achat = { id: 'mjtest01aaaaaa', kind: 'facture', date: '2026-05-04', lines: [], payments: [] }, x = dossier({ purchases: [achat], assets: [{ id: 'a1', label: 'Four', purchaseId: achat.id }] });
    expect(I.prevoir(x, [{ liste: 'purchases', id: achat.id, objet: achat }], {}).restent.map((f: Obj) => f.raison)).toEqual(['un bien en tient sa fiche, dans Immobilisations']);
  });
});

describe('reprendre ses biens : le même tableau partout (1.390.515)', () => {
  const cabinet = (() => { const bac: Obj = {}; bac.self = bac; vm.createContext(bac); vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '../../web/public/v10/cabinet/cabcore.js'), 'utf8'), bac); return bac.CabCore; })() as Obj;
  const auCabinet = (rows: (string | number)[][], existants: Obj[] = []) => cabinet.parseBiensLines(tab(rows), { nombre: KC.nombreStrict, annee: 2026, duree: KC.dureeLue, anneesDuTaux: KC.anneesDuTaux, familles: KC.DEFAULT_ASSET_CLASSES, existants }) as Obj;
  it('collé au Cabinet, il donne les mêmes biens, les mêmes durées et la même famille', () => {
    const rows = [['Désignation', 'Famille', 'Date de mise en service', 'Valeur d\'acquisition', 'Durée', 'Taux'], ['Four rotatif', 'Outillage et matériel technique', '15/03/2023', '45 000,000', '', '15 %'], ['Camionnette', 'Matériel de transport', '01/06/2024', '62 000,500', '60 mois', ''],
      ['HP 15', 'Matériel informatique', '10/01/2026', 2400, '', '33 %'], ['HP 15', 'Matériel informatique', '10/01/2026', 2400, '', '33 %'], ['Chaise', 'Mobilier', '01/02/2025', 90, '', '']];
    const ici = biens(plan(rows)).map((b: Obj) => [b.label, b.category, b.date, b.amount, b.years]);
    expect(ici).toEqual([['Four rotatif', 'outillage', '2023-03-15', 45000, 6.67], ['Camionnette', 'transport', '2024-06-01', 62000.5, 5], ['HP 15', 'informatique', '2026-01-10', 2400, 3], ['HP 15', 'informatique', '2026-01-10', 2400, 3], ['Chaise', 'mobilier', '2025-02-01', 90, 10]]);
    const la = auCabinet(rows);
    expect([la.refus.length, la.ignores.length, la.biens.map((b: Obj) => [b.libelle, b.famille, b.dateMiseEnService, b.valeur, b.duree])]).toEqual([0, 0, ici]);
    // Une fiche déjà au registre n'en écarte qu'une.
    const encore = auCabinet(rows, [{ libelle: 'hp 15', dateMiseEnService: '2026-01-10', valeur: 2400 }]);
    expect([Array.from(encore.ignores), encore.biens.length]).toEqual([['HP 15'], 4]);
  });
  it('le modèle Excel se relit colonne par colonne, et sa ligne d\'exemple entre sans une question', () => {
    const M = ecranDeLaPlateforme('modeles.js') as Obj, m = M.modele('biens', { company: co, titre: 'Reprendre mes biens' });
    const p = plan([m.colonnes.map((c: Obj) => c.titre), m.colonnes.map((c: Obj) => c.exemple)]);
    expect(p.champs).toEqual(['label', 'famille', 'mise', 'valeur', 'duree', 'cumul', 'residuelle', 'fournisseur', 'notes']);
    expect(biens(p).map((b: Obj) => [b.label, b.category, b.date, b.amount, b.years])).toEqual([['Camionnette blanche', 'transport', '2023-03-15', 62000, 5]]);
    expect([p.comparaison.au, p.comparaison.ecarts]).toEqual(['2025-12-31', []]);
    // Les familles proposées dans Excel sont celles que la lecture reconnaît.
    expect(m.colonnes[1].valeurs.map((v: string) => B.familleEcrite(v))).toEqual(C.DEFAULT_ASSET_CLASSES.map(([k]: [string]) => k));
  });
  it('un tableau au hasard finit toujours, chaque ligne a son état, et ce qui entre fait le total annoncé', () => {
    let graine = 515; const h = (n: number) => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine % n; }, un = <X>(l: X[]) => l[h(l.length)] as X;
    const TITRES = ['Désignation', 'Bien', 'Compte', 'Famille', 'Date', 'Date d\'achat', 'Valeur', 'V.O', 'Durée', 'Taux', 'Amort. cumulés', 'VNC', 'Valeur résiduelle', 'Fournisseur', 'Date de cession', 'Notes', '2025', ''];
    const CASES = ['', '', 'Camion', 'Table', 'Total', 'À reporter', 'Matériel de transport', '2244', '221', '01/01/2020', '2019', '03/2021', '31/02/2020', '15/03/98', '1 200,500', '900', '0', '-5', '(12)', '5 ans', '60 mois', '20 %', '0,2', '33%', '300 €', '—', 'x', '1,200.500', '%', '««'];
    const debut = Date.now();
    for (let i = 0; i < 1500; i++) {
      const l = 1 + h(8), rows = Array.from({ length: h(12) }, () => Array.from({ length: l }, () => un(CASES))); if (h(3)) rows.unshift(Array.from({ length: l }, () => un(TITRES)));
      const p = plan(rows, h(4) ? {} : { depuis: un(['', '2024-01-01', '2027-01-01']), semblables: !h(2) }, dossier({ assets: h(2) ? [{ id: 'a', label: 'Camion', date: '2020-01-01', amount: 900, years: 5 }] : [], closedUntil: h(3) ? '' : '2026-06-30' }));
      expect(new Set(p.lignes.map((x: Obj) => x.n)).size, `tour ${i}`).toBe(p.lignes.length);
      expect(p.rangees.length, `tour ${i}`).toBe(p.lignes.length);
      expect(Math.abs(p.entre.reduce((s: number, x: Obj) => s + x.bien.amount, 0) - p.total), `tour ${i}`).toBeLessThan(0.001);
      p.entre.forEach((x: Obj) => { expect([x.bien.years > 0, x.bien.amount > 0, !!x.bien.category, x.bien.date <= T, C.assetSchedule(x.bien).length > 0], `tour ${i}, ligne ${x.n}`).toEqual([true, true, true, true, true]); });
    }
    expect(Date.now() - debut).toBeLessThan(30_000);
  });
  it('mille cinq cents biens se lisent en une seconde', () => {
    const rows = [TITRES_LONGS, ...Array.from({ length: 1500 }, (_, i) => [`Chaise ${i}`, 'Mobilier', '01/02/2024', 100 + i, '10 %', ''])], d = dossier({ assets: Array.from({ length: 1500 }, (_, i) => ({ id: `a${i}`, label: `Table ${i}`, date: '2023-01-01', amount: 5000 + i, years: 5 })) });
    const t = Date.now(), p = plan(rows, {}, d);
    expect([p.entre.length, Date.now() - t < 4000]).toEqual([1500, true]);
  });
});
const TITRES_LONGS = ['Désignation', 'Famille', 'Date', 'Valeur', 'Taux', 'Notes'];
