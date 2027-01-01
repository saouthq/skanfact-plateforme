// Qui joue quelles preuves, et comment (01/01/2027). Une mise en ligne attendait quatre heures et demie que GitHub rejoue
// quinze mille preuves : chacune rejouait le fichier d'essais entier, alors qu'un seul essai est visé. Mesuré sur un groupe de
// 539 preuves : les 273 qui visent un écran prenaient 86 % du temps ; seul, l'essai visé prend deux fois moins que son fichier.
//
// Ce que fait le partage, toujours le même pour les mêmes preuves (chaque machine le refait de son côté, sans se parler) :
//   1. les preuves qui visent le même essai forment un LOT : l'essai joué seul se vérifie d'abord SANS défaut (le témoin,
//      tests/preuves.sh), une fois par lot. Un essai qui ne passe pas seul « tiendrait » n'importe quel défaut dans le vide ;
//   2. un lot se joue « seul » quand c'est plus court, témoin compris ; sinon le fichier entier, comme avant ;
//   3. un gros lot se coupe, pour qu'aucune machine ne finisse longtemps après les autres ;
//   4. les lots se répartissent entre les machines du plus long au plus court, chacun à la moins chargée.
//
//   node outils/rangement/partage.ts [k/n]     les preuves de la machine k : « rang <tab> lot <tab> seul », une par ligne
//     NOMS=fichier      les preuves dont le nom est une ligne de ce fichier
//     SEULES=motif      celles dont le nom y répond
//     FICHIERS=motif    celles dont l'essai visé vit dans un fichier dont le chemin y répond
//     ENTIERS=1         aucun essai joué seul : toujours le fichier entier

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RACINE_DU_DEPOT } from '../../commun/assemblage.ts';
import { lirePreuves, type Preuve } from './preuves.ts';

// Ce qu'un essai visé coûte, en secondes mesurées sur les machines de GitHub : son fichier entier, et lui seul.
export type Visee = { fichiers: string[]; entier: number; seul: number };
export type Lot = { attendu: string; rangs: number[]; seul: boolean; cout: number };

// Un essai d'écran ouvre un serveur, un navigateur, et joue ; les autres essais de son fichier viennent en plus. Le calcul et le serveur
// vont si vite que l'essai seul n'y gagne rien.
const DEPART = 9, PAR_ESSAI = 5, SANS_ECRAN = 6;
// Au-delà, un lot se coupe : quatre minutes, c'est le retard qu'une machine peut prendre sur les autres.
const LE_PLUS_LONG = 240;

export const ecran = (f: string) => /^tests\/(?:web|bureau)\//.test(f);

