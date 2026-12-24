// La liasse fiscale : le bilan, l'état de résultat, les flux de trésorerie et le résultat fiscal d'un exercice, rangés dans les lignes
// de l'administration, et les fichiers à déposer (docs/cabinet.md, « La liasse en fichiers »).
//
// Source lue le 24/12/2026 : le cahier technique et les schémas publiés par jibaya.tn (décembre 2023), et la nomenclature des comptes
// du système comptable des entreprises (NCT 01). À VÉRIFIER au premier dépôt réel : l'unité (écrite ici en millimes, comme les autres
// fichiers de l'administration ; le cahier ne la dit pas) et `VersionDocument`, que rien ne définit.
//
// Cinq règles :
//   1. Un compte va dans UNE ligne, par son numéro, son sens, et son nom quand notre plan et la nomenclature donnent deux sens au même
//      numéro. Ce qui n'a pas de ligne sort dans `orphelins`, avec son montant : jamais un compte ne disparaît.
//   2. Deux chemins, un chiffre : le résultat des comptes de gestion est celui de l'état de résultat, et l'actif égale le passif.
//   3. Les totaux sont ceux du schéma officiel, calculés, jamais saisis.
//   4. Une case que le schéma veut positive et qui ne l'est pas empêche le fichier, et se nomme.
//   5. L'exercice précédent vient des livres. S'il n'y est pas, il manque : rien ne s'invente.
//
// À VÉRIFIER avec un comptable : un tiers se range par le solde de son COMPTE, comme dans la liasse à l'écran (la norme demande de ne
// pas compenser un client débiteur avec un client créditeur du même compte) ; les plus et moins-values de cession se compensent sur
// l'année.
//
// Pur : il ne lit ni la base ni les règles. Montants en millimes ; un solde est un débit moins un crédit.

import { matriculeCanonique } from '../commun/matricule.ts';
import { ACTIF, FISCAL, FLUX, PASSIF, RESULTAT, type LigneDuCadre } from './liasse-cadre.ts';
import { texteTej } from './tej.ts';

export type Compte = { compte: string; nom: string; solde: bigint };   // `nom` : celui que son cabinet lui a donné, ou rien
export type Mouvement = { ecriture: string; compte: string; montant: bigint };   // débit moins crédit, hors à-nouveaux
export type Retraitement = { nature: 'reintegration' | 'deduction' | 'deficit' | 'amortissement'; montant: bigint };
export type Exercice = {
  comptes: Compte[];              // les soldes à la clôture
  ouverture: Compte[];            // ceux des à-nouveaux
  mouvements: Mouvement[];        // les écritures de l'année sur les immobilisations (2) et les emprunts (16, 17, 50)
  amortis: { compte: string; montant: bigint }[];   // l'amortissement cumulé de chaque compte d'immobilisation, quand les écritures le disent
  retraitements: Retraitement[];
};
type Etat = 'A' | 'M' | 'P' | 'R';   // l'actif brut, ses amortissements et provisions, le passif, l'état de résultat

