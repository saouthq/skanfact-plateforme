// (1.390.422, constats 107, 109, 110, 111 et 112 de Skander, 25/12/2026)
//   107 : le brouillon d'un acompte disait « Charge » dans la colonne Destination, sous « une avance, pas une charge » ;
//   109 : l'Accueil comptait 7 factures en retard sur la carte et 6 sur la ligne, sans nommer la septième, contestée ;
//   110 : plusieurs PDF d'un coup, un message par fichier, posé sur les boutons de la barre ;
//   111 : « Relancer (2) » ouvrait la page Relances en entier, sans les deux factures choisies, dont une contestée ;
//   112 : « Marquer déposée » de la déclaration d'employeur sortait de sa carte et passait sous le menu.
import type { Locator, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Obj = Record<string, unknown>;
type Boite = { x: number; y: number; width: number; height: number };
let t: Awaited<ReturnType<typeof monterTelephone>>;
beforeAll(async () => { t = await monterTelephone('constats-103-112'); }, 120_000);
afterAll(async () => { await t?.fermer(); });

const texte = async (p: Page, sel: string) => net((await p.locator(sel).first().textContent().catch(() => '')) || '');
const place = async (l: Locator): Promise<Boite> => (await l.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
const dedans = (b: Boite, c: Boite) => b.width > 0 && b.x >= c.x - 0.5 && b.x + b.width <= c.x + c.width + 0.5 && b.y >= c.y - 0.5 && b.y + b.height <= c.y + c.height + 0.5;
const seTouchent = (a: Boite, b: Boite) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const CLIENT = { id: 'c1', name: 'Hôtel Le Golfe', email: 'compta@legolfe.tn', matricule: '1234567L/A/M/000', createdAt: 1 };
const facture = (id: string, prix: number, plus: Obj = {}): Obj => ({ id, type: 'facture', date: jour(-40), dueDate: jour(-20), clientId: 'c1', lines: [{ label: 'Pose', qty: 1, unitPrice: prix, vatRate: 19 }], ...plus });
const LITIGE = { depuis: jour(-10), note: 'Il dit n\'avoir reçu que huit cabines' };
// Trois factures en retard, la deuxième contestée : 119, 238 et 476 DT, trois montants qui ne se confondent pas.
const troisEnRetard = async () => {
  const a = await t.artisan([['clients', CLIENT]]);
  const nos = [await t.emettre(a, facture('f1', 100), CLIENT, '119.000'), await t.emettre(a, facture('f2', 200, { litige: LITIGE }), CLIENT, '238.000'), await t.emettre(a, facture('f3', 400), CLIENT, '476.000')];
  return { a, nos };
};
const choisir = async (p: Page, ...ids: string[]) => { for (const id of ids) await p.locator(`#list-wrap input[data-x="${id}"]`).check(); };

describe('1.390.422 : les constats 107 à 112', () => {
  it('107 : la nature change, la colonne « Destination » suit, dans les deux sens, et ce qui était tapé reste', async () => {
    const a = await t.artisan([['suppliers', { id: 's1', name: 'Tannerie du Cap Bon' }]]);
    const { p, cx, erreurs } = await t.ouvrir(a, '#/achat/new', ORDINATEUR);
    await p.locator('#ac-main').click();
    await p.locator('#b-lines input[data-k=label]').first().fill('Commande de peaux');
    await p.locator('#b-lines input[data-k=unitPrice]').first().fill('268,5');
    await p.locator('#b-lines input[data-k=unitPrice]').first().press('Tab');
    const destination = async () => [await p.locator('#b-lines .ac-avance').count(), await p.locator('#b-lines select[data-k=destination]').first().isVisible()];
    const nature = async (nom: string) => { await p.locator('#more-btn').click(); await p.getByRole('menuitem').filter({ hasText: nom }).click(); };
    expect(await destination()).toEqual([0, true]);
    await nature('En faire un acompte versé');
    await expect.poll(destination).toEqual([1, false]);
    expect(net(await p.locator('#b-lines .ac-avance').innerText())).toBe('Avance');
    expect(await p.locator('#b-lines input[data-k=label]').first().inputValue()).toBe('Commande de peaux');
    expect(await p.locator('#b-lines input[data-k=unitPrice]').first().inputValue()).toBe('268,500');
    await photo(p, 'constat-107-acompte');
    await nature('En faire une facture d\'achat');
    await expect.poll(destination).toEqual([0, true]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('109 : l\'Accueil dit les relances à faire et la contestée, et les deux chiffres se retrouvent', async () => {
    const { a } = await troisEnRetard();
    const { p, cx, erreurs } = await t.ouvrir(a, '#/dashboard', ORDINATEUR);
    await expect.poll(async () => net((await p.locator('#view').innerText()))).toContain('2 factures en retard à relancer');
    const page = net(await p.locator('#view').innerText());
    expect(page).toContain('595,000 DT à récupérer');               // 119 + 476 : la contestée n'est pas dans ce qui se relance
    expect(page).toContain('1 autre contestée par le client, à régler avec lui');
    expect(page).toMatch(/833,000[^\n]*en retard|en retard[^\n]*833,000/i);   // la carte les compte toutes les trois
    await photo(p, 'constat-109-accueil');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('110 : trois PDF d\'un coup, un seul message, au-dessus de la barre', async () => {
    const { a } = await troisEnRetard();
    const { p, cx, erreurs } = await t.ouvrir(a, '#/factures', ORDINATEUR);
    const recus: string[] = [];
    p.on('download', (d) => { recus.push(d.suggestedFilename()); });
    await p.evaluate(() => {
      const vus: string[] = []; (window as unknown as { __mots: string[] }).__mots = vus;
      new MutationObserver(() => { const m = document.querySelector('#toast .toast-txt')?.textContent ?? ''; if (m && vus[vus.length - 1] !== m) vus.push(m); }).observe(document.querySelector('#toast') as Element, { childList: true, subtree: true, characterData: true });
    });
    await choisir(p, 'f1', 'f2', 'f3');
    await p.locator('#bc-pdf').click();
    await expect.poll(() => texte(p, '#toast .toast-txt'), { timeout: 60_000 }).toBe('3 PDF enregistrés');
    await expect.poll(() => recus.length).toBe(3);
    expect(await p.evaluate(() => (window as unknown as { __mots: string[] }).__mots)).toEqual(['Les 3 PDF se préparent…', '3 PDF enregistrés']);
    await p.waitForTimeout(300);
    const toast = await place(p.locator('#toast')), barre = await place(p.locator('.barre-choix'));
    expect(barre.width).toBeGreaterThan(300);
    expect(toast.width).toBeGreaterThan(60);
    expect(seTouchent(toast, barre)).toBe(false);
    expect(toast.y + toast.height).toBeLessThan(barre.y);
    expect(barre.y - (toast.y + toast.height)).toBeLessThan(40);     // au-dessus d'elle, pas au milieu de la liste
    await photo(p, 'constat-110-pdf');
    // Rien de choisi : le message retrouve le bas de l'écran.
    await p.locator('#bc-rien').click();
    await expect.poll(async () => { const b = await place(p.locator('#toast')); return b.y + b.height > ORDINATEUR.hauteur - 60; }).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('111 : « Relancer » compte celles qui se relancent, ouvre Relances sur les choisies, et « Tout montrer » rend les autres', async () => {
    const { a, nos } = await troisEnRetard();
    await t.emettre(a, facture('f4', 800), CLIENT, '952.000');
    const { p, cx, erreurs } = await t.ouvrir(a, '#/factures', ORDINATEUR);
    await choisir(p, 'f1', 'f2', 'f3');
    expect(await texte(p, '.barre-choix')).toContain('dont 1 contestée');
    expect(await texte(p, '#bc-relancer')).toMatch(/Relancer\s*2$/);
    await photo(p, 'constat-111-1-barre');
    await p.locator('#bc-relancer').click();
    await expect.poll(() => texte(p, '#rel-choix')).toContain('3 factures choisies : 2 à relancer · 1 contestée par le client, à régler avec lui');
    // Le haut de la page parle des choisies : leur total, pas celui de toutes. Une ligne par client : ses factures se déplient, et un seul message part pour les deux.
    expect(await texte(p, '#rl-dit')).toMatch(/^1 client à relancer : 595,000 DT à récupérer/);
    await p.locator('#r-jour [data-plier]').click();
    const numeros = '.rl-f a[href^="#/doc/"]';
    const lignes = async () => (await p.locator(`#r-jour ${numeros}`).allInnerTexts()).map(net);
    await expect.poll(async () => (await lignes()).sort()).toEqual([nos[0], nos[2]]);
    expect(await texte(p, '#litiges-t tbody')).toContain(nos[1]);
    expect(await p.locator('#rl-onglets').isVisible()).toBe(false);
    await photo(p, 'constat-111-2-relances');
    // Une facture ouverte, puis « Précédent » : le choix est toujours là. « Tout montrer » rend les trois à relancer.
    await p.locator(`#r-jour ${numeros}`).first().click();
    await p.locator('#view h1').filter({ hasText: nos[0] ?? '?' }).or(p.locator('#view h1').filter({ hasText: nos[2] ?? '?' })).first().waitFor();
    await p.goBack();
    await expect.poll(() => p.locator('#rel-choix').count()).toBe(1);
    await p.locator('#rel-tout').click();
    await expect.poll(async () => (await lignes()).length).toBe(3);
    expect(await p.locator('#rel-choix').count()).toBe(0);
    expect(await p.locator('#rl-onglets').isVisible()).toBe(true);
    // Une seule à relancer parmi deux choisies : son message s'ouvre ; seulement la contestée : le bouton dit pourquoi il se tait.
    await t.aller(p, '#/factures', /Factures/);
    await p.locator('#bc-rien').click().catch(() => undefined);
    await choisir(p, 'f2');
    await expect.poll(() => p.locator('#bc-relancer').isDisabled()).toBe(true);
    expect(await p.locator('#bc-relancer').getAttribute('title')).toBe('Contestée par le client : elle ne se relance pas');
    await choisir(p, 'f1');
    await p.locator('#bc-relancer').click();
    await expect.poll(() => texte(p, '#modal-root .modal')).toContain(nos[0]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('111, ailleurs : la facture ouverte dit qu\'elle est contestée, et la relancer depuis la liste pose la question d\'abord', async () => {
    const { a, nos } = await troisEnRetard();
    const { p, cx, erreurs } = await t.ouvrir(a, '#/doc/f2', ORDINATEUR);
    await expect.poll(() => texte(p, '#ed-litige')).toContain('« Il dit n\'avoir reçu que huit cabines ») : elle ne se relance pas');
    expect(await p.locator('#ed-relancer').count()).toBe(0);
    expect(await texte(p, '#view .note-v')).toContain('le client la conteste, elle ne se relance pas');
    await photo(p, 'constat-111-3-facture');
    await p.locator('[data-voir-litige]').click();
    await expect.poll(() => texte(p, '#rel-choix')).toContain('1 facture choisie : 1 contestée par le client');
    await t.aller(p, '#/factures', /Factures/);
    await p.locator('#list-wrap tr[data-id=f2] [aria-haspopup=menu]').click();
    await p.locator('.row-menu').getByText('Relancer', { exact: true }).click();
    await expect.poll(() => texte(p, '#modal-root .modal h2')).toBe(`${nos[1]} est contestée par le client`);
    await photo(p, 'constat-111-4-question');
    await p.locator('#modal-root .modal #a').click();
    await expect.poll(() => texte(p, '#rel-choix')).toContain('1 facture choisie : 1 contestée par le client');
    // La fiche du client : les deux autres se relancent, elle non.
    await t.aller(p, '#/client/c1', /Golfe/);
    await p.getByRole('tab', { name: /Relances/ }).or(p.locator('[data-onglet=relances]')).first().click();
    await expect.poll(() => p.locator('#cf-onglet [data-relancer]').count()).toBe(2);
    expect(net(await p.locator('#cf-onglet tr').filter({ hasText: nos[1] ?? '?' }).first().innerText())).toContain('contestée');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('112 : les deux boutons de la déclaration d\'employeur tiennent dans leur carte, au bureau et au téléphone', async () => {
    const an = Number(jour().slice(0, 4)) - 1;
    const C = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Obj; baremesPaie: (r: unknown) => unknown };
    const sami = { id: 's1', name: 'Sami Gharbi', cin: '08471265', grossSalary: 1234.5, hireDate: `${an}-01-01`, contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] };
    const saisie = { gross: 1234.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const bulletin = (m: string): [string, Obj] => ['payslips', { id: `b-${m}`, employeeId: 's1', year: an, month: Number(m), ...saisie, computed: C.computePayslip(sami, { ...saisie, year: an, month: Number(m) }, C.baremesPaie({})),
      paidDate: `${an}-${m}-28`, remisLe: `${an}-${m}-28`, accountId: '', method: 'especes', reference: '', issuedAt: `${an}-${m}-28` }];
    const a: Artisan = await t.artisan([['employees', sami], bulletin('03'), bulletin('04')]);
    for (const [ecran, nom] of [[ORDINATEUR, 'bureau'], [{ ...ORDINATEUR, largeur: 1180 }, 'etroit'], [IPHONE, 'telephone']] as const) {
      const { p, cx, erreurs } = await t.ouvrir(a, '#/paie', ecran);
      await p.locator('#p-tabs [data-tab="bulletins"]').first().click();
      await p.locator('#p-sous .pa-etape[data-sous="declarations"]').click();
      const ligne = p.locator('#dc-verses li').filter({ hasText: `Déclaration annuelle d'employeur ${an}` });
      await expect.poll(() => ligne.count(), { timeout: 15_000 }).toBe(1);
      await ligne.scrollIntoViewIfNeeded();
      const carte = await place(p.locator('#dc-verses')), voir = await place(ligne.getByRole('button', { name: 'Voir l\'état' })), deposer = await place(ligne.getByRole('button', { name: 'Marquer déposée' }));
      expect([nom, dedans(voir, carte), dedans(deposer, carte)]).toEqual([nom, true, true]);
      expect([nom, seTouchent(voir, deposer)]).toEqual([nom, false]);
      // Aucun des deux ne recouvre le nom de la déclaration.
      expect([nom, seTouchent(deposer, await place(ligne.locator('.pa-q').first())), seTouchent(voir, await place(ligne.locator('.pa-q').first()))]).toEqual([nom, false, false]);
      await photo(p, `constat-112-${nom}`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 180_000);
});
