// La tablette qu'on touche (1.390.432, constats 8 et 9 de l'audit du téléphone, 25/12/2026). Un tableau d'argent dessiné pour un ordinateur
// demandait plus de place que l'écran, et ce qui sortait était la DERNIÈRE colonne : le Crédit du livre-journal, le solde d'un compte, la VNC
// d'un bien, le Reste d'une facture. Rien ne le disait : la colonne « Actions » collée à droite passait simplement dessus.
//
//   - à chaque taille de tablette, aucune colonne n'est hors de son cadre ni sous la colonne collée, au Cabinet comme dans l'entreprise ;
//   - une colonne qui se replie est dite ailleurs, dans la même rangée ;
//   - les repères de cette mise en page ne parlent qu'aux tableaux : un onglet n'affiche pas son nom deux fois ;
//   - à la souris, à la même largeur, tout est comme avant.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { jour, monterTelephone, photo, type Artisan, type Ecran } from './outils-telephone.ts';
import { ouvrirLivre } from './livres.ts';

const DEBOUT: Ecran = { largeur: 820, hauteur: 1180, doigt: true };
const TAILLES: Ecran[] = [{ largeur: 768, hauteur: 1024, doigt: true }, DEBOUT, { largeur: 1024, hauteur: 768, doigt: true }, { largeur: 1180, hauteur: 820, doigt: true }, { largeur: 1280, hauteur: 800, doigt: true }];
const compta = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
const EMP = { id: 'e-1', name: 'Mohamed Aziz Ben Abdallah', position: 'Chef d\'équipe des livraisons', grossSalary: 1450.5, hireDate: '2024-01-15', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'virement', iban: '08100123456789012359', cin: '09876543' };
const SAISIE = { gross: 1450.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
const CLIENT = { id: 'c-long', name: 'Société Méditerranéenne de Matériaux de Construction et de Travaux Publics' };
const LIGNE = { label: 'Ciment gris 50 kg, livraison sur chantier', qty: 10, unit: 'sac', unitPrice: 100, vatRate: 19 };

// Ce qui ne se voit pas dans les tableaux de la page : une cellule hors du cadre qui défile, ou sous une colonne collée. `lus` compte les
// tableaux mesurés : une page restée vide ne prouve rien.
const caches = (p: Page) => p.evaluate(() => {
  const dehors: string[] = []; let lus = 0;
  for (const t of document.querySelectorAll<HTMLTableElement>('#view table')) {
    if (!t.checkVisibility() || !t.rows.length) continue;
    lus += 1;
    let c: HTMLElement | null = t.parentElement;
    while (c && c !== document.body && getComputedStyle(c).overflowX === 'visible') c = c.parentElement;
    const cadre = c && c !== document.body ? c : document.documentElement;
    const droite = Math.min(cadre.getBoundingClientRect().left + cadre.clientLeft + cadre.clientWidth, document.documentElement.clientWidth);
    const tr = [...t.querySelectorAll('tbody tr')].sort((a, b) => b.children.length - a.children.length)[0] ?? t.rows[0];
    const cases = [...(tr?.children ?? [])] as HTMLElement[], collees = cases.filter((x) => getComputedStyle(x).position === 'sticky');
    cases.forEach((x, i) => {
      const b = x.getBoundingClientRect();
      if (!b.width || collees.includes(x)) return;
      const sous = collees.some((y) => { const g = y.getBoundingClientRect(); return b.right > g.left + 1 && b.left < g.right - 1; });
      if (b.right > droite + 1 || sous) dehors.push(`${(t.tHead?.rows[0]?.cells[i]?.textContent ?? `colonne ${i + 1}`).trim()} ${sous ? 'sous la colonne collée' : `dehors de ${Math.round(b.right - droite)}`}`);
    });
  }
  return { lus, dehors };
});
// Le texte ajouté par la mise en page après un élément (« none » : rien).
const ajoute = (p: Page, sel: string) => p.locator(sel).first().evaluate((x) => getComputedStyle(x, '::after').content);

describe('les tableaux à la tablette', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  const an = jour().slice(0, 4);
  beforeAll(async () => {
    t = await monterTelephone('tablette-432');
    a = await t.artisan([['clients', CLIENT], ['suppliers', { id: 's-long', name: 'Les Grands Moulins et Ciments de Bizerte et du Nord' }],
      ['catalog', { id: 'ciment', label: 'Ciment gris 50 kg haute résistance pour ouvrages maritimes', unit: 'sac', unitPrice: 1250, vatRate: 19, tracked: true, initialQty: 1000 }],
      ['purchases', { id: 'p-1', kind: 'facture', number: 'CIM-004571', supplierId: 's-long', date: jour(), createdAt: 1, payments: [], lines: [{ label: 'Ciment en vrac', qty: 1200, unitPrice: 18.25, vatRate: 19, destination: 'stock', itemId: 'ciment' }] }],
      ['employees', EMP],
      ['payslips', { id: 'b-1', employeeId: 'e-1', year: Number(an), month: Number(jour().slice(5, 7)), ...SAISIE, computed: compta.computePayslip(EMP, SAISIE, compta.baremesPaie({})), paidDate: '', method: 'virement', issuedAt: jour() }]]);
    await t.societe(a, { setupDone: true });
    await t.emettre(a, { id: 'f-1', type: 'facture', date: jour(), clientId: CLIENT.id, lines: [LIGNE] }, CLIENT, '1190.000');
    await t.emettre(a, { id: 'f-2', type: 'facture', date: jour(-40), dueDate: jour(-10), clientId: CLIENT.id, lines: [LIGNE] }, CLIENT, '1190.000');
    await t.regler(a, 'f-2', 500);
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  // Chaque page, à chaque taille : ce qui manque, avec la page et la largeur. La page se reconnaît à ce qu'elle seule contient.
  const mesurer = async (p: Page, pages: [string, string, ((p: Page) => Promise<unknown>)?][]) => {
    const mal: string[] = [];
    for (const [h, a_elle, aller] of pages) {
      await p.setViewportSize({ width: DEBOUT.largeur, height: DEBOUT.hauteur });
      await p.evaluate((x) => { location.hash = x; }, h);
      await p.locator(a_elle).first().waitFor({ timeout: 20_000 }); await aller?.(p); await t.plusTard(p);
      // Un compte du grand livre, un tiers du lettrage : repliés, leurs tableaux ne se mesurent pas.
      await p.evaluate(() => { for (const d of document.querySelectorAll<HTMLDetailsElement>('#view details')) d.open = true; });
      for (const e of TAILLES) {
        await p.setViewportSize({ width: e.largeur, height: e.hauteur }); await p.waitForTimeout(200);
        const m = await caches(p);
        if (!m.lus) mal.push(`${h} à ${e.largeur} : aucun tableau`);
        mal.push(...m.dehors.map((x) => `${h} à ${e.largeur} : ${x}`));
      }
    }
    return mal;
  };

  it('l\'entreprise : aucun montant hors de l\'écran, et ce qui se replie est dit dans la rangée', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', DEBOUT);
    expect(await mesurer(p, [['#/factures', 'tr:has-text("FAC-")'], ['#/client/c-long', '.cf-fiche tr:has-text("FAC-")'], ['#/fournisseur/s-long', '.cf-fiche tr:has-text("CIM-004571")'],
      ['#/catalogue', 'td:has-text("Ciment gris 50 kg")'], ['#/compta', '.cm-bande', (q) => ouvrirLivre(q, 'ventes', jour())], ['#/salarie/e-1', '.pa-fiche table']])).toEqual([]);

    // Au bout d'une rangée, « ⋯ » seul : la place du mot « Actions » est rendue aux montants. La règle se lit sur le bouton : le tableau peut
    // tenir quand même, selon la police de la machine.
    await p.evaluate(() => { location.hash = '#/client/c-long'; }); await p.setViewportSize({ width: 820, height: 1180 });
    const gestes = p.locator('.cf-fiche tr:has-text("FAC-") .row-menu-btn');
    await expect.poll(() => gestes.evaluateAll((l) => l.map((x) => `${Math.round(x.getBoundingClientRect().width)} ${getComputedStyle(x).fontSize} ${getComputedStyle(x, '::before').content}`)),
      { timeout: 20_000 }).toEqual(['44 0px "⋯"', '44 0px "⋯"']);

    await t.aller(p, '#/catalogue', /Catalogue/); await p.setViewportSize({ width: 820, height: 1180 });
    const nom = p.locator('td:has-text("Ciment gris 50 kg")').first();
    await nom.waitFor();
    // (1.390.468) L'unité et la TVA se lisent avec le prix, à toutes les largeurs.
    expect((await nom.locator('xpath=..').locator('.k-prix').innerText()).replace(/\s+/g, ' ')).toMatch(/\/ sac .*TVA 19 %/);
    // Un onglet porte aussi un repère `data-tab` : la mise en page ne s'en sert pas, son nom ne s'écrit qu'une fois.
    expect(await ajoute(p, '#view [data-tab]')).toBe('none');
    await photo(p, 'tablette-432-catalogue');
    // Le statut replié se lit sous le client avec le mot de la pastille (« émise »), pas avec celui du fichier (« envoyée »).
    await t.aller(p, '#/compta', /Comptabilité/);
    const client = p.locator('tr:has-text("FAC-") td[data-dit-deb]:has-text("Société Méditerranéenne")').first();
    await client.waitFor();
    expect(await client.evaluate((x) => getComputedStyle(x, '::after').content)).toBe('"émise"');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('la fiche d\'un salarié : ses blocs passent sous le tableau des bulletins, jamais dessus', async () => {
    const { cx, p } = await t.ouvrir(a, '#/salarie/e-1', DEBOUT);
    await p.locator('.pa-fiche table').first().waitFor();
    for (const e of TAILLES) {
      await p.setViewportSize({ width: e.largeur, height: e.hauteur }); await p.waitForTimeout(150);
      const [bulletins, blocs] = await p.evaluate(() => ['.pa-fiche table', '.pa-fiche-d'].map((s) => (document.querySelector(s) as HTMLElement).getBoundingClientRect().toJSON() as { top: number; bottom: number }));
      expect((blocs as { top: number }).top, `à ${e.largeur}`).toBeGreaterThanOrEqual((bulletins as { bottom: number }).bottom);
    }
    await photo(p, 'tablette-432-salarie');
    await cx.close();
  }, 120_000);

  it('à la souris, à la même largeur : chaque colonne reste à sa place et rien ne s\'ajoute', async () => {
    const { cx, p } = await t.ouvrir(a, '#/client/c-long', { ...DEBOUT, doigt: false });
    const rangee = p.locator('.cf-fiche tr:has-text("FAC-")').first();
    await rangee.waitFor();
    const repliees = await rangee.locator('.deb-non').evaluateAll((l) => l.map((x) => x.getBoundingClientRect().width));
    expect(repliees.length).toBeGreaterThan(0);
    expect(Math.min(...repliees)).toBeGreaterThan(20);
    expect(await rangee.locator('[data-dit-deb]').first().evaluate((x) => getComputedStyle(x, '::after').content)).toBe('none');
    expect(await rangee.locator('.row-menu-btn').first().evaluate((x) => getComputedStyle(x).fontSize)).not.toBe('0px');
    await cx.close();
  }, 120_000);

  it('au Cabinet : le Débit et le Crédit de chaque livre se lisent en entier, la saisie garde son libellé, et « Confier à… » s\'ouvre de « ⋯ »', async () => {
    const cab = await t.comptable(a, false);
    // (1.390.480) En janvier, le livre qu'un cabinet ouvre est celui de l'année finie ; celui de l'exemple commence par son bilan d'ouverture, pas par des à-nouveaux.
    const anLivre = jour().slice(5, 7) === '01' ? String(Number(an) - 1) : an;
    const REPORT = '#c-livres tr:has-text("AN-"), #c-livres tr:has-text("OUVERTURE")';
    const cx = await t.navigateur.newContext({ viewport: { width: DEBOUT.largeur, height: DEBOUT.hauteur }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    // Un dossier d'exemple entier : des livres remplis, avec leurs à-nouveaux.
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossiers`);
    await p.locator('[data-pas="decouverte"]').waitFor({ timeout: 30_000 }); await t.plusTard(p);
    await p.locator('[data-pas="decouverte"]').click();
    await p.locator('#ex-charge').waitFor({ timeout: 20_000 }); await p.locator('#ex-charge').waitFor({ state: 'detached', timeout: 200_000 });
    await p.locator('#demo-banner').waitFor({ timeout: 30_000 });
    const d = `#/dossier/${/#\/dossier\/([^/]+)/.exec(p.url())?.[1] ?? ''}/comptabilite`;

    expect(await mesurer(p, [[`${d}/journal/${anLivre}`, REPORT], [`${d}/balance/${anLivre}`, '#c-livres tr:has-text("Capital social")'], [`${d}/grand-livre/${anLivre}`, '.gl-compte[data-gl]'],
      [`${d}/lettrage/${anLivre}`, '.lt-tiers'], [`${d}/revision/${anLivre}`, '#rv-hors, .cy-carte'], [`${d}/immobilisations/${anLivre}`, 'td:has-text("Four rotatif")'], [`${d}/liasse/${anLivre}`, '#li-salaires'], ['#/dossiers', '.cd-table tr[data-id]']])).toEqual([]);

    const aller = async (h: string, sel: string) => { await p.evaluate((x) => { location.hash = x; }, h); await p.locator(sel).first().waitFor({ timeout: 20_000 }); await t.plusTard(p); };
    await p.setViewportSize({ width: 820, height: 1180 });
    // Couchée, il reste de quoi écrire un numéro à cinq chiffres et des millions : quarante points de moins, et rien ne passe sous la colonne des gestes.
    await p.setViewportSize({ width: 1180, height: 820 });
    await aller(`${d}/journal/${anLivre}`, REPORT);
    expect(await p.locator('#c-livres .scroll-x').first().evaluate((x) => { const e = x as HTMLElement; e.style.width = `${e.clientWidth - 40}px`; const trop = e.scrollWidth - e.clientWidth; e.style.width = ''; return trop; })).toBe(0);
    await p.setViewportSize({ width: 820, height: 1180 });
    // Le livre-journal : le journal et le numéro, repliés, se lisent sous la date.
    await aller(`${d}/journal/${anLivre}`, REPORT);
    expect(await p.locator('#c-livres td[data-dit-deb*="n°"]').first().evaluate((x) => getComputedStyle(x, '::after').content)).toMatch(/^"AN · n° \d+"$/);
    await photo(p, 'tablette-432-journal');
    // Le grand livre : six colonnes debout, le journal et la lettre repliés sous la date. Compté : la largeur de la page ne le dit pas avec toutes les polices.
    await aller(`${d}/grand-livre/${anLivre}`, '.gl-compte[data-gl]');
    const compte = p.locator('.gl-compte[data-gl]').first();
    await compte.evaluate((x) => { (x as HTMLDetailsElement).open = true; });
    expect(await compte.locator('tbody tr').first().evaluate((tr) => [...tr.children].filter((c) => getComputedStyle(c).visibility === 'visible').length)).toBe(6);
    // La balance : le débiteur et le créditeur tiennent dans une colonne, le sens après le montant, sur une ligne.
    await aller(`${d}/balance/${anLivre}`, '#c-livres tr:has-text("Capital social")');
    const solde = p.locator('#c-livres tr:has-text("Capital social") [data-dit-paire]').last();
    expect(await solde.evaluate((x) => getComputedStyle(x, '::before').content)).toMatch(/^"[\d\u202f\u00a0]+,\d{3}\u00a0C"$/);
    // La saisie : le libellé, tombé à 18 points, se tape.
    await aller(`${d}/saisie/${anLivre}`, '.sa-grille');   // l'exercice ouvert de l'exemple ; en janvier, la nouvelle année n'a pas encore de livre
    const libelle = await p.evaluate(() => {
      const g = document.querySelector('.sa-grille') as HTMLTableElement, i = [...(g.tHead?.rows[0]?.cells ?? [])].findIndex((x) => /Libellé/.test(x.textContent ?? ''));
      return g.tBodies[0]?.rows[0]?.cells[i]?.querySelector('input')?.getBoundingClientRect().width ?? 0;
    });
    expect(libelle).toBeGreaterThan(140);   // 155 ; sans la place reprise aux montants, il retombe à 107
    await photo(p, 'tablette-432-saisie');

    // Tous les dossiers : les deux boutons du survol n'y sont plus, « Confier à… » s'ouvre de « ⋯ », dans l'écran.
    await aller('#/dossiers', '.cd-table tr[data-id]');
    await p.locator('.cd-table [data-cd-menu]').first().tap();
    await p.locator('.cd-table .tb-mw button:has-text("Confier à")').first().tap();
    const choix = p.locator('.cd-table .cd-cf').first();
    await choix.waitFor();
    const b = await choix.evaluate((x) => { const r = x.getBoundingClientRect(); return { gauche: r.left, droite: document.documentElement.clientWidth - r.right, haut: r.height }; });
    expect(b.haut).toBeGreaterThan(40);
    expect(Math.min(b.gauche, b.droite)).toBeGreaterThanOrEqual(0);
    await photo(p, 'tablette-432-confier');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 480_000);
});
