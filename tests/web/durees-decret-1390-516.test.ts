// Les durées d'amortissement et le décret n° 2008-492 (1.390.516 ; docs/immobilisations.md), à l'écran. Ce que ce fichier tient :
//   - la fiche d'un bien propose 6,67 ans pour une machine, dit son taux par an, et prévient quand on va plus vite que l'impôt ne l'accepte ;
//   - une durée à virgule se relit telle quelle : rouvrir une fiche et l'enregistrer n'y change rien ;
//   - la fiche préparée par un achat propose la même durée, et sa fenêtre prévient de la même façon ;
//   - au registre du Cabinet, « 6,67 » se tape, se lit et se garde.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { LE_28, monterImprimerie } from './atelier-immos.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const a = atelier('durees-516');
const lu = async (p: Page, s: string) => net(await p.locator(s).first().innerText()).replace(/\s+/g, ' ');
const nombre = (v: unknown): number => Number(v && typeof v === 'object' ? (v as Obj)['~n'] : v);
const ALERTE = '20 % par an : pour cette famille, l\'impôt en accepte 15 % au plus, soit 6,67 ans, sauf pour un engin de chantier, un tracteur ou une cuisine de restaurant (20 %).';
const duBien = async (e: { lire: () => Promise<Obj[]> }, nom: string) => (await e.lire()).filter((o) => o.collection === 'assets').map((o) => o.contenu as Obj).find((b) => b.label === nom);

