// « Demandes d'accord » (1.390.466 ; docs/accords.md) : un tableau de huit colonnes dont les titres changeaient de sens d'une ligne à l'autre, où
// l'on accordait sans rien savoir. Ce que la page tient désormais :
//   - une demande est une phrase, et dessous ce qui fait décider : ce que la remise laisse, ce que le client doit déjà, ce qu'on doit au fournisseur ;
//   - une facture qui a changé depuis ne s'accorde pas d'ici non plus, comme depuis l'accueil ;
//   - qui a demandé y lit sa réponse ; ce qui est décidé se cherche ;
//   - ce qui demande un accord se règle sur place ;
//   - la fenêtre de l'accueil dit la même chose que la page.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, enc, jourDe, net, type Obj } from './atelier-ventes.ts';
import { monterComptoir } from './atelier-accords.ts';

const a = atelier('accords-466');
const TEL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const verts = async (p: Page) => (await p.locator('#dac .btn-primary').allInnerTexts()).map(net);

describe('« Demandes d\'accord » (1.390.466)', () => {
  it('chaque demande dit de quoi décider, la plus ancienne d\'abord, avec un seul bouton vert ; décidée, elle change de place', async () => {
    const e = await monterComptoir(a), v = await e.ouvrir(), { p } = v;
    await v.carte('remise').waitFor({ timeout: 20_000 });
    expect(await p.locator('#dac-attend [data-accord]').evaluateAll((L) => L.map((x) => (x as HTMLElement).dataset.accord))).toEqual([e.demandes.remise, e.demandes.encours, e.demandes.commande]);
    // La remise : 1 474,650 au catalogue, 1 150,227 facturés, 975,300 de coût.
    expect(net(await v.carte('remise').innerText())).toMatch(/^K Karim voudrait faire 22 % de remise à Café El Walima Facture en brouillon de 1 369,770 DT · demandé il y a \d+ min Permis sans accord 10 % Ce qu'elle retire 324,423 DT hors taxes Tu gagnes encore 174,927 DT 15,2 % du prix Voir la facture Refuser… Accorder 22 %$/);
    // Le crédit : ce que le client doit déjà, dont la facture échue depuis quarante jours.
    expect(net(await v.carte('encours').innerText())).toMatch(/^K Karim voudrait émettre une facture de 2 302,460 DT pour Chantier Ennasr Facture en brouillon · demandé il y a \d+ min Autorisé pour ce client 5 000,000 DT Déjà en cours 4 437,725 DT dont 3 549,580 DT en retard, jusqu'à 40 jours Avec cette facture 6 740,185 DT 1 740,185 DT de trop Voir la facture Refuser… Accorder$/);
    expect(net(await v.carte('commande').innerText())).toMatch(/^I Ines voudrait envoyer une commande de 1 639,200 DT hors taxes à Béton du Nord BCF-2026-014 · demandé il y a \d+ min Permis sans accord 1 000,000 DT hors taxes Au-delà 639,200 DT hors taxes Tu lui dois déjà 1 205,875 DT tout est en retard Voir la commande Refuser… Accorder$/);
    expect(await verts(p)).toEqual(['Accorder 22 %']);
    await v.carte('remise').locator('[data-accord-accorder]').click();
    await expect.poll(v.toast, { timeout: 15_000 }).toBe('Accordé : la facture peut maintenant être émise.');
    await expect.poll(async () => net(await p.locator('#dac-faites [data-accord]').first().innerText()), { timeout: 15_000 }).toMatch(/^Accordée 22 % de remise à Café El Walima Demandé par Karim · Nadia a accordé (à l'instant|il y a \d+ min) Brouillon$/);
    expect([await v.lu('#dac-attend h2'), await v.lu('#dac-faites h2'), await verts(p)]).toEqual(['À décider 2', 'Déjà décidées 3', ['Accorder']]);
    // Refuser dit pourquoi, et la raison reste avec la demande.
    await v.carte('commande').locator('[data-accord-refuser]').click();
    await p.locator('#ac-motif').fill('Attends la fin du mois.'); await p.locator('#ac-ok').click();
    await expect.poll(async () => net(await p.locator('#dac-faites [data-accord]').first().innerText()), { timeout: 15_000 }).toMatch(/^Refusée Commande de 1 639,200 DT hors taxes chez Béton du Nord Demandé par Ines · Nadia a refusé .* Attends la fin du mois\. BCF-2026-014$/);
    // L'accueil annonce la même liste ; la recherche mène à la page.
    await v.aller('#/dashboard');
    await expect.poll(() => v.lu('#accords-attente'), { timeout: 15_000 }).toMatch(/^Une demande d'accord attend ta décision Karim voudrait émettre une facture de 2 302,460 DT/);
    await p.keyboard.press('Control+k'); await p.locator('#pal-q').fill('demandes accord');
    await expect.poll(() => v.lu('#pal-res'), { timeout: 10_000 }).toContain('Demandes d\'accord : remises, encours, commandes');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toBe('#/accords');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('une facture ou une commande qui a changé depuis ne s\'accorde pas : la page dit ce qu\'elle porte aujourd\'hui ; sans un coût, la marge se tait', async () => {
    const e = await monterComptoir(a, { objets: [['catalog', { id: 'i4', label: 'Colle à carrelage', unitPrice: 22.4, unitCost: 0, vatRate: 19, unit: '' }]] });
    // Karim passe à 28 %, baisse le prix de la peinture (104,750 au catalogue) et ajoute un article dont on ne connaît pas le coût ; il ramène
    // l'autre facture à deux mètres carrés, sous l'encours permis. Ines ajoute dix sacs.
    await e.changer('documents', 'b1', { discountRate: 28, lines: [...e.pieces.b1.lines.map((l: Obj) => (l.itemId === 'i3' ? { ...l, unitPrice: 90 } : l)), { itemId: 'i4', label: 'Colle à carrelage', description: '', qty: 5, unit: '', unitPrice: 22.4, vatRate: 19 }] });
    await e.changer('documents', 'b2', { lines: e.pieces.b2.lines.map((l: Obj) => ({ ...l, qty: 2 })) });
    await e.changer('supplierOrders', 'o1', { lines: e.pieces.commande.lines.map((l: Obj, i: number) => (i ? l : { ...l, qty: 100 })) });
    const v = await e.ouvrir(), { p } = v;
    await v.carte('remise').waitFor({ timeout: 20_000 });
    const remise = net(await v.carte('remise').innerText());
    expect(remise).toContain('Elle a changé depuis la demande : 38,14 % de remise aujourd\'hui, 22 % demandés. Ton accord ne la couvrirait plus : ouvre-la pour l\'émettre toi-même si elle te va, ou refuse pour qu\'on te redemande. Refuser… Voir la facture');
    expect(remise).toContain('Karim voudrait faire 22 % de remise à Café El Walima'); expect(remise).not.toMatch(/Tu gagnes|Tu y perds/);
    expect(net(await v.carte('commande').innerText())).toContain('Elle a changé depuis la demande : 1 807,950 DT hors taxes aujourd\'hui, 1 639,200 DT hors taxes à la demande. Ton accord ne la couvrirait plus. Refuser… Voir la commande');
    expect([await p.locator('#dac [data-accord-accorder]').count(), await verts(p), await v.lu('#dac-attend h2')]).toEqual([0, ['Voir la facture'], 'À décider 2']);
    expect(net(await v.carte('encours').innerText())).toMatch(/^Sans objet Facture de 2 302,460 DT pour Chantier Ennasr Demandé par Karim · revenue dans ce qui est permis, elle n'attend plus de réponse Brouillon$/);
    // Depuis l'accueil, la même demande dans une fenêtre : les mêmes chiffres, le même refus d'accorder l'ancien montant.
    await a.api('POST', `/entreprises/${e.ent}/accords/${e.demandes.commande}/decider`, e.nadia.jeton, { decision: 'refuser' });
    await v.aller('#/dashboard');
    await p.locator('#accords-decider').click({ timeout: 15_000 });
    await p.locator('.modal .dac-w').waitFor({ timeout: 15_000 });
    const tuiles = async (s: string) => (await p.locator(`${s} .dac-f > div`).allInnerTexts()).map(net);
    expect(await tuiles('.modal')).toEqual(['Permis sans accord 10 %', 'Ce qu\'elle retire 476,122 DT hors taxes']);
    expect((await p.locator('.modal .modal-actions .btn').allInnerTexts()).map(net)).toEqual(['Plus tard', 'Refuser…', 'Voir la facture']);
    await p.locator('.modal [data-dac-ouvrir]').click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toBe('#/doc/b1');
    expect(await p.locator('.modal').count()).toBe(0);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('qui a demandé y lit sa réponse, avec le geste qui suit ; il ne voit ni les chiffres du responsable, ni les commandes', async () => {
    const e = await monterComptoir(a), v = await e.ouvrir(e.karim), { p } = v;
    await v.carte('remise').waitFor({ timeout: 20_000 });
    expect(net(await v.carte('remise').innerText())).toMatch(/^En attente Tu voudrais faire 22 % de remise à Café El Walima Facture en brouillon de 1 369,770 DT · demandé il y a \d+ min Voir la facture$/);
    expect(await v.lu('#dac-miennes .dac-t')).toBe('Tes demandes 2 Le propriétaire ou un administrateur décide. Tu verras sa réponse ici et sur ton accueil.');
    expect([await p.locator('#dac .dac-f, #dac [data-accord-accorder], #dac [data-accord-refuser], #dac-regler, #dac-attend').count(), await verts(p), await v.carte('commande').count()]).toEqual([0, [], 0]);
    // Son numéro est le suivant de SON année : des trois factures émises (il y a 70, 12 et 6 jours), celles de la même année que la sienne.
    const an = (n: number) => jourDe(n).slice(0, 4), rang = [-70, -12, -6].filter((n) => an(n) === an(-6)).length;
    expect(await p.locator('#dac-faites [data-accord]').allInnerTexts().then((L) => L.map(net))).toEqual([
      expect.stringMatching(new RegExp(`^Accordée 15 % de remise à Hôtel Les Palmiers Demandé par toi · Nadia a accordé le \\d\\d/\\d\\d/\\d{4} à \\d\\d:\\d\\d FAC-${an(-6)}-00${rang}$`)) as string,
      expect.stringMatching(/^Refusée Facture de 3 453,190 DT pour Chantier Ennasr Demandé par toi · Nadia a refusé le .* Qu'il règle d'abord sa facture de l'autre mois\. Brouillon$/) as string]);
    // Nadia accorde les deux ; Karim a grossi la seconde entre-temps.
    for (const k of ['remise', 'encours'] as const) await a.api('POST', `/entreprises/${e.ent}/accords/${e.demandes[k]}/decider`, e.nadia.jeton, { decision: 'accorder' });
    await e.changer('documents', 'b2', { lines: e.pieces.b2.lines.map((l: Obj) => ({ ...l, qty: 55 })) });
    await p.reload();
    await expect.poll(async () => net(await v.carte('remise').innerText()), { timeout: 20_000 }).toMatch(/^Accordée Tu voudrais faire 22 % de remise .* Nadia a accordé (à l'instant|il y a \d+ min) : tu peux l'émettre\. Voir la facture$/);
    expect(net(await v.carte('encours').innerText())).toMatch(/^À redemander .* Elle a changé depuis : 3 165,508 DT aujourd'hui, 2 302,460 DT accordés\. Redemande l'accord depuis la facture\. Voir la facture$/);
    expect(await verts(p)).toEqual(['Voir la facture']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('ce qui demande un accord se règle sur place, et s\'annule ; sans réglage, la page le propose', async () => {
    const e = await monterComptoir(a, { sans: 'regles' }), v = await e.ouvrir(), { p } = v;
    const seuils = async () => { const c = (await e.objet('_racine', 'company') as Obj).contenu as Obj; const nb = (x: unknown) => Number((x as Obj | null)?.['~n'] ?? x) || 0; return [nb(c.remiseAccordAuDela), c.encoursAccord === true, nb(c.commandeAccordAuDela)]; };
    await expect.poll(() => v.lu('#dac .premiere h2'), { timeout: 20_000 }).toBe('Aucune demande d\'accord');
    await p.locator('#dac-regler').click();
    const n = (k: string) => p.locator(`#dac-form [name="${k}"]`);
    // Coché sans dire à partir de combien : la fenêtre montre la case.
    await n('remise').check(); await p.locator('.modal #ok').click();
    expect([await p.locator('.modal').count(), await p.evaluate(() => (document.activeElement as HTMLInputElement).name)]).toEqual([1, 'remise-n']);
    await n('remise-n').fill('12.5'); await n('commande-n').fill('2500');
    expect(await n('commande').isChecked()).toBe(true);
    await p.locator('.modal #ok').click();
    await expect.poll(seuils, { timeout: 15_000 }).toEqual([12.5, false, 2500]);
    expect([await v.lu('#dac-attend'), await v.lu('#dac-regles .dac-r')]).toEqual(['À décider Rien n\'attend ta décision.', 'Une remise au-delà de 12,5 % Une facture jamais Une commande fournisseur au-delà de 2 500,000 DT hors taxes']);
    await p.locator('#toast .toast-undo, #toast button').first().click();
    await expect.poll(seuils, { timeout: 15_000 }).toEqual([0, false, 0]);
    await expect.poll(() => v.lu('#dac .premiere h2')).toBe('Aucune demande d\'accord');
    // Karim n'y règle rien.
    const k = await e.ouvrir(e.karim);
    await expect.poll(() => k.lu('#dac'), { timeout: 20_000 }).toMatch(/^Aucune demande d'accord .* Pour l'instant, rien n'en demande\.$/);
    expect(await k.p.locator('#dac button').count()).toBe(0);
    expect([...v.erreurs, ...k.erreurs]).toEqual([]);
    await v.cx.close(); await k.cx.close();
  }, 150_000);

  it('ce qui est décidé se cherche et se feuillette ; au téléphone, un chiffre par ligne et des boutons au pouce', async () => {
    const e = await monterComptoir(a);
    // Trente demandes d'avant, décidées.
    await e.sansRegles(`insert into ventes.accord (entreprise, geste, piece_v10, client_v10, montant, encours, taux, seuil, demande_par, statut, demande_le, decide_par, decide_le, motif)
      select $1, 'remise', 'vieille-' || i, case when i % 6 = 0 then 'c3' else 'c2' end, 1000, 0, 1100 + i, 1000, k.id, 'accorde', now() - (20 + i) * interval '1 day', n.id, now() - (19 + i) * interval '1 day', null
        from generate_series(1, 30) i, (select id from socle.utilisateur where email = lower($2)) k, (select id from socle.utilisateur where email = lower($3)) n`, [e.ent, e.karim.email, e.nadia.email]);
    const v = await e.ouvrir(e.nadia, '#/accords', TEL), { p } = v;
    await v.carte('remise').waitFor({ timeout: 20_000 });
    const lignes = p.locator('#dac-faites [data-accord]');
    expect([await v.lu('#dac-faites h2'), await lignes.count()]).toEqual(['Déjà décidées 32', 25]);
    await p.locator('#dac-faites [data-pg="next"]').click();
    await expect.poll(() => lignes.count()).toBe(7);
    // La recherche repart de la première page, et garde le curseur.
    await p.locator('#dac-q').tap(); await p.keyboard.type('palm', { delay: 30 });
    await expect.poll(() => lignes.count()).toBe(6);
    expect([await p.locator('#dac-q').inputValue(), await p.evaluate(() => document.activeElement?.id)]).toEqual(['palm', 'dac-q']);
    // Une demande : ses chiffres en lignes, ses deux réponses côte à côte, assez hautes pour le doigt ; rien ne dépasse.
    const boite = async (s: string) => (await v.carte('encours').locator(s).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    const [t1, t2] = [await boite('.dac-f > div >> nth=0'), await boite('.dac-f > div >> nth=1')];
    expect(t2.y).toBeGreaterThanOrEqual(t1.y + t1.height - 1); expect(t1.width).toBeGreaterThan(280);
    const non = await boite('[data-accord-refuser]'), oui = await boite('[data-accord-accorder]');
    expect([Math.round(non.y), Math.min(non.height, oui.height) >= 44, oui.x > non.x + non.width]).toEqual([Math.round(oui.y), true, true]);
    expect(await p.evaluate(() => [document.documentElement.scrollWidth, ...[...document.querySelectorAll('#dac *')].filter((x) => x.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((x) => x.className)])).toEqual([390]);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('une facture faite sur un autre poste se relit avant de décider', async () => {
    const e = await monterComptoir(a, { sans: 'demandes' }), v = await e.ouvrir(), { p } = v;
    await expect.poll(() => v.lu('#dac-attend'), { timeout: 20_000 }).toBe('À décider Rien n\'attend ta décision.');
    await v.aller('#/aide');
    const neuve = { ...e.pieces.b1, id: 'b9', discountRate: 0, lines: e.pieces.b1.lines.map((l: Obj, i: number) => (i ? l : { ...l, discount: 18 })) };
    expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, e.karim.jeton, { changements: [{ collection: 'documents', cle: 'b9', rang: 99, revision: null, contenu: enc(neuve) }] })).statut).toBe(200);
    const id = await e.demander(neuve);
    // La pièce ne peut pas venir (le réseau a coupé entre les deux lectures) : la page le dit.
    await p.route(/\/dossier-v10\?depuis=/, (r) => r.abort());
    await v.aller('#/accords');
    await expect.poll(async () => net(await v.carte(id).innerText().catch(() => '')), { timeout: 15_000 }).toMatch(
      /^K Karim voudrait faire 18 % de remise à Café El Walima Facture faite sur un autre poste · demandé .* Permis sans accord 10 % Cette facture a été faite après l'ouverture de SkanFact sur ce poste : recharge pour la lire avant de décider\. Recharger pour la lire Refuser… Accorder 18 %$/);
    await p.unroute(/\/dossier-v10\?depuis=/);
    // (01/01/2027) D'ordinaire elle entre avec sa demande, sans rien recharger : elle dit quelle ligne est remisée, et s'ouvre.
    await p.evaluate(() => { (window as unknown as { temoin?: string }).temoin = 'même page'; });
    await v.aller('#/aide');
    await v.aller('#/accords');
    await expect.poll(async () => net(await v.carte(id).innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^K Karim voudrait faire 18 % de remise sur Carrelage 60 × 60, le m² à Café El Walima Facture en brouillon de /);
    await v.carte(id).locator('[data-dac-ouvrir]').click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 20_000 }).toBe('#/doc/b9');
    await expect.poll(() => v.lu('#accord-banner'), { timeout: 20_000 }).toContain('Karim demande ton accord');
    expect(await p.evaluate(() => (window as unknown as { temoin?: string }).temoin)).toBe('même page');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('sans réseau, la page le dit et se réessaie, sans rester blanche', async () => {
    const e = await monterComptoir(a), v = await e.ouvrir(e.nadia, '#/aide', { serviceWorkers: 'block' }), { p } = v;
    await p.route(/\/v10\/accords\.js/, (r) => r.abort());
    await v.aller('#/accords');
    await expect.poll(() => v.lu('#dac'), { timeout: 20_000 }).toBe('« Demandes d\'accord » n\'est pas encore sur ce poste, et le réseau manque. Réessayer');
    await p.unroute(/\/v10\/accords\.js/);
    await p.locator('#dac-reessayer').click();
    await v.carte('remise').waitFor({ timeout: 20_000 });
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);
});
