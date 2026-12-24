// Scanner dans les deux fenêtres du stock, et dans la recherche générale (1.390.400, demande de Skander ; docs/scannette.md). Un mouvement, un
// transfert : scanner choisit l'article, le rescanner en ajoute un. Ctrl K : un code exact vient en premier, et s'ouvre dans la fiche compacte.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, scannette, type Obj } from './atelier-ventes.ts';

const FOULARD = '6194100001001', SAVON = '6194100001018', AUDIT = '6194100001025';

describe('la scannette dans le stock et la recherche', () => {
  const a = atelier('scan-stock-1390-400');
  const suivi = (id: string, label: string, code: string, plus: Obj = {}): [string, Obj] => ['catalog', { id, label, code, unit: 'u', unitPrice: 35, vatRate: 19, tracked: true, initialQty: 20, initialCost: 12, initialDate: jourDe(-9), ...plus }];
  const objets: [string, Obj][] = [
    ['depots', { id: 'etage', nom: 'Étage' }], suivi('foulard', 'Foulard de soie', FOULARD), suivi('savon', 'Savon d\'Alep', SAVON), suivi('ecran', 'Écran 27 pouces', '6194100001032', { serialized: true, initialQty: 1 }),
    ['catalog', { id: 'audit', label: 'Audit', code: AUDIT, unit: 'h', unitPrice: 80, vatRate: 19 }],
    ['serials', { id: 's1', itemId: 'ecran', serial: 'SN-2026-001', status: 'stock', inDate: jourDe(-9), warrantyMonths: 12, clientId: '', outDate: '', outDocId: '' }],
  ];

  it('un mouvement : le code choisit l\'article, le même en compte un de plus, un autre repart de un', async () => {
    const { jeton } = await a.personne('salma');
    const { ent, lire } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets });
    const { p, cx, photo, erreurs, toast } = await a.ouvrir(jeton, ent, '#/stock');
    const scanner = await scannette(cx, p);
    await p.locator('#st-adj').click({ timeout: 20_000 });
    const choix = async () => [await p.locator('#adf .combo-val').innerText(), await p.locator('#adf [name=qty]').inputValue()];
    await scanner(SAVON);
    expect(await choix()).toEqual(['Savon d\'Alep', '1']);
    // Le curseur dans la quantité : elle compte, le code n'y reste pas.
    await p.locator('#adf [name=qty]').click();
    await scanner(SAVON); await scanner(SAVON);
    expect(await choix()).toEqual(['Savon d\'Alep', '3']);
    expect(net(await p.locator('#adj-hint').innerText())).toContain('il en restera 17 unités');
    await scanner(FOULARD);
    expect(await choix()).toEqual(['Foulard de soie', '1']);
    await scanner(AUDIT);
    expect([await toast(), ...await choix()]).toEqual(['« Audit » n\'est pas suivi en stock.', 'Foulard de soie', '1']);
    await photo('1-mouvement');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await lire()).filter((o) => o.collection === 'stockAdjustments').map((o) => [o.contenu.itemId, o.contenu.qty]), { timeout: 10_000 }).toEqual([['foulard', -1]]);

    // Le transfert : une ligne par article, la première vide d'abord.
    await p.locator('#st-transfert').click();
    for (const c of [FOULARD, SAVON, FOULARD, 'SN-2026-001']) await scanner(c);
    const lignes = () => p.locator('#tr-lignes [data-ligne]').evaluateAll((l) => l.map((x) => [(x.querySelector('.combo-val') as HTMLElement).innerText, (x.querySelector('input.num') as HTMLInputElement).value]));
    expect(await lignes()).toEqual([['Foulard de soie', '2'], ['Savon d\'Alep', '1'], ['Écran 27 pouces', '1']]);
    await photo('2-transfert');
    await p.locator('#tr-ok').click();
    await expect.poll(async () => (await lire()).filter((o) => o.collection === 'stockAdjustments' && o.contenu.depotId === 'etage').map((o) => [o.contenu.itemId, o.contenu.qty]).sort(), { timeout: 10_000 }).toEqual([['ecran', 1], ['foulard', 2], ['savon', 1]]);

    // Ctrl K, et le code : l'article vient en premier, Entrée l'ouvre dans la fiche. Un bout de code ne suffit pas.
    const premier = async () => net(await p.locator('#pal-res .res').first().innerText().catch(() => ''));
    await p.keyboard.press('Control+K');
    await p.locator('#pal-q').fill('619410000100');
    expect(await premier()).not.toContain('Ce code est le sien');
    await p.locator('#pal-q').fill('');
    await scanner(SAVON);
    await expect.poll(async () => net(await p.locator('#modal-root .scan-fiche h2').innerText().catch(() => '')), { timeout: 10_000 }).toBe('Savon d\'Alep');
    await p.keyboard.press('Escape');
    await p.keyboard.press('Control+K');
    await p.locator('#pal-q').fill('sn-2026-001');
    expect(await premier()).toBe('N° SN-2026-001 Écran 27 pouces · en stock Numéro de série ↵');
    await photo('3-recherche');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);
});
