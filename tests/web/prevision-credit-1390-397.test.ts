// 1.390.397 (relecture) — Le crédit de TVA que le cabinet a déposé en décembre se lit chez l'entreprise, en janvier : la page TVA
// le reprend et dit d'où il vient, et la prévision ne fait plus sortir une TVA que ce crédit couvre. La règle du calcul est tenue
// par tests/moteur/prevision-credit-1390-397.test.ts ; ici, ce que les deux écrans en disent, d'une année à l'autre.
import { describe, expect, it } from 'vitest';
import { atelier, net } from './atelier-ventes.ts';
import { ouvrirOnglet } from './livres.ts';

describe('1.390.397 : le crédit de TVA déposé par le cabinet', () => {
  const a = atelier('prevision-credit-1390-397');

  it('la page TVA de janvier part du crédit déposé en décembre, et la prévision ne le fait pas sortir', async () => {
    const amel = await a.personne('amel'), leila = await a.personne('leila');
    const { ent, emettre } = await a.entreprise(amel.jeton, { objets: [
      ['accounts', { id: 'b1', name: 'BIAT', kind: 'banque', opening: 9000, openingDate: '2025-12-01', isDefault: true }],
      ['clients', { id: 'c1', name: 'Hôtel Amilcar' }],
      ['documents', { id: 'f1', type: 'facture', status: 'brouillon', number: '', date: '2026-01-12', dueDate: '2026-01-12', clientId: 'c1', subject: 'Site', currency: 'DT', applyStamp: false, withholdingRate: 0, discountRate: 0, regimeTva: 'reel', calcul: 2,
        lines: [{ label: 'Site vitrine', description: '', qty: 1, unit: '', unitPrice: 1234.5, vatRate: 19 }] }],
    ] });
    await emettre('f1', '1469.055');
    // Leila tient ses déclarations. Ses livres portent un crédit d'avant SkanFact, rangé au 436400 : décembre en reporte 481,250.
    const cab = (await a.api('POST', '/cabinets', leila.jeton, { nom: 'Cabinet Jlassi' })).corps;
    const mandat = String((await a.api('POST', `/entreprises/${ent}/mandat`, amel.jeton, { codeCabinet: String(cab.code), perimetre: ['comptabilite', 'declarations'] })).corps.mandat);
    expect((await a.api('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, leila.jeton)).statut).toBe(200);
    expect((await a.api('POST', `/entreprises/${ent}/compta/exercices`, leila.jeton, { annee: 2025, ouverture: [] })).statut).toBe(201);

    const lesDeux = async () => {
      const { p, erreurs } = await a.ouvrir(amel.jeton, ent, '#/compta', { avant: (x) => x.clock.setFixedTime(new Date('2026-02-10T10:00:00+01:00')) });
      await ouvrirOnglet(p, 'tva');
      await expect.poll(() => p.locator('#c-month').inputValue(), { timeout: 15_000 }).toBe('01');
      return { p, erreurs };
    };
    const tresorerie = async (p: Awaited<ReturnType<typeof lesDeux>>['p']) => {
      await p.evaluate(() => { location.hash = '#/tresorerie'; });
      await p.locator('#t-tabs [data-tab="prevision"]').click({ timeout: 20_000 });
      await expect.poll(() => p.locator('#t-body').innerText().then((t) => net(t).length), { timeout: 20_000 }).toBeGreaterThan(20);
      return () => p.locator('#t-body').innerText().then(net);
    };
    // Décembre pas encore déposé : nos pièces seules, sur les deux écrans. 1 234,500 à 19 % : 234,555.
    const avant = await lesDeux();
    await expect.poll(() => avant.p.locator('#vat-a-verser').innerText().then(net), { timeout: 15_000 }).toMatch(/^Pour janvier, tu verses 234,555 DT/);
    expect(await (await tresorerie(avant.p))()).toMatch(/janvier 2026.*234,555/);

    // Déposée : ses cases partent de ses livres.
    expect((await a.api('PUT', `/entreprises/${ent}/compta/declarations/2025-12`, leila.jeton, { cases: { tvaCollectee: '0,000', tvaDeductible: '0,000', creditReporte: '481,250', netAPayer: '0,000', creditAReporter: '481,250', aDecaisser: '0,000' } })).statut).toBeLessThan(300);
    expect((await a.api('POST', `/entreprises/${ent}/compta/declarations/2025-12/pointer`, leila.jeton, { quoi: 'deposee', le: '2026-01-20' })).statut).toBeLessThan(300);
    const apres = await lesDeux(), page = () => apres.p.locator('#c-body .panel').first().innerText().then(net);
    await expect.poll(page, { timeout: 20_000 }).toMatch(/Crédit de TVA reporté .*celui de la déclaration déposée par ton cabinet 481,250 DT/);
    // 481,250 − 234,555 = 246,695 restent en crédit : rien à verser.
    expect(await page()).toMatch(/Crédit de TVA reportable sur la période suivante 246,695 DT/);
    expect(await page()).toMatch(/Crédit de TVA venu de décembre 2025 : 481,250 DT — celui de la déclaration déposée par ton cabinet, il vient en déduction de janvier\./);
    expect(await apres.p.locator('#vat-a-verser').count()).toBe(0);
    // Ce que ce crédit ne porte pas encore se dit, ici et à la Trésorerie ; sans dépôt, la phrase n'a rien à dire.
    expect(await apres.p.locator('#vat-depot').innerText().then(net)).toMatch(/^Ce calcul part de la dernière déclaration déposée par ton cabinet\. Une pièce arrivée depuis sur un mois déjà déclaré n'y est pas/);
    expect(await avant.p.locator('#vat-depot').count()).toBe(0);
    await apres.p.screenshot({ path: 'dist/photos/prevision-credit-1-tva.png' });
    const prevision = await tresorerie(apres.p);
    await expect.poll(prevision, { timeout: 20_000 }).not.toMatch(/234,555/);
    // Zéro se sait : la date ne dit pas « montant inconnu ».
    expect(await prevision()).toMatch(/28\/02\/2026 Déclaration mensuelle de TVA rien à verser, d'après ce qui est saisi/);
    expect(await prevision()).toMatch(/La TVA part de la dernière déclaration déposée par ton cabinet : une pièce arrivée depuis sur un mois déjà déclaré n'y est pas encore comptée\./);
    await apres.p.screenshot({ path: 'dist/photos/prevision-credit-2-tresorerie.png' });

    // (1.390.399) Janvier déposé à son tour, avec 12,000 à payer quand nos pièces laissent un crédit : la page dit ce que le
    // cabinet a déclaré, dans la phrase, le solde et la ligne du mois, jamais « à payer » et « en crédit » du même mois.
    expect((await a.api('PUT', `/entreprises/${ent}/compta/declarations/2026-01`, leila.jeton, { cases: { tvaCollectee: '493,250', tvaDeductible: '0,000', creditReporte: '481,250', netAPayer: '12,000', creditAReporter: '0,000', timbre: '0,000', aDecaisser: '12,000' } })).statut).toBeLessThan(300);
    expect((await a.api('POST', `/entreprises/${ent}/compta/declarations/2026-01/pointer`, leila.jeton, { quoi: 'deposee', le: '2026-02-08' })).statut).toBeLessThan(300);
    const depose = await lesDeux();
    await expect.poll(() => depose.p.locator('#vat-a-verser').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(/^Pour janvier, tu verses 12,000 DT, avant le 28\/02\/2026/);
    expect(await depose.p.locator('.vat-line.total').innerText().then(net)).toBe('TVA à reverser d\'après la déclaration déposée par ton cabinet 12,000 DT');
    expect(await depose.p.locator('#vat-selon').innerText().then(net)).toMatch(/^Tes pièces seules donnent 246,695 DT de crédit : ton cabinet déclare d'après ses livres/);
    expect((await depose.p.locator('[data-vm="01"] td').allInnerTexts()).map(net).slice(3)).toEqual(['481,250', '12,000', '12,000', '—']);
    expect((await depose.p.locator('.total-row td').allInnerTexts()).map(net).slice(4, 6)).toEqual(['12,000', '12,000']);
    await depose.p.screenshot({ path: 'dist/photos/prevision-credit-3-depose.png' });
    expect([...avant.erreurs, ...apres.erreurs, ...depose.erreurs]).toEqual([]);
  }, 180_000);
});
