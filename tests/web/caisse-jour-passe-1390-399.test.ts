// « Tickets du jour », un jour passé (1.390.399, essai de Salma, S18 ; docs/caisse.md, « Un jour passé se lit dans ses Z »). Le rez-de-chaussée a
// fait deux Z, l'étage un : la page disait « Le tiroir doit contenir 695,000 DT ce soir », le compté d'une seule caisse. Chaque Z se lit,
// nommé, avec ce qu'il attendait et ce qui a été compté ; un caissier ne lit que les siens.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('« Tickets du jour », un jour passé', () => {
  const a = atelier('caisse-jour-passe-1390-399');
  const jour = jourDe(-40), enClair = jour.split('-').reverse().join('/');

  it('chaque Z de ce jour-là, nommé : attendu et compté ; sans réseau, la page le dit', async () => {
    const { jeton } = await a.personne('salma');
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Maison Yasmine' }, objets: [['accounts', { id: 'k-caisse', name: 'Rez-de-chaussée', kind: 'caisse', opening: 0, openingDate: jour }]] });
    const p0 = await a.personne('rania');
    const inv = String((await a.api('POST', `/entreprises/${ent}/invitations`, jeton, { email: p0.email, roles: ['caissier'] })).corps.jeton);
    expect((await a.api('POST', '/invitations/accepter', p0.jeton, { jeton: inv })).statut).toBe(200);
    const poster = async (qui: string, chemin: string, corps: Obj) => { const r = await a.api('POST', `/entreprises/${ent}/caisse/${chemin}`, qui, corps); expect(r.statut, JSON.stringify(r.corps)).toBeLessThan(300); return r.corps; };
    const session = async (qui: string, fond: string, compte: string, caisse?: string) => { const { id } = await poster(qui, 'ouvrir', { fond, ...(caisse ? { caisse } : {}) }); await poster(qui, 'fermer', { compte }); return String(id); };
    const s1 = await session(jeton, '120', '120');
    const etage = String((await poster(jeton, 'caisses', { nom: 'Étage' })).id);
    // La seconde session vend un foulard à 6,900 DT : 690 de fond, 696,900 attendus.
    const s2 = String((await poster(jeton, 'ouvrir', { fond: '690' })).id), auj = jourDe(0), prix = { '~n': '6.9' };
    const vente = await a.api('POST', `/entreprises/${ent}/dossier-v10/ticket`, jeton, { rang: 0, netAPayer: '6.900', document: { id: 'foulard', type: 'facture', ticket: true, number: '', date: auj, dueDate: auj, clientId: '', subject: '', reference: '',
      lines: [{ itemId: '', label: 'Foulard', unit: '', qty: 1, unitPrice: prix, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', notes: '', withholdingRate: 0, lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(),
      caisse: { mode: 'especes', recu: null, rendu: null }, payments: [{ id: 'p1', date: auj, amount: prix, method: 'especes', accountId: 'k-caisse', reference: '', note: '' }] } });
    expect(vente.statut, JSON.stringify(vente.corps)).toBe(200);
    await poster(jeton, 'fermer', { compte: '695' });
    const s3 = await session(p0.jeton, '433.430', '433.430', etage);
    // Le même jour, il y a quarante jours : à dix heures, à dix-huit heures et vingt minutes, et l'étage après minuit.
    await a.admin.query('set session_replication_role = replica');
    await a.admin.query(`update socle.dossier_v10 set contenu = replace(contenu::text, $2, $3)::jsonb where entreprise = $1 and collection = 'documents'`, [ent, auj, jour]);
    for (const [id, de, a2] of [[s1, '08:00', '10:00'], [s2, '11:00', '18:20'], [s3, '09:00', '24:30']] as const) {
      const [h, m] = a2.split(':').map(Number) as [number, number];
      await a.admin.query(`update caisse.session set ouverte_le = ($2 || ' ' || $3 || ' Africa/Tunis')::timestamptz, fermee_le = ($2 || ' 00:00 Africa/Tunis')::timestamptz + make_interval(hours => $4, mins => $5) where id = $1`, [id, jour, de, h, m]);
    }
    await a.admin.query('set session_replication_role = origin');
    // Aujourd'hui, un Z de plus : il n'est pas de ce jour-là.
    await session(jeton, '7', '7');

    // L'imprimante de l'application de bureau : ce qu'elle reçoit se lit.
    const bureau = (p: Page) => p.addInitScript(() => { const w = window as unknown as { bandes: string[]; skanfactBureau: unknown }; w.bandes = [];
      w.skanfactBureau = { imprimante: async () => ({ branchement: 'reseau', hote: '192.0.2.1', port: 9100 }), imprimerTicket: async (html: string) => { w.bandes.push(html); return { ok: true }; }, ouvrirTiroir: async () => ({ ok: true }) }; });
    const lireLeJour = async (qui: string, horsLigne = false) => {
      const o = await a.ouvrir(qui, ent, '#/caisse', { avant: bureau });
      await o.p.locator('#cs-tabs [data-tab=tickets]').click({ timeout: 20_000 });
      if (horsLigne) await o.cx.setOffline(true);
      await o.p.locator('#cs-body .datefield input:not([type=hidden])').first().fill(enClair);
      await o.p.keyboard.press('Tab');
      return { ...o, tiroir: async () => net(await o.p.locator('#cs-tiroir').innerText().catch(() => '')) };
    };
    // Le réseau manque : la page le dit, n'imprime rien du tiroir, et relit d'elle-même quand il revient.
    const b = await lireLeJour(jeton, true);
    const bande = async () => net((await b.p.evaluate(() => (window as unknown as { bandes: string[] }).bandes.at(-1) ?? '')).replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' '));
    await expect.poll(b.tiroir, { timeout: 15_000 }).toBe('Les Z de ce jour se lisent au serveur : ils reviennent avec le réseau.');
    await b.p.locator('#cs-bilan-print').click();
    await expect.poll(bande, { timeout: 10_000 }).toContain('Espèces du jour : 6,900 DT');
    expect(await bande()).not.toContain('contenir');
    await b.cx.setOffline(false);
    await expect.poll(b.tiroir, { timeout: 15_000 }).toMatch(/^Au Z de « Rez-de-chaussée », \d\d\/\d\d,? 10:00, le tiroir devait contenir 120,000 DT ; compté : 120,000 DT\. Au Z de « Rez-de-chaussée », \d\d\/\d\d,? 18:20, le tiroir devait contenir 696,900 DT ; compté : 695,000 DT\. Au Z de « Étage », le tiroir devait contenir 433,430 DT ; compté : 433,430 DT\.$/);
    await b.photo('1-direction');
    // Imprimé : les mêmes Z, le premier nommé lui aussi (il date d'avant la deuxième caisse).
    await b.p.locator('#cs-bilan-print').click();
    await expect.poll(bande, { timeout: 10_000 }).toMatch(/Z de « Rez-de-chaussée » : devait contenir 120,000 DT Compté 120,000 DT Z de « Rez-de-chaussée » : devait contenir 696,900 DT Compté 695,000 DT Z de « Étage » : devait contenir 433,430 DT/);
    expect(await bande()).not.toContain('Le tiroir doit contenir');
    // Un jour sans aucun Z : la direction lit ce que la Trésorerie comptait ce soir-là, sans qu'on le dise compté.
    await b.p.locator('#cs-body .datefield input:not([type=hidden])').first().fill(jourDe(-38).split('-').reverse().join('/'));
    await b.p.keyboard.press('Tab');
    await expect.poll(b.tiroir, { timeout: 15_000 }).toMatch(/^Aucun Z ce jour-là\. Le soir, la Trésorerie comptait/);
    expect(b.erreurs).toEqual([]);
    await b.cx.close();
    // Rania, qui tient l'étage, lit le sien. (Son « Tickets du jour » n'est pas à l'aveugle : c'est un jour passé.)
    const r = await lireLeJour(p0.jeton);
    await expect.poll(r.tiroir, { timeout: 15_000 }).toBe('Au Z de « Étage », le tiroir devait contenir 433,430 DT ; compté : 433,430 DT.');
    // Un jour où elle n'a rien fermé : la page ne dit pas « aucun Z », elle ne lit pas ceux des autres.
    await r.p.locator('#cs-body .datefield input:not([type=hidden])').first().fill(jourDe(-38).split('-').reverse().join('/'));
    await r.p.keyboard.press('Tab');
    await expect.poll(r.tiroir, { timeout: 15_000 }).toBe('Tu n\'as fermé aucune caisse ce jour-là.');
    expect(r.erreurs).toEqual([]);
    await r.cx.close();
  }, 180_000);
});
