// L'envoi des photos d'un classeur d'usine, sans navigateur (1.390.513 ; docs/catalogue.md, « Les photos du fichier de l'usine ») : ce qu'un écran ne montre
// pas facilement. L'import lui-même se joue à l'écran (`tests/web/photos-fichier-1390-513.test.ts`).

import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

type Article = { id: string; photo?: string; icone?: string };
type Parties = { dit: (seules?: boolean) => string; poser: (l: Article[], idDe?: (x: string) => string) => (l: Article[]) => void };
type Lot = { mettre: boolean; pour: (l: { n: number; article: string; image?: boolean }[]) => { combien: number }; envoyer: (x: unknown, layer: { isConnected: boolean }, bouton: { textContent?: string; disabled?: boolean }) => Promise<Parties | null> };
const monter = (photos: number, deposer: (nom: string) => Promise<string>) => {
  const retires: string[] = [], w = {} as { SkanPhotosFichier: (o: unknown) => { avec: (m: Map<number, unknown>) => Lot } };
  (new Function('window', lireEcran('v10/photos-fichier.js')) as (x: unknown) => void)(w);
  const lot = w.SkanPhotosFichier({
    $$: () => [], pl: (n: number, un: string, des?: string) => `${n} ${n > 1 ? des ?? `${un}s` : un}`,
    bridge: { photoDuFichier: async (b: Blob) => { const nom = await b.text(); return { vue: '', deposer: () => deposer(nom) }; }, removeAttachment: async (_: string, id: string) => { retires.push(id); } },
  }).avec(new Map(Array.from({ length: photos }, (_, i) => [i + 2, { type: 'image/png', nom: `m${i + 2}`, octets: async () => new TextEncoder().encode(`m${i + 2}`) }])));
  const x = lot.pour(Array.from({ length: photos }, (_, i) => ({ n: i + 2, article: `a${i + 2}` })));
  return { lot, x, retires, layer: { isConnected: true }, bouton: {} as { textContent?: string } };
};

describe('L\'envoi des photos d\'un classeur (1.390.513)', () => {
  it('trois à la fois, jamais plus : la liaison d\'un magasin a autre chose à porter', async () => {
    let ensemble = 0, plus = 0;
    const m = monter(12, async (nom) => { plus = Math.max(plus, ++ensemble); await new Promise((ok) => { setTimeout(ok, 5); }); ensemble--; return `id-${nom}`; });
    const parties = await m.lot.envoyer(m.x, m.layer, m.bouton);
    expect([plus, m.bouton.textContent, parties?.dit(), parties?.dit(true)]).toEqual([3, 'Photos : 12 sur 12…', '12 photos', '12 photos mises sur leurs articles']);
  });

  it('une image choisie pendant l\'envoi reste, et « Annuler » ne reprend que ce que l\'import a mis', async () => {
    const m = monter(3, async (nom) => `id-${nom}`), parties = await m.lot.envoyer(m.x, m.layer, m.bouton);
    const catalogue: Article[] = [{ id: 'a2' }, { id: 'a3', icone: 'lampe' }, { id: 'a4' }], rendre = parties?.poser(catalogue);
    expect(catalogue).toEqual([{ id: 'a2', photo: 'id-m2' }, { id: 'a3', icone: 'lampe' }, { id: 'a4', photo: 'id-m4' }]);
    // Entre l'import et « Annuler », quelqu'un a mis la sienne.
    const apres: Article[] = [{ id: 'a2', photo: 'la-sienne' }, { id: 'a3', icone: 'lampe' }, { id: 'a4', photo: 'id-m4' }];
    rendre?.(apres);
    expect(apres).toEqual([{ id: 'a2', photo: 'la-sienne' }, { id: 'a3', icone: 'lampe' }, { id: 'a4' }]);
    await expect.poll(() => [...m.retires].sort()).toEqual(['id-m2', 'id-m3', 'id-m4']);
  });

  it('décochée, la case n\'envoie rien', () => {
    const m = monter(2, async () => 'id');
    m.lot.mettre = false;
    expect([m.x.combien, m.lot.pour([{ n: 2, article: 'a' }, { n: 3, article: 'b' }]).combien]).toEqual([2, 0]);
  });
});
