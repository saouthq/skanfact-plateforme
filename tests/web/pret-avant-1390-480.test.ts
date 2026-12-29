// Un prêt pris avant SkanFact (1.390.480 ; constat 57 de la session des vidéos, 29/12/2026 ; docs/comptabilite.md) : on notait l'échéance, et le bilan disait « Emprunt
// − 310,000 », sans un mot. À la souris : l'échéance le dit et propose d'écrire ce qu'il en reste ; le bilan le dit aussi, avec le bouton qui le remet d'aplomb.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { ouvrirOnglet } from './livres.ts';

const a = atelier('pret-480');
const fr = (iso: string) => iso.split('-').reverse().join('/');
// L'année de la pièce la plus récente : les premiers jours de janvier, l'échéance d'il y a deux mois est de l'an passé.
const ouvrirEtats = async (p: Page, annee: string) => {
  await p.locator('#c-tabs [data-tab="livres"]').click({ timeout: 20_000 });
  if (!await p.locator('#c-sous [data-tab="etats"]').count()) { await p.locator('#c-plus').click(); await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Les ajouter', exact: true }).click(); }
  await ouvrirOnglet(p, 'etats');
  if (await p.locator('#c-year').inputValue() !== annee) await p.locator('#c-year').selectOption(annee);
};
const compte: [string, Obj] = ['accounts', { id: 'b', name: 'BIAT', kind: 'banque', isDefault: true, opening: 5000, openingDate: jourDe(-1) }];

describe('un prêt d\'avant SkanFact, à la souris (1.390.480)', () => {
  it('l\'échéance notée propose de dire ce qu\'il en reste ; le bilan le dit, puis dit la vraie dette ; « Annuler » le retire', async () => {
    const nadia = await a.personne('Nadia'), hier = jourDe(-1), auj = jourDe(0);
    const e = await a.entreprise(nadia.jeton, { objets: [compte] });
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/tresorerie'), { p } = v;
    await p.getByRole('button', { name: 'Mouvement', exact: true }).click({ timeout: 20_000 });
    const mv = p.locator('.modal').last();
    await mv.locator('[name=kind]').selectOption('emprunt');
    await mv.locator('[name=amount]').fill('400'); await mv.locator('[name=interets]').fill('90'); await mv.locator('[name=label]').fill('Échéance du camion');
    await mv.locator('#ok').click();
    await expect.poll(v.toast, { timeout: 15_000 }).toBe('Échéance notée. SkanFact ne connaît pas encore ce prêt. Dire ce qu\'il en reste');
    // On le laisse passer : le bilan le dit, au-dessus des chiffres.
    await v.aller('#/compta');
    await ouvrirEtats(p, auj.slice(0, 4));
    const dit = p.locator('#et-pret');
    await dit.waitFor({ timeout: 15_000 });
    expect(net(await dit.innerText())).toBe('Ton emprunt se lit en négatif au bilan : − 310,000 DT. Tu as noté des échéances d\'un prêt que SkanFact ne connaît pas encore. Dis ce qu\'il te restait à rembourser avant elles, et le bilan dira ce que tu dois vraiment. Noter ce qui reste à payer');
    await v.photo('1-bilan-avant');
    await p.locator('#et-pret-noter').click();
    const f = p.locator('.modal').last();
    await f.locator('#pa-montant').waitFor();
    // Le jour du départ du compte est proposé ; le reste se calcule pendant la frappe.
    expect(await f.locator('#pa-date').inputValue()).toBe(fr(hier));
    await f.locator('#pa-montant').fill('9500,5');
    await expect.poll(async () => net(await f.locator('#pa-reste').innerText())).toBe('Avec les échéances déjà notées, il te reste 9 190,500 DT à payer.');
    await v.photo('2-fenetre');
    // Moins que ce qui est déjà remboursé : refusé, la case montrée.
    await f.locator('#pa-montant').fill('200'); await f.locator('#pa-ok').click();
    await expect.poll(async () => net(await f.locator('#pa-refus').innerText())).toBe('Tu as déjà remboursé 310,000 DT depuis : il te restait au moins cette somme.');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('pa-montant');
    await f.locator('#pa-montant').fill('9500,5'); await f.locator('#pa-nom').fill('Prêt BIAT, camion'); await f.locator('#pa-ok').click();
    await expect.poll(v.toast, { timeout: 15_000 }).toMatch(/^OD-\d{4}-001 enregistrée : il te reste 9 190,500 DT à payer sur ce prêt Annuler$/);
    await expect.poll(() => dit.count(), { timeout: 15_000 }).toBe(0);
    const passif = async () => net(await p.locator('#c-body .split').first().innerText());
    expect(await passif()).toMatch(/Emprunts? .*9 190,500/);
    await v.photo('3-bilan-apres');
    const od = async () => (await e.lire()).filter((x) => x.collection === 'ecrituresOD').map((x) => [x.contenu.label, x.contenu.date]);
    await expect.poll(od, { timeout: 15_000 }).toEqual([['Prêt BIAT, camion : ce qu\'il restait à rembourser', hier]]);
    await p.locator('#toast-undo').click();
    await dit.waitFor({ timeout: 15_000 });
    await expect.poll(od, { timeout: 15_000 }).toEqual([]);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('depuis la reprise du bilan, un prêt en cours se note sans une échéance ; l\'argent arrivé depuis se note, lui, comme un prêt reçu', async () => {
    const nadia = await a.personne('Nadia');
    const e = await a.entreprise(nadia.jeton, { objets: [compte] });
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/dashboard'), { p } = v;
    const reprendre = async () => {
      await p.keyboard.press('Control+k'); await p.locator('#pal-q').fill('bilan d\'ouverture');
      await p.locator('#pal-res').getByText('Reprendre mon bilan d\'ouverture').click({ timeout: 10_000 });
      await p.locator('#rb-pret').click();
      await p.locator('#pa-montant').waitFor();
    };
    await reprendre();
    expect(net(await p.locator('.modal').last().innerText())).toMatch(/^Ce qu'il te restait à rembourser Un prêt que tu remboursais déjà quand tu as commencé SkanFact\. Ce montant est sur le tableau de remboursement de ta banque/);
    await p.locator('#pa-recu').click();
    const mv = p.locator('.modal').last();
    await mv.locator('[name=kind]').waitFor();
    expect(await mv.locator('[name=kind]').inputValue()).toBe('pret');
    await mv.getByRole('button', { name: 'Annuler' }).click();
    await reprendre();
    await p.locator('#pa-montant').fill('12000'); await p.locator('#pa-ok').click();
    await expect.poll(v.toast, { timeout: 15_000 }).toMatch(/il te reste 12 000,000 DT à payer sur ce prêt/);
    // L'échéance notée ensuite diminue la dette, sans rien demander de plus.
    await v.aller('#/tresorerie');
    await p.getByRole('button', { name: 'Mouvement', exact: true }).click({ timeout: 20_000 });
    const ech = p.locator('.modal').last();
    await ech.locator('[name=kind]').selectOption('emprunt');
    await ech.locator('[name=amount]').fill('500'); await ech.locator('[name=interets]').fill('100'); await ech.locator('[name=label]').fill('Échéance'); await ech.locator('#ok').click();
    await expect.poll(() => ech.isVisible(), { timeout: 15_000 }).toBe(false);
    expect(await v.toast()).not.toMatch(/ne connaît pas encore ce prêt/);
    await v.aller('#/compta');
    await ouvrirEtats(p, jourDe(0).slice(0, 4));
    await expect.poll(async () => net(await p.locator('#c-body .split').first().innerText()), { timeout: 15_000 }).toMatch(/Emprunts? .*11 600,000/);
    expect([await p.locator('#et-pret').count(), v.erreurs]).toEqual([0, []]);
    await v.cx.close();
  }, 120_000);

  it('quand le cabinet tient la comptabilité, c\'est à lui que le prêt se demande', async () => {
    const leila = await a.personne('Leila'), nadia = await a.personne('Nadia');
    const cab = (await a.api('POST', '/cabinets', leila.jeton, { nom: 'Cabinet Jlassi Conseil' })).corps;
    const e = await a.entreprise(nadia.jeton, { objets: [compte, ['movements', { id: 'm1', date: jourDe(0), kind: 'emprunt', amount: 400, interets: 90, accountId: 'b', method: 'virement', label: 'Échéance' }]] });
    const mandat = String((await a.api('POST', `/entreprises/${e.ent}/mandat`, nadia.jeton, { codeCabinet: String(cab.code), perimetre: ['comptabilite', 'declarations'] })).corps.mandat);
    expect((await a.api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, leila.jeton)).statut).toBe(200);
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/compta'), { p } = v;
    await ouvrirEtats(p, jourDe(0).slice(0, 4));
    await expect.poll(async () => net(await p.locator('#et-pret').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/Ton cabinet tient ta comptabilité : c'est lui qui reprend ce prêt dans tes livres\. Le lui demander$/);
    expect(await p.locator('#et-pret-noter').count()).toBe(0);
    await p.locator('#et-pret-dire').click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toBe('#/comptable');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);
});
