// (01/01/2027 ; docs/hors-ligne.md, H19) Ce qu'on vient d'apprendre, ou de faire changer au serveur, entre dans la page sans « Recharger ». Les gestes eux-mêmes se
// tiennent là où ils vivent : la page des demandes (accords-1390-466), la réponse de la TTN (ttn), la remise d'un appareil retiré (quarantaine). Ici, la limite : jamais
// sous une saisie.
import { describe, expect, it } from 'vitest';
import { monterComptoir } from './atelier-accords.ts';
import { atelier, enc, type Obj } from './atelier-ventes.ts';

const a = atelier('sans-recharger');
type Fenetre = { __data: { documents: { id: string }[]; clients: { id: string; phone?: string }[]; company: { email?: string } }; __suivreMaintenant: () => Promise<void> };

describe('sans rien recharger (01/01/2027)', () => {
  it('une demande d\'accord amène sa pièce pendant qu\'on écrit ; ce que l\'autre a changé d\'autre attend', async () => {
    const e = await monterComptoir(a);
    // Une facture refusée, supprimée depuis : sa demande ne fait plus rien relire.
    const b4 = await e.objet('documents', 'b4') as { revision: number; rang: number };
    expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, e.nadia.jeton, { changements: [{ collection: 'documents', cle: 'b4', rang: b4.rang, revision: b4.revision, contenu: null }] })).statut).toBe(200);
    const v = await e.ouvrir(e.karim, '#/accords'), { p } = v, lectures: string[] = [];
    await v.carte('remise').waitFor({ timeout: 20_000 });
    p.on('request', (r) => { if (/\/dossier-v10\?depuis=/.test(r.url())) lectures.push(r.url()); });
    await v.aller('#/aide');
    await Promise.all([p.waitForResponse(/\/accords$/), v.aller('#/accords')]);
    await p.waitForTimeout(600);
    expect(lectures).toEqual([]);

    // Karim écrit dans sa facture, qui attend la réponse. Ailleurs : une autre facture, sa demande, et le téléphone du client.
    await v.aller('#/doc/b1');
    await p.locator('input[name=subject]').fill('Carrelage du salon');
    const neuve = { ...e.pieces.b1, id: 'b9', discountRate: 0, lines: e.pieces.b1.lines.map((l: Obj, i: number) => (i ? l : { ...l, discount: 18 })) };
    expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, e.karim.jeton, { changements: [{ collection: 'documents', cle: 'b9', rang: 99, revision: null, contenu: enc(neuve) }] })).statut).toBe(200);
    await e.demander(neuve);
    await e.changer('clients', 'c2', { phone: '71 555 666' });
    const su = () => p.evaluate(() => { const d = (window as unknown as Fenetre).__data; return [d.documents.some((x) => x.id === 'b9'), d.clients.find((x) => x.id === 'c2')?.phone ?? '']; });
    expect(await su()).toEqual([false, '']);
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await expect.poll(async () => (await su())[0], { timeout: 10_000 }).toBe(true);
    expect([await su(), await p.locator('input[name=subject]').inputValue()]).toEqual([[true, ''], 'Carrelage du salon']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('ce qu\'un geste a fait changer entre tout de suite, sauf sous une saisie : enregistrée, elle garde les deux', async () => {
    const e = await monterComptoir(a, { sans: 'demandes' }), v = await e.ouvrir(e.nadia, '#/parametres/entreprise'), { p } = v;
    const champ = (nom: string) => p.locator(`#pf input[name=${nom}]`), email = () => p.evaluate(() => (window as unknown as Fenetre).__data.company.email ?? '');
    // La promesse ne se rend pas au navigateur d'essai, qui la croit perdue en route : on suit la lecture, puis ce que la page en fait.
    const suivre = async () => { await Promise.all([p.waitForResponse(/\/dossier-v10\?depuis=/), p.evaluate(() => { void (window as unknown as Fenetre).__suivreMaintenant(); })]); await p.waitForTimeout(500); };
    await champ('phone').waitFor({ timeout: 20_000 });
    // Rien en cours : la page le montre aussitôt.
    await e.changer('_racine', 'company', { email: 'contact@comptoir.tn' });
    await suivre();
    await expect.poll(() => champ('email').inputValue(), { timeout: 5_000 }).toBe('contact@comptoir.tn');
    // Nadia tape son téléphone : ce qui arrive attend qu'elle ait fini.
    await champ('phone').fill('71 000 111');
    await e.changer('_racine', 'company', { email: 'bonjour@comptoir.tn' });
    await suivre();
    expect([await email(), await champ('phone').inputValue()]).toEqual(['contact@comptoir.tn', '71 000 111']);
    await p.locator('#save-bar #save').click();
    await expect.poll(async () => { const c = (await e.objet('_racine', 'company'))?.contenu as Obj; return [c.phone, c.email]; }, { timeout: 15_000 }).toEqual(['71 000 111', 'bonjour@comptoir.tn']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);
});
