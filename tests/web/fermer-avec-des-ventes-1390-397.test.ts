// Fermer la caisse avec des ventes gardées sans réseau (1.390.397, relecture ; docs/caisse.md, « Un gros écart se recompte »). Ines encaisse
// 45 dinars pendant une coupure, puis compte juste : le serveur, qui ne connaissait pas cette vente, disait « ton compte ne tombe pas juste ».
//   - les ventes gardées partent d'abord, et le Z les compte ;
//   - le serveur en refuse une : l'écran dit combien, et ses espèces ; elle ferme sans elle si elle le veut, sans question ni mot à écrire.
// Et la fenêtre du Z quittée par Échap laisse un écran juste : la caisse est fermée.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net } from './atelier-ventes.ts';

describe('fermer la caisse avec des ventes gardées', () => {
  const a = atelier('fermer-ventes-1390-397');

  it('elles partent d\'abord ; refusée par le serveur, une vente se dit, et la caisse se ferme quand même', async () => {
    const { jeton } = await a.personne('salma');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine', managerName: 'Salma' }, objets: [
      ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 50, openingDate: jourDe(0) }], ['catalog', { id: 'foulard', label: 'Foulard', code: '', unit: 'u', unitPrice: 45, vatRate: 0, tracked: false }],
    ] });
    const p0 = await a.personne('ines');
    const inv = String((await a.api('POST', `/entreprises/${ent}/invitations`, jeton, { email: p0.email, roles: ['caissier'] })).corps.jeton);
    expect((await a.api('POST', '/invitations/accepter', p0.jeton, { jeton: inv })).statut).toBe(200);
    // « Mon ordinateur » : le poste garde ses ventes sans réseau.
    const { p, cx, photo, erreurs, toast } = await a.ouvrir(p0.jeton, ent, '#/caisse', { avant: (x) => x.addInitScript((j) => { localStorage.setItem('skanfact.jeton', j); }, p0.jeton) });
    const texte = async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => ''));
    const ouvrir = async (fond: string) => {
      await expect.poll(() => p.locator('#cs-fond').count(), { timeout: 20_000 }).toBe(1);
      await p.locator('#cs-fond').fill(fond); await p.locator('#cs-ouvrir').click();
      await expect.poll(() => texte('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par ines/i);
    };
    const vendreSansReseau = async () => {
      await p.route('**/dossier-v10/ticket', (r) => r.abort());
      await p.locator('#cs-articles .cs-art', { hasText: 'Foulard' }).click();
      await p.locator('#cs-encaisser').click(); await p.locator('#cs-valider').click();
      await expect.poll(toast, { timeout: 10_000 }).toContain('encaissé sans réseau');
      await p.unroute('**/dossier-v10/ticket');
    };
    const compter = async (total: string) => {
      await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-fermer').click();
      await p.locator('#cs-tape summary').click(); await p.locator('#cs-compte').fill(total);
      await p.locator('#cs-z').click();
    };

    // La coupure est finie, l'envoi n'a pas encore repris : la fermeture commence par lui.
    await ouvrir('50');
    await vendreSansReseau();
    await compter('95');
    await expect.poll(() => texte('#cs-z-ecart'), { timeout: 15_000 }).toBe('Le tiroir tombe juste. Le Z est figé : il garde ces chiffres.');
    expect(await texte('#cs-z-table')).toContain('Ventes TTC 45,000 DT');
    await p.keyboard.press('Escape');
    await expect.poll(() => texte('#cs-etat'), { timeout: 10_000 }).toBe('Caisse fermée');
    expect(await p.locator('#cs-z').count()).toBe(0);

    // Le lendemain, le serveur refuse la vente gardée.
    await ouvrir('95');
    await vendreSansReseau();
    await p.route('**/dossier-v10/ticket', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ motif: 'Ce ticket ne passe pas (essai)' }) }));
    const titre = () => texte('#modal-root .modal h2');
    // Sans réseau du tout, la règle d'avant : rien ne se demande, rien ne se ferme, et l'écran dit pourquoi.
    await cx.setOffline(true);
    await compter('140');
    await expect.poll(() => texte('#cs-compte-refus'), { timeout: 15_000 }).toMatch(/réseau|serveur/);
    expect(await titre()).toBe('');
    await cx.setOffline(false);
    await p.locator('#cs-z').click();
    await expect.poll(titre, { timeout: 15_000 }).toBe('Une vente attend sur ce poste, 45,000 DT en espèces');
    expect(await texte('#modal-root .modal')).toMatch(/Le serveur n'a pas pris le ticket TIC-\d{4}-002 : Ce ticket ne passe pas \(essai\)\. Cette vente reste gardée ici/);
    expect(await texte('#modal-root .modal')).toContain('Si tu fermes maintenant, le Z ne la compte pas : ses 45,000 DT, déjà dans le tiroir, se liront en écart.');
    await photo('1-une-vente-attend');
    // Entrée ne ferme pas la caisse, où que soit le curseur.
    await p.keyboard.press('Enter');
    await expect.poll(() => texte('#cs-compte-refus'), { timeout: 5_000 }).toBe('La caisse reste ouverte : une vente attend sur ce poste, 45,000 DT en espèces.');
    await p.locator('#cs-z').click();
    await expect.poll(titre, { timeout: 15_000 }).toBe('Une vente attend sur ce poste, 45,000 DT en espèces');
    await p.locator('#modal-root #ok').focus(); await p.keyboard.press('Enter');
    expect(await titre()).toContain('Une vente attend');
    await p.locator('#modal-root #ok').click();
    // Fermée, sans « Tu recomptes ? » ni mot à écrire : l'écart a sa raison, et la fenêtre la dit.
    await expect.poll(() => texte('#cs-z-sans-elles'), { timeout: 15_000 }).toBe('Une vente attend sur ce poste, 45,000 DT en espèces. Ce Z ne la compte pas.');
    expect(await texte('#cs-z-ecart')).toBe('Ton compte est juste : cet écart, ce sont les espèces de ce qui attend sur ce poste. Le Z est figé : il garde ces chiffres.');
    expect(await texte('#cs-z-table')).toMatch(/Écart 45,000 DT$/);
    expect(await p.locator('#cs-z-mot').count()).toBe(0);
    await photo('2-z-sans-elle');
    await p.locator('#cs-z-ok').click();
    await expect.poll(() => texte('#cs-etat'), { timeout: 10_000 }).toBe('Caisse fermée');
    await p.unroute('**/dossier-v10/ticket');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
