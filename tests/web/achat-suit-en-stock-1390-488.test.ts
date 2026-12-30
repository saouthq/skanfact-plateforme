// Un article acheté se suit en stock (1.390.488 ; docs/achats.md), joué à la souris. Le parcours entier d'un importateur : son catalogue sans prix, importé d'abord, puis la
// facture de son fournisseur. Ses articles étaient là sans être suivis : quarante lignes sur quarante-cinq partaient en charge, et leur coût ne se calculait pas. Fichiers inventés.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import type { AppelImport } from '../../serveur/achats/import-ia.ts';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { classeurDe } from '../classeur.ts';
import { teifDe } from '../teif-recu.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const XLS = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fichier = (name: string, feuilles: Parameters<typeof classeurDe>[0]) => ({ name, mimeType: XLS, buffer: classeurDe(feuilles) });
const rond = (n: number) => Math.round(n * 100) / 100;
// Quatre types d'articles, dix références ; la facture en porte deux de plus, que le catalogue n'a pas.
const TYPES = ['Lanterne', 'Plateau', 'Miroir', 'Vase'];
const ART = Array.from({ length: 10 }, (_, i) => ({ ref: String(201 + i), nom: TYPES[i % 4] ?? '' }));
const CATALOGUE = fichier('mes-articles.xlsx', [['Articles', [['Référence', 'Désignation'], ...ART.map((x) => [x.ref, x.nom])]]]);
const LIGNES = [...ART, { ref: '301', nom: 'Bougeoir' }, { ref: '302', nom: 'Bougeoir' }].map((x, i) => ({ ...x, qty: 24 + i * 6, prix: [3.5, 4.25, 12][i % 3] ?? 1 }));
const facture = (l: typeof LIGNES) => fichier('invoice-4417.xlsx', [['Invoice', [['BRIGHT HOME CO., LTD'], ['COMMERCIAL INVOICE', null, 'BH-4417'], [], ['Item No.', 'Description of goods', 'QTY', 'U/Price(USD)', 'Amount(USD)'],
  ...l.map((x) => [x.ref, x.nom, x.qty, x.prix, rond(x.qty * x.prix)]), ['TOTAL', null, null, null, rond(l.reduce((s, x) => s + x.qty * x.prix, 0))]]]]);
const LUES = LIGNES.slice(7, 12);
const LUE: ReponseIA = { estUneFacture: true, fournisseur: 'Bright Home', matricules: [], numero: 'BH-90', date: jourDe(-3), echeance: null, objet: null, devise: 'USD',
  lignes: LUES.map((x) => ({ designation: x.nom, reference: x.ref, quantite: String(x.qty), prixUnitaire: String(x.prix), remise: null, tauxTva: null, totalHT: String(rond(x.qty * x.prix)) })),
  totalHT: null, totalTVA: null, timbre: null, fodec: null, retenue: null, totalTTC: String(rond(LUES.reduce((s, x) => s + x.qty * x.prix, 0))), netAPayer: null, ou: [], doutes: [] };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// Le catalogue tel que l'import l'a rangé : la référence dans le nom, le type en famille, rien de suivi.
const DEJA: [string, Obj][] = ART.map((x, i) => ['catalog', { id: `c${i}`, code: x.ref, label: `${x.nom} ${x.ref}`, famille: x.nom, unit: '', unitPrice: 0, vatRate: 19, tracked: false }]);
const CHINE: [string, Obj] = ['suppliers', { id: 'bh', name: 'Bright Home', country: 'Chine' }];
const achat = (lines: Obj[], plus: Obj = {}): [string, Obj] => ['purchases', { id: 'ach', kind: 'facture', supplierId: 'bh', number: 'BH-91', date: jourDe(-2), dueDate: jourDe(28), currency: 'USD', exchangeRate: 3, subject: '', payments: [], fees: 0, lines, ...plus }];
const ligne = (i: number, plus: Obj = {}): Obj => { const x = LIGNES[i]; return { label: `${x?.nom} ${x?.ref}`, itemId: `c${i}`, qty: x?.qty, unit: '', unitPrice: x?.prix, vatRate: 0, destination: 'charge', deductible: true, ...plus }; };

