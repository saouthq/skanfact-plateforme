// 1.390.92 — Deux gestes du Cabinet (revue indépendante du 30/11/2026, UXC-4, UXC-6). La ligne d'un relevé proposait le
// compte de banque lui-même en contrepartie (532 contre 532, « rapprochée » sans bouger le livre) ; la validation d'un
// lot promettait de laisser au brouillard les écritures d'un mois déposé, et les validait quand même.
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/cabinet/app.js');
const tranche = (debut: string, fin: string) => { const i = app.indexOf(debut); return i < 0 ? '' : app.slice(i, app.indexOf(fin, i)); };

describe('1.390.92 — la banque et le lot du Cabinet', () => {
  it('la contrepartie d\'une ligne de relevé n\'est jamais le compte de banque du relevé (UXC-4)', () => {
    const corps = tranche('function ecrireDepuisBanque(', '\n  }\n');
    expect(corps.length).toBeGreaterThan(2000);
    expect(corps).toContain('KC.comptesProposables(s.livre.plan || []).filter(c => String(c.compte) !== String(R.compte))');
    expect(corps).toMatch(/if \(compte === String\(R\.compte\)\) return refus\(\$\('\[name=compte\]', rootModal\), `La contrepartie ne peut pas être le compte \$\{compte\} lui-même/);
  });

  // (1.390.249) Le lot DEMANDE pour un mois déposé : laissées, elles restent au brouillard et se nomment (la promesse de
  // la fenêtre, UXC-6) ; « les valider aussi » les fait partir (tests/web/mois-depose-1390-249.test.ts, à la souris).
  it('un lot ne valide pas à l\'insu du comptable les écritures d\'un mois déposé : laissées, elles restent au brouillard et se nomment (UXC-6)', () => {
    const corps = tranche('const deposes = cibles.filter(', 'if (r.refusees.length) await infoDialog(');
    expect(corps.length).toBeGreaterThan(1000);
    expect(corps).toContain('const aValider = aussi ? cibles : cibles.filter(e => !deposes.includes(e));');
    expect(corps).toContain("deposes.length > 1 ? 'Les valider aussi' : 'La valider aussi', false, 'Laisser au brouillard') : false;");
    expect(corps).toContain('ids: aValider.map(e => e.id)');
    expect(corps).not.toContain('ids: cibles.map(e => e.id)');
    expect(corps).toContain('const r = { ...r0, refusees: [...(r0.refusees || []), ...gardees] };');
    expect(corps).toMatch(/est déjà déclaré : elle reste au brouillard/);
  });
});
