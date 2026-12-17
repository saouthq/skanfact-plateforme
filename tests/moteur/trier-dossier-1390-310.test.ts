// Le tri d'un dossier entier (1.390.310 ; maquette validée par Skander le 16/12/2026) : sur l'ordinateur, d'après les noms
// seuls. Le dossier ressemble à celui d'un restaurant (photos de factures rangées par mois, chiffre d'affaires, économat,
// salaires, menu), avec ce qu'un vrai dossier traîne : fichiers du système, une vidéo, une photo d'iPhone, une archive.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type F = { rel: string; name: string; size: number; type?: string; tropLourd?: boolean; motif?: string };
type Tri = { factures: number[]; documents: { i: number; dest: string; coche: boolean; tableur: boolean }[]; cotes: { i: number; raison: string }[]; systeme: number; dossiers: number; periode: { de: string; a: string } | null; poids: number };
const C = ecranDeLaPlateforme('core.js') as { trierDossier: (f: F[]) => Tri; moisDuChemin: (r: string) => string | null };
const f = (rel: string, size = 1000, tropLourd = false): F => ({ rel, name: rel.split('/').pop() ?? rel, size, tropLourd });

describe('le tri d\'un dossier entier, d\'après les noms', () => {
  const dossier = [
    f('jolene/01-2024/IMG_0001.jpg', 2_400_000), f('jolene/01-2024/IMG_0002.JPG', 2_100_000), f('jolene/mars 2025/scan facture.pdf', 300_000),
    f('jolene/2026-11/IMG_0981.png'), f('jolene/Factures fournisseurs/Ben Salah.pdf'), f('jolene/03-2024/facture fournisseur Sotumag.jpg'),
    f('jolene/CA 2024.xlsx'), f('jolene/chiffre d\'affaires 2025.xlsx'), f('jolene/salaires 2025.xlsx'), f('jolene/menu.pdf'),
    f('jolene/economat.xlsx'), f('jolene/divers.xlsx'), f('jolene/Liste fournisseurs.xlsx'),
    f('jolene/bulletins/salaire mars.pdf'), f('jolene/video cuisine.mp4'), f('jolene/IMG_2001.HEIC'), { ...f('jolene/archives.zip'), motif: 'archive qui ne s\'ouvre pas : protégée par un mot de passe' },
    f('jolene/notes.docx'), f('jolene/.DS_Store'), f('jolene/__MACOSX/._IMG_0001.jpg'), f('jolene/Thumbs.db'),
    f('jolene/12-2025/enorme.jpg', 400_000_000, true), f('jolene/plan.dwg'),
    // (1.390.329) Skander : « on doit pouvoir lire tous les formats ». Un HEIC d'iPhone, un TIFF de scanner : le navigateur les convertit.
    f('jolene/scan 0001.tif'), f('jolene/vieux.rar'),
  ];
  const t = C.trierDossier(dossier);
  const noms = (ix: number[]) => ix.map((i) => dossier[i]?.name);

  it('les photos (HEIC et TIFF compris) et les PDF vont aux factures d\'achat, même sous « Factures fournisseurs » ou nommées « facture fournisseur »', () => {
    expect(noms(t.factures)).toEqual(['IMG_0001.jpg', 'IMG_0002.JPG', 'scan facture.pdf', 'IMG_0981.png', 'Ben Salah.pdf', 'facture fournisseur Sotumag.jpg', 'IMG_2001.HEIC', 'scan 0001.tif']);
  });
  it('chaque tableur ou document nommé va à sa page ; l\'économat et un tableur muet attendent la personne', () => {
    expect(t.documents.map((d) => [dossier[d.i]?.name, d.dest, d.coche])).toEqual([
      ['CA 2024.xlsx', 'ventes', true], ['chiffre d\'affaires 2025.xlsx', 'ventes', true], ['salaires 2025.xlsx', 'salaries', true],
      ['menu.pdf', 'catalogue', true], ['economat.xlsx', 'stock', false], ['divers.xlsx', 'achats', false], ['Liste fournisseurs.xlsx', 'fournisseurs', true],
    ]);
  });
  it('ce qui ne se lit pas est laissé de côté avec sa raison ; les fichiers du système ne se comptent même pas', () => {
    expect(t.cotes.map((c) => [dossier[c.i]?.name, c.raison.split(' ')[0]])).toEqual([
      ['salaire mars.pdf', 'bulletin'], ['video cuisine.mp4', 'vidéo'], ['archives.zip', 'archive'],
      ['notes.docx', 'texte'], ['enorme.jpg', 'fichier'], ['plan.dwg', 'format'], ['vieux.rar', 'archive'],
    ]);
    expect(t.systeme).toBe(3);
  });
  it('la période se lit dans les noms des dossiers, et le poids ne compte que ce qui est au dossier', () => {
    expect(t.periode).toEqual({ de: '2024-01', a: '2026-11' });
    expect(C.moisDuChemin('x/Janvier 2025/a.jpg')).toBe('2025-01');
    expect(C.moisDuChemin('x/2025.03/a.jpg')).toBe('2025-03');
    expect(C.moisDuChemin('x/divers/a.jpg')).toBeNull();
    expect(t.poids).toBe(dossier.filter((x) => !/^(\.|Thumbs|\._)/.test(x.name)).reduce((s, x) => s + x.size, 0));
    expect(t.dossiers).toBe(7);
  });
});