describe('les durées d\'amortissement et le décret (1.390.516)', () => {
  it('la fiche d\'un bien : 6,67 ans pour une machine, son taux, l\'alerte quand on va plus vite ; la durée se relit telle quelle', async () => {
    const e = await monterImprimerie(a, 'leila', { sansAttente: true }), v = await e.ouvrir(), { p } = v;
    await p.locator('#new-imm').click({ timeout: 20_000 });
    const f = p.locator('#modal-root .modal').first(), ans = f.locator('[name=years]'), ok = f.locator('#ok');
    await f.locator('[name=label]').fill('Plieuse à plat');
    await p.locator('[name="date"] ~ .d-txt').fill('01/07/2026'); await p.keyboard.press('Tab');
    await f.locator('[name=amount]').fill('9000'); await f.locator('[name=amount]').press('Tab');
    await f.locator('select[name=category]').selectOption('outillage');
    expect(await ans.inputValue()).toBe('6,67');
    await expect.poll(() => lu(p, '#amort-hint')).toBe('Plan sur 8 exercices, à 15 % par an — 2026 : 675,000 DT · 2027 : 1 350,000 DT · 2028 : 1 350,000 DT · 2029 : 1 350,000 DT · …');
    // Cinq ans : 20 % par an, plus que l'impôt n'en accepte.
    await ans.fill('5');
    await expect.poll(() => lu(p, '#amort-vite')).toBe(`${ALERTE} La part en trop ne se déduit pas.`);
    // Sur sa ligne à elle : collée au bout du plan, elle s'y perdait.
    expect(await p.locator('#amort-hint').evaluate((z) => { const plan = (z.firstElementChild as HTMLElement).getBoundingClientRect(), dit = (z.querySelector('#amort-vite') as HTMLElement).getBoundingClientRect(); return dit.top >= plan.bottom - 1; })).toBe(true);
    // Plus long est permis ; une autre famille, changée ensuite, n'écrase plus une durée tapée.
    await ans.fill('8'); await expect.poll(() => p.locator('#amort-vite').count()).toBe(0);
    await f.locator('select[name=category]').selectOption('transport');
    expect(await ans.inputValue()).toBe('8');
    await f.locator('select[name=category]').selectOption('outillage'); await ans.fill('6,67'); await ok.click();
    await p.locator('#modal-root .modal').first().waitFor({ state: 'detached', timeout: 15_000 });
    await expect.poll(async () => nombre((await duBien(e, 'Plieuse à plat'))?.years), { timeout: 15_000 }).toBe(6.67);
    // Rouverte pour une note, la fiche garde sa durée.
    await p.locator('#im-t a.bi-nom', { hasText: 'Plieuse à plat' }).click();
    await p.locator('#edit-imm').click();
    expect(await ans.inputValue()).toBe('6,67');
    await f.locator('[name=notes]').fill('Atelier 2'); await ok.click();
    await expect.poll(async () => { const b = await duBien(e, 'Plieuse à plat'); return [nombre(b?.years), b?.notes]; }, { timeout: 15_000 }).toEqual([6.67, 'Atelier 2']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('l\'achat d\'une machine prépare sa fiche avec la même durée, et sa fenêtre prévient de la même façon', async () => {
    const e = await monterImprimerie(a, 'karim', { sansAttente: true }), v = await e.ouvrir('#/achat/new/s1'), { p } = v;
    if (!(await p.locator('#b-lines input[data-k=label]').count())) await p.locator('#add-line').click({ timeout: 20_000 });
    await p.locator('#b-lines input[data-k=label]').first().fill('Pétrin spirale 50 kg');
    await p.locator('#b-lines input[data-k=unitPrice]').first().fill('9000');
    await p.locator('#b-lines select[data-k=destination]').first().selectOption('immobilisation');
    await expect.poll(() => lu(p, '.ac-fi-grille'), { timeout: 15_000 }).toContain('6,67 ans · proposée pour la famille');
    await p.locator('[data-fiche-mod="0"]').click();
    const f = p.locator('#modal-root .modal').last();
    expect([await f.locator('[name=years]').inputValue(), (await lu(p, '#fb-phrase')).includes('par an :')]).toEqual(['6,67', false]);
    await f.locator('[name=years]').fill('5');
    await expect.poll(() => lu(p, '#fb-phrase')).toContain(`${ALERTE} La part en trop ne se déduit pas.`);
    await f.locator('[name=years]').fill('7,5'); await f.locator('#ok').click();
    await expect.poll(() => lu(p, '.ac-fi-grille')).toContain('7,5 ans · choisie par toi');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('au registre du Cabinet, « 6,67 » se propose, se tape, se lit et se garde ; plus vite, l\'aperçu le dit', async () => {
    const associe = await a.personne('associe'), cabinet = String((await a.api('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await a.api('POST', `/cabinets/${cabinet}/dossiers`, associe.jeton, { raisonSociale: 'Boulangerie du Lac' })).corps.entreprise);
    // Un livre ouvert : sans écriture, le registre attend.
    expect((await a.api('POST', `/entreprises/${ent}/compta/ecritures`, associe.jeton, { date: '2026-02-10', journal: 'AC', piece: 'F-1', libelle: 'Papeterie', lignes: [{ compte: '606', libelle: 'Papeterie', debit: '50' }, { compte: '401', credit: '50' }] })).statut).toBe(201);
    const p = await a.visiteur({ viewport: { width: 1440, height: 900 } }), erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.context().clock.setFixedTime(LE_28);
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, associe.jeton);
    await p.goto(`${a.adresse()}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/immobilisations/2026`);
    await p.locator('#im-neuf').waitFor({ timeout: 20_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#im-neuf').click();
    const f = p.locator('#modal-root .modal').last(), ans = f.locator('[name=duree]');
    await f.locator('[name=libelle]').fill('Four rotatif'); await f.locator('[name=valeur]').fill('45000');
    await f.locator('[name=dateMiseEnService]').fill('01/01/2026'); await f.locator('[name=dateMiseEnService]').press('Tab');
    expect(await f.locator('[name=famille] option[value=outillage]').innerText()).toBe('Outillage et matériel technique (6,67 ans)');
    await f.locator('[name=famille]').selectOption('outillage');
    expect(await ans.inputValue()).toBe('6,67');
    await expect.poll(() => lu(p, '#im-apercu')).toContain('7 exercices — première dotation 6 750,000 DT, dernière 4 500,000 DT');
    expect(await p.locator('#im-vite').count()).toBe(0);
    await ans.fill('5');
    await expect.poll(() => lu(p, '#im-vite')).toBe(`${ALERTE} L'excédent se réintègre au résultat fiscal.`);
    // Un dégressif a son taux à lui : il ne se compare pas au décret, qui parle du linéaire.
    await f.locator('[name=methode]').selectOption('degressif'); await f.locator('[name=tauxDegressif]').fill('37,5');
    await expect.poll(() => p.locator('#im-vite').count()).toBe(0);
    await f.locator('[name=methode]').selectOption('lineaire');
    // Tapée avec une virgule, comme tous les nombres d'ici : elle était refusée, « au moins un an ».
    await ans.fill('6,5'); await f.locator('#ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => lu(p, '#view'), { timeout: 15_000 }).toMatch(/6,5 ans · Linéaire/);
    await p.locator('[data-rowmenu^="IM:"]').first().click();
    await p.getByRole('menuitem').filter({ hasText: 'Voir le plan d\'amortissement' }).click();
    await expect.poll(() => lu(p, '#im-plan p')).toContain('· 6,5 ans · mise en service le 01/01/2026');
    await p.locator('[data-rowmenu^="IM:"]').first().click();
    await p.getByRole('menuitem').filter({ hasText: 'Modifier la fiche' }).click();
    expect(await ans.inputValue()).toBe('6,5');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 150_000);
});
