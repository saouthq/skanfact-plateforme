// 1.390.459 — L'onglet « Cabinet » de la Comptabilité, comme sur le dessin accepté par Skander le 28/12/2026 : qui tient le dossier, ce qu'il
// attend, où il en est mois par mois, et ce qu'on lui confie. Avant, il fallait lui écrire pour savoir où il en était, ses questions y avaient
// un second tableau à côté de la conversation, et « Changer » comme « Arrêter » se passaient dans une rangée de boutons.
import type { Page } from 'playwright-core';
import { expect, it } from 'vitest';
import { monterDossier } from './atelier-cabinet-client.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { ouvrirOnglet } from './livres.ts';

const a = atelier('onglet-cabinet');
const TROIS: { valides: [string, string][]; deposees: [string, string][]; preparees: string[] } = {
  valides: [['08', '2026-09-17'], ['09', '2026-10-20'], ['10', '2026-11-18']], deposees: [['08', '2026-09-25'], ['09', '2026-10-27'], ['10', '2026-11-26']], preparees: ['11'] };
const ILLISIBLE = { periode: '2026-11', piece: 'BN-1126', compte: '401', objet: 'Facture illisible', texte: 'Peux-tu photographier cette facture à nouveau ?', pour: '2026-12-30' };
const CAISSE = { periode: '2026-11', objet: 'Caisse', texte: 'Le fond de caisse de 200 DT est-il toujours en place ?' };
// Le tableau, ligne à ligne, comme on le lit : le mois, ses livres, sa TVA (« + » : ce qui est écrit dessous).
const lignes = async (p: Page) => (await p.locator('#dc-mois tbody tr').evaluateAll((L) => L.map((tr) => [...tr.querySelectorAll('td')].map((td) => {
  const c = td.cloneNode(true) as HTMLElement;
  c.querySelectorAll('u').forEach((u) => { u.remove(); });
  c.querySelectorAll('small').forEach((s) => { s.prepend(' + '); });
  return c.textContent ?? '';
}).join(' | ')))).map(net);
const texte = async (p: Page, quoi: string) => net(await p.locator(quoi).innerText());

