// (1.390.397 ; docs/leger.md, « Une page d'avant, un écran d'après ») Une mise à jour ne recharge JAMAIS la page sur ce que la personne a
// compté, coché ou écrit : un inventaire et le comptage du tiroir ne vivent que dans la page, et se recomptaient à zéro, sans un mot.
// Elle le dit, avec le bouton, et le bouton demande. Le reste de la relecture : un seul rechargement même quand un autre écran,
// inchangé, se charge ; un geste qui tombe sur un chargement de fond a sa réponse ; une page qui se rouvre seule ne demande rien.
//
// « La page d'avant » : celle du serveur, où l'empreinte d'un écran est celle d'une autre version ; rechargée, c'est la neuve.
import path from 'node:path';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, PHOTOS, type Obj } from './atelier-ventes.ts';
import { intercepter } from './outils-interception.ts';

const FAUSSE = `${'A'.repeat(43)}=`;
const avant = (ecrans: string[], fois = 1) => async (p: Page) => {
  let reste = fois;
  await p.route((u) => u.pathname.startsWith('/v10/') && (u.searchParams.has('e') || u.searchParams.has('c')), async (r) => {
    if (r.request().resourceType() !== 'document' || reste-- <= 0) return r.fallback();
    const lue = await r.fetch();
    let page = await lue.text();
    for (const e of ecrans) { expect(page, e).toContain(`/${e}:`); page = page.replace(new RegExp(`(/${e.replace('.', '\\.')}:)[A-Za-z0-9+/]+=*`), `$1${FAUSSE}`); }
    return r.fulfill({ response: lue, body: page });
  });
  await p.addInitScript(() => { try { if (window.top === window) sessionStorage.setItem('essai.chargements', String(Number(sessionStorage.getItem('essai.chargements') ?? -1) + 1)); } catch { /* about:blank */ } });
};
// Combien de fois la page s'est rechargée depuis son ouverture.
const rechargee = (p: Page) => p.evaluate(() => Number(sessionStorage.getItem('essai.chargements') ?? 0));
const message = (p: Page) => p.locator('#maj-ecran > span').innerText().then(net).catch(() => '');
const SANS_SW = { serviceWorkers: 'block' as const };

