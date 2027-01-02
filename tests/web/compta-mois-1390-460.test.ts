// 1.390.460 — « Le mois », la première page de la Comptabilité, comme sur le dessin accepté par Skander le 27/12/2026 : où en est chaque mois,
// ce qu'il fait verser et d'où vient chaque dinar, ce qui manque, puis déclarer et clôturer. Avant, la page ouvrait sur un journal des
// ventes, et il fallait lire cinq onglets pour savoir quoi verser et pour quand.
import type { Locator, Page } from 'playwright-core';
import { expect, it } from 'vitest';
import { monterDossier } from './atelier-cabinet-client.ts';
import { monterStudio } from './atelier-mois.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { ouvrirOnglet } from './livres.ts';

const a = atelier('compta-mois');
const texte = async (p: Page, quoi: string) => net(await p.locator(quoi).innerText());
const textes = async (l: Locator) => (await l.allInnerTexts()).map(net);
const etats = (p: Page) => textes(p.locator('.cm-bande .cm-mo small'));
const lignes = (p: Page) => p.locator('#cm-verser [data-cm-ligne]').evaluateAll((L) => L.map((l) => [...l.querySelectorAll('b, .tx span, .m')].map((x) => (x.textContent ?? '').replace(/\s+/g, ' '))));
const etapes = async (p: Page) => (await p.locator('.cm-etape').evaluateAll((L) => L.map((e) => `${e.classList.contains('fait') ? '✓' : e.classList.contains('ouverte') ? '>' : e.classList.contains('cours') ? '…' : '·'} ${e.querySelector('b')?.textContent} : ${e.querySelector('.d')?.textContent}`))).map(net);
const verts = (p: Page) => textes(p.locator('#view .btn-primary').filter({ visible: true }));
const nombre = (t: string) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'));
const val = (v: unknown) => Number(v && typeof v === 'object' ? (v as Obj)['~n'] : v);
const somme = (L: number[]) => Math.round(L.reduce((s, x) => s + x, 0) * 1000) / 1000;
const rangees = async (lire: () => Promise<Obj[]>, quoi: string) => (await lire()).filter((x) => x.collection === quoi).map((x) => x.contenu as Obj);

