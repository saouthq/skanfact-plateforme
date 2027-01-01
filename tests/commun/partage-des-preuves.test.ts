// Les preuves plus vite (01/01/2027) : qui joue quoi (outils/rangement/partage.ts), et comment une preuve se joue
// (tests/preuves-moteur.sh). Une mise en ligne attendait quatre heures et demie ; l'essai visé se joue maintenant seul. Ce qui se
// vérifie ici, c'est qu'on prouve autant qu'avant : aucune preuve oubliée, et aucune qui « tient » dans le vide.
//
// Le moteur tourne pour de vrai, dans un petit dépôt, avec un faux joueur d'essais : il dit ce que la règle de chaque titre
// prévoit (seul ou avec son fichier, sans défaut ou avec), et note ce qu'on lui a demandé.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { RACINE_DU_DEPOT } from '../../commun/assemblage.ts';
import { laPart, lots, part, repartir, visees, type Lot, type Visee } from '../../outils/rangement/partage.ts';
import { lirePreuves, type Preuve } from '../../outils/rangement/preuves.ts';

const faits: string[] = [];
afterAll(() => { for (const d of faits) fs.rmSync(d, { recursive: true, force: true }); });
const dossier = (nom: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), nom)); faits.push(d); return d; };

describe('le partage des preuves entre les machines', () => {
  const rangs = (l: Lot[]) => l.flatMap((x) => x.rangs);

  it('chaque preuve va à une machine et une seule ; les mêmes preuves se partagent toujours pareil', () => {
    const preuves = lirePreuves(), attendus = preuves.map((p) => p.attendu), vise = visees(RACINE_DU_DEPOT, attendus);
    const tous = lots(attendus, vise);
    for (const n of [1, 16, 28]) {
      const parts = repartir(tous, n);
      expect(parts).toHaveLength(n);
      expect(rangs(parts.flat()).sort((a, b) => a - b)).toEqual(preuves.map((_, i) => i + 1));
      expect(repartir(lots(attendus, vise), n)).toEqual(parts);
      // Aucune machine ne finit longtemps après les autres : l'écart tient dans un seul lot.
      const couts = parts.map((l) => l.reduce((s, x) => s + x.cout, 0));
      expect(Math.max(...couts) - Math.min(...couts)).toBeLessThanOrEqual(Math.max(...tous.map((l) => l.cout)));
    }
    // Un titre que rien ne porte rejouerait toute la suite, des heures : il n'y en a pas.
    expect([...vise].filter(([, v]) => !v.fichiers.length).map(([t]) => t)).toEqual([]);
  }, 60_000);

  it('un essai se joue seul quand c\'est plus court, témoin compris ; un gros lot se coupe', () => {
    const v = (entier: number, seul: number): Visee => ({ fichiers: ['tests/web/x.test.ts'], entier, seul });
    const vise = new Map([['long', v(100, 14)], ['court', v(14, 14)], ['moyen', v(24, 14)], ['calcul', v(6, Infinity)]]);
    const de = (...t: string[]) => lots(t, vise).map((l) => [l.attendu, l.rangs.length, l.seul, l.cout]);
    expect(de('long')).toEqual([['long', 1, true, 28]]);                                   // le témoin et l'essai : 28 s, pas 100
    expect(de('court', 'court', 'court')).toEqual([['court', 3, false, 42]]);              // seul dans son fichier : aucun témoin à payer
    expect(de('moyen')).toEqual([['moyen', 1, false, 24]]);                                // une seule preuve : le témoin coûterait plus
    expect(de('moyen', 'moyen')).toEqual([['moyen', 2, true, 42]]);                        // deux : il se rembourse
    expect(de('calcul', 'calcul')).toEqual([['calcul', 2, false, 12]]);
    expect(lots(['long'], vise, undefined, true).map((l) => l.seul)).toEqual([false]);     // ENTIERS=1
    // Cinquante preuves du même essai : 714 secondes, coupées en trois lots qui gardent chacun leur témoin.
    const gros = lots(Array.from({ length: 50 }, () => 'long'), vise);
    expect(gros.map((l) => [l.rangs.length, l.seul, l.cout])).toEqual([[16, true, 238], [17, true, 252], [17, true, 252]]);
    expect(rangs(gros)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });

  it('l\'essai visé se trouve par son titre, apostrophes échappées comprises, et se compte dans son fichier', () => {
    const r = dossier('partage-visees-'), ecrire = (f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(r, f)), { recursive: true }); fs.writeFileSync(path.join(r, f), t); };
    ecrire('tests/web/a.test.ts', ['it(\'le prix de l\\\'article se garde\', () => {});', '  it.each([1, 2])(\'la remise de %s\', () => {});', '  it(\'rien\', () => {});'].join('\n'));
    ecrire('tests/moteur/b.test.ts', 'it(\'le calcul du prix tombe juste\', () => {});');
    const v = visees(r, ['le prix de l\'article se garde', 'rix de l\'article se gard', 'la remise de', 'le calcul du prix tombe juste', 'un titre de nulle part']);
    expect(v.get('le prix de l\'article se garde')).toMatchObject({ fichiers: ['tests/web/a.test.ts'], entier: 24, seul: 14 });
    // Un titre peut être coupé au milieu d'un mot : le début d'une phrase suffit à le nommer.
    for (const t of ['rix de l\'article se gard', 'la remise de']) expect(v.get(t)?.fichiers, t).toEqual(['tests/web/a.test.ts']);
    expect(v.get('le calcul du prix tombe juste')).toEqual({ fichiers: ['tests/moteur/b.test.ts'], entier: 6, seul: Infinity });
    expect(v.get('un titre de nulle part')?.fichiers).toEqual([]);
  });

  it('on restreint par nom, par motif ou par fichier d\'essai ; une part qui n\'existe pas se refuse', () => {
    const r = dossier('partage-restreint-');
    fs.mkdirSync(path.join(r, 'tests/web'), { recursive: true });
    fs.writeFileSync(path.join(r, 'tests/web/a.test.ts'), 'it(\'le prix de la table\', () => {});'); fs.writeFileSync(path.join(r, 'tests/b.test.ts'), 'it(\'le solde du compte\', () => {});');
    const p = (nom: string, attendu: string): Preuve => ({ nom, attendu, fichier: 'x', retouches: [], ligne: 0 });
    const preuves = [p('A1 le prix', 'le prix de la table'), p('A2 le solde', 'le solde du compte'), p('B1 le prix encore', 'le prix de la table')];
    const dit = (env: Record<string, string>, mot = '1/1') => laPart(r, mot, env, preuves).map((l) => Number(l.split('\t')[0]));
    expect(dit({})).toEqual([1, 2, 3]);
    expect(dit({ SEULES: '^A' })).toEqual([1, 2]);
    expect(dit({ FICHIERS: 'web/' })).toEqual([1, 3]);
    fs.writeFileSync(path.join(r, 'noms.txt'), 'A2 le solde\nB1 le prix encore\n');
    expect(dit({ NOMS: path.join(r, 'noms.txt') })).toEqual([2, 3]);
    expect([...dit({}, '1/2'), ...dit({}, '2/2')].sort()).toEqual([1, 2, 3]);
    for (const faux of ['0/3', '4/3', '3', 'a/b']) expect(() => part(faux)).toThrow('k/n, avec 1 ≤ k ≤ n');
  });
});

