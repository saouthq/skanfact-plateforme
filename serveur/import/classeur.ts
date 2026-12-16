// Le premier des deux systèmes qui lisent un classeur (Skander, 15/12/2026 : « faire mieux que le transformer en texte, en
// avoir deux, un de secours » ; docs/cadrage/README.md). Sur nos serveurs, le classeur s'ouvre COMME UN CLASSEUR : chaque
// onglet, chaque case avec son vrai type (le nombre tel qu'enregistré, la date en date, le résultat d'une formule), les
// cases fusionnées, les lignes, colonnes et onglets masqués. L'IA reçoit cette grille et dit ce que veut dire quoi ; les
// valeurs, elles, se prennent ICI, dans les cases (jamais recopiées par l'IA).
//
// Ce qui se lit : Excel (.xlsx, .xlsm), LibreOffice (.ods), et le texte (CSV, en UTF-8 ou en Windows-1252, au point-virgule,
// à la virgule ou à la tabulation). L'ancien format binaire d'Excel (.xls) ne se lit pas ici : c'est le second système, de
// secours (chez Anthropic), qui l'ouvre.
//
// Ce qu'un classeur a de piégeux (le lecteur de la v10, compta-1.js, en tenait déjà une partie) :
//  - les textes vivent dans une table à part (sharedStrings) : une case `t="s"` n'en porte que le RANG ;
//  - une DATE est un nombre de jours depuis 1900 (ou 1904), et seul le FORMAT de la case dit que c'est une date ;
//  - une case vide n'existe pas dans le fichier : c'est sa RÉFÉRENCE (« D7 ») qui dit sa place ;
//  - un nombre est enregistré en binaire (« 9379.8900000000003 ») : il se rend à 15 chiffres significatifs, ce qu'Excel
//    lui-même montre ; jamais arrondi à deux décimales ici (les millimes restent) ;
//  - une formule porte son dernier résultat (`<v>`) ; un fichier fabriqué par un programme peut ne pas l'avoir : la case
//    le dit (`sansResultat`), elle ne vaut pas zéro.

import { t, type Texte } from '../../textes/index.ts';
import './textes.ts';
import { ouvrirZip, ZipIllisible } from './zip.ts';

export type TypeCase = 'nombre' | 'date' | 'texte' | 'bool' | 'erreur';
export type Case = { ref: string; type: TypeCase; valeur: string; formule?: true; sansResultat?: true };
export type Ligne = { numero: number; masquee?: true; cases: Case[] };
export type Onglet = { nom: string; masque?: true; lignes: Ligne[]; fusions: string[]; colonnesMasquees: string[]; coupe?: true };
export type Classeur = { format: 'xlsx' | 'ods' | 'csv'; onglets: Onglet[] };

export const LIMITES_CLASSEUR = { onglets: 30, lignes: 20_000, colonnes: 80, caractères: 2_000 };

export class ClasseurIllisible extends Error {
  // `raison` : ce qui se dit à celui qui a envoyé le fichier, dans sa langue (le message, en français, va au journal).
  // `secours` : le second système (chez Anthropic) saurait peut-être l'ouvrir (un .xls, un classeur que nous lisons mal).
  readonly raison: Texte;
  readonly secours: boolean;
  constructor(raison: Texte, secours: boolean) { super(raison.toString()); this.raison = raison; this.secours = secours; }
}

// Un texte écrit pour l'IA (la grille qu'elle lit), jamais montré à personne : il reste en français quelle que soit la
// langue de l'écran, comme les consignes (tests/socle/textes.test.ts le reconnaît à ce nom).
export const pourLIA = (s: string) => s;

