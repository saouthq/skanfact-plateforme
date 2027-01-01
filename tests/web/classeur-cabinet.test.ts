// Le classeur du dossier au Cabinet (maquette « Classeur », docs/maquettes/cabinet/classeur.html ; 1.171.0, refait en 1.172.0),
// à la souris. Ce que le parcours vérifie, le 28/10/2026 :
//   - la barre : « Tout le dossier › Le classeur » mène au classeur ;
//   - un client dont septembre a une écriture : l'arbre (septembre et sa rubrique Achats, l'exercice NON surligné en même
//     temps), la pièce qui s'ouvre d'elle-même à droite avec son écriture au brouillard, le pied « rubrique N sur 7 » (« Ce qui
//     manque » n'est pas une rubrique) ; la recherche (ce qui se trouve, et ce qui ne se trouve pas) ;
//   - un client dont rien n'est arrivé depuis juillet : « Août et septembre 2026 », août surligné dans l'arbre, ce qui manque,
//     un seul « Relancer » ;
//   - les déclarations de l'année ; au téléphone : les puces des mois, la carte du mois sur toute la largeur, rien qui déborde,
//     la pièce puis « ‹ Septembre 2026 · Achats » pour revenir.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const LE_28 = new Date('2026-10-28T10:00:00+01:00');

