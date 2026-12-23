// Le quatrième essai, sur un iPhone (1.390.389 ; docs/telephone.md, « Le plombier ») : ce que la pièce dit en gros au bas de
// l'écran, et ce qu'elle doit dire en haut, avant le geste.
//   - une facture ou un achat touché par un règlement ou un avoir dit ce qui RESTE à payer, et sur combien ;
//   - un avoir dit en tête qu'on écrit ce qu'on enlève, et au pied ce qu'il laissera à payer ;
//   - un avertissement, une saisie à reprendre, la version d'un autre poste se lisent au-dessus du formulaire ;
//   - une facture qu'on quitte se garde sans question ; « Ne pas la garder » la retire vraiment.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boite, choisirClient, IPHONE, jour, ligneLibre, monterTelephone, net, photo, taper } from './outils-telephone.ts';

describe('le pied et le haut d\'une pièce, sur un iPhone', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { t = await monterTelephone('pied'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Rue de Marseille, Ben Arous' };
  const ligne = (label: string, qty: number, unitPrice: number, plus = {}) => ({ label, description: '', qty, unit: 'h', unitPrice, vatRate: 19, ...plus });
  const pied = '#ed-geste .ed-net-tel';

  it('une facture dit ce qui RESTE à payer après un acompte, un avoir ou un solde, et le garde quand la page se met à jour', async () => {
    const a = await t.artisan([['clients', rafika]]);
    const facture = (id: string, qte: number) => t.emettre(a, { id, type: 'facture', date: jour(), clientId: 'c-rafika', lines: [ligne('Dépannage', qte, 25)] }, rafika, (qte * 29.75).toFixed(3));
    await facture('neuve', 4); await facture('acompte', 8); await facture('soldee', 2);
    const avoirs = [await facture('corrigee', 5), await facture('annulee', 3)] as const;
    await t.regler(a, 'acompte', 170); await t.regler(a, 'soldee', 59.5);
    await t.emettre(a, { id: 'av1', type: 'avoir', date: jour(), clientId: 'c-rafika', creditOf: 'corrigee', creditOfNumber: avoirs[0], creditReason: 'Erreur', lines: [ligne('Dépannage', 3, 25)] }, rafika, '89.250');
    await t.emettre(a, { id: 'av2', type: 'avoir', date: jour(), clientId: 'c-rafika', creditOf: 'annulee', creditOfNumber: avoirs[1], creditReason: 'Annulation totale', lines: [ligne('Dépannage', 3, 25)] }, rafika, '89.250');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/neuve');
    const lu = async (id: string) => { await t.aller(p, `#/doc/${id}`, /^FAC-/); await p.locator(pied).waitFor(); await p.waitForTimeout(300); return net(await p.locator(pied).innerText()); };
    expect(await lu('neuve')).toBe('Net à payer 119,000 DT');
    expect(await lu('acompte')).toBe('Reste à payer sur 238,000 68,000 DT');
    await photo(p, 'reste-a-payer');
    expect(await lu('corrigee')).toBe('Reste à payer sur 148,750 59,500 DT');
    // Soldée, ou annulée par son avoir : « plus rien n'est dû » et zéro, jamais le montant du départ au-dessus.
    expect(await lu('soldee')).toBe('Reste à payer sur 59,500 0,000 DT');
    expect(await lu('annulee')).toBe('Reste à payer sur 89,250 0,000 DT');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('un achat réglé en partie dit son reste, et le recompte pendant qu\'on le modifie', async () => {
    const a = await t.artisan([['suppliers', { id: 's1', name: 'Quincaillerie El Bahri' }],
      ['purchases', { id: 'p1', kind: 'facture', number: 'QB-77', supplierId: 's1', date: jour(), createdAt: 1, lines: [{ ...ligne('Tube cuivre', 10, 10), destination: 'charge' }], payments: [{ id: 'r1', date: jour(), amount: 50, method: 'especes', reference: '' }] }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/p1');
    await p.locator(pied).waitFor();
    expect(net(await p.locator(pied).innerText())).toBe('Reste à payer sur 119,000 69,000 DT');
    await t.aller(p, '#/achat/p1/modifier', /./);
    const qte = p.locator('#b-lines tr:first-child [data-k=qty]');
    // Les lignes peuvent se redessiner une fois à l'arrivée (les règles du jour se lisent) : on vise la case posée.
    await expect.poll(() => qte.scrollIntoViewIfNeeded({ timeout: 2_000 }).then(() => true, () => false), { timeout: 10_000 }).toBe(true);
    await taper(qte, '20');
    await qte.evaluate((e) => (e as HTMLInputElement).blur());
    await expect.poll(async () => net(await p.locator(pied).textContent() ?? ''), { timeout: 5_000 }).toBe('Reste à payer sur 238,000188,000 DT');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un avoir dit en tête ce qu\'on y écrit, au pied ce qu\'il laissera, et l\'émission redit le reste', async () => {
    const a = await t.artisan([['clients', rafika]]);
    const fac = await t.emettre(a, { id: 'f1', type: 'facture', date: jour(), clientId: 'c-rafika', lines: [ligne('Dépannage', 5, 25), ligne('Déplacement', 1, 30)] }, rafika, '184.450');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/avoir/f1');
    const phrase = p.locator('#ed-avoir-sur');
    expect(net(await phrase.innerText())).toContain('Écris ce que tu ENLÈVES de la facture, pas le bon nombre : 5 heures facturées au lieu de 2, tu mets 3.');
    expect((await boite(phrase)).bas).toBeLessThanOrEqual((await boite(p.locator('.ed-entete'))).haut);
    expect((await boite(phrase)).haut).toBeLessThan(IPHONE.hauteur);
    expect(net(await p.locator(pied).innerText())).toBe('Montant de l\'avoir ne laisse rien à payer 184,450 DT');
    // Mongi retire 3 heures, et garde le déplacement : le pied suit.
    await p.locator('#ed-tel-l .t-l').nth(1).tap();
    await p.locator('.t-feuille [data-tf-suppr]').tap();
    await p.locator('#ed-tel-l .t-l').first().tap();
    await taper(p.locator('.t-feuille [data-tf="qty"]'), '3');
    await p.locator('.t-feuille [data-tf-ok]').tap();
    await expect.poll(async () => net(await p.locator(pied).innerText()), { timeout: 5_000 }).toBe('Montant de l\'avoir laisse 95,200 DT à payer 89,250 DT');
    await p.evaluate(() => window.scrollTo(0, 0));
    await photo(p, 'avoir-haut');
    // Au bout de la page, rien ne reste sous le pied fixe : ce qu'il couvre est réservé dessous.
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const bout = await p.evaluate(() => ({ pied: document.querySelector('#ed-geste')?.getBoundingClientRect().top ?? 0,
      dernier: Math.max(...[...document.querySelectorAll('#view .editor > .ed-gauche > *, #view .editor > .ed-droite > *:not(#ed-geste)')].filter((x) => (x as HTMLElement).offsetParent).map((x) => x.getBoundingClientRect().bottom)) }));
    expect(bout.dernier).toBeLessThanOrEqual(bout.pied);
    await p.locator('#ed-geste #issue').tap();
    const recap = p.locator('#modal-root .recap-emission');
    await recap.waitFor();
    expect(net(await recap.innerText())).toContain(`Reste à payer sur ${fac} 95,200 DT`);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un avertissement et une saisie à reprendre se lisent au-dessus du formulaire', async () => {
    const a = await t.artisan([['clients', rafika], ['documents', { id: 'eur', type: 'facture', number: '', status: 'brouillon', date: jour(), dueDate: jour(30), clientId: 'c-rafika', createdAt: 1, currency: 'EUR', exchangeRate: '', discountRate: 0, withholdingRate: 0, payments: [], lines: [ligne('Dépannage', 1, 25)] }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/eur', IPHONE, { garde: true });
    const manque = p.locator('#ed-bandeaux .bandeau').filter({ hasText: 'taux de change' });
    await manque.waitFor();
    expect((await boite(manque)).bas).toBeLessThanOrEqual((await boite(p.locator('.ed-entete'))).haut);
    // Un devis commencé sur ce téléphone, l'onglet fermé : « Reprendre » attend en haut, dans l'écran, et la page reste en haut.
    await t.aller(p, '#/doc/new/devis', /devis/i);
    await choisirClient(p, 'Rafika');
    await ligneLibre(p, 'Pose du chauffe-eau');
    await taper(p.locator('.t-feuille [data-tf="unitPrice"]'), '480');
    await p.locator('.t-feuille [data-tf-ok]').tap();
    await p.waitForTimeout(2_000);
    await p.reload();
    const carte = p.locator('#ed-reprendre');
    await carte.waitFor({ timeout: 20_000 });
    const ou = await boite(carte);
    expect(ou.haut).toBeGreaterThanOrEqual(0);
    expect(ou.bas).toBeLessThanOrEqual(IPHONE.hauteur - 84);
    for (const id of ['#ed-reprendre-ok', '#ed-reprendre-non']) expect((await boite(p.locator(id))).grand).toBeGreaterThanOrEqual(44);
    await photo(p, 'reprendre');
    await p.locator('#ed-reprendre-ok').tap();
    await expect.poll(async () => net(await p.locator('#ed-tel-l .t-l .m').first().innerText().catch(() => '')), { timeout: 5_000 }).toBe('480,000');
    expect(await p.evaluate(() => window.scrollY)).toBeLessThan(150);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la version d\'un autre appareil se montre à l\'écran, avec ses deux boutons à portée', async () => {
    const a = await t.artisan([['clients', rafika], ['documents', { id: 'dv', type: 'devis', number: 'DEV-2026-001', status: 'brouillon', date: jour(), dueDate: jour(30), clientId: 'c-rafika', createdAt: 1, discountRate: 0, withholdingRate: 0, payments: [], lines: [ligne('Dépannage', 1, 25)] }]]);
    const emna = await t.ouvrir(a, '#/doc/dv');
    const mongi = await t.ouvrir(a, '#/doc/dv');
    const changer = async (p: typeof emna.p, qte: string) => {
      await p.locator('#ed-tel-l .t-l').first().tap();
      await taper(p.locator('.t-feuille [data-tf="qty"]'), qte);
      await p.locator('.t-feuille [data-tf-ok]').tap();
      await p.locator('#ed-geste #save').tap();
    };
    await changer(emna.p, '2');
    await expect.poll(async () => net(await emna.p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/enregistré/i);
    // Mongi enregistre du bas de sa page, où il était en train de lire.
    await mongi.p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await changer(mongi.p, '3');
    const bandeau = mongi.p.locator('#ed-conflit');
    await bandeau.waitFor({ timeout: 15_000 });
    const mienne = bandeau.locator('[data-conflit=mienne]');
    await expect.poll(async () => { const r = await boite(mienne); return r.haut >= 0 && r.bas <= IPHONE.hauteur - 84; }, { timeout: 5_000 }).toBe(true);
    expect((await boite(mienne)).grand).toBeGreaterThanOrEqual(44);
    await photo(mongi.p, 'conflit');
    await mienne.tap();
    await expect.poll(async () => net(await mongi.p.locator('#ed-tel-l .t-l small').first().innerText()), { timeout: 10_000 }).toMatch(/^3 h/);
    expect([...emna.erreurs, ...mongi.erreurs]).toEqual([]);
    await emna.cx.close(); await mongi.cx.close();
  }, 150_000);

  it('une facture qu\'on quitte se garde sans question, et « Ne pas la garder » la retire vraiment', async () => {
    const a = await t.artisan([['clients', rafika]]);
    const brouillons = async () => (JSON.stringify(await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).match(/Fuite sous évier/g) ?? []).length;
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/facture');
    const commencer = async () => {
      await choisirClient(p, 'Rafika');
      await ligneLibre(p, 'Fuite sous évier');
      await taper(p.locator('.t-feuille [data-tf="unitPrice"]'), '11');
      await p.locator('.t-feuille [data-tf-ok]').tap();
      await p.locator('.sb-onglets a[href="#/dashboard"]').tap();
    };
    await commencer();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 5_000 }).toBe('#/dashboard');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    await expect.poll(async () => net(await p.locator('#toast').innerText()), { timeout: 5_000 }).toContain('Facture gardée dans tes brouillons');
    await expect.poll(brouillons, { timeout: 10_000 }).toBeGreaterThan(0);
    await photo(p, 'facture-gardee');
    await p.locator('#toast-undo').tap();
    await expect.poll(brouillons, { timeout: 10_000 }).toBe(0);
    // Sans client, rien ne peut se garder : la question se pose, et « Quitter sans enregistrer » ne garde rien.
    await p.evaluate(() => { location.hash = '#/doc/new/facture'; });
    await ligneLibre(p, 'Fuite sous évier');
    await p.locator('.t-feuille [data-tf-ok]').tap();
    await p.locator('.sb-onglets a[href="#/dashboard"]').tap();
    const quitter = p.getByRole('button', { name: 'Quitter sans enregistrer', exact: true });
    await quitter.waitFor({ timeout: 5_000 });
    await p.waitForTimeout(2_000);
    await quitter.tap();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 5_000 }).toBe('#/dashboard');
    await p.waitForTimeout(1_000);
    expect(await brouillons()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);
});
