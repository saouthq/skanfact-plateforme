// Selon quoi chaque frais d'un arrivage se partage (1.390.502, manques n° 1 et 2 des vidéos ; docs/achats.md), joué à la souris et au pouce. Le calcul se prouve à part
// (tests/moteur/repartir-frais-1390-502.test.ts). Chiffres et noms inventés.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('repartir-frais-1390-502');
const article = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}): Obj => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const frais = (label: string, prix: number, plus: Obj = {}): Obj => ({ label, qty: 1, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const FICHES: [string, Obj][] = [['suppliers', { id: 'yiwu', name: 'Yiwu Trade', country: 'Chine' }], ['suppliers', { id: 'mar', name: 'Maritime du Lac' }], ['suppliers', { id: 'dou', name: 'Recette des douanes', douane: true }],
  ...[['lan', 'LN-1', 'Lanterne', 'Luminaires'], ['pot', 'PT-4', 'Pot en terre', 'Jardin'], ['tap', 'TP-2', 'Tapis', 'Jardin']].map(([id, code, label, famille]) => ['catalog', { id, code, label, famille, unit: 'pièce', unitPrice: 0, vatRate: 19, tracked: true }] as [string, Obj])];
const piece = (id: string, lines: Obj[], plus: Obj = {}): [string, Obj] => ['purchases', { id, kind: 'facture', number: id.toUpperCase(), date: jourDe(-3), dueDate: jourDe(27), supplierId: 'yiwu', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, category: 'Achats de marchandises', payments: [], attachments: [], lines, ...plus }];
// 1 000, 500 et 500 DT de marchandise.
const LIGNES = () => [article('lan', 'Lanterne', 100, 10), article('pot', 'Pot en terre', 200, 2.5), article('tap', 'Tapis', 10, 50)];
const chez = async (qui: string, objets: [string, Obj][], opts: Obj = {}, hash = '#/arrivage/p1') => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets: [...FICHES, ...objets], societe: { activity: 'gros' } }), o = await a.ouvrir(jeton, e.ent, hash, { viewport: { width: 1440, height: 1100 }, ...opts });
  const lignes = async (id: string) => ((await e.objet('purchases', id)) as Obj | undefined)?.contenu.lines as Obj[];
  return { ...o, ...e, jeton, lignes, dit: () => o.toast().then(net), pret: () => o.p.locator('#arr-2').waitFor({ timeout: 20_000 }) };
};
const texte = (p: Page, sel: string) => p.locator(sel).first().innerText({ timeout: 500 }).then(net).catch(() => '');
const rang = (p: Page, nom: string) => p.locator('.arr-frais tbody tr').filter({ hasText: nom });
const selon = (p: Page, nom: string) => rang(p, nom).locator('.arr-selon select');
const pese = (p: Page, k: string) => p.locator(`[data-mesure="${k}"]`).evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value));
const couts = (p: Page) => p.locator('#arr-3 [data-cout]').allInnerTexts().then((xs) => xs.map(net));
const nombre = (v: unknown) => (v && typeof v === 'object' ? Number((v as Obj)['~n']) : v);
const deborde = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

