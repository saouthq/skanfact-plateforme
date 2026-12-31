// « Importer avec l'IA » (Skander, 15/12/2026 ; serveur/achats/import-ia.ts). Aucun appel réel ne part d'un test : l'IA
// est jouée par un essai. Ce que le serveur garantit :
//   - un classeur s'ouvre ICI ; l'IA reçoit sa grille et rend un plan (quel onglet, quelles lignes, quelle colonne) ; les
//     VALEURS se prennent dans les cases, jamais dans la réponse de l'IA ;
//   - un montant écrit à la main se lit au millime (« 1 200,500 », « (45,000) », « 1.234,56 ») ou se dit illisible ;
//   - deux chemins, un chiffre : chaque ligne se recompte (HT + TVA + timbre = TTC), et le total se compare à celui que le
//     classeur porte lui-même ; un écart se dit ;
//   - une photo ou un PDF de tableau se lit par l'IA, et se recompte de même ;
//   - les portes de la lecture d'une facture valent ici : l'accord pour CE fichier, l'IA non coupée, une place de lecture ;
//     chaque import se note au relevé, sans rien de ce qui a été lu.

import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { appelImportAnthropic, appliquerPlan, CONSIGNE_PLAN, jourDe, millimesDe, propositionDuDocument, SCHEMA_PLAN, type AppelImport, type LignesIA, type PlanIA } from '../../serveur/achats/import-ia.ts';
import { routesAchats } from '../../serveur/achats/routes.ts';
import type { SecoursClasseur } from '../../serveur/achats/secours-classeur.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { lireClasseur } from '../../serveur/import/classeur.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { rendreTout } from '../../textes/index.ts';
import { zip } from '../classeur.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import path from 'node:path';

const texte = (x: unknown) => String(typeof x === 'string' ? x : rendreTout(x, 'fr')).replace(/[\u00a0\u202f]/g, ' ');
// (1.390.300) Les doutes et les remarques sont des textes du catalogue : rendus en français, comme la réponse du serveur.
const rendu = <T>(x: T): T => JSON.parse(JSON.stringify(rendreTout(x, 'fr')).replace(/[\u00a0\u202f]/g, ' ')) as T;

// Le registre d'achats d'Amira, tel qu'elle le tient dans Excel : une ligne de titres, quatre achats (dont un avoir et une
// ligne masquée), une ligne « Total » en formule. Les montants ont le bruit du binaire d'Excel.
const WB = '<workbook xmlns:r="r"><sheets><sheet name="Achats 2026" sheetId="1" r:id="rId1"/></sheets></workbook>';
const RELS = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>';
const STYLES = '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>';
const t = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
const n = (ref: string, v: string, s = 0) => `<c r="${ref}"${s ? ` s="${s}"` : ''}><v>${v}</v></c>`;
const FEUILLE = `<worksheet><sheetData>
  <row r="1">${t('A1', 'Date')}${t('B1', 'Fournisseur')}${t('C1', 'N°')}${t('D1', 'HT')}${t('E1', 'TVA')}${t('F1', 'TTC')}${t('G1', 'Payé')}</row>
  <row r="2">${n('A2', '46296', 1)}${t('B2', 'STE GLOBAL QUINCAILLERIE')}${t('C2', 'FA-881')}${n('D2', '225.02')}${n('E2', '42.756')}${n('F2', '267.77600000000001')}${t('G2', 'oui')}</row>
  <row r="3">${n('A3', '46299', 1)}${t('B3', 'LE GLACON')}${t('C3', 'AV-12')}${n('D3', '-100')}${n('E3', '-19')}${n('F3', '-119')}${t('G3', 'non')}</row>
  <row r="4" hidden="1">${n('A4', '46300', 1)}${t('B4', 'SKA DISTRIBUTION')}${t('C4', '559')}${n('D4', '55.67')}${n('E4', '3.897')}${n('F4', '60.567')}${t('G4', '12/10/2026')}</row>
  <row r="5">${t('A5', '05/10/2026')}${t('B5', 'FONTANA EVENTS')}${t('C5', 'F 2026/77')}${t('D5', '9 379,890')}${t('E5', '1 782,179')}${t('F5', '11 162,069')}</row>
  <row r="7">${t('B7', 'Total')}<c r="F7"><f>SUM(F2:F5)</f><v>11371.412</v></c></row>
</sheetData></worksheet>`;
const registre = () => zip({ 'xl/workbook.xml': WB, 'xl/_rels/workbook.xml.rels': RELS, 'xl/styles.xml': STYLES, 'xl/worksheets/sheet1.xml': FEUILLE });
const COLONNES = { date: 'A', fournisseur: 'B', matricule: '', numero: 'C', objet: '', ht: 'D', tva: 'E', timbre: '', ttc: 'F', paye: 'G', echeance: '' };
const ONGLET = { nom: 'Achats 2026', premiereLigne: 2, derniereLigne: 5, lignesExclues: [] as number[], colonnes: COLONNES };
const PLAN: PlanIA = { nature: 'achats', vu: 'un registre de 4 achats d\'octobre 2026', onglets: [ONGLET], caseDuTotal: 'Achats 2026!F7', remarques: ['La ligne 4 est masquée dans le classeur.'] };

