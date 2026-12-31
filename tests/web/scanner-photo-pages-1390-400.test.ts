// Les pages où l'appareil photo compte (1.390.400, dessin validé par Skander le 24/12/2026 ; docs/scannette.md, « Au téléphone ») : une facture, une
// réception, un inventaire, un achat, une commande, la fiche d'un article, un mouvement, un transfert, des numéros de série. Un téléphone, un doigt, le
// vrai lecteur et de vrais codes-barres (outils-camera.ts).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { allumes, attendreLaVisee, COLLE, etatScan, INCONNU, liste, MAGASIN, montrer, ouvrirAvecCamera, panneau, poser, ROBINET, VIS } from './outils-camera.ts';
import { monterTelephone, net, type Artisan } from './outils-telephone.ts';

describe('les pages où le téléphone scanne', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  beforeAll(async () => { t = await monterTelephone('scanner-pages'); a = await t.artisan(MAGASIN); }, 240_000);
  afterAll(async () => { await t?.fermer(); });
  const compte = (p: Page) => p.locator('.sp-compte input').inputValue();
  const lignes = (p: Page, corps: string) => p.locator(`${corps} tr:has([data-k=qty])`).evaluateAll((l) => l.map((tr) => ['label', 'qty'].map((k) => (tr.querySelector(`[data-k=${k}]`) as HTMLInputElement | null)?.value ?? '').join(' | ')));

  it('une facture : une lecture ajoute un, le deuxième même article compte deux ; un refus n\'arrête rien, « Annuler » défait, le nombre se tape', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/doc/new/facture');
    await p.locator('#ed-tel-ajout').waitFor({ timeout: 20_000 });
    await photo('20-facture');
    await p.locator('[data-tf-scan], #ed-tel-scan').first().tap();
    await attendreLaVisee(p);
    await photo('21-suite-regle');
    expect(await panneau(p)).toContain('Une lecture ajoute un.');
    await montrer(p, ROBINET);
    await montrer(p, VIS);
    await montrer(p, ROBINET, { photo: () => photo('22-suite') });
    expect([await compte(p), await etatScan(p), await liste(p)]).toEqual(['2', 'Lu : 1 de plus Annuler', ['Vis inox 6 × 40, boîte de 100 1 unité']]);
    // Rien ne porte ce code : la pièce ne bouge pas, la phrase le dit, et la lecture continue.
    await montrer(p, INCONNU, { refus: true, photo: () => photo('23-suite-refus') });
    expect(await etatScan(p)).toContain(`Aucun article ne porte le code ${INCONNU}`);
    await montrer(p, ROBINET);
    expect(await compte(p)).toBe('3');
    // Une correction efface le grand nombre de la lecture d'avant. Il s'efface aussi seul, au bout d'une seconde et demie : l'essai l'attend puis le remet, pour dire la même
    // chose sur une machine lente.
    const gros = () => p.locator('.sp-gros').evaluate((x) => x.textContent), remettre = async () => { await expect.poll(gros).toBe(''); await p.locator('.sp-gros').evaluate((x) => { x.textContent = '+1'; }); };
    await remettre(); await p.locator('[data-sp-geste]').tap();
    expect([await compte(p), await etatScan(p), await gros()]).toEqual(['2', 'Annulé', '']);
    await p.waitForTimeout(600);
    await remettre(); await p.locator('[data-sp-pas="1"]').tap(); await p.locator('[data-sp-pas="-1"]').tap();
    expect([await compte(p), await gros()]).toEqual(['2', '']);
    // Taper le nombre : la lecture attend, le bouton dit ce qu'il garde.
    await p.locator('.sp-compte input').tap();
    await p.keyboard.type('12');
    expect(net(await p.locator('.sp-rangee .btn-primary').innerText())).toBe('Garder 12');
    await photo('24-suite-taper');
    await p.locator('.sp-rangee .btn-primary').tap();
    await expect.poll(() => etatScan(p)).toContain('Corrigé : 12');
    expect(net(await p.locator('.sp-rangee .btn-primary').innerText())).toBe('Terminer · 2 articles');
    await p.waitForTimeout(600);
    await p.locator('.sp-rangee .btn-primary').tap();
    await expect.poll(() => p.locator('#scanner-photo').count()).toBe(0);
    expect([await allumes(p), await lignes(p, '#lines')]).toEqual([0, ['Robinet mélangeur Sanitar | 12', 'Vis inox 6 × 40, boîte de 100 | 1']]);
    await photo('25-facture-apres');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('une réception : les quantités repartent de zéro au premier code, ce qui dépasse se voit, rien n\'entre avant « Valider »', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/reception/rec1');
    await p.locator('#rec-scanner').waitFor({ timeout: 20_000 });
    await photo('30-reception');
    const quantites = () => p.locator('[data-rq]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value));
    expect(await quantites()).toEqual(['12', '20', '6']);
    await p.locator('#rec-scanner').tap();
    await attendreLaVisee(p);
    expect(await panneau(p)).toBe('Une lecture ajoute un. Au premier code lu, les quantités de la commande repartent de zéro. Celles que tu as tapées restent. 1 ligne sans code-barres : touche « Taper le code » et cherche son nom. Rien n\'entre en stock avant « Valider la réception ». Terminer');
    await photo('31-reception-regle');
    await montrer(p, ROBINET);
    await montrer(p, ROBINET, { photo: () => photo('32-reception-compte') });
    expect([await compte(p), await quantites(), await liste(p)]).toEqual(['2', ['2', '0', '6'], ['Vis inox 6 × 40, boîte de 100 0 sur 20', 'Ruban téflon 12 m 6 sur 6']]);
    // Un article qui n'est pas sur la commande : rien n'est compté.
    await montrer(p, COLLE, { refus: true });
    expect(await etatScan(p)).toContain('« Colle PVC 50 ml » n\'est pas sur cette réception');
    // Une boîte de trop : dit, avec « Annuler ».
    await montrer(p, ROBINET);
    await p.locator('.sp-compte input').tap(); await p.keyboard.type('13');
    await p.locator('.sp-rangee .btn-primary').tap();
    await expect.poll(() => etatScan(p)).toContain('13 sur 12 : 1 de plus que commandé');
    await photo('33-reception-trop');
    await p.waitForTimeout(600);
    await p.locator('[data-sp-geste]').tap();
    expect(await compte(p)).toBe('3');
    await p.locator('.sp-rangee .btn-primary').tap();
    await expect.poll(() => p.locator('#scanner-photo').count()).toBe(0);
    expect(await quantites()).toEqual(['3', '0', '6']);
    await p.waitForTimeout(400);
    await photo('34-reception-apres');
    expect([await p.locator('#rec-valider').isVisible(), await p.locator('#rec-scanner').isVisible()]).toEqual([true, true]);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un inventaire : on compte le rayon, le compte se garde sur le téléphone et se reprend', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/stock', { garde: true });
    await p.locator('#st-scanner').waitFor({ timeout: 20_000 });
    await photo('40-stock');
    await p.locator('#st-plus').tap(); await p.waitForTimeout(300);
    await photo('41-stock-menu');
    await p.locator('#st-plus').tap();
    await p.locator('[data-tab=inventaire]').first().tap();
    await p.locator('#inv-scanner').waitFor({ timeout: 10_000 });
    await p.waitForTimeout(400);
    await photo('42-inventaire');
    await p.locator('#inv-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, ROBINET);
    await montrer(p, VIS);
    await montrer(p, ROBINET, { photo: () => photo('43-inventaire-compte') });
    expect([await compte(p), await liste(p)]).toEqual(['2', ['Vis inox 6 × 40, boîte de 100 1 unité']]);
    // Sans code-barres : son nom le trouve, et on tape combien.
    await p.locator('[data-sp-taper]').first().tap(); await p.locator('#sp-q').waitFor(); await p.keyboard.type('téflon');
    await p.waitForTimeout(200); await photo('44-inventaire-nom');
    await p.locator('[data-sp-trouve]').first().tap();
    await expect.poll(() => etatScan(p)).toBe('Tape combien tu en comptes');
    await p.locator('.sp-compte input').tap(); await p.keyboard.type('5'); await p.locator('.sp-rangee .btn-primary').tap();
    await p.waitForTimeout(700);
    expect(net(await p.locator('.sp-rangee .btn-primary').innerText())).toBe('Terminer · 3 articles');
    await p.locator('.sp-rangee .btn-primary').tap();
    await expect.poll(() => p.locator('#scanner-photo').count()).toBe(0);
    await p.waitForTimeout(400);
    await photo('45-inventaire-apres');
    expect(await p.locator('.inv-in').evaluateAll((l) => l.map((x) => [(x as HTMLInputElement).dataset.iid, (x as HTMLInputElement).value]).filter((x) => x[1]))).toEqual(expect.arrayContaining([['robinet', '2'], ['vis', '1'], ['teflon', '5']]));
    // La page se ferme : le comptage attend sur ce téléphone.
    await p.reload(); await p.locator('#view h1').first().waitFor({ timeout: 30_000 }); await t.plusTard(p);
    await p.locator('[data-tab=inventaire]').first().tap();
    await expect.poll(() => p.locator('.inv-in[data-iid=robinet]').inputValue().catch(() => ''), { timeout: 10_000 }).toBe('2');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un achat et une commande fournisseur comptent pareil', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/achat/new/-/facture');
    // L'écran demande d'abord comment saisir cet achat ; l'icône du haut reste, puisque son bouton « Scanner » n'est pas encore là.
    await p.locator('#ac-main').waitFor({ timeout: 20_000 });
    expect(await p.locator('#b-scanner').isVisible()).toBe(true);
    await p.locator('#ac-main').tap();
    await p.locator('#b-scanner-achat').waitFor({ timeout: 20_000 });
    expect(await p.locator('#b-scanner').isVisible()).toBe(false);
    await photo('50-achat');
    await p.locator('#b-scanner-achat').tap();
    await attendreLaVisee(p);
    await montrer(p, ROBINET); await montrer(p, ROBINET); await montrer(p, COLLE, { photo: () => photo('51-achat-compte') });
    expect([await compte(p), await liste(p)]).toEqual(['1', ['Robinet mélangeur Sanitar 2 unités']]);
    await p.locator('.sp-rangee .btn-primary').tap();
    await p.waitForTimeout(400); await photo('52-achat-apres');
    await p.evaluate(() => { location.hash = '#/commandef/new'; });
    await p.locator('#modal-root .modal-actions button', { hasText: /abandonner|quitter|sans enregistrer/i }).first().tap();
    await p.locator('#cf-scanner').waitFor({ timeout: 20_000 });
    await photo('53-commande');
    await p.locator('#cf-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, VIS);
    expect([await compte(p), await etatScan(p)]).toEqual([expect.any(String), expect.stringMatching(/^Lu : /)]);
    await p.locator('.sp-rangee .btn-primary').tap();
    await p.waitForTimeout(400); await photo('54-commande-apres');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('dans une fenêtre, une lecture suffit : le code d\'un article, un mouvement de stock', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/catalogue');
    await p.locator('#new').first().tap();
    await p.locator('#cat-scan').waitFor({ timeout: 10_000 });
    await p.locator('#modal-root .modal [name=label]').tap(); await p.keyboard.type('Joint de 15');
    await photo('60-article');
    await p.locator('#cat-scan').tap();
    await attendreLaVisee(p);
    expect(await panneau(p)).toBe('Le code lu se met dans la fiche de l\'article.');
    await photo('61-article-scan');
    await montrerUneFois(p, INCONNU);
    expect([await p.locator('#cat-code').inputValue(), await allumes(p)]).toEqual([INCONNU, 0]);
    await photo('62-article-apres');
    await poser(p, null);
    await p.locator('#modal-root .modal-actions .btn:not(.btn-primary)').first().tap();
    if (await p.locator('#modal-root .modal').count()) await p.locator('#modal-root .modal-actions button', { hasText: /abandonner|quitter|sans enregistrer/i }).first().tap();
    // Un mouvement : l'article se choisit, avec une unité.
    await p.evaluate(() => { location.hash = '#/stock'; });
    await p.locator('#st-scanner').waitFor({ timeout: 10_000 });
    await p.locator('.page-head .actions .btn-primary').tap();
    await p.locator('#adj-scan').waitFor({ timeout: 10_000 });
    await photo('63-mouvement');
    await p.locator('#adj-scan').tap();
    await attendreLaVisee(p);
    // Un code que rien ne porte ne ferme pas l'écran : il le dit, et attend le suivant.
    await montrer(p, INCONNU, { refus: true, photo: () => photo('65-mouvement-refus') });
    expect([await etatScan(p), await allumes(p), await p.locator('#toast.show').count()]).toEqual([`Aucun article ne porte le code « ${INCONNU} ».`, 1, 0]);
    await montrerUneFois(p, VIS);
    await photo('64-mouvement-apres');
    expect(net(await p.locator('#modal-root .modal .combo-btn').first().innerText())).toContain('Vis inox 6 × 40');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un transfert entre deux dépôts : l\'article s\'ajoute, un pas suivi se refuse ; sur la réception, « ⋯ » enregistre le brouillon', async () => {
    const b = await t.artisan([...MAGASIN, ['depots', { id: 'sfax', nom: 'Magasin de Sfax' }], ['catalog', { id: 'pose', label: 'Pose d\'un robinet', code: '5901234123457', unit: 'h', unitPrice: 30, vatRate: 19 }]]);
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, b, '#/stock');
    await p.locator('#st-plus').tap();
    await p.locator('.menu-tel [data-geste-de]', { hasText: 'Transférer' }).tap();
    await p.locator('#tr-scanner').waitFor({ timeout: 10_000 });
    await photo('80-transfert');
    await p.locator('#tr-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, '5901234123457', { refus: true, photo: () => photo('81-transfert-refus') });
    expect(await etatScan(p)).toBe('« Pose d\'un robinet » n\'est pas suivi en stock.');
    await montrerUneFois(p, ROBINET);
    await photo('82-transfert-apres');
    expect([net(await p.locator('[data-combo=item0] .combo-btn').innerText()), await p.locator('[name=qty0]').inputValue()]).toEqual([expect.stringContaining('Robinet mélangeur Sanitar'), '1']);
    await poser(p, null);
    await p.locator('#modal-root .modal-actions .btn:not(.btn-primary)').first().tap();
    if (await p.locator('#modal-root .modal').count()) await p.locator('#modal-root .modal-actions button', { hasText: /abandonner|quitter|sans enregistrer/i }).first().tap();
    // La réception : les gestes rares sous « ⋯ ».
    await p.evaluate(() => { location.hash = '#/reception/rec1'; });
    await p.locator('#rec-scanner').waitFor({ timeout: 20_000 });
    await p.locator('.page-head .more > button, #more').first().tap(); await p.waitForTimeout(300);
    await photo('83-reception-menu');
    expect(await p.locator('#rec-brouillon').isVisible()).toBe(true);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('des numéros de série : un par étiquette, le même deux fois se refuse', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/stock');
    await p.locator('#st-scanner').waitFor({ timeout: 20_000 });
    await p.locator('[data-tab=series]').first().tap();
    await p.waitForTimeout(400);
    await p.locator('.page-head .actions .btn-primary').tap();
    await p.locator('#sif-scanner').waitFor({ timeout: 10_000 });
    await photo('70-series');
    await p.locator('#sif-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, '4006381333931');
    await montrer(p, '4006381333931', { refus: true });
    expect(await etatScan(p)).toBe('4006381333931 est déjà dans la liste.');
    await montrer(p, '5901234123457', { photo: () => photo('71-series-compte') });
    await p.locator('.sp-rangee .btn-primary').tap();
    await expect.poll(() => p.locator('#scanner-photo').count()).toBe(0);
    expect(await p.locator('#sif [name=list]').inputValue()).toBe('4006381333931\n5901234123457');
    await photo('72-series-apres');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  // Une lecture pour une fenêtre : l'écran se ferme dès qu'il a lu.
  const montrerUneFois = async (p: Page, code: string) => { await poser(p, code); await expect.poll(() => p.locator('#scanner-photo').count(), { timeout: 10_000 }).toBe(0); };
});
