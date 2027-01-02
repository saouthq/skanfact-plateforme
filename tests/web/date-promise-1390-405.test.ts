// La date promise au client, à l'écran (1.390.405 ; docs/livraisons.md, B-405). L'exemple du plan : 100 sacs promis à Matériaux
// du Cap il y a trois jours, rien n'est parti. Ce que l'essai vérifie :
//   - « À faire » le dit et ouvre la liste sur les commandes en retard, la plus ancienne promesse d'abord ; la tuile « À livrer »
//     compte et montre les mêmes ;
//   - la date se change depuis la ligne ou la commande, et « Annuler » la rend ;
//   - le mois de la commande clôturé, elle se livre encore et sa promesse se change : seuls ses lignes et ses prix sont figés ;
//   - une commande neuve porte sa promesse, qui ne suit pas la date de la commande ; avant la commande, elle est refusée sur son
//     champ ; « Le client a confirmé » la fait suivre ; dupliquée, elle ne promet plus rien ;
//   - au téléphone, le pied de la commande garde deux rangées de gestes et rien ne dépasse.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

const fr = (iso: string) => iso.split('-').reverse().join('/');
const jm = (iso: string) => fr(iso).slice(0, 5);
type Objet = { collection: string; cle: string; contenu: Record<string, unknown> };

