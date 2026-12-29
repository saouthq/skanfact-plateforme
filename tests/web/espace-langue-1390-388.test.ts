// L'espace du client parle à un CLIENT, pas à un utilisateur de SkanFact (1.390.388, E11 ; docs/espace-client.md) : il le
// vouvoie, il lui parle anglais quand tout ce qu'il lui montre est en anglais, il ne lui dit pas « aucune pièce émise »
// au-dessus d'un devis, et ses boutons tiennent sur une ligne au téléphone.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.388 : l\'espace du client, dans sa langue et au « vous »', () => {
  const a = atelier('espace-langue-1390-388');
  const TU = /(^|[\s('’])(tu|toi|ton|ta|tes|te|t'|clique|vérifie|réessaie|demande|règle)(?=[\s,.;:!?')]|$)/i;
  const FRANCAIS = /\b(devis|pièces?|vous|votre|vos|valable|échéance|montant|voir|ouvert|lien|personnel|entreprise|enregistrer|payer|facture|envoyé)\b/i;
  const nordwind = { id: 'c-nw', name: 'Nordwind Studio GmbH', city: 'Berlin', email: 'jonas@exemple.de' };
  const ligne = (label: string, prix: number, tva = 0): Obj => ({ label, description: '', qty: 1, unit: '', unitPrice: prix, vatRate: tva });
  const devis = (id: string, numero: string, plus: Obj = {}): Obj => ({ id, type: 'devis', number: numero, status: 'envoyé', date: jourDe(-2), dueDate: jourDe(28), clientId: 'c-nw', subject: 'Brand site', lines: [ligne('Landing page', 2420)],
    discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'EUR', exchangeRate: 3.4, regimeTva: 'reel', calcul: 2, ...plus });
  const facture: Obj = { ...devis('f-1', '', { type: 'facture', status: 'brouillon', subject: 'Site vitrine', lines: [ligne('Site vitrine', 1000, 19)], currency: 'DT', exchangeRate: '', applyStamp: true }) };

  // Ce que la PAGE dit, sans la pièce dessinée dans son cadre (celle-là parle avec les mots de l'entreprise).
  const page = async (p: Page) => net(`${await p.locator('#espace').innerText()} ${await p.evaluate(() => [...document.querySelectorAll('#espace [title]')].map((x) => x.getAttribute('title')).join(' '))}`);
  const lienDe = async (jeton: string, ent: string, corps: Obj) => {
    const r = await a.api('POST', `/entreprises/${ent}/espace/liens`, jeton, { client: 'c-nw', ...corps });
    expect(r.statut).toBe(201);
    return `${a.adresse()}${String(r.corps.adresse)}`;
  };
  const visiter = async (adresse: string, options: Obj = {}) => {
    const p = await a.visiteur(options), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(adresse);
    await p.locator('#espace header.societe, #espace .refus').first().waitFor({ timeout: 20_000 });
    return { p, erreurs };
  };

  it('le lien d\'un devis se lit au « vous », en anglais quand le devis est en anglais, et le compte mêlé en français', async () => {
    const { jeton } = await a.personne('youssef');
    const { ent, emettre } = await a.entreprise(jeton, { objets: [['clients', nordwind], ['documents', devis('d-fr', 'DEV-2026-001')], ['documents', devis('d-en', 'DEV-2026-002', { lang: 'en' })], ['documents', facture]] });

    // Un devis en français, dans un navigateur anglais : la page suit le devis, pas le navigateur.
    const fr = await visiter(await lienDe(jeton, ent, { piece: 'd-fr' }), { locale: 'en-GB' });
    const dit = await page(fr.p);
    expect(dit).toContain('Espace de Nordwind Studio GmbH');
    expect(dit).toContain('Devis DEV-2026-001');
    expect(dit).toContain('En attente de votre réponse · valable jusqu\'au');
    expect(dit).toContain('Cette page montre le devis que Studio Kairos SUARL vous a envoyé.');
    expect(dit).not.toMatch(TU);
    // (M13) Une facture n'a rien à faire sur le lien d'un devis : ni liste vide, ni « Aucune pièce émise ».
    expect(dit).not.toContain('Aucune pièce émise');
    expect(await fr.p.locator('.carte.liste').count()).toBe(0);
    expect(await fr.p.evaluate(() => document.documentElement.lang)).toBe('fr');
    await fr.p.screenshot({ path: 'dist/photos/espace-langue-fr.png' });

    // Le même en anglais, dans un navigateur français.
    const en = await visiter(await lienDe(jeton, ent, { piece: 'd-en' }));
    const said = await page(en.p);
    expect(said).toContain('Documents for Nordwind Studio GmbH');
    expect(said).toContain('Quote DEV-2026-002');
    expect(said).toContain('2,420.00 EUR');
    // (1.390.481) Une date en anglais s'écrit en lettres : « 04/08/2027 » se lit 8 avril à Londres et 4 août à New York.
    expect(said).toMatch(/Awaiting your reply · valid until \d{1,2} [A-Z][a-z]+ \d{4}/);
    expect(said).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(FRANCAIS.exec(said)?.[0]).toBeUndefined();
    expect(await en.p.title()).toBe('Studio Kairos SUARL — your documents');
    expect(await en.p.evaluate(() => document.documentElement.lang)).toBe('en');
    await en.p.screenshot({ path: 'dist/photos/espace-langue-en.png' });

    // Son compte : une facture en français, un devis en anglais. Une page mêlée parle français.
    await emettre('f-1', '1191.000');
    const compte = await lienDe(jeton, ent, {});
    const tout = await visiter(compte);
    const relu = await page(tout.p);
    expect(relu).toMatch(/Vous devez 1 191,000 DT 1 facture à payer · échéance le/);
    expect(relu).toContain('Vos pièces');
    expect(relu).toContain('Vos devis');
    expect(relu).toContain('Reste à payer 1 191,000 DT');
    expect(relu).toContain('Pour la régler, Studio Kairos SUARL vous indique comment sur la facture');
    // Personne ne sait encore si cette facture sera signée : pas de bouton éteint qui le promet.
    expect(relu).not.toContain('El Fatoora');
    expect(relu).not.toMatch(TU);
    await tout.p.screenshot({ path: 'dist/photos/espace-langue-compte.png' });

    // (Y24) Au téléphone, le bouton « Voir » d'un devis tient sur une ligne, sous le doigt, et rien ne déborde.
    const tel = await visiter(compte, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const voir = tel.p.locator('table.devis button[data-devis]').first();
    const b = await voir.boundingBox();
    expect(b?.width).toBeGreaterThan(50);
    expect(b?.height).toBeGreaterThanOrEqual(40);
    expect(b?.height).toBeLessThan(50);
    expect(await tel.p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Le bouton « Ouverte » de la facture qu'il lit, pareil (remarque de Skander, 23/12 : 41 px de large sur 140 de haut).
    const ouverte = tel.p.locator('table.pieces:not(.devis) button[aria-current="true"]');
    expect(net(await ouverte.innerText())).toBe('Ouverte');
    const o = await ouverte.boundingBox();
    expect(o?.width).toBeGreaterThan(60);
    expect(o?.height).toBeLessThan(50);
    await tel.p.locator('table.devis').scrollIntoViewIfNeeded();
    await tel.p.screenshot({ path: 'dist/photos/espace-langue-telephone.png', fullPage: true });
    for (const x of [fr, en, tout, tel]) expect(x.erreurs).toEqual([]);
  }, 180_000);

  // (1.390.392, remarque de Skander, 23/12) Un devis déjà accepté disait encore « Pour l'accepter, le devis dit comment ».
  it('accepté, refusé ou expiré, un devis ne dit plus comment l\'accepter : il dit où il en est, et à qui écrire', async () => {
    const { jeton } = await a.personne('ines');
    const { ent } = await a.entreprise(jeton, { objets: [['clients', nordwind],
      ['documents', devis('d-att', 'DEV-2026-011')], ['documents', devis('d-acc', 'DEV-2026-012', { status: 'accepté' })],
      ['documents', devis('d-ref', 'DEV-2026-013', { status: 'refusé' })], ['documents', devis('d-exp', 'DEV-2026-014', { date: jourDe(-60), dueDate: jourDe(-30) })],
      ['documents', devis('d-acc-en', 'DEV-2026-015', { status: 'accepté', lang: 'en' })]] });
    const lu = async (piece: string) => {
      const { p, erreurs } = await visiter(await lienDe(jeton, ent, { piece }));
      expect(erreurs).toEqual([]);
      if (piece === 'd-acc') await p.screenshot({ path: 'dist/photos/espace-devis-accepte.png' });
      return net(await p.locator('.reste-carte .aide').innerText());
    };
    expect(await lu('d-att')).toContain('Pour l\'accepter, le devis dit comment');
    expect(await lu('d-acc')).toBe('Accepté. Studio Kairos SUARL a bien noté votre accord.');
    expect(await lu('d-ref')).toBe('Refusé. Pour revenir sur votre réponse, écrivez à Studio Kairos SUARL.');
    expect(await lu('d-exp')).toMatch(/^Expiré le \d{2}\/\d{2}\/\d{4}\. Pour en recevoir un à jour, écrivez à Studio Kairos SUARL\.$/);
    expect(await lu('d-acc-en')).toBe('Accepted. Studio Kairos SUARL has recorded your agreement.');
  }, 180_000);

  it('un lien mort, un lien coupé et un serveur en peine parlent au client, dans sa langue', async () => {
    const adresse = `${a.adresse()}/espace/#${'x'.repeat(32)}`;
    const fr = await visiter(adresse);
    expect(await page(fr.p)).toBe('Ce lien ne s\'ouvre pas. Ce lien n\'est plus valable : demandez un nouveau lien à l\'entreprise qui vous l\'a envoyé.');
    const en = await visiter(adresse, { locale: 'de-DE' });
    expect(await page(en.p)).toBe('This link does not open. This link is no longer valid: ask the company that sent it to you for a new one.');
    expect(await page((await visiter(`${a.adresse()}/espace/`)).p)).toBe('Ce lien est incomplet. Ouvrez-le tel qu\'il vous a été envoyé, en entier.');
    // Trop d'essais, ou un serveur en peine : la phrase commune de l'application tutoie son utilisateur, pas celle de la page.
    for (const [statut, attendu] of [[429, 'Trop d\'essais à la suite : réessayez dans quelques minutes.'], [500, 'Réessayez dans un instant.']] as const) {
      const p = await a.visiteur();
      await p.route((u) => u.pathname === '/v1/espace', (r) => r.fulfill({ status: statut, contentType: 'application/json', body: JSON.stringify({ motif: 'Réessaie plus tard, toi.' }) }));
      await p.goto(adresse);
      await expect.poll(async () => net(await p.locator('.refus').innerText().catch(() => ''))).toContain(attendu);
      expect(await page(p)).not.toMatch(TU);
    }
  }, 120_000);

  it('les mots français et anglais ont les mêmes clés, et aucun mot français ne tutoie', async () => {
    const p = await a.visiteur();
    await p.goto(`${a.adresse()}/espace/`);
    await p.locator('.refus').waitFor();
    const lus = await p.evaluate(() => {
      const m = (window as unknown as { SkanEspaceMots: Record<'fr' | 'en', Record<string, unknown>> }).SkanEspaceMots;
      const dire = (v: unknown): string => (typeof v === 'function' ? [1, 2].map((n) => String((v as (...x: unknown[]) => unknown)(n, 'X'))).join(' ') : String(v));
      const forme = (o: Record<string, unknown>) => Object.entries(o).map(([k, v]) => `${k}:${typeof v}`).sort();
      return { fr: forme(m.fr), en: forme(m.en), phrases: Object.entries(m.fr).map(([k, v]) => `${k} = ${dire(v)}`), anglaises: Object.entries(m.en).map(([k, v]) => `${k} = ${dire(v)}`) };
    });
    expect(lus.en).toEqual(lus.fr);
    expect(lus.fr.length).toBeGreaterThan(80);
    expect(lus.phrases.filter((x) => TU.test(x.split(' = ')[1] ?? ''))).toEqual([]);
    expect(lus.anglaises.filter((x) => FRANCAIS.test(x.split(' = ')[1] ?? ''))).toEqual([]);
  }, 60_000);
});