it('le mois à déclarer s\'ouvre : un montant, une date, et chaque ligne dit d\'où elle vient', async () => {
  const e = await monterStudio(a, 'amel', { clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois();
  expect(await texte(p, '#c-phrase')).toBe('Novembre se déclare au plus tard demain');
  expect(await textes(p.locator('#c-tabs [role=tab]'))).toEqual(['Le mois', 'Échéances 4', 'Livres', 'Immobilisations', 'Cabinet']);
  expect(await etats(p)).toEqual([...Array(7).fill('clos'), ...Array(3).fill('en retard'), 'à déclarer', 'en cours']);
  expect(await texte(p, '#cm-retard .tx')).toBe('4 déclarations en retard, 5 172,532 DT à verser Août, septembre, octobre et la CNSS du 3e trimestre. Déjà faites ? Marque-les déposées.');
  expect(await etapes(p)).toEqual(['✓ Ventes : 4 factures · 2 465,000 DT hors taxes', '✓ Achats : 5 pièces · 3 sans facture jointe', '> Déclarer : 470,641 DT au plus tard demain', '· Clôturer : une fois la déclaration faite']);
  expect(await texte(p, '#cm-verser .cm-tete')).toMatch(/^À verser pour novembre .*au plus tard demain, lundi 28$/);
  expect(await texte(p, '#cm-somme')).toBe('470,641 DT');
  const L = await lignes(p);
  expect(L).toEqual([['La TVA', '468,350 sur tes ventes, moins 307,800 sur tes achats', '160,550'], ['Les timbres', '1 DT sur chacune de tes 4 factures', '4,000'],
    ['L\'impôt retenu sur les salaires', '2 bulletins de novembre', '253,491'], ['Les taxes sur les salaires', 'formation professionnelle et logement (TFP, FOPROLOS)', '52,600']]);
  expect(somme(L.map((x) => nombre(String(x[2]))))).toBe(470.641);
  // Un seul bouton vert : l'étape qui suit.
  expect(await verts(p)).toEqual(['Préparer la déclaration']);
  // Ce que la page fait payer se montre au comptable : la phrase est en bas, et la mention ne se répète pas dans les cartes.
  expect([await texte(p, '#montrer-comptable'), await texte(p, '#cm-verser .cm-sous')]).toEqual(['Montre cette page à ton comptable avant de déposer.', 'Une seule déclaration, un seul paiement.']);
  expect(await textes(p.locator('#cm-verifier .tx'))).toEqual(['3 achats sans facture jointe 307,800 DT de TVA que le fisc peut te refuser', 'Tes 4 factures se suivent, sans numéro manquant', 'Les salaires de novembre sont établis']);
  expect(await textes(p.locator('#cm-arrive .cm-ec'))).toEqual(['Demain Déclaration de novembre', 'Demain Acompte sur l\'impôt 2026', '15 janv. CNSS du 4e trimestre', '28 janv. Déclaration de décembre']);
  expect(await texte(p, '#cm-resultat')).toMatch(/Vendu 2 465,000 Dépensé, dont 3 142,061 de paie 5 472,285 Résultat − 3 007,285 DT$/);

  // La même somme que « TVA à payer », qui montre le détail du même mois.
  await p.locator('[data-cm="detail"]').click();
  await expect.poll(() => texte(p, '#c-body h2 >> nth=0')).toContain('novembre 2026');
  expect(await texte(p, '#c-body')).toContain('470,641 DT');
  expect(await p.locator('#c-sous [aria-pressed=true]').innerText()).toBe('TVA à payer');
  // Les retards se voient dans Échéances ; revenu au mois, on retrouve novembre.
  await ouvrirOnglet(p, 'mois');
  await p.locator('#cm-retard .btn').click();
  await expect.poll(() => p.locator('#c-tabs .active').innerText()).toContain('Échéances');
  await ouvrirOnglet(p, 'mois');
  expect(await texte(p, '#cm-verser h2')).toContain('novembre');
  // Un mois en cours ne se déclare pas encore, et dit ce qui lui manque ; un mois clos ne réclame plus rien.
  await p.locator('.cm-bande [data-cm-mois="12"]').click();
  expect(await etapes(p)).toEqual(['… Ventes : 1 facture · 980,400 DT hors taxes', '… Achats : aucun achat', '· Déclarer : à partir du 1er janvier', '· Clôturer : une fois le mois fini']);
  expect(await lignes(p)).toEqual([['La TVA', '186,276 sur tes ventes', '186,276'], ['Les timbres', '1 DT sur ta facture', '1,000']]);
  expect([await texte(p, '#cm-verser h2'), await verts(p)]).toEqual([expect.stringContaining('À verser pour décembre, pour l\'instant'), []]);
  expect(await textes(p.locator('#cm-verifier .tx b'))).toEqual(['2 bulletins de paie à établir']);
  await p.locator('.cm-bande [data-cm-mois="06"]').click();
  expect(await etapes(p)).toEqual(['✓ Ventes : 1 facture · 1 975,400 DT hors taxes', '✓ Achats : aucun achat', '· Déclarer : pas notée déposée', '✓ Clôturer : plus rien n\'y bouge']);
  expect(await p.locator('#cm-verser .tard').count()).toBe(0);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('la déclaration se recopie case par case, se note déposée, puis payée d\'un seul geste ; « Annuler » défait tout', async () => {
  const e = await monterStudio(a, 'bilel', { clos: '2026-10-31' }), { p, erreurs, cx, toast } = await e.mois({ permissions: ['clipboard-read', 'clipboard-write'] });
  await p.locator('#cm-geste').click();
  const f = p.locator('#modal-root .modal');
  expect(net(await f.locator('> p').first().innerText())).toBe('Dans l\'ordre du formulaire du site des impôts. Touche un chiffre pour le copier, puis colle-le dans sa case. Montre-la à ton comptable avant de la déposer.');
  expect(await textes(f.locator('.cm-d h3'))).toEqual(['1. Retenue à la source', '2. Taxe de formation professionnelle (TFP)', '3. FOPROLOS', '4. TVA', '5. Droit de timbre']);
  expect(await textes(f.locator('[data-cm-case] .mnt'))).toEqual(['242,802', '10,689', '26,300', '26,300', '468,350', '468,350', '− 307,800', '160,550', '4,000', '470,641']);
  expect(await textes(f.locator('[data-cm-case="css"] .ba, [data-cm-case="css"] .ta'))).toEqual(['base 2 137,874', '0,5 %']);
  // Copié comme le site le veut, et la coche dit où on en est.
  await f.locator('[data-cm-case="irpp"] .mnt .cm-cp').click();
  await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toBe('242.802');
  expect(await f.locator('.cm-cp.fait').count()).toBe(1);
  // Les chiffres s'alignent : la base, le taux et le montant sont sur la même ligne.
  const milieux = await f.locator('[data-cm-case="css"] :is(.ba .cm-cp, .ta, .mnt .cm-cp)').evaluateAll((L) => L.map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }));
  expect(Math.max(...milieux) - Math.min(...milieux)).toBeLessThan(2);

  await f.locator('#ok').click();
  await expect.poll(() => texte(p, '#c-phrase')).toBe('Novembre est déclaré : il reste à le clôturer');
  await expect.poll(async () => (await rangees(e.lire, 'fiscalFilings')).map((x) => x.id), { timeout: 15_000 }).toEqual(['tva@2026-12-28']);
  expect([(await etats(p))[10], await verts(p)]).toEqual(['déclaré', ['Clôturer novembre']]);
  await p.locator('#toast-undo').click();
  await expect.poll(() => verts(p)).toEqual(['Préparer la déclaration']);
  await p.locator('[data-cm="deposer"]').click();
  // Faite, elle se relit depuis « … » : les mêmes chiffres, et plus rien à marquer.
  await p.locator('#cm-plus').click();
  await p.locator('.row-menu button', { hasText: 'Revoir la déclaration' }).click();
  expect([await texte(p, '[data-cm-case="total"]'), await f.locator('#ok').count()]).toEqual(['Total à verser déposée 470,641', 0]);
  await f.locator('[data-close]').click();

  await p.locator('[data-cm="payer"]').click();
  expect(await texte(p, '#cm-pay')).toBe('470,641 DT');
  const jour = f.locator('.datefield .d-txt');
  await jour.fill('30/12/2026');
  await f.locator('#ok').click();
  expect(await p.locator('#modal-root .modal').innerText()).toContain('Ce jour n\'est pas encore passé');
  await jour.fill('24/12/2026');
  await f.locator('[name=reference]').fill('Q-8812');
  await f.locator('#ok').click();
  await expect.poll(() => texte(p, '#cm-verser .cm-tete')).toMatch(/^Versé pour novembre .*payé le 24 décembre$/);
  expect(await toast()).toContain('Paiement noté : 470,641 DT le 24/12/2026');
  // Un seul paiement, écrit aux deux endroits que la Trésorerie et la Paie lisent.
  const lu = async () => [(await rangees(e.lire, 'movements')).map((m) => [m.kind, m.compte, val(m.amount), m.date, m.reference, m.tvaPeriode, m.accountId]), (await rangees(e.lire, 'socialFilings')).map((s) => [s.id, val(s.amount), s.paidDate, s.reference])];
  await expect.poll(lu, { timeout: 15_000 }).toEqual([[['impot', '4365', 164.55, '2026-12-24', 'Q-8812', '2026-11', 'biat']], [['dm-2026-11', 306.091, '2026-12-24', 'Q-8812']]]);
  // Payée, la déclaration garde ses quatre lignes et son montant ; l'année dit le même.
  expect((await lignes(p)).map((x) => x[2])).toEqual(['160,550', '4,000', '253,491', '52,600']);
  expect(await p.locator('[data-cm="payer"]').count()).toBe(0);
  await p.locator('.cm-bande [data-cm-mois=""]').click();
  expect((await textes(p.locator('#cm-annee tbody tr[data-cm-mois="11"] td')))).toEqual(['Novembre', '2 465,000', '5 472,285', '− 3 007,285', '470,641', 'déclaré']);
  await p.locator('#toast-undo').click();
  await expect.poll(lu, { timeout: 15_000 }).toEqual([[], []]);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('la part de la paie déjà déposée, ou déjà payée, depuis la Paie : la page le compte, et ne la fait pas payer deux fois', async () => {
  const studio = (qui: string, plus: Obj) => monterStudio(a, qui, { clos: '2026-10-31', deposees: ['2026-12-28'], objets: [['socialFilings', { id: 'dm-2026-11', filedAt: '2026-12-15', label: 'les retenues', ...plus }]] });
  const notes = async (e: { lire: () => Promise<Obj[]> }) => [(await rangees(e.lire, 'movements')).map((m) => val(m.amount)), (await rangees(e.lire, 'socialFilings')).map((s) => [s.filedAt, s.paidDate ?? ''])];
  const e = await studio('chiheb', { paidDate: '2026-12-15', amount: 306.091, accountId: 'biat', method: 'virement' }), { p, erreurs, cx } = await e.mois();
  expect(await texte(p, '#cm-somme')).toBe('470,641 DT');
  expect(await texte(p, '#cm-verser .cm-sous')).toBe('306,091 DT déjà payés : il reste 164,550 DT.');
  await p.locator('[data-cm="payer"]').click();
  expect(await texte(p, '#cm-pay')).toBe('164,550 DT');
  await p.locator('#modal-root #ok').click();
  await expect.poll(() => notes(e), { timeout: 15_000 }).toEqual([[164.55], [['2026-12-15', '2026-12-15']]]);
  await cx.close();
  // Déposée seulement : elle reste à payer avec le reste, et « Annuler » rend la mention d'avant.
  const g = await studio('chiraz', {}), w = await g.mois();
  expect([await texte(w.p, '#cm-somme'), (await lignes(w.p)).map((x) => x[2])]).toEqual(['470,641 DT', ['160,550', '4,000', '253,491', '52,600']]);
  await w.p.locator('[data-cm="payer"]').click();
  await w.p.locator('#modal-root #ok').click();
  await expect.poll(() => notes(g), { timeout: 15_000 }).toEqual([[164.55], [['2026-12-27', '2026-12-27']]]);
  await w.p.locator('#toast-undo').click();
  await expect.poll(() => notes(g), { timeout: 15_000 }).toEqual([[], [['2026-12-15', '']]]);
  expect([...erreurs, ...w.erreurs]).toEqual([]);
  await w.cx.close();
}, 180_000);

it('clôturer dit d\'avance ce qui se ferme, ce qui n\'est pas déclaré et ce qui manque, puis fige le mois', async () => {
  const e = await monterStudio(a, 'dorra', { clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois();
  await p.locator('[data-cm-etape="cloturer"]').click();
  const f = p.locator('#modal-root .modal');
  expect(net(await f.innerText())).toBe('Clôturer novembre Après, plus aucune pièce datée jusqu\'au 30/11/2026 ne peut être créée, modifiée ou supprimée. Tu pourras rouvrir, avec un motif. Août, septembre et octobre se clôturent en même temps. '
    + 'Tu peux clôturer quand même : ces points sont là pour que tu les voies. ! Août, septembre, octobre et novembre ne sont pas encore déclarés Clos, ils se déclarent encore, mais leurs pièces ne se corrigent plus. Voir '
    + '! 3 achats sans facture jointe 307,800 DT de TVA que le fisc peut te refuser Joindre Annuler Clôturer novembre');
  // « Voir » mène aux échéances ; rien n'est clôturé.
  await f.locator('[data-cm-voir="a-declarer"]').click();
  await expect.poll(() => p.locator('#c-tabs .active').innerText()).toContain('Échéances');
  await ouvrirOnglet(p, 'mois');
  await p.locator('[data-cm="deposer"]').click();
  await p.locator('#cm-geste').click();
  expect(net(await f.innerText())).toContain('Août, septembre et octobre ne sont pas encore déclarés');
  await f.locator('#ok').click();
  await expect.poll(async () => (await e.objet('_racine', 'closedUntil'))?.contenu, { timeout: 15_000 }).toBe('2026-11-30');
  expect((await etats(p)).slice(7)).toEqual(['en retard', 'en retard', 'en retard', 'clos', 'en cours']);
  expect([await texte(p, '#c-phrase'), await verts(p), await p.locator('#cm-verifier').count()]).toEqual(['Novembre est clôturé : plus rien n\'y bouge', [], 0]);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('toute l\'année, une autre année, et la même place gardée d\'un onglet à l\'autre', async () => {
  const e = await monterStudio(a, 'emna', { ventes: [['1210', '2025-12-10', 700.5], ['0312', '2026-03-12', 2210.25], ['1103', '2026-11-03', 640]], achats: [['a3', '2026-03-06', 610.3, 19, true]], sansPaie: true });
  const { p, erreurs, cx } = await e.mois();
  await p.locator('.cm-bande [data-cm-mois=""]').click();
  // Chaque mois, puis le total : la somme des lignes est celle du pied et celle de la carte.
  const T = await p.locator('#cm-annee tbody tr').evaluateAll((L) => L.map((tr) => [...tr.querySelectorAll('td')].map((td) => { const c = td.cloneNode(true) as HTMLElement; c.querySelectorAll('u').forEach((u) => { u.remove(); }); return (c.textContent ?? '').replace(/\s+/g, ' ').trim(); })));
  expect(T.map((x) => x[0])).toEqual(['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']);
  expect(T[2]).toEqual(['Mars', '2 210,250', '610,300', '1 599,950', '304,991', 'à clôturer']);
  expect(somme(T.map((x) => nombre(String(x[1]))))).toBe(2850.25);
  expect(await texte(p, '#cm-annee tfoot')).toContain('2 850,250');
  expect(await texte(p, '#cm-resultat')).toMatch(/^Ton année 2026 .*Vendu 2 850,250 Dépensé 610,300 Résultat 2 239,950 DT$/);
  await p.locator('#cm-annee [data-cm-mois="03"] .cm-lien').click();
  expect(await texte(p, '#cm-verser .cm-tete')).toMatch(/^À verser pour mars .*la date limite était le 28 avril$/);
  // 2025 : mars n'y a rien, le mois qui en a une s'ouvre.
  await p.locator('#cm-an-prec').click();
  expect([await texte(p, '#cm-an'), await texte(p, '#cm-verser h2')]).toEqual(['2025', expect.stringContaining('À verser pour décembre 2025')]);
  expect(await p.locator('#cm-an-prec').isDisabled()).toBe(true);
  // Le livre des ventes s'ouvre sur ce mois-là, et le mois est resté le même au retour, par les Immobilisations.
  await p.locator('[data-cm-etape="ventes"]').click();
  expect([await p.locator('#c-year').inputValue(), await p.locator('#c-month').inputValue()]).toEqual(['2025', '12']);
  await p.locator('#c-tabs [data-tab="immos"]').click();
  await p.locator('#im-body #immo-premier').waitFor();
  expect([await texte(p, '#view h1'), await p.locator('#c-tabs [data-tab="immos"]').getAttribute('aria-selected')]).toEqual(['Comptabilité', 'true']);
  await p.locator('#c-tabs [data-tab="mois"]').click();
  await expect.poll(() => texte(p, '#cm-verser h2')).toContain('décembre 2025');
  // Un mois choisi dans les livres est celui du « Mois » : d'avant la première pièce, il le dit, et n'offre rien.
  await ouvrirOnglet(p, 'achats');
  await p.locator('#c-month').selectOption('05');
  await ouvrirOnglet(p, 'mois');
  expect([await texte(p, '#c-phrase'), await texte(p, '#cm-vide'), await verts(p), await p.locator('#cm-comptable').count()]).toEqual(['Aucune pièce de mai 2025', 'Rien en mai 2025 Aucune facture, aucun achat, aucun salaire ce mois-là.', [], 0]);
  // Une année choisie dans les livres aussi : ses mois côte à côte.
  await ouvrirOnglet(p, 'ventes');
  await p.locator('#c-year').selectOption('2026');
  await ouvrirOnglet(p, 'mois');
  expect(await texte(p, '#cm-annee h2')).toBe('2026, mois par mois');
  await p.locator('.cm-bande [data-cm-mois="11"]').click();
  // Le menu du mois : chaque geste a son icône.
  await p.locator('#cm-plus').click();
  const M = p.locator('.row-menu button[data-i]');
  expect(await textes(M.locator('.rm-l'))).toEqual(['Les pièces du mois, sans écriture (.zip)', 'Les dates limites et leur réglage', 'Comptabilité complète…']);
  expect(await M.evaluateAll((L) => L.filter((b) => !b.querySelector('svg.rm-i')).length)).toBe(0);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('chez le cabinet, rien à préparer ici : la page dit où il en est, et offre de lui écrire', async () => {
  const e = await monterDossier(a, 'farah', { deposees: [['08', '2026-09-24'], ['09', '2026-10-26']], preparees: ['11'], valides: [['08', '2026-10-02']] });
  const { p, erreurs, cx } = await e.ouvrir();
  await p.locator('.cm-bande').waitFor({ timeout: 20_000 });
  await expect.poll(() => etats(p).then((L) => L.slice(7)), { timeout: 20_000 }).toEqual(['déclaré', 'déclaré', 'en retard', 'à déclarer', 'en cours']);
  expect(await texte(p, '#c-phrase')).toBe('Novembre se déclare au plus tard le 28 décembre : ton cabinet s\'en charge');
  expect(await texte(p, '#cm-verser .cm-sous')).toBe('Ton cabinet la dépose : il ne l\'a pas encore fait, il a jusqu\'au 28 décembre.');
  // Il dépose lui-même : rien à lui montrer « avant de déposer ».
  expect([await verts(p), await p.locator('[data-cm="deposer"], [data-cm="preparer"]').count(), await p.locator('#cm-retard').count(), await p.locator('#montrer-comptable').count()]).toEqual([[], 0, 0, 0]);
  expect(await texte(p, '#cm-comptable')).toBe('Pour ton comptable Ton cabinet lit novembre en direct : tu n\'as rien à lui envoyer. Lui écrire');
  // Déposé et validé par lui : il reste à le clôturer ici aussi, pour que ses pièces restent comme il les a validées.
  await p.locator('.cm-bande [data-cm-mois="08"]').click();
  await expect.poll(async () => (await etapes(p))[3], { timeout: 15_000 }).toBe('> Clôturer : ton cabinet l\'a validé : clôture-le aussi');
  expect((await etapes(p))[2]).toBe('✓ Déclarer : déposée le 24 septembre');
  await p.locator('.cm-bande [data-cm-mois="09"]').click();
  expect((await etapes(p))[3]).toBe('> Clôturer : pour que plus rien n\'y bouge');
  // En retard chez lui : la page le dit sans rougir la carte, et le message est prêt.
  await p.locator('.cm-bande [data-cm-mois="10"]').click();
  expect([await texte(p, '#c-phrase'), await p.locator('#cm-verser .tard').count()]).toEqual(['Ton cabinet n\'a pas encore déclaré octobre', 0]);
  await p.locator('[data-cm="ecrire"]').click();
  await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toBe('#/comptable');
  await expect.poll(async () => net(await p.locator('#msg-racine textarea').first().inputValue()), { timeout: 15_000 }).toBe('Bonjour, où en est ma déclaration d\'octobre ? La date limite était le 28/11/2026.');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('un crédit de TVA, un mois sans rien, le régime forfaitaire', async () => {
  const e = await monterStudio(a, 'ghada', { sansPaie: true, ventes: [['1103', '2026-11-03', 640]], achats: [['a1', '2026-11-04', 4200.5, 19, true]] });
  const v = await e.mois();
  expect(await lignes(v.p)).toEqual([['La TVA', '121,600 sur tes ventes, moins 798,095 sur tes achats : 676,495 en ta faveur, à déduire de décembre', '0,000'], ['Les timbres', '1 DT sur ta facture', '1,000']]);
  await v.p.locator('.cm-bande [data-cm-mois="12"]').click();
  expect(await texte(v.p, '#cm-verser')).toMatch(/^Rien à verser pour décembre .*676,495 DT de TVA en ta faveur : ils se déduisent de janvier 2027\./);
  await v.cx.close();
  // Une entreprise qui commence : la page le dit, et la prochaine déclaration est celle du mois en cours, pas d'un mois d'avant elle.
  const n = await monterStudio(a, 'hedi', { sansPieces: true }), w = await n.mois();
  expect(await etats(w.p)).toEqual([...Array(11).fill('—'), 'en cours']);
  expect(await texte(w.p, '#cm-vide')).toBe('Rien encore en décembre Tes factures, tes achats et tes salaires se rangent ici tout seuls : cette page dira ce que tu verses, et pour quand.');
  expect((await textes(w.p.locator('#cm-arrive .cm-ec'))).filter((t) => t.includes('Déclaration de'))).toEqual(['28 janv. Déclaration de décembre']);
  await w.cx.close();
  const f = await monterStudio(a, 'imed', { sansPaie: true, societe: { taxRegime: 'forfaitaire' }, ventes: [['1103', '2026-11-03', 640]], achats: [] }), x = await f.mois();
  expect(await lignes(x.p)).toEqual([['Les timbres', '1 DT sur ta facture', '1,000']]);
  await x.p.locator('#cm-geste').click();
  expect(await textes(x.p.locator('.cm-d h3'))).toEqual(['1. Droit de timbre']);
  expect([...v.erreurs, ...w.erreurs, ...x.erreurs]).toEqual([]);
  await x.cx.close();
}, 180_000);

// (1.390.480) La feuille de style de cette page reste chargée quand on la quitte. Sa page s'appelait « cm », comme la case « Net à payer » de la liste des factures : après un
// passage ici, les montants de la liste partaient à gauche, sur une bande blanche. (Toutes les feuilles : tests/commun/feuilles-a-la-demande-1390-480.test.ts.)
it('après un passage ici, la liste des factures garde ses montants sous leur titre', async () => {
  const e = await monterStudio(a, 'amel-liste'), { p, erreurs, cx } = await e.mois();
  await p.evaluate(() => { location.hash = '#/factures'; });
  const cases = p.locator('#list-wrap tr[data-id] td.cm');
  await cases.first().waitFor({ timeout: 15_000 });
  const vues = await cases.evaluateAll((L) => L.map((x) => { const td = x as HTMLTableCellElement, th = td.closest('table')?.tHead?.rows[0]?.cells[td.cellIndex]; return [getComputedStyle(td).display, Math.round(td.getBoundingClientRect().right - (th?.getBoundingClientRect().right ?? 0))]; }));
  expect(vues.length).toBeGreaterThan(1);
  expect(vues).toEqual(vues.map(() => ['table-cell', 0]));
  expect(erreurs).toEqual([]);
  await cx.close();
}, 60_000);

it('en lecture seule, tout se lit et aucun geste ne s\'offre', async () => {
  const e = await monterStudio(a, 'jalel', { clos: '2026-07-31', deposees: ['2026-11-28'] }), sonia = await a.personne('sonia');
  await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [sonia.email, e.ent, ['lecture']]);
  const { p, erreurs, cx } = await e.mois({}, sonia.jeton);
  // Ce rôle ne voit pas la paie : le montant est sans elle, et la page le dit au-dessus.
  expect([await texte(p, '#cm-somme'), (await lignes(p)).map((x) => x[0])]).toEqual(['164,550 DT', ['La TVA', 'Les timbres']]);
  expect(await texte(p, '#sans-paie')).toContain('Ton rôle ne voit pas les salaires');
  expect([await verts(p), await p.locator('[data-cm="deposer"], [data-cm="payer"], [data-cm="cloturer"]').count()]).toEqual([[], 0]);
  // Un mois déclaré : pas de paiement à noter, pas de clôture ; l'étape montre les clôtures au lieu d'ouvrir la fenêtre.
  await p.locator('.cm-bande [data-cm-mois="10"]').click();
  expect([await verts(p), await p.locator('[data-cm="payer"]').count()]).toEqual([[], 0]);
  await p.locator('[data-cm-etape="cloturer"]').click();
  await expect.poll(() => p.locator('#c-sous [aria-pressed=true]').innerText()).toBe('Clôtures');
  expect([await p.locator('#modal-root .modal').count(), erreurs]).toEqual([0, []]);
  await cx.close();
}, 180_000);

it.each([[1440, 900], [1280, 800], [820, 1180], [390, 844], [320, 640]])('à %i de large, rien ne dépasse, chaque mois se lit en entier', async (width, height) => {
  const tel = width <= 760, e = await monterStudio(a, `large${width}`, { clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois({ viewport: { width, height }, ...(width <= 820 ? { hasTouch: true, isMobile: true } : {}) });
  const depasse = () => p.evaluate(() => Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, ...[...document.querySelectorAll('.cm, .cm-c, .cm-retard, .cm-chemin')].map((x) => Math.round(x.getBoundingClientRect().right) - document.documentElement.clientWidth)));
  expect(await depasse()).toBeLessThanOrEqual(0);
  // « en retard » ne se coupe pas et ne passe pas à la ligne : une ligne, dans son mois.
  const mots = await p.locator('.cm-mo').evaluateAll((L) => L.map((m) => { const s = m.querySelector('small') as HTMLElement; return [s.getClientRects().length && s.offsetHeight < 22 ? 1 : 0, s.scrollWidth <= s.clientWidth + 1 ? 1 : 0].join(''); }));
  expect(new Set(mots)).toEqual(new Set(['11']));
  expect(new Set(await p.locator('.cm-mo').evaluateAll((L) => L.map((m) => Math.round(m.getBoundingClientRect().top)))).size).toBe(tel || width === 1440 ? 1 : 2);
  // Sous le doigt, téléphone ou tablette, chaque lien et chaque flèche répond sur 44 points : au mois, puis à l'année.
  const petits = () => p.locator('.cm-tout, .cm-fl, .cm-lien').filter({ visible: true }).evaluateAll((L) => L.map((x) => [x.textContent?.trim() || x.id, Math.round(x.getBoundingClientRect().height)]).filter((x) => Number(x[1]) < 44));
  if (width <= 820) {
    const auMois = await petits();
    await p.locator('.cm-bande [data-cm-mois=""]').click(); await p.locator('#cm-annee').waitFor();
    expect([...auMois, ...await petits()]).toEqual([]);
    await p.locator('.cm-bande [data-cm-mois="11"]').click(); await p.locator('#cm-verser').waitFor();
  }
  if (tel) {
    // À côté du mois ouvert et du mois en cours, « l'année » se lit en entier, sans faire défiler.
    if (width >= 390) expect(await p.locator('.cm-bande').evaluate((b) => { const r = (b.querySelector('.cm-tout') as Element).getBoundingClientRect(); return [(b.querySelector('.cm-tout') as HTMLElement).innerText.trim(), r.right <= b.getBoundingClientRect().right + 1]; })).toEqual(['l\'année', true]);
    // Le mois ouvert est à l'écran, le bouton vert au-dessus des onglets du bas, et chaque geste se touche.
    const r = await p.evaluate(() => { const b = (q: string) => { const x = (document.querySelector(q) as Element).getBoundingClientRect(); return [x.left, x.right, x.top, x.bottom].map(Math.round) as [number, number, number, number]; }; return { on: b('.cm-mo.on'), an: b('.cm-an'), geste: b('#cm-geste'), bas: b('.sb-onglets') }; });
    expect([r.on[0] >= r.an[1] - 1, r.on[1] <= width, r.geste[3] <= r.bas[2] + 1, r.geste[2] > height / 2], JSON.stringify(r)).toEqual([true, true, true, true]);
    // Dès l'arrivée de la page : l'en-tête qui paraît n'emmène pas le bouton en haut de l'écran.
    expect(await p.evaluate(() => {
      const v = document.querySelector('#view') as HTMLElement;
      v.classList.remove('entree'); void v.offsetWidth; v.classList.add('entree');
      const A = v.getAnimations({ subtree: true }).filter((x) => /^page-/.test((x as CSSAnimation).animationName));
      A.forEach((x) => { x.pause(); x.currentTime = 0; });
      const haut = (document.querySelector('#cm-geste') as Element).getBoundingClientRect().top;
      A.forEach((x) => { x.finish(); });
      return [A.length > 0, haut > window.innerHeight / 2];
    })).toEqual([true, true]);
    expect(await p.locator('#cm-plus, #cm-geste, .cm-mo:not(:disabled), .cm-pied .btn, .cm-l .btn, #cm-retard .btn').evaluateAll((L) => L.map((x) => Math.round(x.getBoundingClientRect().height)).filter((h) => h < 44))).toEqual([]);
    await p.locator('.cm-bande [data-cm-mois=""]').click();
    expect(await depasse()).toBeLessThanOrEqual(0);
    expect(net(await p.locator('#cm-annee tr[data-cm-mois="11"]').innerText())).toBe('Novembre Vendu 2 465,000 Dépensé 5 472,285 Résultat − 3 007,285 Déclaration 470,641 à déclarer');
    await p.locator('.cm-bande [data-cm-mois="11"]').click();
  }
  await p.locator('#cm-geste').click();
  // Dans la fenêtre, un chiffre n'en couvre pas un autre, et rien ne sort.
  const f = p.locator('#modal-root .modal'), boite = async () => f.evaluate((m) => {
    const R = m.getBoundingClientRect(), dehors = [...m.querySelectorAll('.cm-dl *')].filter((x) => x.getBoundingClientRect().right > R.right + 1).length;
    const croises = [...m.querySelectorAll('.cm-dl')].filter((l) => { const B = [...l.querySelectorAll('.tx, .cm-cp, .ta')].map((x) => x.getBoundingClientRect()).filter((r) => r.width); return B.some((x, i) => B.slice(i + 1).some((y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)); }).length;
    return [dehors, croises, m.scrollWidth - m.clientWidth > 1 ? 1 : 0];
  });
  expect(await boite()).toEqual([0, 0, 0]);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);
