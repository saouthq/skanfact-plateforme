// Le bordereau de remise de chèques, à l'écran (1.390.410 ; docs/tresorerie.md). Le geste du vendredi d'une quincaillerie : les chèques de la
// semaine sortent du tiroir et vont à la banque, ensemble, avec une feuille qui les liste. Jusqu'ici, seul un effet à échéance se remettait.
//   - un chèque qui règle deux factures est UN chèque ; les chèques et les traites sortent sur deux feuilles ;
//   - la remise ne change ni la date ni le montant d'un paiement ; elle se corrige, se défait, et se retrouve depuis la facture ;
//   - un mois clôturé garde ses comptes ; qui lit les ventes sans les écrire voit le bordereau, et rien d'autre.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { boite, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Piece = [string, Record<string, unknown>];
type Paiement = Record<string, unknown>;
const fr = (iso: string) => iso.split('-').reverse().join('/');

describe('la remise de chèques à la banque, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  const clients: Record<string, Record<string, unknown>> = {
    c1: { id: 'c1', name: 'Quincaillerie Ben Salah', city: 'Sfax', email: '', paymentTermsDays: 30, withholdingRate: 0 },
    c2: { id: 'c2', name: 'Hôtel Le Corail', city: 'Mahdia', email: '', paymentTermsDays: 30, withholdingRate: 0 },
  };
  const compte = (id: string, name: string, kind: string, plus: Record<string, unknown> = {}): Piece => ['accounts', { id, name, kind, bank: kind === 'banque' ? name : '', rib: '', opening: 1000, openingDate: '2020-01-01', isDefault: false, statementBalance: '', ...plus }];
  // Une facture d'une ligne, au taux zéro et sans timbre : le montant dû est celui de la ligne, et le chèque se lit tel quel.
  const depuis = async (reglements: Array<[id: string, client: string, montant: number, date: string, plus: Paiement]>): Promise<Artisan> => {
    const a = await t.artisan([compte('biat', 'BIAT', 'banque', { isDefault: true, rib: '08006000671234567890' }), compte('att', 'Attijari', 'banque'), compte('tiroir', 'Caisse', 'caisse'),
      ...Object.values(clients).map((c): Piece => ['clients', c])]);
    for (const [id, client, montant, date, plus] of reglements) {
      const recu = plus.effet ? String((plus.effet as { recuLe: string }).recuLe) : date;
      await t.emettre(a, { id, type: 'facture', date: recu, dueDate: recu, clientId: client, subject: 'Robinetterie', regimeTva: 'reel', stampFee: 0, exchangeRate: '', notes: '',
        lines: [{ label: 'Robinetterie, lot', description: '', qty: 1, unit: '', unitPrice: montant, vatRate: 0 }] }, clients[client] ?? null, montant.toFixed(3));
      await t.regler(a, id, montant, { date, method: 'cheque', accountId: 'biat', note: '', ...plus });
    }
    return a;
  };
  const paiements = async (a: Artisan) => Object.fromEntries(((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Array<{ collection: string; cle: string; contenu: { payments?: Paiement[] } }>)
    .filter((o) => o.collection === 'documents' && o.contenu.payments?.length).map((o) => [o.cle, (o.contenu.payments ?? [])[0] ?? {}]));
  // La semaine du quincaillier : un chèque pour deux factures, un autre, une traite qui tombe dans trois jours, un vieux chèque oublié.
  const semaine = () => depuis([
    ['f1', 'c1', 412.5, jour(-2), { reference: '0042137' }], ['f2', 'c1', 187.25, jour(-2), { reference: '0042137' }], ['f3', 'c2', 1234.567, jour(-1), { reference: '7781002' }],
    ['f4', 'c2', 900.125, jour(3), { method: 'traite', reference: 'LCN 0091', effet: { recuLe: jour(-6) } }], ['f5', 'c1', 60, jour(-90), { reference: '0039001' }]]);
  beforeAll(async () => { t = await monterTelephone('remise'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const F = '#modal-root .modal:last-of-type ';
  const titre = (p: Page) => expect.poll(async () => net(await p.locator('#modal-root .modal h2').last().innerText().catch(() => '')), { timeout: 15_000 });
  const toast = (p: Page) => expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 });
  const lignes = (p: Page) => p.locator('.rm-effet:not([hidden])').evaluateAll((x) => x.map((e) => [(e.querySelector('.check span') as HTMLElement).innerText, (e.querySelector(':scope > b') as HTMLElement).innerText, (e.querySelector('.rm-b') as HTMLElement).innerText].map((s) => s.replace(/\s+/g, ' ').trim())));
  const coches = (p: Page) => p.locator('.rm-effet input[type=checkbox]').evaluateAll((x) => x.map((e) => (e as HTMLInputElement).checked));
  const total = async (p: Page) => net(await p.locator('#rm-tot').innerText());
  const ligne = (p: Page, quoi: string) => p.locator('.rm-effet').filter({ hasText: quoi });
  // La feuille, telle que l'aperçu la montre.
  const feuille = async (p: Page) => net(await p.frameLocator('#ad-apercu iframe').locator('body').innerText());
  const fermer = async (p: Page) => { await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Fermer' }).click(); await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0); };
  const menu = async (p: Page, rangee: string, geste: RegExp) => { await p.locator(rangee).first().locator('[data-rowmenu]').click(); await p.getByRole('menuitem', { name: geste }).click(); };
  const remises = async (p: Page) => (await p.locator('#tr-remises tbody tr').allInnerTexts()).map((x) => net(x).replace(/ Actions$/, ''));
  const tresorerie = (a: Artisan, ecran = ORDINATEUR) => t.ouvrir(a, '#/tresorerie', ecran);

  it('le vendredi à la banque : on coche, la feuille sort, la remise se corrige et se défait', async () => {
    const a = await semaine(), avant = await paiements(a);
    const { cx, p, erreurs } = await tresorerie(a);
    // Personne n'a encore noté de remise : seule la traite qui tombe se réclame ; les chèques, eux, se disent en main.
    expect(net(await p.locator('#tr-s-remettre-l').innerText())).toContain('1 traite à remettre à la banque : 900,125 DT');
    expect(net(await p.locator('#tr-en-main').innerText())).toBe('2 chèques et 1 traite en main : 2 734,442 DT');
    await photo(p, 'remise-1-tresorerie');
    await p.locator('#tr-remettre').click();
    await titre(p).toBe('Remettre à la banque');
    expect(await lignes(p)).toEqual([
      [expect.stringMatching(/^Chèque n° 0042137 · Quincaillerie Ben Salah .+, .+ · reçu le /), '599,750 DT', 'Ajouter la banque du chèque'],
      [expect.stringMatching(/^Chèque n° 7781002 · Hôtel Le Corail /), '1 234,567 DT', 'Ajouter la banque du chèque'],
      [expect.stringMatching(/^Traite n° LCN 0091 · Hôtel Le Corail .+ échéance /), '900,125 DT', 'Ajouter la banque de la traite']]);
    expect([await coches(p), await total(p)]).toEqual([[false, false, true, false], '1 traite · 900,125 DT']);
    // Rien de coché : le refus le dit, et rien ne s'écrit.
    await ligne(p, 'LCN 0091').locator('input[type=checkbox]').uncheck();
    await p.locator(`${F}#ok`).click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal').last().innerText())).toContain('Coche au moins un chèque ou une traite à remettre.');
    await p.locator('#rm-tout').check();
    // « Tout cocher » ne coche que ce qui se voit : le chèque de trois mois reste derrière son bouton.
    expect([await coches(p), await total(p)]).toEqual([[true, true, true, false], '2 chèques et 1 traite · 2 734,442 DT']);
    await ligne(p, '0042137').locator('.rm-b').click();
    await p.keyboard.type('Zitouna', { delay: 10 });
    await ligne(p, '0042137').locator('[data-rm-t]').fill('Mourad Ben Salah');
    expect(net(await ligne(p, '0042137').locator('.rm-b').innerText())).toBe('Banque : Zitouna · tireur : Mourad Ben Salah');
    await photo(p, 'remise-2-fenetre');
    await p.locator(`${F}#ok`).click();

    // Le bordereau : deux feuilles, le nombre, les totaux et leur somme en lettres.
    await titre(p).toBe(`Remise à la banque du ${fr(jour())}`);
    await toast(p).toContain('2 chèques et 1 traite remis à la banque');
    const f = await feuille(p);
    expect(f).toContain('Bordereau de remise de chèques');
    expect(f).toContain('08006000671234567890');
    expect(f).toContain(`2 chèques remis à l'encaissement le ${fr(jour())}`);
    expect(f).toMatch(/0042137 Zitouna Mourad Ben Salah \S+, \S+ 599,750/);
    expect(f).toContain('Total (2 chèques) 1 834,317');
    expect(f).toContain('Bordereau de remise de traites');
    expect(f).toContain('Total (1 traite) 900,125');
    expect(net(await p.locator('.pa-doc-g').innerText())).toContain('2 feuilles');
    await photo(p, 'remise-3-bordereau');
    await fermer(p);

    // Ni la date, ni le montant, ni le compte d'un paiement n'ont bougé : la remise s'est rangée à côté.
    const apres = await paiements(a), sans = (x: Record<string, Paiement>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, { date: v.date, amount: v.amount, accountId: v.accountId, reference: v.reference }]));
    expect(sans(apres)).toEqual(sans(avant));
    const ids = ['f1', 'f2', 'f3', 'f4'].map((k) => (apres[k]?.remiseBanque ?? {}) as { id?: string; le?: string });
    expect([new Set(ids.map((x) => x.id)).size, ids.map((x) => x.le), apres.f5?.remiseBanque, apres.f4?.effet]).toEqual([1, [jour(), jour(), jour(), jour()], undefined, { recuLe: jour(-6), remisLe: jour() }]);
    const rang = '#tr-remises tbody tr';
    expect(await remises(p)).toEqual([`${fr(jour())} BIAT 2 chèques et 1 traite 2 734,442 DT`]);
    expect(await p.locator('#tr-s-remettre-l').count()).toBe(0);
    await p.locator('.tr-remises').scrollIntoViewIfNeeded();
    await photo(p, 'remise-4-liste');

    // La traite n'était pas dans l'enveloppe : on la sort de la remise, les deux chèques y restent.
    await menu(p, rang, /Modifier la remise/);
    await titre(p).toBe(`Modifier la remise du ${fr(jour())}`);
    expect(await total(p)).toBe('2 chèques et 1 traite · 2 734,442 DT');
    await ligne(p, 'LCN 0091').locator('input[type=checkbox]').uncheck();
    await p.locator(`${F}#ok`).click();
    await titre(p).toBe(`Remise à la banque du ${fr(jour())}`);
    expect(await feuille(p)).not.toContain('traites');
    await fermer(p);
    expect(await remises(p)).toEqual([`${fr(jour())} BIAT 2 chèques 1 834,317 DT`]);
    await expect.poll(async () => (await paiements(a)).f4, { timeout: 10_000 }).toMatchObject({ effet: { recuLe: jour(-6) } });
    expect((await paiements(a)).f4).not.toHaveProperty('remiseBanque');

    // Défaire la remise, puis « Annuler » : tout revient, la banque et le tireur compris.
    await menu(p, rang, /Défaire la remise/);
    await toast(p).toContain('2 chèques sont de nouveau en main');
    await expect.poll(async () => Object.values(await paiements(a)).filter((x) => x.remiseBanque).length, { timeout: 10_000 }).toBe(0);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => { const x = await paiements(a); return [x.f1?.remiseBanque, x.f2?.cheque, x.f3?.remiseBanque]; }, { timeout: 10_000 }).toEqual([ids[0], { banque: 'Zitouna', tireur: 'Mourad Ben Salah' }, ids[0]]);
    expect(await remises(p)).toEqual([`${fr(jour())} BIAT 2 chèques 1 834,317 DT`]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('depuis la facture : le chèque se remet, sa ligne le dit, et payé autrement il quitte sa remise', async () => {
    const a = await depuis([['f1', 'c1', 412.5, jour(-2), { reference: '0042137' }], ['f2', 'c1', 187.25, jour(-1), { reference: '0042138', remiseBanque: { id: 'r0', le: jour(-1) }, cheque: { banque: 'STB' } }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f1', ORDINATEUR);
    const ligneP = '#pay-body tbody tr';
    await menu(p, ligneP, /Remis à la banque/);
    await titre(p).toBe('Remettre à la banque');
    expect(await total(p)).toBe('1 chèque · 412,500 DT');
    // La banque de son dernier chèque est proposée ; elle a changé depuis.
    expect((await lignes(p))[0]?.[2]).toBe('Banque : STB');
    await p.locator(`${F}[name=accountId]`).selectOption('att');
    await p.locator(`${F}#ok`).click();
    await titre(p).toBe(`Remise à la banque du ${fr(jour())}`);
    // Attijari n'a pas de RIB sur sa fiche : la fenêtre le dit, la feuille n'invente rien.
    expect(net(await p.locator('.pa-doc-g').innerText())).toContain('sur Attijari : son RIB n\'est pas sur sa fiche');
    await fermer(p);
    await expect.poll(async () => net(await p.locator(ligneP).first().innerText()), { timeout: 10_000 }).toContain(`${fr(jour(-2))} à la banque le ${fr(jour())}`);
    expect((await paiements(a)).f1).toMatchObject({ accountId: 'att', date: jour(-2), cheque: { banque: 'STB' } });
    await photo(p, 'remise-5-facture');
    await menu(p, ligneP, /Voir le bordereau de remise/);
    await titre(p).toBe(`Remise à la banque du ${fr(jour())}`);
    await fermer(p);
    // Ce n'était pas un chèque mais un virement : il n'est plus sur aucun bordereau.
    await menu(p, ligneP, /Modifier/);
    await p.locator(`${F}[data-mode=virement]`).click();
    await p.locator('#modal-root .modal').last().locator('.btn-primary').click();
    await expect.poll(async () => (await paiements(a)).f1, { timeout: 10_000 }).toMatchObject({ method: 'virement' });
    const f1 = (await paiements(a)).f1 ?? {};
    expect([f1.remiseBanque, f1.cheque]).toEqual([undefined, undefined]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un mois clôturé garde ses comptes, et l\'entreprise qui note ses remises est rappelée', async () => {
    // Le 2 du mois dernier au plus tard : un jour sûrement dans un mois clôturé.
    const mois = `${jour(-35).slice(0, 7)}-15`;
    const a = await depuis([['f1', 'c1', 412.5, mois, { reference: '0042137' }], ['f2', 'c2', 99.9, jour(-1), { reference: '7781002' }], ['f3', 'c2', 10, jour(-3), { reference: '7781001', reconciled: true, remiseBanque: { id: 'r0', le: jour(-3) } }]]);
    const fin = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).toISOString().slice(0, 10);
    expect((await t.api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: fin }] })).motif).toBeUndefined();
    const { cx, p, erreurs } = await tresorerie(a);
    expect(net(await p.locator('#tr-s-remettre-l').innerText())).toContain('2 chèques à remettre à la banque : 512,400 DT reçus, pas encore notés à la banque Les remettre…');
    await p.locator('#tr-s-remettre').click();
    await titre(p).toBe('Remettre à la banque');
    expect(await total(p)).toBe('2 chèques · 512,400 DT');
    await p.locator(`${F}[name=accountId]`).selectOption('att');
    await p.locator(`${F}#ok`).click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal').last().innerText())).toMatch(/Chèque n° 0042137 est déjà compté sur « BIAT » en .+, un mois clôturé : garde ce compte, ou décoche-le\./);
    await photo(p, 'remise-6-mois-cloture');
    expect(Object.values(await paiements(a)).filter((x) => x.remiseBanque).length).toBe(1);
    // Sur son compte, il se remet : la remise ne touche ni son jour ni son compte.
    await p.locator(`${F}[name=accountId]`).selectOption('biat');
    await p.locator(`${F}#ok`).click();
    await titre(p).toBe(`Remise à la banque du ${fr(jour())}`);
    await fermer(p);
    expect(await remises(p)).toEqual([`${fr(jour())} BIAT 2 chèques 512,400 DT`, `${fr(jour(-3))} BIAT 1 chèque 10,000 DT`]);
    // Celle d'avant est déjà sur le relevé de la BIAT : son chèque ne change plus de compte.
    await menu(p, '#tr-remises tbody tr:nth-child(2)', /Modifier la remise/);
    await titre(p).toBe(`Modifier la remise du ${fr(jour(-3))}`);
    await p.locator(`${F}[name=accountId]`).selectOption('att');
    await p.locator(`${F}#ok`).click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal').last().innerText())).toContain('Chèque n° 7781001 est déjà pointé sur le relevé de « BIAT » : garde ce compte, ou décoche-le.');
    expect((await paiements(a)).f3).toMatchObject({ accountId: 'biat', reconciled: true });
    expect(erreurs).toEqual([]);

    // Le comptable de l'entreprise lit les ventes sans les écrire : le bordereau, oui ; la remise, non.
    const email = `remise-compta-${Date.now()}@exemple.tn`, motDePasse = 'Un-bon-mot-de-passe';
    await t.api('POST', '/inscription', undefined, { email, nom: 'Hela Comptable', motDePasse });
    const jeton = String((await t.api('POST', '/connexion', undefined, { email, motDePasse, appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
    await t.api('POST', '/invitations/accepter', jeton, { jeton: String((await t.api('POST', `/entreprises/${a.ent}/invitations`, a.jeton, { email, roles: ['comptabilite_interne'] })).jeton) });
    const lit = await tresorerie({ jeton, ent: a.ent });
    await lit.p.locator('#tr-remises').waitFor();
    expect(await lit.p.locator('#tr-remettre').count()).toBe(0);
    // Un seul geste lui reste : la ligne le porte en toutes lettres, sans menu.
    expect((await lit.p.locator('#tr-remises tbody tr').allInnerTexts()).map(net)).toEqual([expect.stringMatching(/2 chèques 512,400 DT Voir le bordereau$/), expect.stringMatching(/1 chèque 10,000 DT Voir le bordereau$/)]);
    await photo(lit.p, 'remise-10-lecture');
    await lit.p.locator('#tr-remises tbody tr').first().click();
    await titre(lit.p).toBe(`Remise à la banque du ${fr(jour())}`);
    expect(await lit.p.locator('#rm-modifier').count()).toBe(0);
    await lit.cx.close();
    await cx.close();
  }, 120_000);

  it('au téléphone : tout se touche, et les chèques déjà déposés ne reviennent plus', async () => {
    const a = await semaine();
    const { cx, p, erreurs } = await tresorerie(a, IPHONE);
    await p.locator('#tr-remettre').tap();
    await titre(p).toBe('Remettre à la banque');
    await p.locator('#rm-anciens').tap();
    expect((await lignes(p)).map((x) => x[0]?.slice(0, 20))).toEqual(['Chèque n° 0042137 · ', 'Chèque n° 7781002 · ', 'Traite n° LCN 0091 ·', 'Chèque n° 0039001 · ']);
    const vus = [p.locator('.rm-effet .check').first(), p.locator('.rm-b').first(), p.locator('#rm-deja'), p.locator(`${F}#ok`)];
    for (const v of vus) expect((await boite(v)).grand).toBeGreaterThanOrEqual(43.5);
    // Rien ne dépasse de l'écran.
    expect(await p.locator('#modal-root .modal').last().evaluate((e) => [...e.querySelectorAll<HTMLElement>('*')].filter((x) => x.offsetParent && x.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((x) => x.className || x.tagName))).toEqual([]);
    await photo(p, 'remise-7-telephone');
    // Une traite garde son jour : « déjà déposés » la refuse, et le dit.
    await p.locator('#rm-deja').tap();
    await expect.poll(async () => net(await p.locator('#modal-root .modal').last().innerText())).toContain('Traite n° LCN 0091 a une échéance : note le jour où tu l\'as déposée, ou décoche-la.');
    await ligne(p, 'LCN 0091').locator('.check').tap();
    await ligne(p, '0039001').locator('.check').tap();
    await p.locator('#rm-deja').tap();
    await toast(p).toContain('Chèque n° 0039001 ne te sera plus proposé');
    await expect.poll(async () => (await paiements(a)).f5?.remiseBanque, { timeout: 10_000 }).toEqual({ deja: true });
    await p.locator('#tr-remettre').tap();
    await titre(p).toBe('Remettre à la banque');
    expect(await p.locator('.rm-effet').count()).toBe(3);
    await p.locator(`${F}#ok`).tap();
    await titre(p).toBe(`Remise à la banque du ${fr(jour())}`);
    await photo(p, 'remise-8-telephone-bordereau');
    await fermer(p);
    await p.locator('.tr-remises').scrollIntoViewIfNeeded();
    await photo(p, 'remise-9-telephone-liste');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
