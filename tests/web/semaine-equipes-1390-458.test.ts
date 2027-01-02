// 1.390.458 — « La semaine » avec tout ce qu'une entreprise a déjà : des équipes, une pointeuse, un jour férié, un congé saisi d'avance, quelqu'un
// payé à l'heure (docs/paie.md, « La semaine ») :
//   - ce que la pointeuse a lu se voit dans la case ; une sortie jamais badgée se met là, et la semaine peut alors se valider ;
//   - un congé et un férié ne s'effacent pas d'un geste ; le minimum d'une équipe ne sonne pas un jour où elle ne travaille pas ;
//   - la fenêtre s'ouvre à côté de la case, entière, à toutes les tailles d'affichage ;
//   - la pause d'une équipe se dit, et ce que l'écran montre est ce que la paie compte.
import { describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { jj, LUNDI, monter, plus, semaine } from './atelier-semaine.ts';

const a = atelier('semaine-equipes-1390-458');
const D = plus(LUNDI, -7), S = plus(LUNDI, 7), h = (z: number) => plus(D, z), j = (z: number) => plus(S, z);
const EQUIPES: Obj[] = [{ id: 'fo', nom: 'Le fournil', debut: '03:00', fin: '11:00', jours: [1, 2, 3, 4, 5, 6], pointe: 'pointeuse', minimum: 2 }, { id: 'bo', nom: 'La boutique', debut: '08:00', fin: '17:00', jours: [1, 2, 3, 4, 5, 6], pointe: 'main' }];
const GENS: [string, string, Obj][] = [['ka', 'Karim Zouari', { equipeId: 'fo', badge: '1' }], ['mo', 'Mongi Ayari', { equipeId: 'fo', badge: '2' }], ['le', 'Leila Trabelsi', { equipeId: 'bo' }], ['sa', 'Samia Ben Amor', { equipeId: 'bo', payeAu: 'heure', taux: 4.5 }], ['yo', 'Youssef Karoui', {}]];
// Une semaine de badges : sept listes d'heures, lundi d'abord.
const badges = (id: string, L: (string[] | null)[]) => { const m = new Map<string, Obj>(); L.forEach((x, z) => { if (!x) return; const iso = plus(D, z), ym = iso.slice(0, 7); const t = m.get(ym) ?? { id: `pt-${id}-${ym}`, employeeId: id, year: Number(ym.slice(0, 4)), month: Number(ym.slice(5)), jours: {}, hs: {}, badges: {} }; (t.badges as Obj)[String(Number(iso.slice(8)))] = { h: x }; m.set(ym, t); }); return [...m.values()].map((t) => ['timesheets', t] as [string, Obj]); };
const RONDE = ['03:00', '11:00'];
const tout = (qui: string) => monter(a, qui, { gens: GENS,
  // Le dimanche d'après, la boutique ouvre avec Leila : le fournil, lui, ne travaille pas ce jour-là.
  poses: { le: { [j(6)]: ['eq:bo'] } },
  regles: { equipes: EQUIPES, horaires: undefined, auPlanning: undefined, offDays: [0], feries: [{ date: h(3), nom: 'Un jour férié' }, { date: j(1), nom: 'Un autre férié' }] },
  objets: [...badges('ka', [['02:58', '11:02'], ['03:20', '11:00'], ['03:00', '13:05'], null, ['03:01'], RONDE, null]), ...badges('mo', [RONDE, RONDE, RONDE, null, RONDE, RONDE, null]), ['leaves', { id: 'lv1', employeeId: 'yo', kind: 'conges', from: h(1), to: h(2), days: 2 }]] });

describe('la semaine et le reste de la paie (1.390.458)', () => {
  it('les badges se lisent dans la case, une sortie oubliée s\'y met, un congé et un férié tiennent', async () => {
    const e = await tout('equipes');
    const { p, la, dit, attendre, fen, toast, erreurs, photo } = await e.ouvrir();
    await p.locator('#ls-prec').click();
    expect(await p.locator('#ls-g .ls-eq').allInnerTexts()).toEqual(['Le fournil', 'La boutique', 'Sans équipe']);
    expect(await Promise.all([0, 1, 2, 3, 4, 6].map((z) => dit('ka', h(z))))).toEqual(['Le fournil 2:58 – 11:02 h + 4 min', 'Le fournil 3:20 – 11 h retard 20 min', 'Le fournil 3 – 13:05 h + 2 h 05', 'Férié Le fournil', 'Le fournil 3 – 11 h sortie ?', 'Repos']);
    // Payée à l'heure : cinq jours de huit heures et le férié, à 4,500 DT. Le temps et l'argent se répondent.
    const total = async (nom: string) => net(await p.locator('#ls-g .ls-nm', { hasText: nom }).locator('xpath=following-sibling::*[contains(@class,"ls-tt")][1]').innerText());
    expect(await total('Samia Ben Amor')).toBe('40 h 48 h payées 216,000 DT');
    // Valider bute sur la sortie qui manque, en le disant ; elle se met dans sa case.
    await p.locator('#ls-valider').click();
    expect(await toast()).toMatch(/^Karim n'a pas badgé sa sortie .+ : règle-le d'abord, puis valide\. Ouvrir ce jour$/);
    await la('ka', h(4)).locator('[data-b]').click();
    expect(net(await fen.locator('.ls-sortie').innerText())).toBe('Badgé à 03:01, mais pas sa sortie : dis à quelle heure sa journée a fini.');
    await photo('sortie');
    await fen.locator('#ls-a').fill('11h30');
    await fen.locator('[data-oui]').click();
    expect(await toast()).toContain(': sortie mise à 11:30.');
    await attendre('ka', h(4), 'Le fournil 3:01 – 11:30 h + 30 min');
    // Le congé saisi d'avance : la case le dit et mène à ses congés, rien ne s'y efface.
    await la('yo', h(1)).locator('[data-b]').click();
    expect(net(await fen.innerText())).toContain(`Congé payé du ${jj(h(1))}/${h(1).slice(0, 4)} au ${jj(h(2))}/${h(2).slice(0, 4)}, saisi d'avance : ce jour en fait partie.`);
    expect(await fen.locator('[data-ret], [data-oui]').count()).toBe(0);
    await fen.locator('[data-non]').click();
    // Le férié : on y travaille seulement si on le dit.
    await la('le', h(3)).locator('[data-b]').click();
    expect(net(await fen.innerText())).toContain('Jour férié : Un jour férié. Leila ne travaille pas ce jour-là.');
    await fen.locator('[data-oui]').click();
    await attendre('le', h(3), 'La boutique 8 – 17 h');
    await p.locator('#ls-valider').click();
    await expect.poll(async () => net(await p.locator('#ls .ls-validee').innerText().catch(() => '')), { timeout: 10_000 }).toBe('Semaine validée');
    // La semaine d'après : le minimum du fournil ne sonne ni le dimanche, ni le jour férié ; il sonne quand quelqu'un s'en va.
    await p.locator('#ls-suiv').click(); await p.locator('#ls-suiv').click();
    expect(await p.locator('#ls-g .ls-cb.mq').count()).toBe(0);
    await la('ka', j(0)).locator('[data-b]').click(); await fen.locator('[data-ret]').click();
    await expect.poll(async () => net(await p.locator('#ls-g .ls-cb.mq').allInnerTexts().then((L) => L.join(' | ')))).toBe('Le fournil 1 sur 2');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la fenêtre s\'ouvre à côté de la case, entière, en compact, normal et grand', async () => {
    const e = await monter(a, 'place', { poses: Object.fromEntries(['am', 'ch', 'ho', 'ta'].map((id) => [id, semaine(D, Array.from({ length: 7 }, () => ['M', 'S']))])) });
    for (const taille of ['compact', '', 'grand']) {
      const { p, la, fen, cx } = await e.ouvrir();
      await p.locator('#ls-prec').click();
      if (taille) await p.evaluate((t) => document.documentElement.classList.add(t), taille);
      for (const [id, z] of [['am', 0], ['ta', 3], ['ta', 6]] as [string, number][]) {
        await la(id, h(z)).locator(`[data-b$="|M"]`).click();
        await fen.waitFor();
        const ou = await p.evaluate((cle) => { const f = (document.querySelector('.ls-fen') as Element).getBoundingClientRect(), c = (document.querySelector(`[data-b="${cle}"]`) as Element).getBoundingClientRect(); return { droite: Math.round(f.left - c.right), gauche: Math.round(c.left - f.right), haut: f.top, bas: innerHeight - f.bottom, touche: f.top < c.bottom && f.bottom > c.top }; }, `${id}|${h(z)}|M`);
        expect(Math.max(ou.droite, ou.gauche), `${taille} ${id} ${z}`).toBeGreaterThanOrEqual(8); expect(Math.max(ou.droite, ou.gauche)).toBeLessThanOrEqual(12);
        expect(ou.haut).toBeGreaterThanOrEqual(9); expect(ou.bas, `${taille} ${id} ${z}`).toBeGreaterThanOrEqual(9); expect(ou.touche).toBe(true);
        // Elle grandit (« N'est pas venu ») sans que l'interrupteur s'en aille sous la souris.
        const y = async () => Math.round((await fen.locator('[data-sw]').boundingBox())?.y ?? 0), avant = await y();
        await fen.locator('[data-sw]').click();
        expect(await y(), `${taille} ${id} ${z}`).toBe(avant);
        await fen.locator('[data-non]').click();
      }
      // Une semaine validée jour après jour : plus rien à poser, la rangée des horaires s'en va.
      if (taille === 'grand') { await p.locator('#ls-valider').click(); await expect.poll(() => p.locator('#ls-hor').count(), { timeout: 10_000 }).toBe(0); }
      await cx.close();
    }
  }, 120_000);

  it('au téléphone, « À régler » écrit sa phrase sur toute la ligne, son bouton dessous', async () => {
    const e = await tout('regler');
    for (const [w, haut] of [[390, 844], [320, 640]] as [number, number][]) {
      const { p, cx, photo, erreurs } = await a.ouvrir(e.jeton, e.ent, '#/paie', { viewport: { width: w, height: haut }, hasTouch: true, isMobile: true });
      await p.locator('#p-tabs [data-tab="bulletins"]').tap();
      await p.locator('[data-sous="pointage"]').first().tap();
      // Un mot par ligne : les deux boutons serraient la phrase jusqu'à rien. (1.390.480) Les premiers jours d'un mois, la semaine d'avant est à cheval : chaque mois a sa part.
      const L: number[] = [];
      for (const ym of [...new Set([h(0), h(6)].map((x) => x.slice(0, 7)))]) {
        const an = await p.locator('#p-an').innerText();
        if (an !== ym.slice(0, 4)) await p.locator(an > ym.slice(0, 4) ? '#p-an-prec' : '#p-an-suiv').tap();
        await p.locator(`#p-mois [data-p-mois="${Number(ym.slice(5))}"]`).tap();
        await p.locator('.pt-an-n').first().waitFor();
        L.push(...await p.locator('.pt-an-n').evaluateAll((X) => X.map((x) => Math.round(x.getBoundingClientRect().width))));
      }
      expect(L.length).toBeGreaterThanOrEqual(2);
      expect(Math.min(...L), `${w}`).toBeGreaterThan(w * 0.6);
      expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${w}`).toBe(0);
      await photo(`regler-${w}`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  it('la pause d\'une équipe se dit, à partir d\'un jour ; les heures montrées et payées la suivent', async () => {
    const e = await tout('pause');
    const { p, fen, toast, erreurs, photo } = await e.ouvrir();
    await p.locator('#ls-prec').click();
    // Une équipe s'ouvre depuis sa puce : c'est elle qui porte ces heures-là.
    await p.locator('#ls .ls-pu[data-q="eq:bo"]').click(); await p.locator('#ls-aide [data-mod]').click();
    await p.locator('#eq').waitFor();
    const phrase = async () => net(await p.locator('#eq-dit').innerText());
    expect(await phrase()).toContain('9 h par jour, 54 h par semaine');
    expect(await phrase()).toContain('Dis sa pause : tant qu\'elle manque, une journée payée à l\'heure compte 8 h au plus.');
    await p.locator('#eq [name=pause]').selectOption('30');
    expect(await phrase()).toContain('8 h 30 par jour, 51 h par semaine');
    expect(await phrase()).not.toContain('Dis sa pause');
    await photo('pause');
    await p.locator('#eq [name=toujours]').check();
    await p.locator('#eq-ok').click();
    expect(await toast()).toContain('La boutique : 2 salariés, 08:00 – 17:00');
    await expect.poll(async () => ((await e.reglages()).equipes as Obj[]).find((q) => q.id === 'bo')?.pause, { timeout: 10_000 }).toBe(30);
    // Cinq jours de huit heures et demie ; le férié payé reste une journée moyenne : 50 h 30 à 4,500 DT.
    await expect.poll(async () => net(await p.locator('#ls-g .ls-nm', { hasText: 'Samia Ben Amor' }).locator('xpath=following-sibling::*[contains(@class,"ls-tt")][1]').innerText()), { timeout: 10_000 }).toBe('42 h 30 50,5 h payées 227,250 DT');
    expect(await fen.count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
