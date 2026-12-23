// 1.390.399 (relecture du lot N49) — Une pièce arrivée quand toute l'année est déposée, à la souris.
//   - décembre déposé, 2025 pas encore ouvert : la page dit que la différence se déclare en janvier 2025, une fois l'exercice
//     ouvert, sans promettre un « premier mois pas encore déposé », et le complément reste offert ;
//   - 2025 ouvert : janvier la déclare sur sa ligne, nommée avec son année, et part du crédit déposé en décembre ;
//   - un complément écrit pour une rectificative : janvier ne la redéclare pas, et décembre dit qui l'a portée.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('1.390.399 — une pièce arrivée quand toute l\'année est déposée', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-complet-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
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
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();

  it('décembre le dit sans promettre un mois ouvert, et janvier déclare la vente tardive sur sa ligne', async () => {
    const email = `associe-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Associe', motDePasse: 'Un-bon-mot-de-passe' });
    const associe = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', associe, { methode: 'application' });
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const dt = (v: number) => v.toFixed(3).replace('.', ',');
    // Un dossier dont décembre 2024 est déposé avec 58,000 DT de crédit à reporter.
    const unDossier = async (raisonSociale: string) => {
      const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale })).corps.entreprise), url = `/entreprises/${ent}/compta`;
      expect((await api('POST', `${url}/exercices`, associe, { annee: 2024, ouverture: [{ compte: '532', libelle: 'Banque', debit: '1000,000' }, { compte: '101', libelle: 'Capital', credit: '1000,000' }] })).statut).toBe(201);
      const valider = async (ids: string[]) => { expect((await api('POST', `${url}/ecritures/valider`, associe, { ids })).statut).toBe(200); };
      const saisir = async (date: string, journal: string, piece: string, lignes: [string, number, number][]) => {
        const r = await api('POST', `${url}/ecritures`, associe, { date, journal, piece, libelle: piece, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit: debit ? dt(debit) : '', credit: credit ? dt(credit) : '' })) });
        expect([r.statut, r.corps.motif]).toEqual([201, undefined]);
        return String(r.corps.id);
      };
      const vente = async (date: string, piece: string, t: number) => valider([await saisir(date, 'VT', piece, [['411', t * 2, 0], ['7071', 0, t], ['4367', 0, t]])]);
      const achat = async (date: string, piece: string, t: number) => valider([await saisir(date, 'AC', piece, [['607', t, 0], ['4366', t, 0], ['401', 0, t * 2]])]);
      return { ent, url, valider, vente, achat };
    };
    const comptoir = await unDossier('Comptoir du Lac');
    await comptoir.vente('2024-12-10', 'F-120', 42);
    await comptoir.achat('2024-12-12', 'A-88', 100);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 1500 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const aller = async (ent: string, periode: string) => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/declaration/${periode.slice(0, 4)}`);
      await p.locator('#dc-mois').waitFor({ timeout: 20_000 });
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
      if (await p.locator('#dc-mois').inputValue() !== periode) await p.locator('#dc-mois').selectOption(periode);
      await expect.poll(() => p.locator('#dc-formulaire').count(), { timeout: 15_000 }).toBe(1);
      await expect.poll(() => p.locator('#dc-mois').inputValue()).toBe(periode);
    };
    const geste = (nom: string, o: object) => p.evaluate(async ([n, x]) => (await (window as unknown as { cabinet: Record<string, (y: unknown) => Promise<{ id?: string }>> }).cabinet[n as string]?.(x))?.id ?? '', [nom, o] as const);
    const tva = async () => (await p.locator('#dc-formulaire tr').allInnerTexts()).map(net).filter((x) => /^(I |II |Dont|Crédit du mois|Solde)/.test(x))
      .map((x) => [x.replace(/ (Répartie|Ce mois-ci|Aucun compte|Un mois déposé|Celui de).*/, '').replace(/ -?[\d ]+,\d{3}.*/, ''), /-?\d[\d ]*,\d{3}/.exec(x)?.[0]]);
    const deposer = async (d: Awaited<ReturnType<typeof unDossier>>, periode: string) => {
      const o = { dossierId: d.ent, annee: periode.slice(0, 4), periode };
      await geste('poserDeclaration', o);
      await d.valider([await geste('ecrireDeclaration', o)]);
      await geste('poserDeclaration', o);
      await geste('pointerDeclaration', { ...o, quoi: 'deposee', valeur: { le: '2025-01-20' } });
    };
    await aller(comptoir.ent, '2024-12');
    await deposer(comptoir, '2024-12');
    await comptoir.vente('2024-12-30', 'F-131', 19);

    // ── Décembre, 2025 pas encore ouvert ───────────────────────────────────────────────────────────────
    await aller(comptoir.ent, '2024-12');
    await expect.poll(async () => net(await p.locator('#dc-controles').innerText().catch(() => '')), { timeout: 15_000 })
      .toMatch(/Déposée le 20\/01\/2025 avec d'autres chiffres \(TVA collectée : 42,000 DT → 61,000 DT ; .*la différence se déclare en janvier 2025, sur une ligne à part, une fois l'exercice 2025 ouvert \(tous les mois d'ici là sont déposés\)\. À VÉRIFIER/);
    const dit = net(await p.locator('#dc-controles').innerText());
    expect(dit).not.toContain('premier mois pas encore déposé');
    expect(dit).toMatch(/écris-le seulement si une déclaration rectificative est déposée/);
    // Offert, mais ce n'est pas l'étape suivante : le vert est au paiement.
    expect(net(await p.locator('#dc-ecriture').innerText())).toMatch(/complément/i);
    expect([await p.locator('#dc-ecriture').getAttribute('class'), await p.locator('#dc-payee').getAttribute('class')]).toEqual([expect.not.stringContaining('btn-primary'), expect.stringContaining('btn-primary')]);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-depot-complet-1-decembre.png') });

    // ── 2025 ouvert : janvier la déclare ───────────────────────────────────────────────────────────────
    await comptoir.vente('2025-01-10', 'F-201', 150);
    await comptoir.achat('2025-01-12', 'A-201', 50);
    await comptoir.valider([await geste('ouvrirSuivant', { dossierId: comptoir.ent, annee: '2024' })]);
    await aller(comptoir.ent, '2025-01');
    await expect.poll(tva, { timeout: 15_000 }).toEqual([['I TVA due sur le chiffre d\'affaires', '169,000'], ['Dont la TVA de décembre 2024, saisie après le dépôt', '19,000'], ['II TVA déductible sur les achats', '50,000'],
      ['Crédit du mois précédent', '58,000'], ['Solde : TVA à payer', '61,000']]);
    await p.locator('#dc-formulaire').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-depot-complet-2-janvier.png') });
    await aller(comptoir.ent, '2024-12');
    await expect.poll(async () => net(await p.locator('#dc-controles').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/la différence se déclare en janvier 2025, le premier mois pas encore déposé, sur une ligne à part\. À VÉRIFIER[^.]*\.$/);
    await deposer(comptoir, '2025-01');
    await aller(comptoir.ent, '2024-12');
    await expect.poll(() => p.locator('#dc-depuis').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/: la différence a été déclarée en janvier 2025\. Le formulaire garde les chiffres déposés\.$/);
    expect(await p.locator('#dc-controles').count()).toBe(0);

    // ── Un autre dossier : le complément de décembre écrit, sa rectificative déposée ───────────────────
    const papeterie = await unDossier('Papeterie du Port');
    await papeterie.vente('2024-12-10', 'F-9', 42);
    await papeterie.achat('2024-12-12', 'A-9', 100);
    await aller(papeterie.ent, '2024-12');
    await deposer(papeterie, '2024-12');
    await papeterie.vente('2024-12-30', 'F-10', 19);
    await papeterie.valider([await geste('ecrireDeclaration', { dossierId: papeterie.ent, annee: '2024', periode: '2024-12' })]);
    await papeterie.vente('2025-01-10', 'F-11', 150);
    await aller(papeterie.ent, '2024-12');
    await expect.poll(() => p.locator('#dc-depuis').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/la différence est portée par le complément DECL-2024-12-C1, écrit pour une déclaration rectificative/);
    expect(await p.locator('#dc-controles').count()).toBe(0);
    await papeterie.valider([await geste('ouvrirSuivant', { dossierId: papeterie.ent, annee: '2024' })]);
    await aller(papeterie.ent, '2025-01');
    await expect.poll(tva, { timeout: 15_000 }).toEqual([['I TVA due sur le chiffre d\'affaires', '150,000'], ['II TVA déductible sur les achats', '0,000'], ['Crédit du mois précédent', '39,000'], ['Solde : TVA à payer', '111,000']]);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
