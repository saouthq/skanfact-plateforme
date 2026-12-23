// La facture qu'un contrat émet seul, à l'écran (1.390.388, Y26) : l'accueil dit de l'envoyer, sa page en fait l'étape
// suivante, et « Je l'ai déjà remise » la range. Et (Y13) un avoir en brouillon ne dit plus qu'il « part à El Fatoora » en
// s'émettant : la signature et l'envoi restent des gestes à part.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('1.390.388 : le contrat automatique ne laisse pas une facture dans l\'ombre', () => {
  const a = atelier('contrat-a-envoyer-1390-388');
  const ligne = { label: 'Maintenance Sérénité', description: '', qty: 1, unit: 'mois', unitPrice: 420, vatRate: 19 };
  const id = `contrat-k1-${jourDe(0)}`;
  const facture = (cle: string, plus: Obj = {}): Obj => ({ id: cle, type: 'facture', number: '', status: 'brouillon', date: jourDe(0), dueDate: jourDe(30), clientId: 'c1', subject: 'Maintenance', lines: [ligne], discountRate: 0, applyStamp: true,
    withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], regimeTva: 'reel', calcul: 2, ...plus });

  it('l\'accueil la nomme, sa page propose de l\'envoyer, et « déjà remise » la range', async () => {
    const { jeton } = await a.personne('youssef');
    const e = await a.entreprise(jeton, { objets: [['clients', { id: 'c1', name: 'Olive & Co', matricule: '1472583B/A/M/000', email: 'compta@exemple.tn' }],
      ['recurring', { id: 'k1', clientId: 'c1', every: 'month', day: 1, nextDate: jourDe(20), active: true, emettreSeul: true, subject: 'Maintenance — {mois}', lines: [ligne], discountRate: 0, withholdingRate: 0, currency: 'DT', createdAt: 1 }],
      ['documents', facture(id, { recurringId: 'k1' })], ['documents', facture('f2', { subject: 'À la main' })]] });
    // 420 × 1,19 + 1,000 = 500,800.
    const numero = await e.emettre(id, '500.800');
    await e.emettre('f2', '500.800');
    const { p, photo, erreurs, toast, aller } = await a.ouvrir(jeton, e.ent, '#/dashboard');
    const aFaire = async () => net(await p.locator('#todo-list').innerText().catch(() => ''));
    await expect.poll(aFaire, { timeout: 15_000 }).toContain(`1 facture émise toute seule, à envoyer ${numero} pour Olive & Co`);
    await photo('accueil');
    await p.locator('[data-todo="emises-seules"]').click();
    const geste = async () => net(await p.locator('#ed-geste').innerText().catch(() => ''));
    await expect.poll(geste, { timeout: 15_000 }).toContain('L\'envoyer au client… Son contrat l\'a émise toute seule');
    expect(await p.locator('#ed-geste .btn-primary').count()).toBe(1);
    // Rien ne dépasse de la carte : deux boutons côte à côte coupaient « Enregistrer un paiement ».
    expect(await p.locator('#ed-geste').evaluate((e) => [...e.querySelectorAll('button')].every((b) => b.getBoundingClientRect().right <= e.getBoundingClientRect().right))).toBe(true);
    await photo('facture');
    // L'envoi s'ouvre, prêt ; rien n'est noté tant que le message n'est pas parti.
    await p.locator('#ed-envoyer-seule').click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal h2').last().innerText().catch(() => ''))).toContain('Envoyer');
    await p.locator('#modal-root [data-close]').last().click();
    await expect.poll(geste).toContain('Je l\'ai déjà remise');
    // Donnée en main propre : elle le dit, l'annule d'un clic, et l'accueil n'en parle plus.
    await p.locator('#ed-deja-remise').click();
    expect(await toast()).toContain(`${numero} notée remise au client.`);
    await expect.poll(geste).toContain('Enregistrer un paiement Rien de reçu');
    await expect.poll(async () => ((await e.objet('documents', id))?.contenu as Obj).remiseLe, { timeout: 15_000 }).toBe(jourDe(0));
    await aller('#/dashboard');
    await p.locator('#view h1, #todo-list').first().waitFor();
    await expect.poll(async () => net(await p.locator('#view').innerText())).not.toContain('émise toute seule');
    // Le contrat ne dit plus « Rien à faire ».
    await aller('#/contrat/k1');
    await expect.poll(async () => net(await p.locator('#c-seul').innerText().catch(() => ''))).toContain('l\'accueil te dit alors de l\'envoyer au client');
    // (Y13) Un avoir en brouillon : le numéro, et rien de plus.
    await aller('#/doc/new/avoir/f2');
    await expect.poll(async () => net(await p.locator('#ed-phrase-geste').innerText().catch(() => '')), { timeout: 15_000 }).toBe('SkanFact donne le numéro ; l\'avoir ne se modifie plus.');
    expect(erreurs).toEqual([]);
  }, 180_000);
});
