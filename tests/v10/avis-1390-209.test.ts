// (1.390.209) Les gestes qui touchent la sécurité du compte se disent à son adresse, comme l'adresse changée et la clé
// d'accès ajoutée : le mot de passe changé, de nouveaux codes de secours, un appareil ou une clé d'accès retirés.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

describe('(1.390.209) les avis des gestes de sécurité du compte', () => {
  it('un appareil retiré se dit à l\'adresse du compte, après le retrait seulement', () => {
    const r = sansCommentaires(lire('serveur/routes/socle.ts'));
    const route = r.slice(r.indexOf("methode: 'DELETE', chemin: '/moi/appareils/:appareil'"));
    const corps = route.slice(0, route.indexOf('ajouter('));
    expect(corps).toContain("if (ok) await prevenirLeCompte(ctx, qui, 'appareil_retire');");
    expect(corps.indexOf('revoquerAppareil(')).toBeLessThan(corps.indexOf('prevenirLeCompte('));
  });
  it('chaque avis a son objet et son texte, qui nomment l\'aide et rien d\'autre du compte', () => {
    const textes = lire('textes/socle.ts');
    for (const k of ['mot_de_passe_change', 'secours_nouveaux', 'appareil_retire', 'cle_retiree']) {
      expect(textes).toContain(`'compte.${k}_objet':`);
      const t = textes.slice(textes.indexOf(`'compte.${k}_texte':`));
      expect(t.slice(0, t.indexOf('\n'))).toContain('{aide}');
    }
    const c = sansCommentaires(lire('serveur/compte.ts'));
    expect(c).toMatch(/const courriel = ctx\.courriel;\n\s+if \(!courriel\) return;/);
  });
});
