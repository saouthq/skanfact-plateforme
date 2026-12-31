// « Télécharger un modèle Excel à remplir », joué à la souris (1.390.495, demande de la session vidéos) : le classeur se télécharge depuis la fenêtre d'import,
// se remplit comme dans un tableur, et la même fenêtre le relit sans une colonne perdue. Fichiers inventés.
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { dezip, remplirClasseur } from '../classeur.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const XLS = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

describe('1.390.495 : un modèle Excel dans les fenêtres d\'import', () => {
  const a = atelier('modeles-495');
  const lu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  const donnees = <T>(p: Page, cle: string) => p.evaluate((k) => (window as unknown as { __data: Record<string, unknown> }).__data[k], cle) as Promise<T>;
  const telecharger = async (p: Page, sel: string) => {
    const [f] = await Promise.all([p.waitForEvent('download', { timeout: 20_000 }), p.locator(sel).click()]);
    return { nom: f.suggestedFilename(), octets: readFileSync(await f.path()) };
  };
  const donner = async (p: Page, bouton: string, name: string, buffer: Buffer) => { const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator(bouton).click()]); await choix.setFiles({ name, mimeType: XLS, buffer }); };
  const titresDe = (o: Buffer) => [...((/<row r="1">(.*?)<\/row>/.exec(dezip(o)['xl/worksheets/sheet1.xml'] ?? '') ?? [])[1] ?? '').matchAll(/<t [^>]*>([^<]*)</g)].map((m) => m[1]);

  it('le catalogue : le modèle se télécharge, se remplit, et la même fenêtre en fait des articles suivis en stock', async () => {
    const { jeton } = await a.personne('hedi');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Quincaillerie du Cap', activity: 'commerce' } });
    const { p, erreurs, photo, toast, cx } = await a.ouvrir(jeton, ent, '#/catalogue');
    await p.locator('#imp-catalogue, #cat-vide-imp').first().click();
    await p.locator('#imp-modele').waitFor();
    expect(await lu(p, '.imp-modele')).toBe('Pas encore de fichier ? Télécharger un modèle Excel à remplir');
    await photo('fenetre');
    const m = await telecharger(p, '#imp-modele');
    expect(m.nom).toBe('Modele catalogue.xlsx');
    expect(await toast()).toBe('« Modele catalogue.xlsx » est dans tes téléchargements. Remplis-le, enregistre-le, puis ouvre-le ici.');
    expect(titresDe(m.octets)).toEqual(['Désignation', 'Référence', 'Famille', 'Prix de vente HT', 'Prix de vente TTC', 'TVA', 'Unité', 'Prix d\'achat HT', 'Stock de départ', 'Seuil d\'alerte', 'Stock à atteindre', 'Emplacement', 'Taille', 'Couleur', 'Description']);
    // Rempli à moitié, comme on le fait : un prix HT ou un prix TTC, une TVA oubliée, un code qui commence par zéro.
    await donner(p, '#imp-fichier', m.nom, remplirClasseur(m.octets, [
      ['Lanterne en cuivre', '0061', 'Luminaires', 35.5, null, 19, 'pièce', 22, 12, 4, 20, 'Étagère A', null, null, 'Fait main'],
      ['Plateau martelé', '0062', 'Vaisselle', null, 59.5, 19, 'pièce', 30, 5],
      ['Bougie', null, 'Luminaires', 2.35, null, null, 'pièce', 1.1, 140],
      ['Miroir ovale', '0064', 'Miroirs', 88, null, 19, null, 51.25, 3]]));
    await expect.poll(() => p.locator('.imp-bilan').count(), { timeout: 20_000 }).toBe(1);
    expect(await lu(p, '.imp-bilan')).toBe('4 nouveaux articles');
    // Ni une facture, ni une liste d'autre chose, ni une colonne laissée de côté.
    expect([await p.locator('#imp-facture').count(), await p.locator('#imp-ignorees').count(), await p.locator('#imp-monnaie').count(), await p.locator('.imp-table select').evaluateAll((s) => s.filter((x) => !(x as HTMLSelectElement).value).length)]).toEqual([0, 0, 0, 0]);
    await photo('rempli');
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await donnees<Obj[]>(p, 'catalog')).length).toBe(4);
    expect((await donnees<Obj[]>(p, 'catalog')).map((c) => [c.label, c.code, c.famille, c.unitPrice, c.unitCost, c.vatRate, !!c.tracked, c.initialQty]))
      .toEqual([['Lanterne en cuivre', '0061', 'Luminaires', 35.5, 22, 19, true, 12], ['Plateau martelé', '0062', 'Vaisselle', 50, 30, 19, true, 5], ['Bougie', '', 'Luminaires', 2.35, 1.1, 19, true, 140], ['Miroir ovale', '0064', 'Miroirs', 88, 51.25, 19, true, 3]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une facture d\'achat : le modèle de ses lignes se relit, quantités et prix compris, et sa feuille d\'aide reste de côté', async () => {
    const { jeton } = await a.personne('leila');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Import du Cap', activity: 'commerce' }, objets: [['suppliers', { id: 'f', name: 'Atelier du Lac' }]] });
    const { p, erreurs, photo, cx } = await a.ouvrir(jeton, ent, '#/achat/new/f');
    await p.locator('#b-importer-lignes').click();
    const m = await telecharger(p, '#la-modele');
    expect([m.nom, titresDe(m.octets)]).toEqual(['Modele facture d\'achat.xlsx', ['Référence', 'Désignation', 'Quantité', 'Unité', 'Prix unitaire HT', 'TVA']]);
    await donner(p, '#la-fichier', m.nom, remplirClasseur(m.octets, [['SR-101', 'Poulie de 80', 40, 'pièce', 2.35, 19], ['SR-102', 'Courroie', 12, 'pièce', 8.5, 19], ['SR-103', 'Tendeur', 6, 'pièce', 14, 19]]));
    await expect.poll(() => p.locator('#la-lu').innerText(), { timeout: 20_000 }).toContain('Lu dans');
    expect([await p.locator('#la-feuille').inputValue(), await p.locator('#la-feuille option').allInnerTexts()]).toEqual(['0', ['Lignes', 'Comment remplir']]);
    expect(await lu(p, '#la-bilan')).toBe('3 lignes · 58 pièces · 280,000 DT hors taxes');
    // Le fichier est là : la porte du modèle s'efface, elle revient avec la case à coller.
    expect(await p.locator('#la-modele').isVisible()).toBe(false);
    await photo('lignes');
    await p.locator('#la-coller').click();
    expect(await p.locator('#la-modele').isVisible()).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone, le lien se touche ; sans réseau, il dit pourquoi et se laisse retoucher', async () => {
    const { jeton } = await a.personne('mongi');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Salon du Port', activity: 'services' } });
    // Sans le travailleur de la page : la coupure que l'essai simule ne l'atteint pas, et s'il prenait la main avant le toucher, le modèle arrivait quand même.
    const { p, photo, toast, cx } = await a.ouvrir(jeton, ent, '#/clients', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await p.evaluate(() => { const b = document.querySelector('#imp-clients, #vide-import'); (b as HTMLElement).click(); });
    const lien = p.locator('#imp-modele');
    await lien.waitFor();
    // Au doigt, aucun clavier à citer.
    expect(await lu(p, '.import-tableau > p:not(.imp-modele)')).toBe('Ouvre ton fichier Excel ou CSV, ou colle ton tableau dans la case, avec la ligne des titres. Rien n\'est enregistré avant ton accord : tu vois d\'abord ce qui entre.');
    // Le clavier du téléphone ne monte pas tout seul devant les boutons.
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('imp-fichier');
    await lien.scrollIntoViewIfNeeded();
    await photo('telephone');
    expect((await lien.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await p.context().setOffline(true);
    await lien.tap();
    await expect.poll(() => toast(), { timeout: 15_000 }).toContain('Le modèle ne s\'est pas chargé');
    await p.context().setOffline(false);
    await expect.poll(() => lien.isEnabled()).toBe(true);
    const [f] = await Promise.all([p.waitForEvent('download', { timeout: 20_000 }), lien.tap()]);
    expect(f.suggestedFilename()).toBe('Modele clients.xlsx');
    await cx.close();
  }, 120_000);
});
