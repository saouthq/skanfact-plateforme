// 1.390.394 (N44, quatrième essai) — la Banque du Cabinet reconnaît le paiement de ce que SkanFact a calculé.
//   - le télépaiement est celui de la déclaration déposée : ses comptes et leurs montants, écrits d'un geste, et la
//     déclaration se note payée ; « Annuler » défait les deux ;
//   - le virement de masse est le net des salaires : les bulletins se notent payés, le serveur écrit leur versement (une seule
//     fois), et la Paie le dit ;
//   - l'échéance d'un prêt se partage entre le capital et ses intérêts dans « Écrire l'écriture » ;
//   - chez un client qui tient sa paie dans SkanFact, la Banque demande, elle n'écrit pas.
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { jour, monterTelephone, net, photo } from './outils-telephone.ts';

type Banc = Awaited<ReturnType<typeof monterTelephone>>;
type Ligne = { compte: string; debit: string; credit: string; libelle: string };
type Ecriture = { id: string; journal: string; piece: string; date: string; statut: string; lignes: Ligne[] };
type Calcul = { net: number; irpp: number; css: number; tfp: number; foprolos: number };
type Compta = { computePayslip: (e: unknown, i: unknown, s: unknown) => Calcul; baremesPaie: (x: unknown) => unknown };
const compta = ecranDeLaPlateforme('compta.js') as Compta;
const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
const rond = (n: number) => Math.round(n * 1000) / 1000;
const texte = (n: number) => n.toFixed(3).replace('.', ',');
const dit = (n: number) => texte(n).replace(/\B(?=(\d{3})+,)/g, ' ');
const equipe: [string, string, number][] = [['s1', 'Karim Ayadi', 2950.5], ['s2', 'Sonia Mejri', 1480.25]];
const paie = (annee: number, mois: number, plus: Record<string, unknown> = {}) => equipe.map(([id, name, grossSalary]) => {
  const e = { id, name, grossSalary, hireDate: '2024-01-01', contract: 'cdi', active: true, method: 'virement' }, saisie = { gross: grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
  return { salarie: e, bulletin: { id: `b-${id}`, employeeId: id, year: annee, month: mois, ...saisie, computed: compta.computePayslip(e, saisie, compta.baremesPaie({})), paidDate: '', accountId: '', method: 'virement', reference: '', issuedAt: `${annee}-01-31`, ...plus } };
});
const total = (l: ReturnType<typeof paie>, k: (c: Calcul) => number) => rond(l.reduce((s, x) => s + k(x.bulletin.computed), 0));

describe('1.390.394 : la Banque du Cabinet reconnaît ce que le livre doit', () => {
  let b: Banc;
  beforeAll(async () => { b = await monterTelephone('cab-dettes'); }, 120_000);
  afterAll(async () => { await b?.fermer(); });

  const releve = (ent: string, jeton: string, annee: number, lignes: [string, string, number][]) => b.api('POST', `/entreprises/${ent}/compta/releves`, jeton, { annee, compte: '532', banque: 'BIAT', fichier: 'releve.csv',
    empreinte: 'd'.repeat(64), soldeDebut: '0', soldeFin: texte(rond(lignes.reduce((s, l) => s + l[2], 0))), lignes: lignes.map(([date, libelle, montant]) => ({ date, libelle, reference: '', montant: texte(montant) })) });
  const ouvrir = async (cab: { jeton: string; cabinet: string }, hash: string) => {
    const cx = await b.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${b.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    await b.plusTard(p);
    return { cx, p, erreurs };
  };
  const gestes = (p: Page) => {
    const ligne = (t: string) => p.locator('table.bq-t [data-bq-ligne]').filter({ hasText: t });
    return { ligne, groupe: (t: string) => ligne(t).getAttribute('data-groupe'), annonce: () => p.locator('#bq-annonce').innerText().then(net, () => ''), principal: () => p.locator('#bq-principal').innerText().then(net, () => ''),
      choisir: async (t: string) => { await ligne(t).locator('td').nth(1).click(); await expect.poll(() => p.locator('.bq-lh').innerText()).toContain(t); } };
  };

  it('le télépaiement paie la déclaration et la note payée, le virement de masse note les salaires payés, et le prêt se partage', async () => {
    const cab = await b.comptable({ jeton: '', ent: '' }, false);
    const ent = String((await b.api('POST', `/cabinets/${cab.cabinet}/dossiers`, cab.jeton, { raisonSociale: 'Clinique Dentarel' })).entreprise);
    expect((await b.api('POST', `/entreprises/${ent}/compta/exercices`, cab.jeton, { annee: 2025, ouverture: [] })).motif).toBeUndefined();
    const janvier = paie(2025, 1, { valideLe: '2025-01-31' });
    expect((await b.api('POST', `/entreprises/${ent}/paie/dossier`, cab.jeton, { changements: janvier.flatMap(({ salarie, bulletin }) => [
      { collection: 'employees', cle: salarie.id, rang: null, revision: null, contenu: encoder(salarie) }, { collection: 'payslips', cle: bulletin.id, rang: null, revision: null, contenu: encoder(bulletin) }]) })).motif).toBeUndefined();
    const ecrire = (date: string, journal: string, piece: string, lignes: { compte: string; debit?: string; credit?: string }[]) => b.api('POST', `/entreprises/${ent}/compta/ecritures`, cab.jeton, { date, journal, piece, libelle: piece, lignes });
    expect((await ecrire('2025-01-31', 'OD', 'DECL-2025-01', [{ compte: '4367', debit: '1027,726' }, { compte: '4366', credit: '100,100' }, { compte: '4365', credit: '927,626' }])).motif).toBeUndefined();
    await b.api('PUT', `/entreprises/${ent}/compta/declarations/2025-01`, cab.jeton, { cases: { tvaCollectee: '1027,726', aDecaisser: '927,626' } });
    expect((await b.api('POST', `/entreprises/${ent}/compta/declarations/2025-01/pointer`, cab.jeton, { quoi: 'deposee', le: '2025-02-27' })).motif).toBeUndefined();
    const irpp = total(janvier, (c) => c.irpp + c.css), taxes = total(janvier, (c) => c.tfp + c.foprolos), nets = total(janvier, (c) => c.net), declaration = rond(927.626 + irpp + taxes);
    expect((await releve(ent, cab.jeton, 2025, [['2025-02-03', 'VIR MASSE 0042', -nets], ['2025-02-05', 'ECHEANCE PRET 0117', -1234.567], ['2025-02-28', 'TELEPAIEMENT DECLARATION MENSUELLE 01/2025', -declaration]])).motif).toBeUndefined();
    const ecritures = async () => (await b.api('GET', `/entreprises/${ent}/compta/ecritures?limite=100`, cab.jeton)).ecritures as Ecriture[];
    const banque = async () => (await ecritures()).filter((e) => e.journal === 'BQ').map((e) => [e.date, ...e.lignes.map((l) => `${l.compte} ${l.debit}/${l.credit}`)].join(' | ')).sort();
    const payee = async () => ((await b.api('GET', `/entreprises/${ent}/compta/declarations?annee=2025`, cab.jeton)).declarations as { periode: string; payee: { le: string } }[])[0]?.payee.le;

    const { cx, p, erreurs } = await ouvrir(cab, `#/dossier/${ent}/comptabilite/banque/2025`);
    const g = gestes(p);
    // ── Le télépaiement : la déclaration de janvier, ses comptes et leurs montants, avant tout geste.
    await expect.poll(() => g.groupe('TELEPAIEMENT')).toBe('prop');
    expect(net(await g.ligne('TELEPAIEMENT').innerText())).toContain(`La déclaration de janvier 2025 · ${dit(irpp)} + ${dit(taxes)} + 927,626`);
    await g.choisir('TELEPAIEMENT');
    expect((await p.locator('.bq-livre table.bq-ec tbody tr').allInnerTexts()).map(net)).toEqual([`532 TELEPAIEMENT DECLARATION MENSUELLE 01/2025 ${dit(declaration)}`,
      `4321 Déclaration de janvier 2025 ${dit(irpp)}`, `4335 Déclaration de janvier 2025 ${dit(taxes)}`, '4365 Déclaration de janvier 2025 927,626']);
    expect(net(await p.locator('#bq-dette-dit').innerText())).toBe('C\'est la déclaration de janvier 2025, déposée le 27/02/2025, ce que le livre doit encore. Elle sera notée payée du même geste.');
    await photo(p, 'cab-dette-declaration');
    await p.locator('#bq-principal').click();
    await expect.poll(g.annonce).toMatch(/La déclaration de janvier 2025 : payée au brouillard et rapprochée ; la déclaration est notée payée/);
    const paiement = `2025-02-28 | 532 0.000/${declaration.toFixed(3)} | 4321 ${irpp.toFixed(3)}/0.000 | 4335 ${taxes.toFixed(3)}/0.000 | 4365 927.626/0.000`;
    expect([await banque(), await payee()]).toEqual([[paiement], '2025-02-28']);
    // « Annuler » : ni écriture, ni paiement noté ; la ligne revient, et se repaie.
    await p.locator('#bq-annuler').click();
    await expect.poll(() => g.groupe('TELEPAIEMENT')).toBe('prop');
    expect([await banque(), await payee()]).toEqual([[], '']);
    await g.choisir('TELEPAIEMENT');
    await p.locator('#bq-principal').click();
    await expect.poll(payee, { timeout: 15_000 }).toBe('2025-02-28');

    // ── Le virement de masse : le net des bulletins de janvier. Les noter payés écrit leur versement, une seule fois.
    await expect.poll(() => g.groupe('VIR MASSE')).toBe('dec');
    await g.choisir('VIR MASSE');
    expect(net(await p.locator('#bq-dette-dit').innerText())).toBe('Ce sont les salaires de janvier 2025 : les 2 bulletins se notent payés le 03/02/2025, ce qui écrit leur versement, et la ligne s\'en rapproche.');
    expect(await g.principal()).toBe('Noter les 2 salaires payés Entrée');
    await p.locator('#bq-principal').click();
    await expect.poll(g.annonce, { timeout: 15_000 }).toMatch(/Les salaires de janvier 2025 : 2 bulletins notés payés le 03\/02\/2025, et la ligne est rapprochée/);
    const versement = `2025-02-03 | 425 ${nets.toFixed(3)}/0.000 | 532 0.000/${nets.toFixed(3)}`;
    expect(await banque()).toEqual([versement, paiement]);
    expect(await g.groupe('VIR MASSE').catch(() => 'ok')).not.toBe('dec');

    // ── L'échéance du prêt : le capital et ses intérêts, dans la même fenêtre ; la première contrepartie prend le reste.
    await g.choisir('ECHEANCE PRET');
    expect(await g.principal()).toBe('Écrire l\'écriture… Entrée');
    await p.locator('#bq-principal').click();
    const f = p.locator('#modal-root .modal').last();
    await f.locator('[name=compte]').fill('162');
    await f.locator('#bf-repartir').click();
    await f.locator('.bf-pc').fill('651');
    await f.locator('.bf-pm').fill('1234,567');
    await f.locator('#ok').click();
    // Une part qui prend tout : la fenêtre refuse, sur sa case, au lieu d'écrire une ligne à zéro.
    await expect.poll(() => p.locator('#toast').innerText().then(net)).toContain('il ne reste rien pour le 162');
    expect(await f.locator('.bf-pm').getAttribute('aria-invalid')).toBe('true');
    await f.locator('.bf-pm').fill('234,117');
    expect(net(await f.locator('#bf-reste').innerText())).toBe('La première contrepartie prend le reste : 1 000,450 DT.');
    expect(await f.locator('[name=tva]').isVisible()).toBe(false);
    await photo(p, 'cab-dette-pret');
    await f.locator('#ok').click();
    await expect.poll(() => f.locator('#bf-err').innerText({ timeout: 500 }).then(net, () => 'fermée'), { timeout: 15_000 }).toBe('fermée');
    // C'était la dernière ligne : le relevé entier est rapproché.
    await expect.poll(() => p.locator('.bq-fini2').innerText({ timeout: 500 }).then(net, () => ''), { timeout: 15_000 }).toContain('Février 2025 est rapproché');
    expect(await banque()).toEqual([versement, '2025-02-05 | 532 0.000/1234.567 | 162 1000.450/0.000 | 651 234.117/0.000', paiement]);

    // ── La Paie de janvier le dit.
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/paie/2025`);
    await p.locator('#pa-mois').waitFor({ timeout: 15_000 });
    await p.locator('#pa-mois').selectOption('1');
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 15_000 }).toMatch(/Salaires payés/);
    expect(net(await p.locator('#view').innerText())).not.toContain('0 sur 2 payés');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('le client tient sa paie dans SkanFact : la Banque dit que ce sont ses salaires et le lui demande, sans rien écrire', async () => {
    // Le mois d'avant la ligne, dans la même année qu'elle (en janvier, on se place à la fin de l'année d'avant).
    const recent = jour(-3), le = recent.slice(5, 7) === '01' ? `${Number(recent.slice(0, 4)) - 1}-12-28` : recent, annee = Number(le.slice(0, 4)), mois = Number(le.slice(5, 7)) - 1, liste = paie(annee, mois);
    const a = await b.artisan([['accounts', { id: 'biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: jour(-90), isDefault: true }], ...liste.map((x): [string, Record<string, unknown>] => ['employees', x.salarie]), ...liste.map((x): [string, Record<string, unknown>] => ['payslips', x.bulletin])]);
    const cab = await b.comptable(a, true, ['comptabilite', 'paie']);
    const nets = total(liste, (c) => c.net);
    expect((await b.api('PUT', `/cabinets/${cab.cabinet}/fiches/${a.ent}`, cab.jeton, { contenu: { contact: 'Olfa' }, revision: null })).motif).toBeUndefined();
    expect((await releve(a.ent, cab.jeton, Number(le.slice(0, 4)), [[le, 'VIR MASSE 0099', -nets]])).motif).toBeUndefined();
    const { cx, p, erreurs } = await ouvrir(cab, `#/dossier/${a.ent}/comptabilite/banque/${le.slice(0, 4)}`);
    const g = gestes(p);
    await expect.poll(() => g.groupe('VIR MASSE'), { timeout: 15_000 }).toBe('dec');
    await g.choisir('VIR MASSE');
    expect(net(await p.locator('#bq-dette-dit').innerText())).toMatch(/^Ce sont les salaires (de |d')\S+ \d{4}, qu'Olfa n'a pas notés payés dans SkanFact\. Quand ce sera fait, leur versement arrivera au livre et la ligne se rapprochera : l'écrire ici le compterait deux fois\.$/);
    expect(await g.principal()).toBe('Demander à Olfa Entrée');
    // (N47) Devant une voyelle, l'élision : « En attente d'Olfa ».
    expect(net(await p.locator('.bq-f').innerText())).toContain('En attente d\'Olfa');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
