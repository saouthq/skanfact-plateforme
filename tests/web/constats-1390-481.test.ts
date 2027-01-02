// Ce que la session des vidéos a relevé sur les écrans de l'entreprise (1.390.481 ; constats 27 à 34, 65, 70, 79, 84 à 86, 95, P6-3, P6-11 du 29/12/2026), refait à la souris.
//   - une affaire : son coût prévu vient du budget quand le devis n'en dit rien ; rattacher se fait sur toute la ligne ; une semaine d'heures annonce le coût qu'affichera le dossier ;
//   - « voir les marges » mène au tableau du chiffre, la même année ; un contrat qui n'a fait qu'une facture se lit au singulier, et son nom sans virgule qui pend ;
//   - quitter « Objet » pour l'échéance ouvre du premier clic ; rouvrir se fait par mois ; une promotion finie ne propose pas « la liste suivante, pour un an » ;
//   - un commercial ne lit pas « Pas encore de comptable relié » d'un cabinet relié, ni « Encore 1 geste » pour un geste qui n'est pas le sien.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { ouvrirOnglet } from './livres.ts';

const a = atelier('constats-481');
const C = ecranDeLaPlateforme('core.js') as Obj;
// L'année d'avant celle de la facture du contrat (datée d'il y a trois jours) : les premiers jours de janvier, « l'an dernier » la contiendrait aussi.
const HIER_AN = String(Number(jourDe(-3).slice(0, 4)) - 1);
const ligne = (label: string, unitPrice: number, plus: Obj = {}): Obj => ({ label, description: '', qty: 1, unit: 'u', unitPrice, vatRate: 19, ...plus });
const piece = (id: string, type: string, date: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, type, number: '', status: 'brouillon', clientId: 'c1', date, dueDate: date, subject: '', createdAt: 1, currency: 'DT', applyStamp: false,
  discountRate: 0, withholdingRate: 0, regimeTva: 'reel', calcul: 2, payments: [], lines, ...plus });
const achat = (id: string, date: string, ht: number, plus: Obj = {}): Obj => ({ id, kind: 'facture', nature: 'service', number: `F-${id}`, date, dueDate: date, supplierId: 's1', subject: 'Bois', currency: 'DT', payments: [], attachments: [], withholdingRate: 0, fees: 0, createdAt: 2,
  lines: [{ ...ligne('Bois', ht), destination: 'charge' }], ...plus });
const client: [string, Obj] = ['clients', { id: 'c1', name: 'Café El Walima' }];
const lu = (p: Page, s: string) => p.locator(s).first().innerText().then(net).catch(() => '');
const menuDe = async (p: Page, texte: RegExp) => { await p.locator('[data-rowmenu="A"]:visible').first().click(); await p.getByRole('menuitem').filter({ hasText: texte }).first().click(); };

