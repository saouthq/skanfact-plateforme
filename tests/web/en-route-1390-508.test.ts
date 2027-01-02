// La marchandise en route (1.390.508, manque n° 4 des vidéos ; docs/achats.md), jouée à la souris et au pouce : la facture de l'usine arrive avant le conteneur, ses articles entrent en
// stock le jour où on le dit. Le calcul se prouve à part (tests/moteur/en-route-1390-508.test.ts). Chiffres et noms inventés.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, scannette, type Obj } from './atelier-ventes.ts';

const a = atelier('en-route-1390-508');
const ligne = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}): Obj => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const piece = (id: string, number: string, jours: number, lines: Obj[], plus: Obj = {}): [string, Obj] => ['purchases', { id, kind: 'facture', number, date: jourDe(-jours), dueDate: jourDe(30), supplierId: 'yiwu', currency: 'USD', exchangeRate: 3.15,
  fees: 0, withholdingRate: 0, payments: [], attachments: [], createdAt: 1000 - jours, lines, ...plus }];
const FICHES: [string, Obj][] = [['suppliers', { id: 'yiwu', name: 'Yiwu Trade', country: 'Chine', currency: 'USD' }], ['suppliers', { id: 'sfax', name: 'Bois de Sfax' }],
  ...([['lan', 'Lanterne', 80], ['pot', 'Pot en terre', 0], ['mir', 'Miroir', 0], ['tap', 'Tapis', 0]] as const).map(([id, label, initialQty], i): [string, Obj] => ['catalog', { id, code: `RF-${i}`, label, tracked: true, unit: 'pièce', unitPrice: 75, vatRate: 19, unitCost: 0, minStock: 5, initialQty, initialCost: 30, initialDate: jourDe(-90) }])];
// Un conteneur attendu dans douze jours, un autre dont le jour est passé, et un achat de bois d'ici, déjà en stock, dont on a sorti 4 tapis sur 10.
const OBJETS = [...FICHES, piece('p1', 'YT-88', 32, [ligne('lan', 'Lanterne', 200, 9.5), ligne('pot', 'Pot en terre', 300, 2.2)], { enRoute: true, attendueLe: jourDe(12) }),
  piece('p2', 'YT-91', 45, [ligne('mir', 'Miroir', 60, 8)], { enRoute: true, attendueLe: jourDe(-3) }),
  piece('p3', 'BS-7', 5, [ligne('tap', 'Tapis', 10, 40, { vatRate: 19 })], { supplierId: 'sfax', currency: 'DT', exchangeRate: 1 }),
  ['stockAdjustments', { id: 'casse', date: jourDe(-1), itemId: 'tap', qty: -4, reason: 'casse' }] as [string, Obj]];
const chez = async (qui: string, hash: string, o: { objets?: [string, Obj][]; opts?: Obj } = {}) => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets: o.objets ?? OBJETS, societe: { activity: 'gros' } });
  return { ...e, jeton, ...await a.ouvrir(jeton, e.ent, hash, { viewport: { width: 1440, height: 1000 }, ...o.opts }) };
};
type Fenetre = { SkanCore: { stockOf: (d: unknown, id: string) => { qty: number }; stockMovements: (d: unknown, id: string) => { date: string; source: string }[] }; __data: Record<string, Obj[]> };
const stock = (p: Page, ...ids: string[]) => p.evaluate((xs) => { const f = window as unknown as Fenetre; return xs.map((id) => f.SkanCore.stockOf(f.__data, id).qty); }, ids);
const fiche = (p: Page, liste: string, id: string) => p.evaluate(([l, i]) => JSON.parse(JSON.stringify(((window as unknown as Fenetre).__data[l as string] ?? []).find((x) => x.id === i) ?? null)) as Obj | null, [liste, id]);
const arrivees = (p: Page, id: string) => p.evaluate((i) => ((window as unknown as Fenetre).__data.receptions ?? []).filter((r) => r.achat === i).map((r) => [r.number, r.status, r.date, r.soldeLe ?? '', ...(r.lines as Obj[]).map((l) => `${l.itemId}:${l.qty}`)]), id);
const reperes = (p: Page) => p.locator('#b-lines [data-stk]').evaluateAll((xs) => xs.map((x) => x.textContent ?? '')).then((l) => l.map(net));
const texte = (p: Page, s: string) => p.locator(s).last().innerText({ timeout: 500 }).then(net).catch(() => '');
const jour = (iso: string) => iso.split('-').reverse().join('/');
const taper = async (p: Page, nom: string, iso: string) => { const c = p.locator(`#modal-root .modal [name="${nom}"] ~ .d-txt`); await c.fill(jour(iso)); await c.press('Tab'); };
const an = jourDe(0).slice(0, 4);
// L'écran n'écrit l'année que si ce n'est pas celle-ci.
const dit = (iso: string) => (iso.startsWith(an) ? jour(iso).slice(0, 5) : jour(iso));

