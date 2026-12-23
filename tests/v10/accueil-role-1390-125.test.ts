// 1.390.125 — La revue indépendante du 30/11/2026 (COLLAB-19) : l'invité est accueilli sous le nom de son rôle, et qui gère
// l'équipe apprend par la cloche que quelqu'un l'a rejointe.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const app = lireEcran('v10/app.js');
const pont = lireEcran('plateforme/pont.js');
const tranche = (debut: string, fin: string) => { const i = app.indexOf(debut); expect(i).toBeGreaterThan(-1); const j = app.indexOf(fin, i); expect(j).toBeGreaterThan(i); return app.slice(i, j); };

describe('1.390.125 — l\'arrivée dans l\'équipe', () => {
  it('les rôles se nomment comme dans l\'écran de l\'équipe, « Magasinier et Paie »', () => {
    const code = tranche('function nomsDesRoles(roles) {', '\n  }\n') + '\n  }';
    const ROLES = { magasinier: ['Magasinier', ''], paie: ['Paie', ''], caissier: ['Caissier', ''] };
    const f = vm.runInNewContext(`${code}; nomsDesRoles`, { window: { SkanRoles: { ROLES } } }) as (r: string[]) => string;
    expect(f(['magasinier'])).toBe('Magasinier');
    expect(f(['magasinier', 'paie'])).toBe('Magasinier et Paie');
    expect(f(['caissier', 'magasinier', 'paie'])).toBe('Caissier, Magasinier et Paie');
    expect(f([])).toBe('');
    expect(f(['inconnu'])).toBe('inconnu');
  });

  it('l\'accueil d\'un membre dit bienvenue et nomme son rôle', () => {
    const acc = tranche('function accueilDuRole() {', '\n  }\n');
    // (1.390.191) Le pont en ligne porte toujours `droitsDossier` : le rôle se lit sans demander s'il existe.
    expect(acc).toMatch(/const roles = nomsDesRoles\(\(bridge\.droitsDossier\(\)\.roles\) \|\| \[\]\);/);
    expect(acc).toMatch(/<h2>Bienvenue dans \$\{h\(company\(\)\.name/);
    expect(acc).toMatch(/Tu y es <b id="accueil-role-nom">\$\{h\(roles\)\}<\/b> : ce rôle/);
  });

  it('la cloche porte une nouvelle par arrivée, qui ouvre l\'équipe', () => {
    const n = tranche('window.__nouvelles = () => {', 'nouvellesGardees = { t: Date.now(), l };');
    expect(n).toMatch(/for \(const a of \(\(bridge\.droitsDossier\(\)\.arrivees\) \|\| \[\]\)\)/);
    // Le texte de la nouvelle, pas le commentaire qui l'explique (il porte les mêmes mots).
    expect(n).toMatch(/html: `<b>\$\{h\(a\.nom \|\| 'Quelqu\\'un'\)\}<\/b> a rejoint l'équipe/);
    expect(n).toMatch(/faire: \(\) => allerParametres\('equipe', 'p-equipe'\)/);
  });

  it('le pont transmet les rôles et les arrivées, et garde les rôles pour le hors-ligne', () => {
    expect(pont).toMatch(/mesRoles = d && Array\.isArray\(d\.roles\) \? d\.roles\.map\(String\) : \[\]; arrivees = d && Array\.isArray\(d\.arrivees\) \? d\.arrivees : \[\];/);
    // (1.390.396) Et la mission du cabinet, à la suite.
    expect(pont).toMatch(/paieCachee, validerInventaire, couts, roles: \[\.\.\.mesRoles\], arrivees: \[\.\.\.arrivees\], mission: \[\.\.\.mission\] \}\),/);
    expect(pont).toMatch(/paieCachee, validerInventaire, couts, roles: \[\.\.\.mesRoles\], mission: \[\.\.\.mission\] \} \}\);/);
  });
});
