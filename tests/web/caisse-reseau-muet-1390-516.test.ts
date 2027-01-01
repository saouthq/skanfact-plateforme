// (01/01/2027 ; docs/hors-ligne.md, H20) La caisse quand le réseau est là et ne donne plus rien. Le client est au comptoir : il n'attend pas l'abandon du navigateur
// (plus d'une minute). Sans réponse, le ticket se fait ici, sous le numéro qui vient ; et si le serveur l'avait reçu quand même, il ne le compte qu'une fois.
import type { Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { type ReseauFige, reseauFige } from '../reseau-fige.ts';
import { atelier, net } from './atelier-ventes.ts';

const a = atelier('caisse-muette');
const annee = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }).slice(0, 4);

describe('la caisse, sur un réseau qui ne répond plus (01/01/2027)', () => {
  let r: ReseauFige | null = null;
  afterEach(async () => { await r?.fermer(); r = null; });

  it('le client n\'attend pas : sans réponse, le ticket se fait ici, et le serveur, qui l\'avait reçu, ne le compte qu\'une fois', async () => {
    const reseau = r = await reseauFige(a.adresse());
    const nadia = await a.personne('caisse-muette');
    const e = await a.entreprise(nadia.jeton, { objets: [
      ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: `${annee}-01-01` }],
      ['catalog', { id: 'lait', label: 'Lait demi-écrémé 1 L', unit: 'u', unitPrice: 2.35, vatRate: 19 }], ['catalog', { id: 'huile', label: 'Huile d\'olive 1 L', unit: 'u', unitPrice: 12.5, vatRate: 19 }],
    ] });
    const auServeur = async () => (await e.lire()).filter((o) => o.collection === 'documents' && (o.contenu as { ticket?: boolean }).ticket === true).map((o) => String((o.contenu as { number?: string }).number)).sort();
    const vide = await a.visiteur(), cx = vide.context(), erreurs: string[] = [];
    await cx.addInitScript(([j, ent]) => { if (location.protocol.startsWith('http')) { localStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', '{"proposer":false}'); sessionStorage.setItem('skanfact.essai_tel_quel', ent); } }, [nadia.jeton, e.ent] as const);
    await vide.close();
    const p: Page = await cx.newPage();
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${reseau.adresse}/v10/?e=${e.ent}#/caisse`);
    const toast = async () => net(await p.locator('#toast').innerText().catch(() => ''));
    const vendre = async (article: string) => {
      if (await p.locator('#cs-nouvelle').count()) await p.locator('#cs-nouvelle').click();
      await p.locator('#cs-articles .cs-art', { hasText: article }).click();
      await p.locator('#cs-encaisser').click();
      await p.locator('#cs-valider').click();
    };
    await p.locator('#cs-fond').waitFor({ timeout: 20_000 });
    await p.locator('#cs-fond').fill('20');
    await p.locator('#cs-ouvrir').click();
    await p.locator('#cs-ouverte').waitFor({ timeout: 10_000 });
    await vendre('Lait');
    await expect.poll(toast, { timeout: 10_000 }).toBe(`Ticket TIC-${annee}-001 encaissé`);

    // Le serveur reçoit encore, ses réponses n'arrivent plus.
    reseau.figer('retour');
    await vendre('Lait');
    await expect.poll(auServeur).toEqual([`TIC-${annee}-001`, `TIC-${annee}-002`]);
    await expect.poll(toast, { timeout: 20_000 }).toBe(`Ticket TIC-${annee}-002 encaissé sans réseau (il partira au serveur au retour du réseau)`);
    // Le client suivant attend moins encore : le silence est connu.
    const debut = Date.now();
    await vendre('Huile');
    await expect.poll(toast, { timeout: 20_000 }).toBe(`Ticket TIC-${annee}-003 encaissé sans réseau (il partira au serveur au retour du réseau)`);
    expect(Date.now() - debut).toBeLessThan(9_000);

    reseau.perdre();
    reseau.relacher();
    await expect.poll(auServeur, { timeout: 30_000 }).toEqual([`TIC-${annee}-001`, `TIC-${annee}-002`, `TIC-${annee}-003`]);
    await expect.poll(() => p.evaluate((ent) => (window as unknown as { SkanPoste: { lireAttente: (k: string) => Promise<unknown> } }).SkanPoste.lireAttente(`${ent}#tickets`), e.ent), { timeout: 10_000 }).toBe(null);
    await expect.poll(() => p.evaluate(() => ((window as unknown as { __data: { documents?: { ticket?: boolean; number?: string; caisseHorsLigne?: boolean }[] } }).__data.documents ?? []).filter((d) => d.ticket).map((d) => `${d.number} ${d.caisseHorsLigne === true}`).sort()), { timeout: 10_000 })
      .toEqual([`TIC-${annee}-001 false`, `TIC-${annee}-002 false`, `TIC-${annee}-003 false`]);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
