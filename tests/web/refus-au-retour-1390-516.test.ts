// (01/01/2027 ; docs/hors-ligne.md, H21) Ce qui attendait le réseau est refusé au retour : le comptable a clos le mois entre-temps. Mesuré avant : tout repartait
// d'un bloc, un seul refus retenait le reste, et l'application ne s'ouvrait plus du tout sur cet appareil. Ce qui est tenu, à l'écran ET au serveur :
//   - l'application s'ouvre, le reste est enregistré, et ce qui n'est pas passé se lit avec sa raison ; il reste gardé sur ce poste, se réessaie, s'abandonne ;
//   - la page déjà ouverte le dit sans revenir à la charge, et garde ce qu'on y ajoute ;
//   - une panne du serveur n'est pas un refus : la page s'ouvre sur ce qui attend, et il part tout seul ;
//   - ce qu'un autre a créé pendant ce temps reste, même si l'application se ferme au milieu d'une réunion.
import path from 'node:path';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, enc, jourDe, net } from './atelier-ventes.ts';

// Comme en production : la caisse n'est pas encore ouverte.
process.env.SKANFACT_A_VENIR = 'caisse';
type Objet = Record<string, unknown>;
type Fenetre = {
  __data: Record<string, (Objet & { id: string; name?: string })[]>; __enregistrerMaintenant: () => Promise<unknown>;
  SkanPoste: { lireAttente: (id: string) => Promise<{ contenu: { data: Fenetre['__data'] } } | null>; lireCopie: (id: string) => Promise<unknown> };
};
const a = atelier('refus-retour');
const TELEPHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
// Un jour de l'an dernier, et la période close jusqu'à la fin de son mois.
const JOUR = `${Number(jourDe(0).slice(0, 4)) - 1}-10-14`, CLOS = `${JOUR.slice(0, 7)}-31`;
const CONGE = { id: 'cg1', employeeId: 'e1', kind: 'conges', from: JOUR, to: JOUR, paid: null, note: '' };
const RAISON = `Les congés : ce que tu enregistres touche le 14/10/${JOUR.slice(0, 4)}, dans la période close jusqu'au 31/10/${JOUR.slice(0, 4)}.`;