// Ce que le faux joueur répond pour un titre : seul sans défaut (le témoin), seul avec le défaut, avec son fichier et le défaut (un passage après l'autre).
type Regle = { temoin?: string; seul?: string; entier?: string[] };
type Appel = { seul: boolean; defaut: boolean; titre: string; file: string; base: string };
const JOUEUR = `import fs from 'node:fs';
const a = process.argv.slice(2), i = a.indexOf('-t'), motif = i < 0 ? '' : a[i + 1], regles = JSON.parse(fs.readFileSync(process.env.REGLES, 'utf8'));
const code = fs.readFileSync('code.txt', 'utf8'), defaut = code !== 'sain\\n';
// Le défaut porte le titre qu'il vise ; un témoin le dit par son motif.
const titre = defaut ? code.trim() : Object.keys(regles).find((t) => new RegExp(motif).test(t));
fs.appendFileSync(process.env.APPELS, JSON.stringify({ seul: !!motif, defaut, titre, file: process.env.FILE || '', base: process.env.SKANFACT_TEST_GROUPE || '' }) + '\\n');
const r = regles[titre];
let statut = motif ? (defaut ? r.seul : r.temoin) : '';
if (!motif) { const n = fs.existsSync('passage') ? Number(fs.readFileSync('passage', 'utf8')) : 0; fs.writeFileSync('passage', String(n + 1)); statut = r.entier[Math.min(n, r.entier.length - 1)]; }
if (statut) fs.writeFileSync('resultat.json', JSON.stringify({ testResults: [{ assertionResults: [{ title: titre, status: statut }, { title: 'un voisin', status: 'passed' }] }] }));
`;