describe('les valeurs lues ici', () => {
  it('un montant écrit à la main se lit au millime, ou se dit illisible', () => {
    const lus = ['1 200,500', '-225,02', '1.234,56', '1,234.56', '(45,000)', '12 500 DT', '9379.89', '1.234.567', '7', '12,5', '1,2345', 'douze', '1.2.3', ''].map((s) => millimesDe(s));
    expect(lus.map((v) => (v == null ? null : String(v)))).toEqual(['1200500', '-225020', '1234560', '1234560', '-45000', '12500000', '9379890', '1234567000', '7000', '12500', null, null, null, null]);
  });
  it('une date se lit le jour d\'abord (l\'usage tunisien), et n\'existe que si le jour existe', () => {
    expect(['05/10/2026', '5-10-26', '2026-10-05', '31/02/2026', '10/2026', '05.10.2026'].map(jourDe)).toEqual(['2026-10-05', '2026-10-05', '2026-10-05', null, null, '2026-10-05']);
  });
});

describe('le plan de l\'IA appliqué au classeur', () => {
  it('les valeurs viennent des cases ; le total se compare à celui que le classeur porte lui-même', () => {
    const p = rendu(appliquerPlan(lireClasseur(registre()), PLAN));
    expect(p.moteur).toBe('classeur');
    expect(p.lignes.map((l) => [l.ou, l.date, l.fournisseur, l.numero, l.ht, l.tva, l.ttc, l.paye, l.payeLe, l.doutes])).toEqual([
      ['Achats 2026!2', '2026-10-01', 'STE GLOBAL QUINCAILLERIE', 'FA-881', '225.020', '42.756', '267.776', true, null, []],
      ['Achats 2026!3', '2026-10-04', 'LE GLACON', 'AV-12', '-100.000', '-19.000', '-119.000', false, null, []],
      ['Achats 2026!4', '2026-10-05', 'SKA DISTRIBUTION', '559', '55.670', '3.897', '59.567', true, '2026-10-12', ['le TTC (60,567) n\'est pas hors taxes + TVA (59,567)']].map((x, i) => (i === 6 ? '60.567' : x)),
      ['Achats 2026!5', '2026-10-05', 'FONTANA EVENTS', 'F 2026/77', '9379.890', '1782.179', '11162.069', null, null, []],
    ]);
    // 267,776 - 119 + 60,567 + 11 162,069 = 11 371,412 : la case F7 du classeur dit la même chose.
    expect(p.controle).toEqual({ lignes: 4, totalTtc: '11371.412', totalDuFichier: '11371.412', ecart: null, ou: 'Achats 2026!F7' });
    expect(p.remarques).toEqual(['La ligne 4 est masquée dans le classeur.']);
  });

  // (1.390.387) Sans colonne TTC, le serveur la refait du hors taxes : il dit que c'est lui, sinon « TTC = hors taxes » se
  // lirait comme une facture sans TVA.
  it('un TTC absent du classeur se refait du hors taxes, et se dit fait ici ; écrit, il se dit écrit', () => {
    const avec = (colonnes: Partial<typeof COLONNES>) => rendu(appliquerPlan(lireClasseur(registre()), { ...PLAN, onglets: [{ ...ONGLET, colonnes: { ...COLONNES, ...colonnes } }] })).lignes.map((l) => [l.ttc, l.ttcEcrit]);
    expect(avec({})[0]).toEqual(['267.776', true]);
    expect(avec({ ttc: '', tva: '' })[0]).toEqual(['225.020', false]);
  });

  it('une ligne oubliée par le plan se voit à l\'écart avec le total du classeur ; une colonne inventée ne lit rien', () => {
    const p = rendu(appliquerPlan(lireClasseur(registre()), { ...PLAN, onglets: [{ ...ONGLET, lignesExclues: [3], colonnes: { ...COLONNES, matricule: 'Z' } }] }));
    expect(p.controle).toMatchObject({ lignes: 3, totalTtc: '11490.412', totalDuFichier: '11371.412', ecart: '119.000' });
    expect(p.lignes.every((l) => l.matricule === '')).toBe(true);
    const ailleurs = rendu(appliquerPlan(lireClasseur(registre()), { ...PLAN, onglets: [{ ...ONGLET, nom: 'Feuil9' }] }));
    expect(ailleurs.lignes).toEqual([]);
    expect(ailleurs.remarques).toContain('L\'onglet « Feuil9 » que l\'IA a désigné n\'existe pas dans le fichier : il n\'est pas importé.');
  });

  it('(1.390.317) trois remarques de l\'IA au plus, celles du serveur en plus (essai réel sur dev)', () => {
    const cinq = ['Remarque 1.', 'Remarque 2.', 'Remarque 3.', 'Remarque 4.', 'Remarque 5.'];
    const doc = propositionDuDocument({ nature: 'achats', vu: 'une photo', totalImprime: '', remarques: cinq, lignes: [] });
    expect(doc.remarques).toEqual(cinq.slice(0, 3));
    const plan = appliquerPlan(lireClasseur(registre()), { ...PLAN, remarques: cinq, onglets: [ONGLET, { ...ONGLET, nom: 'Feuil9' }] });
    expect(plan.remarques.slice(0, 3)).toEqual(cinq.slice(0, 3));
    expect(plan.remarques).toHaveLength(4);
    expect(rendu(plan).remarques[3]).toContain('Feuil9');
  });

  it('une photo de tableau : les lignes de l\'IA se recomptent, et le total imprimé se compare', () => {
    const r: LignesIA = { nature: 'achats', vu: 'une photo d\'un cahier d\'achats', totalImprime: '1 000,000', remarques: [], lignes: [
      { date: '03/11/2026', fournisseur: 'Hanout Sfax', matricule: '', numero: '12', objet: 'farine', ht: '', tva: '', timbre: '', ttc: '400,500', paye: 'x', echeance: '' },
      { date: '2026-11-31', fournisseur: '', matricule: '', numero: '', objet: '', ht: '500', tva: '95', timbre: '1', ttc: '597', paye: 'peut-être', echeance: '' },
    ] };
    const p = rendu(propositionDuDocument(r));
    expect(p.lignes.map((l) => [l.date, l.ttc, l.paye, l.doutes])).toEqual([
      ['2026-11-03', '400.500', true, []],
      [null, '597.000', null, ['date illisible (« 2026-11-31 »)', 'payé ? (« peut-être »)', 'sans fournisseur', 'le TTC (597,000) n\'est pas hors taxes + TVA + timbre (596,000)']],
    ]);
    expect(p.controle).toEqual({ lignes: 2, totalTtc: '997.500', totalDuFichier: '1000.000', ecart: '-2.500', ou: 'le total imprimé' });
  });
});

