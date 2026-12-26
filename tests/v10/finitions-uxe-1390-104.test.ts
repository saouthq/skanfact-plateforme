// 1.390.104 — Six finitions de la revue indépendante du 30/11/2026 (#37, UXE-3, 4, 5, 8, 13, 15).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { lireEcran } from '../../commun/assemblage.ts';

const app = () => lireEcran('v10/app.js') + lireEcran('v10/paie.js');
const lire = (f: string) => readFileSync(f, 'utf8');

describe('1.390.104 — les finitions de la revue (UXE)', () => {
  it('UXE-3 : le pied du téléphone dit le montant de la carte, zéro pour une pièce sans ligne', () => {
    // (1.390.389) Une facture et un avoir passent par le chiffre du pied (`netDuPied`), les autres pièces par leur case.
    expect(app()).toContain('poserNetTel(netDuPied(sansLigne ? { ...t, netToPay: 0 } : t), cur);');
    expect(app()).toContain("nt.textContent = C.money(sansLigne && !isQ ? 0 : isQ || !isProforma ? t.totalTTC : net, cur);");
  });

  it('UXE-4 : la pièce rangée au journal se dit sans les mots du comptable, vente et achat', () => {
    const a = app();
    expect(a).toContain("const enComptabiliteDit = cab => (cab ? 'Ton comptable la retrouve dans ses livres et la validera.' : 'Rangée dans ta comptabilité : rien à faire de ton côté.');");
    expect(a.match(/: enComptabiliteDit\(cab\)\.replace\(/g)?.length).toBe(2);
    expect(a).not.toMatch(/au brouillard : \$\{cab \? 'ton cabinet la validera' : 'pas encore validée'\}/);
  });

  it('UXE-5 et UXE-8 : on crée son compte, et la vitrine ne promet pas El Fatoora', () => {
    const t = lire('web/src/textes.ts');
    expect(t).toContain("'ecran.connexion.creer_entreprise': 'créer mon compte entreprise',");
    expect(t).toContain("'ecran.connexion.creer_cabinet': 'créer mon compte comptable',");
    expect(t).toContain("'ecran.vitrine.acceptee': 'numérotée et scellée',");
    // Le badge de la facture d'exemple ne dit plus « acceptée » ; la seule mention d'El Fatoora dit « à venir ».
    expect(t).not.toMatch(/'ecran\.vitrine\.[a-z_]+': '[^']*accept[ée]+ par El Fatoora/);
    expect(t).toContain("'ecran.vitrine.point_ttn': 'facture électronique El Fatoora (à venir)',");
  });

  it('UXE-13 : sur une tablette, la frise des mois passe sur deux rangées de six', () => {
    const css = lire('web/public/plateforme/comptabilite.css');
    expect(css).toMatch(/@media \(min-width: 761px\) and \(max-width: 1000px\) \{\n {2}\.cp-an \{ grid-template-columns: repeat\(6, minmax\(0, 1fr\)\); \}/);
  });

  // Son rang (avant « Tu dois ») valait pour des cartes sur deux colonnes ; depuis le dessin du 23/12/2026, les trois se lisent l'une sous l'autre.
  it('UXE-15 : au téléphone, « Facturé ce mois » reste', () => {
    const css = lire('web/public/plateforme/piece.css');
    expect(css).not.toContain('#view .stats.a-ch > .stat.ch-c:nth-child(n+3) { display: none; }');
    expect(css).toContain('#view .stats.a-ch > .stat.ch-c:not([data-stat="encaisser"], [data-stat="ca-mois"], [data-stat="dois"]) { display: none; }');
    expect(css).not.toContain('#view .stats.a-ch > .stat.ch-c[data-stat="ca-mois"] { order');
  });
});