describe('chaque frais se partage comme on le choisit, à l\'écran (1.390.502)', () => {
  it('à l\'ordinateur : rien à choisir par défaut ; le volume et le taux de chaque article changent son coût sous les yeux, s\'enregistrent, se retrouvent et s\'annulent', async () => {
    const v = await chez('hedi', [piece('p1', LIGNES())]), { p } = v;
    await v.pret();
    expect(await texte(p, '#arr-partage')).toBe('Ces frais se répartissent selon la valeur de chaque article. Répartir autrement… i');
    expect([await selon(p, 'Transport').isVisible(), await p.locator('#arr-mesures').isVisible()]).toEqual([false, false]);
    await rang(p, 'Transport').locator('[data-ht]').fill('620');
    await rang(p, 'Droits de douane').locator('[data-ht]').fill('250');
    await rang(p, 'Transport').locator('.combo-btn').click();
    await p.locator('.combo-list [role=option]', { hasText: 'Maritime du Lac' }).click();
    await expect.poll(() => couts(p)).toEqual(['14,350', '3,588', '71,750']);
    expect(await texte(p, '#arr-tot .arr-coef')).toMatch(/^1 DT d'achat te revient à 1,435/);

    await p.locator('#arr-selon').click();
    await expect.poll(() => selon(p, 'Transport').isVisible()).toBe(true);
    expect(await p.evaluate(() => document.activeElement?.matches('[data-selon]'))).toBe(true);
    expect(await selon(p, 'Transport').locator('option').allInnerTexts()).toEqual(['selon la valeur', 'selon la quantité', 'selon le poids', 'selon le volume']);
    expect((await selon(p, 'Droits de douane').locator('option').allInnerTexts()).at(-1)).toBe('selon le taux');
    await selon(p, 'Transport').selectOption('volume');
    await selon(p, 'Droits de douane').selectOption('taux');
    expect(await texte(p, '#arr-mesures h3')).toBe('Le volume et le taux de douane de chaque article');
    await expect.poll(() => texte(p, '#arr-manque')).toBe('Il manque le volume de 3 articles : en attendant, « Transport » se répartit selon la valeur. Il manque le taux de douane de 3 articles : en attendant, « Droits de douane » se répartit selon la valeur.');
    expect([await couts(p), await p.locator('#arr-manque').isVisible()]).toEqual([['14,350', '3,588', '71,750'], true]);
    // Entrée descend dans la colonne, comme dans un tableur.
    await p.locator('[data-mesure=volume]').first().focus();
    for (const n of ['0,5', '1,5']) { await p.keyboard.type(n); await p.keyboard.press('Enter'); }
    await expect.poll(() => texte(p, '#arr-manque')).toContain('Il manque le volume de « Tapis » : en attendant');
    await p.keyboard.type('3');
    await expect.poll(() => texte(p, '[data-total-de=volume]')).toBe('5 m³');
    // Un taux pour toute une famille, puis un autre pour un article.
    await p.locator('[data-taux-famille]').selectOption('Jardin');
    await p.locator('[data-taux-tous]').fill('30');
    await expect.poll(() => pese(p, 'taux')).toEqual(['', '30', '30']);
    await p.locator('[data-mesure=taux]').nth(2).fill('0');
    await p.locator('[data-mesure=taux]').nth(0).fill('10');
    // Le volume : 62, 186 et 372 ; les droits : 100, 150 et 0.
    await expect.poll(() => couts(p)).toEqual(['11,620', '4,180', '87,200']);
    expect(await texte(p, '#arr-tot .arr-coef')).toMatch(/^1 DT d'achat te revient en moyenne à 1,435/);
    expect(await p.locator('#arr-manque').isVisible()).toBe(false);
    await v.photo('ordinateur');

    await p.locator('#save').click();
    await expect.poll(v.dit).toContain('1 DT te revient en moyenne à 1,435 DT');
    await expect.poll(async () => (await v.lignes('p1')).map((l) => [nombre(l.volume), nombre(l.tauxDouane)]), { timeout: 20_000 }).toEqual([[0.005, 10], [0.0075, 30], [0.3, 0]]);
    const nees = async () => ((await v.lire()) as Obj[]).filter((x) => x.collection === 'purchases' && x.contenu.approchePour === 'p1').flatMap((x) => (x.contenu.lines as Obj[]).map((l) => [l.frais, l.repartir])).sort();
    expect(await nees()).toEqual([['droits', 'taux'], ['transport', 'volume']]);
    await v.aller('#/achat/p1');
    await expect.poll(() => texte(p, '#ac-approche-recue'), { timeout: 20_000 }).toContain('Ils entrent dans le coût de revient de ses articles, selon le volume et le taux de douane de chacun :');
    expect(await texte(p, '#ac-approche-recue')).toMatch(/Lanterne : 10,000 DT → 11,620 DT l'unité.*Tapis : 50,000 DT → 87,200 DT l'unité/);
    await v.aller('#/arrivage/p1');
    await expect.poll(() => pese(p, 'volume'), { timeout: 20_000 }).toEqual(['0,5', '1,5', '3']);
    expect([await selon(p, 'Transport').inputValue(), await couts(p), await p.locator('#dirty-dot').isVisible()]).toEqual(['volume', ['11,620', '4,180', '87,200'], false]);

    // Le transport revient à la valeur ; « Annuler » remet le partage d'avant.
    await selon(p, 'Transport').selectOption('valeur');
    await p.locator('#save').click();
    await expect.poll(nees, { timeout: 20_000 }).toEqual([['droits', 'taux'], ['transport', undefined]]);
    await p.locator('#toast button', { hasText: 'Annuler' }).click();
    await expect.poll(nees, { timeout: 20_000 }).toEqual([['droits', 'taux'], ['transport', 'volume']]);
    await expect.poll(() => couts(p)).toEqual(['11,620', '4,180', '87,200']);
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('deux colonnes copiées de la liste de colisage se collent d\'un coup, et une rangée de trop ne déborde pas', async () => {
    const v = await chez('mouna', [piece('p1', LIGNES()), piece('f1', [frais('Transport', 620, { frais: 'transport', repartir: 'volume' }), frais('Assurance', 60, { frais: 'assurance', repartir: 'poids' })], { approchePour: 'p1', supplierId: 'mar' })]), { p } = v;
    await v.pret();
    // Un choix déjà fait se montre sans rien demander.
    expect([await selon(p, 'Transport').inputValue(), await selon(p, 'Assurance').inputValue()]).toEqual(['volume', 'poids']);
    const coller = (sel: string, t: string) => p.locator(sel).evaluate((x, texteColle) => { const d = new DataTransfer(); d.setData('text/plain', texteColle); (x as HTMLElement).focus(); x.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, t);
    await coller('tr[data-m="0"] [data-mesure=poids]', '40 KGS\t0,5\r\n400\t1.5\r\n160\t3\r\n600\t5\r\n');
    await expect.poll(() => pese(p, 'poids')).toEqual(['40', '400', '160']);
    expect(await pese(p, 'volume')).toEqual(['0,5', '1,5', '3']);
    await expect.poll(() => couts(p)).toEqual(['10,660', '3,630', '88,800']);
    // Depuis la deuxième rangée, la première ne bouge pas ; une case vide de la colonne ne dit rien.
    await coller('tr[data-m="1"] [data-mesure=volume]', '2\n\n');
    await coller('tr[data-m="1"] [data-mesure=volume]', '2,5\n-\n');
    await expect.poll(() => pese(p, 'volume')).toEqual(['0,5', '2,5', '']);
    expect(await pese(p, 'poids')).toEqual(['40', '400', '160']);
    expect(await texte(p, '#arr-manque')).toBe('Il manque le volume de « Tapis » : en attendant, « Transport » se répartit selon la valeur.');
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  it('un transport déjà payé et le fret écrit sur la facture se partagent aussi autrement ; ni leur montant ni leur règlement ne bougent', async () => {
    const v = await chez('omar', [piece('p1', [...LIGNES(), frais('Freight', 62, { approche: true })]), piece('f1', [frais('Transport', 620, { frais: 'transport' })], { approchePour: 'p1', supplierId: 'mar', payments: [{ id: 'r1', amount: 620, date: jourDe(-1), method: 'espèces', accountId: '' }] })]), { p } = v;
    await v.pret();
    await p.locator('#arr-selon').click();
    await selon(p, 'Transport').selectOption('quantite');
    await selon(p, 'Freight').selectOption('quantite');
    // 682 DT sur 310 pièces : 2,200 chacune.
    await expect.poll(() => couts(p)).toEqual(['12,200', '4,700', '52,200']);
    await p.locator('#save').click();
    await expect.poll(async () => (await v.lignes('f1')).map((l) => [l.repartir, l.unitPrice]), { timeout: 20_000 }).toEqual([['quantite', 620]]);
    expect((await v.lignes('p1')).map((l) => l.repartir)).toEqual([undefined, undefined, undefined, 'quantite']);
    expect((((await v.objet('purchases', 'f1')) as Obj).contenu.payments as Obj[]).map((x) => x.amount)).toEqual([620]);
    await p.locator('#toast button', { hasText: 'Annuler' }).click();
    await expect.poll(async () => [(await v.lignes('f1'))[0]?.repartir, (await v.lignes('p1'))[3]?.repartir], { timeout: 20_000 }).toEqual([undefined, undefined]);
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone : le choix en face du nom, une case par article, et rien ne dépasse', async () => {
    const { jeton } = await a.personne('sana'), e = await a.entreprise(jeton, { objets: [...FICHES, piece('p1', LIGNES()), piece('f1', [frais('Transport', 620, { frais: 'transport', repartir: 'volume' }), frais('Livraison en camion', 60, { frais: 'livraison', repartir: 'poids' })], { approchePour: 'p1', supplierId: 'mar' })], societe: { activity: 'gros' } });
    for (const width of [320, 360, 390]) {
      const { p, cx, erreurs, photo } = await a.ouvrir(jeton, e.ent, '#/arrivage/p1', { viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
      await p.locator('#arr-mesures').waitFor({ timeout: 20_000 });
      expect(await deborde(p), `${width} : la page dépasse`).toBe(0);
      const vu = await p.evaluate(() => [...document.querySelectorAll('.arr-frais tbody tr')].map((tr) => { const th = tr.querySelector('th') as HTMLElement, s = tr.querySelector('.arr-selon') as HTMLElement, r = s.getBoundingClientRect(), nom = document.createRange(); nom.selectNodeContents(th.firstChild as Node); const n = nom.getBoundingClientRect(); return { enFace: r.left >= n.right - 0.5 && Math.abs((r.top + r.bottom) / 2 - (n.top + n.bottom) / 2) < 3, dedans: r.right <= document.documentElement.clientWidth, haut: r.height >= 44 }; }));
      expect(vu.every((x) => x.enFace && x.dedans && x.haut), `${width} : ${JSON.stringify(vu)}`).toBe(true);
      // Le total du tableau des poids ne dit que son total (il reprenait le mot « TVA » du tableau des frais), et l'astuce du tableur ne se lit pas ici.
      expect(await p.locator('.arr-mes .arr-total td').evaluateAll((xs) => xs.map((x) => getComputedStyle(x, '::before').content))).toEqual(['none', 'none']);
      expect(await p.locator('.arr-coller').isVisible()).toBe(false);
      if (width === 390) { await p.locator('#arr-mesures').scrollIntoViewIfNeeded(); await photo('telephone'); }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 180_000);

  it('sur un petit portable, un montant de six chiffres se lit en entier, choix ouvert ou non, et le tableau reste dans sa carte', async () => {
    const v = await chez('nadia', [piece('p1', LIGNES())]), { p } = v;
    await v.pret();
    await rang(p, 'Droits de douane').locator('[data-ht]').fill('124000');
    await p.keyboard.press('Tab');
    for (const ouvert of [false, true]) {
      if (ouvert) { await p.setViewportSize({ width: 1440, height: 1100 }); await p.locator('#arr-selon').click(); }
      for (const width of [1121, 1160, 1180, 1220, 1280, 1366, 1440]) {
        await p.setViewportSize({ width, height: 1100 });
        await expect.poll(() => p.evaluate(() => { const x = document.querySelector('.arr-frais [data-ht]') as HTMLInputElement, t = document.querySelector('.arr-frais') as HTMLElement, carte = document.querySelector('#arr-2') as HTMLElement;
          // La page est réduite à neuf dixièmes : à un point près, les deux largeurs s'arrondissent chacune de leur côté.
          return [x.scrollWidth - x.clientWidth <= 1, t.getBoundingClientRect().right <= carte.getBoundingClientRect().right]; }), { message: `${width}, choix ${ouvert ? 'ouvert' : 'fermé'}`, timeout: 5_000 }).toEqual([true, true]);
      }
    }
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  // (01/01/2027) Au doigt, l'application n'est pas réduite : le tableau des frais passait sous la colonne de droite, « selon la valeur » se lisait « selo… ».
  it('à la tablette, au doigt comme à la souris : rien ne sort de sa carte, et tout ce qui se tape se lit', async () => {
    const { jeton } = await a.personne('tarek');
    const e = await a.entreprise(jeton, { objets: [...FICHES, ['suppliers', { id: 'med', name: 'Maritime du Lac et de la Méditerranée' }], piece('p1', LIGNES(), { currency: 'USD', exchangeRate: 3.1 }),
      piece('f1', [frais('Transport maritime', 124000, { frais: 'transport', repartir: 'volume', vatRate: 19 })], { approchePour: 'p1', supplierId: 'med' })], societe: { activity: 'gros' } });
    for (const doigt of [false, true]) {
      const { p, cx, erreurs } = await a.ouvrir(jeton, e.ent, '#/arrivage/p1', { viewport: { width: 1440, height: 1100 }, hasTouch: doigt });
      await p.locator('.arr-selon select').first().waitFor({ timeout: 20_000 });
      for (const width of doigt ? [768, 820, 1024, 1121, 1180, 1280, 1341, 1366, 1440] : [768, 1121, 1180, 1280, 1366]) {
        await p.setViewportSize({ width, height: 1100 });
        await expect.poll(() => p.evaluate(() => {
          const vus = [...document.querySelectorAll<HTMLElement>('#arr .panel')].filter((c) => c.getBoundingClientRect().width);
          const sortis = vus.flatMap((c) => [...c.querySelectorAll<HTMLElement>('*')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.right > c.getBoundingClientRect().right + 1; }).map((x) => `${c.id} ${x.localName}`));
          const coupes = [...document.querySelectorAll<HTMLElement>('#arr input[type=text], #arr .arr-lu, #arr .combo-val.ph')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.className);
          // Une liste ne dit pas qu'elle se coupe : on la compare à la même, libre de sa largeur.
          const s = document.querySelector('.arr-selon select') as HTMLSelectElement, libre = s.cloneNode(true) as HTMLSelectElement;
          libre.style.cssText = 'width:auto;max-width:none;position:absolute'; s.after(libre);
          const selon = s.getBoundingClientRect().width + 1 >= libre.getBoundingClientRect().width; libre.remove();
          return { sortis: [...new Set(sortis)], coupes: [...new Set(coupes)], selon, ordre: vus.map((c) => ({ id: c.id, y: c.getBoundingClientRect().top })).sort((u, v) => u.y - v.y).map((c) => c.id.slice(4)).join(' ') };
        }), { message: `${width}, ${doigt ? 'au doigt' : 'à la souris'}`, timeout: 5_000 }).toEqual({ sortis: [], coupes: [], selon: true,
          // Sur une colonne : tout ce qui se tape, le résultat, puis les prix.
          ordre: width <= (doigt ? 1340 : 1279) ? '1 2 hors tot 3 ecrit' : expect.stringMatching(/^(1 tot|tot 1)/) });
      }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  it('un mois clôturé, ou une personne qui lit seulement : la façon de partager se lit, elle ne se change pas', async () => {
    const objets: [string, Obj][] = [piece('p1', LIGNES().map((l, i) => ({ ...l, volume: [{ '~n': '0.005' }, { '~n': '0.0075' }, { '~n': '0.3' }][i] }))), piece('f1', [frais('Transport', 620, { frais: 'transport', repartir: 'volume' })], { approchePour: 'p1', supplierId: 'mar' })];
    const { jeton } = await a.personne('yassine'), e = await a.entreprise(jeton, { objets: [...FICHES, ...objets], societe: { activity: 'gros' } });
    expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: jourDe(-1) }] })).statut).toBe(200);
    const { p, erreurs } = await a.ouvrir(jeton, e.ent, '#/arrivage/p1', { viewport: { width: 1440, height: 1100 } });
    await p.locator('#arr-mesures').waitFor({ timeout: 20_000 });
    expect([await texte(p, '.arr-frais tr[data-l] th:has-text("Transport") .arr-selon'), await p.locator('.arr-selon select').count(), await p.locator('#arr-selon').count(), await p.locator('#arr-partage').isVisible()]).toEqual(['selon le volume', 0, 0, false]);
    expect([await pese(p, 'volume'), await p.locator('[data-mesure]:not([disabled])').count()]).toEqual([['0,5', '1,5', '3'], 0]);
    expect(erreurs).toEqual([]);
  }, 90_000);
});
