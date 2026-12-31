// « Reprendre mes biens » (1.390.515 ; docs/immobilisations.md), à la souris et au doigt : le matériel qu'on avait déjà entre d'un coup, depuis le tableau du comptable. Ce que ce fichier tient :
//   - la fenêtre montre ce qui entre avant d'écrire : le total, ce qui est déjà amorti, ce qui diffère du tableau, la famille qui manque ; « Annuler » défait tout, et rien n'entre deux fois ;
//   - repris ou saisi à la main, le même bien a la même fiche, et entre le même jour dans les livres ;
//   - on y arrive de la page vide, de sa tête, de la recherche et du bilan d'ouverture ; qui ne peut pas créer un bien ne se voit pas proposer le geste, ou se voit dire pourquoi ;
//   - au téléphone, on lit de quel bien on parle sans faire glisser le tableau.
import fs from 'node:fs';
import type { BrowserContextOptions, Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { classeurDe } from '../classeur.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { LE_28 } from './atelier-immos.ts';

const a = atelier('biens-515');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const lu = async (p: Page, s: string) => net(await p.locator(s).first().innerText());
const nombre = (v: unknown): number => Number(v && typeof v === 'object' ? (v as Obj)['~n'] : v);
// Le registre d'un comptable au 31/12/2025 : ses comptes, ses titres de familles, un taux au lieu d'une durée, et un cumul qui ne tombe pas pareil (le pétrin, cent dinars).
const REGISTRE: (string | number)[][] = [['TABLEAU DES IMMOBILISATIONS AU 31/12/2025'], ['Compte', 'Désignation', 'Date acquisition', 'Valeur origine', 'Taux', 'Amort. antérieurs', 'Dotation 2025', 'Amort. cumulés', 'V.C.N'],
  ['', 'Matériel de transport'], ['2244', 'Camionnette blanche', '15/03/2023', 62000, '20%', 22251.111, 12400, 34651.111, 27348.889], ['', 'Matériel et outillage'], ['2234', 'Four rotatif', '01/01/2023', 45000, '15%', 13500, 6750, 20250, 24750],
  ['2234', 'Pétrin spirale', '01/07/2024', 9000, '15%', 675, 1350, 2125, 6875], ['', 'Coin des enfants'], ['', 'Toboggan', '01/06/2024', 4500, '10%', 262.5, 450, 712.5, 3787.5], ['', 'TOTAL', '', 120500, '', '', '', 57738.611, 62761.389]];
const TEXTE = REGISTRE.map((r) => r.map((x) => (typeof x === 'number' ? x.toFixed(3).replace('.', ',') : x)).join('\t')).join('\n');
// Une boulangerie qui tient ses comptes ici depuis 2025, regardée le 28/12/2026. `clos` : ses mois clôturés, posés avant la première page.
async function monter(qui: string, clos = '') {
  const moi = await a.personne(qui), e = await a.entreprise(moi.jeton, { societe: { name: 'Boulangerie du Lac', activity: 'commerce', matricule: `${1_000_000 + Math.floor(Math.random() * 8_999_999)}A/A/M/000` },
    objets: [['accounts', { id: 'bq', name: 'Banque du Lac', kind: 'banque', opening: 1000, openingDate: '2025-07-01', isDefault: true }]] });
  if (clos) expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, moi.jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: clos }] })).statut).toBe(200);
  const ouvrir = (hash = '#/immos', o: BrowserContextOptions = {}, jeton = moi.jeton) => a.ouvrir(jeton, e.ent, hash, { ...o, avant: async (p: Page) => { await p.context().clock.setFixedTime(LE_28); } });
  return { ...e, moi, ouvrir };
}
// Un texte coupé au bord de sa case se lit quand même en entier dans `innerText` : c'est la case qu'on mesure.
const coupees = (p: Page) => p.locator('#ib .ib-lu').evaluateAll((l) => l.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => (c as HTMLElement).innerText));
const rangees = async (p: Page) => (await p.locator('#ib tbody tr').all()).length;
const biens = async (e: { lire: () => Promise<Obj[]> }) => (await e.lire()).filter((o) => o.collection === 'assets').map((o) => o.contenu as Obj);

