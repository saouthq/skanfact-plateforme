// Ce que les écrans disent au changement d'année (1.390.480 ; constats 26, 31, 44, 50, 64 et 68 de la session des vidéos, 29/12/2026). L'horloge du navigateur est posée :
// l'essai dit la même chose toute l'année.
//   - le numéro annoncé d'un devis suit sa date ; un objectif se compte depuis la première facture, une année passée se juge ; un mois vide ne rend pas rentable ;
//   - la paie : le pointage validé ne se lit plus « en cours », et « La fin de l'année » reste quand on en a besoin, en janvier ;
//   - au Cabinet, une mission qui commence en janvier propose d'abord décembre, le mois qui se déclare.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { monterBoutique } from './atelier-paie.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const a = atelier('janvier-480');
const LE_5 = new Date('2027-01-05T10:00:00+01:00'), LE_29 = new Date('2026-12-29T10:00:00+01:00');
const au = (jour: Date) => ({ avant: async (p: Page) => { await p.context().clock.setFixedTime(jour); } });
const facture = (id: string, date: string, prix: number): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', clientId: 'c1', date, dueDate: date, createdAt: 1, currency: 'DT', applyStamp: false, discountRate: 0, withholdingRate: 0, payments: [],
  lines: [{ label: 'Pose', description: '', qty: 1, unit: 'u', unitPrice: prix, vatRate: 19 }] });