// Un petit dépôt : le vrai moteur, le vrai partage, et les preuves qu'on lui donne.
function depot(regles: Record<string, Regle>, preuves: string[]) {
  const r = dossier('moteur-preuves-'), autour = dossier('moteur-joueur-');
  const ecrire = (f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(r, f)), { recursive: true }); fs.writeFileSync(path.join(r, f), t); };
  for (const f of ['tests/preuves-moteur.sh', 'tests/preuves-paralleles.sh', 'tests/lister-preuves.sh', 'outils/rangement/partage.ts', 'outils/rangement/preuves.ts', 'commun/assemblage.ts', 'package.json']) ecrire(f, fs.readFileSync(path.join(RACINE_DU_DEPOT, f), 'utf8'));
  const vraies = fs.readFileSync(path.join(RACINE_DU_DEPOT, 'tests/preuves.sh'), 'utf8'), debut = 'M=base/migrations/0001_socle.sql\n';
  ecrire('tests/preuves.sh', [vraies.slice(0, vraies.indexOf(debut) + debut.length) + preuves.join('\n'), '# Le bilan, remis à la fin', 'finir', ''].join('\n'));
  // Dix essais dans le fichier : un seul, témoin compris, est plus court.
  ecrire('tests/web/ecran.test.ts', [...Object.keys(regles), ...Array.from({ length: 10 }, (_, i) => `voisin ${i}`)].map((t) => `it('${t}', () => {});`).join('\n'));
  ecrire('code.txt', 'sain\n');
  fs.symlinkSync(path.join(RACINE_DU_DEPOT, 'node_modules'), path.join(r, 'node_modules'));
  fs.writeFileSync(path.join(autour, 'joueur.mjs'), JOUEUR); fs.writeFileSync(path.join(autour, 'regles.json'), JSON.stringify(regles));
  const appels = path.join(autour, 'appels.txt');
  return (script = 'tests/preuves.sh', env: Record<string, string> = {}) => {
    fs.writeFileSync(appels, '');
    // Rien de ce qui règle le moteur ne vient d'autour : cet essai tourne lui-même sous lui.
    const reste = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:PARTIE|NOMS|SEULES|FICHIERS|ENTIERS|PLAN|TIROIR|FILE|GROUPES|PREMIERE_BASE|GITHUB_ACTIONS)$/.test(k)));
    const x = spawnSync('bash', [script], { cwd: r, encoding: 'utf8', env: { ...reste, PG_ADMIN: 'postgres://personne', ESSAIS: `node ${path.join(autour, 'joueur.mjs')}`, REGLES: path.join(autour, 'regles.json'), APPELS: appels, ...env } });
    return { code: x.status, dit: x.stdout.split('\n').filter(Boolean), sortie: x.stdout + x.stderr, appels: fs.readFileSync(appels, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Appel) };
  };
}
const preuve = (nom: string, titre: string, avant = 'sain') => `prouver '${nom}' code.txt '${avant}' '${titre}' '${titre}'`;
const TIENT: Regle = { temoin: 'passed', seul: 'failed', entier: ['failed'] };
const debuts = (dit: string[]) => dit.filter((l) => /^(?:NON |PROUV|PAS SEUL|À RAFF)/.test(l)).map((l) => l.split(/\s{2,}| → | : /).slice(0, 2).join(' | '));

