// De la commande à sa facture en route (1.390.509 ; docs/commandes-fournisseurs.md, C12), joué à la souris et au pouce. L'usine facture avant d'expédier : la facture se remplit depuis la
// commande, et la marchandise ne s'attend plus qu'une fois. Saisie ou importée sans passer par sa commande, elle la retrouve ; déjà reçue, elle n'entre pas deux fois en stock. Le
// calcul se prouve à part (tests/moteur/commande-en-route-1390-509.test.ts). Chiffres et noms inventés.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('commande-en-route-1390-509');
const voulu = (itemId: string, label: string, qty: number, prix: number, plus: Obj = {}): Obj => ({ itemId, label, description: '', qty, unit: 'pièce', unitPrice: prix, vatRate: 0, ...plus });
const commande = (id: string, jours: number, due: number, lines: Obj[], plus: Obj = {}): [string, Obj] => ['supplierOrders', { id, type: 'commandeFournisseur', number: `BCF-${id}`, status: 'envoyée', date: jourDe(-jours), dueDate: jourDe(due), supplierId: 'yiwu', reference: '',
  currency: 'USD', exchangeRate: 3.15, discountRate: 0, notes: '', createdAt: 1000 - jours, lines, ...plus }];
const facture = (id: string, number: string, jours: number, lines: Obj[], plus: Obj = {}): [string, Obj] => ['purchases', { id, kind: 'facture', number, date: jourDe(-jours), dueDate: jourDe(30), supplierId: 'yiwu', currency: 'USD', exchangeRate: 3.15,
  fees: 0, withholdingRate: 0, payments: [], attachments: [], createdAt: 1000 - jours, lines: lines.map((l) => ({ destination: 'stock', deductible: true, ...l })), ...plus }];
const FICHES: [string, Obj][] = [['suppliers', { id: 'yiwu', name: 'Yiwu Trade', country: 'Chine', currency: 'USD' }], ['suppliers', { id: 'sfax', name: 'Bois de Sfax', matricule: '1234567A/M/000' }],
  ...([['lan', 'Lanterne'], ['pot', 'Pot en terre'], ['mir', 'Miroir']] as const).map(([id, label], i): [string, Obj] => ['catalog', { id, code: `RF-${i}`, label, tracked: true, unit: 'pièce', unitPrice: 75, vatRate: 19, unitCost: 0 }])];
const LANTERNES = [voulu('lan', 'Lanterne', 300, 9.5), voulu('pot', 'Pot en terre', 500, 2.2)];
const OBJETS = [...FICHES, commande('4', 40, 14, LANTERNES)];
const LARGE = { viewport: { width: 1440, height: 1000 } }, TEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const chez = async (qui: string, hash: string, o: { objets?: [string, Obj][]; opts?: Obj } = {}) => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets: o.objets ?? OBJETS, societe: { activity: 'gros' } });
  return { ...e, jeton, ...await a.ouvrir(jeton, e.ent, hash, { ...LARGE, ...o.opts }) };
};
type Fenetre = { SkanCore: { stockOf: (d: unknown, id: string) => { qty: number }; commandesEnCoursDeLArticle: (d: unknown, id: string) => Obj[] }; __data: Record<string, Obj[]> };
const stock = (p: Page, ...ids: string[]) => p.evaluate((xs) => { const f = window as unknown as Fenetre; return xs.map((id) => f.SkanCore.stockOf(f.__data, id).qty); }, ids);
const attendu = (p: Page, id: string) => p.evaluate((i) => { const f = window as unknown as Fenetre; return f.SkanCore.commandesEnCoursDeLArticle(f.__data, i).map((x) => [x.number, x.reste]); }, id);
const achats = (p: Page) => p.evaluate(() => ((window as unknown as Fenetre).__data.purchases ?? []).map((x) => [x.number, x.enRoute ?? false, x.attendueLe ?? '', ...(x.lines as Obj[]).map((l) => (l.origine ? `${l.itemId}:${l.qty}:${(l.origine as Obj).commande}/${(l.origine as Obj).ligne}${l.recue ? ':recue' : ''}` : `${l.itemId}:${l.qty}`))]));
const texte = (p: Page, s: string) => p.locator(s).last().innerText({ timeout: 500 }).then(net).catch(() => '');
const jour = (iso: string) => iso.split('-').reverse().join('/');
const an = jourDe(0).slice(0, 4);
// L'écran n'écrit l'année que si ce n'est pas celle-ci.
const dit = (iso: string) => (iso.startsWith(an) ? jour(iso).slice(0, 5) : jour(iso));
const etapes = (p: Page) => p.locator('#cf-frise li').evaluateAll((l) => l.map((x) => [(x.querySelector('b') as HTMLElement).innerText, x.className.trim(), (x.querySelector('.ed-fr-geste') as HTMLElement | null)?.innerText.trim() ?? ''])).then((l) => l.map((x) => x.map(net)));
const boutons = (p: Page) => p.locator('#ed-geste button:visible, #ed-geste a.btn:visible').allInnerTexts().then((l) => l.map(net));

