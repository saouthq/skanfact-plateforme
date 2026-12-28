// Les Relances dans la DA (1.283.0, refaites en 1.390.469 ; docs/relances.md) : l'en-tête dit la journée, la page vide dit ce qui y viendra, et du
// grand écran au téléphone chaque bouton tient dans sa ligne, chaque somme sur la sienne.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net } from './atelier-ventes.ts';
import { DUES, monterMenuiserie, type Due } from './atelier-relances.ts';

const a = atelier('relances-da');
const fr = (iso: string) => iso.split('-').reverse().join('/');
const JOURNEE = '6 clients à relancer : 43 772,600 DT à récupérer, dont 12 400,000 DT depuis plus de 45 jours';
// Ce qui sort de son cadre, se chevauche ou se coupe en deux, dans la liste affichée.
const defauts = (p: Page) => p.evaluate(() => {
  const mal: string[] = [], dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const cadre = document.querySelector<HTMLElement>('#r-wrap .lf-tab');
  if (!cadre) return ['aucune liste'];
  const C = cadre.getBoundingClientRect(), vus = [...cadre.querySelectorAll<HTMLElement>('tr[data-groupe], tr[data-ouvrir]')];
  if (!vus.length) return ['aucune ligne'];
  if (cadre.scrollWidth > cadre.clientWidth + 1) mal.push(`la liste déborde de ${cadre.scrollWidth - cadre.clientWidth} points`);
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) mal.push('la page déborde');
  for (const tr of vus) {
    const b = [...tr.querySelectorAll<HTMLElement>('.rl-g > .btn, .rl-ton .level, .rl-g > .rl-sans')].map((e) => ({ e, r: e.getBoundingClientRect() })).filter((x) => x.r.width);
    for (const { e, r } of b) {
      if (r.right > C.right + 0.5 || r.left < C.left - 0.5) mal.push(`${dit(e)} sort de la liste`);
      if (e.matches('.btn:not(.ico)') && e.scrollWidth > e.clientWidth + 1) mal.push(`${dit(e)} est coupé`);
      for (const y of b) if (y.e !== e && y.r.left < r.right - 0.5 && y.r.right > r.left + 0.5 && y.r.top < r.bottom - 0.5 && y.r.bottom > r.top + 0.5) mal.push(`${dit(e)} touche ${dit(y.e)}`);
    }
    const nom = tr.querySelector('.rl-qui b') as HTMLElement, somme = tr.querySelector('.rl-du b') as HTMLElement, n = nom.getBoundingClientRect(), s = somme.getBoundingClientRect();
    if (somme.getClientRects().length !== 1) mal.push(`${dit(somme)} se coupe en deux`);
    if (n.right > s.left && n.top < s.bottom && n.bottom > s.top) mal.push(`${dit(nom)} passe sous sa somme`);
  }
  return [...new Set(mal)];
});

describe('les Relances dans la nouvelle DA', () => {
  it('l\'en-tête dit la journée, la recherche ne la change pas ; la page vide dit ce qui y viendra', async () => {
    const venir: Due[] = [['v1', 'promo', -20, 3000, 'Placards, 3e tranche']], neuve = await monterMenuiserie(a, 'amel', { dues: venir, devis: false });
    const v = await neuve.ouvrir();
    await expect.poll(v.vue, { timeout: 15_000 }).toContain('Relancer tes impayés');
    expect(await v.vue()).toContain(`La prochaine échéance est celle de ${neuve.numeros.v1} (Promotion Ezzahra, 3 570,000 DT) le ${fr(jourDe(20))} : si elle n'est pas réglée ce jour-là, elle apparaîtra ici.`);
    expect([net(await v.p.locator('#rl-dit').innerText()), await v.p.locator('#rl-barre').isHidden(), await v.p.locator('#rl-tous').count()]).toEqual(['Les factures en retard, et le message prêt pour chacune', true, 0]);
    await v.cx.close();

    const e = await monterMenuiserie(a, 'samir'), { p, erreurs } = await e.ouvrir();
    await p.locator('tr[data-groupe=dent]').waitFor();
    expect(net(await p.locator('#view .page-head .chemin').innerText())).toBe('Accueil Relances');
    expect(net(await p.locator('#view .page-head h1').innerText())).toMatch(/^Relances/);
    expect(net(await p.locator('#rl-dit').innerText())).toBe(JOURNEE);
    // La recherche réduit la liste ; ce que dit la page de la journée ne bouge pas, et rien ne change de place.
    const place = () => p.locator('#rl-onglets, #rel-q, #rl-tous').evaluateAll((l) => l.map((x) => { const r = x.getBoundingClientRect(); return [x.id, Math.round(r.left), Math.round(r.top)]; }));
    await p.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running')); // la page finit d'arriver
    const avant = await place();
    await p.locator('#rel-q').fill('zzz-aucune');
    await expect.poll(() => p.locator('#r-wrap tr[data-groupe]').count()).toBe(0);
    expect(net(await p.locator('#rl-dit').innerText())).toBe(JOURNEE);
    expect(await place()).toEqual(avant);
    await p.locator('#reset-f').click();
    await expect.poll(() => p.locator('#r-wrap tr[data-groupe]').count()).toBe(6);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('du grand écran au téléphone, chaque bouton tient dans sa ligne et chaque somme sur la sienne', async () => {
    // Un nom très long, une somme de sept chiffres et une facture passée : ce qui pousse les colonnes.
    const long: Due[] = [...DUES, ['x1', 'long', 48, 1240000, 'Agencement complet du siège et de ses quatre annexes, tranche ferme']];
    const e = await monterMenuiserie(a, 'rym', { dues: long, objets: [['clients', { id: 'long', name: 'Société Méditerranéenne de Promotion Immobilière et Touristique', email: 'compta@smpit.example', phone: '98 700 210' }]] });
    const { p, erreurs } = await e.ouvrir();
    await p.locator('tr[data-groupe=long]').waitFor();
    const mal: Record<string, string[]> = {};
    for (const largeur of [1440, 1280, 1240, 1239, 1100, 1024, 905, 820, 761, 760, 414, 390, 360]) {
      await p.setViewportSize({ width: largeur, height: 900 });
      for (const t of ['jour', 'attente', 'litiges', 'bientot', 'devis']) {
        await p.locator(`[data-onglet=${t}]`).click();
        await p.locator(`#r-${t} tbody tr`).first().waitFor();
        const d = await defauts(p); if (d.length) mal[`${largeur} ${t}`] = d;
        // (V-15) Le ton se lit « à envoyer », jamais comme une relance faite : le titre de sa colonne le dit, ou lui-même quand ce titre n'est plus là.
        if (t === 'jour') expect(await p.evaluate(() => { const th = document.querySelector('#r-jour th.rl-envoyer') as HTMLElement, ton = document.querySelector('#r-jour .rl-ton .level') as HTMLElement; return th.getClientRects().length ? th.innerText : getComputedStyle(ton, '::after').content; }), `${largeur}`).toMatch(/à envoyer/);
      }
    }
    expect(mal).toEqual({});
    // Au téléphone, les gestes d'un client tiennent sur une rangée, sous ce qu'on sait de lui.
    await p.locator('[data-onglet=jour]').click();
    expect(await p.locator('#r-jour .rl-canaux').evaluateAll((l) => l.map((g) => new Set([...g.querySelectorAll('.btn')].map((b) => Math.round(b.getBoundingClientRect().top))).size))).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(erreurs).toEqual([]);
  }, 150_000);
});