describe('(1.390.297) une liste de fournisseurs, de clients ou d\'articles', () => {
  it('ses lignes désignées (avec leurs titres) partent à l\'import de la page, en texte de tableur, valeurs des cases', () => {
    const feuille = `<worksheet><sheetData>
      <row r="1">${t('A1', 'Mes fournisseurs 2026')}</row>
      <row r="3">${t('A3', 'Raison sociale')}${t('B3', 'Matricule')}${t('C3', 'Depuis')}${t('D3', 'Solde')}</row>
      <row r="4">${t('A4', 'Ben Ali; fils')}${t('B4', '1234567A/M/000')}${n('C4', '46296', 1)}${n('D4', '1250.5')}</row>
      <row r="5">${t('A5', 'Sous-total')}</row>
      <row r="6">${t('A6', 'Le Glaçon')}</row>
    </sheetData></worksheet>`;
    const c = lireClasseur(zip({ 'xl/workbook.xml': WB, 'xl/_rels/workbook.xml.rels': RELS, 'xl/styles.xml': STYLES, 'xl/worksheets/sheet1.xml': feuille }));
    const p = appliquerPlan(c, { nature: 'fournisseurs', vu: 'une liste de 2 fournisseurs', caseDuTotal: '', remarques: [],
      onglets: [{ ...ONGLET, premiereLigne: 4, derniereLigne: 6, lignesExclues: [5] }] });
    expect(p.lignes).toEqual([]);
    expect(p.texte).toBe('Raison sociale;Matricule;Depuis;Solde\n"Ben Ali; fils";1234567A/M/000;01/10/2026;1250,5\nLe Glaçon;;;');
  });
});

