// (01/01/2027 ; docs/hors-ligne.md, H19) Ce que l'autre poste enregistre arrive tout seul, au téléphone : l'article créé au bureau se scanne sans rien
// recharger, même quand la page derrière est en cours de saisie ; et la page garde sa place, ses bandes glissées, pendant que ses tableaux redeviennent des fiches.
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attendreLaVisee, INCONNU, MAGASIN, montrer, ouvrirAvecCamera, panneau } from './outils-camera.ts';
import { jour, monterTelephone, net, type Artisan } from './outils-telephone.ts';

type Fenetre = { __enregistrerMaintenant: () => Promise<unknown>; __relireQuestions: () => Promise<unknown>; __data: { clients: { id: string; city: string }[] } };
describe('ce que l\'autre poste enregistre arrive tout seul, au téléphone (01/01/2027)', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  const devis = Array.from({ length: 16 }, (_, i) => ['documents', { id: `q${i}`, type: 'devis', status: 'brouillon', number: `DEV-${i}`, date: jour(-i), clientId: 'c1', subject: `Chantier ${i}`,
    lines: [{ label: 'Pose', qty: 1, unitPrice: 100 + i, vatRate: 19 }], payments: [] }] as [string, Record<string, unknown>]);
  beforeAll(async () => { t = await monterTelephone('arrive-seul'); a = await t.artisan([...MAGASIN, ...devis]); }, 240_000);
  afterAll(async () => { await t?.fermer(); });
  const objet = async (collection: string, cle: string) => ((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)) as { objets: { collection: string; cle: string; rang: number; revision: number; contenu: Record<string, unknown> }[] })
    .objets.find((x) => x.collection === collection && x.cle === cle);
  const changer = async (collection: string, cle: string, plus: Record<string, unknown>) => {
    const o = await objet(collection, cle);
    await t.api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements: [{ collection, cle, rang: o?.rang ?? null, revision: o?.revision, contenu: { ...o?.contenu, ...plus } }] });
  };
  const article = (id: string, label: string, code: string) => t.ecrire(a, [['catalog', { id, label, code, unit: 'u', unitPrice: 10, vatRate: 19, tracked: true }]]);
  const auRepos = (p: Page) => p.evaluate(async () => { await (window as unknown as Fenetre).__enregistrerMaintenant(); });

  it('l\'article créé au bureau se scanne tout de suite, même par-dessus une page qu\'on remplit', async () => {
    const { p, cx, erreurs } = await ouvrirAvecCamera(t, a, '#/dashboard');
    await auRepos(p);
    await p.locator('#b-scanner').tap();
    await attendreLaVisee(p);
    await article('flexible', 'Flexible 50 cm', INCONNU);
    await montrer(p, INCONNU, { refus: true });
    await expect.poll(() => panneau(p), { timeout: 10_000 }).toContain('Flexible 50 cm');
    await p.locator('[data-sp-fermer]').first().tap();
    // Un numéro tapé dans les réglages, pas encore enregistré. Au bureau, la ville change et un autre article naît : le code se lit, et la ville du bureau reste.
    await p.evaluate(() => { location.hash = '#/parametres/entreprise'; });
    const tel = p.locator('#pf [name=phone]'), ville = () => p.evaluate(() => (window as unknown as Fenetre).__data.clients.find((c) => c.id === 'c1')?.city);
    const taperPuisScanner = async (numero: string, auBureau: () => Promise<unknown>, nom: string, code: string) => {
      await tel.fill(numero);
      await tel.blur();
      await p.locator('#b-scanner').tap();
      await attendreLaVisee(p);
      await auBureau();
      await article(code, nom, code);
      await montrer(p, code, { refus: true });
      await expect.poll(() => panneau(p), { timeout: 10_000 }).toContain(nom);
      await p.locator('[data-sp-fermer]').first().tap();
      expect(await tel.inputValue()).toBe(numero);
    };
    await taperPuisScanner('71 222 333', () => changer('_racine', 'company', { city: 'Mahdia' }), 'Joint torique 20 mm', '6190000000026');
    await p.locator('#save').tap();
    await expect.poll(async () => { const c = (await objet('_racine', 'company'))?.contenu; return [c?.phone, c?.city]; }, { timeout: 15_000 }).toEqual(['71 222 333', 'Mahdia']);
    // Ce qui attendait la fin de la saisie arrive après elle, même si une autre nouvelle est passée entre-temps.
    await expect.poll(() => tel.inputValue()).toBe('71 222 333');
    await taperPuisScanner('71 444 555', () => changer('clients', 'c1', { city: 'Gafsa' }), 'Collier 12 mm', '6190000000033');
    expect(await ville()).not.toBe('Gafsa');
    await p.locator('#save').tap();
    await expect.poll(ville, { timeout: 15_000 }).toBe('Gafsa');
    await taperPuisScanner('71 666 777', () => changer('clients', 'c1', { city: 'Kasserine' }), 'Collier 16 mm', '6190000000040');
    expect(await ville()).not.toBe('Kasserine');
    await article('rondelle', 'Rondelle', '');
    await p.evaluate(() => new Promise((ok) => { window.addEventListener('skanfact-ailleurs', ok, { once: true }); void (window as unknown as Fenetre).__relireQuestions(); }));
    await p.locator('#save').tap();
    await expect.poll(ville, { timeout: 15_000 }).toBe('Kasserine');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la page garde sa place et ses bandes glissées quand la ville du client change au bureau', async () => {
    await changer('clients', 'c1', { city: 'Sousse' });   // la fiche a déjà sa ligne de ville : en changer ne la grandit pas
    const { p, cx, erreurs } = await t.ouvrir(a, '#/client/c1', { largeur: 390, hauteur: 844, doigt: true });
    await auRepos(p);
    const glisser = () => p.evaluate(() => { const b = document.querySelector<HTMLElement>('#view .cf-onglets'); if (b) b.scrollLeft = 30; window.scrollTo(0, 1400); });
    const place = () => p.evaluate(() => [Math.round(window.scrollY), Math.round(document.querySelector<HTMLElement>('#view .cf-onglets')?.scrollLeft ?? -1)]);
    await expect.poll(async () => { await glisser(); return place(); }, { timeout: 10_000 }).toEqual([1400, 30]);
    await p.waitForTimeout(400);
    expect(await place()).toEqual([1400, 30]);
    await changer('clients', 'c1', { city: 'Kairouan' });
    await p.evaluate(() => { void (window as unknown as Fenetre).__relireQuestions(); });
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 15_000 }).toContain('Kairouan');
    await p.waitForTimeout(600);
    expect(await place()).toEqual([1400, 30]);
    // Tout en bas des relances : en se redessinant, la page est plus courte un instant que l'endroit où l'on est.
    await t.ecrire(a, Array.from({ length: 6 }, (_, i) => ['clients', { id: `r${i + 1}`, name: `Relancé ${i + 1}` }]));
    for (let i = 1; i <= 6; i++) await t.emettre(a, { id: `f${i}`, type: 'facture', date: jour(-60), dueDate: jour(-30 - i), clientId: `r${i}`, lines: [{ label: 'Pose', qty: 1, unitPrice: 100 * i, vatRate: 0 }] }, { id: `r${i}`, name: `Relancé ${i}` }, `${100 * i}.000`);
    await p.evaluate(() => { void (window as unknown as Fenetre).__relireQuestions(); });
    await p.evaluate(() => { location.hash = '#/relances'; });
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 15_000 }).toContain('Relancé 1');
    const bas = await p.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); const x = document.querySelector<HTMLElement>('#view > *'); if (x) x.dataset.temoin = 'oui'; return Math.round(window.scrollY); });
    expect(bas).toBeGreaterThan(200);
    await changer('clients', 'c1', { city: 'Mahdia' });
    await p.evaluate(() => { void (window as unknown as Fenetre).__relireQuestions(); });
    await expect.poll(() => p.locator('#view [data-temoin]').count(), { timeout: 15_000 }).toBe(0);
    await p.waitForTimeout(600);
    expect(await p.evaluate(() => Math.round(window.scrollY))).toBe(bas);
    // Tout en bas d'une page, aucune ligne de tableau sous les yeux : mesurée pendant qu'elle se redessine, la page est courte un instant, et le navigateur la remonte.
    await p.evaluate(() => { location.hash = '#/contrats'; });
    await expect.poll(async () => net(await p.locator('#view h1').first().innerText()), { timeout: 15_000 }).toContain('Facturation récurrente');
    await p.waitForTimeout(600);
    const fin = await p.evaluate(() => {
      const v = document.querySelector<HTMLElement>('#view');
      if (!v) return [];
      window.scrollTo(0, document.documentElement.scrollHeight);
      new MutationObserver((_, o) => { o.disconnect(); v.dataset.mesuree = 'oui'; v.style.display = 'none'; void document.body.offsetHeight; v.style.display = ''; }).observe(v, { childList: true });
      return [Math.round(window.scrollY), [...v.querySelectorAll('tbody tr')].filter((x) => x.getBoundingClientRect().top >= 0).length];
    });
    expect(fin[0]).toBeGreaterThan(200);
    expect(fin[1]).toBe(0);
    await changer('clients', 'c1', { city: 'Sfax' });
    await p.evaluate(() => { void (window as unknown as Fenetre).__relireQuestions(); });
    await p.locator('#view[data-mesuree]').waitFor({ timeout: 15_000 });
    await p.waitForTimeout(600);
    expect(await p.evaluate(() => Math.round(window.scrollY))).toBe(fin[0]);
    // Au milieu des devis : celui que le bureau vient de faire arrive au-dessus, et la fiche qu'on lit reste où elle est.
    await p.evaluate(() => { location.hash = '#/devis'; });
    await p.locator('#view tr[data-id=q0]').waitFor();
    await p.evaluate(() => { window.scrollTo(0, 900); });
    // Un devis, pas le titre d'un mois : selon le jour, c'est lui qui se trouve en haut de l'écran (le 03/01/2027).
    const lue = () => p.evaluate(() => { const x = [...document.querySelectorAll<HTMLElement>('#view tbody tr[data-id]')].find((y) => y.getBoundingClientRect().top >= 0); return { ligne: x?.dataset.id, place: Math.round(x?.getBoundingClientRect().top ?? -1) }; });
    await p.waitForTimeout(400);
    const avant = await lue();
    expect(['q0', undefined]).not.toContain(avant.ligne);
    await t.ecrire(a, [['documents', { id: 'neuf', type: 'devis', status: 'brouillon', number: 'DEV-NEUF', date: jour(), clientId: 'c1', subject: 'Chantier du jour', lines: [{ label: 'Pose', qty: 1, unitPrice: 50, vatRate: 19 }], payments: [] }]]);
    await p.evaluate(() => { void (window as unknown as Fenetre).__relireQuestions(); });
    await p.locator('#view tr[data-id=neuf]').waitFor({ timeout: 15_000 });
    await expect.poll(async () => { const x = await lue(); return [x.ligne, Math.abs(x.place - avant.place) <= 1]; }).toEqual([avant.ligne, true]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);
});
