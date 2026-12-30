// SkanFact comprend quel fichier on lui donne (1.390.486 ; docs/achats.md, docs/catalogue.md), joué à la souris. Un importateur donne la facture de son fournisseur, cent
// lignes d'articles qui ne portent que leur type : « Importer avec l'IA » en faisait UN achat d'une ligne, et son catalogue deux cents articles du même nom. Fichiers inventés.

import type { Page } from 'playwright-core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppelImport, PlanIA } from '../../serveur/achats/import-ia.ts';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { classeurDe } from '../classeur.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const XLS = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fichier = (name: string, feuilles: Parameters<typeof classeurDe>[0]) => ({ name, mimeType: XLS, buffer: classeurDe(feuilles) });
// Une facture d'usine : douze lanternes et deux plateaux ; le nom dit le type, la référence dit lequel.
const LIGNES = Array.from({ length: 14 }, (_, i) => ({ ref: i < 12 ? `L-${204 + i}` : `P-${i}`, nom: i < 12 ? 'Lantern' : 'Copper tray', qty: 24 + i * 6, prix: [3.5, 4.25, 12][i % 3] ?? 0 }));
const TOTAL = Math.round(LIGNES.reduce((s, l) => s + l.qty * l.prix, 0) * 100) / 100;
const FACTURE = fichier('SR-88.xlsx', [['Invoice', [['NINGBO SUNRISE LIGHTING'], ['COMMERCIAL INVOICE', null, 'SR-88'], [], ['Item No.', 'Description of goods', 'QTY', 'U/Price(USD)', 'Amount(USD)'],
  ...LIGNES.map((l) => [l.ref, l.nom, l.qty, l.prix, l.qty * l.prix]), ['TOTAL', null, null, null, TOTAL]]]]);
// Un tarif aux titres d'usine, que rien ne reconnaît : l'IA dit ce qu'est chaque colonne.
const TARIF = fichier('tarif-usine.xlsx', [['Tarif', [['Tarif 2027'], ['Genre', 'Mod. usine', 'Teinte', 'P.V.', 'FOB $'], ['LUMINAIRES'], ['Lanterne', 'L-1', 'Noir', 45.5, 9], ['Lanterne', 'L-2', 'Noir', 52, 11], ['PLATEAUX'], ['Plateau', 'P-1', null, 30, 6]]]]);
// Une facture que l'ordinateur ne reconnaît pas (elle n'écrit aucune quantité) : l'IA n'y voit que son total.
const OPAQUE = fichier('achat-long.xlsx', [['Feuil1', [['Ste Exemple, facture 77'], ['Genre', 'Val'], ...Array.from({ length: 9 }, (_, i) => [`Miroir ${i + 1}`, 10 + i])]]]);
const RIEN = { date: '', fournisseur: '', matricule: '', numero: '', objet: '', ht: '', tva: '', timbre: '', ttc: '', paye: '', echeance: '' };
const ARTICLE = { designation: '', reference: '', codeBarres: '', description: '', famille: '', taille: '', couleur: '', unite: '', prixHt: '', prixTtc: '', cout: '', tva: '', quantite: '', seuil: '', emplacement: '' };
const PLAN_TARIF: PlanIA = { nature: 'articles', vu: 'un tarif de 3 articles', caseDuTotal: '', remarques: ['La colonne « FOB $ » est un prix d\'achat en dollars : elle n\'est pas reprise.'],
  onglets: [{ nom: 'Tarif', premiereLigne: 3, derniereLigne: 7, lignesExclues: [], lignesDeFamille: [3, 6], colonnes: RIEN, colonnesArticles: { ...ARTICLE, designation: 'A', reference: 'B', couleur: 'C', prixHt: 'D' } }] };
