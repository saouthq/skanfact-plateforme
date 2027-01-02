// Ce qu'on devait à ses fournisseurs avant SkanFact, et la retenue à la source sur une ancienne facture (1.390.498 ; docs/avant-skanfact.md), joués à la souris : une liste reprise d'un
// tableur, dollars compris, comptée partout, réglée avec sa retenue, corrigée ; et le client qui garde une retenue sur ce qu'il te devait. Fichiers et noms inventés.
import fs from 'node:fs';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { classeurDe, dezip } from '../classeur.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const fr = (n: number) => jourDe(n).split('-').reverse().join('/');
const LISTE: (string | number)[][] = [['N° facture', 'Fournisseur', 'Date', 'Échéance', 'Montant TTC', 'Reste à payer', 'Devise'],
  ['A-2231', 'Bois du Sahel', fr(-75), fr(-15), 1190, 1190, ''], ['A-2240', 'Bois du Sahel', fr(-20), fr(4), 476, 476, ''], ['Q-77', 'Quincaillerie Zribi', fr(-40), '', 250.5, 100.5, ''],
  ['Q-60', 'Quincaillerie Zribi', fr(-90), '', 90, 0, ''], ['NB-7', 'Ningbo Lamp Co', fr(-30), fr(30), 4500, 1500, 'USD'], ['', 'Total', '', '', '', '', '']];
const enTexte = (t: (string | number)[][]) => t.map((r) => r.map((x) => (typeof x === 'number' ? x.toFixed(3).replace('.', ',') : x)).join('\t')).join('\n');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const a = atelier('fournisseurs-avant-498', null, { ia: async () => ({ stop_reason: 'end_turn', content: [] }) });
const lu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
const dater = async (p: Page, nom: string, n: number) => { const c = p.locator(`[name="${nom}"] ~ .d-txt`); await c.fill(fr(n)); await c.press('Tab'); };
const nombre = (x: unknown) => Number(typeof x === 'object' && x ? (x as Obj)['~n'] : x);
const BOIS = { id: 's1', name: 'Bois du Sahel', matricule: '1234567A/A/M/000', withholdingRate: 1, paymentTermsDays: 60, rib: '08006012345678901234' };
const BANQUE: [string, Obj] = ['accounts', { id: 'bq', name: 'BIAT', kind: 'banque', opening: 9000, openingDate: jourDe(-200), isDefault: true }];
const monter = async (qui: string, hash: string, objets: [string, Obj][] = [], options: Obj = {}) => {
  const moi = await a.personne(qui);
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Menuiserie du Lac', activity: 'commerce' }, regles: { 'retenue.seuil': '1000000' }, objets: [BANQUE, ...objets] });
  const de = async (collection: string) => (await e.lire()).filter((o) => o.collection === collection).map((o) => o.contenu as Obj);
  return { ...await a.ouvrir(moi.jeton, e.ent, hash, options), ...e, moi, de };
};
const due = (id: string, plus: Obj = {}, ligne: Obj = {}): [string, Obj] => ['achatsAvant', { id, avant: true, kind: 'facture', supplierId: 's1', number: 'A-118', date: jourDe(-75), dueDate: jourDe(-15), subject: 'Portes', ttc: 1190, currency: 'DT', exchangeRate: 1,
  withholdingRate: 1, fees: 1, tvaRecuperable: true, achatLie: '', category: '', payments: [], attachments: [], source: 'saisie', createdAt: 1,
  lines: [{ label: 'Facture d\'avant SkanFact', qty: 1, unitPrice: 999.16, vatRate: 19, ttcTicket: 1189, deductible: false, destination: 'charge', ...ligne }], ...plus }];
const dette = { ...due('d1')[1] };