describe('1.390.488 : un article acheté se suit en stock', () => {
  const importIA: AppelImport = async () => ({ stop_reason: 'end_turn', modele: 'x', content: [{ type: 'text', text: '{}' }] });
  const ia: AppelIA = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(LUE) }] });
  const a = atelier('achat-suit-en-stock-1390-488', null, { ia, importIA });
  const modale = (p: Page) => p.locator('#modal-root .modal').last();
  const texte = (p: Page, sel: string) => p.locator(sel).innerText({ timeout: 500 }).then(net).catch(() => '');
  const donner = async (p: Page, bouton: string, f: { name: string; mimeType: string; buffer: Buffer }) => { const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator(bouton).click()]); await choix.setFiles([f]); };
  const chez = async (qui: string, objets: [string, Obj][], hash: string, societe: Obj = { activity: 'gros' }) => {
    const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets, societe }), o = await a.ouvrir(jeton, e.ent, hash);
    // Ce que le serveur garde : les articles suivis, et où va chaque ligne d'achat.
    const garde = async () => { const t = await e.lire(), de = (c: string) => t.filter((x) => x.collection === c).map((x) => x.contenu as Obj);
      return { articles: de('catalog').length, suivis: de('catalog').filter((c) => c.tracked).length, lignes: de('purchases').flatMap((f) => (f.lines as Obj[]).map((l) => `${String(l.destination)}${l.itemId ? '' : ' sans article'}`)) }; };
    const annuler = async () => { await o.p.locator('#toast button', { hasText: 'Annuler' }).click(); };
    return { ...o, ...e, jeton, garde, annuler, dit: () => o.toast().then(net) };
  };
  const pareilles = (n: number, dit: string) => Array.from({ length: n }, () => dit);
  const choisirLeFournisseur = async (p: Page) => { await p.locator('[data-combo=supplierId] .combo-btn').click(); await p.locator('[data-combo=supplierId] .combo-list [role=option]').first().click(); };

  it('le catalogue d\'abord, la facture ensuite : une case les suit, tout entre en stock, et chaque article a son coût puis son prix', async () => {
    const v = await chez('hedi', [CHINE], '#/catalogue'), { p } = v;
    await p.locator('#view button', { hasText: 'Importer' }).first().click();
    await donner(p, '#imp-fichier', CATALOGUE);
    await expect.poll(() => p.locator('#imp-ok').isEnabled(), { timeout: 20_000 }).toBe(true);
    await p.locator('#imp-ok').click();
    await expect.poll(v.garde, { timeout: 20_000 }).toEqual({ articles: 10, suivis: 0, lignes: [] });
    await p.evaluate(() => { location.hash = '#/achats'; });
    await p.locator('#import-ia').waitFor({ timeout: 15_000 });
    await donner(p, '#import-ia', facture(LIGNES));
    await p.locator('#fx-achat').click({ timeout: 20_000 });
    await expect.poll(() => texte(p, '#la-suivre-z'), { timeout: 20_000 }).toBe('10 articles de ton catalogue ne sont pas suivis en stock : les suivre à partir de cette facture. Sans ça, leurs lignes restent en charge, sans stock ni coût de revient.');
    expect(await p.locator('#la-suivre').isChecked()).toBe(true);
    await p.locator('#la-passer').click(); await p.locator('#la-taux').fill('3');
    await v.photo('case');
    await p.locator('#la-ok').click();
    await expect.poll(v.dit, { timeout: 15_000 }).toContain('12 lignes ajoutées · 2 articles créés · 10 articles suivis en stock');
    expect(await p.locator('#b-lines [data-k=destination]').evaluateAll((l) => l.map((x) => (x as HTMLSelectElement).value))).toEqual(pareilles(12, 'stock'));
    expect(await p.locator('#b-sans-article').count()).toBe(0);
    await choisirLeFournisseur(p);
    await p.locator('[name=number]').fill('BH-4417');
    await p.locator('#save').click();
    await expect.poll(v.garde, { timeout: 20_000 }).toEqual({ articles: 12, suivis: 12, lignes: pareilles(12, 'stock') });
    // Son coût de revient compte les douze, et le prix de vente entre au catalogue qui n'en avait pas.
    await p.locator('#ac-arrivage').click({ timeout: 15_000 });
    await expect.poll(() => p.locator('.arr-prix tbody tr').count(), { timeout: 15_000 }).toBe(12);
    expect(await p.locator('#arr-attend, #arr-ailleurs').count()).toBe(0);
    await p.locator('[name=marge]').fill('30');
    await p.locator('#arr-appliquer').click();
    await expect.poll(v.dit, { timeout: 15_000 }).toContain('12 prix de vente changés dans ton catalogue');
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('la case décochée, l\'achat le dit et le rattrape ; « Annuler » rend le catalogue tel qu\'il était', async () => {
    const v = await chez('leila', [CHINE, ...DEJA], '#/achats'), { p } = v;
    await donner(p, '#import-ia', facture(LIGNES));
    await p.locator('#fx-achat').click({ timeout: 20_000 });
    await p.locator('#la-suivre').uncheck({ timeout: 20_000 });
    await p.locator('#la-passer').click(); await p.locator('#la-taux').fill('3');
    // Le choix tient quand la fenêtre se redessine.
    expect(await p.locator('#la-suivre').isChecked()).toBe(false);
    await p.locator('#la-ok').click();
    await expect.poll(() => texte(p, '#b-sans-article'), { timeout: 15_000 }).toBe('10 articles de cette facture sont dans ton catalogue sans être suivis en stock : leurs quantités n\'entrent pas en stock, et leur coût de revient ne se calcule pas. Si tu les revends : Les suivre en stock');
    expect(await texte(p, '#ac-avant')).toContain('10 lignes n\'entrent pas en stock Les y mettre');
    await v.photo('invite');
    await p.locator('#b-sans-article [data-creer-tout]').click();
    await expect.poll(v.dit, { timeout: 10_000 }).toContain('10 articles suivis en stock');
    expect(await p.locator('#b-lines [data-k=destination]').evaluateAll((l) => l.map((x) => (x as HTMLSelectElement).value))).toEqual(pareilles(12, 'stock'));
    await expect.poll(v.garde, { timeout: 15_000 }).toMatchObject({ articles: 12, suivis: 12 });
    await v.annuler();
    await expect.poll(v.garde, { timeout: 15_000 }).toMatchObject({ articles: 12, suivis: 2 });
    expect((await p.locator('#b-lines [data-k=destination]').evaluateAll((l) => l.map((x) => (x as HTMLSelectElement).value))).filter((x) => x === 'charge').length).toBe(10);
    // Le total et les trois points sont à la hauteur de la quantité, sur chaque ligne : dès la deuxième, ils restaient cinq pixels plus haut.
    const ecarts = await p.locator('#b-lines tr[data-i]').evaluateAll((l) => l.map((tr) => { const milieu = (x: Element | null) => { const r = document.createRange(); r.selectNodeContents(x as Node); const b = r.getBoundingClientRect(); return b.top + b.height / 2; };
      const q = (tr.querySelector('[data-k=qty]') as Element).getBoundingClientRect(), o = (tr.querySelector('.line-tools .row-menu-btn') as Element).getBoundingClientRect(); return [Math.abs(milieu(tr.querySelector('.total')) - q.top - q.height / 2) < 3, Math.abs(o.top + o.height / 2 - q.top - q.height / 2) < 2]; }));
    expect(ecarts).toEqual(pareilles(12, 'x').map(() => [true, true]));
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('« Annuler » l\'import des lignes : elles partent, les articles nés avec elles aussi, et ceux qu\'on ne suivait pas redeviennent comme avant', async () => {
    const v = await chez('yosra', [CHINE, ...DEJA], '#/achats'), { p } = v;
    await donner(p, '#import-ia', facture(LIGNES));
    await p.locator('#fx-achat').click({ timeout: 20_000 });
    await p.locator('#la-passer').click({ timeout: 20_000 }); await p.locator('#la-taux').fill('3');
    await p.locator('#la-ok').click();
    await expect.poll(v.garde, { timeout: 20_000 }).toMatchObject({ articles: 12, suivis: 12 });
    await v.annuler();
    await expect.poll(v.garde, { timeout: 15_000 }).toMatchObject({ articles: 10, suivis: 0 });
    expect(await p.locator('#b-lines [data-k=label]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value).filter(Boolean))).toEqual([]);
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  it('la même facture en photo : ce que le catalogue avait se suit, ce qui manque se crée, rien ne se crée deux fois', async () => {
    const v = await chez('nadia', [CHINE, ...DEJA], '#/achat/new'), { p } = v;
    const [choix] = await Promise.all([p.waitForEvent('filechooser', { timeout: 20_000 }), p.locator('button', { hasText: 'Lire avec l\'IA' }).first().click()]);
    await choix.setFiles([{ name: 'facture.png', mimeType: 'image/png', buffer: PNG }]);
    await modale(p).locator('.btn-primary').click();
    await expect.poll(() => texte(p, '.ac-lec'), { timeout: 30_000 }).toContain('lue · pas encore dans tes articles');
    const lu = await texte(p, '.ac-lec');
    expect([lu.split('lue · dans ton catalogue, pas encore suivi en stock').length - 1, lu.split('lue · pas encore dans tes articles').length - 1, lu.includes('lue · en charge')]).toEqual([3, 2, false]);
    await p.locator('.ac-lec-geste .btn-primary').click();
    await expect.poll(() => texte(p, '#b-sans-article'), { timeout: 20_000 }).toBe('3 articles de cette facture sont dans ton catalogue sans être suivis en stock, et 2 lignes n\'y sont pas encore : leurs quantités n\'entrent pas en stock, et leur coût de revient ne se calcule pas. Si tu les revends : Tout mettre en stock');
    await v.photo('photo-lue');
    await p.locator('#b-sans-article [data-creer-tout]').click();
    await expect.poll(v.dit, { timeout: 10_000 }).toContain('2 articles créés, 5 suivis en stock');
    expect(await p.locator('#b-lines [data-k=label]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['Vase 208', 'Lanterne 209', 'Plateau 210', 'Bougeoir 301', 'Bougeoir 302']);
    await expect.poll(v.garde, { timeout: 15_000 }).toMatchObject({ articles: 12, suivis: 5 });
    await v.annuler();
    await expect.poll(v.garde, { timeout: 15_000 }).toMatchObject({ articles: 10, suivis: 0 });
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('la facture électronique d\'un fournisseur d\'ici dit la même chose : dans ton catalogue, pas encore suivi ; et ses lignes entrent en stock du même geste', async () => {
    const v = await chez('rania', DEJA, '#/achat/new', { activity: 'commerce' }), { p } = v;
    const { xml } = teifDe({ numero: 'GS-77', date: jourDe(-1), timbre: 1, fournisseur: { mf: '1390022T/A/M/000', nom: 'Grossiste du Sahel' }, acheteur: { mf: '1390023T/A/M/000', nom: 'Commerce Rania' },
      lignes: LIGNES.slice(0, 3).map((x) => ({ code: x.ref, nom: `${x.nom} ${x.ref}`, qte: x.qty, pu: x.prix, taux: 19 })) });
    await p.locator('#ac-zone').waitFor({ timeout: 20_000 });
    await p.evaluate((x) => { const dt = new DataTransfer(); dt.items.add(new File([x], 'facture.xml', { type: 'text/xml' })); document.querySelector('#ac-zone')?.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, xml);
    await expect.poll(() => texte(p, '#ac-lecture').then((x) => x.split('lue · dans ton catalogue, pas encore suivi en stock').length - 1), { timeout: 20_000 }).toBe(3);
    await p.locator('#tf-remplir').click();
    await expect.poll(() => texte(p, '#b-sans-article'), { timeout: 15_000 }).toMatch(/^3 articles de cette facture sont dans ton catalogue sans être suivis en stock/);
    await p.locator('#b-sans-article [data-creer-tout]').click();
    await expect.poll(v.dit, { timeout: 10_000 }).toContain('3 articles suivis en stock');
    await expect.poll(v.garde, { timeout: 15_000 }).toMatchObject({ articles: 10, suivis: 3 });
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  it('un achat déjà enregistré, aucun article suivi : le coût de revient s\'ouvre quand même, le dit, et les fait entrer ; « Annuler » les rend', async () => {
    const v = await chez('sami', [CHINE, ...DEJA, achat([ligne(0), ligne(1), ligne(2)])], '#/achat/ach', { activity: 'services' }), { p } = v;
    await p.locator('#ac-arrivage').click({ timeout: 20_000 });
    await expect.poll(() => texte(p, '#arr-vide'), { timeout: 15_000 }).toBe('Ses 3 articles n\'entrent pas en stock Ils sont dans ton catalogue, mais tu ne les suis pas : aucun prix de revient ne se calcule. '
      + 'Suis-les à partir de cette facture : leurs quantités entrent en rayon, tes ventes les en font sortir. Les suivre en stock');
    await v.photo('aucun-suivi');
    await p.locator('#arr-suivre').click();
    await expect.poll(() => p.locator('.arr-prix tbody tr').count(), { timeout: 15_000 }).toBe(3);
    expect(await v.dit()).toContain('3 articles entrent en stock avec cette facture');
    await expect.poll(v.garde, { timeout: 15_000 }).toEqual({ articles: 10, suivis: 3, lignes: pareilles(3, 'stock') });
    await v.annuler();
    await expect.poll(() => p.locator('#arr-vide').count(), { timeout: 15_000 }).toBe(1);
    await expect.poll(v.garde, { timeout: 15_000 }).toEqual({ articles: 10, suivis: 0, lignes: pareilles(3, 'charge') });
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  it('la moitié des articles suivie : l\'écran compte ceux qui manquent et leur montant, garde ce qui est tapé, et le transport reste à part', async () => {
    const suivi: [string, Obj] = ['catalog', { id: 'm', code: 'M-1', label: 'Miroir M-1', unit: '', unitPrice: 0, vatRate: 19, tracked: true }];
    const fret = { label: 'Ocean freight', qty: 1, unit: '', unitPrice: 320, vatRate: 0, destination: 'charge', deductible: true };
    const v = await chez('karim', [CHINE, ...DEJA, suivi, achat([ligne(0), ligne(1), { ...ligne(2), itemId: 'm', label: 'Miroir M-1', destination: 'stock' }, fret])], '#/arrivage/ach'), { p } = v;
    // 24 × 3,50 et 30 × 4,25 : 211,50 dollars attendent. Les 320 du transport ne sont pas des articles.
    await expect.poll(() => texte(p, '#arr-attend'), { timeout: 20_000 }).toBe('2 articles de cette facture n\'entrent pas en stock. Leurs lignes restent en charge (211,50 $), hors de ce coût. Les suivre en stock');
    expect(await texte(p, '#arr-ailleurs')).toBe('Cette facture porte aussi « Ocean freight » (320,00 $), en charge : ce coût ne le compte pas. Le compter dans le coût');
    expect(await texte(p, '#arr-reste'), 'ces articles se diraient aussi « autre chose », hors du coût').toBe('');
    await p.locator('.arr-frais [data-ht]').first().fill('900');
    await v.photo('moitie-suivie');
    await p.locator('#arr-suivre').click();
    await expect.poll(() => p.locator('.arr-prix tbody tr').count(), { timeout: 15_000 }).toBe(3);
    expect([await p.locator('.arr-frais [data-ht]').first().inputValue(), await p.locator('#arr-attend').count(), await texte(p, '#arr-ailleurs')]).toEqual(['900,000', 0, expect.stringMatching(/^Cette facture porte aussi « Ocean freight » \(320,00 \$\)/)]);
    await expect.poll(v.garde, { timeout: 15_000 }).toMatchObject({ suivis: 3, lignes: ['stock', 'stock', 'stock', 'charge sans article'] });
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  it('des articles suivis après la facture : ses lignes restées en charge se disent, sur la pièce et dans son coût de revient, et entrent d\'un clic', async () => {
    const suivis = DEJA.map(([c, x]): [string, Obj] => [c, { ...x, tracked: true }]);
    const v = await chez('tarek', [CHINE, ...suivis, achat([ligne(0), ligne(1), ligne(2)])], '#/achat/ach'), { p } = v;
    await expect.poll(() => texte(p, '#b-sans-article'), { timeout: 20_000 }).toBe('3 articles de cette facture sont suivis en stock, mais leurs lignes sont en charge : leurs quantités n\'entrent pas en stock, et leur coût de revient ne se calcule pas. Les mettre en stock');
    await p.locator('#b-sans-article [data-creer-tout]').click();
    await expect.poll(v.dit, { timeout: 10_000 }).toContain('3 lignes mises en stock');
    await v.annuler();
    await expect.poll(() => p.locator('#b-sans-article').count(), { timeout: 10_000 }).toBe(1);
    // L'autre porte : son coût de revient.
    const o = await a.ouvrir(v.jeton, v.ent, '#/arrivage/ach');
    await expect.poll(() => texte(o.p, '#arr-vide'), { timeout: 20_000 }).toBe('Ses 3 articles n\'entrent pas en stock Ils sont dans ton catalogue, mais leurs lignes sont en charge : aucun prix de revient ne se calcule. '
      + 'Mets-les en stock à partir de cette facture : leurs quantités entrent en rayon, tes ventes les en font sortir. Les mettre en stock');
    await o.p.locator('#arr-suivre').click();
    await expect.poll(() => o.p.locator('.arr-prix tbody tr').count(), { timeout: 15_000 }).toBe(3);
    await expect.poll(v.garde, { timeout: 15_000 }).toEqual({ articles: 10, suivis: 10, lignes: pareilles(3, 'stock') });
    // « Annuler » rend les lignes, et ne retire pas du stock des articles qu'on suivait déjà.
    await o.p.locator('#toast button', { hasText: 'Annuler' }).click();
    await expect.poll(v.garde, { timeout: 15_000 }).toEqual({ articles: 10, suivis: 10, lignes: pareilles(3, 'charge') });
    expect([v.erreurs, o.erreurs]).toEqual([[], []]);
  }, 120_000);

  it('un mois clôturé ne bouge plus : la page dit pourquoi, sans bouton', async () => {
    const { jeton } = await a.personne('rim'), e = await a.entreprise(jeton, { objets: [CHINE, ...DEJA, achat([ligne(0), ligne(1)])], societe: { activity: 'gros' } });
    await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: jourDe(-1) }] });
    const { p, erreurs } = await a.ouvrir(jeton, e.ent, '#/arrivage/ach');
    await expect.poll(() => texte(p, '#arr-vide'), { timeout: 20_000 }).toContain('Le mois de cette facture est clôturé : elle ne les fait plus entrer en stock.');
    expect(await p.locator('#arr-suivre').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('chez un fournisseur d\'ici : un commerce reçoit l\'invite sous ses lignes, une société de services n\'en entend pas parler', async () => {
    const ici: [string, Obj] = ['suppliers', { id: 'bh', name: 'Grossiste du Sahel', matricule: '0000000A/A/M/000' }], objets = [ici, ...DEJA, achat([ligne(0), ligne(1), ligne(2)], { currency: 'DT', exchangeRate: 1 })];
    const v = await chez('olfa', objets, '#/achat/ach', { activity: 'commerce' });
    await expect.poll(() => texte(v.p, '#b-sans-article'), { timeout: 20_000 }).toMatch(/^3 articles de cette facture sont dans ton catalogue sans être suivis en stock : /);
    // Le coût de revient attend dans le menu des gestes, même quand aucune ligne n'est encore en stock.
    await v.p.locator('#more-btn').click();
    await expect.poll(() => texte(v.p, '.gestes-menu'), { timeout: 10_000 }).toContain('Coût de revient de l\'arrivage');
    const w = await chez('ines', objets, '#/achat/ach', { activity: 'services' });
    await expect.poll(() => w.p.locator('#b-lines tr[data-i]').count(), { timeout: 20_000 }).toBe(3);
    expect([await w.p.locator('#b-sans-article').count(), await w.p.locator('#ac-arrivage').count(), v.erreurs, w.erreurs]).toEqual([0, 0, [], []]);
  }, 120_000);

  it('une seule ligne : l\'invite parle quand la marchandise vient de l\'étranger, ou qu\'on a mis la ligne « en stock » soi-même', async () => {
    const DIT = '« Lanterne 201 » est dans ton catalogue sans être suivi en stock : sa quantité n\'entre pas en stock, et son coût de revient ne se calcule pas. Si tu le revends : Le suivre en stock';
    const v = await chez('walid', [CHINE, ...DEJA, achat([ligne(0)])], '#/achat/ach', { activity: 'services' });
    await expect.poll(() => texte(v.p, '#b-sans-article'), { timeout: 20_000 }).toBe(DIT);
    // Depuis la pièce relue, le geste se garde comme n'importe quelle retouche : un clic l'enregistre.
    await v.p.locator('#b-sans-article [data-creer-tout]').click();
    await expect.poll(v.dit, { timeout: 10_000 }).toContain('1 article suivi en stock');
    await v.photo('relue-suivie');
    await v.p.locator('#save').click();
    await expect.poll(v.garde, { timeout: 15_000 }).toEqual({ articles: 10, suivis: 1, lignes: ['stock'] });
    const w = await chez('meriem', [['suppliers', { id: 'bh', name: 'Grossiste du Sahel', matricule: '0000000A/A/M/000' }], ...DEJA, achat([ligne(0)], { currency: 'DT', exchangeRate: 1 })], '#/achat/ach/modifier', { activity: 'commerce' });
    await expect.poll(() => w.p.locator('#b-lines tr[data-i]').count(), { timeout: 20_000 }).toBe(1);
    expect(await w.p.locator('#b-sans-article').count()).toBe(0);
    await w.p.locator('#b-lines [data-k=destination]').selectOption('stock');
    await expect.poll(() => texte(w.p, '#b-sans-article'), { timeout: 10_000 }).toBe(DIT);
    await w.p.locator('#b-sans-article [data-creer-tout]').click();
    await expect.poll(w.dit, { timeout: 10_000 }).toContain('1 article suivi en stock');
    await expect.poll(w.garde, { timeout: 15_000 }).toMatchObject({ articles: 10, suivis: 1 });
    expect([v.erreurs, w.erreurs]).toEqual([[], []]);
  }, 120_000);

  it('l\'import du catalogue peut suivre ses articles, et le Stock encore vide tout un catalogue ; ils se comptent ensuite', async () => {
    const v = await chez('dorra', [], '#/catalogue', { activity: 'commerce' }), { p } = v;
    await p.locator('#view button', { hasText: 'Importer' }).first().click();
    // Un fichier qui dit le stock de chacun n'a pas besoin de la case.
    await donner(p, '#imp-fichier', fichier('mon-stock.xlsx', [['Articles', [['Référence', 'Désignation', 'Stock'], ...ART.map((x, i) => [x.ref, x.nom, 5 + i])]]]));
    await expect.poll(() => p.locator('#imp-ok').isEnabled(), { timeout: 20_000 }).toBe(true);
    expect(await p.locator('#imp-suivre').count()).toBe(0);
    await donner(p, '#imp-fichier', CATALOGUE);
    // Rien d'office : la case se propose décochée, et tient quand la fenêtre se redessine.
    await expect.poll(() => p.locator('#imp-suivre').count(), { timeout: 20_000 }).toBe(1);
    expect(await p.locator('#imp-suivre').isChecked()).toBe(false);
    await p.locator('#imp-suivre').check(); await p.locator('#imp-entete').uncheck(); await p.locator('#imp-entete').check();
    expect(await p.locator('#imp-suivre').isChecked()).toBe(true);
    await p.locator('#imp-ok').click();
    await expect.poll(v.garde, { timeout: 20_000 }).toEqual({ articles: 10, suivis: 10, lignes: [] });
    // Un catalogue déjà là, que rien ne suit : un seul geste, et l'inventaire l'attend.
    const w = await chez('salma', DEJA, '#/stock', { activity: 'commerce' });
    await w.p.locator('#st-pick').click({ timeout: 20_000 });
    expect(await texte(w.p, '#astocker-tous')).toBe('Tout ton catalogue se range et se revend ? Suivre les 10 articles d\'un coup, puis compte ce que tu as dans « Inventaire ».');
    await w.p.locator('#astocker-tout').click();
    await expect.poll(() => texte(w.p, '#st-body'), { timeout: 15_000 }).toContain('0 article compté sur 10');
    expect(await w.dit()).toContain('10 articles suivis en stock, à zéro');
    await expect.poll(w.garde, { timeout: 15_000 }).toMatchObject({ articles: 10, suivis: 10 });
    await w.annuler();
    await expect.poll(w.garde, { timeout: 15_000 }).toMatchObject({ articles: 10, suivis: 0 });
    expect([v.erreurs, w.erreurs]).toEqual([[], []]);
  }, 180_000);
});