it('il dit qui tient le dossier, ce qu\'il attend, et où en est chaque mois ; un seul bouton vert', async () => {
  const e = await monterDossier(a, 'sami', { ...TROIS, questions: [CAISSE, ILLISIBLE] });
  const { p, erreurs, cx } = await e.onglet();
  expect(await texte(p, '#p-cabinet-mandat')).toBe('CE Cabinet Ennour Relié à ton dossier depuis le 05/01/2026 Écrire à mon comptable');
  // Deux questions : celle qui a une date passe la première, même posée après ; l'autre se compte.
  await expect.poll(() => texte(p, '#dc-attend .tx'), { timeout: 15_000 }).toBe('Ton cabinet attend 2 réponses de toi Sur BN-1126 : « Peux-tu photographier cette facture à nouveau ? », pour le 30/12, et 1 autre.');
  expect(await lignes(p)).toEqual([
    'Décembre | Mois en cours | À déposer avant le 28/01 |',
    'Novembre | 2 écritures à valider | Prête, à déposer avant le 28/12 | Voir la TVA',
    'Octobre | Validés le 18/11 | Déposée le 26/11 + 1 010,869 DT à verser | Voir la TVA',
    'Septembre | Validés le 20/10 | Déposée le 27/10 + 585,279 DT à verser | Voir la TVA',
    'Août | Validés le 17/09 | Déposée le 25/09 + 595,747 DT à verser | Voir la TVA']);
  expect(await texte(p, '#dc-mois .dc-tete')).toMatch(/^Où en est ton cabinet.*Année 2026$/);
  expect((await p.locator('#view .btn-primary').filter({ visible: true }).allInnerTexts()).map(net)).toEqual(['Écrire à mon comptable']);
  expect(await p.locator('#dc-confie li').evaluateAll((L) => L.map((x) => `${x.querySelector('.non') ? 'non' : 'oui'} ${x.querySelector('b')?.textContent}`)))
    .toEqual(['oui La comptabilité', 'oui Les déclarations', 'oui La saisie des achats', 'non La paie : pas confiée']);
  // Cinq mois d'activité : tout est montré, rien à dérouler.
  expect(await p.locator('#dc-tout').count()).toBe(0);

  // « Voir la TVA » ouvre le calcul du mois de la ligne.
  await p.locator('[data-dc-tva="2026-09"]').click();
  await expect.poll(() => texte(p, '#c-body')).toMatch(/^La TVA de septembre 2026/);
  // « Répondre » ouvre la conversation, le curseur dans la question qu'on vient de lire.
  await p.locator('#c-tabs [data-tab="cabinet"]').click();
  await p.locator('#dc-repondre').click();
  await expect.poll(() => p.locator('[data-msg-q]:has([data-msg-q-texte]:focus)').innerText().catch(() => ''), { timeout: 20_000 }).toContain('Peux-tu photographier cette facture à nouveau ?');
  expect(await p.evaluate(() => location.hash)).toBe('#/comptable');
  // « Écrire à mon comptable » aussi, sans question.
  await p.evaluate(() => { location.hash = '#/compta'; });
  await p.locator('#dc-ecrire').click();
  await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/comptable');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('un cabinet choisi en novembre : ce qui est en retard chez lui, et ce qui datait d\'avant lui ; une pièce ajoutée après le dépôt se voit', async () => {
  const e = await monterDossier(a, 'nour', { debut: '2026-11-10', valides: [['08', '2026-11-12']], deposees: [['09', '2026-11-20']] });
  await e.changer('purchases', 'a09', { lines: [{ label: 'Panneaux', qty: 1, unitPrice: 2145.6, vatRate: 19, destination: 'charge', deductible: true }] });
  const { p, erreurs, cx } = await e.onglet();
  expect(await p.locator('#dc-attend').count()).toBe(0);
  expect(await lignes(p)).toEqual([
    'Décembre | Mois en cours | À déposer avant le 28/01 |',
    'Novembre | 2 écritures à valider | À préparer, à déposer avant le 28/12 | Voir la TVA',
    'Octobre | 2 écritures à valider | En retard : à déposer avant le 28/11 | Voir la TVA',
    'Septembre | 2 écritures à valider | Déposée le 20/11 + 585,279 DT à verser + tes pièces du mois ont changé depuis | Voir la TVA',
    'Août | Validés le 12/11 | Avant ton cabinet | Voir la TVA']);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('en février, les mois de l\'année d\'avant disent leur année, et le reste des douze se déroule', async () => {
  const mars: [string, Obj] = ['purchases', { id: 'a03', kind: 'facture', number: 'BN-0326', date: '2026-03-06', dueDate: '2026-03-28', supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [], lines: [{ label: 'Panneaux', qty: 1, unitPrice: 100, vatRate: 19, destination: 'charge', deductible: true }] }];
  const e = await monterDossier(a, 'lina', { ...TROIS, objets: [mars] });
  const { p, erreurs, cx } = await e.onglet({ jour: new Date('2027-02-10T10:00:00+01:00') });
  expect(await texte(p, '#dc-mois .dc-tete > span')).toBe('2026 et 2027');
  expect((await lignes(p)).map((x) => x.replace(/ \|( Voir la TVA)?$/, ''))).toEqual([
    'Février | Mois en cours | À déposer avant le 28/03',
    'Janvier | Rien d\'écrit | —',
    'Décembre 2026 | 2 écritures à valider | En retard : à déposer avant le 28/01',
    'Novembre 2026 | 2 écritures à valider | En retard : à déposer avant le 28/12',
    'Octobre 2026 | Validés le 18/11 | Déposée le 26/11 + 1 010,869 DT à verser']);
  // Rien à voir pour un mois sans activité ; mars est le plus ancien : douze lignes au plus, et pas une de plus.
  expect(await p.locator('tr[data-mois="2027-01"] [data-dc-tva]').count()).toBe(0);
  const tout = p.locator('#dc-tout');
  expect(net(await tout.innerText())).toBe('Voir les 7 mois d\'avant');
  await tout.click();
  expect(await p.locator('#dc-mois tbody tr').evaluateAll((L) => L.map((x) => (x as HTMLElement).dataset.mois))).toEqual(['2027-02', '2027-01', '2026-12', '2026-11', '2026-10', '2026-09', '2026-08', '2026-07', '2026-06', '2026-05', '2026-04', '2026-03']);
  expect([net(await tout.innerText()), await tout.getAttribute('aria-expanded'), await p.evaluate(() => document.activeElement?.id)]).toEqual(['Voir moins de mois', 'true', 'dc-tout']);
  await tout.click();
  expect(await p.locator('#dc-mois tbody tr').count()).toBe(5);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('« Changer » : rien ne part avant « Enregistrer », on ne lui retire pas tout, et il l\'apprend dans la conversation', async () => {
  const e = await monterDossier(a, 'omar', TROIS);
  const { p, erreurs, cx, toast } = await e.onglet();
  const confie = async () => ((await a.api('GET', `/entreprises/${e.ent}/mandat`, e.moi.jeton)).corps.mandat as { perimetre: string[] } | null)?.perimetre;
  const dit = async () => ((await a.api('GET', `/entreprises/${e.ent}/messages?cote=entreprise`, e.moi.jeton)).corps.messages as { texte: string }[]).map((m) => m.texte);
  await p.locator('#mandat-changer').click();
  const f = p.locator('#modal-root .modal').last(), ok = f.locator('#mandat-perim-ok'), coche = (k: string) => f.locator(`[data-perimetre="${k}"]`);
  expect(net(await f.locator('h2').innerText())).toBe('Ce que tu confies à Cabinet Ennour');
  // Rien de changé, ou remis comme avant : rien à enregistrer.
  expect(await ok.isDisabled()).toBe(true);
  await coche('paie').check();
  expect(await ok.isDisabled()).toBe(false);
  await coche('paie').uncheck();
  expect(await ok.isDisabled()).toBe(true);
  // Tout retiré : ce n'est pas ici qu'on arrête, et la fenêtre le dit.
  await coche('comptabilite').uncheck(); await coche('saisie_achats').uncheck();
  expect(await coche('declarations').isChecked()).toBe(false);
  await ok.click();
  expect(net(await f.innerText())).toContain('Coche au moins une chose : pour ne plus rien lui confier, choisis « Ne plus travailler avec ce cabinet ».');
  expect([await confie(), await dit()]).toEqual([['comptabilite', 'declarations', 'saisie_achats'], []]);
  await coche('saisie_achats').check(); await coche('paie').check();
  await ok.click();
  await expect.poll(confie, { timeout: 15_000 }).toEqual(['saisie_achats', 'paie']);
  await expect.poll(toast).toBe('C\'est changé : ton cabinet le lit dans votre conversation');
  await expect.poll(dit).toEqual(['J\'ai changé ce que je te confie. Désormais : la saisie des achats, la paie.']);
  // Ni la comptabilité ni les déclarations : plus de tableau, et chaque ligne dit ce que ça change pour lui.
  await expect.poll(async () => (await p.locator('#dc-confie li').allInnerTexts()).map(net), { timeout: 15_000 }).toEqual(['– La comptabilité : pas confiée Il ne valide pas tes mois.', '– Les déclarations : pas confiées C\'est toi qui les déposes.',
    'La saisie des achats Il saisit les factures que tu lui envoies.', 'La paie Il prépare les bulletins, et voit le salaire de chacun.']);
  expect(await p.locator('#dc-mois').count()).toBe(0);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('« Ne plus travailler avec ce cabinet » demande d\'abord ; arrêté, il l\'apprend, et l\'onglet propose d\'en inviter un autre', async () => {
  const e = await monterDossier(a, 'rim', { ...TROIS, perimetre: ['comptabilite', 'declarations'], questions: [CAISSE] });
  const q = ((await e.faire('GET', `/entreprises/${e.ent}/compta/questions`)).questions as { id: string }[])[0]?.id ?? '';
  expect((await a.api('POST', `/entreprises/${e.ent}/compta/questions/${q}/repondre`, e.moi.jeton, { texte: 'Oui, compté ce matin.' })).statut).toBe(200);
  const { p, erreurs, cx, toast } = await e.onglet();
  const statut = async () => ((await a.api('GET', `/entreprises/${e.ent}/mandat`, e.moi.jeton)).corps.mandat as { statut: string } | null)?.statut ?? null;
  const fen = p.locator('#modal-root .modal').last();
  // Tant qu'il tient le dossier, une réponse donnée se corrige.
  await p.locator('#dc-ecrire').click();
  await p.locator(`[data-msg-q-corriger="${q}"]`).waitFor({ timeout: 15_000 });
  await p.evaluate(() => { location.hash = '#/compta'; });
  await p.locator('#mandat-arreter').click();
  expect(net(await fen.innerText())).toContain('Ne plus travailler avec Cabinet Ennour ? Cabinet Ennour ne verra plus tes livres à partir d\'aujourd\'hui, et ne fera plus ce que tu lui confiais (la comptabilité, les déclarations).');
  await fen.getByRole('button', { name: 'Garder mon cabinet', exact: true }).click();
  await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
  expect([await statut(), await p.locator('#dc-mois').count()]).toEqual(['actif', 1]);
  await p.locator('#mandat-arreter').click();
  await fen.getByRole('button', { name: 'Arrêter', exact: true }).click();
  await expect.poll(statut, { timeout: 15_000 }).toBeNull();
  await expect.poll(toast).toBe('Cabinet Ennour ne tient plus ton dossier');
  await p.locator('#mandat-code').waitFor({ timeout: 15_000 });
  await expect.poll(() => p.locator('#cab-anciens').innerText().catch(() => ''), { timeout: 15_000 }).toBe('Tes échanges avec ton cabinet d\'avant se relisent dans Mon comptable.');
  // Relue, la conversation ne laisse plus corriger une réponse que personne ne lira.
  await p.locator('#cab-anciens a').click();
  await p.getByRole('button', { name: 'Relire vos échanges avec Cabinet Ennour', exact: true }).click({ timeout: 15_000 });
  await expect.poll(() => p.locator('#view').innerText(), { timeout: 15_000 }).toContain('Oui, compté ce matin.');
  expect(net(await p.locator('#view').innerText())).toContain('Cabinet Ennour ne tient plus ton dossier : ce fil se relit, il ne s\'écrit plus.');
  expect(await p.locator('[data-msg-q-corriger]').count()).toBe(0);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('qui n\'est pas propriétaire lit tout, sans « Changer » ni « Ne plus travailler » ; ce qui n\'est pas confié ne se montre pas', async () => {
  const e = await monterDossier(a, 'hedi', { ...TROIS, deposees: [], preparees: [], perimetre: ['comptabilite', 'saisie_achats'] });
  const dorra = await a.personne('dorra');
  await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [dorra.email, e.ent, ['comptabilite_interne']]);
  const v = await e.onglet({}, dorra.jeton);
  expect(await v.p.locator('#dc-mois th').allInnerTexts()).toEqual(['Mois', 'Tes livres']);
  expect((await lignes(v.p))[2]).toBe('Octobre | Validés le 18/11');
  expect(await v.p.locator('#dc-confie h2').innerText()).toBe('Ce que tu lui confies');
  expect(await v.p.locator('#mandat-changer, #mandat-arreter').count()).toBe(0);
  expect(v.erreurs).toEqual([]);
  await v.cx.close();
  // La saisie des achats seule : pas de tableau, les deux cartes occupent la place.
  const f = await monterDossier(a, 'ines', { perimetre: ['saisie_achats'] });
  const w = await f.onglet();
  expect(await w.p.locator('#dc-mois').count()).toBe(0);
  const bord = async (q: string) => { const b = await w.p.locator(q).boundingBox(); return { x: b?.x ?? -99, y: b?.y ?? -99 }; };
  await expect.poll(async () => Math.abs((await bord('#p-cabinet-mandat')).x - (await bord('#c-tabs')).x)).toBeLessThan(2);
  await expect.poll(async () => Math.abs((await bord('#p-cabinet-mandat')).y - (await bord('#c-body .dc')).y)).toBeLessThan(2);
  expect(w.erreurs).toEqual([]);
  await w.cx.close();
}, 180_000);

it('un dossier qui n\'est confié à personne se lit une seule fois au serveur, et l\'onglet se remplit sans attendre une seconde réponse', async () => {
  const moi = await a.personne('wassim'), e = await a.entreprise(moi.jeton);
  let lectures = 0;
  const { p, erreurs, cx } = await a.ouvrir(moi.jeton, e.ent, '#/compta', { avant: (q) => q.route(/\/mandat$/, async (r) => { if (r.request().method() === 'GET') { lectures += 1; await new Promise((ok) => setTimeout(ok, 400)); } await r.continue(); }) });
  lectures = 0;
  await p.locator('#c-tabs [data-tab="cabinet"]').click();
  await p.locator('#mandat-code').waitFor({ timeout: 15_000 });
  await p.waitForTimeout(900);
  expect(lectures).toBe(1);
  // Revenu ici plus tard, il se relit : le cabinet a pu répondre.
  await p.locator('#c-tabs [data-tab="livres"]').click();
  await p.locator('#c-tabs [data-tab="cabinet"]').click();
  await p.locator('#mandat-code').waitFor({ timeout: 15_000 });
  expect([lectures, erreurs]).toEqual([2, []]);
  await cx.close();
}, 180_000);

it('un dossier proposé se retire d\'un clic ; accepté pendant qu\'on regarde, l\'onglet se remplit', async () => {
  const e = await monterDossier(a, 'karim', { accepte: false });
  const { p, erreurs, cx } = await e.onglet();
  await expect.poll(() => texte(p, '#p-cabinet-mandat'), { timeout: 15_000 }).toBe('Ton cabinet comptable Tu as confié ton dossier à Cabinet Ennour : il ne le voit qu\'une fois qu\'il a accepté. Retirer ma proposition');
  await e.faire('POST', `/cabinets/${e.cabinet}/mandats/${e.mandat}/accepter`);
  await ouvrirOnglet(p, 'ventes');
  await p.locator('#c-tabs [data-tab="cabinet"]').click();
  await p.locator('#dc-confie').waitFor({ timeout: 15_000 });
  await cx.close();
  const f = await monterDossier(a, 'leila', { accepte: false });
  const v = await f.onglet();
  await v.p.getByRole('button', { name: 'Retirer ma proposition', exact: true }).click();
  await v.p.locator('#mandat-code').waitFor({ timeout: 15_000 });
  expect((await a.api('GET', `/entreprises/${f.ent}/mandat`, f.moi.jeton)).corps.mandat).toBeNull();
  expect([...erreurs, ...v.erreurs]).toEqual([]);
  await v.cx.close();
}, 180_000);

it('ses livres arrivés pendant que « Changer » est ouvert se dessinent quand la fenêtre se ferme', async () => {
  const e = await monterDossier(a, 'mehdi', TROIS);
  let laisser = () => {};
  const attendu = new Promise<void>((ok) => { laisser = ok; });
  const { p, erreurs, cx } = await e.ouvrir({ avant: (q) => q.route('**/compta/mois?**', async (r) => { await attendu; await r.continue(); }) });
  await p.locator('#c-tabs [data-tab="cabinet"]').click();
  await p.locator('#mandat-changer').click({ timeout: 20_000 });
  expect((await lignes(p))[2]).toBe('Octobre | … | … |');
  const reponse = p.waitForResponse(/compta\/mois/);
  laisser(); await reponse; await p.waitForTimeout(700);
  // La fenêtre est toujours là, avec ce qu'on y a coché.
  expect(await p.locator('#modal-root .modal').count()).toBe(1);
  await p.locator('#modal-root .modal [data-close]').first().click();
  await expect.poll(async () => (await lignes(p))[2], { timeout: 10_000 }).toBe('Octobre | Validés le 18/11 | Déposée le 26/11 + 1 010,869 DT à verser | Voir la TVA');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it.each([390, 320])('au téléphone (%i de large), un mois par bloc, rien ne dépasse, et tout se touche', async (large) => {
  const e = await monterDossier(a, `tel${large}`, { ...TROIS, questions: [CAISSE, ILLISIBLE] });
  const { p, erreurs, cx } = await e.onglet({ viewport: { width: large, height: 844 }, hasTouch: true, isMobile: true });
  await p.locator('#dc-attend').waitFor({ timeout: 15_000 });
  expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  // Qui tient le dossier, ce qu'il attend, où il en est, ce qu'on lui confie, puis arrêter : dans cet ordre.
  const haut = await p.evaluate(() => ['#p-cabinet-mandat', '#dc-attend', '#dc-mois', '#dc-confie', '#mandat-arreter'].map((q) => document.querySelector(q)?.getBoundingClientRect().top ?? 0));
  expect(haut).toEqual([...haut].sort((x, y) => x - y));
  // Chaque chose dit son nom sur sa ligne (l'en-tête du tableau n'est plus là).
  expect(net(await p.locator('tr[data-mois="2026-10"]').innerText())).toBe('Octobre Tes livres Validés le 18/11 Ta TVA Déposée le 26/11 1 010,869 DT à verser Voir la TVA');
  const petits = await p.evaluate(() => ['#dc-ecrire', '#dc-repondre', '[data-dc-tva]', '#mandat-changer', '#mandat-arreter'].flatMap((q) => [...document.querySelectorAll(q)].map((x) => [q, Math.round(x.getBoundingClientRect().height)] as [string, number])).filter(([, h]) => h < 44));
  expect(petits).toEqual([]);
  // Deux gestes voisins ne se touchent pas l'un l'autre : « Voir la TVA » de deux mois qui se suivent.
  const lien = await p.locator('[data-dc-tva]').evaluateAll((L) => L.map((x) => { const r = x.getBoundingClientRect(); return [r.top, r.bottom] as [number, number]; }));
  expect(lien.slice(1).filter(([t], i) => t < (lien[i] as [number, number])[1])).toEqual([]);
  await p.locator('#mandat-changer').tap();
  await p.locator('#mandat-perim-ok').waitFor();
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('(1.390.472) un cabinet appris pendant qu\'une fenêtre est ouverte : l\'onglet le dit quand même', async () => {
  const e = await monterDossier(a, 'lente', TROIS);
  // La réponse qui dit qu'un cabinet tient le dossier est retenue : une connexion lente.
  let lacher: () => void = () => undefined;
  const retenue = new Promise<void>((ok) => { lacher = ok; });
  const { p, erreurs, cx } = await e.ouvrir({ avant: (q) => q.route('**/messages/attente*', async (r) => { await retenue; await r.continue().catch(() => undefined); }) });
  await p.locator('#c-tabs').waitFor({ timeout: 20_000 });
  await ouvrirOnglet(p, 'ecritures');
  await p.locator('#ecr-od').click();
  await p.locator('#modal-root .modal').waitFor();
  const lue = p.waitForResponse((r) => r.url().includes('/messages/attente'));
  lacher(); await lue;
  await p.waitForTimeout(300);
  await p.keyboard.press('Escape');
  await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
  await p.locator('#c-tabs [data-tab="cabinet"]').click();
  await expect.poll(() => texte(p, '#c-phrase'), { timeout: 15_000 }).toBe('Ce que ton cabinet a fait, et ce qu\'il attend de toi');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 120_000);
