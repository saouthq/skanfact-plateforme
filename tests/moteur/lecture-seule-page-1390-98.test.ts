// 1.390.98 — La page ouverte apprend la lecture seule du site (revue indépendante du 30/11/2026, NCONS-2), et la fiche d'un
// client ne montre que ce qui le concerne (NCONS-3, éprouvé par le serveur dans tests/abonnement/abonnement-cabinet.test.ts).
// Pendant une lecture seule, l'éditeur disait « Le serveur ne répond pas » et réessayait toutes les cinq secondes ; le bandeau
// d'une lecture seule annulée, puis levée, restait sur la page ouverte jusqu'à la relecture de l'heure.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const pont = readFileSync(path.join(import.meta.dirname, '../../web/public/plateforme/pont.js'), 'utf8');
const message = readFileSync(path.join(import.meta.dirname, '../../web/public/plateforme/message.js'), 'utf8');

describe('1.390.98 — la lecture seule apprise par la page ouverte', () => {
  it('l\'éditeur dit la lecture seule et son heure, sans réessayer toutes les cinq secondes (NCONS-2)', () => {
    const app = lireEcran('v10/app.js');
    const i = app.indexOf('echecDansLaPage = e => {');
    const corps = app.slice(i, app.indexOf('    };\n', i));
    expect(i).toBeGreaterThan(0);
    const branche = corps.slice(corps.indexOf('if (e && e.lectureSeule && e.lectureSeule.fin) {'), corps.indexOf('return true;\n      }'));
    expect(branche).toContain('SkanFact est en lecture seule jusqu\'à');
    expect(branche).not.toContain('Le serveur ne répond pas');
    expect(branche).not.toMatch(/setTimeout\(/);
    // La branche passe AVANT la phrase de la panne.
    expect(corps.indexOf('e.lectureSeule.fin')).toBeLessThan(corps.indexOf('Le serveur ne répond pas'));
  });

  it('le pont relit le bandeau quand le serveur dit « lecture seule », quand une écriture repasse, et toutes les cinq minutes (NCONS-2)', () => {
    expect(pont).toContain("if ((lu && lu.lectureSeule && !r.ok) || (r.ok && methode !== 'GET')) etatDuSite(!r.ok);");
    expect(pont).toMatch(/const etatDuSite = \(\/\*\* @type \{boolean\} \*\/ x\) => \/\*\* @type \{any\} \*\/ \(window\)\.SkanMessage\?\.etat\(x, lireMessageClients, messageClients\);/);
    expect(pont).toContain('(window).SkanMessage?.suivre(lireMessageClients);');
    expect(message).toMatch(/function etat\(lecture, relire, courant\) \{[\s\S]{0,200}relire\(\);/);
    expect(message).toMatch(/setInterval\(\(\) => \{ if \(document\.visibilityState !== 'hidden'\) relire\(\); \}, 5 \* 60 \* 1000\)/);
  });
});