// ---------- où va un compte ----------
// « débit|crédit » quand le sens du solde décide. Le plus long numéro l'emporte.
const PLACES = new Map(`
10 P2 / 11 P3 / 12 P5 / 13 P5 / 14 P4 / 15 P30 / 151 P23 / 152 P24 / 153 P25 / 154 P26 / 155 P27 / 156 P28 / 157 P29 / 158 P30
16 P18 / 161 P11 / 162 P12 / 163 P13 / 164 P14 / 165 P15 / 166 P16 / 167 P17 / 168 P18 / 17 P16 / 18 P21 / 185 P20
20 A9 / 21 A9 / 211 A4 / 212 A5 / 213 A6 / 214 A7 / 216 A8 / 218 A9 / 22 A17 / 221 A13 / 222 A14 / 223 A15 / 224 A16 / 228 A17
23 A18 / 231 A10 / 232 A18 / 237 A11 / 238 A19 / 24 A20 / 25 A22 / 251 A22 / 256 A22 / 257 A23 / 258 A24 / 259 A25
26 A29 / 261 A26 / 262 A27 / 264 A29 / 265 A28 / 266 A29 / 269 A26 / 27 A33 / 271 A32 / 272 A33 / 273 A34 / 275 A35 / 278 A33
31 A38 / 32 A39 / 33 A40 / 34 A41 / 35 A42 / 37 A43
40 A51|P33 / 401 A51|P33 / 403 A51|P34 / 404 A51|P35 / 405 A51|P36 / 408 A51|P37 / 409 A51|P33
41 A45|P39 / 411 A45|P39 / 413 A46|P39 / 416 A47|P39 / 417 A48|P39 / 418 A49|P39 / 419 A45|P39
42 A52|P40 / 43 A53|P41 / 44 A54|P42 / 45 A55|P43 / 46 A56|P44 / 47 A57|P45 / 48 A57|P46
50 A61|P48 / 507 A61|P49 / 508 A61|P50 / 51 A60|P48 / 52 A61|P48 / 53 A65|P51 / 54 A66|P51 / 55 A62|P51 / 58 A65|P51
60 R56 / 601 R30 / 602 R31 / 603 R28 / 6031 R34 / 6032 R35 / 6037 R28 / 604 R54 / 605 R55 / 606 R56 / 607 R26 / 608 R56
609 R27 / 6091 R32 / 6092 R33 / 6094 R54 / 6095 R55 / 6096 R56 / 6097 R27 / 6098 R27
61 R57 / 62 R58 / 63 R59 / 636 R73 / 637 R75 / 64 R37 / 642 R38 / 643 R39 / 644 R40 / 645 R41 / 646 R42 / 647 R43 / 648 R44 / 649 R45
65 R63 / 66 R60 / 67 R83 / 68 R47 / 6812 R48 / 6815 R49 / 6816 R50 / 6817 R51 / 6818 R52 / 686 R64 / 69 R78 / 695 R79
70 R11 / 701 R7 / 702 R8 / 703 R9 / 704 R10 / 705 R11 / 706 R12 / 707 R4 / 708 R12 / 709 R13 / 7097 R5
71 R24 / 7133 R22 / 7134 R23 / 7135 R24 / 72 R14 / 73 R16 / 736 R70 / 737 R71 / 74 R17 / 75 R66 / 77 R82 / 78 R18 / 786 R67 / 79 R19 / 796 R68
`.trim().split(/[/\n]/).map((x) => x.trim().split(' ') as [string, string]));

// Les numéros auxquels notre plan (compta-1.js, PLAN_COMPTABLE) ne donne pas le sens de la nomenclature : le NOM du compte tranche. Un
// compte sans nom est de notre plan ; « liaison » (17), lui, n'en est pas : seul un cabinet l'écrit.
const PAR_LE_NOM: readonly [prefixe: string, nom: RegExp, place: string][] = [
  ['46', /divers|^$/i, 'A55|P43'], ['47', /attente|transitoire|^$/i, 'A56|P44'], ['48', /r[ée]gularisation|constat|^$/i, 'A57|P45'],
  ['608', /accessoire|^$/i, 'R26'], ['645', /social|cnss|patronal|^$/i, 'R43'], ['706', /prestation|service|[ée]tude|honoraire|^$/i, 'R11'],
  ['675', /cession|c[ée]d[ée]|^$/i, 'cession'], ['775', /cession|c[ée]d[ée]|^$/i, 'cession'], ['17', /liaison/i, 'P21'],
];
// Les lignes de l'état de résultat qu'un CRÉDIT augmente : les produits, et les rabais obtenus.
const AU_CREDIT = new Set([4, 7, 8, 9, 10, 11, 12, 14, 16, 17, 18, 19, 27, 32, 33, 66, 67, 68, 70, 71, 82]);
// Un amortissement ou une provision écrit sur un compte général : les lignes d'actif entre lesquelles il se partage.
const FAMILLES: Readonly<Record<string, readonly [number, number]>> = {
  28: [4, 20], 281: [4, 11], 282: [13, 20], 29: [4, 30], 291: [4, 11], 292: [13, 20], 39: [38, 43],
};
const NUMERO = /^[1-7]\d*$/;