describe('« Reprendre mes biens » (1.390.515)', () => {
  it('de la page vide au tableau : le total, ce qui est déjà amorti, ce qui diffère, la famille qui manque ; puis la liste, « Annuler », et jamais deux fois', async () => {
    const e = await monter('leila'), v = await e.ouvrir(), { p } = v;
    await p.locator('#immo-importer').click({ timeout: 20_000 });
    await p.locator('#ib-texte').fill(TEXTE);
    await p.locator('#ib-depuis').selectOption('2026-01-01');
    // Trois biens entrent, le quatrième attend sa famille : le total écrit dans le tableau se dit avec ce qui n'entre pas encore, jamais à la place.
    await expect.poll(() => lu(p, '#ib-bilan'), { timeout: 15_000 }).toBe('3 biens · 116 000,000 DT, dont 56 926,111 DT déjà amortis : ils valent encore 59 073,889 DT. Avec ce qui n\'entre pas encore, c\'est le total écrit dans ton tableau : 120 500,000 DT.');
    expect(await lu(p, '#ib-depuis-dit')).toBe('Ce qui est amorti au 31/12/2025 est déjà dans tes comptes d\'avant : il entre avec chaque bien, sans redevenir une charge.');
    expect((await lu(p, '#ib-compare')).replace(/\s+/g, ' ')).toBe('Au 31/12/2025, ton tableau dit 57 026,111 DT déjà amortis, SkanFact en calcule 56 926,111 DT. Ligne 7, « Pétrin spirale » : 2 125,000 DT dans ton tableau, 2 025,000 DT ici. Regarde sa date, sa durée et sa valeur résiduelle. SkanFact compte la première année au jour près : ton comptable compte peut-être l\'année entière.');
    expect([await lu(p, '#ib-familles b'), await lu(p, '#ib-familles .ib-fam span'), await lu(p, '#ib-ok')]).toEqual(['1 bien attend sa famille', '« Coin des enfants »', 'Reprendre 3 biens']);
    // Chaque ligne dit le bien, sa famille, sa durée, et ce qui en est déjà amorti.
    expect((await p.locator('#ib .ib-lu').allInnerTexts()).map((t) => net(t).replace(/\s+/g, ' '))).toEqual(['', 'Camionnette blanche Matériel de transport · 5 ans · 34 651,111 DT amortis', '', 'Four rotatif Outillage et matériel technique · 6,67 ans · 20 250,000 DT amortis', 'Pétrin spirale Outillage et matériel technique · 6,67 ans · 2 025,000 DT amortis', '', 'Toboggan famille à choisir', '']);
    expect(await coupees(p)).toEqual([]);
    await v.photo('ordinateur');
    // Sa famille choisie, il entre ; le clavier reste où il était.
    await p.locator('[data-fam]').first().selectOption('agencement');
    await expect.poll(() => lu(p, '#ib-bilan')).toBe('4 biens · 120 500,000 DT, dont 57 638,611 DT déjà amortis : ils valent encore 62 861,389 DT. C\'est le total écrit dans ton tableau.');
    expect([await lu(p, '#ib-familles b'), await lu(p, '#ib-ok'), await lu(p, '#ib-dotation')]).toEqual(['Leur famille est choisie', 'Reprendre 4 biens', 'SkanFact en déduira 20 950,000 DT de ton résultat de 2026, un peu chaque jour.']);
    // Une colonne remise à « Ignorer » n'entre pas : sans le cumul ni la valeur nette du comptable, plus rien à comparer ; et la page ne perd pas la main.
    await p.locator('[data-col="7"]').selectOption(''); await p.locator('[data-col="8"]').focus(); await p.locator('[data-col="8"]').selectOption('');
    await expect.poll(() => p.locator('#ib-compare').count()).toBe(0);
    expect(await p.evaluate(() => (document.activeElement as HTMLElement).dataset.col)).toBe('8');
    await p.locator('#ib-ok').click();
    await expect.poll(v.toast, { timeout: 15_000 }).toContain('4 biens repris : 120 500,000 DT, dont 57 638,611 DT déjà amortis');
    expect((await p.locator('#im-t tbody .bi-nom').allInnerTexts()).map(net)).toEqual(['Four rotatif', 'Camionnette blanche', 'Toboggan', 'Pétrin spirale']);
    // La page lit les mêmes chiffres que la fenêtre : la valeur, et ce qu'elle en déduit cette année.
    expect([await lu(p, '#im-chiffres .mg-chiffre:nth-child(1) b'), await lu(p, '#im-chiffres .mg-chiffre:nth-child(4) b')]).toEqual(['120 500,000 DT', '20 950,000 DT']);
    await expect.poll(async () => (await biens(e)).length, { timeout: 15_000 }).toBe(4);
    const four = (await biens(e)).find((b) => b.label === 'Four rotatif') as Obj;
    expect([four.category, four.date, nombre(four.amount), nombre(four.years), four.entreeLe, four.purchaseId]).toEqual(['outillage', '2023-01-01', 45000, 6.67, '2026-01-01', '']);
    // « Annuler » : la page est vide de nouveau, et le serveur avec elle.
    await p.locator('#toast button').click();
    await p.locator('#immo-importer').waitFor({ timeout: 15_000 });
    await expect.poll(async () => (await biens(e)).length, { timeout: 15_000 }).toBe(0);
    // Repris pour de bon, puis le même tableau encore une fois : tout est reconnu.
    await p.locator('#im-importer').click(); await p.locator('#ib-texte').fill(TEXTE); await p.locator('[data-fam]').first().selectOption('agencement');
    await expect.poll(() => lu(p, '#ib-ok')).toBe('Reprendre 4 biens');
    await p.locator('#ib-ok').click(); await p.locator('#im-t').waitFor();
    await p.locator('#im-importer').click(); await p.locator('#ib-texte').fill(TEXTE);
    await expect.poll(() => lu(p, '#ib-bilan')).toBe('Rien à reprendre : ces 4 biens sont déjà dans SkanFact.');
    expect(await p.locator('#ib-ok').isDisabled()).toBe(true);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 180_000);

  it.each([['', 'Ce qui est amorti au 31/12/2024 est déjà dans tes comptes d\'avant : il entre avec chaque bien, sans redevenir une charge.', '2025-01-01'],
    ['2026-06-30', 'Tes comptes sont clôturés jusqu\'au 30/06/2026 : ces biens y entrent le 01/07/2026, le premier jour ouvert. Leur amortissement part bien de leur date.', '2026-07-01']])('repris ou saisi à la main, le même bien a la même fiche et entre le même jour (clôture : « %s »)', async (clos, dit, jour) => {
    const e = await monter(clos ? 'karima' : 'karim', clos), v = await e.ouvrir('#/immos'), { p } = v;
    // À la main, avec ce que la fiche propose d'elle-même.
    await p.locator('#new-imm').click({ timeout: 20_000 });
    const f = p.locator('#modal-root .modal').first();
    await f.locator('[name=label]').fill('Fourgon'); await f.locator('select[name=category]').selectOption('transport');
    await p.locator('[name="date"] ~ .d-txt').fill('01/07/2022'); await p.keyboard.press('Tab');
    await f.locator('[name=amount]').fill('40000,500'); await f.locator('[name=amount]').press('Tab');
    await f.locator('#ok').click();
    if (clos) await p.getByRole('button', { name: 'Enregistrer le bien' }).click();
    await p.locator('#modal-root .modal').first().waitFor({ state: 'detached', timeout: 15_000 });
    await p.locator('#im-importer').click(); await p.locator('#ib-texte').fill('Bien\tMise en service\tValeur HT\tFamille\nCamionnette\t01/07/2022\t40 000,500\tMatériel de transport');
    // Le même jour et le même prix qu'un bien déjà là : la fenêtre le demande avant de le compter deux fois.
    expect(await lu(p, '#ib-semblables')).toBe('1 bien ressemble à un bien déjà là : « Camionnette » (comme « Fourgon », déjà là, en service depuis le 01/07/2022). C\'est un autre bien : le reprendre aussi');
    expect(await p.locator('#ib-ok').isDisabled()).toBe(true);
    await p.locator('#ib-semblables-ok').check(); await expect.poll(() => lu(p, '#ib-ok')).toBe('Reprendre 1 bien');
    expect(await lu(p, '#ib-depuis-dit')).toBe(dit);
    await p.locator('#ib-ok').click();
    await expect.poll(async () => (await biens(e)).length, { timeout: 15_000 }).toBe(2);
    const [x, y] = (await biens(e)).map((b) => ({ ...b, id: '', label: '' })) as Obj[];
    expect([y, x?.entreeLe]).toEqual([x, jour]);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('au téléphone, un fichier Excel : le nom de chaque bien se lit sans rien faire glisser, et la fenêtre tient dans l\'écran', async () => {
    const e = await monter('nour'), v = await e.ouvrir('#/immos', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), { p } = v;
    await p.locator('#immo-importer').tap({ timeout: 20_000 });
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#ib-fichier').tap()]);
    await choix.setFiles({ name: 'Immobilisations 2025.xlsx', mimeType: XLSX, buffer: classeurDe([['Biens', [...REGISTRE.slice(0, -1), ['', 'Cabane en bois', '01/06/2024', 300, '10%', 17.5, 30, 47.5, 252.5], ['', 'TOTAL', '', 120800]]]]) });
    await expect.poll(() => lu(p, '#ib-lu'), { timeout: 20_000 }).toBe('Lu dans « Immobilisations 2025.xlsx »');
    const cadre = await p.locator('#modal-root .modal').last().boundingBox(), x2 = (cadre?.x ?? 0) + (cadre?.width ?? 0);
    const noms = p.locator('#ib .ib-lu', { hasText: /Camionnette|Four|Pétrin|Toboggan|Cabane/ });
    expect(await noms.count()).toBe(5);
    for (let i = 0; i < 5; i++) { const b = await noms.nth(i).evaluate((td) => { const r = document.createRange(); r.selectNodeContents(td); const z = r.getBoundingClientRect(); return z.right; }); expect(b, `bien ${i}`).toBeLessThanOrEqual(x2); }
    expect(await coupees(p)).toEqual([]);
    // « 6,67 ans », « 20 250,000 DT amortis » : le nombre et ce qu'il compte restent sur la même ligne.
    expect(await p.locator('#ib .ib-lu small span').evaluateAll((l) => l.map((s) => s.getClientRects().length))).toEqual([1, 1, 1, 1, 1, 1]);
    for (const s of ['#ib-depuis', '#ib-familles', '#ib-compare', '#ib-ok']) { const b = await p.locator(s).boundingBox(); expect((b?.x ?? 999) + (b?.width ?? 999), s).toBeLessThanOrEqual(x2 + 1); }
    expect(await p.evaluate(() => { scrollTo(300, 0); return scrollX; })).toBe(0);
    await p.locator('#ib-familles').scrollIntoViewIfNeeded(); await v.photo('telephone');
    // Neuf lignes : les huit premières, puis la suite à la demande.
    expect([await rangees(p), await lu(p, '#ib-plus')]).toEqual([8, 'Voir la dernière ligne']);
    await p.locator('#ib-plus').tap(); await expect.poll(() => rangees(p)).toBe(8 + 1);
    await p.locator('[data-fam]').first().selectOption('agencement');
    await expect.poll(() => lu(p, '#ib-ok')).toBe('Reprendre 5 biens');
    await p.locator('#ib-ok').tap();
    await expect.poll(() => lu(p, '#im-liste h2'), { timeout: 15_000 }).toBe('Tes biens 5');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('on y arrive de la recherche et du bilan d\'ouverture ; le modèle se télécharge ; une saisie en cours ne se perd pas d\'un geste', async () => {
    const e = await monter('sami'), v = await e.ouvrir('#/dashboard'), { p } = v;
    for (const mots of ['tableau amortissement', 'importer immobilisations']) {
      await p.keyboard.press('Control+k'); await p.locator('#pal-q').fill(mots);
      await expect.poll(async () => (await p.locator('#pal-res .res').allInnerTexts()).map(net).some((t) => t.includes('Reprendre mes biens')), { timeout: 10_000 }).toBe(true);
      await p.keyboard.press('Escape');
    }
    await p.keyboard.press('Control+k'); await p.locator('#pal-q').fill('reprendre mes biens'); await expect.poll(() => lu(p, '#pal-res .res')).toContain('Reprendre mes biens'); await p.keyboard.press('Enter');
    await p.locator('#ib').waitFor({ timeout: 15_000 });
    const [f] = await Promise.all([p.waitForEvent('download'), p.locator('#ib-modele').click()]);
    expect([f.suggestedFilename().normalize('NFC'), fs.statSync(await f.path()).size > 2000]).toEqual(['Modele immobilisations.xlsx', true]);
    // Des lignes collées, la fenêtre fermée par mégarde : la question se pose, et elles sont toujours là.
    await p.locator('#ib-texte').fill(TEXTE); await p.locator('#ib-bilan').waitFor();
    await p.keyboard.press('Escape');
    await expect.poll(async () => net(await p.locator('#modal-root .modal').last().innerText())).toContain('Les lignes lues dans cette fenêtre ne seront pas reprises.');
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(1);
    expect((await p.locator('#ib-texte').inputValue()).length).toBe(TEXTE.length);
    await p.keyboard.press('Escape'); await p.locator('#modal-root .modal').last().locator('.btn-danger, .btn-primary').last().click();
    await p.locator('#ib').waitFor({ state: 'detached' });
    // Du bilan d'ouverture : la fenêtre s'ouvre là, et la page des biens montre ce qui est entré.
    await p.keyboard.press('Control+k'); await p.locator('#pal-q').fill('bilan d\'ouverture'); await expect.poll(() => lu(p, '#pal-res .res')).toContain('Reprendre mon bilan d\'ouverture'); await p.keyboard.press('Enter');
    await p.locator('#rb-immos').click({ timeout: 15_000 });
    await p.locator('#ib-texte').fill('Bien\tDate\tValeur\tDurée\nOrdinateur\t01/02/2025\t2 400\t3'); await expect.poll(() => lu(p, '#ib-ok')).toBe('Reprendre 1 bien'); await p.locator('#ib-ok').click();
    await expect.poll(() => lu(p, '#im-liste h2'), { timeout: 15_000 }).toBe('Tes biens 1');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('qui ne fait que lire n\'a pas le geste ; l\'offre qui laisse le plan au comptable le dit avant la fenêtre', async () => {
    const e = await monter('amel'), lecteur = await a.personne('hedi');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [lecteur.email, e.ent, ['lecture']]);
    const l = await e.ouvrir('#/immos', {}, lecteur.jeton);
    await l.p.locator('#im-body .vide-utile').waitFor({ timeout: 20_000 });
    expect(await l.p.locator('#im-importer, #immo-importer, #new-imm').count()).toBe(0);
    await l.p.keyboard.press('Control+k'); await l.p.locator('#pal-q').fill('reprendre mes biens'); await l.p.waitForTimeout(400);
    expect((await l.p.locator('#pal-res .res').allInnerTexts()).map(net).filter((t) => t.includes('Reprendre mes biens'))).toEqual([]);
    await l.cx.close();
    const { faire } = await import('../../base/abonnement.ts');
    await a.admin.query('begin'); await a.admin.query('set local session_replication_role = replica');
    await a.admin.query('update socle.entreprise set essai = false where id = $1', [e.ent]); await a.admin.query('commit');
    await faire(a.admin, e.ent, { geste: 'payer', paiement: { facture: 'F-2020-515', montant: 390000n, moyen: 'virement', le: '2020-01-01' }, offre: 'essentiel', periodicite: 'annuel', motif: 'virement reçu' });
    const v = await e.ouvrir(), { p } = v;
    await p.locator('#im-importer').click({ timeout: 20_000 });
    await expect.poll(() => lu(p, '#modal-root .modal h2'), { timeout: 10_000 }).toBe('Offre Essentiel');
    expect([await p.locator('#ib').count(), l.erreurs, v.erreurs]).toEqual([0, [], []]);
    await v.cx.close();
  }, 150_000);
});
