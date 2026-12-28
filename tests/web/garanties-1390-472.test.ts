// L'écran « Garanties » (1.390.472 ; docs/garanties.md) : un client appelle et la page répond ; une seule liste à la fois ; une ligne par client, ses
// appareils dessous ; une proposition se lit une fois, avec ce qu'elle attend. L'installateur de l'atelier a vingt appareils chez dix clients.
import type { Locator, Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net } from './atelier-ventes.ts';
import { livre, monterClimat } from './atelier-garanties.ts';

const a = atelier('garanties-1390-472');
const fr = (iso: string) => iso.split('-').reverse().join('/');
const court = (iso: string) => (iso.slice(0, 4) === jourDe(0).slice(0, 4) ? fr(iso).slice(0, 5) : fr(iso));
// Une ligne telle qu'on la lit : sans les initiales de sa pastille.
const dit = (l: Locator) => l.evaluateAll((xs) => xs.map((x) => { const av = [...x.querySelectorAll<HTMLElement>('.av')]; for (const v of av) v.style.display = 'none'; const t = (x as HTMLElement).innerText; for (const v of av) v.style.display = ''; return t.replace(/\s+/g, ' ').trim(); }));
const onglets = (p: Page) => p.locator('#gt-onglets [role=tab]').allInnerTexts().then((l) => l.map(net));
const onglet = (p: Page, id: string) => p.locator(`#gt-onglets [data-onglet=${id}]`).click();
const lignes = (p: Page) => p.locator('#gt-corps tr[data-groupe]');
const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
const pret = (p: Page) => p.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
const fin = (n: number) => `finit dans ${n} jours le ${fr(jourDe(n))}`;

