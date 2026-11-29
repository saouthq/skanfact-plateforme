// (1.390.39, issue 10 CABDECLARER-32) Au Cabinet, les montants changeaient de forme d'un livre à l'autre : le journal
// écrivait « 1 200,000 DT » quand le grand livre et la Recherche écrivent « 1 200,000 », et l'ouverture d'un compte du
// grand livre se disait « −30 000,000 DT » (un signe) quand son solde dit « 30 000,000 DT créditeur » (un sens, 6.3.0).
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const source = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/cabinet/app-1.js'), 'utf8');
const ligneDe = (motif: string) => {
  const i = source.indexOf(motif);
  return i < 0 ? '' : source.slice(source.lastIndexOf('\n', i) + 1, source.indexOf('\n', i));
};
const soldeCarte = ligneDe('const soldeCarte = v =>').trim();
const montant = ligneDe('const montant = n => money(n)').trim();
const resume = ligneDe('<span class="gl-chiffres"><span class="muted gl-mv">${pl(c.lignes.length').trim();
const debit = ligneDe('<td class="r nw">${e.debit ?').trim();

const money = (n: number, cur = 'DT') => `${n < 0 ? '− ' : ''}${Math.abs(n).toFixed(3).replace(/\B(?=(\d{3})+(?!\d))/g, ' ').replace('.', ',')} ${cur}`;
const jouer = (gabarit: string, ctx: Record<string, unknown>) => {
  const c: Record<string, unknown> = { money, esc: (x: unknown) => String(x), pl: (n: number, m: string) => `${n} ${m}${n > 1 ? 's' : ''}`, ...ctx };
  vm.runInNewContext(`${soldeCarte}\n${montant}\nthis.r = \`${gabarit}\`;`, c);
  return String(c.r);
};

describe('les montants des livres du Cabinet ont une seule forme (1.390.39)', () => {
  it('les lignes jouées sont bien celles des livres', () => {
    expect(soldeCarte).toMatch(/créditeur/);
    expect(resume).toContain('ouverture');
    expect(debit).toContain('e.debit');
  });
  it("l'ouverture d'un compte se dit par son sens, jamais par un signe", () => {
    const r = jouer(resume.replace(/<\/span>.*$/, '</span>'), { c: { lignes: [1, 2], ouverture: -30000 } });
    expect(r).toContain('ouverture 30 000,000 DT créditeur');
    expect(r).not.toContain('−');
    expect(jouer(resume.replace(/<\/span>.*$/, '</span>'), { c: { lignes: [1], ouverture: 120 } })).toContain('ouverture 120,000 DT débiteur');
  });
  it('le journal écrit ses montants sans « DT », une pièce en devise garde la sienne', () => {
    const cellule = debit.replace(/<td[^>]*>|<\/td>/g, '');
    expect(jouer(cellule, { e: { debit: 1200 } })).toBe('1 200,000');
    expect(jouer(cellule, { e: { debit: 1200, currency: 'DT' } })).toBe('1 200,000');
    expect(jouer(cellule, { e: { debit: 300, currency: 'EUR' } })).toBe('300,000 EUR');
    expect(jouer(cellule, { e: { debit: 0 } })).toBe('');
  });
});
