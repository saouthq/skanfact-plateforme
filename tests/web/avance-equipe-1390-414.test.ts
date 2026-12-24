// 1.390.414 — l'avance de quinzaine pour toute l'équipe, à l'écran : en face de chaque nom, ce qu'il a déjà gagné ce mois ;
// « la moitié » se propose à chacun sans toucher à ce qui est tapé à la main ; chaque montant devient une avance ordinaire,
// payée comme le salaire de sa fiche ; une somme que son bulletin ne pourrait pas retenir se refuse, sur sa case ; et rien ne
// bouge sous le curseur quand on tape. Au téléphone, au doigt.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { IPHONE, ORDINATEUR, boite, immobile, jour, monterTelephone, net, photo, touchable, type Artisan } from './outils-telephone.ts';

const MOIS = jour().slice(0, 7), LE_15 = `${MOIS}-15`, LE_10 = `${MOIS}-10`;
const [AN, NUM] = MOIS.split('-').map(Number);
const enFrancais = (iso: string) => iso.split('-').reverse().join('/');
const NOMS = ['Amel Trabelsi', 'Bilel Gharbi', 'Chokri Mansour', 'Dalia Ferchichi', 'Elyes Baccar'];
const fiche = (id: string, name: string, plus: Record<string, unknown> = {}) => ({ id, name, position: 'Vendeur', grossSalary: 1234.5, hireDate: '2024-02-01', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'virement', iban: '', cin: '', ...plus });
type Gagne = { id: string; net: number; gagne: number; reste: number; dejaCeMois: number };
const moteur = ecranDeLaPlateforme('core.js') as { gagneAuJour: (d: unknown, j: string) => Gagne[] };
const compta = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
const DALIA = fiche('av-d', NOMS[3] ?? '', { method: 'especes' });
const SAISIE = { gross: 1234.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
const EQUIPE: Array<[string, Record<string, unknown>]> = [
  ['accounts', { id: 'av-bq', name: 'Banque du Port', kind: 'banque', bank: 'Banque du Port', opening: 9000, openingDate: '2026-01-01', isDefault: true }],
  ['accounts', { id: 'av-ca', name: 'Caisse', kind: 'caisse', opening: 2000, openingDate: '2026-01-01' }],
  ['employees', fiche('av-a', NOMS[0] ?? '', { iban: '08100123456789012359' })],
  ['employees', fiche('av-b', NOMS[1] ?? '', { method: 'especes', cin: '09876543' })],
  ['employees', fiche('av-c', NOMS[2] ?? '')],
  ['employees', DALIA],
  ['employees', fiche('av-e', NOMS[4] ?? '', { hireDate: LE_10, method: 'especes' })],
  // Bilel a déjà eu 80 DT ce mois ; le bulletin de Dalia est fait.
  ['advances', { id: 'av-vieille', employeeId: 'av-b', date: `${MOIS}-01`, amount: 80, monthly: 80, method: 'especes', note: '' }],
  ['payslips', { id: 'av-bul', employeeId: 'av-d', year: AN, month: NUM, ...SAISIE, computed: compta.computePayslip(DALIA, SAISIE, compta.baremesPaie({})), paidDate: '', method: 'especes', issuedAt: LE_15 }],
];

describe('1.390.414 : l\'avance de quinzaine pour toute l\'équipe', () => {
  let m: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  beforeAll(async () => { m = await monterTelephone('avance-equipe'); a = await m.artisan(EQUIPE); }, 180_000);
  afterAll(async () => { await m?.fermer(); });

  // Le dossier tel que le serveur le garde, relu par le moteur : les chiffres attendus viennent de lui, pas de l'écran.
  const lire = (v: unknown): unknown => Array.isArray(v) ? v.map(lire) : v && typeof v === 'object'
    ? ('~n' in v ? Number((v as Record<string, unknown>)['~n']) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, lire(x)]))) : v;
  const attendu = async (j: string) => {
    const objets = (await m.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Array<{ collection: string; cle: string; contenu: unknown }>;
    const data: Record<string, unknown> = { employees: [], advances: [], payslips: [], saisies: [] };
    for (const o of objets) if (o.collection === '_racine') data[o.cle] = lire(o.contenu); else ((data[o.collection] ??= []) as unknown[]).push(lire(o.contenu));
    return Object.fromEntries(moteur.gagneAuJour(data, j).map((l) => [l.id, l]));
  };
  const avances = async () => ((await m.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Array<{ collection: string; contenu: Record<string, unknown> }>)
    .filter((o) => o.collection === 'advances' && o.contenu.id !== 'av-vieille').map((o) => o.contenu);
  const ouvrirFenetre = async (p: Page, doigt = false) => {
    const onglet = p.locator('#p-tabs [data-tab="salaries"]'), sous = p.locator('#p-sous [data-sous="avances"]'), porte = p.locator('#cg-av-equipe');
    for (const b of [onglet, sous, porte]) { await b.waitFor({ timeout: 15_000 }); await (doigt ? b.tap() : b.click()); }
    await p.locator('#ae-table').waitFor();
  };
  const ranger = (p: Page, id: string) => p.locator(`#ae-table [data-ae="${id}"]`);
  const auJour = async (p: Page, iso: string) => {
    const champ = p.locator('#ae .datefield .d-txt');
    await champ.fill(enFrancais(iso)); await champ.press('Tab');
    await expect.poll(() => p.locator('#ae-au').textContent().then((t) => net(String(t)))).toBe(`Déjà gagné au ${enFrancais(iso).slice(0, 5)}`);
  };
  const lu = async (p: Page, id: string) => net(await ranger(p, id).innerText());

  it('chacun avec ce qu\'il a gagné, « la moitié » proposée, et les avances s\'enregistrent', async () => {
    const { cx, p, erreurs } = await m.ouvrir(a, '#/paie', ORDINATEUR);
    await ouvrirFenetre(p);
    await auJour(p, LE_15);
    const gagne = await attendu(LE_15);
    expect(gagne['av-a']?.gagne).toBeGreaterThan(300);
    await photo(p, 'c414-a-vide');
    expect(await lu(p, 'av-a')).toContain(`${gagne['av-a']?.gagne} DT`);
    expect(await lu(p, 'av-b')).toContain('80 DT déjà avancés');
    expect(await lu(p, 'av-c')).toContain('RIB à renseigner');
    expect(await lu(p, 'av-d')).toContain('son bulletin est fait');
    expect(await p.locator('#ae-ok').isDisabled()).toBe(true);
    // Une somme tapée à la main, puis « la moitié » pour les autres.
    await ranger(p, 'av-a').locator('[data-ae-m]').fill('150');
    await p.locator('#ae-moitie').click();
    const valeur = async (id: string) => net(await ranger(p, id).locator('[data-ae-m]').inputValue());
    const moitie = Math.floor(((gagne['av-b']?.gagne ?? 0) / 2 - 80) / 10) * 10;
    expect(await valeur('av-a')).toBe('150,000');
    expect(await valeur('av-b')).toBe(moitie > 0 ? `${moitie},000` : '');
    expect(await valeur('av-d')).toBe('');
    expect(net(await p.locator('#ae-compte').innerText())).toBe('4 avances');
    await photo(p, 'c414-b-moitie');
    // Le même montant pour chacun : la case tapée à la main ne bouge pas, celui dont le bulletin est fait reste vide.
    await p.locator('#ae-meme').fill('120'); await p.locator('#ae-meme').press('Enter');
    expect([await valeur('av-a'), await valeur('av-b'), await valeur('av-c'), await valeur('av-d')]).toEqual(['150,000', '120,000', '120,000', '']);
    // La date change ce que chacun a gagné, et qui est en poste ; ce qui est tapé ne se perd pas en route.
    await auJour(p, `${MOIS}-05`);
    expect(await p.locator('#ae-table [data-ae]').count()).toBe(4);
    expect([await valeur('av-a'), await valeur('av-b')]).toEqual(['150,000', '120,000']);
    await auJour(p, LE_15);
    expect(await valeur('av-e')).toBe('120,000');
    // Taper ne pousse rien : la case suivante reste où elle est, même quand la ligne a quelque chose à dire.
    const avant = await boite(ranger(p, 'av-e').locator('[data-ae-m]')), bas = await boite(p.locator('#ae-ok'));
    await ranger(p, 'av-c').locator('[data-ae-m]').fill('700');
    expect(await lu(p, 'av-c')).toContain('plus que gagné');
    await ranger(p, 'av-c').locator('[data-ae-m]').fill('5000');
    expect(await lu(p, 'av-c')).toContain('plus que son net du mois');
    expect((await boite(ranger(p, 'av-e').locator('[data-ae-m]'))).haut).toBe(avant.haut);
    expect((await boite(p.locator('#ae-ok'))).haut).toBe(bas.haut);
    // Son bulletin ne pourrait pas la retenir : le refus est sur sa case, et rien n'est enregistré.
    await p.locator('#ae-ok').click();
    await ranger(p, 'av-c').locator('.refus-sous').waitFor();
    expect(net(await ranger(p, 'av-c').locator('.refus-sous').innerText())).toContain('Chokri');
    await photo(p, 'c414-c-refus');
    // Le refus va à la ligne sous sa case : la colonne garde sa largeur, les montants se lisent toujours.
    expect((await boite(ranger(p, 'av-c').locator('[data-ae-m]'))).large).toBe(avant.large);
    expect((await boite(ranger(p, 'av-c').locator('.refus-sous'))).droite).toBeLessThanOrEqual(avant.droite + 1);
    expect(await avances()).toHaveLength(0);
    // Le RIB qui manque se renseigne sur la fiche, par-dessus : refermée ou enregistrée, les montants tapés sont toujours là.
    await ranger(p, 'av-c').locator('[data-ae-m]').fill('120');
    await ranger(p, 'av-c').locator('[data-ae-rib]').click();
    const rib = p.locator('#modal-root [name=iban]');
    await rib.waitFor();
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).toBe('iban');
    await photo(p, 'c414-c2-fiche');
    await rib.press('Escape'); await rib.waitFor({ state: 'detached' });
    expect([await valeur('av-a'), await valeur('av-c')]).toEqual(['150,000', '120,000']);
    // La fiche enregistrée avec son RIB : la ligne ne le réclame plus, sans qu'un montant bouge.
    await ranger(p, 'av-c').locator('[data-ae-rib]').click();
    await rib.waitFor(); await rib.fill('08100123456789012456');
    await p.locator('#modal-root [name=iban]').locator('xpath=ancestor::*[contains(@class,"modal")][1]').locator('.btn-primary').click();
    await rib.waitFor({ state: 'detached' });
    await expect.poll(() => lu(p, 'av-c')).not.toContain('RIB à renseigner');
    expect([await valeur('av-a'), await valeur('av-c')]).toEqual(['150,000', '120,000']);
    // Entrée descend la liste.
    await ranger(p, 'av-c').locator('[data-ae-m]').fill('120'); await ranger(p, 'av-c').locator('[data-ae-m]').press('Enter');
    expect(await p.evaluate(() => (document.activeElement?.closest('[data-ae]') as HTMLElement | null)?.dataset.ae)).toBe('av-d');
    // Les papiers : l'ordre ne porte que les virements à un RIB valable, un reçu par personne payée en espèces.
    await p.locator('#ae-ordre').click();
    const feuille = p.frameLocator('#modal-root iframe').last();
    await expect.poll(async () => net(await feuille.locator('body').innerText())).toContain('Amel Trabelsi');
    expect(net(await feuille.locator('body').innerText())).toContain('Chokri Mansour');
    expect(net(await feuille.locator('body').innerText())).not.toContain('Bilel');
    await photo(p, 'c414-d-ordre');
    await p.keyboard.press('Escape'); await p.locator('#modal-root iframe').waitFor({ state: 'detached' });
    await p.locator('#ae-recu').click();
    await expect.poll(async () => net(await feuille.locator('body').innerText())).toContain('Bilel Gharbi');
    expect(net(await feuille.locator('body').innerText())).toContain('à titre d\'avance');
    await photo(p, 'c414-e-recu');
    await p.keyboard.press('Escape'); await p.locator('#modal-root iframe').waitFor({ state: 'detached' });
    // Enregistrées d'un coup, défaites d'un coup.
    await p.locator('#ae-ok').click();
    await p.locator('#ae').waitFor({ state: 'detached' });
    await photo(p, 'c414-f-faites');
    await expect.poll(async () => (await avances()).length, { timeout: 10_000 }).toBe(4);
    const faites = Object.fromEntries((await avances()).map((x) => [String(x.employeeId), x]));
    expect(faites['av-a']).toMatchObject({ date: LE_15, amount: 150, monthly: 150, method: 'virement', accountId: 'av-bq' });
    // Donnée en espèces, elle sort de la caisse, même quand la fenêtre propose la banque.
    expect(faites['av-e']).toMatchObject({ amount: 120, monthly: 120, method: 'especes', accountId: 'av-ca' });
    expect(faites['av-d']).toBeUndefined();
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await avances()).length, { timeout: 10_000 }).toBe(0);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('l\'avance de l\'équipe au téléphone : deux boutons en bas, sur une rangée', async () => {
    const { cx, p, erreurs } = await m.ouvrir(a, '#/paie', IPHONE);
    await ouvrirFenetre(p, true);
    await auJour(p, LE_15);
    await photo(p, 'c414-g-tel');
    await immobile(p.locator('#ae-moitie'));
    await p.locator('#ae-moitie').tap();
    expect(await touchable(p.locator('#ae-ok'))).toBe(true);
    // Deux boutons en bas, sur une rangée : écrire un montant ne la dédouble pas.
    const pied = await boite(p.locator('#ae-ok')), annuler = await boite(p.locator('.modal-actions [data-close]'));
    expect(annuler.haut).toBe(pied.haut);
    expect((await boite(p.locator('#ae-table'))).droite).toBeLessThanOrEqual(IPHONE.largeur);
    await photo(p, 'c414-h-tel');
    const amel = ranger(p, 'av-a').locator('[data-ae-m]');
    await amel.scrollIntoViewIfNeeded();
    expect((await boite(amel)).grand).toBeGreaterThanOrEqual(36);
    await p.locator('#ae-recu').scrollIntoViewIfNeeded();
    await photo(p, 'c414-i-tel');
    await immobile(p.locator('#ae-ok'));
    await p.locator('#ae-ok').tap();
    await p.locator('#ae').waitFor({ state: 'detached' });
    await expect.poll(async () => (await avances()).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
    await photo(p, 'c414-j-tel');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 90_000);
});
