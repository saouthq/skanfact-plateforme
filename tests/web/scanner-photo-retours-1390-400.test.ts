// Ce que la relecture du scanner a trouvé (1.390.400, 24/12/2026 ; docs/scannette.md, « Au téléphone ») : des codes tapés sans appareil photo, un
// inventaire sans écart, un comptage d'hier, une réception enregistrée ailleurs, « Facturer » alors qu'une facture attend, un numéro de série rendu.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { allumes, attendreLaVisee, etatScan, liste, MAGASIN, montrer, mot, ouvrirAvecCamera, panneau, poser, refuser, ROBINET, VIS } from './outils-camera.ts';
import { choisirClient, jour, monterTelephone, net, type Artisan } from './outils-telephone.ts';

const NIVEAU = '6191234500016', SERIE_A = '4006381333931', SERIE_B = '5901234123457', ARCHIVE = '3017620422003';
type Objet = { collection: string; cle: string; rang: number; revision: number; contenu: Record<string, unknown> };

describe('ce que la relecture du scanner a trouvé', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  beforeAll(async () => { t = await monterTelephone('scanner-retours'); a = await t.artisan(MAGASIN); }, 240_000);
  afterAll(async () => { await t?.fermer(); });
  const compte = (p: Page) => p.locator('.sp-compte input').inputValue();
  const lignes = (p: Page) => p.locator('#lines tr:has([data-k=qty])').evaluateAll((l) => l.map((tr) => ['label', 'qty'].map((k) => (tr.querySelector(`[data-k=${k}]`) as HTMLInputElement | null)?.value ?? '').join(' | ')));
  const objet = async (x: Artisan, collection: string, cle: string) => ((await t.api('GET', `/entreprises/${x.ent}/dossier-v10`, x.jeton)).objets as Objet[]).find((o) => o.collection === collection && o.cle === cle);
  const ferme = (p: Page) => expect.poll(() => p.locator('#scanner-photo').count()).toBe(0);
  const taperLeCode = async (p: Page, code: string) => { await p.locator('[data-sp-taper]:visible').first().tap(); await p.locator('#sp-q').waitFor(); await p.keyboard.type(code); await p.locator('[data-sp-chercher]').tap(); };
  const terminer = async (p: Page) => { await p.waitForTimeout(600); await p.locator('.sp-rangee .btn-primary').tap(); await ferme(p); };
  const relire = async (p: Page, onglet?: string) => { await p.reload(); await p.locator('#view h1').first().waitFor({ timeout: 30_000 }); await t.plusTard(p); if (onglet) await p.locator(`[data-tab=${onglet}]`).first().tap(); };
  const comptes = (p: Page) => p.locator('.inv-in').evaluateAll((l) => Object.fromEntries(l.map((x) => [(x as HTMLInputElement).dataset.iid, (x as HTMLInputElement).value]).filter((x) => x[1])));

  it('sans appareil photo, les codes se tapent l\'un après l\'autre ; permis ensuite, il reprend où l\'on en est', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/doc/new/facture');
    await p.locator('#ed-tel-ajout').waitFor({ timeout: 20_000 });
    await refuser(p, 'NotAllowedError');
    await p.locator('[data-tf-scan], #ed-tel-scan').first().tap();
    await p.locator('#scanner-photo[data-etat="bloque"]').waitFor({ timeout: 15_000 });
    await taperLeCode(p, ROBINET);
    await expect.poll(() => panneau(p)).toContain('Robinet mélangeur Sanitar');
    await photo('90-tape');
    await p.waitForTimeout(600);
    await taperLeCode(p, VIS);
    await expect.poll(() => panneau(p)).toContain('Vis inox 6 × 40');
    expect([await compte(p), await liste(p), await allumes(p)]).toEqual(['1', ['Robinet mélangeur Sanitar 1 unité'], 0]);
    // Il est permis entre-temps : l'image vient, et le compte continue.
    await refuser(p, '');
    await p.waitForTimeout(600);
    await p.locator('[data-sp-ouvrir]').tap();
    await attendreLaVisee(p);
    expect([await compte(p), await allumes(p)]).toEqual(['1', 1]);
    await montrer(p, VIS);
    expect(await compte(p)).toBe('2');
    await terminer(p);
    expect([await lignes(p), await allumes(p)]).toEqual([['Robinet mélangeur Sanitar | 1', 'Vis inox 6 × 40, boîte de 100 | 2'], 0]);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un inventaire sans écart se termine ; un comptage d\'un autre jour demande avant de reprendre', async () => {
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, a, '#/stock', { garde: true });
    await p.locator('[data-tab=inventaire]').first().tap();
    await p.locator('#inv-scanner').waitFor({ timeout: 20_000 });
    expect(await p.locator('#inv-apply').isEnabled()).toBe(false);
    await p.locator('#inv-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, VIS);
    await p.locator('.sp-compte input').tap(); await p.keyboard.type('6'); await p.locator('.sp-rangee .btn-primary').tap();
    await expect.poll(() => etatScan(p)).toContain('Corrigé : 6');
    // Zéro en rayon est un comptage : le nombre déjà affiché, gardé exprès, compte.
    await p.waitForTimeout(600);
    await taperLeCode(p, 'téflon');
    await expect.poll(() => etatScan(p)).toBe('Tape combien tu en comptes');
    await p.locator('.sp-compte input').tap(); await p.keyboard.type('0');
    expect(net(await p.locator('.sp-rangee .btn-primary').innerText())).toBe('Garder 0');
    await p.locator('.sp-rangee .btn-primary').tap();
    await expect.poll(() => etatScan(p)).toContain('Gardé : 0');
    await p.waitForTimeout(600);
    await p.locator('.sp-compte input').tap(); await p.keyboard.type('3'); await p.locator('.sp-rangee .btn-primary').tap();
    await terminer(p);
    const bouton = async () => [net(await p.locator('#inv-apply').innerText()), await p.locator('#inv-apply').isEnabled()];
    expect([await comptes(p), await bouton()]).toEqual([{ vis: '6', teflon: '3' }, ['Terminer : aucun écart', true]]);
    await photo('91-inventaire-juste');
    await p.locator('#inv-apply').tap();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain('2 articles comptés, aucun écart : le stock est juste, rien n\'avait à changer.');
    expect(await comptes(p)).toEqual({});
    await p.locator('#toast button').first().tap();
    await expect.poll(() => comptes(p)).toEqual({ vis: '6', teflon: '3' });
    // Le lendemain : le comptage d'hier se propose, il ne s'ajoute pas tout seul à celui du jour.
    await p.waitForTimeout(800);
    await p.clock.install({ time: Date.now() + 26 * 3_600_000 });
    await relire(p, 'inventaire');
    const question = p.locator('#modal-root .modal', { hasText: 'Reprendre ton comptage ?' });
    await question.waitFor({ timeout: 15_000 });
    await photo('92-inventaire-hier');
    expect([net(await question.locator('p').first().innerText()), await question.locator('.modal-actions button').allInnerTexts()]).toEqual([expect.stringMatching(/^Comptage commencé le \d\d\/\d\d à \d+ h \d\d, gardé sur ce téléphone\. 2 articles comptés, rien d'enregistré\. Repartir de zéro l'efface\.$/), ['Repartir de zéro', 'Le reprendre']]);
    await question.locator('.btn-primary').tap();
    await expect.poll(() => comptes(p)).toEqual({ vis: '6', teflon: '3' });
    await relire(p, 'inventaire');
    await question.waitFor({ timeout: 15_000 });
    await question.locator('#b').tap();
    await p.waitForTimeout(800);
    expect(await comptes(p)).toEqual({});
    await relire(p, 'inventaire');
    await p.waitForTimeout(1_500);
    expect([await question.count(), await comptes(p)]).toEqual([0, {}]);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('une réception enregistrée depuis, d\'un autre poste : ses quantités restent, et le comptage du téléphone se reprend d\'un geste', async () => {
    const b = await t.artisan(MAGASIN);
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, b, '#/reception/rec1', { garde: true });
    const quantites = () => p.locator('[data-rq]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value));
    await p.locator('#rec-scanner').waitFor({ timeout: 20_000 });
    await p.locator('#rec-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, ROBINET); await montrer(p, ROBINET);
    await terminer(p);
    expect(await quantites()).toEqual(['2', '0', '6']);
    await p.waitForTimeout(800);
    // La page rouverte telle quelle reprend le comptage, sans rien demander.
    await p.reload(); await p.locator('#rec-scanner').waitFor({ timeout: 30_000 }); await t.plusTard(p);
    await expect.poll(quantites, { timeout: 10_000 }).toEqual(['2', '0', '6']);
    // Au bureau, la réception s'enregistre avec d'autres quantités.
    const o = (await objet(b, 'receptions', 'rec1')) as Objet;
    const lignesDuBureau = (o.contenu.lines as Array<Record<string, unknown>>).map((l, i) => ({ ...l, qty: [12, 18, 6][i] }));
    const r = await t.api('POST', `/entreprises/${b.ent}/dossier-v10`, b.jeton, { changements: [{ collection: 'receptions', cle: 'rec1', rang: o.rang, revision: o.revision, contenu: { ...o.contenu, lines: lignesDuBureau } }] });
    expect(r.motif).toBeUndefined();
    await p.reload(); await p.locator('#rec-scanner').waitFor({ timeout: 30_000 }); await t.plusTard(p);
    await expect.poll(async () => net(await p.locator('#rec-garde').innerText()), { timeout: 10_000 }).toBe('Cette réception a été enregistrée depuis ton comptage : ce sont ses quantités que tu vois. Reprendre mon comptage');
    expect(await quantites()).toEqual(['12', '18', '6']);
    await photo('93-reception-ailleurs');
    await p.locator('#rec-reprendre').tap();
    await expect.poll(quantites).toEqual(['2', '0', '6']);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('« Facturer » alors qu\'une facture attend : elle se propose, prend l\'article, et recharger la page n\'en remet pas un', async () => {
    const b = await t.artisan(MAGASIN);
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, b, '#/doc/new/facture', { garde: true });
    await p.locator('#ed-tel-ajout').waitFor({ timeout: 20_000 });
    await p.locator('[data-tf-scan], #ed-tel-scan').first().tap();
    await attendreLaVisee(p);
    await montrer(p, VIS);
    await terminer(p);
    await expect.poll(() => lignes(p)).toEqual(['Vis inox 6 × 40, boîte de 100 | 1']);
    await p.waitForTimeout(1_500);
    // On quitte la page sans l'avoir enregistrée ; le téléphone la garde.
    await p.evaluate(() => { location.hash = '#/dashboard'; });
    const quitter = p.locator('#modal-root .modal-actions button', { hasText: /quitter|plus tard|sans enregistrer/i }).first();
    if (await quitter.waitFor({ timeout: 1_500 }).then(() => true, () => false)) await quitter.tap();
    await p.reload(); await p.locator('#view h1').first().waitFor({ timeout: 30_000 }); await t.plusTard(p);
    await p.evaluate(() => { location.hash = '#/dashboard'; });
    await p.locator('#b-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, ROBINET);
    await p.locator('.sp-bas [data-sp-g=sf-facturer]').tap();
    await ferme(p);
    await expect.poll(() => lignes(p), { timeout: 10_000 }).toEqual(['Robinet mélangeur Sanitar | 1']);
    await p.locator('#ed-reprendre').waitFor({ timeout: 10_000 });
    await photo('94-facturer-reprendre');
    await p.locator('#ed-reprendre .btn-primary, #ed-reprendre button').first().tap();
    await expect.poll(() => lignes(p), { timeout: 10_000 }).toEqual(['Vis inox 6 × 40, boîte de 100 | 1', 'Robinet mélangeur Sanitar | 1']);
    await photo('95-facturer-reprise');
    // Recharger la page n'ajoute pas l'article une seconde fois : la facture commencée se propose, avec ses deux lignes.
    await p.waitForTimeout(1_500);
    await p.reload(); await p.locator('#ed-reprendre').waitFor({ timeout: 30_000 }); await t.plusTard(p);
    expect(await lignes(p)).toEqual([]);
    await p.locator('#ed-reprendre button').first().tap();
    await expect.poll(() => lignes(p), { timeout: 10_000 }).toEqual(['Vis inox 6 × 40, boîte de 100 | 1', 'Robinet mélangeur Sanitar | 1']);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un numéro de série : il prend la place qui attend, « Annuler » le rend au stock, et l\'article archivé se remet une fois', async () => {
    const b = await t.artisan([...MAGASIN,
      ['catalog', { id: 'niveau', label: 'Niveau laser', code: NIVEAU, unit: 'u', unitPrice: 250, unitCost: 160, vatRate: 19, tracked: true, serialized: true, initialQty: 2, initialCost: 160, initialDate: jour(-20), minStock: 0, warrantyMonths: 24 }],
      ...([['sa', SERIE_A], ['sb', SERIE_B]] as const).map(([id, serial]): [string, Record<string, unknown>] => ['serials', { id, itemId: 'niveau', serial, status: 'stock', inDate: jour(-20), warrantyMonths: 0, clientId: '', outDate: '', outDocId: '' }]),
      ['catalog', { id: 'vieux', label: 'Clé à molette', code: ARCHIVE, unit: 'u', unitPrice: 18, unitCost: 9, vatRate: 19, tracked: true, initialQty: 4, initialCost: 9, initialDate: jour(-90), minStock: 0, archived: jour(-5) }]]);
    const { p, cx, erreurs, photo } = await ouvrirAvecCamera(t, b, '#/doc/new/facture', { garde: true });
    const etat = async (id: string) => (await objet(b, 'serials', id))?.contenu.status;
    await p.locator('#ed-tel-ajout').waitFor({ timeout: 20_000 });
    await p.locator('[data-tf-scan], #ed-tel-scan').first().tap();
    await attendreLaVisee(p);
    await montrer(p, SERIE_A);
    expect([net(await p.locator('.sp-compte').innerText()), await etatScan(p)]).toEqual([expect.stringContaining('1 unité'), `N° ${SERIE_A} ajouté Annuler`]);
    // Le code de l'article, puis son numéro : la quantité ne bouge pas, et c'est une lecture.
    await montrer(p, NIVEAU);
    await poser(p, SERIE_B);
    await expect.poll(() => mot(p), { timeout: 10_000 }).toBe('Numéro choisi. Montre le suivant');
    await poser(p, null); await p.waitForTimeout(1_300);
    expect([net(await p.locator('.sp-compte').innerText()), await etatScan(p)]).toEqual([expect.stringContaining('2 unités'), `N° ${SERIE_B} choisi Annuler`]);
    await photo('96-serie-choisie');
    await p.locator('[data-sp-geste]').tap();
    await expect.poll(() => etatScan(p)).toBe('Annulé');
    // Un article archivé : il se remet et s'ajoute, une seule fois.
    await montrer(p, ARCHIVE, { refus: true });
    await p.locator('[data-sp-geste]').tap();
    await expect.poll(() => panneau(p)).toContain('Clé à molette');
    expect(await compte(p)).toBe('1');
    await p.waitForTimeout(600);
    expect(await p.locator('.sp-etat', { hasText: 'Le remettre' }).count()).toBe(0);
    await terminer(p);
    expect(await lignes(p)).toEqual(['Niveau laser | 2', 'Clé à molette | 1']);
    // Le client choisi, la facture s'enregistre : le numéro choisi part avec elle, celui qu'on a rendu reste en stock.
    await choisirClient(p, 'Hôtel Les Palmiers');
    await expect.poll(() => etat('sa'), { timeout: 15_000 }).toBe('vendu');
    expect([await etat('sb'), (await objet(b, 'catalog', 'vieux'))?.contenu.archived ?? '']).toEqual(['stock', '']);
    // Un numéro déjà enregistré ne s'entre pas une seconde fois.
    await p.evaluate(() => { location.hash = '#/stock'; });
    const quitter = p.locator('#modal-root .modal-actions button', { hasText: /quitter|plus tard|sans enregistrer/i }).first();
    if (await quitter.waitFor({ timeout: 1_500 }).then(() => true, () => false)) await quitter.tap();
    await p.locator('[data-tab=series]').first().tap();
    await p.locator('.page-head .actions .btn-primary').tap();
    await p.locator('#sif-scanner').waitFor({ timeout: 10_000 });
    await p.locator('#sif [data-combo=itemId] .combo-btn').tap();
    await p.locator('#sif [data-combo=itemId] .combo-list [role=option]', { hasText: 'Niveau laser' }).tap();
    await p.locator('#sif-scanner').tap();
    await attendreLaVisee(p);
    await montrer(p, SERIE_A, { refus: true });
    expect(await etatScan(p)).toBe(`Le numéro ${SERIE_A} est déjà enregistré pour cet article.`);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 150_000);
});
