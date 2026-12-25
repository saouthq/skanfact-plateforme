// (1.390.425, constats 149 et 151 de Skander, 25/12/2026) Le cabinet demande une PIÈCE ; le client répond « oui » sans rien
// joindre, et la question se fermait comme réglée. Ce que le parcours vérifie, chez le client puis au cabinet :
//   - le client est prévenu avant l'envoi, et peut répondre sans fichier s'il n'a pas la pièce ;
//   - une question qui n'attend pas de pièce part comme avant, sans un mot de plus ;
//   - au cabinet, la réponse se lit « répondue, sans fichier », et la pièce se redemande d'un geste, l'ancienne se fermant ;
//   - le tableau vide de la Révision dit le bouton qui est juste au-dessus.

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IPHONE, monterTelephone, net, ORDINATEUR, photo, PHOTOS } from './outils-telephone.ts';

type Question = { id: string; statut: string; texte: string; attendu: string; reponse: string | null; reponseMessage: string | null; compte: string; piece: string };

describe('une question qui attend une pièce', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { t = await monterTelephone('question-sans-piece'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const monter = async () => {
    const a = await t.artisan();
    const c = await t.comptable(a);
    const url = `/entreprises/${a.ent}/compta/questions`;
    // Une écriture : les livres ont commencé, la Révision a de quoi se lire.
    await t.api('POST', `/entreprises/${a.ent}/compta/ecritures`, c.jeton, { date: '2026-08-12', journal: 'OD', piece: 'OD-1', libelle: 'Honoraires',
      lignes: [{ compte: '6226', debit: '100,000' }, { compte: '401', credit: '100,000' }] });
    const poser = async (q: Record<string, string>) => String((await t.api('POST', url, c.jeton, { periode: '2026-08', ...q })).id);
    const questions = async () => ((await t.api('GET', url, c.jeton)).questions as Question[]);
    return { a, c, poser, questions };
  };
  const auCabinet = async (c: { jeton: string; cabinet: string }, hash: string) => {
    const cx = await t.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, c.jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${c.cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    return { cx, p, erreurs };
  };

  it('QP1 le client est prévenu avant d\'envoyer sans fichier, répond sans s\'il ne l\'a pas ; le cabinet le voit et redemande la pièce', async () => {
    const { a, c, poser, questions } = await monter();
    const piece = await poser({ compte: '6226', objet: 'Honoraires', texte: 'Peux-tu m\'envoyer la note d\'honoraires du 12 août ?', attendu: 'piece' });
    const simple = await poser({ objet: 'Caisse', texte: 'Le fond de caisse est-il toujours de 200 DT ?', attendu: 'explication' });

    // ── Chez le client, dans la conversation ──
    const { cx, p, erreurs } = await t.ouvrir(a, '#/comptable', ORDINATEUR);
    const reponse = (id: string) => p.locator(`[data-msg-q-texte="${id}"]`);
    const refus = p.locator(`[data-msg-q-refus="${piece}"]`);
    await reponse(piece).waitFor({ timeout: 20_000 });
    await reponse(piece).fill('Oui, la voici.');
    await p.locator(`[data-msg-q-envoyer="${piece}"]`).click();
    await expect.poll(async () => net(await refus.innerText())).toBe('Ton cabinet attend une pièce, et tu n\'as joint aucun fichier. Envoyer sans fichier');
    // Rien n'est parti, le texte est toujours là, et le geste qui répare a le curseur.
    expect((await questions()).find((q) => q.id === piece)).toMatchObject({ statut: 'envoyee', reponse: null });
    expect(await reponse(piece).inputValue()).toBe('Oui, la voici.');
    expect(await p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.msgQJoindre ?? '')).toBe(piece);
    await photo(p, 'question-sans-piece-1-client');
    // Un second « Envoyer ma réponse » ne passe pas non plus : on l'a décidé en toutes lettres, ou on joint.
    await p.locator(`[data-msg-q-envoyer="${piece}"]`).click();
    await p.waitForTimeout(400);
    expect((await questions()).find((q) => q.id === piece)?.reponse).toBeNull();
    await reponse(piece).fill('Je ne la retrouve pas.');
    await p.locator(`[data-msg-q-sans="${piece}"]`).click();
    await expect.poll(async () => (await questions()).find((q) => q.id === piece), { timeout: 15_000 }).toMatchObject({ statut: 'repondue', reponse: 'Je ne la retrouve pas.', reponseMessage: null });
    await expect.poll(async () => net(await p.locator(`[data-msg-q="${piece}"] .msg-q-etat`).innerText()), { timeout: 10_000 }).toBe('Répondue, sans fichier');

    // Une question qui n'attend pas de pièce part du premier coup.
    await reponse(simple).fill('Oui, 200 DT.');
    await p.locator(`[data-msg-q-envoyer="${simple}"]`).click();
    await expect.poll(async () => (await questions()).find((q) => q.id === simple)?.reponse, { timeout: 15_000 }).toBe('Oui, 200 DT.');
    await expect.poll(async () => net(await p.locator(`[data-msg-q="${simple}"] .msg-q-etat`).innerText()), { timeout: 10_000 }).toBe('Répondue');

    // ── Corriger sa réponse : la même question, dans la fenêtre ──
    await p.evaluate(() => { location.hash = '#/compta'; });
    await expect.poll(async () => {
      if (!await p.locator('#p-questions').count()) await p.locator('#c-tabs [data-tab="cabinet"]').click({ timeout: 2_000 }).catch(() => {});
      return p.locator('#p-questions').count();
    }, { timeout: 20_000 }).toBe(1);
    await p.locator(`#p-questions [data-rep="${piece}"]`).click();
    const fenetre = p.locator('#modal-root .modal');
    await fenetre.last().locator('textarea[name=texte]').fill('Je la cherche encore.');
    await fenetre.last().locator('#ok').click();
    await expect.poll(async () => net(await fenetre.last().locator('h2').innerText())).toBe('Aucun fichier n\'est joint');
    await photo(p, 'question-sans-piece-2-corriger');
    await fenetre.last().getByRole('button', { name: 'Enregistrer sans fichier' }).click();
    await expect.poll(async () => (await questions()).find((q) => q.id === piece)?.reponse, { timeout: 15_000 }).toBe('Je la cherche encore.');
    expect(erreurs).toEqual([]);
    await cx.close();

    // ── Au cabinet : la réponse n'est pas la pièce, et elle se redemande ──
    const s = await auCabinet(c, `#/dossier/${a.ent}/comptabilite/revision/2026`);
    const ligne = s.p.locator('#rv-questions tbody tr').filter({ hasText: 'note d\'honoraires' });
    await expect.poll(async () => net(await ligne.locator('.badge').first().innerText().catch(() => '')), { timeout: 20_000 }).toBe('répondue, sans fichier');
    expect(net(await s.p.locator('#rv-questions tbody tr').filter({ hasText: 'fond de caisse' }).locator('.badge').first().innerText())).toBe('répondue');
    await photo(s.p, 'question-sans-piece-3-cabinet');
    await s.p.locator(`[data-rowmenu="QU:${piece}"]`).first().click();
    await s.p.getByRole('menuitem').filter({ hasText: 'Redemander la pièce' }).click();
    const f = s.p.locator('#modal-root .modal').last();
    await f.locator('#qf-texte').waitFor();
    expect(await f.locator('#qf-texte').inputValue()).toBe('Ta réponse est bien arrivée, mais sans fichier. Peux-tu m\'envoyer la note d\'honoraires du 12 août ?');
    expect(await f.locator('[data-qf-attendu="piece"]').getAttribute('aria-checked')).toBe('true');
    await photo(s.p, 'question-sans-piece-4-redemander');
    await f.locator('#qf-envoyer').click();
    await expect.poll(async () => (await questions()).filter((q) => q.compte === '6226').map((q) => [q.statut, q.attendu, !!q.reponse]).sort(), { timeout: 15_000 })
      .toEqual([['close', 'piece', true], ['envoyee', 'piece', false]]);
    expect(s.erreurs).toEqual([]);
    await s.cx.close();
  }, 240_000);

  it('QP2 avec le fichier, elle part du premier coup, et corriger son texte ensuite ne redemande rien ; au doigt aussi', async () => {
    const { a, poser, questions } = await monter();
    const piece = await poser({ objet: 'Honoraires', texte: 'Peux-tu m\'envoyer la note d\'honoraires ?', attendu: 'piece' });
    const image = path.join(PHOTOS, 'note.png');
    fs.writeFileSync(image, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    const { cx, p, erreurs } = await t.ouvrir(a, '#/comptable', IPHONE);
    const joindre = p.locator(`[data-msg-q-joindre="${piece}"]`);
    await joindre.waitFor({ timeout: 20_000 });
    // Au doigt, sans fichier : la phrase et son geste tiennent dans l'écran.
    await p.locator(`[data-msg-q-texte="${piece}"]`).fill('La voici.');
    await p.locator(`[data-msg-q-envoyer="${piece}"]`).tap();
    await p.locator(`[data-msg-q-sans="${piece}"]`).waitFor();
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await photo(p, 'question-sans-piece-5-telephone');
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), joindre.tap()]);
    await choix.setFiles(image);
    await expect.poll(() => p.locator(`[data-msg-q-sans="${piece}"]`).count()).toBe(0);
    await p.locator(`[data-msg-q-envoyer="${piece}"]`).tap();
    await expect.poll(async () => (await questions()).find((q) => q.id === piece), { timeout: 15_000 }).toMatchObject({ statut: 'repondue', reponse: 'La voici.', reponseMessage: expect.any(String) });
    await expect.poll(async () => net(await p.locator(`[data-msg-q="${piece}"] .msg-q-etat`).innerText()), { timeout: 10_000 }).toBe('Répondue');
    // Corriger le texte seul, sans recharger : la pièce est déjà partie, rien ne la redemande.
    await p.evaluate(() => { location.hash = '#/compta'; });
    await expect.poll(async () => {
      if (!await p.locator('#p-questions').count()) await p.locator('#c-tabs [data-tab="cabinet"]').click({ timeout: 2_000 }).catch(() => {});
      return p.locator('#p-questions').count();
    }, { timeout: 20_000 }).toBe(1);
    await p.locator(`#p-questions [data-rep="${piece}"]`).click();
    await p.locator('#modal-root textarea[name=texte]').fill('La voici, datée du 12 août.');
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await expect.poll(async () => (await questions()).find((q) => q.id === piece)?.reponse, { timeout: 15_000 }).toBe('La voici, datée du 12 août.');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('QP3 la Révision sans question dit le bouton qui est au-dessus, et il marche sans ligne', async () => {
    const { a, c, questions } = await monter();
    const { cx, p, erreurs } = await auCabinet(c, `#/dossier/${a.ent}/comptabilite/revision/2026`);
    const panneau = p.locator('#rv-questions');
    await expect.poll(async () => net(await panneau.locator('.empty').innerText().catch(() => '')), { timeout: 20_000 })
      .toBe('Aucune question posée sur cet exercice. « Poser une question… », plus haut, en écrit une tout de suite. Depuis une ligne d\'une feuille maîtresse (son « ⋯ »), elle part avec son compte et son montant.');
    const bouton = p.getByRole('button', { name: 'Poser une question…', exact: true });
    expect(await bouton.count()).toBe(1);
    // « Plus haut » est vrai : le bouton est au-dessus du panneau.
    expect(await bouton.evaluate((b) => { const q = document.querySelector('#rv-questions'); return !!q && b.getBoundingClientRect().top < q.getBoundingClientRect().top; })).toBe(true);
    await photo(p, 'question-sans-piece-6-vide');
    await bouton.click();
    const f = p.locator('#modal-root .modal').last();
    await f.locator('#qf-texte').fill('As-tu ouvert un compte en banque cette année ?');
    await f.locator('#qf-envoyer').click();
    await expect.poll(async () => (await questions()).map((q) => [q.texte, q.statut]), { timeout: 15_000 }).toEqual([['As-tu ouvert un compte en banque cette année ?', 'envoyee']]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