// Les fichiers d'essais qui portent ce titre, tel quel ou avec ses apostrophes échappées : la même règle que tests/preuves.sh. Six mille titres dans
// quatorze cents fichiers : chaque titre ne se cherche que dans les fichiers qui portent son mot le plus rare (ses mots du bord peuvent être coupés).
export function visees(racine: string, titres: Iterable<string>): Map<string, Visee> {
  const textes = fs.readdirSync(path.join(racine, 'tests'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.test.ts')).sort()
    .map((f) => { const texte = fs.readFileSync(path.join(racine, 'tests', f), 'utf8'); return { f: `tests/${f}`, texte, essais: (texte.match(/^\s*(?:it|test)(?:\.\w+(?:\([^\n]*?\))?)*\(/gm) ?? []).length || 1 }; });
  const MOT = /[\p{L}\p{N}]+/gu, parMot = new Map<string, typeof textes>();
  for (const t of textes) for (const mot of new Set(t.texte.match(MOT) ?? [])) { const l = parMot.get(mot); if (l) l.push(t); else parMot.set(mot, [t]); }
  const r = new Map<string, Visee>();
  for (const titre of new Set(titres)) {
    const echappe = titre.replaceAll('\'', '\\\'');
    const parmi = (titre.match(MOT) ?? []).slice(1, -1).map((mot) => parMot.get(mot) ?? []).reduce((a, b) => (b.length < a.length ? b : a), textes);
    const siens = parmi.filter((t) => t.texte.includes(titre) || t.texte.includes(echappe));
    const surEcran = siens.some((t) => ecran(t.f)), essais = siens.reduce((s, t) => s + t.essais, 0);
    r.set(titre, { fichiers: siens.map((t) => t.f), entier: surEcran ? DEPART * siens.length + PAR_ESSAI * essais : SANS_ECRAN * Math.max(1, siens.length),
      // Un titre que rien ne porte rejoue toute la suite : il ne se joue jamais « seul ».
      seul: surEcran ? DEPART * siens.length + PAR_ESSAI : Infinity });
  }
  return r;
}

// Les lots, dans l'ordre des preuves. `garde` : ces preuves-là seulement (leur rang, à partir de 1, reste celui de tests/preuves.sh).
export function lots(attendus: string[], vise: Map<string, Visee>, garde: (rang: number) => boolean = () => true, entiers = false): Lot[] {
  const par = new Map<string, number[]>();
  attendus.forEach((t, i) => { if (garde(i + 1)) par.set(t, [...(par.get(t) ?? []), i + 1]); });
  const r: Lot[] = [];
  for (const [attendu, rangs] of par) {
    const v = vise.get(attendu) ?? { fichiers: [], entier: SANS_ECRAN, seul: Infinity };
    const cout = (n: number) => { const e = n * v.entier, s = entiers ? Infinity : (n + 1) * v.seul; return { seul: s < e, cout: Math.min(s, e) }; };
    const morceaux = Math.min(rangs.length, Math.max(1, Math.ceil(cout(rangs.length).cout / LE_PLUS_LONG)));
    for (let m = 0; m < morceaux; m++) {
      const siens = rangs.slice(Math.floor(m * rangs.length / morceaux), Math.floor((m + 1) * rangs.length / morceaux));
      r.push({ attendu, rangs: siens, ...cout(siens.length) });
    }
  }
  return r.sort((a, b) => (a.rangs[0] ?? 0) - (b.rangs[0] ?? 0));
}

// Les lots de chaque machine : du plus long au plus court, chacun à la moins chargée.
export function repartir(tous: Lot[], machines: number): Lot[][] {
  const parts = Array.from({ length: machines }, () => ({ cout: 0, lots: [] as Lot[] }));
  for (const lot of [...tous].sort((a, b) => b.cout - a.cout || (a.rangs[0] ?? 0) - (b.rangs[0] ?? 0))) {
    const moins = parts.reduce((a, b) => (b.cout < a.cout ? b : a));
    moins.lots.push(lot); moins.cout += lot.cout;
  }
  return parts.map((p) => p.lots);
}

// La part k/n ; sans elle, toutes les preuves.
export function part(mot: string): { k: number; n: number } {
  const [, k = 0, n = 0] = (/^(\d+)\/(\d+)$/.exec(mot) ?? []).map(Number);
  if (k < 1 || k > n) throw new Error(`PARTIE=${mot} ne va pas : k/n, avec 1 ≤ k ≤ n`);
  return { k, n };
}

export function laPart(racine: string, mot: string, env: Record<string, string | undefined>, preuves: Preuve[] = lirePreuves(racine)): string[] {
  const { k, n } = part(mot), vise = visees(racine, preuves.map((p) => p.attendu));
  const noms = env.NOMS ? new Set(fs.readFileSync(env.NOMS, 'utf8').split('\n')) : null;
  const seules = env.SEULES ? new RegExp(env.SEULES) : null, fichiers = env.FICHIERS ? new RegExp(env.FICHIERS) : null;
  const garde = (rang: number) => {
    const p = preuves[rang - 1];
    return !!p && (!noms || noms.has(p.nom)) && (!seules || seules.test(p.nom)) && (!fichiers || (vise.get(p.attendu)?.fichiers ?? []).some((f) => fichiers.test(f)));
  };
  const miens = repartir(lots(preuves.map((p) => p.attendu), vise, garde, env.ENTIERS === '1'), n)[k - 1] ?? [];
  return miens.sort((a, b) => (a.rangs[0] ?? 0) - (b.rangs[0] ?? 0))
    .flatMap((l, i) => l.rangs.map((rang) => ({ rang, ligne: `${rang}\t${i + 1}\t${l.seul ? 1 : 0}` })))
    .sort((a, b) => a.rang - b.rang).map((x) => x.ligne);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const lignes = laPart(RACINE_DU_DEPOT, process.argv[2] || '1/1', process.env);
  process.stdout.write(lignes.length ? lignes.join('\n') + '\n' : '');
}