describe('ce qui attendait le réseau, refusé au retour (01/01/2027)', () => {
  // Une entreprise avec un salarié, et l'appareil de la personne (« mon ordinateur » : il garde).
  const monter = async (nom: string, appareil: object = {}) => {
    const qui = await a.personne(nom);
    const e = await a.entreprise(qui.jeton, { objets: [['clients', { id: 'c1', name: 'Boulangerie du Lac', phone: '71 000 001', city: 'Tunis' }], ['employees', { id: 'e1', name: 'Hédi Trabelsi', hireDate: '2020-01-01', grossSalary: 1200 }]] });
    const premiere = await a.visiteur(appareil), cx = premiere.context(), erreurs: string[] = [];
    await cx.addInitScript(([j, ent]) => {
      if (!location.protocol.startsWith('http')) return;
      localStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', '{"proposer":false}'); sessionStorage.setItem('skanfact.essai_tel_quel', ent);
    }, [qui.jeton, e.ent] as const);
    cx.on('page', (p) => p.on('pageerror', (x) => erreurs.push(x.message)));
    await premiere.close();
    const poser = async (...changements: [string, Objet & { id: string }, number | null][]) => expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, qui.jeton,
      { changements: changements.map(([collection, x, revision], i) => ({ collection, cle: x.id, rang: 20 + i, revision, contenu: enc(x) })) })).statut).toBe(200);
    // La période close (ou rouverte, '') par le comptable.
    const clore = async (jusqua: string) => {
      const revision = (await e.objet('_racine', 'closedUntil') as { revision?: number } | undefined)?.revision ?? null;
      expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, qui.jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision, contenu: jusqua }] })).statut).toBe(200);
    };
    const auServeur = async () => (await e.lire()).filter((o) => ['clients', 'leaves'].includes(o.collection) && !String((o.contenu as Objet).name ?? '').includes('(exemple)'))
      .map((o) => String((o.contenu as Objet).name ?? 'congé')).sort();
    const ouvrir = async (hash = '#/clients') => {
      const p = await cx.newPage();
      await p.goto(`${a.adresse()}/v10/?e=${e.ent}${hash}`);
      await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
      return p;
    };
    const gardee = (p: Page) => expect.poll(() => p.evaluate(async (ent) => !!navigator.serviceWorker.controller && !!(await (window as unknown as Fenetre).SkanPoste.lireCopie(ent)), e.ent), { timeout: 20_000 }).toBe(true);
    // Sans réseau : un client, et un congé que le comptable ne laissera plus entrer.
    const sansReseau = async (p: Page, objets: [string, Objet][]) => {
      await cx.setOffline(true);
      await p.evaluate(async (l) => {
        const w = window as unknown as Fenetre;
        for (const [liste, x] of l) (w.__data[liste] ??= []).push(x as never);
        await w.__enregistrerMaintenant();
      }, objets);
      expect(await attente(p)).toBe(true);
    };
    const attente = (p: Page, cle = '') => p.evaluate(async (k) => !!(await (window as unknown as Fenetre).SkanPoste.lireAttente(k)), `${e.ent}${cle}`);
    return { ...e, jeton: qui.jeton, cx, erreurs, poser, clore, auServeur, ouvrir, gardee, sansReseau, attente };
  };
  // Une page qu'on ferme sans réseau : fermée telle quelle, le navigateur d'essai lui rend le réseau un instant, et ce qui attend part.
  const fermer = async (p: Page) => { await p.goto('about:blank'); await p.close(); };
  const bandeau = async (p: Page) => net(await p.locator('#poste-bandeau:not([hidden])').innerText({ timeout: 500 }).catch(() => ''));
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const aLEcran = (p: Page) => p.evaluate(() => ((window as unknown as Fenetre).__data.clients ?? []).map((c) => c.name).filter((n) => !String(n).includes('(exemple)')));

  it('le mois clos entre-temps : l\'application s\'ouvre, le reste est enregistré, et ce qui n\'est pas passé se lit, se réessaie, puis passe', async () => {
    const m = await monter('refus-clos', TELEPHONE);
    const avant = await m.ouvrir();
    await m.gardee(avant);
    await m.sansReseau(avant, [['leaves', CONGE], ['clients', { id: 'c2', name: 'Épicerie de la Gare' }]]);
    await fermer(avant);
    await m.clore(CLOS);
    await m.poser(['clients', { id: 'c7', name: 'Pâtisserie Nour' }, null]);
    await m.cx.setOffline(false);
    const p = await m.ouvrir();
    await expect.poll(() => bandeau(p)).toBe('Le réseau est revenu : ton changement fait hors ligne est enregistré. Un changement fait hors ligne n\'est pas enregistré. Il reste gardé sur ce poste. Voir');
    expect(await m.auServeur()).toEqual(['Boulangerie du Lac', 'Pâtisserie Nour', 'Épicerie de la Gare'].sort());
    expect((await aLEcran(p)).sort()).toEqual(['Boulangerie du Lac', 'Pâtisserie Nour', 'Épicerie de la Gare'].sort());
    expect([await m.attente(p), await m.attente(p, '#refuses')]).toEqual([false, true]);
    await p.locator('#poste-retenus').click();
    await expect.poll(async () => net(await fenetre(p).innerText())).toContain(`Un changement n'est pas enregistré Fait sans réseau, il reste gardé sur ce poste. Tout le reste est enregistré. Congé « Hédi Trabelsi » ajouté ${RAISON} Rouvre la période`);
    expect(net(await fenetre(p).innerText())).not.toMatch(/rien n'a été enregistré|recharge la page/i);
    await p.screenshot({ path: path.join(import.meta.dirname, '../../dist/photos/refus-au-retour-1.png') });
    // La période est toujours close : réessayer ne change rien, et le dit.
    await fenetre(p).locator('#rf-reessayer').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toBe('Le serveur refuse toujours.');
    await expect.poll(async () => net(await fenetre(p).innerText())).toContain('Congé « Hédi Trabelsi » ajouté');
    // Fermée, elle revient à l'ouverture suivante ; la période rouverte, le congé passe, et entre dans la page.
    await p.close();
    await m.clore('');
    const q = await m.ouvrir();
    await expect.poll(() => bandeau(q)).toBe('Un changement fait hors ligne n\'est pas enregistré. Il reste gardé sur ce poste. Voir');
    await q.locator('#poste-retenus').click();
    await fenetre(q).locator('#rf-reessayer').click();
    await expect.poll(async () => net(await q.locator('#toast').innerText())).toBe('C\'est enregistré.');
    expect(await m.auServeur()).toContain('congé');
    await expect.poll(() => q.evaluate(() => ((window as unknown as Fenetre).__data.leaves || []).map((x) => x.id)), { timeout: 15_000 }).toEqual(['cg1']);
    expect(await m.attente(q, '#refuses')).toBe(false);
    await q.close();
    const r = await m.ouvrir();
    await r.waitForTimeout(800);
    expect([await bandeau(r), m.erreurs]).toEqual(['', []]);
  }, 180_000);

  it('abandonné, ce qui n\'est pas passé s\'efface de ce poste, et le dossier reste comme il est', async () => {
    const m = await monter('refus-abandon');
    const avant = await m.ouvrir();
    await m.gardee(avant);
    await m.sansReseau(avant, [['leaves', CONGE]]);
    await fermer(avant);
    await m.clore(CLOS);
    await m.cx.setOffline(false);
    const p = await m.ouvrir();
    // Rien d'autre n'attendait : rien n'est dit « enregistré ».
    await expect.poll(() => bandeau(p)).toBe('Un changement fait hors ligne n\'est pas enregistré. Il reste gardé sur ce poste. Voir');
    await p.locator('#poste-retenus').click();
    await fenetre(p).locator('#rf-abandonner').click();
    expect(net(await fenetre(p).innerText())).toContain('Abandonner ce changement ? Il s\'efface de ce poste, et ne pourra plus être enregistré.');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toBe('Changement abandonné.');
    expect([await m.attente(p), await m.attente(p, '#refuses'), await p.locator('#modal-root .modal').count()]).toEqual([false, false, 0]);
    await p.close();
    const q = await m.ouvrir();
    await q.waitForTimeout(800);
    expect([await bandeau(q), await m.auServeur(), m.erreurs]).toEqual(['', ['Boulangerie du Lac'], []]);
  }, 120_000);

  it('la page restée ouverte le dit une fois, garde ce qu\'on y ajoute, et se rouvre pour trier', async () => {
    const m = await monter('refus-ouverte');
    const p = await m.ouvrir();
    await m.gardee(p);
    await m.sansReseau(p, [['leaves', CONGE]]);
    await m.clore(CLOS);
    // L'application repart d'elle-même, au retour puis une seconde fois : pas de fenêtre pour ce que personne n'a demandé. Lire la page compte comme un geste
    // pendant cinq secondes : on attend qu'il soit passé, et on suit les envois du côté du réseau.
    let refuses = 0;
    m.cx.on('response', (r) => { if (r.request().method() === 'POST' && r.url().endsWith('/dossier-v10') && r.status() === 403) refuses++; });
    await p.evaluate(() => { setTimeout(() => { void (window as unknown as Fenetre).__enregistrerMaintenant(); }, 9_000); });
    await p.waitForTimeout(6_000);
    await m.cx.setOffline(false);
    await expect.poll(() => refuses, { timeout: 10_000, interval: 100 }).toBe(2);
    await p.waitForTimeout(500);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect(await bandeau(p)).toBe('Un changement fait hors ligne n\'est pas enregistré. Il reste gardé sur ce poste. Voir');
    // Un geste, lui, a sa réponse ; et ce qu'il ajoute est gardé aussi.
    await p.locator('#view').getByRole('button', { name: 'Nouveau client', exact: true }).click();
    await fenetre(p).locator('input[name=name]').fill('Café du Port');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => net(await fenetre(p).innerText().catch(() => '')), { timeout: 10_000 }).toContain('Ce que tu vois à l\'écran est gardé sur ce poste : rien n\'est perdu. Recharge la page : ce que le serveur accepte s\'enregistre, et le reste te sera montré.');
    expect(await p.evaluate(async (ent) => ((await (window as unknown as Fenetre).SkanPoste.lireAttente(ent))?.contenu.data.clients ?? []).map((c) => c.name), m.ent)).toContain('Café du Port');
    await fenetre(p).locator('#recharger-echec').click();
    await expect.poll(() => bandeau(p), { timeout: 20_000 }).toBe('Le réseau est revenu : ton changement fait hors ligne est enregistré. Un changement fait hors ligne n\'est pas enregistré. Il reste gardé sur ce poste. Voir');
    expect(await m.auServeur()).toEqual(['Boulangerie du Lac', 'Café du Port']);
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('« Voir », sur la page restée ouverte, la rouvre et montre la raison tout de suite ; vingt-deux d\'un coup se lisent, et la période rouverte en partie, le reste le dit', async () => {
    const m = await monter('refus-voir');
    const p = await m.ouvrir();
    await m.gardee(p);
    const an = JOUR.slice(0, 4), conge = (id: string, jour: string): [string, Objet] => ['leaves', { ...CONGE, id, from: jour, to: jour }];
    await m.sansReseau(p, [...Array.from({ length: 21 }, (_, i) => conge(`cg${i + 1}`, `${an}-10-${String(i + 1).padStart(2, '0')}`)), conge('cg-sept', `${an}-09-15`)]);
    await m.clore(CLOS);
    await m.cx.setOffline(false);
    await expect.poll(() => bandeau(p), { timeout: 20_000 }).toBe('22 changements faits hors ligne ne sont pas enregistrés. Ils restent gardés sur ce poste. Voir');
    await p.locator('#poste-retenus').click();
    await expect.poll(async () => net(await fenetre(p).innerText().catch(() => '')), { timeout: 20_000 }).toMatch(/^22 changements ne sont pas enregistrés Faits sans réseau, ils restent gardés sur ce poste\. Tout le reste est enregistré\./);
    expect(net(await fenetre(p).innerText())).toContain(`dans la période close jusqu'au 31/10/${an}.`);
    expect([await fenetre(p).locator('.banner').count(), net(await fenetre(p).innerText()).includes('et 2 autres.'), await bandeau(p)]).toEqual([20, true, '']);
    // Abandonner demande ; refusé, rien ne s'efface.
    await fenetre(p).locator('#rf-abandonner').click();
    expect(net(await fenetre(p).innerText())).toContain('Abandonner ces 22 changements ? Ils s\'effacent de ce poste, et ne pourront plus être enregistrés.');
    await p.keyboard.press('Escape');
    await expect.poll(async () => net(await fenetre(p).innerText())).toMatch(/^22 changements/);
    expect(await m.attente(p, '#refuses')).toBe(true);
    // Octobre rouvert, septembre encore clos.
    await m.clore(`${an}-09-30`);
    await fenetre(p).locator('#rf-reessayer').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText()), { timeout: 15_000 }).toBe('21 changements sont enregistrés. Le serveur refuse toujours.');
    await expect.poll(async () => net(await fenetre(p).innerText())).toMatch(/^Un changement n'est pas enregistré/);
    expect((await m.auServeur()).filter((x) => x === 'congé').length).toBe(21);
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('une panne du serveur n\'est pas un refus : la page s\'ouvre sur ce qui attend, et il part tout seul', async () => {
    const m = await monter('refus-panne');
    const avant = await m.ouvrir();
    await m.gardee(avant);
    await m.sansReseau(avant, [['clients', { id: 'c2', name: 'Épicerie de la Gare' }]]);
    await fermer(avant);
    let panne = true;
    await m.cx.route(/\/dossier-v10$/, async (r) => {
      if (panne && r.request().method() === 'POST') await r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ motif: 'Le serveur redémarre : réessaie dans un instant.' }) });
      else await r.continue();
    });
    await m.poser(['clients', { id: 'c7', name: 'Pâtisserie Nour' }, null]);
    await m.cx.setOffline(false);
    const p = await m.ouvrir();
    await expect.poll(() => bandeau(p)).toBe('Un changement fait hors ligne n\'est pas enregistré. Il reste gardé sur ce poste, et partira tout seul. Réessayer');
    expect(await aLEcran(p)).toEqual(['Boulangerie du Lac', 'Épicerie de la Gare']);
    expect([await m.attente(p), await m.attente(p, '#refuses'), await p.locator('#modal-root .modal').count()]).toEqual([true, false, 0]);
    panne = false;
    await p.locator('#poste-retenus').click();
    await expect.poll(() => bandeau(p), { timeout: 15_000 }).toBe('Le réseau est revenu : ton changement fait hors ligne est enregistré.');
    expect(await m.auServeur()).toEqual(['Boulangerie du Lac', 'Pâtisserie Nour', 'Épicerie de la Gare'].sort());
    // Ouverte sur ce que l'appareil gardait, la page prend d'elle-même ce que l'autre a fait.
    await expect.poll(async () => (await aLEcran(p)).sort(), { timeout: 15_000 }).toEqual(['Boulangerie du Lac', 'Pâtisserie Nour', 'Épicerie de la Gare'].sort());
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it.each([['tout de suite', false], ['pendant une panne du serveur', true]])('l\'application fermée au milieu d\'une réunion n\'efface pas ce qu\'un autre vient de créer (rouverte %s)', async (_, enPanne) => {
    const m = await monter(enPanne ? 'refus-reunion2' : 'refus-reunion');
    const avant = await m.ouvrir();
    await m.gardee(avant);
    // Sans réseau, le téléphone de la Boulangerie ; pendant ce temps, un autre change sa ville et crée un client.
    await m.cx.setOffline(true);
    await avant.evaluate(async () => { const w = window as unknown as Fenetre, c = (w.__data.clients ?? []).find((x) => x.id === 'c1'); if (c) c.phone = '71 999 999'; await w.__enregistrerMaintenant(); });
    await fermer(avant);
    const c1 = await m.objet('clients', 'c1');
    await m.poser(['clients', { id: 'c7', name: 'Pâtisserie Nour' }, null], ['clients', { id: 'c1', name: 'Boulangerie du Lac', phone: '71 000 001', city: 'Sfax' }, Number(c1?.revision)]);
    // Au retour, la réunion est faite, et son envoi reste sans réponse : l'application se ferme là.
    let envois = 0, retenir = true, panne = false;
    await m.cx.route(/\/dossier-v10$/, async (r) => {
      const envoi = r.request().method() === 'POST';
      if (envoi && retenir && ++envois === 2) return;
      if (envoi && panne) await r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ motif: 'Le serveur redémarre : réessaie dans un instant.' }) });
      else await r.continue();
    });
    await m.cx.setOffline(false);
    const p = await m.cx.newPage();
    await p.goto(`${a.adresse()}/v10/?e=${m.ent}#/clients`);
    await expect.poll(() => envois, { timeout: 20_000 }).toBe(2);
    await p.waitForTimeout(700);   // la copie de ce que le serveur a vient de s'écrire
    await fermer(p);
    retenir = false; panne = enPanne;
    const q = await m.ouvrir();
    if (enPanne) { await expect.poll(() => bandeau(q)).toMatch(/Réessayer$/); panne = false; await q.locator('#poste-retenus').click(); }
    await expect.poll(() => m.attente(q), { timeout: 20_000 }).toBe(false);
    expect(await m.auServeur()).toEqual(['Boulangerie du Lac', 'Pâtisserie Nour']);
    await expect.poll(async () => (await aLEcran(q)).sort(), { timeout: 15_000 }).toEqual(['Boulangerie du Lac', 'Pâtisserie Nour']);
    expect((await m.objet('clients', 'c1'))?.contenu).toMatchObject({ phone: '71 999 999', city: 'Sfax' });
    expect(m.erreurs).toEqual([]);
  }, 120_000);

  it('une personne retirée de l\'équipe : ce qui était à part est remis avec le reste, et s\'efface de ce poste', async () => {
    const m = await monter('refus-retiree');
    const karim = await a.personne('refus-karim');
    const email = String((await a.api('GET', '/moi', karim.jeton)).corps.email);
    const invitation = String((await a.api('POST', `/entreprises/${m.ent}/invitations`, m.jeton, { email, roles: ['administrateur'] })).corps.jeton);
    expect((await a.api('POST', '/invitations/accepter', karim.jeton, { jeton: invitation })).statut).toBe(200);
    await m.cx.addInitScript((j) => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.jeton', j); }, karim.jeton);
    const avant = await m.ouvrir();
    await m.gardee(avant);
    await m.sansReseau(avant, [['leaves', CONGE]]);
    await fermer(avant);
    await m.clore(CLOS);
    await m.cx.setOffline(false);
    const p = await m.ouvrir();
    await expect.poll(() => m.attente(p, '#refuses')).toBe(true);
    const lui = ((await a.api('GET', `/entreprises/${m.ent}/equipe`, m.jeton)).corps.membres as { id: string; roles: string[] }[]).find((x) => !x.roles.includes('proprietaire'));
    expect((await a.api('DELETE', `/entreprises/${m.ent}/membres/${lui?.id}`, m.jeton)).statut).toBe(200);
    await p.goto('about:blank');
    await p.goto(`${a.adresse()}/v10/?e=${m.ent}#/clients`);
    await expect.poll(() => bandeau(p), { timeout: 20_000 }).toContain('ce que ce poste en gardait est effacé, et ton changement fait hors ligne est remis à son propriétaire, qui décidera');
    expect(await m.attente(p, '#refuses')).toBe(false);
    const remises = (await a.api('GET', `/entreprises/${m.ent}/quarantaine`, m.jeton)).corps.remises as { changements: { collection: string; cle: string }[] }[];
    expect(remises.flatMap((r) => r.changements).map((c) => `${c.collection}/${c.cle}`)).toEqual(['leaves/cg1']);
  }, 120_000);

  it('se déconnecter demande aussi pour ce qui est mis à part', async () => {
    const m = await monter('refus-sortir');
    const avant = await m.ouvrir();
    await m.gardee(avant);
    await m.sansReseau(avant, [['leaves', CONGE]]);
    await fermer(avant);
    await m.clore(CLOS);
    await m.cx.setOffline(false);
    const p = await m.ouvrir();
    await expect.poll(() => bandeau(p)).toContain('n\'est pas enregistré');
    await p.evaluate(() => { void (window as unknown as { skanfact: { deconnecter?: () => unknown } }).skanfact.deconnecter?.(); });
    await expect.poll(() => bandeau(p)).toContain('Des changements faits hors ligne ne sont pas enregistrés : te déconnecter maintenant les efface de ce poste.');
  }, 120_000);
});
