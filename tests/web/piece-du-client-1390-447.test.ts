// La pièce que le client ouvre par son lien a les mêmes pages que son PDF (1.390.447). Elle s'affichait sans mise en page : dès
// huit lignes, le pied de la facture couvrait « Cachet et signature », et une longue facture tenait en une seule feuille sans fin.

import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FrameLocator } from 'playwright-core';
import { atelier, jourDe, PHOTOS, type Obj } from './atelier-ventes.ts';

const TELEPHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true };

describe('1.390.447 : la pièce sur le lien du client', () => {
  const a = atelier('piece-du-client-1390-447');
  const olive: Obj = { id: 'c-olive', name: 'Olive & Co', matricule: '1472583B/A/M/000', address: '3 rue de Marseille', city: 'Tunis', email: 'compta@exemple.tn' };
  const facture = (id: string, n: number): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c-olive', subject: 'Mobilier de bureau',
    lines: Array.from({ length: n }, (_, i) => ({ label: `Bureau modèle ${i + 1}`, description: '', qty: 2, unit: '', unitPrice: 150, vatRate: 19 })),
    discountRate: 0, applyStamp: true, withholdingRate: 1, currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, lang: 'fr', payments: [] });

  // Ce qu'on lit de la feuille : ses pages, le numéro qu'elles portent, et de combien le pied entre dans la case de signature.
  const feuille = (f: FrameLocator) => f.locator('html').evaluate((racine) => {
    const pages = [...racine.querySelectorAll('.page')];
    const boite = (x: Element | null | undefined) => x?.getBoundingClientRect();
    return {
      pages: pages.length,
      lignes: racine.querySelectorAll('table.lines tbody tr').length,
      numeros: pages.map((p) => /page \d+ sur \d+/i.exec((p as HTMLElement).innerText)?.[0].toLowerCase() ?? ''),
      signature: racine.querySelectorAll('.sign').length,
      couvert: pages.reduce((n, p) => { const s = boite(p.querySelector('.sign')), pied = boite(p.querySelector('.footer')); return s && pied ? Math.max(n, Math.round(s.bottom - pied.top)) : n; }, -999),
      depasse: racine.scrollHeight - (racine.ownerDocument.defaultView?.innerHeight ?? 0),
    };
  });

  it('douze lignes sur une feuille, quarante sur plusieurs : le pied ne couvre jamais la signature, et tout se voit', async () => {
    const { jeton } = await a.personne('walid');
    const { ent, emettre } = await a.entreprise(jeton, { societe: { name: 'Studio Kairos' }, objets: [['clients', olive], ['documents', facture('f12', 12)], ['documents', facture('f40', 40)]] });
    await emettre('f12', '4242.160');
    await emettre('f40', '14138.200');
    for (const [forme, options] of [['ordinateur', { viewport: { width: 1440, height: 900 } }], ['telephone', TELEPHONE]] as const) {
      for (const [piece, lignes] of [['f12', 12], ['f40', 40]] as const) {
        const lien = String((await a.api('POST', `/entreprises/${ent}/espace/liens`, jeton, { client: 'c-olive', piece })).corps.adresse);
        const v = await a.visiteur(options);
        await v.goto(`${a.adresse()}${lien}`);
        const cadre = v.frameLocator('iframe.piece');
        await cadre.locator('.sign').first().waitFor({ timeout: 20_000 });
        await expect.poll(async () => (await feuille(cadre)).depasse, { timeout: 10_000 }).toBeLessThanOrEqual(0);
        const lu = await feuille(cadre);
        const ici = `${forme}, ${lignes} lignes`;
        expect([ici, lu.lignes, lu.signature]).toEqual([ici, lignes, 1]);
        expect(lu.couvert, ici).toBeLessThanOrEqual(0);
        if (lignes === 12) expect([ici, lu.pages]).toEqual([ici, 1]);
        else {
          expect(lu.pages, ici).toBeGreaterThan(1);
          expect(lu.numeros).toEqual(Array.from({ length: lu.pages }, (_, i) => `page ${i + 1} sur ${lu.pages}`));
        }
        await v.locator('iframe.piece').screenshot({ path: path.join(PHOTOS, `piece-du-client-${forme}-${lignes}.png`) });
        await v.context().close();
      }
    }
  }, 180_000);
});
