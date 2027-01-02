// 1.390.424 — le relevé de la banque importé, les lignes reçues proposent la facture ouverte qu'elles paient (docs/tresorerie.md) :
//   - la banque nomme la facture ou le client et le montant tombe juste : cochée d'avance ; un montant seul se propose, décoché ;
//   - d'un clic, chaque paiement se note sur sa facture, au jour de la banque et pointé ; « Annuler » les retire tous ;
//   - plus que ce que la facture attend, ou un montant qu'aucune facture ne fait : la fenêtre du paiement s'ouvre, déjà remplie ;
//   - l'argent peut-être déjà noté autrement se demande avant ; un mois clôturé, un rôle qui lit : rien ne se coche.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Obj = Record<string, unknown>;
type Paiement = { date: string; amount: unknown; method: string; accountId: string; reference: string; reconciled?: boolean };
const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const nombre = (v: unknown) => Number(typeof v === 'object' && v ? (v as { '~n': string })['~n'] : v);
const biat = { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: 20000.5, openingDate: jour(-90), isDefault: true, statementBalance: '', notes: '' };
const caisse = { id: 'caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 100, openingDate: jour(-90), statementBalance: '', notes: '' };
const client = (id: string, name: string) => ({ id, name, kind: 'particulier' });
const [marhaba, carthage, salah, cafe, slim, sami] = [client('cM', 'Hôtel Marhaba'), client('cC', 'Carthage Distribution'), client('cS', 'Menuiserie Ben Salah'), client('cV', 'Café Vert'), client('cT', 'Slim Traiteur'), client('cA', 'Sami Aloui')];

// Le dernier jour du mois d'une date (la clôture va jusqu'à lui).
const finDuMois = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);

