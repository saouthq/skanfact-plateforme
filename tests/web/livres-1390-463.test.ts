// 1.390.463 — Les « Livres » de la Comptabilité : chaque livre est SA liste, avec ses chiffres au-dessus et son total dessous. Avant, le journal
// des ventes venait après quatre taux de TVA à zéro et quatre boutons, le résultat se cachait au bas de « TVA à payer », et une pièce
// s'écrivait en lignes détachées. Les montants attendus sont refaits à la main (tests/web/atelier-livres.ts dit les pièces).
import type { Locator, Page } from 'playwright-core';
import { expect, it } from 'vitest';
import { ACHATS, monterQuincaillerie, VENTES } from './atelier-livres.ts';
import { monterStudio } from './atelier-mois.ts';
import { atelier, net } from './atelier-ventes.ts';
import { ouvrirLivre, ouvrirOnglet, sortieDuLivre } from './livres.ts';

const a = atelier('livres');
const texte = async (p: Page, quoi: string) => net(await p.locator(quoi).first().innerText());
const textes = async (l: Locator) => (await l.allInnerTexts()).map(net);
const nombre = (t: string) => Number(t.replace(/−/g, '-').replace(/[^\d,-]/g, '').replace(',', '.'));
const somme = (L: number[]) => Math.round(L.reduce((s, x) => s + x, 0) * 1000) / 1000;
// Un tableau tel qu'il est écrit : ses titres sans la flèche du tri, ses rangées, son total.
const tableau = (p: Page, quoi: string) => p.locator(quoi).evaluate((t) => {
  const dit = (x: Element) => { const c = x.cloneNode(true) as Element; c.querySelectorAll('.sort-ar, button').forEach((e) => e.remove()); return (c.textContent ?? '').replace(/\s+/g, ' ').trim(); };
  const rangees = (s: string) => [...t.querySelectorAll(s)].map((r) => [...r.children].map(dit));
  return { titres: rangees('thead tr')[0] ?? [], lignes: rangees('tbody tr'), total: rangees('tfoot tr')[0] ?? [] };
});
const chiffres = (p: Page) => p.locator('.lv-k .stat').evaluateAll((L) => L.map((s) => ['.lbl', '.val', '.sub'].map((c) => { const x = s.querySelector(c)?.cloneNode(true) as Element; x.querySelectorAll('button').forEach((b) => b.remove()); return (x.textContent ?? '').replace(/\s+/g, ' ').trim(); }).join(' | ')));
const verts = (p: Page) => textes(p.locator('#view .btn-primary').filter({ visible: true }));
const sorties = async (p: Page) => { await p.locator('#lv-exporter').click(); return textes(p.locator('.row-menu [role=menuitem]')); };
// Ce qu'une sortie écrit : le nom du fichier et son texte.
const fichier = async (p: Page, sortie: RegExp) => {
  const ligne = await sortieDuLivre(p, sortie), [f] = await Promise.all([p.waitForEvent('download', { timeout: 20_000 }), ligne.click()]);
  const morceaux: Buffer[] = [];
  for await (const m of await f.createReadStream()) morceaux.push(m as Buffer);
  return { nom: f.suggestedFilename(), texte: Buffer.concat(morceaux).toString('utf8') };
};

