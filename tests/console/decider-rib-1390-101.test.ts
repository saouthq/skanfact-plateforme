// 1.390.101 — « À décider » relit le RIB de l'entreprise SkanFact (revue indépendante du 30/11/2026, NCONS-6, NCONS-8).
// Le refus « pas de RIB » est gardé tel qu'il a été écrit ; le RIB posé, la ligne disait encore qu'il manquait, à côté
// de « prépare-la sur cette offre ». Et le motif, une phrase entière, se collait après deux-points (« : La fiche… »).
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ribDuRefus } from '../../serveur/console/decider.ts';
import { motif, rendre } from '../../textes/index.ts';
import '../../serveur/abonnement/textes.ts';
import '../../web/console/src/textes.ts';
import { voir, type LigneRangee } from '../../web/console/src/accueil.ts';

describe('1.390.101 — « À décider » relit le RIB', () => {
  it('le refus « pas de RIB » se relit contre la fiche d\'aujourd\'hui ; un autre refus reste ce qu\'il est (NCONS-6)', () => {
    const sansRib = rendre(motif('abonnement.facture.sans_rib'), 'fr');
    expect(ribDuRefus(sansRib, false)).toBe('attend');
    expect(ribDuRefus(sansRib, true)).toBe('pose');
    expect(ribDuRefus(rendre(motif('abonnement.facture.deja_preparee'), 'fr'), true)).toBeNull();
    expect(ribDuRefus(null, true)).toBeNull();
  });

  it('la console a une phrase par état du RIB, une seule consigne chacune, et le motif vient après un point (NCONS-6, NCONS-8)', () => {
    const texte = (k: string) => rendre(motif(k, { quoi: 'Essentiel, au mois', motif: 'Il manque X.', debut: '28/12/2026', qui: 'Q', le: '28/12/2026' }), 'fr');
    for (const k of ['console.ecran.jour.ligne.cabinet', 'console.ecran.jour.ligne.choisie_refus', 'console.ecran.decider.offre_choisie_refus']) expect(texte(k)).toMatch(/\. Il manque X\./);
    // La fiche du client, qui dit tout ; l'accueil, plus court : posé ou attendu, le RIB fait partir la facture seule.
    expect(texte('console.ecran.decider.offre_choisie_rib_pose')).not.toMatch(/prépare-la/i);
    expect(texte('console.ecran.decider.offre_choisie_rib')).toMatch(/ne la prépare pas à la main/);
    // L'accueil : une phrase par état, et jamais « Préparer sa facture » quand elle part d'elle-même.
    const base = { repere: 'r', groupe: 'aujourdhui', gravite: 2, reportMax: null, roles: ['direction'], enPlus: {}, a: null, report: null } as const;
    const ligne = (o: object) => o as unknown as LigneRangee;
    const choisie = (o: object) => voir(ligne({ ...base, sorte: 'offre_choisie', ouvre: 'fiche', entreprise: { id: 'e', nom: 'E' }, offre: 'essentiel', periodicite: 'mensuel', le: '2026-12-28T08:00:00Z', par: null, ...o }), '2026-12-28', true);
    const cabinet = (o: object) => voir(ligne({ ...base, sorte: 'facture_cabinet', ouvre: 'cabinet', cabinet: { id: 'c', nom: 'C' }, debut: '2026-12-28', le: '2026-12-28T08:00:00Z', motif: 'Il manque X.', ...o }), '2026-12-28', true);
    expect(choisie({ refus: 'Il manque X.', rib: 'attend' }).phrase).toMatch(/partira seule dès que l'entreprise SkanFact aura son RIB/);
    expect(choisie({ refus: 'Il manque X.', rib: 'pose' }).phrase).toMatch(/part seule demain, il n'y a rien à préparer/);
    for (const rib of ['attend', 'pose']) expect(choisie({ refus: 'Il manque X.', rib }).geste.texte).toBe('Ouvrir la fiche');
    expect(choisie({ refus: 'Il manque X.', rib: null })).toMatchObject({ phrase: expect.stringMatching(/mais sa facture ne s'est pas faite seule\. Il manque X\./), geste: { texte: 'Préparer sa facture', facturer: true } });
    expect(cabinet({ rib: 'attend' }).phrase).toMatch(/partira seule dès que l'entreprise SkanFact aura son RIB/);
    expect(cabinet({ rib: 'pose' }).phrase).toMatch(/part seule demain, il n'y a rien à faire/);
    expect(cabinet({ rib: null }).phrase).toMatch(/ne s'est pas faite\. Il manque X\./);
    const routes = fs.readFileSync('serveur/console/routes.ts', 'utf8');
    // L'accueil, la fiche d'une entreprise et celle d'un cabinet (1.390.496).
    expect(routes.match(/ribPose: [^\n]*sansRib === false/g)?.length).toBe(3);
  });
});
