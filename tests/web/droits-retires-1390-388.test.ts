// Les droits de la personne suivent le serveur pendant que sa page est ouverte (1.390.388, Y18 ; docs/pont-v10.md). Un rôle
// retiré : au premier refus, ou à la relecture que la page fait toutes les deux minutes, elle se vide, dit pourquoi et se
// relit avec les droits du jour. Un rôle ajouté, une coupure ou un refus ordinaire ne coupent personne ; ni (1.390.391) un rôle
// retiré qui n'ouvrait rien de plus, ni celui qui ne touche pas à la saisie en cours.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.388 : un rôle retiré pendant que la page est ouverte', () => {
  const a = atelier('droits-retires-1390-388');
  const karim: Obj = { id: 's1', name: 'Karim Zouari', grossSalary: 2850, contract: 'cdi', hireDate: '2025-01-06', active: true, headOfFamily: true, children: 2, method: 'virement', primes: [] };
  const entree = async () => {
    const youssef = await a.personne('youssef'), dorra = await a.personne('dorra');
    const e = await a.entreprise(youssef.jeton, { objets: [['employees', karim], ['clients', { id: 'c1', name: 'Carthage Textile', matricule: '1472583B/A/M/000' }]] });
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [dorra.email, e.ent, ['paie', 'commercial']]);
    const roles = (r: string[]) => a.admin.query('update socle.membre m set roles = $3 from socle.utilisateur u where m.utilisateur = u.id and u.email = $1 and m.entreprise = $2', [dorra.email, e.ent, r]);
    return { ...e, dorra, roles };
  };
  const toute = async (p: Page) => net(await p.locator('body').innerText());
  // Combien de fois la page s'est chargée : un rechargement se compte, il ne se devine pas.
  const compter = (p: Page) => { let n = 0; p.on('load', () => { n += 1; }); return () => n; };

  it('au premier refus, la page se vide, le dit et se relit ; le chiffre refusé et la paie n\'y sont plus', async () => {
    const { ent, dorra, roles, objet } = await entree();
    const { p, photo, vue } = await a.ouvrir(dorra.jeton, ent, '#/salarie/s1');
    await expect.poll(vue, { timeout: 15_000 }).toContain('Karim Zouari');
    expect(net(await p.locator('#nav').innerText())).toMatch(/Paie|Personnel/);
    const chargements = compter(p);
    await p.getByRole('button', { name: /^Modifier/ }).first().click();
    await p.locator('#ef input[name=grossSalary]').fill('3900');
    // Youssef lui retire la paie pendant qu'elle tape.
    await roles(['commercial']);
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => net(await p.locator('#droits-changes').innerText().catch(() => '')), { timeout: 20_000 })
      .toBe('Tes droits dans cette entreprise ont changé. La page montre maintenant ce que ton rôle permet ; une saisie pas encore enregistrée n\'a pas été gardée. Compris');
    expect(chargements()).toBe(1);
    const lu = await toute(p);
    for (const x of ['Karim Zouari', '3 900', '2 850']) expect(lu).not.toContain(x);
    expect(await p.evaluate(() => ((window as unknown as { __data: Obj }).__data.employees ?? []).length)).toBe(0);
    expect(net(await p.locator('#nav').innerText())).not.toMatch(/Paie/);
    await photo('apres');
    // Ce que son rôle permet encore marche, et le message part d'un clic.
    await p.locator('#droits-changes button').click();
    await p.evaluate(() => { location.hash = '#/clients'; });
    await expect.poll(vue).toContain('Carthage Textile');
    expect(await p.locator('#droits-changes').count()).toBe(0);
    expect(Number(((await objet('employees', 's1'))?.contenu as Obj).grossSalary)).toBe(2850);
  }, 120_000);

  it('sans rien faire, la relecture de la page suffit ; un rôle en plus ne coupe personne', async () => {
    const { ent, dorra, roles } = await entree();
    const { p, vue } = await a.ouvrir(dorra.jeton, ent, '#/salarie/s1');
    await expect.poll(vue, { timeout: 15_000 }).toContain('Karim Zouari');
    const chargements = compter(p);
    const relire = () => p.evaluate(() => (window as unknown as { __relireQuestions: () => Promise<void> }).__relireQuestions()).catch(() => undefined);
    await roles(['paie', 'commercial', 'magasinier']);
    const relue = p.waitForResponse((r) => r.url().includes('/dossier-v10?depuis='));
    await relire();
    await (await relue).finished();
    await p.waitForTimeout(300);
    expect(chargements()).toBe(0);
    expect(await vue()).toContain('Karim Zouari');
    await roles(['commercial']);
    await relire();
    await expect.poll(async () => net(await p.locator('#droits-changes').innerText().catch(() => '')), { timeout: 20_000 }).toContain('Tes droits dans cette entreprise ont changé.');
    expect(chargements()).toBe(1);
    expect(await toute(p)).not.toContain('Karim Zouari');
  }, 120_000);

  // (1.390.391) Le rôle retiré n'ouvrait pas ce qu'on est en train de faire : rien ne se jette.
  it('un devis en cours de modification se finit et s\'enregistre ; la page se met à jour ensuite', async () => {
    const { ent, dorra, roles, objet } = await entree();
    await roles(['commercial', 'magasinier']);
    const devis: Obj = { id: 'd1', type: 'devis', number: '', status: 'brouillon', date: jourDe(-1), createdAt: 1, clientId: 'c1', subject: 'Ourlets',
      lines: [{ kind: 'line', label: 'Ourlet simple', qty: 10, unit: 'u', unitPrice: 12, vatRate: 19 }] };
    expect((await a.api('POST', `/entreprises/${ent}/dossier-v10`, dorra.jeton, { changements: [{ collection: 'documents', cle: 'd1', rang: 0, revision: null, contenu: devis }] })).statut).toBe(200);
    const { p, photo, aller } = await a.ouvrir(dorra.jeton, ent, '#/doc/d1');
    await p.locator('[data-k=unitPrice]').first().waitFor({ timeout: 15_000 });
    const chargements = compter(p);
    const relire = () => p.evaluate(() => (window as unknown as { __relireQuestions: () => Promise<void> }).__relireQuestions()).catch(() => undefined);
    await p.locator('[data-k=unitPrice]').first().fill('25');
    await p.locator('[data-k=unitPrice]').first().press('Tab');
    // Youssef lui retire le stock pendant qu'elle change le prix.
    await roles(['commercial']);
    await relire();
    const bandeau = p.locator('#droits-a-jour');
    await expect.poll(async () => net(await bandeau.innerText().catch(() => '')), { timeout: 20_000 })
      .toBe('Tes droits dans cette entreprise ont changé. Enregistre ce que tu as commencé, puis mets la page à jour : elle montrera ce que ton rôle permet. Mettre à jour');
    await relire();
    await p.waitForTimeout(300);
    expect(await bandeau.count()).toBe(1);
    expect(chargements()).toBe(0);
    expect(await p.locator('[data-k=unitPrice]').first().inputValue()).toBe('25.000');
    await photo('garde');
    await p.locator('#save').click();
    const prix = async () => Number(((await objet('documents', 'd1'))?.contenu as Obj).lines[0].unitPrice);
    await expect.poll(prix, { timeout: 15_000 }).toBe(25);
    // Rien n'est plus en cours : la page suivante se relit d'elle-même, sans parler d'une saisie perdue.
    await aller('#/clients');
    await expect.poll(async () => net(await p.locator('#droits-changes').innerText().catch(() => '')), { timeout: 20_000 })
      .toBe('Tes droits dans cette entreprise ont changé. La page montre maintenant ce que ton rôle permet. Compris');
    expect(chargements()).toBe(1);
  }, 120_000);

  it('un rôle retiré qui n\'ouvrait rien de plus ne change rien à la page', async () => {
    const { ent, dorra, roles } = await entree();
    await roles(['administrateur', 'commercial']);
    const { p, vue } = await a.ouvrir(dorra.jeton, ent, '#/salarie/s1');
    await expect.poll(vue, { timeout: 15_000 }).toContain('Karim Zouari');
    const chargements = compter(p);
    await roles(['administrateur']);
    // Une relecture déjà en route ne se double pas : on redemande jusqu'à ce que la page ait vraiment relu.
    let relues = 0;
    p.on('response', (r) => { if (r.url().includes('/dossier-v10?depuis=')) void r.finished().then(() => { relues++; }); });
    await expect.poll(async () => {
      await p.evaluate(() => (window as unknown as { __relireQuestions: () => Promise<void> }).__relireQuestions()).catch(() => undefined);
      return relues;
    }, { timeout: 30_000 }).toBeGreaterThan(0);
    await p.waitForTimeout(500);
    expect(chargements()).toBe(0);
    expect(await p.locator('#droits-a-jour').count()).toBe(0);
    expect(await vue()).toContain('Karim Zouari');
  }, 120_000);

  it('sortie de l\'entreprise, la personne revient à l\'entrée ; une coupure du réseau ne ferme rien', async () => {
    const { ent, dorra } = await entree();
    const { p, vue } = await a.ouvrir(dorra.jeton, ent, '#/salarie/s1');
    await expect.poll(vue, { timeout: 15_000 }).toContain('Karim Zouari');
    const relire = () => p.evaluate(() => (window as unknown as { __relireQuestions: () => Promise<void> }).__relireQuestions()).catch(() => undefined);
    await p.route('**/v1/entreprises/**', (r) => r.abort('internetdisconnected'));
    await relire();
    await p.waitForTimeout(500);
    expect(await vue()).toContain('Karim Zouari');
    await p.unroute('**/v1/entreprises/**');
    await a.admin.query('update socle.membre m set actif = false from socle.utilisateur u where m.utilisateur = u.id and u.email = $1 and m.entreprise = $2', [dorra.email, ent]);
    // Le premier refus d'une lecture est ordinaire dans les vingt premières secondes ; une écriture, non.
    await p.getByRole('button', { name: /^Modifier/ }).first().click();
    await p.locator('#ef input[name=grossSalary]').fill('3900');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => new URL(p.url()).pathname, { timeout: 20_000 }).toBe('/');
    expect(await toute(p)).not.toContain('Karim Zouari');
  }, 120_000);
});
