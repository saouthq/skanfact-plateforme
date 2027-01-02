// 1.390.458 — « La semaine » au doigt, téléphone et tablette (docs/paie.md, « La semaine »). Skander, le 28/12/2026, sur la maquette :
// « quand j'ai appuyé sur le nom, ça l'a effacé. Une personne lambda pourrait faire la même chose. » Au doigt, il n'y a donc aucun mode :
//   - toucher un horaire posé l'ouvre, toujours ; toucher une case vide demande quels jours, puis quel horaire ;
//   - toucher un horaire de la rangée demande qui vient : des noms à cocher, jour par jour, un seul « Enregistrer » ;
//   - toucher le nom de quelqu'un ouvre sa journée ; deux horaires ce jour-là : « Lequel ? ».
import { describe, expect, it } from 'vitest';
import { atelier, net } from './atelier-ventes.ts';
import { court, LUNDI, MIDI, monter, plus, semaine, SOIR } from './atelier-semaine.ts';

const a = atelier('semaine-doigt-1390-458');
const S = plus(LUNDI, 7), D = plus(LUNDI, -7), j = (z: number) => plus(S, z);
const TELEPHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

describe('la semaine au doigt (1.390.458)', () => {
  it('au téléphone, un horaire posé s\'ouvre et ne s\'efface jamais ; « qui vient ? » se coche ; un nom ouvre la journée', async () => {
    const e = await monter(a, 'doigt', { regles: { horaires: [{ ...MIDI, minimum: 3 }, SOIR] }, poses: { am: semaine(S, [['M'], ['M'], [], [], [], [], []]), ch: semaine(S, [['M', 'S'], [], [], [], [], [], []]) } });
    const { p, attendre, dit, la, fen, toast, erreurs, photo } = await e.ouvrir(TELEPHONE);
    await p.locator('#ls-suiv').tap();
    expect(net(await p.locator('#ls .ls-titre small').innerText())).toBe('la semaine prochaine');
    // Un jour à la fois : combien viennent sous chaque jour, et combien il en faut à cet horaire.
    expect(net(await p.locator(`#ls [data-j="${j(0)}"]`).innerText())).toContain('2');
    expect(net(await p.locator('#ls .ls-pu[data-q="M"]').innerText())).toBe('Midi 2 sur 3 11:00 – 15:00');
    // Ce qui surprenait : un horaire touché dans la rangée, un autre jour choisi, puis un horaire posé touché.
    await p.locator('#ls .ls-pu[data-q="M"]').tap();
    await fen.waitFor();
    await fen.locator('[data-non]').tap();
    await p.locator(`#ls [data-j="${j(1)}"]`).tap();
    await la('am', j(1)).locator('[data-b]').tap();
    await fen.locator('[data-sw]').waitFor();
    expect(net(await fen.innerText())).toContain('Ne viendra pas');
    await photo('ouvert');
    await fen.locator('[data-non]').tap();
    await attendre('am', j(1), 'Midi 11:00 – 15:00');
    // Qui vient ? Une personne en plus lundi, une autre mardi, une enlevée ; un seul « Enregistrer ».
    await p.locator(`#ls [data-j="${j(0)}"]`).tap();
    await p.locator('#ls .ls-pu[data-q="M"]').tap();
    const ligne = (id: string) => fen.locator(`[data-co1="${id}"]`);
    expect(net(await fen.locator('.ls-qt').innerText())).toMatch(/^Lundi .+ : qui vient \? 2 personnes, il en faut 3$/);
    expect(net(await ligne('ch').innerText())).toContain('aussi « Soir »');
    expect(net(await ligne('ta').innerText())).toContain('repos');
    expect(await fen.locator('[data-oui]').isDisabled()).toBe(true);
    await ligne('ta').tap(); await ligne('am').tap();
    await fen.locator(`[data-qd="${j(1)}"]`).tap();
    await ligne('ho').tap();
    await photo('qui-vient');
    await fen.locator('[data-oui]').tap();
    expect(await toast()).toContain('« Midi » : 2 personnes ajoutées, 1 enlevée.');
    expect(await dit('am', j(0))).toBe('Repos'); expect(await dit('ta', j(0))).toBe('Midi 11:00 – 15:00');
    await expect.poll(() => e.prevus('ho', S), { timeout: 10_000 }).toEqual([undefined, ['M'], undefined, undefined, undefined, undefined, undefined]);
    // Son nom ouvre sa journée ; deux horaires : lequel ?
    await p.locator('#ls [data-l="ch"] .ls-nm').tap();
    expect(net(await fen.innerText())).toContain('Lequel ? Midi 11:00 – 15:00 Soir 18:30 – 23:00');
    await fen.locator('[data-lq="S"]').tap();
    await fen.locator('[data-ret]').tap();
    await attendre('ch', j(0), 'Midi 11:00 – 15:00');
    expect(await toast()).toContain(`Chokri : « Soir » retiré ${court(j(0))}.`);
    // Un repos : quels jours, puis quel horaire. Un jour déjà pris se voit, et ne se coche pas.
    await p.locator('#ls [data-l="ho"] .ls-nm').tap();
    expect(net(await fen.innerText())).toContain('Quels jours ?');
    expect(await fen.locator(`[data-aussi="${j(1)}"]`).isDisabled()).toBe(true);
    await fen.locator(`[data-aussi="${j(4)}"]`).tap();
    await fen.locator('[data-po="S"]').tap();
    await attendre('ho', j(0), 'Soir 18:30 – 23:00');
    await expect.poll(() => e.prevus('ho', S), { timeout: 10_000 }).toEqual([['S'], ['M'], undefined, undefined, ['S'], undefined, undefined]);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('une semaine de quinze personnes : les jours restent en haut, rien ne dépasse, au téléphone, à la tablette et en sombre', async () => {
    const NOMS = ['Amel Riahi', 'Anis Trabelsi', 'Chokri Ben Salah', 'Dorra Hammami', 'Farouk Belhadj Abdallah', 'Houssem Dridi', 'Ines Gharbi', 'Khalil Mansouri', 'Lina Ferjani', 'Meriem Bouaziz', 'Nabil Chaabane', 'Rania Ayari', 'Sonia Mabrouk', 'Tarek Jaziri', 'Wassim Karoui', 'Yosra Saidi'];
    const gens = NOMS.map((n, i) => [`p${i}`, n] as [string, string]);
    const e = await monter(a, 'quinze', { gens, poses: Object.fromEntries(gens.map(([id], i) => [id, semaine(D, Array.from({ length: 7 }, (_, z) => ((i + z) % 5 === 0 ? [] : i % 3 === 0 ? ['M', 'S'] : i % 2 ? ['M'] : ['S'])))])) });
    for (const [w, h, sombre] of [[390, 844, false], [320, 640, true], [820, 1180, false], [1024, 768, true]] as [number, number, boolean][]) {
      const v = await e.ouvrir({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, colorScheme: sombre ? 'dark' : 'light' }), { p } = v;
      await p.locator('#ls-prec').tap();
      const jour = p.locator(`#ls [data-j="${D}"]`), tel = await jour.count() > 0;
      expect(tel, `${w}`).toBe(w < 800 || w === 820);
      expect(await p.evaluate(() => { const l = document.querySelector('#ls') as HTMLElement; return [document.documentElement.scrollWidth - document.documentElement.clientWidth, l.scrollWidth - l.clientWidth]; }), `${w}`).toEqual([0, 0]);
      if (!tel) { await v.photo(`${w}`); await v.cx.close(); continue; }
      // On descend jusqu'au dernier : les jours sont toujours là, sous le doigt, et pas sous la barre du haut.
      await p.locator('#ls [data-l="p15"]').scrollIntoViewIfNeeded();
      await p.evaluate(() => { const v2 = document.querySelector('main#view') as HTMLElement, x = v2.scrollHeight > v2.clientHeight + 1 && getComputedStyle(v2).overflowY !== 'visible' ? v2 : document.scrollingElement as HTMLElement; x.scrollTop = 500; });
      await expect.poll(() => jour.evaluate((x) => { const b = x.getBoundingClientRect(), u = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return x.contains(u); }), { timeout: 5_000 }).toBe(true);
      await jour.tap();
      expect(net(await p.locator('#ls .ls-jj').innerText()), `${w}`).toMatch(/^Lundi .+ \d+ personnes · à valider$/);
      // Chercher quelqu'un ; la case se touche du doigt : au moins 44 px.
      await p.locator('#ls-cherche').fill('sonia');
      await expect.poll(() => p.locator('#ls [data-l]').count()).toBe(1);
      expect(await p.locator('#ls-cherche').evaluate((x) => document.activeElement === x)).toBe(true);
      expect(await p.locator('#ls [data-l] .ls-cel button').first().evaluate((x) => x.getBoundingClientRect().height), `${w}`).toBeGreaterThanOrEqual(44);
      await p.locator('#ls-cherche').fill('');
      await v.photo(`${w}${sombre ? '-sombre' : ''}`);
      expect(v.erreurs).toEqual([]);
      await v.cx.close();
    }
  }, 180_000);
});
