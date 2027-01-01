// Un tiroir compté ne bouge plus, à l'écran (1.390.399, relecture ; docs/caisse.md, « Un tiroir compté ne bouge plus » et « Un jour passé se lit dans ses
// Z »). L'étage s'est ouvert avec les 50 dinars que Sami lui a donnés sans les noter : quand il les note, la fenêtre demande si c'est le même argent.
// Corrigé dans la Trésorerie après l'ouverture d'en face, un passage dit ce qu'il change, et la page le montre sans se recharger. Le Z d'une caisse
// restée ouverte la nuit se lit dès sa fermeture ; qui ferme après un relais lit son Z ; la comptable garde le solde du soir.

import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

describe('un tiroir compté ne bouge plus, à l\'écran', () => {
  const a = atelier('tiroir-compte-1390-399');
  const equipe = async (hier: string) => {
    const salma = await a.personne('salma');
    const { ent, lire } = await a.entreprise(salma.jeton, { societe: { name: 'Maison Yasmine' }, objets: [['accounts', { id: 'k-caisse', name: 'Rez-de-chaussée', kind: 'caisse', opening: 200, openingDate: hier }]] });
    const poster = async (methode: string, jeton: string, chemin: string, corps?: unknown) => { const r = await a.api(methode, `/entreprises/${ent}/caisse${chemin}`, jeton, corps); expect(r.statut, JSON.stringify(r.corps)).toBeLessThan(300); return r.corps as Obj; };
    const membre = async (nom: string, role: string) => {
      const p = await a.personne(nom);
      const inv = String((await a.api('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: [role] })).corps.jeton);
      expect((await a.api('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
      return p.jeton;
    };
    return { salma, ent, lire, poster, membre };
  };

  it('« C\'est le même argent » ne compte rien deux fois ; la Trésorerie montre ce que le serveur a repris', async () => {
    const { salma, ent, lire, poster, membre } = await equipe(jourDe(0));
    const sami = await membre('sami', 'caissier'), mouna = await membre('mouna', 'caissier');
    await poster('PUT', salma.jeton, '/code-responsable', { code: '1357' });
    await poster('POST', sami, '/ouvrir', { fond: '200' });
    const etage = await poster('POST', salma.jeton, '/caisses', { nom: 'Étage' });
    const responsable = { utilisateur: String((await a.api('GET', '/moi', salma.jeton)).corps.id), code: '1357' };
    // Sami donne 50 à l'étage, encore fermé, sans les noter : l'étage s'ouvre avec 50 de plus.
    await poster('POST', mouna, '/ouvrir', { fond: '50', caisse: etage.id, origine: 'a_preciser' });

    const s = await a.ouvrir(sami, ent, '#/caisse');
    await expect.poll(() => s.p.locator('#cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await s.p.locator('#cs-menu-bouton').click(); await s.p.locator('#cs-tiroir-argent').click();
    await expect.poll(() => s.p.locator('#rd-resp option').count(), { timeout: 10_000 }).toBeGreaterThan(0);
    await s.p.locator('input[value=vers_caisse]').check();
    await s.p.locator('#tr-montant').fill('50');
    await s.p.locator('#rd-code').fill('1357');
    await s.p.locator('#tr-ok').click();
    await expect.poll(async () => net(await s.p.locator('#tr-refus').innerText()), { timeout: 10_000 }).toMatch(/« Étage » avait 50,000 de plus que prévu, sans qu'on sache d'où ils venaient\. Ces 50,000 y étaient-ils déjà, ou est-ce un second passage \? Rien n'est encore noté/);
    expect(await s.p.locator('.ct-tiroir-deja button').evaluateAll((l) => l.map((b) => (b as HTMLElement).innerText))).toEqual(['C\'est le même argent', 'C\'est un second passage : le noter']);
    // Arrivés au bas de la fenêtre, les deux boutons se voient en entier, au-dessus du pied.
    const bas = async (q: string) => { const b = await s.p.locator(q).boundingBox(); return b ? Math.round(b.y + b.height) : 0; };
    expect(await bas('#tr-encore')).toBeLessThanOrEqual((await s.p.locator('#modal-root .modal-actions').boundingBox())?.y ?? 0);
    await s.photo('1-question');
    // Le code du responsable, déjà tapé, sert encore.
    await s.p.locator('#tr-meme').click();
    await expect.poll(s.toast, { timeout: 10_000 }).toBe('C\'est noté : le même argent, compté une seule fois.');
    expect(await s.p.locator('#modal-root .modal').count()).toBe(0);
    expect((await poster('GET', salma.jeton, '')).fonds).toBe(undefined);

    // 30 tapés pour 35 donnés, l'étage fermé puis rouvert avec 85 : cinq de plus. Salma corrige le passage dans la Trésorerie.
    await poster('POST', mouna, '/fermer', { compte: '50' });
    const passage = await poster('POST', sami, '/tiroir', { id: randomUUID(), nature: 'vers_caisse', montant: '30', caisse: etage.id, responsable });
    await poster('POST', mouna, '/ouvrir', { fond: '85', caisse: etage.id, origine: 'a_preciser' });
    const t = await a.ouvrir(salma.jeton, ent, '#/tresorerie');
    const mouvements = async () => (await lire()).filter((o) => o.collection === 'movements').map((o) => String(o.cle).split('-')[0]).sort();
    expect(await mouvements()).toEqual(['fond', 'tiroir', 'tiroir']);
    const auCompte = () => t.p.evaluate(() => { const w = window as unknown as { __data: Obj }; return w.__data.movements.map((m: Obj) => String(m.id).split('-')[0]).sort(); });
    // À la souris : la ligne du passage, sa somme, « Enregistrer ».
    await t.p.locator('#view [data-tab=mouvements]').first().click({ timeout: 20_000 });
    await t.p.locator(`#t-body tr[data-mv="${passage.mouvement.cle}"]`).first().click();
    await t.p.locator('#mf2 [name=amount]').fill('35');
    await t.p.locator('#modal-root #ok').click();
    await expect.poll(t.toast, { timeout: 10_000 }).toBe('Ce tiroir avait déjà été compté : ce qu\'on y a compté reste, et l\'écart de ce comptage est corrigé d\'autant.');
    expect(await auCompte()).toEqual(['tiroir', 'tiroir']);
    expect(await mouvements()).toEqual(['tiroir', 'tiroir']);
    await t.photo('2-tresorerie');
    // Enregistrer encore ne repose pas ce qui vient d'être repris.
    await t.p.evaluate(() => (window as unknown as { skanfact: { saveData: (d: unknown) => unknown } }).skanfact.saveData((window as unknown as { __data: Obj }).__data));
    expect(await mouvements()).toEqual(['tiroir', 'tiroir']);
    expect([await poster('POST', mouna, '/fermer', { compte: '85' }), await poster('POST', sami, '/fermer', { compte: '115' })].map((r) => r.z.ecart)).toEqual(['0.000', '0.000']);
    expect([...s.erreurs, ...t.erreurs]).toEqual([]);
    await s.cx.close(); await t.cx.close();
  }, 180_000);

  it('le Z d\'hier fermé ce matin se lit sans recharger ; qui a fermé lit son Z ; la comptable garde le solde du soir', async () => {
    const hier = jourDe(-1), enClair = hier.split('-').reverse().join('/');
    const { salma, ent, poster, membre } = await equipe(jourDe(-3));
    const sami = await membre('sami', 'caissier'), mouna = await membre('mouna', 'caissier'), nadia = await membre('nadia', 'comptabilite_interne');
    await poster('PUT', mouna, '/mon-code', { code: '8642' });
    const { id } = await poster('POST', sami, '/ouvrir', { fond: '200' });
    await a.admin.query('set session_replication_role = replica');
    await a.admin.query(`update caisse.session set ouverte_le = ouverte_le - interval '1 day' where id = $1`, [id]);
    await a.admin.query('set session_replication_role = origin');

    const lire = async (jeton: string) => {
      const o = await a.ouvrir(jeton, ent, '#/caisse');
      await o.p.locator('#cs-tabs [data-tab=tickets]').click({ timeout: 20_000 });
      await o.p.locator('#cs-body .datefield input:not([type=hidden])').first().fill(enClair);
      await o.p.keyboard.press('Tab');
      return { ...o, tiroir: async () => net(await o.p.locator('#cs-tiroir').innerText().catch(() => '')) };
    };
    const s = await lire(salma.jeton);
    await expect.poll(s.tiroir, { timeout: 15_000 }).toMatch(/^Aucun Z ce jour-là\. Le soir, la Trésorerie comptait 200,000 DT/);
    // Mouna prend la main avec son code, sur le poste de Sami, et ferme.
    const relais = await a.api('POST', `/entreprises/${ent}/caisse/relais`, sami, { utilisateur: String((await a.api('GET', '/moi', mouna)).corps.id), code: '8642' });
    expect(relais.statut, JSON.stringify(relais.corps)).toBeLessThan(300);
    expect((await poster('POST', String(relais.corps.jeton), '/fermer', { compte: '200' })).z).toMatchObject({ ouvertePar: 'sami', fermePar: 'mouna' });
    // Salma revient dans l'onglet : le Z est là, sans recharger la page.
    await s.p.locator('#cs-tabs [data-tab=vendre]').click();
    await s.p.locator('#cs-tabs [data-tab=tickets]').click();
    await expect.poll(s.tiroir, { timeout: 15_000 }).toBe('Au Z, le tiroir devait contenir 200,000 DT ; compté : 200,000 DT.');
    // Une lecture qui échoue garde ce qui se lisait, et l'entrée suivante relit.
    await s.p.route('**/caisse/z?jour=*', (r) => r.abort());
    await s.p.locator('#cs-tabs [data-tab=vendre]').click(); await s.p.locator('#cs-tabs [data-tab=tickets]').click();
    await s.p.waitForTimeout(300);
    expect(await s.tiroir()).toBe('Au Z, le tiroir devait contenir 200,000 DT ; compté : 200,000 DT.');
    // Le réseau qui va et vient relit, et n'efface pas davantage ce qui se lisait (01/01/2027).
    const relu = s.p.waitForEvent('requestfailed', (r) => r.url().includes('/caisse/z?jour='));
    await s.p.evaluate(() => { window.dispatchEvent(new Event('online')); });
    await relu;
    await s.p.waitForTimeout(300);
    expect(await s.tiroir()).toBe('Au Z, le tiroir devait contenir 200,000 DT ; compté : 200,000 DT.');
    await s.p.unroute('**/caisse/z?jour=*');

    const m = await lire(mouna);
    await expect.poll(m.tiroir, { timeout: 15_000 }).toBe('Au Z, le tiroir devait contenir 200,000 DT ; compté : 200,000 DT.');
    const n = await lire(nadia);
    await expect.poll(n.tiroir, { timeout: 15_000 }).toBe('Le soir, la Trésorerie comptait 200,000 DT dans la caisse, fond compris.');
    // La carte des Z ne lui dit pas « aucun » : elle ne lit pas ceux des autres.
    await expect.poll(async () => net(await n.p.locator('#cs-body').innerText()), { timeout: 10_000 }).toContain('Le propriétaire et les administrateurs lisent les Z.');
    await n.photo('3-comptable');
    expect([...s.erreurs, ...m.erreurs, ...n.erreurs]).toEqual([]);
    await s.cx.close(); await m.cx.close(); await n.cx.close();
  }, 180_000);
});
