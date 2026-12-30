// Les gains rapides de la revue de l'entreprise (23/12/2026), vus à l'écran sur l'entreprise d'exemple (cinq ans de pièces) :
//   - un achat ne coche pas ce qu'il n'a pas vérifié (numéro vide, catégorie oubliée) (UE14) ;
//   - supprimer un brouillon dit à qui et combien, et « Annuler » le remet à sa place, au serveur aussi (UE26) ;
//   - les trois choix d'envoi restent d'une fenêtre à l'autre (UE25) ;
//   - les Réglages dans la police du reste (Skander, 23/12/2026) ;
//   - le calendrier fiscal nomme chaque déclaration par son mois, dit ce qu'il y a à payer, et sa note une fois (UE16, UE17) ;
//   - la recherche ouvre d'abord la page d'un mot de gérant : impôts, impayés, banque, loyer, « combien je dois » (UE19).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
type Objet = { collection: string; cle: string; rang: number; contenu: Record<string, unknown> };
const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Ben Arous', phone: '98 123 456', email: 'rafika@exemple.tn' };
const brouillon = (id: string, prix: number) => ({ id, type: 'facture', number: '', status: 'brouillon', date: jour(), dueDate: jour(30), clientId: rafika.id, subject: '', createdAt: Date.now(), applyStamp: false, discountRate: 0, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [],
  lines: [{ label: 'Chauffe-eau', description: '', qty: 1, unit: 'u', unitPrice: prix, vatRate: 19 }] });

