// (1.390.428, affichage au téléphone et à la tablette, constats 6, 11 et 12) Aucune page n'est plus large que l'écran. Une page trop large ne
// se voit pas seulement au bord : le téléphone la dézoome, et tout ce qui est posé dessus sort avec elle (le bouton vert d'une fenêtre, les
// onglets du bas, le message de réussite). Une adresse e-mail un peu longue suffisait : la facture faisait 423 points pour 390.
//
// L'essai ouvre les pages des deux applications et l'espace client, à chaque taille, avec des données qui débordent pour de vrai (un nom
// long, une adresse sans espace, une facture en partie réglée), et nomme ce qui dépasse. La vérification d'avant ne connaissait que 390 et
// 1 440 points : le petit Android et la tablette n'étaient mesurés nulle part.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jour, monterTelephone, photo, type Artisan, type Ecran } from './outils-telephone.ts';

// Chaque page se dessine deux fois, au plus petit téléphone et à la plus petite tablette ; l'écran change ensuite de taille sous elle, comme
// quand on tourne l'appareil. Une ouverture par taille prenait dix minutes, pour les mêmes trouvailles.
const TELEPHONES: Ecran[] = [{ largeur: 320, hauteur: 568, doigt: true }, { largeur: 360, hauteur: 740, doigt: true }, { largeur: 390, hauteur: 844, doigt: true }];
const TABLETTES: Ecran[] = [{ largeur: 768, hauteur: 1024, doigt: true }, { largeur: 820, hauteur: 1180, doigt: true }, { largeur: 844, hauteur: 390, doigt: true },
  { largeur: 1024, hauteur: 768, doigt: true }, { largeur: 1180, hauteur: 820, doigt: true }];

