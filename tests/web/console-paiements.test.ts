// L'argent, à la souris (docs/console.md C30, § 1.390.477 ; serveur/console/paiements.ts ; web/console/src/ecrans/Encaisser.tsx, ARendre.tsx, Paiements.tsx).
// Ce que le parcours vérifie :
//   - l'entrée « À encaisser » de la barre n'existe que pour la direction ; le support ne voit ni elle ni la tuile ;
//   - la carte du mois de l'accueil, « À encaisser » et la page du mois disent le même encaissé, et la carte y mène ;
//   - une facture qui doit encore dit son reste et ce qui est déjà reçu ; son bouton ouvre SA pièce dans SkanFact, à côté, prête à noter le règlement ;
//   - un coût se saisit d'après la facture reçue : une case refusée se montre ; saisi, ce qui reste du mois se dit ;
//     retiré avec son motif, il reste visible, barré ;
//   - passer d'un mois à l'autre ne déplace pas les boutons sous la souris ; au téléphone, rien ne déborde ;
//   - (1.80.0) « Désigner l'entreprise SkanFact » mène à la carte « Nos factures », pas en haut des Réglages.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('les paiements de nos factures, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-paiements-'));
  const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-paiements-veille-')), 'veille.json');
  const erreurs: string[] = [];
  let jD = '', jApp = '', jS = '', editeur = '', abonne = '', cle = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const email = `console-paiements-${role}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des paiements à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return { appli: jeton, console: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
  };
  const ouvrir = async (jeton: string, hash: string, largeur = 1440, hauteur = 900) => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jeton);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${hash}`);
    await expect.poll(() => p.locator('.c-cote, .c-entete').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const dossierV10 = async () => (await api('GET', `/entreprises/${editeur}/dossier-v10`, jApp)).corps.objets as { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number }[];

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    const d = await membre('Amira Paiements', 'direction');
    jD = d.console; jApp = d.appli;
    jS = (await membre('Karim Paiements', 'support')).console;
    // L'entreprise SkanFact de ce parcours, et une abonnée dont la facture d'un mois est émise puis réglée en partie.
    await admin.query('delete from plateforme.facture_abonnement');
    await admin.query('delete from plateforme.editeur');
    editeur = String((await api('POST', '/entreprises', jApp, { raisonSociale: 'SkanFact Paiements SARL' })).corps.id);
    expect((await api('POST', '/console/reglages/factures/editeur', jD, { entreprise: editeur, motif: 'Nos factures naissent ici' })).statut).toBe(200);
    const email = `client-paiements-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Lina Paiements', motDePasse: MDP });
    const jC = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    abonne = String((await api('POST', '/entreprises', jC, { raisonSociale: 'Atelier Lina Paiements' })).corps.id);
    await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + 3 where entreprise = $1', [abonne, aujourdhuiATunis()]);
    expect((await api('POST', `/console/entreprises/${abonne}/factures`, jD, { offre: 'essentiel', periodicite: 'mensuel', motif: 'Abonnement mensuel' })).statut).toBe(201);
    let objets = await dossierV10();
    const brouillon = objets.find((o) => o.collection === 'documents' && o.cle.startsWith(`abonnement-${abonne}-`));
    const client = objets.find((o) => o.collection === 'clients' && o.cle === brouillon?.contenu.clientId)?.contenu;
    cle = brouillon?.cle ?? '';
    expect((await api('POST', `/entreprises/${editeur}/dossier-v10/emettre`, jApp, { document: brouillon?.contenu, client, revision: brouillon?.revision, rang: brouillon?.rang ?? null, netAPayer: '47.410' })).statut).toBe(200);
    objets = await dossierV10();
    const e = objets.find((o) => o.collection === 'documents' && o.cle === cle);
    expect((await api('POST', `/entreprises/${editeur}/dossier-v10`, jApp, { changements: [{ collection: 'documents', cle, rang: e?.rang ?? null, revision: e?.revision,
      contenu: { ...e?.contenu, payments: [{ id: 'v1', date: aujourdhuiATunis(), amount: 20, method: 'virement' }] } }] })).statut).toBe(200);
    // Deux autres : l'une à la facture préparée, pas émise ; l'autre payée jusque dans vingt jours, à l'année. Chaque colonne de la prévision a son chiffre.
    const autre = async (nom: string) => String((await api('POST', '/entreprises', jC, { raisonSociale: nom })).corps.id);
    const preparee = await autre('Préparée Paiements'), renouvelle = await autre('Renouvelle Paiements');
    await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + 3 where entreprise = $1', [preparee, aujourdhuiATunis()]);
    expect((await api('POST', `/console/entreprises/${preparee}/factures`, jD, { offre: 'complet', periodicite: 'mensuel', motif: 'Abonnement mensuel' })).statut).toBe(201);
    await admin.query(`update plateforme.abonnement set essai_jusqu_au = $2::date - 60, paye_jusqu_au = $2::date + 20, offre = 'essentiel', periodicite = 'annuel' where entreprise = $1`, [renouvelle, aujourdhuiATunis()]);
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
  });

  it('la direction seule : le support n\'a ni l\'entrée « À encaisser » ni l\'encaissé du mois', async () => {
    const s = await ouvrir(jS, '#/');
    await expect.poll(() => s.locator('.c-au-carte').count(), { timeout: 15_000 }).toBeGreaterThan(0);
    // « Argent », pour lui, n'ouvre que les abonnements : son entrée dit ce qu'elle ouvre.
    expect((await s.locator('.c-nav a').allInnerTexts()).map(net)).not.toContain('Argent');
    expect(await s.locator('.c-nav a[href="#/paiements"]').count()).toBe(0);
    expect(net(await s.locator('.c-au-cote').innerText())).not.toMatch(/encaissé/i);
    await fermer(s);
  }, 60_000);

  it('l\'encaissé du mois ne déborde à aucune largeur, même quand un mot est plus long que sa carte', async () => {
    const p = await ouvrir(jD, '?langue=factice#/paiements?vue=mois');
    await expect.poll(() => p.locator('.c-pa-moyens li').count(), { timeout: 15_000 }).toBeGreaterThan(2);
    await p.locator('.c-pa-couts .c-au-note').first().waitFor();
    for (const largeur of [1440, 1180, 1000, 820, 390]) {
      await p.setViewportSize({ width: largeur, height: 900 });
      await expect.poll(() => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { timeout: 5_000, message: `à ${largeur} points` }).toBeLessThanOrEqual(0);
      // Ni la page, ni une carte : chaque phrase reste dans la sienne, et chaque moyen dans sa case.
      // « Retirer » dépasse exprès de sa ligne, pour aligner son mot sur le bord de la carte : sa marge est mise à plat avant de mesurer.
      expect(await p.evaluate(() => {
        for (const b of document.querySelectorAll<HTMLElement>('.c-au-carte li .c-btn')) b.style.marginInlineEnd = '0px';
        return [...document.querySelectorAll('.c-pa-bande li, .c-pa-bande p, .c-au-carte p, .c-au-carte li')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent?.slice(0, 40));
      }), `à ${largeur} points`).toEqual([]);
    }
    await fermer(p);
  }, 60_000);

  it('l\'accueil et le bandeau disent le même encaissé ; la facture qui doit encore mène à sa pièce', async () => {
    const p = await ouvrir(jD, '#/');
    const mois = p.locator('section[aria-labelledby="cote-mois"]');
    await expect.poll(() => mois.count(), { timeout: 15_000 }).toBe(1);
    const encaisse = net(await mois.locator('.c-au-barres b').first().innerText());
    expect(encaisse).toMatch(/^\d[\d ]*,\d{3} DT$/);
    await cliquer(mois.locator('.c-au-carte-tete a'));
    await expect.poll(() => p.locator('.c-pa-bande-total').count(), { timeout: 15_000 }).toBe(1);
    expect(net(await p.locator('.c-pa-bande-total').innerText())).toBe(encaisse);
    // Le virement du jour est dans les règlements du mois.
    expect(net(await p.locator('.c-pa-recu', { hasText: 'Atelier Lina Paiements' }).innerText())).toMatch(/20,000 DT Virement$/);
    // « À encaisser » : le même encaissé, et l'abonnée doit encore 27,410 (20 déjà reçus). Son bouton est l'étape suivante, et ouvre SA pièce à côté, la fenêtre du règlement ouverte.
    await cliquer(p.locator('.c-nav').getByRole('link', { name: 'À encaisser', exact: true }));
    const ligne = p.locator('.c-en-due', { hasText: 'Atelier Lina Paiements' });
    await expect.poll(() => ligne.count(), { timeout: 15_000 }).toBe(1);
    expect(net(await p.locator('.c-en-chiffre[data-chiffre="encaisse"] b').innerText())).toBe(encaisse);
    expect(net(await ligne.locator('.c-en-reste b').innerText())).toBe('27,410 DT');
    expect(net(await ligne.locator('.c-en-qui').innerText())).toContain('20,000 DT déjà reçus');
    const noter = ligne.getByRole('link', { name: /noter le règlement/i });
    expect(await noter.getAttribute('href')).toBe(`/v10/?e=${editeur}#/doc/${cle}/regler`);
    expect(await noter.getAttribute('target')).toBe('_blank');
    // Ce qui doit rentrer (C55) : trois mois, le mois en cours d'abord ; chaque case dit le chiffre du serveur, et les
    // factures (TTC), les préparées et les renouvellements (HT) restent trois colonnes (l'audit 1.42.0 A05).
    type Case = { n: number; montant?: string; montantHt?: string };
    const prev = (await api('GET', '/console/a-encaisser', jD)).corps.previsions as { mois: { du: Case; prepare: Case; attendu: Case }[] };
    const enDT = (t: string) => { const [e = '0', d = ''] = t.split('.'); return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${d.padEnd(3, '0')} DT`; };
    const table = p.locator('section[aria-labelledby="en-prev"]');
    expect((await table.locator('thead th').allInnerTexts()).map(net)).toEqual(['Mois', 'Factures émises, TTC', 'Préparées, HT', 'À renouveler, HT']);
    const rangs = table.locator('tbody tr');
    expect(await rangs.count()).toBe(3);
    for (const [i, m] of prev.mois.entries()) {
      const cases = rangs.nth(i).locator('td');
      for (const [k, c] of [m.du, m.prepare, m.attendu].entries()) {
        const dit = net(await cases.nth(k).innerText()), montant = enDT(c.montant ?? c.montantHt ?? '');
        if (c.n) expect(dit, `${i}/${k}`).toMatch(new RegExp(`^${montant} (un|une|${c.n}) (factures?|clients?)$`)); else expect(dit, `${i}/${k}`).toBe('—');
      }
    }
    // L'univers n'est pas vide : chaque colonne a de quoi se tromper avec sa voisine.
    for (const c of ['du', 'prepare', 'attendu'] as const) expect(prev.mois.reduce((s, m) => s + m[c].n, 0), c).toBeGreaterThan(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('un coût : la case refusée se montre ; saisi, ce qui reste du mois se dit ; retiré, il reste barré', async () => {
    const p = await ouvrir(jD, '#/paiements?vue=mois');
    await expect.poll(() => p.locator('.c-pa-couts').count(), { timeout: 15_000 }).toBe(1);
    const couts = p.locator('.c-pa-couts');
    const avant = await couts.locator('.c-pa-couts-liste li').count();
    await cliquer(couts.getByRole('button', { name: 'Ajouter un coût…' }));
    const f = p.locator('[role="dialog"]');
    await f.getByLabel('Le coût').fill('Serveurs en Tunisie');
    await f.getByLabel('Montant payé, en dinars').fill('1 450,500');
    await cliquer(f.getByRole('button', { name: 'Ajouter le coût', exact: true }));
    // Sans la facture reçue : refusé sur sa case, et la phrase le dit.
    await expect.poll(() => f.getByLabel('D\'après quelle facture').getAttribute('aria-invalid')).toBe('true');
    expect(net(await f.locator('.c-alerte').last().innerText())).toBe('Dis d\'après quelle facture reçue (le fournisseur, son numéro) : trois caractères au moins.');
    await f.getByLabel('D\'après quelle facture').fill('Facture Hébergeur TN n° 118');
    await cliquer(f.getByRole('button', { name: 'Ajouter le coût', exact: true }));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => couts.locator('.c-pa-couts-liste li').count(), { timeout: 10_000 }).toBe(avant + 1);
    const ligne = couts.locator('.c-pa-couts-liste li', { hasText: 'Serveurs en Tunisie' }).last();
    expect(net(await ligne.innerText())).toBe('Serveurs en Tunisie 1 450,500 DT d\'après Facture Hébergeur TN n° 118 Retirer');
    // Ce qui reste : l'encaissé moins les coûts, et la phrase dit les deux ; le mois court encore, le chiffre est provisoire.
    expect(net(await couts.locator('.c-pa-reste').innerText())).toMatch(/^Ce qui reste en \S+ Provisoire −?[\d ]+,\d{3} DT Encaissé [\d ]+,\d{3} DT, moins les coûts [\d ]+,\d{3} DT\./);
    // Retiré : avec son motif ; il quitte le total et reste visible, barré.
    await cliquer(ligne.getByRole('button', { name: /^Retirer le coût \W+Serveurs en Tunisie\W+$/ }));
    const r = p.locator('[role="dialog"]');
    await r.locator('textarea').fill('Mauvais montant');
    await cliquer(r.getByRole('button', { name: 'Retirer le coût', exact: true }));
    await expect.poll(() => r.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => couts.locator('.c-pa-couts-liste li').count(), { timeout: 10_000 }).toBe(avant);
    await cliquer(couts.locator('.c-pa-retires summary'));
    expect(net(await couts.locator('.c-pa-retires').innerText())).toMatch(/Serveurs en Tunisie 1 450,500 DT retiré par Amira Paiements, le \d\d\/\d\d\/\d{4}/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('une contestation (0129) : le support la note depuis la ligne de sa facture ; la direction la lit dans « À rendre » ; un avoir qui n\'existe pas est refusé ; un remboursement déclaré attend d\'être noté', async () => {
    // Ce que d'autres essais ont laissé à rendre dans la même base : on compte à partir de là.
    const deja = ((await api('GET', '/console/a-encaisser', jD)).corps as { rendre: { clients: number; montant: string | null } | null }).rendre;
    const f = await ouvrir(jS, `#/clients/${abonne}?onglet=factures`);
    const ligne = f.locator('.c-fa-liste > li').first();
    await expect.poll(() => ligne.locator('.c-fa-quoi b').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/\S/);
    const numero = net(await ligne.locator('.c-fa-quoi b').innerText());
    await cliquer(ligne.getByRole('button', { name: `Gestes sur la facture ${numero}`, exact: true }));
    await cliquer(f.locator('.c-menu-liste button', { hasText: 'Noter une contestation' }));
    const noter = f.getByRole('dialog');
    await expect.poll(() => noter.count()).toBe(1);
    await cliquer(noter.getByRole('radio', { name: 'WhatsApp', exact: true }));
    // Sans ce que le client conteste : refusé sur le champ, le curseur y va.
    await cliquer(noter.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => noter.locator('.c-alerte-danger').innerText().then(net).catch(() => '')).toContain('trois caractères au moins');
    expect(await f.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA');
    await noter.getByLabel('Ce que le client conteste', { exact: true }).fill('Je n\'ai jamais choisi Essentiel');
    await cliquer(noter.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => f.locator('#c-toast').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe(`Contestation de ${numero} notée.`);
    await expect.poll(() => ligne.locator('.c-ct-en-cours').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Contestée le \d{2}\/\d{2}\/\d{4} par WhatsApp : elle attend sa régularisation$/);
    await fermer(f);

    const p = await ouvrir(jD, '#/paiements?vue=a-rendre');
    const section = p.locator('section[aria-labelledby="rd-a_decider"]'), l = section.locator('li', { hasText: 'Atelier Lina Paiements' });
    await expect.poll(() => l.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain(`Il conteste ${numero}, aujourd'hui : Je n'ai jamais choisi Essentiel`);
    expect(net(await l.locator('.c-en-reste').innerText())).toBe('Montant à décider');
    await cliquer(l.getByRole('button', { name: 'Régulariser…', exact: true }));
    const reg = p.getByRole('dialog');
    await cliquer(reg.getByRole('radio', { name: 'Par un avoir', exact: true }));
    expect(net(await reg.locator('.c-dialogue-pied .c-btn-principal').innerText())).toBe('Clore par l\'avoir');
    // Un avoir sans son numéro : refusé, le champ montré.
    await cliquer(reg.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => reg.locator('.c-alerte-danger').innerText().then(net).catch(() => '')).toContain('numéro de l\'avoir');
    // Un numéro d'avoir qui n'est pas émis sur cette facture (0138, l'audit 1.42.0 A04) : refusé, rien ne se clôt.
    await reg.getByLabel('Le numéro de l\'avoir', { exact: true }).fill('AV-2026-0042');
    await reg.getByLabel('Motif', { exact: true }).fill('Essentiel jamais choisi : avoir émis');
    await cliquer(reg.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => reg.locator('.c-alerte-danger').innerText().then(net).catch(() => '')).toBe('Cet avoir n\'est pas émis sur cette facture : donne le numéro d\'un avoir émis dans SkanFact qui la corrige.');
    // Par un remboursement : son montant et son jour en plus de sa référence ; sans montant, refusé sur le champ.
    // Un autre choix : le refus de l'avoir ne tient plus, il s'efface.
    await cliquer(reg.getByRole('radio', { name: 'Remboursée', exact: true }));
    expect(await reg.locator('.c-alerte-danger').count()).toBe(0);
    // Le montant (avec son aide) et le jour (sans) côte à côte : les deux cases au même haut, à la même hauteur.
    const [cm, cj] = await Promise.all([reg.getByLabel('Le montant remboursé', { exact: true }).boundingBox(), reg.getByLabel('Le jour du remboursement', { exact: true }).boundingBox()]);
    expect(cm && cj && Math.abs(cm.y - cj.y) <= 1 && Math.abs(cm.height - cj.height) <= 1).toBe(true);
    await reg.getByLabel('La référence du remboursement', { exact: true }).fill('VIR-2026-0042');
    await cliquer(reg.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => reg.locator('.c-alerte-danger').innerText().then(net).catch(() => '')).toContain('montant remboursé');
    await reg.getByLabel('Le montant remboursé', { exact: true }).fill('20,000');
    await cliquer(reg.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => p.locator('#c-toast').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe(`Contestation de ${numero} régularisée par le remboursement.`);
    // Déclaré, pas encore noté dans SkanFact : la ligne change de rang, et son bouton mène au remboursement (des tirets insécables : la référence ne se coupe pas).
    const aNoter = p.locator('section[aria-labelledby="rd-a_noter"] li', { hasText: 'Atelier Lina Paiements' });
    await expect.poll(() => aNoter.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain(`Remboursement VIR\u20112026\u20110042 sur ${numero}, fait aujourd'hui.`);
    expect(net(await aNoter.locator('.c-en-reste').innerText())).toBe('20,000 DT');
    expect(await aNoter.getByRole('link', { name: `Noter le remboursement de ${numero}, Atelier Lina Paiements, dans SkanFact` }).getAttribute('href')).toBe(`/v10/?e=${editeur}#/doc/${cle}/rembourser`);
    expect(await l.count()).toBe(0);
    // Ce qu'on sait devoir rendre se lit aussi sur « À encaisser ».
    await cliquer(p.locator('.c-nav').getByRole('link', { name: 'À encaisser', exact: true }));
    await expect.poll(() => p.locator('.c-en-chiffre[data-chiffre="rendre"]').innerText().then(net).catch(() => ''), { timeout: 15_000 })
      .toBe(`À rendre ${net((Number(deja?.montant ?? 0) + 20).toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }))} DT ${deja?.clients ? `${deja.clients + 1} clients` : 'Atelier Lina Paiements'}`);
    // Sa fiche le dit aussi, sur la ligne de la facture, et en orange : le remboursement attend d'être noté.
    await p.evaluate((h) => { location.hash = h; }, `#/clients/${abonne}?onglet=factures`);
    await expect.poll(() => p.locator('.c-fa-liste .c-ct-en-cours').first().innerText().then(net).catch(() => ''), { timeout: 15_000 })
      .toMatch(/^Régularisée le \d\d\/\d\d\/\d{4} par un remboursement de 20,000 DT le \d\d\/\d\d\/\d{4} \(VIR\u20112026\u20110042\), une partie de la facture : déclaré, pas encore noté sur la facture dans SkanFact$/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('d\'un mois à l\'autre, les boutons ne bougent pas sous la souris ; au téléphone, rien ne déborde', async () => {
    const p = await ouvrir(jD, '#/paiements?vue=mois');
    await expect.poll(() => p.locator('.c-mois').count(), { timeout: 15_000 }).toBe(1);
    const avant = p.locator('.c-mois button').first();
    const ou = await avant.boundingBox();
    await cliquer(avant);
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toMatch(/^#\/paiements\?vue=mois&mois=\d{4}-\d{2}$/);
    await expect.poll(() => p.locator('.c-pa-bande h2').innerText().then(net), { timeout: 10_000 }).not.toMatch(/, AU \d+$/i);
    expect(await avant.boundingBox()).toEqual(ou);
    await cliquer(avant);
    expect(await avant.boundingBox()).toEqual(ou);
    const deux = (await p.evaluate(() => location.hash)).slice(-7);
    await fermer(p);
    // Une adresse d'avant la 1.390.477, gardée dans un signet ou un message : elle ouvre le même mois.
    const v = await ouvrir(jD, `#/paiements?mois=${deux}`);
    await expect.poll(() => v.locator('.c-nav a[aria-current="page"]').allInnerTexts().then((t) => t.map(net)), { timeout: 15_000 }).toContain('Encaissé et coûts');
    expect(await v.locator('.c-mois').innerText().then(net)).toContain(deux.slice(0, 4));
    await expect.poll(() => v.evaluate(() => location.hash)).toBe(`#/paiements?vue=mois&mois=${deux}`);
    await fermer(v);
    const t = await ouvrir(jD, '#/paiements', 390, 800);
    for (const [hash, la] of [['#/paiements', '.c-en-due'], ['#/paiements?vue=a-rendre', '.c-en-ordre'], ['#/paiements?vue=mois', '.c-pa-couts']] as const) {
      await t.evaluate((h) => { location.hash = h; }, hash);
      await expect.poll(() => t.locator(la).count(), { timeout: 15_000 }).toBeGreaterThan(0);
      expect(await t.evaluate(() => document.documentElement.scrollWidth), hash).toBeLessThanOrEqual(390);
    }
    // Un règlement au téléphone : le jour, le client au milieu avec la place de se lire, le montant au bout.
    const [quand, qui, combien] = await t.locator('.c-pa-recu').first().evaluate((l) => ['time', '.c-pa-quoi b', '.c-pa-recu-montant'].map((s) => { const r = l.querySelector(s)?.getBoundingClientRect(); return { gauche: r?.left ?? 0, droite: r?.right ?? 0, haut: Math.round(r?.top ?? 0) }; }));
    expect((quand?.droite ?? 0) < (qui?.gauche ?? 0) && (qui?.droite ?? 0) < (combien?.gauche ?? 0) && (qui?.droite ?? 0) - (qui?.gauche ?? 0) > 120, JSON.stringify([quand, qui, combien])).toBe(true);
    expect(erreurs).toEqual([]);
    await fermer(t);
  }, 60_000);

  it('« Désigner l\'entreprise SkanFact » descend sur la carte « Nos factures » des Réglages (1.80.0)', async () => {
    // Sur un grand écran, la carte est à côté, déjà visible ; au téléphone, elle est sous toute la page : c'est là que le lien doit y descendre (1.390.527).
    for (const largeur of [1440, 390]) {
      const p = await ouvrir(jD, '#/reglages?onglet=factures', largeur, 844);
      await expect.poll(() => p.evaluate(() => {
        const r = document.getElementById('rg-factures')?.getBoundingClientRect();
        return !!r && r.top >= 0 && r.top < window.innerHeight;
      }), { timeout: 15_000 }).toBe(true);
      await fermer(p);
    }
  }, 120_000);
});