const parPrefixe = (compte: string): string | undefined => {
  for (let i = compte.length; i >= 2; i--) { const p = PLACES.get(compte.slice(0, i)); if (p) return p; }
  return undefined;
};
const placeDe = (compte: string, nom: string, solde: bigint): string | undefined => {
  const p = PAR_LE_NOM.find(([d, mot]) => compte.startsWith(d) && mot.test(nom))?.[2] ?? parPrefixe(compte);
  return p?.includes('|') ? p.split('|')[solde > 0n ? 0 : 1] : p;
};
// La ligne d'actif d'un compte d'immobilisation, de stock ou de placement ; 0 : aucune.
const ligneDActif = (compte: string): number => { const p = parPrefixe(compte)?.split('|')[0] ?? ''; return p.startsWith('A') ? Number(p.slice(1)) : 0; };

export type Detail = { compte: string; nom: string; montant: bigint };
export type Range = {
  cases: Map<string, bigint>; details: Map<string, Detail[]>;
  orphelins: Compte[]; aRepartir: Detail[];   // un amortissement que rien ne permet de partager entre deux lignes
  resultat: bigint; impot: bigint;            // le résultat des comptes de gestion, et l'impôt sur les bénéfices qu'il porte
};

export function ranger(comptes: readonly Compte[], amortis: Exercice['amortis'] = []): Range {
  const r: Range = { cases: new Map(), details: new Map(), orphelins: [], aRepartir: [], resultat: 0n, impot: 0n };
  const poser = (etat: Etat, ligne: number, c: Compte, montant: bigint) => {
    const k = `${etat}${ligne}`;
    r.cases.set(k, (r.cases.get(k) ?? 0n) + montant);
    r.details.set(k, [...(r.details.get(k) ?? []), { compte: c.compte, nom: c.nom, montant }]);
  };
  const vivants = comptes.filter((c) => c.solde !== 0n), cessions: Compte[] = [], correcteurs: Compte[] = [];
  let douteux = false;
  for (const c of vivants) {
    if (!NUMERO.test(c.compte)) { r.orphelins.push(c); continue; }
    if (/^[67]/.test(c.compte)) { r.resultat -= c.solde; if (c.compte.startsWith('69')) r.impot += c.solde; }
    if (/^([235]9|28|49)/.test(c.compte)) { correcteurs.push(c); continue; }
    const place = placeDe(c.compte, c.nom, c.solde);
    if (!place) { r.orphelins.push(c); continue; }
    if (place === 'cession') { cessions.push(c); continue; }
    const etat = place[0] as Etat, ligne = Number(place.slice(1));
    if (place === 'A47') douteux = true;
    poser(etat, ligne, c, etat === 'A' ? c.solde : etat === 'P' ? -c.solde : AU_CREDIT.has(ligne) ? -c.solde : c.solde);
  }
  // Le prix d'une cession et la valeur du bien cédé se compensent : la plus-value est un gain, la moins-value une perte.
  const plusValue = -cessions.reduce((s, c) => s + c.solde, 0n);
  for (const c of cessions) poser('R', plusValue >= 0n ? 70 : 73, c, plusValue >= 0n ? -c.solde : c.solde);
  // Un amortissement, une provision : en face de ce qu'il déprécie.
  for (const c of correcteurs) {
    const montant = -c.solde, court = c.compte.replace(/0+$/, ''), famille = FAMILLES[court];
    if (famille) {
      const [de, a] = famille, brutes = Array.from({ length: a - de + 1 }, (_, i) => de + i).filter((n) => (r.cases.get(`A${n}`) ?? 0n) > 0n);
      const connus = amortis.map((x) => ({ ligne: ligneDActif(x.compte), montant: x.montant })).filter((x) => x.ligne >= de && x.ligne <= a && x.montant);
      if (brutes.length === 1) poser('M', brutes[0] ?? de, c, montant);
      else if (connus.length && connus.reduce((s, x) => s + x.montant, 0n) === montant) for (const x of connus) poser('M', x.ligne, c, x.montant);
      else {
        // Rien ne dit entre quelles lignes : le total reste juste, la ligne se demande.
        r.aRepartir.push({ compte: c.compte, nom: c.nom, montant });
        poser('M', brutes.sort((x, y) => ((r.cases.get(`A${x}`) ?? 0n) > (r.cases.get(`A${y}`) ?? 0n) ? -1 : 1))[0] ?? de, c, montant);
      }
      continue;
    }
    const ligne = c.compte.startsWith('49') ? (c.compte.startsWith('494') ? 54 : /^49(1|$)/.test(court) ? (douteux ? 47 : 45) : 58)
      : court === '59' ? 61 : ligneDActif(c.compte[0] + c.compte.slice(2));
    if (ligne) poser('M', ligne, c, montant); else r.orphelins.push(c);
  }
  if (r.resultat) poser('P', 7, { compte: '', nom: '', solde: -r.resultat }, r.resultat);
  return r;
}