it('Ventes : quatre chiffres, le journal et son total, la TVA taux par taux, puis ce qui a été encaissé', async () => {
  const e = await monterQuincaillerie(a, 'ines'), { p, erreurs, cx } = await e.ouvrir();
  await ouvrirLivre(p, 'ventes', '2026-10');
  expect(await texte(p, '#c-phrase')).toBe('Tes ventes d\'octobre');
  expect(await chiffres(p)).toEqual(['Vendu, hors taxes | 2 436,980 DT | 3 factures', 'TVA collectée | 459,907 DT | et 3,000 de timbres', 'Encaissé en octobre | 2 582,536 DT | 2 paiements', 'Reste à encaisser | 995,924 DT | 2 factures, tous mois confondus']);
  const J = await tableau(p, '#j-wrap table');
  expect(J.titres).toEqual(['Date', 'Numéro', 'Client', 'Hors taxes', 'TVA', 'Timbre', 'Total', 'Retenue', 'À payer', 'Où elle en est']);
  expect(J.lignes).toEqual([['02/10/2026', 'FAC-2026-002', 'Hôtel Marhaba Palace', '963,350', '179,917', '1,000', '1 144,267', '17,149', '1 127,118', 'Payée'],
    ['09/10/2026', 'FAC-2026-003', 'Clinique Les Oliviers', '1 222,200', '232,218', '1,000', '1 455,418', '—', '1 455,418', 'Payée'], ['21/10/2026', 'FAC-2026-004', 'Café des Arts', '251,430', '47,772', '1,000', '300,202', '—', '300,202', 'En retard']]);
  expect(J.total).toEqual(['Total d\'octobre', '2 436,980', '459,907', '3,000', '2 899,887', '17,149', '2 882,738', '']);
  // Chaque total est la somme de sa colonne : ce que l'œil additionne.
  for (const k of [3, 4, 5, 6, 8]) expect(somme(J.lignes.map((l) => nombre(String(l[k])))), J.titres[k]).toBe(nombre(String(J.total[k - 2])));
  // Les taux qui servent, et eux seuls : ni 0 %, ni 13 %.
  expect(await tableau(p, '#lv-taux table')).toEqual({ titres: ['Taux', 'Hors taxes', 'TVA'], lignes: [['7 %', '26,000', '1,820'], ['19 %', '2 410,980', '458,087']], total: ['Total', '2 436,980', '459,907'] });
  expect(await tableau(p, '#p-wrap table')).toEqual({ titres: ['Date', 'Facture', 'Client', 'Montant', 'Retenu'],
    lignes: [['12/10/2026', 'FAC-2026-003', 'Clinique Les OliviersChèque · 0021547', '1 455,418', '—'], ['20/10/2026', 'FAC-2026-002', 'Hôtel Marhaba PalaceVirement · VIR 88120', '1 127,118', '17,149']], total: ['Total encaissé', '2 582,536', '17,149'] });
  // Un seul endroit pour sortir, et aucun bouton vert : ici, on lit.
  expect(await verts(p)).toEqual([]);
  expect((await sorties(p)).map((x) => x.replace(/ (3 pièces|2 paiements|un fichier|tes ventes|le journal,).*$/, ''))).toEqual(['Le journal, pour un tableur', 'Tes encaissements, pour un tableur', 'Toutes les factures en PDF', 'Le dossier du mois (pièces seules)…', 'Envoyer au comptable…']);
  await p.keyboard.press('Escape');
  const f = await fichier(p, /Le journal, pour un tableur/);
  expect([f.nom, f.texte.trim().split('\r\n').length]).toEqual(['journal-ventes-2026-10.csv', 4]);
  // Une ligne ouvre sa facture.
  await p.locator('#j-wrap tbody tr', { hasText: 'FAC-2026-003' }).click();
  await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/doc/f3');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('chercher garde les chiffres du mois : seules les listes et leur total changent, et c\'est dit', async () => {
  const e = await monterQuincaillerie(a, 'hatem'), { p, erreurs, cx } = await e.ouvrir();
  await ouvrirLivre(p, 'ventes', '2026-10');
  const avant = await chiffres(p);
  await p.locator('#cpt-q').fill('marhaba');
  await expect.poll(async () => (await tableau(p, '#j-wrap table')).lignes.length).toBe(1);
  expect((await tableau(p, '#j-wrap table')).total.slice(0, 2)).toEqual(['Total de ta recherche', '963,350']);
  expect([await texte(p, '#lv-journal .lv-nb'), await texte(p, '#lv-pays .lv-nb'), await texte(p, '#lv-cherche')]).toEqual(['1 pièce sur 3', '1 sur 2 paiements', 'Le total ne porte que sur ce que tu cherches. Effacer la recherche']);
  expect(await chiffres(p)).toEqual(avant);
  // La frappe continue dans le même champ : la page se redessine sous le curseur sans le perdre.
  await p.keyboard.type('zzz');
  await expect.poll(() => texte(p, '#lv-journal .lv-vide')).toBe('Aucune pièce ne correspond à ta recherche.');
  expect(await p.locator('#cpt-q').inputValue()).toBe('marhabazzz');
  await p.locator('#reset-f').click();
  await expect.poll(async () => (await tableau(p, '#j-wrap table')).lignes.length).toBe(3);
  // Un mois sans rien le dit, sans tableau de zéros.
  await p.locator('#c-month').selectOption('04');
  expect([await texte(p, '#lv-journal .lv-vide'), await texte(p, '#lv-pays .lv-vide'), await p.locator('#lv-taux').count()]).toEqual(['Aucune facture émise en avril.', 'Aucun paiement reçu en avril.', 0]);
  // Un mois où aucun client ne retient : ni « Total » ni « Retenue », ce serait deux fois le même chiffre.
  await p.locator('#c-month').selectOption('09');
  expect((await tableau(p, '#j-wrap table')).titres).toEqual(['Date', 'Numéro', 'Client', 'Hors taxes', 'TVA', 'Timbre', 'À payer', 'Où elle en est']);
  // Dans l'année de la TVA, un mois où il ne s'est rien passé : des tirets, pas des zéros, et rien ne le colore.
  await ouvrirLivre(p, 'tva', '2026-10');
  expect([(await tableau(p, '#lv-annee table')).lignes[0], await p.locator('#lv-annee tr.cpt-rien').count(), await p.locator('#lv-annee tr.cpt-rien.row-ok').count()]).toEqual([['janvier', '—', '—', '—', '—'], 10, 0]);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('Achats : ce qui a été acheté, réglé, et ce qui reste ; chaque colonne refait le montant à payer', async () => {
  const e = await monterQuincaillerie(a, 'skander'), { p, erreurs, cx } = await e.ouvrir();
  await ouvrirLivre(p, 'achats', '2026-10');
  expect(await chiffres(p)).toEqual(['Acheté, hors taxes | 2 209,805 DT | 3 pièces', 'TVA déductible | 396,568 DT | sur 419,863 de TVA facturée', 'Réglé en octobre | 1 479,869 DT | 2 règlements', 'Reste à régler | 1 131,500 DT | 1 pièce, tous mois confondus']);
  const J = await tableau(p, '#b-wrap table');
  expect(J.titres).toEqual(['Date', 'Numéro', 'Fournisseur', 'Catégorie', 'Hors taxes', 'TVA', 'dont déductible', 'Timbre et frais', 'Retenue', 'À payer', 'Où elle en est']);
  expect(J.lignes.map((l) => [l[1], l[9], l[10]])).toEqual([['A1-26', '1 333,969', 'Payée'], ['A2-26', '1 131,500', 'En retard'], ['A3-26', '145,900', 'Payée']]);
  // Hors taxes, plus la TVA, plus le timbre, moins la retenue : ce que la dernière colonne dit, pièce par pièce et en bas.
  for (const l of [...J.lignes, ['', '', '', ...J.total]]) { const n = (k: number) => (l[k] === '—' ? 0 : nombre(String(l[k]))); expect(somme([n(4), n(5), n(7), -n(8)]), l.join(' ')).toBe(n(9)); }
  expect(await textes(p.locator('#lv-categories .rank .name'))).toEqual(['Marchandises', 'Loyer', 'Carburant']);
  expect(await texte(p, '#lv-rs')).toMatch(/^Retenu à tes fournisseurs en les payant : 20,299 DT, à reverser au Trésor/);
  // « Reste à régler » est le « Tu dois » de l'accueil, et ouvre la liste qui le fait.
  await p.locator('[data-cstat="regler"]').click();
  await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achats');
  await expect.poll(async () => net(await p.locator('#view').innerText())).toMatch(/A2-26/);
  await expect.poll(() => p.locator('#view tbody tr', { hasText: 'A1-26' }).count()).toBe(0);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('TVA à payer : le calcul d\'un côté, ce que la déclaration fait verser de l\'autre ; « Voir le mois » ouvre ce mois', async () => {
  const e = await monterStudio(a, 'mongi', { clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois();
  await ouvrirLivre(p, 'tva', '2026-11');
  expect(await textes(p.locator('#lv-tva .vat-line'))).toEqual(['TVA collectée sur tes ventes Voir 468,350 DT', '− TVA déductible sur tes achats Voir 307,800 DT', 'TVA à reverser 160,550 DT']);
  expect(await texte(p, '#vat-a-verser')).toBe('Pour novembre, tu verses 470,641 DT, avant le 28/12/2026.');
  const parts = await textes(p.locator('#vat-portes .vat-line .num'));
  expect(parts).toEqual(['160,550', '4,000', '306,091']);
  expect(somme(parts.map(nombre))).toBe(470.641);
  // L'année : aucune colonne de crédit tant qu'aucun mois n'en porte ; le mois ouvert se voit.
  const A = await tableau(p, '#lv-annee table');
  expect([A.titres, A.lignes.length, A.total[0]]).toEqual([['Mois', 'Collectée', 'Déductible', 'TVA à payer', 'À déclarer'], 12, 'Total de 2026']);
  expect(somme(A.lignes.map((l) => (l[4] === '—' ? 0 : nombre(String(l[4])))))).toBe(nombre(String(A.total[4])));
  expect(await texte(p, '#lv-annee tr[aria-current]')).toMatch(/^novembre/);
  await p.locator('#lv-annee tr[data-vm="10"]').click();
  await expect.poll(() => texte(p, '#lv-tva h2')).toMatch(/^La TVA d'octobre 2026/);
  // Un crédit de l'an dernier se reporte : il se déduit de janvier, et ses colonnes arrivent.
  await p.locator('#set-carry').click();
  await p.locator('#modal-root .modal input').fill('400');
  await p.locator('#modal-root .modal .btn-primary').click();
  await expect.poll(() => texte(p, '#lv-report')).toMatch(/^Crédit de TVA venu de 2025 : 400,000 DT, déduit en janvier\. Corriger…/);
  expect((await tableau(p, '#lv-annee table')).titres).toEqual(['Mois', 'Collectée', 'Déductible', 'Crédit repris', 'TVA à payer', 'À déclarer', 'Crédit reporté']);
  await p.locator('#lv-annee tr[data-vm="01"]').click();
  await expect.poll(() => textes(p.locator('#lv-tva .vat-line.total'))).toEqual(['En ta faveur, à déduire de février 50,305 DT']);
  await p.locator('#lv-annee tr[data-vm="11"]').click();
  await p.locator('#vat-mois').click();
  await expect.poll(() => texte(p, '#c-phrase')).toBe('Novembre se déclare au plus tard demain');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('Résultat : une ligne par morceau, leur somme est le résultat, et le même que « Le mois »', async () => {
  const e = await monterStudio(a, 'rim', { clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois();
  await ouvrirLivre(p, 'resultat', '2026-11');
  expect(await texte(p, '#c-phrase')).toBe('Ce que tu as gagné en novembre');
  const L = await p.locator('#p-resultat .lv-l').evaluateAll((R) => R.map((r) => { const t = r.querySelector('.tx')?.cloneNode(true) as Element; t.querySelectorAll('button, small').forEach((b) => b.remove()); return [t.textContent?.replace(/\s+/g, ' ').trim(), (r.querySelector('.num')?.textContent ?? '').replace(/\s+/g, ' ')]; }));
  expect(L).toEqual([['Tes ventes, hors taxes', '2 465,000'], ['Tes achats et tes charges', '− 2 330,224'], ['Les salaires', '− 3 142,061'], ['Résultat avant impôt', '− 3 007,285 DT']]);
  expect(somme(L.slice(0, -1).map((l) => nombre(String(l[1]))))).toBe(nombre(String(L[L.length - 1]?.[1])));
  // « Le mois » mène ici, sur le même chiffre.
  await ouvrirOnglet(p, 'mois');
  await expect.poll(() => texte(p, '#cm-resultat')).toContain('− 3 007,285 DT');
  await p.locator('[data-cm="resultat"]').click();
  await expect.poll(() => p.locator('#c-sous [aria-pressed=true]').innerText()).toBe('Résultat');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('Écritures : chaque pièce avec ses comptes, à l\'équilibre ; chercher garde des pièces entières ; par compte et par journal, les mêmes totaux', async () => {
  const e = await monterQuincaillerie(a, 'nejla'), { p, erreurs, cx } = await e.ouvrir();
  await ouvrirLivre(p, 'ecritures', '2026-10');
  const pieces = () => p.locator('#ecr-t tbody').evaluateAll((T) => T.map((t) => { const n = (x: Element | undefined) => Number((x?.textContent ?? '').replace(/[^\d,]/g, '').replace(',', '.') || 0), L = [...t.querySelectorAll('.ecr-l')];
    return { dit: (t.querySelector('.ecr-p td:nth-child(2)')?.textContent ?? '').replace(/\s+/g, ' ').trim(), n: L.length, d: Math.round(L.reduce((s, l) => s + n(l.children[3]), 0) * 1000) / 1000, c: Math.round(L.reduce((s, l) => s + n(l.children[4]), 0) * 1000) / 1000 }; }));
  const P = await pieces();
  // Trois ventes et deux encaissements, trois achats et deux règlements, et la déclaration du mois. Un virement reçu garde sa référence.
  expect(P.map((x) => x.dit)).toEqual(expect.arrayContaining(['FAC-2026-002 · Hôtel Marhaba Palace', 'Règlement FAC-2026-002 · Hôtel Marhaba Palace (VIR 88120)', 'A2-26 · Immobilière Carthage', 'Règlement A1-26 · Ciments du Nord', 'TVA-2026-10 · Déclaration mensuelle octobre 2026']));
  expect(P.length).toBe(2 * 2 + VENTES.length - 1 + ACHATS.length + 1);
  for (const x of P) expect(x.d, x.dit).toBe(x.c);
  const total = (await tableau(p, '#ecr-t')).total;
  expect(somme(P.map((x) => x.d))).toBe(nombre(String(total[1])));
  expect(total[1]).toBe(total[2]);
  expect(await texte(p, '#ecr-juste')).toBe(`Débit et crédit égaux : ${total[1]} DT`);
  // Une lettre rapproche un client ou un fournisseur de son règlement : elle ne se répète pas sur la charge, la TVA et le timbre.
  expect([...new Set(await textes(p.locator('#ecr-t .ecr-l').filter({ hasText: 'lettre ' }).locator('td:nth-child(2)')))].sort()).toEqual(['401', '411']);
  // Chercher « marhaba » : ses deux pièces, avec toutes leurs lignes.
  await p.locator('#cpt-q').fill('marhaba');
  await expect.poll(async () => (await pieces()).map((x) => x.dit)).toEqual(['FAC-2026-002 · Hôtel Marhaba Palace', 'Règlement FAC-2026-002 · Hôtel Marhaba Palace (VIR 88120)']);
  for (const x of await pieces()) expect(x.d, x.dit).toBe(x.c);
  await p.locator('#reset-f').click();
  // Un numéro de compte garde aussi des pièces entières, pas seulement ses lignes.
  await p.locator('#cpt-q').fill((await p.locator('#ecr-t .ecr-l td:nth-child(2)').nth(1).innerText()).trim());
  await expect.poll(async () => (await pieces()).length).toBeLessThan(P.length);
  for (const y of await pieces()) expect([y.dit, y.n > 1, y.d]).toEqual([y.dit, true, y.c]);
  await p.locator('#reset-f').click();
  // Par compte : la somme des débits est celle du livre. Par journal : l'année, et la recherche s'efface, elle n'y sert pas.
  await p.locator('[data-ecr-vue="compte"]').click();
  const K = await tableau(p, '#ecr-comptes');
  expect(somme(K.lignes.map((l) => nombre(String(l[2]))))).toBe(nombre(String(total[1])));
  expect(K.total.slice(0, 3)).toEqual(['Total d\'octobre', total[1], total[2]]);
  await p.locator('[data-ecr-vue="journal"]').click();
  expect([await p.locator('#ecr-central tbody tr').count(), await p.locator('#cpt-q').count()]).toEqual([12, 0]);
  await p.locator('[data-ecr-vue="piece"]').click();
  const f = await fichier(p, /Les écritures, pour un tableur/);
  expect([f.nom, f.texte.trim().split('\r\n').length - 1]).toEqual(['ecritures-2026-10.csv', somme(P.map((x) => x.n))]);
  // Un mois sans écriture garde ce qui porte sur l'année, et cela seul.
  await p.locator('#c-month').selectOption('04');
  expect([await texte(p, '#lv-journal .lv-vide'), await sorties(p)]).toEqual(['Aucune écriture en avril.', ['Le journal centralisateur, pour un tableur l\'année 2026, journal par journal']]);
  await p.keyboard.press('Escape');
  await p.locator('#c-month').selectOption('10');
  // Le nom d'une pièce l'ouvre.
  await p.locator('#ecr-t a', { hasText: 'A2-26' }).click();
  await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achat/a2');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('une écriture qui réunit plusieurs salariés dit ce qu\'ils ont en commun, et chaque ligne dit à qui elle est', async () => {
  const e = await monterStudio(a, 'hela', { clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois();
  await ouvrirLivre(p, 'ecritures', '2026-11');
  const paie = p.locator('#ecr-t tbody').filter({ hasText: 'PAIE-2026-11' });
  expect(net(await paie.locator('.ecr-p').innerText())).toMatch(/^30\/11\/2026 PAIE-2026-11 · Salaires de novembre 2026 PAIE · n° \d+$/);
  const L = (await textes(paie.locator('.ecr-l td:nth-child(3)'))).filter((x) => /^(Salaires bruts|Personnel)/.test(x));
  const noms = L.map((x) => x.replace(/^(Salaires bruts|Personnel — net à payer) /, ''));
  // Deux salariés, un brut et un net chacun : le même nom sur les deux lignes de chacun.
  expect([L.length, new Set(noms).size, noms[0] === noms[1], noms[2] === noms[3], noms.every((x) => /^[A-Z][a-zéè]+ [A-Z]/.test(x))]).toEqual([4, 2, true, true, true]);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('Clôtures : le mois qui suit et ce qu\'il faut y regarder ; clos puis rouvert, l\'historique dit quand, par qui et pourquoi', async () => {
  const e = await monterQuincaillerie(a, 'farouk'), { p, erreurs, cx } = await e.ouvrir();
  // D'un livre à l'autre, rien ne remonte : « Clôtures » n'a pas de mois à choisir, et garde pourtant la hauteur de la rangée.
  const haut = () => p.locator('#c-body').evaluate((x) => Math.round(x.getBoundingClientRect().top));
  await ouvrirLivre(p, 'ventes', '2026-10');
  const avant = await haut();
  await ouvrirOnglet(p, 'clotures');
  expect(await haut()).toBe(avant);
  expect([await texte(p, '#lv-clos h2'), await texte(p, '#clot-etat'), await verts(p)]).toEqual([expect.stringMatching(/^Clôturer septembre 2026/), expect.stringContaining('Aucune période n\'est clôturée'), ['Clôturer septembre 2026']]);
  expect(await p.locator('#do-reopen').count()).toBe(0);
  await p.locator('#do-close').click();
  await p.locator('#modal-root .btn-primary').click();
  await expect.poll(() => texte(p, '#clot-etat')).toContain('Tout ce qui est daté jusqu\'au 30/09/2026 est clos');
  await expect.poll(() => textes(p.locator('[data-clot]'))).toEqual([expect.stringMatching(/^Clos jusqu'au 30\/09\/2026 le 18\/11\/2026 · par farouk/)]);
  await p.locator('#do-reopen').click();
  await p.locator('#modal-root [name=reason]').fill('Facture oubliée');
  expect(await texte(p, '#rf-dit')).toBe('Seul septembre 2026 se rouvre. Plus aucun mois ne sera clôturé.');
  await p.locator('#modal-root #ok').click();
  await expect.poll(() => textes(p.locator('[data-clot]'))).toEqual([expect.stringMatching(/^Tout rouvert le 18\/11\/2026 · par farouk · « Facture oubliée » · c'était clos jusqu'au 30\/09\/2026/), expect.stringMatching(/^Clos jusqu'au 30\/09\/2026/)]);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('au téléphone, une pièce tient en trois lignes, rien ne dépasse, et chaque geste a la taille d\'un doigt', async () => {
  const e = await monterQuincaillerie(a, 'zied'), { p, erreurs, cx } = await e.ouvrir({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
  const depasse = () => p.evaluate(() => { const l = document.documentElement.clientWidth; return [...document.querySelectorAll('#c-body *')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.right > l + 1 || r.left < -1) && !x.closest('.scroll-x:has(#ecr-central)'); }).map((x) => `${x.tagName}.${x.className}`).slice(0, 5); });
  const petits = () => p.locator('#c-body').evaluate((v) => [...v.querySelectorAll<HTMLElement>('.btn, input, select, .pa-seg button')].filter((x) => x.offsetWidth > 0).map((x) => [x.id || x.textContent?.trim(), Math.round(x.getBoundingClientRect().height)] as const).filter((x) => x[1] < 44));
  for (const livre of ['ventes', 'achats', 'tva', 'resultat', 'ecritures', 'clotures']) {
    if (livre === 'clotures') await ouvrirOnglet(p, livre); else await ouvrirLivre(p, livre, '2026-10');
    await expect.poll(depasse, { message: livre }).toEqual([]);
    expect(await petits(), livre).toEqual([]);
  }
  await ouvrirLivre(p, 'ventes', '2026-10');
  expect(await textes(p.locator('#j-wrap tbody tr'))).toEqual(['FAC-2026-002 1 127,118 Hôtel Marhaba Palace Payée 02/10/2026 963,350 179,917', 'FAC-2026-003 1 455,418 Clinique Les Oliviers Payée 09/10/2026 1 222,200 232,218', 'FAC-2026-004 300,202 Café des Arts En retard 21/10/2026 251,430 47,772'].map((x) => expect.stringContaining(x.split(' ')[0] ?? '')));
  for (const h of await p.locator('#j-wrap tbody tr').evaluateAll((L) => L.map((r) => r.getBoundingClientRect().height))) expect(h).toBeLessThan(96);
  // Le nom des chiffres se lit : sans titre de colonne, « HT » et « TVA » sont écrits devant eux.
  expect(await p.locator('#j-wrap tbody .k-ht').first().evaluate((x) => getComputedStyle(x, '::before').content)).toContain('HT');
  await ouvrirLivre(p, 'ecritures', '2026-10');
  expect(await p.locator('#ecr-t .ecr-l td:nth-child(5):not(:empty)').first().evaluate((x) => getComputedStyle(x, '::after').content)).toContain('crédit');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);
