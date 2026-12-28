// Ce que la pièce de la douane devient ailleurs (1.390.453 ; docs/achats.md) : sa page, le journal des achats, « TVA à payer », et le contrôle
// du Cabinet. L'écran « Coût de revient de l'arrivage », lui, se joue dans tests/web/arrivage-1390-453.test.ts.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, enc, jourDe, net, type Obj } from './atelier-ventes.ts';
import { ouvrirOnglet } from './livres.ts';

const a = atelier('arrivage-voisins-1390-453');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// La recette des douanes, le 1er du mois : 14 280 de droits, 10 465,200 de TVA et 5 508 d'avance d'impôt, soit 30 253,200 à payer.
const douane = (date: string): Obj => ({ id: 'dz', kind: 'facture', number: 'IM4 · 2026/118204', date, supplierId: 'rd', currency: 'DT', category: 'Douane et transit', fees: 0, withholdingRate: 0, tvaRecuperable: true, avanceImpot: 5508,
  createdAt: 1, payments: [], attachments: [], lines: [
    { label: 'Droits de douane', qty: 1, unit: '', unitPrice: 14280, vatRate: 0, destination: 'charge', deductible: true, frais: 'droits', douane: 'droits' },
    { label: 'TVA à la douane', qty: 1, unit: '', unitPrice: 0, vatRate: 19, destination: 'charge', deductible: true, frais: 'droits', douane: 'tva', tvaDouane: 10465.2 }] });
const papier = (date: string): Obj => ({ id: 'pa', kind: 'facture', number: 'FA-71', date, supplierId: 'pp', currency: 'DT', category: 'Fournitures', fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [{ name: 'a.pdf', path: 'x' }],
  lines: [{ label: 'Papier', qty: 1, unitPrice: 100, vatRate: 19, destination: 'charge', deductible: true }] });
const FICHES: [string, Obj][] = [['suppliers', { id: 'rd', name: 'Recette des douanes', douane: true }], ['suppliers', { id: 'pp', name: 'Papeterie du Lac' }]];
// Le montant recopié se lit en entier : une case trop étroite le coupait sans le dire.
const coupee = (p: Page) => p.locator('#b-lines [data-k="tvaDouane"]').evaluate((x) => x.scrollWidth > x.clientWidth || x.clientWidth < 40);
const onglet = async (p: Page, id: string) => { await ouvrirOnglet(p, id); await p.locator('#c-body').waitFor(); return net(await p.locator('#c-body').innerText()); };

