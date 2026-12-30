// Ce que les clients devaient déjà avant SkanFact (1.390.497 ; constats 171 et 172 de la session des vidéos ; docs/avant-skanfact.md), joué à la souris : une liste reprise d'un
// tableur sans l'IA, comptée partout, corrigée, encaissée ; et ce que l'IA lit d'un registre, « Reste à payer » compris. Fichiers et noms inventés.
import fs from 'node:fs';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import type { AppelImport, PlanIA } from '../../serveur/achats/import-ia.ts';
import { classeurDe, dezip } from '../classeur.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const fr = (n: number) => jourDe(n).split('-').reverse().join('/');
const LISTE: (string | number)[][] = [['N° facture', 'Client', 'Date', 'Échéance', 'Montant TTC', 'Reste à payer', 'Commercial'],
  ['F-2026-041', 'Hôtel du Lac', fr(-90), fr(-60), 1190, 1190, 'Ines'], ['F-2026-044', 'Garage Belvédère', fr(-84), fr(-54), 595, 200.25, 'Ines'], ['F-2026-050', 'Pharmacie Centrale', fr(-70), fr(-40), 2380, 0, 'Sami'],
  ['F-2026-052', 'Café Medina', fr(-65), '', 357.5, 357.5, 'Sami'], ['F-2026-057', 'Hôtel du Lac', fr(-20), fr(10), 833, 833, 'Ines'], ['F-2026-060', 'Atelier Kram', '31/13/2026', '', 1428, 700, 'Ines'], ['', 'Total', '', '', 6783.5, 3280.75, '']];
const enTexte = (t: (string | number)[][]) => t.map((r) => r.map((x) => (typeof x === 'number' ? x.toFixed(3).replace('.', ',') : x)).join('\t')).join('\n');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const RIEN = { date: '', fournisseur: '', matricule: '', numero: '', objet: '', ht: '', tva: '', timbre: '', ttc: '', paye: '', reste: '', echeance: '' };

let colonneDuReste = 'F';
const importIA: AppelImport = async () => {
  const plan: PlanIA = { nature: 'ventes', vu: 'un registre de 6 factures de vente', caseDuTotal: '', remarques: ['Une date n\'existe pas.'],
    onglets: [{ nom: 'Ventes', premiereLigne: 2, derniereLigne: 7, lignesExclues: [], colonnes: { ...RIEN, numero: 'A', fournisseur: 'B', date: 'C', echeance: 'D', ttc: 'E', reste: colonneDuReste } }] };
  return { stop_reason: 'end_turn', modele: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify(plan) }] };
};
const a = atelier('avant-skanfact-497', null, { importIA, ia: async () => ({ stop_reason: 'end_turn', content: [] }) });
const lu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
// Une date se tape comme ailleurs dans SkanFact, jour d'abord, et se lit en quittant sa case.
const dater = async (p: Page, nom: string, n: number) => { const c = p.locator(`[name="${nom}"] ~ .d-txt`); await c.fill(fr(n)); await c.press('Tab'); };
const HOTEL = { id: 'c1', name: 'Hôtel du Lac', phone: '20 111 222', email: 'compta@hotel-du-lac.tn', matricule: '1234567A/A/M/000' };
const monter = async (qui: string, hash: string, objets: [string, Obj][] = [], options: Obj = {}) => {
  const moi = await a.personne(qui);
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Ateliers du Lac', activity: 'commerce' }, objets });
  const avant = async () => (await e.lire()).filter((o) => o.collection === 'ventesAvant').map((o) => o.contenu as Obj);
  const nombre = (x: unknown) => Number(typeof x === 'object' && x ? (x as Obj)['~n'] : x);
  return { ...await a.ouvrir(moi.jeton, e.ent, hash, options), ...e, moi, avant, nombre };
};
const vieille = (id: string, plus: Obj = {}): [string, Obj] => ['ventesAvant', { id, number: 'F-118', date: jourDe(-75), dueDate: jourDe(-45), clientId: 'c1', subject: 'Portes', ht: null, tva: null, timbre: null, ttc: 1200.5, avoir: false, paye: false, payeLe: '', reste: 700.5, payments: [], source: 'tableur', ...plus }];

