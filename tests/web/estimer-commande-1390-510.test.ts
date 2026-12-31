// Ce qu'une commande à l'usine te reviendra, avant de la passer (1.390.510, manque n° 7 des vidéos ; docs/commandes-fournisseurs.md, C13), joué à la souris et au pouce ; et la liste de
// l'usine, en Excel, qui devient les lignes de la commande. Le calcul se prouve à part (tests/moteur/estimer-commande-1390-510.test.ts). Chiffres et noms inventés.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('estimer-1390-510');
const voulu = (itemId: string, label: string, qty: number, prix: number): Obj => ({ itemId, label, description: '', qty, unit: 'pièce', unitPrice: prix, vatRate: 0 });
const FICHES: [string, Obj][] = [['suppliers', { id: 'yiwu', name: 'Yiwu Trade', country: 'Chine', currency: 'USD' }], ['suppliers', { id: 'lyon', name: 'Maison du Rhône', country: 'France', currency: 'EUR' }], ['suppliers', { id: 'mar', name: 'Maritime du Lac' }],
  ...([['lan', 'LN-1', 'Lanterne', 60], ['pot', 'PT-4', 'Pot en terre', 9], ['mir', 'MR-7', 'Miroir', 0]] as const).map(([id, code, label, unitPrice]): [string, Obj] => ['catalog', { id, code, label, unit: 'pièce', unitPrice, vatRate: 19, unitCost: 0, tracked: true }])];
const article = (itemId: string, label: string, qty: number, prix: number): Obj => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true });
const frais = (label: string, prix: number, plus: Obj = {}): Obj => ({ label, qty: 1, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const piece = (id: string, number: string, lines: Obj[], plus: Obj = {}): [string, Obj] => ['purchases', { id, kind: 'facture', number, date: jourDe(-60), dueDate: jourDe(-30), supplierId: 'yiwu', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, category: 'Achats de marchandises', payments: [], attachments: [], lines, ...plus }];
// Il y a deux mois : 1 500 $ à 3, et 900 DT de frais, un cinquième du prix de l'usine.
const VENU = [piece('p1', 'YT-88', [article('lan', 'Lanterne', 100, 10), article('pot', 'Pot en terre', 200, 2.5)], { currency: 'USD', exchangeRate: 3 }),
  piece('t1', 'TR-1', [frais('Transport', 590, { frais: 'transport' })], { approchePour: 'p1', supplierId: 'mar', category: 'Douane et transit' }), piece('d1', 'IM4-7', [frais('Droits de douane', 310, { frais: 'droits', douane: 'droits' })], { approchePour: 'p1', supplierId: 'mar', category: 'Douane et transit' })];
// 1 000 $ à 3,5 : 3 500 DT.
const LIGNES = [voulu('lan', 'Lanterne', 40, 12), voulu('mir', 'Miroir', 16, 20), voulu('pot', 'Pot en terre', 80, 2.5)];
const commande = (plus: Obj = {}, lines: Obj[] = LIGNES): [string, Obj] => ['supplierOrders', { id: 'c1', type: 'commandeFournisseur', number: 'BCF-4', status: 'brouillon', date: jourDe(-2), dueDate: jourDe(50), supplierId: 'yiwu', reference: '', currency: 'USD', exchangeRate: 3.5, discountRate: 0, notes: '', createdAt: 1000, lines, ...plus }];
const LARGE = { viewport: { width: 1440, height: 1200 } }, TEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const chez = async (qui: string, objets: [string, Obj][], hash = '#/commandef/c1', opts: Obj = {}) => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets: [...FICHES, ...objets], societe: { activity: 'gros' } });
  return { ...e, jeton, ...await a.ouvrir(jeton, e.ent, hash, { ...LARGE, ...opts }) };
};
const panneau = (p: Page) => p.locator('#cf-estimer');
const ouvrir = async (p: Page) => { await p.locator('#cf-estimer-b').click({ timeout: 20_000 }); await panneau(p).locator('[name=frais]').waitFor(); };
const cases = (p: Page) => panneau(p).locator('input').evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value)).then((l) => l.map(net));
const rangs = (p: Page) => panneau(p).locator('tbody tr').evaluateAll((l) => l.map((tr) => [...(tr as HTMLTableRowElement).cells].map((c) => c.innerText))).then((l) => l.map((r) => r.map(net)));
const texte = (p: Page, s: string) => p.locator(s).last().innerText({ timeout: 500 }).then(net).catch(() => '');
const taper = async (p: Page, nom: string, v: string) => { await panneau(p).locator(`[name=${nom}]`).fill(v); await p.keyboard.press('Tab'); };
const nombre = (v: unknown) => (v && typeof v === 'object' ? Number((v as Obj)['~n']) : v);
const JOUR = jourDe(-60).split('-').reverse().join('/');

