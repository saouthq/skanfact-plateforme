// 1.390.393 (essai de l'agence, Y40) : régler un achat qu'on est en train de modifier. La page se relisait après le règlement, et
// tout ce qui était tapé revenait en arrière, sans un mot. Les modifications s'enregistrent d'abord ; refusées, rien ne s'ouvre.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const nombre = (x: unknown) => Number(x && typeof x === 'object' ? (x as { '~n': string })['~n'] : x);

describe('1.390.393 : régler un achat en cours de modification', () => {
  const a = atelier('achat-regle-modifie-1390-393');
  const loyer: Obj = { id: 'a1', kind: 'facture', supplierId: 's1', number: 'LOY-05', date: jourDe(-3), dueDate: jourDe(20), subject: 'Loyer de mai', category: 'Loyer', currency: 'DT', fees: 0, withholdingRate: 0, payments: [], createdAt: 1,
    lines: [{ label: 'Loyer', description: '', qty: 1, unit: '', unitPrice: 1000, vatRate: 19 }] };
  const entrer = async () => {
    const youssef = await a.personne('youssef');
    const e = await a.entreprise(youssef.jeton, { objets: [['accounts', { id: 'b1', name: 'BIAT', kind: 'banque', opening: 9000, openingDate: jourDe(-60), isDefault: true }], ['suppliers', { id: 's1', name: 'SCI Les Jasmins' }], ['purchases', loyer]] });
    const page = await a.ouvrir(youssef.jeton, e.ent, '#/achat/a1');
    return { ...e, ...page };
  };
  const modifier = async (p: Page) => {
    await p.getByRole('button', { name: /^Modifier/ }).first().click();
    await p.locator('#view [name=subject]').first().waitFor({ timeout: 15_000 });
  };

  it('le règlement se calcule sur la pièce modifiée, et rien de ce qui était tapé ne se perd', async () => {
    const { p, erreurs, objet, toast } = await entrer();
    await modifier(p);
    await p.locator('#view [name=subject]').first().fill('Loyer de mai, bureau du lac');
    const prix = p.locator('#b-lines input[data-k=unitPrice]').first();
    await prix.fill('1100'); await prix.press('Tab');
    await p.locator('#pay').click();
    await expect.poll(toast).toContain('Tes modifications sont enregistrées.');
    const fiche = p.locator('#modal-root .modal').last();
    await fiche.waitFor({ timeout: 10_000 });
    // 1 100 à 19 % : 1 309,000, le reste de la pièce telle qu'elle vient d'être modifiée.
    expect(net(await fiche.innerText())).toContain('1 309,000');
    expect(net(await p.locator('#view').innerText())).not.toContain('1 190,000');
    await p.screenshot({ path: 'dist/photos/achat-regle-modifie.png' });
    await fiche.locator('.modal-actions .btn-primary').click();
    await expect.poll(async () => ((await objet('purchases', 'a1'))?.contenu.payments as Obj[]).map((x) => nombre(x.amount)), { timeout: 15_000 }).toEqual([1309]);
    const rangee = (await objet('purchases', 'a1'))?.contenu as Obj;
    expect([rangee.subject, nombre(rangee.lines[0].unitPrice)]).toEqual(['Loyer de mai, bureau du lac', 1100]);
    expect(erreurs).toEqual([]);
  }, 120_000);

  // (Y39) L'attestation officielle s'établit ailleurs (TEJ, À VÉRIFIER) : notre papier est le détail du calcul. Il partait chez le
  // fournisseur avec « À VÉRIFIER avec ton comptable » en bas, sans logo, sans cachet, sans place pour signer.
  it('le détail de la retenue remis au fournisseur : le logo, le cachet, la signature, et aucune phrase écrite pour l\'entreprise', async () => {
    const youssef = await a.personne('youssef');
    const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const { ent } = await a.entreprise(youssef.jeton, { societe: { logo: PIXEL, stampImage: PIXEL }, objets: [['accounts', { id: 'b1', name: 'BIAT', kind: 'banque', opening: 9000, openingDate: jourDe(-60), isDefault: true }],
      ['suppliers', { id: 's1', name: 'SCI Les Jasmins', matricule: '7654321B/A/M/000' }],
      ['purchases', { ...loyer, withholdingRate: 10, payments: [{ id: 'p1', date: jourDe(-1), amount: 1071, method: 'virement', accountId: 'b1' }] }]] });
    const { p, erreurs } = await a.ouvrir(youssef.jeton, ent, '#/achat/a1');
    // Le papier est ce que la page envoie au serveur pour en faire un PDF.
    const envoi = p.waitForRequest((q) => q.method() === 'POST' && new URL(q.url()).pathname.endsWith('/pdf'), { timeout: 30_000 });
    await p.locator('#rs-imprimer').first().click();
    const fenetre = p.locator('#modal-root .modal').last();
    expect(net(await fenetre.innerText())).toContain('s\'établit sur TEJ, la plateforme du ministère des Finances');
    await fenetre.locator('#ok').click();
    const { html, nom } = (await envoi).postDataJSON() as { html: string; nom: string };
    expect(nom).toBe('Detail-retenue_LOY-05.pdf');
    const papier = await (await a.visiteur()).context().newPage();
    await papier.setContent(html);
    const dit = net(await papier.locator('body').innerText());
    expect(dit).toMatch(/^Détail de la retenue à la source Établi le \d{2}\/\d{2}\/\d{4}/);
    expect(dit).toContain('Retenue opérée 119,000 DT');
    expect(dit).toContain('Cachet et signature Studio Kairos SUARL');
    expect(dit).toContain('Il ne remplace pas l\'attestation officielle de retenue à la source.');
    expect(dit).not.toMatch(/VÉRIFIER|ton comptable/);
    expect(await papier.locator('img').count()).toBe(2);
    await papier.screenshot({ path: 'dist/photos/retenue-detail.png' });
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('une modification refusée le dit, n\'ouvre pas le règlement, et reste à l\'écran', async () => {
    const { p, erreurs, objet } = await entrer();
    await modifier(p);
    await p.locator('#view [name=subject]').first().fill('Loyer corrigé');
    for (const k of ['label', 'unitPrice']) { const c = p.locator(`#b-lines input[data-k=${k}]`).first(); await c.fill(''); await c.press('Tab'); }
    await p.locator('#pay').click();
    await expect.poll(async () => net(await p.locator('body').innerText())).toContain('Saisis au moins une ligne avec un montant.');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect(await p.locator('#view [name=subject]').first().inputValue()).toBe('Loyer corrigé');
    expect(((await objet('purchases', 'a1'))?.contenu as Obj).subject).toBe('Loyer de mai');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