describe('1.390.498 : ce que tu devais à tes fournisseurs avant SkanFact', () => {
  it('la page Achats vide le propose ; la liste collée attend le taux du dollar, compte partout, et « Annuler » défait tout', async () => {
    const { p, erreurs, photo, aller, de, cx } = await monter('karima', '#/achats', [['suppliers', BOIS]]);
    await p.locator('#vide-dettes').click();
    expect(await p.locator('#ri-ia').count()).toBe(0);
    await p.locator('#ri-texte').fill(enTexte(LISTE));
    // Le délai et la retenue de sa fiche ; trente jours chez qui n'en a pas ; ce qui est payé reste de côté.
    await expect.poll(() => lu(p, '#ri-bilan')).toBe('3 factures à payer · 1 766,500 DT, dont 1 290,500 DT déjà en retard · 2 fournisseurs, dont un nouveau');
    expect(await lu(p, '.ri-taux')).toMatch(/^1 USD vaut (i )?DT 1 facture · 1 500,00 USD$/);
    expect(await lu(p, '#ri-echeances')).toBe('1 facture sans échéance : SkanFact met le délai du fournisseur, sinon 30 jours. Elle se change sur chaque facture.');
    await p.locator('[data-taux=USD]').fill('3,1'); await p.locator('[data-taux=USD]').press('Tab');
    await expect.poll(() => lu(p, '#ri-bilan')).toBe('4 factures à payer · 6 416,500 DT, dont 1 290,500 DT déjà en retard · 3 fournisseurs, dont 2 nouveaux');
    expect(await lu(p, '#ri-garde')).toBe('En les payant, tu garderas 11,900 DT de retenue à la source pour l\'État, au taux de la fiche de chacun : tu leur verseras 6 404,600 DT.');
    expect([await p.locator('#ri-payees').count(), await lu(p, '#ri-notes')]).toEqual([0, expect.stringContaining('1 facture déjà payée reste de côté.')]);
    await photo('reprise');
    await p.locator('#ri-ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain('4 factures reprises : 6 416,500 DT à payer, 2 fournisseurs créés');
    await expect.poll(async () => (await de('achatsAvant')).map((x) => [x.number, x.currency, nombre(x.withholdingRate)]).sort(), { timeout: 15_000 }).toEqual([['A-2231', 'DT', 1], ['A-2240', 'DT', 0], ['NB-7', 'USD', 0], ['Q-77', 'DT', 0]]);
    // La page Achats, sans un seul achat, les montre à payer, chacune avec son bouton.
    await expect.poll(() => lu(p, '#payables .la-ap-t')).toContain('4 pièces · 6 404,600 DT · dont 1 278,600 DT en retard');
    expect(await p.locator('#payables [data-payx]').count()).toBe(4);
    expect(net(await p.locator('#payables li').first().innerText())).toBe('BS Bois du Sahel A-2231, d\'avant SkanFact en retard de 15 jours 1 178,100 DT Régler');
    expect(await p.locator('#vide-dettes').count()).toBe(0);
    // L'accueil et la liste des fournisseurs disent la même somme.
    await aller('#/dashboard');
    await expect.poll(() => lu(p, '[data-stat="dois"]')).toBe('Tu dois 6 404,600 DT · 4 factures d\'avant SkanFact, retenue de 11,900 déduite dont 1 278,600 en retard');
    await photo('accueil');
    await aller('#/fournisseurs');
    await expect.poll(async () => net(await p.locator('#view tbody').innerText())).toContain('1 500,00 USD');
    await p.locator('#toast-undo').click();
    await expect.poll(async () => [(await de('achatsAvant')).length, (await de('suppliers')).map((x) => x.name)], { timeout: 15_000 }).toEqual([0, ['Bois du Sahel']]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un modèle vierge se télécharge, rempli il se relit ; une liste de fournisseurs collée ailleurs passe ici d\'un geste', async () => {
    const { p, erreurs, cx } = await monter('nejib', '#/catalogue', [['suppliers', BOIS]]);
    await p.locator('#imp-catalogue, #cat-vide-imp').locator('visible=true').first().click();
    await p.locator('#imp-texte').fill(enTexte(LISTE));
    await expect.poll(() => lu(p, '.imp-autre')).toMatch(/^Cette liste ressemble à une liste de factures de tes fournisseurs, pas à un catalogue .*Reprendre ces factures/);
    await p.locator('#imp-autre').click();
    await expect.poll(() => lu(p, '#ri-bilan')).toContain('3 factures à payer · 1 766,500 DT');
    const attendu = p.waitForEvent('download');
    await p.locator('#ri-modele').click();
    const dl = await attendu;
    expect(dl.suggestedFilename()).toBe('Modele factures a payer.xlsx');
    const feuille = dezip(fs.readFileSync(await dl.path()));
    expect(Object.keys(feuille).some((k) => k.startsWith('xl/worksheets/'))).toBe(true);
    const titres = ['N° de facture', 'Fournisseur', 'Date', 'Échéance', 'Montant TTC', 'Reste à payer', 'Devise', 'Objet', 'Matricule fiscal', 'Téléphone', 'Email'];
    const choisir = p.waitForEvent('filechooser');
    await p.locator('#ri-fichier').click();
    await (await choisir).setFiles({ name: 'a-payer.xlsx', mimeType: XLSX, buffer: classeurDe([['À payer', [titres, ['T-1', 'Transport Essafa', fr(-10), '', '119,000', '', '', 'Livraison', '7654321B/A/M/000', '71 000 111', 'contact@essafa.tn']]]]) });
    await expect.poll(() => lu(p, '#ri-bilan')).toBe('1 facture à payer · 119,000 DT · 1 nouveau fournisseur');
    expect(await p.locator('#ri-apercu [data-col]').evaluateAll((l) => l.map((x) => (x as HTMLSelectElement).value))).toEqual(['number', 'client', 'date', 'dueDate', 'ttc', 'reste', 'devise', 'subject', 'matricule', 'phone', 'email']);
    expect(await p.locator('#ri-apercu [data-col="1"] option:checked').innerText()).toBe('Fournisseur');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('« Tu leur dois », vide, propose de reprendre ce qu\'on leur devait ; la liste reprise le remplit', async () => {
    const { p, erreurs, cx } = await monter('mounir', '#/fournisseurs', [['suppliers', BOIS]]);
    await p.locator('#lf-barre [data-f=dois]').click();
    await expect.poll(() => lu(p, '#list-wrap')).toBe('Tu ne dois rien à tes fournisseurs Tu leur devais déjà quelque chose avant SkanFact ? Reprends leurs factures : elles se règlent comme un achat. Reprendre ce que je dois Tout revoir');
    await p.locator('#lfo-reprendre').click();
    await p.locator('#ri-texte').fill(enTexte([LISTE[0] ?? [], LISTE[2] ?? []]));
    await p.locator('#ri-ok').click();
    await expect.poll(async () => net(await p.locator('tr[data-sid=s1]').innerText())).toContain('476,000 sous 7 jours');
    // Une recherche sans réponse ne le propose pas : elle dit ce qu'elle lit.
    await p.locator('#q').fill('zzz');
    await expect.poll(() => lu(p, '#list-wrap')).toMatch(/^Aucun fournisseur ne correspond à « zzz » La recherche lit le nom/);
    expect(await p.locator('#lfo-reprendre').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une seule facture : l\'échéance et la retenue de sa fiche se proposent ; elle se règle comme un achat, la retenue se garde', async () => {
    const { p, erreurs, photo, de, cx } = await monter('slim', '#/fournisseur/s1', [['suppliers', BOIS]]);
    await p.locator('.page-head [data-rowmenu]').click();
    await p.getByText('Une facture d\'avant SkanFact…').click();
    await p.locator('#fd-num').fill('A-118');
    await dater(p, 'fd-date', -75);
    // Sous mille dinars, rien à garder ; au-dessus, le taux de sa fiche. La phrase dit ce qu'il recevra.
    await p.locator('#fd-ttc').fill('800');
    await expect.poll(() => p.locator('#fd-rs').inputValue()).toBe('0');
    await p.locator('#fd-ttc').fill('1190');
    await expect.poll(() => p.locator('#fd-rs').inputValue()).toBe('1');
    await p.locator('#fd-timbre').fill('1');
    await expect.poll(() => lu(p, '#fd-dit')).toBe('En la payant, tu lui verseras 1 178,110 DT, et tu garderas 11,890 DT de retenue à la source : tu les reverses à l\'État avec la déclaration du mois où tu paies.');
    expect([await p.locator('[name=fd-ech]').inputValue(), await lu(p, '#fd-ech-dit')]).toEqual([jourDe(-15), '60 jours après sa date, le délai de ce fournisseur']);
    expect(await p.locator('#fd-taux-l').isVisible()).toBe(false);
    await photo('facture');
    // Un refus nomme sa case, et l'écran y va.
    await p.locator('#fd-reste').fill('1500');
    await p.locator('#fd-ok').click();
    expect(await lu(p, '#fd-refus')).toBe('Ce qui reste à payer (1 500,000 DT) dépasse le montant de la facture (1 190,000 DT).');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('fd-reste');
    await p.locator('#fd-reste').fill('');
    await p.locator('#fd-ok').click();
    // Sa fiche : l'onglet, ce qui presse, et le bouton pour la régler.
    await expect.poll(() => lu(p, '#ff-avant-t')).toBe('1 facture d\'avant SkanFact · 1 190,000 DT · 1 178,110 DT restent à payer, et 11,890 DT de retenue à garder');
    expect(net(await p.locator('#ff-regler').innerText())).toBe('Régler A-118');
    expect(await lu(p, '.ff-tete .cf-nom')).toContain('En retard');
    await photo('fiche');
    await p.locator('#ff-regler').click();
    await expect.poll(() => lu(p, '#spf-rs')).toContain('Ce règlement retient 11,890 DT (1 %)');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await de('achatsAvant')).map((x) => (x.payments as Obj[]).map((y) => nombre(y.amount))), { timeout: 15_000 }).toEqual([[1178.11]]);
    await expect.poll(() => lu(p, '#ff-avant')).toContain('réglée');
    // Son attestation se prépare dans l'onglet des retenues, comme pour un achat.
    await p.locator('#ff-attest').waitFor();
    await p.locator('[data-onglet=retenues]').first().click();
    await expect.poll(async () => net(await p.locator('#ff-onglet').innerText())).toMatch(/A-118 Facture d'avant SkanFact .* 1 189,000 DT 11,890 DT Imprimer l'attestation/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('réglée en partie : elle se corrige, son règlement se retire, et elle ne se supprime pas tant qu\'il y est', async () => {
    const { p, erreurs, de, cx, aller } = await monter('olfa', '#/fournisseur/s1', [['suppliers', BOIS], due('d1', { payments: [{ id: 'r1', date: jourDe(-3), amount: 500, method: 'virement', reference: 'VIR 7', accountId: 'bq' }] })]);
    await p.locator('[data-onglet=avant]').click();
    await p.locator('tr[data-da=d1]').click();
    expect([await p.locator('#fd-reste').inputValue(), await p.locator('#fd-rs').isDisabled(), await p.locator('#fd-devise').isDisabled()]).toEqual([expect.stringMatching(/^684,954$/), true, true]);
    expect(net(await p.locator('#fd-regles').innerText())).toMatch(/VIR 7\s+500,000 DT\s*\+ 5,046 DT gardés/);
    await p.locator('#fd-supprimer').click();
    expect(await lu(p, '#fd-refus')).toBe('Un règlement est noté sur A-118 : retire-le d\'abord.');
    await p.locator('#fd-reste').fill('600'); await p.locator('#fd-objet').fill('Portes et fenêtres');
    await p.locator('#fd-attest').check();
    await p.locator('#fd-ok').click();
    await expect.poll(async () => { const x = (await de('achatsAvant'))[0] ?? {}; return [x.subject, x.withholdingCertificate, nombre(((x.lines as Obj[])[0] ?? {}).ttcTicket)]; }, { timeout: 15_000 }).toEqual(['Portes et fenêtres', true, 1104.046]);
    // Un lien vers « cet achat » (la Trésorerie, un ordre de virement) mène à la fiche, et « Retour » ne tourne pas en rond.
    await aller('#/tresorerie'); await aller('#/achat/d1');
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/fournisseur/s1');
    await p.locator('tr[data-da=d1]').click();
    await p.locator('[data-fd-retirer=r1]').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toMatch(/500,000 DT retirés : tu dois encore 1 0\d\d,\d{3} DT sur A-118/);
    await expect.poll(async () => ((await de('achatsAvant'))[0]?.payments as Obj[]).length, { timeout: 15_000 }).toBe(0);
    await p.locator('tr[data-da=d1]').click();
    await p.locator('#fd-supprimer').click();
    await expect.poll(async () => (await de('achatsAvant')).length, { timeout: 15_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la carte « Tu dois » ouvre les achats à payer : la liste dit où est ce qui date d\'avant ; la recherche le trouve', async () => {
    const achat = { id: 'p1', kind: 'facture', number: 'F-9', supplierId: 's1', date: jourDe(-5), dueDate: jourDe(20), currency: 'DT', exchangeRate: 1, withholdingRate: 0, fees: 0, tvaRecuperable: true, achatLie: '', category: '', payments: [], attachments: [],
      lines: [{ label: 'Chêne', qty: 1, unitPrice: 500, vatRate: 19, destination: 'charge' }] };
    const { p, erreurs, cx } = await monter('wael', '#/dashboard', [['suppliers', BOIS], ['purchases', achat], ['achatsAvant', dette]]);
    await expect.poll(() => lu(p, '[data-stat="dois"]')).toContain('Tu dois 1 773,110 DT · 2 achats, dont 1 d\'avant SkanFact, retenue de 11,890 déduite');
    await p.locator('[data-stat="dois"]').click();
    await expect.poll(() => lu(p, '#la-avant-dit')).toBe('1 facture d\'avant SkanFact s\'y ajoute : elle est dans « À payer », au-dessus, et sur la fiche de son fournisseur.');
    expect(await p.locator('#payables li').count()).toBe(2);
    await p.locator('#payables li[data-id=d1]').click();
    await expect.poll(() => lu(p, '#modal-root h2')).toBe('A-118, d\'avant SkanFact');
    await p.keyboard.press('Escape');
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('A-118');
    await expect.poll(async () => net(await p.locator('#pal-res .res').first().innerText())).toMatch(/^A-118 Bois du Sahel — d'avant SkanFact Achat · 1 190,000 DT/);
    await p.keyboard.press('Enter');
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/fournisseur/s1');
    await expect.poll(() => p.locator('[data-onglet=avant][aria-selected=true]').count()).toBe(1);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('en dollars : la facture se note dans sa monnaie, se dit en dinars, et se paie au taux du jour', async () => {
    // Une facture en dollars déjà payée : son cours se propose, on ne le cherche pas deux fois.
    const { p, erreurs, de, cx } = await monter('anouar', '#/fournisseur/s2', [['suppliers', { id: 's2', name: 'Ningbo Lamp Co', currency: 'USD' }], ['purchases', { id: 'nb1', kind: 'facture', number: 'NB-1', supplierId: 's2', date: jourDe(-70), dueDate: jourDe(-60),
      currency: 'USD', exchangeRate: 3.05, withholdingRate: 0, fees: 0, lines: [{ label: 'Lampes', qty: 1, unitPrice: 100, vatRate: 0, destination: 'charge', deductible: true }], payments: [{ id: 'r1', date: jourDe(-65), amount: 100, method: 'virement', exchangeRate: 3.05 }] }]]);
    await p.locator('.page-head [data-rowmenu]').click();
    await p.getByText('Une facture d\'avant SkanFact…').click();
    expect([await p.locator('#fd-devise').inputValue(), await p.locator('[data-fd-u]').first().innerText(), await p.locator('#fd-taux-l').isVisible()]).toEqual(['USD', 'USD', true]);
    // (1.390.504) En dirhams marocains, aucun cours à reprendre : la fenêtre dit que la Banque centrale en cote dix.
    await p.locator('#fd-devise').selectOption('MAD');
    await expect.poll(() => lu(p, '#fd-dernier')).toBe('La Banque centrale donne le cours de 10 dirhams marocains : divise-le par 10.');
    await p.locator('#fd-devise').selectOption('USD');
    await p.locator('#fd-num').fill('NB-7'); await dater(p, 'fd-date', -40);
    await p.locator('#fd-ttc').fill('4500'); await p.locator('#fd-reste').fill('1500');
    await p.locator('#fd-ok').click();
    expect(await lu(p, '#fd-refus')).toBe('Écris combien vaut 1 USD : ce que tu dois se compte dans ta monnaie.');
    expect(await lu(p, '#fd-dernier')).toMatch(/^Reprendre 3,05\d*, celui de NB-1 du \d\d\/\d\d\/\d{4}$/);
    await p.locator('#fd-reprendre').click();
    expect(await p.locator('#fd-taux').inputValue()).toMatch(/^3,05/);
    await p.locator('#fd-taux').fill('3,1');
    await expect.poll(() => lu(p, '#fd-dit')).toBe('Il en reste 1 500,00 USD à payer, soit 4 650,000 DT.');
    await p.locator('#fd-ok').click();
    await expect.poll(() => lu(p, '.ff-tete .sous')).toContain('tu lui dois 1 500,00 USD, soit 4 650,000 DT');
    await p.locator('[data-da-regler]').click();
    await p.locator('#modal-root [name=exchangeRate]').fill('3,2');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await de('achatsAvant')).flatMap((x) => (x.payments as Obj[]).map((y) => [nombre(y.amount), nombre(y.exchangeRate)])), { timeout: 15_000 }).toEqual([[1500, 3.2]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un avoir reçu depuis se déduit d\'elle, depuis la page de l\'avoir', async () => {
    const { p, erreurs, de, cx } = await monter('maher', '#/achat/new/s1/avoir', [['suppliers', BOIS], ['achatsAvant', dette],
      due('d2', { number: 'US-9', date: jourDe(-50), currency: 'USD', exchangeRate: 3.1, withholdingRate: 0, fees: 0, ttc: 100 }, { unitPrice: 100, vatRate: 0, ttcTicket: null })]);
    await p.locator('[name=number]').first().fill('AV-3');
    // La mauvaise d'abord, en dollars : l'avoir prend la monnaie, le cours et la retenue de celle qu'il vise, puis suit celle qu'on choisit.
    const monnaie = () => p.evaluate(() => ['currency', 'exchangeRate', 'withholdingRate'].map((n) => (document.querySelector(`#b-head [name=${n}]`) as HTMLInputElement | null)?.value ?? ''));
    await p.locator('[data-combo=achatLie] .combo-btn').click();
    await p.locator('.combo-list [role=option]').filter({ hasText: 'US-9' }).click();
    await expect.poll(() => p.locator('#b-subject').inputValue()).toBe('Avoir sur US-9');
    expect(await monnaie()).toEqual(['USD', expect.stringMatching(/^3[.,]1/), '0']);
    await p.locator('[data-combo=achatLie] .combo-btn').click();
    const choix = p.locator('.combo-list [role=option]').filter({ hasText: 'A-118' });
    expect(net(await choix.innerText())).toContain('d\'avant SkanFact');
    await choix.click();
    // Il prend sa monnaie, sa retenue, et se nomme ; il ne reprend pas sa ligne unique, sans détail : on dit ce qui est rendu.
    await expect.poll(() => p.locator('#b-subject').inputValue()).toBe('Avoir sur A-118');
    expect((await monnaie()).filter((_, i) => i !== 1)).toEqual(['DT', '1']);
    const libelle = p.locator('#b-lines input[data-k=label]').first();
    expect(await libelle.inputValue()).toBe('');
    await libelle.fill('Porte rendue');
    await p.locator('#b-lines [data-k=unitPrice]').first().fill('100');
    await p.locator('#save').click();
    await expect.poll(async () => (await de('purchases')).map((x) => [x.kind, x.achatLie, x.tvaRecuperable]), { timeout: 15_000 }).toEqual([['avoir', 'd1', true]]);
    await p.evaluate(() => { location.hash = '#/fournisseur/s1'; });
    await p.locator('[data-onglet=avant]').click();
    await expect.poll(() => lu(p, '#ff-avant-t')).toContain('1 370,300 DT restent à payer, et 10,700 DT de retenue à garder');   // 1 060,300 et les 100 $ à 3,100
    await p.locator('tr[data-da=d1]').click();
    await expect.poll(() => lu(p, '#fd-avoirs')).toMatch(/^Avoir AV-3 du .*, 119,000 DT : il en est déduit\.$/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone, « À payer » montre une à une celles d\'avant, qui ne sont dans aucune carte de la liste ; cinq d\'abord, puis toutes', async () => {
    const achat = { id: 'p1', kind: 'facture', number: 'F-9', supplierId: 's1', date: jourDe(-60), dueDate: jourDe(-30), currency: 'DT', exchangeRate: 1, withholdingRate: 0, fees: 0, tvaRecuperable: true, achatLie: '', category: '', payments: [], attachments: [],
      lines: [{ label: 'Planches', qty: 1, unitPrice: 100, vatRate: 0, destination: 'charge', deductible: true }] };
    const vieilles = Array.from({ length: 7 }, (_, i) => due(`d${i}`, { number: `A-${i}`, dueDate: jourDe(i - 20), withholdingRate: 0, fees: 0 }, { unitPrice: 100, vatRate: 0, ttcTicket: null }));
    const { p, erreurs, photo, aller, cx } = await monter('rania', '#/achats', [['suppliers', BOIS], ['purchases', achat], ...vieilles], { viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });
    const vues = () => p.locator('#payables li').evaluateAll((l) => l.filter((x) => (x as HTMLElement).offsetParent).map((x) => (x.querySelector('small')?.textContent ?? '').split(',')[0]));
    await expect.poll(vues).toEqual(['A-0', 'A-1', 'A-2', 'A-3', 'A-4']);
    expect(net(await p.locator('#payables li.au-tel').first().innerText())).toBe('BS Bois du Sahel A-0, d\'avant SkanFact · Portes en retard de 20 jours 100,000 DT Régler');
    // Le nom, la somme et le bouton tiennent ensemble, le bouton à la taille du doigt.
    expect(await p.locator('#payables li.au-tel').first().evaluate((li) => { const b = (li.querySelector('.btn') as HTMLElement).getBoundingClientRect(), r = li.getBoundingClientRect(); return [b.height >= 44, b.right <= r.right, r.right <= document.documentElement.clientWidth, document.documentElement.scrollWidth <= document.documentElement.clientWidth]; })).toEqual([true, true, true, true]);
    await photo('a-payer-telephone');
    await p.locator('#la-tout-avant').click();
    await expect.poll(vues).toEqual(['A-0', 'A-1', 'A-2', 'A-3', 'A-4', 'A-5', 'A-6']);
    expect(await lu(p, '#la-tout-avant')).toBe('Replier');
    await p.locator('#la-tout-avant').click();
    await p.locator('#payables li.au-tel [data-payx]').first().click();
    await expect.poll(async () => net(await p.locator('#modal-root h2').innerText())).toBe('Enregistrer un règlement · A-0');
    await p.locator('#modal-root [data-close]').first().click();
    // À l'ordinateur, les cinq pièces les plus pressées, achats compris, et un seul bouton pour le reste.
    await p.setViewportSize({ width: 1440, height: 900 }); await aller('#/fournisseurs'); await aller('#/achats');
    await expect.poll(vues).toEqual(['F-9', 'A-0', 'A-1', 'A-2', 'A-3']);
    expect([await p.locator('#la-tout').isVisible(), await p.locator('#la-tout-avant').isVisible()]).toEqual([true, false]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone, chaque facture tient en largeur, son bouton visible ; qui ne peut que lire voit, sans un geste pour écrire', async () => {
    const { p, erreurs, photo, ent, moi, cx } = await monter('ines', '#/fournisseur/s1', [['suppliers', BOIS], ['achatsAvant', dette]], { viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });
    await p.locator('[data-onglet=avant]').click();
    await p.locator('#ff-avant').waitFor();
    await expect.poll(() => p.evaluate(() => { const b = (document.querySelector('[data-da-regler]') as HTMLElement).getBoundingClientRect(); return b.left >= 0 && b.right <= document.documentElement.clientWidth && document.documentElement.scrollWidth <= document.documentElement.clientWidth; })).toBe(true);
    await photo('telephone');
    await p.locator('tr[data-da=d1]').click();
    await p.locator('#fd-ok').waitFor();
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
    const lecteur = await a.personne('rim-lecture');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [lecteur.email, ent, ['lecture']]);
    const l = await a.ouvrir(lecteur.jeton, ent, '#/fournisseur/s1');
    await l.p.locator('[data-onglet=avant]').click();
    await expect.poll(() => lu(l.p, '#ff-avant-t')).toContain('1 178,110 DT restent à payer');
    expect([await l.p.locator('#ff-avant-ajouter').count(), await l.p.locator('[data-da-regler]').count()]).toEqual([0, 0]);
    await l.p.locator('tr[data-da=d1]').click();
    await l.p.locator('#fd-num').waitFor();
    expect([await l.p.locator('#fd-num').isDisabled(), await l.p.locator('#fd-ok').count(), await l.p.locator('#fd-supprimer').count(), await l.p.locator('#fd-regler').count()]).toEqual([true, 0, 0, 0]);
    expect([l.erreurs, moi.email !== lecteur.email]).toEqual([[], true]);
    await l.cx.close();
  }, 120_000);
});

describe('1.390.498 : la retenue à la source qu\'un client garde sur une facture d\'avant', () => {
  const VIEILLE: [string, Obj] = ['ventesAvant', { id: 'v1', number: 'F-118', date: jourDe(-75), dueDate: jourDe(-45), clientId: 'c1', subject: 'Portes', ht: null, tva: null, timbre: null, ttc: 1190, avoir: false, paye: false, payeLe: '', reste: 1190, payments: [], source: 'saisie' }];
  it('il verse moins : le petit reste se dit « la retenue », un appui la note, la facture se solde, l\'attestation se réclame', async () => {
    const { p, erreurs, photo, aller, de, cx } = await monter('hichem', '#/client/c1', [['clients', { id: 'c1', name: 'Hôtel du Lac', email: 'compta@hotel-du-lac.tn' }], VIEILLE]);
    await p.locator('[data-onglet=avant]').click();
    await p.locator('[data-va-encaisser]').click();
    expect([await p.locator('#va-montant').inputValue(), await p.locator('#va-rs').inputValue(), await lu(p, '#va-suite')]).toEqual([expect.stringMatching(/^1.190,000$/), '', 'Elle sera soldée.']);
    // Un acompte n'est pas une retenue : au-delà de quinze pour cent, rien ne se suggère.
    await p.locator('#va-montant').fill('600');
    await expect.poll(() => lu(p, '#va-suite')).toBe('Il restera 590,000 DT à encaisser.');
    await p.locator('#va-montant').fill('1178,1');
    await expect.poll(() => lu(p, '#va-suite')).toBe('Il restera 11,900 DT à encaisser. C\'est la retenue qu\'il a gardée');
    await p.locator('#va-garde').click();
    await expect.poll(() => lu(p, '#va-suite')).toBe('Elle sera soldée. Ces 11,900 DT, c\'est l\'État qui te les doit : réclame son attestation à ton client.');
    await photo('retenue');
    await p.locator('#va-ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain('1 178,100 DT encaissés sur F-118, 11,900 DT de retenue');
    await expect.poll(async () => (await de('ventesAvant')).map((v) => [nombre(v.reste), v.paye, (v.payments as Obj[]).map((y) => nombre(y.rs))]), { timeout: 15_000 }).toEqual([[0, true, [11.9]]]);
    await p.locator('tr[data-va=v1]').click();
    expect(net(await p.locator('#fa-regles').innerText())).toMatch(/1 178,100 DT\s*\+ 11,900 DT retenus/);
    await p.keyboard.press('Escape');
    // Comptabilité › Livres : elle se réclame avec les autres, et se note reçue sans quitter la page.
    await aller('#/compta');
    await p.locator('#c-tabs [data-tab=livres]').click();
    await p.locator('[data-cert-avant=v1]').waitFor();
    expect(await lu(p, '#rs-wrap')).toMatch(/F-118.*Hôtel du Lac.*11,900/s);
    await p.locator('[data-cert-avant=v1]').click();
    await expect.poll(async () => (await de('ventesAvant'))[0]?.withholdingCertificate, { timeout: 15_000 }).toBe(true);
    await expect.poll(() => p.locator('#p-rs-clients').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un client dont la fiche porte une retenue : elle se propose, déjà déduite de ce qu\'il verse', async () => {
    const { p, erreurs, cx } = await monter('lobna', '#/client/c1', [['clients', { id: 'c1', name: 'Hôtel du Lac', withholdingRate: 1.5 }], VIEILLE]);
    await p.locator('[data-onglet=avant]').click();
    await p.locator('[data-va-encaisser]').click();
    expect([await p.locator('#va-montant').inputValue(), await p.locator('#va-rs').inputValue()]).toEqual([expect.stringMatching(/^1.172,150$/), '17,850']);
    await p.locator('#va-rs').fill('50');
    await p.locator('#va-ok').click();
    expect(await lu(p, '#va-refus')).toBe('Le montant reçu et la retenue font 1 222,150 : c\'est plus que ce qui reste à encaisser (1 190,000).');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('va-rs');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);
});
