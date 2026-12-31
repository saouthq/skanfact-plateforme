// Des papiers irréprochables chez le client (1.390.395 ; docs/facture-details.md) : Youssef fait signer un contrat en anglais à
// Berlin, joint une proforma à un message, et range cinq PDF dans un dossier. Les clauses suivent la langue et ce que vend le
// contrat, celle qu'il a réécrite reste et se dit restée en français ; le PDF d'une proforma prête ne porte plus « BROUILLON » ;
// facturée, elle est finie ; et un PDF garde son numéro et son « .pdf » dans un Chrome qui n'est pas en UTF-8.

import type { Page } from 'playwright-core';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { pdfTelecharge } from '../pdf-telecharge.ts';

describe('1.390.395 : les papiers d\'un client à l\'étranger', () => {
  const a = atelier('papiers-1390-395');
  const nordwind: Obj = { id: 'c-nw', name: 'Nordwind Studio GmbH', city: 'Berlin', country: 'Allemagne', email: 'jonas@exemple.de', lang: 'en', currency: 'DT', matricule: 'DE123456789' };
  const nesrine: Obj = { id: 'c-pn', name: 'Pâtisserie Nesrine', matricule: '1472583B/A/M/000', email: 'nesrine@exemple.tn' };
  const piece = (id: string, type: string, plus: Obj = {}): Obj => ({ id, type, number: '', status: 'brouillon', date: jourDe(-3), dueDate: jourDe(27), clientId: 'c-nw', subject: 'Brand site', reference: '',
    lines: [{ label: 'Landing page', description: '', qty: 1, unit: 'forfait', unitPrice: 1200, vatRate: 19 }], discountRate: 0, applyStamp: type === 'facture', withholdingRate: 0, currency: 'DT', exchangeRate: '',
    regimeTva: 'reel', calcul: 2, lang: 'en', payments: [], createdAt: Date.now(), ...plus });
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const clause = (p: Page, k: string) => p.locator(`#f-clauses textarea[name=${k}]`);

  it('un contrat en anglais a ses clauses en anglais ; la clause réécrite reste, et l\'écran dit qu\'elle est en français', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, objet } = await a.entreprise(jeton, { objets: [['clients', nordwind], ['documents', piece('d1', 'devis', { number: 'DEV-2026-001', status: 'accepté' })]] });
    const { p, photo, aller, erreurs } = await a.ouvrir(jeton, ent, '#/doc/d1');
    // Tiré du devis : ses clauses sont en anglais, et celle du paiement parle du forfait vendu.
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem', { name: /contrat/i }).first().click();
    await clause(p, 'objet').waitFor({ timeout: 15_000 });
    expect(await clause(p, 'objet').inputValue()).toMatch(/^The provider undertakes/);
    expect(await clause(p, 'paiement').inputValue()).toContain('invoiced at the price stated above');
    // Il réécrit la durée en français : l'écran le dit, sous le titre de la case et avant d'envoyer.
    await clause(p, 'duree').fill('Le contrat court jusqu\'à la livraison du site.');
    const note = p.locator('#f-clauses [data-clause-fr=duree]');
    await expect.poll(async () => note.innerText()).toBe('Restée en français : le contrat est en anglais.');
    expect(await p.locator('#f-clauses .rib-note:not(:empty)').count()).toBe(1);
    await expect.poll(async () => net(await p.locator('#ed-avant').innerText())).toContain('Contrat en anglais : une clause reste en français (Durée)');
    await clause(p, 'duree').scrollIntoViewIfNeeded();
    await photo('contrat-clauses');
    // La langue change : les textes proposés suivent, la sienne non, et la remarque s'en va.
    const langue = async (l: string) => { await p.locator('[data-etq=lang]').click(); await p.locator(`.pop-o[data-v=${l}]`).click(); };
    await langue('fr');
    await expect.poll(() => clause(p, 'objet').inputValue()).toMatch(/^Le prestataire s'engage/);
    expect(await clause(p, 'duree').inputValue()).toBe('Le contrat court jusqu\'à la livraison du site.');
    expect(await p.locator('#f-clauses .rib-note:not(:empty)').count()).toBe(0);
    await langue('en');
    await expect.poll(() => clause(p, 'litiges').inputValue()).toContain('competent courts of Tunis');
    await p.locator('#save').click();
    await expect.poll(async () => ((await a.api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Obj[]).filter((x) => x.contenu?.type === 'contrat').length, { timeout: 15_000 }).toBe(1);
    const cle = String(((await a.api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Obj[]).find((x) => x.contenu?.type === 'contrat')?.cle);
    const clauses = async () => ((await objet('documents', cle)) as Obj).contenu.clauses as Obj;
    expect((await clauses()).litiges).toContain('competent courts of Tunis');
    // Envoyé : le texte qu'il imprimait est gardé, plus rien ne le fait suivre.
    await aller(`#/doc/${cle}`);
    await p.locator('#ed-geste #email').click();
    await fenetre(p).locator('#ok').click();
    await p.locator('#mf-envoye').click();
    await expect.poll(async () => ((await objet('documents', cle)) as Obj).contenu.status, { timeout: 15_000 }).toBe('envoyé');
    expect((await clauses()).objet).toMatch(/^The provider undertakes/);
    expect((await clauses()).duree).toBe('Le contrat court jusqu\'à la livraison du site.');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un contrat gardé avant, envoyé depuis la liste, part avec les clauses qu\'il imprime', async () => {
    const { jeton } = await a.personne('youssef');
    const vieux = { objet: 'Le prestataire s\'engage à réaliser pour le client les prestations décrites ci-dessus, dans les conditions définies au présent contrat.' };
    const { ent, objet } = await a.entreprise(jeton, { objets: [['clients', nordwind], ['documents', piece('k1', 'contrat', { number: 'CTR-2026-001', clauses: vieux })]] });
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/autres/contrat');
    await p.locator('[data-rowmenu]').first().click();
    await p.getByRole('menuitem', { name: /Envoyer par e-mail/ }).first().click();
    await fenetre(p).locator('#ok').click();
    await p.locator('#mf-envoye').click();
    await expect.poll(async () => ((await objet('documents', 'k1')) as Obj).contenu.status, { timeout: 15_000 }).toBe('envoyé');
    expect(((await objet('documents', 'k1')) as Obj).contenu.clauses.objet).toMatch(/^The provider undertakes/);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('le PDF d\'une proforma demande si elle part ; facturée, elle n\'est plus à finir', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, objet, emettre } = await a.entreprise(jeton, { objets: [['clients', nesrine],
      ['documents', piece('p1', 'proforma', { number: 'PRO-2026-001', clientId: 'c-pn', lang: 'fr' })],
      // D'aujourd'hui : « Montant » compte l'année en cours, et trois jours plus tôt, le 1er janvier, c'est l'an dernier.
      ['documents', piece('p2', 'proforma', { number: 'PRO-2026-002', clientId: 'c-pn', lang: 'fr', date: jourDe(0) })],
      ['documents', piece('f2', 'facture', { clientId: 'c-pn', lang: 'fr', date: jourDe(0), fromDocId: 'p2', fromDocType: 'proforma', fromDocNumber: 'PRO-2026-002' })]] });
    const { p, photo, aller, erreurs } = await a.ouvrir(jeton, ent, '#/doc/p1');
    // Le tampon est écrit de travers : `pdftotext` le rend lettre par lettre. On le lit sur la page que le serveur imprime.
    const imprimer = async (page: Page, geste: () => Promise<unknown>) => {
      const [demande, { nom }] = await Promise.all([page.waitForRequest((r) => r.url().endsWith('/v1/pdf')), pdfTelecharge(page, geste)]);
      return { nom, tampon: /class="stamp[^"]*">([^<]*)</.exec(String((JSON.parse(demande.postData() ?? '{}') as Obj).html))?.[1] ?? '' };
    };
    const pdf = (reponse: string) => imprimer(p, async () => {
      await p.locator('#pdf').click();
      const q = fenetre(p);
      await expect.poll(async () => net(await q.innerText())).toContain('Cette proforma est prête à partir ?');
      await q.getByRole('button', { name: reponse, exact: true }).click();
    });
    await p.locator('#pdf').click();
    await photo('proforma-question');
    await fenetre(p).locator('[data-close]').click();
    expect((await pdf('Pas encore')).tampon).toBe('Brouillon');
    const prete = await pdf('Oui, prête à partir');
    expect(prete.tampon).toBe('');
    expect(prete.nom).toBe('PRO-2026-001_Patisserie_Nesrine.pdf');
    // Prête n'est pas envoyée : son envoi reste l'étape suivante.
    expect(((await objet('documents', 'p1')) as Obj).contenu.status).toBe('brouillon');
    expect(net(await p.locator('#ed-geste .btn-primary').innerText())).toBe('Envoyer la proforma');

    // La facture de la seconde est émise : elle quitte les brouillons, partout du même mot.
    const tuile = async (nom: string) => net(await p.locator('#a-resume .mg-chiffre').filter({ hasText: nom }).first().innerText());
    await aller('#/autres/proforma');
    await expect.poll(() => tuile('Brouillons')).toContain('Brouillons 2 à finir et envoyer');
    // 1 200 × 1,19 + 1,000 = 1 429,000.
    const numero = await emettre('f2', '1429.000');
    const { p: q, photo: photoQ, aller: allerQ, erreurs: erreursQ } = await a.ouvrir(jeton, ent, '#/autres/proforma');
    const tuileQ = async (nom: string) => net(await q.locator('#a-resume .mg-chiffre').filter({ hasText: nom }).first().innerText());
    await expect.poll(() => tuileQ('Brouillons'), { timeout: 15_000 }).toContain('Brouillons 1 à finir et envoyer');
    expect(await tuileQ('Montant')).toContain('1 200,000');
    await q.locator('#st').selectOption({ label: 'Facturée' });
    await expect.poll(async () => net(await q.locator('#list-wrap').innerText())).toContain('PRO-2026-002');
    expect(net(await q.locator('#list-wrap').innerText())).not.toContain('PRO-2026-001');
    await photoQ('proformas');
    await allerQ('#/doc/p2');
    await expect.poll(async () => net(await q.locator('#ed-geste').innerText()), { timeout: 15_000 }).toContain(`Facturée : ${numero}.`);
    expect(net(await q.locator('.ed-pill').first().innerText())).toBe('Facturée');
    expect(await q.locator('#ed-geste .btn-primary').count()).toBe(0);
    expect(await q.locator('#ed-voulu').count()).toBe(0);
    await photoQ('proforma-facturee');
    // Son PDF ne demande plus rien, et ne porte aucun tampon.
    expect((await imprimer(q, () => q.locator('#pdf').click())).tampon).toBe('');
    expect([...erreurs, ...erreursQ]).toEqual([]);
  }, 240_000);

  it('dans un Chrome qui n\'est pas en UTF-8, le PDF garde son numéro et son extension', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, emettre } = await a.entreprise(jeton, { objets: [['clients', nesrine], ['documents', piece('f1', 'facture', { clientId: 'c-pn', lang: 'fr' })]] });
    const numero = await emettre('f1', '1429.000');
    const env = Object.fromEntries(Object.entries({ ...process.env, LANG: 'C', LC_ALL: 'C' }).filter((x): x is [string, string] => typeof x[1] === 'string'));
    const chrome = await chromium.launch({ env });
    try {
      // Le défaut est bien là, dans ce Chrome : un nom accentué y devient « download ».
      const nu = await (await chrome.newContext()).newPage();
      const [perdu] = await Promise.all([nu.waitForEvent('download'), nu.evaluate(() => { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob(['x'])); x.download = 'Pâtisserie.pdf'; document.body.append(x); x.click(); })]);
      expect(perdu.suggestedFilename()).toBe('download');
      const { p, toast } = await a.ouvrir(jeton, ent, '#/doc/f1', { chrome });
      const { nom } = await pdfTelecharge(p, () => p.locator('#pdf').click());
      expect(nom).toBe(`${numero}_Patisserie_Nesrine.pdf`);
      await expect.poll(toast).toBe(`PDF enregistré : ${numero}_Patisserie_Nesrine.pdf`);
    } finally { await chrome.close(); }
  }, 180_000);

  it('l\'espace d\'un client anglais, sa facture et son avoir : pas un mot français', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, emettre } = await a.entreprise(jeton, { objets: [['clients', nordwind], ['documents', piece('f1', 'facture')]] });
    const numero = await emettre('f1', '1429.000');
    const poser = await a.api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'documents', cle: 'av1', rang: 5, revision: null,
      contenu: piece('av1', 'avoir', { creditOf: 'f1', creditOfNumber: numero, subject: `Avoir sur facture ${numero} — Brand site`, creditReason: 'Prestation non faite', lines: [{ label: 'Landing page', description: '', qty: 1, unit: 'forfait', unitPrice: 200, vatRate: 19 }] }) }] });
    expect(poser.statut).toBe(200);
    const FRANCAIS = /\b(facture|avoir|prestation|devis|forfait|montant|pièces?|vous|votre|vos|échéance|reste|payer|voir|ouverte?|enregistrer|remise|objet|total ttc)\b|sur facture/i;
    const lien = await a.api('POST', `/entreprises/${ent}/espace/liens`, jeton, { client: 'c-nw' });
    // L'avoir encore en brouillon ne se montre pas : on l'émet d'abord.
    const objets = (await a.api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Obj[];
    const av = objets.find((x) => x.cle === 'av1') as Obj, cl = objets.find((x) => x.cle === 'c-nw') as Obj;
    const emis = await a.api('POST', `/entreprises/${ent}/dossier-v10/emettre-avoir`, jeton, { document: av.contenu, client: cl.contenu, revision: av.revision, rang: av.rang, netAPayer: '238.000' });
    expect(emis.corps).toMatchObject({ contenu: { type: 'avoir' } });
    const p = await a.visiteur();
    await p.goto(`${a.adresse()}${String(lien.corps.adresse)}`);
    await p.locator('#espace header.societe').waitFor({ timeout: 20_000 });
    for (const n of [numero, String((emis.corps.contenu as Obj).number)]) {
      const ligne = p.locator('table.pieces tr').filter({ hasText: n }).first();
      if (await ligne.locator('button:not([aria-current="true"])').count()) await ligne.locator('button:not([aria-current="true"])').first().click();
      const cadre = p.frameLocator('#espace iframe').first();
      await expect.poll(async () => net(await cadre.locator('body').innerText().catch(() => '')), { timeout: 15_000 }).toContain(n);
      const dit = net(`${await p.locator('#espace').innerText()} ${await cadre.locator('body').innerText()}`).replace(/Droit de timbre payé sur déclaration/gi, '');
      expect(FRANCAIS.exec(dit)?.[0]).toBeUndefined();
      await p.screenshot({ path: `dist/photos/papiers-1390-395-espace-${n}.png` });
    }
  }, 180_000);
});