describe('le classeur du dossier au Cabinet, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-classeur-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const personne = async (nom: string) => {
    const email = `${(nom.split(' ')[0] ?? '').normalize('NFD').replace(/[^a-z]/gi, '')}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return { jeton, email };
  };
  const gerants = new Map<string, string>();
  const mandats = new Map<string, string>();
  async function unCabinet() {
    const { jeton: associe, email: courrielAssocie } = await personne('Leïla Jlassi');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const client = async (nom: string, gerant: string, fiche: Record<string, unknown>) => {
      const { jeton: j } = await personne(gerant);
      const ent = String((await api('POST', '/entreprises', j, { raisonSociale: nom })).corps.id);
      const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, j, { codeCabinet: cab.code })).corps.mandat);
      expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
      expect((await api('PUT', `/cabinets/${cab.id}/fiches/${ent}`, associe, { contenu: fiche, revision: null })).statut).toBeLessThan(300);
      gerants.set(ent, j);
      mandats.set(ent, mandat);
      return ent;
    };
    const ecrire = async (ent: string, e: Record<string, unknown>) => expect((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, e)).statut).toBe(201);
    // La boulangerie : sa mission commence en septembre ; un achat de farine au brouillard, à vérifier.
    const boulangerie = await client('Boulangerie El Amal', 'Sarra Ben Salah', { contact: 'Sarra', from: '2026-09' });
    await ecrire(boulangerie, { date: '2026-09-03', journal: 'AC', piece: 'FA-0914', libelle: 'Minoterie du Cap Bon, farine T55',
      lignes: [{ compte: '601', debit: '1551,428' }, { compte: '4366', debit: '294,772' }, { compte: '401', credit: '1846,200' }] });
    // La menuiserie : sa mission commence en août, sa dernière écriture est du 15/07 ; rien depuis.
    const menuiserie = await client('Menuiserie Ben Ali', 'Hédi Ben Ali', { contact: 'Hédi', from: '2026-08' });
    await ecrire(menuiserie, { date: '2026-07-15', journal: 'OD', piece: 'OD-1', libelle: 'Honoraires',
      lignes: [{ compte: '6226', debit: '100,000' }, { compte: '401', credit: '100,000' }] });
    return { associe, courrielAssocie, cab, boulangerie, menuiserie };
  }
  // jour : l'horloge du navigateur (le 28/10 par défaut) ; null, le vrai jour, celui où le serveur date les pièces qu'il reçoit.
  async function contexte(jeton: string, tel = false, jour: Date | null = LE_28) {
    const cx = await navigateur.newContext({ viewport: tel ? { width: 390, height: 844 } : { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(tel ? { isMobile: true, hasTouch: true } : {}) });
    if (jour) await cx.clock.setFixedTime(jour);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    // (rouge GitHub de 1.276.1) La proposition d'une visite arrivait après le « Plus tard » d'ouvrir() sur une machine
    // lente, et restait ouverte : le classeur attendait qu'elle se ferme. Ici, on ne la propose pas (ce test ne la regarde pas).
    await p.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('cab.visites', JSON.stringify({ proposer: false })); });
    return { p, erreurs };
  }
  // (rouge GitHub de 1.277.0) Ce que voit la page quand une attente échoue : la fenêtre posée et les lignes du classeur.
  const vuDe = async (p: Page) => JSON.stringify({ fenetre: (await p.locator('#modal-root').innerHTML().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500),
    lignes: (await p.locator('li[data-cl-k]').allInnerTexts().catch(() => [] as string[])).map((t) => t.replace(/\s+/g, ' ').slice(0, 100)) });
  async function ouvrir(p: Page, cabinet: string, ent: string) {
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/classeur`);
    await p.locator('#page-cl .cl-res').first().waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
  }

  it('au bureau : l\'arbre, la rubrique, la pièce et son écriture ; la recherche ; des mois vides ; les déclarations', async () => {
    const { associe, cab, boulangerie, menuiserie } = await unCabinet();
    const { p, erreurs } = await contexte(associe);
    await ouvrir(p, cab.id, boulangerie);
    // La barre : « Tout le dossier » propose le classeur en premier.
    expect(await p.locator('#nav-dossier .panneau.volet a').filter({ hasText: 'Le classeur' }).first().getAttribute('href')).toBe(`#/dossier/${boulangerie}/classeur`);
    // L'arbre : septembre est ouvert sur sa rubrique Achats ; l'exercice n'est pas surligné en même temps que le mois.
    expect(await p.locator('.cl-a-m.ici').innerText()).toMatch(/^Septembre/);
    expect(await p.locator('.cl-a-t.ici').count()).toBe(0);
    expect(await p.locator('.cl-a-m.avant').innerText()).toMatch(/Janvier à août\s+avant la mission/);
    expect(await p.locator('.cl-a-s.ici').innerText()).toMatch(/Achats\s+1/);
    // (1.174.0) L'arbre : une rubrique vide se grise, « Ce qui manque » ne rougit que s'il manque ; la barre de l'exercice
    // dit la vraie part des mois complets ; ↓ passe à la ligne suivante.
    expect(await p.locator('.cl-a-s:not(.vide)').allInnerTexts()).toEqual(expect.arrayContaining([expect.stringMatching(/^Achats\s+1$/)]));
    expect(await p.locator('.cl-a-s.vide', { hasText: 'Ventes' }).count()).toBe(1);
    for (const r of await p.locator('.cl-a-s.rouge').all()) expect(await r.innerText()).toMatch(/Ce qui manque\s+\d+/);
    const barre = await p.locator('.cl-a-bar i').getAttribute('style');
    const [complets, dus] = (await p.locator('.cl-a-t.ouv small').innerText()).match(/(\d+) mois complets? sur (\d+)/)?.slice(1).map(Number) ?? [NaN, NaN];
    expect(barre).toBe(`--p:${Math.round((complets ?? NaN) / (dus ?? NaN) * 100)}%`);
    await p.locator('.cl-a-m.ici').focus();
    await p.keyboard.press('ArrowDown');
    expect(await p.evaluate(() => document.activeElement?.className)).toMatch(/cl-a-s/);
    expect(await p.locator('.cl-res-t').first().innerText()).toMatch(/Septembre 2026\s+1 pièce/);
    // La rubrique : une seule écriture, dite au singulier ; le pied compte sept rubriques.
    expect(await p.locator('.cl-sec h3').first().innerText()).toMatch(/Achats\s*1\s*1 facture ou ticket : 1 en ordre/);
    expect(await p.locator('.cl-suite').innerText()).toMatch(/rubrique 2 sur 7/);
    const ligne = p.locator('li[data-cl-k]').filter({ hasText: 'FA-0914' });
    expect(await ligne.innerText()).toMatch(/1\s846,200[\s\S]*saisie, au brouillard/);
    // La pièce à droite s'ouvre d'elle-même (la maquette) : son écriture, au brouillard, ligne par ligne.
    const ap = p.locator('.cl-ap');
    await expect.poll(() => ap.innerText().catch(() => '')).toMatch(/L'écriture FA-0914, au brouillard[\s\S]*601[\s\S]*1\s551,428[\s\S]*4366[\s\S]*294,772/i);
    expect(await ligne.getAttribute('class')).toMatch(/\bici\b/);
    expect(await ap.innerText()).toMatch(/Elle compte dans la déclaration de septembre/);
    expect(await ap.getByRole('link', { name: 'Ouvrir dans les écritures' }).getAttribute('href')).toBe(`#/dossier/${boulangerie}/comptabilite/saisie/2026`);
    // La recherche : ce qui se trouve (un fournisseur), et ce qui ne se trouve pas ; aucun lien de l'arbre ne reste surligné.
    await p.locator('#cl-q').fill('minoterie');
    await expect.poll(() => p.locator('.cl-res-t').first().innerText()).toMatch(/« minoterie » dans tout le dossier\s+1 pièce, sur 2026/);
    expect(await p.locator('.cl-arbre .ici').count()).toBe(0);
    // (1.174.3) Un montant se cherche comme on le tape : sans espace, avec un point, ou son début.
    for (const m of ['1846,2', '1 846,200', '1.846,200', '1846']) {
      await p.locator('#cl-q').fill(m);
      await expect.poll(() => p.locator('.cl-res-t').first().innerText()).toMatch(new RegExp(`« ${m.replace('.', '\\.')} » dans tout le dossier\\s+1 pièce`));
    }
    await p.locator('#cl-q').fill('ooredoo');
    await expect.poll(() => p.locator('.cl-vide').innerText().catch(() => '')).toMatch(/Rien pour « ooredoo » dans tout le dossier/);
    await p.locator('#cl-q').fill('');
    await p.waitForTimeout(400);
    // Les déclarations de l'année ; celle de septembre déclare une TVA collectée que ses livres n'ont pas : l'écart se voit.
    expect((await api('PUT', `/entreprises/${boulangerie}/compta/declarations/2026-09`, associe, { cases: { tvaCollectee: '100,000', aDecaisser: '100,000' } })).statut).toBeLessThan(300);
    await p.reload();
    await p.locator('#page-cl .cl-res').first().waitFor({ timeout: 25_000 });
    await p.locator('.cl-arbre [data-cl-decls]').click();
    await expect.poll(() => p.locator('.cl-res-t').first().innerText()).toMatch(/Les déclarations de 2026/);
    expect(await p.locator('li[data-cl-decl="2026-09"]').innerText()).toMatch(/écart avec ses livres/);
    await p.locator('li[data-cl-decl="2026-09"]').click();
    await expect.poll(() => p.locator('#page-cl .cl-liste').innerText()).toMatch(/La TVA collectée\s+déclarée 100,000 DT · d'après les livres 0,000 DT · écart 100,000 DT/);

    // Des mois vides : août et septembre ensemble, août surligné dans l'arbre, ce qui manque, une seule relance.
    await ouvrir(p, cab.id, menuiserie);
    await expect.poll(() => p.locator('.cl-res-t').first().innerText()).toMatch(/Août et septembre 2026\s+aucune pièce · la dernière écriture de Hédi date du 15\/07/);
    expect(await p.locator('.cl-a-m.ici').innerText()).toMatch(/^Août/);
    expect(await p.locator('.cl-a-s').count()).toBe(0);
    expect(await p.locator('li.cl-trou').allInnerTexts()).toEqual([expect.stringMatching(/^Août 2026 · ventes, achats, relevé bancaire\nen retard depuis le 28\/09 · jamais relancé/), expect.stringMatching(/^Septembre 2026 · ventes, achats, relevé bancaire\nà déposer aujourd'hui/)]);
    expect(await p.locator('#page-cl .btn-primary').allInnerTexts()).toEqual(['Relancer Hédi…']);
    expect(await p.locator('#page-cl button', { hasText: 'Relancer Hédi' }).count()).toBe(1);
    expect(await p.locator('#page-cl .cl-sous').innerText()).toMatch(/rien depuis le 15\/07/);
    expect(erreurs).toEqual([]);
  });

  // (01/01/2027) Le classeur se redessinait sur le dossier d'avant la relance : « Relance notée sur la fiche », et la ligne du mois disait encore « jamais relancé ».
  it('une pièce demandée par WhatsApp depuis le classeur : la ligne du mois dit aussitôt qu\'on l\'a relancé', async () => {
    const { associe, cab, menuiserie } = await unCabinet();
    const { p, erreurs } = await contexte(associe);
    const fiche = ((await api('GET', `/cabinets/${cab.id}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: Record<string, unknown>; revision: number }[]).find((f) => f.entreprise === menuiserie);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${menuiserie}`, associe, { contenu: { ...fiche?.contenu, phone: '22 333 444' }, revision: fiche?.revision })).statut).toBeLessThan(300);
    await ouvrir(p, cab.id, menuiserie);
    const aout = p.locator('li.cl-trou').filter({ hasText: 'Août 2026' });
    await expect.poll(() => aout.innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/jamais relancé/);
    await p.evaluate(() => { window.open = (u) => { document.body.dataset.ouvert = String(u); return null; }; });
    await p.locator('#cl-q').fill('ooredoo');
    await p.locator('#cl-q-demander').click();
    const fen = p.locator('#modal-root .modal');
    await fen.locator('#dm-par [data-p="wa"]').click();
    await fen.locator('#ok').click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 20_000 }).toMatch(/Relance notée sur la fiche de Menuiserie Ben Ali/);
    expect(await p.evaluate(() => document.body.dataset.ouvert)).toMatch(/^https:\/\/wa\.me\/21622333444/);
    await p.locator('#cl-q').fill('');
    await expect.poll(() => aout.innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/relancé aujourd'hui/);
    expect(erreurs).toEqual([]);
  });

  it('une pièce en double se marque de sa jumelle, côte à côte ; une pièce se range dans un autre mois', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const sarra = gerants.get(boulangerie) ?? '';
    // Sarra envoie deux fois la même photo (même nom, mêmes octets), puis un ticket.
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const envoyer = async (nom: string) => {
      const f = await api('POST', `/entreprises/${boulangerie}/messages/fichiers`, sarra, { cote: 'entreprise', nom, contenu: PNG });
      expect((await api('POST', `/entreprises/${boulangerie}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: f.corps.id })).statut).toBe(201);
    };
    await envoyer('facture-steg.png');
    await envoyer('facture-steg.png');
    await envoyer('ticket-24-10.png');
    // (rouge GitHub de 1.239.0) Les pièces sont datées par le serveur, au vrai jour : le navigateur vit le même jour, et les
    // mois attendus se calculent de lui (le test ne marchait qu'en octobre).
    const { p, erreurs } = await contexte(associe, false, null);
    // (rouge GitHub de 1.278.0, sur les deux machines et jamais ici) Les pièces reçues arrivaient après l'ouverture du
    // classeur, qui ne se redessinait pas : on les retarde comme une machine lente, et elles doivent se montrer.
    await p.route((u) => /\/cabinets\/[^/]+\/pieces$/.test(u.pathname) && !u.searchParams.has('classees'), async (r) => {
      await new Promise((ok) => setTimeout(ok, 2500));
      await r.continue();
    });
    const [an, mo] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit' }).format(new Date()).split('-').map(Number) as [number, number];
    const nomDu = (a: number, m: number) => new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(a, m - 1, 15)));
    const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
    const arrivee = nomDu(an, mo);
    const avant = mo === 1 ? nomDu(an - 1, 12) : nomDu(an, mo - 1);
    await ouvrir(p, cab.id, boulangerie);
    // Arrivées ce mois-ci, le mois d'avant pas encore déposé : elles servent le mois d'avant (la maquette), ouvert d'emblée.
    // Le mois se rechoisit quand les pièces arrivent : avant elles, la page a pu ouvrir le mois en retard (le 1er du mois,
    // celui d'avant-avant, dont la déclaration est passée). On attend le choix, on ne lit pas le premier dessin.
    await expect.poll(() => p.locator('.cl-a-m.ici').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(new RegExp(`^${majuscule(avant)}`));
    // La seconde photo se dit « en double ? », et son geste la marque en double de la première.
    const dbl = p.locator('li[data-cl-k]').filter({ hasText: 'en double ?' });
    // (rouge GitHub de 1.277.0, sur les deux machines et jamais ici) Quand l'attente échoue, le test dit ce qu'il voit : la
    // fenêtre posée (ce qui empêche le classeur de se redessiner) et les lignes affichées.
    await expect.poll(() => dbl.count(), { timeout: 15_000 }).toBe(1).catch(async (e: unknown) => { throw new Error(`${String(e)} — vu : ${await vuDe(p)}`); });
    expect(await dbl.innerText()).toMatch(/la même que facture-steg\.png \?/);
    await dbl.click();
    await expect.poll(() => p.locator('.cl-ap .cl-dbl figure').count()).toBe(2);
    expect(await p.locator('.cl-ap .btn-primary').allInnerTexts()).toEqual(['Marquer en double']);
    await p.locator('.cl-ap .btn-primary').click();
    await expect.poll(() => p.locator('li[data-cl-k]').filter({ hasText: 'en double' }).innerText()).toMatch(/la même que facture-steg\.png · classée en double/);
    // Le ticket se range dans un autre mois (rangé au mauvais endroit) : il garde sa date d'arrivée, et rien ne s'écrit dans les livres.
    await p.locator('li[data-cl-k]').filter({ hasText: 'ticket-24-10' }).click();
    await p.locator('[data-cl-trois]').click();
    await p.locator('[data-cl-menu="mois"]').click();
    // Le mois de son arrivée : elle y reste, même si le mois d'avant attend encore ses pièces.
    await p.locator('#mo-m').selectOption(`${an}-${String(mo).padStart(2, '0')}`);
    expect(await p.locator('.modal #ok').innerText()).toBe(`Déplacer en ${arrivee}`);
    await p.locator('.modal #ok').click();
    await expect.poll(() => p.locator('.cl-a-m.ici').innerText()).toMatch(new RegExp(`^${majuscule(arrivee)}`));
    expect(await p.locator('li[data-cl-k]').filter({ hasText: 'ticket-24-10' }).innerText()).toMatch(new RegExp(`reçue le \\d\\d/${String(mo).padStart(2, '0')}`));
    expect(await p.locator('li[data-cl-k]').filter({ hasText: 'facture-steg' }).count()).toBe(0);
    expect(erreurs).toEqual([]);
  });

  it('une pièce lue dont le total est celui d\'un achat sans justificatif : sa ligne le dit, et la lecture lui donne fournisseur, date et montant', async () => {
    const { associe, courrielAssocie, cab, boulangerie } = await unCabinet();
    const sarra = gerants.get(boulangerie) ?? '';
    // Sarra saisit un achat STEG sans justificatif (100,350 HT à 13 % : 113,396 TTC), puis envoie la photo de la facture.
    // (1.390.211) Daté du dernier jour du mois d'avant, quel que soit le jour où le test tourne : le classeur s'ouvre sur ce
    // mois, rubrique « Ce qui manque » (son justificatif), avant que les pièces du client arrivent — reçues le 1er, elles
    // se rangent dans ce même mois, et la rubrique doit passer à elles.
    const tunis = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date());
    const finMoisAvant = new Date(Date.UTC(Number(tunis.slice(0, 4)), Number(tunis.slice(5, 7)) - 1, 0)).toISOString().slice(0, 10);
    expect((await api('POST', `/entreprises/${boulangerie}/dossier-v10`, sarra, { changements: [
      { collection: 'suppliers', cle: 's-steg', rang: 0, revision: null, contenu: { id: 's-steg', name: 'STEG' } },
      { collection: 'purchases', cle: 'p-steg', rang: 1, revision: null, contenu: { id: 'p-steg', kind: 'facture', number: 'FA-0919', date: finMoisAvant, supplierId: 's-steg',
        currency: 'DT', category: 'Énergie', fees: 0, withholdingRate: 0, createdAt: 1, attachments: [],
        lines: [{ id: 'p-steg-l', label: 'Électricité, août et septembre', qty: 1, unitPrice: { '~n': '100.350' }, vatRate: 13, destination: 'charge' }] } },
    ] })).statut).toBe(200);
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    // Un ticket arrivé avant elle : la facture lue passe devant lui tant qu'elle est à traiter.
    const t = await api('POST', `/entreprises/${boulangerie}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'ticket-24-10.png', contenu: PNG });
    expect((await api('POST', `/entreprises/${boulangerie}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: t.corps.id })).statut).toBe(201);
    // Une photo dont le nom dit ce que vend la STEG, sans total lu : un indice, pas une preuve.
    const fe = await api('POST', `/entreprises/${boulangerie}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'electricite-sept.png', contenu: PNG });
    expect((await api('POST', `/entreprises/${boulangerie}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: fe.corps.id })).statut).toBe(201);
    const f = await api('POST', `/entreprises/${boulangerie}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'IMG_8850.jpg', contenu: PNG });
    const m = await api('POST', `/entreprises/${boulangerie}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: f.corps.id });
    expect(m.statut).toBe(201);
    // La lecture, telle que le service d'IA l'aurait rendue (le test ne paie pas l'appel).
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    try {
      await admin.query(`insert into cabinet.lecture (cabinet, entreprise, message, fournisseur, numero, date_piece, total, devise, lu_par)
        values ($1, $2, $3, 'STEG', '0298 4471', null, '113.396', 'TND', (select id from socle.utilisateur where lower(email) = lower($4)))`,
      [cab.id, boulangerie, m.corps.id, courrielAssocie]);
    } finally { await admin.end(); }
    // Le vrai jour : le serveur date les pièces reçues du jour où il les reçoit. Le navigateur figé au 28/10 les rangeait
    // après son « aujourd'hui » dès que le vrai jour passait en décembre, et le classeur ne les montrait plus.
    const { p, erreurs } = await contexte(associe, false, null);
    // (1.276.1, rouge GitHub) Les lectures arrivent pendant qu'une fenêtre est ouverte (sur GitHub : la proposition d'une
    // visite) : retenues trois secondes, sous une fenêtre posée à la main, elles se dessinent quand elle se ferme.
    const lectures = '**/classeur/*/lectures';
    await p.route(lectures, async (r) => { await new Promise((ok) => setTimeout(ok, 3000)); await r.continue().catch(() => {}); });
    // (rouge GitHub de 1.281.1, sur les deux machines) Les pièces reçues arrivent après le premier dessin : le classeur a
    // déjà choisi le mois des achats (septembre) ; il doit passer au mois où des pièces attendent d'être traitées.
    await p.route((u) => /\/cabinets\/[^/]+\/pieces$/.test(u.pathname) && !u.searchParams.has('classees'), async (r) => {
      await new Promise((ok) => setTimeout(ok, 2500));
      await r.continue().catch(() => {});
    });
    await ouvrir(p, cab.id, boulangerie);
    await p.evaluate(() => { const f = document.createElement('div'); f.id = 'fenetre-du-test'; document.getElementById('modal-root')?.appendChild(f); });
    await p.waitForTimeout(4000);
    await p.evaluate(() => document.getElementById('fenetre-du-test')?.remove());
    await p.unroute(lectures);
    const ligne = p.locator('li[data-cl-k]').filter({ hasText: 'IMG_8850' });
    // (rouge GitHub de 37ca3e7) La seconde par défaut de l'attente ne suffit pas à une machine chargée : la page arrive.
    await expect.poll(() => ligne.innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/un achat du même montant existe déjà : FA-0919, sans justificatif/)
      .catch(async (e: unknown) => { throw new Error(`${String(e)} — vu : ${await vuDe(p)}`); });
    // (1.276.0) Ce que la lecture a vu arrive avec la ligne, mais pas toujours au même dessin sur une machine chargée.
    await expect.poll(() => ligne.innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/STEG[\s\S]*113,396/);
    // Le ticket, que rien ne relie à FA-0919 (ni total lu, ni numéro, ni fournisseur) : l'achat STEG ne lui est pas proposé
    // (Skander, 29/10 : « à quoi ça sert si la pièce n'a rien à voir ? ») ; joindre reste possible à la main, en second,
    // et la fenêtre ne fait passer aucun achat pour le bon.
    await p.locator('li[data-cl-k]').filter({ hasText: 'ticket-24-10' }).click();
    await expect.poll(() => p.locator('.cl-ap .btn-primary').innerText().catch(() => '')).toBe('La saisir dans Saisie');
    expect(await p.locator('.cl-ap .cl-ap-b').first().innerText()).toMatch(/^À saisir\s+Rien ne la relie aux achats déjà saisis : ni son nom, ni son message ne nomment leur fournisseur/);
    expect(await p.locator('.cl-ap').innerText()).not.toMatch(/FA-0919/);
    expect(await p.locator('.cl-ap [data-cl-ap="joindre"]').count()).toBe(0);
    await p.locator('.cl-ap [data-cl-ap="choisir"]').click();
    await expect.poll(() => p.locator('.modal .cl-dp-l li').allInnerTexts()).toEqual([expect.stringMatching(/^FA-0919 · STEG[\s\S]*113,396 DT · sans justificatif\s+Joindre à FA-0919$/)]);
    expect(await p.locator('.modal .btn-primary').count()).toBe(0);
    await p.locator('.modal').getByRole('button', { name: 'Annuler' }).click();
    // La photo « electricite » : FA-0919 se propose (la STEG vend l'électricité), mais rien ne dit encore le même total :
    // « Saisir » reste le bouton principal, « Joindre » à côté.
    await p.locator('li[data-cl-k]').filter({ hasText: 'electricite-sept' }).click();
    await expect.poll(() => p.locator('.cl-ap .cl-ap-b').first().innerText().catch(() => '')).toMatch(/^Un achat STEG attend encore son justificatif[\s\S]*La pièce dit ce que l'achat a payé/);
    expect(await p.locator('.cl-ap .btn-primary').innerText()).toBe('Saisir un nouvel achat');
    expect(await p.locator('.cl-ap [data-cl-ap="joindre"]').getAttribute('class')).not.toMatch(/btn-primary/);
    await ligne.click();
    await expect.poll(() => p.locator('.cl-ap').innerText().catch(() => '')).toMatch(/Un achat du même montant existe déjà[\s\S]*FA-0919/);
    expect(await p.locator('.cl-ap .cl-ap-b b .cl-ia-ic').count()).toBe(1);
    // Son historique dit l'achat saisi sans pièce, la lecture et ce qu'elle a repéré.
    await p.locator('[data-cl-trois]').click();
    await p.locator('[data-cl-menu="historique"]').click();
    await expect.poll(() => p.locator('.cl-hist').innerText().catch(() => '')).toMatch(/saisit l'achat FA-0919[\s\S]*sans justificatif[\s\S]*SkanFact lit la pièce[\s\S]*STEG · n° 0298 4471 · 113,396\sDT[\s\S]*SkanFact repère FA-0919/);
    await p.locator('[data-cl-trois]').click();
    await p.locator('[data-cl-menu="historique"]').click();
    // Jointe, la ligne garde sa place (elle ne file pas sous le curseur), et le bandeau dit « Plus que ».
    const cles = async () => p.locator('#page-cl .cl-sec li[data-cl-k]').evaluateAll((l) => l.map((x) => x.getAttribute('data-cl-k')));
    const avant = await cles();
    const k = await ligne.getAttribute('data-cl-k');
    await p.locator('.cl-ap .btn-primary', { hasText: 'Joindre à FA-0919' }).click();
    await expect.poll(() => p.locator(`li[data-cl-k="${k}"]`).innerText().catch(() => '')).toMatch(/jointe à FA-0919/);
    expect(avant.indexOf(k)).toBeLessThan(avant.findIndex((x) => x !== k && x?.startsWith('p:')));
    expect((await cles()).indexOf(k)).toBe(avant.indexOf(k));
    // (1.390.306, retour d'essai) « Ouvrir FA-0919 » ouvre l'écriture elle-même, sans quitter le classeur, et sa fiche dit
    // le justificatif joint depuis le classeur (elle disait « Aucun justificatif joint »).
    const ici = p.url();
    await p.locator('.cl-ap [data-cl-ecr]', { hasText: 'Ouvrir FA-0919' }).click();
    const fiche = p.locator('#modal-root .modal').filter({ has: p.locator('#ve-justif') });
    await expect.poll(() => fiche.locator('h2').innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/^FA-0919 · /);
    await expect.poll(() => fiche.locator('#ve-justif').innerText().then((x) => x.replace(/\s+/g, ' ')).catch(() => '')).toMatch(/^Justificatif joint depuis le classeur : IMG_8850\.jpg\./);
    expect(p.url()).toBe(ici);
    await p.keyboard.press('Escape');
    // Le même fichier, déposé par le cabinet : « déjà là », et il se marque en double de lui.
    await p.locator('#cl-deposer').click();
    await p.locator('#dp-f').setInputFiles({ name: 'IMG_8850.jpg', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect.poll(() => p.locator('#dp-l').innerText()).toMatch(/déjà là \(FA-0919\) : elle sera marquée en double/);
    await p.locator('.modal #ok').click();
    const deposee = p.locator('li[data-cl-k^="d:"]').filter({ hasText: 'IMG_8850' });
    await expect.poll(() => deposee.innerText().catch(() => '')).toMatch(/la même que IMG_8850\.jpg[\s\S]*en double/);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('un courrier se range avec le mois où il est arrivé, puis sa réponse ; une vue ouverte se referme (lien et « précédent ») ; une pièce remplacée sort du compte', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const { p, erreurs } = await contexte(associe);
    await ouvrir(p, cab.id, boulangerie);
    const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
    // Les courriers : le lien du retour ramène au mois ouvert, et « précédent » aussi.
    await p.locator('.cl-arbre [data-cl-vue="courriers"]').click();
    await expect.poll(() => p.locator('.cl-vide').innerText().catch(() => '')).toMatch(/Aucun courrier de l'administration en 2026/);
    expect(await p.locator('[data-cl-retour]').innerText()).toBe('‹ Septembre 2026');
    await p.goBack();
    await expect.poll(() => p.locator('.cl-res-t').first().innerText()).toMatch(/^Septembre 2026/);
    expect(p.url()).toMatch(/#\/dossier\/[^/]+\/classeur$/);
    await p.locator('.cl-arbre [data-cl-vue="courriers"]').click();
    await p.locator('[data-cl-retour]').click();
    await expect.poll(() => p.locator('.cl-res-t').first().innerText()).toMatch(/^Septembre 2026/);
    expect(await p.locator('[data-cl-retour]').count()).toBe(0);
    // Ranger un courrier : le mois où il est arrivé, pas l'année seule ; la ligne et la colonne de droite le disent.
    await p.locator('.cl-arbre [data-cl-vue="courriers"]').click();
    await p.locator('#cl-ranger-cour').click();
    await p.locator('#dp-f').setInputFiles({ name: 'cnss.pdf', mimeType: 'application/pdf', buffer: PDF });
    await p.locator('#dp-titre').fill('CNSS · avis de mise à jour');
    await p.locator('#dp-cm').fill('2026-07');
    await p.locator('#dp-detail').fill('réponse attendue sous 30 jours');
    expect(await p.locator('#dp-l').innerText()).toMatch(/Les courriers de 2026/);
    await p.locator('.modal #ok').click();
    const cour = p.locator('li[data-cl-k]').filter({ hasText: 'avis de mise à jour' });
    await expect.poll(() => cour.innerText().catch(() => '')).toMatch(/reçu en juillet · réponse attendue sous 30 jours · rangé le \d\d\/\d\d\/\d{4} par Leïla[\s\S]*07\/2026/);
    await cour.click();
    await expect.poll(() => p.locator('.cl-ap').innerText().catch(() => '')).toMatch(/Courrier reçu en juillet 2026 · réponse attendue sous 30 jours · rangé par Leïla le \d\d\/\d\d à/);
    await p.locator('[data-cl-ap="reponse"]').click();
    expect(await p.locator('#dp-titre').inputValue()).toBe('Réponse · CNSS · avis de mise à jour');
    await p.locator('.modal [data-close]').first().click();
    // Une pièce déposée puis remplacée : la nouvelle est à saisir, l'ancienne passe en double d'elle et ne compte plus.
    await p.locator('[data-cl-retour]').click();
    await p.locator('#cl-deposer').click();
    await p.locator('#dp-f').setInputFiles({ name: 'facture-floue.pdf', mimeType: 'application/pdf', buffer: PDF });
    await p.locator('.modal #ok').click();
    const floue = p.locator('li[data-cl-k^="d:"]').filter({ hasText: 'facture-floue' });
    await expect.poll(() => floue.innerText().catch(() => '')).toMatch(/à saisir/);
    await floue.click();
    await p.locator('[data-cl-trois]').first().click();
    await p.locator('[data-cl-menu="remplacer"]').click();
    expect(await p.locator('#dp-t').innerText()).toBe('Remplacer facture-floue.pdf');
    await p.locator('#dp-f').setInputFiles({ name: 'facture-nette.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([PDF, Buffer.from('% nette\n')]) });
    await p.locator('.modal #ok').click();
    await expect.poll(() => p.locator('li[data-cl-k^="d:"]').filter({ hasText: 'facture-nette' }).filter({ hasNotText: 'la même que' }).innerText().catch(() => '')).toMatch(/à saisir/);
    await expect.poll(() => floue.innerText().catch(() => '')).toMatch(/la même que facture-nette ·[\s\S]*en double/);
    // En arrivant sur le mois, la pièce à traiter s'ouvre d'elle-même à droite : sa ligne est surlignée et porte son ⋯.
    // Jugé à la PREMIÈRE image où les lignes paraissent : un redessin venu plus tard rattraperait le défaut
    // (la pièce ne s'ouvrait qu'au rafraîchissement suivant), et GitHub en a un pendant que le test attend.
    await p.reload();
    const auPremierDessin = await (await p.waitForFunction(() => (document.querySelector('#page-cl li.cl-l')
      ? { ici: document.querySelectorAll('#page-cl li.cl-l.ici [data-cl-trois]').length } : null), null, { polling: 'raf', timeout: 25_000 })).jsonValue();
    expect(auPremierDessin).toEqual({ ici: 1 });
    await p.locator('#page-cl .cl-res').first().waitFor({ timeout: 25_000 });
    await expect.poll(() => p.locator('li.cl-l.ici [data-cl-trois]').count()).toBe(1);
    expect(await p.locator('li.cl-l.ici').innerText()).toMatch(/à saisir/);
    // Recliquer la rubrique déjà affichée dans l'arbre ne referme pas la pièce ouverte d'elle-même.
    const kAuto = await p.locator('li.cl-l.ici').getAttribute('data-cl-k');
    await p.locator('.cl-a-s.ici').click();
    await p.waitForTimeout(300);
    expect(await p.locator('li.cl-l.ici').getAttribute('data-cl-k')).toBe(kAuto);
    expect(await p.locator('.cl-ap').count()).toBe(1);
    const nette =p.locator(`li[data-cl-k="${await p.locator('li.cl-l.ici').getAttribute('data-cl-k')}"]`);
    // Le menu ⋯ : une icône par geste (celles des autres menus), des groupes séparés, et pourquoi rien ne se supprime.
    // « Pas une pièce comptable » sort la pièce du compte, et se défait.
    await nette.locator('[data-cl-trois]').click();
    const menu = p.locator('.cl-menu');
    expect(await menu.locator('button .rm-i svg').count()).toBe(await menu.locator('button').count());
    expect(await menu.locator('hr').count()).toBe(2);
    expect(await menu.locator('.cl-menu-n').innerText()).toMatch(/Pas de « Supprimer » : ce qui est rangé se garde 10 ans/);
    await menu.locator('[data-cl-menu="rien"]').click();
    await expect.poll(() => nette.innerText().catch(() => '')).toMatch(/gardée, rien à saisir/);
    // Une rubrique vide le dit, avec le geste pour y déposer.
    await p.locator('.cl-a-s', { hasText: 'Paie' }).click();
    await expect.poll(() => p.locator('.cl-rub-vide').innerText().catch(() => '')).toMatch(/Rien dans « Paie » pour septembre/);
    expect(await p.locator('.cl-rub-vide [data-cl-dep-vide]').count()).toBe(1);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('(issue 12, CABPORTEFEUILLE-19) une date de validité qui n\'existe pas se refuse : la case se montre, la fenêtre reste', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const { p, erreurs } = await contexte(associe);
    await ouvrir(p, cab.id, boulangerie);
    await p.locator('.cl-arbre [data-cl-vue="permanent"]').click();
    await p.locator('#cl-ranger-perm').click();
    await p.locator('#dp-e').waitFor();
    await p.setInputFiles('#dp-f', { name: 'statuts.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
    await p.locator('#dp-titre').fill('Statuts');
    // Une date qui n'existe pas, tapée comme on l'écrit : le geste ne part pas sans elle, la case se montre.
    await p.locator('#dp-e').click();
    await p.keyboard.type('31/02/2026');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/Cette date n.existe pas/);
    expect(await p.locator('#dp-e').getAttribute('aria-invalid')).toBe('true');
    // Entrée, depuis la case, passe par la même règle.
    await p.locator('#dp-e').press('Enter');
    await p.waitForTimeout(400);
    expect(await p.locator('#dp-t').count()).toBe(1);
    expect(await p.locator('#modal-root #ok').isDisabled()).toBe(false);
    // Corrigée, elle part avec la pièce.
    await p.locator('#dp-e').fill('30/06/2027');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#dp-t').count()).toBe(0);
    const docs = (await api('GET', `/cabinets/${cab.id}/classeur/${boulangerie}/documents`, associe)).corps.documents as { titre: string; echeance: string | null }[];
    expect(docs.find((x) => x.titre === 'Statuts')?.echeance).toBe('2027-06-30');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('saisir une pièce depuis le classeur : la saisie s\'ouvre préparée, et la pièce enregistrée se joint à son écriture', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const { p, erreurs } = await contexte(associe);
    await ouvrir(p, cab.id, boulangerie);
    const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
    await p.locator('#cl-deposer').click();
    await p.locator('#dp-f').setInputFiles({ name: 'facture-steg-sept.pdf', mimeType: 'application/pdf', buffer: PDF });
    await p.locator('.modal #ok').click();
    const ligne = p.locator('li[data-cl-k^="d:"]').filter({ hasText: 'facture-steg-sept' });
    await expect.poll(() => ligne.innerText().catch(() => '')).toMatch(/à saisir/);
    await ligne.click();
    await p.locator('[data-cl-ap="saisir"]').click();
    // La saisie : le journal des achats, une date de septembre, le nom de la pièce, et le bandeau qui le dit.
    await p.locator('#sa-date').waitFor({ timeout: 15_000 });
    expect(await p.locator('.sa-depuis').innerText()).toMatch(/Saisie de « facture-steg-sept\.pdf » · Septembre 2026 › achats/);
    // (1.388.82, CE-12) Le nom du fichier se lit en libellé ; il n'y est plus recopié tel quel.
    expect(await p.locator('#sa-libelle').inputValue()).toBe('Facture steg sept');
    expect(await p.locator('#sa-date').inputValue()).toMatch(/09\/2026|^30$/);
    await p.locator('input[data-k="compte"]').nth(0).fill('6061');
    await p.locator('input[data-k="debit"]').nth(0).fill('186,420');
    await p.locator('input[data-k="compte"]').nth(1).fill('401');
    await p.locator('input[data-k="credit"]').nth(1).fill('186,420');
    await p.keyboard.press('Tab');
    await p.getByRole('button', { name: 'Enregistrer en brouillard' }).click();
    await expect.poll(() => p.locator('#sa-libelle').inputValue()).toBe('');
    await p.locator('.sa-depuis').waitFor({ state: 'detached' });
    // De retour au classeur, la pièce est saisie : jointe à son écriture, au montant de l'écriture.
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}#/dossier/${boulangerie}/classeur`);
    await p.reload();
    await p.locator('#page-cl .cl-res').first().waitFor({ timeout: 25_000 });
    const jointe = p.locator('li[data-cl-k^="d:"]').filter({ hasText: 'jointe à son écriture' });
    await expect.poll(() => jointe.innerText().catch(() => '')).toMatch(/186,420[\s\S]*saisie/);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('un collaborateur en saisie : ni export, ni ce qui parle au client ; la page dit qui le fait', async () => {
    const { associe, cab, menuiserie } = await unCabinet();
    const rim = await personne('Rim Toumi');
    const inv = (await api('POST', `/cabinets/${cab.id}/invitations`, associe, { email: rim.email, role: 'saisie' })).corps as { jeton: string };
    expect((await api('POST', '/invitations/accepter', rim.jeton, { jeton: inv.jeton })).statut).toBe(200);
    const membres = (await api('GET', `/cabinets/${cab.id}/equipe`, associe)).corps.membres as { membre: string; nom: string }[];
    const mRim = membres.find((m) => m.nom === 'Rim Toumi')?.membre ?? '';
    expect((await api('PUT', `/cabinets/${cab.id}/mandats/${mandats.get(menuiserie)}/affectations/${mRim}`, associe, { role: 'saisie' })).statut).toBe(200);
    // La direction, elle, exporte et relance.
    const a = await contexte(associe);
    await ouvrir(a.p, cab.id, menuiserie);
    expect(await a.p.locator('#cl-exporter').count()).toBe(1);
    await expect.poll(() => a.p.locator('.cl-liste').innerText()).toMatch(/Relancer Hédi/);
    const { p, erreurs } = await contexte(rim.jeton);
    await ouvrir(p, cab.id, menuiserie);
    // Les mois vides : Rim ne relance pas Hédi, la page dit qui le fait.
    await expect.poll(() => p.locator('.cl-liste').innerText()).toMatch(/Leïla relance Hédi/);
    expect(await p.locator('.cl-liste').innerText()).not.toMatch(/Relancer Hédi/);
    expect(await p.locator('#cl-exporter').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('un dossier tenu au cabinet : ce qui est arrivé, puis une rubrique de l\'arbre s\'ouvre au clic', async () => {
    const { associe, cab } = await unCabinet();
    const tenu = String((await api('POST', `/cabinets/${cab.id}/dossiers`, associe, { raisonSociale: 'Transport Mejri' })).corps.entreprise);
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect((await api('POST', `/cabinets/${cab.id}/classeur/${tenu}/documents`, associe, { rubrique: 'piece', periode: '2026-09', titre: 'Facture gasoil', nom: 'gasoil.png', contenu: PNG })).statut).toBe(201);
    const { p, erreurs } = await contexte(associe);
    await ouvrir(p, cab.id, tenu);
    await expect.poll(() => p.locator('.cl-sec h3').first().innerText()).toMatch(/Ce qui est arrivé/);
    // Le milieu résume le mois : aucune rubrique n'est surlignée.
    expect(await p.locator('.cl-a-s.ici').count()).toBe(0);
    await p.locator('.cl-a-s', { hasText: 'Achats' }).click();
    await expect.poll(() => p.locator('.cl-sec h3').first().innerText()).toMatch(/^Achats/);
    expect(await p.locator('.cl-a-s.ici').innerText()).toMatch(/Achats\s+1/);
    // Le mois, cliqué, revient à ce qui est arrivé.
    await p.locator('.cl-a-m.ici').click();
    await expect.poll(() => p.locator('.cl-sec h3').first().innerText()).toMatch(/Ce qui est arrivé/);
    expect(erreurs).toEqual([]);
  });

  it('au téléphone : les puces des mois, la carte du mois sur toute la largeur, la pièce et le retour', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const { p, erreurs } = await contexte(associe, true);
    await ouvrir(p, cab.id, boulangerie);
    await p.waitForTimeout(800);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await p.locator('#bandeau-ordinateur').count()).toBe(0);
    expect(await p.locator('.cl-arbre').isVisible()).toBe(false);
    expect(await p.locator('.cl-tel-m [data-cl-m][aria-pressed="true"]').innerText()).toBe('sept.');
    // La carte du mois prend toute la largeur (une règle du bureau la laissait à 232 px, 1.171.0).
    expect(await p.evaluate(() => Math.round(document.querySelector('.cl-g > :first-child')?.getBoundingClientRect().width ?? 0))).toBeGreaterThan(330);
    // Au téléphone, rien ne s'ouvre de soi-même : la liste d'abord.
    expect(await p.locator('.cl-ap').count()).toBe(0);
    await p.locator('li[data-cl-k]').filter({ hasText: 'FA-0914' }).click();
    await expect.poll(() => p.locator('.cl-ap').innerText().catch(() => '')).toMatch(/L'écriture FA-0914, au brouillard/i);
    expect(await p.locator('#cl-retour').innerText()).toMatch(/Septembre 2026 · Achats/);
    await p.locator('#cl-retour').click();
    await expect.poll(() => p.locator('li[data-cl-k]').count()).toBe(1);
    expect(erreurs).toEqual([]);
  });
});