describe('l\'écran « Garanties » (1.390.472)', () => {
  it('une ligne par client, une seule liste à la fois ; chaque chiffre ouvre la sienne, et son adresse la rouvre', async () => {
    const e = await monterClimat(a, 'nadia'), { p, erreurs, aller } = await e.ouvrir();
    await expect.poll(() => onglets(p), { timeout: 15_000 }).toEqual(['À proposer 8', 'Déjà proposées 4', 'Sous garantie 13', 'Finies 3', 'Sans garantie 1']);
    expect(net(await p.locator('#gt-dit').innerText())).toBe('8 garanties finissent d\'ici 60 jours, chez 3 clients : c\'est le moment de proposer un contrat de maintenance');
    expect(await p.locator('#gt-corps table').count()).toBe(1);
    // Celui qui finit le premier d'abord ; le seul bouton vert est à lui. Sans client, rien à proposer : son client est ce qui manque.
    expect(await dit(lignes(p))).toEqual([`Café de la Médina 29 118 760 Armoire froide 700 L n° AF-24-2207 ${fin(6)} Proposer un contrat`,
      `Client non indiqué Onduleur 1500 VA n° UPS-25-8890 ${fin(9)} Son client`, `Hôtel Le Golfe 71 740 118 4 appareils Climatiseur split 12 000 BTU ${fin(13)} Proposer un contrat`,
      `Clinique Les Pins 71 960 335 2 appareils Onduleur 1500 VA, Rideau d'air chaud ${fin(24)} Proposer un contrat`]);
    expect(await p.locator('#view .btn-primary').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.proposer))).toEqual(['cafe']);
    expect(net(await p.locator('.f-note').innerText())).toBe('3 clients · 8 appareils');
    // La ligne se déplie : quel appareil, livré quand et par quel bon, garanti jusqu'à quand.
    const hotel = p.locator('tr[data-groupe="proposer:golfe"]');
    await hotel.click();
    expect((await p.locator('[data-appareil]').allInnerTexts()).map(net).slice(0, 2)).toEqual(['0117', '0118'].map((n) => `Climatiseur split 12 000 BTU n° CL-24-${n} livré le ${fr(livre(24, 13))} BL-2024-031 Garantie jusqu'au ${fr(jourDe(13))}`));
    expect(await p.locator('[data-appareil]').count()).toBe(4);
    const plier = hotel.locator('[data-plier]');
    expect(await plier.getAttribute('aria-expanded')).toBe('true');
    await plier.focus(); await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('[data-appareil]').count()).toBe(0);
    // L'horizon change ce qui est à proposer, et le chiffre de l'onglet avec lui.
    await p.locator('#g-days').selectOption('30');
    await expect.poll(async () => (await onglets(p))[0]).toBe('À proposer 6');
    // Finies : la dernière finie d'abord, celle dont le client se souvient. L'adresse porte l'onglet : le retour d'une pièce le rouvre.
    await onglet(p, 'finies');
    expect(await p.evaluate(() => location.hash)).toBe('#/garanties/finies');
    expect(await dit(lignes(p))).toEqual([`Restaurant La Voile 54 077 912 Armoire froide 700 L n° AF-24-1950 finie depuis 5 jours le ${fr(jourDe(-5))} Proposer un contrat`,
      `Pharmacie des Orangers 71 338 020 2 appareils Climatiseur split 12 000 BTU, Onduleur 1500 VA finie depuis 64 jours le ${fr(jourDe(-64))} Proposer un contrat`]);
    await aller('#/dashboard'); await aller('#/garanties/finies');
    await expect.poll(() => p.locator('#gt-onglets [aria-selected=true]').innerText().then(net), { timeout: 10_000 }).toBe('Finies 3');
    expect(await lignes(p).count()).toBe(2);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('un client appelle : le numéro, l\'article ou le nom trouvent l\'appareil, la page dit s\'il est garanti, et sa fiche s\'ouvre', async () => {
    const e = await monterClimat(a, 'nadia'), { p, erreurs } = await e.ouvrir();
    const trouves = p.locator('#g-trouves tr[data-ser-id]'), q = p.locator('#g-q');
    await lignes(p).first().waitFor({ timeout: 15_000 });
    // « / » met le curseur dans la recherche ; elle lit tous les numéros : chez un client, en stock, ou seulement réservés sur un brouillon.
    await p.keyboard.press('/');
    expect(await q.evaluate((x) => x === document.activeElement)).toBe(true);
    await q.pressSequentially('cl-26');
    await expect.poll(() => trouves.count()).toBe(4);
    expect(await dit(trouves)).toEqual([`Climatiseur split 12 000 BTU n° CL-26-0502 Mme Trabelsi livré le ${fr(livre(24, 580))} Garantie jusqu'au ${fr(jourDe(580))}`,
      'Climatiseur split 12 000 BTU n° CL-26-0611 — — En stock Modifier', 'Climatiseur split 12 000 BTU n° CL-26-0612 — — En stock Modifier',
      'Climatiseur split 12 000 BTU n° CL-26-0640 — — En stock, réservé sur un brouillon Modifier']);
    // Un nom suffit, sans accents ni majuscules ; un appareil déjà proposé dit par quelle pièce ; un autre, qu'il n'est plus garanti.
    await q.fill('ecole');
    await expect.poll(() => dit(trouves).then((l) => l[0])).toBe(`Climatiseur split 12 000 BTU n° CL-24-0201 École Les Petits Pas livré le ${fr(livre(24, 17))} Garantie jusqu'au ${fr(jourDe(17))} proposé : CTR-2026-004`);
    await q.fill('AF-24-1950');
    await expect.poll(() => dit(trouves).then((l) => l.join())).toContain('Restaurant La Voile');
    expect(net(await trouves.locator('.badge').innerText())).toMatch(/^Hors garantie/);
    // La ligne ouvre sa fiche ; refermée, la recherche est toujours là. « Effacer » la vide quand rien ne correspond.
    await trouves.click();
    await expect.poll(() => fenetre(p).locator('[name=serial]').inputValue().catch(() => '')).toBe('AF-24-1950');
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    expect(await q.inputValue()).toBe('AF-24-1950');
    await q.fill('zzz');
    await expect.poll(() => p.locator('#g-trouves').innerText().then(net)).toBe('Aucun appareil ne correspond à « zzz » La recherche lit le numéro de série, l\'article et le client. Effacer la recherche');
    await p.locator('#gt-efface').click();
    await expect.poll(() => lignes(p).count()).toBe(4);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('une proposition se lit une fois, avec ce qu\'elle attend ; une garantie finie se propose aussi, sans contrat qui commence dans le passé', async () => {
    const e = await monterClimat(a, 'nadia'), { p, erreurs } = await e.ouvrir('#/garanties/proposees');
    await lignes(p).first().waitFor({ timeout: 15_000 });
    // Celle qu'on n'a pas envoyée d'abord, puis celle qui attend une réponse, puis celle qui est signée.
    expect(await dit(lignes(p))).toEqual([`Résidence Les Jasmins 55 318 204 Rideau d'air chaud n° RA-25-0377 Pas encore envoyé devis commencé il y a 3 jours ${fin(29)} Finir le devis`,
      `École Les Petits Pas 71 220 904 2 appareils Climatiseur split 12 000 BTU Attend sa réponse contrat fait il y a 12 jours ${fin(17)} Ouvrir le contrat`,
      `Promotion Ezzahra 98 412 630 Climatiseur split 12 000 BTU n° CL-24-0088 Signé le ${court(jourDe(-31))} finie depuis 20 jours le ${fr(jourDe(-20))} Ouvrir le contrat`]);
    expect(net(await p.locator('.f-note').innerText())).toBe('3 propositions · 4 appareils');
    expect(await p.locator('#view .btn-primary').count()).toBe(0);
    await lignes(p).first().getByRole('button', { name: 'Finir le devis', exact: true }).click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/doc/dv1');
    await p.goBack();
    await expect.poll(() => p.locator('#gt-onglets [aria-selected=true]').innerText().then(net), { timeout: 10_000 }).toBe('Déjà proposées 4');
    // La pharmacie : ses deux garanties sont finies. Le contrat les prend toutes les deux, et ne promet rien pour hier.
    await onglet(p, 'finies');
    await p.locator('[data-proposer=phar]').click();
    expect((await fenetre(p).locator('.gar-choix label').allInnerTexts()).map(net)).toEqual([`Onduleur 1500 VA n° UPS-24-7702 · garantie finie le ${fr(jourDe(-410))}`, `Climatiseur split 12 000 BTU n° CL-23-0310 · garantie finie le ${fr(jourDe(-64))}`].reverse());
    await fenetre(p).locator('#gar-ok').click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toMatch(/^#\/doc\/new\/contrat\/client\/phar\/garantie\//);
    const champs = () => p.locator('#view input, #view textarea').evaluateAll((els) => els.map((x) => (x as HTMLInputElement).value).join(' | '));
    await expect.poll(champs, { timeout: 10_000 }).toContain(`N° de série CL-23-0310 · garantie du constructeur finie depuis le ${fr(jourDe(-64))}.`);
    expect(await champs()).not.toContain('à partir du');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('ce qui manque se complète de la ligne ; qui ne fait pas de devis ne voit pas « Proposer », et un seul geste s\'écrit au lieu de se cacher dans un menu', async () => {
    const e = await monterClimat(a, 'nadia'), { p, erreurs } = await e.ouvrir();
    const seul = p.locator('tr[data-groupe="proposer:n1"]');
    await seul.waitFor({ timeout: 15_000 });
    expect(await seul.locator('.row-menu-btn').count()).toBe(0);
    await seul.getByRole('button', { name: 'Son client', exact: true }).click();
    await expect.poll(() => fenetre(p).locator('[name=serial]').inputValue().catch(() => '')).toBe('UPS-25-8890');
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await onglet(p, 'sans');
    expect(await dit(lignes(p))).toEqual([`Bureau d'études Atlas Climatiseur split 12 000 BTU n° OCC-19-0042 vendu sans garantie livré le ${fr(jourDe(-75))} Indiquer sa garantie`]);
    await p.getByRole('button', { name: 'Indiquer sa garantie', exact: true }).click();
    await expect.poll(() => fenetre(p).locator('[name=serial]').inputValue().catch(() => '')).toBe('OCC-19-0042');
    await p.context().close();
    // Au magasin, on tient les numéros sans lire les ventes : la page ne peut pas savoir ce qui a été proposé, elle répond sur les garanties. Le réservé
    // sur un brouillon n'est pas compté chez le client, et le bon de livraison ne s'ouvre pas.
    const m = await a.personne('magasin');
    await a.admin.query(`insert into socle.membre (utilisateur, entreprise, roles) select id, $2, array['magasinier'] from socle.utilisateur where email = $1`, [m.email, e.ent]);
    const v = await e.ouvrir('#/garanties', {}, m.jeton);
    await expect.poll(() => onglets(v.p), { timeout: 15_000 }).toEqual(['Sous garantie 13', 'Finies 4', 'Sans garantie 1']);
    expect(net(await v.p.locator('#gt-dit').innerText())).toBe(`13 appareils sous garantie chez 6 clients ; la prochaine garantie finit le ${fr(jourDe(6))}`);
    expect(await v.p.locator('[data-proposer], [data-piece], #view .btn-primary').count()).toBe(0);
    await v.p.locator('tr[data-groupe="sous:cafe"] .row-menu-btn').click();
    expect((await v.p.locator('.row-menu button').allInnerTexts()).map(net)).toEqual(['Ouvrir la fiche du client Son matériel, ses pièces', 'Modifier l\'appareil… Client, jour de livraison, durée de garantie']);
    await v.p.keyboard.press('Escape');
    await v.p.locator('tr[data-groupe="sous:golfe"] .gt-plus').click();
    expect(net(await v.p.locator('[data-appareil]').first().innerText())).toBe(`Climatiseur split 12 000 BTU n° CL-24-0117 livré le ${fr(livre(24, 13))} Garantie jusqu'au ${fr(jourDe(13))}`);
    expect([...erreurs, ...v.erreurs]).toEqual([]);
    await v.p.context().close();
  }, 120_000);

  it('à l\'ordinateur, à la tablette et au téléphone, rien ne déborde et aucun geste n\'en recouvre un autre ; l\'écran répond aussi pendant une coupure', async () => {
    const e = await monterClimat(a, 'nadia');
    for (const [large, haut] of [[1440, 900], [1100, 800], [820, 1180], [768, 1024], [390, 844]] as const) {
      const { p, erreurs } = await e.ouvrir('#/garanties', { viewport: { width: large, height: haut }, ...(large < 1100 ? { isMobile: true, hasTouch: true } : {}) });
      const faux = async (quoi: string) => { await pret(p);
        expect(await p.evaluate(() => { const v = document.querySelector('#gt-corps table')?.getBoundingClientRect(), d = document.documentElement; if (!v) return ['pas de liste'];
          const vus = [...document.querySelectorAll<HTMLElement>('#gt-corps table :is(.btn, .badge, b, small, a)')].filter((x) => x.getClientRects().length).map((x) => ({ t: x.innerText.trim().slice(0, 30), g: x.matches('.btn'), r: x.getBoundingClientRect() }));
          const gestes = vus.filter((x) => x.g), couvre = (x: DOMRect, y: DOMRect) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
          return [...(d.scrollWidth > d.clientWidth ? ['la page défile de côté'] : []), ...vus.filter((x) => x.r.right > v.right + 1 || x.r.left < v.left - 1).map((x) => `sort : ${x.t}`),
            ...gestes.flatMap((x, i) => gestes.slice(i + 1).filter((y) => couvre(x.r, y.r)).map((y) => `${x.t} sur ${y.t}`)), ...(vus.length < 8 ? ['presque rien à mesurer'] : [])]; }), `${quoi}, ${large} points`).toEqual([]); };
      await lignes(p).first().waitFor({ timeout: 20_000 });
      await p.locator('tr[data-groupe="proposer:golfe"] .gt-plus').click(); await p.locator('[data-appareil]').first().waitFor(); await faux('à proposer, une ligne ouverte');
      if (large === 1440 || large === 390) await p.screenshot({ animations: 'disabled', path: `dist/photos/garanties-472-${large}.png` });
      for (const id of ['proposees', 'sous']) { await onglet(p, id); await faux(id); }
      await p.locator('#g-q').fill('CL-'); await p.locator('#g-trouves').waitFor(); await faux('la recherche');
      expect(erreurs).toEqual([]);
      await p.context().close();
    }
    // Un client appelle pendant une coupure : la page n'a jamais été ouverte ici, elle est venue d'elle-même (des articles se suivent par numéro).
    const { p, erreurs, aller } = await e.ouvrir('#/dashboard');
    await expect.poll(() => p.evaluate(async () => { const k = await caches.open('skanfact-ecrans-2'), la = async (x: string) => !!(await k.match(x, { ignoreSearch: true })); return [await la('/v10/garanties.js'), await la('/plateforme/garanties.css')]; }), { timeout: 30_000 }).toEqual([true, true]);
    await p.context().setOffline(true);
    await aller('#/garanties');
    await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBe(4);
    await p.locator('#g-q').fill('AF-26-2301');
    await expect.poll(() => p.locator('#g-trouves tr[data-ser-id]').innerText().then(net).catch(() => '')).toContain(`Garantie jusqu'au ${fr(jourDe(610))}`);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 240_000);
});
