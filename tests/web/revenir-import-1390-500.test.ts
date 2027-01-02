// « Revenir sur un import » (1.390.500, demande de Skander du 30/12/2026 ; docs/revenir-sur-un-import.md), joué à la souris et au doigt : l'ami de son père avait importé une facture
// de 254 lignes, puis 248 articles, et tout était à refaire. Ce que ce fichier tient : ce qui est entré se retire d'un coup, ce qui sert ailleurs reste et le dit, « Annuler » remet
// tout au serveur aussi, et « Supprimer » une facture emporte les articles que son import a créés. Noms et fichiers inventés.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('revenir-import-500');
const lu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
let n = 0;
// L'identifiant que le moteur aurait donné à cet instant : un import fait hier.
const uid = (ms: number) => ms.toString(36) + (n += 1).toString(36).padStart(6, 'z');
const HIER = Date.now() - 86_400_000;
const NOMS = ['Lanterne', 'Plateau', 'Miroir', 'Théière', 'Bougeoir', 'Coussin', 'Panier', 'Vase'];
const importes = (combien: number, le = HIER): Obj[] => Array.from({ length: combien }, (_, i) => ({ id: uid(le + i), label: `${NOMS[i % 8]} ${Math.floor(i / 8) + 1}`, code: `YT-${1000 + i}`, unit: 'u', unitPrice: 0, vatRate: 19 }));
const YIWU: [string, Obj] = ['suppliers', { id: 's1', name: 'Yiwu Trade', currency: 'USD', country: 'Chine' }], CLIENT: [string, Obj] = ['clients', { id: 'c1', name: 'Hôtel du Lac' }];
const facture = (articles: Obj[], plus: Obj = {}): [string, Obj] => ['purchases', { id: 'p1', kind: 'facture', supplierId: 's1', number: 'YT-88', date: jourDe(-3), dueDate: jourDe(27), currency: 'USD', exchangeRate: 3.1, createdAt: HIER - 600_000, payments: [], attachments: [],
  lines: articles.map((x) => ({ label: x.label, itemId: x.id, qty: 10, unit: 'u', unitPrice: 1.5, vatRate: 0, destination: 'charge', deductible: true })), ...plus }];
const devis = (x: Obj): [string, Obj] => ['documents', { id: 'd1', type: 'devis', number: 'DEV-2026-012', status: 'envoyé', date: jourDe(-1), dueDate: jourDe(29), clientId: 'c1', currency: 'DT', lines: [{ label: x.label, itemId: x.id, qty: 1, unit: 'u', unitPrice: 35, vatRate: 19 }], payments: [] }];
const TEL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const monter = async (qui: string, hash: string, objets: [string, Obj][], options: Obj = {}, societe: Obj = {}) => {
  const moi = await a.personne(qui), e = await a.entreprise(moi.jeton, { societe: { name: 'Maison du Souk', activity: 'commerce', ...societe }, objets });
  const cles = async (collection: string) => (await e.lire()).filter((o) => o.collection === collection).map((o) => o.cle);
  return { ...await a.ouvrir(moi.jeton, e.ent, hash, options), ...e, moi, cles };
};
const liste = (p: Page) => p.locator('#di-l .di-x').allInnerTexts().then((l) => l.map((x) => net(x).replace(/à \d\d:\d\d/, 'à …')));
const fermee = (p: Page) => expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);

