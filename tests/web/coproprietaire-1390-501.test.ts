// Deux propriétaires, et le même accueil pour qui met l'entreprise en place (1.390.501, docs/equipe.md E10 et E11 ; Skander, 30/12/2026 : « mon père m'a mis en
// administrateur […] on n'a pas le même écran […] j'ai fait ne plus afficher et là c'est vide […] il faut que j'aie exactement ce qu'un propriétaire a »).
//   - un administrateur a l'accueil du propriétaire : les mêmes premiers pas, sauf « Invite ton comptable », qu'il ne peut pas faire ; rien n'y laisse une page vide ;
//   - un propriétaire nomme un copropriétaire d'un geste : les mêmes écrans, les mêmes droits ; le plus ancien peut lui reprendre la propriété, jamais l'inverse ;
//   - chacun renonce à la sienne tant qu'il en reste un autre.
import { describe, expect, it } from 'vitest';
import { atelier, net } from './atelier-ventes.ts';

process.env.SKANFACT_A_VENIR = 'caisse,efacture,paiement';
const a = atelier('coproprietaire-1390-501');
const TEL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
// L'histoire vraie : le père ouvre l'entreprise, et y met son fils administrateur.
async function pereEtFils() {
  const pere = await a.personne('Mourad'), fils = await a.personne('Sami');
  const ent = String((await a.api('POST', '/entreprises', pere.jeton, { raisonSociale: 'Atelier du Lac' })).corps.id);
  await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [fils.email, ent, ['administrateur']]);
  const membre = async (email: string) => String((await a.admin.query('select m.id from socle.membre m join socle.utilisateur u on u.id = m.utilisateur where m.entreprise = $1 and u.email = lower($2)', [ent, email])).rows[0].id);
  return { pere, fils, ent, mPere: await membre(pere.email), mFils: await membre(fils.email) };
}

describe('le même accueil pour qui met l\'entreprise en place (1.390.501)', () => {
  it('un administrateur a l\'accueil du propriétaire ; rien ne le laisse devant une page vide', async () => {
    const { pere, fils, ent } = await pereEtFils();
    const P = await a.ouvrir(pere.jeton, ent, '#/dashboard'), F = await a.ouvrir(fils.jeton, ent, '#/dashboard', { deviceScaleFactor: 2 });
    const pas = async (p: typeof F.p) => { await p.locator('.pp-list li').first().waitFor({ timeout: 20_000 }); return (await p.locator('.pp-list li .pp-txt strong').allInnerTexts()).map((x) => net(x).replace(/ (À faire maintenant|Facultatif|Recommandé|facultatif)$/, '')); };
    const [duPere, duFils] = [await pas(P.p), await pas(F.p)];
    expect(duPere).toContain('Invite ton comptable');
    expect(duFils).toEqual(duPere.filter((x) => x !== 'Invite ton comptable'));
    // La même porte, la même phrase en tête.
    expect(net(await F.p.locator('#view .a-phrase').innerText())).toBe(net(await P.p.locator('#view .a-phrase').innerText()));
    expect(await F.p.locator('#pp-decouvrir').count()).toBe(1);
    expect(await F.p.locator('#accueil-role').count()).toBe(0);
    await F.photo('fils-accueil');
    // Il répond à la porte : elle se ferme pour les deux (la même entreprise), et les premiers pas restent.
    await F.p.locator('#pp-plus-tard').click();
    await expect.poll(() => F.p.locator('#pp-decouvrir').count()).toBe(0);
    expect((await pas(F.p)).length).toBe(duFils.length);
    await expect.poll(async () => ((await a.api('GET', `/entreprises/${ent}/dossier-v10`, pere.jeton)).corps.objets as { collection: string; cle: string; contenu: { accueilVu?: boolean } }[])
      .find((o) => o.collection === '_racine' && o.cle === 'company')?.contenu.accueilVu).toBe(true);
    // Qui avait masqué l'ancienne carte (« Ne plus afficher ») retrouve ses premiers pas.
    await F.p.evaluate((e) => { const v = JSON.parse(localStorage.getItem('skanfact.visites') ?? '{}'); localStorage.setItem('skanfact.visites', JSON.stringify({ ...v, accueilLu: [e] })); }, ent);
    await F.p.reload();
    expect((await pas(F.p)).length).toBe(duFils.length);
    expect([...P.erreurs, ...F.erreurs]).toEqual([]);
  }, 90_000);
});