describe('constats des vidéos, 1.390.481 : l\'entreprise', () => {
  it('une affaire : le budget fait le coût prévu, un coût que personne n\'a dit est « inconnu », et l\'état des chantiers ne dit pas « sans devis » d\'un chantier qui en a un', async () => {
    const nadia = await a.personne('Nadia');
    const affaire = (id: string, name: string, plus: Obj = {}): [string, Obj] => ['projects', { id, name, clientId: 'c1', status: 'en cours', startDate: jourDe(-20), createdAt: 1, ...plus }];
    const e = await a.entreprise(nadia.jeton, { objets: [client, ['suppliers', { id: 's1', name: 'Bois du Sahel' }], affaire('A', 'Cuisine Ben Salah', { budget: 1500 }), affaire('B', 'Placards Ennasr'), affaire('T', 'Terrasse'),
      ['documents', piece('qA', 'devis', jourDe(-18), [ligne('Cuisine', 2600)], { number: 'DEV-1', status: 'accepté', projectId: 'A' })], ['documents', piece('qB', 'devis', jourDe(-18), [ligne('Placards', 2600)], { number: 'DEV-2', status: 'accepté', projectId: 'B' })],
      ['purchases', achat('aA', jourDe(-9), 1201, { projectId: 'A' })], ['purchases', achat('aB', jourDe(-8), 1201, { projectId: 'B' })], ['purchases', achat('aT', jourDe(-7), 300, { projectId: 'T' })], ['purchases', achat('aLibre', jourDe(-6), 75.5)]] });
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/affaire/A'), { p } = v;
    await expect.poll(() => lu(p, '.mg-prevu'), { timeout: 20_000 }).toContain('d\'après 1 devis non refusé et le budget de l\'affaire');
    const kase = (nom: string) => p.locator('.mg-pr-k').filter({ hasText: nom });
    expect(net(await kase('Coût').innerText())).toBe('Coût 1 201,000 DT prévu 1 500,000 DT − 299,000 DT');
    expect(await kase('Coût').locator('.rouge').count()).toBe(0);
    expect(net(await kase('Marge').innerText())).toContain('prévu 1 100,000 DT');
    await v.photo('1-affaire-budget');

    // Rattacher un achat : la ligne répond, pas seulement sa case ; un second clic la rend.
    await menuDe(p, /Des achats déjà saisis/);
    const rang = p.locator('tr[data-rp="aLibre"]'), coche = () => rang.locator('input[type=checkbox]').isChecked();
    await rang.locator('td').nth(2).click();
    expect(await coche()).toBe(true);
    expect(net(await p.locator('#rp-ok').innerText())).toBe('Rattacher 1 pièce');
    await rang.locator('td').last().click();
    expect(await coche()).toBe(false);
    await rang.locator('input[type=checkbox]').click();
    expect(await coche()).toBe(true);
    await p.locator('#rp-ok').click();
    await expect.poll(async () => (await e.objet('purchases', 'aLibre'))?.contenu.projectId, { timeout: 15_000 }).toBe('A');

    await v.aller('#/affaire/B');
    await expect.poll(() => lu(p, '.mg-prevu'), { timeout: 15_000 }).toContain('aucune ligne n\'a de coût : donne un budget à l\'affaire pour comparer');
    expect(net(await kase('Coût').innerText())).toBe('Coût 1 201,000 DT prévu : inconnu');
    expect(await p.locator('.mg-prevu .rouge').count()).toBe(0);
    await v.photo('2-affaire-inconnu');

    await v.aller('#/marges');
    await p.locator('#mg-etat').click({ timeout: 15_000 });
    // Jusqu'à fin mars, la fenêtre propose la fin de l'année d'avant (la clôture) : ces chantiers-là ont commencé depuis.
    await p.locator('.mg-etat-vite').getByRole('button', { name: 'Aujourd\'hui', exact: true }).click();
    await expect.poll(() => lu(p, '#mg-etat-corps'), { timeout: 10_000 }).toContain('2 chantiers sans coût prévu (ni devis chiffré, ni budget) : leur avancement ne se calcule pas.');
    const etat = await p.locator('#mg-etat-corps tbody tr').evaluateAll((l) => Object.fromEntries(l.map((tr) => [(tr as HTMLElement).dataset.pid, (tr.querySelector('[data-l="Avancement"]')?.textContent ?? '').trim()])));
    expect(etat).toEqual({ A: '85,1 %', B: 'coût prévu inconnu', T: 'sans devis' });
    await v.photo('3-etat-chantiers');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('« Noter une semaine » annonce le coût que le dossier de l\'affaire affiche ensuite', async () => {
    const nadia = await a.personne('Nadia'), salaire = 1187.35;
    const e = await a.entreprise(nadia.jeton, { objets: [client, ['projects', { id: 'A', name: 'Cuisine Ben Salah', clientId: 'c1', status: 'en cours', startDate: jourDe(-20), createdAt: 1 }],
      ['employees', { id: 'e1', name: 'Karim Trabelsi', grossSalary: salaire, contract: 'cdi', hireDate: '2025-01-01', createdAt: 1 }]] });
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/affaire/A'), { p } = v;
    await p.locator('#view h1').waitFor({ timeout: 20_000 });
    await menuDe(p, /Une semaine d'heures/);
    await p.locator('#hs-corps .hs-c').first().waitFor({ timeout: 10_000 });
    const jours = await p.locator('#hs-corps .hs-c').evaluateAll((l) => l.map((i) => (i as HTMLElement).dataset.d ?? ''));
    // Des heures où l'arrondi de la semaine et la somme des jours arrondis diffèrent, au coût de cette semaine-là : sans elles, l'essai ne prouverait rien.
    const cout = await p.evaluate((iso) => { const w = window as unknown as { SkanCore: { coutHoraire: (...x: unknown[]) => { coutMois: number; heuresMois: number } } }; void iso; return typeof w.SkanCore.coutHoraire === 'function'; }, jours[0]);
    expect(cout).toBe(true);
    const dossier: Obj = { company: C.DEFAULT_COMPANY, employees: [{ id: 'e1', name: 'Karim Trabelsi', grossSalary: salaire, contract: 'cdi', hireDate: '2025-01-01' }], payslips: [], projectTime: [], payrollSettings: {} };
    const ch = C.coutHoraire(dossier, 'e1', Number(jours[0]?.slice(0, 4)), Number(jours[0]?.slice(5, 7)));
    const heures = Array.from({ length: 32 }, (_, i) => (i + 1) / 4).find((h) => C.round3(5 * h * ch.coutMois / ch.heuresMois) !== C.round3(5 * C.coutDesHeures(ch, h))) ?? 0;
    for (let i = 0; i < 5; i++) await p.locator('#hs-corps .hs-c').nth(i).fill(String(heures).replace('.', ','));
    const annonce = /qui coûtent (.+?) à l'affaire/.exec(await lu(p, '#hs-effet'))?.[1];
    expect(annonce).toMatch(/\d,\d{3} DT$/);
    await p.getByRole('button', { name: 'Noter ces heures', exact: true }).click();
    await expect.poll(async () => (await e.lire()).filter((x) => x.collection === 'projectTime').length, { timeout: 15_000 }).toBe(5);
    // Le dossier : « Heures (…) » porte le même montant.
    await expect.poll(async () => net(await p.locator('.mg-dont-l[data-ong="heures"] .num').innerText().catch(() => '')), { timeout: 15_000 }).toBe(annonce);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 90_000);

  it('« voir les marges » mène au tableau de ce chiffre, la même année ; un contrat d\'une facture se lit au singulier, sans virgule qui pend, et ne promet pas un brouillon tout seul', async () => {
    const nadia = await a.personne('Nadia');
    const e = await a.entreprise(nadia.jeton, { objets: [client, ['documents', piece('f1', 'facture', `${HIER_AN}-11-05`, [ligne('Site', 1000, { unitCost: 400 })])], ['documents', piece('f2', 'facture', jourDe(-3), [ligne('Entretien', 90, { unitCost: 10 })], { recurringId: 'r1' })],
      ['recurring', { id: 'r1', clientId: 'c1', subject: 'Entretien du site web, {mois}', every: 'month', startDate: jourDe(-3), nextDate: jourDe(27), active: true, currency: 'DT', lines: [ligne('Entretien', 90)], createdAt: 1 }]] });
    await e.emettre('f1', '1190.000'); await e.emettre('f2', '107.100');
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/marges'), { p } = v;
    const onglet = () => p.locator('#mg-tabs [aria-selected="true"]').getAttribute('data-tab');
    await p.locator('#mg-tabs [data-tab="contrats"]').click({ timeout: 20_000 });
    await expect.poll(() => lu(p, '#mg-body tfoot .pied-t'), { timeout: 10_000 }).toBe('Total 1 contrat · 1 facture émise');
    expect(await lu(p, '#mg-body tbody td.cn b')).toBe('Entretien du site web');
    await p.locator('#mg-tabs [data-tab="seuil"]').click();
    await v.aller('#/stats');
    await p.locator('#s-year').selectOption(HIER_AN, { timeout: 15_000 });
    await expect.poll(() => lu(p, '#s-c-marge b'), { timeout: 10_000 }).toContain('600,000');
    await p.locator('#s-c-marge').click();
    await expect.poll(onglet, { timeout: 15_000 }).toBe('analyse');
    expect(await p.locator('#mg-year').inputValue()).toBe(HIER_AN);
    await expect.poll(() => lu(p, '#mg-body tfoot'), { timeout: 10_000 }).toContain('600,000');
    await v.aller('#/contrat/r1');
    await expect.poll(() => v.vue(), { timeout: 15_000 }).toContain('SkanFact te proposera le brouillon ce jour-là, à l\'accueil et ici. Rien à faire d\'ici là.');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('nouveau devis : l\'objet tapé, le premier clic sur « Valable jusqu\'au » ouvre ; « Modèle » dit quel modèle manque', async () => {
    const nadia = await a.personne('Nadia');
    const e = await a.entreprise(nadia.jeton, { objets: [client, ['templates', { id: 'm1', name: 'Site vitrine', type: 'devis', subject: 'Site', lines: [ligne('Site', 900)], createdAt: 1 }]] });
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/doc/new/devis/client/c1'), { p } = v;
    const objet = p.locator('#f-head [name=subject]');
    await objet.waitFor({ timeout: 20_000 });
    await objet.click();
    await p.keyboard.type('Site vitrine de la boutique', { delay: 15 });
    // La souris d'une personne : appuyer, puis lâcher, sur le texte du bouton. Quitter « Objet » entre les deux ne doit pas le lui retirer.
    const b = (await p.locator('#ed-ech small').boundingBox());
    if (!b) throw new Error('le bouton de la validité ne se voit pas');
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up();
    await expect.poll(() => p.locator('#ed-ech').getAttribute('aria-expanded'), { timeout: 3_000 }).toBe('true');
    expect(await p.locator('[data-dl]').count()).toBeGreaterThan(2);
    // Le délai choisi se lit tout de suite sur le bouton.
    await p.locator('[data-dl]').last().click();
    const dit = await lu(p, '#ed-ech');
    expect(dit).toMatch(/\d\d\/\d\d\/\d{4}/);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();

    // Un modèle de devis existe : la facture dit qu'il manque un modèle de FACTURE. (Une page neuve : quitter un devis commencé demande d'abord.)
    const f = await a.ouvrir(nadia.jeton, e.ent, '#/doc/new/facture/client/c1');
    await f.p.locator('#ed-modele').click({ timeout: 20_000 });
    await expect.poll(() => lu(f.p, '#pop-tpl-l'), { timeout: 5_000 }).toBe('Aucun modèle de facture pour l\'instant : enregistre une facture comme modèle, elle sera ici.');
    expect(f.erreurs).toEqual([]);
    await f.cx.close();
  }, 90_000);

  it('rembourser commence par une majuscule ; une promotion finie n\'offre pas « la liste suivante », une liste de clients si', async () => {
    const nadia = await a.personne('Nadia');
    const liste = (id: string, nom: string, plus: Obj): [string, Obj] => ['priceLists', { id, nom, categorie: '', clientIds: [], depuis: jourDe(-30), jusquau: jourDe(-2), lignes: [{ itemId: 'a1', prix: 8 }], createdAt: 1, ...plus }];
    const e = await a.entreprise(nadia.jeton, { objets: [client, ['catalog', { id: 'a1', label: 'Savon', price: 10, unit: 'u', vatRate: 19, createdAt: 1 }],
      liste('promo', 'Fêtes de fin d\'année', { pourTous: true }), liste('encore', 'Promo du mois', { pourTous: true, jusquau: jourDe(5) }), liste('rev', 'Revendeurs', { clientIds: ['c1'] }),
      ['documents', piece('f1', 'facture', jourDe(-10), [ligne('Savon', 100)])]] });
    await e.emettre('f1', '119.000');
    const f = await e.objet('documents', 'f1') as Obj;
    await e.changer('documents', 'f1', { payments: [{ id: 'p1', date: jourDe(-5), amount: 119, method: 'virement' }, { id: 'p2', date: jourDe(-4), amount: 47, method: 'virement' }], updatedAt: 9 });
    expect(f.contenu.number).toMatch(/^FAC-/);
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/listeprix/promo'), { p } = v;
    await expect.poll(() => lu(p, '#ed-geste'), { timeout: 20_000 }).toContain(`Promotion terminée le ${C.fmtDate(jourDe(-2))} : les prix du catalogue ont repris. Pour la refaire, « Dupliquer ».`);
    expect(await p.locator('#lp-suite, #ed-geste .btn-primary').count()).toBe(0);
    await v.photo('4-promotion-finie');
    await v.aller('#/listeprix/encore');
    await expect.poll(() => lu(p, '#ed-geste'), { timeout: 15_000 }).toContain('dans 5 jours) : le lendemain, les prix du catalogue reprennent seuls.');
    await v.aller('#/listeprix/rev');
    await expect.poll(() => p.locator('#lp-suite').count(), { timeout: 15_000 }).toBe(1);
    await v.aller('#/listesprix');
    // La fin d'une promotion, dans cinq jours, n'est pas une alerte.
    await expect.poll(() => lu(p, '#lp-resume'), { timeout: 15_000 }).toContain('Promo du mois — dans 5 jours');
    expect(await p.locator('#lp-resume .ambre').count()).toBe(0);
    await v.aller('#/doc/f1/rembourser');
    await expect.poll(() => lu(p, '#modal-root .modal'), { timeout: 20_000 }).toMatch(/Trop-perçu à rendre : 47,000 DT · l'argent sort de ton compte/);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('rouvrir : on choisit un mois, la phrase dit ceux qui se rouvrent avec lui et ce qui reste clôturé', async () => {
    const nadia = await a.personne('Nadia');
    const e = await a.entreprise(nadia.jeton, { objets: [client, ['documents', piece('f1', 'facture', '2026-09-10', [ligne('Pose', 100)])], ['documents', piece('f2', 'facture', '2026-11-10', [ligne('Pose', 100)])]] });
    const r = await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, nadia.jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: '2026-11-30' },
      { collection: '_racine', cle: 'closureLog', rang: null, revision: null, contenu: [{ id: 'k1', action: 'cloture', until: '2026-11-30', previous: '', at: Date.now(), by: 'Nadia', reason: '' }] }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/compta'), { p } = v;
    await ouvrirOnglet(p, 'clotures');
    await p.locator('#do-reopen').click();
    const mois = p.locator('#modal-root [name=mois]');
    expect(await mois.locator('option').allInnerTexts()).toEqual(['novembre 2026', 'octobre 2026', 'septembre 2026', 'Tous : plus aucun mois clôturé']);
    expect(await lu(p, '#rf-dit')).toBe('Seul novembre 2026 se rouvre. Tout reste clôturé jusqu\'au 31/10/2026.');
    await mois.selectOption('2026-10');
    expect(await lu(p, '#rf-dit')).toBe('2 mois se rouvrent, d\'octobre 2026 à novembre 2026 : un mois ne se rouvre pas sans ceux qui le suivent. Tout reste clôturé jusqu\'au 30/09/2026.');
    await v.photo('5-rouvrir');
    await mois.selectOption('tout');
    expect(await lu(p, '#rf-dit')).toContain('Plus aucun mois ne sera clôturé.');
    await mois.selectOption('2026-11');
    await p.locator('#modal-root [name=reason]').fill('Facture d\'achat retrouvée');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await e.objet('_racine', 'closedUntil'))?.contenu, { timeout: 15_000 }).toBe('2026-10-31');
    // Le 1er novembre est ouvert : la page dit jusqu'où tout reste clos.
    await expect.poll(() => lu(p, '#clot-etat'), { timeout: 10_000 }).toContain('Tout ce qui est daté jusqu\'au 31/10/2026 est clos');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 90_000);

  it('un commercial, dans ses Réglages : ce qui est à lui ; le cabinet relié se dit relié, sans bouton vers une page fermée ; la propriétaire garde ses gestes', async () => {
    const nadia = await a.personne('Nadia'), sami = await a.personne('Sami'), hela = await a.personne('Hela');
    const e = await a.entreprise(nadia.jeton, { societe: { accountantEmail: '' }, objets: [client] });
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [sami.email, e.ent, ['commercial']]);
    const sans = await a.ouvrir(sami.jeton, e.ent, '#/parametres');
    const carte = (p: Page) => p.locator('#rg-groupes [data-rg-page="comptable"] .cv');
    await expect.poll(() => lu(sans.p, '#rg-acompl'), { timeout: 20_000 }).toBe('Ici, tu règles ce qui est à toi Ton compte, tes appareils, l\'affichage. Les réglages de l\'entreprise se lisent : le propriétaire ou un administrateur les change.');
    expect(net(await carte(sans.p).innerText())).toBe('Pas encore de comptable relié');
    expect(await sans.p.locator('#rg-groupes .cv.att').count()).toBe(0);
    await sans.photo('6-reglages-commercial');
    await sans.cx.close();
    // Le cabinet se relie : le commercial n'a pas la messagerie, il l'apprend par le mandat.
    const cab = String((await a.api('POST', '/cabinets', hela.jeton, { nom: 'Cabinet Kairouan' })).corps.id);
    await a.admin.query(`insert into socle.mandat (entreprise, cabinet, perimetre, statut, debut) values ($1, $2, '{comptabilite,declarations}', 'actif', current_date - 1)`, [e.ent, cab]);
    const avec = await a.ouvrir(sami.jeton, e.ent, '#/parametres');
    await expect.poll(async () => net(await carte(avec.p).innerText().catch(() => '')), { timeout: 20_000 }).toBe('Ton cabinet travaille dans ton dossier');
    await avec.aller('#/parametres/comptable');
    await expect.poll(() => lu(avec.p, '#cab-renvoi'), { timeout: 15_000 }).toBe('Ton cabinet est relié : il travaille dans tes pièces.');
    expect(await avec.p.locator('#go-cabinet').count()).toBe(0);
    await avec.cx.close();
    const n = await a.ouvrir(nadia.jeton, e.ent, '#/parametres');
    await expect.poll(() => lu(n.p, '#rg-acompl h2'), { timeout: 20_000 }).toMatch(/^Encore \d+ gestes? et tout est réglé$/);
    expect(await n.p.locator('#rg-acompl li').count()).toBeGreaterThan(0);
    expect([...sans.erreurs, ...avec.erreurs, ...n.erreurs]).toEqual([]);
    await n.cx.close();
  }, 120_000);

  it('au téléphone, une seule facture ne se répète pas dans une carte des totaux : le titre de son mois n\'est pas une ligne', async () => {
    const nadia = await a.personne('Nadia');
    const e = await a.entreprise(nadia.jeton, { objets: [client, ['documents', piece('f1', 'facture', jourDe(-40), [ligne('Cuisine', 1200)], { dueDate: jourDe(-10) })], ['documents', piece('f2', 'facture', jourDe(-2), [ligne('Placards', 300)], { dueDate: jourDe(28) })]] });
    await e.emettre('f1', '1428.000');
    await e.emettre('f2', '357.000');
    const v = await a.ouvrir(nadia.jeton, e.ent, '#/factures', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), { p } = v;
    const cartes = () => p.locator('table.list[data-cartes] > tbody > tr:not(.mois)').count(), total = () => p.locator('table.list[data-cartes] > tfoot').first().evaluate((x) => x.getBoundingClientRect().height);
    await expect.poll(cartes, { timeout: 20_000 }).toBe(2);
    expect(await total()).toBeGreaterThan(40);
    await p.getByRole('button', { name: /En retard/ }).first().tap();
    await expect.poll(cartes, { timeout: 10_000 }).toBe(1);
    expect(await p.locator('table.list[data-cartes] > tbody > tr.mois').count()).toBe(1);
    expect(await total()).toBe(0);
    await v.photo('7-une-facture-telephone');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 90_000);
});
