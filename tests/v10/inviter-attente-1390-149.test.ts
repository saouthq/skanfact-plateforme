// 1.390.149 — La revue indépendante (CP-31) : sur la fiche d'un dossier tenu, « Inviter le client sur SkanFact… » restait
// proposé à côté d'une invitation déjà partie. Le bouton suit la carte de l'invitation : il mène à celle qui attend.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const cab = lireEcran('v10/cabinet/app.js');

describe('1.390.149 — le bouton d\'invitation sait qu\'une invitation attend', () => {
  it('il lit la carte (le bouton « Envoyer un nouveau lien » n\'existe que quand une invitation attend), et la suit', () => {
    const i = cab.indexOf('const majInviter = () => {');
    expect(i).toBeGreaterThan(-1);
    const bloc = cab.slice(i, cab.indexOf('obs.observe(rj, { childList: true });', i) + 40);
    expect(bloc).toMatch(/const attend = !!\$\('#rejoindre-renvoyer', rj\);/);
    expect(bloc).toMatch(/attend \? `\$\{CD_IC\.inviter\} Invitation envoyée : la voir` : `\$\{CD_IC\.inviter\} Inviter \$\{prenomInv\} sur SkanFact…`/);
    // La carte se redessine elle-même (inviter, renvoyer, annuler) : le bouton la suit au lieu de la lire une fois.
    expect(bloc).toMatch(/new MutationObserver\(\(\) => \{ if \(!rj\.isConnected\) \{ obs\.disconnect\(\); return; \} majInviter\(\); \}\)/);
  });

  it('la carte n\'a « Envoyer un nouveau lien » que pour une invitation en cours', () => {
    const pont = lireEcran('plateforme/pont-cabinet.js');
    const i = pont.indexOf('async function dessinerRejoindre(zone, d) {');
    const f = pont.slice(i, pont.indexOf('\n  }\n', i));
    const avec = f.indexOf('id="rejoindre-renvoyer"'), sans = f.indexOf('id="rejoindre-inviter"');
    expect(avec).toBeGreaterThan(-1);
    expect(f.slice(f.indexOf('if (inv) {'), f.indexOf('return;', f.indexOf('if (inv) {')))).toContain('id="rejoindre-renvoyer"');
    expect(sans).toBeGreaterThan(avec);
  });
});