describe('1.390.497 : ce que tes clients te devaient avant SkanFact', () => {
  it('la page Factures vide le propose ; la liste collée se montre avant d\'entrer, compte partout, et « Annuler » défait tout', async () => {
    const { p, erreurs, photo, aller, avant, nombre, lire, cx } = await monter('hedi', '#/factures');
    expect(await p.locator('#lf-avant').count()).toBe(0);
    await p.locator('#vide-avant').click();
    await p.locator('#ri-texte').fill(enTexte(LISTE));
    // Ce qui entre, ce qui est déjà en retard, et l'écart avec le total du tableau : la ligne refusée l'explique.
    await expect.poll(() => lu(p, '#ri-bilan')).toBe('4 factures à encaisser · 2 580,750 DT, dont 1 747,750 DT déjà en retard · 3 nouveaux clients. Ton tableau annonce 3 280,750 DT, soit 700,000 DT de plus : regarde les lignes laissées de côté.');
    expect(await lu(p, '#ri-refus')).toContain('1 ligne refusée : elle n\'entre pas. Ligne 7 (F-2026-060, Atelier Kram, 31/13/2026) : « 31/13/2026 » n\'est pas une date : écris-la jour/mois/année, comme 16/10/2026.');
    expect(await p.locator('#ri-apercu [data-col]').evaluateAll((l) => l.map((x) => (x as HTMLSelectElement).value))).toEqual(['number', 'client', 'date', 'dueDate', 'ttc', 'reste', '']);
    expect(await lu(p, '#ri-ignorees')).toBe('Colonne laissée de côté : « Commercial ».');
    expect(await lu(p, '#ri-echeances')).toBe('1 facture sans échéance : SkanFact met le délai du client, sinon celui de tes réglages (30 jours après sa date). Elle se change sur chaque facture.');
    expect([await lu(p, '#ri-payees-z'), await p.locator('#ri-payees').isChecked(), await lu(p, '#ri-ok')]).toEqual(['1 facture est déjà payée : la garder aussi, pour l\'histoire de tes clients', false, 'Reprendre 4 factures']);
    await photo('reprise');
    await p.locator('#ri-ok').click();
    await expect.poll(async () => net((await p.locator('#toast').innerText()))).toContain('4 factures reprises : 2 580,750 DT à encaisser, 3 clients créés');
    await expect.poll(async () => (await avant()).map((v) => [v.number, v.dueDate, nombre(v.reste), v.source]).sort(), { timeout: 15_000 }).toEqual([
      ['F-2026-041', jourDe(-60), 1190, 'tableur'], ['F-2026-044', jourDe(-54), 200.25, 'tableur'], ['F-2026-052', jourDe(-35), 357.5, 'tableur'], ['F-2026-057', jourDe(10), 833, 'tableur']]);
    // La page Factures les dit, sans « aussi » : il n'y en a pas d'autres ; elle ne propose plus de les reprendre.
    expect(await lu(p, '#lf-avant')).toBe('4 factures d\'avant SkanFact restent à encaisser : 2 580,750 DT, dont 1 747,750 DT en retard. Elles gardent leur numéro d\'origine. Les voir');
    expect(await p.locator('#vide-avant').count()).toBe(0);
    await expect.poll(() => lu(p, '#nav-factures')).toBe('4');
    // L'accueil, Clients et Relances disent la même somme (constat 171 : « 0,000 », « 0 client », et une première facture à créer).
    await aller('#/dashboard');
    await expect.poll(() => lu(p, '[data-stat="encaisser"]')).toBe('On te doit 2 580,750 DT · 4 factures d\'avant SkanFact dont 1 747,750 en retard');
    await photo('accueil');
    await aller('#/clients');
    await p.locator('#view').getByRole('button', { name: /^Te doivent/ }).first().click();
    await expect.poll(() => p.locator('#view tr[data-cid]').count()).toBe(3);
    expect(net(await p.locator('#view tbody').innerText())).toContain('2 d\'avant SkanFact');
    await aller('#/relances');
    await expect.poll(() => lu(p, '#rl-tete')).toContain('3 clients à relancer : 1 747,750 DT à récupérer');
    // « Annuler » : les factures et les fiches créées s'en vont ensemble.
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await avant()).length, { timeout: 15_000 }).toBe(0);
    expect((await lire()).filter((o) => o.collection === 'clients' && /Lac|Belvédère|Medina/.test(String((o.contenu as Obj).name)) && !/exemple/.test(String((o.contenu as Obj).name)))).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un fichier Excel ; redonné, rien ne se double ; un modèle vierge se télécharge et se relit dans la même fenêtre', async () => {
    const { p, erreurs, avant, cx } = await monter('leila', '#/clients', [['clients', HOTEL]]);
    // Rien n'est dû : « Te doivent » propose la reprise.
    await p.locator('#view').getByRole('button', { name: /^Te doivent/ }).first().click();
    await p.locator('#lc-reprendre').click();
    const donner = async (buffer: Buffer, name = 'anciennes ventes.xlsx') => { const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#ri-fichier').click()]); await choix.setFiles({ name, mimeType: XLSX, buffer }); };
    await donner(classeurDe([['Ventes', LISTE]]));
    await expect.poll(() => lu(p, '#ri-lu')).toBe('Lu dans « anciennes ventes.xlsx »');
    // Hôtel du Lac a déjà sa fiche : il n'est pas créé une seconde fois.
    expect(await lu(p, '#ri-bilan')).toContain('4 factures à encaisser · 2 580,750 DT, dont 1 747,750 DT déjà en retard · 3 clients, dont 2 nouveaux.');
    await p.locator('#ri-payees').check();
    await expect.poll(() => lu(p, '#ri-ok')).toBe('Reprendre 5 factures');
    await p.locator('#ri-ok').click();
    await expect.poll(async () => (await avant()).length, { timeout: 15_000 }).toBe(5);
    await p.locator('#view').getByRole('button', { name: /^Te doivent/ }).first().click();
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('impayés');
    await p.locator('#pal-res .res[data-i]').filter({ hasText: 'Reprendre mes impayés d\'avant SkanFact' }).first().click();
    await donner(classeurDe([['Ventes', LISTE]]));
    await expect.poll(() => lu(p, '#ri-bilan')).toMatch(/^Rien à reprendre : ces 5 factures sont déjà dans SkanFact\./);
    expect(await p.locator('#ri-ok').isDisabled()).toBe(true);
    // Le modèle : ses titres sont ceux que la fenêtre comprend.
    const [t] = await Promise.all([p.waitForEvent('download'), p.locator('#ri-modele').click()]);
    expect(t.suggestedFilename()).toBe('Modele impayes.xlsx');
    const feuille = dezip(fs.readFileSync(await t.path()))['xl/worksheets/sheet1.xml'] ?? '';
    for (const titre of ['N° de facture', 'Client', 'Reste à payer']) expect(feuille).toContain(titre);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('collée dans la mauvaise fenêtre, une liste de ventes passe dans la reprise d\'un geste, sans l\'IA', async () => {
    const { p, erreurs, cx } = await monter('mourad', '#/catalogue');
    await p.locator('#imp-catalogue, #cat-vide-imp').locator('visible=true').first().click();
    await p.locator('#imp-texte').fill(enTexte(LISTE));
    await p.locator('#imp-autre').waitFor();
    expect(await lu(p, '.imp-autre')).toMatch(/^Cette liste ressemble à une liste de factures à tes clients, pas à un catalogue .*Reprendre ces factures/);
    await p.locator('#imp-autre').click();
    // Le texte suit : rien à recoller, rien n'est parti.
    await expect.poll(() => lu(p, '#ri-bilan')).toContain('4 factures à encaisser · 2 580,750 DT');
    expect(await p.locator('#modal-root .modal').count()).toBe(1);
    // Une case vide dans « Reste à payer » ne veut pas dire payée : la facture entre pour tout son montant, et la fenêtre le dit.
    await p.locator('#ri-texte').fill(enTexte([['N° facture', 'Client', 'Date', 'Montant TTC', 'Reste à payer'], ['F-1', 'Hôtel du Lac', fr(-90), 100, 40], ['F-2', 'Hôtel du Lac', fr(-80), 250, '']]));
    await expect.poll(() => lu(p, '#ri-bilan')).toContain('2 factures à encaisser · 290,000 DT');
    expect(await lu(p, '#ri-muettes')).toBe('1 facture dont ton fichier ne dit pas ce qui est payé : elle entre pour tout son montant.');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('les six colonnes du modèle se lisent ensemble dans la fenêtre d\'un ordinateur, la dernière jusqu\'au bout', async () => {
    const { p, cx } = await monter('rym', '#/factures', [], { viewport: { width: 1280, height: 800 } });
    await p.locator('#vide-avant').click();
    await p.locator('#ri-texte').fill(enTexte(LISTE.slice(0, 6).map((r) => r.slice(0, 6))));
    await p.locator('#ri-bilan').waitFor();
    expect(await p.locator('#ri [data-col]').evaluateAll((l) => l.map((x) => (x as HTMLSelectElement).value))).toEqual(['number', 'client', 'date', 'dueDate', 'ttc', 'reste']);
    await expect.poll(() => p.locator('#ri .imp-cadre').evaluate((x) => x.scrollWidth - x.clientWidth)).toBeLessThanOrEqual(1);
    await cx.close();
  }, 60_000);

  it('sans numéro de facture : une ligne par client, à la date qu\'on donne', async () => {
    const { p, erreurs, photo, avant, nombre, cx } = await monter('samia', '#/factures');
    await p.locator('#vide-avant').click();
    await p.locator('#ri-texte').fill([['Client', 'Solde'], ['Hôtel du Lac', '2 023,000'], ['Garage Belvédère', '200,250'], ['Pharmacie Centrale', '-45,000'], ['TOTAL', '2 178,250']].map((r) => r.join('\t')).join('\n'));
    await expect.poll(() => lu(p, '#ri-bilan')).toBe('2 soldes à encaisser · 2 223,250 DT · 2 nouveaux clients. C\'est le total écrit dans ton tableau.');
    expect(await lu(p, '#ri-faveur')).toMatch(/^1 ligne en faveur de ton client, laissée de côté : Pharmacie Centrale, 45,000 DT\./);
    // La date des soldes se choisit ; l'échéance et le retard en découlent.
    await dater(p, 'ri-le', -60);
    await expect.poll(() => lu(p, '#ri-bilan')).toContain('dont 2 223,250 DT déjà en retard');
    await photo('soldes');
    await p.locator('#ri-ok').click();
    await expect.poll(async () => (await avant()).map((v) => [v.number, v.date, v.dueDate, nombre(v.reste)]).sort((x, y) => Number(y[3]) - Number(x[3])), { timeout: 15_000 }).toEqual([
      [`Solde au ${fr(-60)}`, jourDe(-60), jourDe(-30), 2023], [`Solde au ${fr(-60)}`, jourDe(-60), jourDe(-30), 200.25]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une facture d\'avant se corrige, son règlement se retire, son échéance se propose ; payée en partie, elle ne se supprime pas', async () => {
    const { p, erreurs, photo, aller, avant, nombre, cx } = await monter('karim', '#/client/c1', [['clients', HOTEL], vieille('v1', { payments: [{ id: 'r1', date: jourDe(-40), amount: 500, method: 'especes', accountId: '', reference: 'Reçu 12' }] }), vieille('v2', { number: 'F-119', dueDate: '', ttc: 100, reste: 100 })]);
    expect(await lu(p, '.page-head')).toContain('te doit 800,500 DT dont 700,500 DT en retard');
    await p.locator('.cf-onglets [data-onglet="avant"]').click();
    await expect.poll(() => lu(p, '#cf-avant tbody tr:nth-child(1)')).toMatch(/F-11[89]/);
    // Sans échéance, elle ne se relancerait jamais : la ligne le dit, et la fenêtre propose de la mettre.
    expect(await lu(p, '#cf-avant tr[data-va="v2"]')).toContain('aucune ne se relance pas');
    await p.locator('#cf-avant tr[data-va="v2"] td').nth(1).click();
    await expect.poll(() => lu(p, '#fa-ech-dit')).toBe('Sans échéance, elle ne sera jamais en retard ni relancée.');
    await dater(p, 'fa-ech', -30);
    await p.locator('#fa-ok').click();
    await expect.poll(async () => (await avant()).find((v) => v.number === 'F-119')?.dueDate, { timeout: 15_000 }).toBe(jourDe(-30));
    await expect.poll(() => lu(p, '.page-head')).toContain('te doit 800,500 DT dont 800,500 DT en retard');
    // Un reste qui dépasse ce que ses règlements laissent : refusé, la case montrée.
    await p.locator('#cf-avant tr[data-va="v1"] td').nth(1).click();
    await p.locator('#fa-regles').waitFor();
    await photo('facture');
    await p.locator('#fa-supprimer').click();
    await expect.poll(() => lu(p, '#fa-refus')).toMatch(/règlement/);
    await p.locator('[data-fa-retirer="r1"]').click();
    await expect.poll(async () => nombre((await avant()).find((v) => v.number === 'F-118')?.reste), { timeout: 15_000 }).toBe(1200.5);
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain('500,000 DT retirés : F-118 doit encore 1 200,500 DT');
    // Une neuve, notée à la main : son échéance se remplit d'elle-même.
    await p.locator('#cf-avant-ajouter').click();
    await p.locator('#fa-num').fill('F-131');
    await dater(p, 'fa-date', -10);
    await expect.poll(() => p.locator('[name="fa-ech"]').inputValue()).toBe(jourDe(20));
    expect(await lu(p, '#fa-ech-dit')).toBe('30 jours après sa date, le délai de tes réglages');
    await p.locator('#fa-ttc').fill('75,500');
    await p.locator('#fa-ok').click();
    await expect.poll(async () => (await avant()).map((v) => [v.number, v.dueDate, nombre(v.reste)]).find((v) => v[0] === 'F-131'), { timeout: 15_000 }).toEqual(['F-131', jourDe(20), 75.5]);
    // Elle s'annonce dans « Bientôt échues » (constat 172).
    await aller('#/relances/echues');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone, chaque facture à encaisser tient en largeur : son montant et son bouton se voient sans glisser', async () => {
    const { p, erreurs, photo, cx } = await monter('nour', '#/dashboard', [['clients', HOTEL], vieille('v1')], { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await p.locator('#a-avant').click();
    await p.locator('#va-liste').waitFor();
    await photo('telephone');
    const cadre = await p.locator('#modal-root .modal').last().boundingBox();
    for (const sel of ['.va-r', '[data-va-encaisser]']) {
      const b = await p.locator(`#va-liste ${sel}`).first().boundingBox();
      expect((b?.x ?? 999) + (b?.width ?? 999), sel).toBeLessThanOrEqual((cadre?.x ?? 0) + (cadre?.width ?? 0));
    }
    expect((await p.locator('#va-liste [data-va-encaisser]').first().boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(await p.locator('#va-corps .scroll-x').evaluate((x) => x.scrollWidth - x.clientWidth)).toBeLessThanOrEqual(1);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('l\'IA lit « Reste à payer » : chaque facture garde son reste et prend une échéance ; ce que le fichier tait se demande, sans rien présumer', async () => {
    const { p, erreurs, photo, avant, nombre, cx } = await monter('amira', '#/achats', [['clients', HOTEL]]);
    const donner = async (reste: string) => {
      colonneDuReste = reste;
      const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#import-ia').click()]);
      await choix.setFiles({ name: 'registre.xlsx', mimeType: XLSX, buffer: classeurDe([['Ventes', LISTE]]) });
      await p.locator('#imp-ia-ok').click({ timeout: 20_000 });
      await p.locator('#iva-lignes').waitFor({ timeout: 20_000 });
    };
    await donner('');
    // Le fichier ne dit rien : la question est posée, sans réponse d'avance ; importer sans y répondre la montre.
    expect([await p.locator('#iva-payees').inputValue(), await lu(p, '#iva-payees-l')]).toEqual(['', 'Ton fichier ne dit pas lesquelles sont payées Choisis… elles sont toutes payées elles restent toutes à encaisser']);
    expect((await p.locator('#iva-lignes tbody tr td:nth-child(6)').allInnerTexts()).map(net)).toEqual(Array(6).fill('à dire'));
    await p.locator('#iva-go').click();
    await expect.poll(() => lu(p, '#iva-refus')).toBe('Dis d\'abord si elles sont payées : ton fichier ne le dit pas, et SkanFact ne le devine pas.');
    expect([await p.evaluate(() => document.activeElement?.id), (await avant()).length]).toEqual(['iva-payees', 0]);
    await photo('ia-question');
    await p.locator('#modal-root .modal').last().locator('[data-close]').click();
    await p.locator('#modal-root .modal').waitFor({ state: 'detached' });
    // Il le dit : aucune question, et le reste de chacune.
    await donner('F');
    expect(await p.locator('#iva-payees').count()).toBe(0);
    expect((await p.locator('#iva-lignes tbody tr td:nth-child(6)').allInnerTexts()).map(net)).toEqual(['reste 1 190,000 DT', 'reste 200,250 DT', 'oui', 'reste 357,500 DT', 'reste 833,000 DT', 'reste 700,000 DT']);
    expect(await lu(p, '#iva-bilan')).toBe('4 factures à encaisser · 2 580,750 DT, dont 1 747,750 DT déjà en retard 1 facture sans échéance : SkanFact met le délai du client, sinon celui de tes réglages (30 jours après sa date). Elle se change sur chaque facture.');
    // Une date impossible : sa ligne n'entre pas, et ne prend pas celle du jour.
    const refusee = p.locator('#iva-lignes tbody tr').nth(5);
    expect([net(await refusee.innerText()), await refusee.locator('input').isDisabled()]).toEqual([expect.stringMatching(/^— Atelier Kram nouveau F-2026-060 .* Refusée date illisible \(« 31\/13\/2026 »\)$/), true]);
    expect(await lu(p, '#iva-remarques')).toBe('Une date n\'existe pas.');
    await photo('ia');
    await p.locator('#iva-go').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain('5 factures d\'avant SkanFact importées, 3 clients créés. 2 580,750 DT à encaisser.');
    await expect.poll(async () => (await avant()).map((v) => [v.number, v.dueDate, nombre(v.reste), v.paye]).sort(), { timeout: 15_000 }).toEqual([
      ['F-2026-041', jourDe(-60), 1190, false], ['F-2026-044', jourDe(-54), 200.25, false], ['F-2026-050', jourDe(-40), 0, true], ['F-2026-052', jourDe(-35), 357.5, false], ['F-2026-057', jourDe(10), 833, false]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('chez le client, sans réseau, elle s\'encaisse : sa fenêtre est venue d\'elle-même sur l\'appareil', async () => {
    const { p, erreurs, avant, nombre, cx } = await monter('walid', '#/client/c1', [['clients', HOTEL], vieille('v1')]);
    await expect.poll(() => p.evaluate(async () => !!(await (await caches.open('skanfact-ecrans-2')).match('/v10/avant.js', { ignoreSearch: true }))), { timeout: 30_000 }).toBe(true);
    await cx.setOffline(true);
    await p.locator('.cf-onglets [data-onglet="avant"]').click();
    await p.locator('#cf-avant [data-va-encaisser]').click();
    await p.locator('#va-montant').fill('200,500');
    await p.locator('#va-ok').click();
    await expect.poll(() => lu(p, '#cf-avant .va-r')).toBe('500,000 DT 1 règlement noté');
    // Le réseau revenu, il part tout seul.
    await cx.setOffline(false);
    await expect.poll(async () => nombre((await avant())[0]?.reste), { timeout: 40_000 }).toBe(500);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('qui ne peut que lire voit ce qu\'on te doit, sans un geste pour l\'écrire', async () => {
    const e = await monter('sonia', '#/factures', [['clients', HOTEL], vieille('v1')]);
    const lecteur = await a.personne('lecteur');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [lecteur.email, e.ent, ['lecture']]);
    const v = await a.ouvrir(lecteur.jeton, e.ent, '#/factures'), { p } = v;
    expect(await lu(p, '#lf-avant')).toContain('1 facture d\'avant SkanFact reste à encaisser : 700,500 DT');
    await p.locator('#lf-avant-voir').click();
    await p.locator('#va-liste').waitFor();
    expect([await p.locator('[data-va-encaisser]').count(), await p.locator('#va-importer').count()]).toEqual([0, 0]);
    await p.locator('#va-liste tr[data-va] td').nth(1).click();
    await p.locator('#fa-num').waitFor();
    expect([await p.locator('#fa-num').isDisabled(), await p.locator('#fa-ok').count(), await p.locator('#fa-supprimer').count()]).toEqual([true, 0, 0]);
    expect(v.erreurs).toEqual([]);
    await v.cx.close(); await e.cx.close();
  }, 90_000);
});
