// (1.390.34, issue 4 ENTREE-25) Le récapitulatif d'un abonnement : sans le total TVA et timbre compris (le serveur ne le
// connaît pas toujours), la ligne disparaissait et la fenêtre ne montrait qu'un HT. Elle dit maintenant qu'il est précisé
// sur la facture.
// (1.390.361, L19) La fenêtre du récapitulatif vit dans abonnement-page.js, chargée à l'ouverture de la page.
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';

const source = lireEcran('plateforme/abonnement-page.js');
const debut = source.indexOf('${ttc ? `<div class="abo-recap-total">');
const fin = source.indexOf("</dd></div>'}", debut) + "</dd></div>'}".length;
const tranche = source.slice(debut, fin);
const rendu = (ttc: string | undefined) => {
  const c: Record<string, unknown> = { ttc, infos: { remise: null }, par: 'par mois', esc: (x: string) => x, montant: (x: string) => `${x} DT` };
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
});
