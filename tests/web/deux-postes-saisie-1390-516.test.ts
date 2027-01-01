// (01/01/2027, vu en jouant deux postes ; docs/hors-ligne.md, H18) Deux personnes sur la même entreprise : l'une écrit, l'autre enregistre, et la page
// réunit les deux. Elle se redessinait, et ce qu'on tapait s'effaçait ; une fenêtre ouverte enregistrait dans l'objet d'avant, et un paiement se perdait
// sous « payée intégralement ». Ce qui est tenu, à l'écran ET au serveur :
//   - un paiement, une fiche : ce qu'on tape dans une fenêtre ouverte pendant la réunion s'enregistre, avec ce que l'autre a changé à côté ;
//   - une page en cours de saisie (un achat, un devis, une facture, une commande, une liste de prix, les réglages, le message au comptable) garde ce
//     qu'on y tape ;
//   - ce que l'autre a changé sur la même pièce reste quand la page s'enregistre, et la page le montre ;
//   - une fiche rouverte après la réunion se change comme on veut, même pour revenir à la valeur d'avant ;
//   - une page où l'on n'écrit rien se met à jour, et garde sa place.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { monterDossier } from './atelier-cabinet-client.ts';
import { atelier, jourDe, net } from './atelier-ventes.ts';

type Dossier = { clients: { id: string; phone: string }[] };
type Fenetre = { __data: Dossier; __enregistrerMaintenant: () => Promise<unknown>; __lastMerge?: unknown };
type Objet = Record<string, unknown>;
const a = atelier('reunion');