describe('l\'accueil n\'est jamais une page vide (1.390.501)', () => {
  it('l\'entreprise d\'essai, vidée de ses clients d\'exemple, dit la suite', async () => {
    const qui = await a.personne('ines'), e = await a.entreprise(qui.jeton);
    await a.admin.query(`delete from socle.dossier_v10 where entreprise = $1 and collection = 'clients'`, [e.ent]);
    const { p, erreurs } = await a.ouvrir(qui.jeton, e.ent, '#/dashboard');
    await p.locator('#a-debut').waitFor({ timeout: 20_000 });
    expect(net(await p.locator('#a-debut').innerText())).toMatch(/^Et maintenant Aucun client et aucun document pour l'instant\. La suite tient en un geste :/);
    await p.locator('#start-devis').click();
    await p.locator('#lines, #ed-ajout').first().waitFor({ timeout: 20_000 });
    expect(erreurs).toEqual([]);
  }, 60_000);
});

describe('deux propriétaires, à l\'écran (1.390.501)', () => {
  it('le propriétaire nomme un copropriétaire d\'un geste ; il lui reprend la propriété, jamais l\'inverse', async () => {
    const { pere, fils, ent, mPere, mFils } = await pereEtFils();
    const P = await a.ouvrir(pere.jeton, ent, '#/parametres/equipe', { deviceScaleFactor: 2 }), p = P.p;
    const ligne = (page: typeof p, email: string) => page.locator('#eqp-membres .eqp-ligne').filter({ hasText: email.split('@')[0] ?? email });
    const roles = async (page: typeof p, email: string) => net(await ligne(page, email).locator('.eqp-roles').innerText());
    // Rien ne se recouvre dans une ligne, et un nom tient sur la sienne : « Lui reprendre la propriété… » en entier passait sur la pastille du rôle, et cassait le nom
    // lettre à lettre au téléphone.
    const rangees = (page: typeof p) => page.locator('#eqp-membres .eqp-ligne').evaluateAll((l) => l.map((x) => {
      const r = (s: string) => x.querySelector(s)?.getBoundingClientRect(), [role, bouton, nom] = [r('.eqp-role'), r('[data-rowmenu]'), r('.eqp-nom b')];
      return { separes: !role || !bouton || role.right <= bouton.left || bouton.right <= role.left || role.bottom <= bouton.top || bouton.bottom <= role.top, uneLigne: (nom?.height ?? 99) < 30 };
    }));
    const BIEN = { separes: true, uneLigne: true };
    await ligne(p, fils.email).waitFor({ timeout: 20_000 });
    expect([await roles(p, pere.email), await roles(p, fils.email)]).toEqual(['Propriétaire', 'Administrateur']);
    // Seul propriétaire : sa ligne n'a pas de menu, et rien ne parle de partage.
    expect(await ligne(p, pere.email).locator('[data-rowmenu]').count()).toBe(0);
    expect(await p.locator('#eqp-deux').count()).toBe(0);

    await ligne(p, fils.email).locator('[data-rowmenu]').click();
    await p.locator('.row-menu').waitFor();
    // Chaque geste a son dessin (une icône inconnue du menu laisse un carré vide), et les lignes ont la même hauteur, avec ou sans menu.
    expect(await p.locator('.row-menu button svg').evaluateAll((l) => l.map((x) => x.childElementCount > 0))).toEqual([true, true, true, true]);
    const hauteurs = await p.locator('#eqp-membres .eqp-ligne').evaluateAll((l) => l.map((x) => x.getBoundingClientRect().height));
    expect(Math.abs((hauteurs[0] ?? 0) - (hauteurs[1] ?? 99))).toBeLessThan(8);
    await P.photo('pere-menu');
    expect(net(await p.locator('.row-menu').innerText())).toContain('Nommer copropriétaire… Les mêmes écrans et les mêmes droits que toi');
    await p.locator('.row-menu').getByText('Nommer copropriétaire…').click();
    const question = p.locator('#modal-root .modal').last();
    await question.waitFor();
    await P.photo('pere-question');
    expect(net(await question.innerText())).toMatch(/^Partager la propriété avec Sami.* \? Sami.* aura les mêmes écrans et les mêmes droits que toi dans Atelier du Lac : l'abonnement, le comptable et l'équipe compris\. Tu pourras lui reprendre la propriété ; l'inverse n'est pas possible\./);
    await question.getByRole('button', { name: 'Nommer copropriétaire', exact: true }).click();
    await expect.poll(() => P.toast()).toMatch(/partage la propriété avec toi/);
    await expect.poll(() => roles(p, fils.email)).toBe('Copropriétaire');
    expect(await roles(p, pere.email)).toBe('Propriétaire');
    expect(net(await p.locator('#eqp-deux').innerText())).toMatch(/^Tu partages la propriété avec Sami.* : les mêmes écrans, les mêmes droits\. Tu peux la reprendre à tout moment ; l'inverse n'est pas possible\.$/);
    expect(await rangees(p)).toEqual([BIEN, BIEN]);
    await P.photo('pere-deux');

    // Le fils, sur son téléphone : tout ce que son père a, l'invitation du comptable comprise ; et il lit qui peut lui reprendre la propriété.
    const F = await a.ouvrir(fils.jeton, ent, '#/dashboard', TEL), f = F.p;
    await f.locator('.pp-list li').first().waitFor({ timeout: 20_000 });
    expect(net(await f.locator('.pp-list').innerText())).toContain('Invite ton comptable');
    await F.photo('fils-copro-accueil');
    await F.aller('#/parametres/equipe');
    await ligne(f, pere.email).waitFor({ timeout: 20_000 });
    expect([await roles(f, pere.email), await roles(f, fils.email)]).toEqual(['Propriétaire', 'Copropriétaire']);
    expect(await ligne(f, pere.email).locator('[data-rowmenu]').count()).toBe(0);
    expect(net(await f.locator('#eqp-deux').innerText())).toMatch(/Mourad.* peut te la reprendre ; l'inverse n'est pas possible\.$/);
    expect(await f.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    expect(await rangees(f)).toEqual([BIEN, BIEN]);
    // Le nom et l'adresse ont la ligne entière, à côté d'un bouton ou pas : « Renoncer… » les serrait sur quatre lignes.
    // Et la pastille du rôle garde sa taille : le bouton passe à la ligne plutôt que de la serrer.
    for (const width of [390, 360, 320]) {
      await f.setViewportSize({ width, height: 844 });
      const [reste, serrees] = await f.locator('#eqp-membres').evaluate((ul) => [
        [...ul.querySelectorAll('.eqp-ligne')].map((x) => x.getBoundingClientRect().right - (x.querySelector('.eqp-qui')?.getBoundingClientRect().right ?? 0)),
        [...ul.querySelectorAll('.eqp-role')].filter((x) => { const r = document.createRange(); r.selectNodeContents(x); return x.getBoundingClientRect().right - r.getBoundingClientRect().right < 8; }).map((x) => x.textContent),
      ] as const);
      expect(Math.max(...reste), `à ${width}`).toBeLessThan(20);
      expect(serrees, `à ${width}`).toEqual([]);
      expect(await rangees(f), `à ${width}`).toEqual([BIEN, BIEN]);
    }
    await f.setViewportSize({ width: 390, height: 844 });
    await f.locator('#eqp-deux').scrollIntoViewIfNeeded();
    await F.photo('fils-copro-equipe');

    // Le père la lui reprend : il redevient administrateur.
    await ligne(p, fils.email).getByRole('button', { name: 'Lui reprendre la propriété…', exact: true }).click();
    const reprise = p.locator('#modal-root .modal').last();
    await reprise.waitFor();
    expect(net(await reprise.innerText())).toMatch(/^Reprendre la propriété à Sami.* \? Dans Atelier du Lac, Sami.* redevient administrateur : tout lui reste ouvert, sauf l'abonnement, le choix du comptable et la propriété\./);
    await P.photo('pere-reprendre');
    await reprise.getByRole('button', { name: 'Reprendre la propriété', exact: true }).click();
    await expect.poll(() => roles(p, fils.email)).toBe('Administrateur');
    expect(await p.locator('#eqp-deux').count()).toBe(0);
    expect((await a.admin.query('select id, roles from socle.membre where entreprise = $1 order by depuis', [ent])).rows).toEqual([{ id: mPere, roles: ['proprietaire'] }, { id: mFils, roles: ['administrateur'] }]);
    expect([...P.erreurs, ...F.erreurs]).toEqual([]);
  }, 120_000);

  it('un copropriétaire renonce à la propriété, et sa page se rouvre avec les droits d\'un administrateur', async () => {
    const { pere, fils, ent, mFils } = await pereEtFils();
    expect((await a.api('POST', `/entreprises/${ent}/membres/${mFils}/proprietaire`, pere.jeton)).statut).toBe(200);
    const F = await a.ouvrir(fils.jeton, ent, '#/parametres/equipe'), f = F.p;
    const moi = f.locator('#eqp-membres .eqp-ligne').filter({ hasText: 'toi' });
    await moi.waitFor({ timeout: 20_000 });
    await moi.getByRole('button', { name: 'Renoncer à la propriété…', exact: true }).click();
    const question = f.locator('#modal-root .modal').last();
    expect(net(await question.innerText())).toMatch(/Dans Atelier du Lac, tu deviens administrateur : tu gardes tout, sauf l'abonnement, le choix du comptable et la propriété\. Pour la retrouver, il faudra que Mourad.* te nomme de nouveau\./);
    await question.getByRole('button', { name: 'Renoncer à la propriété', exact: true }).click();
    await expect.poll(async () => net(await moi.locator('.eqp-roles').innerText().catch(() => '')), { timeout: 20_000 }).toBe('Administrateur');
    expect(await moi.locator('[data-rowmenu]').count()).toBe(0);
    expect(await f.locator('#b-inviter-comptable').count()).toBe(0);
    expect(F.erreurs).toEqual([]);
  }, 90_000);
});
