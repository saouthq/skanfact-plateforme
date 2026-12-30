// Un arrivage de plusieurs factures (1.390.503, manque n° 3 des vidéos ; docs/achats.md), joué à la souris et au pouce. Le calcul se prouve à part
// (tests/moteur/arrivage-plusieurs-factures-1390-503.test.ts). Chiffres et noms inventés.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('arrivage-plusieurs-1390-503');
const article = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}): Obj => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true, ...plus });
const frais = (label: string, prix: number, plus: Obj = {}): Obj => ({ label, qty: 1, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const FICHES: [string, Obj][] = [['suppliers', { id: 'yiwu', name: 'Yiwu Trade', country: 'Chine' }], ['suppliers', { id: 'lyon', name: 'Maison du Rhône', country: 'France' }], ['suppliers', { id: 'mar', name: 'Maritime du Lac' }], ['suppliers', { id: 'dou', name: 'Recette des douanes', douane: true }],
  ...[['lan', 'LN-1', 'Lanterne'], ['pot', 'PT-4', 'Pot en terre'], ['mir', 'MR-7', 'Miroir'], ['tap', 'TP-2', 'Tapis']].map(([id, code, label]) => ['catalog', { id, code, label, unit: 'pièce', unitPrice: 0, vatRate: 19, tracked: true }] as [string, Obj])];
const piece = (id: string, number: string, lines: Obj[], plus: Obj = {}): [string, Obj] => ['purchases', { id, kind: 'facture', number, date: jourDe(-3), dueDate: jourDe(27), supplierId: 'yiwu', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, category: 'Achats de marchandises', payments: [], attachments: [], lines, ...plus }];
// 1 500 $ à 3 : 4 500 DT ; 400 € à 3,5 : 1 400 DT.
const dollars = (plus: Obj = {}, lignes = [article('lan', 'Lanterne', 100, 10), article('pot', 'Pot en terre', 200, 2.5)]) => piece('p1', 'YT-88', lignes, { currency: 'USD', exchangeRate: 3, ...plus });
const euros = (plus: Obj = {}, lignes = [article('mir', 'Miroir', 10, 20), article('tap', 'Tapis', 4, 50)]) => piece('p2', 'FR-12', lignes, { currency: 'EUR', exchangeRate: 3.5, supplierId: 'lyon', ...plus });
const chez = async (qui: string, objets: [string, Obj][], opts: Obj = {}, hash = '#/arrivage/p1') => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets: [...FICHES, ...objets], societe: { activity: 'gros' } }), o = await a.ouvrir(jeton, e.ent, hash, { viewport: { width: 1440, height: 1100 }, ...opts });
  const de = async (id: string) => ((await e.objet('purchases', id)) as Obj | undefined)?.contenu as Obj;
  return { ...o, ...e, jeton, de, dit: () => o.toast().then(net), pret: () => o.p.locator('#arr-2').waitFor({ timeout: 20_000 }) };
};
const texte = (p: Page, sel: string) => p.locator(sel).first().innerText({ timeout: 500 }).then(net).catch(() => '');
const rang = (p: Page, nom: string) => p.locator('.arr-frais tbody tr').filter({ hasText: nom });
const facture = (p: Page, id: string) => p.locator(`#arr-factures tr[data-f="${id}"]`);
const couts = (p: Page) => p.locator('#arr-3 [data-cout]').allInnerTexts().then((xs) => xs.map(net));
const coefs = (p: Page) => p.locator('#arr-tot .arr-coef').innerText().then(net);
const nombre = (v: unknown) => (v && typeof v === 'object' ? Number((v as Obj)['~n']) : v);
const liste = (p: Page) => p.locator('[data-combo=autreFacture]');
const payer = async (p: Page, nom: string, montant: string, qui: string) => { await rang(p, nom).locator('[data-ht]').fill(montant); await rang(p, nom).locator('.combo-btn').click(); await p.locator('.combo-pop:visible [role=option]', { hasText: qui }).click(); };

