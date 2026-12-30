// Les constats du Cabinet, la suite (1.390.493) : ce que deux pages disaient différemment d'un même client, ce qu'un geste refusait sans
// prévenir, et les fenêtres qui cachaient leur fin. L'horloge du navigateur est posée (20/12/2026 ou 04/01/2027) : l'essai dit la même
// chose tous les jours de l'année. Données inventées.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { monterDossier } from './atelier-cabinet-client.ts';
import { atelier, net } from './atelier-ventes.ts';

const a = atelier('cabinet-493');
const JANVIER = new Date('2027-01-04T10:00:00+01:00'), DECEMBRE = new Date('2026-12-20T10:00:00+01:00');
const lu = (p: Page, sel: string) => p.locator(sel).first().innerText({ timeout: 700 }).then(net).catch(() => '');
const images = (p: Page) => p.evaluate(() => new Promise<void>((ok) => { requestAnimationFrame(() => requestAnimationFrame(() => { ok(); })); }));

async function ouvrirCabinet(cabinet: string, jeton: string, hash: string, jour: Date, viewport = { width: 1440, height: 810 }) {
  const p = await a.visiteur({ viewport });
  const erreurs: string[] = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  await p.context().clock.setFixedTime(jour);
  await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, jeton);
  await p.goto(`${a.adresse()}/v10/cabinet/?c=${cabinet}${hash}`);
  await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
  const plusTard = async () => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click(); };
  await plusTard();
  const aller = async (h: string) => { await p.evaluate((x) => { location.hash = x; }, h); await plusTard(); };
  return { p, erreurs, aller, photo: (nom: string) => p.screenshot({ path: `dist/photos/cabinet-493-${nom}.png` }) };
}

async function monter(qui: string) {
  const associe = await a.personne(`${qui}-cabinet`);
  const cab = await a.api('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' }), cabinet = String(cab.corps.id);
  const faire = async (methode: string, chemin: string, corps?: unknown, jeton = associe.jeton) => { const r = await a.api(methode, chemin, jeton, corps); expect(r.statut, `${chemin} ${JSON.stringify(r.corps)}`).toBeLessThan(300); return r.corps; };
  const tenu = async (raisonSociale: string, from?: string) => String((await faire('POST', `/cabinets/${cabinet}/dossiers`, { raisonSociale, ...(from ? { fiche: { from } } : {}) })).entreprise);
  const relie = async (raisonSociale: string, qui2: string) => {
    const client = await a.personne(qui2);
    const ent = String((await faire('POST', '/entreprises', { raisonSociale }, client.jeton)).id);
    return { client, ent, mandat: String((await faire('POST', `/entreprises/${ent}/mandat`, { codeCabinet: String(cab.corps.code) }, client.jeton)).mandat) };
  };
  const ouvrir = (hash: string, jour: Date, viewport?: { width: number; height: number }) => ouvrirCabinet(cabinet, associe.jeton, hash, jour, viewport);
  return { associe, cabinet, code: String(cab.corps.code), faire, tenu, relie, ouvrir };
}

