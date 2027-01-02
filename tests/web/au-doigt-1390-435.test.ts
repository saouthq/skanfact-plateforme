// (1.390.435, affichage au téléphone et à la tablette, constats 18, 19, 20, 22, 24 et 27) Ce qui était dessiné pour une souris, sous un doigt.
//
// Ce que cet essai tient :
//   - un bouton de tableau se voit en entier : « Avant de clôturer » du Cabinet, au téléphone ; les canaux d'une relance et « ⋯ », à la tablette debout,
//     sans qu'un numéro passe sous le nom d'un client ni qu'une date ou un montant se coupe en deux ;
//   - un message ne se pose ni sur le titre d'une fenêtre, ni sur la case qu'on remplit ; long et avec un bouton, il se lit en quelques lignes ;
//   - le calendrier des absences s'ouvre sur aujourd'hui, ses noms restent quand on le glisse, ses cases ont la taille d'un doigt ;
//   - à la tablette debout, les douze mois de la paie se lisent entiers, sur deux rangées ;
//   - « Scanner » existe aussi à la tablette, et pas à la souris ;
//   - chaque bouton répond sur 40 points au moins, sans voler le toucher de son voisin ;
//   - aucune touche du clavier n'est écrite sur un écran qu'on touche, et rien n'y demande de « glisser » un fichier. À la souris, si.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boite, jour, monterTelephone, net, photo, type Artisan, type Ecran } from './outils-telephone.ts';

const TEL: Ecran = { largeur: 390, hauteur: 844, doigt: true }, PETIT: Ecran = { largeur: 320, hauteur: 640, doigt: true };
const TABLETTE: Ecran = { largeur: 820, hauteur: 1180, doigt: true }, COUCHEE: Ecran = { largeur: 1180, hauteur: 820, doigt: true };
const SOURIS: Ecran = { largeur: 820, hauteur: 1180, doigt: false };

// Les touches du clavier écrites à l'écran, dans un bouton, une case ou une ligne qui ne parle que d'elles.
const touches = (p: Page) => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('body kbd, .visite-bulle .vb-astuce, .ptj-kbd, .msg-clavier')]
  .filter((k) => k.checkVisibility({ visibilityProperty: true }) && k.getBoundingClientRect().width > 0 && !k.closest('.help-chip, .aide-raccourcis'))
  .map((k) => (k.parentElement?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50)));

// Chaque bouton d'une page : sa zone (son dessin, et ce qui déborde autour) fait au moins 40 points de haut, et son dessin répond bien pour lui,
// au milieu et à ses quatre coins (la zone d'un voisin ne le couvre pas). Un lien au milieu d'une phrase garde la hauteur de sa ligne.
const zones = (p: Page) => p.evaluate(() => {
  const mal: string[] = []; let lus = 0;
  const boutons = [...document.querySelectorAll<HTMLElement>('#view button, #barre button, #view a.btn, #view .chemin a, nav.sb-rail > *')];
  for (const b of boutons) {
    if (!b.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || b.closest('table.cg-t, [aria-hidden="true"]') || b.matches('.i, .info-btn') || b.matches(':disabled')) continue;
    b.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = b.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.height > 300 || r.left < 0 || r.right > document.documentElement.clientWidth || r.top < 0 || r.bottom > innerHeight) continue;
    const mien = (x: number, y: number) => { const e = document.elementFromPoint(x, y); return !!e && (e === b || b.contains(e)); };
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, mot = `${b.id ? `#${b.id}` : `.${[...b.classList].join('.')}`} « ${(b.textContent || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 26)} »`;
    if (!mien(cx, cy)) continue;   // couvert par une barre fixe : un autre essai le juge
    lus += 1;
    for (const [x, y] of [[r.left + 3, cy], [r.right - 3, cy], [cx, r.top + 2], [cx, r.bottom - 2]] as const) {
      const e = document.elementFromPoint(x, y);
      if (e && !mien(x, y) && !e.contains(b)) { mal.push(`${mot} : son bord est à ${(e as HTMLElement).id || e.className || e.tagName}`); break; }
    }
    if (b.matches('.btn-lien, .lien, .info-btn') && b.closest('p, .muted, .small, label, td, li, span')) continue;
    let haut = 0; while (haut < 22 && mien(cx, cy - haut - 1)) haut += 1;
    let bas = 0; while (bas < 22 && mien(cx, cy + bas + 1)) bas += 1;
    if (haut + bas < 39) mal.push(`${mot} ne répond que sur ${haut + bas + 1} points`);
  }
  return { lus, mal: [...new Set(mal)] };
});

