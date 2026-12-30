// La comptabilité et la trésorerie, comme les vidéos les ont montrées (1.390.491) : une traite reçue n'est encaissée qu'à son échéance (55), une
// écriture ouvre ce dont elle vient, trombone compris (59), et les états financiers s'alignent (62). Données inventées, horloge au 18/11/2026.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { LE_18, monterQuincaillerie } from './atelier-livres.ts';
import { ouvrirLivre, ouvrirOnglet } from './livres.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const jour = async (p: Page) => { await p.context().clock.setFixedTime(LE_18); };

describe('la comptabilité, comme les vidéos l\'ont montrée (1.390.491)', () => {
  const a = atelier('livres-constats-491');

  it('une traite reçue en novembre et payée le 31/12 : à venir partout, encaissée nulle part avant son échéance', async () => {
    const q = await monterQuincaillerie(a, 'Rania');
    // La peinture de la clinique (1 455,418) était réglée par chèque : elle l'est par une traite, reçue le 10/11, payable le 31/12.
    const f3 = (await q.objet('documents', 'f3'))?.contenu as Obj, paye = (f3.payments as Obj[])[0] as Obj;
    await q.changer('documents', 'f3', { payments: [{ ...paye, date: '2026-12-31', method: 'traite', reference: 'T-4471', effet: { recuLe: '2026-11-10' } }] });
    const { cx, p, erreurs, aller } = await a.ouvrir(q.moi.jeton, q.ent, '#/compta', { avant: jour });
    // Le livre des ventes de décembre : rien d'encaissé, la promesse à côté, et la phrase qui dit de qui et pour quand.
    await ouvrirLivre(p, 'ventes', '2026-12');
    await expect.poll(async () => net(await p.locator('#c-body').innerText()), { timeout: 15_000 }).toContain('Pas encore encaissé : 1 455,418 DT, une traite de Clinique Les Oliviers, échéance le 31/12/2026');
    expect(net(await p.locator('#view .lv-k').innerText())).toContain('Encaissé en décembre i 0,000 DT aucun paiement · et 1 455,418 à venir');
    // Novembre l'a reçue : l'écriture pose l'effet, la banque n'a pas bougé.
    await ouvrirLivre(p, 'ecritures', '2026-11');
    const ecritures = p.locator('#c-body');
    await expect.poll(async () => net(await ecritures.innerText()), { timeout: 15_000 }).toMatch(/10\/11\/2026 Effet reçu FAC-2026-003 · Clinique Les Oliviers.*413/);
    expect(net(await ecritures.innerText())).not.toMatch(/532 Banque 1 455,418/);
    // La trésorerie la montre, sans la compter.
    await aller('#/tresorerie');
    await p.locator('#view [data-tab=mouvements]').first().click();
    const ligne = p.locator('#view tbody tr').filter({ hasText: 'T-4471' }).first();
    await ligne.waitFor({ timeout: 15_000 });
    expect(net(await ligne.innerText())).toMatch(/À venir · à la banque le 31\/12\/2026/);
    expect(net(await p.locator('#view').innerText())).toMatch(/hors 1 mouvement à venir/);
    // Le pied ne compte que ce que la banque a : les 1 127,118 d'octobre.
    expect(net(await p.locator('#t-moves tfoot').innerText())).toContain('Entrées + 1 127,118 DT');
    // La case de recherche ne touche pas le tableau.
    const [recherche, tableau] = await Promise.all(['.tr-barre', '#m-wrap'].map((s) => p.locator(`#view ${s}`).first().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom]; })));
    expect((tableau?.[0] ?? 0) - (recherche?.[1] ?? 0)).toBeGreaterThan(8);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('une écriture ouvre ce dont elle vient : l\'achat, la facture, le mouvement de trésorerie ; le trombone fait partie du lien', async () => {
    const q = await monterQuincaillerie(a, 'Walid', { objets: [
      ['movements', { id: 'mv1', date: '2026-10-14', kind: 'sortie', amount: 48.5, category: 'Frais bancaires', label: 'Frais de tenue de compte', accountId: 'biat', attachments: [{ name: 'Avis-octobre.pdf', path: 'x/avis.pdf' }] }],
      ['purchases', { id: 'a9', kind: 'facture', number: 'A9-26', date: '2026-10-19', dueDate: '2026-10-19', supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, category: 'Fournitures', payments: [], attachments: [{ name: 'Facture-A9.pdf', path: 'x/a9.pdf' }],
        lines: [{ label: 'Classeurs', qty: 3, unitPrice: 7.4, vatRate: 19, destination: 'charge', deductible: true }] }]] });
    const { cx, p, erreurs } = await a.ouvrir(q.moi.jeton, q.ent, '#/compta', { avant: jour });
    await ouvrirLivre(p, 'ecritures', '2026-10');
    // Les deux écritures au trombone : il se touche, il n'est pas à côté du lien.
    const trombones = p.locator('#c-body .ecr-a').filter({ hasText: '📎' });
    await expect.poll(() => trombones.count(), { timeout: 15_000 }).toBe(2);
    expect(net(await p.locator('#c-body').innerText()).match(/📎/g)?.length).toBe(2);
    await p.locator('#c-body [data-ecr-mv="mv1"]').click();
    expect(net(await p.locator('#modal-root .modal h2').first().innerText())).toBe('Modifier le mouvement');
    expect(await p.locator('#modal-root .modal [name=label]').inputValue()).toBe('Frais de tenue de compte');
    await p.keyboard.press('Escape');
    await p.locator('#modal-root .modal').waitFor({ state: 'detached' });
    await trombones.filter({ hasText: 'A9-26' }).click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achat/a9');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('les états financiers : le numéro, le nom et le montant tombent au même endroit d\'un tableau à l\'autre', async () => {
    const q = await monterQuincaillerie(a, 'Lina');
    const { cx, p, erreurs } = await a.ouvrir(q.moi.jeton, q.ent, '#/compta', { avant: jour });
    await ouvrirOnglet(p, 'ecritures');
    await p.locator('#c-plus').click();
    await p.getByText('Les ajouter', { exact: true }).first().click();
    await ouvrirOnglet(p, 'etats');
    await p.locator('#c-body table.et-t').first().waitFor({ timeout: 15_000 });
    const places = await p.locator('#c-body table.et-t').evaluateAll((T) => T.map((t) => { const g = t.getBoundingClientRect().left, l = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => Math.round(c.getBoundingClientRect().left - g))).filter((x) => x.length === 3); return l; }));
    const toutes = places.flat();
    expect(toutes.length).toBeGreaterThan(5);
    // Le nom du compte commence à la même distance du bord, dans chaque tableau et sur chaque ligne.
    expect(new Set(toutes.map((x) => x[1])).size).toBe(1);
    // Et le montant aussi : à un point près, l'arrondi des deux colonnes de cartes.
    const montants = toutes.map((x) => x[2] ?? 0);
    expect(Math.max(...montants) - Math.min(...montants)).toBeLessThanOrEqual(2);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
