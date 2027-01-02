// Comment le serveur ouvre la base (serveur/base.ts, `creerPool`).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { creerPool } from '../../serveur/base.ts';

const RACINE = path.join(import.meta.dirname, '../..');

// Les lancements groupés (`Promise.all` et les siens) d'un fichier, et ceux qui emploient une connexion ouverte ailleurs.
function lancesDUnCoup(nom: string, source: string): { vus: number; fautes: string[] } {
  const f = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, true), connexions = new Set(['tx']);
  const tout = (n: ts.Node, voir: (x: ts.Node) => void) => { voir(n); ts.forEachChild(n, (x) => { tout(x, voir); }); };
  tout(f, (n) => {
    if (!(ts.isParameter(n) || ts.isVariableDeclaration(n)) || !ts.isIdentifier(n.name)) return;
    if (/\b(Transaction|PoolClient|Client)\b/.test(n.type?.getText(f) ?? '') || /^(transaction\(|await \w+\.connect\(|new pg\.Client\()/.test(n.initializer?.getText(f) ?? '')) connexions.add(n.name.text);
  });
  let vus = 0;
  const fautes: string[] = [];
  tout(f, (n) => {
    if (!ts.isCallExpression(n) || !/^Promise\.(all|allSettled|any|race)$/.test(n.expression.getText(f))) return;
    vus++;
    let employee = false;
    for (const a of n.arguments) tout(a, (x) => { if (ts.isIdentifier(x) && connexions.has(x.text)) employee = true; });
    if (employee) fautes.push(`${nom}:${String(f.getLineAndCharacterOfPosition(n.getStart(f)).line + 1)}`);
  });
  return { vus, fautes };
}

const pool = creerPool(inject('pgApp'));
afterAll(async () => { await pool.end(); });

describe('la connexion du serveur à la base', () => {
  it('chaque connexion se passe de la compilation des requêtes : sur un coût mal estimé, elle prenait une seconde à un calcul de trois millièmes', async () => {
    // Deux connexions tenues en même temps : le réglage est celui de chacune, pas de la première ouverte.
    const deux = await Promise.all([pool.connect(), pool.connect()]);
    try { expect(await Promise.all(deux.map(async (c) => (await c.query('show jit')).rows[0].jit))).toEqual(['off', 'off']); } finally { for (const c of deux) c.release(); }
  });

  it('chaque connexion sait que nos données tiennent en mémoire : dix lignes prises par un index coûtent moins que quatre mille relues', async () => {
    const c = await pool.connect();
    try { expect((await c.query('show random_page_cost')).rows[0].random_page_cost).toBe('1.1'); } finally { c.release(); }
  });

  it('la base coupe ses connexions (elle redémarre après une mise à jour) : le programme reste debout, et la requête suivante passe', async () => {
    // Dans un programme à part, comme en service : un événement que personne n'entend l'arrête, et c'est ce qui arrivait.
    const programme = `
      import pg from 'pg';
      const { creerPool } = await import(${JSON.stringify(pathToFileURL(path.join(RACINE, 'serveur/base.ts')).href)});
      const pool = creerPool(process.env.BASE), admin = new pg.Client({ connectionString: process.env.ADMIN });
      await admin.connect();
      const couper = async (c) => { await admin.query('select pg_terminate_backend($1)', [(await c.query('select pg_backend_pid() p')).rows[0].p]); await new Promise((ok) => setTimeout(ok, 300)); };
      await couper(pool);
      process.stdout.write('au repos : debout ; ');
      const tx = await pool.connect();
      await couper(tx);
      process.stdout.write('tenue : debout, et ' + await tx.query('select 1').then(() => 'elle répond', () => 'elle échoue') + ' ; ');
      tx.release();
      process.stdout.write('la suivante : ' + (await pool.query('select 7 n')).rows[0].n);
      await admin.end(); await pool.end();`;
    const fin = await new Promise<{ code: number | null; dit: string }>((ok) => {
      const f = execFile(process.execPath, ['--input-type=module', '-e', programme], { cwd: RACINE, timeout: 20_000, env: { ...process.env, BASE: inject('pgApp'), ADMIN: inject('pgAdmin') } }, (_e, sortie) => { ok({ code: f.exitCode, dit: sortie }); });
    });
    expect(fin).toEqual({ code: 0, dit: 'au repos : debout ; tenue : debout, et elle échoue ; la suivante : 7' });
  }, 30_000);

  it('aucune lecture du serveur ne pose plusieurs questions à la fois sur une même connexion', () => {
    // L'instrument d'abord : il voit les trois façons de tenir une connexion, et laisse passer ce qui n'en emploie pas.
    expect(lancesDUnCoup('essai.ts', 'async function f(tx: Transaction, l: string[]) { return Promise.all(l.map((x) => lire(tx, x))); }').fautes).toEqual(['essai.ts:1']);
    expect(lancesDUnCoup('essai.ts', 'const x = transaction(t);\nawait Promise.allSettled([x.query(a), x.query(b)]);').fautes).toEqual(['essai.ts:2']);
    expect(lancesDUnCoup('essai.ts', 'const c = await pool.connect();\n\nawait Promise.race([c.query(a), attendre(5)]);').fautes).toEqual(['essai.ts:3']);
    expect(lancesDUnCoup('essai.ts', 'await Promise.all([pool.query(a), pool.query(b), fs.readFile(c)]);')).toEqual({ vus: 1, fautes: [] });
    const lus = ['serveur', 'exploitation', 'base'].flatMap((d) => fs.readdirSync(path.join(RACINE, d), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => path.join(d, f)));
    const trouves = lus.map((f) => lancesDUnCoup(f, fs.readFileSync(path.join(RACINE, f), 'utf8')));
    expect(lus.length).toBeGreaterThan(200);
    expect(trouves.reduce((n, x) => n + x.vus, 0)).toBeGreaterThan(1);
    expect(trouves.flatMap((x) => x.fautes)).toEqual([]);
  });
});
