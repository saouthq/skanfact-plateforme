// Le téléphone tel que Skander l'a validé le 23/12/2026 (« Oui pour ce dessin » : la planche « Le téléphone, second dessin » ;
// docs/telephone.md) : Factures, une pièce par ligne ; l'Accueil, ses chiffres l'un sous l'autre ; Nouvelle facture, le titre
// et le pied sur une ligne. À 320, 360, 375, 390 et 430 points de large, avec un nom de client très long, un
// montant à sept chiffres, une devise, un brouillon, une facture annulée, une en retard, une payée en partie ; vide ; en sombre.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { boite, immobile, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, taper, touchable, type Artisan } from './outils-telephone.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const LONG = 'Société Tunisienne de Distribution et de Maintenance Industrielle du Grand Tunis';
const client = (id: string, name: string) => ({ id, name, address: 'Tunis', phone: '98 456 123', createdAt: 1 });
const CL = { long: client('c1', LONG), clinique: client('c2', 'Clinique Les Jasmins'), nova: client('c3', 'Nova Digital Ltd'), cafe: client('c4', 'Café Les Palmiers') };
const li = (label: string, unitPrice: number) => [{ label, description: '', qty: 1, unit: 'u', unitPrice, vatRate: 19 }];
const brouillon = (id: string, prix: number, date = jour()) => ({ id, type: 'facture', number: '', status: 'brouillon', date, dueDate: jour(30), createdAt: 9, clientId: 'c4', subject: 'Dépannage d\'un poste', applyStamp: false, discountRate: 0, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], lines: li('Dépannage', prix) });
const LARGEURS = [320, 360, 375, 390, 430];

