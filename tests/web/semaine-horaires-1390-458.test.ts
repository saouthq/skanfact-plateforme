// 1.390.458 — « La semaine » : ce qui se recopie, ce qui tourne, et les horaires eux-mêmes (docs/paie.md, « La semaine ») :
//   - « Recopier… » dit d'avance combien de cases déjà remplies il remplace ; une semaine se répète jusqu'à ce qu'on l'arrête ;
//   - trois équipes qui tournent, une garde de 24 heures et deux jours de repos se lisent sur ce qui est posé, et continuent ;
//   - un horaire change à partir d'un jour ; une période (Ramadan) prend sa place toute seule ; retiré, il reste où il est posé ;
//   - la première fois, des modèles ; l'image envoyée à l'équipe ne montre ni un salaire, ni qui est malade.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { jj, LUNDI, monter, plus, semaine } from './atelier-semaine.ts';

const a = atelier('semaine-horaires-1390-458');
const D = plus(LUNDI, -7), S = plus(LUNDI, 7), S2 = plus(LUNDI, 14), S3 = plus(LUNDI, 21);

describe('recopier, tourner, changer un horaire (1.390.458)', () => {
  it('« Recopier… » dit ce qu\'il remplace ; une semaine se répète, puis s\'arrête', async () => {
    const e = await monter(a, 'recopier', { poses: { am: { ...semaine(S, [['M'], ['M'], [], ['M'], ['M'], ['M'], []]), ...semaine(S2, [['S'], [], [], ['S'], [], [], []]) }, ch: semaine(S, [[], ['M', 'S'], ['S'], [], [], [], []]) } });
    const { p, attendre, dit, fen, toast, erreurs, photo } = await e.ouvrir();
    await p.locator('#ls-suiv').click();
    await p.locator('#ls-recopier').click();
    await fen.waitFor();
    expect(net(await fen.locator('[data-rec="suiv"]').innerText())).toMatch(/^Cette semaine, sur la suivante Du .+\. Remplace 2 cases déjà remplies\.$/);
    await photo('recopier');
    await fen.locator('[data-rec="suiv"]').click();
    expect(await toast()).toContain('Recopiée. Tu regardes maintenant la semaine suivante.');
    await attendre('am', S2, 'Midi 11 – 15 h'); await attendre('am', plus(S2, 1), 'Midi 11 – 15 h'); await attendre('ch', plus(S2, 1), 'Midi 11 – 15 h Soir 18:30 – 23 h');
    // « Annuler » rend la semaine d'après telle qu'elle était, pas vide.
    await p.locator('#ls-annuler').click();
    await attendre('am', S2, 'Soir 18:30 – 23 h'); await attendre('am', plus(S2, 1), 'Repos');
    // Toutes les suivantes : la troisième semaine se remplit sans rien poser jour par jour.
    await p.locator('#ls-prec').click();
    await p.locator('#ls-recopier').click();
    expect(net(await fen.locator('[data-rec="toutes"]').innerText())).toContain('Remplace 2 cases déjà remplies.');
    await fen.locator('[data-rec="toutes"]').click();
    await p.locator('#ls-suiv').click();
    await attendre('am', plus(S3, 5), 'Midi 11 – 15 h'); await attendre('ch', plus(S3, 2), 'Soir 18:30 – 23 h');
    expect(await dit('am', plus(S3, 2))).toBe('Repos');
    await expect.poll(async () => ((await e.objet('employees', 'am'))?.contenu as Obj).rythmes, { timeout: 10_000 }).toEqual([{ des: S2, jours: [['M'], ['M'], [], ['M'], ['M'], ['M'], []] }]);
    // Et elle s'arrête : à partir de la semaine d'après celle qu'on regarde, plus rien ne se remplit tout seul.
    await p.locator('#ls-recopier').click();
    expect(net(await fen.locator('[data-rec="arret"]').innerText())).toContain('plus rien ne se remplit tout seul.');
    await fen.locator('[data-rec="arret"]').click();
    await attendre('am', S3, 'Midi 11 – 15 h');
    await p.locator('#ls-suiv').click();
    expect(net(await p.locator('#ls .ls-vide').innerText())).toMatch(/^Rien de prévu cette semaine Repars de la semaine d'avant/);
    await p.locator('#ls [data-rec="avant"]').click();
    await attendre('am', plus(S3, 7), 'Midi 11 – 15 h');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('trois équipes tournent chaque lundi ; une garde de 24 heures sur trois jours continue sans fin', async () => {
    const H = [{ id: 'A', nom: 'Matin', plages: [['06:00', '14:00']], pause: 0, couleur: 'j' }, { id: 'B', nom: 'Après-midi', plages: [['14:00', '22:00']], pause: 0, couleur: 'v' }, { id: 'N', nom: 'Nuit', plages: [['22:00', '06:00']], pause: 0, couleur: 'i' }];
    const six = (h: string) => [[h], [h], [h], [h], [h], [h], []];
    const e = await monter(a, 'tourner', { gens: [['k1', 'Anis Trabelsi'], ['k2', 'Belgacem Ouni'], ['k3', 'Chedly Saidi']], regles: { horaires: H }, poses: { k1: semaine(S, six('A')), k2: semaine(S, six('B')), k3: semaine(S, six('N')) } });
    const v = await e.ouvrir(), { p, attendre, fen } = v;
    await p.locator('#ls-suiv').click();
    await p.locator('#ls-recopier').click();
    expect(net(await fen.locator('[data-rec="rot"]').innerText())).toBe('Ça tourne : matin, après-midi, nuit Chaque lundi, chacun prend l\'horaire suivant, jusqu\'à ce que tu changes.');
    await fen.locator('[data-rec="rot"]').click();
    await attendre('k1', S2, 'Après-midi 14 – 22 h'); await attendre('k2', S2, 'Nuit 22 – 6 h'); await attendre('k3', S2, 'Matin 6 – 14 h');
    await p.locator('#ls-suiv').click();
    await attendre('k1', plus(S3, 5), 'Nuit 22 – 6 h'); await attendre('k3', S3, 'Après-midi 14 – 22 h'); await attendre('k3', plus(S3, 6), 'Repos');
    await p.locator('#ls-suiv').click();
    await attendre('k1', plus(S3, 7), 'Matin 6 – 14 h');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();

    // Une garde de huit heures à huit heures : 24 heures d'un seul tenant, un jour sur trois.
    const G = (d: number) => Array.from({ length: 7 }, (_, z) => (z % 3 === d ? ['G'] : []));
    const g = await monter(a, 'garder', { gens: [['g1', 'Mongi Zouari'], ['g2', 'Naceur Ayari'], ['g3', 'Othman Karoui']], regles: { horaires: [{ id: 'G', nom: 'Garde', plages: [['08:00', '08:00']], pause: 0, couleur: 'i' }] }, poses: { g1: semaine(S, G(0)), g2: semaine(S, G(1)), g3: semaine(S, G(2)) } });
    const w = await g.ouvrir(), q = w.p;
    await q.locator('#ls-suiv').click();
    await w.attendre('g1', S, 'Garde 8 – 8 h');
    expect(net(await q.locator('#ls-g .ls-tt').first().innerText())).toBe('72 h');
    await q.locator('#ls-recopier').click();
    expect(net(await w.fen.locator('[data-rec="rythme"]').innerText())).toBe('Continuer le rythme : 1 jour de travail, 2 jours de repos Sans jamais s\'arrêter, jusqu\'à ce que tu changes.');
    await w.fen.locator('[data-rec="rythme"]').click();
    // Mongi a gardé lundi, jeudi et dimanche : le tour suivant tombe mercredi, puis samedi.
    expect(await Promise.all([0, 1, 2, 3, 4, 5, 6].map((z) => w.dit('g1', plus(S2, z))))).toEqual(['Repos', 'Repos', 'Garde 8 – 8 h', 'Repos', 'Repos', 'Garde 8 – 8 h', 'Repos']);
    expect(w.erreurs).toEqual([]);
  }, 150_000);

  it('un horaire change à partir d\'un jour, une période prend sa place, et retiré il reste où il est posé', async () => {
    const e = await monter(a, 'horaire', { poses: { am: { ...semaine(D, [['M'], [], [], [], [], [], []]), ...semaine(S, [['M'], ['M'], [], [], [], [], []]), ...semaine(S2, [['M'], [], [], [], [], [], []]) } } });
    const { p, attendre, fen, toast, erreurs, photo } = await e.ouvrir();
    const date = async (n: string, iso: string) => { const t = fen.locator(`.datefield:has([name="${n}"]) .d-txt`); await t.fill(`${jj(iso)}/${iso.slice(0, 4)}`); await t.blur(); };
    // Choisi dans la rangée, il se change ; ses nouvelles heures valent à partir du jour qu'on dit.
    const ouvrir = async () => { await p.locator('#ls .ls-pu[data-q="M"]').click(); await p.locator('#ls-aide [data-mod]').click(); await fen.locator('form').waitFor(); };
    await p.locator('#ls-suiv').click();
    await ouvrir();
    await fen.locator('[name=de]').fill('12'); await fen.locator('[name=a]').fill('16h30');
    await date('des', S);
    await photo('changer');
    await fen.locator('[data-oui]').click();
    expect(await toast()).toContain(`« Midi » est changé à partir du ${jj(S)}.`);
    await attendre('am', S, 'Midi 12 – 16:30 h');
    await p.locator('#ls-prec').click(); await p.locator('#ls-prec').click();
    await attendre('am', D, 'Midi 11 – 15 h');
    await expect.poll(async () => ((await e.reglages()).horaires as Obj[])[0], { timeout: 10_000 }).toMatchObject({ plages: [['12:00', '16:30']], avant: [{ jusqua: plus(S, -1), plages: [['11:00', '15:00']], pause: 0 }] });
    // Une période, à la place de « Midi » : elle s'applique toute seule, rien n'est à reposer.
    await p.locator('#ls-suiv').click(); await p.locator('#ls-suiv').click();
    await p.locator('#ls [data-nv]').click();
    await fen.locator('[data-oui]').click();
    expect(await toast()).toContain('Donne-lui un nom, par exemple « Matin ».');
    await fen.locator('[name=nom]').fill('Ramadan');
    await fen.locator('[name=de]').fill('9'); await fen.locator('[name=a]').fill('14');
    await fen.locator('[name=periode]').check();
    await date('du', S2); await date('au', plus(S2, 6));
    await fen.locator('[name=remplace]').selectOption('M');
    await fen.locator('[data-oui]').click();
    await attendre('am', S, 'Midi 12 – 16:30 h');
    // Elle se voit dans la rangée, avec ses jours, et ne se pose pas.
    expect(net(await p.locator('#ls .ls-per').innerText())).toBe(`Ramadan du ${jj(S2)} au ${jj(plus(S2, 6))}`);
    await p.locator('#ls-suiv').click();
    await attendre('am', S2, 'Ramadan 9 – 14 h');
    expect((await e.jour('am', S2)).prevu).toEqual(['M']);
    // Retirer « Midi » : il ne se propose plus, les jours où il est posé le gardent.
    await p.locator('#ls-prec').click();
    await ouvrir();
    await fen.locator('[data-sup]').click();
    const question = p.locator('.modal', { hasText: 'Retirer « Midi » ?' });
    expect(net(await question.innerText())).toContain('Il est posé sur 4 jours : ces jours le gardent, avec ses heures. Il ne se propose plus.');
    await question.getByRole('button', { name: 'Retirer cet horaire' }).click();
    await expect.poll(() => p.locator('#ls .ls-pu[data-q="M"]').count(), { timeout: 10_000 }).toBe(0);
    await attendre('am', S, 'Midi 12 – 16:30 h');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la première fois, un modèle met les horaires ; « Bureau » remplit les semaines tout seul', async () => {
    const sans: Obj = { horaires: undefined, auPlanning: undefined, semaineReglee: undefined, offDays: [0] };
    const e = await monter(a, 'modele', { regles: sans });
    const { p, attendre, toast, erreurs, photo } = await e.ouvrir();
    await p.locator('#ls .ls-modeles').waitFor();
    expect(await p.locator('#ls [data-modele] b').allInnerTexts()).toEqual(['Restaurant, café', 'Équipes qui tournent', 'Bureau', 'Chantiers', 'Boutique', 'Gardiennage']);
    await photo('modeles');
    await p.locator('#ls [data-modele="resto"]').click();
    expect(await toast()).toContain('« Restaurant, café » : tes horaires sont prêts. Pose-les dans la semaine.');
    expect(net(await p.locator('#ls .ls-vide').innerText())).toContain('Rien de prévu cette semaine');
    // On s'est trompé : « Annuler » rend la question.
    await p.locator('#ls-annuler').click();
    await p.locator('#ls [data-modele="bureau"]').click();
    await p.locator('#ls-suiv').click();
    for (const z of [0, 4]) await attendre('am', plus(S, z), 'Journée 8 – 17 h');
    await attendre('am', plus(S, 5), 'Matinée 8 – 12 h'); await attendre('am', plus(S, 6), 'Repos');
    // Une heure de pause pas comptée du lundi au vendredi : 5 × 8 h + 4 h.
    expect(net(await p.locator('#ls-g .ls-tt').first().innerText())).toBe('44 h');
    await p.reload();
    await p.locator('#p-tabs [data-tab="pointage"]').click(); await p.locator('#p-sous [data-sous="pt-semaine"]').click();
    await p.locator('#ls .ls-barre').waitFor();
    expect(await p.locator('#ls .ls-modeles').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la visite guidée mène d\'un écran neuf à un horaire posé, à la souris comme au doigt', async () => {
    for (const tel of [false, true]) {
      const e = await monter(a, `visite${tel ? 'tel' : ''}`, { regles: { horaires: undefined, auPlanning: undefined, semaineReglee: undefined, offDays: [0] } });
      const { p, erreurs, photo, cx } = await e.ouvrir(tel ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {});
      await p.evaluate(() => { location.hash = '#/guide'; });
      const carte = p.locator('[data-visite="semaine"]').first();
      await carte.waitFor({ timeout: 15_000 });
      await carte.click();
      const bulle = p.locator('#visite-bulle'), dit = () => bulle.innerText().then(net).catch(() => ''), vus: string[] = [];
      const etape = async (titre: string) => { await expect.poll(dit, { timeout: 15_000, message: `${tel ? 'téléphone' : 'ordinateur'} : ${titre}` }).toContain(titre); vus.push(titre); };
      await etape('Une ligne par personne, une case par jour.'); await bulle.locator('.vb-suiv').click();
      await etape('Ce qui te ressemble'); await photo(`visite-${tel ? 'tel-' : ''}modeles`); await p.locator('#ls [data-modele="resto"]').click();
      await etape('Une semaine vide'); await p.locator('#ls [data-main]').click();
      await etape('Une case'); await photo(`visite-${tel ? 'tel-' : ''}case`); await p.locator('#ls [data-r]').first().click();
      await etape('Quel horaire ?'); await photo(`visite-${tel ? 'tel-' : ''}horaire`); await p.locator('.ls-fen [data-po]').first().click();
      await etape('Tu sais préparer une semaine');
      expect(await p.locator('#ls [data-b]').count()).toBe(1);
      expect(vus).toHaveLength(6);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 150_000);

  it('l\'équipe reçoit une image et une feuille, sans salaire ni maladie ; quarante personnes se rangent par équipe et se cherchent', async () => {
    const eq = [{ id: 'cu', nom: 'La cuisine', debut: '', fin: '', jours: [0, 1, 2, 3, 4, 5, 6], auPlanning: true, pointe: 'main' }, { id: 'sa', nom: 'La salle', debut: '', fin: '', jours: [0, 1, 2, 3, 4, 5, 6], auPlanning: true, pointe: 'main' }];
    const gens = Array.from({ length: 40 }, (_, i) => [`q${i}`, `Personne ${String.fromCharCode(65 + (i % 26))}${i} Ben Ali`, { equipeId: i < 12 ? 'cu' : i < 30 ? 'sa' : '', ...(i === 39 ? { payeAu: 'jour', taux: 50 } : {}) }] as [string, string, Obj]);
    const e = await monter(a, 'partager', { gens, regles: { equipes: eq }, poses: Object.fromEntries(gens.map(([id], i) => [id, semaine(D, Array.from({ length: 7 }, (_, z) => ((i + z) % 6 ? ['M'] : [])))])) });
    const { p, la, fen, toast, erreurs, photo } = await e.ouvrir();
    await p.locator('#ls-prec').click();
    expect(await p.locator('#ls-g .ls-eq').allInnerTexts()).toEqual(['La cuisine', 'La salle', 'Sans équipe']);
    // Payé à la journée : ce que sa semaine lui fait gagner, à côté de ses heures.
    expect(net(await p.locator('#ls-g .ls-nm', { hasText: 'Personne N39' }).innerText())).toContain('50 DT par jour');
    expect(net(await p.locator('#ls-g .ls-tt').last().innerText())).toBe('24 h 6 j payés 300,000 DT');
    await p.locator('#ls-cherche').fill('n39');
    await expect.poll(() => p.locator('#ls-g .ls-nm').count()).toBe(1);
    await p.locator('#ls-cherche').fill('');
    // Un malade : l'image et la feuille disent « Absent ».
    await la('q0', plus(D, 1)).locator('[data-b]').click();
    await fen.locator('[data-sw]').click(); await fen.locator('[data-k="malade"]').click(); await fen.locator('[data-oui]').click();
    await p.locator('#ls-partager').click();
    await fen.locator('canvas').waitFor();
    await photo('partager');
    const [image] = await Promise.all([p.waitForEvent('download'), fen.locator('[data-image]').click()]);
    expect(image.suggestedFilename()).toBe(`Planning_${D}.png`);
    expect(fs.readFileSync(await image.path()).subarray(1, 4).toString()).toBe('PNG');
    expect(await toast()).toContain('Image enregistrée : envoie-la à ton équipe, par WhatsApp par exemple.');
    await fen.locator('[data-impr]').click();
    const feuille = p.frameLocator('iframe').first().locator('body');
    await expect.poll(async () => net(await feuille.innerText()), { timeout: 10_000 }).toContain('Planning du');
    const texte = net(await feuille.innerText());
    expect(texte).toContain('Personne A0 Ben Ali'); expect(texte).toContain('Absent');
    expect(texte).not.toMatch(/Malade|DT|salaire/);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