describe('de la commande à sa facture en route (1.390.509)', () => {
  it('à l\'étranger, l\'étape suivante est sa facture : elle se remplit depuis la commande, dite en route ; son arrivée se note depuis la commande', async () => {
    const x = await chez('hedi', '#/commandef/4'), { p } = x;
    await p.locator('#cf-facture-avant').waitFor({ timeout: 20_000 });
    expect([await etapes(p), await boutons(p)]).toEqual([[['Préparée', 'fait', ''], ['Envoyée', 'fait', ''], ['Facturée', '', 'Saisir sa facture'], ['Reçue', '', '']], ['Saisir sa facture…', 'Recevoir']]);
    await p.locator('#cf-facture-avant').click();
    await expect.poll(() => p.locator('#b-lines tr input[data-k=label]').evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value))).toEqual(['Lanterne', 'Pot en terre']);
    expect([await p.locator('#b-lines input[data-k=qty]').evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value)), await p.locator('[name=currency]').inputValue(), await p.locator('[name=exchangeRate]').inputValue(), await p.locator('#ac-enroute [name=attendueLe]').inputValue()])
      .toEqual([['300', '500'], 'USD', '3,15', jourDe(14)]);
    expect([await texte(p, '#b-commande'), await texte(p, '#ac-avant')]).toEqual(['Facture la commande BCF-4 : ce qui est sur cette facture ne s\'y attend plus. Détacher', expect.stringContaining('En route : 2 articles, 800 pièces, en stock à l\'arrivée')]);
    expect(await texte(p, '#ac-avant')).not.toMatch(/commande.*attend/);
    await p.locator('[name=number]').fill('CI-88');
    await p.locator('#save').click();
    await p.locator('#ac-route').waitFor({ timeout: 10_000 });
    expect(await texte(p, '#lecture-piece')).toContain('Commande BCF-4 Objet');
    // La marchandise s'annonce une fois : sur la facture.
    expect([await achats(p), await attendu(p, 'lan'), await stock(p, 'lan')]).toEqual([[['CI-88', true, jourDe(14), 'lan:300:4/0', 'pot:500:4/1']], [['CI-88', 300]], [0]]);

    await x.aller('#/commandef/4');
    await p.locator('#cf-arrivee').waitFor({ timeout: 10_000 });
    expect([await texte(p, '.ed-h1 .badge'), await etapes(p), await boutons(p)]).toEqual(['facturée, en route', [['Préparée', 'fait', ''], ['Envoyée', 'fait', ''], ['Facturée', 'fait', ''], ['Reçue', '', 'Elle est arrivée…']], ['Elle est arrivée…']]);
    expect(await texte(p, '#ed-geste')).toContain(`En route : 2 articles, 800 pièces, attendue le ${dit(jourDe(14))}. Ton stock ne bouge qu'à l'arrivée.`);
    expect(await texte(p, '#receptions-panel')).toContain(`Lanterne (pièce) 300 300 0 0 Pot en terre (pièce) 500 500 0 0 Facture : CI-88 (en route, attendue le ${dit(jourDe(14))})`);
    // Ses lignes sont celles que la facture reprend, rang par rang : elles ne bougent plus, et la commande ne se supprime pas.
    expect([await p.locator('#cf-lines input[data-k=qty]').first().isDisabled(), await texte(p, '#cf-figee'), await p.locator('#cf-head [name=status] option').allInnerTexts()])
      .toEqual([true, 'Cette commande a déjà sa facture : ses lignes ne changent plus (la facture s\'y rattache ligne par ligne).', ['Facturée, en route', 'Soldée']]);
    await p.locator('#more-btn').click(); await p.locator('#cf-del').click();
    await expect.poll(() => x.toast()).toContain('La commande BCF-4 a sa facture (CI-88)');
    await p.locator('#cf-arrivee').click();
    await p.locator('#ar-ok').click();
    await expect.poll(() => texte(p, '.ed-h1 .badge')).toBe('reçue et facturée');
    expect([await etapes(p).then((l) => l.map((e) => e[1])), await stock(p, 'lan', 'pot'), await attendu(p, 'lan'), await texte(p, '#ed-geste')]).toEqual([['fait', 'fait', 'fait', 'fait'], [300, 500], [], expect.stringContaining('Reçue et facturée : plus rien n\'attend.')]);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('en deux envois : ce que l\'usine n\'a pas facturé reste attendu, se facture ou se reçoit ; la liste le dit dans la devise de la commande', async () => {
    const x = await chez('sami', '#/commandesf', { objets: [...FICHES, commande('4', 40, -2, LANTERNES), commande('5', 9, 3, [voulu('mir', 'Miroir', 40, 28)], { supplierId: 'sfax', currency: 'DT', exchangeRate: 1 }),
      facture('p1', 'CI-88', 20, [voulu('lan', 'Lanterne', 200, 9.5, { origine: { commande: '4', ligne: 0 } }), voulu('pot', 'Pot en terre', 500, 2.2, { origine: { commande: '4', ligne: 1 } })], { enRoute: true, attendueLe: jourDe(6) })] }), { p } = x;
    const lignes = () => p.locator('#cf-list tbody tr').evaluateAll((l) => l.map((t) => [0, 4, 5, 6].map((i) => (t.children[i] as HTMLElement).innerText))).then((l) => l.map((t) => t.map(net)));
    await p.locator('#cf-list tbody tr').first().waitFor({ timeout: 20_000 });
    // 100 lanternes jamais facturées et ce qui est en route : 3 950 dollars, pas 12 442 ; en retard, puisqu'il manque une part.
    expect(await lignes()).toEqual([['BCF-5', 'envoyée', '1 120,000 DT', '1 120,000 DT'], ['BCF-4', 'envoyée en retard', '3 950,00 USD', '3 950,00 USD']]);
    // 100 lanternes à 9,50 dollars et 3,15 : 2 992,500 ; avec les miroirs, 4 112,500. Ce qui est facturé est une dette, plus un engagement.
    expect(await texte(p, '#cf-resume .mg-chiffre:first-child')).toBe('En cours 2 4 112,500 DT HT engagés');
    // Du plus gros reste au plus petit : 3 950 dollars valent plus que 1 120 dinars.
    await p.locator('#cf-list th', { hasText: 'Reste à recevoir' }).click();
    expect((await lignes()).map((t) => t[0])).toEqual(['BCF-4', 'BCF-5']);

    await x.aller('#/commandef/4');
    await p.locator('#cf-arrivee').waitFor({ timeout: 10_000 });
    expect([await etapes(p).then((l) => l.map((e) => e.slice(1))), await boutons(p)]).toEqual([[['fait', ''], ['fait', ''], ['partiel', ''], ['alerte', 'Elle est arrivée…']], ['Elle est arrivée…', 'Saisir une autre facture…', 'Recevoir le reste']]);
    // La réception ne reprend que ce qu'aucune facture n'a pris ; davantage se dit avant de valider.
    await p.locator('#cf-recevoir').click();
    await p.locator('#rec-valider').waitFor({ timeout: 10_000 });
    expect(await p.locator('[data-rq]').evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value))).toEqual(['100']);
    await p.locator('[data-rq]').first().fill('120');
    await expect.poll(() => texte(p, '#rec-avis')).toContain('Lanterne : 20 de plus que ce qui reste à recevoir (100)');
    await p.locator('[data-rq]').first().fill('100');
    await p.locator('#rec-valider').click();
    await expect.poll(() => stock(p, 'lan')).toEqual([100]);
    await x.aller('#/commandef/4');
    await p.locator('#cf-arrivee').waitFor({ timeout: 10_000 });
    // Reçue d'abord en partie : la frise reprend son ordre, et la réception attend sa facture à elle.
    expect([await texte(p, '.ed-h1 .badge'), await etapes(p).then((l) => l.map((e) => e[0])), await boutons(p)]).toEqual(['reçue en partie', ['Préparée', 'Envoyée', 'Reçue en partie', 'Facturée'], ['Elle est arrivée…', 'Saisir la facture du fournisseur']]);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('chez un fournisseur d\'ici, « Recevoir » reste l\'étape suivante ; une commande pas encore partie le devient quand sa facture arrive', async () => {
    const x = await chez('omar', '#/commandef/5', { objets: [...FICHES, commande('5', 9, -1, [voulu('mir', 'Miroir', 40, 28)], { supplierId: 'sfax', currency: 'DT', exchangeRate: 1, status: 'brouillon' }),
      commande('6', 9, 3, [{ label: 'Pose', description: '', qty: 1, unit: '', unitPrice: 200, vatRate: 19 }], { supplierId: 'sfax', currency: 'DT', exchangeRate: 1 })] }), { p } = x;
    await p.locator('#cf-facture-avant').waitFor({ timeout: 20_000 });
    expect([await etapes(p).then((l) => l.map((e) => e[0])), await boutons(p)]).toEqual([['Préparée', 'Envoyée', 'Reçue', 'Facturée'], ['Envoyer au fournisseur…', 'Recevoir', 'Saisir sa facture avant l\'arrivée…']]);
    await p.locator('#cf-facture-avant').click();
    await p.locator('#b-commande').waitFor({ timeout: 10_000 });
    // Le jour souhaité est passé : il ne se reprend pas, la facture dira le sien.
    expect([await p.locator('#ac-enroute').isVisible(), await p.locator('#ac-enroute [name=attendueLe]').inputValue()]).toEqual([true, '']);
    await expect.poll(async () => (await x.lire()).filter((o) => o.collection === 'supplierOrders' && o.cle === '5').map((o) => o.contenu.status)).toEqual(['envoyée']);
    // Une prestation n'arrive pas dans un conteneur : rien à dire en route.
    await x.aller('#/dashboard');
    if (await p.locator('#modal-root .modal').isVisible().catch(() => false)) await p.locator('#modal-root .modal .btn', { hasText: 'Quitter' }).first().click();
    const y = await a.ouvrir(x.jeton, x.ent, '#/commandef/6', LARGE);
    await y.p.locator('#cf-recevoir').waitFor({ timeout: 20_000 });
    expect(await boutons(y.p)).toEqual(['Recevoir']);
    expect(x.erreurs.concat(y.erreurs)).toEqual([]);
  }, 120_000);

  it('saisie sans passer par sa commande, la facture la retrouve ; plusieurs, on choisit ; « Annuler », « Détacher » et un autre fournisseur les séparent', async () => {
    const x = await chez('lina', '#/achat/new/yiwu', { objets: [...OBJETS, commande('7', 12, 30, [voulu('mir', 'Miroir', 60, 8)])] }), { p } = x;
    await p.locator('[name=number]').waitFor({ timeout: 20_000 });
    await p.locator('[name=number]').fill('CI-90');
    await p.locator('[name=exchangeRate]').fill('3,15');
    const ajouter = async (nom: string) => { await p.locator('#b-cat .combo-btn').click(); await p.locator('.combo-list [role=option]', { hasText: nom }).first().click(); };
    await ajouter('Lanterne');
    await expect.poll(() => texte(p, '#ac-avant')).toContain('La commande BCF-4 attend cette marchandise C\'est sa facture');
    await p.locator('[data-avant=commande]').click();
    await expect.poll(() => x.toast()).toContain('Rattachée à la commande BCF-4');
    expect([await texte(p, '#b-commande'), await p.locator('[data-avant=commande]').count()]).toEqual([expect.stringContaining('Facture la commande BCF-4'), 0]);
    await p.locator('#toast-undo').click();
    await expect.poll(() => p.locator('#b-commande').count()).toBe(0);
    // Le miroir est sur une autre commande : laquelle, on le dit ; rien n'est choisi d'avance.
    await ajouter('Miroir');
    await expect.poll(() => texte(p, '#ac-avant')).toContain('2 commandes attendent ces articles Choisir…');
    await p.locator('[data-avant=commande]').click();
    await p.locator('#cmd-ok').waitFor({ timeout: 10_000 });
    expect(await p.locator('#modal-root .di-x').allInnerTexts().then((l) => l.map(net))).toEqual([`BCF-4 du ${jour(jourDe(-40))}, pas encore reçue · 1 ligne de cette facture`, `BCF-7 du ${jour(jourDe(-12))}, pas encore reçue · 1 ligne de cette facture`]);
    await p.locator('#cmd-ok').click();
    await expect.poll(() => x.toast()).toContain('Choisis la commande que cette facture facture.');
    await p.locator('#modal-root .di-x').nth(1).click();
    await p.locator('#cmd-ok').click();
    await expect.poll(() => texte(p, '#b-commande')).toContain('Facture la commande BCF-7');
    await p.locator('#b-delier').click();
    await expect.poll(() => x.toast()).toBe('Détachée : la commande attend de nouveau cette marchandise.');
    expect([await p.locator('#b-commande').count(), await texte(p, '#ac-avant')]).toEqual([0, expect.stringContaining('2 commandes attendent ces articles')]);
    // Rattachée, puis un autre fournisseur : ce n'est plus sa facture, et plus rien ne se propose.
    await p.locator('[data-avant=commande]').click();
    await p.locator('#modal-root .di-x').first().click();
    await p.locator('#cmd-ok').click();
    await expect.poll(() => texte(p, '#b-commande')).toContain('BCF-4');
    await p.locator('#ac-sup .btn', { hasText: 'Changer' }).click();
    await p.locator('[data-combo=supplierId] .combo-list [role=option]', { hasText: 'Bois de Sfax' }).click();
    await expect.poll(() => p.locator('#b-commande').count()).toBe(0);
    expect(await texte(p, '#ac-avant')).not.toContain('commande');
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('une facture déjà enregistrée se rattache d\'un geste, depuis elle ou depuis sa commande', async () => {
    const x = await chez('youssef', '#/achat/p1', { objets: [...OBJETS, facture('p1', 'CI-90', 20, [voulu('lan', 'Lanterne', 300, 9.5), voulu('pot', 'Pot en terre', 480, 2.2)]), facture('vieille', 'CI-12', 90, [voulu('lan', 'Lanterne', 10, 9)])] }), { p } = x;
    await p.locator('#lp-lier').waitFor({ timeout: 20_000 });
    expect(await texte(p, '#lecture-piece')).toContain('Commande La commande BCF-4 attend 2 de ces lignes C\'est sa facture');
    await p.locator('#lp-lier').click();
    await expect.poll(() => texte(p, '#lecture-piece')).toMatch(/Commande BCF-4 /);
    // Venue avec sa marchandise, elle a tout reçu : il reste 20 pots que l'usine n'a pas facturés.
    expect([await achats(p), await attendu(p, 'lan'), await attendu(p, 'pot')]).toEqual([[['CI-90', false, '', 'lan:300:4/0', 'pot:480:4/1'], ['CI-12', false, '', 'lan:10']], [], [['BCF-4', 20]]]);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await achats(p))[0]).toEqual(['CI-90', false, '', 'lan:300', 'pot:480']);

    // La même chose, vue de la commande : sa facture est là depuis vingt jours, et elle l'attendait toujours. Une facture d'avant la commande ne se propose pas.
    await x.aller('#/commandef/4');
    await p.locator('#cf-possible').waitFor({ timeout: 10_000 });
    expect(await texte(p, '#cf-possible')).toBe(`CI-90, du ${dit(jourDe(-20))}, porte 2 lignes de cette commande Si c'est sa facture, dis-le : la commande n'attendra plus cette marchandise. C'est sa facture`);
    await p.locator('#cf-lier').click();
    await expect.poll(() => texte(p, '.ed-h1 .badge')).toBe('reçue en partie');
    expect([await p.locator('#cf-possible').count(), await texte(p, '#cf-factures')]).toEqual([0, 'Facture : CI-90 (arrivée)']);
    await p.locator('#toast-undo').click();
    await p.locator('#cf-possible').waitFor({ timeout: 10_000 });
    await expect.poll(async () => (await x.lire()).filter((o) => o.collection === 'purchases' && o.cle === 'p1').flatMap((o) => (o.contenu.lines as Obj[]).map((l) => 'origine' in l))).toEqual([false, false]);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('la marchandise déjà reçue n\'entre pas une seconde fois : la facture se rattache à la réception ; dans un mois clôturé, le stock ne bouge plus', async () => {
    const recue: [string, Obj] = ['receptions', { id: 'r1', number: 'BR-1', status: 'validée', date: jourDe(-22), supplierId: 'yiwu', orderId: '4', orderNumber: 'BCF-4', currency: 'USD', exchangeRate: 3.15, lines: LANTERNES.map((l, i) => ({ ...l, ligneCommande: i })), notes: '', createdAt: 5, validatedTs: 5 }];
    const objets = [...OBJETS, recue, facture('p1', 'CI-90', 20, LANTERNES, { enRoute: true, attendueLe: jourDe(3) }), facture('p2', 'CI-91', 20, LANTERNES)];
    const x = await chez('nour', '#/achat/p2', { objets }), { p } = x;
    await p.locator('#lp-lier').waitFor({ timeout: 20_000 });
    expect([await texte(p, '#lecture-piece'), await stock(p, 'lan')]).toEqual([expect.stringContaining('Déjà reçue par BR-1 : sans la rattacher, elle compte deux fois C\'est sa facture'), [600]]);
    await p.locator('#lp-lier').click();
    await expect.poll(() => stock(p, 'lan', 'pot')).toEqual([300, 500]);
    expect([await texte(p, '#lecture-piece'), await texte(p, '#b-receptions')]).toEqual([expect.stringContaining('Commande BCF-4 · 1 réception'), expect.stringContaining('Saisie depuis la réception BR-1 : sa marchandise suivie est déjà entrée en stock')]);
    await p.locator('#toast-undo').click();
    await expect.poll(() => stock(p, 'lan')).toEqual([600]);
    // La même facture, dite en route : sa marchandise est déjà là, elle ne l'est plus.
    await x.aller('#/achat/p1');
    await p.locator('#lp-lier').click();
    await expect.poll(async () => (await achats(p))[0]).toEqual(['CI-90', false, '', 'lan:300:4/0:recue', 'pot:500:4/1:recue']);

    // Le mois clôturé avant d'ouvrir : le stock de ces jours-là est chez le comptable.
    const autre = await a.personne('nour-ferme'), ferme = await a.entreprise(autre.jeton, { objets, societe: { activity: 'gros' } });
    expect((await a.api('POST', `/entreprises/${ferme.ent}/dossier-v10`, autre.jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: jourDe(-1) }] })).statut).toBe(200);
    const y = await a.ouvrir(autre.jeton, ferme.ent, '#/achat/p2', LARGE);
    await y.p.locator('#lp-lier').click({ timeout: 20_000 });
    await expect.poll(() => texte(y.p, '#modal-root .modal')).toContain('Cette facture porte la date du');
    expect((await achats(y.p))[1]).toEqual(['CI-91', false, '', 'lan:300', 'pot:500']);
    expect(x.erreurs.concat(y.erreurs)).toEqual([]);
  }, 120_000);

  it('les écarts avec la commande se disent pendant la saisie : plus que commandé, un autre prix ; au-delà de six, le reste se déplie', async () => {
    const noms = Array.from({ length: 9 }, (_, i) => `Bougeoir n° ${i + 1}`);
    const x = await chez('amira', '#/commandef/8', { objets: [...FICHES, commande('8', 10, 20, [voulu('lan', 'Lanterne', 300, 9.5), ...noms.map((label) => ({ label, description: '', qty: 10, unit: '', unitPrice: 4, vatRate: 0 }))])] }), { p } = x;
    await p.locator('#cf-facture-avant').click({ timeout: 20_000 });
    const prix = p.locator('#b-lines input[data-k=unitPrice]'), qte = p.locator('#b-lines input[data-k=qty]');
    await qte.first().waitFor({ timeout: 10_000 });
    expect(await texte(p, '#b-ecarts')).toBe('');
    await qte.first().fill('320'); await prix.first().fill('9,8');
    await expect.poll(() => texte(p, '#b-ecarts')).toMatch(/^2 écarts avec la commande i Lanterne : 320 pièces en facture, 300 à la commande \(20 de plus\) Lanterne : facturé 9,80 USD par pièce, commandé à 9,50 USD La facture s'enregistre/);
    // Moins que commandé n'en est pas un : l'usine envoie en deux fois.
    await qte.first().fill('200');
    await expect.poll(() => texte(p, '#b-ecarts')).toMatch(/^Un écart avec la commande/);
    for (let i = 1; i < 8; i++) await prix.nth(i).fill('5');
    await expect.poll(() => p.locator('#b-ecarts summary').innerText({ timeout: 500 }).catch(() => '')).toBe('Voir les 2 autres');
    expect([await p.locator('#b-ecarts li:visible').count(), await p.locator('#b-ecarts li').count()]).toEqual([6, 8]);
    await p.locator('#b-ecarts summary').click();
    expect(await p.locator('#b-ecarts li:visible').count()).toBe(8);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('le fichier de l\'usine prend la place des lignes de la commande, et la facture lui reste rattachée', async () => {
    const x = await chez('karim', '#/commandef/4'), { p } = x;
    await p.locator('#cf-facture-avant').click({ timeout: 20_000 });
    await p.locator('#b-commande').waitFor({ timeout: 10_000 });
    await p.locator('#b-importer-lignes').click();
    await p.locator('#la-texte').fill(['Référence\tDésignation\tQuantité\tPrix unitaire', 'RF-0\tLanterne\t280\t9,5', 'RF-1\tPot en terre\t500\t2,2', 'RF-2\tMiroir\t12\t8'].join('\n'));
    await expect.poll(() => texte(p, '#la-commande')).toBe('Les 2 lignes déjà sur la facture viennent de la commande BCF-4 : celles du fichier prennent leur place, et la facture lui reste rattachée.');
    expect(await p.locator('#la-deja').inputValue()).toBe('oui');
    await p.locator('#la-ok').click();
    await expect.poll(() => p.locator('#b-lines tr input[data-k=qty]').evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value))).toEqual(['280', '500', '12']);
    expect(await texte(p, '#b-commande')).toContain('Facture la commande BCF-4');
    await p.locator('[name=number]').fill('CI-88');
    await p.locator('#save').click();
    await p.locator('#ac-route').waitFor({ timeout: 10_000 });
    expect([await achats(p), await attendu(p, 'lan')]).toEqual([[['CI-88', true, jourDe(14), 'lan:280:4/0', 'pot:500:4/1', 'mir:12']], [['BCF-4', 20], ['CI-88', 280]]]);
    expect(x.erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone : le geste suivant est au pouce, le tableau se lit en fiches, rien ne déborde', async () => {
    const x = await chez('ines', '#/commandef/4', { opts: TEL }), { p } = x;
    await p.locator('#cf-facture-avant').waitFor({ timeout: 20_000 });
    expect(await boutons(p)).toEqual(['Saisir sa facture…', 'Recevoir']);
    await p.locator('#cf-facture-avant').tap();
    await p.locator('#ac-tel-l').waitFor({ timeout: 10_000 });
    await p.locator('[name=number]').fill('CI-88');
    await p.locator('[name=number]').blur();
    await p.locator('#save').tap();
    await p.locator('#ac-route').waitFor({ timeout: 10_000 });
    await x.aller('#/commandef/4');
    await p.locator('#cf-arrivee').waitFor({ timeout: 10_000 });
    const sortent = () => p.evaluate(() => [...document.querySelectorAll('#view *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((e) => e.className || e.tagName).slice(0, 4));
    // Chaque case porte le nom de sa colonne, puisque l'en-tête du tableau n'est plus là.
    const cases = await p.locator('#receptions-panel tbody tr').first().locator('td').evaluateAll((l) => l.map((t) => [getComputedStyle(t, '::before').content.replace(/^"|"$/g, ''), (t as HTMLElement).innerText]));
    expect([await sortent(), cases.map((c) => c.map(net))]).toEqual([[], [[expect.anything(), 'Lanterne (pièce)'], ['Commandé', '300'], ['En route', '300'], ['Reçu', '0'], ['Reste', '0']]]);
    const b = await p.locator('#cf-arrivee').boundingBox();
    expect(b?.height).toBeGreaterThanOrEqual(44);
    await p.locator('#cf-arrivee').tap();
    await p.locator('#ar-ok').tap();
    await expect.poll(() => stock(p, 'lan', 'pot')).toEqual([300, 500]);
    expect(x.erreurs).toEqual([]);
  }, 120_000);
});
