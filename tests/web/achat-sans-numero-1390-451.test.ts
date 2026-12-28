// (1.390.451, le premier importateur qui essaie SkanFact, 26/12/2026) Deux remarques de sa liste d'achats et de son calendrier :
//   - « J'ai pas compris » : « sans numéro · réf. SN-20261223 · sans justificatif ». La ligne dit ce qui n'est pas saisi et ce qui
//     reste à joindre ; « À payer » nomme l'achat par ce qu'il est et son jour ; la référence des écritures ne se lit que quand la
//     recherche la trouve, et sur la pièce, avec son nom.
//   - « Mars, c'est pas juin » : la déclaration annuelle d'une société est au 25 mars, et le mois se règle.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const fr = (iso: string) => iso.split('-').reverse().join('/');

describe('1.390.451 : un achat sans numéro, et la déclaration annuelle', () => {
  const a = atelier('achat-sans-numero-1390-451');
  const achat = (id: string, plus: Obj): [string, Obj] => ['purchases', { id, kind: 'facture', number: '', date: jourDe(-4), dueDate: jourDe(20), supplierId: 'pt', currency: 'DT', exchangeRate: 1, category: '', fees: 0, withholdingRate: 0,
    tvaRecuperable: true, createdAt: Date.now(), payments: [], lines: [{ label: 'Carrelage', qty: 10, unit: 'm²', unitPrice: 50, vatRate: 19, destination: 'charge', deductible: true }], ...plus }];
  const objets: [string, Obj][] = [['suppliers', { id: 'pt', name: 'Porto Céramique' }], achat('p1', {}), achat('p2', { number: 'FA-77', attachments: [{ id: 'j1', name: 'facture.pdf', file: 'j1.pdf' }] })];
  const sn = `SN-${jourDe(-4).replaceAll('-', '')}`;

  it('la liste dit ce qui manque avec des mots, « À payer » nomme l\'achat par son jour, et la recherche retrouve la référence des livres', async () => {
    const { jeton } = await a.personne('salma');
    const { ent } = await a.entreprise(jeton, { objets });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achats');
    const ligne = (id: string) => p.locator(`#list-wrap tr[data-id="${id}"]`);
    await ligne('p1').waitFor();
    const numero = async (id: string) => net(await ligne(id).locator('.num-c').innerText());
    expect(await numero('p1')).toBe('numéro non saisi justificatif à joindre');
    expect(await numero('p2')).toBe('FA-77 📎');
    expect(await ligne('p1').locator('.num-c [title]').evaluateAll((l) => l.map((e) => e.getAttribute('title')))).toEqual(['Le numéro écrit sur la facture de ton fournisseur n\'est pas tapé. Ouvre la pièce pour l\'ajouter.', 'Le PDF ou la photo de la facture n\'est pas joint. Ouvre la pièce pour l\'ajouter.']);
    expect(net(await p.locator('#view').innerText())).not.toContain('SN-');
    expect(net(await p.locator('#view').innerText())).toContain(`Porto Céramique Facture du ${fr(jourDe(-4))}`);
    await photo('liste');
    // Le comptable cite la référence de ses livres : elle se retrouve, et la ligne dit ce que c'est.
    await p.locator('#view input[type=search]').first().fill(sn);
    await expect.poll(() => p.locator('#list-wrap tbody tr[data-id]').count()).toBe(1);
    expect(await numero('p1')).toBe(`numéro non saisi en compta : ${sn} justificatif à joindre`);
    await photo('liste-cherchee');
    // Un achat qui a son numéro ne le répète pas quand on le cherche.
    await p.locator('#view input[type=search]').first().fill('FA-77');
    await expect.poll(() => numero('p2')).toBe('FA-77 📎');
    await ligne('p1').waitFor({ state: 'detached' });
    await p.locator('#view input[type=search]').first().fill(sn);
    await ligne('p1').waitFor();
    // Rien n'est coupé sur un petit portable : la date en entier, ce qui manque à la pièce, et le bouton « ⋯ » dans le tableau.
    const coupes = () => ligne('p1').evaluate((tr) => [...tr.querySelectorAll('td'), ...tr.querySelectorAll('.num-c small')].filter((e) => e.clientWidth > 0 && (e.scrollWidth > e.clientWidth + 1
      || [...e.querySelectorAll('button')].some((b) => b.getBoundingClientRect().right > e.getBoundingClientRect().right))).map((e) => e.textContent));
    for (const width of [1440, 1366, 1345, 1310, 1280, 1200, 1110, 1100, 1024]) {
      await p.setViewportSize({ width, height: 900 });
      await expect.poll(coupes, { message: `à ${width} px` }).toEqual([]);
      expect(await ligne('p1').locator('.num-c small').first().evaluate((e) => getComputedStyle(e).textOverflow)).toBe('clip');
      // La ligne va jusqu'au bord du tableau : l'échéance cachée ne laisse pas une colonne vide à droite.
      expect(await ligne('p1').evaluate((tr) => (tr.closest('table')?.getBoundingClientRect().right ?? 0) - (tr.lastElementChild?.getBoundingClientRect().right ?? 0))).toBeLessThan(2);
      await photo(`liste-${width}`);
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await ligne('p1').locator('.cl').click();
    await p.locator('#ac-modifier').waitFor();
    expect(net(await p.locator('#view').innerText())).toContain(`en compta : ${sn}`);
    await photo('piece');
    // La recherche générale le nomme pareil.
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill(sn);
    await expect.poll(async () => net(await p.locator('#pal-res .res').first().innerText())).toContain(`Facture du ${fr(jourDe(-4))}`);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone, la carte de l\'achat dit que son numéro n\'est pas saisi', async () => {
    const { jeton } = await a.personne('nabil');
    const { ent } = await a.entreprise(jeton, { objets });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achats', { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
    const carte = p.locator('.la-carte[data-id="p1"]');
    await carte.waitFor();
    expect(net(await carte.innerText())).toContain(`Porto Céramique numéro non saisi · ${fr(jourDe(-4))}`);
    expect(net(await p.locator('#view').innerText())).not.toContain('SN-');
    await carte.scrollIntoViewIfNeeded();
    await photo('telephone');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la déclaration annuelle d\'une société est en mars, et son mois se choisit dans le réglage des échéances', async () => {
    const { jeton } = await a.personne('hedi');
    const { ent, lire } = await a.entreprise(jeton, { societe: { formeJuridique: 'morale' }, objets });
    const enregistre = async () => (await lire()).filter((x) => x.collection === 'fiscalDeadlines').map((x) => (x.contenu as Obj).id);
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/compta');
    await p.locator('#c-tabs [data-tab="calendrier"]').click();
    // (1.390.462) Le réglage s'ouvre dans une fenêtre, depuis « Ce qui te concerne ».
    const regle = p.locator('#ec-regles [data-ec-regle="bilan"]');
    await expect.poll(async () => net(await regle.innerText())).toBe('La déclaration annuelle une fois par an, le 25 mars');
    await p.locator('[data-ec-geste="regler"]').click();
    const f = p.locator('#modal-root .modal'), mois = f.locator('[name="bilan-month"]');
    expect([await mois.evaluate((e: HTMLSelectElement) => e.selectedOptions[0]?.text.toLowerCase()), await f.locator('[name="bilan-day"]').inputValue()]).toEqual(['mars', '25']);
    expect(net(await f.locator('[data-ec-regle="bilan"]').innerText())).toContain('le 25 mars pour une société dont l\'année finit en décembre');
    expect(net(await f.innerText())).toContain('Un jour limite qui tombe un dimanche ou un jour férié passe au lendemain, sans pénalité.');
    await photo('calendrier');
    await mois.selectOption('6');
    await f.locator('#ok').click();
    await expect.poll(enregistre, { timeout: 20_000 }).toEqual(['bilan']);
    await expect.poll(async () => net(await regle.innerText())).toBe('La déclaration annuelle une fois par an, le 25 juin');
    expect(await p.evaluate(() => (window as unknown as { __data: { fiscalDeadlines: Obj[] } }).__data.fiscalDeadlines)).toEqual([{ id: 'bilan', month: 6 }]);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