// ---------- les totaux du schéma ----------
function totaliser(cadre: readonly LigneDuCadre[], feuille: (n: number) => bigint): Map<number, bigint> {
  const par = new Map(cadre.map((l) => [l.numero, l])), faits = new Map<number, bigint>();
  const valeur = (n: number): bigint => {
    const deja = faits.get(n);
    if (deja !== undefined) return deja;
    const v = par.get(n)?.total?.reduce((s, c) => s + c.signe * valeur(c.numero), 0n) ?? feuille(n);
    faits.set(n, v);
    return v;
  };
  for (const l of cadre) valeur(l.numero);
  return faits;
}
type Bilan = { brut: Map<number, bigint>; corrige: Map<number, bigint>; net: Map<number, bigint>; passif: Map<number, bigint>; resultat: Map<number, bigint> };
function bilanDe(r: Range): Bilan {
  const de = (etat: Etat) => (n: number) => r.cases.get(`${etat}${n}`) ?? 0n;
  return {
    brut: totaliser(ACTIF, de('A')), corrige: totaliser(ACTIF, de('M')), net: totaliser(ACTIF, (n) => de('A')(n) - de('M')(n)),
    passif: totaliser(PASSIF, de('P')), resultat: totaliser(RESULTAT, de('R')),
  };
}

