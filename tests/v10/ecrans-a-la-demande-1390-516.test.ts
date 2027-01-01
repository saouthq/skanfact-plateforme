// (01/01/2027 ; docs/hors-ligne.md, H20) Un écran à la demande (la caisse, la paie, l'import d'une facture…) sur un réseau qui est là et ne donne plus rien : ce qu'en
// fait leur porte commune (plateforme/version-ecrans.js), dans un bac à sable dont on avance l'horloge. À la souris : tests/web/reseau-qui-se-tait-1390-516.test.ts.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const PORTE = lireEcran('plateforme/version-ecrans.js');
type Script = { src: string; onload: () => void; onerror: () => void };

const monter = (repond: boolean) => {
  let heure = 0;
  const minuteurs: { a: number; f: () => unknown }[] = [], t = { scripts: [] as Script[], sondes: [] as number[], pages: 0 };
  const bac = vm.createContext({
    URL, setTimeout: (f: () => unknown, ms: number) => { minuteurs.push({ a: heure + ms, f }); },
    document: {
      baseURI: 'http://x/v10/', readyState: 'complete', addEventListener: () => undefined, querySelector: () => ({ getAttribute: () => '/v10/caisse.js:abc' }),
      createElement: () => ({ remove: () => undefined }), head: { appendChild: (s: Script) => { t.scripts.push(s); } },
    },
    sessionStorage: { getItem: () => null, removeItem: () => undefined }, location: { pathname: '/v10/' },
    fetch: () => { t.pages++; return new Promise(() => undefined); },
    SkanPoste: { repond: () => { t.sondes.push(heure / 1000); return Promise.resolve(repond); } },
  });
  bac.window = bac;
  vm.runInContext(PORTE, bac);
  const souffler = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  const avancer = async (ms: number) => {
    const fin = heure + ms;
    for (;;) {
      await souffler();
      const i = minuteurs.findIndex((m) => m.a <= fin && m.a === Math.min(...minuteurs.map((x) => x.a)));
      if (i < 0) break;
      const [m] = minuteurs.splice(i, 1);
      heure = m?.a ?? heure;
      m?.f();
    }
    heure = fin;
    await souffler();
  };
  const charger = (o?: { fond: boolean }) => {
    const s = { etat: 'attend' };
    void (bac.SkanEcrans as { charger: (n: string, o?: object) => Promise<boolean> }).charger('caisse.js', o).then((ok) => { s.etat = ok ? 'venu' : 'pas venu'; });
    return s;
  };
  return { t, avancer, charger };
};

describe('un écran à la demande, sur un réseau qui se tait', () => {
  it('six secondes sans lui, le serveur muet : c\'est comme sans réseau. Il sert quand il finit par arriver, et ne se joue qu\'une fois', async () => {
    const m = monter(false), geste = m.charger();
    await m.avancer(5_900);
    expect([geste.etat, m.t.sondes]).toEqual(['attend', []]);
    await m.avancer(200);
    // La page servie ne se demande pas non plus : elle ne viendrait pas.
    expect([geste.etat, m.t.sondes, m.t.pages]).toEqual(['pas venu', [6], 0]);
    const encore = m.charger();
    await m.avancer(1_000);
    expect([encore.etat, m.t.scripts.map((s) => s.src)]).toEqual(['attend', ['http://x/v10/caisse.js']]);
    m.t.scripts[0]?.onload();
    await m.avancer(0);
    const apres = m.charger();
    await m.avancer(0);
    expect([encore.etat, apres.etat, m.t.scripts.length]).toEqual(['venu', 'venu', 1]);
  });

  it('une connexion lente n\'est pas un silence : tant que le serveur répond, l\'écran s\'attend ; une fois là, plus rien ne se demande', async () => {
    const m = monter(true), geste = m.charger();
    await m.avancer(20_000);
    expect([geste.etat, m.t.sondes]).toEqual(['attend', [6, 12, 18]]);
    m.t.scripts[0]?.onload();
    await m.avancer(60_000);
    expect([geste.etat, m.t.sondes]).toEqual(['venu', [6, 12, 18]]);
  });

  it('un écran gardé d\'avance, que personne n\'attend, ne demande rien', async () => {
    const m = monter(false), fond = m.charger({ fond: true });
    await m.avancer(60_000);
    expect([fond.etat, m.t.sondes]).toEqual(['attend', []]);
  });
});
