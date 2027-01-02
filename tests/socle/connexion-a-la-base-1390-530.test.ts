// Comment le serveur ouvre la base (serveur/base.ts, `creerPool`).
import { execFile } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { creerPool } from '../../serveur/base.ts';

const RACINE = path.join(import.meta.dirname, '../..');

const pool = creerPool(inject('pgApp'));
afterAll(async () => { await pool.end(); });

describe('la connexion du serveur à la base', () => {
  it('chaque connexion se passe de la compilation des requêtes : sur un coût mal estimé, elle prenait une seconde à un calcul de trois millièmes', async () => {
    // Deux connexions tenues en même temps : le réglage est celui de chacune, pas de la première ouverte.
    const deux = await Promise.all([pool.connect(), pool.connect()]);
    try { expect(await Promise.all(deux.map(async (c) => (await c.query('show jit')).rows[0].jit))).toEqual(['off', 'off']); } finally { for (const c of deux) c.release(); }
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
});
