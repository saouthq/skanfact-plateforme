// 1.390.156 — La revue indépendante (IFACE-10) : la page Aide ne montrait plus l'article de la caisse quand elle est « à
// venir », mais la pastille et la section « Encaisser » le comptaient encore (3 articles annoncés, 2 visibles).
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const ligne = (debut: string) => { const i = app.indexOf(debut); expect(i).toBeGreaterThan(-1); return app.slice(i, app.indexOf('\n', i)); };

describe('1.390.156 — le plan de l\'Aide compte ce qu\'il montre', () => {
  it('la pastille d\'un thème ne compte pas l\'article d\'une page à venir', () => {
    const code = [ligne('const aideArts = t =>'), ligne('const aideChip = t =>')].join('\n');
    const h = (x: unknown) => String(x);
    const t = { id: 'encaisser', label: 'Encaisser', icon: '', articles: ['paiements', 'tresorerie', 'caisse'] };
    const jouer = (aVenir: string[]) => vm.runInNewContext(`${code}; aideChip(t)`, { t, h, aideIcone: () => '', aVenir: (id: string) => aVenir.includes(id) }) as string;
    expect(jouer(['caisse'])).toMatch(/<span class="hc-n">2<\/span>/);
    expect(jouer([])).toMatch(/<span class="hc-n">3<\/span>/);
  });

  it('la section compte et liste les mêmes articles, ceux de `aideArts`', () => {
    const i = app.indexOf('const aideSection = t =>');
    const section = app.slice(i, app.indexOf('</section>`;', i));
    expect(section).toMatch(/pl\(aideArts\(t\)\.length, 'article'\)/);
    expect(section).toMatch(/\$\{aideArts\(t\)\.map\(id =>/);
    expect(section).not.toMatch(/t\.articles/);
  });
});
