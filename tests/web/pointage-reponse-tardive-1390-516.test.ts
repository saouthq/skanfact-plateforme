// (01/01/2027 ; docs/paie.md, « Le pointage au Cabinet ») La réponse d'un geste lancé avant (« Préparer les bulletins ») arrive pendant qu'on pointe. Elle
// portait la feuille d'avant : l'absence disparaissait de la grille, le bulletin partait sur le mauvais nombre de jours, et la case suivante renvoyait au
// serveur une feuille sans la première. Vu la nuit du 1er janvier sur GitHub. Les réponses sont retenues exprès, et rendues quand l'essai le dit :
//   - une réponse lue avant l'absence n'efface rien, qu'elle arrive avant ou après l'enregistrement ; une feuille neuve non plus ;
//   - ce que le client change ensuite l'emporte ; une case refusée ne reste pas à la place de la sienne.
// Novembre 2026, lu le 27 : vingt-cinq jours de travail.
import type { Page, Request } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORDINATEUR, monterTelephone, net } from './outils-telephone.ts';

let t: Awaited<ReturnType<typeof monterTelephone>>;
beforeAll(async () => { t = await monterTelephone('pointage-tardif'); }, 180_000);
afterAll(async () => { await t?.fermer(); });

type Objet = { collection: string; cle: string; rang: number | null; revision: number; contenu: Record<string, unknown> };
const fiche = (id: string, name: string, plus: Record<string, unknown>) => ['employees', { id, name, hireDate: '2025-03-10', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', position: 'Ouvrier', primes: [], ...plus }] as [string, Record<string, unknown>];

// Un client sur SkanFact, sa paie tenue au cabinet : Karim payé à la journée et déjà pointé, Nadia au mois, sans feuille.
const monter = async () => {
  const a = await t.artisan();
  await t.ecrire(a, [fiche('karim', 'Karim Jaziri', { payeAu: 'jour', taux: 45.123, grossSalary: 1173.198 }), fiche('nadia', 'Nadia Ben Salah', { grossSalary: 880.125 }),
    ['timesheets', { id: 'pt-karim', employeeId: 'karim', year: 2026, month: 11, jours: { 12: 'A', 17: 'D' }, hs: {} }]]);
  const c = await t.comptable(a, true, ['comptabilite', 'declarations', 'paie']);
  await t.api('POST', `/entreprises/${a.ent}/compta/exercices`, c.jeton, { annee: 2026, ouverture: [] });
  const cx = await t.navigateur.newContext({ viewport: { width: ORDINATEUR.largeur, height: ORDINATEUR.hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: 'block' });
  await cx.clock.setFixedTime(new Date('2026-11-27T09:00:00Z'));
  await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, c.jeton);
  const p = await cx.newPage();
  const erreurs: string[] = [];
  p.on('pageerror', (x) => erreurs.push(x.message));
  await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${c.cabinet}#/dossier/${a.ent}/comptabilite/paie/2026`);
  await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
  await t.plusTard(p);
  await p.locator('#pa-mois').waitFor({ timeout: 15_000 });
  const objets = async () => (await t.api('GET', `/entreprises/${a.ent}/paie/dossier`, c.jeton)).objets as Objet[];
  const feuille = async (id: string) => ((await objets()).find((o) => o.collection === 'timesheets' && o.contenu.employeeId === id)?.contenu.jours ?? null) as Record<string, string> | null;
  const ligne = (nom: string) => p.locator('#pt-grille tr', { hasText: nom });
  const jour = (nom: string, n: number) => ligne(nom).locator(`.pt-c[data-pt="${n}"]`);
  const payes = () => ligne('Karim').locator('[data-pt-payes]').textContent();
  const absent = async (nom: string, n: number) => { await jour(nom, n).focus(); await p.keyboard.press('a'); };
  const dit = () => p.locator('#toast').innerText().then(net);
  // D'octobre, que personne n'a pointé : le bulletin de Nadia se prépare. Puis novembre, et sa grille.
  const preparerOctobre = async () => {
    await p.locator('.pa-so [data-pa-vue="mois"]').click();
    await p.locator('#pa-mois').selectOption('10');
    await p.locator('#pa-sans-pt').click();
    await p.locator('#modal-root .modal').last().locator('.btn-primary').click();
  };
  const grilleDeNovembre = async () => {
    await p.locator('#pa-mois').selectOption('11');
    await p.locator('.pa-so [data-pa-vue="mois"]').click();
    await p.locator('#pa-frise li[data-pa-vue="pointage"]').click();
    await p.locator('#pt-grille').waitFor();
    await expect.poll(payes).toBe('23,5');
  };
  // Le nombre de jours que la fenêtre du bulletin propose à Karim.
  const auBulletin = async () => {
    await p.locator('#pa-bulletin').first().click();
    await p.locator('#bf [name=salarieId]').selectOption({ label: 'Karim Jaziri' });
    const n = await p.locator('#bf-nombre').inputValue();
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#bf').count()).toBe(0);
    return n;
  };
  return { a, c, cx, p, erreurs, objets, feuille, jour, payes, absent, dit, preparerOctobre, grilleDeNovembre, auBulletin };
};
// Retenir une requête : une lecture (le serveur a déjà lu, la page attend) ou un envoi (le serveur ne l'a pas encore).
const retenir = async (p: Page, laquelle: (r: Request) => boolean) => {
  let rendre: () => void = () => undefined, prendre: () => void = () => undefined, faite = false;
  const libre = new Promise<void>((ok) => { rendre = ok; }), tenue = new Promise<void>((ok) => { prendre = ok; });
  await p.route(/\/(paie\/dossier|compta\/ecritures)(\?|$)/, async (route) => {
    if (faite || !laquelle(route.request())) return route.fallback();
    faite = true;
    if (route.request().method() === 'GET') { const response = await route.fetch(); prendre(); await libre; return route.fulfill({ response }); }
    prendre(); await libre; return route.continue();
  });
  return { tenue, rendre: () => { rendre(); } };
};
// La lecture qui suit l'envoi des bulletins : celle de la paie, ou celle des écritures, que « Préparer » rend ensemble à la page.
const apresLesBulletins = (quoi: RegExp) => { let parti = false; return (r: Request) => { if (r.method() === 'POST') { parti = parti || (r.postData() ?? '').includes('"payslips"'); return false; } return parti && quoi.test(r.url()); }; };
const LA_PAIE = /\/paie\/dossier$/, LES_ECRITURES = /\/compta\/ecritures\?/;
const unEnvoiDeFeuille = (r: Request) => r.method() === 'POST' && (r.postData() ?? '').includes('"timesheets"');

describe('le pointage du Cabinet garde ce qu\'on vient d\'y poser (01/01/2027)', () => {
  it.each([['la paie', LA_PAIE], ['les écritures', LES_ECRITURES]])('une réponse lue avant l\'absence, arrivée après son enregistrement, n\'efface rien : ni la grille, ni la case suivante, ni le bulletin (%s)', async (_, quoi) => {
    const e = await monter(), { p } = e;
    const lecture = await retenir(p, apresLesBulletins(quoi));
    await e.preparerOctobre(); await lecture.tenue;
    await e.grilleDeNovembre();
    const relue = p.waitForResponse((r) => r.request().method() === 'GET' && /\/paie\/dossier$/.test(r.url()));
    await e.absent('Karim', 19);
    await expect.poll(e.payes).toBe('22,5');
    await relue;
    expect(await e.feuille('karim')).toEqual({ 12: 'A', 17: 'D', 19: 'A' });
    lecture.rendre();
    await expect.poll(e.dit, { timeout: 15_000 }).toContain('1 bulletin préparé sur des mois complets.');
    expect([await e.payes(), net(await e.jour('Karim', 19).innerText())]).toEqual(['22,5', 'A']);
    // Au clavier, le curseur est resté sur sa case : la suivante part avec la première.
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('a');
    await expect.poll(() => e.feuille('karim'), { timeout: 15_000 }).toEqual({ 12: 'A', 17: 'D', 19: 'A', 20: 'A' });
    expect([await e.payes(), await e.auBulletin(), await p.locator('#toast.error').count(), e.erreurs]).toEqual(['21,5', '21,5', 0, []]);
    await e.cx.close();
  }, 120_000);

  it('la même réponse pendant que l\'absence part encore : elle reste, et une feuille neuve aussi', async () => {
    const e = await monter(), { p } = e;
    const lecture = await retenir(p, apresLesBulletins(LA_PAIE)), envoi = await retenir(p, unEnvoiDeFeuille);
    await e.preparerOctobre(); await lecture.tenue;
    await e.grilleDeNovembre();
    await e.absent('Karim', 19); await envoi.tenue;
    await e.absent('Nadia', 5);
    lecture.rendre();
    await expect.poll(e.dit, { timeout: 15_000 }).toContain('1 bulletin préparé sur des mois complets.');
    expect([await e.payes(), net(await e.jour('Karim', 19).innerText()), net(await e.jour('Nadia', 5).innerText()), await e.auBulletin()]).toEqual(['22,5', 'A', 'A', '22,5']);
    envoi.rendre();
    await expect.poll(async () => [await e.feuille('karim'), await e.feuille('nadia')], { timeout: 15_000 }).toEqual([{ 12: 'A', 17: 'D', 19: 'A' }, { 5: 'A' }]);
    // La case suivante renvoyait la feuille d'avant : la première absence se perdait au serveur, sans un mot.
    await e.absent('Karim', 20);
    await expect.poll(() => e.feuille('karim'), { timeout: 15_000 }).toEqual({ 12: 'A', 17: 'D', 19: 'A', 20: 'A' });
    expect([await p.locator('#toast.error').count(), e.erreurs]).toEqual([0, []]);
    await e.cx.close();
  }, 120_000);

  it('ce que le client change ensuite l\'emporte, et une case refusée ne reste pas à la place de la sienne', async () => {
    const e = await monter(), { p } = e;
    const client = async (jours: Record<string, string>) => {
      const o = (await e.objets()).find((x) => x.cle === 'pt-karim');
      if (!o) throw new Error('la feuille de Karim est absente');
      const r = await t.api('POST', `/entreprises/${e.a.ent}/dossier-v10`, e.a.jeton, { changements: [{ collection: 'timesheets', cle: o.cle, rang: o.rang, revision: o.revision, contenu: { ...o.contenu, jours } }] });
      if (r.motif) throw new Error(String(r.motif));
    };
    await e.grilleDeNovembre();
    await e.absent('Karim', 19);
    await expect.poll(() => e.feuille('karim'), { timeout: 15_000 }).toEqual({ 12: 'A', 17: 'D', 19: 'A' });
    // Le client corrige sa feuille ; un geste du cabinet relit la paie : c'est la sienne qui se montre.
    await client({ 12: 'A', 17: 'D', 23: 'A', 24: 'A' });
    await e.preparerOctobre();
    await expect.poll(e.dit, { timeout: 15_000 }).toContain('1 bulletin préparé sur des mois complets.');
    await p.locator('#pa-mois').selectOption('11');
    await p.locator('.pa-so [data-pa-vue="mois"]').click();
    await p.locator('#pa-frise li[data-pa-vue="pointage"]').click();
    await expect.poll(e.payes, { timeout: 15_000 }).toBe('21,5');
    expect([net(await e.jour('Karim', 19).innerText()), net(await e.jour('Karim', 24).innerText())]).toEqual(['P', 'A']);
    // Il la change encore, sans que le cabinet l'ait relue : la case posée ici est refusée, et le dit ; la relecture montre la sienne.
    await client({ 12: 'A' });
    await e.absent('Karim', 26);
    await expect.poll(e.dit, { timeout: 15_000 }).toContain('Le pointage n\'est pas enregistré');
    expect(await e.feuille('karim')).toEqual({ 12: 'A' });
    await p.locator('#pa-bulletin').first().click();
    await p.locator('#bf [name=salarieId]').selectOption({ label: 'Nadia Ben Salah' });
    await p.locator('.modal:has(#bf) #ok').click();
    await expect.poll(() => p.locator('#bf').count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(e.payes, { timeout: 15_000 }).toBe('24');
    expect([net(await e.jour('Karim', 26).innerText()), e.erreurs]).toEqual(['P', []]);
    await e.cx.close();
  }, 120_000);
});