// ---------- les flux de trésorerie ----------
// Le « modèle autorisé » part du résultat. Ses lignes 2 à 9 suivent les formules imprimées dans le schéma, telles quelles ; la ligne 10
// porte ce qu'elles laissent (dotations financières, reprises, provisions déjà comptées avec les stocks et les créances, transferts de
// charges). `inexplique` est ce que cette liste ne justifie pas : zéro quand les écritures sont ordinaires.
export type Flux = { valeurs: Map<number, bigint>; inexplique: bigint };
export function fluxDe(cloture: Range, ouverture: Range, mouvements: readonly Mouvement[]): Flux {
  const f = bilanDe(cloture), d = bilanDe(ouverture);
  const actif = (n: number) => (f.net.get(n) ?? 0n) - (d.net.get(n) ?? 0n), brut = (n: number) => (f.brut.get(n) ?? 0n) - (d.brut.get(n) ?? 0n);
  const corrige = (n: number) => (f.corrige.get(n) ?? 0n) - (d.corrige.get(n) ?? 0n);
  const passif = (n: number) => (f.passif.get(n) ?? 0n) - (d.passif.get(n) ?? 0n), res = (n: number) => f.resultat.get(n) ?? 0n;
  // Ce qu'une même écriture sort et rentre dans un même groupe ne bouge pas la trésorerie (une mise en service, une échéance reclassée).
  const parEcriture = (groupe: RegExp) => {
    const nets = new Map<string, bigint>();
    for (const m of mouvements) if (groupe.test(m.compte)) nets.set(m.ecriture, (nets.get(m.ecriture) ?? 0n) + m.montant);
    return { nets, entrees: [...nets.values()].reduce((s, x) => (x > 0n ? s + x : s), 0n), sorties: [...nets.values()].reduce((s, x) => (x < 0n ? s - x : s), 0n) };
  };
  const biens = parEcriture(/^2[0-4]/), titres = parEcriture(/^2[56]/), reportes = parEcriture(/^27/), emprunts = parEcriture(/^(1[67]|50[56])/);
  // L'amortissement d'un bien cédé : le 28 ne se débite que là ; une provision (29), seulement dans l'écriture qui sort le bien.
  const repris = mouvements.reduce((s, m) => (m.montant > 0n && (m.compte.startsWith('28') || (m.compte.startsWith('29') && (biens.nets.get(m.ecriture) ?? 0n) < 0n)) ? s + m.montant : s), 0n);
  const tresorerie = (b: Bilan) => (b.net.get(64) ?? 0n) - (b.passif.get(51) ?? 0n);
  const capital = passif(2), distribue = -(passif(3) + passif(5) + (ouverture.resultat ? -ouverture.resultat : 0n));
  const v = new Map<number, bigint>([
    [2, cloture.resultat], [3, res(46)], [4, -actif(37)], [5, -actif(44)], [6, -actif(50)], [7, passif(32) + passif(38)], [8, res(73) - res(70)], [9, res(19)], [10, 0n],
    [12, -biens.entrees], [13, biens.sorties - repris + res(70) - res(73)], [14, -titres.entrees], [15, titres.sorties], [16, -reportes.entrees - brut(59)],
    [18, capital > 0n ? capital : 0n], [19, distribue > 0n ? -distribue : 0n], [20, emprunts.sorties], [21, -emprunts.entrees],
    [22, (capital < 0n ? capital : 0n) - (distribue < 0n ? distribue : 0n) + passif(4) + passif(10) + passif(48) - emprunts.sorties + emprunts.entrees + passif(19) + passif(49) + passif(50) + passif(52)],
    [23, 0n], [24, 0n], [26, tresorerie(d)],
  ]);
  const feuille = (n: number) => v.get(n) ?? 0n;
  const reste = tresorerie(f) - (totaliser(FLUX, feuille).get(27) ?? 0n);
  v.set(10, reste);
  return { valeurs: totaliser(FLUX, feuille), inexplique: reste - (res(64) - res(18) - res(67) - corrige(37) - corrige(44) - corrige(50) - res(19)) };
}

// ---------- le résultat fiscal ----------
export type Fiscal = {
  valeurs: Map<number, bigint>;
  impotReintegre: boolean;                          // une réintégration répétait l'impôt : la ligne 2 est déjà avant impôt
  resteDeficits: bigint; resteAmortissements: bigint;   // ce que le bénéfice n'a pas absorbé
};
export function fiscalDe(resultat: bigint, impot: bigint, retraitements: readonly Retraitement[]): Fiscal {
  const somme = (nature: Retraitement['nature']) => retraitements.reduce((s, r) => (r.nature === nature ? s + r.montant : s), 0n);
  const plafonner = (x: bigint, plafond: bigint) => (x < plafond ? x : plafond);
  const impotReintegre = impot > 0n && retraitements.some((r) => r.nature === 'reintegration' && r.montant === impot);
  const deficits = somme('deficit'), differes = somme('amortissement');
  const v = new Map<number, bigint>([[2, resultat + impot], [44, somme('reintegration') - (impotReintegre ? impot : 0n)], [53, somme('deduction')]]);
  const avant = (v.get(2) ?? 0n) + (v.get(44) ?? 0n) - (v.get(53) ?? 0n);
  let resteDeficits = deficits, resteAmortissements = differes;
  v.set(55, avant);
  if (avant < 0n) {
    v.set(102, avant).set(104, deficits).set(106, differes);
    resteDeficits = resteAmortissements = 0n;   // ils grossissent le déficit reportable (ligne 107)
  } else {
    const imputes = plafonner(deficits, avant), amortis = plafonner(differes, avant - imputes);
    v.set(56, avant).set(61, avant).set(63, avant).set(65, imputes).set(67, amortis).set(80, avant - imputes - amortis);
    resteDeficits -= imputes; resteAmortissements -= amortis;
  }
  const valeurs = totaliser(FISCAL, (n) => v.get(n) ?? 0n);
  return { valeurs: new Map([...valeurs, [55, avant]]), impotReintegre, resteDeficits, resteAmortissements };
}