describe('le téléphone, tel que dessiné et validé', () => {
  let t: Outil;
  let a: Artisan;
  let vide: Artisan;
  let b: Artisan;
  const vraie = async (nom: string): Promise<Artisan> => {
    const e = await t.artisan();
    const x = { jeton: e.jeton, ent: String((await t.api('POST', '/entreprises', e.jeton, { raisonSociale: nom })).id) };
    await t.api('GET', `/entreprises/${x.ent}/dossier-v10`, x.jeton);
    return x;
  };
  beforeAll(async () => {
    t = await monterTelephone('tel-dessin');
    a = await vraie('Atelier Ferchichi'); vide = await vraie('Menuiserie Jlassi'); b = await vraie('Froid du Sahel');
    await t.ecrire(a, [...Object.values(CL).map((c) => ['clients', c] as [string, Record<string, unknown>]), ['documents', brouillon('b1', 90)]]);
    await t.ecrire(b, [['clients', CL.long], ['documents', { ...brouillon('gros', 1_037_542.5), clientId: 'c1' }], ['documents', { ...brouillon('b1', 90), clientId: 'c1' }]]);
    const emettre = (id: string, c: Record<string, unknown>, n: number, ech: number, objet: string, prix: number, m: string, plus: Record<string, unknown> = {}) =>
      t.emettre(a, { id, type: 'facture', date: jour(n), dueDate: jour(ech), clientId: c.id, subject: objet, lines: li(objet, prix), applyStamp: false, ...plus }, c, m);
    await emettre('i1', CL.long, -58, -28, 'Installation complète de la chaîne de froid', 1_037_542.5, '1234675.575');
    await emettre('i2', CL.clinique, -52, -8, 'Maintenance', 340, '404.600');
    await emettre('i3', CL.nova, -30, 5, 'Site vitrine', 800, '800.00', { currency: 'EUR', exchangeRate: 3.4, lines: [{ label: 'Site vitrine', description: '', qty: 1, unit: 'u', unitPrice: 800, vatRate: 0 }] });
    await emettre('i4', CL.clinique, -11, 19, 'Formation de rentrée', 540, '642.600');
    await emettre('i5', CL.cafe, -5, 25, 'Réparation du comptoir', 180, '214.200');
    await emettre('i6', CL.clinique, -1, 0, 'Sauvegarde externalisée', 645, '767.550');
    await t.regler(a, 'i5', 214.2); await t.regler(a, 'i4', 200);
    await emettre('i7', CL.cafe, -1, 29, 'Double saisie', 100, '119.000');
    await t.emettre(a, { id: 'v1', type: 'avoir', creditOf: 'i7', date: jour(), clientId: 'c4', subject: 'Annule la facture', lines: li('Double saisie', 100), applyStamp: false }, CL.cafe, '119.000');
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  // Cent points au moins : avec la police de cet ordinateur, la date en prend 95 ; une autre en prend un peu plus ou un peu moins.
  // Marges retirées à la main : `clientWidth` les compte dans Chromium 141, et ne les compte plus dans le 158.
  const dateEntiere = (p: Page) => p.locator('#view .editor .datefield .d-txt').first().evaluate((e) => {
    const s = getComputedStyle(e), place = (e as HTMLElement).offsetWidth - [s.paddingLeft, s.paddingRight, s.borderLeftWidth, s.borderRightWidth].reduce((n, v) => n + Number(v.replace('px', '')), 0);
    return (e as HTMLInputElement).value.length === 10 && place >= 100 && e.scrollWidth <= e.clientWidth;
  });
  // Rien ne dépasse, aucun chiffre ne se coupe, et ce qui se touche fait 44 points.
  const tient = async (p: Page, cibles: string[]) => {
    const v = await p.evaluate(() => {
      const l = document.documentElement.clientWidth;
      return { page: document.documentElement.scrollWidth - l,
        montants: [...document.querySelectorAll('b.tl-d, .tu-m, .tl-m')].filter((e) => (e as HTMLElement).offsetParent && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > l)).map((e) => (e.textContent ?? '').trim()) };
    });
    expect(v).toEqual({ page: 0, montants: [] });
    for (const c of cibles) { const b = await boite(p.locator(c).first()); expect([c, b.large >= 44, b.grand >= 44]).toEqual([c, true, true]); }
  };

  // (1.390.480) Le numéro d'une facture repart à 001 chaque année : en janvier, les plus récentes ne portent pas la suite des autres.
  const LE: [string, number][] = [['i1', -58], ['i2', -52], ['i3', -30], ['i4', -11], ['i5', -5], ['i6', -1], ['i7', -1]];
  const num = (id: string) => { const k = LE.findIndex(([x]) => x === id), an = jour(LE[k]?.[1]).slice(0, 4); return String(LE.slice(0, k + 1).filter(([, d]) => jour(d).startsWith(an)).length).padStart(3, '0'); };

  for (const sombre of [false, true]) {
    it(`Factures : une pièce par ligne, qui, quoi, combien, où ça en est${sombre ? ' (sombre)' : ''}`, async () => {
      for (const largeur of sombre ? [390] : LARGEURS) {
        const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', { ...IPHONE, largeur, hauteur: 844 }, { sombre });
        await p.locator('#list-wrap tr[data-id="i1"]').waitFor({ timeout: 20_000 });
        await photo(p, `dessin-factures-${largeur}${sombre ? '-sombre' : ''}`);
        await tient(p, ['#lf-plus', '#lf-loupe', '#view .page-head .guide-moi', '.t-puce', '#lf-tuiles .tuile.large', 'tr[data-id="i1"] [data-rowmenu]']);
        // « À encaisser · 6 factures » : une seule ligne, même au plus petit téléphone (il se coupait en deux colonnes).
        expect(await p.locator('#lf-tuiles .tuile.large .tu-t').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top / 8))).size; })).toBe(1);
        const lire = async (id: string) => net(await p.locator(`#list-wrap tr[data-id="${id}"]`).innerText());
        expect([await lire('b1'), await lire('i6'), await lire('i5'), await lire('i4'), await lire('i2'), await lire('i7'), await lire('v1')]).toEqual([
          'CP Café Les Palmiers 107,100 Dépannage d\'un poste à émettre',
          `CJ Clinique Les Jasmins 767,550 ${num('i6')} · Sauvegarde externalisée à payer aujourd'hui`,
          `CP Café Les Palmiers 214,200 ${num('i5')} · Réparation du comptoir payée`,
          `CJ Clinique Les Jasmins 442,600 ${num('i4')} · Formation de rentrée reste, dans 19 jours`,
          `CJ Clinique Les Jasmins 404,600 ${num('i2')} · Maintenance 8 jours de retard`,
          `CP Café Les Palmiers 119,000 ${num('i7')} · Double saisie annulée`,
          expect.stringMatching(new RegExp(`^CP Café Les Palmiers − 119,000 Avoir \\d+ · sur FAC-\\d{4}-${num('i7')} avoir émis$`)),
        ]);
        expect(await lire('i3')).toBe(`ND Nova Digital Ltd 800,00 € ${num('i3')} · Site vitrine dans 5 jours`);
        // Le nom trop long se coupe d'une ellipse, son montant à sept chiffres reste entier ; une ligne fait 61 points.
        expect(await lire('i1')).toMatch(new RegExp(`^TD Société .* 1 234 675,575 ${num('i1')} · Installation .* 28 jours de retard$`));
        // Un nom qui a la place se lit en entier, quoi que dise la rangée du dessous.
        if (largeur >= 390) expect(await p.locator('tr[data-id="i6"] .tl-x b').first().evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
        const hauts = await p.locator('#list-wrap tr[data-id]').evaluateAll((l) => [...new Set(l.map((e) => Math.round(e.getBoundingClientRect().height)))]);
        expect(Math.max(...hauts)).toBeLessThanOrEqual(63);
        // Six pièces entières au moins sur l'écran, comme sur le dessin.
        const onglets = (await boite(p.locator('.sb-onglets'))).haut;
        if (largeur === 390) expect(await p.locator('#list-wrap tr[data-id]').evaluateAll((l, bas) => l.filter((e) => e.getBoundingClientRect().bottom <= bas).length, onglets)).toBeGreaterThanOrEqual(6);
        // Le menu d'une pièce, celui de la page, toujours là.
        await p.locator('tr[data-id="i6"] [data-rowmenu]').tap();
        await p.getByRole('menuitem', { name: /^Enregistrer un paiement/ }).first().waitFor();
        await p.keyboard.press('Escape');
        expect(erreurs).toEqual([]);
        await cx.close();
      }
    }, 180_000);
  }

  it('Factures : la recherche derrière la loupe, le tri dans « Filtres », rien ne disparaît', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', { ...IPHONE, hauteur: 844 });
    await p.locator('#list-wrap tr[data-id="i1"]').waitFor({ timeout: 20_000 });
    expect(await p.locator('#q').isVisible()).toBe(false);
    await p.locator('#lf-loupe').tap();
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('q');
    await taper(p.locator('#q'), 'jasmins');
    await expect.poll(() => p.locator('#list-wrap tr[data-id]').count()).toBe(3);
    // Dans une recherche, le numéro se lit en entier.
    expect(net(await p.locator('tr[data-id="i2"]').innerText())).toMatch(new RegExp(`FAC-\\d{4}-${num('i2')} · Maintenance`));
    await photo(p, 'dessin-factures-recherche');
    expect(await touchable(p.locator('#lf-loupe'))).toBe(true);
    await p.locator('#lf-loupe').tap();
    await expect.poll(() => p.locator('#list-wrap tr[data-id]').count()).toBe(9);
    expect(await p.locator('#q').isVisible()).toBe(false);
    // Le tri : le plus gros montant, puis « Mois » remet les mois.
    await p.locator('#lf-tfil').tap();
    await p.locator('#lf-feuille [data-tri="rest"]').tap();
    await photo(p, 'dessin-factures-filtres');
    await p.locator('#lf-voir').tap();
    expect(await p.locator('#list-wrap tr[data-id]').evaluateAll((l) => l.slice(0, 3).map((e) => (e as HTMLElement).dataset.id))).toEqual(['i1', 'i3', 'i6']);
    expect([await p.locator('#list-wrap tr.mois').count(), net(await p.locator('#lf-tfil').innerText())]).toEqual([0, 'Filtres 1']);
    await p.locator('#lf-tfil').tap();
    await p.locator('#lf-feuille [data-tri=""]').tap();
    await p.locator('#lf-voir').tap();
    expect(await p.locator('#list-wrap tr.mois').count()).toBeGreaterThan(1);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  for (const sombre of [false, true]) {
    it(`l'Accueil : les mêmes chiffres, l'un sous l'autre, dans une carte${sombre ? ' (sombre)' : ''}`, async () => {
      for (const largeur of sombre ? [390] : LARGEURS) {
        const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard', { ...IPHONE, largeur, hauteur: 844 }, { sombre });
        const cartes = p.locator('#view .stats.a-ch > .stat');
        await cartes.first().waitFor({ timeout: 20_000 });
        await photo(p, `dessin-accueil-${largeur}${sombre ? '-sombre' : ''}`);
        await tient(p, ['#guide-moi', '#view .stats.a-ch > .stat', '#todo-list li:not(.af-gt)']);
        const vues = (await cartes.evaluateAll((l) => l.filter((e) => (e as HTMLElement).offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { nom: (e as HTMLElement).dataset.stat, haut: r.top, bas: r.bottom, large: r.width }; }))).sort((x, y) => x.haut - y.haut);
        expect(vues.map((v) => v.nom)).toEqual(['encaisser', 'dois', 'ca-mois']);
        // L'un sous l'autre, à pleine largeur, sans trou, et tout au-dessus des onglets.
        expect(vues.every((v, i) => !i || Math.abs(v.haut - (vues[i - 1]?.bas ?? 0)) < 1)).toBe(true);
        expect(Math.min(...vues.map((v) => v.large))).toBeGreaterThan(largeur - 40);
        expect(vues[2]?.bas).toBeLessThan((await boite(p.locator('.sb-onglets'))).haut);
        // Les mêmes chiffres qu'à l'ordinateur, la devise après le montant.
        expect(net(await cartes.first().innerText())).toBe('On te doit 1 239 010,325 DT 5 factures 1 235 080,175 en retard');
        expect(erreurs).toEqual([]);
        await cx.close();
      }
    }, 180_000);
  }

  it('l\'Accueil à l\'ordinateur : les quatre cartes d\'avant, mot pour mot', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard', ORDINATEUR);
    const cartes = p.locator('#view .stats.a-ch > .stat');
    await cartes.first().waitFor({ timeout: 20_000 });
    expect(net(await cartes.first().innerText())).toBe('On te doit 1 239 010,325 DT · 5 factures dont 1 235 080,175 en retard');
    const b = await cartes.evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect([b.length, new Set(b).size]).toEqual([4, 1]);
    await photo(p, 'dessin-accueil-ordinateur');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  // Le pied d'une facture à émettre : le montant, « Garder », « Émettre » ; leurs boîtes, de gauche à droite.
  // Mesurées d'un coup, une fois le pied posé : mesurées l'une après l'autre pendant qu'il bouge, elles se contredisaient.
  const pied = async (p: Page) => {
    await immobile(p.locator('#ed-geste'));
    return p.evaluate(() => {
      const de = (q: string) => { const r = (document.querySelector(q) as HTMLElement).getBoundingClientRect(); return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right, large: r.width, grand: r.height }; };
      return { net: de('#ed-net-tel'), garder: de('#ed-geste #save'), emettre: de('#ed-geste #issue'), cadre: de('#ed-geste') };
    });
  };
  for (const sombre of [false, true]) {
    it(`Nouvelle facture : le titre sur une ligne, et au bas, toujours là, le montant, « Garder » et « Émettre »${sombre ? ' (sombre)' : ''}`, async () => {
      for (const largeur of sombre ? [390] : LARGEURS) {
        const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/new/facture', { ...IPHONE, largeur, hauteur: 844 }, { sombre });
        await p.locator('#ed-pq-q').waitFor({ timeout: 20_000 });
        // Rien n'est encore écrit : le pied est là quand même, sur une seule rangée, sans toucher les onglets ni les couvrir.
        const v = await pied(p), onglets = await boite(p.locator('.sb-onglets'));
        expect([v.net.gauche < v.garder.gauche, v.garder.droite < v.emettre.gauche, v.emettre.haut < v.garder.bas, v.garder.haut < v.emettre.bas, v.cadre.grand <= 76, v.cadre.bas <= onglets.haut + 1]).toEqual([true, true, true, true, true, true]);
        await photo(p, `dessin-nouvelle-${largeur}${sombre ? '-sombre' : ''}`);
        await tient(p, ['#ed-geste #save', '#ed-geste #issue', '#ed-grand', '#pdf', '#more-btn', '#view .ed-chemin > a:last-of-type']);
        // Les gestes du haut sur une seule rangée.
        expect(await p.locator('#view .ed-tete .actions .btn').evaluateAll((l) => new Set(l.filter((e) => (e as HTMLElement).offsetParent).map((e) => Math.round(e.getBoundingClientRect().top))).size)).toBe(1);
        // À l'œil « Garder » et « Émettre » ; à l'oreille, leur nom entier.
        expect(await p.getByRole('button', { name: 'Garder le brouillon', exact: true }).count()).toBe(1);
        expect(await p.getByRole('button', { name: 'Émettre la facture', exact: true }).count()).toBe(1);
        // Le clavier ouvert : le pied s'efface, la case qu'on tape se voit et se touche.
        await taper(p.locator('#ed-pq-q'), 'Palmiers');
        expect([await p.locator('#ed-geste').isVisible(), await touchable(p.locator('#ed-pq-q'))]).toEqual([false, true]);
        await p.locator('#ed-pq-liste [role=option][data-cl]').first().tap();
        await expect.poll(() => p.locator('#ed-geste').isVisible(), { timeout: 5_000 }).toBe(true);
        await p.evaluate(() => scrollTo(0, 0));
        // Le titre et sa pastille sur une ligne (à 320 points, la pastille passe dessous) ; les mêmes champs, dans le même ordre.
        const titre = await boite(p.locator('#view .ed-h1 h1')), marque = await boite(p.locator('#dirty-dot')), retour = await boite(p.locator('#view .ed-chemin > a:last-of-type'));
        expect([net(await p.locator('#dirty-dot').innerText()), largeur < 360 || marque.haut < titre.bas, marque.droite <= largeur, retour.haut < titre.bas && titre.haut < retour.bas && retour.droite <= titre.gauche + 1]).toEqual(['Brouillon non enregistré', true, true, true]);
        await photo(p, `dessin-nouvelle-client-${largeur}${sombre ? '-sombre' : ''}`);
        // La date se lit en entier dans sa case.
        expect(await dateEntiere(p)).toBe(true);
        const ordre = await p.locator('#view .editor :is([name=date], [name=subject], #ed-puces, #ed-ajout, #notes)').evaluateAll((l) => l.map((e) => (e as HTMLInputElement).name || e.id));
        expect(ordre).toEqual(['date', 'subject', 'ed-puces', 'ed-ajout', 'notes']);
        expect(erreurs).toEqual([]);
        await cx.close();
      }
    }, 240_000);
  }

  it('Nouvelle facture : un montant à sept chiffres pousse « Émettre » dessous, rien ne se coupe ; l\'avoir et le brouillon rouvert suivent, le devis garde son pied', async () => {
    const { cx, p, erreurs } = await t.ouvrir(b, '#/doc/b1', { ...IPHONE, largeur: 360, hauteur: 844 });
    await p.locator('#ed-geste #issue').waitFor({ timeout: 20_000 });
    const un = await pied(p);
    expect([un.garder.haut < un.emettre.bas, un.emettre.haut < un.garder.bas, net(await p.locator('#ed-net-tel').innerText())]).toEqual([true, true, '107,100 DT']);
    await photo(p, 'dessin-brouillon-360');
    await t.aller(p, '#/doc/gros', /facture/i);
    await expect.poll(async () => net(await p.locator('#ed-net-tel').innerText())).toBe('1 234 675,575 DT');
    const g = await pied(p);
    expect([g.emettre.haut >= g.garder.bas, g.emettre.large > 300, g.net.droite <= 360]).toEqual([true, true, true]);
    await photo(p, 'dessin-gros-360');
    await tient(p, ['#ed-geste #save', '#ed-geste #issue']);
    await t.aller(p, '#/doc/new/avoir', /avoir/i);
    expect(await p.getByRole('button', { name: 'Émettre l\'avoir', exact: true }).count()).toBe(1);
    await photo(p, 'dessin-avoir-360');
    await t.aller(p, '#/doc/new/devis', /devis/i);
    expect(await dateEntiere(p)).toBe(true);
    expect(await p.locator('.ed-geste-ligne, .ed-tete-ligne').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
    // À l'ordinateur, mot pour mot ce qu'il disait.
    const o = await t.ouvrir(a, '#/doc/new/facture', ORDINATEUR);
    expect([net(await o.p.locator('#ed-geste #issue').innerText()), net(await o.p.locator('#ed-geste #save').innerText()), net(await o.p.locator('#view .ed-pill').innerText())]).toEqual(['Émettre la facture', 'Garder le brouillon', 'Brouillon']);
    await photo(o.p, 'dessin-nouvelle-ordinateur');
    expect(o.erreurs).toEqual([]);
    await o.cx.close();
  }, 180_000);

  it('Factures : vide au téléphone, et l\'ordinateur ne bouge pas', async () => {
    const v = await t.ouvrir(vide, '#/factures', { ...IPHONE, hauteur: 844 });
    await v.p.locator('#vide-new').waitFor({ timeout: 20_000 });
    await photo(v.p, 'dessin-factures-vide');
    expect([await v.p.locator('#lf-loupe').count(), await v.p.locator('#lf-plus').count(), await v.p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]).toEqual([0, 0, 0]);
    await v.cx.close();
    const o = await t.ouvrir(a, '#/factures', ORDINATEUR);
    await o.p.locator('#list-wrap tr[data-id="i1"]').waitFor({ timeout: 20_000 });
    expect(await o.p.locator('#lf-loupe, .tl-l, .tl-m').evaluateAll((l) => l.filter((e) => (e as HTMLElement).offsetParent).length)).toBe(0);
    expect(await o.p.locator('#q, #lf-exporter, th[data-sort="client"]').evaluateAll((l) => l.filter((e) => (e as HTMLElement).offsetParent).length)).toBe(3);
    await photo(o.p, 'dessin-factures-ordinateur');
    expect([...v.erreurs, ...o.erreurs]).toEqual([]);
    await o.cx.close();
  }, 120_000);
});