// La page glisse-t-elle de côté (le document, ou le cadre où elle défile) ? Et par la faute de qui : l'élément le plus profond qui dépasse,
// sans compter ce qui défile dans son propre cadre.
const depasse = (W: number) => {
  const vue = document.querySelector<HTMLElement>('#view');
  const cadre = vue && vue.scrollWidth > vue.clientWidth + 1 && getComputedStyle(vue).overflowX !== 'visible' ? vue : null;
  const trop = document.documentElement.scrollWidth > W + 1 ? document.documentElement.scrollWidth : 0;
  if (!cadre && !trop) return null;
  const bord = cadre ? cadre.getBoundingClientRect().left + cadre.clientWidth : W;
  const chezLui = (e: Element) => { for (let a = e.parentElement; a && a !== vue && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') return true; return false; };
  const coupables = [...(cadre ?? document.body).querySelectorAll<HTMLElement>('*')].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.right + (cadre ? cadre.scrollLeft : 0) > bord + 1 && !chezLui(e);
  });
  const profonds = coupables.filter((e) => !coupables.some((x) => x !== e && e.contains(x))).slice(0, 3);
  const nom = (e: HTMLElement) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${[...e.classList].slice(0, 3).map((c) => `.${c}`).join('')} « ${(e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)} »`;
  return `${cadre ? `le cadre fait ${cadre.scrollWidth} pour ${cadre.clientWidth}` : `la page fait ${trop} pour ${W}`} : ${profonds.map(nom).join(' ; ') || 'rien trouvé'}`;
};

describe('aucune page n\'est plus large que l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  let cab: { jeton: string; cabinet: string; code: string };
  const CLIENT = { id: 'c-long', name: 'Société Méditerranéenne de Matériaux de Construction et de Travaux Publics', email: 'comptabilitefournisseurs@societe-mediterraneenne-materiaux.com.tn', phone: '71 234 567', address: 'Zone industrielle de Thyna, route de Gabès, Sfax' };
  const LIGNE = { label: 'Ciment gris 50 kg, livraison sur chantier', qty: 10, unit: 'sac', unitPrice: 100, vatRate: 19 };
  beforeAll(async () => {
    t = await monterTelephone('depasse');
    const an = jour().slice(0, 4);
    a = await t.artisan([['clients', CLIENT], ['suppliers', { id: 's-long', name: 'Les Grands Moulins et Ciments de Bizerte et du Nord', email: 'service.commercial@grands-moulins-ciments-bizerte.com.tn' }],
      ['catalog', { id: 'ciment', label: 'Ciment gris 50 kg haute résistance pour ouvrages maritimes', unit: 'sac', unitPrice: 1250, vatRate: 19, tracked: true, initialQty: 1000 }],
      ['purchases', { id: 'p-1', kind: 'facture', number: `CIM-${an}-004571`, supplierId: 's-long', date: jour(), createdAt: 1, payments: [], lines: [{ label: 'Ciment en vrac', qty: 1200, unitPrice: 180, vatRate: 19, itemId: 'ciment', destination: 'stock' }] }],
      ['purchases', { id: 'p-2', kind: 'depense', number: '', supplierId: 's-long', category: 'Transport et déplacements', date: jour(), createdAt: 2, payments: [], lines: [{ label: 'Péage et gazole de la livraison', qty: 1, unitPrice: 85, vatRate: 19 }] }],
      ['documents', { id: 'dv-1', type: 'devis', number: `DEV-${an}-001`, status: 'envoyé', date: jour(), clientId: 'c-long', createdAt: 3, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: [LIGNE], subject: 'Fourniture du chantier du port' }],
      ['documents', { id: 'ct-1', type: 'contrat', number: `CT-${an}-001`, status: 'envoyé', date: jour(), clientId: 'c-long', createdAt: 4, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: [LIGNE], subject: 'Entretien annuel' }],
      ['documents', { id: 'br-1', type: 'facture', number: '', status: 'brouillon', date: jour(), clientId: 'c-long', createdAt: 5, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: [LIGNE] }],
      ['employees', { id: 'e-1', name: 'Mohamed Aziz Ben Abdallah', firstName: 'Mohamed Aziz', lastName: 'Ben Abdallah', role: 'Chef d\'équipe des livraisons', grossSalary: 1450, hireDate: '2025-01-15' }],
      ['employees', { id: 'e-2', name: 'Sami Trabelsi', firstName: 'Sami', lastName: 'Trabelsi', grossSalary: 1200, hireDate: '2025-01-15' }]]);
    await t.emettre(a, { id: 'f-1', type: 'facture', date: jour(), clientId: CLIENT.id, lines: [LIGNE] }, CLIENT, '1190.000');
    await t.emettre(a, { id: 'f-2', type: 'facture', date: jour(-40), dueDate: jour(-10), clientId: CLIENT.id, lines: [LIGNE] }, CLIENT, '1190.000');
    await t.regler(a, 'f-2', 500);
    cab = await t.comptable(a, true, ['comptabilite', 'declarations', 'paie']);
    await t.api('POST', `/entreprises/${a.ent}/caisse/ouvrir`, a.jeton, { fond: '50' });
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  const mesurer = async (p: Page, ou: string, tailles: Ecran[], mal: string[]) => {
    await p.evaluate(async () => { await document.fonts.ready; document.querySelectorAll('.guide-appel').forEach((e) => { e.remove(); }); });
    for (const e of tailles) {
      if (p.viewportSize()?.width !== e.largeur) { await p.setViewportSize({ width: e.largeur, height: e.hauteur }); await p.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => { requestAnimationFrame(ok); }); })); }
      const x = await p.evaluate(depasse, e.largeur);
      if (x) { mal.push(`${ou} à ${e.largeur} : ${x}`); await photo(p, `428-${ou.replace(/[^a-z0-9]+/gi, '-')}-${e.largeur}`); }
    }
  };
  // La page suivante se dessine toujours à la plus petite taille.
  const aller = async (p: Page, h: string, e: Ecran, attente: number) => {
    await p.setViewportSize({ width: e.largeur, height: e.hauteur });
    await p.evaluate((x) => { location.hash = x; }, h);
    await p.waitForTimeout(attente);
    await t.plusTard(p);
  };

  const ENTREPRISE = ['#/dashboard', '#/factures', '#/devis', '#/contrats', '#/clients', '#/client/c-long', '#/doc/new/facture', '#/doc/f-1', '#/doc/f-2', '#/doc/dv-1', '#/doc/ct-1', '#/doc/br-1', '#/doc/new/livraison',
    '#/achats', '#/achat/new', '#/achat/p-1', '#/achat/p-1/modifier', '#/achat/p-2', '#/fournisseurs', '#/fournisseur/s-long', '#/commandesf', '#/commandef/new', '#/stock', '#/stock/mouvements', '#/stock/inventaire', '#/article/ciment', '#/catalogue', '#/listesprix',
    '#/tresorerie', '#/caisse', '#/paie', '#/salarie/e-1', '#/relances', '#/stats', '#/marges', '#/immos', '#/compta', '#/accords', '#/parametres', '#/parametres/modules', '#/comptable', '#/support', '#/groupe', '#/guide', '#/aide'];
  const entreprise = (tailles: Ecran[]) => async () => {
    const mal: string[] = [], e = tailles[0] as Ecran;
    let vues = 0;
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard', e);
    for (const h of ENTREPRISE) {
      await aller(p, h, e, 350);
      if (await p.locator('#view h1').count()) vues++;
      await mesurer(p, h.slice(2), tailles, mal);
      // (1.390.437) Une petite équipe jamais pointée ouvre la Paie sur « Le mois » : le pointage et ses sept jours, à un doigt.
      if (h === '#/paie') {
        await p.setViewportSize({ width: e.largeur, height: e.hauteur });
        await p.locator('#p-tabs [data-tab="pointage"]').tap();
        await p.locator(tailles === TELEPHONES ? '.pm .ptj-nav' : '#pt-grille, .pm .ptj-nav').first().waitFor({ timeout: 15_000 });
        await mesurer(p, 'paie, le pointage', tailles, mal);
      }
      // L'adresse où part la facture se lit en entier au téléphone, même un nom sans point ni tiret : c'est elle qu'on vérifie avant d'envoyer.
      if (h === '#/doc/f-1' && tailles === TELEPHONES) {
        await p.setViewportSize({ width: e.largeur, height: e.hauteur });
        const x = await p.locator('.ed-fr-adr').first().evaluate((n) => ({ dit: n.textContent ?? '', coupe: n.scrollWidth > n.clientWidth + 1 }));
        expect(x).toEqual({ dit: expect.stringContaining(CLIENT.email) as string, coupe: false });
      }
    }
    expect(erreurs).toEqual([]);
    await cx.close();
    expect(mal).toEqual([]);
    expect(vues).toBeGreaterThan(41);
  };
  it('les pages de l\'entreprise, au téléphone', entreprise(TELEPHONES), 300_000);
  it('les pages de l\'entreprise, à la tablette', entreprise(TABLETTES), 300_000);

  it('les pages de l\'entreprise d\'exemple, son bandeau au-dessus de chaque page', async () => {
    const mal: string[] = [];
    const b = await t.artisan([['clients', CLIENT]]);
    expect((await t.api('POST', `/entreprises/${b.ent}/dossier-v10`, b.jeton, { changements: [{ collection: '_racine', cle: 'demo', rang: null, revision: null, contenu: true }] })).motif).toBeUndefined();
    for (const tailles of [TELEPHONES, TABLETTES]) {
      const e = tailles[0] as Ecran;
      const { cx, p, erreurs } = await t.ouvrir(b, '#/dashboard', e);
      for (const h of ['#/dashboard', '#/factures', '#/clients', '#/caisse']) {
        await aller(p, h, e, 350);
        expect(await p.locator('.demo-banner').first().isVisible(), `${h} à ${e.largeur}`).toBe(true);
        await mesurer(p, `exemple ${h.slice(2)}`, tailles, mal);
        // Au téléphone, les deux boutons du bandeau se partagent la largeur, moitié-moitié, et leur texte tient dedans.
        if (tailles === TELEPHONES) {
          const l = await p.locator('.demo-banner .db-actions .btn').filter({ visible: true }).evaluateAll((x) => x.map((e) => Math.round(e.getBoundingClientRect().width)));
          expect([h, l.length, Math.abs((l[0] ?? 0) - (l[1] ?? 99)) <= 1], `${h} : ${l.join(' et ')}`).toEqual([h, 2, true]);
        }
      }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(mal).toEqual([]);
  }, 300_000);

  const cabinet = (tailles: Ecran[]) => async () => {
    const mal: string[] = [], e = tailles[0] as Ecran;
    let vues = 0;
    const an = jour().slice(0, 4), d = `#/dossier/${a.ent}`;
    const pages = ['#/', '#/dossiers', '#/production', '#/echeances', '#/relances', '#/pieces', '#/messages', '#/ecritures', '#/reglages', '#/support', '#/aide', '#/guide', d, `${d}/suivi`, `${d}/classeur`, `#/messages/${a.ent}`, `#/pieces/${a.ent}`,
      ...['saisie', 'banque', 'paie', 'immobilisations', 'inventaire', 'journal', 'grand-livre', 'balance', 'lettrage', 'recherche', 'declaration', 'revision', 'exercice', 'liasse'].map((x) => `${d}/comptabilite/${x}/${an}`)];
    const cx = await t.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossiers`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    for (const h of pages) {
      await aller(p, h, e, 600);
      if (await p.locator('#view h1').count()) vues++;
      await mesurer(p, `cabinet ${h.slice(2).replace(a.ent, 'client')}`, tailles, mal);
      // Un geste de contrôle se lit sur deux lignes plutôt que d'élargir la page, même écrit plus long ou dans une police plus large.
      if (h.includes('/comptabilite/paie/') && tailles === TELEPHONES) {
        await p.setViewportSize({ width: e.largeur, height: e.hauteur });
        expect(await p.locator('.ctrl-geste > .btn').filter({ visible: true }).evaluateAll((l) => l.map((b) => { b.textContent = 'Préparer les bulletins des salariés qui n\'en ont pas encore ce mois-ci'; return b.id; }).length)).toBeGreaterThan(0);
        await mesurer(p, 'cabinet paie, un geste long', tailles, mal);
      }
      // À la tablette, les missions d'un dossier n'élargissent pas le tableau : sur deux rangées à 1 024 points ; couchée, menu ouvert, leur colonne se replie et
      // elles se disent sous le nom du client (31/12/2026).
      if (h === '#/dossiers' && tailles === TABLETTES) {
        const large = () => p.locator('.cd-table td:has(.cd-mi)').first().evaluate((e) => Math.round(e.getBoundingClientRect().width));
        await p.setViewportSize({ width: 1024, height: 768 });
        await expect.poll(async () => { const l = await large(); return l > 0 && l <= 125 ? 'sur deux rangées' : `${l} points`; }, { message: 'les missions à 1 024 points' }).toBe('sur deux rangées');
        await p.setViewportSize({ width: 1180, height: 820 });
        await expect.poll(large, { message: 'les missions à 1 180 points' }).toBe(0);
        expect(await p.locator('.cd-table [data-dit-deb]').first().evaluate((e) => getComputedStyle(e, '::after').content)).toMatch(/relié · .*Paie/i);
      }
    }
    expect(erreurs).toEqual([]);
    await cx.close();
    expect(mal).toEqual([]);
    expect(vues).toBeGreaterThan(27);
  };
  it('les pages du Cabinet, au téléphone', cabinet(TELEPHONES), 300_000);
  it('les pages du Cabinet, à la tablette', cabinet(TABLETTES), 300_000);
});
