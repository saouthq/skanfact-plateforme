// 1.390.458 — « La semaine » sur un ordinateur (docs/paie.md, « La semaine »), avec les règles arrêtées par Skander le 28/12/2026 :
//   - toucher un horaire posé l'OUVRE ; il ne part que par « Retirer », et « Annuler » le remet ;
//   - à la souris on glisse, ou on peint ; le trait ne remplit que les cases vides ; une case prise demande ;
//   - ce qui s'est passé autrement se note dans la case, et sa paie se lit avant d'enregistrer ;
//   - toucher à côté d'une fenêtre changée ne perd rien.
import { describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { court, jj, LUNDI, monter, plus, semaine } from './atelier-semaine.ts';

const a = atelier('semaine-souris-1390-458');
const D = plus(LUNDI, -7), S = plus(LUNDI, 7), j = (z: number) => plus(S, z), h = (z: number) => plus(D, z);
const SEMAINE_CHOKRI = 'Midi 11 – 15 h Soir 18:30 – 23 h';

describe('la semaine à la souris (1.390.458)', () => {
  it('une case vide se remplit d\'un geste, un horaire posé s\'ouvre et ne part que par « Retirer » ; annuler, puis refaire', async () => {
    const e = await monter(a, 'poser');
    const { p, attendre, la, fen, toast, erreurs, photo } = await e.ouvrir();
    await p.locator('#ls-suiv').click();
    // Une semaine vide le dit, et ne propose de recopier que s'il y a quoi recopier.
    expect(net(await p.locator('#ls .ls-vide').innerText())).toBe('Rien de prévu cette semaine Pose les horaires de chacun : une case, un horaire. Remplir à la main');
    await p.locator('#ls [data-main]').click();
    // Une case : quels jours, puis quel horaire. Le geste pose et ferme.
    await la('am', j(0)).click();
    await fen.waitFor();
    for (const z of [1, 2]) await fen.locator(`[data-aussi="${j(z)}"]`).click();
    expect(net(await fen.innerText())).toContain('Quel horaire pour ces 3 jours ?');
    await fen.locator('[data-po="M"]').click();
    for (const z of [0, 1, 2]) await attendre('am', j(z), 'Midi 11 – 15 h');
    expect(await toast()).toContain('Amel : « Midi » 3 jours.');
    // Le même horaire touché de nouveau : il s'ouvre, il reste.
    await la('am', j(1)).locator('[data-b]').click();
    await fen.waitFor();
    expect(net(await fen.locator('.ls-q').innerText())).toBe(`AR Amel Riahi ${court(j(1)).replace(/^./, (c) => c.toUpperCase())} ${new Date(`${j(1)}T00:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' })} · prévu`);
    await photo('ouvert');
    await fen.locator('[data-non]').click();
    await attendre('am', j(1), 'Midi 11 – 15 h');
    // « Retirer » l'enlève, « Annuler » le remet, « Refaire » l'enlève de nouveau.
    await la('am', j(1)).locator('[data-b]').click();
    await fen.locator('[data-ret]').click();
    await attendre('am', j(1), 'Repos');
    expect(await toast()).toContain(`Amel : « Midi » retiré ${court(j(1))}.`);
    await expect.poll(async () => (await e.jour('am', j(1))).prevu, { timeout: 10_000 }).toBeUndefined();
    await p.locator('#ls-annuler').click();
    await attendre('am', j(1), 'Midi 11 – 15 h');
    expect(await toast()).toContain(`Annulé : Amel : « Midi » retiré ${court(j(1))}.`);
    await p.locator('#toast button', { hasText: 'Refaire' }).click();
    await attendre('am', j(1), 'Repos');
    await p.keyboard.press('Control+z');
    await attendre('am', j(1), 'Midi 11 – 15 h');
    await expect.poll(() => e.prevus('am', S), { timeout: 10_000 }).toEqual([['M'], ['M'], ['M'], undefined, undefined, undefined, undefined]);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('glisser, peindre, et ce que demande une case déjà prise', async () => {
    const e = await monter(a, 'glisser', { poses: { ch: semaine(S, [['M'], [], [], [], [], [], []]), ho: semaine(S, [['S'], [], [], [], [], [], []]) } });
    const { p, attendre, la, fen, toast, glisser, erreurs, photo } = await e.ouvrir();
    await p.locator('#ls-suiv').click();
    const puce = (q: string) => p.locator(`#ls .ls-pu[data-q="${q}"]`);
    // Glisser un horaire de la barre sur une case.
    await glisser(puce('S'), la('am', j(3)));
    await attendre('am', j(3), 'Soir 18:30 – 23 h');
    // Glisser un horaire posé vers une case vide : il change de place.
    await glisser(la('am', j(3)).locator('[data-b]'), la('ta', j(4)));
    await attendre('am', j(3), 'Repos'); await attendre('ta', j(4), 'Soir 18:30 – 23 h');
    expect(await toast()).toContain(`« Soir » déplacé : Tarek, ${court(j(4))}.`);
    // Peindre : les cases vides se remplissent, celle qui est prise ne bouge pas, et leur nombre se dit.
    await puce('S').click();
    expect(net(await p.locator('#ls-aide').innerText())).toContain('Clique ou glisse sur les cases vides pour poser « Soir ».');
    await glisser(la('ch', j(0)), la('ch', j(1)), la('ch', j(2)), la('ch', j(3)));
    expect(await toast()).toContain('« Soir » posé sur 3 cases. 1 case déjà prise n\'a pas bougé.');
    await attendre('ch', j(0), 'Midi 11 – 15 h');
    for (const z of [1, 2, 3]) await attendre('ch', j(z), 'Soir 18:30 – 23 h');
    // Un horaire choisi, puis une case déjà prise : elle s'ouvre, rien ne s'efface, et l'horaire se repose (ce qui surprenait Skander).
    await la('ho', j(0)).locator('[data-b]').click();
    await fen.waitFor();
    expect(await puce('S').getAttribute('aria-pressed')).toBe('false');
    await fen.locator('[data-non]').click();
    await attendre('ho', j(0), 'Soir 18:30 – 23 h');
    // Sur une case prise, on demande : ajouter.
    await glisser(puce('S'), la('ch', j(0)));
    await fen.waitFor();
    expect(net(await fen.innerText())).toContain('a déjà « Midi » Ajouter « Soir » Chokri fait les deux ce jour-là. Remplacer « Midi » Chokri ne fait plus que « Soir » ce jour-là. Ne rien changer');
    await photo('case-prise');
    await fen.locator('[data-pl="a"]').click();
    await attendre('ch', j(0), SEMAINE_CHOKRI);
    // Échanger deux personnes.
    await puce('M').click(); await la('am', j(5)).click(); await p.locator('#ls-aide [data-fin]').click();
    await puce('S').click(); await la('ta', j(5)).click(); await p.keyboard.press('Escape');
    expect(await p.locator('#ls-aide').count()).toBe(0);
    await glisser(la('am', j(5)).locator('[data-b]'), la('ta', j(5)));
    await fen.waitFor();
    expect(net(await fen.innerText())).toContain('Échanger Amel prend « Soir », Tarek prend « Midi ».');
    await fen.locator('[data-pl="e"]').click();
    await attendre('am', j(5), 'Soir 18:30 – 23 h'); await attendre('ta', j(5), 'Midi 11 – 15 h');
    // Tout est au serveur.
    await expect.poll(() => e.prevus('ch', S), { timeout: 10_000 }).toEqual([['M', 'S'], ['S'], ['S'], ['S'], [], [], []]);
    expect((await e.jour('am', j(5))).prevu).toEqual(['S']);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('ce qui s\'est passé se note dans la case, sa paie se lit avant, et toucher à côté ne perd rien', async () => {
    const e = await monter(a, 'noter', { poses: { ho: semaine(D, [['S'], ['S'], ['S'], ['S'], ['S'], ['S'], []]), ch: semaine(D, [['M', 'S'], [], [], [], [], [], []]) } });
    const { p, attendre, la, fen, toast, erreurs, photo } = await e.ouvrir();
    await p.locator('#ls-prec').click();
    const paie = async () => net(await fen.locator('#ls-ef').innerText());
    // Pas venu : 1 000 DT sur 26 jours.
    await la('ho', h(0)).locator('[data-b]').click();
    expect(await paie()).toBe('Sur sa paie rien ne change 0,000 DT');
    await fen.locator('[data-sw]').click();
    expect(await paie()).toBe('Sur sa paie une absence, pas payée − 38,462 DT');
    // Toucher à côté : rien ne se perd, la fenêtre le dit.
    await p.mouse.click(700, 880);
    expect(net(await fen.locator('.ls-rap').innerText())).toBe('Tu as changé quelque chose : enregistre, ou annule.');
    await p.keyboard.press('Escape');
    await fen.waitFor();
    // Ses boutons restent à l'écran, même quand la fenêtre a grandi.
    const bas = await fen.evaluate((x) => x.getBoundingClientRect().bottom - innerHeight);
    expect(bas).toBeLessThan(0);
    await photo('rappel');
    await fen.locator('[data-oui]').click();
    await attendre('ho', h(0), 'Pas venu Soir');
    expect((await e.jour('ho', h(0))).fait ?? 'pas encore').toBeDefined();
    await expect.poll(() => e.jour('ho', h(0)), { timeout: 10_000 }).toMatchObject({ fait: { S: { absent: true } } });
    // Resté jusqu'à 1 h du matin : deux heures de plus, à +25 %. L'heure se tape « 1 » ou « 1h » : elle se lit 01:00.
    await la('ho', h(1)).locator('[data-b]').click();
    await fen.locator('#ls-a').fill('1h');
    await fen.locator('#ls-de').focus();
    expect(await fen.locator('#ls-a').inputValue()).toBe('01:00');
    expect(await paie()).toBe('Sur sa paie 2 h en plus à +25 % + 12,019 DT');
    // Une heure qui n'en est pas une se refuse en montrant la case.
    await fen.locator('#ls-a').fill('27');
    await fen.locator('[data-oui]').click();
    await fen.waitFor();
    expect(await toast()).toContain('Une heure s\'écrit comme 18:30.');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('ls-a');
    await fen.locator('#ls-a').fill('0100');
    await fen.locator('[data-oui]').click();
    await attendre('ho', h(1), 'Soir 18:30 – 1 h + 2 h');
    // Un congé : payé, et son solde baisse d'un jour.
    await la('ho', h(2)).locator('[data-b]').click();
    await fen.locator('[data-sw]').click(); await fen.locator('[data-k="conge"]').click();
    const reste = Number((/il lui reste ([\d,]+) j/.exec(await paie())?.[1] ?? '').replace(',', '.'));
    await fen.locator('[data-oui]').click();
    await attendre('ho', h(2), 'Congé Soir');
    await la('ho', h(3)).locator('[data-b]').click();
    await fen.locator('[data-sw]').click(); await fen.locator('[data-k="conge"]').click();
    expect(await paie()).toContain(`il lui reste ${String(reste - 1).replace('.', ',')} j`);
    await fen.locator('[data-non]').click();
    // Deux horaires le même jour, un seul manqué : une demi-journée (1 500 DT sur 26 jours, la moitié).
    await la('ch', h(0)).locator(`[data-b="ch|${h(0)}|S"]`).click();
    await fen.locator('[data-sw]').click();
    expect(await paie()).toBe('Sur sa paie un de ses horaires, pas payé − 28,846 DT');
    await fen.locator('[data-oui]').click();
    await attendre('ch', h(0), 'Midi 11 – 15 h Pas venu Soir');
    // Le total de la semaine dit la même chose.
    const total = async (nom: string) => net(await p.locator('#ls-g .ls-nm', { hasText: nom }).locator('xpath=following-sibling::*[contains(@class,"ls-tt")][1]').innerText());
    expect(await total('Houssem Dridi')).toBe('20 h + 2 h 1 absence 1 congé');
    expect(await total('Chokri Ben Salah')).toBe('4 h ½ j d\'absence');
    await photo('semaine-notee');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('des heures tapées se gardent quand on ajoute un horaire, ou qu\'on part régler leur prix', async () => {
    const e = await monter(a, 'tapees', { regles: { hsMaj1: 0 }, poses: { ho: semaine(D, [['S'], ['S'], [], [], [], [], []]) } });
    const { p, attendre, la, fen, toast, erreurs } = await e.ouvrir();
    await p.locator('#ls-prec').click();
    // « + Midi » juste après avoir tapé : une heure illisible se refuse d'abord, puis les deux gestes n'en font qu'un.
    await la('ho', h(0)).locator('[data-b]').click();
    await fen.locator('#ls-a').fill('27'); await fen.locator('[data-aj="M"]').click();
    expect(await toast()).toContain('Une heure s\'écrit comme 18:30.');
    await fen.locator('#ls-a').fill('00:00'); await fen.locator('[data-aj="M"]').click();
    await attendre('ho', h(0), 'Midi 11 – 15 h Soir 18:30 – 0 h + 1 h');
    expect(await toast()).toContain(`Houssem, ${court(h(0))} : 1 h en plus, et « Midi » en plus.`);
    await p.locator('#ls-annuler').click();
    await attendre('ho', h(0), 'Soir 18:30 – 23 h');
    // Ses heures en plus n'ont pas encore de prix : le lien y mène, l'heure tapée reste notée.
    await la('ho', h(1)).locator('[data-b]').click();
    expect(await fen.locator('#ls-maj').isVisible()).toBe(false);
    await fen.locator('#ls-a').fill('00:00');
    expect(net(await fen.locator('#ls-ef').innerText())).toBe('Sur sa paie 1 h en plus, pas encore payées 0,000 DT');
    await fen.locator('#ls-maj').click();
    await p.locator('#pt-h').waitFor({ timeout: 15_000 });
    await expect.poll(() => e.jour('ho', h(1)), { timeout: 10_000 }).toMatchObject({ prevu: ['S'], fait: { S: { a: '00:00' } } });
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('« Annuler » ne remet que ce geste : ce qu\'un autre poste a posé entre-temps dans le même mois reste', async () => {
    const e = await monter(a, 'postes');
    const { p, attendre, la, fen, erreurs } = await e.ouvrir();
    await p.locator('#ls-suiv').click(); await p.locator('#ls [data-main]').click();
    // Trois jours de la même semaine et du même mois.
    const memeMois = [0, 1, 2, 3, 4, 5, 6].map(j).filter((x, _, L) => x.slice(0, 7) === (L[3] ?? '').slice(0, 7)), [un, deux, trois] = memeMois as [string, string, string];
    const poser = async (iso: string, h2: string) => { await la('am', iso).click(); await fen.locator(`[data-po="${h2}"]`).click(); await expect.poll(async () => (await e.jour('am', iso)).prevu, { timeout: 10_000 }).toEqual([h2]); };
    await poser(un, 'M');
    // Un autre poste pose le deuxième jour, sur la même feuille du mois.
    const t = (await e.objet('timesheets', `pt-am-${un.slice(0, 7)}`)) as Obj;
    await e.changer('timesheets', t.cle as string, { prevu: { ...(t.contenu as Obj).prevu, [String(Number(deux.slice(8)))]: ['S'] } });
    await poser(trois, 'M');
    await attendre('am', deux, 'Soir 18:30 – 23 h');
    await p.locator('#ls-annuler').click();
    await attendre('am', trois, 'Repos');
    await expect.poll(async () => [(await e.jour('am', un)).prevu, (await e.jour('am', deux)).prevu, (await e.jour('am', trois)).prevu], { timeout: 10_000 }).toEqual([['M'], ['S'], undefined]);
    // Le premier geste avait créé la feuille : l'annuler garde le jour de l'autre poste.
    await p.locator('#ls-annuler').click();
    await expect.poll(async () => [(await e.jour('am', un)).prevu, (await e.jour('am', deux)).prevu], { timeout: 10_000 }).toEqual([undefined, ['S']]);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la semaine se valide d\'un geste, une journée se rouvre depuis sa case', async () => {
    const e = await monter(a, 'valider', { poses: { ho: semaine(D, [['S'], ['S'], [], [], [], [], []]), am: semaine(D, [['M'], [], ['M'], [], [], [], []]) } });
    const { p, la, fen, toast, erreurs } = await e.ouvrir();
    await p.locator('#ls-prec').click();
    const tete = async () => net(await p.locator('#ls-g .ls-tj').allInnerTexts().then((L) => L.join(' ')));
    // Trois jours où quelqu'un travaille : les quatre autres n'ont rien à valider.
    expect((await tete()).match(/à valider/g)).toHaveLength(3);
    await p.locator('#ls-valider').click();
    await expect.poll(async () => (await tete()).match(/(?<!à )validé/g)?.length, { timeout: 10_000 }).toBe(3);
    expect(await toast()).toContain('Semaine validée. Tu peux encore corriger jusqu\'aux bulletins.');
    expect(net(await p.locator('#ls .ls-validee').innerText())).toBe('Semaine validée');
    await expect.poll(async () => ((await e.objet('_racine', 'joursValides'))?.contenu as { iso: string }[] | undefined)?.filter((x) => x.iso >= D && x.iso < LUNDI).length, { timeout: 10_000 }).toBe(3);
    await la('ho', h(1)).locator('[data-b]').click();
    expect(net(await fen.innerText())).toContain('Cette journée est validée : elle ne se change plus sans être rouverte.');
    await fen.locator('[data-oui]').click();
    // Rouverte : la fenêtre de l'horaire s'ouvre, prête à corriger.
    await fen.locator('[data-sw]').waitFor();
    expect(await toast()).toContain(`Journée du ${jj(h(1))} rouverte.`);
    await fen.locator('[data-non]').click();
    expect((await tete()).match(/à valider/g)).toHaveLength(1);
    expect(net(await p.locator('#ls-valider').innerText())).toBe('Valider la semaine');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