// ── Les petites briques ─────────────────────────────────────────────────────────────────────────────────────────────────

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
export const xmlTexte = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
  if (e[0] === '#') {
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  }
  return ENTITES[e.toLowerCase()] ?? m;
});
const attribut = (attrs: string, nom: string) => {
  const m = new RegExp(`(?:^|\\s)${nom.replace(':', '\\:')}="([^"]*)"`).exec(attrs);
  return m ? xmlTexte(m[1] ?? '') : null;
};
export const lettresDe = (n: number) => { let s = ''; let x = n + 1; while (x > 0) { const r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); } return s; };
export const rangDe = (lettres: string) => lettres.split('').reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;
const borner = (t: string) => (t.length > LIMITES_CLASSEUR.caractères ? t.slice(0, LIMITES_CLASSEUR.caractères) : t);

// Un nombre binaire d'un classeur, rendu comme Excel le montre (15 chiffres significatifs), en écriture décimale simple.
export function nombreLisible(brut: string): string | null {
  const n = Number(brut);
  if (!Number.isFinite(n)) return null;
  if (n === 0) return '0';
  const p = Number(n.toPrecision(15));
  // Écriture décimale, sans exposant (« 1e-7 » s'écrit « 0.0000001 ») et sans zéros inutiles.
  const s = Math.abs(p) >= 1e21 ? p.toFixed(0) : p.toFixed(Math.min(20, Math.max(0, 15 - Math.floor(Math.log10(Math.abs(p))) - 1)));
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

// Un jour Excel (nombre de jours depuis le 30/12/1899, ou le 01/01/1904) en « AAAA-MM-JJ », en UTC pur : c'est un JOUR.
export function jourExcel(serie: number, date1904: boolean): string {
  const t = (date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + Math.floor(serie) * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}
const DATES_INTEGREES = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
function formatEstDate(code: string) {
  const c = code.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  return /[dy]/.test(c) || /mmm/.test(c);
}

// ── Excel (.xlsx) ───────────────────────────────────────────────────────────────────────────────────────────────────────

function lireXlsx(lire: (nom: string) => string | null): Onglet[] {
  const wb = lire('xl/workbook.xml');
  if (wb == null) throw new ClasseurIllisible(t('import.classeur.sans_onglets'), true);
  const date1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/i.test(wb);
  const rels = lire('xl/_rels/workbook.xml.rels') ?? '';
  const cible = (id: string) => {
    const m = new RegExp(`<Relationship\\b[^>]*\\bId="${id.replace(/[^\w-]/g, '')}"[^>]*>`).exec(rels);
    const t = m ? attribut(m[0].slice('<Relationship'.length), 'Target') : null;
    if (!t) return null;
    return t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
  };
  const partages: string[] = [];
  const texteXml = (frag: string) => {
    let out = '';
    const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g; let m: RegExpExecArray | null;
    const sans = frag.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    while ((m = re.exec(sans))) out += xmlTexte(m[1] ?? '');
    return out;
  };
  const ss = lire('xl/sharedStrings.xml');
  if (ss) { const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g; let m: RegExpExecArray | null; while ((m = re.exec(ss))) partages.push(borner(texteXml(m[1] ?? ''))); }
  const estDateStyle: boolean[] = [];
  const st = lire('xl/styles.xml');
  if (st) {
    const perso: Record<string, string> = {};
    const reF = /<numFmt\b([^>]*)\/?>/g; let m: RegExpExecArray | null;
    while ((m = reF.exec(st))) { const id = attribut(m[1] ?? '', 'numFmtId'), code = attribut(m[1] ?? '', 'formatCode'); if (id && code != null) perso[id] = code; }
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st);
    if (xfs) {
      const reX = /<xf\b([^>]*?)\/?>/g;
      while ((m = reX.exec(xfs[1] ?? ''))) {
        const id = Number(attribut(m[1] ?? '', 'numFmtId') ?? 0);
        estDateStyle.push(DATES_INTEGREES.has(id) || (perso[id] != null && formatEstDate(perso[id] ?? '')));
      }
    }
  }
  const onglets: Onglet[] = [];
  let lignesLues = 0;
  const reS = /<sheet\b([^>]*?)\/?>/g; let ms: RegExpExecArray | null;
  while ((ms = reS.exec(wb)) && onglets.length < LIMITES_CLASSEUR.onglets) {
    const nom = borner(attribut(ms[1] ?? '', 'name') ?? `Onglet ${onglets.length + 1}`);
    const masque = /^(hidden|veryHidden)$/.test(attribut(ms[1] ?? '', 'state') ?? '');
    const chemin = cible(attribut(ms[1] ?? '', 'r:id') ?? '');
    const feuille = chemin ? lire(chemin) : null;
    // Un onglet de graphique (chartsheet) n'a pas de cases : il ne se lit pas, sans erreur.
    if (feuille == null || !/<worksheet\b/.test(feuille)) continue;
    const onglet: Onglet = { nom, lignes: [], fusions: [], colonnesMasquees: [], ...(masque ? { masque: true as const } : {}) };
    const reCol = /<col\b([^>]*?)\/?>/g; let mc: RegExpExecArray | null;
    while ((mc = reCol.exec(feuille))) {
      if (attribut(mc[1] ?? '', 'hidden') !== '1' && attribut(mc[1] ?? '', 'hidden') !== 'true') continue;
      const de = Number(attribut(mc[1] ?? '', 'min') ?? 0), a = Math.min(Number(attribut(mc[1] ?? '', 'max') ?? 0), LIMITES_CLASSEUR.colonnes);
      for (let c = de; c >= 1 && c <= a; c++) onglet.colonnesMasquees.push(lettresDe(c - 1));
    }
    const reM = /<mergeCell\b[^>]*\bref="([A-Z]+\d+:[A-Z]+\d+)"/g; let mm: RegExpExecArray | null;
    while ((mm = reM.exec(feuille))) onglet.fusions.push(mm[1] ?? '');
    const reRow = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g; let mr: RegExpExecArray | null;
    while ((mr = reRow.exec(feuille))) {
      if (lignesLues >= LIMITES_CLASSEUR.lignes) { onglet.coupe = true; break; }
      const numero = Number(attribut(mr[1] ?? '', 'r') ?? onglet.lignes.length + 1);
      const masquee = attribut(mr[1] ?? '', 'hidden') === '1' || attribut(mr[1] ?? '', 'hidden') === 'true';
      const cases: Case[] = [];
      const reC = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let mk: RegExpExecArray | null;
      while ((mk = reC.exec(mr[2] ?? ''))) {
        const att = mk[1] ?? '', corps = mk[2] ?? '';
        const ref = attribut(att, 'r');
        if (!ref || !/^[A-Z]{1,3}\d+$/.test(ref) || rangDe(ref.replace(/\d+$/, '')) >= LIMITES_CLASSEUR.colonnes) continue;
        const t = attribut(att, 't') ?? 'n';
        const s = Number(attribut(att, 's') ?? 0);
        const v = /<v>([\s\S]*?)<\/v>/.exec(corps)?.[1];
        const formule = /<f\b/.test(corps);
        let c: Case | null = null;
        if (t === 's') c = { ref, type: 'texte', valeur: partages[Number(v)] ?? '' };
        else if (t === 'inlineStr') c = { ref, type: 'texte', valeur: borner(texteXml(corps)) };
        else if (t === 'str') c = { ref, type: 'texte', valeur: borner(xmlTexte(v ?? '')) };
        else if (t === 'e') c = { ref, type: 'erreur', valeur: xmlTexte(v ?? '') };
        else if (t === 'b') c = { ref, type: 'bool', valeur: v === '1' ? 'vrai' : 'faux' };
        else if (t === 'd') c = { ref, type: 'date', valeur: (v ?? '').slice(0, 10) };
        else if (v != null && v !== '') {
          const lisible = nombreLisible(v);
          c = lisible == null ? { ref, type: 'texte', valeur: borner(xmlTexte(v)) }
            : estDateStyle[s] ? { ref, type: 'date', valeur: jourExcel(Number(v), date1904) } : { ref, type: 'nombre', valeur: lisible };
        } else if (formule) c = { ref, type: 'nombre', valeur: '', sansResultat: true };
        if (!c || (c.valeur === '' && !c.sansResultat)) continue;
        cases.push(formule ? { ...c, formule: true } : c);
      }
      if (!cases.length) continue;
      lignesLues++;
      onglet.lignes.push({ numero, ...(masquee ? { masquee: true as const } : {}), cases });
    }
    onglets.push(onglet);
  }
  return onglets;
}

// ── LibreOffice (.ods) ──────────────────────────────────────────────────────────────────────────────────────────────────

function lireOds(contenu: string): Onglet[] {
  const onglets: Onglet[] = [];
  let lignesLues = 0;
  const reT = /<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g; let mt: RegExpExecArray | null;
  while ((mt = reT.exec(contenu)) && onglets.length < LIMITES_CLASSEUR.onglets) {
    const onglet: Onglet = { nom: borner(attribut(mt[1] ?? '', 'table:name') ?? `Onglet ${onglets.length + 1}`), lignes: [], fusions: [], colonnesMasquees: [] };
    const corps = mt[2] ?? '';
    let col = 0;
    const reCol = /<table:table-column\b([^>]*?)\/?>/g; let mc: RegExpExecArray | null;
    while ((mc = reCol.exec(corps))) {
      const n = Math.min(Number(attribut(mc[1] ?? '', 'table:number-columns-repeated') ?? 1), LIMITES_CLASSEUR.colonnes);
      const masquee = attribut(mc[1] ?? '', 'table:visibility') === 'collapse';
      for (let i = 0; i < n && col < LIMITES_CLASSEUR.colonnes; i++, col++) if (masquee) onglet.colonnesMasquees.push(lettresDe(col));
    }
    let numero = 0;
    const reR = /<table:table-row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g; let mr: RegExpExecArray | null;
    while ((mr = reR.exec(corps))) {
      const repete = Math.max(1, Number(attribut(mr[1] ?? '', 'table:number-rows-repeated') ?? 1));
      const masquee = attribut(mr[1] ?? '', 'table:visibility') === 'collapse';
      const cases: Case[] = [];
      let c = 0;
      const reC = /<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g; let mk: RegExpExecArray | null;
      while ((mk = reC.exec(mr[2] ?? '')) && c < LIMITES_CLASSEUR.colonnes) {
        const att = mk[1] ?? '';
        const n = Math.min(Math.max(1, Number(attribut(att, 'table:number-columns-repeated') ?? 1)), LIMITES_CLASSEUR.colonnes);
        const type = attribut(att, 'office:value-type');
        const formule = attribut(att, 'table:formula') != null;
        const texte = borner([...(mk[2] ?? '').matchAll(/<text:p\b[^>]*>([\s\S]*?)<\/text:p>/g)].map((p) => xmlTexte((p[1] ?? '').replace(/<text:s\b[^>]*\/>/g, ' ').replace(/<[^>]+>/g, ''))).join('\n'));
        let valeur: Case | null = null;
        const ref = () => `${lettresDe(c)}${numero + 1}`;
        if (type === 'float' || type === 'currency' || type === 'percentage') {
          const l = nombreLisible(attribut(att, 'office:value') ?? '');
          valeur = l == null ? null : { ref: ref(), type: 'nombre', valeur: l };
        } else if (type === 'date') valeur = { ref: ref(), type: 'date', valeur: (attribut(att, 'office:date-value') ?? '').slice(0, 10) };
        else if (type === 'boolean') valeur = { ref: ref(), type: 'bool', valeur: attribut(att, 'office:boolean-value') === 'true' ? 'vrai' : 'faux' };
        else if (texte) valeur = { ref: ref(), type: 'texte', valeur: texte };
        if (valeur && valeur.valeur !== '') {
          for (let i = 0; i < n && c < LIMITES_CLASSEUR.colonnes; i++, c++) cases.push({ ...valeur, ref: `${lettresDe(c)}${numero + 1}`, ...(formule ? { formule: true as const } : {}) });
        } else c += n;
        const fusion = Number(attribut(att, 'table:number-columns-spanned') ?? 1), fusionL = Number(attribut(att, 'table:number-rows-spanned') ?? 1);
        if (fusion > 1 || fusionL > 1) onglet.fusions.push(`${lettresDe(c - n)}${numero + 1}:${lettresDe(c - n + fusion - 1)}${numero + fusionL}`);
      }
      // Une rangée répétée VIDE (les milliers de lignes de fin d'un .ods) ne se recopie pas ; une rangée répétée pleine, si.
      for (let k = 0; k < (cases.length ? Math.min(repete, LIMITES_CLASSEUR.lignes) : 0); k++) {
        if (lignesLues >= LIMITES_CLASSEUR.lignes) { onglet.coupe = true; break; }
        lignesLues++;
        onglet.lignes.push({ numero: numero + 1 + k, ...(masquee ? { masquee: true as const } : {}), cases: cases.map((x) => ({ ...x, ref: x.ref.replace(/\d+$/, String(numero + 1 + k)) })) });
      }
      numero += repete;
      if (onglet.coupe) break;
    }
    onglets.push(onglet);
  }
  return onglets;
}

// ── Le texte (CSV) ──────────────────────────────────────────────────────────────────────────────────────────────────────

export function texteDuFichier(octets: Buffer): string {
  if (octets[0] === 0xff && octets[1] === 0xfe) return new TextDecoder('utf-16le').decode(octets.subarray(2));
  if (octets[0] === 0xfe && octets[1] === 0xff) return new TextDecoder('utf-16be').decode(octets.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(octets).replace(/^\uFEFF/, ''); } catch { return new TextDecoder('windows-1252').decode(octets); }
}

// Le séparateur : celui qui donne le même nombre de colonnes (plus d'une) au plus grand nombre de lignes.
function separateurDe(lignes: string[]): string {
  let meilleur = ';', score = -1;
  for (const sep of [';', ',', '\t', '|']) {
    const comptes = lignes.slice(0, 50).map((l) => l.split(sep).length).filter((n) => n > 1);
    if (!comptes.length) continue;
    const frequent = comptes.sort((a, b) => comptes.filter((x) => x === b).length - comptes.filter((x) => x === a).length)[0] ?? 0;
    const s = comptes.filter((x) => x === frequent).length * 100 + frequent;
    if (s > score) { score = s; meilleur = sep; }
  }
  return meilleur;
}

export function lireCsv(texte: string): Onglet[] {
  const brutes = texte.replace(/\r\n?/g, '\n');
  const sep = separateurDe(brutes.split('\n'));
  const onglet: Onglet = { nom: 'Fichier', lignes: [], fusions: [], colonnesMasquees: [] };
  let i = 0, numero = 0;
  while (i < brutes.length) {
    numero++;
    const champs: string[] = [];
    let champ = '', guillemets = false;
    for (; i < brutes.length; i++) {
      const ch = brutes[i];
      if (guillemets) {
        if (ch === '"' && brutes[i + 1] === '"') { champ += '"'; i++; } else if (ch === '"') guillemets = false; else champ += ch;
      } else if (ch === '"' && champ === '') guillemets = true;
      else if (ch === sep) { champs.push(champ); champ = ''; } else if (ch === '\n') { i++; break; } else champ += ch;
    }
    champs.push(champ);
    if (onglet.lignes.length >= LIMITES_CLASSEUR.lignes) { onglet.coupe = true; break; }
    // Le texte reste du texte : c'est l'IA qui dit qu'une colonne est un montant, et c'est notre lecture des montants
    // (montantDe) qui le lit, avec ses virgules et ses espaces.
    const cases = champs.slice(0, LIMITES_CLASSEUR.colonnes).map((v, c) => ({ ref: `${lettresDe(c)}${numero}`, type: 'texte' as const, valeur: borner(v.trim()) })).filter((c) => c.valeur !== '');
    if (cases.length) onglet.lignes.push({ numero, cases });
  }
  return [onglet];
}

// ── L'entrée : un fichier, quel qu'il soit ──────────────────────────────────────────────────────────────────────────────

export function lireClasseur(octets: Buffer): Classeur {
  if (octets[0] === 0xd0 && octets[1] === 0xcf && octets[2] === 0x11 && octets[3] === 0xe0) {
    throw new ClasseurIllisible(t('import.classeur.xls'), true);
  }
  if (octets[0] === 0x50 && octets[1] === 0x4b) {
    let entrees;
    try { entrees = ouvrirZip(octets); } catch (e) { throw new ClasseurIllisible(e instanceof ZipIllisible ? e.raison : t('import.classeur.ne_s_ouvre_pas'), !(e instanceof ZipIllisible && e.raison.cle === 'import.zip.mot_de_passe')); }
    const par = new Map(entrees.map((e) => [e.nom, e]));
    const lire = (nom: string) => { const e = par.get(nom); if (!e) return null; try { return e.lire().toString('utf8'); } catch { return null; } };
    if (par.has('xl/workbook.xml')) return { format: 'xlsx', onglets: lireXlsx(lire) };
    if (par.has('content.xml')) {
      const contenu = lire('content.xml');
      if (contenu == null) throw new ClasseurIllisible(t('import.classeur.contenu'), true);
      return { format: 'ods', onglets: lireOds(contenu) };
    }
    throw new ClasseurIllisible(t('import.classeur.zip_pas_classeur'), false);
  }
  const texte = texteDuFichier(octets);
  // Un fichier binaire inconnu (une image envoyée par erreur) n'est pas du texte : pas de grille de caractères illisibles.
  if ([...texte.slice(0, 4_000)].some((ch) => { const n = ch.charCodeAt(0); return n < 9 || (n > 13 && n < 32); })) throw new ClasseurIllisible(t('import.classeur.ni_classeur_ni_texte'), false);
  return { format: 'csv', onglets: lireCsv(texte) };
}

// La grille, écrite pour l'IA : chaque onglet, ce qui y est masqué ou fusionné, puis chaque ligne et ses cases avec leur
// type. Courte et sans ambiguïté : « B7 texte « STE GLOBAL » », « C7 nombre -225.02 », « A7 date 2026-10-01 ».
export function grillePourIA(c: Classeur): string {
  const q = (s: string) => `«${s.replace(/\s+/g, ' ')}»`;
  return c.onglets.map((o) => {
    const tete = [pourLIA(`=== Onglet ${q(o.nom)}${o.masque ? ' (masqué)' : ''} : ${o.lignes.length} lignes non vides${o.coupe ? pourLIA(' (coupé : trop de lignes)') : ''}`)];
    if (o.colonnesMasquees.length) tete.push(pourLIA(`colonnes masquées : ${o.colonnesMasquees.join(', ')}`));
    if (o.fusions.length) tete.push(pourLIA(`cases fusionnées : ${o.fusions.slice(0, 60).join(', ')}`));
    const lignes = o.lignes.map((l) => `${l.numero}${l.masquee ? ' (masquée)' : ''} | ${l.cases.map((k) => `${k.ref} ${k.type}${k.formule ? '(formule)' : ''} ${k.sansResultat ? pourLIA('(sans résultat)') : k.type === 'texte' ? q(k.valeur) : k.valeur}`).join(' | ')}`);
    return [...tete, ...lignes].join('\n');
  }).join('\n\n');
}