// ---------- la liasse ----------
export type FormeLiasse = 'SC' | 'SP' | 'PP';   // société de capitaux, société de personnes, personne physique
export type Entete = { matricule: string; nom: string; activite: string; adresse: string; forme: FormeLiasse | null; annee: number; du: string; au: string };
export type CodeFormulaire = 'F6001' | 'F6002' | 'F6003' | 'F6004' | 'F6005';
export type LigneFormulaire = { numero: number; nom: string; total: boolean; valeurs: bigint[]; comptes: Detail[] };
export type Formulaire = { code: CodeFormulaire; lignes: LigneFormulaire[] };
export type Negatif = { formulaire: CodeFormulaire; code: string; nom: string; montant: bigint; comptes: Detail[] };
export type Precedent = 'livres' | 'premier' | 'manque' | 'non-reporte';
export type Liasse = {
  formulaires: Formulaire[];
  resultat: bigint; totalActif: bigint; totalPassif: bigint;
  orphelins: Compte[]; aRepartir: Detail[]; negatifs: Negatif[];
  // L'exercice d'avant : dans les livres ; il n'y en a pas (l'entreprise commence) ; il a eu lieu ailleurs ; il est là, mais les soldes
  // d'ouverture de celui-ci ne sont pas ceux de sa clôture (le schéma refuse une trésorerie d'ouverture qui n'est pas celle d'avant).
  precedent: Precedent;
  fluxInexplique: bigint; fiscal: Omit<Fiscal, 'valeurs'>;
};

const VIDE: Exercice = { comptes: [], ouverture: [], mouvements: [], amortis: [], retraitements: [] };
const bouge = (e: Exercice | null): e is Exercice => !!e && e.comptes.some((c) => c.solde !== 0n);
const CADRES: Record<CodeFormulaire, readonly LigneDuCadre[]> = { F6001: ACTIF, F6002: PASSIF, F6003: RESULTAT, F6004: FLUX, F6005: FISCAL };
const SUITE: Readonly<Record<CodeFormulaire, number>> = { F6001: 1000, F6002: 53, F6003: 89, F6004: 1000, F6005: 1000 };
// Le numéro officiel d'une case : l'actif a quatre colonnes (mille par colonne), les autres suivent avec l'exercice précédent.
export const codeDe = (formulaire: CodeFormulaire, numero: number, colonne: number): string =>
  `${formulaire}${String(numero + colonne * SUITE[formulaire]).padStart(4, '0')}`;