describe('la pièce de la douane sur les écrans voisins (1.390.453)', () => {
  it('sa page la dit entière ; le journal des achats a sa colonne, et « TVA à payer » dit ce qui a été payé à la douane', async () => {
    const moi = await a.personne('importateur'), jour = jourDe(0);
    const e = await a.entreprise(moi.jeton, { objets: [...FICHES, ['purchases', douane(jour)], ['purchases', papier(jour)]] });
    const { p, erreurs, vue, aller, photo } = await a.ouvrir(moi.jeton, e.ent, '#/achat/dz');
    await expect.poll(vue, { timeout: 10_000 }).toContain('30 253,200');
    expect(await vue()).toContain('5 508,000');
    expect(await coupee(p)).toBe(false);
    await photo('piece');
    await aller('#/achat/dz/modifier');
    await p.locator('#ac-puce-avance input').waitFor();
    expect(net(await p.locator('#ac-puce-avance input').inputValue())).toBe('5 508,000');
    expect(net(await p.locator('[data-k="tvaDouane"]').inputValue())).toBe('10 465,200');
    expect(await coupee(p)).toBe(false);
    await photo('piece-modifier');
    await aller('#/compta');
    await p.locator('#c-tabs').waitFor();
    const achats = await onglet(p, 'achats');
    expect(achats).toContain('Avance d\'impôt');
    // Le pied : 14 380 hors taxe, 10 484,200 de TVA, 5 508 d'avance, 30 372,200 en tout.
    expect(net(await p.locator('#c-body tfoot').innerText())).toMatch(/14 380,000.*10 484,200.*5 508,000.*30 372,200/);
    await photo('journal');
    await onglet(p, 'tva');
    await p.locator('#vat-douane').waitFor();
    expect(net(await p.locator('.vat-line', { has: p.locator('#vat-douane') }).innerText())).toMatch(/TVA déductible sur tes achats dont 10 465,200 DT payés à la douane Voir 10 484,200/);
    expect(net(await p.locator('#vat-avance').innerText())).toMatch(/^L'avance d'impôt payée à la douane ce mois-ci \(5 508,000 DT\) n'est pas de la TVA : elle vient en moins de l'impôt de l'année\./);
    await p.locator('#vat-avance').scrollIntoViewIfNeeded();
    await photo('tva');
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('au téléphone, le montant de la TVA de la douane se lit en entier, sur le résumé comme en modification', async () => {
    const moi = await a.personne('importateur'), e = await a.entreprise(moi.jeton, { objets: [...FICHES, ['purchases', douane(jourDe(0))]] });
    for (const width of [320, 390]) {
      const { p, cx, erreurs, aller, photo } = await a.ouvrir(moi.jeton, e.ent, '#/achat/dz', { viewport: { width, height: 1600 }, isMobile: true, hasTouch: true });
      const lignes = p.locator('#ac-tel-l .t-l');
      await lignes.nth(1).waitFor();
      expect(net(await lignes.nth(1).innerText()), `${width}, résumé`).toBe('TVA à la douane 10 465,200 montant de la déclaration en douane');
      expect(net(await lignes.nth(0).innerText())).toBe('Droits de douane 14 280,000 1 × 14 280,000 · TVA 0 %');
      await photo(`tel-${width}`);
      await aller('#/achat/dz/modifier');
      await p.locator('#ac-tel-l [data-ac-l="1"]').tap();
      const feuille = p.locator('.t-feuille'), montant = feuille.locator('[data-tf="tvaDouane"]');
      expect(net(await montant.inputValue())).toBe('10 465,200');
      expect(await feuille.locator('[data-tf="qty"], [data-tf="unitPrice"], [data-tva], [data-tf-dest]').count()).toBe(0);
      await montant.fill('10 500');
      await expect.poll(async () => net(await feuille.locator('.tf-tot').innerText())).toBe('TVA de la ligne 10 500,000');
      await photo(`tel-modifier-${width}`);
      await feuille.locator('[data-tf-ok]').tap();
      await expect.poll(async () => net(await lignes.nth(1).innerText()), { message: `${width}, modification` }).toContain('10 500,000');
      expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 90_000);

  it('sans douane, ni la colonne ni la phrase ne paraissent', async () => {
    const moi = await a.personne('voisin');
    const e = await a.entreprise(moi.jeton, { objets: [...FICHES, ['purchases', papier(jourDe(0))]] });
    const { p, erreurs } = await a.ouvrir(moi.jeton, e.ent, '#/compta');
    await p.locator('#c-tabs').waitFor();
    const achats = await onglet(p, 'achats');
    expect(achats).toContain('FA-71');
    expect(achats).not.toContain('Avance d\'impôt');
    expect(await onglet(p, 'tva')).toContain('TVA déductible sur tes achats');
    expect(await p.locator('#vat-douane, #vat-avance').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('au Cabinet, la TVA payée à la douane ne cherche aucun taux : elle se lit sur la déclaration', async () => {
    const leila = await a.personne('leila'), moi = await a.personne('importateur');
    const poster = async (chemin: string, jeton: string, corps: unknown, methode = 'POST') => { const r = await a.api(methode, chemin, jeton, corps); expect(r.statut, chemin).toBeLessThan(300); return r.corps; };
    const cab = await poster('/cabinets', leila.jeton, { nom: 'Jlassi Conseil' }), ent = String((await poster('/entreprises', moi.jeton, { raisonSociale: 'Comptoir du Lac' })).id);
    const mandat = String((await poster(`/entreprises/${ent}/mandat`, moi.jeton, { codeCabinet: cab.code })).mandat);
    await poster(`/cabinets/${cab.id}/mandats/${mandat}/accepter`, leila.jeton, undefined);
    await poster(`/cabinets/${cab.id}/fiches/${ent}`, leila.jeton, { contenu: { contact: 'Karim', from: '2026-09' }, revision: null }, 'PUT');
    await a.api('GET', `/entreprises/${ent}/dossier-v10`, moi.jeton);
    await poster(`/entreprises/${ent}/dossier-v10`, moi.jeton, { changements: [['suppliers', FICHES[0]?.[1]], ['purchases', { ...douane('2026-09-08'), number: 'IM4-118204' }]].map(([collection, x]) => ({ collection, cle: (x as Obj).id, rang: 1, revision: null, contenu: enc(x) })) });
    const fichier = await poster(`/entreprises/${ent}/messages/fichiers`, moi.jeton, { cote: 'entreprise', nom: 'declaration-douane.png', contenu: PNG });
    const message = String((await poster(`/entreprises/${ent}/messages`, moi.jeton, { cote: 'entreprise', texte: '', fichier: fichier.id })).id);
    await poster(`/entreprises/${ent}/messages/${message}/achat`, moi.jeton, { achat: 'dz', libelle: 'IM4-118204 · Recette des douanes' });
    await a.admin.query(`insert into cabinet.lecture (cabinet, entreprise, message, fournisseur, numero, date_piece, total, devise, lu_par)
      values ($1, $2, $3, 'Recette des douanes', 'IM4-118204', '2026-09-08', '30253.200', 'TND', (select id from socle.utilisateur where lower(email) = lower($4)))`, [cab.id, ent, message, leila.email]);
    await a.admin.query('update messagerie.message set ecrit_le = \'2026-09-27T18:12:00+01:00\' where entreprise = $1', [ent]);
    const { p, cx } = await a.ouvrir(moi.jeton, ent, '#/achat/dz');
    await p.close();
    const c = await cx.newPage(), erreurs: string[] = [];
    c.on('pageerror', (x) => erreurs.push(x.message));
    await c.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, leila.jeton);
    await c.goto(`${a.adresse()}/v10/cabinet/?c=${cab.id}#/dossier/${ent}/comptabilite/saisie/2026`);
    await c.locator('[data-cp-mois="2026-09"]').waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await c.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await c.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await c.locator('[data-cp-mois="2026-09"]').click();
    await c.locator('#sx-fiche .sx-ck').waitFor({ timeout: 20_000 });
    const dit = net(await c.locator('#sx-fiche .sx-ck').innerText());
    await c.screenshot({ path: `${process.cwd()}/dist/photos/arrivage-voisins-1390-453-cabinet.png` });
    expect(dit).toContain('La TVA écrite payée à la douane : elle se lit sur la déclaration, pas sur un taux');
    expect(dit).not.toContain('la facture en a sans doute plusieurs');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