describe('le Cabinet, la suite des constats des vidéos (1.390.493)', () => {
  it('accepter un dossier se fait sur place : la page ne se recharge pas, et la question du début de mission vient', async () => {
    const c = await monter('accepter');
    const r = await c.relie('Quincaillerie Trabelsi', 'Elyes');
    const { p, erreurs, aller, photo } = await c.ouvrir('#/dossiers', DECEMBRE);
    const propose = p.locator('.cd-prop');
    await propose.waitFor({ timeout: 20_000 });
    // Un mot posé sur la page : il disparaît si elle se recharge.
    await p.evaluate(() => { (window as unknown as { temoin?: number }).temoin = 1; });
    await propose.getByRole('button', { name: 'Accepter le dossier' }).click();
    await expect.poll(() => lu(p, '#modal-root .modal h2'), { timeout: 20_000 }).toBe('À partir de quand tiens-tu Quincaillerie Trabelsi ?');
    expect(await p.evaluate(() => (window as unknown as { temoin?: number }).temoin)).toBe(1);
    await photo('1-accepte');
    await p.getByRole('button', { name: 'Plus tard', exact: true }).click();
    expect(await propose.count()).toBe(0);
    await expect.poll(() => lu(p, '#view tr[data-id] .cd-mo-c'), { timeout: 15_000 }).toMatch(/^début de mission à préciser ?Préciser…$/);
    // Rien ne lui est réclamé tant que la question attend : sa fiche ne le dit plus « jamais relancé ».
    await aller(`#/dossier/${r.ent}`);
    await expect.poll(() => lu(p, '#page-fd .fd-phrase'), { timeout: 15_000 }).toBe('Début de mission à préciser');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('un client accepté sur une connexion lente n\'est pas dit en retard avant que ses livres soient lus', async () => {
    // Accepté après la première lecture des livres, ou pendant qu'elle dure : dans les deux cas, elle ne le connaît pas.
    for (const pendant of [false, true]) {
      const d = await monterDossier(a, pendant ? 'pendant' : 'lent', { accepte: false });
      const { p, erreurs } = await ouvrirCabinet(d.cabinet, d.associe.jeton, '#/messages', DECEMBRE);
      let passer = () => {};
      const lente = new Promise<void>((ok) => { passer = ok; });
      const ralentir = () => p.route(/\/cabinets\/[^/]+\/questions$/, async (r) => { await lente; await r.continue(); });
      if (pendant) { await ralentir(); await p.reload(); }
      await p.evaluate(() => { location.hash = '#/dossiers'; });
      await p.locator('.cd-prop').waitFor({ timeout: 20_000 });
      if (!pendant) { await p.waitForLoadState('networkidle'); await ralentir(); }
      await p.locator('.cd-prop').getByRole('button', { name: 'Accepter le dossier' }).click();
      const plusTard = p.getByRole('button', { name: 'Plus tard', exact: true });
      await plusTard.waitFor({ timeout: 20_000 });
      await plusTard.click();
      const mois = () => lu(p, '#view tr[data-id] .cd-mo-c');
      await expect.poll(mois, { timeout: 15_000 }).toBe('…');
      expect(net(await p.locator('#view').innerText())).not.toMatch(/en retard|sans pièces/);
      passer();
      await expect.poll(mois, { timeout: 15_000 }).toBe('août, sept. et oct. en retard');
      expect(erreurs).toEqual([]);
      await p.context().close();
    }
  }, 180_000);

  it('tant que le début de mission n\'est pas dit, la fiche, sa comptabilité et la liste disent la même chose, sans date limite', async () => {
    const c = await monter('debut');
    const d = await c.tenu('Boulangerie Essalem');
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2027, ouverture: [] });
    const { p, erreurs, aller, photo } = await c.ouvrir(`#/dossier/${d}`, JANVIER);
    await expect.poll(() => lu(p, '#page-fd .fd-phrase'), { timeout: 20_000 }).toBe('Début de mission à préciser');
    expect(await lu(p, '.fd-debut b')).toBe('À partir de quand tiens-tu ce dossier ?');
    await photo('2-debut');
    await aller(`#/dossier/${d}/comptabilite`);
    await expect.poll(() => lu(p, '#d-etat'), { timeout: 20_000 }).toBe('· début de mission à préciser');
    // Le mot mène à la question, sur la fiche.
    await p.locator('#d-etat a').click();
    await p.locator('#fd-debut').waitFor({ timeout: 15_000 });
    await aller('#/dossiers');
    await expect.poll(() => lu(p, '#view tr[data-id] .cd-mo-c'), { timeout: 15_000 }).toMatch(/^début de mission à préciser ?Préciser…$/);

    // La réponse donnée, décembre se dépose, et les trois pages le disent.
    await p.locator('[data-cd-debut]').first().click();
    const fen = p.locator('#modal-root .modal');
    await fen.locator('[data-dm]').first().click();
    await fen.locator('#ok').click();
    await expect.poll(() => fen.count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => lu(p, '#view tr[data-id] .cd-mo-c'), { timeout: 15_000 }).toBe('déc. à saisir');
    await aller(`#/dossier/${d}/comptabilite`);
    await expect.poll(() => lu(p, '#d-etat'), { timeout: 15_000 }).toBe('· décembre à déposer d\'ici le 28/01');
    await aller(`#/dossier/${d}`);
    await expect.poll(() => lu(p, '#page-fd .fd-phrase'), { timeout: 15_000 }).toMatch(/^Décembre à déposer d'ici le 28\/01/);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 150_000);

  it('une déclaration préparée dont le mois a des écritures au brouillard est « à réviser », partout ; validées, elle est prête', async () => {
    const d = await monterDossier(a, 'brouillard', { debut: '2026-08-03', valides: [['08', '2026-09-10'], ['09', '2026-10-12'], ['10', '2026-11-12']],
      deposees: [['08', '2026-09-15'], ['09', '2026-10-15'], ['10', '2026-11-16']], preparees: ['11'] });
    const { p, erreurs, aller, photo } = await ouvrirCabinet(d.cabinet, d.associe.jeton, '#/dossiers', DECEMBRE);
    const statut = async () => {
      await aller(`#/dossier/${d.ent}/classeur`);
      await p.locator('#page-cl [data-cl-decls]').first().click();
      await p.locator('[data-cl-decl="2026-11"]').first().click();
      return p.locator('.cl-l', { hasText: 'Le formulaire' }).locator('.cl-st').innerText().then(net);
    };
    // La boîte des messages, sa conversation ouverte : où en est son mois (à droite), et les réponses que son dossier appelle.
    const messages = async (mois: string) => {
      await aller('#/messages');
      await p.locator('[data-filtre="tout"]').click({ timeout: 20_000 });
      await p.locator(`[data-dossier="${d.ent}"]`).first().click();
      await expect.poll(() => p.locator('#view').innerText().then(net), { timeout: 20_000 }).toContain(mois);
      return p.locator('.msg-sugg-c b').allInnerTexts();
    };
    // Son année, à côté : la case de novembre.
    const novembre = () => p.locator('.msg-segs i').nth(10).getAttribute('class');
    await expect.poll(() => lu(p, '#view tr[data-id] .cd-mo-c'), { timeout: 20_000 }).toBe('nov. à réviser');
    expect(await statut()).toBe('à réviser');
    await photo('3-a-reviser');
    expect(await messages('Nov. à réviser')).not.toContain('Votre déclaration est prête');
    expect(await novembre()).toBe('cours');

    // Novembre validé : la même déclaration est prête, et on peut l'annoncer.
    await d.faire('POST', `/entreprises/${d.ent}/compta/valider`, { jusqua: '2026-11-30' });
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await aller('#/dossiers');
    await expect.poll(() => lu(p, '#view tr[data-id] .cd-mo-c'), { timeout: 20_000 }).toBe('nov. prête');
    expect(await statut()).toBe('prête, à déposer');
    expect(await messages('Nov. prête')).toContain('Votre déclaration est prête');
    expect(await novembre()).toBe('pret');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 180_000);

  it('un exercice clos le dit en tête des immobilisations, et le geste qui serait refusé est éteint', async () => {
    const c = await monter('clos');
    const d = await c.tenu('Boulangerie du Lac', '2025-01');
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2025, ouverture: [] });
    const { p, erreurs, aller, photo } = await c.ouvrir(`#/dossier/${d}/comptabilite/immobilisations/2025`, DECEMBRE);
    await p.locator('#im-neuf').waitFor({ timeout: 20_000 });
    expect(await p.locator('#im-clos').count()).toBe(0);
    expect(await lu(p, '#im-motifs')).toContain('attendent un premier bien');
    await c.faire('POST', `/entreprises/${d}/compta/exercices/2025/cloturer`, {});
    // Un bien de 2025 retrouvé après coup : sa dotation manque, et rien ne peut plus l'écrire.
    await c.faire('POST', `/entreprises/${d}/compta/immobilisations`, { fiche: { libelle: 'Four à étages', compte: '2234', compteAmort: '28234', compteDotation: '6811', dateAcquisition: '2025-01-01', dateMiseEnService: '2025-01-01',
      valeur: '18000', residuelle: '0', tva: '0', methode: 'lineaire', duree: '10', tauxDegressif: null, bascule: false, subvention: null, cession: null, origine: { source: 'saisie', docId: '', mois: '' } } });
    await p.reload();
    await p.locator('#im-clos').waitFor({ timeout: 20_000 });
    await expect.poll(() => lu(p, '#c-livres table.im-biens tbody tr'), { timeout: 15_000 }).toContain('Four à étages');
    expect(await lu(p, '#im-clos')).toMatch(/^L'exercice 2025 est clos\. Un bien ajouté ici entre au tableau, mais ni son entrée ni ses dotations de 2025 ne s'écrivent plus\..*Voir l'exercice 2025$/);
    expect(await p.locator('#im-ecrire').isDisabled()).toBe(true);
    expect(await p.locator('#im-ecrire').getAttribute('title')).toBe('L\'exercice 2025 est clos : ses dotations et ses sorties ne s\'écrivent plus.');
    expect(await lu(p, '#im-ecrire')).not.toMatch(/\(\d+\)/);
    expect(await p.locator('#c-livres .btn-primary').count()).toBe(0);
    await photo('4-clos');
    await p.locator('#im-rouvrir').click();
    await p.locator('#cl-rouvrir').waitFor({ timeout: 15_000 });
    await aller('#/dossiers');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('une pièce sans libellé ne s\'enregistre pas au brouillard : le bouton est éteint, et la case se montre', async () => {
    const c = await monter('libelle');
    const d = await c.tenu('Librairie El Kitab', '2026-12');
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2026, ouverture: [] });
    const { p, erreurs, photo } = await c.ouvrir(`#/dossier/${d}/comptabilite/saisie/2026`, DECEMBRE);
    await p.locator('#sa-date').waitFor({ timeout: 20_000 });
    await p.locator('#sa-date').fill('10/12/2026');
    const poser = async (i: number, compte: string, sens: 'debit' | 'credit') => {
      await p.locator(`tr[data-i="${i}"] input[data-k=compte]`).fill(compte);
      await p.locator(`tr[data-i="${i}"] input[data-k=${sens}]`).fill('50');
      await p.locator(`tr[data-i="${i}"] input[data-k=${sens}]`).press('Tab');
    };
    await poser(0, '606', 'debit');
    if (!await p.locator('tr[data-i="1"]').count()) await p.locator('#sa-ajouter, [data-sa-ajouter]').first().click();
    await poser(1, '532', 'credit');
    await expect.poll(() => lu(p, '#sa-refus'), { timeout: 10_000 }).toBe('Le libellé manque : écris-le sur la pièce ou sur une ligne.');
    expect([await p.locator('#sa-ok').isDisabled(), await p.locator('#sa-okvalider').isDisabled()]).toEqual([true, true]);
    expect(await p.locator('#sa-libelle').getAttribute('aria-invalid')).toBe('true');
    await photo('5-libelle');
    await p.locator('#sa-libelle').fill('Fournitures de bureau');
    await expect.poll(() => p.locator('#sa-ok').isDisabled()).toBe(false);
    expect(await p.locator('#sa-libelle').getAttribute('aria-invalid')).toBe(null);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('sur un écran de 810 points, « Commencer le livre » montre ses boutons en entier ; une fenêtre qui a une suite le dit, jusqu\'au bout', async () => {
    const c = await monter('fenetres');
    const d = await c.tenu('Librairie El Kitab', '2026-12');
    const { p, erreurs, aller, photo } = await c.ouvrir(`#/dossier/${d}/comptabilite`, DECEMBRE);
    const fen = p.locator('#modal-root .modal');
    await p.locator('#lv-reprendre').click();
    await fen.waitFor({ timeout: 15_000 });
    await expect.poll(() => fen.evaluate((m) => m.scrollHeight - m.clientHeight)).toBeLessThanOrEqual(1);
    const bas = await p.locator('#rf-csv').evaluate((e) => e.getBoundingClientRect().bottom), pied = await fen.locator('.modal-actions').last().evaluate((e) => e.getBoundingClientRect().top);
    expect(bas).toBeLessThanOrEqual(pied);
    expect(await fen.evaluate((m) => m.classList.contains('a-suite'))).toBe(false);
    // La fenêtre tient dans l'écran, sans laisser perdre sa hauteur : elle peut descendre à trois centièmes du bas.
    expect(await fen.evaluate((m) => Math.round((Number(getComputedStyle(m).maxHeight.replace('px', '')) * m.getBoundingClientRect().height) / (m as HTMLElement).offsetHeight))).toBe(Math.round(810 * 0.87));
    await p.keyboard.press('Escape');
    await expect.poll(() => fen.count()).toBe(0);

    // « Ajouter un client » a dix cases sous son pied : la fenêtre le dit, puis se tait une fois tout en bas.
    await aller('#/dossiers');
    await p.locator('#new-d').click();
    await fen.waitFor({ timeout: 15_000 });
    const mot = () => fen.evaluate((m) => { const x = getComputedStyle(m.querySelector(':scope > .modal-actions:last-child') as Element, '::before'); return x.content === 'none' ? '' : x.content; });
    await expect.poll(mot).toBe('"La suite est plus bas"');
    await photo('6-suite');
    await fen.evaluate((m) => { m.scrollTop = m.scrollHeight; });
    await expect.poll(mot).toBe('');
    await fen.evaluate((m) => { m.scrollTop = 0; });
    await expect.poll(mot).toBe('"La suite est plus bas"');
    await p.keyboard.press('Escape');
    await expect.poll(() => fen.count()).toBe(0);

    // Une question courte n'a rien dessous.
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2026, ouverture: [] });
    for (const [h, bouton] of [[`#/dossier/${d}/comptabilite/immobilisations/2026`, '#im-neuf'], [`#/dossier/${d}/comptabilite/paie/2026`, '#pa-salarie']] as const) {
      await aller(h);
      await p.reload();
      await p.locator(bouton).first().click({ timeout: 20_000 });
      await fen.waitFor({ timeout: 15_000 });
      await expect.poll(mot, { message: h }).toBe('"La suite est plus bas"');
      await p.keyboard.press('Escape');
      await expect.poll(() => fen.count()).toBe(0);
    }
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 180_000);

  it('« Retour » ferme la recherche et « Écrire à plusieurs clients », au lieu de changer la page dessous', async () => {
    const d = await monterDossier(a, 'retour', { debut: '2026-08-03' });
    const { p, erreurs, aller } = await ouvrirCabinet(d.cabinet, d.associe.jeton, '#/production', DECEMBRE);
    await aller('#/dossiers');
    await expect.poll(() => lu(p, '#view h1')).toMatch(/^Tous les dossiers/);
    // Le cran de l'historique se pose à l'image d'après : on l'attend, puis on recule comme la flèche du navigateur.
    const cran = () => p.evaluate(() => [!!(history.state as { skCran?: number } | null)?.skCran, location.hash]);
    const reculer = async (pose: boolean) => { if (pose) await expect.poll(async () => (await cran())[0], { timeout: 10_000 }).toBe(true); else await images(p); await p.evaluate(() => { history.back(); }); };
    await p.keyboard.press('Control+k');
    await p.locator('#palette-root').waitFor();
    await reculer(true);
    await expect.poll(() => p.locator('#palette-root').count()).toBe(0);
    expect(await p.evaluate(() => location.hash)).toBe('#/dossiers');
    await aller('#/messages');
    await p.locator('#msg-plusieurs').click({ timeout: 20_000 });
    await p.locator('.msg-fenetre-fond').waitFor();
    await reculer(true);
    await expect.poll(() => p.locator('.msg-fenetre-fond').count()).toBe(0);
    expect(await p.evaluate(() => location.hash)).toMatch(/^#\/messages/);
    // Plus rien d'ouvert : la pression d'après revient à la page d'avant.
    await reculer(false);
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/dossiers');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('l\'ouverture compte ses comptes une fois, et ses lignes à côté ; une mission à venir ne se dit pas « en cours »', async () => {
    const c = await monter('ouverture');
    const d = await c.tenu('Garage Lotfi', '2027-01');
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2026, ouverture: [
      { compte: '532', libelle: 'Banque', debit: '1000.000', credit: '0' }, { compte: '411', libelle: 'Client A', debit: '100.000', credit: '0', tiers: 'Client A' },
      { compte: '411', libelle: 'Client B', debit: '200.000', credit: '0', tiers: 'Client B' }, { compte: '101', libelle: 'Capital', debit: '0', credit: '1300.000' }] });
    const { p, erreurs, aller } = await c.ouvrir(`#/dossier/${d}/comptabilite/balance/2026`, DECEMBRE);
    await expect.poll(() => lu(p, '#c-livres'), { timeout: 20_000 }).toContain('la balance d\'ouverture reprise (3 comptes, 4 lignes), pièce du journal AN');
    const vide = await c.tenu('Atelier Zitouna', '2027-01');
    await p.reload();
    await aller(`#/dossier/${vide}/classeur`);
    await expect.poll(() => lu(p, '.cl-arbre .cl-a-t.ouv'), { timeout: 20_000 }).toBe('Exercice 2026 la mission commence en janvier 2027');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('en janvier, sur l\'exercice qui finit, le loyer de janvier se dit dans son année, et aucun bouton ne le propose ici', async () => {
    const c = await monter('loyer');
    const d = await c.tenu('Garage du Port', '2026-12');
    await c.faire('POST', `/entreprises/${d}/compta/exercices`, { annee: 2026, ouverture: [] });
    await c.faire('PUT', `/cabinets/${c.cabinet}/reglages`, { contenu: { guides: [{ id: 'g1', nom: 'Loyer', journal: 'OD', lignes: [
      { compte: '6132', libelle: 'Loyer', sens: 'debit', montant: '', taux: '', base: true, solde: false }, { compte: '401', libelle: '', sens: 'credit', montant: '', taux: '', base: false, solde: true }] }] }, revision: null });
    const { p, erreurs, aller, photo } = await c.ouvrir(`#/dossier/${d}/comptabilite/saisie/2026`, JANVIER);
    const carte = async () => { await p.locator('#sx-abos').waitFor({ timeout: 20_000 }); if (await p.locator('#sx-abos[aria-expanded="false"]').count()) await p.locator('#sx-abos').click(); await p.locator('#ab-new').waitFor({ timeout: 15_000 }); };
    await carte();
    await p.locator('#ab-new').click();
    const fen = p.locator('#modal-root .modal').last();
    await fen.locator('#ab-nom').fill('Loyer du local');
    await fen.locator('#ab-depuis').fill('01122026');
    await fen.locator('#ab-montant').fill('850,500');
    await fen.locator('#ok').click();
    // Décembre est à générer ; janvier 2027 n'est pas de ce livre.
    const etat = () => lu(p, 'tr[data-ab] td:nth-child(6)');
    await carte();
    await expect.poll(etat, { timeout: 15_000 }).toBe('1 à générer 1 mois à générer dans le livre de 2027');
    await p.locator('#ab-gen').click();
    await expect.poll(() => lu(p, '#modal-root .modal'), { timeout: 20_000 }).toContain('1 écriture créée en brouillard.');
    await p.locator('#modal-root .modal').last().getByRole('button').last().click();
    await aller(`#/dossier/${d}/comptabilite/journal/2026`);
    await aller(`#/dossier/${d}/comptabilite/saisie/2026`);
    await carte();
    await expect.poll(etat, { timeout: 15_000 }).toBe('à jour 1 mois à générer dans le livre de 2027');
    expect(await p.locator('#ab-gen').count()).toBe(0);
    await photo('8-loyer');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('relancer un client dont rien n\'est arrivé ce mois-là : le message nomme le mois que la page réclame, jamais « Bonjour, » tout seul', async () => {
    const c = await monter('relance');
    const hedi = await a.personne('Hedi');
    // Ses livres commencent en décembre ; la mission, elle, en novembre : novembre n'a rien reçu. Il déclare sa TVA au trimestre : aucune
    // échéance du mois ne le compte, et c'est là que le message se réduisait à « Bonjour, ».
    const e = await a.entreprise(hedi.jeton, { objets: [['suppliers', { id: 's1', name: 'Bois du Nord' }],
      ['purchases', { id: 'a12', kind: 'facture', number: 'BN-1226', date: '2026-12-06', dueDate: '2026-12-28', supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecup: 100, payments: [], attachments: [], createdAt: 1,
        lines: [{ label: 'Panneaux', qty: 1, unitPrice: 640.15, vatRate: 19, destination: 'charge', deductible: true }] }]] });
    const mandat = String((await c.faire('POST', `/entreprises/${e.ent}/mandat`, { codeCabinet: c.code }, hedi.jeton)).mandat);
    await c.faire('POST', `/cabinets/${c.cabinet}/mandats/${mandat}/accepter`);
    await c.faire('PUT', `/cabinets/${c.cabinet}/fiches/${e.ent}`, { contenu: { from: '2026-11', tvaPeriod: 'trimestrielle' }, revision: null });
    const { p, erreurs, photo } = await c.ouvrir(`#/dossier/${e.ent}`, DECEMBRE);
    await expect.poll(() => lu(p, '.fd-afs'), { timeout: 20_000 }).toContain('Novembre · rien reçu');
    // Le nom de la personne qui a confié le dossier est là, sans rien ressaisir (constat 127) : le geste et le message le disent.
    await p.locator('.fd-afs').getByRole('button', { name: 'Relancer Hedi…' }).click();
    await p.locator('#ec-msg').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#ec-msg').inputValue())).toMatch(/^Bonjour Hedi, pour tenir votre comptabilité à jour, il me manque vos pièces de novembre\b/);
    expect(await lu(p, '#modal-root .modal h2')).toMatch(/^Relancer /);
    await photo('7-relance');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);
});
