// 1.390.101 — « À décider » relit le RIB de l'entreprise SkanFact (revue indépendante du 30/11/2026, NCONS-6, NCONS-8).
// Le refus « pas de RIB » est gardé tel qu'il a été écrit ; le RIB posé, la ligne disait encore qu'il manquait, à côté
// de « prépare-la sur cette offre ». Et le motif, une phrase entière, se collait après deux-points (« : La fiche… »).
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ribDuRefus } from '../../serveur/console/decider.ts';
import { motif, rendre } from '../../textes/index.ts';
import '../../serveur/abonnement/textes.ts';

describe('1.390.101 — « À décider » relit le RIB', () => {
  it('le refus « pas de RIB » se relit contre la fiche d\'aujourd\'hui ; un autre refus reste ce qu\'il est (NCONS-6)', () => {
    const sansRib = rendre(motif('abonnement.facture.sans_rib'), 'fr');
    expect(ribDuRefus(sansRib, false)).toBe('attend');
    expect(ribDuRefus(sansRib, true)).toBe('pose');
    expect(ribDuRefus(rendre(motif('abonnement.facture.deja_preparee'), 'fr'), true)).toBeNull();
    expect(ribDuRefus(null, true)).toBeNull();
  });

  it('la console a une phrase par état du RIB, une seule consigne chacune, et le motif vient après un point (NCONS-6, NCONS-8)', () => {
    const t = fs.readFileSync('web/console/src/textes.ts', 'utf8');
    const texte = (k: string) => t.match(new RegExp(`'${k.replace(/\./g, '\\.')}': '((?:[^'\\\\]|\\\\.)*)'`))?.[1] ?? '';
    for (const k of ['facture_cabinet', 'offre_choisie_refus']) expect(texte(`console.ecran.decider.${k}`)).toMatch(/\. \{motif\} /);
    expect(texte('console.ecran.decider.offre_choisie_rib_pose')).not.toMatch(/Prépare-la|prépare-la/);
    expect(texte('console.ecran.decider.offre_choisie_rib')).toMatch(/ne la prépare pas à la main/);
    const accueil = fs.readFileSync('web/console/src/ecrans/Accueil.tsx', 'utf8');
    expect(accueil).toContain("l.rib ? `console.ecran.decider.facture_cabinet_rib${l.rib === 'pose' ? '_pose' : ''}`");
    expect(accueil).toContain("l.rib ? `console.ecran.decider.offre_choisie_rib${l.rib === 'pose' ? '_pose' : ''}`");
    const routes = fs.readFileSync('serveur/console/routes.ts', 'utf8');
    expect(routes.match(/ribPose: [^\n]*sansRib === false/g)?.length).toBe(2);
  });
});