// (1.390.486 ; docs/achats.md) Le catalogue d'un fournisseur : l'IA dit la colonne de chaque champ, le serveur range les articles, et l'import du catalogue part de là.
// Avant, elle voyait « un catalogue » et rendait la grille telle quelle : deux cents articles du même nom, sans famille, leur référence perdue. Articles inventés.
describe('(1.390.486) un catalogue, rangé par ses colonnes', () => {
  const AUCUNE = Object.fromEntries(Object.keys(COLONNES).map((c) => [c, ''])) as typeof COLONNES;
  const RIEN = { designation: '', reference: '', codeBarres: '', description: '', famille: '', taille: '', couleur: '', unite: '', prixHt: '', prixTtc: '', cout: '', tva: '', quantite: '', seuil: '', emplacement: '' };
  const classeur = (feuilles: Record<string, string>) => {
    const noms = Object.keys(feuilles);
    return lireClasseur(zip({ 'xl/workbook.xml': `<workbook xmlns:r="r"><sheets>${noms.map((x, i) => `<sheet name="${x}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`, 'xl/styles.xml': STYLES,
      'xl/_rels/workbook.xml.rels': `<Relationships>${noms.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
      ...Object.fromEntries(noms.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, `<worksheet><sheetData>${feuilles[x]}</sheetData></worksheet>`])) }));
  };
  const plan = (onglets: Partial<PlanIA['onglets'][number]>[]): PlanIA => ({ nature: 'articles', vu: 'un catalogue', caseDuTotal: '', remarques: [], onglets: onglets.map((o) => ({ nom: 'Tarif', premiereLigne: 1, derniereLigne: 99, lignesExclues: [], colonnes: AUCUNE, ...o })) });
  const C = ecranDeLaPlateforme('core.js') as { planImport: (type: string, texte: string, data: unknown, company: unknown, choix?: unknown) => { nouveaux: number; colonnes: string[]; lignes: { statut: string; objet: Record<string, unknown> }[] } };
  const CO = { currency: 'DT', regimeTva: 'reel', regime: 'reel', country: 'Tunisie' };
  // Ce que l'import du catalogue en fait, comme l'écran le lui donne.
  const importer = (x: { texte?: string; champs?: string[]; entete?: boolean }) => C.planImport('catalogue', x.texte ?? '', { clients: [], suppliers: [], catalog: [], company: CO }, CO, { champs: x.champs, entete: x.entete });
  const TARIF = `<row r="1">${t('A1', 'TARIF 2027')}</row><row r="2">${t('A2', 'N')}${t('B2', 'Genre')}${t('C2', 'Marque')}${t('D2', 'Mod. usine')}${t('E2', 'Gencod')}${t('F2', 'Teinte')}${t('G2', 'P.V.')}${t('H2', 'P.A $')}</row>
    <row r="3">${t('B3', 'LUMINAIRES')}</row>
    <row r="4">${n('A4', '1')}${t('B4', 'Lanterne')}${t('C4', 'Zina')}${t('D4', 'L-204')}${n('E4', '6191234567801')}${t('F4', 'Noir')}${n('G4', '45.5')}${n('H4', '9.2')}</row>
    <row r="5">${n('A5', '2')}${t('B5', 'Lanterne')}${t('C5', 'Zina')}${t('D5', 'L-205')}${n('E5', '6191234567802')}${t('F5', 'Noir')}${n('G5', '52')}${n('H5', '11')}</row>
    <row r="6">${t('B6', 'PLATEAUX')}</row>
    <row r="7">${n('A7', '3')}${t('B7', 'Plateau; cuivre')}${t('D7', 'P-11')}${n('E7', '6191234567803')}${n('G7', '30')}${n('H7', '6')}</row>
    <row r="8">${t('B8', 'Sous-total')}${n('G8', '127.5')}</row>`;

  it('chaque article prend son nom en deux colonnes, sa référence, son code-barres, sa teinte, son prix, et la famille du groupe au-dessus de lui', () => {
    const x = appliquerPlan(classeur({ Tarif: TARIF }), plan([{ premiereLigne: 3, derniereLigne: 8, lignesExclues: [8], lignesDeFamille: [3, 6],
      colonnesArticles: { ...RIEN, designation: 'B C', reference: 'D', codeBarres: 'E', couleur: 'F', prixHt: 'G' } }]));
    expect(x.texte).toBe(['Genre Marque;Mod. usine;Gencod;;Teinte;P.V.', 'Lanterne Zina;L-204;6191234567801;LUMINAIRES;Noir;45,5', 'Lanterne Zina;L-205;6191234567802;LUMINAIRES;Noir;52', '"Plateau; cuivre";P-11;6191234567803;PLATEAUX;;30'].join('\n'));
    expect([x.nature, x.lignes, x.champs, x.entete]).toEqual(['articles', [], ['label', 'code', 'code', 'famille', 'couleur', 'unitPrice'], true]);
    // L'import garde le code-barres pour la douchette, et la référence distingue les deux lanternes.
    const p = importer(x);
    expect(p.lignes.map((l) => [l.statut, l.objet.label, l.objet.code, l.objet.famille, l.objet.couleur ?? '', l.objet.unitPrice])).toEqual([
      ['nouveau', 'Lanterne Zina Noir L-204', '6191234567801', 'LUMINAIRES', 'Noir', 45.5], ['nouveau', 'Lanterne Zina Noir L-205', '6191234567802', 'LUMINAIRES', 'Noir', 52], ['nouveau', 'Plateau; cuivre', '6191234567803', 'PLATEAUX', '', 30]]);
  });

  it('la première famille, écrite au-dessus du premier article, compte, et ne passe pas pour les titres des colonnes', () => {
    // La vraie IA fait commencer les données au premier article (ligne 4) : le groupe de la ligne 3 est au-dessus.
    const x = appliquerPlan(classeur({ Tarif: TARIF }), plan([{ premiereLigne: 4, derniereLigne: 7, lignesDeFamille: [3, 6], colonnesArticles: { ...RIEN, designation: 'B', reference: 'D', prixHt: 'G' } }]));
    expect(x.texte).toBe(['Genre;Mod. usine;;P.V.', 'Lanterne;L-204;LUMINAIRES;45,5', 'Lanterne;L-205;LUMINAIRES;52', '"Plateau; cuivre";P-11;PLATEAUX;30'].join('\n'));
  });

  it('le magasin de chaque quantité suit : le même article dans deux magasins entre avec ses deux quantités (1.390.514)', () => {
    const f = `<row r="1">${t('A1', 'Produit')}${t('B1', 'Dispo')}${t('C1', 'Boutique')}</row><row r="2">${t('A2', 'Lanterne')}${n('B2', '12')}${t('C2', 'Tunis')}</row><row r="3">${t('A3', 'Lanterne')}${n('B3', '5')}${t('C3', 'Sfax')}</row>`;
    const x = appliquerPlan(classeur({ Tarif: f }), plan([{ premiereLigne: 2, derniereLigne: 3, colonnesArticles: { ...RIEN, designation: 'A', quantite: 'B', depot: 'C' } }])), p = importer(x);
    expect([x.champs, p.lignes.map((l) => [l.statut, l.objet.initialQty])]).toEqual([['label', 'initialQty', 'depot'], [['nouveau', 12], ['depot', 5]]]);
    // L'IA sait que ce champ existe : le schéma l'attend, et la consigne le dit.
    expect([JSON.stringify(SCHEMA_PLAN).includes('"depot"'), CONSIGNE_PLAN.includes('"depot" (le magasin ou le dépôt')]).toEqual([true, true]);
  });

  it('sans ligne de titres, les colonnes désignées suffisent ; deux colonnes de codes gardent chacune leur rôle', () => {
    const f = `<row r="1">${t('A1', 'Lanterne')}${t('B1', 'L-204')}${n('C1', '6191234567801')}</row><row r="2">${t('A2', 'Lanterne')}${t('B2', 'L-205')}${n('C2', '6191234567802')}</row>`;
    const deux = appliquerPlan(classeur({ Tarif: f }), plan([{ premiereLigne: 1, derniereLigne: 2, colonnesArticles: { ...RIEN, designation: 'A', reference: 'B', codeBarres: 'C' } }]));
    expect([deux.texte, deux.entete]).toEqual([';;EAN\nLanterne;L-204;6191234567801\nLanterne;L-205;6191234567802', true]);
    expect(importer(deux).lignes.map((l) => [l.objet.label, l.objet.code])).toEqual([['Lanterne L-204', '6191234567801'], ['Lanterne L-205', '6191234567802']]);
    const une = appliquerPlan(classeur({ Tarif: f }), plan([{ premiereLigne: 1, derniereLigne: 2, colonnesArticles: { ...RIEN, designation: 'A', reference: 'B' } }]));
    expect([une.texte, une.champs, une.entete]).toEqual(['Lanterne;L-204\nLanterne;L-205', ['label', 'code'], false]);
    expect(importer(une).lignes.map((l) => l.objet.label)).toEqual(['Lanterne L-204', 'Lanterne L-205']);
    // Rien que des références : c'est elles qui nomment les articles.
    const codes = appliquerPlan(classeur({ Tarif: f }), plan([{ premiereLigne: 1, derniereLigne: 2, colonnesArticles: { ...RIEN, reference: 'B' } }]));
    expect(importer(codes).lignes.map((l) => [l.objet.label, l.objet.code])).toEqual([['L-204', 'L-204'], ['L-205', 'L-205']]);
  });

  it('plusieurs onglets font un seul catalogue, l\'onglet pour famille ; « Feuil2 » n\'en est pas une ; un prix ne se prend que dans une colonne', () => {
    const f = (nom: string, ref: string) => `<row r="1">${t('A1', 'Article')}${t('B1', 'Réf')}${t('C1', 'Prix')}</row><row r="2">${t('A2', nom)}${t('B2', ref)}${n('C2', '12.5')}${n('D2', '14')}</row>`;
    const cols = { ...RIEN, designation: 'A', reference: 'B', prixHt: 'C D' };
    const x = appliquerPlan(classeur({ Lanternes: f('Zina', 'L-1'), Feuil2: f('Rim', 'P-1') }), plan([{ nom: 'Lanternes', premiereLigne: 2, derniereLigne: 2, colonnesArticles: cols }, { nom: 'Feuil2', premiereLigne: 2, derniereLigne: 2, colonnesArticles: cols }, { nom: 'Oublié', colonnesArticles: cols }]));
    expect(x.texte).toBe('Article;Réf;;Prix\nZina;L-1;Lanternes;12,5\nRim;P-1;;12,5');
    expect(x.remarques.map(texte).join(' ')).toMatch(/Oublié/);
  });

  it('un plan qui ne désigne ni nom ni référence rend la grille telle quelle, comme avant', () => {
    const x = appliquerPlan(classeur({ Tarif: TARIF }), plan([{ premiereLigne: 4, derniereLigne: 5, colonnesArticles: { ...RIEN, prixHt: 'G' } }]));
    expect([x.champs, x.texte?.split('\n').length]).toEqual([undefined, 3]);
  });

  it('une photo ou un PDF de catalogue rend ses articles : les champs qu\'il porte, une rangée par article', () => {
    const doc = (articles: LignesIA['articles']): LignesIA => ({ nature: 'articles', vu: 'un catalogue de 2 lanternes', lignes: [], articles, totalImprime: '', remarques: ['Les prix sont en euros : ils ne sont pas repris.'] });
    const x = propositionDuDocument(doc({ colonnes: ['reference', 'designation', 'famille', 'taille'], rangees: [['L-204', 'Lanterne\n  Zina', 'Luminaires', '40 cm'], ['L-205', 'Lanterne Zina', 'Luminaires', ''], ['', '', '', '']] }));
    expect(x).toMatchObject({ nature: 'articles', moteur: 'document', lignes: [], texte: 'Lanterne Zina;L-204;Luminaires;40 cm\nLanterne Zina;L-205;Luminaires;', champs: ['label', 'code', 'famille', 'taille'], entete: false, remarques: ['Les prix sont en euros : ils ne sont pas repris.'] });
    expect(importer(x).lignes.map((l) => [l.objet.label, l.objet.code, l.objet.famille])).toEqual([['Lanterne Zina 40 cm', 'L-204', 'Luminaires'], ['Lanterne Zina', 'L-205', 'Luminaires']]);
    // Rien de lu : l'écran le dit, il n'ouvre pas un import vide.
    expect(propositionDuDocument(doc({ colonnes: [], rangees: [] })).texte).toBeUndefined();
  });

  it('la longueur du fichier se dit : un seul achat dans une longue feuille est sans doute une facture', () => {
    const x = appliquerPlan(lireClasseur(registre()), PLAN);
    expect([x.rangees, x.lignes.length]).toEqual([6, 4]);
  });
});

describe('l\'appel à l\'IA', () => {
  it('le classeur part en grille, la réponse arrive en continu, à la forme imposée', async () => {
    let corps: Record<string, unknown> = {};
    const faux: typeof fetch = async (_url, init) => {
      corps = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const ev = (type: string, data: Record<string, unknown>) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
      return new Response([
        ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'essai', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }),
        ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
        ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify(PLAN) } }),
        ev('content_block_stop', { index: 0 }),
        ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } }),
        ev('message_stop', {}),
      ].join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    const appel = appelImportAnthropic('cle', 'claude-opus-5-5', { fetch: faux, nouvellesTentatives: 0 });
    const { planDuClasseur } = await import('../../serveur/achats/import-ia.ts');
    const plan = await planDuClasseur(appel, lireClasseur(registre()));
    expect(plan.caseDuTotal).toBe('Achats 2026!F7');
    expect(Object.keys(corps).sort()).toEqual(['fallbacks', 'max_tokens', 'messages', 'model', 'output_config', 'stream', 'system']);
    expect(corps).toMatchObject({ model: 'claude-opus-5-5', stream: true, max_tokens: 64_000, output_config: { effort: 'medium', format: { type: 'json_schema' } } });
    const envoye = JSON.stringify(corps.messages);
    expect(envoye).toContain('2 | A2 date 2026-10-01 | B2 texte «STE GLOBAL QUINCAILLERIE» | C2 texte «FA-881» | D2 nombre 225.02');
    expect(envoye).toContain('4 (masquée)');
  });
});

// ── Le serveur ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
type Reponse = { statut: number; corps: Record<string, unknown> };
const apps: FastifyInstance[] = [];
async function serveur(importIA: AppelImport | null, secoursClasseur: SecoursClasseur | null = null) {
  const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, importIA, secoursClasseur };
  const app = creerApp(ctx, [...routesSocle(ctx), ...routesAchats(ctx), ...routesV10(ctx)]);
  await app.ready();
  apps.push(app);
  return async (methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> => {
    const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
    return { statut: r.statusCode, corps: r.json() };
  };
}
async function amira(appeler: Awaited<ReturnType<typeof serveur>>) {
  const email = `amira-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: 'Amira', motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  const ent = String((await appeler('POST', '/entreprises', jeton, { raisonSociale: 'Quincaillerie Amira' })).corps.id);
  return { ent, importer: (fichier: Buffer, nom: string, ia?: boolean) => appeler('POST', `/entreprises/${ent}/achats/import-ia`, jeton, { nom, contenu: fichier.toString('base64'), ...(ia === undefined ? {} : { ia }) }) };
}

beforeAll(async () => { await admin.connect(); declarerGestesAchats(); declarerGestesVentes(); });
afterAll(async () => { for (const a of apps) await a.close(); await admin.end(); await pool.end(); });

describe('importer avec l\'IA, sur le serveur', () => {
  const plan = (vus: string[]): AppelImport => async (r) => { vus.push(JSON.stringify(r.contenu)); return { stop_reason: 'end_turn', modele: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify(PLAN) }] }; };

  it('le registre Excel d\'Amira devient une proposition recomptée ; l\'import se note au relevé, sans rien de ce qui a été lu', async () => {
    const vus: string[] = [];
    const a = await amira(await serveur(plan(vus)));
    // Sans son accord pour ce fichier, rien ne part.
    const sans = await a.importer(registre(), 'achats-octobre.xlsx');
    expect(sans.statut).toBe(409);
    expect(vus).toHaveLength(0);
    const r = await a.importer(registre(), 'achats-octobre.xlsx', true);
    expect(r.statut).toBe(200);
    expect(r.corps).toMatchObject({ nature: 'achats', moteur: 'classeur', controle: { lignes: 4, totalTtc: '11371.412', ecart: null } });
    expect(vus).toHaveLength(1);
    expect(vus[0]).toContain('STE GLOBAL QUINCAILLERIE');
    const notes = (await admin.query('select depuis, issue, modele, sorte from plateforme.lecture_ia where entreprise = $1', [a.ent])).rows;
    expect(notes).toEqual([{ depuis: 'import', issue: 'lue', modele: 'claude-opus-5-5', sorte: 'xlsx' }]);
  });

  it('une photo de tableau part telle quelle ; un .xls se refuse en disant le geste qui marche ; un fichier vide aussi', async () => {
    const vus: string[] = [];
    const doc: LignesIA = { nature: 'achats', vu: 'une photo de cahier', lignes: [], totalImprime: '', remarques: [] };
    const a = await amira(await serveur(async (r) => { vus.push(JSON.stringify(r.contenu)); return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(doc) }] }; }));
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const r = await a.importer(png, 'cahier.png', true);
    expect(r.statut).toBe(200);
    expect(r.corps).toMatchObject({ moteur: 'document', vu: 'une photo de cahier' });
    expect(vus[0]).toContain('"type":"image"');
    const xls = await a.importer(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), 'vieux.xls', true);
    expect(xls.statut).toBe(422);
    expect(texte(xls.corps.motif)).toMatch(/^« vieux\.xls » est un classeur Excel de l'ancien format \(\.xls\), que SkanFact n'ouvre pas encore : rien n'a été lu\. Dans Excel : Fichier › Enregistrer sous…/);
    const vide = await a.importer(Buffer.from('\n;;\n'), 'vide.csv', true);
    expect(vide.statut).toBe(422);
    expect(vus).toHaveLength(1);
  });

  it('(1.390.296) un ancien .xls s\'ouvre par le second système, puis suit le même chemin : plan, cases, recomptage', async () => {
    const ouverts: string[] = [];
    const secours: SecoursClasseur = async (_f, ext, suivi) => { ouverts.push(ext); if (suivi) suivi.modele = 'claude-opus-5-5'; return lireClasseur(registre()); };
    const a = await amira(await serveur(plan([]), secours));
    const r = await a.importer(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), 'vieux.xls', true);
    expect(r.statut).toBe(200);
    expect(ouverts).toEqual(['xls']);
    expect((r.corps.remarques as string[])[0]).toBe('Ton fichier (un classeur Excel de l\'ancien format) a été ouvert par le second système, chez Anthropic, puis effacé de chez eux.');
    expect(r.corps).toMatchObject({ nature: 'achats', moteur: 'classeur', controle: { lignes: 4, totalTtc: '11371.412', ecart: null } });
    expect((await admin.query('select issue, sorte from plateforme.lecture_ia where entreprise = $1', [a.ent])).rows).toEqual([{ issue: 'lue', sorte: 'secours' }]);
    // Un ZIP protégé par un mot de passe ne part pas au secours : il ne s'ouvrirait pas mieux là-bas.
    const protege = zip({ 'xl/workbook.xml': '<workbook/>' });
    protege.writeUInt16LE(1, protege.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 8);
    expect((await a.importer(protege, 'secret.xlsx', true)).statut).toBe(422);
    expect(ouverts).toEqual(['xls']);
  });

  it('l\'IA surchargée : la phrase le dit, l\'échec se note', async () => {
    const a = await amira(await serveur(async () => { const { default: Anthropic } = await import('@anthropic-ai/sdk'); throw new Anthropic.APIError(undefined, undefined, 'Overloaded', undefined, 'overloaded_error'); }));
    const r = await a.importer(registre(), 'achats.xlsx', true);
    expect(r.statut).toBe(503);
    expect(texte(r.corps.motif)).toMatch(/^L'IA de Claude est très demandée en ce moment et n'a pas pu lire « achats\.xlsx » : rien n'a été importé\. Réessaie dans une minute/);
    expect((await admin.query('select issue from plateforme.lecture_ia where entreprise = $1', [a.ent])).rows).toEqual([{ issue: 'surcharge' }]);
  });
});
