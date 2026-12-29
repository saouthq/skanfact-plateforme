// Le quatrième essai (1.390.389 ; docs/telephone.md, « Le plombier ») : ce que promet une fenêtre, un compteur, un nom.
//   - « Signer d'abord » ouvre la signature d'où qu'on envoie, et ne se propose que si le geste peut aboutir (M12) ;
//   - le bouton d'envoi compte les adresses choisies : aucune, il dit « Envoyer » (M21) ;
//   - une facture reportée ou contestée a du retard : la page des relances ne dit jamais « aucune » (M22) ;
//   - le client de passage garde son nom dans la comptabilité, les statistiques et les relances (M27).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ouvrirLivre } from './livres.ts';
import { IPHONE, jour, monterTelephone, net, photo, taper } from './outils-telephone.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Ben Arous' };
const emna = { id: 'c-emna', name: 'Emna Sassi', address: 'Radès', email: 'emna@exemple.tn', matricule: '1234567A/A/M/000' };
const lignes = [{ label: 'Dépannage', description: '', qty: 4, unit: 'h', unitPrice: 25, vatRate: 19 }];

describe('l\'envoi et les relances disent vrai', () => {
  let t: Outil;
  beforeAll(async () => { t = await monterTelephone('envoi'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const facture = (a: Awaited<ReturnType<Outil['artisan']>>, id: string, client: Record<string, unknown> | null, plus: Record<string, unknown> = {}) =>
    t.emettre(a, { id, type: 'facture', date: jour(), clientId: client ? client.id : '', lines: lignes, ...plus }, client, '119.000');

  it('le bouton d\'envoi compte les adresses choisies, et un envoi raté le laisse dire vrai', async () => {
    const a = await t.artisan([['clients', rafika]]);
    await facture(a, 'f1', rafika);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f1');
    await p.getByRole('button', { name: 'Autres actions' }).tap();
    await p.getByRole('menuitem', { name: /^(Envoyer par|Par) e-mail/ }).tap();
    const fen = p.locator('#modal-root .modal').last();
    await fen.locator('#env-autre-v').waitFor();
    expect(net(await fen.locator('#ok').innerText())).toBe('Envoyer');
    await taper(fen.locator('#env-autre-v'), 'rafika@exemple.tn');
    expect(net(await fen.locator('#ok').innerText())).toBe('Envoyer à 1 contact');
    // Le lien de la pièce ne se fait pas (le réseau tombe) : le motif se lit, et le bouton redit ce qu'il fait.
    await cx.route('**/v1/**', (r) => r.abort());
    await fen.locator('#ok').tap();
    await expect.poll(async () => (await fen.locator('#ok').isEnabled()) && net(await fen.locator('#ok').innerText()), { timeout: 15_000 }).toBe('Envoyer à 1 contact');
    expect(await p.locator('#toast.error').count()).toBe(1);
    await cx.unroute('**/v1/**');
    await fen.locator('#env-autre-v').fill('');
    expect(net(await fen.locator('#ok').innerText())).toBe('Envoyer');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (Un signataire désigné, et « Signer d'abord » depuis la liste : tests/web/signature.test.ts.)
  it('la facture électronique « à venir » : l\'envoi n\'attend ni signature ni fichier ; ouverte, il dit ce qui manque', async () => {
    const a = await t.artisan([['clients', emna]]);
    await t.societe(a, { matricule: '7654321B/A/M/000', efacture: true });
    await facture(a, 'f1', emna, { applyStamp: false });
    const fenetre = async () => {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f1');
      await p.getByRole('button', { name: 'Autres actions' }).tap();
      await p.getByRole('menuitem', { name: /^(Envoyer par|Par) e-mail/ }).tap();
      const fen = p.locator('#modal-root .modal').last();
      await fen.locator('#ok').waitFor();
      const lu = { texte: net(await fen.innerText()), signer: await fen.locator('#env-signer').count(), regler: await fen.locator('#env-regler').count() };
      expect(erreurs).toEqual([]);
      await cx.close();
      return lu;
    };
    const ouverte = await fenetre();
    expect(ouverte.texte).toContain('Pas encore signée Elle part sans le fichier El Fatoora. La signature n\'est pas encore prête');
    expect([ouverte.signer, ouverte.regler]).toEqual([0, 1]);
    process.env.SKANFACT_A_VENIR = 'efacture';
    try {
      const avenir = await fenetre();
      expect(avenir.texte).not.toMatch(/Pas encore signée|El Fatoora/);
      expect([avenir.signer, avenir.regler]).toEqual([0, 0]);
    } finally { process.env.SKANFACT_A_VENIR = ''; }
  }, 120_000);

  it('une facture reportée ou contestée a du retard : la page ne dit jamais « aucune facture en retard »', async () => {
    const a = await t.artisan([['clients', rafika]]);
    const vieille = (id: string, jours: number, plus: Record<string, unknown>) => facture(a, id, rafika, { date: jour(-jours - 5), dueDate: jour(-jours), ...plus });
    await vieille('f1', 50, { remindAfter: jour(5) });
    const { cx, p, erreurs } = await t.ouvrir(a, '#/relances');
    const court = (iso: string) => (iso.slice(0, 4) === jour().slice(0, 4) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`);
    const journee = () => p.locator('#rl-dit').innerText().then(net).catch(() => ''), onglets = async () => (await p.locator('#rl-onglets [role=tab]').allInnerTexts()).map(net);
    await expect.poll(journee, { timeout: 10_000 }).toBe(`Personne à relancer aujourd'hui : 1 facture attend, la prochaine revient le ${court(jour(5))}`);
    expect(await onglets()).toEqual(['Aujourd\'hui', 'En attente 1']);
    // L'onglet mène à ce qu'il compte.
    await p.locator('[data-onglet=attente]').tap();
    await expect.poll(() => p.locator('#r-attente tr[data-groupe]').innerText().then(net), { timeout: 5_000 }).toMatch(/50 jours.*Mis de côté/);
    await photo(p, 'relances-reportee');
    await vieille('f2', 10, { litige: { depuis: jour(-2), note: 'Il dit que la fuite continue' } });
    await t.aller(p, '#/relances', /Relances/);
    await p.reload();
    await expect.poll(onglets, { timeout: 20_000 }).toEqual(['Aujourd\'hui', 'En attente 1', 'Contestées 1']);
    expect(await journee()).not.toMatch(/Aucune facture/);
    await cx.close();
    // Sans aucun retard, la phrase d'avant reste la bonne.
    const b = await t.artisan([['clients', rafika]]);
    await facture(b, 'f3', rafika, { date: jour(), dueDate: jour(3) });
    const s = await t.ouvrir(b, '#/relances');
    await expect.poll(() => s.p.locator('#rl-dit').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('Aucune facture en retard aujourd\'hui');
    expect([...erreurs, ...s.erreurs]).toEqual([]);
    await s.cx.close();
  }, 150_000);

  it('le client de passage garde son nom en comptabilité, dans les statistiques et dans les relances', async () => {
    const a = await t.artisan();
    const fac = await facture(a, 'f1', null, { date: jour(-10), dueDate: jour(-10), passage: { nom: 'M. Slim Gargouri', matricule: '' } });
    await t.regler(a, 'f1', 19);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/compta', { ...IPHONE, largeur: 1440, hauteur: 900, doigt: false });
    // Le mois de la facture, dans le journal des ventes, puis les encaissements : le nom tapé sur la pièce, jamais une case vide.
    await ouvrirLivre(p, 'ventes', jour(-10));
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 15_000 }).toContain(fac);
    const rangs = p.locator('#view tr').filter({ hasText: fac });
    expect(await rangs.count()).toBeGreaterThan(0);
    for (const r of await rangs.allInnerTexts()) expect(net(r)).toContain('M. Slim Gargouri');
    await t.aller(p, '#/stats', /Statistiques/);
    await p.locator('#s-year').selectOption(jour(-10).slice(0, 4)); // (1.390.480) les dix premiers jours de janvier, sa facture est de l'année d'avant
    await expect.poll(async () => net(await p.locator('#s-clients').innerText().catch(() => '')), { timeout: 10_000 }).toContain('M. Slim Gargouri');
    expect(net(await p.locator('#s-clients').innerText())).not.toContain('Vente au comptoir');
    await t.aller(p, '#/relances', /Relances/);
    await expect.poll(async () => net(await p.locator('#r-wrap').innerText()), { timeout: 10_000 }).toContain('M. Slim Gargouri');
    // Il n'a pas de fiche : la ligne le dit au lieu d'offrir un canal, et sa facture aussi, au lieu de « Choisis un client » sur une pièce émise.
    expect(net(await p.locator('#r-jour tr[data-groupe]').innerText())).toContain('client de passage : ni téléphone ni e-mail');
    expect(await p.locator('#r-jour [data-rel-client], #r-jour [data-completer]').count()).toBe(0);
    await t.aller(p, '#/factures', /Factures/);
    await p.locator('#list-wrap tr[data-id=f1] [data-rowmenu]').click();
    await p.locator('.row-menu').getByText('Relancer', { exact: true }).click();
    await expect.poll(async () => net(await p.locator('#toast').innerText()), { timeout: 5_000 }).toContain('M. Slim Gargouri est un client de passage : sa facture n\'a ni adresse ni téléphone.');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});

