// (1.390.443) Les autres formats de tableur, à la souris : la facture d'une usine en .xls, le tableau qu'un logiciel de gestion exporte en page web
// et nomme « .xls », et une liste de clients LibreOffice. L'écran demandait de les enregistrer en .xlsx avant.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { zip } from '../classeur.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const RACINE = path.join(import.meta.dirname, '../..');

describe('1.390.443 : l\'ancien Excel, LibreOffice et la page web se lisent', () => {
  const a = atelier('classeurs-anciens-1390-443');
  const texte = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  const donner = async (p: Page, bouton: string, name: string, buffer: Buffer) => {
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator(bouton).click()]);
    expect((await choix.element().getAttribute('accept') ?? '').split(',')).toEqual(expect.arrayContaining(['.xlsx', '.xls', '.ods', '.csv']));
    await choix.setFiles({ name, mimeType: 'application/octet-stream', buffer });
  };

  it('la facture d\'une usine en .xls entre d\'un clic, puis la page web qu\'un logiciel nomme « .xls »', async () => {
    const { jeton } = await a.personne('hatem');
    const { ent } = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets: [['suppliers', { id: 'cn', name: 'Ningbo Exemple', country: 'Chine' }]] as [string, Obj][] });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achat/new/cn');
    await p.locator('#b-importer-lignes').click();
    await donner(p, '#la-fichier', 'CI-2026-118.xls', fs.readFileSync(path.join(RACINE, 'tests/donnees/classeurs/facture.xls')));
    await expect.poll(() => texte(p, '#la-lu'), { timeout: 20_000 }).toContain('Lu dans « CI-2026-118.xls »');
    expect([await p.locator('#la-feuille').inputValue(), await p.locator('#la-feuille option').allInnerTexts()]).toEqual(['1', ['Packing list', 'Facture & prix']]);
    expect(await texte(p, '#la-bilan')).toMatch(/^120 lignes · 407 526,95\d? DT hors taxes, comme le total écrit dans le tableau$/);
    expect(await texte(p, '#la-devise')).toContain('Ce fichier est en dollars américains (USD)');
    await photo('usine-xls');
    // La page web : son chinois dans l'encodage de là-bas, un titre sur deux rangées, un tableau de mise en page autour. Son script ne s'exécute pas.
    const page = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=gb2312"></head><body><script>window.piege = 1</script><table><tr><td>Invoice export</td></tr><tr><td><table border=1>'
      + '<tr><th rowspan=2>Item No.</th><th rowspan=2>Description</th><th rowspan=2>Q\'ty</th><th colspan=2>USD</th></tr><tr><th>Unit price</th><th>Amount</th></tr>'
      + '<tr><td>WP-1</td><td>@@ Water pump</td><td>1&nbsp;250</td><td>2.40</td><td>3,000.00</td></tr><tr><td>WP-2</td><td>Belt &amp; roller<img src="https://exemple.invalid/x.png"></td><td>40</td><td>5.25</td><td>210.00</td></tr></table></td></tr></table></body></html>';
    const [avant, apres] = page.split('@@');
    const appels: string[] = [];
    p.on('request', (r) => { if (r.url().includes('exemple.invalid')) appels.push(r.url()); });
    await donner(p, '#la-fichier', 'export.xls', Buffer.concat([Buffer.from(avant ?? ''), Buffer.from([0xcb, 0xae, 0xb1, 0xc3]), Buffer.from(apres ?? '')]));
    await expect.poll(() => texte(p, '#la-lu')).toContain('Lu dans « export.xls »');
    expect(await texte(p, '#la-bilan')).toMatch(/^2 lignes · 3 210,000 DT hors taxes$/);
    const cases = await p.locator('.imp-table tbody tr').evaluateAll((l) => l.map((r) => Array.from(r.querySelectorAll('td')).slice(1).map((c) => c.textContent)));
    expect(cases).toEqual([['WP-1', '水泵 Water pump', '1 250', '2.40', '3,000.00'], ['WP-2', 'Belt & roller', '40', '5.25', '210.00']]);
    // Le tableau de mise en page n'est pas une feuille à choisir.
    expect(await p.locator('#la-feuille-z').isVisible()).toBe(false);
    expect([appels, await p.evaluate(() => (window as unknown as { piege?: number }).piege)]).toEqual([[], undefined]);
    // Une page sans aucun tableau se refuse, avec le geste qui marche.
    await donner(p, '#la-fichier', 'connexion.xls', Buffer.from('<!DOCTYPE html><html><body><p>Session expirée</p></body></html>'));
    await expect.poll(() => texte(p, '#la-illisible')).toBe('« connexion.xls » ne se lit pas tel quel. Ouvre-le dans Excel, puis Fichier → Enregistrer sous… → « Classeur Excel (.xlsx) », et choisis ce fichier-là.');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('une liste de clients LibreOffice s\'importe, et la facture .ods se dépose sur « Comment arrive cette pièce ? »', async () => {
    const { jeton } = await a.personne('ines');
    const { ent } = await a.entreprise(jeton, { societe: { activity: 'commerce' }, objets: [['suppliers', { id: 'cn', name: 'Ningbo Exemple' }]] as [string, Obj][] });
    const { p, erreurs, aller } = await a.ouvrir(jeton, ent, '#/clients');
    const rangee = (...x: string[]) => `<table:table-row>${x.map((t) => `<table:table-cell office:value-type="string"><text:p>${t}</text:p></table:table-cell>`).join('')}</table:table-row>`;
    await p.locator('#imp-clients').click();
    await donner(p, '#imp-fichier', 'clients.ods', zip({ 'content.xml': `<office:document-content><table:table table:name="Clients">${rangee('Nom', 'Téléphone')}${rangee('Garage du Lac', '71 000 111')}${rangee('Hôtel &amp; Spa', '74 555 000')}</table:table></office:document-content>` }));
    await expect.poll(() => texte(p, '#imp-lu')).toBe('Lu dans « clients.ods »');
    await p.locator('#imp-ok').click();
    await expect.poll(() => p.evaluate(() => (window as unknown as { __data: { clients: Obj[] } }).__data.clients.map((c) => String(c.name)).filter((n) => !n.endsWith('(exemple)')).sort())).toEqual(['Garage du Lac', 'Hôtel & Spa']);
    await aller('#/achat/new');
    await p.locator('#ac-zone').waitFor();
    await donner(p, '#ac-zone', 'CI-2026-118.ods', fs.readFileSync(path.join(RACINE, 'tests/donnees/classeurs/facture.ods')));
    await expect.poll(() => texte(p, '#la-bilan'), { timeout: 20_000 }).toMatch(/^120 lignes · /);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