describe('estimer avant de commander (1.390.510)', () => {
  it('à l\'ordinateur : le chiffre part du dernier arrivage, les frais se corrigent, et la commande s\'en souvient', async () => {
    const x = await chez('hedi', [...VENU, commande()]), { p } = x;
    await p.locator('#cf-estimer-b').waitFor({ timeout: 20_000 });
    expect(await texte(p, '#cf-estimer')).toBe('Ce que ça te reviendra Avant de commander : le transport, la douane et le transitaire comptés, ce que chaque article te reviendra chez toi, et à quel prix le vendre. Estimer…');
    await ouvrir(p);
    // 1 $ à 3,500, et un cinquième de frais comme sur YT-88 : 4,200. Le curseur attend sur les frais.
    expect(await cases(p)).toEqual(['700,000', '4,2', '']);
    expect(await panneau(p).locator('[name=frais]').evaluate((i) => i === document.activeElement)).toBe(true);
    expect(await rangs(p)).toEqual([['Lanterne LN-1 · 40 pièces', '12,00 $', '50,400', '71,400 marge 19 %', '—'], ['Miroir MR-7 · 16 pièces', '20,00 $', '84,000', '—', '—'], ['Pot en terre PT-4 · 80 pièces', '2,50 $', '10,500', '10,710 à perte', '—']]);
    expect([await texte(p, '[data-dou]'), await texte(p, '[data-total-est]')]).toEqual([`Proposé d'après la facture YT-88 du ${JOUR} : les frais y ont ajouté 20 % au prix de l'usine.`, 'En tout : 1 000,00 $, soit 4 200,000 DT une fois chez toi.']);
    // Regarder n'est pas modifier.
    expect(await p.locator('#dirty-dot').isVisible()).toBe(false);
    await taper(p, 'marge', '35');
    await panneau(p).locator('[data-arrondi="0.5"]').click();
    await expect.poll(async () => (await rangs(p)).map((r) => r.slice(3))).toEqual([['71,400 marge 19 %', '81,000'], ['—', '135,000'], ['10,710 à perte', '17,000']]);
    expect([await p.locator('#dirty-dot').isVisible(), await panneau(p).locator('[aria-pressed=true]').innerText().then(net)]).toEqual([true, '0,500']);
    // Le transitaire annonce plus cher : 1 200 DT en tout. Le coefficient suit, et l'écart avec la dernière fois se lit.
    await taper(p, 'frais', '1200');
    await expect.poll(() => cases(p)).toEqual(['1 200,000', '4,7', '35']);
    expect([(await rangs(p)).map((r) => r[2]), await texte(p, '[data-dou]'), await texte(p, '[data-total-est]')]).toEqual([['56,400', '94,000', '11,750'],
      `Les frais ajoutent 34,3 % au prix de l'usine. Sur la facture YT-88 du ${JOUR}, c'était 20 %. Reprendre ce chiffre`, 'En tout : 1 000,00 $, soit 4 700,000 DT une fois chez toi.']);
    await x.photo('ordinateur');
    await panneau(p).locator('[data-reprendre]').click();
    await expect.poll(() => cases(p)).toEqual(['700,000', '4,2', '35']);
    // Un coefficient au-dessous du cours oublie les frais : la page le dit.
    await taper(p, 'coef', '3,2');
    await expect.poll(() => texte(p, '[data-dou]')).toContain('C\'est moins que ton cours, 3,5 : il manque les frais.');
    expect(await cases(p)).toEqual(['', '3,2', '35']);
    await taper(p, 'coef', '4,5');
    await expect.poll(() => cases(p)).toEqual(['1 000,000', '4,5', '35']);
    await p.locator('#save').click();
    await expect.poll(async () => { const c = (await x.objet('supplierOrders', 'c1'))?.contenu as Obj, est = (c.estimation ?? {}) as Obj; return Object.fromEntries(Object.entries(est).map(([k, v]) => [k, nombre(v)])); }, { timeout: 20_000 }).toEqual({ coef: 4.5, marge: 35, arrondi: 0.5, retenu: 4.5 });
    // Rouverte ailleurs, elle montre d'elle-même ce qu'on avait prévu.
    const n = await a.ouvrir(x.jeton, x.ent, '#/commandef/c1', LARGE);
    await expect.poll(() => cases(n.p), { timeout: 20_000 }).toEqual(['1 000,000', '4,5', '35']);
    expect([await n.p.locator('#dirty-dot').isVisible(), await n.p.locator('#cf-estimer-b').count()]).toEqual([false, 0]);
    expect([x.erreurs, n.erreurs]).toEqual([[], []]);
  }, 90_000);

  it('au premier arrivage, sans cours : la page mène à sa case, puis des frais tapés suffisent', async () => {
    const { p } = await chez('sana', [commande({ exchangeRate: '' })]);
    await ouvrir(p);
    expect([await texte(p, '[data-dou]'), (await rangs(p)).map((r) => r[2]), await texte(p, '[data-total-est]')]).toEqual(['Le cours de la commande manque : le coût en part. Le saisir', ['—', '—', '—'], '']);
    await panneau(p).locator('[data-cours]').click();
    await expect.poll(() => p.locator('#cf-head [name=exchangeRate]').evaluate((i) => i === document.activeElement)).toBe(true);
    await p.keyboard.type('3,5'); await p.keyboard.press('Tab');
    await expect.poll(() => texte(p, '[data-dou]')).toBe('Écris ce que tu penses payer en transport, douane et transitaire, hors TVA : ce que chaque article te reviendra se calcule. Après ton premier arrivage en dollars américains, SkanFact te proposera le chiffre.');
    await taper(p, 'frais', '700');
    await expect.poll(async () => [await cases(p), (await rangs(p)).map((r) => r[2]), await texte(p, '[data-dou]')]).toEqual([['700,000', '4,2', ''], ['50,400', '84,000', '10,500'], 'Les frais ajoutent 20 % au prix de l\'usine.']);
  }, 60_000);

  it('elle ne se montre que là où elle sert : une monnaie étrangère, un prix, pas encore de facture', async () => {
    const { p } = await chez('omar', [commande({ id: 'dt', number: 'BCF-5', supplierId: 'mar', currency: 'DT', exchangeRate: 1 }), commande({ id: 'sans', number: 'BCF-6' }, [voulu('lan', 'Lanterne', 40, 0)]), commande({ id: 'fac', number: 'BCF-7', status: 'envoyée' }),
      piece('f1', 'CI-7', [{ ...article('lan', 'Lanterne', 40, 12), origine: { commande: 'fac', ligne: 0 } }], { currency: 'USD', exchangeRate: 3.5, enRoute: true, attendueLe: jourDe(20) })], '#/commandef/sans');
    await p.locator('#cf-lines input[data-k=unitPrice]').waitFor({ timeout: 20_000 });
    expect(await panneau(p).isVisible()).toBe(false);
    // La réponse de l'usine arrive : le premier prix la fait paraître.
    await p.locator('#cf-lines input[data-k=unitPrice]').fill('12');
    await expect.poll(() => p.locator('#cf-estimer-b').isVisible()).toBe(true);
    await p.locator('#cf-lines input[data-k=unitPrice]').fill('0');
    await expect.poll(() => panneau(p).isVisible()).toBe(false);
    const v = await p.context().newPage(); await v.goto(p.url()); await v.locator('#cf-lines').waitFor({ timeout: 20_000 });
    for (const id of ['dt', 'fac']) { await v.goto(p.url().replace(/#.*/, `#/commandef/${id}`)); await v.locator('.ed-h1 h1', { hasText: id === 'dt' ? 'BCF-5' : 'BCF-7' }).waitFor({ timeout: 10_000 }); expect([id, await panneau(v).isVisible()]).toEqual([id, false]); }
    // Elle se cherche avec les mots d'un importateur.
    await v.keyboard.press('Control+k'); await v.locator('#pal-q').fill('usine');
    await expect.poll(() => v.locator('#pal-res .res').allInnerTexts().then((l) => l.map(net).filter((x) => /^Commandes fournisseurs/.test(x)).length)).toBe(1);
    await v.close();
  }, 60_000);

  it('changer de monnaie oublie le coefficient, qui était celui d\'une autre, et garde les frais prévus en dinars', async () => {
    // Une ligne sans article : son prix ne se cherche pas ailleurs quand la monnaie change.
    const { p } = await chez('lina', [...VENU, commande({ estimation: { coef: 4.5, marge: 35, retenu: 4.5 } }, [{ label: 'Sac brodé', description: '', qty: 100, unit: 'pièce', unitPrice: 10, vatRate: 0 }])]);
    await expect.poll(() => cases(p), { timeout: 20_000 }).toEqual(['1 000,000', '4,5', '35']);
    await p.locator('#cf-head [name=currency]').selectOption('EUR');
    await expect.poll(() => cases(p)).toEqual(['', '', '35']);
    await taper(p, 'frais', '700');
    await p.locator('#cf-head [name=exchangeRate]').fill('3,5'); await p.keyboard.press('Tab');
    await expect.poll(() => cases(p)).toEqual(['700,000', '4,2', '35']);
    expect(await panneau(p).locator('.arr-est').innerText().then(net)).toContain('1 € te reviendra à');
    await p.locator('#cf-head [name=currency]').selectOption('USD');
    await p.locator('#cf-head [name=exchangeRate]').fill('4'); await p.keyboard.press('Tab');
    await expect.poll(() => cases(p)).toEqual(['700,000', '4,7', '35']);
  }, 60_000);

  it('au téléphone : une case par ligne sous le pouce, un article par bloc, rien ne dépasse', async () => {
    const x = await chez('rim', [...VENU, commande()], '#/commandef/c1', TEL), { p } = x;
    await p.locator('#cf-estimer-b').tap({ timeout: 20_000 }); await panneau(p).locator('[name=frais]').waitFor();
    await panneau(p).locator('[name=frais]').fill('1200'); await panneau(p).locator('[name=marge]').fill('35');
    await p.evaluate(() => { (document.activeElement as HTMLElement).blur(); });
    await expect.poll(async () => (await rangs(p)).map((r) => r[2])).toEqual(['56,400', '94,000', '11,750']);
    const m = await panneau(p).evaluate((z) => {
      const b = (e: Element) => e.getBoundingClientRect(), champs = [...z.querySelectorAll('.arr-est .arr-pc input')].map(b), zone = b(z), premiere = [...(z.querySelector('tbody tr') as HTMLTableRowElement).cells];
      return { hauts: champs.map((r) => Math.round(r.height)), droite: new Set(champs.map((r) => Math.round(r.right))).size, rangees: new Set(champs.map((r) => Math.round(r.top))).size, dehors: [...z.querySelectorAll('*')].filter((e) => b(e).right > zone.right + 1).length,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth, noms: premiere.slice(1).map((c) => getComputedStyle(c, '::before').content), rangs: new Set(premiere.slice(1).map((c) => Math.round(b(c).top))).size };
    });
    expect(m).toEqual({ hauts: [44, 44, 44], droite: 1, rangees: 3, dehors: 0, page: 0, noms: ['"Prix d\'usine"', '"Te reviendra à"', '"Tu le vends TTC"', '"À vendre TTC"'], rangs: 2 });
    await panneau(p).scrollIntoViewIfNeeded(); await x.photo('telephone');
  }, 60_000);

  it('sans réseau, avant sa première ouverture, elle le dit et reste à un clic', async () => {
    const { p, toast } = await chez('nour', [...VENU, commande()], '#/commandef/c1', { serviceWorkers: 'block' });
    await p.locator('#cf-estimer-b').waitFor({ timeout: 20_000 });
    await p.route(/arrivage\.js/, (r) => r.abort());
    await p.locator('#cf-estimer-b').click();
    await expect.poll(() => toast().then(net), { timeout: 10_000 }).toContain('cette estimation n\'est pas encore sur ce poste : réessaie dès qu\'il revient');
    expect(await p.locator('#cf-estimer-b').isVisible()).toBe(true);
    await p.unroute(/arrivage\.js/);
    await ouvrir(p);
    expect(await cases(p)).toEqual(['700,000', '4,2', '']);
  }, 60_000);

  it('à l\'arrivée, la page du coût de revient redit ce qu\'on avait prévu', async () => {
    const facture = (id: string, cmd: string, plus: Obj = {}) => piece(id, id.toUpperCase(), [{ ...article('lan', 'Lanterne', 40, 12), origine: { commande: cmd, ligne: 0 } }], { currency: 'USD', exchangeRate: 3.5, date: jourDe(-5), ...plus });
    const { p, aller } = await chez('kais', [commande({ status: 'envoyée', estimation: { frais: 1200, retenu: 4.7 } }), commande({ id: 'c2', number: 'BCF-9', status: 'envoyée' }), facture('ci-1', 'c1'), facture('ci-2', 'c2')], '#/arrivage/ci-1');
    await expect.poll(() => texte(p, '#arr-prevu'), { timeout: 20_000 }).toBe('Prévu sur BCF-4 : 1 $ à 4,700 DT.');
    expect(await p.locator('#arr-prevu a').getAttribute('href')).toBe('#/commandef/c1');
    // La commande dont on n'avait rien estimé ne dit rien.
    await aller('#/arrivage/ci-2'); await expect.poll(() => texte(p, '.arr-tete h1, .arr-tete .small')).toContain('CI-2');
    expect(await p.locator('#arr-prevu').count()).toBe(0);
  }, 60_000);

  it('la même demande chez une autre usine part sans cette estimation : ses frais ne sont pas les mêmes', async () => {
    const { p } = await chez('ines', [...VENU, commande({ id: 'dp', number: 'DP-1', status: 'demande', estimation: { coef: 4.5, retenu: 4.5 } })], '#/commandef/dp');
    await expect.poll(() => cases(p), { timeout: 20_000 }).toEqual(['1 000,000', '4,5', '']);
    await p.locator('#cf-aussi').click(); await p.locator('[data-combo=aussi] .combo-btn').click(); await p.locator('[data-combo=aussi] [role=option]', { hasText: 'Maison du Rhône' }).click(); await p.locator('#aussi-ok').click();
    await expect.poll(() => texte(p, '#cf-sous'), { timeout: 10_000 }).toContain('Maison du Rhône');
    const copie = await p.evaluate(() => (window as unknown as { __data: { supplierOrders: Obj[] } }).__data.supplierOrders.find((c) => c.supplierId === 'lyon'));
    expect([copie?.estimation ?? null, (copie?.lines as Obj[]).length]).toEqual([null, 3]);
  }, 60_000);
});

const LISTE = ['Order No\tItem No\tDescription\tQty\tUnit price (USD)\tAmount', 'PI-2077\tLN-1\tLanterne\t40\t12.00\t480.00', 'PI-2077\tMR-7\tMiroir\t16\t20.00\t320.00', 'PI-2077\tTP-2\tTapis\t10\t18.00\t180.00', '\t\tOcean freight\t1\t60.00\t60.00'].join('\n');
const fenetre = async (p: Page, liste: string) => { await p.locator('#cf-importer').click({ timeout: 20_000 }); await p.locator('#la-texte').fill(liste); await p.locator('#la-bilan').waitFor(); };
const lignes = (p: Page) => p.locator('#cf-lines tr').evaluateAll((l) => l.map((tr) => ['label', 'qty', 'unitPrice'].map((k) => (tr.querySelector(`[data-k=${k}]`) as HTMLInputElement).value))).then((l) => l.map((r) => r.map(net)));
const catalogue = (p: Page) => p.evaluate(() => (window as unknown as { __data: { catalog: Obj[] } }).__data.catalog.map((c) => [c.code, c.label, c.tracked === true]));

describe('la liste de l\'usine devient la commande (1.390.510)', () => {
  it('elle entre sur la commande, son numéro en référence, son article neuf au catalogue ; « Annuler » rend tout comme avant', async () => {
    const x = await chez('walid', [], '#/commandef/new/yiwu'), { p } = x;
    // Le numéro d'un conteneur n'est pas celui d'une commande qui n'est pas encore partie.
    await fenetre(p, LISTE.replace('Order No', 'Container No'));
    expect(await p.locator('#la-reference').count()).toBe(0);
    await p.locator('#la-texte').fill(LISTE); await p.locator('#la-reference').waitFor();
    expect([(await texte(p, '#la-import h2')).replace(/ i$/, ''), await texte(p, '#la-bilan'), await texte(p, '#la-notes'), await texte(p, '#la-ok')]).toEqual(['Importer les lignes de la commande', '4 lignes · 66 pièces · 1 040,00 USD hors taxes',
      '« PI-2077 » devient la référence de la commande. « Ocean freight » : un frais, pas un article. Il entre tel quel sur la commande.', 'Ajouter 4 lignes']);
    expect((await p.locator('#la-apercu tbody .badge').allInnerTexts()).map(net)).toEqual(['article connu', 'article connu', 'article à créer', 'un frais']);
    // Rien de ce qui parle d'une facture : elle n'existe pas encore.
    expect((await texte(p, '#la-import')).match(/factures?/gi)).toBeNull();
    expect(await p.locator('#la-fret').count()).toBe(0);
    await p.locator('#la-taux').fill('3,5'); await p.locator('#la-ok').click();
    await expect.poll(() => lignes(p)).toEqual([['Lanterne', '40', '12,00'], ['Miroir', '16', '20,00'], ['Tapis', '10', '18,00'], ['Ocean freight', '1', '60,00']]);
    expect([await p.locator('#cf-head [name=reference]').inputValue(), await p.locator('#cf-head [name=exchangeRate]').inputValue(), (await catalogue(p)).at(-1), await x.toast().then(net)]).toEqual(['PI-2077', '3,5', ['TP-2', 'Tapis', true], '4 lignes ajoutées · 1 article créé Annuler']);
    // Le fret de la liste compte dans le coût des trois articles : 980 $ et 60 $, à 3,5, plus 380 DT de frais prévus : 4 020 DT.
    await ouvrir(p); await taper(p, 'frais', '380');
    await expect.poll(async () => [(await rangs(p)).map((r) => r[0]), await texte(p, '[data-dou]'), await texte(p, '[data-total-est]')]).toEqual([['Lanterne LN-1 · 40 pièces', 'Miroir MR-7 · 16 pièces', 'Tapis TP-2 · 10 pièces'],
      'Les frais ajoutent 17,2 % au prix de l\'usine. Les frais écrits sur la commande (60,00 $) sont déjà comptés : n\'ajoute que le reste.', 'En tout : 1 040,00 $, soit 4 020,000 DT une fois chez toi.']);
    await p.locator('#toast button').click();
    await expect.poll(async () => [await lignes(p), await p.locator('#cf-head [name=reference]').inputValue(), await p.locator('#cf-head [name=exchangeRate]').inputValue(), (await catalogue(p)).length]).toEqual([[['', '1', '0,00']], '', '', 3]);
    expect(x.erreurs).toEqual([]);
  }, 90_000);

  it('la liste corrigée prend la place de la première : la même marchandise ne se commande pas deux fois', async () => {
    const x = await chez('amel', [commande({ reference: 'Salon de mars' })]), { p } = x, corrigee = LISTE.replace('12.00\t480.00', '12.50\t500.00');
    await fenetre(p, corrigee);
    // Deux de ses trois articles sont déjà sur la commande, qui garde sa référence.
    expect([await p.locator('#la-deja').inputValue(), await texte(p, '#la-memes'), await p.locator('#la-reference').count()]).toEqual(['oui', 'Ces articles sont déjà sur la commande : ses lignes laissent leur place à celles du fichier.', 0]);
    await p.locator('#la-deja').selectOption('');
    await expect.poll(() => texte(p, '#la-memes')).toBe('Ces articles sont déjà sur la commande : garder ses lignes les commanderait deux fois.');
    await p.locator('#la-deja').selectOption('oui'); await p.locator('#la-ok').click();
    await expect.poll(() => lignes(p)).toEqual([['Lanterne', '40', '12,50'], ['Miroir', '16', '20,00'], ['Tapis', '10', '18,00'], ['Ocean freight', '1', '60,00']]);
    expect(await p.locator('#cf-head [name=reference]').inputValue()).toBe('Salon de mars');
    // Une autre liste, sans rien de commun, s'ajoute à la suite.
    await fenetre(p, ['Item No\tDescription\tQty\tUnit price (USD)\tAmount', 'VS-1\tVase\t5\t30.00\t150.00', 'VS-2\tCorbeille\t6\t8.00\t48.00', 'VS-3\tPlateau\t4\t9.00\t36.00'].join('\n'));
    expect([await p.locator('#la-deja').inputValue(), await p.locator('#la-memes').count()]).toEqual(['', 0]);
    await p.locator('#la-ok').click();
    await expect.poll(async () => (await lignes(p)).map((r) => r[0])).toEqual(['Lanterne', 'Miroir', 'Tapis', 'Ocean freight', 'Vase', 'Corbeille', 'Plateau']);
  }, 90_000);

  it('une commande qui a déjà sa facture ne prend plus de lignes', async () => {
    const { p } = await chez('mehdi', [commande({ status: 'envoyée' }), piece('f1', 'CI-7', [{ ...article('lan', 'Lanterne', 40, 12), origine: { commande: 'c1', ligne: 0 } }], { currency: 'USD', exchangeRate: 3.5, enRoute: true, attendueLe: jourDe(20) })]);
    await p.locator('#cf-figee').waitFor({ timeout: 20_000 });
    expect(await p.locator('#cf-importer').count()).toBe(0);
  }, 60_000);
});
