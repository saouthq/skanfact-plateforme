// (1.390.483 ; docs/support.md, « L'accès au dossier ») La lecture du support, des deux côtés, telle que Skander l'a vue le 29/12/2026
// chez un vrai client : l'icône du bandeau étirée sur la moitié de la page (chez le client aussi), le nom du client coupé, le bout de
// chaque ligne d'achat qui débordait (« Ouvrir la p… »), une bande perdue sur certaines pages, des phrases « ton rôle… » et des
// boutons d'écriture que rien ne tenait, et une console qui restait « en attente » après l'accord.
import type { Page } from 'playwright-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { atelier, jourDe, net } from './atelier-ventes.ts';

const a = atelier('lecture-support-483'), MDP = 'Un-bon-mot-de-passe', NOM = 'Maison Ben Ammar & Fils Décoration';
const d = (v: string) => ({ '~n': v });
let jClient = '', jSupport = '', ent = '', acces = '', console1: Page, ouverte: Page | null = null;

const boite = (p: Page, s: string) => p.locator(s).first().evaluate((n) => { const r = n.getBoundingClientRect(); return [Math.round((n as HTMLElement).offsetWidth), Math.round((n as HTMLElement).offsetHeight), getComputedStyle(n.parentElement as HTMLElement, '::before').content, Math.round(r.left)]; });
// Chaque essai se joue aussi seul : l'accès s'accorde par la route du client s'il ne court pas encore, et la page s'ouvre une fois.
const laLecture = async () => {
  if (ouverte) return ouverte;
  if ((await a.api('POST', `/entreprises/${ent}/acces-support/${acces}/repondre`, jClient, { accorder: true, heures: 2 })).statut === 200) await console1.reload();
  const bouton = console1.locator('.c-sp-acces').first().getByRole('button', { name: /Ouvrir/ });
  await bouton.waitFor({ timeout: 20_000 });
  [ouverte] = await Promise.all([console1.context().waitForEvent('page'), cliquer(bouton)]);
  await ouverte.locator('.lec-bandeau').waitFor({ timeout: 20_000 });
  return ouverte;
};
const lire = async (hash: string) => {
  const lecture = await laLecture();
  await lecture.evaluate((h) => { location.hash = h; }, hash);
  await expect.poll(() => lecture.locator('#view h1').count(), { timeout: 15_000 }).toBeGreaterThan(0);
  await lecture.waitForTimeout(500);
};

