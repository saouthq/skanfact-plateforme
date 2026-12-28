// La Paie ne se contredit plus (1.390.464 ; constat fait avec Skander le 27/12/2026) :
//   - la pastille d'un onglet compte les lignes de la liste qu'il ouvre (« Aujourd'hui 17 » au-dessus de trois lignes) ;
//   - les absences notées au pointage sont dans la liste de l'année (« aucune absence » sous un solde qui en comptait trois) ;
//   - « Ce qui change » ne montre que ce qui change, « La journée » ne redit pas sous chaque nom le titre de son équipe ;
//   - « avant de déposer » ne se lit que là où une déclaration se prépare ;
//   - au téléphone, un bulletin, un solde de congés et une absence tiennent chacun sur une ligne.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { DECEMBRE, EQUIPES, GENS, monterBoutique } from './atelier-paie.ts';

const a = atelier('paie-464');
const TEL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const lignes = async (p: Page, s: string) => (await p.locator(s).allInnerTexts()).map(net);
const haut = async (p: Page, s: string) => (await p.locator(s).first().boundingBox())?.height ?? 999;

describe('la Paie ne se contredit plus (1.390.464)', () => {
  it('la pastille d\'un onglet compte les lignes de sa liste', async () => {
    // Trois fiches au même RIB (une ligne), un n° CNSS qui manque (une ligne), celui de l'entreprise (une ligne) : trois lignes, pas quatre.
    const meme = { iban: '08100123456789012359' };
    const e = await monterBoutique(a, 'compte', { fiches: { sa: meme, ri: meme, no: meme, in: { cnss: '' } } });
    const v = await e.paie('pointage');
    await expect.poll(() => lignes(v.p, '#p-traiter .apy-n > b'), { timeout: 15_000 }).toEqual(['Ines Gharbi : n° CNSS à demander', 'Le même RIB sur 3 fiches', 'N° CNSS employeur manquant']);
    const pastille = v.p.locator('#p-tabs [data-af="pointage"]');
    expect([await v.lu('#p-traiter .apy-t'), net(await pastille.innerText()), await pastille.getAttribute('title')]).toEqual(['À ne pas oublier 3 choses qui attendent un geste', '3', '3 choses à ne pas oublier']);
    // Une chose remise à plus tard quitte la liste et la pastille ensemble.
    await v.p.locator('#p-traiter li', { hasText: 'Ines Gharbi' }).getByRole('button', { name: /^Plus tard/ }).click();
    await expect.poll(async () => [(await lignes(v.p, '#p-traiter .apy-n > b')).length, net(await pastille.innerText())]).toEqual([2, '2']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('une absence notée au pointage est dans la liste de l\'année, et ouvre son mois', async () => {
    const e = await monterBoutique(a, 'absences', { feuilles: [...DECEMBRE, { id: 't-no', employeeId: 'no', year: 2026, month: 10, jours: { 20: 'D' } }],
      objets: [['leaves', { id: 'l1', employeeId: 'le', kind: 'conges', from: '2026-11-09', to: '2026-11-13', statut: 'accepte', paid: true, note: 'mariage de sa sœur' }]] });
    const v = await e.paie('pointage', 'conges'), { p } = v;
    await expect.poll(() => lignes(p, '#cg-annee tbody tr'), { timeout: 15_000 }).toEqual([
      'Yassine Dridi Arrêt maladie 15/12/2026 15/12/2026 1 payée notée au pointage', 'Karim Belhaj Absence sans solde 03/12/2026 04/12/2026 2 retirée du salaire notée au pointage',
      'Leila Ferchichi Congé payé 09/11/2026 13/11/2026 5 payée mariage de sa sœur', 'Nour Mansouri Demi-journée sans solde 20/10/2026 20/10/2026 0,5 pas retenue : à régulariser notée au pointage']);
    expect(await v.lu('#cg-annee .pa-carte-t')).toBe('Congés et absences de 2026 4 lignes, les plus récentes d\'abord');
    // Le solde et la liste disent la même chose.
    expect(await v.lu('#p-compteurs tr[data-eid="ka"]')).toBe('KB Karim Belhaj 18 j — 18 j 2 j');
    // Celle qu'on a saisie s'ouvre dans sa fenêtre ; celle du pointage sur le mois du salarié, où elle se change.
    await p.locator('#cg-annee tr', { hasText: 'Leila' }).click();
    await p.locator('.modal').waitFor(); await p.keyboard.press('Escape');
    await p.locator('#cg-annee tr', { hasText: 'Nour' }).focus(); await p.keyboard.press('Enter');
    await expect.poll(async () => [await p.locator('#p-mois [aria-pressed="true"]').getAttribute('data-p-mois'), net(await p.locator('#p-body').innerText()).includes('Nour Mansouri')], { timeout: 10_000 }).toEqual(['10', true]);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
    // Rien de noté, rien de saisi : la carte le dit.
    const f = await monterBoutique(a, 'sans-absence', { feuilles: [], mois: [11] }), w = await f.paie('pointage', 'conges');
    expect(await w.lu('#cg-annee')).toBe('Congés et absences de 2026 Aucun congé ni absence cette année. Une absence non payée se retire toute seule du bulletin du mois concerné.');
    await w.cx.close();
  }, 180_000);

  it('« Ce qui change » ne montre que ce qui change ; les autres tiennent sur une ligne, qui s\'ouvre', async () => {
    const e = await monterBoutique(a, 'change'), v = await e.paie('bulletins', 'pointage'), { p } = v;
    const vus = async () => (await p.locator('#pt-exc [data-pt-son]:visible .ptj-n > b').allInnerTexts()).map(net);
    await expect.poll(vus, { timeout: 15_000 }).toEqual(['Karim Belhaj', 'Yassine Dridi']);
    expect(await v.lu('#pt-exc > .ptj-ex')).toBe('KB Karim Belhaj La boutique absent 2 jours les 03 et 04/12 − 80,770 DT 1 retard · 20 min le 10/12 pas retenus 24 j payés YD Yassine Dridi Dépôt et livraison malade 1 jour le 15/12 certificat + 6 h sup à +25 % + 41,466 DT 26 j payés');
    expect(await v.lu('#pt-memes > summary')).toBe('7 salariés présents, à leurs horaires : rien ne change Ahmed Jlassi, Ines Gharbi, Leila Ferchichi et 4 autres · 26 j payés chacun');
    // Ouvert, il montre chacun ; on va voir le mois de l'un d'eux, on revient : il est resté ouvert.
    await p.locator('#pt-memes > summary').click();
    await expect.poll(async () => (await vus()).length).toBe(9);
    await p.locator('#pt-memes [data-pt-son="no"]').click();
    await expect.poll(async () => net(await p.locator('#p-body').innerText())).toContain('Nour Mansouri');
    await v.aller('bulletins', 'pointage');
    await expect.poll(async () => (await vus()).length, { timeout: 10_000 }).toBe(9);
    // Une plage de nuit pas réglée n'a rien à compter : pas de ligne qui ne porte qu'un tiret.
    expect(await lignes(p, '#pt-compteurs tr td:first-child')).toEqual(['Heures sup de 2026, Yassine Dridi', 'Retards du mois']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
    // Personne d'absent : une seule ligne, au singulier s'il est seul.
    const f = await monterBoutique(a, 'seul', { gens: GENS.slice(0, 1), feuilles: [], mois: [11] }), w = await f.paie('bulletins', 'pointage');
    await expect.poll(() => w.lu('#pt-exc'), { timeout: 15_000 }).toBe('Ce qui change en décembre rien pour l\'instant Vue grille 1 salarié présent, à ses horaires : rien ne change Ahmed Jlassi · 26 j payés');
    await w.cx.close();
  }, 180_000);

  it('« La journée » ne redit pas sous chaque nom ce que dit le titre de son équipe', async () => {
    // Le dépôt pointe à la pointeuse ; Rim, au bureau, a ce lundi des horaires posés dans « La semaine ».
    const equipes = EQUIPES.map((q) => (q.id === 'q2' ? { ...q, pointe: 'pointeuse' } : q));
    const e = await monterBoutique(a, 'jour', { regles: { equipes, horaires: [{ id: 'S', nom: 'Soir', plages: [['14:00', '21:00']], pause: 0, couleur: 'i' }] },
      feuilles: [{ id: 't-ri', employeeId: 'ri', year: 2026, month: 12, jours: {}, hs: {}, prevu: { 28: ['S'] } }] });
    const v = await e.paie('pointage'), { p } = v, sous = async (id: string) => net(await p.locator(`#ptj [data-ptj-e="${id}"] .ptj-n`).innerText());
    await p.locator('#ptj .ptj-l').first().waitFor({ timeout: 15_000 });
    expect(await lignes(p, '#ptj .ptj-eq-t')).toEqual(['La boutique 09:00 – 18:00 · à la main', 'Dépôt et livraison 08:00 – 17:00 · la pointeuse : aucun badge importé', 'Bureau 08:30 – 17:30 · à la main']);
    expect([await sous('ah'), await sous('no'), await sous('mo')]).toEqual(['Ahmed Jlassi Vendeur', 'Nour Mansouri Caissière', 'Mourad Trabelsi Magasinier']);
    // Ce qui diffère du titre se dit : un horaire de ce jour-là, des badges qu'on attend encore.
    expect([await sous('ri'), await sous('le')]).toEqual(['Rim Bouazizi Soir · 14:00 – 21:00', 'Leila Ferchichi Comptable']);
    expect([await lignes(p, '#ptj [data-ptj-e="mo"] .ptj-bad'), await p.locator('#ptj [data-ptj-e="ah"] .ptj-bad').count()]).toEqual([['badges pas encore lus'], 0]);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('le résumé de la journée compte juste : un seul de plus est « 1 autre »', async () => {
    const jours = (id: string): Obj => ({ id: `t-${id}`, employeeId: id, year: 2026, month: 12, jours: { 28: 'A' }, hs: {} });
    const e = await monterBoutique(a, 'resume', { feuilles: ['ah', 'in', 'ka', 'no'].map(jours) }), v = await e.paie('pointage');
    await expect.poll(() => v.lu('#ptj-pied .ptj-resume'), { timeout: 15_000 }).toBe('5 là · Ahmed : absent · Ines : absent · Karim : absent · et 1 autre');
    await v.cx.close();
  }, 120_000);

  it('« avant de déposer » ne se lit que sur « Déclarer », et la fin de l\'année suit le calendrier', async () => {
    const e = await monterBoutique(a, 'deposer'), v = await e.paie('bulletins', 'pointage'), { p } = v, phrase = () => v.lu('#montrer-comptable');
    await expect.poll(phrase, { timeout: 15_000 }).toBe('Montre cette page à ton comptable.');
    await v.aller('bulletins', 'declarations');
    await expect.poll(phrase, { timeout: 10_000 }).toBe('Montre cette page à ton comptable avant de déposer.');
    await v.aller('pointage', 'conges');
    await expect.poll(phrase, { timeout: 10_000 }).toBe('Montre cette page à ton comptable.');
    // Décembre, puis janvier, puis avril.
    await p.locator('#p-mois [data-p-mois=""]').click();
    await expect.poll(() => lignes(p, '#p-fa .pa-fa-q'), { timeout: 10_000 }).toEqual(['DÉCEMBRE', 'DÉCEMBRE', 'DÉCEMBRE', 'JANVIER', 'AVANT LE 30/04/2027']);
    expect(await lignes(p, '#p-fa .pa-n > b')).toEqual(['Prime de fin d\'année', 'Régularisation de l\'impôt', 'Les congés qui restent', 'Attestations de salaires 2026', 'Déclaration annuelle d\'employeur']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('au téléphone, un bulletin, un solde de congés et une absence tiennent sur une ligne', async () => {
    const e = await monterBoutique(a, 'tel'), v = await e.paie('bulletins', 'bulletins', TEL), { p } = v;
    await p.locator('#p-mois [data-p-mois="11"]').click(); await v.aller('bulletins', 'bulletins');
    await p.locator('#p-bulletins tr[data-bul]').first().waitFor({ timeout: 15_000 });
    // Son nom, son net, ses gestes : rien d'autre à l'écran, et le tout sous une hauteur de pouce et demi.
    await expect.poll(() => lignes(p, '#p-bulletins tr[data-bul="p-ah-11"] td:visible')).toEqual(['AJ Ahmed Jlassi Vendeur', '911,340', 'Actions']);
    expect(await haut(p, '#p-bulletins tr[data-bul="p-ah-11"]')).toBeLessThan(76);
    const boite = async (s: string) => { const b = await p.locator(`#p-bulletins tr[data-bul="p-ah-11"] ${s}`).boundingBox(); return b ? [Math.round(b.y + b.height / 2), b.x + b.width] as const : [0, 999] as const; };
    const [nom, net1, menu] = [await boite('td.cl'), await boite('td.r:visible'), await boite('.row-menu-btn')];
    expect([Math.abs(nom[0] - net1[0]) < 8, Math.abs(menu[0] - net1[0]) < 8, menu[1] <= 376]).toEqual([true, true, true]);
    // Toucher la ligne ouvre le bulletin ; « ⋯ » garde ses gestes.
    await p.locator('#p-bulletins tr[data-bul="p-ah-11"] .row-menu-btn').tap();
    await expect.poll(async () => net(await p.locator('.row-menu').last().innerText().catch(() => ''))).toContain('Exporter le bulletin en PDF');
    await p.keyboard.press('Escape');
    await p.locator('#p-bulletins tr[data-bul="p-ah-11"] td.cl').tap();
    await expect.poll(async () => net(await p.locator('.modal').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Ahmed Jlassi');
    await p.keyboard.press('Escape');
    await v.aller('pointage', 'conges');
    await expect.poll(() => lignes(p, '#p-compteurs tr[data-eid="ka"] td:visible'), { timeout: 10_000 }).toEqual(['KB Karim Belhaj acquis 18 j · pris 0 j · 2 j sans solde', '18 j']);
    expect(await haut(p, '#p-compteurs tr[data-eid="ka"]')).toBeLessThan(70);
    expect(await lignes(p, '#cg-annee tr[data-note^="ka"] td:visible')).toEqual(['Karim Belhaj Absence sans solde, du 03/12/2026 au 04/12/2026', '2', 'retirée du salaire', 'notée au pointage']);
    expect(await haut(p, '#cg-annee tr[data-note^="ka"]')).toBeLessThan(90);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
    // À l'ordinateur, la ligne garde ses colonnes : ce qui les résume au téléphone ne s'y lit pas.
    const w = await e.paie('pointage', 'conges');
    await expect.poll(() => w.lu('#p-compteurs tr[data-eid="ka"]'), { timeout: 15_000 }).toBe('KB Karim Belhaj 18 j — 18 j 2 j');
    await w.cx.close();
  }, 180_000);
});