describe('une mise à jour, et ce qui ne vit que dans la page', () => {
  const a = atelier('version-saisies');
  const jour = jourDe(0);
  const facture = (id: string, number: string): Obj => ({ id, type: 'facture', status: 'brouillon', number, date: jour, dueDate: jour, clientId: 'c1', subject: 'Pain', currency: 'DT', applyStamp: true, withholdingRate: 0, discountRate: 0, regimeTva: 'reel', calcul: 2,
    lines: [{ label: 'Pain de mie', description: '', qty: 1, unit: '', unitPrice: 10, vatRate: 7 }] });
  const epicerie = async (plus: [string, Obj][] = []) => {
    const nadia = await a.personne('nadia');
    const e = await a.entreprise(nadia.jeton, { regles: { 'timbre.facture': '1000' }, societe: { name: 'Épicerie Ben Youssef' }, objets: [
      ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: true, statementBalance: '', notes: '' }],
      ['catalog', { id: 'far', label: 'Farine', unit: 'sac', unitPrice: 50, vatRate: 7, tracked: true, initialQty: 22, initialCost: 42, initialDate: '2026-01-02' }],
      ['clients', { id: 'c1', name: 'Café El Walima' }], ['documents', facture('f1', '')], ...plus] });
    return { jeton: nadia.jeton, ...e };
  };
  // Le « i » d'un titre, qui demande le texte de l'aide : la page d'avant ne peut pas l'ouvrir.
  const aide = async (p: Page, cle: string) => {
    await p.locator(`[data-info="${cle}"]`).first().click();
    await expect.poll(() => message(p), { timeout: 20_000 }).toBe('SkanFact a été mis à jour : recharge pour lire l\'aide.');
  };
  // « Recharger » demande, nomme ce qui se perdrait, et « Rester ici » garde tout.
  const demande = async (p: Page, perdu: string) => {
    await p.locator('#maj-ecran [data-recharger]').click();
    const q = p.locator('#modal-root .modal').filter({ hasText: 'Recharger maintenant ?' });
    await q.waitFor({ timeout: 10_000 });
    expect(net(await q.locator('p').innerText())).toBe(`Recharger maintenant efface ${perdu}. Enregistre ou termine d'abord, puis recharge.`);
    return q;
  };
  const rester = async (p: Page) => { await p.locator('#modal-root .modal [data-close]').click(); await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0); await p.locator('#maj-ecran [data-plus-tard]').click(); };

  it('l\'inventaire qu\'on compte, le tiroir, les factures cochées, une case écrite : la page ne se recharge pas dessus, et le bouton demande', async () => {
    const { jeton, ent, emettre } = await epicerie();
    await emettre('f1', '11.700');
    const { p, erreurs, aller, photo } = await a.ouvrir(jeton, ent, '#/caisse', { ...SANS_SW, avant: avant(['guide-textes.js']) });
    // Le fond, écrit dans la page et pas enregistré.
    await p.locator('#cs-fond').fill('50', { timeout: 20_000 });
    await aide(p, 'cs.session');
    await demande(p, 'ce que tu viens d\'écrire dans cette page');
    await rester(p);
    expect(await p.locator('#cs-fond').inputValue()).toBe('50');
    expect((await a.api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50' })).statut).toBe(200);

    // L'inventaire : compté, il attend dans la page, même quand on en change.
    const inventaire = async () => { await aller('#/stock'); await p.locator('#st-tabs button[data-tab="inventaire"]').click({ timeout: 15_000 }); await p.locator('.inv-in[data-iid="far"]').waitFor({ timeout: 15_000 }); };
    await inventaire();
    await p.locator('.inv-in[data-iid="far"]').fill('15');
    await aide(p, 'stk.inventory');
    expect(await rechargee(p)).toBe(0);
    await photo('1-inventaire');
    const q = await demande(p, 'les quantités que tu as comptées à l\'inventaire');
    await photo('2-question');
    expect(await q.locator('[data-close]').innerText()).toBe('Rester ici');
    await rester(p);
    await aller('#/clients');
    await inventaire();
    expect(await p.locator('.inv-in[data-iid="far"]').inputValue()).toBe('15');
    // La barre (« Mise à jour prête ») recharge par la même porte : la même question.
    await p.evaluate(() => document.getElementById('b-maj')?.click());
    await p.locator('#modal-root .modal').filter({ hasText: 'les quantités que tu as comptées à l\'inventaire' }).waitFor({ timeout: 10_000 });
    await p.locator('#modal-root .modal [data-close]').click();
    await p.locator('#inv-clear').click();

    // Le tiroir, compté le soir.
    await aller('#/caisse');
    await p.locator('#cs-menu-bouton').click({ timeout: 20_000 });
    await p.locator('#cs-fermer').click();
    await p.locator('[data-coupure="0"]').click({ timeout: 10_000 });
    await p.keyboard.press('1');
    await expect.poll(() => p.locator('[data-nombre="0"]').innerText()).toBe('1');
    await aide(p, 'cs.comptage');
    await demande(p, 'le comptage de ton tiroir');
    await rester(p);
    expect(await p.locator('[data-nombre="0"]').innerText()).toBe('1');
    await p.locator('[data-coupure="0"]').click();
    await p.keyboard.press('0');
    await expect.poll(() => p.locator('[data-nombre="0"]').innerText()).toBe('0');

    // Des factures cochées, pour un geste sur toutes.
    await aller('#/factures');
    await p.locator('input[data-x="f1"]').check({ timeout: 15_000 });
    await inventaire();
    await aide(p, 'stk.inventory');
    const r = await demande(p, 'les pièces que tu as cochées');
    expect(await rechargee(p)).toBe(0);
    await r.locator('#ok').click();
    await expect.poll(() => rechargee(p).catch(() => 0), { timeout: 20_000 }).toBe(1);
    // Rien à perdre : la page neuve n'a plus de question à poser, et l'aide s'ouvre.
    await p.locator('[data-info]').first().waitFor({ timeout: 20_000 });
    await expect.poll(() => p.locator('#maj-ecran').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 240_000);

  it('les corrections des factures lues en série attendent aussi', async () => {
    const { jeton, ent } = await epicerie([['suppliers', { id: 'dro', name: 'Droguerie du Port' }], ['aVerifier', { id: 'lue1', nom: 'IMG_1.JPG', statut: 'lue', creeLe: `${jour}T08:00:00.000Z`,
      lecture: { moteur: 'ia', supplier: 'Droguerie du Port', number: 'D-118', date: jour, fees: null, totalHT: '100.000', totalTVA: '19.000', totalTTC: '119.000', lines: [{ label: 'Robinet', qty: '1', unitPrice: '100.000', vatRate: '19' }], doutes: [] } }]]);
    const { p, erreurs, aller, photo } = await a.ouvrir(jeton, ent, '#/achats/verifier', { ...SANS_SW, avant: avant(['guide-textes.js']) });
    const num = p.locator('#vs-num');
    await num.fill('D-181', { timeout: 20_000 });
    await num.press('Tab');
    await aller('#/stock');
    await p.locator('#st-tabs button[data-tab="inventaire"]').click({ timeout: 15_000 });
    await aide(p, 'stk.inventory');
    await demande(p, 'tes corrections des factures lues');
    await rester(p);
    await aller('#/achats/verifier');
    await expect.poll(() => num.inputValue().catch(() => ''), { timeout: 15_000 }).toBe('D-181');
    await photo('3-serie');
    // Retirée de la pile, il n'y a plus rien à corriger ; mais le geste ne part pas (un serveur qui ne répond plus) : le bouton le
    // dit et laisse choisir, au lieu de renvoyer à « dans un instant ».
    await p.route('**/dossier-v10', (r) => (r.request().method() === 'POST' ? undefined : r.fallback()));
    await p.locator('#vs-retirer').click();
    await aller('#/stock');
    await p.locator('#st-tabs button[data-tab="inventaire"]').click({ timeout: 15_000 });
    await p.locator('[data-info="stk.inventory"]').click();
    await expect.poll(() => message(p), { timeout: 30_000 }).toBe('SkanFact a été mis à jour : recharge pour lire l\'aide.');
    await p.locator('#maj-ecran [data-recharger]').click();
    const q = p.locator('#modal-root .modal').filter({ hasText: 'Recharger maintenant ?' });
    await q.waitFor({ timeout: 15_000 });
    expect(net(await q.locator('p').innerText())).toBe('Ce que tu viens de faire n\'est pas encore parti au serveur : recharger maintenant peut le perdre.');
    expect([await rechargee(p), erreurs]).toEqual([0, []]);
  }, 180_000);

  it('un seul rechargement, même quand un autre écran, inchangé, se charge avec celui qui est refusé', async () => {
    const { jeton, ent } = await epicerie();
    // Un intermédiaire rend toujours la page d'avant : la lecture est refusée, son calcul (inchangé) se charge, et après elle.
    const { p, erreurs, aller } = await a.ouvrir(jeton, ent, '#/clients', { ...SANS_SW, avant: async (q) => {
      await avant(['lecture.js'], 99)(q);
      await q.route('**/v10/lecture-piece.js', async (r) => { await new Promise((ok) => { setTimeout(ok, 1_500); }); return r.continue().catch(() => undefined); });
    } });
    for (let i = 0; i < 3; i++) {
      await aller('#/achats/verifier');
      await expect.poll(() => message(p), { timeout: 20_000 }).toBe('SkanFact a été mis à jour : recharge pour lire la pièce.');
      await expect.poll(() => p.locator('[data-attente-page]').innerText().then(net), { timeout: 10_000 }).toBe('SkanFact a été mis à jour : recharge la page, puis réessaie.');
      await p.locator('#maj-ecran [data-plus-tard]').click();
      await aller('#/clients');
      await expect.poll(() => p.locator('#view').innerText(), { timeout: 15_000 }).toContain('Café El Walima');
    }
    expect([await rechargee(p), erreurs]).toEqual([1, []]);
  }, 180_000);

  it('un geste fait pendant un chargement de fond refusé a sa réponse', async () => {
    const { jeton, ent } = await epicerie();
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/stock', { ...SANS_SW, avant: avant(['guide-textes.js']) });
    await p.locator('#st-tabs button[data-tab="inventaire"]').click({ timeout: 15_000 });
    // Une connexion lente : la recherche a demandé l'aide d'avance, et la réponse se fait attendre quand on touche le « i ».
    let demandes = 0, partir = () => { /* rien n'attend encore */ };
    const route = new Promise<void>((ok) => { partir = ok; });
    await intercepter(p, '**/v10/guide-textes.js', async (r) => { demandes += 1; await route; return r.continue().catch(() => undefined); });
    await p.keyboard.press('Control+k');
    await expect.poll(() => demandes, { timeout: 15_000 }).toBe(1);
    await p.keyboard.press('Escape');
    await p.locator('[data-info="stk.inventory"]').click();
    expect(await rechargee(p)).toBe(0);
    partir();
    await expect.poll(() => message(p), { timeout: 20_000 }).toBe('SkanFact vient d\'être mis à jour. Refais ton geste pour lire l\'aide.');
    expect([await rechargee(p), erreurs]).toEqual([1, []]);
  }, 180_000);

  it('un geste fait pendant un chargement de fond que le réseau ne donne pas a sa réponse aussi', async () => {
    const { jeton, ent } = await epicerie();
    const { p, erreurs } = await a.ouvrir(jeton, ent, '#/stock', SANS_SW);
    await p.locator('#st-tabs button[data-tab="inventaire"]').click({ timeout: 15_000 });
    // (01/01/2027, docs/hors-ligne.md H20) La recherche a demandé l'aide d'avance, et plus rien ne passe : ni l'aide, ni le serveur à qui la page demande s'il répond.
    let demandes = 0;
    await intercepter(p, /\/v10\/guide-textes\.js/, () => { demandes += 1; });
    await p.route('**/v1/**', (r) => r.abort());
    await p.keyboard.press('Control+k');
    await expect.poll(() => demandes, { timeout: 15_000 }).toBe(1);
    await p.keyboard.press('Escape');
    await p.locator('[data-info="stk.inventory"]').click();
    await expect.poll(async () => net(await p.locator('#info-pop [data-ip-attente]').innerText()), { timeout: 15_000 }).toBe('L\'aide n\'est pas encore sur ce poste, et le réseau manque : elle se charge dès qu\'il revient.');
    expect(erreurs).toEqual([]);
    await p.unrouteAll({ behavior: 'ignoreErrors' });
  }, 90_000);

  it('une page qui se rouvre seule après le rechargement ne demande pas de refaire un geste', async () => {
    const { jeton, ent } = await epicerie();
    // Le modèle de facture : toutes les sections des Réglages se dessinent d'un coup, et chargent leurs panneaux (l'équipe, cachée ici).
    for (const [hash, ecran, ou, attendu] of [['#/support', 'support-page.js', '#view', /Aucune demande pour l'instant/], ['#/parametres/abonnement', 'abonnement-page.js', '#abonnement-panel', /rien n'y est facturé/],
      ['#/parametres/modele', 'equipe.js', '#equipe-panel', /nadia/i], ['#/comptable', 'messagerie.js', '#view', /Mon comptable/]] as const) {
      const { p, cx, erreurs } = await a.ouvrir(jeton, ent, hash, { ...SANS_SW, avant: async (q) => {
        await avant([ecran])(q);
        // L'abonnement et l'équipe arrivent après les autres panneaux des Réglages : l'attente qu'on lit est la leur, pas celle d'un voisin encore en route.
        if (ou.endsWith('-panel')) await q.route(`**/plateforme/${ecran}`, async (r) => { await new Promise((ok) => { setTimeout(ok, 5_000); }); return r.continue().catch(() => undefined); });
      } });
      await expect.poll(() => rechargee(p).catch(() => 0), { timeout: 20_000, message: hash }).toBe(1);
      await expect.poll(() => p.locator(ou).textContent().catch(() => ''), { timeout: 20_000, message: hash }).toMatch(attendu);
      await p.waitForTimeout(800);
      expect([hash, await message(p), await rechargee(p), await p.evaluate(() => location.hash), erreurs]).toEqual([hash, '', 1, hash, []]);
      await cx.close();
    }
  }, 240_000);

  it('au Cabinet : les clients cochés pour la relance et les dossiers cochés ne se perdent pas, et le bouton demande', async () => {
    const leila = await a.personne('leila');
    const cab = (await a.api('POST', '/cabinets', leila.jeton, { nom: 'Jlassi Conseil' })).corps;
    const { jeton, ent } = await epicerie();
    const mandat = String((await a.api('POST', `/entreprises/${ent}/mandat`, jeton, { codeCabinet: cab.code })).corps.mandat);
    expect((await a.api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, leila.jeton)).statut).toBe(200);
    // Tenue jusqu'en août : les mois suivants manquent, elle est à relancer.
    const r = await a.api('POST', `/entreprises/${ent}/compta/ecritures`, leila.jeton, { date: '2026-08-14', journal: 'OD', piece: 'OD-1', libelle: 'Honoraires', lignes: [{ compte: '6226', debit: '100,000' }, { compte: '401', credit: '100,000' }] });
    expect((await a.api('POST', `/entreprises/${ent}/compta/ecritures/valider`, leila.jeton, { ids: [String(r.corps.id)] })).statut).toBe(200);
    const p = await a.visiteur(SANS_SW);
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, leila.jeton);
    await avant(['support-page.js'])(p);
    await p.goto(`${a.adresse()}/v10/cabinet/?c=${cab.id}#/relances`);
    const coche = p.locator(`#view [data-sel="${ent}"]`);
    await coche.waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
    await coche.check();
    const q = p.locator('#modal-root .modal').filter({ hasText: 'Recharger maintenant ?' });
    const dit = async (perdu: string) => { await q.waitFor({ timeout: 10_000 }); expect(net(await q.locator('p').innerText())).toBe(`Recharger maintenant efface ${perdu}. Enregistre ou termine d'abord, puis recharge.`); };
    // « Mise à jour prête », dans la barre.
    await p.evaluate(() => document.getElementById('b-maj')?.click());
    await dit('les clients que tu as cochés pour la relance');
    await p.screenshot({ path: path.join(PHOTOS, 'version-saisies-4-cabinet.png') });
    await q.locator('#no').click();
    expect(await coche.isChecked()).toBe(true);
    // Des dossiers cochés le restent d'une page à l'autre : ouvrir le support ne recharge pas dessus.
    const dossier = p.locator(`#view [data-cd-choix="${ent}"]`);
    await p.evaluate(() => { location.hash = '#/dossiers'; });
    await dossier.check({ timeout: 15_000 });
    await p.evaluate(() => { location.hash = '#/support'; });
    await expect.poll(() => message(p), { timeout: 20_000 }).toBe('SkanFact a été mis à jour : recharge pour ouvrir tes demandes.');
    await p.locator('#maj-ecran [data-recharger]').click();
    await dit('les dossiers que tu as cochés');
    await q.locator('#no').click();
    await p.evaluate(() => { location.hash = '#/dossiers'; });
    await expect.poll(() => dossier.isChecked().catch(() => false), { timeout: 15_000 }).toBe(true);
    expect([await rechargee(p), erreurs]).toEqual([0, []]);
    // Décochés : plus rien à perdre, la page se recharge d'elle-même et ouvre la page, sans rien demander de refaire.
    await dossier.uncheck();
    await p.evaluate(() => { location.hash = '#/support'; });
    await expect.poll(() => p.locator('#view').innerText().then(net).catch(() => ''), { timeout: 30_000 }).toContain('Aucune demande pour l\'instant.');
    expect([await rechargee(p), await message(p), erreurs]).toEqual([1, '', []]);
    await p.context().close();
  }, 180_000);
});