describe('sous le doigt', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  let cab: { jeton: string; cabinet: string };
  // Le livre où sont les deux factures : en janvier, celui de l'année n'est pas encore ouvert, et sa page n'aurait ni bande des mois ni saisie.
  const an = jour().slice(0, 4), anLivre = jour(-60).slice(0, 4), noms = ['Amel Trabelsi', 'Mohamed Aziz Ben Abdallah', 'Hatem Jlassi'];
  const CLIENTS = [['c1', 'Société Méditerranéenne de Matériaux'], ['c2', 'École Ibn Khaldoun']] as const;
  beforeAll(async () => {
    t = await monterTelephone('doigt435');
    a = await t.artisan([...CLIENTS.map(([id, name]): [string, Record<string, unknown>] => ['clients', { id, name, email: `${id}@exemple.tn` }]),
      ['suppliers', { id: 's1', name: 'Les Grands Moulins de Bizerte' }],
      ...noms.map((name, i): [string, Record<string, unknown>] => ['employees', { id: `e${i}`, name, role: 'Vendeuse', grossSalary: 1200 + 90 * i, hireDate: '2024-01-15', active: true }]),
      ['catalog', { id: 'ciment', label: 'Ciment gris en sac de 50 kg', unit: 'sac', unitPrice: 14.5, vatRate: 19, tracked: true, initialQty: 200 }],
      ['purchases', { id: 'p-1', kind: 'facture', date: jour(-2), supplierId: 's1', number: 'FA-118', payments: [], lines: [{ label: 'Ciment', qty: 20, unitPrice: 11, vatRate: 19 }] }],
      ['documents', { id: 'dv-1', type: 'devis', number: `DEV-${an}-001`, status: 'brouillon', date: jour(), clientId: 'c1', createdAt: 3, payments: [], lines: [{ label: 'Ciment', qty: 10, unit: 'sac', unitPrice: 14.5, vatRate: 19 }] }]]);
    await t.societe(a, { setupDone: true });
    // Du même jour : deux lignes voisines dans la liste, quel que soit le jour de l'essai (le 30 décembre, à un jour d'écart, un mois les séparait).
    for (const [i, prix] of [1190, 128456].entries()) {
      const [id, name] = CLIENTS[i] as readonly [string, string];
      await t.emettre(a, { id: `f-${i}`, type: 'facture', date: jour(-60), dueDate: jour(-30 + i), clientId: id, lines: [{ label: 'Ciment', qty: 1, unitPrice: prix, vatRate: 0 }] }, { id, name }, `${prix}.000`);
    }
    cab = await t.comptable(a, true, ['comptabilite', 'declarations', 'paie']);
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  const cabinet = async (e: Ecran, hash: string) => {
    const cx = await t.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, deviceScaleFactor: 1, isMobile: e.doigt, hasTouch: e.doigt, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    return { cx, p, erreurs };
  };

  it('au Cabinet, au téléphone, un contrôle « Avant de clôturer » s\'empile : sa phrase prend la largeur, son bouton se voit entier', async () => {
    for (const e of [TEL, PETIT]) {
      // L'exercice de ses factures, vieilles de soixante jours : en janvier, celui qui commence n'a encore rien à contrôler.
      const { cx, p, erreurs } = await cabinet(e, `#/dossier/${a.ent}/comptabilite/exercice/${jour(-60).slice(0, 4)}`);
      const bouton = p.locator('#cl-sec-controles [data-ctrl]').first();
      await bouton.waitFor({ timeout: 30_000 });
      await expect.poll(() => p.locator('#cl-sec-controles table').getAttribute('data-tel-empile'), { timeout: 5000 }).toBe('oui');
      const cadre = await boite(p.locator('#cl-sec-controles'));
      for (const b of await p.locator('#cl-sec-controles [data-ctrl]').all()) {
        const x = await boite(b);
        expect(x.gauche, `${e.largeur}`).toBeGreaterThanOrEqual(cadre.gauche + 8);
        expect(x.droite, `${e.largeur}`).toBeLessThanOrEqual(cadre.droite - 8);
      }
      // La phrase la plus longue ne tombe plus à un mot par ligne.
      const large = await p.locator('#cl-sec-controles tr:has([data-ctrl]) > td:last-child').first().evaluate((x) => x.getBoundingClientRect().width);
      expect(large, `${e.largeur}`).toBeGreaterThan(cadre.large * 0.6);
      await photo(p, `doigt-cloture-${e.largeur}`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  // Les lignes de la liste des relances : ce qui dépasse, ce qui se coupe, ce qui se touche (1.390.469 : une ligne par client).
  const lignesRelances = async (largeur: number) => {
    const { cx, p } = await t.ouvrir(a, '#/relances', { largeur, hauteur: 1180, doigt: true });
    await p.locator('table.rl-jour tr[data-groupe]').first().waitFor();
    await t.plusTard(p);
    await photo(p, `doigt-relances-${largeur}`);
    const l = await p.evaluate(() => [...document.querySelectorAll<HTMLTableRowElement>('table.rl-jour tr[data-groupe]')].map((tr) => {
      const cadre = (tr.closest('.lf-tab') as HTMLElement).getBoundingClientRect(), un = (s: string) => tr.querySelector(s) as HTMLElement;
      const boutons = [...tr.querySelectorAll<HTMLElement>('.rl-g > .btn')], g = boutons.map((b) => b.getBoundingClientRect()), retard = un('.rl-ret b').getBoundingClientRect();
      // Le texte, pas sa boîte : un mot trop long pour sa colonne passe par-dessus la suivante sans que la boîte bouge.
      const texte = document.createRange(); texte.selectNodeContents(un('.rl-qui b'));
      const nom = texte.getBoundingClientRect(), ton = un('.rl-ton .level').getBoundingClientRect();
      return { gestes: g.length, petits: boutons.filter((x) => !x.matches('.ico') && x.getBoundingClientRect().height < 44).length, sort: Math.max(...g.map((x) => Math.max(x.right - cadre.right, cadre.left - x.left))), somme: un('.rl-du b').getClientRects().length, couvre: nom.right > retard.left && nom.top < retard.bottom, touche: g.some((x) => x.left < ton.right && x.right > ton.left && x.top < ton.bottom && x.bottom > ton.top), grand: tr.getBoundingClientRect().height, dit: un('.rl-plus').innerText.replace(/\s+/g, ' ').trim() };
    }));
    await cx.close();
    return l;
  };
  it('à la tablette debout, une relance se lit entière : le client, son retard, la somme sur sa ligne, « ⋯ » dans la carte', async () => {
    for (const largeur of [768, 820, 905, 1000]) {
      const l = await lignesRelances(largeur);
      expect(l.length, `${largeur}`).toBe(2);
      for (const x of l) {
        expect([x.gestes, x.petits, x.somme, x.couvre, x.touche], `${largeur} ${JSON.stringify(x)}`).toEqual([3, 0, 1, false, false]);
        expect(x.sort, `${largeur}`).toBeLessThanOrEqual(0);
        expect(x.grand, `${largeur}`).toBeLessThan(155);
      }
    }
  }, 120_000);

  it('un message ne couvre ni le titre de la fenêtre, ni la case qu\'on remplit ; long, il se lit en quatre lignes au plus', async () => {
    // La fenêtre vient d'être lue jusqu'en bas (le bouton « Créer »), le refus la ramène en haut en glissant : le message se place après.
    const cache = (p: Page) => p.evaluate(() => {
      const de = (q: string) => (document.querySelector(q) as HTMLElement).getBoundingClientRect(), m = de('#toast.show'), dit: string[] = [];
      for (const [mot, r] of [['le titre', de('#modal-root .modal h2')], ['la case', de('#modal-root [name=name]')]] as const) if (r.top < m.bottom && r.bottom > m.top) dit.push(mot);
      return { dit, enHaut: de('#modal-root .modal h2').top > 0, bas: m.bottom };
    });
    for (const e of [PETIT, TEL]) {
      const { cx, p } = await t.ouvrir(a, '#/clients', e);
      await p.locator('#new').tap();
      await p.locator('#modal-root .modal h2').waitFor();
      await p.locator('#modal-root #ok').tap();
      await p.locator('#toast.show').waitFor();
      await expect.poll(async () => (await cache(p)).enHaut, { timeout: 4000 }).toBe(true);
      await p.waitForTimeout(450);
      const x = await cache(p);
      expect(x.dit, `${e.largeur}`).toEqual([]);
      expect(x.bas, `${e.largeur}`).toBeLessThan(e.hauteur - 90);
      await photo(p, `doigt-message-fenetre-${e.largeur}`);
      await cx.close();
    }
    const { cx, p } = await t.ouvrir(a, '#/clients', TEL);
    // Un article archivé : une phrase de deux lignes à l'ordinateur, avec « Annuler ».
    await p.evaluate(() => { location.hash = '#/catalogue'; });
    await p.locator('#view .row-menu-btn').first().tap();
    await p.locator('.row-menu button').filter({ hasText: 'Archiver' }).first().tap();
    const long = p.locator('#toast.show.avec-bouton');
    await long.waitFor();
    await expect.poll(() => long.getAttribute('data-long')).toBe('oui');
    const texte = await long.locator('.toast-txt').evaluate((e) => ({ lignes: (() => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; })(), mot: e.textContent }));
    expect(texte.mot).toMatch(/en stock restent dans l'inventaire/);
    expect(texte.lignes).toBeLessThanOrEqual(4);
    const range = await long.evaluate((e) => { const de = (q: string) => { const r = (e.querySelector(q) as HTMLElement).getBoundingClientRect(); return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right }; }; return { icone: de('svg'), texte: de('.toast-txt'), annuler: de('#toast-undo'), droite: e.getBoundingClientRect().right }; });
    expect(range.annuler.droite).toBeLessThanOrEqual(range.droite);
    // Sa coche est à côté de sa phrase, pas seule au-dessus ; « Annuler », dessous.
    expect(range.icone.droite).toBeLessThanOrEqual(range.texte.gauche);
    expect(range.icone.haut).toBeLessThan(range.texte.bas);
    expect(range.annuler.haut).toBeGreaterThanOrEqual(range.texte.bas - 1);
    await photo(p, 'doigt-message-long');
    await p.locator('#toast-undo').tap();
    await cx.close();
  }, 120_000);

  it('le calendrier des absences s\'ouvre sur aujourd\'hui, ses noms restent, et une case a la taille d\'un doigt', async () => {
    for (const e of [TEL, TABLETTE]) {
      const { cx, p } = await t.ouvrir(a, '#/paie', e);
      // La page vit le 20 du mois : les premiers jours, un calendrier resté au début montre aussi aujourd'hui, et l'essai ne dirait rien.
      await p.clock.setFixedTime(new Date(`${jour().slice(0, 8)}20T11:00:00+01:00`));
      await p.locator('#p-tabs [data-tab="pointage"]').tap();
      await p.locator('#p-sous [data-sous="conges"]').tap();
      const cadre = p.locator('#cg-cal > .scroll-x');
      await cadre.waitFor();
      await t.plusTard(p);
      const c = await boite(cadre), auj = await boite(p.locator('#cg-cal th.cg-auj')), nom = await boite(p.locator('#cg-cal td.cg-n').first());
      expect(auj.gauche, `${e.largeur}`).toBeGreaterThanOrEqual(nom.droite - 1);
      expect(auj.droite, `${e.largeur}`).toBeLessThanOrEqual(c.droite + 1);
      const cases = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('#cg-cal td.cg-libre button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width < 43.5 || r.height < 43.5).length);
      expect(cases, `${e.largeur}`).toBe(0);
      // Glissé à la fin du mois, puis au début : le nom ne bouge pas.
      for (const x of [9999, 0]) {
        await cadre.evaluate((el, v) => { el.scrollLeft = v; }, x);
        expect(Math.abs((await boite(p.locator('#cg-cal td.cg-n').first())).gauche - c.gauche), `${e.largeur}`).toBeLessThanOrEqual(2);
      }
      await photo(p, `doigt-absences-${e.largeur}`);
      await cx.close();
    }
  }, 120_000);

  it('à la tablette debout, les douze mois de la paie se lisent entiers, sur deux rangées, sans toucher le mois voisin', async () => {
    for (const largeur of [768, 820, 1000]) {
      const { cx, p } = await t.ouvrir(a, '#/paie', { largeur, hauteur: 1180, doigt: true });
      await p.locator('#p-tabs [data-tab="bulletins"]').tap();
      await p.locator('.pa-bande [data-p-mois="12"]').waitFor();
      await t.plusTard(p);
      const m = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.pa-bande .cp-mo')].map((b) => {
        const r = b.getBoundingClientRect(), mots = [...b.children].map((x) => { const g = document.createRange(); g.selectNodeContents(x); return g.getBoundingClientRect(); });
        return { haut: Math.round(r.top), large: r.width, sort: Math.max(...mots.map((x) => x.right)) - r.right, dit: (b.textContent ?? '').trim() };
      }));
      expect(m.length, `${largeur}`).toBe(12);
      expect(new Set(m.map((x) => x.haut)).size, `${largeur}`).toBe(2);
      for (const x of m) { expect(x.large, `${largeur} ${x.dit}`).toBeGreaterThanOrEqual(44); expect(x.sort, `${largeur} ${x.dit}`).toBeLessThanOrEqual(0); }
      await photo(p, `doigt-mois-paie-${largeur}`);
      await cx.close();
    }
  }, 120_000);

  it('« Scanner » est aussi à la tablette, dans la barre et sur un devis ; à la souris, la douchette suffit', async () => {
    for (const [e, voit] of [[TABLETTE, true], [COUCHEE, true], [SOURIS, false]] as const) {
      const ou = `${e.largeur} ${e.doigt ? 'au doigt' : 'à la souris'}`, { cx, p, erreurs } = await t.ouvrir(a, '#/clients', e);
      const barre = p.locator(e.largeur < 1101 ? 'nav.sb-rail [data-rail="scanner"]' : '#b-scanner');   // la barre étroite, ou la barre entière
      await p.locator('#view h1').first().waitFor();
      await t.plusTard(p);
      expect(await barre.isVisible(), ou).toBe(voit);
      if (voit) {
        await barre.tap();
        await p.locator('#scanner-photo').waitFor({ timeout: 15_000 });
        expect(net(await p.locator('#scanner-photo').innerText()), ou).not.toMatch(/téléphone/);
        // (1.390.437) « Retour » ferme le scanner une fois le cran posé dans l'historique (au dessin d'après) : avant lui, il quitte la page
        // (GitHub, machine chargée : l'essai se retrouvait sur la page vide d'avant l'application).
        await expect.poll(() => p.evaluate(() => !!(history.state as Record<string, unknown> | null)?.skCran), { timeout: 15_000 }).toBe(true);
        await p.goBack();
        await p.locator('#scanner-photo').waitFor({ state: 'detached', timeout: 10_000 });
      }
      // (1.390.437) Une adresse posée dans l'instant qui suit « Retour » peut être défaite par lui (GitHub, machine chargée) : on la repose.
      await expect.poll(async () => { await p.evaluate(() => { if (location.hash !== '#/doc/dv-1') location.hash = '#/doc/dv-1'; }); return p.locator('#ed-ajout').isVisible(); }, { timeout: 40_000, interval: 1000 }).toBe(true);
      expect(await p.locator('#ed-scanner').isVisible(), ou).toBe(voit);
      expect(erreurs, ou).toEqual([]);
      await cx.close();
    }
  }, 180_000);

  it('chaque bouton répond sur la hauteur d\'un doigt, et la zone de l\'un ne couvre pas l\'autre', async () => {
    const mal: string[] = []; let lus = 0;
    for (const e of [TEL, TABLETTE]) {
      const { cx, p } = await t.ouvrir(a, '#/dashboard', e);
      for (const h of ['#/dashboard', '#/factures', '#/doc/dv-1', '#/achat/p-1/modifier', '#/catalogue', '#/stock', '#/relances', '#/paie', '#/stats', '#/guide', '#/tresorerie', '#/compta']) {
        await p.evaluate((x) => { location.hash = x; }, h);
        await p.waitForTimeout(900); await t.plusTard(p);
        const z = await zones(p); lus += z.lus; mal.push(...z.mal.map((m) => `${h} ${e.largeur} : ${m}`));
        // La bande des mois, l'année du jour puis une autre : « Année suivante » n'a de place que sur une année passée, et l'année épinglée s'élargit d'autant.
        // En janvier, la page s'ouvre sur décembre : sans les deux, l'essai n'aurait regardé qu'un cas, et pas le même selon le mois.
        if (h === '#/paie' && e === TEL) {
          const annee = p.locator('#p-an'), lue = await annee.innerText();
          await p.locator(await p.locator('#p-an-suiv').isEnabled() ? '#p-an-suiv' : '#p-an-prec').tap();
          await expect.poll(() => annee.innerText()).not.toBe(lue);
          const autre = await zones(p); lus += autre.lus; mal.push(...autre.mal.map((m) => `${h} ${e.largeur}, une autre année : ${m}`));
        }
      }
      await cx.close();
      const { cx: c2, p: q } = await cabinet(e, '#/dossiers');
      const D = `#/dossier/${a.ent}`;
      for (const h of ['#/dossiers', D, `${D}/classeur`, `${D}/comptabilite/saisie/${anLivre}`, `${D}/comptabilite/balance/${anLivre}`, '#/echeances', '#/pieces']) {
        await q.evaluate((x) => { location.hash = x; }, h);
        await q.waitForTimeout(900); await t.plusTard(q);
        if (h.includes('saisie')) await photo(q, `doigt-saisie-${e.largeur}`);
        const z = await zones(q); lus += z.lus; mal.push(...z.mal.map((m) => `cabinet ${h.replace(a.ent, '')} ${e.largeur} : ${m}`));
      }
      await c2.close();
    }
    expect(mal).toEqual([]);
    expect(lus).toBeGreaterThan(300);
  }, 300_000);

  it('aucune touche du clavier ni « glisse ton fichier » sur un écran qu\'on touche ; à la souris, si', async () => {
    const PAGES = ['#/factures', '#/doc/dv-1', '#/doc/new/facture', '#/achat/new', '#/achat/p-1/modifier', '#/paie', '#/reglages'];
    const compte = async (p: Page, pages: string[]) => {
      const vues: string[] = [], glisse: string[] = [];
      for (const h of pages) {
        await p.evaluate((x) => { location.hash = x; }, h);
        await p.waitForTimeout(900); await t.plusTard(p);
        vues.push(...(await touches(p)).map((x) => `${h} : ${x}`));
        if (/glisse(-la|-le| le| ton| la)/i.test(await p.locator('#view').innerText())) glisse.push(h);
      }
      return { vues, glisse };
    };
    for (const e of [TEL, TABLETTE]) {
      const { cx, p } = await t.ouvrir(a, '#/factures', e);
      const r = await compte(p, PAGES);
      expect(r.vues, `${e.largeur}`).toEqual([]);
      expect(r.glisse, `${e.largeur}`).toEqual([]);
      await cx.close();
      const { cx: c2, p: q } = await cabinet(e, '#/dossiers');
      const D = `#/dossier/${a.ent}`;
      const c = await compte(q, ['#/dossiers', `${D}/comptabilite/saisie/${anLivre}`, `${D}/comptabilite/banque/${anLivre}`, `#/messages/${a.ent}`, '#/pieces']);
      expect(c.vues, `cabinet ${e.largeur}`).toEqual([]);
      expect(c.glisse, `cabinet ${e.largeur}`).toEqual([]);
      await c2.close();
    }
    const { cx, p } = await t.ouvrir(a, '#/factures', SOURIS);
    const r = await compte(p, PAGES);
    expect(r.vues.length).toBeGreaterThanOrEqual(3);
    expect(r.glisse).toContain('#/achat/new');
    await cx.close();
  }, 300_000);

  it('au téléphone, la page s\'efface sous le grand bouton de la paie, et le guide met son bouton sous la phrase', async () => {
    const { cx, p } = await t.ouvrir(a, '#/paie', PETIT);
    // Une petite équipe s'ouvre sur « Le mois » : le grand bouton est celui du jour.
    await p.locator('#p-tabs [data-tab="pointage"]').waitFor();
    await t.plusTard(p);
    await p.locator('#p-tabs [data-tab="pointage"]').tap();
    // (1.390.448) Un dimanche ou un jour férié, « Jour de repos : rien à valider » : le bouton est sur la dernière journée travaillée.
    const valider = p.locator('.pm #ptj-valider.btn-primary').first();
    for (let recul = 0; recul < 6; recul++) {
      await p.locator('.pm #ptj-pied').waitFor();
      if (await valider.count()) break;
      await p.locator('#ptj-prec').tap();
    }
    await valider.waitFor();
    const fondu = await p.evaluate(() => { const s = getComputedStyle(document.querySelector('#view') as Element, '::after'), b = [...document.querySelectorAll<HTMLElement>('#p-head .actions .btn-primary, .pm #ptj-valider.btn-primary')].find((x) => getComputedStyle(x).position === 'fixed'); return { place: s.position, haut: Number(s.height.replace('px', '')), fond: s.backgroundImage, sous: Number(s.zIndex) < Number(b ? getComputedStyle(b).zIndex : 0), bouton: b ? innerHeight - b.getBoundingClientRect().top : 0 }; });
    expect(fondu.place).toBe('fixed');
    expect(fondu.fond).toContain('linear-gradient');
    expect(fondu.sous).toBe(true);
    expect(fondu.haut).toBeGreaterThan(fondu.bouton);
    await p.evaluate(() => { location.hash = '#/guide'; });
    const ligne = p.locator('.g-ligne').filter({ has: p.locator('.btn') }).first();
    await ligne.waitFor();
    const l = await boite(ligne), txt = await boite(ligne.locator('.g-txt')), b = await boite(ligne.locator('.btn').first());
    expect(txt.large).toBeGreaterThan(l.large * 0.7);
    expect(b.haut).toBeGreaterThanOrEqual(txt.bas - 1);
    expect(b.droite).toBeLessThanOrEqual(l.droite + 1);
    await cx.close();
  }, 120_000);

  // Une facture de plus chez le premier client. En dernier : elle change la liste.
  it('à la tablette, un client de plusieurs factures garde ses gestes dans la carte, et la somme sur sa ligne', async () => {
    const [id, name] = CLIENTS[0];
    await t.emettre(a, { id: 'f-9', type: 'facture', date: jour(-50), dueDate: jour(-20), clientId: id, lines: [{ label: 'Ciment', qty: 1, unitPrice: 238, vatRate: 0 }] }, { id, name }, '238.000');
    for (const largeur of [768, 1000]) {
      const l = await lignesRelances(largeur);
      expect(l.map((x) => x.dit).filter((x) => x === '2 factures').length, `${largeur}`).toBe(1);
      for (const x of l) { expect([x.gestes, x.petits, x.somme, x.couvre, x.touche], `${largeur} ${JSON.stringify(x)}`).toEqual([3, 0, 1, false, false]); expect(x.sort, `${largeur}`).toBeLessThanOrEqual(0); }
    }
  }, 120_000);
});
