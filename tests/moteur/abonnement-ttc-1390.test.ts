// (1.390.34, issue 4 ENTREE-25) Le récapitulatif d'un abonnement : sans le total TVA et timbre compris (le serveur ne le
// connaît pas toujours), la ligne disparaissait et la fenêtre ne montrait qu'un HT. (1.390.388, Y23) On s'engage après avoir
// lu ce qu'on paiera : le total est toujours donné, sa remise déduite, et aux taux ordinaires tant que l'entreprise SkanFact
// n'est pas désignée.
// (1.390.361, L19) La fenêtre du récapitulatif vit dans abonnement-page.js, chargée à l'ouverture de la page.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';
import { netDUneOffre } from '../../serveur/abonnement/factures.ts';

const source = lireEcran('plateforme/abonnement-page.js');
const debut = source.indexOf('${ttc ? `<div class="abo-recap-total">');
const fin = source.indexOf("</dd></div>'}", debut) + "</dd></div>'}".length;
const tranche = source.slice(debut, fin);
const rendu = (ttc: string | undefined, plus: Record<string, unknown> = {}, apresRemise?: string) => {
  const c: Record<string, unknown> = { ttc, apresRemise, infos: { remise: null, estime: false, ...plus }, par: 'par mois', esc: (x: string) => x, montant: (x: string) => `${x} DT` };
  vm.runInNewContext(`this.r = \`${tranche}\`;`, c);
  return String(c.r).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
};

describe('le total à régler d\'un abonnement ne disparaît pas (1.390.34)', () => {
  it('la tranche est la ligne du total, et elle seule', () => {
    expect(debut).toBeGreaterThan(0);
    expect(tranche.length).toBeLessThan(900);
  });
  it('connu : le montant ; inconnu : précisé sur la facture', () => {
    expect(rendu('47,410')).toBe('Total à régler TVA et timbre fiscal compris 47,410 DT par mois');
    expect(rendu(undefined)).toBe('Total à régler TVA et timbre fiscal compris précisé sur la facture');
  });
  it('(Y23) la remise se déduit du total ; aux taux ordinaires, l\'écran le dit', () => {
    expect(rendu('38,128', { remise: { taux: 20 } }, '38,128')).toBe('Total à régler TVA et timbre fiscal compris 38,128 DT par mois');
    // Un serveur d'avant ne donne pas le total remisé : la ligne ne le prétend pas.
    expect(rendu('47,410', { remise: { taux: 20 } })).toBe('Total à régler, avant la remise TVA et timbre fiscal compris 47,410 DT par mois');
    expect(rendu('47,410', { estime: true })).toBe('Total à régler TVA et timbre fiscal compris, aux taux ordinaires 47,410 DT par mois');
  });
  it('(Y23) sans l\'entreprise SkanFact désignée, le total se compte aux taux ordinaires d\'une entreprise', () => {
    // 690 × 1,19 + 1 de timbre = 822,100 ; 39 × 1,19 + 1 = 47,410 ; et 20 % de remise : 552 × 1,19 + 1 = 657,880.
    expect(netDUneOffre({}, 'complet', 'annuel', 690_000n, '2026-12-23').net).toBe('822.100');
    expect(netDUneOffre({}, 'essentiel', 'mensuel', 39_000n, '2026-12-23').net).toBe('47.410');
    const remise = { nature: 'cabinet', taux: 20, groupe: null, cabinet: 'Cabinet Jlassi', jusquAu: null } as Parameters<typeof netDUneOffre>[5];
    expect(netDUneOffre({}, 'complet', 'annuel', 690_000n, '2026-12-23', remise).net).toBe('657.880');
  });
});
