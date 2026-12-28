// 1.390.396 — ce que la relecture d'avant la mise en ligne a trouvé à l'écran : la TVA d'une dépense sans pièce comptée sans un mot
// (Skander, le 23/12/2026), le brouillon d'un contrat annoncé « à générer » avec un lien vers rien, et une Paie ouverte par une page
// d'avant la mise en ligne, dont les boutons ne faisaient rien.
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { ouvrirOnglet } from './livres.ts';

describe('1.390.396 : la relecture, à l\'écran', () => {
  const a = atelier('relecture-ecrans-1390-396');
  const aujourdhui = jourDe(0), mois = aujourdhui.slice(0, 7);
  const depense = (id: string, plus: Obj = {}): Obj => ({ id, kind: 'depense', date: `${mois}-01`, supplierId: 's1', number: '', subject: 'Fournitures', category: 'Fournitures', status: 'payee', currency: 'DT', attachments: [], payments: [],
    lines: [{ label: 'Cartouches', qty: 1, unitPrice: 20, vatRate: 19, deductible: true, destination: 'charge' }], ...plus });

  it('une dépense sans pièce : la fiche et « TVA à payer » disent la même chose, et le bouton mène à elle ; le brouillon d\'un contrat s\'ouvre', async () => {
    const youssef = await a.personne('youssef');
    const { ent, emettre } = await a.entreprise(youssef.jeton, { regles: { 'timbre.facture': '1000' }, objets: [
      ['accounts', { id: 'b1', name: 'BIAT', kind: 'banque', opening: 9000, openingDate: `${mois}-01`, isDefault: true }],
      ['clients', { id: 'c1', name: 'Hôtel Amilcar', address: 'Rue du Lac, Tunis' }], ['suppliers', { id: 's1', name: 'Papeterie du Centre' }],
      ['purchases', depense('d1')], ['purchases', depense('d2', { subject: 'Câbles', attachments: [{ id: 'x', name: 'facture.pdf', file: '0b9e6c2a-1f4d-4c55-9a7e-2d8f61c0a111' }], lines: [{ label: 'Câbles', qty: 1, unitPrice: 31.5, vatRate: 19, deductible: true, destination: 'charge' }] })],
      ['recurring', { id: 'r1', clientId: 'c1', active: true, every: 'mois', day: 1, nextDate: jourDe(40), subject: 'Maintenance {mois}', lines: [{ label: 'Maintenance', description: '', qty: 1, unit: '', unitPrice: 420, vatRate: 19 }], currency: 'DT', discountRate: 0, withholdingRate: 0 }],
      ['documents', { id: 'f1', type: 'facture', status: 'brouillon', number: '', date: `${mois}-01`, dueDate: `${mois}-01`, clientId: 'c1', subject: 'Site', currency: 'DT', applyStamp: true, withholdingRate: 0, discountRate: 0, regimeTva: 'reel', calcul: 2,
        lines: [{ label: 'Site vitrine', description: '', qty: 1, unit: '', unitPrice: 100, vatRate: 19 }] }],
      ['documents', { id: 'bro', type: 'facture', status: 'brouillon', number: '', recurringId: 'r1', date: aujourdhui, dueDate: aujourdhui, clientId: 'c1', subject: 'Maintenance du mois', currency: 'DT', applyStamp: true, withholdingRate: 0, discountRate: 0, regimeTva: 'reel', calcul: 2,
        lines: [{ label: 'Maintenance', description: '', qty: 1, unit: '', unitPrice: 420.35, vatRate: 19 }] }],
    ] });
    await emettre('f1', '120.000');
    const { p, erreurs, aller, photo } = await a.ouvrir(youssef.jeton, ent, '#/achat/d1');
    await expect.poll(async () => net(await p.locator('#b-totals').innerText().catch(() => '')) + net(await p.locator('#view').innerText()), { timeout: 20_000 }).toContain('TVA déduite : 3,800 DT. Il faut une facture à ton nom : avec un simple ticket, décoche « Déduct. »');
    // (Skander, 23/12/2026) Ce qui est à vérifier se dit une fois, au bas de la page.
    expect([net(await p.locator('#view').innerText()).includes('VÉRIFIER'), await p.locator('#montrer-comptable').count()]).toEqual([false, 1]);
    expect(net(await p.locator('#view').innerText())).not.toMatch(/une fois le ticket joint/);
    await photo('1-depense');
    await aller('#/achat/d2');
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 15_000 }).toContain('TVA récupérable : 5,985 DT');

    await aller('#/compta');
    await ouvrirOnglet(p, 'tva');
    const ligne = p.locator('#vat-sans-piece');
    await ligne.waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#lv-tva .vat-box').innerText())).toContain('TVA déductible sur tes achats Voir 9,785 DT');
    expect(net(await ligne.innerText())).toBe('Dans la TVA déductible, 3,800 DT viennent de 1 achat sans pièce jointe : il te faut une facture à ton nom, un simple ticket ne suffit pas. Voir cet achat');
    await ligne.scrollIntoViewIfNeeded();
    await photo('2-tva');
    await p.locator('#vat-sans-piece-voir').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achat/d1');

    // Le contrat n'a plus rien à générer ce mois-ci : c'est un brouillon qui attend, et on y va.
    await aller('#/tresorerie');
    const contrat = p.locator('#tr-s-ctr-l');
    await contrat.waitFor({ timeout: 15_000 });
    expect(net(await contrat.innerText())).toBe('501,217 DT de contrats à facturer 1 brouillon à émettre : la prévision le compte comme s\'il partait aujourd\'hui Ouvrir le brouillon');
    await photo('3-tresorerie');
    await p.locator('#tr-s-ctr').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/doc/bro');
    await aller('#/tresorerie');
    await p.locator('#t-tabs [data-tab="prevision"]').click();
    await p.locator('#t-prev tr[data-ev]').filter({ hasText: 'Maintenance du mois' }).locator('td').nth(1).click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/doc/bro');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('une page ouverte avant la mise en ligne : la Paie la recharge une fois, là où l\'on allait ; si cela ne suffit pas, elle le dit, sans tourner en rond', async () => {
    const youssef = await a.personne('youssef');
    const { ent } = await a.entreprise(youssef.jeton);
    const { p, erreurs, aller } = await a.ouvrir(youssef.jeton, ent, '#/');
    const chargements = () => p.evaluate(() => Number(sessionStorage.getItem('essai.chargements') ?? 0));
    await p.addInitScript(() => { try { sessionStorage.setItem('essai.chargements', String(Number(sessionStorage.getItem('essai.chargements') ?? 0) + 1)); } catch { /* */ } });
    // Le moteur de la page d'avant, qui ne connaît pas la fonction que la Paie neuve appelle.
    await p.evaluate(() => { delete (window as unknown as { SkanCore: Obj }).SkanCore.compteAEcrire; });
    await aller('#/paie');
    await expect.poll(chargements, { timeout: 20_000 }).toBe(1);
    await expect.poll(async () => net(await p.locator('#view h1').first().innerText().catch(() => '')), { timeout: 20_000 }).toBe('Paie');
    expect(await p.evaluate(() => location.hash)).toBe('#/paie');
    expect(await p.evaluate(() => typeof (window as unknown as { SkanCore: Obj }).SkanCore.compteAEcrire)).toBe('function');
    // Une saisie en cours, dans une autre session : rien ne se recharge, la phrase se dit.
    const q = await p.context().newPage();
    await q.goto(p.url().replace('#/paie', '#/'));
    await q.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await q.evaluate(() => { sessionStorage.removeItem('skanfact.version_paie'); (window as unknown as Obj).__ici = true; delete (window as unknown as { SkanCore: Obj }).SkanCore.compteAEcrire; window.onbeforeunload = () => ''; location.hash = '#/paie'; });
    await expect.poll(async () => net(await q.locator('#toast').innerText().catch(() => '')), { timeout: 20_000 }).toContain('recharge la page avant de continuer');
    expect(await q.evaluate(() => (window as unknown as Obj).__ici)).toBe(true);
    await q.close({ runBeforeUnload: false });
    // Le même ancien moteur après le rechargement (une copie gardée sur le poste) : un seul rechargement, et la phrase.
    await p.addInitScript(() => { let c: Obj | undefined; Object.defineProperty(window, 'SkanCore', { configurable: true, get: () => c, set: (v: Obj) => { delete v.compteAEcrire; c = v; } }); });
    await p.reload();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 20_000 }).toContain('Une version neuve de SkanFact est en ligne : recharge la page avant de continuer.');
    await p.waitForTimeout(1500);
    expect(await chargements()).toBe(2);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
