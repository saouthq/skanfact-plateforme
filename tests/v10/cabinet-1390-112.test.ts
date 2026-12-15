// 1.390.112 — La revue indépendante du 30/11/2026 : l'entrée d'un bien acheté dans l'année (CABPAIE-14), le tableau des
// biens qui s'additionne (CABPAIE-16), le mois validé et pas déclaré qui compte en retard (N2), la réponse corrigée (N1).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

type Obj = Record<string, unknown>;
const RACINE = path.resolve(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const KC = ecranDeLaPlateforme('compta.js') as { entreesManquantes: (l: Obj, a: number, b: Obj[]) => (Obj & { lignes: Obj[] })[] };

describe('1.390.112 — le Cabinet, quatre constats', () => {
  it('un bien acquis dans l\'exercice entre contre ce qui l\'a payé (404 proposé), un bien d\'avant contre le report à nouveau (CABPAIE-14)', () => {
    const fiche = (plus: Obj) => ({ id: 'f-0000-0001', libelle: 'Bien', compte: '2183', compteAmort: '28', valeur: 2400, duree: 3, methode: 'lineaire', origine: null, plan: [], ...plus });
    const livre = (f: Obj) => ({ ecritures: [], immobilisations: [f], audit: [], plan: [] });
    const cetteAnnee = KC.entreesManquantes(livre(fiche({ dateMiseEnService: '2026-03-01', dateAcquisition: '2026-03-01' })), 2026, []);
    expect(cetteAnnee[0]?.lignes.map((l) => `${l.compte} ${l.debit} ${l.credit}`)).toEqual(['2183 2400 0', '404 0 2400']);
    expect(cetteAnnee[0]?.aChoisir).toBe(true);
    const avant = KC.entreesManquantes(livre(fiche({ dateMiseEnService: '2025-01-01', dateAcquisition: '2025-01-01' })), 2026, []);
    expect(avant[0]?.lignes.map((l) => l.compte)).toEqual(['2183', '28', '12']);
    expect(avant[0]?.aChoisir).toBeUndefined();
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain("const choix = document.getElementById('im-ent-c');");
    expect(cab).toContain("if (choix) choix.onchange = () => { y = avecContre(choix.value);");
    expect(lire('modules/socle/aide/cabguide.js')).toContain("'im.entree.contre':");
  });

  it('la ligne d\'un bien sorti lit sa VNC du jour de la sortie : la colonne s\'additionne (CABPAIE-16)', () => {
    expect(lireEcran('v10/cabinet/app.js')).toContain('${esc(money(r.cession ? KC.round3((Number(r.valeur) || 0) - (Number(r.cumul) || 0)) : r.vnc))}');
  });

  it('un mois validé et pas déclaré, plus ancien que les échéances, compte en retard ; une seule lecture des retards (N2)', () => {
    const cab = lireEcran('v10/cabinet/app.js');
    expect(cab).toContain('function retardsTva() { return retardsConnus(); }');
    // (1.390.155, CP-5) Retournée vers la règle : un mois de la mission pas déclaré et plus ancien que les échéances compte
    // en retard, qu'il porte des écritures ou non (le tableau de bord le disait déjà).
    expect(cab).toContain(".filter(m => m.mois < fenetre && m.etape !== 'fini' && !m.avant && !faits.has(m.mois) && !deja.has(m.mois)).map(m => m.mois);");
    expect(cab).not.toMatch(/function retardsTva\(\) \{\s*const retard = new Map\(\);/);
  });

  it('une réponse corrigée le dit, garde la précédente, et sort l\'ancien fichier des pièces à saisir (N1)', () => {
    expect(lire('serveur/compta/questions.ts')).toContain("const liaison = q.reponse_message && q.reponse");
    expect(lire('base/migrations/0249_reponse_corrigee.sql')).toContain("classee_raison = 'double'");
    expect(lire('web/public/plateforme/messagerie.js')).toContain("texte: /^Réponse corrigée/.test(m.texte || '') ? m.texte : ''");
  });
});
