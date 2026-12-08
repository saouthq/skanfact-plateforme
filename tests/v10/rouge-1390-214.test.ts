// (1.390.214) Le rouge du passage complet des preuves (run 47944384783, groupe 1) : la preuve « le refus du code qui suit sur
// le code de secours » restait verte une fois sur deux. Le parcours vérifiait l'absence du refus à l'instant du changement
// d'écran, avant le rendu qui marque la case neuve : il vérifie maintenant une absence qui DURE. Et cette vérification a
// montré un vrai défaut : un code faux, puis « Utiliser un code de secours » aussitôt, et le refus revenait en message passager
// une fraction de seconde plus tard — le message attendu « au cas où aucune case ne le montrerait » n'était pas annulé.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const sansCommentaires = (s: string) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

describe('(1.390.214) une absence se vérifie dans la durée', () => {
  it('effacer un refus annule aussi son message passager en attente', () => {
    const g = sansCommentaires(lire('web/src/geste.ts'));
    const refuser = g.slice(g.indexOf('const refuser = useCallback('), g.indexOf('const refuserTous = useCallback('));
    expect(refuser).toContain('enAttente.current = setTimeout(');
    expect(refuser.indexOf('clearTimeout(enAttente.current)')).toBeGreaterThan(-1);
    expect(refuser.indexOf('clearTimeout(enAttente.current)')).toBeLessThan(refuser.indexOf('enAttente.current = setTimeout('));
    const effacer = g.slice(g.indexOf('const effacer = useCallback('));
    expect(effacer.slice(0, effacer.indexOf('\n'))).toContain('clearTimeout(enAttente.current)');
    expect(effacer.slice(0, effacer.indexOf('\n'))).toContain('setFaute(null)');
  });

  it('le parcours du téléphone garde le refus absent pendant plusieurs rendus, à l\'aller comme au retour', () => {
    const t = lire('tests/web/parcours.test.ts');
    const debut = t.indexOf('const sansRefus = async () => {');
    expect(debut).toBeGreaterThan(0);
    const corps = t.slice(debut, t.indexOf('\n    };', debut));
    // Aucune attente qui laisserait passer le refus le temps qu'il parte : chaque relevé compte, dès le premier.
    expect(corps).not.toContain('expect.poll');
    expect(corps).toMatch(/for \(let i = 0; i < \d+; i\+\+\)/);
    expect(corps).toContain('[aria-invalid="true"]');
    expect(corps).toContain("phrase('connexion.code_faux')");
    expect(corps).toContain('waitForTimeout');
    expect(t.slice(debut, debut + 1200).match(/await sansRefus\(\);/g)?.length).toBe(2);
  });
});
