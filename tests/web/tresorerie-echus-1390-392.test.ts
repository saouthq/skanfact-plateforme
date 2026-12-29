// 1.390.392 (essai de l'agence, Y27) : la Trésorerie compte et NOMME ce qui est déjà dû aux salariés et à l'État. Le jour où leur
// date passait, les salaires du mois fini et la déclaration quittaient la prévision sans un mot. La règle du calcul est tenue par
// tests/moteur/prevision-echus-1390-392.test.ts ; ici, ce que l'écran en dit, et où mènent ses boutons.
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.392 : ce qui est déjà dû, à la Trésorerie', () => {
  const a = atelier('tresorerie-echus-1390-392');
  const mois = (recul: number) => { const [y, m] = jourDe(0).split('-').map(Number) as [number, number]; const d = new Date(Date.UTC(y, m - 1 - recul, 1)); return { iso: d.toISOString().slice(0, 7) }; };

  it('les salaires du mois passé sans bulletin et la déclaration en retard se lisent dans « À surveiller », avec le geste', async () => {
    const youssef = await a.personne('youssef');
    const ilYaDeux = mois(2);
    const amel: Obj = { id: 's1', name: 'Amel Zouari', grossSalary: 1850.5, contract: 'cdi', hireDate: '2025-01-06', active: true, saisiLe: `${ilYaDeux.iso}-02`, method: 'virement', primes: [] };
    const { ent, emettre } = await a.entreprise(youssef.jeton, { objets: [
      ['accounts', { id: 'b1', name: 'BIAT', kind: 'banque', opening: 9000, openingDate: `${ilYaDeux.iso}-01`, isDefault: true }],
      ['clients', { id: 'c1', name: 'Hôtel Amilcar' }], ['employees', amel],
      ['recurring', { id: 'r1', clientId: 'c1', active: true, every: 'mois', day: 1, nextDate: `${mois(0).iso}-01`, subject: 'Maintenance {mois}', lines: [{ label: 'Maintenance', description: '', qty: 1, unit: '', unitPrice: 420, vatRate: 19 }], currency: 'DT', discountRate: 0, withholdingRate: 0 }],
      ['documents', { id: 'f1', type: 'facture', status: 'brouillon', number: '', date: `${ilYaDeux.iso}-12`, dueDate: `${ilYaDeux.iso}-12`, clientId: 'c1', subject: 'Site', currency: 'DT', applyStamp: true, withholdingRate: 0, discountRate: 0, regimeTva: 'reel', calcul: 2,
        lines: [{ label: 'Site vitrine', description: '', qty: 1, unit: '', unitPrice: 1234.5, vatRate: 19 }] }],
    ] });
    await emettre('f1', '1470.055');
    // Au quinze du mois : la déclaration d'il y a deux mois est en retard, celle du mois passé ne l'est pas encore (elle l'est dès le 29).
    const { p, erreurs } = await a.ouvrir(youssef.jeton, ent, '#/tresorerie', { avant: (q) => q.clock.setFixedTime(new Date(`${mois(0).iso}-15T10:00:00+01:00`)) });
    const salaires = p.locator('#tr-s-bul-l'), etat = p.locator('#tr-s-fisc-l');
    await salaires.waitFor({ timeout: 20_000 });
    expect(net(await salaires.innerText())).toMatch(/^[\d ]+,\d{3} DT de salaires du mois passé, sans bulletin 1 salarié, estimés d'après sa fiche : la prévision les compte à payer aujourd'hui/);
    // 1 234,500 à 19 % : 234,555 de TVA, et le timbre de la facture, 1,000.
    expect(net(await etat.innerText())).toMatch(/^235,555 DT de déclarations en retard/);
    expect(net(await p.locator('#tr-s-ctr-l').innerText())).toBe('500,800 DT de contrats à facturer 1 facture à générer : la prévision la compte comme si elle partait aujourd\'hui Voir les contrats');
    await p.screenshot({ path: 'dist/photos/tresorerie-echus.png' });
    await p.locator('#tr-s-ctr').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/contrats');
    await p.goBack();
    await salaires.waitFor({ timeout: 20_000 });
    await p.locator('#tr-s-fisc-du').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toMatch(/^#\/compta/);
    await p.goBack();
    await salaires.waitFor({ timeout: 20_000 });
    await p.locator('#tr-s-bul').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/paie');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