describe('la lecture du support, des deux côtés', () => {
  beforeAll(async () => {
    jClient = (await a.personne('salma')).jeton;
    // Une vraie entreprise : la console ne montre pas un essai.
    ent = String((await a.api('POST', '/entreprises', jClient, { raisonSociale: NOM })).corps.id);
    const objets: [string, Record<string, unknown>][] = [
      ['clients', { id: 'c1', name: 'Boutique El Medina' }], ['suppliers', { id: 's1', name: 'Général Décor Import' }],
      ...['Lanterne', 'Plateau', 'Coussin'].map((label, i) => ['catalog', { id: `a${i}`, label, reference: `30${1204 + i}`, unit: 'u', ...(i ? {} : { unitPrice: d('24.5') }) }] as [string, Record<string, unknown>]),
      ['purchases', { id: 'p1', kind: 'facture', nature: 'marchandise', supplierId: 's1', supplierName: 'Général Décor Import', number: 'GD 000112/26', subject: 'Lanternes, plateaux, coussins', date: jourDe(-40), dueDate: jourDe(16), lines: [{ label: 'Décoration', qty: 1, unitPrice: d('1840.500'), vatRate: 0 }], payments: [] }],
      ['documents', { id: 'f1', type: 'facture', status: 'brouillon', clientId: 'c1', date: jourDe(-3), dueDate: jourDe(27), lines: [{ label: 'Nappe brodée', qty: 1, unitPrice: d('22.96'), vatRate: 19 }] }]];
    const fiche = ((await a.api('GET', `/entreprises/${ent}/dossier-v10`, jClient)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown>; revision: number }[]).find((x) => x.collection === '_racine' && x.cle === 'company');
    const range = await a.api('POST', `/entreprises/${ent}/dossier-v10`, jClient, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Salma Ben Ammar', name: NOM, city: 'Tunis' } },
      ...objets.map(([collection, contenu], i) => ({ collection, cle: String(contenu.id), rang: i, revision: null, contenu }))] });
    expect(range.statut).toBe(200);
    const email = `karim-lecture-483-${Date.now()}@exemple.tn`;
    await a.api('POST', '/inscription', undefined, { email, nom: 'Karim Gharbi', motDePasse: MDP });
    const j = String((await a.api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await a.api('POST', '/moi/code', j, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(a.admin, email, 'support', 'la lecture du support, 1.390.483');
    const r = await a.api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    jSupport = String((await a.api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    acces = String((await a.api('POST', '/console/support/acces', jSupport, { entreprise: ent, demande: null, motif: 'Vérifier ton arrivage avec toi' })).corps.id);
    expect(acces).toMatch(/^[0-9a-f-]{36}$/);
    console1 = await a.visiteur();
    await console1.context().addInitScript((x) => { if (location.pathname.startsWith('/console/')) sessionStorage.setItem('skanfact.console.jeton', x); }, jSupport);
    await console1.goto(`${a.adresse()}/console/#/clients/${ent}?onglet=support`);
    await console1.locator('.c-sp-acces', { hasText: 'En attente' }).first().waitFor({ timeout: 20_000 });
  }, 180_000);

  it('chez le client, l\'icône du bandeau garde sa taille, et il n\'y en a qu\'une ; l\'accord se voit dans la console sans qu\'on la recharge', async () => {
    const c = await a.ouvrir(jClient, ent, '#/dashboard');
    await c.p.locator('.acc-bandeau.acc-demande').waitFor({ timeout: 20_000 });
    expect((await boite(c.p, '.acc-bandeau .acc-ic')).slice(0, 3)).toEqual([36, 36, 'none']);
    // Une page qui se dessine en deux temps (les Réglages attendent le serveur) réécrit la vue : la demande y reste, sans attendre qu'elle se relise.
    let laisser = () => {};
    const passage = new Promise<void>((ok) => { laisser = ok; });
    await c.p.route(/\/acces-support$/, async (r) => { await passage; await r.continue(); });
    await c.aller('#/parametres');
    await c.p.locator('#rg-acompl').waitFor({ timeout: 15_000 });
    expect(await c.p.locator('#view > .acc-bandeau').count()).toBe(1);
    laisser();
    await cliquer(c.p.locator('.acc-bandeau').getByRole('button', { name: 'Accorder pour 2 heures' }));
    await c.p.locator('.acc-bandeau.acc-actif').waitFor({ timeout: 15_000 });
    expect((await boite(c.p, '.acc-bandeau .acc-ic')).slice(0, 3)).toEqual([36, 36, 'none']);
    // Le mot passe : il se lit d'abord, la carte ensuite (sous charge, il s'effaçait avant qu'on le lise).
    await expect.poll(async () => net(await console1.locator('#c-toast').innerText().catch(() => '')), { timeout: 20_000 }).toMatch(new RegExp(`${NOM} t'ouvre son dossier jusqu'à \\d\\d:\\d\\d`));
    await expect.poll(() => console1.locator('.c-sp-acces').first().getByRole('button', { name: /Ouvrir/ }).count(), { timeout: 25_000 }).toBe(1);
    expect(c.erreurs).toEqual([]);
    await c.cx.close();
  }, 90_000);

  it('au support : la bande sur chaque page, jamais « ton rôle », ni « Guide-moi », ni un geste d\'écriture', async () => {
    const lecture = await laLecture();
    expect((await boite(lecture, '.lec-bandeau .acc-ic')).slice(0, 3)).toEqual([36, 36, 'none']);
    expect(await lecture.locator('#a-bonjour').innerText()).toBe('Accueil');
    // L'application range parfois d'elle-même en s'ouvrant : refusé ici, sans la fenêtre « Rien n'a été enregistré ». Après un geste, une phrase.
    await lecture.waitForTimeout(1500);
    expect(await lecture.locator('#modal-root .modal').count()).toBe(0);
    await lecture.locator('#view h1').first().click();
    await lecture.evaluate(() => (window as unknown as { __enregistrerMaintenant: () => unknown }).__enregistrerMaintenant());
    await expect.poll(async () => net(await lecture.locator('#toast').innerText()), { timeout: 10_000 }).toContain('rien ne s\'enregistre ici');
    expect(await lecture.locator('#modal-root .modal').count()).toBe(0);
    const faux: string[] = [];
    for (const hash of ['#/dashboard', '#/achats', '#/achat/p1', '#/catalogue', '#/parametres', '#/factures', '#/doc/f1', '#/devis', '#/clients', '#/client/c1', '#/fournisseurs', '#/stock', '#/tresorerie', '#/relances', '#/contrats', '#/marges', '#/commandesf', '#/paie']) {
      await lire(hash);
      faux.push(...await lecture.evaluate((h) => {
        const v = document.getElementById('view') as HTMLElement, pb: string[] = [], visible = (n: Element) => (n as HTMLElement).offsetParent !== null;
        if (!v.firstElementChild?.classList.contains('lec-bandeau') || v.querySelectorAll('.lec-bandeau').length !== 1) pb.push('la bande n\'est pas en haut');
        if (/\bton rôle\b/i.test(v.innerText)) pb.push('parle de « ton rôle »');
        if (document.querySelector('.guide-moi, #guide-appel')) pb.push('propose la visite');
        for (const b of v.querySelectorAll('button, a.btn')) {
          const t = (b as HTMLElement).innerText.replace(/\s+/g, ' ').trim();
          if (visible(b) && /^(\+|Créer|Nouveau|Nouvelle|Modifier|Enregistrer|Émettre|Joindre|Régler|Clôturer|Garder|Ranger|Partir)/.test(t)) pb.push(`propose « ${t} »`);
        }
        return pb.map((x) => `${h} : ${x}`);
      }, hash));
    }
    expect(faux).toEqual([]);
    // Les Réglages : ceux du client, en lecture ; le compte de qui lit est à la console.
    await lire('#/parametres');
    await expect.poll(async () => net(await lecture.locator('#rg-acompl').innerText()), { timeout: 10_000 }).toContain('Les réglages de ce client');
    expect(await lecture.locator('[data-rg-page="compte"], .rg-nav [data-rg="compte"]').count()).toBe(0);
  }, 120_000);

  it('la barre dit chez qui l\'on est, en entier, et qui lit ; son menu ramène à la console', async () => {
    const lecture = await laLecture();
    await lire('#/achats');
    expect(await lecture.evaluate(() => {
      const n = document.getElementById('brand-company') as HTMLElement, m = document.getElementById('b-moi') as HTMLElement;
      return { nom: n.innerText, coupe: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1, pastille: document.querySelector('#barre .brand-mark')?.textContent, change: (document.getElementById('brand-btn') as HTMLButtonElement).disabled,
        moi: (m.querySelector('.moi-nom') as HTMLElement).innerText.replace(/\s+/g, ' '), avatar: m.querySelector('.avatar')?.textContent };
    })).toEqual({ nom: NOM, coupe: false, pastille: 'MB', change: true, moi: 'Karim Gharbi Support SkanFact', avatar: 'KG' });
    await cliquer(lecture.locator('#b-moi'));
    const menu = lecture.locator('.sb-moi');
    expect(net(await menu.innerText())).toBe('Karim Gharbi · Support SkanFact Texte plus grand Revenir à la console');
    expect(await menu.getByRole('menuitem', { name: 'Revenir à la console' }).getAttribute('href')).toBe(`/console/#/clients/${ent}?onglet=support`);
    await lecture.keyboard.press('Escape');
  }, 60_000);

  it('le bout d\'une ligne d\'achat tient dans son tableau, et s\'allume avec elle', async () => {
    const lecture = await laLecture();
    for (const largeur of [1440, 1024]) {
      await lecture.setViewportSize({ width: largeur, height: 900 });
      await lire('#/achats');
      const ligne = lecture.locator('.la-table tbody tr.clickable').first(), b = ligne.locator('.row-menu-btn');
      const m = await b.evaluate((n) => { const r = n.getBoundingClientRect(), t = (n.closest('.panel') as HTMLElement).getBoundingClientRect(), s = (n.querySelector('span') as HTMLElement).getBoundingClientRect(); return { dedans: r.right <= t.right && n.scrollWidth <= n.clientWidth + 1, mot: Math.round(s.width), nom: n.getAttribute('aria-label'), titre: (n as HTMLElement).title }; });
      expect(m).toEqual({ dedans: true, mot: 1, nom: 'Ouvrir la pièce', titre: 'Ouvrir la pièce — Lignes, TVA, justificatifs' });
      await ligne.hover();
      await expect.poll(() => ligne.evaluate((n) => [...n.children].map((x) => getComputedStyle(x).backgroundColor)).then((c) => [new Set(c).size, c[0] === 'rgba(0, 0, 0, 0)'])).toEqual([1, false]);
    }
  }, 60_000);

  it('l\'axe d\'un petit graphique tombe juste, et « & » n\'est jamais une initiale', async () => {
    const p = await a.personne('nadia');
    const e = await a.entreprise(p.jeton, { societe: { name: 'Mayatex & Co' }, objets: [['clients', { id: 'c1', name: 'Atelier & Fils' }],
      ['documents', { id: 'f1', type: 'facture', status: 'brouillon', clientId: 'c1', date: jourDe(0), dueDate: jourDe(30), lines: [{ label: 'Nappe', qty: 1, unitPrice: d('22.96'), vatRate: 19 }] }]] });
    await e.emettre('f1', '28.322');
    const c = await a.ouvrir(p.jeton, e.ent, '#/dashboard');
    await c.p.locator('svg.chart').first().waitFor({ timeout: 20_000 });
    expect(await c.p.locator('svg.chart text.lbl[text-anchor="end"]').allTextContents()).toEqual(['0', '11,5', '23']);
    expect(await c.p.locator('#barre .brand-mark').textContent()).toBe('MC');
    await c.aller('#/clients');
    await expect.poll(() => c.p.locator('#view tbody tr', { hasText: 'Atelier & Fils' }).locator('.av').first().textContent(), { timeout: 15_000 }).toBe('AF');
    expect(c.erreurs).toEqual([]);
    await c.cx.close();
  }, 60_000);
});
