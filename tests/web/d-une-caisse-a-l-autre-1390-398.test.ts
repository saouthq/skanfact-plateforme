// L'argent passé d'une caisse à l'autre, au comptoir (1.390.398, essai de Salma, S39 ; docs/caisse.md, « D'une caisse à l'autre »). Avec une
// seule caisse, la fenêtre du tiroir ne change pas. Avec deux, elle propose de passer ou de recevoir des espèces : la caisse se choisit à la
// place de la banque, le code d'un responsable se tape dans les deux sens, et la même somme notée d'en face se dit avant de compter deux fois.

import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net } from './atelier-ventes.ts';

describe('d\'une caisse à l\'autre, à l\'écran', () => {
  const a = atelier('entre-caisses-1390-398');

  it('Mouna note ce qu\'elle a reçu : déjà noté par Sami, un second passage, et le relevé qui nomme l\'autre caisse', async () => {
    const salma = await a.personne('salma');
    const { ent } = await a.entreprise(salma.jeton, { societe: { name: 'Maison Yasmine' }, objets: [
      ['accounts', { id: 'k-caisse', name: 'Rez-de-chaussée', kind: 'caisse', opening: 0, openingDate: jourDe(0) }], ['accounts', { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: jourDe(0), isDefault: true }], ['accounts', { id: 'k-atb', name: 'ATB', kind: 'banque', opening: 0, openingDate: jourDe(0) }],
    ] });
    const poster = async (methode: string, jeton: string, chemin: string, corps?: unknown) => { const r = await a.api(methode, `/entreprises/${ent}/caisse${chemin}`, jeton, corps); expect(r.statut, JSON.stringify(r.corps)).toBeLessThan(300); return r.corps; };
    const caissier = async (nom: string) => {
      const p = await a.personne(nom);
      const inv = String((await a.api('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
      expect((await a.api('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
      return p.jeton;
    };
    const sami = await caissier('sami'), mouna = await caissier('mouna');
    await poster('PUT', salma.jeton, '/code-responsable', { code: '1357' });
    await poster('POST', sami, '/ouvrir', { fond: '50' });

    // Une seule caisse : rien de neuf dans la fenêtre.
    const seule = await a.ouvrir(sami, ent, '#/caisse');
    const fenetre = async (p: typeof seule.p) => { await p.locator('#cs-menu-bouton').click({ timeout: 20_000 }); await p.locator('#cs-tiroir-argent').click(); await expect.poll(() => p.locator('#rd-resp option').count(), { timeout: 10_000 }).toBeGreaterThan(0); };
    await expect.poll(() => seule.p.locator('#cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await fenetre(seule.p);
    expect(await seule.p.locator('input[name=tr-nature]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['depense', 'banque', 'retrait', 'monnaie', 'apport']);
    expect(await seule.p.locator('#tr-caisse').count()).toBe(0);
    await seule.cx.close();

    const etage = await poster('POST', salma.jeton, '/caisses', { nom: 'Étage' });
    await poster('POST', mouna, '/ouvrir', { fond: '10', caisse: etage.id });
    const responsable = { utilisateur: String((await a.api('GET', '/moi', salma.jeton)).corps.id), code: '1357' };
    await poster('POST', sami, '/tiroir', { id: randomUUID(), nature: 'vers_caisse', montant: '15,500', caisse: etage.id, responsable });

    const { p, cx, photo, erreurs, toast } = await a.ouvrir(mouna, ent, '#/caisse');
    await expect.poll(() => p.locator('#cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await fenetre(p);
    const y = async () => (await p.locator('#tr-ok').boundingBox())?.y;
    // La banque et l'autre caisse prennent la même place, et rien ne bouge d'un choix à l'autre. L'argent d'une autre caisse demande un code ; celui de la banque, non.
    await p.locator('input[value=monnaie]').check();
    const avant = await y();
    expect([await p.locator('#tr-banque').isVisible(), await p.locator('#tr-caisse').isVisible(), await p.locator('#rd-responsable').isVisible()]).toEqual([true, false, false]);
    await p.locator('input[value=de_caisse]').check();
    expect([await p.locator('#tr-banque').isVisible(), await p.locator('#tr-caisse').isVisible(), await p.locator('#rd-responsable').isVisible()]).toEqual([false, true, true]);
    expect(await y()).toBe(avant);
    const haut = async (sel: string) => (await p.locator(sel).boundingBox())?.y;
    expect(await haut('#tr-caisse')).toBe(await haut('#tr-banque'));
    expect(net(await p.locator('#tr-suite').innerText())).toBe('Noté une seule fois, pour les deux caisses : « Rez-de-chaussée » n\'a rien à taper.');
    await p.locator('#tr-montant').fill('15,5');
    await p.locator('#rd-code').fill('1357');
    await p.locator('#tr-ok').click();
    const refus = async () => net(await p.locator('#tr-refus').innerText());
    await expect.poll(refus, { timeout: 10_000 }).toMatch(/^Sami a déjà noté 15,500 avec la caisse « Rez-de-chaussée » à \d\d:\d\d, et ce tiroir les compte\./i);
    await photo('1-deja-note');
    // Un autre montant : la question ne se pose plus. Le même : c'est bien un second passage, et le code tapé sert encore.
    await p.locator('#tr-montant').fill('9');
    expect(await p.locator('#tr-encore').isVisible()).toBe(false);
    await p.locator('#tr-montant').fill('15,5');
    await p.locator('#tr-ok').click();
    await expect.poll(() => p.locator('#tr-encore').isVisible(), { timeout: 10_000 }).toBe(true);
    await p.locator('#tr-encore').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe('Entrée de 15,500 DT notée : le Z la comptera.');

    // Le relevé de Mouna nomme les deux passages, dans le bon sens.
    await p.locator('#cs-menu-bouton').click();
    await p.locator('#cs-x').click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal').innerText().catch(() => '')).match(/Reçu de « Rez-de-chaussée »/g)?.length, { timeout: 10_000 }).toBe(2);
    await photo('2-releve');
    expect(erreurs).toEqual([]);
    await cx.close();
    const z = (await a.api('POST', `/entreprises/${ent}/caisse/fermer`, sami, { compte: '19' })).corps.z;
    expect(z).toMatchObject({ attendu: '19.000', ecart: '0.000' });
  }, 180_000);
});
