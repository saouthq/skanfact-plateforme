// La douchette compte partout (1.390.399, essai de Salma, S38, S42, S43 ; docs/caisse.md, « La douchette hors de la vente ») :
//   - à la réception d'une commande, chaque scan ajoute un à la bonne ligne, où que soit le curseur ; un code-barres n'est jamais une quantité ;
//   - à l'inventaire, le scan compte, et montre la ligne ;
//   - à la caisse, un code que le serveur cherche appartient au ticket où il a été scanné : annulé, l'article ne tombe pas dans le suivant.

import type { BrowserContext, Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('la douchette hors de la vente', () => {
  const a = atelier('douchette-1390-399');
  const jour = jourDe(0);
  // Une touche toutes les quatre millisecondes, puis Entrée : l'heure est donnée au navigateur, une machine chargée ne la change pas.
  const douchette = async (cx: BrowserContext, p: Page) => {
    const cdp = await cx.newCDPSession(p);
    return async (code: string) => {
      const debut = Date.now() / 1000;
      for (const [i, c] of [...code, 'Enter'].entries()) {
        const touche = { key: c, timestamp: debut + i * 0.004, ...(c === 'Enter' ? { code: 'Enter', windowsVirtualKeyCode: 13 } : {}) };
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...touche, text: c === 'Enter' ? '\r' : c });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...touche });
      }
    };
  };
  const article = (id: string, label: string, code: string, plus: Obj = {}): Obj => ({ id, label, code, unit: 'u', unitPrice: 50, vatRate: 19, tracked: true, buyPrice: 30, ...plus });

  it('la réception compte ce qu\'on scanne ; un code-barres dans la case se refuse ; l\'inventaire compte aussi', async () => {
    const { jeton } = await a.personne('salma');
    const { ent, objet } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets: [
      ['suppliers', { id: 'f1', name: 'Textile du Sahel' }],
      ['catalog', article('babouche', 'Babouche Nour', '6194100002034')], ['catalog', article('chapeau', 'Chapeau Zarzis', '6194100002041')], ['catalog', article('ceinture', 'Ceinture tressée', '')],
      ...Array.from({ length: 40 }, (_, i): [string, Obj] => ['catalog', article(`a${i}`, `Article ${String(i).padStart(2, '0')}`, `61950000000${String(i).padStart(2, '0')}`)]),
      ['supplierOrders', { id: 'bcf1', number: 'BCF-2026-001', status: 'envoyée', date: jour, supplierId: 'f1', currency: 'DT', lines: [
        { itemId: 'babouche', label: 'Babouche Nour', qty: 10, unit: 'u', unitPrice: 30, vatRate: 19 }, { itemId: 'chapeau', label: 'Chapeau Zarzis', qty: 4, unit: 'u', unitPrice: 30, vatRate: 19 }, { itemId: 'ceinture', label: 'Ceinture tressée', qty: 6, unit: 'u', unitPrice: 30, vatRate: 19 }] }],
      ['receptions', { id: 'rec1', number: '', status: 'brouillon', date: jour, supplierId: 'f1', orderId: 'bcf1', orderNumber: 'BCF-2026-001', currency: 'DT', notes: '', lines: [
        { itemId: 'babouche', label: 'Babouche Nour', qty: 10, unit: 'u', unitPrice: 30, vatRate: 19, ligneCommande: 0 }, { itemId: 'chapeau', label: 'Chapeau Zarzis', qty: 4, unit: 'u', unitPrice: 30, vatRate: 19, ligneCommande: 1 }, { itemId: 'ceinture', label: 'Ceinture tressée', qty: 6, unit: 'u', unitPrice: 30, vatRate: 19, ligneCommande: 2 }] }],
    ] });
    const { p, cx, aller, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/reception/rec1');
    const scanner = await douchette(cx, p);
    const quantites = async () => await p.locator('[data-rq]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value));
    const texte = async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => ''));
    await expect.poll(quantites, { timeout: 20_000 }).toEqual(['10', '4', '6']);

    // Le premier scan : ce qui a un code repart de zéro, le reste attend la main. Le curseur n'est nulle part, puis dans une case.
    await scanner('6194100002034');
    expect(await quantites()).toEqual(['1', '0', '6']);
    expect(await toast()).toContain('Tu comptes à la douchette : les quantités repartent de zéro. 1 ligne sans code-barres : compte-la à la main.');
    await p.locator('[data-rq="1"]').click();
    await scanner('6194100002034'); await scanner('6194100002041'); await scanner('6194100002041');
    expect(await quantites()).toEqual(['2', '2', '6']);
    expect(await texte('#rec-scan')).toBe('Chapeau Zarzis : 2 reçus ici.');
    expect(await texte('#rec-resume')).toContain('Valeur reçue HT 300,000 DT');
    await photo('1-reception');
    // Un article qui n'est pas de la commande, un code que personne ne porte : dits, rien ne bouge.
    await scanner('6195000000001');
    expect(await toast()).toContain('« Article 01 » n\'est pas sur cette réception');
    await scanner('6190000000000');
    expect(await toast()).toContain('Aucun article ne porte le code « 6190000000000 »');
    expect(await quantites()).toEqual(['2', '2', '6']);
    // Une douchette qui n'envoie pas Entrée, ou un code tapé : « Valider » le refuse et montre la case.
    await p.locator('[data-rq="0"]').fill('6194100002034');
    await p.locator('#rec-valider').click();
    expect(await toast()).toContain('est un code-barres, pas une quantité');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect((await objet('receptions', 'rec1'))?.contenu.status).toBe('brouillon');
    expect(await texte('#rec-avis')).toBe('Babouche Nour : c\'est un code-barres, pas une quantité. Tape combien il y en a.');
    expect(await texte('#rec-resume')).toBe('Lignes reçues 2 sur 3 Valeur reçue HT 240,000 DT');
    await photo('2-refus');
    // « Enregistrer le brouillon » non plus ne le garde pas.
    await p.locator('#save').click();
    expect(net(await p.locator('#dirty-dot').innerText())).toBe('Modifications non enregistrées');
    expect(((await objet('receptions', 'rec1'))?.contenu.lines as Obj[]).map((l) => l.qty)).toEqual([10, 4, 6]);
    await p.locator('[data-rq="0"]').fill('10');
    await p.locator('#rec-valider').click();
    await expect.poll(async () => (await objet('receptions', 'rec1'))?.contenu.status, { timeout: 10_000 }).toBe('validée');
    expect(((await objet('receptions', 'rec1'))?.contenu.lines as Obj[]).map((l) => l.qty)).toEqual([10, 2, 6]);

    // L'inventaire : le curseur dans la recherche, comme Salma ; le chapeau est sur une autre page.
    await aller('#/stock');
    await p.locator('[data-tab=inventaire]').first().click();
    await expect.poll(() => p.locator('#inv-q').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#inv-q').click();
    await scanner('6194100002041'); await scanner('6194100002041');
    expect(await texte('#inv-scan')).toBe('Chapeau Zarzis : 2 comptés.');
    expect(await p.locator('#inv-q').inputValue()).toBe('');
    expect(await p.locator('.inv-in[data-iid="chapeau"]').inputValue()).toBe('2');
    await scanner('6195000000005');
    expect(await p.locator('.inv-in[data-iid="a5"]').inputValue()).toBe('1');
    expect(await texte('#inv-compte')).toContain('2 articles comptés sur 43');
    expect(await p.locator('#inv-q').inputValue()).toBe('');
    await photo('3-inventaire');
    await p.locator('.inv-in[data-iid="a5"]').fill('6195000000005');
    await p.locator('#inv-apply').click();
    expect(await toast()).toContain('est un code-barres, pas une quantité');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('à la caisse, un article qui se cherche appartient à son ticket : annulé, il ne tombe pas dans le suivant', async () => {
    const { jeton } = await a.personne('ines');
    const { ent, lire } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets: [
      ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: jour }], ['catalog', article('foulard', 'Foulard', '6194100001001', { vatRate: 0 })],
    ] });
    expect((await a.api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '0' })).statut).toBe(200);
    const { p, cx, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/caisse');
    const scanner = await douchette(cx, p);
    const zone = async () => net(await p.locator('#cs-zone').innerText().catch(() => ''));
    await expect.poll(() => p.locator('#cs-scan').count(), { timeout: 20_000 }).toBe(1);
    await expect.poll(() => p.evaluate(() => document.activeElement?.id), { timeout: 10_000 }).toBe('cs-scan');
    await scanner('6194100001001');
    await expect.poll(zone, { timeout: 5_000 }).toContain('Foulard');
    // Salma crée le chapeau à l'instant ; le réseau traîne.
    const creer = async (id: string, label: string, code: string) => {
      const r = await a.api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'catalog', cle: id, rang: (await lire()).filter((o) => o.collection === 'catalog').length, revision: null, contenu: article(id, label, code, { vatRate: 0 }) }] });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    };
    await creer('chapeau', 'Chapeau Zarzis', '6194100002041');
    let laisser: () => void = () => undefined;
    const lent = new Promise<void>((ok) => { laisser = ok; });
    await p.route('**/caisse/nouveautes*', async (r) => { await lent; await r.continue(); });
    await scanner('6194100002041');
    await expect.poll(zone, { timeout: 5_000 }).toContain('Je cherche « 6194100002041 »…');
    await photo('4-je-cherche');
    await p.locator('#cs-vider').click();
    await expect.poll(zone, { timeout: 5_000 }).toContain('Le ticket est vide');
    expect(await zone()).not.toContain('Je cherche');
    laisser();
    await expect.poll(toast, { timeout: 10_000 }).toContain('« Chapeau Zarzis » vient d\'arriver au catalogue, après le ticket où tu l\'as scanné');
    expect(await zone()).toContain('Le ticket est vide');
    // Le même ticket : l'article y entre, et la recherche ne se dit plus.
    await creer('sac', 'Sac cabas', '6194100002058');
    await scanner('6194100002058');
    await expect.poll(zone, { timeout: 10_000 }).toContain('Sac cabas');
    expect(await zone()).not.toContain('Je cherche');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);
});