export function liasseDe(exercice: Exercice, avant: Exercice | null): Liasse {
  const reporte = exercice.ouverture.some((c) => c.solde !== 0n);
  const an = [exercice, bouge(avant) ? avant : VIDE].map((e) => {
    const range = ranger(e.comptes, e.amortis);
    return { range, bilan: bilanDe(range), flux: fluxDe(range, ranger(e.ouverture), e.mouvements), fiscal: fiscalDe(range.resultat, range.impot, e.retraitements) };
  });
  const [n, p] = an as [(typeof an)[0], (typeof an)[0]];
  const ouvert = bilanDe(ranger(exercice.ouverture, avant?.amortis)), repris = n.flux.valeurs.get(26) === p.flux.valeurs.get(27) && ouvert.net.get(68) === p.bilan.net.get(68);
  const precedent: Precedent = bouge(avant) ? (reporte && repris ? 'livres' : 'non-reporte') : reporte ? 'manque' : 'premier';
  const comptesDe = (...cles: string[]) => cles.flatMap((k) => n.range.details.get(k) ?? []).filter((d) => d.compte);
  const formulaire = (code: CodeFormulaire, colonnes: Map<number, bigint>[], etats: Etat[] = []): Formulaire => ({
    code, lignes: CADRES[code].map((l) => ({
      numero: l.numero, nom: l.nom, total: !!l.total, valeurs: colonnes.map((c) => c.get(l.numero) ?? 0n), comptes: l.total ? [] : comptesDe(...etats.map((e) => `${e}${l.numero}`)),
    })),
  });
  const formulaires = [
    formulaire('F6001', [n.bilan.brut, n.bilan.corrige, n.bilan.net, p.bilan.net], ['A', 'M']),
    formulaire('F6002', [n.bilan.passif, p.bilan.passif], ['P']),
    formulaire('F6003', [n.bilan.resultat, p.bilan.resultat], ['R']),
    formulaire('F6004', [n.flux.valeurs, p.flux.valeurs]),
    formulaire('F6005', [n.fiscal.valeurs, p.fiscal.valeurs]),
  ];
  const negatifs = formulaires.flatMap((f) => {
    const libres = new Set(CADRES[f.code].filter((l) => l.negatif).map((l) => l.numero));
    return f.lignes.filter((l) => !libres.has(l.numero)).flatMap((l) => l.valeurs.map((montant, i): Negatif => (
      { formulaire: f.code, code: codeDe(f.code, l.numero, i), nom: l.nom, montant, comptes: l.comptes })).filter((x) => x.montant < 0n));
  });
  return {
    formulaires, resultat: n.range.resultat, totalActif: n.bilan.net.get(68) ?? 0n, totalPassif: n.bilan.passif.get(53) ?? 0n,
    orphelins: an.flatMap((x) => x.range.orphelins), aRepartir: an.flatMap((x) => x.range.aRepartir), negatifs, precedent, fluxInexplique: n.flux.inexplique,
    fiscal: { impotReintegre: n.fiscal.impotReintegre, resteDeficits: n.fiscal.resteDeficits, resteAmortissements: n.fiscal.resteAmortissements },
  };
}

// ---------- les fichiers ----------
// Un document par formulaire, F6001-1234567A-2026.xml ; toutes les cases du schéma y sont, dans l'ordre de leurs numéros.
export type Depot = { acte: 0 | 1 | 2; nature: 'P' | 'D' };   // 0 spontané, 1 rectificatif, 2 régularisation ; provisoire ou définitif
export type ManqueEntete = 'matricule' | 'nom' | 'activite' | 'adresse' | 'forme';
// La forme juridique, quand la fiche ou la raison sociale la disent ; sinon null, et elle se demande. Les deux lectures sont celles de
// core.js (`formeJuridique`, `societeDePersonnes`). Une société civile n'est pas tranchée : À VÉRIFIER.
const PERSONNES = /(^|[\s.,(-])(S(\.\s?)?N(\.\s?)?C|S(\.\s?)?C(\.\s?)?S|G(\.\s?)?I(\.\s?)?E)(\.?$|\.?[\s,;)-])|en nom collectif|commandite simple|groupements? d.? ?int[eé]r[eê]ts? [eé]conomiques?/i;
const CAPITAUX = /(^|[\s.,])(S\.?U?\.?A\.?R\.?L|S\.?A\.?S?|SCA)\.?($|[\s.,])/i;
export function formeDe(nom: string, ditePar: string): FormeLiasse | null {
  if (/physique|nom propre|patente|forfait/i.test(ditePar)) return 'PP';
  if (PERSONNES.test(ditePar) || PERSONNES.test(nom)) return 'SP';
  return CAPITAUX.test(ditePar) || CAPITAUX.test(nom) || ditePar === 'morale' ? 'SC' : null;
}
const VERSION_DOCUMENT = '1.0';   // À VÉRIFIER : le schéma demande un texte et ne dit pas lequel
const lisible = (s: string): string => texteTej(s).slice(0, 250).trim();
const categorieDe = (e: Entete): string => /\/[ABDNP]\/([CMP])\//.exec(matriculeCanonique(e.matricule) ?? '')?.[1] ?? '';
export const manquesDeLEntete = (e: Entete): ManqueEntete[] => [
  // Le schéma n'accepte que ces lettres : le régime de TVA (A, B, D, N, P), puis la catégorie (C, M, P ; N passe l'en-tête, et le
  // tableau du résultat fiscal la refuse).
  ...(categorieDe(e) ? [] : ['matricule' as const]),
  ...(['nom', 'activite', 'adresse'] as const).filter((k) => !/[A-Za-z]/.test(lisible(e[k]))),
  // Une personne morale (M) est une société de capitaux ou de personnes ; un commerçant (C), une profession libérale (P), une personne.
  ...(e.forme && (!categorieDe(e) || (categorieDe(e) === 'M') === (e.forme !== 'PP')) ? [] : ['forme' as const]),
];
// Ce qui empêche d'écrire les fichiers : un compte sans ligne, un amortissement à répartir, une case négative, un exercice précédent
// absent ou pas reporté, un bilan qui ne tombe pas juste.
export const liassePrete = (l: Liasse): boolean =>
  !l.orphelins.length && !l.aRepartir.length && !l.negatifs.length && (l.precedent === 'livres' || l.precedent === 'premier') && l.totalActif === l.totalPassif;

