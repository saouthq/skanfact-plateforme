// 1.390.128 — La revue indépendante du 30/11/2026 (CABSAISIE-22) : la fin de novembre, importée après le relevé du 03 au
// 16/11, prend pour début la fin de ce relevé (et non celle d'octobre), et son titre dit la banque tapée.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');
const releves = [{ compte: '5321', au: '2026-10-31', soldeFin: 60575.251 }, { compte: '5321', au: '2026-11-16', soldeFin: 60871.721 }];

describe('1.390.128 — le relevé qui suit', () => {
  it('le relevé qui finit le jour où le suivant commence est le précédent, pour la proposition comme pour le verdict', () => {
    const i = cab.indexOf('const prec = (s.livre.releves || []).filter(r => r.compte === compte && r.au && r.au <= premiere)');
    expect(i).toBeGreaterThan(-1);
    const j = cab.indexOf('const prec = autres.filter(r => r.au && du && r.au <= du)');
    expect(j).toBeGreaterThan(-1);
    // La règle jouée : la première ligne du nouveau fichier est le 16/11.
    const premiere = '2026-11-16';
    const prec = releves.filter((r) => r.compte === '5321' && r.au && r.au <= premiere).sort((x, y) => String(x.au).localeCompare(String(y.au))).pop();
    expect(prec?.soldeFin).toBe(60871.721);
  });
  it('le titre dit la banque tapée', () => {
    expect(cab).toMatch(/\$\{\(v\('banque'\) \|\| nomBq\) \? ` \$\{v\('banque'\) \|\| nomBq\}` : ''\}`;/);
  });
});
