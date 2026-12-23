// La scannette et les fenêtres (1.390.399, relecture ; docs/caisse.md, « La douchette hors de la vente »). Une fenêtre ouverte attend une réponse, pas
// un article : un code scanné n'y est ni une quantité ni un montant, et son Entrée ne répond jamais « oui ». Une réception partait sans l'article
// qu'on venait de scanner ; un fond de caisse devenait 6 194 100 002 034 DT. Et une quantité comptée à la main ne s'efface pas au premier scan.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, scannette, type Obj } from './atelier-ventes.ts';

describe('la scannette et les fenêtres', () => {
  const a = atelier('scan-fenetre-1390-399');
  const jour = jourDe(0), BABOUCHE = '6194100002034', CHAPEAU = '6194100002041';
  const article = (id: string, label: string, code: string, plus: Obj = {}): Obj => ({ id, label, code, unit: 'u', unitPrice: 50, vatRate: 19, tracked: true, buyPrice: 30, ...plus });
  const ligne = (id: string, label: string, qty: number, plus: Obj = {}): Obj => ({ itemId: id, label, qty, unit: 'u', unitPrice: 30, vatRate: 19, ...plus });
  const livraison = (n: number): [string, Obj][] => [
    ['supplierOrders', { id: `bcf${n}`, number: `BCF-2026-00${n}`, status: 'envoyée', date: jour, supplierId: 'f1', currency: 'DT', lines: [ligne('babouche', 'Babouche Nour', 10), ligne('chapeau', 'Chapeau Zarzis', 4)] }],
    ['receptions', { id: `rec${n}`, number: '', status: 'brouillon', date: jour, supplierId: 'f1', orderId: `bcf${n}`, orderNumber: `BCF-2026-00${n}`, currency: 'DT', notes: '', lines: [ligne('babouche', 'Babouche Nour', 10, { ligneCommande: 0 }), ligne('chapeau', 'Chapeau Zarzis', 4, { ligneCommande: 1 })] }],
  ];

  it('une quantité comptée à la main reste ; un scan ne valide ni la réception ni l\'inventaire', async () => {
    const { jeton } = await a.personne('salma');
    const { ent, objet } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets: [
      ['suppliers', { id: 'f1', name: 'Textile du Sahel' }], ['catalog', article('babouche', 'Babouche Nour', BABOUCHE)], ['catalog', article('chapeau', 'Chapeau Zarzis', CHAPEAU)],
      ...livraison(1), ...livraison(2),
    ] });
    const { p, cx, aller, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/reception/rec1');
    const scanner = await scannette(cx, p);
    const quantites = async () => await p.locator('[data-rq]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value));
    const fenetre = async () => net(await p.locator('#modal-root .modal').innerText().catch(() => ''));
    await expect.poll(quantites, { timeout: 20_000 }).toEqual(['10', '4']);
    // Huit babouches comptées à la main, puis les chapeaux à la scannette, le curseur encore dans la case.
    await p.locator('[data-rq="0"]').fill('8');
    await scanner(CHAPEAU);
    expect(await quantites()).toEqual(['8', '1']);
    expect(await toast()).toContain('Tu comptes à la douchette : les quantités de la commande repartent de zéro. 1 ligne déjà comptée à la main garde sa quantité.');
    await photo('1-comptee-a-la-main');
    // « Annuler » remet tout ; un autre scan recompte, et la ligne comptée est encore gardée.
    await p.locator('#toast button').click();
    expect(await quantites()).toEqual(['8', '4']);
    await scanner(CHAPEAU); await scanner(CHAPEAU);
    expect(await quantites()).toEqual(['8', '2']);
    // Trois babouches de plus : une de trop. La question se pose ; la babouche scannée à ce moment-là ne dit pas « oui ».
    for (let i = 0; i < 3; i++) await scanner(BABOUCHE);
    await p.locator('#rec-valider').click();
    await expect.poll(fenetre, { timeout: 10_000 }).toContain('Plus que ce qui reste commandé');
    await scanner(BABOUCHE);
    expect(await toast()).toBe('Réponds d\'abord à cette fenêtre, puis scanne de nouveau : ce code n\'a pas été pris.');
    expect(await fenetre()).toContain('Plus que ce qui reste commandé');
    await photo('2-question');
    expect((await objet('receptions', 'rec1'))?.contenu.status).toBe('brouillon');
    await p.keyboard.press('Escape');
    await scanner(BABOUCHE);
    expect(await quantites()).toEqual(['12', '2']);
    // Une main qui appuie sur Entrée répond, elle, comme avant.
    await p.locator('#rec-valider').click();
    await expect.poll(fenetre, { timeout: 10_000 }).toContain('Plus que ce qui reste commandé');
    await p.keyboard.press('Enter');
    await expect.poll(async () => (await objet('receptions', 'rec1'))?.contenu.status, { timeout: 10_000 }).toBe('validée');
    expect((await objet('receptions', 'rec1'))?.contenu.lines).toMatchObject([{ qty: 12 }, { qty: 2 }]);
    expect(JSON.stringify((await objet('receptions', 'rec1'))?.contenu)).not.toMatch(/aLaMain|auScan/);

    // Un code tapé par la scannette dans une case préremplie n'est pas un compte : elle repart de zéro comme les autres.
    await aller('#/reception/rec2');
    await expect.poll(quantites, { timeout: 10_000 }).toEqual(['10', '4']);
    await p.locator('[data-rq="0"]').click();
    await scanner(CHAPEAU);
    expect(await quantites()).toEqual(['0', '1']);
    // Compté hier dans le brouillon, repris aujourd'hui : la main d'hier compte encore.
    await p.locator('#toast button').click();
    await p.locator('[data-rq="0"]').fill('10');
    await p.locator('#save').click();
    await expect.poll(async () => ((await objet('receptions', 'rec2'))?.contenu.lines as Obj[])[0]?.aLaMain, { timeout: 10_000 }).toBe(true);
    await p.reload();
    await expect.poll(quantites, { timeout: 20_000 }).toEqual(['10', '4']);
    await scanner(CHAPEAU);
    expect(await quantites()).toEqual(['10', '1']);
    await p.locator('#save').click();

    // L'inventaire : la même règle à « Enregistrer ».
    await aller('#/stock');
    await p.locator('[data-tab=inventaire]').first().click();
    await expect.poll(() => p.locator('#inv-q').count(), { timeout: 10_000 }).toBe(1);
    await scanner(CHAPEAU);
    await p.locator('#inv-apply').click();
    await expect.poll(fenetre, { timeout: 10_000 }).not.toBe('');
    const question = await fenetre();
    await scanner(CHAPEAU);
    expect(await fenetre()).toBe(question);
    expect(await toast()).toContain('ce code n\'a pas été pris');
    expect((await objet('_racine', 'company')) !== undefined && (await a.api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets.some((o: Obj) => o.collection === 'stockAdjustments')).toBe(false);
    await p.keyboard.press('Escape');
    expect(await p.locator('.inv-in[data-iid="chapeau"]').inputValue()).toBe('1');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un code scanné n\'est jamais un montant ; une case qui attend un code le garde', async () => {
    const { jeton } = await a.personne('ines');
    const { ent, objet } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets: [
      ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 150, openingDate: jour }], ['catalog', article('babouche', 'Babouche Nour', BABOUCHE)],
    ] });
    expect((await a.api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '150' })).statut).toBe(200);
    const { p, cx, aller, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/caisse');
    const scanner = await scannette(cx, p);
    const fond = async () => ((await a.api('GET', `/entreprises/${ent}/caisse`, jeton)).corps.session as Obj).fond;
    await expect.poll(() => p.locator('#cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    // « Corriger le fond » : le curseur est dans la case, un article passe sous la scannette.
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-fond-corriger').click();
    await p.locator('#fc-fond').fill('140');
    await scanner(BABOUCHE);
    expect(await p.locator('#fc-fond').inputValue()).toBe('140');
    expect(await toast()).toBe(`« ${BABOUCHE} » est un code-barres, pas un nombre : rien n'a changé.`);
    await photo('3-fond');
    // Une scannette qui n'envoie pas Entrée, ou des chiffres recopiés : refusés là, et au serveur.
    await p.locator('#fc-fond').fill(BABOUCHE); await p.locator('#fc-ok').click();
    expect(await toast()).toContain('C\'est un code-barres, pas un montant');
    expect(await fond()).toBe('150.000');
    await p.locator('#fc-fond').fill('140'); await p.keyboard.press('Enter');
    await expect.poll(fond, { timeout: 10_000 }).toBe('140.000');
    // Le bon d'achat attend un code : le pavé le prend, et le serveur cherche ce bon-là. Le montant d'un ticket, lui, reste ce qu'il est.
    await p.locator('#cs-scan').click();
    await scanner(BABOUCHE);
    await expect.poll(async () => net(await p.locator('#cs-zone').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Babouche');
    await p.locator('#cs-encaisser').click(); await p.locator('#cs-bon').click();
    const cherche = p.waitForRequest((r) => r.url().includes('/caisse/bon/20260001'), { timeout: 10_000 });
    await scanner('20260001');
    await cherche;
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);

    // La fiche d'un article : son code-barres se remplit à la scannette ; son prix, jamais.
    await aller('#/catalogue');
    await p.locator('#new').click();
    await p.locator('#cat-code').waitFor({ timeout: 10_000 });
    await p.locator('#cat-code').click();
    await scanner(CHAPEAU);
    expect(await p.locator('#cat-code').inputValue()).toBe(CHAPEAU);
    const prix = p.locator('#modal-root [name=unitPrice], #modal-root #cat-ttc').first();
    await prix.click();
    const avant = await prix.inputValue();
    await scanner(BABOUCHE);
    expect(await prix.inputValue()).toBe(avant);
    expect(await p.locator('#cat-code').count()).toBe(1);
    await cx.close();
    expect(erreurs).toEqual([]);
    expect(await objet('catalog', 'chapeau')).toBe(undefined);
  }, 120_000);
});
