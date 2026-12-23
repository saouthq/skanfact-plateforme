// La fenêtre « Faire la facture » d'un ticket, quand le nom change (1.390.397, relecture ; docs/caisse.md, « La facture d'un ticket »). Amine,
// commercial, ne tient pas de caisse : le bouton est là quand même. L'usine est exonérée du timbre ; le même ticket, au nom d'un particulier ou
// d'une entreprise neuve, le doit. Rym a une carte d'identité : choisie dans la liste, sa fiche se lit, au lieu de disparaître.

import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('la facture d\'un ticket, au bon nom', () => {
  const a = atelier('facture-ticket-noms-1390-397');
  const jour = jourDe(0), annee = jour.slice(0, 4);

  it('un client exonéré laisse la place à un autre nom, qui doit le timbre ; une carte d\'identité se lit comme un particulier ; un commercial a le bouton', async () => {
    const { jeton } = await a.personne('nadia');
    const compte = (id: string, kind: string): Obj => ({ id, name: id === 'k-caisse' ? 'Caisse' : 'BIAT', kind, opening: 0, openingDate: `${annee}-01-01`, isDefault: kind === 'banque' });
    const { ent, lire } = await a.entreprise(jeton, { societe: { name: 'Maison Essai', matricule: '1111111A/A/M/000', address: '4 avenue de Carthage\n1000 Tunis' }, objets: [
      ['accounts', compte('k-caisse', 'caisse')], ['accounts', compte('k-banque', 'banque')],
      ['clients', { id: 'c-export', name: 'Usine Export', matricule: '7654321B/A/M/000', address: 'Zone franche\nBizerte', stampExempt: true }],
      ['clients', { id: 'c-rym', name: 'Rym Trabelsi', matricule: '09876543', address: '8 rue des Orangers\nNabeul' }],
    ] });
    expect((await a.api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '20' })).statut).toBe(200);
    const vendre = async (id: string, clientId = '') => {
      const document = { id, type: 'facture', ticket: true, prixTtc: true, number: '', date: jour, dueDate: jour, clientId, subject: '', reference: '', lines: [{ label: 'Foulard', unit: 'u', qty: 1, unitPrice: 30, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0,
        status: 'envoyée', notes: '', withholdingRate: 0, lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(), regimeTva: 'reel', caisse: { mode: 'especes', recu: null, rendu: null }, payments: [{ id: `p-${id}`, date: jour, amount: 30, method: 'especes', accountId: 'k-caisse', reference: '', note: 'Encaissé en caisse' }] };
      const t = await a.api('POST', `/entreprises/${ent}/dossier-v10/ticket`, jeton, { document, rang: 0, netAPayer: '30.000' });
      expect(t.statut, JSON.stringify(t.corps)).toBe(200);
    };
    await vendre('t1', 'c-export');
    await vendre('t2');
    const p0 = await a.personne('amine');
    const inv = String((await a.api('POST', `/entreprises/${ent}/invitations`, jeton, { email: p0.email, roles: ['commercial'] })).corps.jeton);
    expect((await a.api('POST', '/invitations/accepter', p0.jeton, { jeton: inv })).statut).toBe(200);

    const { p, aller, photo, erreurs, cx } = await a.ouvrir(p0.jeton, ent, '#/doc/t1');
    const texte = async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => ''));
    await expect.poll(() => texte('#ticket-facture'), { timeout: 20_000 }).toBe('Faire la facture…');
    await p.locator('#ticket-facture').click();
    await expect.poll(() => texte('#ft-rien'), { timeout: 10_000 }).toBe('Rien à encaisser : ce client est exonéré du timbre.');
    expect(await texte('#ft-ok')).toBe('Faire la facture');
    // Une entreprise neuve à sa place : le timbre se doit, le total et le paiement suivent.
    await p.locator('#ft-client .combo-btn').click(); await p.locator('#ft-client .combo-add').click();
    expect(await p.locator('#ft-rien').count()).toBe(0);
    expect(await texte('#ft-recap')).toBe('Ticket 30,000 Timbre 1,000 Total de la facture 31,000 Déjà payé − 30,000 À encaisser maintenant 1,000');
    // L'usine encore, puis un particulier : pareil.
    await p.locator('#ft-client .combo-btn').click(); await p.locator('#ft-client .combo-it', { hasText: 'Usine Export' }).click();
    await expect.poll(() => p.locator('#ft-rien').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#ft-client .combo-btn').click(); await p.locator('#ft-client .combo-add').click();
    await p.locator('.ft-carte', { hasText: 'Un particulier' }).click();
    expect(await texte('#ft-ok')).toBe('Encaisser 1,000 DT et faire la facture');
    await p.locator('#ft-client [name=nom]').fill('Sami Gharbi'); await p.locator('#ft-client [name=adresse]').fill('3 rue du Port, Sfax');
    await photo('1-autre-nom');
    await p.locator('#ft-ok').click();
    await expect.poll(() => texte('.modal h2'), { timeout: 15_000 }).toBe(`Facture FAC-${annee}-001`);
    await p.locator('.modal [data-close]').click();

    // Rym, choisie dans la liste des entreprises : sa carte d'identité en fait un particulier, et sa fiche se lit.
    await aller('#/doc/t2');
    await expect.poll(() => texte('#ticket-facture'), { timeout: 10_000 }).toBe('Faire la facture…');
    await p.locator('#ticket-facture').click();
    await expect.poll(() => p.locator('#ft-client .combo-btn').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#ft-client .combo-btn').click(); await p.locator('#ft-client .combo-it', { hasText: 'Rym Trabelsi' }).click();
    await expect.poll(() => texte('.ft-fiche'), { timeout: 10_000 }).toBe('Rym Trabelsi CIN 09876543 8 rue des Orangers, Nabeul');
    expect(await p.locator('input[name="ft-sorte"][value=particulier]').isChecked()).toBe(true);
    expect(await texte('#toast')).toBe('« Rym Trabelsi » a une carte d\'identité : sa facture est celle d\'un particulier.');
    await photo('2-carte-d-identite');
    await p.locator('#ft-ok').click();
    await expect.poll(() => texte('.modal h2'), { timeout: 15_000 }).toBe(`Facture FAC-${annee}-002`);
    const faites = (await lire()).filter((o) => o.collection === 'facturesDeTickets').map((o) => [o.contenu.number, o.contenu.client.name, o.contenu.payments.length]);
    expect(faites).toEqual([[`FAC-${annee}-001`, 'Sami Gharbi', 1], [`FAC-${annee}-002`, 'Rym Trabelsi', 1]]);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