describe('les gains rapides de la revue de l\'entreprise, à l\'écran', () => {
  let t: Outil;
  let a: Artisan;
  beforeAll(async () => {
    t = await monterTelephone('gains-entreprise');
    a = await t.artisan([['clients', rafika]]);
    // Deux mois passés dont la déclaration est échue : le 10, il y a trois et deux mois.
    const passe = (mois: number) => { const [y = 0, m = 0] = jour().split('-').map(Number); return new Date(Date.UTC(y, m - 1 - mois, 10)).toISOString().slice(0, 10); };
    for (const [id, mois] of [['v1', 3], ['v2', 2]] as const) await t.emettre(a, { id, type: 'facture', date: passe(mois), clientId: rafika.id, lines: brouillon('x', 575).lines, applyStamp: false }, rafika, '684.250');
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  it('le calendrier fiscal nomme chaque déclaration par son mois, et sa note se lit une fois', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/compta', ORDINATEUR);
    await p.locator('#c-tabs [data-tab="calendrier"]').click();
    // (1.390.462) La page des échéances : l'année ne se dit que quand ce n'est pas celle en cours.
    const tva = p.locator('#ec-page .ec-l[data-ec^="tva-"]');
    await tva.first().waitFor({ timeout: 15_000 });
    const noms = (await tva.locator('.tx b').allInnerTexts()).map(net);
    expect(noms.length).toBeGreaterThan(2);
    for (const n of noms) expect(n).toMatch(/^Déclaration (de |d')[a-zûé]+( \d{4})?$/);
    expect(new Set(noms).size).toBe(noms.length);
    // Un mois en retard dit ce qu'il y a à payer, jamais « Retenues de l'année ».
    const retards = (await p.locator('#ec-retard .ec-l[data-ec^="tva-"]').allInnerTexts()).map(net);
    expect(retards.length).toBe(2);
    for (const r of retards) { expect(r).toMatch(/en retard d.* [\d ]+,\d{3} Préparer$/); expect(r).not.toMatch(/retenues de l'année/i); }
    // Ce que la page explique se lit une fois, dans le « i » ; plus une note sur chaque ligne.
    expect(net(await p.locator('#c-body').innerText())).not.toMatch(/Déclaration et paiement de la TVA du mois précédent/);
    await photo(p, 'gains-calendrier');
    // Notée déposée, on lit de quel mois, et « Déjà fait » le garde.
    await p.locator('#ec-deposees').click();
    await p.locator('#modal-root [data-ec-coche="1"]').uncheck();
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain(`${noms[0] ?? '?'} : notée déposée`);
    await expect.poll(async () => net(await p.locator('#ec-faites').innerText())).toMatch(new RegExp(`Déjà fait .*${noms[0] ?? '?'} notée déposée le `));
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  const premier = async (p: Page, mot: string) => {
    if (!await p.locator('#pal-q').count()) await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill(mot);
    await p.waitForTimeout(250);
    return p.locator('#pal-res .res').first().evaluate((e) => (e.querySelector('.main')?.firstChild?.textContent ?? '').trim());
  };
  it('un mot de gérant tapé dans la recherche ouvre sa page en premier', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard', ORDINATEUR);
    const vus: Record<string, string> = {}, attendus: Record<string, string> = {
      'impôts': 'Comptabilité → Échéances', 'impayés': 'Relances', banque: 'Trésorerie', solde: 'Trésorerie', compte: 'Trésorerie', argent: 'Trésorerie',
      loyer: 'Achats et dépenses', 'combien je dois': 'Achats et dépenses', 'ce que je dois': 'Achats et dépenses',
      // (1.390.498) « Reprendre ce que je dois à mes fournisseurs » porte ces mots dans son nom : il ne passe devant que pour qui le cherche.
      'ce que je dois à mes fournisseurs': 'Achats et dépenses', dettes: 'Achats et dépenses', 'dettes ancien logiciel': 'Reprendre ce que je dois à mes fournisseurs',
      // Ce qui tombait juste le reste.
      annuler: 'Nouvel avoir', 'on me doit': 'À encaisser : ce qu\'on te doit', retard: 'Factures en retard',
    };
    for (const mot of Object.keys(attendus)) vus[mot] = await premier(p, mot);
    expect(vus).toEqual(attendus);
    await premier(p, 'impôts');
    await photo(p, 'gains-recherche');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un achat ne coche pas ce qu\'il n\'a pas vérifié : un numéro vide, une catégorie oubliée', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/new', ORDINATEUR);
    await p.locator('#ac-main').click({ timeout: 20_000 });
    if (!await p.locator('#b-lines input[data-k=label]').count()) await p.locator('#add-line').click();
    const points = () => p.locator('#ac-avant li').evaluateAll((l) => l.map((x) => [x.className, (x as HTMLElement).innerText.replace(/\s+/g, ' ').trim()]));
    const bas = async () => Math.round((await p.locator('#save').boundingBox())?.y ?? -1), avant = await bas();
    await p.locator('#b-lines input[data-k=label]').first().fill('Loyer du local');
    // (1.390.441) Une ligne nommée sans prix entrait à 0 sans un mot : elle se dit, et son bouton mène à la case.
    await expect.poll(points).toEqual(expect.arrayContaining([['alerte', 'Prix à remplir : « Loyer du local » Remplir']]));
    await p.locator('#ac-avant li').filter({ hasText: 'Prix à remplir' }).getByRole('button', { name: 'Remplir', exact: true }).click();
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.k)).toBe('unitPrice');
    await p.locator('#b-lines input[data-k=unitPrice]').first().fill('120');
    await expect.poll(async () => net(await p.locator('#b-totals').innerText())).toContain('22,800');
    expect((await points()).filter((x) => String(x[1]).startsWith('Prix'))).toEqual([]);
    expect(await bas()).toBe(avant);
    expect(await points()).toEqual(expect.arrayContaining([['alerte', 'Numéro à remplir Remplir'], ['alerte', 'Catégorie à choisir Choisir']]));
    await photo(p, 'gains-achat');
    // Chaque point mène à sa case, et se coche une fois rempli.
    await p.locator('#ac-avant').getByRole('button', { name: 'Remplir', exact: true }).click();
    await expect.poll(() => p.evaluate(() => document.activeElement?.getAttribute('name'))).toBe('number');
    await p.keyboard.type('LOY-77');
    await p.keyboard.press('Tab');
    await expect.poll(points).toEqual(expect.arrayContaining([['ok', 'Ce numéro n\'est pas déjà saisi']]));
    await p.locator('#ac-avant').getByRole('button', { name: 'Choisir', exact: true }).click();
    await p.locator('#view [data-combo=category] .combo-pop .combo-it').first().click();
    await expect.poll(points).toEqual(expect.arrayContaining([['ok', 'La catégorie de charge est choisie']]));
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('supprimer un brouillon dit à qui et combien, et « Annuler » le remet à sa place', async () => {
    const b = await t.artisan([['clients', rafika], ['documents', brouillon('b1', 100)], ['documents', brouillon('b2', 575)], ['documents', brouillon('b3', 200)]]);
    const { cx, p, erreurs } = await t.ouvrir(b, '#/factures', ORDINATEUR);
    const ligne = p.locator('#list-wrap tr[data-id="b2"]');
    await ligne.waitFor({ timeout: 20_000 });
    const auServeur = async () => ((await t.api('GET', `/entreprises/${b.ent}/dossier-v10`, b.jeton)).objets as Objet[]).filter((o) => o.collection === 'documents').sort((x, y) => x.rang - y.rang).map((o) => o.cle);
    const ordre = await auServeur();
    // Ce que la page envoie des pièces : celle qu'on touche, et elle seule (UE10).
    const partis: string[] = [];
    p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/dossier-v10')) for (const c of (r.postDataJSON() as { changements: { collection: string; cle: string; contenu: unknown }[] }).changements) if (c.collection === 'documents') partis.push(`${c.cle} ${c.contenu === null ? 'retirée' : 'remise'}`); });
    await ligne.locator('[data-rowmenu]').click();
    await p.getByRole('menuitem', { name: /^Supprimer le brouillon/ }).click();
    const q = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await q.innerText())).toMatch(/^Supprimer ce brouillon de facture \? Rafika Khelil · 684,250 DT\. Annuler Supprimer$/);
    await photo(p, 'gains-supprimer');
    await q.getByRole('button', { name: 'Supprimer', exact: true }).click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toBe('Brouillon de Rafika Khelil supprimé Annuler');
    expect(await ligne.count()).toBe(0);
    await expect.poll(auServeur, { timeout: 5_000 }).toEqual(ordre.filter((x) => x !== 'b2'));
    await p.locator('#toast-undo').click();
    await ligne.waitFor({ timeout: 10_000 });
    await expect.poll(auServeur, { timeout: 15_000 }).toEqual(ordre);
    expect(partis).toEqual(['b2 retirée', 'b2 remise']);
    // Remise pour de bon : plus aucune marque de suppression, et elle est là à la prochaine ouverture.
    expect(await p.evaluate(() => ((window as unknown as { __data: { deleted?: { id: string }[] } }).__data.deleted ?? []).some((x) => x.id === 'b2'))).toBe(false);
    await p.reload();
    await ligne.waitFor({ timeout: 20_000 });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('les trois choix d\'envoi restent d\'une fenêtre à l\'autre, sous le même titre', async () => {
    const b = await t.artisan([['clients', rafika]]);
    const numero = await t.emettre(b, { id: 'f1', type: 'facture', date: jour(), clientId: rafika.id, lines: brouillon('x', 575).lines, applyStamp: false }, rafika, '684.250');
    const { cx, p, erreurs } = await t.ouvrir(b, '#/factures', ORDINATEUR);
    await p.locator('#list-wrap tr[data-id="f1"] [data-rowmenu]').click({ timeout: 20_000 });
    await p.getByRole('menuitem', { name: /^Par e-mail/ }).click();
    const exemple = p.getByRole('button', { name: 'Continuer quand même', exact: true });
    await exemple.click({ timeout: 4_000 }).catch(() => undefined);
    const fen = p.locator('#modal-root .modal').last();
    const etat = async () => [net(await fen.locator('h2').innerText()), (await fen.locator('[data-canal]').allInnerTexts()).map(net).join(' | '), net(await fen.locator('[data-canal].on').innerText())];
    const choix = 'E-mail | WhatsApp | Le lien seul', titre = `Envoyer la facture ${numero}`;
    await expect.poll(etat, { timeout: 15_000 }).toEqual([titre, choix, 'E-mail']);
    await fen.locator('[data-canal=wa]').click();
    await expect.poll(etat, { timeout: 15_000 }).toEqual([titre, choix, 'WhatsApp']);
    expect(await p.locator('#modal-root [name=tel]').inputValue()).toBe('98 123 456');
    await photo(p, 'gains-whatsapp');
    await fen.locator('[data-canal=email]').click();
    await expect.poll(etat, { timeout: 15_000 }).toEqual([titre, choix, 'E-mail']);
    expect(await p.locator('#modal-root .modal').count()).toBe(1);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('les Réglages se lisent dans la police du reste de SkanFact ; leurs titres et leurs codes ne bougent pas', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/clients', ORDINATEUR);
    const police = (s: string) => p.locator(s).first().evaluate((e) => getComputedStyle(e).fontFamily.split(',')[0]?.replace(/"/g, ''));
    const ailleurs = await police('#view');
    expect(ailleurs).toMatch(/^Inter/);
    await t.aller(p, '#/parametres', /Réglages/);
    await p.locator('.rg').waitFor();
    expect([await police('.rg p'), await police('.rg button'), await police('.rg h1')]).toEqual([ailleurs, ailleurs, 'Bricolage Grotesque Variable']);
    // Inter est plus large : la phrase de la recherche tient encore dans sa case, et le numéro de la prochaine facture sur une ligne.
    expect(await p.locator('#set-q').evaluate((e) => { const i = e as HTMLInputElement, c = document.createElement('canvas').getContext('2d'); if (!c) return -1; c.font = `${getComputedStyle(i, '::placeholder').fontSize} ${getComputedStyle(i).fontFamily}`; return Math.round(i.clientWidth - c.measureText(i.placeholder).width) >= 0; })).toBe(true);
    await photo(p, 'gains-reglages');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);
});