const PLAN_OPAQUE: PlanIA = { nature: 'achats', vu: 'une facture de Ste Exemple', caseDuTotal: '', remarques: [], onglets: [{ nom: 'Feuil1', premiereLigne: 3, derniereLigne: 3, lignesExclues: [], colonnes: { ...RIEN, objet: 'A', ht: 'B' } }] };
const LUE: ReponseIA = { estUneFacture: true, fournisseur: 'Bureau Plus Sfax', matricules: [], numero: 'BP-7001', date: '2026-10-05', echeance: null, objet: null, devise: 'TND',
  lignes: [{ designation: 'Ramettes A4', quantite: '11', prixUnitaire: '12.350', remise: null, tauxTva: '19', totalHT: '135.850' }, { designation: 'Classeurs', quantite: '4', prixUnitaire: '3.100', remise: null, tauxTva: '19', totalHT: '12.400' }],
  totalHT: '148.250', totalTVA: '28.168', timbre: '1.000', fodec: null, retenue: null, totalTTC: '177.418', netAPayer: '177.418', ou: [], doutes: [] };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('1.390.486 : SkanFact comprend quel fichier on lui donne', () => {
  const tableaux: string[] = [], photos: number[] = [];
  const importIA: AppelImport = async (r) => { const vu = JSON.stringify(r.contenu); tableaux.push(vu);
    const rendre = r.contenu.some((c) => c.type !== 'text') ? { nature: 'articles', vu: 'un catalogue de 2 plateaux', lignes: [], articles: { colonnes: ['designation', 'reference'], rangees: [['Plateau', 'P-8'], ['Plateau', 'P-9']] }, totalImprime: '', remarques: [] } : vu.includes('Mod. usine') ? PLAN_TARIF : PLAN_OPAQUE;
    return { stop_reason: 'end_turn', modele: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify(rendre) }] }; };
  const ia: AppelIA = async ({ fichier: f }) => { photos.push(f.length); return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(LUE) }] }; };
  const a = atelier('import-comprend-1390-486', null, { ia, importIA });
  beforeEach(() => { tableaux.length = 0; photos.length = 0; });
  const modale = (p: Page) => p.locator('#modal-root .modal').last();
  const texte = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  const donner = async (p: Page, bouton: string, f: { name: string; mimeType: string; buffer: Buffer }) => { const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator(bouton).click()]); await choix.setFiles(f); };
  const catalogue = (p: Page) => p.evaluate(() => (window as unknown as { __data: { catalog: Obj[] } }).__data.catalog.map((c) => [c.label, c.code, c.famille ?? '']));
  const lignes = (p: Page) => p.evaluate(() => Array.from(document.querySelectorAll('#b-lines tr[data-i]')).map((tr) => (tr.querySelector('[data-k=label]') as HTMLInputElement).value));

  it('depuis les achats, la facture d\'un fournisseur se reconnaît sans IA et s\'ouvre avec ses lignes ; ses articles prennent leur référence', async () => {
    const { jeton } = await a.personne('hedi');
    const { ent } = await a.entreprise(jeton, { objets: [['suppliers', { id: 'cn', name: 'Ningbo Sunrise', country: 'Chine' }]] });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achats');
    await donner(p, '#import-ia', FACTURE);
    await expect.poll(() => texte(p, '#modal-root .modal h2'), { timeout: 20_000 }).toBe('C\'est une facture de 14 lignes');
    expect(net(await modale(p).innerText())).toContain(`${TOTAL.toLocaleString('fr-FR', { minimumFractionDigits: 2 }).replace(/\s/g, ' ')} USD hors taxes, lus sur cet ordinateur`);
    // Un seul geste principal : l'achat. D'ici, prendre ses articles seuls ne se propose pas.
    expect(await modale(p).locator('.btn-primary').allInnerTexts()).toEqual(['Ouvrir l\'achat avec ses lignes']);
    expect(await modale(p).locator('#fx-articles').count()).toBe(0);
    // Le second choix se lit comme un lien, pas comme un bouton du navigateur.
    expect(await modale(p).locator('#fx-ia').evaluate((x) => { const s = getComputedStyle(x); return [s.borderTopWidth, s.backgroundColor]; })).toEqual(['0px', 'rgba(0, 0, 0, 0)']);
    await photo('facture-reconnue');
    await modale(p).locator('#fx-achat').click();
    await expect.poll(() => texte(p, '#la-lu'), { timeout: 20_000 }).toContain('Lu dans « SR-88.xlsx »');
    expect(p.url()).toMatch(/#\/achat\/new/);
    expect(await texte(p, '#la-bilan')).toMatch(/^14 lignes · /);
    expect(await texte(p, '#la-distincts')).toBe('Le même nom pour plusieurs références : chacune entre dans le nom de son article.');
    await p.locator('#la-passer').click(); await p.locator('#la-taux').fill('3,1'); await p.locator('#la-ok').click();
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 15_000 }).toBe(14);
    expect((await lignes(p)).slice(0, 2)).toEqual(['Lantern L-204', 'Lantern L-205']);
    const cat = await catalogue(p);
    expect([cat.length, cat[0], cat[11], cat[12]]).toEqual([14, ['Lantern L-204', 'L-204', 'Lantern'], ['Lantern L-215', 'L-215', 'Lantern'], ['Copper tray P-12', 'P-12', 'Copper tray']]);
    await photo('achat-rempli');
    // Rien n'est parti chez l'IA.
    expect(tableaux).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('elle est déjà enregistrée par son seul total : ses lignes entrent dans le même achat ; redonnée, SkanFact montre celui qui existe', async () => {
    const { jeton } = await a.personne('anis');
    const { ent, lire } = await a.entreprise(jeton, { objets: [['suppliers', { id: 'cn', name: 'Ningbo Sunrise', country: 'Chine', currency: 'USD' }], ['purchases', { id: 'un', kind: 'facture', supplierId: 'cn', number: 'SR-88', date: jourDe(-4), dueDate: jourDe(26), currency: 'DT', exchangeRate: 1,
      subject: '', payments: [], fees: 0, lines: [{ label: 'Divers (886 pièces)', qty: 1, unit: '', unitPrice: TOTAL, vatRate: 0, destination: 'stock', deductible: true }] }]] });
    const achats = async () => (await lire()).filter((o) => o.collection === 'purchases').map((o) => [o.cle, (o.contenu.lines as Obj[]).length, (o.contenu.lines as Obj[]).every((l) => !!l.itemId)]);
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achats');
    await donner(p, '#import-ia', FACTURE);
    await expect.poll(() => p.locator('#fx-dit').count(), { timeout: 20_000 }).toBe(1);
    expect(await texte(p, '#fx-dit')).toMatch(/^Elle est déjà dans tes achats : SR-88, Ningbo Sunrise, du \d\d\/\d\d\/\d{4}, en une seule ligne\. Mets-y ses lignes, avec leur quantité, leur prix et leurs articles\. Elle y est en DT et ce fichier est en USD : la fenêtre suivante propose de la passer en USD\.$/);
    expect(await modale(p).locator('.btn-primary').allInnerTexts()).toEqual(['Y mettre ses 14 lignes']);
    await photo('facture-deja-la');
    await p.locator('#fx-completer').click();
    await expect.poll(() => p.locator('#la-deja').count(), { timeout: 20_000 }).toBe(1);
    expect(p.url()).toMatch(/#\/achat\/un\/modifier$/);
    // La ligne du total laisse sa place : la garder compterait la facture deux fois. On peut encore dire le contraire.
    const place = async () => [await p.locator('#la-deja').inputValue(), await texte(p, '#la-meme')];
    expect(await place()).toEqual(['oui', 'La ligne déjà sur la facture fait le même montant que ce fichier : elle laisse sa place à celles-ci.']);
    await p.locator('#la-deja').selectOption('');
    expect(await texte(p, '#la-meme')).toBe('La ligne déjà sur la facture fait le même montant que ce fichier : la garder compterait la facture deux fois.');
    // Fermé puis repris depuis l'achat, sans toucher à cette case : la réponse proposée est celle qui sert.
    await modale(p).locator('[data-close]').first().click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await p.locator('#b-importer-lignes').click();
    await donner(p, '#la-fichier', FACTURE);
    await expect.poll(() => p.locator('#la-deja').count(), { timeout: 20_000 }).toBe(1);
    expect((await place())[0]).toBe('oui');
    await p.locator('#la-passer').click(); await p.locator('#la-taux').fill('3,1');
    expect(await p.locator('#la-deja').inputValue()).toBe('oui');
    await photo('ligne-remplacee');
    await p.locator('#la-ok').click();
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 15_000 }).toBe(14);
    expect(await p.locator('[name=currency]').first().inputValue()).toBe('USD');
    // Le trait entre deux lignes va d'un bord à l'autre : chaque case finit à la même hauteur, les trois points compris.
    expect(await p.locator('#b-lines tr[data-i]').evaluateAll((l) => l.map((tr) => new Set(Array.from(tr.children).map((td) => td.getBoundingClientRect().bottom)).size))).toEqual(Array.from({ length: 14 }, () => 1));
    // Ce qu'on paie suit la pièce qu'on modifie : plus un mot en dinars à côté d'un total en dollars.
    expect(await texte(p, '#ac-phrase-regler')).toMatch(/^Tu paies [\d ]+,\d\d USD · échéance le \d\d\/\d\d\. Un règlement partiel se note aussi\.$/);
    await p.locator('#save').click();
    await expect.poll(achats, { timeout: 20_000 }).toEqual([['un', 14, true]]);
    // La même facture une fois de plus : elle a déjà ses lignes, on la montre.
    await p.evaluate(() => { location.hash = '#/achats'; });
    await p.locator('#import-ia').waitFor({ timeout: 15_000 });
    await donner(p, '#import-ia', FACTURE);
    await expect.poll(() => p.locator('#fx-voir').count(), { timeout: 20_000 }).toBe(1);
    expect(await texte(p, '#fx-dit')).toMatch(/^Un achat du même montant est déjà enregistré : SR-88, Ningbo Sunrise, du .*, 14 lignes\. Si c'est la même facture, n'en fais pas un deuxième\.$/);
    expect(await texte(p, '#fx-achat')).toBe('Ce n\'est pas la même facture : en faire un nouvel achat');
    await p.locator('#fx-voir').click();
    await expect.poll(() => p.url()).toMatch(/#\/achat\/un$/);
    expect(await achats()).toEqual([['un', 14, true]]);
    expect([tableaux, erreurs]).toEqual([[], []]);
  }, 180_000);

  it('un règlement y est déjà noté en dinars : SkanFact le dit avant d\'ouvrir, et « Enregistrer » ne le fait pas passer en dollars', async () => {
    const { jeton } = await a.personne('leila');
    const achat = (id: string, number: string, total: number, plus: Obj): [string, Obj] => ['purchases', { id, kind: 'facture', supplierId: 'cn', number, date: jourDe(-4), dueDate: jourDe(26), currency: 'DT', exchangeRate: 1,
      subject: '', payments: [], fees: 0, lines: [{ label: 'Divers', qty: 1, unit: '', unitPrice: total, vatRate: 0, destination: 'stock', deductible: true }], ...plus }];
    const { ent, lire } = await a.entreprise(jeton, { objets: [['suppliers', { id: 'cn', name: 'Ningbo Sunrise', country: 'Chine', currency: 'USD' }], achat('un', 'SR-88', TOTAL, { payments: [{ id: 'r1', date: jourDe(-2), amount: 500, method: 'virement', accountId: '' }] }),
      achat('deux', 'SR-90', 900, {}), achat('av', 'AV-4', 100, { kind: 'avoir', achatLie: 'deux' })] });
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/achats');
    await donner(p, '#import-ia', FACTURE);
    await expect.poll(() => p.locator('#fx-dit').count(), { timeout: 20_000 }).toBe(1);
    expect(await texte(p, '#fx-dit')).toMatch(/^Elle est déjà dans tes achats : SR-88, Ningbo Sunrise, du .*, en DT et avec 1 règlement noté, alors que ce fichier est en USD\. Supprime d'abord ce règlement, redonne ce fichier, puis note-le de nouveau, au taux du jour où tu as payé\.$/);
    expect(await modale(p).locator('.btn-primary').allInnerTexts()).toEqual(['Voir cet achat']);
    await p.locator('#fx-voir').click();
    await expect.poll(() => p.url()).toMatch(/#\/achat\/un$/);
    // Sa devise changée à la main : ses 500 DT payés deviendraient 500 dollars, l'avoir de 100 DT en déduirait 100.
    for (const [id, dit] of [['un', 'Un règlement est noté en DT sur cet achat : en USD, son montant changerait de monnaie. Supprime d\'abord ce règlement, change la devise, puis note-le de nouveau.'],
      ['deux', 'L\'avoir AV-4, rattaché à cet achat, est en DT. Détache-le d\'abord : une déduction se fait dans une seule devise.']] as const) {
      const v = await a.ouvrir(jeton, ent, `#/achat/${id}/modifier`);
      await v.p.locator('#view [name=currency]').first().selectOption('USD');
      await v.p.locator('#view [name=exchangeRate]').first().fill('3,1');
      await v.p.locator('#save').click();
      await expect.poll(v.toast, { timeout: 10_000 }).toContain(dit);
      expect(v.erreurs).toEqual([]);
      await v.cx.close();
    }
    expect((await lire()).filter((o) => o.collection === 'purchases' && o.cle !== 'av').map((o) => [o.cle, o.contenu.currency]).sort()).toEqual([['deux', 'DT'], ['un', 'DT']]);
    expect([tableaux, erreurs]).toEqual([[], []]);
  }, 180_000);

  it('une facture aux titres chinois, sans monnaie écrite : SkanFact la reconnaît, n\'en invente pas, et ne touche pas à celle de l\'achat déjà là', async () => {
    const { jeton } = await a.personne('sami');
    const cn = fichier('YW-1188.xlsx', [['Sheet1', [['义乌市东方工艺品有限公司'], ['商业发票', null, 'YW-1188'], [], ['型号', '品名', '数量', '单价', '金额'], ...LIGNES.map((l) => [l.ref, l.nom, l.qty, l.prix, Math.round(l.qty * l.prix * 100) / 100]), ['合计', null, null, null, TOTAL]]]]);
    const { ent } = await a.entreprise(jeton, { objets: [['suppliers', { id: 'cn', name: 'Yiwu Orient', country: 'Chine', currency: 'USD' }]] });
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/achats');
    await donner(p, '#import-ia', cn);
    await expect.poll(() => p.locator('#fx-dit').count(), { timeout: 20_000 }).toBe(1);
    expect(await texte(p, '#fx-dit')).toMatch(/ Ce fichier ne dit pas sa monnaie : tu la choisis juste après\.$/);
    expect(net(await modale(p).locator('.pj-carte small').innerText())).toMatch(/^[\d ]+,\d\d hors taxes, lus sur cet ordinateur$/);
    await p.locator('#fx-achat').click();
    await p.locator('#la-ok').waitFor({ timeout: 20_000 });
    // La phrase dit vrai : la monnaie se choisit ici. Laissée telle quelle, l'achat reste en dinars.
    expect(await p.locator('#la-monnaie').inputValue()).toBe('DT');
    await p.locator('#la-ok').click();
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 15_000 }).toBe(14);
    expect(await p.locator('[name=currency]').first().inputValue()).toBe('DT');
    expect(erreurs).toEqual([]);
    // Un achat en dollars, entré par son total : on y met ses lignes, sans proposer de le passer en dinars.
    const b = await a.personne('rym'), e = await a.entreprise(b.jeton, { objets: [['suppliers', { id: 'cn', name: 'Yiwu Orient', country: 'Chine', currency: 'USD' }], ['purchases', { id: 'un', kind: 'facture', supplierId: 'cn', number: 'YW-1188', date: jourDe(-4), dueDate: jourDe(26), currency: 'USD', exchangeRate: 3.1,
      subject: '', payments: [], fees: 0, lines: [{ label: 'Divers', qty: 1, unit: '', unitPrice: TOTAL, vatRate: 0, destination: 'stock', deductible: true }] }]] });
    const v = await a.ouvrir(b.jeton, e.ent, '#/achats');
    await donner(v.p, '#import-ia', cn);
    await expect.poll(() => v.p.locator('#fx-completer').count(), { timeout: 20_000 }).toBe(1);
    expect(await texte(v.p, '#fx-dit')).toMatch(/en une seule ligne\. Mets-y ses lignes, avec leur quantité, leur prix et leurs articles\.$/);
    expect([tableaux, v.erreurs]).toEqual([[], []]);
  }, 180_000);

  it('depuis le catalogue, elle n\'y laisse que ses articles, si on veut ; « Annuler » n\'importe rien', async () => {
    const { jeton } = await a.personne('salma');
    const { ent } = await a.entreprise(jeton, { objets: [['catalog', { id: 'x', label: 'Miroir', unitPrice: 30, vatRate: 19 }]] });
    const { p, erreurs, photo, toast } = await a.ouvrir(jeton, ent, '#/catalogue');
    const importer = async () => { await p.locator('#imp-catalogue').click(); await donner(p, '#imp-ia', FACTURE); await expect.poll(() => p.locator('#fx-articles').count(), { timeout: 20_000 }).toBe(1); };
    await importer();
    expect(net(await modale(p).innerText())).toContain('Tu ne veux que le catalogue, ou cet achat est déjà enregistré ? Prends seulement ses articles.');
    // Les trois boutons tiennent dans la fenêtre.
    expect(await modale(p).locator('.modal-actions').evaluate((x) => x.scrollWidth - x.clientWidth)).toBe(0);
    await photo('facture-depuis-le-catalogue');
    await modale(p).getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    expect((await catalogue(p)).length).toBe(1);
    await importer();
    await modale(p).locator('#fx-articles').click();
    await expect.poll(() => p.locator('#imp-ref-nom').count(), { timeout: 15_000 }).toBe(1);
    expect(await texte(p, '#imp-dit')).toBe('Les articles de « SR-88.xlsx ». Vérifie ce que contient chaque colonne, puis importe.');
    expect(await texte(p, '#imp-distincts')).toBe('14 articles portent le nom d\'un autre (« Lantern »…) : ajouter leur référence au nom, « Lantern L-204 », et ranger chaque type dans sa famille');
    await photo('articles-de-la-facture');
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await catalogue(p)).length).toBe(15);
    expect(await toast()).toMatch(/^14 articles importés/);
    // Tout le catalogue ou presque est sans prix : le mot reste, il ne crie plus.
    expect([await p.locator('#list-wrap .k-prix .manque').count(), await p.locator('#list-wrap .k-prix .mu').count(), await p.locator('#cat-noms .banner').count()]).toEqual([0, 14, 0]);
    // La référence est dans le nom : la ligne ne la redit pas dessous.
    expect((await p.locator('#list-wrap tbody tr', { hasText: 'Lantern L-204' }).locator('.k-nom').innerText()).split('\n').map((x) => x.trim()).filter(Boolean).slice(-2)).toEqual(['Lantern L-204', 'Lantern']);
    await photo('catalogue-sans-prix');
    expect(tableaux).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un tarif aux titres d\'usine : l\'IA range ses colonnes et sa remarque se lit ; la personne garde la main', async () => {
    const { jeton } = await a.personne('rim');
    const { ent } = await a.entreprise(jeton, { objets: [['catalog', { id: 'x', label: 'Miroir', unitPrice: 30, vatRate: 19 }]] });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/catalogue');
    await p.locator('#imp-catalogue').click(); await donner(p, '#imp-ia', TARIF);
    await expect.poll(() => texte(p, '#modal-root .modal h2'), { timeout: 20_000 }).toContain('Importer « tarif-usine.xlsx » avec l\'IA ?');
    expect([tableaux.length, await p.locator('.imp-quoi').count()]).toEqual([0, 0]);
    await p.locator('#imp-ia-ok').click();
    await expect.poll(() => p.locator('#imp-apercu .imp-table').count(), { timeout: 20_000 }).toBe(1);
    expect(tableaux).toHaveLength(1);
    expect(await p.locator('#imp-apercu [data-col]').evaluateAll((els) => els.map((x) => (x as HTMLSelectElement).value))).toEqual(['label', 'code', 'famille', 'couleur', 'unitPrice']);
    expect(await texte(p, '#imp-dit')).toBe('L\'IA voit un tarif de 3 articles dans « tarif-usine.xlsx ». Vérifie ce que contient chaque colonne, puis importe.');
    expect(await texte(p, '#imp-remarques')).toBe('La colonne « FOB $ » est un prix d\'achat en dollars : elle n\'est pas reprise.');
    // Ses colonnes d'abord : le texte brut est replié ; les listes au-dessus des colonnes restent sur une ligne, même celle que le fichier ne titrait pas.
    expect([await p.locator('#imp-texte').isVisible(), await p.locator('#imp-apercu thead select').evaluateAll((els) => new Set(els.map((x) => Math.round(x.getBoundingClientRect().top))).size)]).toEqual([false, 1]);
    await photo('tarif-range');
    // La famille ne l'intéresse pas : la colonne s'ignore, le reste ne bouge pas.
    await p.locator('[data-col="2"]').selectOption('');
    expect(await p.locator('#imp-apercu [data-col]').evaluateAll((els) => els.map((x) => (x as HTMLSelectElement).value))).toEqual(['label', 'code', '', 'couleur', 'unitPrice']);
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await catalogue(p)).length).toBe(4);
    expect((await catalogue(p)).slice(1)).toEqual([['Lanterne Noir L-1', 'L-1', ''], ['Lanterne Noir L-2', 'L-2', ''], ['Plateau', 'P-1', '']]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('l\'IA ne voit qu\'un achat dans une longue feuille : SkanFact demande avant d\'en perdre les lignes', async () => {
    const { jeton } = await a.personne('karim');
    const { ent } = await a.entreprise(jeton);
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achats');
    const importer = async () => { await donner(p, '#import-ia', OPAQUE); await p.locator('#imp-ia-ok').click(); await expect.poll(() => p.locator('#fu-lignes').count(), { timeout: 20_000 }).toBe(1); };
    await importer();
    expect(net(await modale(p).innerText())).toContain('L\'IA voit un seul achat de 10,000 DT dans « achat-long.xlsx », qui a pourtant 11 lignes.');
    await photo('un-seul-achat');
    await p.locator('#fu-total').click();
    await expect.poll(() => p.locator('#imp-ia-lignes tbody tr').count(), { timeout: 15_000 }).toBe(1);
    await modale(p).getByRole('button', { name: 'Annuler', exact: true }).click();
    await importer();
    await p.locator('#fu-lignes').click();
    await expect.poll(() => texte(p, '#la-lu'), { timeout: 20_000 }).toContain('Lu dans « achat-long.xlsx »');
    expect(p.url()).toMatch(/#\/achat\/new/);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('une photo donnée depuis les achats : une facture se lit avec ses lignes, un tableau rend sa liste', async () => {
    const { jeton } = await a.personne('nadia');
    const { ent } = await a.entreprise(jeton);
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achats');
    await donner(p, '#import-ia', { name: 'tarif.png', mimeType: 'image/png', buffer: PNG });
    await expect.poll(() => p.locator('.imp-quoi input').count(), { timeout: 15_000 }).toBe(2);
    expect(await p.locator('.imp-quoi input:checked').getAttribute('value')).toBe('facture');
    await photo('photo-facture-ou-tableau');
    await p.locator('.imp-quoi label').nth(1).click();
    await p.locator('#imp-ia-ok').click();
    await expect.poll(() => p.locator('#imp-apercu .imp-table tbody tr').count(), { timeout: 20_000 }).toBe(2);
    expect([tableaux.length, photos.length]).toEqual([1, 0]);
    expect(await texte(p, '#imp-distincts')).toContain('« Plateau P-8 »');
    await modale(p).getByRole('button', { name: 'Annuler', exact: true }).click();
    // La même porte pour une facture : l'achat s'ouvre, l'IA lit ses lignes.
    await donner(p, '#import-ia', { name: 'facture.png', mimeType: 'image/png', buffer: PNG });
    await p.locator('#imp-ia-ok').click();
    await p.locator('#lec-remplir').click({ timeout: 30_000 });
    await expect.poll(() => lignes(p).catch(() => []), { timeout: 15_000 }).toEqual(['Ramettes A4', 'Classeurs']);
    expect([tableaux.length, photos.length]).toEqual([1, 1]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un catalogue déjà importé tel quel : le bandeau le dit, un geste met les références dans les noms, « Annuler » les retire', async () => {
    const { jeton } = await a.personne('youssef');
    const objets: [string, Obj][] = [...Array.from({ length: 5 }, (_, i): [string, Obj] => ['catalog', { id: `l${i}`, label: 'Lanterne', code: `L-${i + 1}`, unitPrice: 40 + i, vatRate: 19 }]), ['catalog', { id: 'm', label: 'Miroir', code: 'M-1', unitPrice: 25, vatRate: 19, famille: 'Déco' }]];
    const { ent, lire } = await a.entreprise(jeton, { objets });
    const { p, erreurs, photo, toast } = await a.ouvrir(jeton, ent, '#/catalogue');
    expect(await texte(p, '#cat-noms')).toContain('5 articles portent le nom d\'un autre. « Lanterne » : sur une facture ou un ticket, rien ne les distingue.');
    await photo('catalogue-memes-noms');
    await p.locator('#cat-noms-voir').click();
    expect((await p.locator('#nr-liste tbody tr').allInnerTexts()).map(net)).toEqual([1, 2, 3, 4, 5].map((i) => `L-${i} Lanterne Lanterne L-${i}`));
    expect(net(await modale(p).innerText())).toContain('Ranger aussi chaque type dans sa famille : « Lanterne »');
    await photo('mettre-la-reference');
    await p.locator('#nr-ok').click();
    await expect.poll(() => toast()).toMatch(/^5 articles renommés/);
    expect(await p.locator('#cat-noms .banner').count()).toBe(0);
    const noms = async () => (await lire()).filter((o) => o.collection === 'catalog').map((o) => [o.contenu.label, o.contenu.famille ?? '']).sort();
    await expect.poll(noms, { timeout: 15_000 }).toEqual([['Lanterne L-1', 'Lanterne'], ['Lanterne L-2', 'Lanterne'], ['Lanterne L-3', 'Lanterne'], ['Lanterne L-4', 'Lanterne'], ['Lanterne L-5', 'Lanterne'], ['Miroir', 'Déco']]);
    await p.locator('#toast-undo').click();
    await expect.poll(noms, { timeout: 15_000 }).toEqual([['Lanterne', ''], ['Lanterne', ''], ['Lanterne', ''], ['Lanterne', ''], ['Lanterne', ''], ['Miroir', 'Déco']]);
    await expect.poll(() => p.locator('#cat-noms .banner').count()).toBe(1);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