const jour = (iso: string): string => iso.split('-').reverse().join('/');
const echapper = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function fichiersLiasse(l: Liasse, e: Entete, depot: Depot): { nom: string; xml: string }[] {
  const matricule = matriculeCanonique(e.matricule);
  if (!matricule || !e.forme || manquesDeLEntete(e).length || !liassePrete(l)) throw new Error('la liasse est incomplète');
  // Le siège dépose : son numéro d'établissement est 000, le seul que le schéma accepte.
  const [sept = '', tva = '', categorie = ''] = matricule.split('/');
  const entete = ([
    ['MatriculeFiscalDeclarant', `${sept}${tva}${categorie}000`], ['NometPrenomouRaisonSociale', lisible(e.nom)], ['Activite', lisible(e.activite)], ['Adresse', lisible(e.adresse)],
    ['Exercice', String(e.annee)], ['DateDebutExercice', jour(e.du)], ['DateClotureExercice', jour(e.au)], ['ActeDeDepot', String(depot.acte)], ['NatureDepot', depot.nature],
  ] as const).map(([k, v]) => `    <lf:${k}>${echapper(v)}</lf:${k}>`);
  const espace = 'http://www.impots.finances.gov.tn/liasse';
  return l.formulaires.map(({ code, lignes }) => {
    const cases = (lignes[0]?.valeurs ?? []).flatMap((_, colonne) => {
      const c = (n: number) => codeDe(code, n, colonne), v = (n: number) => lignes.find((x) => x.numero === n)?.valeurs[colonne] ?? 0n;
      const simples = lignes.map((x) => `    <lf:${c(x.numero)}>${x.valeurs[colonne] ?? 0n}</lf:${c(x.numero)}>`);
      if (code !== 'F6005') return simples;
      // Le résultat s'y écrit en deux attributs : bénéfice ou perte, et son montant, négatif quand c'est une perte.
      const sens = (n: number, balise: string, montant: string) => `    <lf:${balise} resultat="${v(n) < 0n ? 'P' : 'B'}" ${montant}="${v(n)}"/>`;
      return [
        `    <lf:${c(0)} categorie="${categorie}" codeformejuridique="${e.forme}"/>`, sens(2, c(1), c(2)),
        ...simples.map((x, i) => (lignes[i]?.numero === 55 ? sens(55, c(55), c(955)) : x)).slice(1),
      ];
    });
    return {
      nom: `${code}-${sept}-${e.annee}.xml`,
      xml: ['<?xml version="1.0" encoding="UTF-8"?>',
        `<lf:${code} xmlns:lf="${espace}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${espace} ${code}.xsd">`,
        `  <lf:VersionDocument>${VERSION_DOCUMENT}</lf:VersionDocument>`, '  <lf:Entete>', ...entete, '  </lf:Entete>', '  <lf:Details>', ...cases, '  </lf:Details>', `</lf:${code}>`, ''].join('\n'),
    };
  });
}
