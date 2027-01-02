// Le millime d'arrondi à l'encaissement (1.390.394, M52 ; docs/facture-details.md) : Mongi tape 85 DT, la facture fait 86,001 avec
// le timbre, son client donne 86. La fenêtre propose de solder ce qui reste, coché d'avance ; la facture est payée, et ce qui
// n'est qu'un arrondi ne se relance pas. Une facture déjà restée à 0,001 a son geste ; retirer le paiement rend tout.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { boutonTenu } from './outils-bouton.ts';

describe('1.390.394 : solder le millime d\'arrondi', () => {
  const a = atelier('ecart-reglement-1390-394');
  const lotfi: Obj = { id: 'c-lot', name: 'Lotfi', currency: 'DT' };
  const piece = (id: string, plus: Obj = {}): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', date: jourDe(-40), dueDate: jourDe(-20), clientId: 'c-lot', subject: 'Vidange',
    lines: [{ label: 'Vidange', description: '', qty: 1, unit: '', unitPrice: 71.429, vatRate: 19 }], discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [], ...plus });
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const caisse: Obj = { id: 'caisse', kind: 'caisse', name: 'Caisse', opening: 0, currency: 'DT' };

  it('86 sur 86,001 : la case solde le millime, la facture est payée, la caisse n\'a que 86 ; décochée, il reste dû et se solde ensuite', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent, objet, emettre } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['accounts', caisse], ['clients', lotfi], ['documents', piece('f1')]] });
    const numero = await emettre('f1', '86.001');
    const reglements = async () => ((await objet('documents', 'f1'))?.contenu.payments ?? []).map((x: Obj) => [x.method, typeof x.amount === 'object' ? Number(x.amount['~n']) : x.amount]);
    const { p, photo, aller, vue, erreurs } = await a.ouvrir(jeton, ent, '#/doc/f1');
    const payer = async (montant: string) => {
      await p.locator('#pay').click();
      await fenetre(p).locator('[name=amount]').waitFor({ timeout: 15_000 });
      // La case qui paraît ne pousse pas les cases suivantes sous le doigt. On mesure le champ que l'on voit (`[name=date]` est
      // caché : il n'a pas de place, et la mesure disait toujours zéro).
      const haut = async () => Math.round((await fenetre(p).locator('.datefield').first().boundingBox())?.y ?? 0);
      const avant = await haut();
      expect(avant).toBeGreaterThan(0);
      await fenetre(p).locator('[name=amount]').fill(montant);
      expect(await haut()).toBe(avant);
    };
    // Une vraie partie de la facture : rien à solder.
    await payer('80');
    expect(await fenetre(p).locator('#pf-ecart').innerText()).toBe('');
    expect(net(await fenetre(p).locator('#ok').innerText())).toBe('Enregistrer · reste 6,001 DT');
    await fenetre(p).locator('[name=amount]').fill('86');
    expect(net(await fenetre(p).locator('#pf-ecart').innerText())).toMatch(/^Solder les 0,001 DT qui restent/);
    expect(await fenetre(p).locator('#pf-ecart input').isChecked()).toBe(true);
    expect(net(await fenetre(p).locator('#ok').innerText())).toBe('Enregistrer · la facture sera payée');
    await photo('fenetre');
    // Décochée : le millime reste dû, comme avant.
    await fenetre(p).locator('#pf-ecart label').click();
    expect(net(await fenetre(p).locator('#ok').innerText())).toBe('Enregistrer · reste 0,001 DT');
    await fenetre(p).locator('#ok').click();
    await expect.poll(reglements, { timeout: 15_000 }).toEqual([[expect.any(String), 86]]);

    // Une facture restée à 0,001, en retard : on ne relance pas pour un arrondi, le geste principal le solde.
    const geste = p.locator('#ed-geste [data-solder]');
    await geste.waitFor({ timeout: 15_000 });
    expect(net(await geste.innerText())).toBe('Solder les 0,001 DT qui restent');
    expect(await p.locator('#ed-relancer').count()).toBe(0);
    await photo('reste-un-millime');
    await geste.click();
    await expect.poll(reglements, { timeout: 15_000 }).toEqual([[expect.any(String), 86], ['ecart', 0.001]]);
    await expect.poll(async () => net(await p.locator('#ed-geste').innerText())).toContain('Réglée : plus rien n\'est dû.');
    const panneau = net(await p.locator('#pay-panel').innerText());
    expect(panneau).toMatch(/REÇU 86,000/i);
    expect(panneau).toContain('Écart d\'arrondi');
    expect(panneau).toContain('soldé, sans argent');
    // Son geste tient à côté du montant, sans le recouvrir.
    const retirer = await p.locator('#pay-panel .row-menu-solo').boundingBox(), montant = await p.locator('#pay-panel tbody tr').last().locator('td.r').boundingBox(), cadre = await p.locator('#pay-panel').boundingBox();
    expect(retirer?.x).toBeGreaterThanOrEqual((montant?.x ?? 0) + (montant?.width ?? 0) - 1);
    expect((retirer?.x ?? 0) + (retirer?.width ?? 0)).toBeLessThanOrEqual((cadre?.x ?? 0) + (cadre?.width ?? 0));
    // Son mot tient dans son bouton : trop étroit, il débordait sur le montant (la place du bouton, elle, restait juste).
    expect(await p.locator('#pay-panel .row-menu-solo').evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
    await photo('soldee');
    await aller('#/client/c-lot');
    await expect.poll(vue, { timeout: 15_000 }).toContain('ne te doit rien');
    await aller('#/tresorerie');
    await expect.poll(vue, { timeout: 15_000 }).toMatch(/86,000/);
    expect(await vue()).not.toMatch(/86,001|Écart d'arrondi/);

    // Le paiement retiré emporte son écart : la facture redevient due en entier.
    await aller('#/doc/f1');
    await p.locator('#pay-panel [data-rowmenu]').first().click({ timeout: 15_000 });
    await p.getByRole('menuitem', { name: /^Supprimer ce paiement/ }).click();
    expect(net(await fenetre(p).innerText())).toContain(`${numero} redeviendra due de 86,001 DT`);
    await fenetre(p).locator('.btn-primary, .btn-danger').last().click();
    await expect.poll(reglements, { timeout: 15_000 }).toEqual([]);
    // Donné en trop d'un millime : gardé, sans parler de trop-perçu.
    await payer('86,002');
    expect(net(await fenetre(p).locator('#pf-ecart').innerText())).toMatch(/^Garder les 0,001 DT donnés en trop/);
    await fenetre(p).locator('#ok').click();
    await expect.poll(reglements, { timeout: 15_000 }).toEqual([[expect.any(String), 86.002], ['ecart', -0.001]]);
    expect(await p.locator('#rembourser').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('au téléphone, et un paiement pour deux factures : le millime se solde sur la dernière', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent, objet, emettre } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['accounts', caisse], ['clients', lotfi], ['documents', piece('f1')], ['documents', piece('f2', { date: jourDe(-30), dueDate: jourDe(-10) })]] });
    await emettre('f1', '86.001'); await emettre('f2', '86.001');
    const { p, photo, erreurs } = await a.ouvrir(jeton, ent, '#/client/c-lot', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await p.locator('#view .cf-tete [data-rowmenu]').click({ timeout: 15_000 });
    await p.getByRole('menuitem', { name: /^Un paiement pour plusieurs factures…/ }).click();
    const f = fenetre(p);
    await f.locator('#ee [name=amount]').waitFor({ timeout: 15_000 });
    await f.locator('[name=amount]').fill('172');
    expect(net(await f.locator('#ee-ecart').innerText())).toMatch(/^Solder les 0,002 DT qui restent/);
    expect(net(await f.locator('#ok').innerText())).toBe('Enregistrer sur 2 factures · toutes soldées');
    // La case peut être sous le pli de la fenêtre : la facture qui reçoit l'arrondi le dit aussi.
    expect(net(await f.locator('#ee-l tr[data-id="f2"] [data-part]').innerText())).toBe('85,999 DT et 0,002 DT d\'arrondi');
    await photo('telephone-deux-factures');
    await f.locator('#ok').click();
    const lus = async (cle: string) => ((await objet('documents', cle))?.contenu.payments ?? []).map((x: Obj) => (typeof x.amount === 'object' ? Number(x.amount['~n']) : x.amount));
    await expect.poll(() => lus('f2'), { timeout: 15_000 }).toEqual([85.999, 0.002]);
    expect(await lus('f1')).toEqual([86.001]);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('650 TTC tapés : la ligne dit qu\'elle fait 649,999 et propose 650,001 ; à l\'ordinateur et au téléphone', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Garage Mongi' }, objets: [['clients', lotfi], ['documents', piece('f1', { date: jourDe(0), dueDate: jourDe(30) })]] });
    const pc = await a.ouvrir(jeton, ent, '#/doc/f1');
    await pc.p.locator('[data-prix="ttc"]').click({ timeout: 15_000 });
    const prix = pc.p.locator('#lines input[data-k=puTtc]').first(), dit = pc.p.locator('#lines .ligne-reperes .dit');
    await prix.fill('120');
    expect(await dit.count()).toBe(0);
    await prix.fill('650');
    await expect.poll(async () => net(await dit.innerText().catch(() => ''))).toBe('650,000 TTC ne tombe pas juste hors taxe : la ligne fait 649,999 Prendre 650,001');
    // La phrase se lit en entier, sans élargir la grille.
    expect(await pc.p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await pc.photo('650-ordinateur');
    await pc.p.locator('#lines [data-ttc-voisin]').click();
    await expect.poll(() => dit.count()).toBe(0);
    expect(Number(await pc.p.locator('#lines input[data-k=puTtc]').first().inputValue())).toBe(650.001);
    // Deux à 650 : 1 300,000, rien à dire.
    await pc.p.locator('#lines input[data-k=puTtc]').first().fill('650');
    await pc.p.locator('#lines input[data-k=qty]').first().fill('2');
    await expect.poll(() => dit.count()).toBe(0);

    const tel = await a.ouvrir(jeton, ent, '#/doc/f1', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await tel.p.locator('#ed-tel-l .t-l').first().tap({ timeout: 15_000 });
    const feuille = tel.p.locator('.t-feuille[aria-label="Modifier la ligne"]');
    await feuille.locator('[data-tf="qty"]').fill('1');
    await feuille.locator('[data-tf-ttc]').fill('650');
    expect(net(await feuille.locator('#tf-ttc-tot').innerText())).toBe('soit 649,999 TTC');
    expect(net(await feuille.locator('#tf-rond').innerText())).toBe('650,000 TTC ne tombe pas juste hors taxe : la ligne fait 649,999 Prendre 650,001');
    await tel.photo('650-telephone');
    // La case quittée se relit à l'appui : le bouton qu'on touche reste le même.
    expect(await boutonTenu(feuille.locator('[data-ttc-voisin]'), (b) => b.tap())).toBe(true);
    expect(net(await feuille.locator('#tf-ttc-tot').innerText())).toBe('soit 650,001 TTC');
    expect(net(await feuille.locator('[data-tf-ttc]').inputValue())).toBe('650,001');
    expect(await feuille.locator('#tf-rond').count()).toBe(0);
    expect([...pc.erreurs, ...tel.erreurs]).toEqual([]);
  }, 150_000);
});
