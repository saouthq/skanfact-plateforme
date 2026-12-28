// « Immobilisations » (1.390.467 ; docs/immobilisations.md) : trois onglets, dont un tableau de neuf colonnes dans la langue du comptable, sept
// écrans de téléphone, et ce qui attendait un geste au deuxième onglet. Ce que la page tient désormais :
//   - ce qui reste à enregistrer se dit en premier, avec son geste ;
//   - un bien tient sur une ligne : ce qui en est déjà déduit, ce qu'il vaut encore ; un total est la somme de ce qu'on lit ;
//   - le tableau que le comptable demande est à un clic, et dans l'export ;
//   - on arrive devant ce qu'on est venu voir ;
//   - ce qu'on ne peut pas faire ne se propose pas.
import fs from 'node:fs';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { faire } from '../../base/abonnement.ts';
import { atelier, net } from './atelier-ventes.ts';
import { BIENS, monterImprimerie } from './atelier-immos.ts';

const a = atelier('immos-467');
const nombre = (t: string) => Math.round(Number(t.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.')) * 1000) / 1000;
const somme = (L: number[]) => Math.round(L.reduce((x, y) => x + y, 0) * 1000) / 1000;
const lu = async (p: Page, s: string) => net(await p.locator(s).first().innerText());
const colonne = async (p: Page, s: string) => (await p.locator(s).allInnerTexts()).map(nombre);
const verts = async (p: Page) => (await p.locator('#view .btn-primary').allInnerTexts()).map(net);
const noms = async (p: Page) => (await p.locator('#im-t tbody .bi-nom').allInnerTexts()).map(net);

describe('« Immobilisations » (1.390.467)', () => {
  it('ce qui attend sa fiche d\'abord, puis un bien par ligne, ce qui est sorti, et des totaux qui sont la somme de ce qu\'on lit', async () => {
    const e = await monterImprimerie(a, 'nadia'), v = await e.ouvrir(), { p } = v;
    await p.locator('#im-t').waitFor({ timeout: 20_000 });
    expect((await p.locator('#im-faire li').allInnerTexts()).map(net)).toEqual([
      'Scanner grand format acheté le 03/12/2026 à Bureautique Plus · BP-2026-0912 8 900,000 DT Créer sa fiche…',
      'Étagères du dépôt acheté le 18/11/2026 à Bureautique Plus · BP-2026-0874 1 240,000 DT Créer sa fiche…']);
    expect(await lu(p, '#im-sans-fiche')).toBe('10 140,000 DT au bilan (compte 22) depuis leur achat, sans aucun amortissement.');
    expect(await verts(p)).toEqual(['Créer sa fiche…']);
    // Un bien par ligne, dans l'ordre où ils sont entrés : la presse, 86 500 sur huit ans depuis le 15/03/2022 (286 jours la première année).
    expect(await noms(p)).toEqual(['Mobilier de l\'accueil', 'Camionnette de livraison', 'Presse offset', 'Logiciel de mise en page', 'Ordinateurs de l\'atelier', 'Plieuse', 'Climatisation du local']);
    expect(net(await p.locator('#im-t tr[data-aid=b-presse]').innerText())).toBe('Presse offset Outillage et matériel technique · depuis le 15/03/2022 · 8 ans 60 % · jusqu\'au 14/03/2030 86 500,000 10 812,500 34 660,069');
    expect(net(await p.locator('#im-t tr[data-aid=b-camion] .k-usure').innerText())).toBe('100 % · fini le 31/05/2026');
    // Le pied est la somme des lignes ; la carte « Déduit » y ajoute la part des biens sortis dans l'année, qu'on lit juste dessous.
    for (const k of ['k-achete', 'k-an', 'k-vaut']) expect([k, ...(await colonne(p, `#im-t tfoot .${k}`))]).toEqual([k, somme(await colonne(p, `#im-t tbody .${k}`))]);
    const [achete, deduit, vaut, annee] = await colonne(p, '#im-chiffres .mg-chiffre b');
    expect([achete, vaut, somme([achete ?? 0, -(deduit ?? 0)])]).toEqual([182020, 57458.951, 57458.951]);
    expect(annee).toBe(somme([...(await colonne(p, '#im-t tbody .k-an')), ...(await colonne(p, '#im-so tbody .k-an'))]));
    expect(await lu(p, '#im-chiffres .mg-chiffre:last-child small:not(.u)')).toBe('dotation de l\'année, biens sortis compris');
    expect((await p.locator('#im-so tbody tr').allInnerTexts()).map(net)).toEqual(['Photocopieur Mis au rebut 03/11/2026 sans prix 0,000 0,000 —',
      'Massicot électrique Remplacé par la presse numérique 14/10/2026 6 500,000 3 991,833 2 035,334 + 2 508,167 plus-value Facturer…']);
    await v.photo('page');
    // Les colonnes portent les mots des quatre chiffres.
    expect((await p.locator('#im-t thead th').allInnerTexts()).map((x) => net(x).replace(/[^\p{L}\d ]/gu, '').trim())).toEqual(['Bien', 'Déjà déduit', 'Acheté', 'Déduit en 2026', 'Vaut encore']);
    // Trié par ce qu'il vaut encore : la presse passe devant ; l'ordre se garde au retour d'une fiche.
    await p.locator('#im-t th', { hasText: 'Vaut encore' }).click();
    expect((await noms(p)).slice(0, 2)).toEqual(['Presse offset', 'Plieuse']);
    // Une fiche créée d'ici : le nom, le prix et la date de l'achat y sont ; la ligne passe dans les biens, et le vert à la suivante.
    await p.locator('#im-faire [data-mk="0"]').click();
    const f = p.locator('#modal-root .modal').last();
    expect([await f.locator('[name=label]').inputValue(), net(await f.locator('[name=amount]').inputValue())]).toEqual(['Scanner grand format', '8 900,000']);
    await f.locator('select[name=category]').selectOption('informatique'); await f.locator('#ok').click();
    await expect.poll(() => lu(p, '#im-faire h2'), { timeout: 15_000 }).toBe('À enregistrer 1 i');
    expect([await lu(p, '#im-liste h2'), (await noms(p)).includes('Scanner grand format'), await verts(p), await lu(p, '#im-sans-fiche')]).toEqual(['Tes biens 8', true, ['Créer sa fiche…'], '1 240,000 DT au bilan (compte 22) depuis son achat, sans aucun amortissement.']);
    await p.locator('#im-faire [data-mk="0"]').click(); await f.locator('select[name=category]').selectOption('mobilier'); await f.locator('#ok').click();
    await expect.poll(() => p.locator('#im-faire').count(), { timeout: 15_000 }).toBe(0);
    expect(await verts(p)).toEqual(['+ Nouveau bien']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('une autre année se lit telle qu\'elle était, et un bien se cherche par son nom, sa famille ou son fournisseur', async () => {
    const e = await monterImprimerie(a, 'karim'), v = await e.ouvrir(), { p } = v;
    await p.locator('#im-t').waitFor({ timeout: 20_000 });
    expect(await p.locator('#im-q').count()).toBe(0);
    expect(await lu(p, '#im-regle')).toMatch(/^Chaque bien se déduit en parts égales .* la part courue jusqu'à aujourd'hui, 24 830,429 DT, et l'année entière une fois l'exercice terminé\.$/);
    await p.locator('#im-year').selectOption('2025');
    // En 2025, le massicot et le photocopieur étaient encore là ; les deux achats de fin 2026 ne sont pas à son bilan.
    expect([await lu(p, '#im-liste h2'), await p.locator('#im-sorties').count(), await p.locator('#im-sans-fiche').count()]).toEqual(['Tes biens 9', 0, 0]);
    expect(await lu(p, '#im-chiffres .mg-chiffre:first-child')).toBe('Acheté i 198 400,000 DT valeur d\'acquisition de 9 biens');
    expect(await lu(p, '#im-chiffres .mg-chiffre:last-child small:not(.u)')).toBe('dotation de l\'année');
    expect(await lu(p, '#im-regle')).toContain('La part de 2025 est déjà comptée dans ton résultat');
    await p.locator('#im-q').pressSequentially('graphi');
    await expect.poll(() => noms(p)).toEqual(['Presse offset', 'Plieuse']);
    expect([await lu(p, '#im-t tfoot .k-bien'), await p.locator('#im-q').inputValue(), await p.evaluate(() => document.activeElement?.id)]).toEqual(['2 biens sur cette recherche', 'graphi', 'im-q']);
    await p.locator('#im-q').fill('transport');
    await expect.poll(() => noms(p)).toEqual(['Camionnette de livraison']);
    await p.locator('#im-q').fill('grue');
    await expect.poll(() => lu(p, '#im-rien')).toBe('Rien ne correspond à « grue ».');
    // Une année d'avant le premier achat de la plupart : ce qui n'existait pas encore ne s'y compte pas.
    await p.locator('#im-q').fill('');
    await p.locator('#im-year').selectOption('2019');
    expect([await noms(p), await lu(p, '#im-chiffres .mg-chiffre:first-child')]).toEqual([['Photocopieur'], 'Acheté i 3 480,000 DT valeur d\'acquisition de 1 bien']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('le tableau que le comptable demande est à un clic : neuf colonnes, les biens sortis compris, et l\'export dit les mêmes chiffres', async () => {
    const e = await monterImprimerie(a, 'ines'), v = await e.ouvrir(), { p } = v;
    await p.locator('#im-vues [data-vue=tableau]').click();
    expect([await lu(p, '#im-liste h2'), await p.locator('#im-am thead th').count(), await p.locator('#im-am tbody tr').count()]).toEqual(['Tableau des amortissements 2026 i', 9, 9]);
    expect(net(await p.locator('#im-am tr[data-aid=b-massicot]').innerText())).toBe('Massicot électrique sorti le 14/10/2026 Outillage et matériel technique 02/05/2023 5 ans 12 900,000 hors total 6 872,833 2 035,334 8 908,167 hors total —');
    // Chaque total est la somme de sa colonne, ce qui est « hors total » mis à part.
    const T = await p.locator('#im-am tbody tr').evaluateAll((L) => L.map((tr) => [...tr.children].slice(4).map((td) => (/hors total|—/.test(td.textContent ?? '') ? '0' : td.textContent ?? ''))));
    const pied = (await p.locator('#im-am tfoot td').allInnerTexts()).slice(1).map(nombre);
    expect(pied).toEqual([0, 1, 2, 3, 4].map((k) => somme(T.map((l) => nombre(String(l[k]))))));
    expect([pied[0], pied[2], pied[4]]).toEqual([182020, 24933.215, 57458.951]);
    expect(await lu(p, '#im-hors')).toBe('Un bien sorti en 2026 compte dans la dotation jusqu\'au jour de sa sortie. Le 31/12, il n\'est plus là : ni sa valeur ni son cumul n\'entrent dans le total.');
    const [fichier] = await Promise.all([p.waitForEvent('download'), p.locator('#im-csv').click()]);
    const csv = fs.readFileSync(await fichier.path(), 'utf8').replace(/^\ufeff/, '').trim().split(/\r?\n/);
    expect([fichier.suggestedFilename(), csv.length]).toEqual(['immobilisations-2026.csv', 10]);
    expect(csv[0]).toMatch(/^Bien;Famille;Mise en service;Durée \(ans\);Valeur HT;Cumul au 01\/01;Dotation;Cumul au 31\/12;VNC;Sortie$/);
    expect(csv.find((l) => l.startsWith('Massicot'))).toMatch(/;12900,000;6872,833;2035,334;8908,167;0,000;14\/10\/2026$/);
    // La vue choisie se garde : une fiche ouverte, puis « Retour ».
    await p.locator('#im-am tr[data-aid=b-plieuse] td').nth(1).click();
    await p.locator('#im-resume').waitFor();
    expect(net(await p.locator('#im-resume').innerText())).toBe('Acheté valeur d\'acquisition 18 400,000 DT Durée 5 ans Déjà déduit amorti à ce jour 6 869,333 DT Vaut encore i valeur nette comptable 11 530,667 DT');
    await p.locator('.ed-retour-btn').click();
    await expect.poll(() => p.locator('#im-am').count(), { timeout: 10_000 }).toBe(1);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('on arrive devant ce qu\'on est venu voir : depuis l\'accueil, la recherche, et l\'aide dit la même page', async () => {
    const e = await monterImprimerie(a, 'salma'), v = await e.ouvrir('#/dashboard', { viewport: { width: 1440, height: 700 } }), { p } = v;
    const chercher = async (mots: string, resultat: string) => {
      await p.keyboard.press('Control+k'); await p.locator('#pal-q').fill(mots);
      await p.locator('#pal-res .res').filter({ hasText: resultat }).first().click();
    };
    const enVue = async (s: string) => p.locator(s).evaluate((x) => { const r = x.getBoundingClientRect(), z = (document.querySelector('#view') as HTMLElement).getBoundingClientRect(); return r.top >= z.top - 2 && r.top + 130 <= Math.min(z.bottom, innerHeight); });
    await expect.poll(() => p.locator('#view').innerText().then(net), { timeout: 20_000 }).toContain('2 achats à immobiliser');
    await chercher('vendre un véhicule', 'Sorties et cessions');
    await p.locator('#im-sorties').waitFor({ timeout: 15_000 });
    await expect.poll(() => enVue('#im-sorties'), { timeout: 5_000 }).toBe(true);
    await p.waitForTimeout(400);
    expect(await enVue('#im-sorties')).toBe(true);
    await chercher('tableau des amortissements', 'Tableau des amortissements');
    await expect.poll(() => p.locator('#im-am').count(), { timeout: 10_000 }).toBe(1);
    await v.aller('#/dashboard');
    await chercher('lignes à immobiliser', 'Achats à enregistrer');
    await p.locator('#im-t').waitFor({ timeout: 15_000 });
    await expect.poll(() => enVue('#im-faire'), { timeout: 5_000 }).toBe(true);
    // L'aide de la page parle de ce qu'on voit.
    await v.aller('#/aide/immobilisations');
    await expect.poll(() => v.vue(), { timeout: 15_000 }).toContain('À enregistrer (les achats qui attendent leur fiche), les quatre chiffres de l\'année, Tes biens, puis ceux qui sont sortis dans l\'année.');
    expect(await v.vue()).not.toMatch(/À immobiliser|Trois onglets/);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('au téléphone : un bien par ligne, son nom et ce qu\'il vaut encore, trois écrans au lieu de sept', async () => {
    const e = await monterImprimerie(a, 'youssef'), v = await e.ouvrir('#/immos', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), { p } = v;
    await p.locator('#im-t').waitFor({ timeout: 20_000 });
    expect([await p.locator('#im-vues').isVisible(), await p.locator('#im-csv').isVisible()]).toEqual([false, false]);
    expect(net(await p.locator('#im-t tr[data-aid=b-presse]').innerText())).toBe('Presse offset Outillage et matériel technique 60 % · jusqu\'au 14/03/2030 34 660,069');
    const etat = await p.evaluate(() => {
      const L = document.documentElement.clientWidth, lignes = [...document.querySelectorAll<HTMLElement>('#im-t tbody tr, #im-so tbody tr, #im-faire li')];
      return { large: document.documentElement.scrollWidth - L, hors: lignes.filter((x) => x.getBoundingClientRect().right > L || [...x.children].some((c) => c.scrollWidth > c.clientWidth + 1)).length,
        ecrans: Math.max(document.documentElement.scrollHeight, (document.querySelector('#view') as HTMLElement).scrollHeight) / 844,
        gestes: [...document.querySelectorAll<HTMLElement>('#im-faire .btn, #im-so .btn')].map((b) => Math.round(b.getBoundingClientRect().height)).filter((x) => x < 44).length };
    });
    expect([etat.large, etat.hors, etat.gestes]).toEqual([0, 0, 0]);
    expect(etat.ecrans).toBeLessThan(3.5);
    // Le plan d'un bien : une année par ligne, sans tableau à faire glisser.
    await p.locator('#im-t tr[data-aid=b-presse] .k-vaut').click();
    await p.locator('#im-plan').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#im-plan tbody tr').first().innerText())).toBe('2022 15/03/2022 → 31/12/2022 8 589,931 DT 77 910,069 DT');
    expect(await p.locator('#im-plan').evaluate((t) => { const z = t.parentElement as HTMLElement; return z.scrollWidth - z.clientWidth; })).toBeLessThanOrEqual(1);
    await v.photo('telephone');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('ce qu\'on ne peut pas faire ne se propose pas : qui ne fait que lire, et l\'offre qui laisse le plan au comptable', async () => {
    // Son matricule à elle : devenue une vraie entreprise, elle en aurait partagé un avec celle d'un autre essai, et SkanFact refuse deux fois le même.
    const e = await monterImprimerie(a, 'amel', { societe: { matricule: `${1_000_000 + Math.floor(Math.random() * 8_999_999)}A/A/M/000` } });
    const lecteur = await a.personne('hedi');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [lecteur.email, e.ent, ['lecture']]);
    const l = await e.ouvrir('#/immos', {}, lecteur.jeton);
    await l.p.locator('#im-t').waitFor({ timeout: 20_000 });
    expect([await verts(l.p), await l.p.locator('#new-imm, [data-mk], [data-facturer]').count(), await lu(l.p, '#im-faire .bi-d')]).toEqual([[], 0, 'Achetés pour durer, sans fiche : rien ne s\'en déduit encore.']);
    expect(await lu(l.p, '#bandeau-lecture')).toMatch(/^Lecture seule\. /);
    await l.aller('#/immo/b-massicot');
    await l.p.locator('#im-resume').waitFor();
    expect([await verts(l.p), await l.p.locator('#edit-imm, #dispose, #im-facturer').count()]).toEqual([[], 0]);
    expect(l.erreurs).toEqual([]);
    await l.cx.close();
    // L'offre Essentiel : tout se lit, le comptable établit le plan, et rien ne se réclame. (L'entreprise de l'essai n'a pas d'abonnement : elle en prend un.)
    await a.admin.query('begin'); await a.admin.query('set local session_replication_role = replica');
    await a.admin.query('update socle.entreprise set essai = false where id = $1', [e.ent]); await a.admin.query('commit');
    await faire(a.admin, e.ent, { geste: 'payer', paiement: { facture: 'F-2020-001', montant: 390000n, moyen: 'virement', le: '2020-01-01' }, offre: 'essentiel', periodicite: 'annuel', motif: 'virement reçu' });
    const v = await e.ouvrir(), { p } = v;
    await p.locator('#im-t').waitFor({ timeout: 20_000 });
    expect([await lu(p, '#im-faire .bi-d'), await p.locator('[data-mk]').count(), await verts(p), await p.locator('.offre-banner').count()]).toEqual(['Ton comptable les voit dans tes écritures et établit le plan : tu n\'as rien à faire.', 0, [], 1]);
    await p.locator('#new-imm').click();
    await expect.poll(() => lu(p, '#modal-root .modal h2'), { timeout: 10_000 }).toBe('Offre Essentiel');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
    expect(BIENS.length).toBe(9);
  }, 150_000);
});