describe('revenir sur un import (1.390.500)', () => {
  it('le dernier import du catalogue est coché ; l\'achat qui s\'en sert se propose ; tout part d\'un coup, et « Annuler » le remet au serveur', async () => {
    const arts = importes(248);
    const { p, erreurs, photo, cles, cx } = await monter('leila', '#/catalogue', [YIWU, CLIENT, ...arts.map((x): [string, Obj] => ['catalog', x]), ['catalog', { id: 'livraison', label: 'Livraison', unit: 'u', unitPrice: 20, vatRate: 19 }], facture(arts), devis(arts[0] as Obj)]);
    await p.locator('#imp-catalogue').click();
    expect(await lu(p, '.imp-modele')).toBe('Pas encore de fichier ? Télécharger un modèle Excel à remplir Un import est mal parti ? Revenir dessus');
    await p.locator('#imp-revenir').click();
    await p.locator('#di-l').waitFor();
    expect(await liste(p)).toEqual(['248 articles hier à … · Lanterne 1, Plateau 1, Miroir 1…', 'L\'achat YT-88 de Yiwu Trade hier à … · 248 lignes, 3 720,00 USD']);
    expect(await p.locator('[data-di]').evaluateAll((l) => l.map((c) => (c as HTMLInputElement).checked))).toEqual([true, false]);
    // L'avertissement se lit avant le geste ; rien ne part tant que l'achat s'en sert.
    expect(net(await p.locator('#modal-root .modal').last().locator('p.muted').first().innerText())).toBe('Coche ce qui est mal entré : tout part d\'un coup, avec ce que tu y as changé depuis. Ce qui sert déjà ailleurs reste.');
    expect(await lu(p, '#di-bilan')).toBe('247 articles servent à l\'achat YT-88, qui reste. Le retirer aussi 1 article reste : Lanterne 1 : sur DEV-2026-012');
    expect([await p.locator('#di-ok').isDisabled(), await lu(p, '#di-ok')]).toEqual([true, 'Retirer']);
    await photo('fenetre');
    await p.getByRole('button', { name: 'Le retirer aussi', exact: true }).click();
    await expect.poll(() => lu(p, '#di-ok')).toBe('Retirer 1 achat et 247 articles');
    expect(await lu(p, '#di-bilan')).toBe('1 article reste : Lanterne 1 : sur DEV-2026-012');
    await p.locator('#di-ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toBe('1 achat et 247 articles retirés Annuler');
    // La fenêtre d'import est restée ouverte dessous, et la page derrière elle a suivi.
    expect(await p.locator('#imp-fichier').isVisible()).toBe(true);
    await expect.poll(() => lu(p, '#cat-tabs button >> nth=0')).toBe('Articles 2');
    await expect.poll(async () => [(await cles('catalog')).sort(), await cles('purchases')], { timeout: 20_000 }).toEqual([[arts[0]?.id, 'livraison'].sort(), []]);
    // Quinze secondes pour regretter : six ne suffisent pas à vérifier deux cent quarante-huit articles.
    expect(await p.locator('#toast .temps').getAttribute('style')).toBe('--toast-duree:15000ms');
    await p.locator('#toast-undo').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toBe('1 achat et 247 articles remis en place');
    await expect.poll(async () => [await cles('catalog'), await cles('purchases'), await cles('deleted')], { timeout: 20_000 }).toEqual([[...arts.map((x) => x.id), 'livraison'], ['p1'], []]);
    await expect.poll(() => lu(p, '#cat-tabs button >> nth=0')).toBe('Articles 249');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une facture importée avec ses articles : « Supprimer » emporte les deux, « Décoche ce que tu gardes » garde les articles', async () => {
    const { p, erreurs, photo, aller, cles, toast, cx } = await monter('karim', '#/achat/new/s1', [YIWU]);
    const saisir = async (numero: string, noms: string[]) => {
      await p.locator('#b-importer-lignes').click();
      await p.locator('#la-texte').fill([['Réf', 'Désignation', 'Qté', 'Prix'], ...noms.map((x, i) => [`${numero}-${i}`, x, '10', '1,50'])].map((r) => r.join('\t')).join('\n'));
      await p.locator('#la-ok:not([disabled])').click();
      await fermee(p);
      await p.locator('[name=number]').first().fill(numero);
      if (await p.locator('[name=exchangeRate]').count()) await p.locator('[name=exchangeRate]').first().fill('3,1');
      await p.locator('#save').click();
      await expect.poll(async () => (await cles('purchases')).length, { timeout: 20_000 }).toBeGreaterThan(0);
    };
    await saisir('YT-90', ['Lanterne', 'Plateau', 'Miroir', 'Théière']);
    await expect.poll(async () => (await cles('catalog')).length).toBe(4);
    const [achat] = await cles('purchases');
    const demander = async () => {
      await aller(`#/achat/${achat}`);
      await p.locator('#more-btn').click();
      await p.locator('.gestes-menu').getByText('Supprimer', { exact: true }).click();
      await p.locator('#di-l').waitFor();
    };
    await demander();
    expect(await lu(p, '#modal-root .modal h2')).toBe('Supprimer l\'achat YT-90 ?');
    expect(await lu(p, '#modal-root .modal p.muted')).toBe('4 articles sont entrés avec cette pièce. Décoche ce que tu gardes.');
    expect(await liste(p)).toEqual([expect.stringContaining('L\'achat YT-90 de Yiwu Trade'), expect.stringContaining('4 articles aujourd\'hui à …')]);
    expect(await lu(p, '#di-ok')).toBe('Supprimer 1 achat et 4 articles');
    await photo('supprimer');
    // Les articles décochés restent au catalogue ; la facture seule part.
    await p.locator('[data-di="1"]').uncheck();
    expect(await lu(p, '#di-ok')).toBe('Supprimer 1 achat');
    await p.locator('#di-ok').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achats');
    await expect.poll(async () => [(await cles('purchases')).length, (await cles('catalog')).length], { timeout: 20_000 }).toEqual([0, 4]);
    // « Annuler », depuis la page Achats : la facture revient dans la liste.
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await cles('purchases')).length, { timeout: 20_000 }).toBe(1);
    await expect.poll(async () => net(await p.locator('#view').innerText())).toContain('YT-90');
    await demander();
    await p.locator('#di-ok').click();
    expect(await toast()).toContain('1 achat et 4 articles retirés');
    await expect.poll(async () => [(await cles('purchases')).length, (await cles('catalog')).length], { timeout: 20_000 }).toEqual([0, 0]);
    // On recommence : le même tableau rentre comme la première fois.
    await aller('#/achat/new/s1');
    await saisir('YT-90', ['Lanterne', 'Plateau', 'Miroir', 'Théière']);
    await expect.poll(async () => [(await cles('purchases')).length, (await cles('catalog')).length], { timeout: 20_000 }).toEqual([1, 4]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('une facture sans articles à elle, ou sans réseau : la question ordinaire', async () => {
    const anciens = ['Lanterne', 'Plateau', 'Miroir'].map((label, i): Obj => ({ id: `art-${i}`, label, unit: 'u', unitPrice: 10, vatRate: 19 })), nes = importes(3);
    // Le poste ne garde rien : ce que l'on coupe est bien coupé.
    const { p, cx } = await monter('samia', '#/achat/p1', [YIWU, ...[...anciens, ...nes].map((x): [string, Obj] => ['catalog', x]), facture(anciens), facture(nes, { id: 'p2', number: 'YT-91' })], { serviceWorkers: 'block' });
    const question = async (q: Page) => {
      await q.locator('#more-btn').click();
      await q.locator('.gestes-menu').getByText('Supprimer', { exact: true }).click();
      await q.locator('#modal-root .modal').waitFor();
      return [net(await q.locator('#modal-root .modal').innerText()), await q.locator('#di-l').count()];
    };
    expect(await question(p)).toEqual([expect.stringMatching(/^Supprimer YT-88 \?/), 0]);
    // La fenêtre ne se charge pas : la suppression reste possible, sans elle.
    const q = await cx.newPage();
    await q.route(/\/defaire-import\.js/, (r) => r.abort());
    await q.goto(p.url().replace(/p1$/, 'p2'));
    expect(await question(q)).toEqual([expect.stringMatching(/^Supprimer YT-91 \?/), 0]);
    await cx.close();
  }, 90_000);

  it('réglé ou d\'un mois clôturé, l\'achat reste et garde ses articles : la fenêtre dit pourquoi', async () => {
    const payes = importes(3), clos = importes(3, HIER - 60_000), libres = importes(4, HIER - 120_000);
    const { p, erreurs, cles, photo, cx } = await monter('mouna', '#/parametres/sauvegardes', [YIWU, ...[...payes, ...clos, ...libres].map((x): [string, Obj] => ['catalog', x]),
      facture(payes, { payments: [{ id: uid(HIER + 9_000_000), date: jourDe(-1), amount: 45, method: 'virement' }] }), facture(clos, { id: 'p2', number: 'YT-70', date: jourDe(-200) }), ['accounts', { id: 'bq', name: 'BIAT', kind: 'banque', opening: 0, openingDate: jourDe(-300), isDefault: true }]], {}, {});
    await p.locator('#go-revenir').click();
    await p.locator('#di-l').waitFor();
    expect(await liste(p)).toEqual([expect.stringContaining('3 articles'), expect.stringContaining('3 articles'), expect.stringContaining('4 articles')]);
    // D'ici, rien n'est coché d'avance.
    expect([await p.locator('[data-di]:checked').count(), await lu(p, '#di-bilan'), await p.locator('#di-ok').isDisabled()]).toEqual([0, '', true]);
    await p.locator('[data-di="0"]').check();
    expect(await lu(p, '#di-bilan')).toBe('3 articles restent : Lanterne 1 : sur l\'achat YT-88 Plateau 1 : sur l\'achat YT-88 Miroir 1 : sur l\'achat YT-88');
    expect(await p.locator('[data-di-aussi]').count()).toBe(0);
    await p.locator('[data-di="1"]').check(); await p.locator('[data-di="2"]').check();
    await expect.poll(() => lu(p, '#di-ok')).toBe('Retirer 4 articles');
    await photo('restent');
    await p.locator('#di-ok').click();
    await expect.poll(async () => (await cles('catalog')).length, { timeout: 20_000 }).toBe(6);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('six cents articles partent en plusieurs envois, et le serveur n\'en garde aucun', async () => {
    const arts = importes(620);
    const { p, erreurs, cles, aller, cx } = await monter('youssef', '#/parametres/sauvegardes', arts.map((x): [string, Obj] => ['catalog', x]));
    await p.locator('#go-revenir').click();
    await p.locator('[data-di="0"]').check();
    expect(await lu(p, '#di-ok')).toBe('Retirer 620 articles');
    await p.locator('#di-ok').click();
    await expect.poll(async () => (await cles('catalog')).length, { timeout: 30_000 }).toBe(0);
    await p.locator('#go-revenir').click();
    await expect.poll(() => lu(p, '#di-rien')).toBe('Rien n\'est entré d\'un coup dans ton dossier : il n\'y a aucun import à reprendre.');
    expect(await p.locator('#di-ok').count()).toBe(0);
    await p.keyboard.press('Escape');
    // Un catalogue vide n'a pas d'import à reprendre : sa fenêtre d'import n'en parle pas.
    await aller('#/catalogue');
    await p.locator('#imp-catalogue').click();
    await p.locator('#imp-modele').waitFor();
    expect(await p.locator('#imp-revenir').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('les plus anciens se montrent d\'un clic, et une longue liste de ce qui reste se replie', async () => {
    const clients = Array.from({ length: 24 }, (_, i): [string, Obj] => ['clients', { id: uid(HIER - Math.floor(i / 3) * 86_400_000 + i), name: `Client ${i + 1}` }]);
    const pieces = clients.slice(0, 5).map(([, c], i): [string, Obj] => ['documents', { id: `d${i}`, type: 'devis', number: `DEV-2026-${100 + i}`, status: 'envoyé', date: jourDe(-1), dueDate: jourDe(29), clientId: c.id, currency: 'DT', lines: [{ label: 'Travaux', qty: 1, unit: '', unitPrice: 10, vatRate: 19 }], payments: [] }]);
    const { p, erreurs, cx } = await monter('selim', '#/clients', [...clients, ...pieces]);
    await p.locator('#imp-clients').click();
    await p.locator('#imp-revenir').click();
    await p.locator('#di-l').waitFor();
    expect([await p.locator('.di-x').count(), await lu(p, '#di-plus')]).toEqual([6, 'Voir les 2 plus anciens']);
    await p.locator('#di-plus').click();
    expect([await p.locator('.di-x').count(), await p.locator('#di-plus').count(), await p.evaluate(() => (document.activeElement as HTMLElement).dataset.di)]).toEqual([8, 0, '6']);
    // Ce qui était coché l'est resté. Trois raisons se lisent, cinq se replient.
    expect(await lu(p, '#di-bilan')).toBe('3 clients restent : Client 1 : sur DEV-2026-100 Client 2 : sur DEV-2026-101 Client 3 : sur DEV-2026-102');
    await p.locator('[data-di="1"]').check();
    expect([await lu(p, '#di-restent summary'), await p.locator('#di-restent li').first().isVisible(), await lu(p, '#di-ok')]).toEqual(['5 clients restent : voir pourquoi', false, 'Retirer 1 client']);
    await p.locator('#di-restent summary').click();
    expect(await p.locator('#di-restent li').count()).toBe(5);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('au téléphone, la fenêtre tient dans l\'écran, se touche, et la recherche y mène', async () => {
    const arts = importes(12);
    // Le nom d'une usine, sans une espace : il se coupe, la fenêtre ne s'élargit pas.
    Object.assign(arts[0] as Obj, { label: 'LanternePorteBougieVerreSouffléAnseLaitonHauteur42cmRéférenceYT1000' });
    const { p, erreurs, photo, cles, cx } = await monter('nour', '#/dashboard', [CLIENT, ...arts.map((x): [string, Obj] => ['catalog', x])], { ...TEL, viewport: { width: 320, height: 640 } });
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('revenir sur un import');
    await p.locator('#pal-res .res').first().tap();
    await p.locator('#di-l').waitFor();
    await p.locator('.di-x').first().tap();
    await expect.poll(() => lu(p, '#di-ok')).toBe('Retirer 12 articles');
    const mesures = await p.evaluate(() => { const b = (s: string) => (document.querySelector(s) as HTMLElement).getBoundingClientRect(); return { deborde: document.documentElement.scrollWidth - document.documentElement.clientWidth, dehors: Math.max(...[...document.querySelectorAll('.di-x *')].map((x) => x.getBoundingClientRect().right)) - b('.di-x').right, rangee: b('.di-x').height, ok: b('#di-ok').height, bas: b('#di-ok').bottom <= innerHeight }; });
    expect([mesures.deborde <= 0, mesures.dehors <= 0]).toEqual([true, true]);
    expect(Math.min(mesures.rangee, mesures.ok)).toBeGreaterThanOrEqual(44);
    expect(mesures.bas).toBe(true);
    await photo('telephone');
    await p.locator('#di-ok').tap();
    await expect.poll(async () => (await cles('catalog')).length, { timeout: 20_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('qui lit seulement ne voit aucune de ces portes ; le commercial ne retire que des clients', async () => {
    const gerante = await a.personne('gerante'), arts = importes(4), clients = [0, 1, 2].map((i): [string, Obj] => ['clients', { id: uid(HIER - 500_000 + i), name: `Client ${i + 1}` }]);
    const e = await a.entreprise(gerante.jeton, { societe: { name: 'Maison du Souk', activity: 'commerce' }, objets: [...clients, ...arts.map((x): [string, Obj] => ['catalog', x])] });
    const entrer = async (role: string) => {
      const x = await a.personne(role);
      await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [x.email, e.ent, [role]]);
      return a.ouvrir(x.jeton, e.ent, '#/parametres/sauvegardes');
    };
    const lecteur = await entrer('lecture');
    await lecteur.p.locator('#rg').waitFor();
    expect(await lecteur.p.locator('#go-revenir').count()).toBe(0);
    await lecteur.p.locator('#nav-search').click();
    await lecteur.p.locator('#pal-q').fill('revenir sur un import');
    await expect.poll(() => lecteur.p.locator('#pal-res').innerText()).not.toBe('');
    expect(await lecteur.p.locator('#pal-res').innerText()).not.toContain('Revenir sur un import');
    const commercial = await entrer('commercial');
    await commercial.p.locator('#go-revenir').click();
    await commercial.p.locator('#di-l').waitFor();
    expect(await liste(commercial.p)).toEqual(['3 clients hier à … · Client 1, Client 2, Client 3']);
    await lecteur.cx.close(); await commercial.cx.close();
  }, 90_000);
});
