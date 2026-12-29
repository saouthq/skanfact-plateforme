// L'administrateur invité (1.390.455, remarque de Skander du 27/12/2026 : « je me suis invité et j'ai cet écran d'accueil, même si je
// suis administrateur ») : l'accueil lui dit ce qu'il peut faire au lieu de le renvoyer à « un administrateur », et « À faire »
// repliée montre comment se rouvrir. Le lien d'invitation, lui, se joue dans `entree.test.ts`.
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('administrateur-invite-1390-455');
// Une entreprise de la gérante, où l'autre entre avec son rôle.
const invite = async (jeton: string, email: string, role: string, objets: [string, Obj][] = []) => {
  const e = await a.entreprise(jeton, { objets });
  await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [email, e.ent, [role]]);
  return e;
};
const devisOublie = (id: string): Obj => ({ id, type: 'devis', number: `DEV-${id}`, status: 'envoyé', date: jourDe(-60), dueDate: jourDe(-30), clientId: 'c1', subject: 'Aménagement', lines: [{ label: 'Travaux', description: '', qty: 1, unit: '', unitPrice: 1000, vatRate: 19 }],
  discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0, regime: '', history: [] });

describe('l\'administrateur invité (1.390.455)', () => {
  it('l\'accueil lui dit qu\'il met l\'entreprise en place, avec les pages pour le faire ; masqué, il l\'est pour cette entreprise seulement', async () => {
    const gerante = await a.personne('gerante'), lui = await a.personne('administrateur');
    const [e, autre] = [await invite(gerante.jeton, lui.email, 'administrateur'), await invite((await a.personne('gerant')).jeton, lui.email, 'administrateur')];
    const { p, erreurs, photo, aller } = await a.ouvrir(lui.jeton, e.ent, '#/dashboard', { deviceScaleFactor: 2 });
    const bloc = p.locator('#accueil-role');
    await bloc.waitFor({ timeout: 20_000 });
    await photo('accueil');
    const lu = net(await bloc.innerText());
    expect(lu).toContain('Tu y es Administrateur : tu peux mettre l\'entreprise en place comme son propriétaire');
    expect(lu).not.toContain('Le propriétaire ou un administrateur');
    expect(await bloc.locator('a.btn').evaluateAll((l) => l.map((x) => getComputedStyle(x).textDecorationLine))).toEqual(['none', 'none', 'none']);
    // Le premier titre du menu n'est pas pris dans l'effacement du haut (dix points, neuf à l'échelle de la page), ni la recherche recouverte.
    const m = await p.evaluate(() => { const r = (s: string) => (document.querySelector(s) as HTMLElement).getBoundingClientRect(); return { milieu: r('#barre .barre-milieu').top, titre: r('#barre .barre-milieu .groupe-titre').top, champ: r('#barre .champ-barre').bottom }; });
    expect(m.titre - m.milieu).toBeGreaterThanOrEqual(9);
    expect(m.milieu).toBeGreaterThanOrEqual(m.champ);
    // Trois portes, et chacune ouvre sa page.
    for (const [nom, page] of [['La fiche de l\'entreprise', 'entreprise'], ['L\'équipe', 'equipe'], ['Tous les réglages', 'accueil']] as const) {
      await bloc.getByRole('link', { name: nom, exact: true }).click();
      await expect.poll(() => p.locator('#view .rn[aria-selected="true"]').getAttribute('data-tab').catch(() => ''), { timeout: 15_000 }).toBe(page);
      await aller('#/dashboard');
      await bloc.waitFor();
    }
    await bloc.getByRole('button', { name: 'Ne plus afficher', exact: true }).click();
    await expect.poll(() => bloc.count()).toBe(0);
    await aller('#/clients');
    await aller('#/dashboard');
    await p.locator('#a-bonjour').waitFor();
    expect(await bloc.count()).toBe(0);
    // Ce qu'on a masqué chez l'une se lit encore chez l'autre.
    expect(await p.evaluate(() => (JSON.parse(localStorage.getItem('skanfact.visites') ?? '{}') as { accueilLu?: string[] }).accueilLu)).toEqual([e.ent]);
    expect(autre.ent).not.toBe(e.ent);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('un vendeur invité garde l\'accueil de son rôle : ses pages, et qui met l\'entreprise en place', async () => {
    const gerante = await a.personne('gerante'), lui = await a.personne('magasinier');
    const e = await invite(gerante.jeton, lui.email, 'magasinier');
    const { p, erreurs } = await a.ouvrir(lui.jeton, e.ent, '#/dashboard');
    const lu = net(await p.locator('#accueil-role').innerText());
    expect(lu).toContain('Tu y es Magasinier : ce rôle t\'ouvre');
    expect(lu).toContain('Le propriétaire ou un administrateur met l\'entreprise en place');
    expect(await p.locator('#accueil-role-lu').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('« À faire » repliée dit combien de choses attendent, et « Afficher » les montre ; le repli vaut pour cette entreprise', async () => {
    const gerante = await a.personne('gerante');
    // Un devis accepté attend sa facture quel que soit le jour : sans lui, passé le 28 (plus de déclaration à venir), rien ne pressait et la phrase du haut le disait.
    const objets = (n: number): [string, Obj][] => [['clients', { id: 'c1', name: 'Hôtel Le Golfe' }], ...Array.from({ length: n }, (_, i): [string, Obj] => ['documents', devisOublie(`d${i + 1}`)]), ['documents', { ...devisOublie('ok'), status: 'accepté' }]];
    const [e, autre] = [await a.entreprise(gerante.jeton, { objets: objets(1) }), await invite((await a.personne('voisine')).jeton, gerante.email, 'administrateur', objets(1))];
    const { p, cx, erreurs, photo } = await a.ouvrir(gerante.jeton, e.ent, '#/dashboard', { deviceScaleFactor: 2 });
    const carte = p.locator('.panel.todo.a-faire');
    await carte.waitFor({ timeout: 20_000 });
    const lignes = () => carte.locator('#todo-list li:not(.af-gt):visible').count(), n = await lignes();
    expect(n).toBeGreaterThan(0);
    const mots = n > 1 ? `${n} choses, la plus urgente d'abord` : '1 chose';
    expect(net(await carte.locator('#todo-ordre').innerText())).toBe(mots);
    // Repliée d'un clic sur le titre : ce qui attend se compte une fois, et un bouton le montre.
    await carte.getByRole('button', { name: 'À faire', exact: true }).click();
    expect(await lignes()).toBe(0);
    const reste = net(await carte.locator('.todo-sum span').innerText());
    expect(net(await carte.innerText())).toMatch(new RegExp(`^À faire (i )?${reste} Afficher$`));
    expect(reste.split(', ').reduce((t, x) => t + parseInt(x, 10), 0)).toBe(n);
    // Les mots et le compte de la phrase du haut, qui ne dit que ce qui presse.
    const haut = net(await p.locator('.a-phrase').innerText());
    expect(haut).toMatch(/\d+ gestes? t'attend(ent)?\./);
    expect(reste.split(', ').filter((x) => !x.endsWith('quand tu peux')).join(', ') + '.').toBe(/\d+ (?:choses? coûte|gestes? t'attend).*$/.exec(haut)?.[0]);
    await photo('replie');
    // Une autre entreprise, dans le même navigateur : sa liste est ouverte.
    const q = await cx.newPage();
    await q.goto(`${a.adresse()}/v10/?e=${autre.ent}#/dashboard`);
    await q.locator('.panel.todo.a-faire').waitFor({ timeout: 20_000 });
    expect(await q.locator('.panel.todo.a-faire #todo-toggle').getAttribute('aria-expanded')).toBe('true');
    await q.close();
    // Rouverte la page, la liste est restée repliée ; « Afficher » la déplie. Au téléphone aussi, où le titre n'est pas montré.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.reload();
    await carte.waitFor({ timeout: 20_000 });
    expect(await lignes()).toBe(0);
    await photo('replie-telephone');
    const afficher = carte.getByRole('button', { name: 'Afficher', exact: true });
    expect((await afficher.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(36);
    await afficher.click();
    await expect.poll(lignes).toBeGreaterThan(0);
    expect(await afficher.isVisible()).toBe(false);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('une longue liste, repliée puis dépliée, offre encore « Voir les autres »', async () => {
    const { p } = await (async () => {
      const g = await a.personne('gerante');
      const e = await a.entreprise(g.jeton, { societe: { matricule: '', address: '', rib: '' }, objets: [['clients', { id: 'c1', name: 'Hôtel Le Golfe' }], ['documents', devisOublie('d1')], ['documents', { ...devisOublie('d2'), status: 'accepté' }],
        ['suppliers', { id: 'f1', name: 'Comptoir du Lac' }], ['purchases', { id: 'h1', kind: 'facture', nature: 'marchandise', supplierId: 'f1', number: 'CL-7', date: jourDe(-50), dueDate: jourDe(-20), lines: [{ label: 'Peinture', qty: 2, unitPrice: 100, vatRate: 19 }], payments: [], currency: 'DT' }],
        ['items', { id: 'i1', label: 'Peinture', stockable: true, stockMin: 5, unitPrice: 20, vatRate: 19 }],
        // Un contrat à facturer : la liste compte plus de trois choses, même après le 28, quand aucune déclaration n'approche.
        ['recurring', { id: 'r1', clientId: 'c1', active: true, every: 'mois', day: 1, nextDate: jourDe(-2), subject: 'Entretien', lines: [{ label: 'Entretien', description: '', qty: 1, unit: '', unitPrice: 80, vatRate: 19 }], currency: 'DT', discountRate: 0, withholdingRate: 0 }]] });
      return a.ouvrir(g.jeton, e.ent, '#/dashboard', { viewport: { width: 390, height: 844 } });
    })();
    const carte = p.locator('.panel.todo.a-faire');
    await carte.waitFor({ timeout: 20_000 });
    const plus = carte.locator('#todo-more');
    // Plus de trois choses attendent : au téléphone, les suivantes sont derrière ce bouton.
    await expect.poll(() => plus.isVisible()).toBe(true);
    // Repliée à la lecture de la page, puis « Afficher » : le bouton des suivantes revient avec la liste.
    await p.evaluate(() => { localStorage.setItem(`skanfact.todoOpen.${new URLSearchParams(location.search).get('e') ?? ''}`, 'false'); });
    await p.reload();
    await carte.getByRole('button', { name: 'Afficher', exact: true }).click();
    expect(await plus.isVisible()).toBe(true);
    const avant = await carte.locator('#todo-list li:not(.af-gt):visible').count();
    await plus.click();
    expect(await carte.locator('#todo-list li:not(.af-gt):visible').count()).toBeGreaterThan(avant);
  }, 60_000);
});