describe('au changement d\'année (1.390.480)', () => {
  it('le numéro annoncé d\'un devis suit sa date : celle de décembre annonce la suite de décembre', async () => {
    const nadia = await a.personne('Nadia');
    const e = await a.entreprise(nadia.jeton, { objets: [['clients', { id: 'c1', name: 'Café El Walima' }], ['documents', { ...facture('d1', '2026-12-10', 100), type: 'devis', number: 'DEV-2026-002', status: 'envoyé' }]] });
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/doc/new/devis', au(LE_5)), { p } = v;
    const dit = async () => net(await p.locator('#ed-geste .ed-phrase').innerText());
    await expect.poll(dit, { timeout: 20_000 }).toBe('Il prend son numéro (DEV-2027-001) en s\'enregistrant ; il reste modifiable tant que le client n\'a pas répondu.');
    await p.locator('#f-head input[name=date]').evaluate((el, x) => { (el as HTMLInputElement).value = x; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, '2026-12-30');
    await expect.poll(dit, { timeout: 10_000 }).toContain('(DEV-2026-003)');
    await p.locator('#f-head input[name=date]').evaluate((el, x) => { (el as HTMLInputElement).value = x; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, '2027-01-05');
    await expect.poll(dit, { timeout: 10_000 }).toContain('(DEV-2027-001)');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 90_000);

  it('née le 23 décembre : l\'objectif se compte depuis la première facture, la marge depuis le premier mois qui vend ; en janvier, 2026 se juge', async () => {
    const nadia = await a.personne('Nadia');
    const e = await a.entreprise(nadia.jeton, { societe: { revenueTarget: 60000 }, objets: [['clients', { id: 'c1', name: 'Café El Walima' }], ['documents', facture('f1', '2026-12-23', 2400)],
      ['purchases', { id: 'l1', kind: 'depense', number: 'LOY-12', date: '2026-12-24', supplierId: '', subject: 'Loyer', category: 'Loyer', currency: 'DT', payments: [], attachments: [], withholdingRate: 0, createdAt: 2, lines: [{ label: 'Loyer', qty: 1, unitPrice: 300, vatRate: 0, destination: 'charge' }] }]] });
    await e.emettre('f1', '2856.000');
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/stats', au(LE_29)), { p } = v;
    const dit = async () => net(await p.locator('#s-obj-dit').innerText().catch(() => ''));
    // Sept jours sur 365 : 1 150,685 DT attendus, 2 400 faits.
    await expect.poll(dit, { timeout: 20_000 }).toBe('En avance de 1 249,315 DT sur le rythme d\'une année comptée depuis ta première facture (23/12/2026). Il reste 57 600,000 DT à facturer, soit 4 800,000 DT par mois sur les 12 mois qui viennent.');
    await v.aller('#/marges');
    await p.locator('#mg-tabs [data-tab="seuil"]').click({ timeout: 15_000 });
    await expect.poll(async () => net(await p.locator('.mg-mois').innerText().catch(() => '')), { timeout: 15_000 }).toContain('Rentable depuis décembre : le cumul de l\'année n\'est jamais passé sous zéro.');
    await v.photo('1-seuil');
    await v.cx.close();
    // Le 5 janvier, l'année passée ne « reste » plus à faire.
    const w = await a.ouvrir(nadia.jeton, e.ent, '#/stats', au(LE_5));
    await w.p.locator('#s-year').selectOption('2026', { timeout: 20_000 });
    await expect.poll(async () => net(await w.p.locator('#s-obj-dit').innerText().catch(() => '')), { timeout: 20_000 }).toMatch(/sur le rythme d'une année comptée depuis ta première facture \(23\/12\/2026\)\.$/);
    expect([...v.erreurs, ...w.erreurs]).toEqual([]);
    await w.cx.close();
  }, 120_000);

  it('la paie en janvier : « La fin de l\'année 2026 » reste jusqu\'à la déclaration annuelle ; le pointage validé ne se lit plus en cours', async () => {
    // Le 28 décembre, le pointage est validé et les bulletins pas encore établis : la carte le dit.
    const avant = await monterBoutique(a, 'nadia', { mois: [11] });
    const r = await a.api('POST', `/entreprises/${avant.ent}/dossier-v10`, avant.moi.jeton, { changements: [{ collection: '_racine', cle: 'pointageVersions', rang: null, revision: null, contenu: [{ id: 'v1', ym: '2026-12', le: '2026-12-28T15:00:00.000Z' }] }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const v = await avant.paie('bulletins', 'bulletins'), { p } = v;
    await p.locator('#mp-pointage').waitFor({ timeout: 20_000 });
    expect(await v.lu('#mp-pointage .pa-carte-t')).toBe('Le pointage de décembre validé le 28/12/2026 : ce que les bulletins reprennent Ouvrir le pointage');
    await v.cx.close();
    // Le 5 janvier, décembre est payé.
    const e = await monterBoutique(a, 'nadia', { mois: [11, 12] });
    const w = await e.paie('bulletins', '', { jour: LE_5 });
    await w.p.locator('#p-mois [data-p-mois=""]').click({ timeout: 20_000 });
    const carte = w.p.locator('#p-fa');
    await carte.waitFor({ timeout: 20_000 });
    const lignes = async () => (await carte.locator('li .pa-n b').allInnerTexts()).map(net);
    expect(net(await carte.locator('.pa-carte-t').innerText())).toBe('La fin de l\'année 2026 ce que décembre et janvier demandent');
    // Décembre est payé : la prime ne se propose plus.
    expect(await lignes()).toEqual(['Régularisation de l\'impôt', 'Les congés qui restent', 'Attestations de salaires 2026', 'Déclaration annuelle d\'employeur']);
    expect(net(await carte.innerText())).toMatch(/jours n'ont pas été pris en 2026 : à reporter, ou à payer/);
    await w.photo('2-fin-annee');
    await w.cx.close();
    // Passée la déclaration annuelle, elle parle de l'année en cours.
    const x = await e.paie('bulletins', '', { jour: new Date('2027-05-03T10:00:00+01:00') });
    await x.p.locator('#p-mois [data-p-mois=""]').click({ timeout: 20_000 });
    await expect.poll(async () => net(await x.p.locator('#p-fa .pa-carte-t b').innerText().catch(() => '')), { timeout: 20_000 }).toBe('La fin de l\'année 2027');
    expect([...v.erreurs, ...w.erreurs, ...x.erreurs]).toEqual([]);
    await x.cx.close();
  }, 180_000);

  it('au Cabinet en janvier, une mission commence d\'abord par décembre, dont la déclaration se dépose', async () => {
    const leila = await a.personne('Leila');
    const cab = (await a.api('POST', '/cabinets', leila.jeton, { nom: 'Cabinet Jlassi Conseil' })).corps;
    for (const [jour, attendu] of [[LE_5, ['Le mois dernier · décembre 2026 à déclarer maintenant', 'Depuis janvier 2026 tu reprends l\'année entière : son bilan se fait maintenant', 'Ce mois-ci · janvier 2027 une entreprise qui démarre', 'Un autre mois… une reprise en cours d\'année']],
      [new Date('2027-02-10T10:00:00+01:00'), ['Ce mois-ci · février 2027 une entreprise qui démarre', 'Depuis janvier 2027 tu reprends l\'année entière : le bilan la demande', 'Un autre mois… une reprise en cours d\'année']]] as [Date, string[]][]) {
      const p = await a.visiteur(), cx = p.context(), erreurs: string[] = [];
      await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, leila.jeton);
      await cx.clock.setFixedTime(jour);
      p.on('pageerror', (e) => erreurs.push(e.message));
      await p.goto(`${a.adresse()}/v10/cabinet/?c=${cab.id}#/dossiers`);
      await p.locator('#new-d').waitFor({ timeout: 30_000 });
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
      await p.locator('#new-d').click();
      await p.locator('#f-name').fill(`Librairie ${jour.getMonth()}`);
      await p.getByRole('button', { name: 'Créer le dossier', exact: true }).click();
      const m = p.locator('.modal').filter({ hasText: 'À partir de quand tiens-tu Librairie' });
      await m.waitFor({ timeout: 20_000 });
      expect((await m.locator('[data-dm]').allInnerTexts()).map(net)).toEqual(attendu);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);
});
