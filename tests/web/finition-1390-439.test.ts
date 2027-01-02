// (1.390.439, affichage au téléphone et à la tablette, constats 29 à 36) Les finitions : un bouton « ⋯ » seul sur sa rangée, deux étiquettes à
// deux hauteurs, « DT » tombé sous son montant, un nom coupé lettre à lettre, « Annuler » repoussé au-dessus du bouton vert, un graphique
// écrit en lettres de quatre points. Rien de cela n'empêchait de travailler ; tout cela faisait douter du reste.
//
// L'essai mesure ce qui se VOIT (la place du texte dans sa case, la rangée d'un bouton), à plusieurs largeurs, jamais une règle de style.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { immobile, jour, monterTelephone, ORDINATEUR, type Artisan, type Ecran } from './outils-telephone.ts';

const ecran = (largeur: number): Ecran => ({ largeur, hauteur: largeur < 760 ? 740 : 1180, doigt: true });

/** Les textes qui sortent de leur case : chaque élément nommé, comparé à la case qui le tient ; et ceux qui se coupent en deux lignes. */
const deborde = ([quoi, uneLigne]: [string, boolean]) => {
  const dit: string[] = []; let vus = 0;
  for (const e of document.querySelectorAll<HTMLElement>(quoi)) {
    // Sa case, et tout ce qui la porte jusqu'au panneau : un montant d'un trait élargit sa propre case, c'est la carte qu'il traverse.
    const b = { left: -1e6, right: 1e6 };
    for (let x: HTMLElement | null = e; x && x.id !== 'view'; x = x.parentElement) { const r = x.getBoundingClientRect(); if (getComputedStyle(x).display === 'contents' || !r.width) continue; b.left = Math.max(b.left, r.left); b.right = Math.min(b.right, r.right); if (x.matches('.panel')) break; }
    if (!e.getBoundingClientRect().width || !e.offsetParent || !(e.textContent ?? '').trim()) continue;
    vus++;
    const r = document.createRange(); r.selectNodeContents(e);
    const l = [...r.getClientRects()].filter((x) => x.width > 0), nom = (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (l.some((x) => x.right > b.right + 1.5 || x.left < b.left - 1.5)) dit.push(`« ${nom} » sort de sa case`);
    if (uneLigne && Math.max(...l.map((x) => x.bottom)) - Math.min(...l.map((x) => x.top)) > parseInt(getComputedStyle(e).fontSize, 10) * 1.9) dit.push(`« ${nom} » sur deux lignes`);
  }
  return vus ? dit : [`rien à mesurer : ${quoi}`];
};
/** Les rangées de boutons d'une tête de page : chacune, le nombre de boutons, et s'il n'y reste qu'un petit bouton sans mot. */
const rangees = (tete: string) => {
  const l = [...document.querySelectorAll<HTMLElement>(`${tete} :is(.btn, .guide-moi)`)].filter((e) => e.offsetParent && e.getBoundingClientRect().width > 0 && !e.closest('.more-list'))
    .map((e) => { const r = e.getBoundingClientRect(); return { haut: r.top, bas: r.bottom, mot: (e.innerText || '').trim() || (e.matches('.guide-moi') ? 'Guide-moi' : '') }; });
  const r: Array<typeof l> = [];
  for (const b of l.sort((x, y) => x.haut - y.haut)) { const d = r.at(-1); if (d?.some((x) => b.haut < x.bas - 8)) d.push(b); else r.push([b]); }
  return { boutons: l.length, seuls: r.filter((x) => x.length === 1 && !x[0]?.mot).length };
};

describe('les finitions du téléphone et de la tablette', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>; let a: Artisan;
  let cab: { jeton: string; cabinet: string; code: string };
  const CLIENT = { id: 'c-long', name: 'Société Méditerranéenne de Matériaux de Construction', email: 'comptabilite.fournisseurs@societe-mediterraneenne-materiaux.com.tn', phone: '71 234 567' };
  const HOTEL = { id: 'c-2', name: 'Hôtel Les Palmiers', phone: '98 123 456', email: 'contact@palmiers.tn' };
  const LIGNE = { label: 'Ciment gris 50 kg, livraison sur chantier', qty: 10, unit: 'sac', unitPrice: 100, vatRate: 19 };
  beforeAll(async () => {
    t = await monterTelephone('finition-439');
    const an = jour().slice(0, 4), devis = { discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: [{ ...LIGNE, unitPrice: 1250 }] };
    // Deux comptes ouverts depuis soixante jours : ouverts au 1er janvier, ils n'ont pas de courbe à montrer ce jour-là.
    a = await t.artisan([['clients', CLIENT], ['clients', HOTEL], ['suppliers', { id: 's-long', name: 'Les Grands Moulins et Ciments de Bizerte et du Nord' }], ['depots', { id: 'dep-sfax', nom: 'Sfax' }],
      ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 200, openingDate: jour(-60) }], ['accounts', { id: 'k-bq', name: 'Banque BIAT', kind: 'banque', opening: 2412500, openingDate: jour(-60) }],
      ['catalog', { id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 25, purchasePrice: 18, vatRate: 19, tracked: true, initialQty: 1000 }],
      ['purchases', { id: 'p-1', kind: 'facture', number: `CIM-${an}-004571`, supplierId: 's-long', date: jour(), createdAt: 1, payments: [], lines: [{ label: 'Ciment en vrac', qty: 1200, unitPrice: 18, vatRate: 19, itemId: 'ciment', destination: 'stock' }] }],
      ['documents', { ...devis, id: 'dv-1', type: 'devis', number: `DEV-${an}-001`, status: 'envoyé', date: jour(), clientId: CLIENT.id, createdAt: 3, subject: 'Fourniture du chantier du port' }],
      ['documents', { ...devis, id: 'dv-2', type: 'devis', number: `DEV-${an}-002`, status: 'accepté', date: jour(-3), clientId: HOTEL.id, createdAt: 6, subject: '' }],
      ['employees', { id: 'e-1', name: 'Mohamed Aziz Ben Abdallah', firstName: 'Mohamed Aziz', lastName: 'Ben Abdallah', grossSalary: 1450, hireDate: '2025-01-15' }]]);
    await t.emettre(a, { id: 'f-1', type: 'facture', date: jour(), clientId: CLIENT.id, lines: [LIGNE] }, CLIENT, '1190.000');
    await t.emettre(a, { id: 'f-2', type: 'facture', date: jour(-40), dueDate: jour(-10), clientId: HOTEL.id, lines: [{ ...LIGNE, unitPrice: 12500 }] }, HOTEL, '148750.000');
    await t.regler(a, 'f-2', 500);
    cab = await t.comptable(a, true, ['comptabilite', 'declarations', 'paie']);
    await t.api('POST', `/entreprises/${a.ent}/caisse/ouvrir`, a.jeton, { fond: '50' });
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  const aller = async (p: Page, h: string, pret: string) => {
    await p.evaluate((x) => { location.hash = x; }, h);
    await p.locator(pret).filter({ visible: true }).first().waitFor({ timeout: 20_000 });
    await t.plusTard(p);
    await p.evaluate(async () => { await document.fonts.ready; document.querySelectorAll('.guide-appel').forEach((e) => { e.remove(); }); await new Promise((ok) => { requestAnimationFrame(() => { requestAnimationFrame(ok); }); }); });
  };
  const cabinet = async (e: Ecran, h: string) => {
    const cx = await t.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}${h}`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    return { cx, p, erreurs };
  };

  it('en tête de page, « ⋯ » ne prend jamais une rangée à lui seul', async () => {
    const vu: string[] = [];
    for (const l of [390, 320, 820]) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/stock', ecran(l));
      for (const [h, tete, pret] of [['#/stock', '#st-head', '#st-adj'], ['#/paie', '#p-head', '#p-tabs'], ['#/achat/p-1', '#view .ed-tete', '#ac-modifier']] as const) {
        await aller(p, h, `${pret}`);
        const x = await p.evaluate(rangees, tete);
        if (x.boutons < 2 || x.seuls) vu.push(`${h} à ${l} : ${x.boutons} boutons, ${x.seuls} seul`);
      }
      // À la tablette, la tête du Stock tient sur une rangée : les gestes rares sont sous « ⋯ », et le transfert y est.
      if (l === 820) {
        await aller(p, '#/stock', '#st-adj');
        expect(await p.locator('#st-transfert').isVisible()).toBe(false);
        await p.locator('#st-plus').tap();
        await p.locator('[data-geste-de="st-transfert"]').filter({ visible: true }).waitFor();
      }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    // Sans cabinet relié, la Paie n'a que « ⋯ » et « Guide-moi » au téléphone : ils partagent une rangée, à côté du titre.
    const seule = await t.artisan([['employees', { id: 'e-9', name: 'Sana Gharbi', firstName: 'Sana', lastName: 'Gharbi', grossSalary: 1200, hireDate: '2025-01-15' }]]);
    const s = await t.ouvrir(seule, '#/paie', ecran(390));
    await s.p.locator('#p-tabs').waitFor({ timeout: 20_000 });
    const tete = await s.p.evaluate(rangees, '#p-head');
    if (tete.boutons !== 2 || tete.seuls) vu.push(`#/paie sans cabinet : ${tete.boutons} boutons, ${tete.seuls} seul`);
    await s.cx.close();
    const d = `#/dossier/${a.ent}`, { cx, p, erreurs } = await cabinet(ecran(390), `${d}/comptabilite/journal/${jour().slice(0, 4)}`);
    await p.locator('.cp-tete .cp-menu').waitFor({ timeout: 20_000 });
    // La page se redessine quand le mois arrive : le bouton mesuré à cet instant n'a plus de boîte.
    await expect.poll(async () => (await p.locator('.cp-tete .cp-menu').boundingBox())?.width ?? 999, { timeout: 10_000 }).toBeLessThan(60);
    expect(erreurs).toEqual([]);
    await cx.close();
    expect(vu).toEqual([]);
  }, 240_000);

  it('un montant tient dans sa case avec son « DT », et rien ne passe sur la colonne d\'à côté', async () => {
    const vu: string[] = [];
    const lire = async (p: Page, ou: string, quoi: string, uneLigne: boolean) => { for (const x of await p.evaluate(deborde, [quoi, uneLigne] as [string, boolean])) vu.push(`${ou} : ${x}`); };
    // Les livres complets (grand livre, balance, états financiers) s'ajoutent d'un geste, à l'ordinateur.
    const bureau = await t.ouvrir(a, '#/compta', { largeur: 1280, hauteur: 800, doigt: false });
    await bureau.p.locator('#c-tabs [data-tab="livres"]').click();
    await bureau.p.locator('#c-plus').click();
    await bureau.p.locator('#modal-root .modal').last().getByRole('button', { name: 'Les ajouter', exact: true }).click();
    await bureau.p.locator('#c-sous [data-tab="balance"]').waitFor({ timeout: 10_000 });
    await expect.poll(async () => JSON.stringify(await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)), { timeout: 15_000 }).toContain('compta.livres');
    await bureau.cx.close();
    for (const l of [320, 390, 768, 820, 1180, 1280, 1440]) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/tresorerie', l > 1200 ? { largeur: l, hauteur: 800, doigt: false } : ecran(l));
      await aller(p, '#/tresorerie', '.tr-c-solde');
      await lire(p, `Trésorerie à ${l}`, '.lf.tr .tr-c-solde > b', true);
      // La carte d'un compte tient dans le panneau, et sa courbe dans la carte.
      vu.push(...(await p.locator('.lf.tr .tr-c-solde').evaluateAll((es) => es.map((e) => {
        const c = (e.closest('.tr-compte') as HTMLElement).getBoundingClientRect(), pan = (e.closest('.tr-cartes') as HTMLElement).getBoundingClientRect(), s = e.querySelector('.tr-spark')?.getBoundingClientRect();
        return !s ? 'courbe absente' : s.right > c.right + 1 || c.right > pan.right + 1 ? `courbe hors de la carte de ${Math.round(Math.max(s.right - c.right, c.right - pan.right))}` : '';
      }))).filter(Boolean).map((x) => `Trésorerie à ${l} : ${x}`));
      await aller(p, '#/achat/p-1', '#view .pay-grid .v');
      await lire(p, `Achat à ${l}`, '#view .editor .pay-grid .v', true);
      for (const h of ['#/stock', '#/tresorerie']) { await aller(p, h, '#view .mg-chiffre b'); await lire(p, `${h} à ${l}`, '#view .mg-chiffre b', true); }
      // Le nom garde au moins 19 % de la table (la colonne des documents dit « 1 facture en un an » ou « rien depuis un an » : elle ne change plus de largeur en janvier).
      if (l > 760) { await aller(p, '#/clients', '.lc-table'); await lire(p, `Clients à ${l}`, '.lc table.lc-table :is(tbody, tfoot) td:not(.cl, .ct, .actions)', false); const n = await p.locator('.lc-table td.cl').first().evaluate((e) => e.getBoundingClientRect().width / (e.closest('table') as HTMLElement).getBoundingClientRect().width); if (await p.locator('.lc-table td.ct').first().isVisible() !== l > 1240) vu.push(`Clients à ${l} : le contact ${l > 1240 ? 'a disparu' : 'prend la place des montants'}`); if (n < .19) vu.push(`le nom d'un client à ${l} : ${Math.round(n * 100)} % de la table`); if (process.env.PHO) await p.screenshot({ path: `${process.env.PHO}/cl-${l}.png` }); }
      else {
        await aller(p, '#/compta', '#c-tabs');
        await p.locator('#c-tabs [data-tab="livres"]').tap();
        await p.locator('#c-sous [data-tab="ecritures"]').tap();
        // (1.390.480) Le mois des pièces du jour : les premiers jours d'un mois, les livres s'ouvrent sur celui d'avant, à déclarer.
        await p.locator('#c-year').selectOption(jour().slice(0, 4));
        await p.locator('#c-month').selectOption(jour().slice(5, 7));
        await p.locator('#ecr-t tfoot td.nw').first().waitFor({ timeout: 10_000 });
        await lire(p, `Livre-journal à ${l}`, '#ecr-t :is(.ecr-l, tfoot) td.r', true);
        expect(await p.locator('#ecr-od-demander').evaluate((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= document.documentElement.clientWidth; })).toBe(true);
        // Les livres complets gardent leurs chiffres en grille : un par ligne au téléphone.
        await p.locator('#c-sous [data-tab="balance"]').tap();
        await p.locator('#c-body .pay-grid .v').first().waitFor({ timeout: 10_000 });
        await lire(p, `Balance à ${l}`, '#c-body .pay-grid .v', true);
      }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(vu).toEqual([]);
  }, 300_000);

  it('la carte d\'un devis : le client sur toute la largeur, le montant en face du statut, le total sur sa ligne', async () => {
    for (const l of [390, 320]) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/devis', ecran(l));
      await p.locator('table.ld-table > tbody > tr[data-id], table.ld-table > tbody > tr:not(.mois)').first().waitFor({ timeout: 20_000 });
      const v = await p.locator('table.ld-table').evaluate((tb) => {
        const de = (e: Element | null) => { const r = (e as HTMLElement).getBoundingClientRect(); return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right, large: r.width }; };
        const ligne = [...tb.querySelectorAll('tbody > tr:not(.mois)')].find((x) => (x.textContent ?? '').includes('Méditerranéenne')) as HTMLElement, pied = tb.querySelector('tfoot td.r.nw, tfoot td.r') as HTMLElement;
        const n = document.createRange(); n.selectNodeContents(pied); const morceaux = [...n.getClientRects()].filter((x) => x.width > 0);
        return { vides: [...tb.querySelectorAll('tbody td')].filter((x) => (x.textContent ?? '').trim() === '—' && x.checkVisibility({ visibilityProperty: true })).length, carte: de(ligne), cl: de(ligne.querySelector('td.cl')), st: de(ligne.querySelector('td.st')), cm: de(ligne.querySelector('td.cm')), pied: de(pied), morceaux: morceaux.filter((x, i) => x.left !== morceaux[i - 1]?.left).map((x) => ({ gauche: x.left, droite: x.right, haut: x.top })) };
      });
      expect(v.cl.large, `à ${l}`).toBeGreaterThan(v.carte.large * .8);
      // Un devis sans date de validité : pas de « — » seul au bout de la ligne, que rien ne nomme.
      expect(v.vides).toBe(0);
      expect([v.cl.bas <= v.cm.haut + 1, v.st.haut < v.cm.bas && v.cm.haut < v.st.bas, v.st.droite <= v.cm.gauche + 1]).toEqual([true, true, true]);
      // « DT » suit son montant, collé à droite.
      const [, ...suite] = v.morceaux, bouts = v.morceaux.slice(-2);
      expect([suite.length > 0, (bouts[1]?.gauche ?? 0) - (bouts[0]?.droite ?? 0) <= 12, v.pied.droite - (bouts[1]?.droite ?? 0) <= 20]).toEqual([true, true, true]);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  it('une adresse e-mail va à la ligne à un point, à un tiret ou à son « @ », jamais au milieu d\'un mot', async () => {
    for (const l of [390, 320]) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f-1', ecran(l));
      await p.locator('.ed-fr-adr').first().waitFor({ timeout: 20_000 });
      const v = await p.evaluate(() => ['.ed-fr-adr', '.lp-adr'].map((q) => {
        const e = document.querySelector<HTMLElement>(q); if (!e) return [q, 'absente'];
        const coupes: string[] = []; let haut = NaN, avant = '';
        const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) for (let i = 0; i < (n.textContent ?? '').length; i++) {
          const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getBoundingClientRect(), c = (n.textContent ?? '')[i] ?? '';
          if (!b.width) { avant = c; continue; }
          if (b.top > haut + 4) coupes.push(avant);
          haut = b.top; avant = c;
        }
        return [q, coupes.filter((c) => !/[@._\-\s]/.test(c)).join('')];
      }));
      expect(v, `à ${l}`).toEqual([['.ed-fr-adr', ''], ['.lp-adr', '']]);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  it('dans une fenêtre, « Annuler » reste à côté du bouton vert, et deux cases voisines s\'alignent', async () => {
    for (const l of [390, 320, 1440]) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f-2', l > 760 ? ORDINATEUR : ecran(l));
      await p.locator('#settle, #settle2, #pay, #pay2').filter({ visible: true }).first().click();
      const pied = p.locator('#modal-root .modal > .modal-actions').last();
      await immobile(pied);
      const [non, oui] = await pied.evaluate((e) => [...e.querySelectorAll<HTMLElement>(':scope > .btn')].map((b) => { const r = b.getBoundingClientRect(); return { haut: r.top, large: r.width }; }));
      expect([Math.abs((non?.haut ?? 0) - (oui?.haut ?? 99)) <= 1, l > 760 || (oui?.large ?? 0) > (non?.large ?? 0) * 1.2], `à ${l}`).toEqual([true, true]);
      await pied.locator('.btn:not(.btn-primary)').click();
      await p.locator('#modal-root .modal').waitFor({ state: 'detached' });
      await aller(p, '#/stock', '#st-adj');
      // À la souris aussi : c'est là que le « i » et la case plus haute décalaient l'une de l'autre.
      if (l > 760) await p.locator('#st-transfert').click();
      else { await p.locator('#st-plus').tap(); await p.locator('[data-geste-de="st-transfert"]').filter({ visible: true }).tap(); }
      const rang = p.locator('#modal-root .tr-ligne').first();
      await immobile(rang);
      const cases = await rang.evaluate((e) => [...e.querySelectorAll<HTMLElement>(':scope > .field')].slice(0, 2).map((f) => { const c = f.querySelector<HTMLElement>(':scope > :is(input, .combo)')?.getBoundingClientRect(); const n = document.createRange(); n.selectNodeContents(f); const mot = [...n.getClientRects()].find((x) => x.width > 0); return { case: c?.top ?? 0, mot: mot?.bottom ?? 0 }; }));
      expect([cases.length, Math.abs((cases[0]?.case ?? 0) - (cases[1]?.case ?? 99)) <= 1, Math.abs((cases[0]?.mot ?? 0) - (cases[1]?.mot ?? 99)) <= 2], `à ${l} : ${JSON.stringify(cases)}`).toEqual([2, true, true]);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 180_000);

  it('le graphique et le tableau de l\'année se lisent au téléphone ; le mois ouvert de la paie se voit entier', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/marges', ecran(390));
    await p.locator('#mg-tabs [data-tab="seuil"]').tap();
    await p.locator('.mg-graphe text').first().waitFor({ timeout: 10_000 });
    const petits = await p.locator('svg.mg-graphe').evaluateAll((l) => l.map((s) => { const v = s.getBoundingClientRect().width / ((s as SVGSVGElement).viewBox.baseVal.width || 1); return [...s.querySelectorAll('text')].map((x) => Math.round(parseInt(getComputedStyle(x).fontSize, 10) * v)).reduce((m, x) => Math.min(m, x), 99); }));
    expect(petits.length).toBeGreaterThan(0);
    expect(Math.min(...petits)).toBeGreaterThanOrEqual(9);
    // Chaque montant du tableau dit ce qu'il est : ses titres de colonnes ne se voient pas au téléphone.
    const dits = await p.locator('table.mg-mois-t tbody tr:has(td.m)').first().evaluate((tr) => [...tr.querySelectorAll('td')].map((x) => getComputedStyle(x, '::before').content));
    expect(dits).toEqual(['"Chiffre d\'affaires HT"', '"Marge sur coûts variables"', '"Charges fixes"', '"Résultat du mois"', '"Cumul"']);
    await p.setViewportSize({ width: 320, height: 740 });
    await aller(p, '#/paie', '#p-tabs');
    await p.locator('#p-tabs [data-tab="bulletins"]').tap();
    // (1.390.480) La bande de l'année en cours, la dernière : en janvier, la paie s'ouvre sur décembre, et l'année d'après se choisit.
    if (await p.locator('#p-an-suiv').isVisible()) await p.locator('#p-an-suiv').tap();
    await immobile(p.locator('.pa-bande'));
    const mois = await p.locator('.pa-bande').evaluate((b) => { const c = b.getBoundingClientRect(), m = [...b.querySelectorAll<HTMLElement>('.cp-mo')].map((x) => x.getBoundingClientRect()); return { entiers: m.filter((x) => x.left >= c.left - 1 && x.right <= Math.min(c.right, document.documentElement.clientWidth) + 1).length, suivant: (b.querySelector('#p-an-suiv') as HTMLElement | null)?.offsetWidth ?? 0 }; });
    expect(mois.entiers, JSON.stringify(mois)).toBeGreaterThanOrEqual(1);
    expect(mois.suivant).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('à la tablette, le nom d\'un membre et la fiche d\'un client ont la place qu\'il leur faut ; la caisse dit quoi faire en entier', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/parametres/equipe', ecran(820));
    const qui = p.locator('#eqp-membres .eqp-ligne .eqp-qui').first();
    await qui.waitFor({ timeout: 20_000 });
    const v = await qui.evaluate((e) => { const li = e.closest('.eqp-ligne') as HTMLElement; return { qui: e.getBoundingClientRect().width, ligne: li.getBoundingClientRect().width }; });
    expect(v.qui, JSON.stringify(v)).toBeGreaterThan(v.ligne * .4);
    // Un réglage : la bulle « i » suit le dernier mot de son titre au lieu de tomber seule à la ligne.
    await aller(p, '#/parametres/caisse', '.rg .opt .ot');
    // Selon la largeur, ce n'est pas le même titre qui remplit sa ligne : on en essaie plusieurs, sinon l'essai ne regarde rien.
    const seulesA = async () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.rg .opt .ot')].filter((e) => e.offsetParent && e.querySelector('button.i')).map((e) => {
      const n = document.createRange(); n.selectNodeContents(e); const i = (e.querySelector('button.i') as HTMLElement).getBoundingClientRect();
      // Tous les mots du titre, y compris le dernier, qui voyage avec la bulle.
      const mots: DOMRect[] = []; const pas = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      while (pas.nextNode()) { const x = pas.currentNode; if (x.textContent?.trim() && !x.parentElement?.closest('button, .averif')) { n.selectNodeContents(x); mots.push(...n.getClientRects()); } }
      return mots.length && i.top + i.height / 2 > Math.max(...mots.map((x) => x.bottom)) ? (e.textContent ?? '').trim() : '';
    }).filter(Boolean));
    for (const l of [820, 768, ...Array.from({ length: 17 }, (_, i) => 480 - 10 * i)]) {
      await p.setViewportSize({ width: l, height: 1180 });
      expect(await seulesA(), `à ${l}`).toEqual([]);
    }
    for (const l of [820, 390]) {
      await p.setViewportSize({ width: l, height: 1180 });
      await aller(p, '#/caisse', '#cs-scan');
      expect(await p.locator('#cs-scan').evaluate((e) => { const x = e as HTMLInputElement; x.value = x.placeholder; const r = x.scrollWidth <= x.clientWidth + 1; x.value = ''; return r; }), `à ${l}`).toBe(true);
      await aller(p, '#/stock', '#st-adj');
    }
    expect(erreurs).toEqual([]);
    await cx.close();
    const d = await cabinet(ecran(820), `#/dossier/${a.ent}`);
    await d.p.locator('.fd-g').waitFor({ timeout: 20_000 });
    // La fiche se redessine quand les livres arrivent : les mois se mesurent une fois posés.
    await immobile(d.p.locator('.fd-g .fd-m').first());
    const f = await d.p.locator('.fd-g').evaluate((g) => { const c = g.querySelector('.fd-cote') as HTMLElement, m = [...g.querySelectorAll<HTMLElement>('.fd-m')].map((x) => x.clientWidth); return { dessous: c.getBoundingClientRect().top >= (g.firstElementChild as HTMLElement).getBoundingClientRect().bottom - 1, mois: Math.min(...m) }; });
    expect(f.dessous).toBe(true);
    expect(f.mois).toBeGreaterThan(80);
    // Un lien à toucher (« à écrire sur la fiche », « préciser ») n'écarte ni sa ligne du nom du champ, ni la phrase qu'il termine.
    const liens = await d.p.locator('.cd-kv:has(.lien-manque)').evaluateAll((l) => l.map((x) => {
      const hauts = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return [...new Set([...r.getClientRects()].filter((c) => c.width > 1 && c.height < 30).map((c) => Math.round(c.top)))].sort((a, b) => a - b); };
      const h = hauts(x.lastElementChild as Element), nom = hauts(x.firstElementChild as Element)[0] ?? 0;
      return Math.max(Math.abs((h[0] ?? 0) - nom), ...h.slice(1).map((v, i) => v - (h[i] ?? 0)));
    }));
    expect(liens.length).toBeGreaterThan(0);
    expect(Math.max(...liens)).toBeLessThan(24);
    await d.p.evaluate((x) => { location.hash = x; }, `#/dossier/${a.ent}/suivi`);
    await d.p.locator('.page-head.fiche-dossier h1').waitFor({ timeout: 20_000 });
    const titre = await d.p.locator('.page-head.fiche-dossier').evaluate((e) => { const h = (e.querySelector('.fiche-titre') as HTMLElement).getBoundingClientRect(), g = e.querySelector<HTMLElement>('.actions')?.getBoundingClientRect(); return !g || g.top >= h.bottom - 1; });
    expect(titre).toBe(true);
    expect(d.erreurs).toEqual([]);
    await d.cx.close();
  }, 180_000);

  it('au petit téléphone, « Modèles » et « Envoyer » ne se recouvrent pas', async () => {
    const { cx, p, erreurs } = await cabinet(ecran(320), `#/messages/${a.ent}`);
    await p.locator('.msg-ecrire .msg-envoyer').first().waitFor({ timeout: 20_000 });
    const v = await p.locator('.msg-ecrire').first().evaluate((e) => {
      const l = [...e.querySelectorAll<HTMLElement>('button')].filter((b) => b.offsetParent && b.getBoundingClientRect().width > 0).map((b) => { const r = b.getBoundingClientRect(); return { nom: (b.getAttribute('aria-label') || b.innerText).trim().slice(0, 20), r }; }), mal: string[] = [];
      for (const x of l) { if (x.r.right > document.documentElement.clientWidth + 1) mal.push(`${x.nom} sort de l'écran`); for (const y of l) if (x !== y && x.r.left < y.r.right - 1 && y.r.left < x.r.right - 1 && x.r.top < y.r.bottom - 1 && y.r.top < x.r.bottom - 1) mal.push(`${x.nom} sur ${y.nom}`); }
      return { boutons: l.length, mal };
    });
    expect(v.boutons).toBeGreaterThan(3);
    expect(v.mal).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
