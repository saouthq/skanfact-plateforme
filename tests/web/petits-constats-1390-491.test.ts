// Les petits constats des vidéos (1.390.491) : les tableaux d'une fenêtre en tiennent la largeur (35), le bandeau d'un accord demandé se lit d'un trait
// (92), les cases d'« Écrire au support » ne se touchent pas (102), et sans réseau l'envoi d'un devis dit d'attendre (98 et 99). Données inventées.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { monterComptoir } from './atelier-accords.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { intercepter } from './outils-interception.ts';

const ligne = (label: string, unitPrice: number, plus: Obj = {}): Obj => ({ label, description: '', qty: 1, unit: 'u', unitPrice, vatRate: 19, ...plus });
const boite = (p: Page, quoi: string) => p.locator(quoi).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { g: r.left, d: r.right, h: r.top, b: r.bottom }; });

// « Mon ordinateur » : la session gardée sur l'appareil, celle qui garde aussi une saisie sans réseau.
const monOrdinateur = (q: Page) => q.addInitScript(() => { const j = sessionStorage.getItem('skanfact.jeton'); if (j) { localStorage.setItem('skanfact.jeton', j); sessionStorage.removeItem('skanfact.jeton'); } });

describe('les petits constats des vidéos (1.390.491)', () => {
  const a = atelier('petits-constats-491');

  it('dans une fenêtre, le tableau tient toute la largeur, et chaque titre est au-dessus de sa colonne', async () => {
    const nadia = await a.personne('Nadia');
    const e = await a.entreprise(nadia.jeton, { societe: { activity: 'service' }, objets: [['clients', { id: 'c1', name: 'Café El Walima' }], ['suppliers', { id: 's1', name: 'Bois du Sahel' }],
      ['projects', { id: 'A', name: 'Cuisine Ben Salah', clientId: 'c1', status: 'en cours', startDate: jourDe(-20), createdAt: 1, budget: 1500 }], ['projects', { id: 'B', name: 'Placards Ennasr', clientId: 'c1', status: 'en cours', startDate: jourDe(-20), createdAt: 1 }],
      ...[['g1', 'Karim Ben Romdhane', 1450], ['g2', 'Sami Trabelsi', 1180]].map(([id, name, grossSalary]) => ['employees', { id, name, position: 'Menuisier', grossSalary, hireDate: '2024-03-10', contract: 'cdi', active: true }] as [string, Obj]),
      ['purchases', { id: 'aA', kind: 'facture', nature: 'service', number: 'F-aA', date: jourDe(-9), dueDate: jourDe(-9), supplierId: 's1', subject: 'Bois', currency: 'DT', payments: [], attachments: [], withholdingRate: 0, fees: 0, createdAt: 2, projectId: 'A',
        lines: [ligne('Planches de hêtre', 401, { destination: 'charge', deductible: true }), ligne('Quincaillerie', 88.4, { destination: 'charge', deductible: true })] }]] });
    const { cx, p, erreurs } = await a.ouvrir(nadia.jeton, e.ent, '#/affaire/A');
    // Le bouton « ⋯ » d'une ligne vit dans une liste qui se replie : on le touche là où il est.
    const ouvrir = async (menu: string, quoi: RegExp) => { await p.locator(`[data-rowmenu="${menu}"]`).first().evaluate((b) => { (b as HTMLElement).click(); }); await p.getByRole('menuitem').filter({ hasText: quoi }).first().click(); };
    const tient = async (table: string) => {
      await p.locator(table).waitFor({ timeout: 10_000 });
      const t = await boite(p, table), m = await boite(p, '#modal-root .modal'), marge = t.g - m.g;
      expect(marge, table).toBeLessThanOrEqual(28);
      expect(Math.abs((m.d - t.d) - marge), `${table} : autant de place à droite qu'à gauche`).toBeLessThanOrEqual(2);
      return p.locator(table).evaluate((x) => { const tete = [...x.querySelectorAll('thead th')], corps = [...(x.querySelector('tbody tr')?.children ?? [])]; return tete.map((c, i) => Math.round(c.getBoundingClientRect().left - (corps[i]?.getBoundingClientRect().left ?? -999))); });
    };
    await p.locator('[data-rowmenu="aA"]').first().waitFor({ state: 'attached', timeout: 20_000 });
    await ouvrir('aA', /Répartir ses lignes/);
    expect((await tient('#modal-root .rp-t')).every((x) => x === 0)).toBe(true);
    await p.keyboard.press('Escape');
    await p.locator('#modal-root .modal').waitFor({ state: 'detached' });
    await ouvrir('A', /Une semaine d'heures/);
    expect((await tient('#modal-root .hs-t')).every((x) => x === 0)).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('« Écrire au support » : la case du sujet et « Ce qui se passe » ne se touchent pas', async () => {
    const nadia = await a.personne('Rym'), e = await a.entreprise(nadia.jeton);
    const { cx, p, erreurs } = await a.ouvrir(nadia.jeton, e.ent, '#/support');
    await p.getByRole('button', { name: /Écrire au support/ }).first().click();
    await p.locator('#sup-texte-demande').waitFor({ timeout: 10_000 });
    const sujet = await boite(p, '#sup-sujet'), suite = await p.locator('#sup-texte-demande').evaluate((t) => (t.closest('.field') ?? t).getBoundingClientRect().top);
    expect(suite - sujet.b).toBeGreaterThanOrEqual(12);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une remise qui attend l\'accord : l\'icône est sur la ligne du texte, et la phrase dit la remise', async () => {
    const m = await monterComptoir(a, {});
    for (const width of [1440, 1180]) {
      const { cx, p, erreurs } = await m.ouvrir(m.karim, '#/doc/b1', { viewport: { width, height: 900 } });
      const b = p.locator('#accord-banner > .banner');
      await b.waitFor({ timeout: 20_000 });
      expect(net(await b.innerText()), String(width)).toMatch(/^Accord demandé le .+, pour une remise de [\d,]+ % \([\d,]+ % permis sans accord\) : en attente du propriétaire/);
      // L'icône est un dessin posé avant la phrase : la première ligne commence à sa droite, en haut du bandeau, pas dessous.
      // La page peut se redessiner entre-temps (les accords se relisent) : la mesure se refait jusqu'à tenir.
      const place = () => b.evaluate((x) => { const g = x.getBoundingClientRect(), d = document.createRange(); d.selectNodeContents(x.querySelector('span') as Element); const l = d.getClientRects()[0]; return l ? [l.left - g.left > 30, l.top - g.top < 24] : null; }).catch(() => null);
      await expect.poll(place, { message: String(width), timeout: 10_000 }).toEqual([true, true]);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  it('sans réseau, un devis enregistré se dit gardé sur l\'appareil, et l\'envoi dit d\'attendre la connexion ; au retour, tout redevient normal', async () => {
    const nadia = await a.personne('Salma');
    const e = await a.entreprise(nadia.jeton, { societe: { name: 'Froid du Cap', activity: 'service' }, objets: [['clients', { id: 'c1', name: 'Hôtel Marhaba' }]] });
    const { cx, p, erreurs, toast } = await a.ouvrir(nadia.jeton, e.ent, '#/doc/new/devis/client/c1', { avant: monOrdinateur });
    await p.locator('#ed-ajout').waitFor({ timeout: 20_000 });
    await p.locator('#ed-ajout').fill('Contrat annuel'); await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#lines [data-k=label]').count()).toBeGreaterThan(0);
    await p.locator('#save').first().click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toMatch(/^#\/doc\/(?!new)/);
    const phrase = async () => net(await p.locator('#ed-geste').innerText());
    await expect.poll(phrase, { timeout: 15_000 }).toContain('Envoyer le devis');
    expect(await phrase()).not.toContain('Pas de réseau');
    await p.context().setOffline(true);
    await expect.poll(phrase, { timeout: 10_000 }).toContain('Pas de réseau : l\'envoi attend la connexion. La pièce est gardée sur cet appareil : envoie-la à son retour.');
    await p.locator('#ed-geste #email').click();
    await expect.poll(toast).toContain('Pas de réseau : l\'envoi attend la connexion.');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    // Enregistré sans réseau, l'en-tête le dit tout de suite : il attendait sa relecture, toutes les trente secondes.
    const enTete = () => p.locator('#ed-enreg-t').innerText({ timeout: 500 }).then(net).catch(() => '');
    await p.locator('#lines input[data-k=qty]').first().fill('3'); await p.keyboard.press('Tab');
    await p.locator('#save').first().click();
    await expect.poll(async () => [await p.locator('.dirty-dot').isVisible(), await enTete()], { timeout: 8_000 }).toEqual([false, 'gardé sur cet appareil']);
    await p.context().setOffline(false);
    await expect.poll(phrase, { timeout: 20_000 }).not.toContain('Pas de réseau');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone, la petite fenêtre « Hors ligne » se referme d\'elle-même quand la connexion revient', async () => {
    const nadia = await a.personne('Hela'), e = await a.entreprise(nadia.jeton, { objets: [['clients', { id: 'c1', name: 'Hôtel Marhaba' }]] });
    const { cx, p, erreurs } = await a.ouvrir(nadia.jeton, e.ent, '#/clients', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, avant: monOrdinateur });
    await cx.setOffline(true);
    const pastille = p.locator('#barre [data-puce="hors"]'), dit = p.locator('.sb-hors-dit');
    await pastille.waitFor({ timeout: 20_000 });
    await pastille.tap();
    await dit.waitFor({ timeout: 5_000 });
    await cx.setOffline(false);
    await expect.poll(() => dit.count(), { timeout: 20_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une réponse encore en route quand le réseau tombe n\'efface pas « Hors ligne »', async () => {
    const nadia = await a.personne('Olfa'), e = await a.entreprise(nadia.jeton, { objets: [['clients', { id: 'c1', name: 'Hôtel Marhaba' }]] });
    const { cx, p, erreurs } = await a.ouvrir(nadia.jeton, e.ent, '#/clients', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, avant: monOrdinateur });
    const pastille = p.locator('#barre [data-puce="hors"]'), etat = () => p.evaluate(() => (window as unknown as { SkanPoste: { etat: () => { hors: boolean } } }).SkanPoste.etat().hors);
    // Une demande partie avec le réseau, dont la réponse n'arrive qu'après la coupure.
    let lacher = (): void => undefined;
    const retenue = new Promise<void>((ok) => { lacher = ok; }), vue = p.waitForRequest(/\/accords$/);
    await intercepter(p, /\/accords$/, async (r) => { await retenue; await r.fulfill({ status: 200, contentType: 'application/json', body: '{"accords":[]}' }); });
    const lue = p.evaluate(() => (window as unknown as { skanfact: { accords: () => Promise<{ accords: unknown[] }> } }).skanfact.accords().then((x) => x.accords.length));
    await vue;
    await cx.setOffline(true);
    await pastille.waitFor({ timeout: 20_000 });
    // (01/01/2027) Pas même un instant : chaque écran qui suit le réseau se redessinerait, puis se raviserait à la demande suivante.
    await p.evaluate(() => { const w = window as unknown as { dits: boolean[] }; w.dits = []; window.addEventListener('skanposte', (e) => { w.dits.push((e as CustomEvent).detail.hors); }); });
    lacher();
    expect(await lue).toBe(0);
    expect(await etat()).toBe(true);
    expect(await p.evaluate(() => (window as unknown as { dits: boolean[] }).dits)).not.toContain(false);
    expect(await pastille.count()).toBe(1);
    // Le réseau revient pour de bon : la mention s'en va.
    await cx.setOffline(false);
    await expect.poll(etat, { timeout: 20_000 }).toBe(false);
    await expect.poll(() => pastille.count(), { timeout: 5_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);
});
