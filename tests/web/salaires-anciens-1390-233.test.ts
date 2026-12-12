// (1.390.233, essai B du 10/07/2028) Des salaires d'un mois passé, établis et jamais payés : l'Accueil annonçait « 3 379,646
// de salaires établis à payer » sans dire de quel mois (quatre bulletins de décembre 2026), le chiffre ouvrait les achats, et
// la Paie s'ouvrait sur le dernier mois, payé, sans un mot. Le parcours vérifie, écran ET serveur :
//   - l'Accueil dit le mois (« de salaires de décembre … à payer ») et mène à la Paie ;
//   - « Le mois » porte un bandeau qui nomme le plus ancien mois impayé et son montant, et mène à lui ; le bandeau ne bouge
//     pas sous la souris, et son bouton, une fois sur le mois, paie ;
//   - payés, les bulletins portent leur date au serveur, et le bandeau comme la ligne de l'Accueil s'en vont.


import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const compta = ecranDeLaPlateforme('compta.js') as {
  computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, number>; baremesPaie: (r: unknown) => unknown;
};

describe('les salaires d\'un mois passé, jamais payés', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-salaires-anciens-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8' } });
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
  const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
    : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
  const personne = async (nom: string) => {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const espace = (x: string) => x.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
  const montant = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }).replace(/[\u00a0\u202f]/g, ' ');

  it('le mois impayé se nomme à l\'Accueil et à la Paie, son bouton le paie, puis tout s\'en va', async () => {
    const patron = await personne('client');
    const ent = String((await api('POST', '/entreprises', patron, { raisonSociale: 'Dar Essai Jerba' })).corps.id);
    const poser = async (collection: string, cle: string, contenu: unknown) => (await api('POST', `/entreprises/${ent}/dossier-v10`, patron,
      { changements: [{ collection, cle, rang: null, revision: null, contenu: encoder(contenu) }] })).statut;
    // Le mois écoulé est payé ; octobre de l'an passé (un mois qui commence par une voyelle : « d'octobre ») ne l'est pas.
    const auj = new Date();
    const annee = auj.getUTCMonth() === 0 ? auj.getUTCFullYear() - 1 : auj.getUTCFullYear(), mois = auj.getUTCMonth() === 0 ? 12 : auj.getUTCMonth();
    const vieux = auj.getUTCFullYear() - 1;
    const salarie = (id: string, name: string, grossSalary: number) => ({ id, name, grossSalary, hireDate: '2020-03-10', contract: 'cdi',
      headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: `1234567${id.slice(-1)}-12`, position: 'Serveur' });
    const S = [salarie('s1', 'Hédi Premier', 1287.4), salarie('s2', 'Samira Seconde', 1043.15)];
    const bulletin = (e: (typeof S)[number], y: number, m: number, paye: boolean) => {
      const saisie = { gross: e.grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
      const jour = `${y}-${String(m).padStart(2, '0')}-28`;
      return { id: `p-${e.id}-${y}-${m}`, employeeId: e.id, employeeName: e.name, year: y, month: m, ...saisie, computed: compta.computePayslip(e, saisie, compta.baremesPaie({})),
        paidDate: paye ? jour : '', accountId: '', method: e.method, reference: '', issuedAt: jour, ...(paye ? { remisLe: jour } : {}) };
    };
    const impayes = S.map((e) => bulletin(e, vieux, 10, false));
    for (const e of S) expect(await poser('employees', e.id, e)).toBe(200);
    for (const b of [...impayes, ...S.map((e) => bulletin(e, annee, mois, true))]) expect(await poser('payslips', b.id, b)).toBe(200);
    // Un achat (un dossier qui vit : l'Accueil montre ses chiffres, pas « Bienvenue »), payé : seuls les salaires sont dus.
    const jourAchat = `${annee}-${String(mois).padStart(2, '0')}-10`;
    expect(await poser('suppliers', 'f1', { id: 'f1', name: 'Grossiste de Midoun', city: 'Djerba', paymentTermsDays: 30 })).toBe(200);
    expect(await poser('purchases', 'a1', { id: 'a1', kind: 'facture', number: 'GM-117', date: jourAchat, dueDate: jourAchat, supplierId: 'f1', category: 'Marchandises',
      currency: 'DT', exchangeRate: '', fees: 0, withholdingRate: 0, createdAt: Date.parse(`${jourAchat}T09:00:00+01:00`), attachments: [],
      payments: [{ id: 'r1', date: jourAchat, amount: 119, method: 'especes', reference: '' }],
      lines: [{ label: 'Café en grains', description: '', qty: 10, unit: 'kg', unitPrice: 10, vatRate: 19, destination: 'charge' }] })).toBe(200);
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, patron)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const fiche = (await objets()).find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, patron, { changements: [{ collection: '_racine', cle: 'company', rang: null,
      revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Gérante Essai', address: 'Houmt Souk\n4180 Djerba' } }] })).statut).toBe(200);
    const total = Math.round(impayes.reduce((a, b) => a + Number(b.computed.net), 0) * 1000) / 1000;
    expect(total % 1).not.toBe(0); // un montant qui discrimine

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, patron);
    const texte = async (sel: string) => espace(await p.locator(sel).innerText());
    const plusTard = async () => {
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
        await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
      }
    };

    // ── L'Accueil dit de quel mois sont les salaires dus, et le chiffre mène à la Paie ─────────────────────────────
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/`);
    await p.locator('#dois-salaires').waitFor({ timeout: 20_000 });
    await plusTard();
    expect(await texte('#dois-salaires')).toContain(`de salaires d'octobre ${vieux} à payer`);
    expect(await texte('#dois-salaires')).toContain(montant(total));
    await p.locator('#dois-salaires').click();
    await p.locator('#p-tabs').waitFor({ timeout: 20_000 });
    expect(new URL(p.url()).hash).toBe('#/paie');
    await plusTard();

    // ── « Le mois » : le bandeau nomme le mois impayé, combien, et mène à lui ; il ne bouge pas ; sur le mois, il paie ──────
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-impayes-b').waitFor();
    expect(await texte('#p-impayes-b b')).toBe(`Les salaires d'octobre ${vieux} ne sont pas payés : ${montant(total)} DT`);
    expect(await texte('#p-impayes-b .txt > span')).toContain('2 bulletins établis, jamais payés');
    expect(await texte('#p-impayes-go')).toBe(`Voir octobre ${vieux}`);
    const y0 = (await p.locator('#p-impayes-go').boundingBox())?.y;
    await p.locator('#p-impayes-go').click();
    await expect.poll(() => texte('#p-impayes-go')).toBe(`Payer les salaires d'octobre ${vieux}`);
    expect((await p.locator('#p-impayes-go').boundingBox())?.y).toBe(y0);
    await p.locator('#p-impayes-go').click();
    await p.locator('#ps-payer').waitFor();
    await p.locator('#ps-payer').click();
    await expect.poll(async () => (await objets()).filter((o) => o.collection === 'payslips' && impayes.some((b) => b.id === o.cle)).map((o) => Boolean(o.contenu.paidDate)), { timeout: 15_000 }).toEqual([true, true]);
    await expect.poll(() => p.locator('#p-impayes-b').count()).toBe(0);

    // ── Revenue à l'Accueil, la ligne des salaires dus s'en est allée ─────────────────────────────────────────────
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/`);
    await p.locator('[data-stat="dois"]').waitFor({ timeout: 20_000 });
    expect(await p.locator('#dois-salaires').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