describe('la marchandise en route (1.390.508)', () => {
  it('« Tout est là » : la marchandise entre en stock au jour dit, la facture garde le sien ; « Annuler » la remet en route', async () => {
    const x = await chez('hedi', '#/achat/p1'), { p } = x;
    await p.locator('#ac-route').waitFor({ timeout: 20_000 });
    expect(await texte(p, '#ac-route')).toBe(`En route, attendue le ${dit(jourDe(12))} 2 articles, 500 pièces. Ton stock ne bouge qu'à l'arrivée. Elle est arrivée…`);
    expect(await texte(p, '#ed-frise')).toMatch(/^Facture reçue /);
    expect([await reperes(p), await stock(p, 'lan', 'pot')]).toEqual([['en stock : 80 · en route : 200', 'en stock : 0 · en route : 300'], [80, 0]]);
    await p.locator('#ac-arrivee').click();
    await p.locator('#ar-ok').waitFor({ timeout: 10_000 });
    expect(await texte(p, '#modal-root .modal')).toContain('YT-88 de Yiwu Trade : 2 articles, 500 pièces.');
    // Demain n'est pas arrivé : la fenêtre le dit sur la date, et reste.
    await taper(p, 'le', jourDe(1));
    await p.locator('#ar-ok').click();
    await expect.poll(() => x.toast()).toContain('Ce jour n\'est pas encore venu');
    expect([await p.locator('#ar-ok').isVisible(), await arrivees(p, 'p1')]).toEqual([true, []]);
    await taper(p, 'le', jourDe(-2));
    await p.locator('#ar-ok').click();
    const numero = `BR-${jourDe(-2).slice(0, 4)}-001`;
    await expect.poll(() => x.toast()).toBe(`Arrivée notée (${numero}) : 2 articles, 500 pièces en stock Annuler`);
    expect([await stock(p, 'lan', 'pot'), await arrivees(p, 'p1')]).toEqual([[280, 300], [[numero, 'validée', jourDe(-2), '', 'lan:200', 'pot:300']]]);
    expect(await p.evaluate(() => { const f = window as unknown as Fenetre; return f.SkanCore.stockMovements(f.__data, 'pot').map((m) => [m.date, m.source]); })).toEqual([[jourDe(-2), 'reception']]);
    expect((await fiche(p, 'purchases', 'p1'))?.date).toBe(jourDe(-32));
    await expect.poll(() => p.locator('#ac-route').count()).toBe(0);
    expect(await texte(p, '#lecture-piece')).toContain(`Arrivée ${numero} le ${jour(jourDe(-2))}`);
    expect(await reperes(p)).toEqual(['entré en stock : + 200', 'entré en stock : + 300']);
    // Le serveur l'a : l'autre poste la verra.
    await expect.poll(async () => (await x.lire()).filter((o) => o.collection === 'receptions').map((o) => [o.contenu.achat, o.contenu.status])).toEqual([['p1', 'validée']]);
    await p.locator('#toast-undo').click();
    await p.locator('#ac-route').waitFor({ timeout: 10_000 });
    expect([await stock(p, 'lan', 'pot'), await arrivees(p, 'p1')]).toEqual([[80, 0], []]);
    await expect.poll(async () => (await x.lire()).filter((o) => o.collection === 'receptions').length).toBe(0);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('« Compter d\'abord » : la liste dit ce que la facture porte ; il en manque, on le demande ; ce qui ne viendra pas n\'est plus attendu, et cela se reprend', async () => {
    const x = await chez('sami', '#/achat/p2'), { p } = x;
    await p.locator('#ac-route').waitFor({ timeout: 20_000 });
    // Le jour est passé : la question se pose en ambre.
    expect(await texte(p, '#ac-route')).toContain(`Attendue le ${jour(jourDe(-3)).slice(0, 5)}`);
    expect([await texte(p, '#ac-route b'), await p.locator('#ac-route').getAttribute('class')]).toEqual([expect.stringMatching(/ : elle est arrivée \?$/), 'bandeau ambre']);
    await p.locator('#ac-arrivee').click();
    await p.locator('#ar-compter').click();
    await p.locator('#rec-valider').waitFor({ timeout: 10_000 });
    expect(await texte(p, '#rec-frise')).toContain('Facturée YT-91');
    expect(await p.locator('.rec-lines tr').evaluateAll((l) => l.map((r) => [...r.querySelectorAll('th, td')].map((c) => (c as HTMLElement).innerText.replace(/\s+/g, ' ').trim()).slice(0, 3)))).toEqual([['Désignation', 'Facturé', 'Déjà reçu'], ['Miroir', '60', '0']]);
    expect([await p.locator('[data-rq="0"]').inputValue(), await stock(p, 'mir')]).toEqual(['60', [0]]);
    // Un comptage commencé se reprend : « Elle est arrivée » y ramène, il n'y en a jamais deux.
    await x.aller('#/achat/p2');
    await p.locator('#ac-arrivee').click();
    await p.locator('[data-rq="0"]').waitFor({ timeout: 10_000 });
    expect((await arrivees(p, 'p2')).map((r) => r[1])).toEqual(['brouillon']);
    await p.locator('[data-rq="0"]').fill('62');
    await p.locator('#rec-valider').click();
    await expect.poll(() => texte(p, '#modal-root .modal h2')).toBe('Plus que ce qui reste facturé');
    await p.locator('#modal-root [data-close], #modal-root #cancel').first().click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await p.locator('[data-rq="0"]').fill('57');
    await p.locator('#rec-valider').click();
    await p.locator('#modal-root .modal').waitFor();
    expect(await texte(p, '#modal-root .modal')).toBe('Il manque 3 pièces Miroir : 57 sur 60. Le reste arrive plus tard, ou il ne viendra pas (cassé, perdu, oublié) ? Annuler Il ne viendra pas Le reste arrive plus tard');
    await p.locator('#modal-root #b').click();
    await expect.poll(() => arrivees(p, 'p2')).toEqual([[`BR-${an}-001`, 'validée', jourDe(0), jourDe(0), 'mir:57']]);
    await expect.poll(() => texte(p, '#ed-geste')).toContain('Reçue et facturée : plus rien n\'attend.');
    await x.aller('#/achat/p2');
    await expect.poll(() => texte(p, '#lecture-piece')).toContain('il manque 3 pièces, qu\'on n\'attend plus');
    expect([await p.locator('#ac-route').count(), await stock(p, 'mir'), await reperes(p)]).toEqual([0, [57], ['arrivé : 57 sur 60, 3 jamais arrivés']]);
    // Elles arrivent quand même : le menu les remet en route, et le bandeau sait dire « il ne viendra pas ».
    await p.locator('#more-btn').click();
    await p.locator('.gestes-menu').getByText('Attendre de nouveau ce qui manque', { exact: true }).click();
    await expect.poll(() => texte(p, '#ac-route')).toContain('Déjà en stock : 1 article, 57 pièces. Encore attendu : 1 article, 3 pièces.');
    await p.locator('#ac-solder').click();
    await p.locator('#modal-root .modal').waitFor();
    expect(await texte(p, '#modal-root .modal')).toContain('SkanFact n\'attendra plus ce qui manque de YT-91 (3 pièces), et rien de plus n\'entrera en stock. Ce qui est déjà là porte tous les frais de l\'arrivage.');
    await p.locator('#modal-root .btn-primary').click();
    await expect.poll(() => p.locator('#ac-route').count()).toBe(0);
    expect((await fiche(p, 'purchases', 'p2'))?.soldeLe).toBe(jourDe(0));
    // Son histoire garde les deux : ce qui est venu, et le jour où l'on a cessé d'attendre le reste.
    await p.locator('#more-btn').click(); await p.locator('.gestes-menu').getByText('Historique', { exact: true }).click();
    const faits = async () => (await p.locator('#modal-root .ac-histo li').allInnerTexts()).map(net);
    await expect.poll(faits).toEqual(expect.arrayContaining([`${jour(jourDe(0))} Arrivée BR-${an}-001 : 1 ligne`, `${jour(jourDe(0))} Le reste ne viendra pas 1 article, 3 pièces en moins`]));
    await p.locator('#modal-root [data-close]').first().click(); await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    // Une partie est notée : la facture ne se dit plus « déjà là », ses 57 pièces entreraient deux fois.
    await x.aller('#/achat/p2/modifier');
    await p.locator('#b-deja-la').click();
    await expect.poll(() => x.toast()).toContain('Son arrivée est déjà notée : annule-la d\'abord, depuis sa réception.');
    expect(await p.locator('#ac-enroute').isVisible()).toBe(true);
    // L'arrivée s'annule depuis sa page, même facturée : les 60 repartent en route, celles qu'on ne voulait plus attendre comprises.
    await x.aller(`#/reception/${await p.evaluate(() => String(((window as unknown as Fenetre).__data.receptions ?? [])[0]?.id))}`);
    await p.locator('#rec-frise').waitFor();
    await p.locator('#more-btn').click(); await p.locator('#rec-annuler').click();
    expect(await texte(p, '#modal-root .modal')).toContain('elle est de nouveau en route');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => stock(p, 'mir')).toEqual([0]);
    await x.aller('#/achat/p2');
    await expect.poll(() => texte(p, '#ac-route')).toContain('1 article, 60 pièces. Ton stock ne bouge qu\'à l\'arrivée.');
    expect(x.erreurs).toEqual([]);
  }, 150_000);

  it('une facture neuve de l\'étranger : « Pas encore arrivée » se dit d\'un geste, chaque ligne le montre, et l\'enregistrer n\'entre rien en stock ; chez un fournisseur d\'ici, la puce se tait', async () => {
    const x = await chez('omar', '#/achat/new/sfax', { objets: FICHES }), { p } = x;
    await p.locator('#b-cat .combo-btn').waitFor({ timeout: 20_000 });
    const choisir = async (nom: string) => { await p.locator('#ac-sup button', { hasText: 'Changer' }).click(); await p.locator('[data-combo=supplierId] .combo-list [role=option]', { hasText: nom }).first().click(); };
    expect(await p.locator('#b-enroute').isVisible()).toBe(false);
    // Un fournisseur d'ici qui facture en dollars fait venir sa marchandise de loin : la puce se propose, et se retire avec les dinars.
    await p.locator('#ac-puce-dev select[name=currency]').selectOption('USD');
    await expect.poll(() => p.locator('#b-enroute').isVisible()).toBe(true);
    await p.locator('#ac-puce-dev select[name=currency]').selectOption('DT');
    await expect.poll(() => p.locator('#b-enroute').isVisible()).toBe(false);
    await choisir('Yiwu');
    await expect.poll(() => p.locator('#b-enroute').isVisible()).toBe(true);
    await p.locator('[name=number]').fill('YT-99');
    await p.locator('[name=exchangeRate]').fill('3,15'); await p.keyboard.press('Tab');
    await p.locator('#b-cat .combo-btn').click();
    await p.locator('.combo-list [role=option]', { hasText: 'Lanterne' }).first().click();
    await p.locator('#b-lines tr[data-i="0"] input[data-k=unitPrice]').fill('12,5'); await p.keyboard.press('Tab');
    await expect.poll(() => reperes(p)).toEqual(['en stock : 80 → 81']);
    const jourDite = jour(jourDe(0)).slice(0, 5);
    expect(await texte(p, '#ac-avant')).toContain(`Ses articles entrent en stock le ${jourDite}`);
    expect(await texte(p, '#ac-phrase')).toMatch(/^La TVA récupérable, le stock et la charge se mettent à jour ;/);
    // Rien ne bouge sous le curseur : la ligne reste où elle est, seul son repère change.
    const place = () => p.locator('#b-lines tr[data-i="0"]').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    const avant = await place();
    await p.locator('#b-enroute').click();
    await expect.poll(() => reperes(p)).toEqual(['en stock : 80 · en route : 1']);
    expect([await place(), await p.locator('#b-enroute').isVisible(), await p.evaluate(() => document.activeElement?.closest('#ac-enroute') !== null)]).toEqual([avant, false, true]);
    // « Elle est déjà là » se lit sous la date, au même bord.
    const ecart = await p.evaluate(() => { const mots = document.createRange(); mots.selectNodeContents(document.querySelector('#b-deja-la') as HTMLElement); return Math.round(mots.getBoundingClientRect().left - (document.querySelector('#ac-enroute .d-txt') as HTMLElement).getBoundingClientRect().left); });
    expect(Math.abs(ecart)).toBeLessThanOrEqual(2);
    expect(await texte(p, '#ac-avant')).toContain('En route : 1 article, 1 pièce, en stock à l\'arrivée');
    expect(await texte(p, '#ac-phrase')).toMatch(/^La TVA récupérable et la charge se mettent à jour, le stock le jour de l'arrivée ;/);
    // « Elle est déjà là » la remet où elle était, sans garder le jour qu'on avait tapé ; la liste des vérifications offre le même geste.
    await p.locator('#ac-enroute .d-txt').fill(jour(jourDe(40))); await p.keyboard.press('Tab');
    await p.locator('#b-deja-la').click();
    await expect.poll(() => reperes(p)).toEqual(['en stock : 80 → 81']);
    await p.locator('[data-avant=enroute]').click();
    expect(await p.locator('#ac-enroute .d-txt').inputValue()).toBe('');
    await p.locator('#ac-enroute .d-txt').fill(jour(jourDe(20))); await p.keyboard.press('Tab');
    await p.locator('#save').click();
    await p.locator('#ac-route').waitFor({ timeout: 10_000 });
    const rangee = await p.evaluate(() => ((window as unknown as Fenetre).__data.purchases ?? []).map((q) => [q.number, q.enRoute, q.attendueLe]));
    expect([rangee, await stock(p, 'lan')]).toEqual([[['YT-99', true, jourDe(20)]], [80]]);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('une facture qui change de nature ou de fournisseur ne garde pas une route qu\'elle n\'a plus ; une copie non plus', async () => {
    const x = await chez('lina', '#/achat/p1/modifier'), { p } = x;
    await p.locator('#ac-enroute').waitFor({ timeout: 20_000 });
    expect(await p.locator('#ac-enroute .d-txt').inputValue()).toBe(jour(jourDe(12)));
    await p.locator('#more-btn').click();
    await p.locator('.gestes-menu').getByText('Dupliquer', { exact: true }).click();
    await expect.poll(() => p.evaluate(() => ((window as unknown as Fenetre).__data.purchases ?? []).filter((q) => q.id !== 'p1' && q.id !== 'p2' && q.id !== 'p3').map((q) => [q.enRoute ?? null, q.attendueLe ?? null]))).toEqual([[null, null]]);
    // La copie entre en stock comme n'importe quel achat : 200 lanternes de plus, sans attendre.
    expect(await stock(p, 'lan')).toEqual([280]);
    // Neuve et en route, puis « En faire un avoir fournisseur » : rien n'arrivera.
    const cx = await x.cx.newPage();
    await cx.goto(p.url().replace(/#.*/, '#/achat/new/yiwu'));
    await cx.locator('#b-enroute').click({ timeout: 20_000 });
    await expect.poll(() => cx.locator('#ac-enroute').isVisible()).toBe(true);
    await cx.locator('#more-btn').click();
    await cx.locator('.gestes-menu').getByText('En faire un avoir fournisseur', { exact: true }).click();
    await expect.poll(async () => [await cx.locator('#ac-enroute').isVisible(), await cx.locator('#b-enroute').isVisible()]).toEqual([false, false]);
    // Dite « déjà là » : ses quantités s'ajoutent à un stock qui ne les comptait pas.
    const dx = await x.cx.newPage();
    await dx.goto(p.url().replace(/#.*/, '#/achat/p1/modifier'));
    await dx.locator('#b-deja-la').click({ timeout: 20_000 });
    await expect.poll(() => reperes(dx)).toEqual(['en stock : 280 → 480', 'en stock : 300 → 600']);
    // Et l'inverse, sur la copie, déjà comptée en stock : dite « pas encore arrivée », elle en retire ses pièces.
    const copie = await p.evaluate(() => String(((window as unknown as Fenetre).__data.purchases ?? []).find((q) => !['p1', 'p2', 'p3'].includes(String(q.id)))?.id));
    const fx = await x.cx.newPage();
    await fx.goto(p.url().replace(/#.*/, `#/achat/${copie}/modifier`));
    await fx.locator('#b-enroute').click({ timeout: 20_000 });
    await expect.poll(() => reperes(fx)).toEqual(['en stock : 80 · en route : 200', 'en stock : 0 · en route : 300']);
    // Un achat d'ici, corrigé et enregistré : rien ne s'y écrit de la route qu'il n'a pas.
    const ex = await x.cx.newPage();
    await ex.goto(p.url().replace(/#.*/, '#/achat/p3/modifier'));
    await ex.locator('#b-head [name=number]').fill('BS-8', { timeout: 20_000 });
    await ex.locator('#save').click();
    await expect.poll(async () => (await x.lire()).find((o) => o.collection === 'purchases' && o.cle === 'p3')?.contenu.number, { timeout: 15_000 }).toBe('BS-8');
    const bois = (await x.lire()).find((o) => o.collection === 'purchases' && o.cle === 'p3')?.contenu ?? {};
    expect(Object.keys(bois).filter((k) => ['enRoute', 'attendueLe', 'soldeLe'].includes(k))).toEqual([]);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('une facture enregistrée se dit en route après coup, depuis son menu : ses articles sortent du stock, ce qui est déjà vendu se dit, et tout se remet', async () => {
    const x = await chez('ines', '#/achat/p3'), { p } = x;
    await p.locator('#ed-frise').waitFor({ timeout: 20_000 });
    expect([await stock(p, 'tap'), await p.locator('#ac-route').count()]).toEqual([[6], 0]);
    await p.locator('#more-btn').click();
    await p.locator('.gestes-menu').getByText('Elle n\'est pas encore arrivée', { exact: true }).click();
    await p.locator('#an-ok').waitFor({ timeout: 10_000 });
    expect(await texte(p, '#an-vendus')).toBe('Déjà sorti de ton stock, en tout ou en partie : Tapis. Son stock passera sous zéro jusqu\'à l\'arrivée.');
    await taper(p, 'le', jourDe(9));
    await p.locator('#an-ok').click();
    await expect.poll(() => texte(p, '#ac-route')).toContain(`En route, attendue le ${dit(jourDe(9))}`);
    expect(await stock(p, 'tap')).toEqual([-4]);
    await p.locator('#toast-undo').click();
    await expect.poll(() => stock(p, 'tap')).toEqual([6]);
    expect(await fiche(p, 'purchases', 'p3')).not.toHaveProperty('enRoute');
    // Le jour attendu se change du même menu, sur une facture déjà en route.
    await x.aller('#/achat/p1'); await p.locator('#ac-route').waitFor();
    await p.locator('#more-btn').click();
    await p.locator('.gestes-menu').getByText('Changer le jour attendu', { exact: true }).click();
    await p.locator('#an-ok').waitFor(); await taper(p, 'le', jourDe(25)); await p.locator('#an-ok').click();
    await expect.poll(() => texte(p, '#ac-route')).toContain(`attendue le ${dit(jourDe(25))}`);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('un mois clôturé : l\'arrivée ne s\'y note pas, mais une facture de ce mois-là s\'arrive aujourd\'hui ; elle ne se dit plus en route après coup', async () => {
    const venue = (id: string, achat: string, jours: number, qty: number): [string, Obj] => ['receptions', { id, number: `BR-X-${id}`, status: 'validée', date: jourDe(-jours), achat, supplierId: 'yiwu', currency: 'USD', exchangeRate: 3.15,
      lines: [{ itemId: 'mir', ligneAchat: 0, label: 'Miroir', qty, unit: 'pièce', unitPrice: 8, vatRate: 0 }], createdAt: 7, validatedTs: 7 }];
    const clos = [piece('p6', 'YT-60', 20, [ligne('mir', 'Miroir', 5, 8)], { enRoute: true, soldeLe: jourDe(-5) }), venue('r6', 'p6', 1, 2), piece('p7', 'YT-70', 2, [ligne('mir', 'Miroir', 4, 8)], { enRoute: true }), venue('r7', 'p7', 6, 4)];
    const { jeton } = await a.personne('youssef'), e = await a.entreprise(jeton, { objets: OBJETS.concat(clos), societe: { activity: 'gros' } });
    expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: jourDe(-4) }] })).statut).toBe(200);
    const y = await a.ouvrir(jeton, e.ent, '#/achat/p1', { viewport: { width: 1440, height: 1000 } });
    await y.p.locator('#ac-arrivee').click({ timeout: 20_000 });
    await y.p.locator('#ar-ok').waitFor(); await taper(y.p, 'le', jourDe(-6)); await y.p.locator('#ar-ok').click();
    await expect.poll(() => texte(y.p, '#modal-root .modal')).toContain('Période clôturée');
    await y.p.locator('#modal-root #chg-date').click();
    await taper(y.p, 'le', jourDe(0)); await y.p.locator('#ar-ok').click();
    await expect.poll(() => stock(y.p, 'pot')).toEqual([300]);
    await y.aller('#/achat/p3'); await expect.poll(() => y.p.locator('#ed-titre, .ed-h1').first().innerText()).toContain('BS-7');
    await y.p.locator('#more-btn').click();
    await y.p.locator('.gestes-menu').getByText('Elle n\'est pas encore arrivée', { exact: true }).click();
    await expect.poll(() => texte(y.p, '#modal-root .modal')).toContain('Période clôturée');
    expect(await stock(y.p, 'tap')).toEqual([6]);
    // Dit perdu ce mois-là : le remettre en route changerait ce que le comptable a reçu. Arrivé ce mois-là : sa facture, datée d'après, ne part plus avec.
    const refuse = async (id: string, geste: string) => {
      await y.p.locator('#modal-root [data-close]').first().click(); await expect.poll(() => y.p.locator('#modal-root .modal').count()).toBe(0);
      await y.aller(`#/achat/${id}`); await expect.poll(() => y.p.locator('#ed-titre, .ed-h1').first().innerText()).toContain(id === 'p6' ? 'YT-60' : 'YT-70');
      await y.p.locator('#more-btn').click(); await y.p.locator('.gestes-menu').getByText(geste, { exact: true }).click();
      await expect.poll(() => texte(y.p, '#modal-root .modal')).toContain('Période clôturée');
      return texte(y.p, '#modal-root .modal');
    };
    expect(await refuse('p6', 'Attendre de nouveau ce qui manque')).toContain(`« Le reste ne viendra pas » porte la date du ${jour(jourDe(-5))}`);
    expect(await refuse('p7', 'Supprimer')).toContain(`L'arrivée de cet achat porte la date du ${jour(jourDe(-6))}`);
    // Annuler une arrivée d'après remettrait les trois autres en route, ce mois-là aussi.
    await y.p.locator('#modal-root [data-close]').first().click();
    await y.aller('#/reception/r6'); await y.p.locator('#rec-frise').waitFor();
    await y.p.locator('#more-btn').click(); await y.p.locator('#rec-annuler').click();
    await expect.poll(() => texte(y.p, '#modal-root .modal')).toContain(`« Le reste ne viendra pas » porte la date du ${jour(jourDe(-5))}`);
    expect([await fiche(y.p, 'purchases', 'p6'), await fiche(y.p, 'receptions', 'r7'), y.erreurs]).toEqual([expect.objectContaining({ soldeLe: jourDe(-5) }), expect.objectContaining({ achat: 'p7' }), []]);
  }, 120_000);

  it('supprimer la facture emporte son arrivée ; un avoir sur ce qui manque ne reprend que cela, et ne ressort rien du stock', async () => {
    const venus = ['receptions', { id: 'r2', number: 'BR-X-004', status: 'validée', date: jourDe(-1), achat: 'p2', soldeLe: jourDe(-1), supplierId: 'yiwu', currency: 'USD', exchangeRate: 3.15, lines: [{ itemId: 'mir', ligneAchat: 0, label: 'Miroir', qty: 57, unit: 'pièce', unitPrice: 8, vatRate: 0 }], createdAt: 5, validatedTs: 5 }] as [string, Obj];
    const x = await chez('nadia', '#/achat/new/yiwu/avoir/p2', { objets: OBJETS.concat([venus]) }), { p } = x;
    await expect.poll(() => reperes(p), { timeout: 20_000 }).toEqual(['jamais arrivé : le stock ne bouge pas']);
    expect(await p.locator('#b-lines input[data-k=qty]').inputValue()).toBe('3');
    await p.locator('[name=number]').fill('AV-1');
    await p.locator('#save').click();
    await expect.poll(() => p.evaluate(() => ((window as unknown as Fenetre).__data.purchases ?? []).filter((q) => q.kind === 'avoir').length)).toBe(1);
    expect(await stock(p, 'mir')).toEqual([57]);
    // Un avoir sur une facture dont rien n'est arrivé : toutes ses lignes, et le stock ne bouge pas davantage.
    const neuve = await a.ouvrir(x.jeton, x.ent, '#/achat/new/yiwu/avoir/p1', { viewport: { width: 1440, height: 1000 } });
    await expect.poll(() => reperes(neuve.p), { timeout: 20_000 }).toEqual(['jamais arrivé : le stock ne bouge pas', 'jamais arrivé : le stock ne bouge pas']);
    // L'avoir retiré, la facture se supprime, et son arrivée part avec elle.
    await p.locator('#more-btn').click(); await p.locator('.gestes-menu').getByText('Supprimer', { exact: true }).click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.evaluate(() => ((window as unknown as Fenetre).__data.purchases ?? []).some((q) => q.kind === 'avoir'))).toBe(false);
    await x.aller('#/achat/p2'); await p.locator('#ed-frise').waitFor();
    await p.locator('#more-btn').click(); await p.locator('.gestes-menu').getByText('Supprimer', { exact: true }).click();
    await expect.poll(() => texte(p, '#modal-root .modal')).toContain('Son arrivée (BR-X-004) part avec elle : sa marchandise ressort du stock.');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => [await fiche(p, 'purchases', 'p2'), await fiche(p, 'receptions', 'r2'), await stock(p, 'mir')]).toEqual([null, null, [0]]);
    await expect.poll(async () => (await x.lire()).filter((o) => ['purchases', 'receptions'].includes(String(o.collection)) && ['p2', 'r2'].includes(String(o.cle))).length).toBe(0);
    expect(x.erreurs).toEqual([]);
  }, 150_000);

  it('partout ailleurs : la liste des achats, les réceptions, l\'accueil, la fiche de l\'article et ses alertes disent ce qui est en route', async () => {
    const deux = piece('p5', 'YT-95', 3, [ligne('pot', 'Pot en terre', 3, 2), ligne('tap', 'Tapis', 4, 30, { unit: 'rouleau' })], { enRoute: true });
    const devis: [string, Obj][] = [['clients', { id: 'riad', name: 'Riad El Medina' }], ['documents', { id: 'f1', type: 'facture', status: 'brouillon', number: '', date: jourDe(0), dueDate: jourDe(30), clientId: 'riad', currency: 'DT', applyStamp: false, payments: [], createdAt: 9,
      lines: [{ itemId: 'pot', label: 'Pot en terre', qty: 12, unit: 'pièce', unitPrice: 75, vatRate: 19 }] }]];
    const x = await chez('karim', '#/achats', { objets: OBJETS.concat([deux], devis) }), { p } = x;
    const rang = (n: string) => p.locator('#list-wrap tr[data-id]', { hasText: n }).locator('.num-c small').first();
    await expect.poll(async () => [net(await rang('YT-88').innerText()), net(await rang('YT-91').innerText())], { timeout: 20_000 }).toEqual([`en route, ${jour(jourDe(12)).slice(0, 5)}`, `en route, ${jour(jourDe(-3)).slice(0, 5)}`]);
    // Le jour passé se voit : l'ambre de ce qui manque, pas le gris d'une simple note.
    expect(await Promise.all(['YT-88', 'YT-91'].map((n) => rang(n).locator('span').getAttribute('class')))).toEqual(['', 'manque']);
    // On vend ce qui est en mer : la ligne de la facture le dit, avec le jour.
    await x.aller('#/doc/f1');
    await expect.poll(() => texte(p, '[data-attendu]'), { timeout: 10_000 }).toBe(`303 en route, dont 300 attendus le ${dit(jourDe(12))}`);
    await x.aller('#/dashboard');
    await p.locator('[data-todo="achats-en-route"]').first().click();
    await p.locator('#ac-route').waitFor({ timeout: 10_000 });
    expect(p.url()).toContain('#/achat/p2');
    await x.aller('#/commandesf/receptions'); await p.locator('#cf-mer').waitFor();
    expect(await p.locator('#cf-mer tbody tr').evaluateAll((l) => l.map((r) => [...r.querySelectorAll('td')].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())))).toEqual([
      ['YT-91', 'Yiwu Trade', `${jour(jourDe(-3))} jour passé`, '1 article, 60 pièces', 'Elle est arrivée…'], ['YT-88', 'Yiwu Trade', jour(jourDe(12)), '2 articles, 500 pièces', 'Elle est arrivée…'],
      ['YT-95', 'Yiwu Trade', 'sans date', '2 articles', 'Elle est arrivée…']]);
    for (const [id, reste] of [['p2', 2], ['p5', 1]] as const) {
      await p.locator(`#cf-mer [data-arrivee="${id}"]`).click(); await p.locator('#ar-ok').click();
      await expect.poll(() => p.locator('#cf-mer tbody tr').count()).toBe(reste);
    }
    // Une arrivée se retrouve par la facture d'où elle vient.
    await p.locator('#cf-q').fill('YT-91');
    await expect.poll(async () => (await p.locator('#cf-list tbody tr').allInnerTexts()).map((l) => net(l).slice(0, 34))).toEqual([expect.stringMatching(new RegExp(`^BR-${an}-001 Yiwu Trade YT-91 `))]);
    await x.aller('#/article/pot');
    await expect.poll(() => texte(p, '#art-arrive')).toBe(`Ce qui arrive 300 pièces en route, arrivée prévue le ${dit(jourDe(12))} · YT-88`);
    await x.aller('#/stock'); await p.locator('#st-tabs [data-tab=alertes]').click();
    await expect.poll(() => texte(p, '#st-body')).toContain('Déjà acheté : 300 en route — YT-88');
    // Son étiquette scannée, au rayon : ce qui est en route, et sur quelle facture.
    const scanner = await scannette(x.cx, p);
    await scanner('RF-1');
    await expect.poll(() => texte(p, '#modal-root .scan-fiche .sf-lignes'), { timeout: 10_000 }).toContain('Attendu 300 pièces en route (YT-88)');
    await p.keyboard.press('Escape'); await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await p.locator('#st-body [data-voir-commande]').first().click();
    await expect.poll(() => p.url()).toContain('#/achat/p1');
    expect(x.erreurs).toEqual([]);
  }, 150_000);

  it('un conteneur de deux factures : le coût se calcule déjà ; « Elle est arrivée » les fait entrer ensemble, sauf celle qu\'on compte', async () => {
    const objets = OBJETS.map(([c, o]): [string, Obj] => [c, o.id === 'p2' ? { ...o, arrivageDe: 'p1' } : o]);
    const x = await chez('rim', '#/arrivage/p1', { objets }), { p } = x;
    await p.locator('#arr-route').waitFor({ timeout: 20_000 });
    expect(await texte(p, '#arr-route')).toMatch(/^2 factures en route, la première attendue depuis le \d\d\/\d\d(\/\d{4})? YT-88 : 2 articles, 500 pièces · YT-91 : 1 article, 60 pièces\. Le coût se calcule déjà ; le stock attend l'arrivée\. Elle est arrivée…$/);
    expect(await p.locator('#arr-route').getAttribute('class')).toBe('bandeau ambre');
    // Un dollar à 3,15 : la lanterne à 9,50 revient à 29,925 avant même d'être là.
    expect(net(await p.locator('#arr-3 [data-cout]').first().innerText())).toBe('29,925');
    await p.locator('#arr-arrivee').click(); await p.locator('#ar-ok').waitFor();
    expect(await p.locator('[data-ar]').evaluateAll((l) => l.map((c) => [(c as HTMLInputElement).checked, (c as HTMLInputElement).disabled]))).toEqual([[true, false], [true, false]]);
    await p.locator('#ar-ok').click();
    await expect.poll(() => x.toast()).toContain('2 arrivées notées : leurs articles sont en stock');
    expect([await stock(p, 'lan', 'pot', 'mir'), (await arrivees(p, 'p1')).concat(await arrivees(p, 'p2')).map((r) => r[0])]).toEqual([[280, 300, 60], [`BR-${an}-001`, `BR-${an}-002`]]);
    await p.locator('#toast-undo').click();
    await expect.poll(() => stock(p, 'lan', 'pot', 'mir')).toEqual([80, 0, 0]);
    // On a commencé à compter l'une des deux : elle se finit sur sa page, l'autre entre seule.
    await x.aller('#/achat/p2'); await p.locator('#ac-arrivee').click(); await p.locator('#ar-compter').click(); await p.locator('#rec-valider').waitFor();
    await x.aller('#/arrivage/p1'); await p.locator('#arr-arrivee').click(); await p.locator('#ar-ok').waitFor();
    expect(await p.locator('[data-ar]').evaluateAll((l) => l.map((c) => [(c as HTMLInputElement).checked, (c as HTMLInputElement).disabled]))).toEqual([[true, false], [false, true]]);
    await p.locator('#ar-ok').click();
    await expect.poll(() => stock(p, 'lan', 'pot', 'mir')).toEqual([280, 300, 0]);
    // Vingt miroirs manquent, dans le conteneur suivant : la page de l'arrivée et le bandeau disent ce qu'on attend encore.
    await x.aller('#/achat/p2'); await p.locator('#ac-arrivee').click(); await p.locator('[data-rq="0"]').fill('40'); await p.locator('#rec-valider').click();
    await p.locator('#modal-root #a').click();
    await expect.poll(() => texte(p, '#ed-geste')).toContain('En stock. Encore en route : 1 article, 20 pièces.');
    expect((await arrivees(p, 'p2')).map((r) => [r[1], r[3]])).toEqual([['validée', '']]);
    await x.aller('#/arrivage/p1');
    await expect.poll(() => texte(p, '#arr-route')).toMatch(/^En route, attendue depuis le \d\d\/\d\d(\/\d{4})? YT-91 : 1 article, 20 pièces\./);
    // La fenêtre ouverte, un autre poste note les vingt : elles n'entrent pas une seconde fois.
    await p.locator('#arr-arrivee').click(); await p.locator('#ar-ok').waitFor();
    await p.evaluate(() => { const l = (window as unknown as Fenetre).__data.receptions ?? [], r = l.find((z) => z.achat === 'p2') as Obj; l.push({ ...r, id: 'ailleurs', number: 'BR-X-009', lines: (r.lines as Obj[]).map((z) => ({ ...z, qty: 20 })) }); });
    await p.locator('#ar-ok').click();
    await expect.poll(() => x.toast()).toContain('Cette arrivée était déjà notée.');
    expect([await stock(p, 'mir'), (await arrivees(p, 'p2')).length]).toEqual([[60], 2]);
    // Ses étiquettes se demandent depuis la facture, sous son nom : ce que toutes ses arrivées ont fait entrer.
    await x.aller('#/achat/p1'); await p.locator('#ed-frise').waitFor();
    await p.locator('#more-btn').click(); await p.locator('.gestes-menu').getByText('Imprimer les étiquettes', { exact: true }).click();
    await expect.poll(() => texte(p, '#modal-root .modal h2')).toBe('Étiquettes de YT-88');
    expect(x.erreurs).toEqual([]);
  }, 150_000);

  it('au dépôt, sans réseau, « Elle est arrivée » marche : sa fenêtre est venue d\'elle-même sur l\'appareil, et l\'arrivée part au retour du réseau', async () => {
    const x = await chez('salah', '#/achats'), { p } = x;
    await expect.poll(() => p.evaluate(async () => !!(await (await caches.open('skanfact-ecrans-2')).match('/v10/en-route.js', { ignoreSearch: true }))), { timeout: 30_000 }).toBe(true);
    await x.cx.setOffline(true);
    await x.aller('#/achat/p1');
    await p.locator('#ac-arrivee').click();
    await p.locator('#ar-ok').click();
    await expect.poll(() => stock(p, 'lan', 'pot')).toEqual([280, 300]);
    expect((await x.lire()).filter((o) => o.collection === 'receptions')).toEqual([]);
    await x.cx.setOffline(false);
    await expect.poll(async () => (await x.lire()).filter((o) => o.collection === 'receptions').map((o) => [o.contenu.achat, o.contenu.status]), { timeout: 40_000 }).toEqual([['p1', 'validée']]);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone : le bandeau est en haut, le bouton se touche, la fenêtre tient, et rien ne déborde', async () => {
    const x = await chez('aya', '#/achat/p1', { opts: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }), { p } = x;
    await p.locator('#ac-route').waitFor({ timeout: 20_000 });
    const b = await p.evaluate(() => { const r = (s: string) => (document.querySelector(s) as HTMLElement).getBoundingClientRect(); return { route: r('#ac-route').top, piece: r('.ed-entete').top, bouton: r('#ac-arrivee').height, large: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
    expect([b.route < b.piece, b.bouton >= 40, b.large]).toEqual([true, true, 0]);
    await p.locator('#ac-arrivee').tap(); await p.locator('#ar-ok').waitFor();
    const f = await p.locator('#modal-root .modal').evaluate((m) => { const r = m.getBoundingClientRect(); return [r.left >= 0, r.right <= document.documentElement.clientWidth, r.bottom <= innerHeight + 1]; });
    expect(f).toEqual([true, true, true]);
    await p.locator('#ar-ok').tap();
    await expect.poll(() => stock(p, 'lan', 'pot')).toEqual([280, 300]);
    await x.aller('#/achats');
    await expect.poll(async () => net(await p.locator('.la-carte[data-id="p2"] .la-c-n small').innerText())).toBe(`YT-91 · ${jour(jourDe(-45))} · en route, ${jour(jourDe(-3)).slice(0, 5)}`);
    expect(x.erreurs).toEqual([]);
  }, 120_000);
});
