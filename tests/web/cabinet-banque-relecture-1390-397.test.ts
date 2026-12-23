// 1.390.397 — la relecture de la Banque du Cabinet, à la souris.
//   - une dette et une facture du même montant : la personne choisit ; une partie d'une déclaration dit ce qui reste ;
//   - un rapprochement raté, le réseau coupé : le même paiement ne s'écrit jamais deux fois, et « Annuler » le retire ;
//   - une règle vers le 401 demande quel fournisseur ; le nom proposé suit le compte corrigé ; un partage dit la TVA perdue ;
//   - les salaires de décembre payés en janvier se notent payés ; sans la paie, aucune page fermée ; la Paie s'ouvre sur LE mois ;
//   - chez un client relié : le double se lit avant d'écrire, une question met la ligne en attente, et un rôle sans le droit
//     de noter la déclaration payée ne se le voit pas promettre.
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { jour, monterTelephone, net, photo } from './outils-telephone.ts';

type Banc = Awaited<ReturnType<typeof monterTelephone>>;
type Ligne = { compte: string; tiers: string; debit: string; credit: string };
type Ecriture = { id: string; journal: string; piece: string; date: string; lignes: Ligne[] };
type Compta = { computePayslip: (e: unknown, i: unknown, s: unknown) => { net: number; irpp: number; css: number; tfp: number; foprolos: number }; baremesPaie: (x: unknown) => unknown };
const compta = ecranDeLaPlateforme('compta.js') as Compta;
const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
const rond = (n: number) => Math.round(n * 1000) / 1000, texte = (n: number) => n.toFixed(3).replace('.', ',');
const dit = (n: number) => texte(n).replace(/\B(?=(\d{3})+,)/g, ' ');
const equipe: [string, string, number][] = [['s1', 'Karim Ayadi', 2950.5], ['s2', 'Sonia Mejri', 1480.25]];
const paie = (annee: number, mois: number, plus: Record<string, unknown> = {}) => equipe.map(([id, name, grossSalary]) => {
  const e = { id, name, grossSalary, hireDate: '2023-01-01', contract: 'cdi', active: true, method: 'virement' }, saisie = { gross: grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
  return { salarie: e, bulletin: { id: `b-${id}-${annee}-${mois}`, employeeId: id, year: annee, month: mois, ...saisie, computed: compta.computePayslip(e, saisie, compta.baremesPaie({})), paidDate: '', accountId: '', method: 'virement', reference: '', issuedAt: `${annee}-${String(mois).padStart(2, '0')}-28`, ...plus } };
});
const nets = (l: ReturnType<typeof paie>) => rond(l.reduce((s, x) => s + x.bulletin.computed.net, 0));

describe('1.390.397 : la Banque du Cabinet, relue', () => {
  let b: Banc;
  beforeAll(async () => { b = await monterTelephone('cab-relue'); }, 120_000);
  afterAll(async () => { await b?.fermer(); });

  type Cab = { jeton: string; cabinet: string };
  const ok = async (r: Promise<Record<string, unknown>>) => { const x = await r; expect(x.motif).toBeUndefined(); return x; };
  const releve = (ent: string, jeton: string, annee: number, lignes: [string, string, number][]) => ok(b.api('POST', `/entreprises/${ent}/compta/releves`, jeton, { annee, compte: '532', banque: 'BIAT', fichier: 'releve.csv',
    empreinte: 'e'.repeat(64), soldeDebut: '0', soldeFin: texte(rond(lignes.reduce((s, l) => s + l[2], 0))), lignes: lignes.map(([date, libelle, montant]) => ({ date, libelle, reference: '', montant: texte(montant) })) }));
  const ecrire = (ent: string, jeton: string, date: string, journal: string, piece: string, lignes: [string, number, number, string?][]) => ok(b.api('POST', `/entreprises/${ent}/compta/ecritures`, jeton, { date, journal, piece, libelle: piece,
    lignes: lignes.map(([compte, debit, credit, tiers]) => ({ compte, ...(debit ? { debit: texte(debit) } : {}), ...(credit ? { credit: texte(credit) } : {}), ...(tiers ? { tiers } : {}) })) }));
  const bulletins = (ent: string, jeton: string, l: ReturnType<typeof paie>, avecSalaries: boolean) => ok(b.api('POST', `/entreprises/${ent}/paie/dossier`, jeton, { changements: l.flatMap(({ salarie, bulletin }) => [
    ...(avecSalaries ? [{ collection: 'employees', cle: salarie.id, rang: null, revision: null, contenu: encoder(salarie) }] : []), { collection: 'payslips', cle: bulletin.id, rang: null, revision: null, contenu: encoder(bulletin) }]) }));
  const banque = async (ent: string, jeton: string) => ((await b.api('GET', `/entreprises/${ent}/compta/ecritures?limite=200`, jeton)).ecritures as Ecriture[])
    .filter((e) => e.journal === 'BQ').map((e) => `${e.date} ${e.lignes.map((l) => `${l.compte}${l.tiers ? ` ${l.tiers}` : ''} ${l.debit}/${l.credit}`).join(' | ')}`).sort();
  const ouvrir = async (cab: Cab, hash: string, avant?: (p: Page) => Promise<unknown>) => {
    const cx = await b.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    if (avant) await avant(p);
    await p.goto(`${b.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    await b.plusTard(p);
    return { cx, p, erreurs };
  };
  const gestes = (p: Page) => {
    const ligne = (t: string) => p.locator('table.bq-t [data-bq-ligne]').filter({ hasText: t }), texteDe = (s: string) => p.locator(s).first().innerText({ timeout: 700 }).then(net, () => '');
    return { ligne, groupe: (t: string) => ligne(t).getAttribute('data-groupe', { timeout: 700 }).catch(() => ''), sous: async (t: string) => net(await ligne(t).locator('.bq-p').first().innerText()), texteDe,
      principal: () => texteDe('#bq-principal'), phrase: () => texteDe('#bq-dette-dit'), annonce: () => texteDe('#bq-annonce'), toast: () => texteDe('#toast'),
      choisir: async (t: string) => { await ligne(t).locator('td').nth(1).click(); await expect.poll(() => texteDe('.bq-lh'), { timeout: 10_000 }).toContain(t.slice(0, 30)); } };
  };

  it('le même paiement ne s\'écrit jamais deux fois ; une facture ou une dette, la personne choisit ; le 401 demande lequel', async () => {
    const cab = await b.comptable({ jeton: '', ent: '' }, false), j = cab.jeton;
    const ent = String((await b.api('POST', `/cabinets/${cab.cabinet}/dossiers`, j, { raisonSociale: 'Clinique Dentarel' })).entreprise);
    await ok(b.api('POST', `/entreprises/${ent}/compta/exercices`, j, { annee: 2025, ouverture: [] }));
    const reglages = await b.api('GET', `/cabinets/${cab.cabinet}/reglages`, j);
    await ok(b.api('PUT', `/cabinets/${cab.cabinet}/reglages`, j, { contenu: { ...(reglages.contenu as object ?? {}), libelles: [{ motif: 'STEG', compte: '6061', tva: { taux: '19', compte: '4366' } }, { motif: 'MEDEQUIP', compte: '401' }] }, revision: reglages.revision ?? null }));
    await ecrire(ent, j, '2025-01-31', 'OD', 'DECL-2025-01', [['4367', 500, 0], ['4365', 0, 500]]);
    await ecrire(ent, j, '2025-02-28', 'OD', 'DECL-2025-02', [['6400', 1105.227, 0], ['4367', 927.626, 0], ['4321', 0, 868.123], ['4335', 0, 237.104], ['4365', 0, 927.626]]);
    for (const [piece, compte, tiers, m] of [['F-9', '401', 'ALPHA SA', 500], ['ME-1', '401', 'MEDEQUIP TUNISIE', 900], ['LOY-02', '401', 'IMMOBILIERE ENNASR', 1500], ['AL-1', '4011001', 'DELTA', 120.5], ['BE-1', '4011002', 'BETA', 700]] as const) await ecrire(ent, j, '2025-02-10', 'AC', piece, [['601', m, 0], [compte, 0, m, tiers]]);
    await releve(ent, j, 2025, [['2025-03-01', 'TELEPAIEMENT DECLARATION', -500], ['2025-03-05', 'VIR IMMOBILIERE ENNASR 1', -1500], ['2025-03-06', 'VIR IMMOBILIERE ENNASR 2', -1500], ['2025-03-10', 'TELEPAIEMENT RETENUES', -1795.749],
      ['2025-03-12', 'VIR EMIS 0777', -333.333], ['2025-03-14', 'PRLV STEG 0042', -238], ['2025-03-15', 'VIR EMIS MEDEQUIP TUNISIE', -444.444]]);
    const { cx, p, erreurs } = await ouvrir(cab, `#/dossier/${ent}/comptabilite/banque/2025`), g = gestes(p);

    // ── 500,000 : la déclaration de janvier, ou la facture F-9 ? Rien au libellé ne le dit : ni l'une ni l'autre n'est sûre.
    await expect.poll(() => g.groupe('TELEPAIEMENT DECLARATION')).toBe('dec');
    expect(await g.sous('TELEPAIEMENT DECLARATION')).toBe('La déclaration de janvier 2025 ou F-9 · ALPHA SA · au même montant : à toi de choisir');
    await g.choisir('TELEPAIEMENT DECLARATION');
    expect(await g.principal()).toBe('');
    await p.locator('[data-bq-dette]').click();
    await expect.poll(g.principal).toBe('Écrire et rapprocher Entrée');
    await photo(p, 'cab-relue-choix');

    // ── Le réseau coupé : l'écriture est gardée, « Annuler » la retire ; rien n'est au serveur.
    await cx.setOffline(true);
    await p.locator('#bq-principal').click();
    await expect.poll(g.annonce, { timeout: 15_000 }).toContain('La déclaration de janvier 2025 : l\'écriture est gardée sur ce poste ; elle part au serveur au retour du réseau, puis se rapproche');
    await p.locator('#bq-annuler').click();
    await expect.poll(() => g.sous('TELEPAIEMENT DECLARATION'), { timeout: 15_000 }).toContain('La déclaration de janvier 2025 ou F-9');
    await cx.setOffline(false);

    // ── La même facture du même montant, deux fois : la seconde ligne le dit, au lieu de « pas du même montant ».
    expect(await g.groupe('ENNASR 1')).toBe('prop');
    expect(await g.sous('ENNASR 2')).toBe('LOY-02 · IMMOBILIERE ENNASR · du même montant, déjà proposée à la ligne du 05/03/2025 : payée deux fois ?');

    // ── Une partie de la déclaration : elle le dit, avec ce qui reste. Le rapprochement rate : l'écriture est là, une seule fois.
    expect([await g.groupe('TELEPAIEMENT RETENUES'), await g.sous('TELEPAIEMENT RETENUES')]).toEqual(['dec', 'Une partie de la déclaration de février 2025 · il en resterait 237,104']);
    await g.choisir('TELEPAIEMENT RETENUES');
    expect(await g.phrase()).toBe('C\'est une partie de la déclaration de février 2025, ce que le livre doit encore ; il en restera 237,104 DT.');
    expect(await banque(ent, j)).toEqual([]);
    await p.route('**/rapprochements', (r) => r.abort('failed'));
    await p.locator('#bq-principal').click();
    await expect.poll(g.toast, { timeout: 15_000 }).toContain('L\'écriture est au brouillard, mais la ligne n\'est pas rapprochée');
    const partie = '2025-03-10 532 0.000/1795.749 | 4321 868.123/0.000 | 4365 927.626/0.000';
    expect(await banque(ent, j)).toEqual([partie]);
    await expect.poll(() => g.groupe('TELEPAIEMENT RETENUES'), { timeout: 15_000 }).toBe('prop');
    await p.unroute('**/rapprochements');
    await g.choisir('TELEPAIEMENT RETENUES');
    expect(await g.principal()).toBe('Rapprocher Entrée');
    await p.locator('#bq-principal').click();
    await expect.poll(() => g.groupe('TELEPAIEMENT RETENUES'), { timeout: 15_000 }).toBe('');
    expect(await banque(ent, j)).toEqual([partie]);

    // ── Une règle vers le 401 : la fenêtre s'ouvre, le nom lu au libellé est proposé, et l'écriture le porte.
    await g.choisir('VIR EMIS MEDEQUIP');
    expect(await g.principal()).toBe('Écrire l\'écriture… Entrée');
    await p.locator('#bq-principal').click();
    const f = p.locator('#modal-root .modal').last();
    expect([await f.locator('[name=compte]').inputValue(), await f.locator('[name=tiers]').inputValue()]).toEqual(['401', 'MEDEQUIP TUNISIE']);
    await f.locator('#ok').click();
    await expect.poll(async () => (await banque(ent, j)).at(-1), { timeout: 15_000 }).toBe('2025-03-15 532 0.000/444.444 | 401 MEDEQUIP TUNISIE 444.444/0.000');

    // ── Le compte corrigé : le nom proposé suit, tant que personne ne l'a tapé.
    await g.choisir('VIR EMIS 0777');
    await p.locator('#bq-principal').click();
    await f.locator('[name=compte]').fill('4011001');
    await expect.poll(() => f.locator('[name=tiers]').inputValue()).toBe('DELTA');
    await f.locator('[name=compte]').fill('4011002');
    await expect.poll(() => f.locator('[name=tiers]').inputValue()).toBe('BETA');
    await f.locator('[name=tiers]').fill('BETA SARL');
    await f.locator('[name=compte]').fill('4011001');
    expect(await f.locator('[name=tiers]').inputValue()).toBe('BETA SARL');
    await f.locator('[name=compte]').fill('4011002');
    await f.locator('[name=tiers]').fill('BETA');
    await f.locator('#ok').click();
    await expect.poll(() => banque(ent, j), { timeout: 15_000 }).toContain('2025-03-12 532 0.000/333.333 | 4011002 BETA 333.333/0.000');

    // ── Partager une ligne dont la règle sépare la TVA : la fenêtre dit qu'elle n'est plus comptée.
    await g.choisir('PRLV STEG');
    await p.locator('#bq-autre').click();
    await f.locator('#bf-repartir').click();
    expect(net(await f.locator('#bf-reste').innerText())).toBe('La première contrepartie prend le reste : 238,000 DT. La TVA de la règle n\'est plus comptée : ajoute-la comme une part si elle se récupère.');
    await photo(p, 'cab-relue-partage-tva');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('décembre payé en janvier se note payé, une seule fois ; sans la paie, la Banque dit qui peut le faire ; la Paie s\'ouvre sur son mois', async () => {
    const cab = await b.comptable({ jeton: '', ent: '' }, false), j = cab.jeton;
    const ent = String((await b.api('POST', `/cabinets/${cab.cabinet}/dossiers`, j, { raisonSociale: 'Café des Arts' })).entreprise);
    const decembre = paie(2024, 12, { valideLe: '2024-12-31' }), janvier = paie(2025, 1), fevrier = paie(2025, 2, { valideLe: '2025-02-28' }), du = nets(decembre);
    await ok(b.api('POST', `/entreprises/${ent}/compta/exercices`, j, { annee: 2025, ouverture: [{ compte: '532', debit: texte(du) }, { compte: '425', credit: texte(du) }] }));
    // Janvier n'est pas validé (un montant à lui) ; février l'est.
    janvier.forEach((x) => { x.salarie.grossSalary = 1700.5; x.bulletin.gross = 1700.5; x.bulletin.computed = compta.computePayslip(x.salarie, x.bulletin, compta.baremesPaie({})); });
    await bulletins(ent, j, decembre, true);
    await bulletins(ent, j, [...janvier, ...fevrier], false);
    await releve(ent, j, 2025, [['2025-01-03', 'VIR SALAIRES 12/2024', -du], ['2025-02-03', 'VIR MASSE 0201', -nets(janvier)]]);
    const { cx, p, erreurs } = await ouvrir(cab, `#/dossier/${ent}/comptabilite/banque/2025`), g = gestes(p);

    await expect.poll(() => g.groupe('VIR SALAIRES 12/2024')).toBe('dec');
    await g.choisir('VIR SALAIRES 12/2024');
    expect(await g.phrase()).toBe('Ce sont les salaires repris à l\'ouverture : les 2 bulletins de décembre 2024 se notent payés le 03/01/2025, ce qui écrit leur versement, et la ligne s\'en rapproche.');
    await photo(p, 'cab-relue-decembre');
    await p.locator('#bq-principal').click();
    await expect.poll(g.annonce, { timeout: 15_000 }).toContain('2 bulletins notés payés le 03/01/2025, et la ligne est rapprochée de leur versement');
    expect(await banque(ent, j)).toEqual([`2025-01-03 425 ${du.toFixed(3)}/0.000 | 532 0.000/${du.toFixed(3)}`]);

    // ── Janvier n'est pas validé : la Paie s'ouvre sur janvier, pas sur février, le dernier mois qui a ses bulletins.
    await g.choisir('VIR MASSE 0201');
    expect(await g.principal()).toBe('Ouvrir la Paie Entrée');
    await p.locator('#bq-principal').click();
    await expect.poll(() => p.locator('#pa-mois').inputValue().catch(() => ''), { timeout: 15_000 }).toBe('1');
    expect(erreurs).toEqual([]);
    await cx.close();

    // ── Quelqu'un dont le rôle n'ouvre pas la paie : aucun bulletin à lire, aucune page à ouvrir ; la phrase dit qui peut.
    const refus = async (q: Page) => { await q.route('**/paie/dossier*', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ motif: 'La paie de ce dossier ne t\'est pas ouverte.' }) }) : r.continue())); };
    const s = await ouvrir(cab, `#/dossier/${ent}/comptabilite/banque/2025`, refus), h = gestes(s.p);
    await expect.poll(() => h.sous('VIR MASSE 0201'), { timeout: 15_000 }).toBe('Les salaires de janvier 2025 · à noter payés par qui fait la paie');
    await h.choisir('VIR MASSE 0201');
    expect(await h.phrase()).toBe('Ce sont les salaires de janvier 2025, et la paie de ce dossier ne t\'est pas ouverte. Demande à qui la fait de les noter payés au 03/02/2025 : leur versement s\'écrira, et la ligne se rapprochera. L\'écrire ici le compterait deux fois.');
    expect(await h.principal()).toBe('');
    expect(net(await s.p.locator('.bq-livre').innerText())).not.toMatch(/0 bulletin|Ouvrir la Paie/);
    await photo(s.p, 'cab-relue-sans-paie');
    expect(s.erreurs).toEqual([]);
    await s.cx.close();
  }, 240_000);

  it('chez un client relié, le double se lit avant d\'écrire, une question met la ligne en attente, et un rôle ne promet que ce qu\'il peut', async () => {
    // Les deux mois d'avant la ligne, dans la même année qu'elle (en janvier et février, on se place à la fin de l'année d'avant).
    const recent = jour(-3), le = recent.slice(5, 7) < '03' ? `${Number(recent.slice(0, 4)) - 1}-12-28` : recent, annee = Number(le.slice(0, 4)), mois = Number(le.slice(5, 7)) - 1;
    const m = `${annee}-${String(mois).padStart(2, '0')}`, liste = paie(annee, mois);
    const a = await b.artisan([['accounts', { id: 'biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: `${annee}-01-01`, isDefault: true }], ...liste.map((x): [string, Record<string, unknown>] => ['employees', x.salarie]), ...liste.map((x): [string, Record<string, unknown>] => ['payslips', x.bulletin])]);
    const cab = await b.comptable(a, true, ['comptabilite', 'declarations', 'paie']), j = cab.jeton;
    await ok(b.api('PUT', `/cabinets/${cab.cabinet}/fiches/${a.ent}`, j, { contenu: { contact: 'Olfa' }, revision: null }));
    const avant = `${annee}-${String(mois - 1).padStart(2, '0')}`;
    await ecrire(a.ent, j, `${avant}-28`, 'OD', `DECL-${avant}`, [['4367', 501.101, 0], ['4365', 0, 501.101]]);
    await ecrire(a.ent, j, `${m}-28`, 'OD', `DECL-${m}`, [['4367', 602.202, 0], ['4365', 0, 602.202]]);
    // Ce que la déclaration de ce mois-là doit : sa TVA, et les retenues que la paie de SkanFact y a portées.
    const duMois = rond(602.202 + liste.reduce((t, { bulletin: { computed: c } }) => t + c.irpp + c.css + c.tfp + c.foprolos, 0));
    await b.api('PUT', `/entreprises/${a.ent}/compta/declarations/${avant}`, j, { cases: { tvaCollectee: '501,101', aDecaisser: '501,101' } });
    await ok(b.api('POST', `/entreprises/${a.ent}/compta/declarations/${avant}/pointer`, j, { quoi: 'deposee', le }));
    await releve(a.ent, j, annee, [[le, 'TELEPAIEMENT A', -501.101], [le, 'TELEPAIEMENT B', -duMois], [le, 'VIR MASSE 0099', -nets(liste)]]);

    // ── Un collaborateur en saisie : la déclaration ne lui est pas promise « notée payée ».
    const email = `saisie-${Date.now()}@exemple.tn`;
    await b.api('POST', '/inscription', undefined, { email, nom: 'Anis Trabelsi', motDePasse: 'Un-bon-mot-de-passe' });
    const anis = String((await b.api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
    await b.api('POST', '/moi/code', anis, { methode: 'application' });
    const inv = await b.api('POST', `/cabinets/${cab.cabinet}/invitations`, j, { email, role: 'saisie' });
    await ok(b.api('POST', '/invitations/accepter', anis, { jeton: inv.jeton }));
    const membre = ((await b.api('GET', `/cabinets/${cab.cabinet}/equipe`, j)).membres as { membre: string; nom: string }[]).find((x) => x.nom === 'Anis Trabelsi')?.membre;
    const mandat = ((await b.api('GET', `/cabinets/${cab.cabinet}/portefeuille`, j)).dossiers as { entreprise: string; mandat: string }[]).find((x) => x.entreprise === a.ent)?.mandat;
    await ok(b.api('PUT', `/cabinets/${cab.cabinet}/mandats/${mandat}/affectations/${membre}`, j, { role: 'saisie' }));
    const s = await ouvrir({ jeton: anis, cabinet: cab.cabinet }, `#/dossier/${a.ent}/comptabilite/banque/${annee}`), h = gestes(s.p);
    await expect.poll(() => h.groupe('TELEPAIEMENT A'), { timeout: 15_000 }).toBe('prop');
    await h.choisir('TELEPAIEMENT A');
    expect(await h.phrase()).toMatch(/Sonia la notera payée : ton rôle ne le permet pas\. Si Olfa note aussi ce paiement dans SkanFact, il viendra en double : dis-le-lui\.$/);
    expect(await h.phrase()).not.toContain('Elle sera notée payée du même geste');

    // ── Le lot : chaque ligne porte l'avertissement, la fenêtre le redit avant d'écrire, et le message dit qui notera la déclaration.
    expect(await h.sous('TELEPAIEMENT A')).toContain('ce que le livre doit, au millime · en double si Olfa la note aussi');
    expect(await h.sous('TELEPAIEMENT B')).toContain(' + 602,202 · en double si Olfa la note aussi');
    await s.p.locator('[data-bq-valider]').first().click();
    const lot = s.p.locator('#modal-root .modal').last();
    expect(net(await lot.innerText())).toMatch(/^Écrire 2 paiements d'Olfa \? La déclaration .* : 501,101 DT La déclaration .* DT Si Olfa les note aussi payés dans SkanFact, ils viendront en double : dis-le-lui\. Annuler Rapprocher$/);
    expect(net(await lot.innerText())).toContain(`${dit(duMois)} DT`);
    await photo(s.p, 'cab-relue-double');
    await lot.locator('#no').click();
    expect(await banque(a.ent, j)).toEqual([]);
    await s.p.locator('[data-bq-valider]').first().click();
    await lot.locator('#ok').click();
    await expect.poll(async () => (await banque(a.ent, j)).length, { timeout: 15_000 }).toBe(2);
    await expect.poll(h.toast, { timeout: 15_000 }).toMatch(/^2 lignes rapprochées.*Sonia la notera payée : ton rôle ne le permet pas\./);
    expect(s.erreurs).toEqual([]);
    await s.cx.close();

    // ── Ses salaires : une question de la ligne, qui passe en attente ; pas une pièce à photographier.
    const { cx, p, erreurs } = await ouvrir(cab, `#/dossier/${a.ent}/comptabilite/banque/${annee}`), g = gestes(p), f = p.locator('#modal-root .modal').last();
    await expect.poll(() => g.groupe('VIR MASSE'), { timeout: 15_000 }).toBe('dec');
    await g.choisir('VIR MASSE');
    expect(await g.principal()).toBe('Demander à Olfa Entrée');
    await p.locator('#bq-principal').click();
    expect(net(await f.locator('#qf-texte').inputValue())).toContain(`Ta banque montre ${dit(nets(liste))} DT sortis le`);
    expect(net(await f.innerText())).not.toMatch(/à la place du trou|photo/);
    await f.locator('#qf-envoyer').click();
    await expect.poll(() => g.groupe('VIR MASSE'), { timeout: 15_000 }).toBe('att');
    await photo(p, 'cab-relue-attente');

    // ── Olfa les note payés : le versement est au livre, la ligne le propose, la question ne la retient plus.
    const lus = (await b.api('GET', `/entreprises/${a.ent}/paie/dossier`, a.jeton)).objets as { collection: string; cle: string; rang: number; revision: number; contenu: Record<string, unknown> }[];
    await ok(b.api('POST', `/entreprises/${a.ent}/paie/dossier`, a.jeton, { changements: lus.filter((x) => x.collection === 'payslips').map((x) => ({ collection: x.collection, cle: x.cle, rang: x.rang, revision: x.revision, contenu: { ...x.contenu, paidDate: le, accountId: 'biat' } })) }));
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await expect.poll(() => g.groupe('VIR MASSE'), { timeout: 20_000 }).toBe('prop');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 300_000);
});