describe('deux postes, une saisie en cours (01/01/2027)', () => {
  const monter = async (nom: string) => {
    const qui = await a.personne(nom);
    const e = await a.entreprise(qui.jeton, { objets: [
      ['clients', { id: 'c1', name: 'Café du Port', phone: '71 000 001', city: 'Tunis' }], ['clients', { id: 'c2', name: 'Atelier Lina', phone: '71 000 002', city: 'Sousse' }],
      ['suppliers', { id: 'f1', name: 'Papeterie Centrale' }], ['accounts', { id: 'b1', name: 'Banque', type: 'banque', openingDate: jourDe(-60), openingBalance: 0 }],
      ['documents', { id: 'd1', type: 'facture', status: 'brouillon', date: jourDe(0), clientId: 'c2', subject: 'Travaux', lines: [{ label: 'Pose', qty: 1, unitPrice: 100, vatRate: 19 }], payments: [] }],
      ['purchases', { id: 'p1', kind: 'facture', supplierId: 'f1', date: jourDe(-2), number: 'F-77', subject: 'Cartouches', lines: [{ label: 'Encre', qty: 1, unitPrice: 50, vatRate: 19 }], payments: [] }],
      ['documents', { id: 'q1', type: 'devis', status: 'brouillon', number: 'DEV-2026-900', date: jourDe(0), clientId: 'c2', subject: 'Portail', notes: 'Sur place', lines: [{ label: 'Portail', qty: 1, unitPrice: 900, vatRate: 19 }], payments: [] }],
      ['catalog', { id: 'k1', label: 'Lanterne', unitPrice: 20, vatRate: 19, tracked: true }]] });
    const lire = async (collection: string, cle: string) => (await e.objet(collection, cle))?.contenu as Objet;
    return { jeton: qui.jeton, e, lire };
  };
  type Monte = Awaited<ReturnType<typeof monter>>;
  // La page a fini ce qu'elle enregistre d'elle-même à l'ouverture.
  const auRepos = (p: Page) => p.evaluate(async () => { await (window as unknown as Fenetre).__enregistrerMaintenant(); });
  // L'autre poste change la ville de c1 (et ce qu'on lui donne), la page son téléphone : le serveur refuse l'un des deux, et la page réunit.
  let n = 0;
  const reunir = async (p: Page, m: Pick<Monte, 'lire'> & { e: Pick<Monte['e'], 'changer'> }, plus: [string, string, Objet][] = [], nom = 'Café du Port') => {
    await m.e.changer('clients', 'c1', { city: `Ville ${++n}` });
    for (const x of plus) await m.e.changer(...x);
    await p.evaluate(async (tel) => {
      const w = window as unknown as Fenetre; w.__lastMerge = undefined;
      const c = w.__data.clients.find((x) => x.id === 'c1'); if (c) c.phone = tel;
      await w.__enregistrerMaintenant();
    }, `71 ${100000 + n}`);
    await expect.poll(() => p.evaluate(() => Boolean((window as unknown as Fenetre).__lastMerge)), { timeout: 15_000 }).toBe(true);
    await expect.poll(async () => net(await p.locator('#toast').innerText()), { timeout: 10_000 }).toContain(`${nom} : changé aussi sur l'autre poste`);
    await expect.poll(async () => (await m.lire('clients', 'c1')).phone, { timeout: 10_000 }).toBe(`71 ${100000 + n}`);
  };

  it('un paiement noté dans une fenêtre ouverte pendant la réunion s\'enregistre vraiment', async () => {
    const m = await monter('reunion-paiement');
    await m.e.emettre('d1', '120.000');
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/doc/d1', { serviceWorkers: 'block' });
    await auRepos(p);
    await p.locator('#view button', { hasText: 'Enregistrer un paiement' }).first().click();
    await p.locator('#pf2 [name=amount]').waitFor();
    await reunir(p, m);
    expect(await p.locator('#pf2 [name=amount]').isVisible()).toBe(true);
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain('payée intégralement');
    await expect.poll(async () => ((await m.lire('documents', 'd1')).payments as unknown[]).length, { timeout: 10_000 }).toBe(1);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('la fiche d\'un client ouverte pendant la réunion garde le téléphone qu\'on tape et la ville que l\'autre vient de changer', async () => {
    const m = await monter('reunion-fiche');
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/client/c2', { serviceWorkers: 'block' });
    await auRepos(p);
    await p.locator('#view [data-modifier]').first().click();
    await p.locator('#cf input[name=phone]').fill('72 222 222');
    await reunir(p, m, [['clients', 'c2', { city: 'Sfax' }]]);
    expect([await p.locator('#cf input[name=phone]').inputValue(), await p.locator('#cf input[name=city]').inputValue()]).toEqual(['72 222 222', 'Sousse']);
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => { const c = await m.lire('clients', 'c2'); return [c.phone, c.city]; }, { timeout: 10_000 }).toEqual(['72 222 222', 'Sfax']);
    // Une fenêtre ouverte pendant la réunion, puis abandonnée : la suivante part de ce que l'autre a écrit, et la ville se change comme on veut, même pour celle d'avant.
    await p.locator('#view [data-modifier]').first().click();
    await reunir(p, m, [['clients', 'c2', { city: 'Gabès' }]]);
    expect(await p.locator('#cf input[name=city]').inputValue()).toBe('Sfax');
    await p.locator('#modal-root [data-close]').first().click();
    await expect.poll(() => p.locator('#cf').count()).toBe(0);
    await p.locator('#view [data-modifier]').first().click();
    expect(await p.locator('#cf input[name=city]').inputValue()).toBe('Gabès');
    await p.locator('#cf input[name=city]').fill('Sfax');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await m.lire('clients', 'c2')).city, { timeout: 10_000 }).toBe('Sfax');
    await p.locator('#view [data-modifier]').first().click();
    await p.locator('#cf input[name=city]').fill('Sousse');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await m.lire('clients', 'c2')).city, { timeout: 10_000 }).toBe('Sousse');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('une page en cours de saisie garde ce qu\'on y tape : un achat, un devis, une facture, une commande, une liste de prix, les réglages', async () => {
    const m = await monter('reunion-pages');
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/clients', { serviceWorkers: 'block' });
    await auRepos(p);
    const PAGES: [string, string][] = [['#/achat/new/f1', '[name=number]'], ['#/doc/new/devis', '#notes'], ['#/doc/new/facture', '#notes'], ['#/doc/d1', '[name=subject]'], ['#/commandef/new', '[name=reference]'],
      ['#/listeprix/new', '[name=nom]'], ['#/parametres/entreprise', '#pf [name=name]'], ['#/comptable', '#mandat-email']];
    for (const [hash, champ] of PAGES) {
      const page = await cx.newPage();
      await page.goto(p.url().replace(/#.*$/, hash));
      const c = page.locator(`#view ${champ}`).first(), tape = 'Tapé pendant la réunion';
      await c.waitFor({ state: 'attached', timeout: 20_000 });
      await auRepos(page);
      await c.evaluate((x) => { for (let d = x.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true; });
      await c.fill(tape);
      await reunir(page, m);
      expect([hash, await c.inputValue()]).toEqual([hash, tape]);
      await page.close({ runBeforeUnload: false });
    }
    // Une pièce neuve où rien n'est encore tapé ne se redessine pas non plus (elle peut être née remplie) ; son choix du client, lui, prend le client que l'autre vient de créer.
    const neuve = await cx.newPage();
    await neuve.goto(p.url().replace(/#.*$/, '#/doc/new/devis'));
    await neuve.locator('#ed-pq-q').fill('Zied');
    await auRepos(neuve);
    await neuve.locator('#view .ed-gauche').evaluate((x) => { (x as HTMLElement).dataset.temoin = 'la même'; });
    await neuve.locator('#ed-pq-q').evaluate((x) => { (x as HTMLInputElement).defaultValue = 'Zied'; });
    expect(net(await neuve.locator('#ed-pq-liste').innerText())).not.toContain('Menuiserie Zied');
    expect((await a.api('POST', `/entreprises/${m.e.ent}/dossier-v10`, m.jeton, { changements: [{ collection: 'clients', cle: 'c9', rang: 9, revision: null, contenu: { id: 'c9', name: 'Menuiserie Zied' } }] })).statut).toBe(200);
    await reunir(neuve, m);
    await expect.poll(async () => net(await neuve.locator('#ed-pq-liste').innerText())).toContain('Menuiserie Zied');
    expect(await neuve.locator('#view .ed-gauche').getAttribute('data-temoin')).toBe('la même');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 170_000);

  it('le message qu\'on écrit à son comptable reste quand l\'autre enregistre', async () => {
    const d = await monterDossier(a, 'reunion-message');
    const m = { e: d, lire: async (collection: string, cle: string) => (await d.objet(collection, cle))?.contenu as Objet };
    const { cx, p, erreurs } = await d.ouvrir({ serviceWorkers: 'block' }, d.moi.jeton, '#/comptable');
    const message = p.locator('#msg-texte');
    await message.waitFor({ timeout: 20_000 });
    await auRepos(p);
    // Cette page n'a pas de garde-fou : la case elle-même dit qu'on y a tapé.
    await message.fill('La facture de novembre se paie en deux fois.');
    await reunir(p, m, [], 'Hôtel Marhaba');
    expect(await message.inputValue()).toBe('La facture de novembre se paie en deux fois.');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('un achat qu\'on modifie pendant que l\'autre y note autre chose : les deux y sont quand la page s\'enregistre', async () => {
    const m = await monter('reunion-achat');
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/achat/p1/modifier', { serviceWorkers: 'block' });
    await auRepos(p);
    // Une liste choisie, sans rien taper : aucune case ne le dit, le garde-fou de la page si.
    const tva = p.locator('#b-lines select[data-k=vatRate]').first();
    await tva.selectOption('7');
    await reunir(p, m);
    expect(await tva.inputValue()).toBe('7');
    await p.locator('#view [name=number]').fill('F-78');
    await reunir(p, m, [['purchases', 'p1', { subject: 'Cartouches et papier' }]]);
    // Enregistré, l'achat s'ouvre sur sa page : elle vient d'être dessinée, rien ne la redessine derrière.
    await p.evaluate(() => { const i = setInterval(() => { const x = document.querySelector('#view .editor.lecture') ? document.querySelector('#view')?.firstElementChild : null; if (x) { (x as HTMLElement).dataset.temoin = 'arrivée'; clearInterval(i); } }, 5); });
    await p.locator('#save').click();
    await expect.poll(async () => { const x = await m.lire('purchases', 'p1'); return [x.number, x.subject]; }, { timeout: 10_000 }).toEqual(['F-78', 'Cartouches et papier']);
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achat/p1');
    await p.waitForTimeout(800);
    expect(await p.locator('#view > *').first().getAttribute('data-temoin')).toBe('arrivée');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('un devis enregistré sans quitter sa page : elle se relit, et montre ce que l\'autre y a changé', async () => {
    const m = await monter('reunion-devis');
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/doc/q1', { serviceWorkers: 'block' });
    await auRepos(p);
    await p.locator('#view [name=subject]').fill('Portail coulissant');
    await reunir(p, m, [['documents', 'q1', { notes: 'Code du portail : sonner' }]]);
    expect(await p.locator('#view [name=subject]').inputValue()).toBe('Portail coulissant');
    await p.locator('#save').click();
    await expect.poll(async () => { const d = await m.lire('documents', 'q1'); return [d.subject, d.notes]; }, { timeout: 10_000 }).toEqual(['Portail coulissant', 'Code du portail : sonner']);
    await expect.poll(async () => [await p.locator('#view [name=subject]').inputValue(), await p.locator('#view #notes').inputValue()], { timeout: 10_000 }).toEqual(['Portail coulissant', 'Code du portail : sonner']);
    // Relue, la page ne doit plus rien à la réunion : y remettre la note d'avant la garde.
    await p.locator('#view #notes').evaluate((x) => { for (let d = x.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true; });
    await p.locator('#view #notes').fill('Sur place');
    await p.locator('#save').click();
    await expect.poll(async () => (await m.lire('documents', 'q1')).notes, { timeout: 10_000 }).toBe('Sur place');
    // Enregistrer, et taper aussitôt la suite : la page ne se relit pas sous les doigts.
    await reunir(p, m);
    await p.locator('#view [name=subject]').fill('Portail en fer');
    await reunir(p, m, [['documents', 'q1', { notes: 'Passer par le jardin' }]]);
    await p.evaluate(() => { document.querySelector<HTMLElement>('#save')?.click(); const x = document.querySelector<HTMLInputElement>('#view [name=subject]'); if (x) { x.value = 'Portail en fer forgé'; x.dispatchEvent(new Event('input', { bubbles: true })); } });
    await p.waitForTimeout(900);
    expect(await p.locator('#view [name=subject]').inputValue()).toBe('Portail en fer forgé');
    await expect.poll(async () => { const d = await m.lire('documents', 'q1'); return [d.subject, d.notes]; }, { timeout: 10_000 }).toEqual(['Portail en fer', 'Passer par le jardin']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('une fiche rouverte après la réunion, depuis une pièce en cours, se remet comme on veut', async () => {
    const m = await monter('reunion-choix');
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/doc/q1', { serviceWorkers: 'block' });
    await auRepos(p);
    await p.locator('#view [name=subject]').fill('Portail coulissant');
    await reunir(p, m, [['clients', 'c2', { city: 'Sfax' }]]);
    // La fiche s'ouvre sur la ville que l'autre vient d'écrire : lui redonner celle d'avant est un choix, pas un oubli.
    await p.locator('#view #cl-edit').click();
    expect(await p.locator('#cf input[name=city]').inputValue()).toBe('Sfax');
    await p.locator('#cf input[name=city]').fill('Sousse');
    await p.locator('#cf input[name=phone]').fill('73 333 333');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => { const c = await m.lire('clients', 'c2'); return [c.phone, c.city]; }, { timeout: 10_000 }).toEqual(['73 333 333', 'Sousse']);
    expect(await p.locator('#view [name=subject]').inputValue()).toBe('Portail coulissant');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('les barèmes de la paie enregistrés pendant que l\'autre en change un : les deux y sont', async () => {
    const m = await monter('reunion-paie');
    expect((await a.api('POST', `/entreprises/${m.e.ent}/dossier-v10`, m.jeton, { changements: [
      { collection: 'employees', cle: 'e1', rang: 1, revision: null, contenu: { id: 'e1', name: 'Sonia Jlassi', hireDate: jourDe(-400), grossSalary: 1200 } },
      { collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: { workedDays: 26, leaveDaysPerYear: 12 } }] })).statut).toBe(200);
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/paie', { serviceWorkers: 'block' });
    await p.locator('#p-tabs [data-tab=baremes]').click();
    const conges = p.locator('#rf [name=leaveDaysPerYear]');
    await conges.waitFor({ state: 'attached', timeout: 20_000 });
    await auRepos(p);
    await conges.evaluate((x) => { for (let d = x.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true; });
    await conges.fill('18');
    await reunir(p, m, [['_racine', 'payrollSettings', { workedDays: 22 }]]);
    expect(await conges.inputValue()).toBe('18');
    await p.locator('#rf-save').click();
    await expect.poll(async () => { const x = await m.lire('_racine', 'payrollSettings'); return [x.leaveDaysPerYear, x.workedDays]; }, { timeout: 10_000 }).toEqual([18, 22]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('les réglages enregistrés : la page montre ce que l\'autre y a changé, et les deux y sont', async () => {
    const m = await monter('reunion-reglages');
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/parametres/entreprise', { serviceWorkers: 'block' });
    await auRepos(p);
    const cases = () => Promise.all(['name', 'phone', 'email'].map((x) => p.locator(`#pf [name=${x}]`).inputValue()));
    const avant = await cases();
    await p.locator('#pf [name=name]').fill('Boutique du Port');
    // L'autre poste enregistre pendant qu'on tape : la page attend qu'on enregistre pour se relire.
    await reunir(p, m, [['_racine', 'company', { phone: '71 999 999' }]]);
    expect(await cases()).toEqual(['Boutique du Port', avant[1], avant[2]]);
    await p.locator('#save').click();
    await expect.poll(cases, { timeout: 10_000 }).toEqual(['Boutique du Port', '71 999 999', avant[2]]);
    // Il enregistre juste avant nous : c'est notre enregistrement qui réunit, et rien n'est plus en cours.
    await auRepos(p);
    await m.e.changer('_racine', 'company', { email: 'bonjour@exemple.tn' });
    await p.locator('#pf [name=name]').fill('Boutique du Vieux-Port');
    await p.locator('#save').click();
    await expect.poll(cases, { timeout: 10_000 }).toEqual(['Boutique du Vieux-Port', '71 999 999', 'bonjour@exemple.tn']);
    await expect.poll(async () => { const c = await m.lire('_racine', 'company'); return [c.name, c.phone, c.email]; }, { timeout: 10_000 }).toEqual(['Boutique du Vieux-Port', '71 999 999', 'bonjour@exemple.tn']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('une page où l\'on n\'écrit rien se met à jour, et garde sa place', async () => {
    const m = await monter('reunion-lecture');
    const { cx, p, erreurs } = await a.ouvrir(m.jeton, m.e.ent, '#/client/c1', { serviceWorkers: 'block', viewport: { width: 1280, height: 420 } });
    await auRepos(p);
    const place = () => p.locator('#view').evaluate((v) => Math.round(v.scrollTop));
    await p.locator('#view').evaluate((v) => { v.scrollTop = 120; });
    const avant = await place();
    expect(avant).toBeGreaterThan(40);
    await reunir(p, m);
    await expect.poll(async () => net(await p.locator('#view').innerText())).toContain(`Ville ${n}`);
    expect(Math.abs(await place() - avant)).toBeLessThanOrEqual(2);
    // Un devis ouvert et laissé tel quel : la page y a remis « 900 » en « 900,000 », ce n'est pas une saisie.
    await p.evaluate(() => { location.hash = '#/doc/q1'; });
    await p.locator('#view #notes').waitFor({ state: 'attached' });
    expect(await p.evaluate(() => [...document.querySelectorAll<HTMLInputElement>('#view input.num')].some((x) => x.value !== x.defaultValue))).toBe(true);
    await reunir(p, m, [['documents', 'q1', { notes: 'Portillon à gauche' }]]);
    await expect.poll(() => p.locator('#view #notes').inputValue()).toBe('Portillon à gauche');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);
});