describe('un conteneur, plusieurs factures, à l\'écran (1.390.503)', () => {
  it('à l\'ordinateur : l\'autre facture se choisit, ce qu\'on a tapé reste, chaque monnaie a son chiffre ; elle s\'enregistre, se lit de l\'autre page et ressort', async () => {
    const v = await chez('hedi', [dollars(), euros(), piece('p3', 'LOY-1', [frais('Loyer', 900)])]), { p } = v;
    await v.pret();
    await payer(p, 'Transport', '590', 'Maritime du Lac');
    await expect.poll(() => couts(p)).toEqual(['33,933', '8,483']);
    await liste(p).locator('.combo-btn').click();
    // Un loyer n'est pas une marchandise : une seule facture se propose, avec son jour et son montant.
    expect((await liste(p).locator('[role=option]').allInnerTexts()).map(net)).toEqual([`FR-12 · Maison du Rhône ${jourDe(-3).split('-').reverse().join('/')} · 400,00 €`]);
    await liste(p).locator('[role=option]').click();
    await expect.poll(v.dit).toContain('FR-12 partage maintenant les frais de cet arrivage');
    await expect.poll(async () => (await v.de('p2')).arrivageDe, { timeout: 20_000 }).toBe('p1');
    // Le transport qu'on tapait est toujours là, partagé entre les quatre articles : 300, 150, 70 et 70 DT.
    await expect.poll(() => couts(p)).toEqual(['33,000', '8,250', '77,000', '192,500']);
    expect([await rang(p, 'Transport').locator('[data-ht]').inputValue(), await p.locator('#dirty-dot').isVisible()]).toEqual(['590,000', true]);
    expect(await coefs(p)).toBe('1 $ te revient à 3,300 DT 4 950,000 ÷ 1 500,00 $ 1 € te revient à 3,850 DT 1 540,000 ÷ 400,00 €');
    expect([await texte(p, '.arr-tete .small'), await p.locator('.arr-tete .badge').allInnerTexts()]).toEqual(['2 factures : YT-88, FR-12 · 314 pièces', ['En dollars', 'En euros']]);
    expect((await p.locator('#arr-3 tbody tr td:nth-child(2)').allInnerTexts()).map(net)).toEqual(['10,00 $', '2,50 $', '20,00 €', '50,00 €']);
    // Le cours de l'euro se corrige sur sa rangée : ses dinars suivent, ceux du dollar non.
    await facture(p, 'p2').locator('[data-cours]').fill('3,6');
    await expect.poll(() => texte(p, '#arr-factures tr[data-f=p2] [data-dinars-de]')).toBe('1 440,000 DT');
    expect([await texte(p, '#arr-factures tr[data-f=p1] [data-dinars-de]'), await facture(p, 'p1').locator('[name=cours]').inputValue()]).toEqual(['4 500,000 DT', '3,000']);
    await p.keyboard.press('Tab');
    await expect.poll(() => facture(p, 'p2').locator('[data-cours]').inputValue()).toBe('3,600');
    await v.photo('ordinateur');
    await p.locator('#save').click();
    await expect.poll(v.dit).toContain('1 $ te revient à 3,298 DT et 1 € à 3,958 DT');
    await expect.poll(async () => nombre((await v.de('p2')).exchangeRate), { timeout: 20_000 }).toBe(3.6);
    expect(((await v.lire()) as Obj[]).filter((x) => x.collection === 'purchases' && x.contenu.approchePour).map((x) => [x.contenu.approchePour, x.contenu.supplierId])).toEqual([['p1', 'mar']]);
    expect(nombre((await v.de('p1')).exchangeRate)).toBe(3);

    // La page de l'autre facture dit sa part, avec qui elle partage, et mène au même arrivage ; le retour y ramène.
    await v.aller('#/achat/p2');
    await expect.poll(() => texte(p, '#ac-approche-recue'), { timeout: 20_000 }).toMatch(/^Frais d'approche : 143,\d{3} DT, sa part de ce qu'elle partage avec YT-88 : Facture du [\d/]+ \(Maritime du Lac, 590,000 DT\)\./);
    await p.locator('#ac-arrivage').click();
    await expect.poll(() => texte(p, '.arr-tete .small'), { timeout: 20_000 }).toBe('2 factures : YT-88, FR-12 · 314 pièces');
    expect([new URL(p.url()).hash, await p.locator('.arr-tete [data-retour-liste]').getAttribute('data-retour-liste'), await rang(p, 'Transport').locator('[data-ht]').inputValue()]).toEqual(['#/arrivage/p2', '#/achat/p2', '590,000']);

    // La première porte l'arrivage : elle n'a pas de ✕. L'autre sort, et revient d'un geste.
    expect(await p.locator('[data-sortir]').evaluateAll((xs) => xs.map((x) => (x as HTMLElement).dataset.sortir))).toEqual(['p2']);
    await p.locator('[data-sortir]').click();
    await expect.poll(v.dit).toContain('FR-12 ne fait plus partie de cet arrivage');
    await expect.poll(async () => 'arrivageDe' in (await v.de('p2')), { timeout: 20_000 }).toBe(false);
    await expect.poll(() => couts(p)).toEqual(['72,000', '180,000']);   // l'adresse est la sienne : on reste chez elle, seule, à 3,6
    await p.locator('#toast button', { hasText: 'Annuler' }).click();
    await expect.poll(async () => (await v.de('p2')).arrivageDe, { timeout: 20_000 }).toBe('p1');
    await expect.poll(() => couts(p)).toEqual(['32,980', '8,245', '79,152', '197,879']);
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('deux factures en dollars : un seul chiffre, et le cours tapé pour l\'une vaut pour l\'autre ; celle qui avait le sien le garde', async () => {
    const v = await chez('mouna', [dollars(), euros({ currency: 'USD', exchangeRate: 3, arrivageDe: 'p1' }), piece('p4', 'YT-90', [article('tap', 'Tapis', 1, 10)], { currency: 'USD', exchangeRate: 3.1, arrivageDe: 'p1' })]), { p } = v;
    await v.pret();
    const cours = () => p.locator('#arr-factures tbody input').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value));
    expect([await cours(), await p.locator('.arr-tete .badge').count()]).toEqual([['3,000', '3,000', '3,100'], 1]);
    // Touche après touche : « 3,1 » ressemble un instant au cours de la troisième.
    await facture(p, 'p2').locator('input').click({ clickCount: 3 });
    await p.keyboard.type('3,16');
    await p.keyboard.press('Tab');
    await expect.poll(cours).toEqual(['3,160', '3,160', '3,100']);
    expect(await coefs(p)).toMatch(/^1 \$ te revient à 3,160 DT 6 035,000 ÷ 1 910,00 \$$/);
    await p.locator('#save').click();
    await expect.poll(async () => [nombre((await v.de('p1')).exchangeRate), nombre((await v.de('p2')).exchangeRate), nombre((await v.de('p4')).exchangeRate)], { timeout: 20_000 }).toEqual([3.16, 3.16, 3.1]);
    await p.locator('#toast button', { hasText: 'Annuler' }).click();
    await expect.poll(async () => [nombre((await v.de('p1')).exchangeRate), nombre((await v.de('p2')).exchangeRate), nombre((await v.de('p4')).exchangeRate)], { timeout: 20_000 }).toEqual([3, 3, 3.1]);
    // Une case vidée arrête tout : aucun coût, et l'enregistrement montre laquelle.
    await facture(p, 'p4').locator('input').fill('');
    await expect.poll(() => couts(p)).toEqual(['—', '—', '—', '—'].slice(0, 4));
    await p.locator('#save').click();
    await expect.poll(v.dit).toContain('combien vaut 1 $ en dinars ?');
    expect(await p.evaluate(() => (document.activeElement as HTMLElement).dataset.cours)).toBe('p4');
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('une facture entre avec ses frais, un même numéro de déclaration offre de les réunir, et rien ne s\'efface ni ne se recopie', async () => {
    const v = await chez('omar', [dollars(), euros(), piece('d2', 'IM4-77', [frais('Droits de douane', 140, { frais: 'droits', douane: 'droits' })], { approchePour: 'p2', supplierId: 'dou', category: 'Douane et transit' })]), { p } = v;
    await v.pret();
    await payer(p, 'Assurance', '59', 'Maritime du Lac');
    await p.locator('[name=declaration]').fill('IM4-77');
    await expect.poll(() => texte(p, '#arr-jumelle')).toBe('Ce numéro est déjà celui de l\'arrivage FR-12 : une seule déclaration couvre les deux factures ? Les réunir');
    await p.locator('#arr-reunir').click();
    // Ses droits viennent avec elle, et prennent la case qui les attendait ; ce qu'on tapait reste à enregistrer.
    await expect.poll(async () => (await v.de('p2')).arrivageDe, { timeout: 20_000 }).toBe('p1');
    await expect.poll(() => p.locator('#arr-factures tbody tr').count(), { timeout: 20_000 }).toBe(2);
    const cases = async () => [await rang(p, 'Droits de douane').locator('[data-ht]').inputValue(), await rang(p, 'Assurance').locator('[data-ht]').inputValue(), await p.locator('#dirty-dot').isVisible(), await p.locator('#arr-jumelle').isVisible(), await p.locator('.arr-frais tbody tr').count()];
    await expect.poll(cases).toEqual(['140,000', '59,000', true, false, 7]);
    await p.locator('#save').click();
    const pieces = async () => ((await v.lire()) as Obj[]).filter((x) => x.collection === 'purchases' && x.contenu.approchePour).map((x) => [x.contenu.approchePour, x.contenu.supplierId, (x.contenu.lines as Obj[]).map((l) => nombre(l.unitPrice))]).sort();
    await expect.poll(pieces, { timeout: 20_000 }).toEqual([['p1', 'mar', [59]], ['p2', 'dou', [140]]]);
    await expect.poll(() => p.locator('#dirty-dot').isVisible()).toBe(false);
    // Un frais saisi entre-temps sur un autre appareil : « Enregistrer » le montre d'abord, il l'aurait effacé.
    await rang(p, 'Assurance').locator('[data-ht]').fill('60');
    await p.evaluate((x) => { ((window as unknown as { __data: Obj }).__data.purchases as Obj[]).push(x); }, piece('d3', 'TR-9', [frais('Transport', 200, { frais: 'transport' })], { approchePour: 'p2', supplierId: 'mar', category: 'Douane et transit' })[1]);
    await p.locator('#save').click();
    await expect.poll(v.dit).toContain('Les frais de cet arrivage ont changé sur un autre appareil : relis-les, puis enregistre.');
    expect([await rang(p, 'Transport').locator('[data-ht]').inputValue(), await rang(p, 'Assurance').locator('[data-ht]').inputValue()]).toEqual(['200,000', '60,000']);
    await p.locator('#save').click();
    await expect.poll(pieces, { timeout: 20_000 }).toEqual([['p1', 'mar', [60]], ['p2', 'dou', [140]], ['p2', 'mar', [200]]]);
    // Elle repart avec les siens, le transport qu'on venait de corriger compris.
    await rang(p, 'Transport').locator('[data-ht]').fill('210');
    await p.locator('[data-sortir=p2]').click();
    await expect.poll(async () => [await p.locator('#arr-factures').count(), await rang(p, 'Transport').locator('[data-ht]').inputValue(), await rang(p, 'Assurance').locator('[data-ht]').inputValue()], { timeout: 20_000 }).toEqual([0, '', '60,000']);
    await expect.poll(pieces, { timeout: 20_000 }).toEqual([['p1', 'mar', [60]], ['p2', 'dou', [140]], ['p2', 'mar', [210]]]);
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('le transport écrit sur une facture, un article pas encore en stock : chaque facture dit ce qui est à elle', async () => {
    const v = await chez('nadia', [dollars(), euros({ arrivageDe: 'p1' }, [article('mir', 'Miroir', 10, 20), article('tap', 'Tapis', 4, 50, { destination: 'charge' }), frais('Emballage', 20)])]), { p } = v;
    await v.pret();
    const notes = () => p.locator('#arr-1 .warn-box').allInnerTexts().then((xs) => xs.map(net));
    await expect.poll(notes).toEqual(['« Tapis » (FR-12) n\'entre pas en stock. Sa ligne reste en charge (200,00 €), hors de ce coût. Le mettre en stock', 'FR-12 porte aussi « Emballage » (20,00 €), en charge : ce coût ne le compte pas. Le compter dans le coût']);
    await p.locator('[data-compter]').click();
    await expect.poll(v.dit).toContain('« Emballage » compte dans le coût des articles');
    // 70 DT pour les dix miroirs de sa facture, rien pour les lanternes.
    await expect.poll(() => couts(p)).toEqual(['30,000', '7,500', '77,000']);
    expect(await texte(p, 'tr[data-ligne="p2/2"] .arr-qui')).toBe('Écrit sur FR-12 20,00 € · Le laisser en charge');
    await p.locator('[data-suivre]').click();
    await expect.poll(() => couts(p)).toEqual(['30,000', '7,500', '73,500', '183,750']);
    await expect.poll(async () => ((await v.de('p2')).lines as Obj[]).map((l) => [l.destination, !!l.approche]), { timeout: 20_000 }).toEqual([['stock', false], ['stock', false], ['charge', true]]);
    await p.locator('[data-oter="p2/2"]').click();
    await expect.poll(() => couts(p)).toEqual(['30,000', '7,500', '70,000', '175,000']);
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('un mois clôturé garde son partage ; qui ne fait que lire ne range rien', async () => {
    const { jeton } = await a.personne('leila'), e = await a.entreprise(jeton, { objets: [...FICHES, dollars(), euros({ arrivageDe: 'p1', date: jourDe(-70) }), piece('p5', 'FR-11', [article('mir', 'Miroir', 1, 5)], { date: jourDe(-65) }), piece('p6', 'YT-91', [article('lan', 'Lanterne', 1, 5)])], societe: { activity: 'gros' } });
    expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: jourDe(-60) }] })).statut).toBe(200);
    const { p, erreurs, toast } = await a.ouvrir(jeton, e.ent, '#/arrivage/p1');
    await p.locator('#arr-factures').waitFor({ timeout: 20_000 });
    expect([await facture(p, 'p2').locator('input').isDisabled(), await facture(p, 'p1').locator('input').isDisabled(), (await p.locator('#arr-1 p.arr-note').allInnerTexts()).map(net)]).toEqual([true, false, ['Le mois de FR-12 est clôturé : son cours ne change plus.']]);
    await liste(p).locator('.combo-btn').click();
    expect((await liste(p).locator('[role=option]').allInnerTexts()).map((x) => net(x).split(' · ')[0])).toEqual(['YT-91']);
    await p.keyboard.press('Escape');
    await p.locator('[data-sortir=p2]').click();
    await expect.poll(async () => net(await p.locator('.modal, #toast').allInnerTexts().then((xs) => xs.join(' ')))).toMatch(/clôturé/);
    expect((((await e.objet('purchases', 'p2')) as Obj).contenu as Obj).arrivageDe).toBe('p1');
    expect([erreurs, typeof (await toast())]).toEqual([[], 'string']);
    // Le rôle « Lecture » : les deux factures, leurs chiffres, et aucun geste.
    const l = await a.personne('sana');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [l.email, e.ent, ['lecture']]);
    const w = await a.ouvrir(l.jeton, e.ent, '#/arrivage/p2');
    await w.p.locator('#arr-factures').waitFor({ timeout: 20_000 });
    expect([await w.p.locator('#arr-factures tbody tr').count(), await w.p.locator('[data-sortir]').count(), await liste(w.p).count(), await w.p.locator('#arr-factures input:not([disabled])').count()]).toEqual([2, 0, 0, 0]);
    expect(w.erreurs).toEqual([]);
  }, 180_000);

  it('autour : une copie n\'est pas du même conteneur, la suppression compte les frais de CET achat, et un frais rattaché dit à qui il va', async () => {
    const v = await chez('rim', [dollars(), euros({ arrivageDe: 'p1' }), piece('t1', 'TR-1', [frais('Transport', 590)], { approchePour: 'p1', supplierId: 'mar', category: 'Douane et transit' }),
      piece('t2', 'TR-2', [frais('Analyses', 41)], { approchePour: 'p2', supplierId: 'mar', category: 'Douane et transit' }), piece('t3', 'TR-3', [frais('Magasinage', 7)], { supplierId: 'mar', category: 'Douane et transit' })], {}, '#/achat/p2'), { p } = v;
    const geste = async (nom: string) => { await p.locator('#more-btn').click(); await p.locator('.gestes-menu button', { hasText: nom }).click(); };
    await expect.poll(() => texte(p, '#ac-approche-recue'), { timeout: 20_000 }).toContain('sa part de ce qu\'elle partage avec YT-88');
    await geste('Supprimer');
    await expect.poll(() => texte(p, '.modal')).toContain('La facture TR-2 ajoute ses frais (41,000 DT) au coût de ses articles.');
    await p.locator('.modal button', { hasText: 'Fermer' }).click();
    await geste('Dupliquer');
    await expect.poll(v.dit).toContain('Copie créée');
    const copies = async () => ((await v.lire()) as Obj[]).filter((x) => x.collection === 'purchases' && x.contenu.currency === 'EUR').map((x) => x.contenu.arrivageDe ?? '').sort();
    await expect.poll(copies, { timeout: 20_000 }).toEqual(['', 'p1']);
    // Rattachée à l'une, la facture de frais va aux articles des deux, et le message le dit.
    await v.aller('#/achat/t3');
    await p.locator('#lp-appr-b').click({ timeout: 20_000 });
    await p.locator('[data-appr=p1]').click();
    await expect.poll(v.dit).toContain('Rattachée à l\'achat YT-88 : ses articles et ceux de FR-12 la portent dans leur coût de revient.');
    expect(v.erreurs).toEqual([]);
  }, 180_000);

  it('au téléphone : une facture par bloc, son nom, ses trois chiffres ; rien ne dépasse, et ses trois monnaies se lisent à côté du bouton', async () => {
    const { jeton } = await a.personne('sami'), e = await a.entreprise(jeton, { objets: [...FICHES, dollars({ exchangeRate: 3.15 }, [article('lan', 'Lanterne', 1200, 10)]), euros({ arrivageDe: 'p1' }), piece('p7', 'NAB-4', [article('tap', 'Tapis', 1, 100)], { arrivageDe: 'p1' }), piece('p6', 'YT-91', [article('lan', 'Lanterne', 1, 5)])], societe: { activity: 'gros' } });
    for (const width of [320, 360, 390]) {
      const { p, cx, erreurs, photo } = await a.ouvrir(jeton, e.ent, '#/arrivage/p1', { viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
      await p.locator('#arr-factures').waitFor({ timeout: 20_000 });
      expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} : la page dépasse`).toBe(0);
      const mesures = await p.evaluate(() => {
        const boite = (x: Element) => x.getBoundingClientRect(), rangees = [...document.querySelectorAll('#arr-factures tbody tr')];
        const mots = (x: Element) => { const r = document.createRange(); r.selectNodeContents(x); return r.getBoundingClientRect(); };
        const tel = document.querySelector('.arr-tel') as HTMLElement, bouton = boite(document.querySelector('#save') as Element), lignes = [...tel.children].map(mots);
        // Chaque case contient son nom de colonne et son chiffre : trois de front coupaient « 37 800,000 DT » et mêlaient leurs noms.
        return { cases: rangees.map((tr) => { const c = [...tr.querySelectorAll('td[data-t]')]; return c.length === 3 && c.every((td) => td.scrollWidth <= td.clientWidth && mots(td).right <= boite(td).right + 0.5 && boite(td).right <= boite(tr).right + 0.5); }),
          croix: [...document.querySelectorAll('[data-sortir]')].map((x) => [Math.round(boite(x).width), Math.round(boite(x).height), boite(x).left >= mots(x.closest('tr')?.querySelector('th a') as Element).right]),
          barre: [lignes.length, lignes.every((r) => r.right <= bouton.left && r.top >= boite(tel).top && r.bottom <= boite(tel).bottom)] };
      });
      expect(mesures, String(width)).toEqual({ cases: [true, true, true], croix: [[44, 44, true], [44, 44, true]], barre: [4, true] });
      expect(await texte(p, '.arr-tel')).toBe('Te revient à 1 $ : 3,150 1 € : 3,500 1 DT : 1,000');
      if (width === 390) { await p.locator('#arr-factures').scrollIntoViewIfNeeded(); await photo('telephone'); }
      await liste(p).locator('.combo-btn').tap();
      await liste(p).locator('[role=option]', { hasText: 'YT-91' }).waitFor({ timeout: 10_000 });
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 180_000);
});