describe('1.390.424 : du relevé de la banque à la facture', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'releve-factures-'));
  beforeAll(async () => { t = await monterTelephone('releve-factures'); }, 120_000);
  afterAll(async () => { await t?.fermer(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const facture = (a: Artisan, id: string, c: Obj, ht: number, aPayer: string, plus: Obj = {}) => t.emettre(a, { id, type: 'facture', date: jour(-20), dueDate: jour(10), clientId: c.id, lines: [{ label: 'Pose et fourniture', qty: 1, unitPrice: ht, vatRate: 19 }], ...plus }, c, aPayer);
  const paiements = async (a: Artisan) => Object.fromEntries(((await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as { collection: string; cle: string; contenu: Obj }[])
    .filter((o) => o.collection === 'documents').map((o) => [o.cle, ((o.contenu.payments ?? []) as Paiement[]).map((p) => [p.date, nombre(p.amount), p.method, p.accountId, p.reconciled === true])]));
  const fenetre = (p: Page, titre: string) => p.locator('#modal-root .modal', { hasText: titre }).last();
  const importer = async (p: Page, nom: string, lignes: string[]) => {
    await p.locator('#t-tabs [data-tab="rapprochement"]').click();
    const csv = path.join(dossier, nom);
    fs.writeFileSync(csv, ['Date;Libellé;Débit;Crédit', ...lignes, ''].join('\n'));
    const [choix] = await Promise.all([p.waitForEvent('filechooser', { timeout: 8_000 }), p.locator('#t-import').click()]);
    await choix.setFiles(csv);
    const revue = fenetre(p, 'Le relevé de');
    await revue.waitFor({ timeout: 10_000 });
    return revue;
  };
  const recu = (quand: string, libelle: string, montant: string) => `${fr(quand)};${libelle};;${montant}`;

  it('FW1 — coché d\'avance quand la banque nomme et que le montant tombe juste ; d\'un clic noté et pointé, « Annuler » retire tout', async () => {
    const a = await t.artisan([['accounts', biat], ['accounts', caisse], ...[marhaba, carthage, salah, cafe, slim, sami].map((c): [string, Obj] => ['clients', c])]);
    const n1 = await facture(a, 'f1', marhaba, 1497.689, '1782.250'), n2 = await facture(a, 'f2', carthage, 1500, '1785.000'), n3 = await facture(a, 'f3', carthage, 501.2, '596.428');
    const n4 = await facture(a, 'f4', sami, 600, '714.000'), n5 = await facture(a, 'f5', salah, 800, '952.000');
    await facture(a, 'f6', slim, 400, '476.000'); await facture(a, 'f7', slim, 700, '833.000');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/tresorerie', ORDINATEUR);
    const lignes = [recu(jour(-6), `VIR RECU ${n1}`, '1782,250'), recu(jour(-5), 'VIR CARTHAGE DISTRIB', '2381,428'), recu(jour(-4), 'VIREMENT RECU', '714,000'), recu(jour(-3), 'VIR MENUISERIE BEN SALAH', '500,000'),
      recu(jour(-2), 'VIR SLIM TRAITEUR', '900,000'), `${fr(jour(-1))};FRAIS TENUE DE COMPTE;12,500;`];
    let revue = await importer(p, 'releve.csv', lignes);
    expect(net(await revue.locator('.tr-imp-res').innerText())).toBe('0 retrouvée dans SkanFact 5 à noter sur leurs factures 1 absente de SkanFact 0 mouvement de SkanFact pas sur ce relevé');
    const rang = (libelle: string) => revue.locator('#imp-factures tbody tr', { hasText: libelle });
    const dit = async (libelle: string) => net(await rang(libelle).locator('td').nth(2).innerText());
    expect(await dit(n1)).toBe(`${n1} Hôtel Marhaba · du ${fr(jour(-20))}`);
    expect(await dit('CARTHAGE')).toBe(`${n2} Carthage Distribution · du ${fr(jour(-20))} 1 785,000 DT ${n3} Carthage Distribution · du ${fr(jour(-20))} 596,428 DT`);
    expect(await dit('VIREMENT RECU')).toBe(`${n4} Sami Aloui · du ${fr(jour(-20))} Même montant, mais la banque ne nomme pas ce client : coche si c'est bien lui.`);
    expect(await dit('BEN SALAH')).toBe(`${n5} Menuiserie Ben Salah · du ${fr(jour(-20))} Payée en partie : il lui resterait 452,000 DT.`);
    expect(await dit('SLIM')).toBe('Aucune facture de Slim Traiteur ne fait ce montant : ce client te doit 1 309,000 DT sur 2 factures. Noter sur ses factures…');
    expect(await revue.locator('#imp-factures input[type=checkbox]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).checked))).toEqual([true, true, false, false]);
    expect(await revue.locator('#imp-absentes tr').count()).toBe(1);
    const ok = revue.locator('#ok');
    expect(await ok.innerText()).toBe('Noter 2 paiements');
    await photo(p, 'releve-factures-1');
    await rang('BEN SALAH').locator('[data-fac]').check();
    expect(await ok.innerText()).toBe('Noter 3 paiements');
    await ok.click();
    const message = p.locator('#toast'), annuler = p.locator('#toast-undo');
    await expect.poll(async () => net(await message.innerText()), { timeout: 10_000 }).toContain('3 paiements notés sur 4 factures');
    await photo(p, 'releve-factures-2');
    await expect.poll(() => paiements(a), { timeout: 15_000 }).toEqual({ f1: [[jour(-6), 1782.25, 'virement', 'biat', true]], f2: [[jour(-5), 1785, 'virement', 'biat', true]], f3: [[jour(-5), 596.428, 'virement', 'biat', true]], f4: [],
      f5: [[jour(-3), 500, 'virement', 'biat', true]], f6: [], f7: [] });
    await annuler.click();
    await expect.poll(async () => Object.values(await paiements(a)).flat().length, { timeout: 15_000 }).toBe(0);

    // Une facture que deux lignes demandent ne se donne qu'une fois ; une ligne créée en mouvement ne se note plus.
    revue = await importer(p, 'releve.csv', [recu(jour(-6), 'VIREMENT RECU 1', '714,000'), recu(jour(-5), 'VIREMENT RECU 2', '714,000')]);
    const caseDe = (libelle: string) => rang(libelle).locator('[data-fac]');
    await caseDe('RECU 1').check();
    expect([await caseDe('RECU 2').isDisabled(), await caseDe('RECU 2').getAttribute('title')]).toEqual([true, `${n4} est déjà prise par une autre ligne de ce relevé`]);
    await rang('RECU 1').locator('[data-absente]').click();
    await fenetre(p, 'Nouveau mouvement').locator('#ok').click();
    await expect.poll(() => rang('RECU 1').locator('[data-absente]').innerText(), { timeout: 10_000 }).toBe('Créé, pointé');
    expect([await caseDe('RECU 1').isChecked(), await caseDe('RECU 1').isDisabled(), await caseDe('RECU 2').isDisabled()]).toEqual([false, true, false]);
    // Fermée sans rien pointer : le mouvement créé se voit derrière, dans le solde des livres.
    await revue.getByRole('button', { name: 'Fermer', exact: true }).click();
    await expect.poll(async () => net(await p.locator('.tr-reco').innerText()), { timeout: 10_000 }).toContain('20 714,500');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('FW2 — plus que la facture : le paiement s\'ouvre rempli ; plusieurs factures : « Noter sur ses factures… » ; l\'argent déjà noté se demande', async () => {
    const autre = { id: 'mv', date: jour(-30), kind: 'autre-entree', amount: 714, accountId: 'biat', label: 'Virement à éclaircir', reference: '', method: 'virement' };
    const a = await t.artisan([['accounts', biat], ['accounts', caisse], ...[carthage, cafe, slim, sami].map((c): [string, Obj] => ['clients', c]), ['movements', autre]]);
    const n1 = await facture(a, 'f1', cafe, 1000, '1178.100', { withholdingRate: 1 });
    await facture(a, 'f2', slim, 400, '476.000'); await facture(a, 'f3', slim, 700, '833.000');
    const n4 = await facture(a, 'f4', carthage, 900, '1071.000'), n5 = await facture(a, 'f5', carthage, 900, '1071.000');
    await facture(a, 'f6', sami, 600, '714.000');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/tresorerie', ORDINATEUR);
    const revue = await importer(p, 'releve.csv', [recu(jour(-6), 'VIR CAFE VERT', '1190,000'), recu(jour(-5), 'VIR SLIM TRAITEUR', '900,000'), recu(jour(-4), 'CHQ 118 CARTHAGE DISTRIB', '1071,000'), recu(jour(-3), 'VIR SAMI ALOUI', '714,000')]);
    const rang = (libelle: string) => revue.locator('#imp-factures tbody tr', { hasText: libelle });
    const ok = revue.locator('#ok');
    await photo(p, 'releve-factures-3');
    expect(net(await rang('CAFE').locator('td').nth(2).innerText())).toBe('Café Vert ne te doit plus que 1 178,100 DT : la ligne porte 11,900 DT de plus. C\'est la retenue à la source que ton client devait garder : il a tout payé. Noter ce paiement…');
    expect(await ok.isDisabled()).toBe(true);

    // Il a payé la facture entière, sans garder sa retenue : la fenêtre s'ouvre au montant, au jour et sur le compte du relevé.
    await rang('CAFE').locator('[data-fac-main]').click();
    const paiement = fenetre(p, `Enregistrer un paiement · ${n1}`);
    expect([net(await paiement.locator('[name=amount]').inputValue()), await paiement.locator('[name=date]').inputValue(), await paiement.locator('[name=method]').inputValue(), await paiement.locator('[name=accountId]').inputValue()]).toEqual(['1 190,000', jour(-6), 'virement', 'biat']);
    await paiement.locator('#ok').click();
    await fenetre(p, 'Plus que le reste à payer').getByRole('button', { name: 'Enregistrer quand même', exact: true }).click();
    await expect.poll(() => rang('CAFE').locator('[data-fac-main]').innerText(), { timeout: 10_000 }).toBe('Noté, pointé');
    expect([await rang('CAFE').locator('[data-absente]').innerText(), await rang('CAFE').locator('[data-absente]').isDisabled()]).toEqual(['Noté sur sa facture', true]);
    // Neuf cents dinars pour deux factures : la première entière, la seconde en partie.
    await rang('SLIM').locator('[data-fac-main]').click();
    const ensemble = fenetre(p, 'Slim Traiteur règle plusieurs factures en un paiement');
    expect(net(await ensemble.locator('[name=amount]').inputValue())).toBe('900,000');
    await photo(p, 'releve-factures-4');
    await ensemble.locator('#ok').click();
    await expect.poll(async () => (await paiements(a)).f3, { timeout: 15_000 }).toEqual([[jour(-5), 424, 'virement', 'biat', true]]);
    // Deux factures du même montant : la personne dit laquelle, et la seconde reste libre.
    expect(net(await rang('CARTHAGE').locator('td').nth(2).innerText())).toBe(`${n4} Carthage Distribution · du ${fr(jour(-20))} ${n5} Carthage Distribution · du ${fr(jour(-20))} Aucune de celles-là 2 réponses tombent juste : choisis celle que la ligne paie.`);
    await rang('CARTHAGE').locator('label', { hasText: n5 }).locator('input').check();
    // Sept cent quatorze dinars déjà notés en « Autre entrée » : la question d'abord ; « Le pointer » garde l'ancien, sans rien noter.
    expect(net(await rang('SAMI').locator('td').nth(2).innerText())).toContain('Le même montant est déjà dans SkanFact, noté autrement : en cochant, tu diras si c\'est cet argent-là.');
    const caseSami = rang('SAMI').locator('[data-fac]');
    expect(await caseSami.isChecked()).toBe(false);
    await caseSami.click();
    const question = fenetre(p, 'Cet argent est peut-être déjà dans SkanFact');
    expect(net(await question.innerText())).toContain('Un paiement noté en plus compterait cet argent deux fois.');
    await photo(p, 'releve-factures-5');
    await question.getByRole('button', { name: 'Non, noter le paiement', exact: true }).click();
    expect(await ok.innerText()).toBe('Noter 2 paiements');
    await caseSami.uncheck();
    await rang('SAMI').locator('[data-absente]').click();
    await fenetre(p, 'Cet argent est peut-être déjà dans SkanFact').locator('#deja-pointer').click();
    expect(await ok.innerText()).toBe('Pointer 1 mouvement et noter 1 paiement');
    await ok.click();
    await expect.poll(() => paiements(a), { timeout: 15_000 }).toEqual({ f1: [[jour(-6), 1190, 'virement', 'biat', true]], f2: [[jour(-5), 476, 'virement', 'biat', true]], f3: [[jour(-5), 424, 'virement', 'biat', true]],
      f4: [], f5: [[jour(-4), 1071, 'cheque', 'biat', true]], f6: [] });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('FW3 — au téléphone, la même revue en cartes ; un mois clôturé ne se coche pas', async () => {
    const a = await t.artisan([['accounts', biat], ...[marhaba, carthage].map((c): [string, Obj] => ['clients', c])]);
    await facture(a, 'f1', marhaba, 1497.689, '1782.250', { date: jour(-70), dueDate: jour(-40) });
    await facture(a, 'f2', carthage, 1500, '1785.000');
    const lignes = [recu(jour(-50), 'VIR HOTEL MARHABA', '1782,250'), recu(jour(-5), 'VIR CARTHAGE DISTRIB', '1785,000'), `${fr(jour(-1))};FRAIS DE TENUE DE COMPTE DU TRIMESTRE;12,500;`];
    const { cx, p, erreurs } = await t.ouvrir(a, '#/tresorerie', IPHONE);
    // Le mois du premier paiement est clôturé : il se montre, sans case, et la phrase dit où le rouvrir.
    await p.evaluate((j) => { (window as unknown as { __data: Obj }).__data.closedUntil = j; }, finDuMois(jour(-50)));
    const revue = await importer(p, 'tel.csv', lignes);
    const rang = (libelle: string) => revue.locator('#imp-factures tbody tr', { hasText: libelle });
    expect(await rang('MARHABA').locator('input').count()).toBe(0);
    expect(net(await rang('MARHABA').innerText())).toMatch(/[A-Zéû][a-zéû]+ \d{4} est clôturé : rouvre-le dans Comptabilité, Clôtures, pour y noter ce paiement\./);
    expect(await rang('CARTHAGE').locator('[data-fac]').isChecked()).toBe(true);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Les frais n'ont pas de facture : leur bouton tient en entier dans la fenêtre (il se coupait à droite).
    const frais = revue.locator('#imp-absentes');
    expect(await frais.evaluate((x) => [x.querySelectorAll('tr').length, (x.parentElement as HTMLElement).scrollWidth <= (x.parentElement as HTMLElement).clientWidth])).toEqual([1, true]);
    // Et ce que dit la banque se lit sur la largeur de la carte, pas dans une colonne d'un quart d'écran.
    expect(await frais.evaluate((x) => (x.querySelectorAll('td')[1] as HTMLElement).getBoundingClientRect().width > x.getBoundingClientRect().width * .8)).toBe(true);
    // Le jour et la somme sur la même rangée : une case par rangée faisait une carte deux fois plus haute.
    expect(await frais.evaluate((x) => { const [d, , m] = [...x.querySelectorAll('td')].map((c) => { const r = c.getBoundingClientRect(); return { haut: r.top, bas: r.bottom }; }); return !!d && !!m && d.haut < m.bas && m.haut < d.bas; })).toBe(true);
    await frais.scrollIntoViewIfNeeded();
    await photo(p, 'releve-factures-tel-frais');
    await rang('CARTHAGE').scrollIntoViewIfNeeded();
    await photo(p, 'releve-factures-tel');
    expect(await revue.locator('#ok').innerText()).toBe('Noter 1 paiement');
    await revue.locator('#ok').click();
    await expect.poll(async () => (await paiements(a)).f2, { timeout: 15_000 }).toEqual([[jour(-5), 1785, 'virement', 'biat', true]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('FW4 — la comptabilité interne lit la facture en face de la ligne sans pouvoir y noter le paiement ; elle crée toujours le mouvement', async () => {
    const a = await t.artisan([['accounts', biat], ['clients', carthage]]);
    const n = await facture(a, 'f1', carthage, 1500, '1785.000');
    const email = `ines-releve-${Date.now()}@exemple.tn`, motDePasse = 'Un-bon-mot-de-passe';
    await t.api('POST', '/inscription', undefined, { email, nom: 'Ines', motDePasse });
    const ines = String((await t.api('POST', '/connexion', undefined, { email, motDePasse, appareil: { nom: 'Chrome', type: 'navigateur' } })).jeton);
    const invitation = String((await t.api('POST', `/entreprises/${a.ent}/invitations`, a.jeton, { email, roles: ['comptabilite_interne'] })).jeton);
    await t.api('POST', '/invitations/accepter', ines, { jeton: invitation });
    const { cx, p, erreurs } = await t.ouvrir({ jeton: ines, ent: a.ent }, '#/tresorerie', ORDINATEUR);
    const revue = await importer(p, 'ines.csv', [recu(jour(-5), 'VIR CARTHAGE DISTRIB', '1785,000')]);
    const rang = revue.locator('#imp-factures tbody tr');
    expect(net(await revue.innerText())).toContain('Ton rôle te laisse lire les factures, pas y noter un paiement : le propriétaire ou un administrateur peut le faire.');
    expect(net(await rang.locator('td').nth(2).innerText())).toBe(`${n} Carthage Distribution · du ${fr(jour(-20))}`);
    expect([await rang.locator('[data-fac]').count(), await rang.locator('[data-fac-main]').count()]).toEqual([0, 0]);
    await photo(p, 'releve-factures-6-role');
    await rang.locator('[data-absente]').click();
    await fenetre(p, 'Nouveau mouvement').locator('#ok').click();
    await expect.poll(() => rang.locator('[data-absente]').innerText(), { timeout: 10_000 }).toBe('Créé, pointé');
    expect(await paiements(a)).toEqual({ f1: [] });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
});