describe('le moteur des preuves', () => {
  it('l\'essai visé se joue seul, après un témoin par lot ; son fichier entier ne se rejoue pas', () => {
    const r = depot({ 'le prix se garde': TIENT, 'le solde tombe juste': TIENT }, [preuve('un', 'le prix se garde'), preuve('deux', 'le solde tombe juste'), preuve('trois', 'le prix se garde')])();
    expect(debuts(r.dit), r.sortie).toEqual(['PROUVÉE | un', 'PROUVÉE | deux', 'PROUVÉE | trois']);
    expect(r.code).toBe(0);
    expect(r.appels.every((a) => a.seul)).toBe(true);
    expect(r.appels.filter((a) => !a.defaut).map((a) => a.titre)).toEqual(['le prix se garde', 'le solde tombe juste']);
    expect(r.appels.filter((a) => a.defaut).map((a) => a.titre)).toEqual(['le prix se garde', 'le solde tombe juste', 'le prix se garde']);
    expect(r.dit.at(-1)).toMatch(/^3 preuves faites, 0 non prouvées ; 3 par leur essai joué seul, 2 témoins,/);
  }, 60_000);

  it('un essai qui ne passe pas seul joue son fichier entier : une preuve qui tiendrait dans le vide se dit muette', () => {
    const r = depot({
      'il compte sur le précédent': { temoin: 'failed', seul: 'failed', entier: ['failed'] },
      'seul, toujours rouge': { temoin: 'failed', seul: 'failed', entier: ['passed'] },
      'seul, il ne tourne pas': { temoin: 'skipped', seul: 'failed', entier: ['passed'] },
    }, [preuve('tenue', 'il compte sur le précédent'), preuve('vide', 'seul, toujours rouge'), preuve('absente', 'seul, il ne tourne pas')])();
    expect(debuts(r.dit), r.sortie).toEqual(['PAS SEUL | « il compte sur le précédent » ne passe pas sans ceux de son fichier', 'PROUVÉE | tenue', 'PAS SEUL | « seul, toujours rouge » ne passe pas sans ceux de son fichier', 'NON PROUVÉE | vide',
      'PAS SEUL | « seul, il ne tourne pas » ne passe pas sans ceux de son fichier', 'NON PROUVÉE | absente']);
    expect(r.code).toBe(1);
    expect(r.appels.filter((a) => a.defaut && a.seul)).toEqual([]);
  }, 60_000);

  it('muette avec l\'essai seul, une preuve se rejoue avec le fichier entier, qui fait foi', () => {
    const r = depot({
      'son fichier le voit': { temoin: 'passed', seul: 'passed', entier: ['failed'] },
      'personne ne le voit': { temoin: 'passed', seul: 'passed', entier: ['passed'] },
      'vu au second passage': { temoin: 'passed', seul: 'passed', entier: ['passed', 'failed'] },
      'le fichier a planté': { temoin: 'passed', seul: '', entier: [''] },
    }, [preuve('entier', 'son fichier le voit'), preuve('muette', 'personne ne le voit'), preuve('fragile', 'vu au second passage'), preuve('plantée', 'le fichier a planté')])();
    expect(debuts(r.dit), r.sortie).toEqual(['PROUVÉE | entier', 'NON PROUVÉE | muette', 'PROUVÉE | fragile', 'À RAFFERMIR | fragile', 'NON PROUVÉE | plantée']);
    expect(r.dit.find((l) => l.includes('plantée'))).toContain('n\'a pas tourné');
    expect(r.code).toBe(1);
    const passages = (titre: string) => r.appels.filter((a) => a.defaut && a.titre === titre).map((a) => (a.seul ? 'seul' : 'entier'));
    expect([passages('son fichier le voit'), passages('personne ne le voit'), passages('vu au second passage')]).toEqual([['seul', 'entier'], ['seul', 'entier', 'entier'], ['seul', 'entier', 'entier']]);
  }, 60_000);

  it('un défaut qui ne se pose pas ne prouve rien ; toujours le fichier entier, si on le demande', () => {
    const jouer = depot({ 'le prix se garde': TIENT }, [preuve('posée', 'le prix se garde'), preuve('introuvable', 'le prix se garde', 'un motif absent')]);
    const r = jouer();
    expect(debuts(r.dit), r.sortie).toEqual(['PROUVÉE | posée', 'NON PROUVÉE | introuvable']);
    expect([r.code, r.sortie.includes('le défaut ne se pose pas dans la copie')]).toEqual([1, true]);
    const entiers = jouer('tests/preuves.sh', { ENTIERS: '1', SEULES: 'posée' });
    expect([entiers.code, entiers.appels.map((a) => a.seul)]).toEqual([0, [false]]);
  }, 60_000);

  it('des files côte à côte jouent tout, chaque preuve une fois, chacune dans sa base ; les parts de deux machines aussi', () => {
    const titres = Array.from({ length: 7 }, (_, i) => `la règle ${'abcdefg'[i]} tient`), jouer = depot(Object.fromEntries(titres.map((t) => [t, TIENT])), titres.flatMap((t) => [preuve(`${t} 1`, t), preuve(`${t} 2`, t)]));
    const toutes = titres.flatMap((t) => [`PROUVÉE | ${t} 1`, `PROUVÉE | ${t} 2`]).sort();
    const r = jouer('tests/preuves-paralleles.sh', { GROUPES: '3', PREMIERE_BASE: '41' });
    expect(debuts(r.dit).sort(), r.sortie).toEqual(toutes);
    expect(r.code).toBe(0);
    expect(r.dit.at(-1)).toMatch(/^14 preuves jouées sur 14, en 3 files,/);
    expect(new Set(r.appels.map((a) => `${a.file}:${a.base}`))).toEqual(new Set(['1:41', '2:42', '3:43']));
    // Un lot reste à la file qui l'a pris : un seul témoin par essai.
    expect(r.appels.filter((a) => !a.defaut)).toHaveLength(7);
    const parts = [1, 2].map((k) => jouer('tests/preuves-paralleles.sh', { GROUPES: '2', PARTIE: `${k}/2` }));
    expect(parts.map((x) => x.code)).toEqual([0, 0]);
    expect(parts.flatMap((x) => debuts(x.dit)).sort()).toEqual(toutes);
  }, 120_000);

  it('une preuve muette, une file arrêtée avant sa fin ou une preuve que personne n\'a jouée fait échouer la machine', () => {
    const files = { GROUPES: '2', PREMIERE_BASE: '41' };
    const muette = depot({ 'vue': TIENT, 'muette': { temoin: 'passed', seul: 'passed', entier: ['passed'] } }, [preuve('a', 'vue'), preuve('b', 'muette')])('tests/preuves-paralleles.sh', files);
    expect([muette.code, debuts(muette.dit).sort()], muette.sortie).toEqual([1, ['NON PROUVÉE | b', 'PROUVÉE | a']]);
    const arretee = depot({ 'vue': TIENT, 'autre': TIENT }, [preuve('a', 'vue'), '[ "${FILE:-}" = 2 ] && exit 0', preuve('b', 'autre')])('tests/preuves-paralleles.sh', files);
    expect([arretee.code, arretee.sortie.includes('la file 2 s\'est arrêtée avant la fin')], arretee.sortie).toEqual([1, true]);
    // La preuve prévue n'est plus là où le plan la disait (la liste a changé entre les deux).
    const oubliee = depot({ 'vue': TIENT }, [preuve('a', 'vue'), 'rang=9', preuve('b', 'vue')]);
    for (const script of ['tests/preuves.sh', 'tests/preuves-paralleles.sh']) {
      const r = oubliee(script, files);
      expect([r.code, /1 preuves (?:jouées sur 2 prévues|prévues n'ont pas été jouées)/.test(r.sortie)], r.sortie).toEqual([1, true]);
    }
  }, 120_000);
});