describe('la date promise au client, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  const an = jour(-12).slice(0, 4), BC = (n: number) => `BC-${an}-00${n}`;
  const cde = (n: number, status: string, dueDate: string, clientId = 'cap') => ({ id: `bc${n}`, type: 'commande', status, number: BC(n), date: jour(-12), dueDate, clientId, createdAt: 10 + n, subject: '', discountRate: 0, withholdingRate: 0, payments: [],
    lines: [{ label: 'Ciment gris 50 kg', description: '', qty: 100, unit: 'sac', unitPrice: 21, vatRate: 19 }] });
  const pieces = async () => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Objet[]).filter((x) => x.collection === 'documents').map((x) => x.contenu);
  const promise = async (id: string) => (await pieces()).find((x) => x.id === id)?.dueDate;
  beforeAll(async () => {
    t = await monterTelephone('date-promise');
    a = await t.artisan([['clients', { id: 'cap', name: 'Matériaux du Cap', address: 'Nabeul' }], ['clients', { id: 'zar', name: 'Quincaillerie Zarrouk', address: 'Nabeul' }],
      ['documents', cde(1, 'reçue', jour(-3))], ['documents', cde(2, 'reçue', jour(5), 'zar')], ['documents', cde(3, 'reçue', '')],
      ['documents', cde(4, 'livrée', jour(-9), 'zar')], ['documents', cde(5, 'brouillon', jour(-1))], ['documents', cde(6, 'reçue', jour(-1), 'zar')]]);
  }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  // Le numéro et la livraison promise de chaque ligne, dans l'ordre de l'écran.
  const liste = (p: Page) => p.locator('#list-wrap table').first().evaluate((tb) => {
    const k = [...tb.querySelectorAll('thead th')].findIndex((e) => (e.textContent ?? '').includes('Livraison promise'));
    const n = tb.querySelector('thead th')?.classList.contains('cx') ? 1 : 0;   // la vue « À livrer » (1.390.406) commence par ses cases
    return [...tb.querySelectorAll('tbody tr')].map((tr) => [n, k].map((i) => ((tr.children[i] as HTMLElement | undefined)?.innerText ?? '').replace(/\s+/g, ' ').trim()).join(' | '));
  });
  // Au rythme d'une personne : dix chiffres d'un coup, finis par une touche, seraient une lecture de douchette.
  const dater = async (p: Page, champ: ReturnType<Page['locator']>, texte: string) => { await champ.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(texte, { delay: 70 }); await p.keyboard.press('Tab'); };
  const toast = async (p: Page) => net(await p.locator('#toast .toast-txt').innerText().catch(() => ''));

  it('« À faire » ouvre les retards, la tuile ouvre tout ce qui reste à livrer, et la date se change puis se rend', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard', ORDINATEUR);
    await expect.poll(async () => net(await p.locator('#todo-list').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain(`2 commandes à livrer en retard La plus ancienne : ${BC(1)} (Matériaux du Cap), promise le ${fr(jour(-3))}. Livre-la, ou change la date promise.`);
    await photo(p, 'promise-1-accueil');
    await p.locator('[data-todo="commandes-a-livrer"]').click();
    await p.locator('#list-wrap tbody tr').first().waitFor();
    expect(await liste(p)).toEqual([`${BC(1)} | ${fr(jour(-3))} en retard de 3 jours`, `${BC(6)} | ${fr(jour(-1))} en retard de 1 jour`]);
    await photo(p, 'promise-2-retard');
    // La tuile compte ce que le filtre montre : ni la livrée, ni le brouillon ; sans promesse, après les autres.
    const tuile = p.locator('#a-resume [data-aller="a-livrer"]');
    expect(net(await tuile.innerText())).toBe('À livrer 4 dont 2 en retard — voir lesquelles');
    await tuile.click();
    await p.locator('#al-ok').waitFor();
    expect(await liste(p)).toEqual([`${BC(1)} | ${fr(jour(-3))} en retard de 3 jours`, `${BC(6)} | ${fr(jour(-1))} en retard de 1 jour`, `${BC(2)} | ${fr(jour(5))} dans 5 jours`, `${BC(3)} | —`]);
    await photo(p, 'promise-3-a-livrer');
    await p.locator('#st').selectOption('');
    expect((await liste(p)).filter((x) => x.includes('en retard')).length).toBe(2);
    expect(await liste(p)).toContain(`${BC(4)} | ${fr(jour(-9))}`);

    // Depuis la ligne : avant la commande, elle est refusée ; après, elle change, et « Annuler » la rend.
    const changer = async (texte: string) => {
      await p.locator('[data-rowmenu="bc1"]').click();
      await p.getByRole('menuitem').filter({ hasText: 'Changer la date promise…' }).click();
      await p.locator('#cp-ok').waitFor();
      await dater(p, p.locator('.modal .d-txt'), texte);
    };
    await changer(fr(jour(-13)));
    await photo(p, 'promise-5-fenetre');
    await p.locator('#cp-ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain(`La livraison promise (${fr(jour(-13))}) est avant la commande (${fr(jour(-12))}). Choisis une date à partir du ${fr(jour(-12))}, ou vide la case.`);
    expect(await promise('bc1')).toBe(jour(-3));
    await dater(p, p.locator('.modal .d-txt'), fr(jour(2)));
    await p.locator('#cp-ok').click();
    await expect.poll(() => toast(p)).toBe(`${BC(1)} promise le ${fr(jour(2))}`);
    expect(await liste(p)).toContain(`${BC(1)} | ${fr(jour(2))} dans 2 jours`);
    await expect.poll(() => promise('bc1'), { timeout: 10_000 }).toBe(jour(2));
    await p.locator('#toast-undo').click();
    await expect.poll(() => promise('bc1'), { timeout: 10_000 }).toBe(jour(-3));
    expect(await liste(p)).toContain(`${BC(1)} | ${fr(jour(-3))} en retard de 3 jours`);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('dans la commande : ce qui est promis, « Le client a confirmé », et une copie qui ne promet rien', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/bc1', ORDINATEUR);
    const frise = async () => net(await p.locator('.ed-frise').innerText());
    await p.locator('.ed-frise').waitFor();
    expect(await frise()).toContain(`Livrée promise le ${jm(jour(-3))} : en retard de 3 jours`);
    await photo(p, 'promise-6-commande');
    // Depuis le ⋯ de la commande : la case vidée, elle ne promet plus rien.
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem').filter({ hasText: 'Changer la date promise…' }).click();
    await p.locator('.modal .d-txt').click(); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
    await p.locator('#cp-ok').click();
    await expect.poll(() => toast(p)).toBe(`${BC(1)} : plus de date promise`);
    await expect.poll(frise).toContain('Livrée pas encore');
    await p.locator('#toast-undo').click();
    await expect.poll(frise).toContain('en retard de 3 jours');
    // Une commande encore en brouillon n'est pas suivie ; le client confirme, elle l'est.
    await t.aller(p, '#/doc/bc5', new RegExp(BC(5)));
    await p.locator('#ed-geste [data-statut="reçue"]').waitFor();
    expect(await frise()).not.toContain('en retard');
    await photo(p, 'promise-7-brouillon');
    await p.locator('#ed-geste [data-statut="reçue"]').click();
    await expect.poll(frise, { timeout: 10_000 }).toContain(`promise le ${jm(jour(-1))} : en retard de 1 jour`);
    await expect.poll(async () => (await pieces()).find((x) => x.id === 'bc5')?.status, { timeout: 10_000 }).toBe('reçue');
    expect(await p.locator('#ed-geste [data-statut]').count()).toBe(0);
    // Dupliquée : la même commande, sans la promesse de l'autre.
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem').filter({ hasText: 'Dupliquer' }).click();
    await p.locator('#view h1').filter({ hasNotText: BC(5) }).filter({ hasText: /commande/i }).waitFor();
    expect(await p.locator('.ed-ligne3 input[name=dueDate]').inputValue()).toBe('');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('le mois de la commande clôturé : elle se livre encore, et sa promesse se change', async () => {
    const b = await t.artisan([['clients', { id: 'cap', name: 'Matériaux du Cap', address: 'Nabeul' }], ['documents', cde(1, 'reçue', jour(-3))]]);
    const c = await t.api('POST', `/entreprises/${b.ent}/dossier-v10`, b.jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: jour(-5) }] });
    expect(c.motif).toBeUndefined();
    const { cx, p, erreurs } = await t.ouvrir(b, '#/doc/bc1', ORDINATEUR);
    const clos = p.locator('#clos-banner');
    await clos.waitFor();
    expect(net(await clos.innerText())).toMatch(/^\S+ est clôturé : ce bon de commande daté du \d\d\/\d\d ne se modifie plus Ses lignes et ses prix restent ce qu'ils sont\. Tu peux toujours le livrer et le facturer : la nouvelle pièce porte la date d'aujourd'hui\. Voir les clôtures$/);
    expect(await p.locator('.ed-ligne3 .d-txt').evaluateAll((e) => e.map((x) => (x as HTMLInputElement).disabled))).toEqual([true, true]);
    await photo(p, 'promise-9-clos');
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem').filter({ hasText: 'Changer la date promise…' }).click();
    await p.locator('#cp-ok').waitFor();
    await dater(p, p.locator('.modal .d-txt'), fr(jour(1)));
    await p.locator('#cp-ok').click();
    await expect.poll(async () => net(await p.locator('.ed-frise').innerText())).toContain(`Livrée promise le ${jm(jour(1))}`);
    // « Établir le bon de livraison » : le bon naît à la date du jour.
    await p.locator('#ed-geste .btn-primary').filter({ hasText: 'Établir le bon de livraison' }).click();
    await p.locator('#view h1').filter({ hasText: /bon de livraison/i }).waitFor();
    expect(await p.locator('.ed-ligne3 input[name=date]').inputValue()).toBe(jour());
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une commande neuve : la promesse ne suit pas la date, et ne passe pas avant elle', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/commande', ORDINATEUR);
    await p.locator('#ed-pq-q').fill('Zarrouk');
    await p.keyboard.press('Enter');
    await p.locator('.ed-ligne3').waitFor();
    const caseDe = (nom: string) => p.locator(`.ed-ligne3 .datefield:has(input[name=${nom}]) .d-txt`);
    const vaut = (nom: string) => p.locator(`.ed-ligne3 input[name=${nom}]`).inputValue();
    expect(net(await p.locator('.ed-ligne3').innerText())).toMatch(/^Date .*Livraison promise le .*Objet/);
    expect(await vaut('dueDate')).toBe('');
    await dater(p, caseDe('date'), fr(jour(-2)));
    expect([await vaut('date'), await vaut('dueDate')]).toEqual([jour(-2), '']);
    await dater(p, caseDe('dueDate'), fr(jour(-4)));
    await expect.poll(async () => net(await p.locator('#view').innerText())).toContain('La livraison promise est avant la date de la commande');
    await p.locator('#ed-ajout').press('Enter');
    await p.locator('#lines tr').last().locator('input[data-k=label]').fill('Fer à béton');
    await p.locator('#save').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain(`La livraison promise (${fr(jour(-4))}) est avant la commande (${fr(jour(-2))}). Choisis une date à partir du ${fr(jour(-2))}, ou vide la case.`);
    expect(net(await p.locator('.champ-faute').innerText())).toContain('Livraison promise le');
    await photo(p, 'promise-8-refus');
    // Trente jours après la commande, comme un délai de paiement : rouverte, la date de la commande bouge, la promesse reste.
    await dater(p, caseDe('dueDate'), fr(jour(28)));
    await p.locator('#save').click();
    await expect.poll(async () => (await pieces()).filter((x) => x.dueDate === jour(28)).map((x) => x.date), { timeout: 15_000 }).toEqual([jour(-2)]);
    await p.reload();
    await p.locator('.ed-ligne3').waitFor();
    await dater(p, caseDe('date'), fr(jour(-1)));
    expect(await vaut('dueDate')).toBe(jour(28));
    await p.locator('#save').click();
    await expect.poll(async () => (await pieces()).filter((x) => x.dueDate === jour(28)).map((x) => [x.type, x.clientId, x.date]), { timeout: 15_000 }).toEqual([['commande', 'zar', jour(-1)]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone : la carte dit la promesse, le pied garde deux rangées de gestes', async () => {
    await t.ecrire(a, [['documents', { ...cde(8, 'brouillon', jour(3)), id: 'bc8' }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/autres/commande', IPHONE);
    const deborde = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const carte = p.locator('#list-wrap tbody tr').filter({ hasText: BC(6) });
    await carte.evaluate((e) => { e.scrollIntoView({ block: 'center' }); });
    expect(net(await carte.innerText())).toContain(`${fr(jour(-1))} en retard de 1 jour`);
    expect(await carte.locator('td[data-label="Livraison promise"]').count()).toBe(1);
    expect(await deborde()).toBeLessThanOrEqual(0);
    await photo(p, 'promise-tel-1-liste');
    await t.aller(p, '#/doc/bc8', new RegExp(BC(8)));
    const gestes = p.locator('#ed-geste .ed-deux > .btn');
    await gestes.first().waitFor();
    await photo(p, 'promise-tel-2-commande');
    const b = await gestes.evaluateAll((e) => e.map((x) => { const q = x.getBoundingClientRect(); return { haut: Math.round(q.top), large: Math.round(q.width) }; }));
    expect(b.length).toBe(3);
    expect(b[1]?.haut).toBe(b[0]?.haut);                                        // deux de front
    expect(b[2]?.haut).toBeGreaterThan(Number(b[0]?.haut));                     // « Le client a confirmé » dessous, sur la largeur
    expect(Number(b[2]?.large)).toBeGreaterThan(Number(b[0]?.large) * 2);
    await p.locator('.ed-ligne3').evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -90); });
    expect(await deborde()).toBeLessThanOrEqual(0);
    await photo(p, 'promise-tel-3-champ');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
