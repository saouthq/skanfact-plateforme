// « Catalogue » (1.390.468 ; docs/catalogue.md) : sept colonnes de texte à l'ordinateur, une carte de quatre rangées par article au téléphone, et aucune image.
// Ce que la page tient désormais :
//   - un article se reconnaît à la même pastille que sa tuile à la caisse, et se lit au prix qu'on annonce ;
//   - ce qui demande un geste se compte et se montre d'un clic, par la règle de la page qui le liste ;
//   - ce qui n'a rien à dire ne se montre pas ; ce qu'on ne peut pas voir ou faire ne se propose pas ;
//   - un modèle devient un brouillon d'un clic ;
//   - au téléphone, une ligne dit le nom, le prix et ce qu'il reste.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, net } from './atelier-ventes.ts';
import { ARTICLES, monterQuincaillerie } from './atelier-catalogue.ts';

const a = atelier('catalogue-468');
const nombre = (t: string) => Math.round(Number(t.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.')) * 1000) / 1000;
const somme = (L: number[]) => Math.round(L.reduce((x, y) => x + y, 0) * 1000) / 1000;
const lu = async (p: Page, s: string) => net(await p.locator(s).first().innerText());
const textes = async (p: Page, s: string) => (await p.locator(s).allInnerTexts()).map(net);
const noms = (p: Page) => textes(p, '#list-wrap tbody .k-nom b');
const montrer = (p: Page) => textes(p, '#ca .segment [data-f]');
const membre = (qui: string, ent: string, roles: string[]) => a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [qui, ent, roles]);

describe('« Catalogue » (1.390.468)', () => {
  it('un article se reconnaît à la pastille de sa tuile, se lit au prix qu\'on annonce, et le pied compte toute la sélection', async () => {
    const e = await monterQuincaillerie(a, 'nadia'), v = await e.ouvrir(), { p } = v;
    await p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    // La laque : 24,900 HT à 19 % font 29,631 ; coût moyen 16,400, il en reste 8,500 par pot, 34,1 % du prix.
    expect(await lu(p, '#list-wrap tr[data-ouvrir=pe-laque]')).toBe('LB Laque brillante bleu nuit 1 L Peinture · 6191234500024 29,631 / pot 24,900 HT · TVA 19 % 16,400 8,500 34,1 % du prix 9 pots');
    expect(await lu(p, '#list-wrap tr[data-ouvrir=el-inter] .k-marge')).toBe('− 0,200 à perte');
    expect(await lu(p, '#list-wrap tr[data-ouvrir=ja-lampe] .k-prix')).toBe('sans prix à donner avant de le vendre');
    expect(await lu(p, '#list-wrap tr[data-ouvrir=ki-evier] .k-stock')).toBe('7 possibles kit de 3 composants');
    expect((await textes(p, '#list-wrap thead th')).map((x) => x.replace(/[⇅↑↓]/g, '').trim())).toEqual(['Article', 'Prix TTC', 'Coût HT', 'Marge', 'Stock', 'Actions']);
    // Vingt-cinq lignes affichées, et un pied qui porte sur les trente-cinq : la valeur est celle de la page Stock.
    expect([await p.locator('#list-wrap tbody tr').count(), await lu(p, '#list-wrap .pied-t')]).toEqual([25, '35 articles 32 suivis en stock']);
    const valeur = nombre(await lu(p, '[data-pied=stock] b'));
    const marge = ARTICLES.filter((x) => x[4] > 0 && x[5] > 0).map((x) => [x[4], x[5]]).concat([[112, 75.6]]);
    expect(await lu(p, '#list-wrap tfoot .k-marge')).toBe(`${String(Math.round(somme(marge.map(([x = 0, c = 0]) => x - c)) / somme(marge.map(([x = 0]) => x)) * 1000) / 10).replace('.', ',')} % en moyenne`);
    // Trié par le prix : le plus cher d'abord, puis le suivant.
    await p.locator('#list-wrap th[data-sort=price]').click();
    expect((await noms(p)).slice(0, 2)).toEqual(['Chauffe-eau électrique 50 L', 'Câble 3G2,5 mm² (couronne de 100 m)']);
    await v.photo('page');
    // Les pastilles et les prix de la page, relus sur les tuiles de la caisse.
    const pastille = (s: string) => p.locator(s).evaluate((x) => [(x as HTMLElement).innerText.trim(), (x as HTMLElement).style.getPropertyValue('--teinte')]);
    const choisis = ['pe-facade', 'el-cable', 'vi-boulon', 'se-pose'], ici: unknown[] = [];
    await p.locator('#list-wrap select[data-pg=size]').selectOption('50');
    for (const id of choisis) ici.push([await pastille(`#list-wrap tr[data-ouvrir=${id}] .kt-img`), nombre(await lu(p, `#list-wrap tr[data-ouvrir=${id}] .k-prix b`))]);
    // La couleur est celle de la famille : deux peintures ont la même, un câble une autre.
    const couleurs = await Promise.all(['pe-facade', 'pe-laque', 'el-cable'].map(async (id) => (await pastille(`#list-wrap tr[data-ouvrir=${id}] .kt-img`))[1]));
    expect([couleurs[0] === couleurs[1], couleurs[0] === couleurs[2]]).toEqual([true, false]);
    expect((await a.api('POST', `/entreprises/${e.ent}/caisse/ouvrir`, e.moi.jeton, { fond: '0' })).statut).toBe(200);
    await v.aller('#/caisse');
    await p.locator('#cs-articles .cs-art').first().waitFor({ timeout: 20_000 });
    const la: unknown[] = [];
    for (const id of choisis) la.push([await pastille(`#cs-articles [data-art=${id}] .ct-pastille`), nombre((await lu(p, `#cs-articles [data-art=${id}] .cs-art-prix`)).replace('DT', ''))]);
    expect(ici).toEqual(la);
    // La valeur du stock, à la page Stock, compte aussi l'article archivé qui en garde : 36,000.
    await v.aller('#/catalogue');
    await p.locator('#ca .segment [data-f=archives]').click();
    const archive = nombre(await lu(p, '[data-pied=stock] b'));
    await v.aller('#/stock');
    await p.locator('#st-resume .mg-chiffre').first().waitFor({ timeout: 20_000 });
    expect([archive, nombre((await lu(p, '#st-resume .mg-chiffre b')).replace('DT', ''))]).toEqual([36, somme([valeur, archive])]);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('ce qui demande un geste se compte et se montre d\'un clic, une famille aussi, et la recherche lit les deux', async () => {
    const e = await monterQuincaillerie(a, 'karim'), v = await e.ouvrir(), { p } = v;
    await p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    expect(await montrer(p)).toEqual(['Tous', 'Sans prix 1', 'À perte 1', 'À recommander 3', 'Archivés 2']);
    expect(await textes(p, '#cat-familles-l [data-fam]')).toEqual(['Toutes les familles', 'Électricité 6', 'Jardin 3', 'Outillage 6', 'Peinture 6', 'Plomberie 7', 'Visserie 5', 'Sans famille 2']);
    // Ce que la page relit du dossier : rien, tant qu'on ne fait que chercher et choisir (à huit mille articles, chaque lettre attendait).
    await p.evaluate(() => { const w = window as unknown as { SkanCore: Record<string, (...x: unknown[]) => unknown>; relus: number }, f = w.SkanCore['coutDeLArticle']; w.relus = 0; w.SkanCore['coutDeLArticle'] = (...x) => { w.relus++; return f?.(...x); }; });
    const relus = () => p.evaluate(() => (window as unknown as { relus: number }).relus);
    const choisir = async (f: string) => { await p.locator(`#ca .segment [data-f="${f}"]`).click(); };
    await choisir('perte');
    expect([await noms(p), await lu(p, '#f-note')]).toEqual([['Interrupteur va-et-vient'], '1 sur 35 articles']);
    await choisir('sansprix');
    expect(await noms(p)).toEqual(['Lampe solaire de jardin']);
    // Un second clic remet tout.
    await choisir('sansprix');
    expect(await lu(p, '#f-note')).toBe('35 articles');
    // « À recommander » : les articles des alertes du Stock, et pas un autre.
    await choisir('bas');
    const bas = await noms(p);
    expect(bas).toEqual(['Câble 3G2,5 mm² (couronne de 100 m)', 'Chauffe-eau électrique 50 L', 'Équerre d\'assemblage 50 mm']);
    expect(await textes(p, '#list-wrap .k-stock')).toEqual(['3 sous le seuil', '2 sous le seuil', '0 sous le seuil', expect.stringContaining('valeur, au coût moyen')]);
    await choisir('archives');
    expect(await noms(p)).toEqual(['Meuleuse 115 mm', 'Peinture glycéro 5 L']);
    await choisir('');
    // Une famille, puis un mot : ce qu'on tape se cherche dans la famille choisie, et la famille se cherche aussi.
    await p.locator('#cat-familles-l [data-fam="=Peinture"]').click();
    expect([(await noms(p)).length, await lu(p, '#list-wrap .pied-t')]).toEqual([6, '6 articles 6 suivis en stock']);
    await p.locator('#q').pressSequentially('rou');
    await expect.poll(() => noms(p)).toEqual(['Rouleau laine 18 cm']);
    expect([await p.locator('#q').inputValue(), await p.evaluate(() => document.activeElement?.id)]).toEqual(['rou', 'q']);
    await p.locator('#cat-familles-l [data-fam="*"]').click();
    await p.locator('#q').fill('visserie');
    await expect.poll(() => noms(p)).toHaveLength(5);
    await p.locator('#q').fill('grue');
    await expect.poll(() => lu(p, '#list-wrap .vide-f b')).toBe('Rien ne correspond à « grue »');
    await p.locator('#reset-f').click();
    expect([await lu(p, '#f-note'), await relus()]).toEqual(['35 articles', 0]);
    // « Guide-moi » mène à l'article de cette page, qui explique chacun de ces mots.
    const mots = (await montrer(p)).slice(1, 4).map((x) => x.replace(/ \d+$/, ''));
    await p.locator('#cat-head .guide-moi, #guide-moi').first().click();
    await p.locator('.row-menu').getByText('Ton catalogue : ce que tu vends, et à quel prix').click();
    await expect.poll(() => v.vue(), { timeout: 15_000 }).toContain('Ce qui demande un geste');
    const aide = await v.vue();
    for (const x of mots) expect([x, aide.includes(`${x} : `)]).toEqual([x, true]);
    await v.aller('#/stock');
    await p.locator('#st-tabs button[data-tab=alertes]').click();
    await expect.poll(() => p.locator('#st-body').innerText().then(net), { timeout: 10_000 }).toContain('Câble 3G2,5');
    const alertes = await p.locator('#st-body').innerText();
    for (const [, nom] of ARTICLES) expect([nom, alertes.includes(nom)]).toEqual([nom, bas.includes(nom)]);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('ce qui n\'a rien à dire ne se montre pas : une entreprise de services, un magasinier, quelqu\'un qui ne fait que lire', async () => {
    const entetes = async (p: Page) => (await textes(p, '#list-wrap thead th')).map((x) => x.replace(/[⇅↑↓]/g, '').trim());
    const s = await monterQuincaillerie(a, 'ines', { societe: { name: 'Cabinet Ines Conseil', activity: 'conseil', modules: [] }, articles: [['au-jour', 'Audit, la journée', '', '', 450, 0, 'jour', null], ['fo-jour', 'Formation sur place', '', '', 380, 0, 'jour', null]], nu: true });
    const v = await s.ouvrir(), { p } = v;
    await p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    expect([await entetes(p), await p.locator('#ca .segment, #cat-familles-l, #ca .t-puces').count()]).toEqual([['Prestation', 'Prix HT', 'Actions'], 0]);
    expect([await lu(p, '#list-wrap tr[data-ouvrir=au-jour]'), await lu(p, '#list-wrap tfoot')]).toEqual(['AJ Audit, la journée 450,000 / jour 535,500 TTC · TVA 19 %', '2 prestations']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();

    const e = await monterQuincaillerie(a, 'salma'), hela = await a.personne('hela'), anis = await a.personne('anis');
    await membre(hela.email, e.ent, ['magasinier']); await membre(anis.email, e.ent, ['lecture']);
    // Le magasinier : ni coût, ni marge, ni valeur, ni « À perte » ; le stock et les prix, oui.
    const m = await e.ouvrir('#/catalogue', {}, hela.jeton);
    await m.p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    expect([await entetes(m.p), await montrer(m.p), await lu(m.p, '#list-wrap tfoot')]).toEqual([['Article', 'Prix TTC', 'Stock', 'Actions'], ['Tous', 'Sans prix 1', 'À recommander 3', 'Archivés 2'], '35 articles 32 suivis en stock']);
    expect(m.erreurs).toEqual([]);
    await m.cx.close();
    // Qui ne fait que lire : rien à créer, rien à archiver.
    const l = await e.ouvrir('#/catalogue', {}, anis.jeton);
    await l.p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    expect(await l.p.locator('#new, #imp-catalogue').count()).toBe(0);
    await l.p.locator('#list-wrap [data-rowmenu=pe-laque]').click();
    await expect.poll(() => l.p.locator('.row-menu').count()).toBe(1);
    expect(await lu(l.p, '.row-menu')).not.toMatch(/Archiver/);
    expect(l.erreurs).toEqual([]);
    await l.cx.close();
  }, 180_000);

  it('un modèle devient un brouillon d\'un clic, à son total ; un texte s\'ouvre ; au-delà de huit, une recherche', async () => {
    const e = await monterQuincaillerie(a, 'youssef', { objets: Array.from({ length: 6 }, (_, i): [string, Record<string, unknown>] => ['templates', { id: `n${i}`, name: `Modèle ${i + 1}`, type: 'facture', subject: '', lines: [], discountRate: 0, notes: 'À relire' }]) });
    const v = await e.ouvrir(), { p } = v;
    await p.locator('#cat-tabs [data-tab=modeles]').click();
    // 104,750 × 4 + 18,500 × 6 + 7,900 × 3 + 3,200 × 5 = 569,700, moins 5 % : 541,215.
    expect(await lu(p, '#tpl-wrap tr[data-modele=t2]')).toBe('Peinture d\'un appartement Fournitures pour 80 m² Peinture façade blanche 15 L, Enduit de lissage 5 kg, Rouleau laine 18 cm et 1 autre 541,215 remise de 5 % déduite Nouveau devis');
    expect(await lu(p, '#tpl-wrap tr[data-modele=n0]')).toBe('Modèle 1 Facture l\'objet et les notes seulement — Nouvelle facture');
    await v.photo('modeles');
    await p.locator('#tpl-q').pressSequentially('salle');
    await expect.poll(() => textes(p, '#tpl-wrap tbody .k-nom b')).toEqual(['Rénovation salle de bain']);
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('tpl-q');
    await p.locator('#tpl-q').fill('');
    await p.locator('#cat-tabs [data-tab=textes]').click();
    expect([await p.locator('#snip-q').count(), await textes(p, '#snip-wrap tbody .k-nom b')]).toEqual([0, ['Garantie outillage', 'Retour des marchandises']]);
    await p.locator('#snip-wrap tr[data-texte=s1]').click();
    await expect.poll(() => p.locator('#modal-root .modal textarea[name=text]').inputValue()).toMatch(/^L'outillage électrique est garanti douze mois/);
    await p.keyboard.press('Escape');
    await p.locator('#cat-tabs [data-tab=modeles]').click();
    await p.locator('#tpl-wrap [data-reprendre=t2]').click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toContain('#/doc/');
    await expect.poll(() => p.locator('#totals').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toContain('541,215');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('au téléphone, une ligne dit le nom, le prix et ce qu\'il reste ; rien ne dépasse, et ce qui demande un geste se touche', async () => {
    const e = await monterQuincaillerie(a, 'leila'), v = await e.ouvrir('#/catalogue', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), { p } = v;
    await p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    expect(await lu(p, '#list-wrap tr[data-ouvrir=pe-laque]')).toBe('LB Laque brillante bleu nuit 1 L Peinture · 6191234500024 29,631 / pot 9 pots');
    const mesure = () => p.evaluate(() => {
      const large = document.documentElement.clientWidth;
      const hors = [...document.querySelectorAll('#ca tbody td, #ca tfoot td, #ca .cherche')].filter((x) => x.getBoundingClientRect().right > large + 0.5).length;
      return [document.documentElement.scrollWidth - large, hors];
    });
    expect(await mesure()).toEqual([0, 0]);
    // Vingt-cinq articles en moins de quatre écrans (la page en faisait presque huit).
    expect(await p.evaluate(() => Math.max(document.documentElement.scrollHeight, document.querySelector('#view')?.scrollHeight ?? 0))).toBeLessThan(844 * 4);
    const petits = await p.locator('#ca button:visible, #ca input:visible, #list-wrap tbody tr').evaluateAll((L) => L.map((x) => [(x as HTMLElement).innerText.slice(0, 30), Math.round(x.getBoundingClientRect().height)] as const).filter(([, h]) => h < 40).map(([t]) => t));
    expect(petits).toEqual([]);
    expect(await p.locator('#ca .segment:visible').count()).toBe(0);
    await v.photo('telephone');
    await p.locator('#ca .t-puces [data-f=bas]').tap();
    await expect.poll(() => noms(p)).toEqual(['Câble 3G2,5 mm² (couronne de 100 m)', 'Chauffe-eau électrique 50 L', 'Équerre d\'assemblage 50 mm']);
    for (const t of ['modeles', 'textes']) { await p.locator(`#cat-tabs [data-tab=${t}]`).tap(); expect([t, ...(await mesure())]).toEqual([t, 0, 0]); }
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
    // Sur une tablette, le tableau tient, et le coût laisse sa place à la marge.
    const t = await e.ouvrir('#/catalogue', { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true });
    await t.p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    expect(await t.p.locator('#list-wrap .lf-tab').evaluate((x) => x.scrollWidth - x.clientWidth)).toBe(0);
    expect([await t.p.locator('#list-wrap tbody .k-cout:visible').count(), await t.p.locator('#list-wrap tbody .k-marge:visible').count()]).toEqual([0, 25]);
    await t.cx.close();
  }, 180_000);

  it('au clavier comme aux Clients ; une photo prend la place des initiales, chez toute l\'équipe ; celle qui ne vient pas ne se redemande pas', async () => {
    const e = await monterQuincaillerie(a, 'rim'), carre = (c: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="${c}"/></svg>`;
    await e.photographier({ 'el-led': carre('#d22'), 'pe-laque': carre('#22d') });
    const demandes: string[] = [], suivre = { avant: async (p: Page) => { p.on('request', (r) => { if (r.url().includes('/catalogue/photos')) demandes.push(r.url()); }); } };
    const v = await e.ouvrir('#/catalogue', suivre), { p } = v;
    await expect.poll(() => p.locator('#list-wrap .kt-img img').count(), { timeout: 20_000 }).toBe(2);
    expect(await p.locator('#list-wrap tr[data-ouvrir=el-led] .kt-img img').evaluate((x) => { const i = x as HTMLImageElement, c = document.createElement('canvas'); c.width = 1; c.height = 1; const g = c.getContext('2d') as CanvasRenderingContext2D; g.drawImage(i, 0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [(d[0] ?? 0) > 150, (d[2] ?? 0) < 100]; })).toEqual([true, true]);
    const avant = demandes.length;
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
    expect(await p.locator('#list-wrap tr.kb').getAttribute('data-ouvrir')).toBe('vi-boulon');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#modal-root .modal input[name=label]').inputValue()).toBe('Boulon M10 × 60');
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await p.keyboard.press('/');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('q');
    // Chercher redessine la liste : la photo déjà lue ne se redemande pas.
    await p.keyboard.type('ampoule');
    await expect.poll(() => noms(p)).toEqual(['Ampoule LED 9 W E27']);
    await expect.poll(() => p.locator('#list-wrap .kt-img img').count()).toBe(1);
    expect(demandes.length).toBe(avant);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
    // (1.390.482) Une commerciale qui ne voit pas la caisse les voit aussi : elles suivaient le droit de la caisse, et personne ne les avait en production.
    const amel = await a.personne('amel');
    await membre(amel.email, e.ent, ['commercial']);
    const c0 = await e.ouvrir('#/catalogue', suivre, amel.jeton);
    await expect.poll(() => c0.p.locator('#list-wrap .kt-img img').count(), { timeout: 20_000 }).toBe(2);
    await c0.cx.close();
    // Le serveur qui n'en rend aucune : les initiales tiennent la place, et la demande ne se répète pas.
    demandes.length = 0;
    const c = await e.ouvrir('#/catalogue', { avant: async (p) => { await suivre.avant(p); await p.route('**/catalogue/photos*', (r) => r.fulfill({ json: { photos: [] } })); } }, amel.jeton);
    await c.p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    await c.p.waitForTimeout(800);
    expect([await c.p.locator('#list-wrap .kt-img img').count(), await lu(c.p, '#list-wrap tr[data-ouvrir=el-led] .kt-img')]).toEqual([0, 'AL']);
    const fois = demandes.length;
    expect(fois).toBe(1);
    await c.p.locator('#q').fill('ampoule');
    await expect.poll(() => noms(c.p)).toEqual(['Ampoule LED 9 W E27']);
    await c.p.waitForTimeout(400);
    expect(demandes.length).toBe(fois);
    expect(c.erreurs).toEqual([]);
    await c.cx.close();
  }, 180_000);
});
