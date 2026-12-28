// 1.390.394 — tout ce qui part vers le cabinet, ou qu'il lit, suit son mandat (quatrième essai, Y34). Une gérante paie ses cinq
// salariés, rapproche sa banque, et envoie l'état à son comptable, dont le mandat ne comprend pas la paie :
//   - le message et l'état exporté disent « 5 salaires de … », leur total, jamais un nom ni un net ;
//   - les fichiers de la Comptabilité (écritures, FEC, grand livre), l'e-mail et le lien du mois portent la paie en totaux, et
//     l'écran le dit ; ce que l'écran montre à la gérante garde les noms ;
//   - ce que le cabinet reçoit du SERVEUR (ses livres, le dossier) ne porte aucun salarié non plus ;
//   - un cabinet qui a la paie dans son mandat reçoit le détail.
import fs from 'node:fs';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { jour, monterTelephone, net, ORDINATEUR, photo } from './outils-telephone.ts';
import { choisirLeMoisDePaie } from './outils-annee.ts';
import { ouvrirOnglet, sortieDuLivre } from './livres.ts';

type Banc = Awaited<ReturnType<typeof monterTelephone>>;
type Compta = { computePayslip: (e: unknown, i: unknown, s: unknown) => { net: number }; baremesPaie: (x: unknown) => unknown };
const compta = ecranDeLaPlateforme('compta.js') as Compta;
const NOMS = ['Karim Ayadi', 'Nour Ben Salah', 'Hela Trabelsi', 'Anis Gharbi', 'Mouna Jaziri'];
// Le mois écoulé, payé son dernier jour : passé, quel que soit le jour où l'essai tourne.
const [A, M] = jour().split('-').map(Number) as [number, number];
const annee = M === 1 ? A - 1 : A, mois = M === 1 ? 12 : M - 1;
const mm = String(mois).padStart(2, '0'), dernier = `${annee}-${mm}-${new Date(Date.UTC(annee, mois, 0)).getUTCDate()}`;
const enClair = `${['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][mois - 1]} ${annee}`;
const de = /^[aeiouéèê]/.test(enClair) ? `d'${enClair}` : `de ${enClair}`;
const dernierFr = dernier.split('-').reverse().join('/');
const argent = (n: number) => n.toFixed(3).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d),)/, ' ');

const salaries = NOMS.map((name, i) => ({ id: `s${i + 1}`, name, grossSalary: 1450.375 + i * 213.125, hireDate: '2025-03-10', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'virement', iban: '', position: 'Vente' }));
const bulletins = salaries.map((e) => {
  const saisie = { gross: e.grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
  return { id: `p-${e.id}`, employeeId: e.id, year: annee, month: mois, ...saisie, computed: compta.computePayslip(e, saisie, compta.baremesPaie({})), paidDate: dernier, accountId: 'biat', method: 'virement', reference: '', issuedAt: dernier };
});
const nets = bulletins.map((b) => b.computed.net);
const TOTAL = Math.round(nets.reduce((a, n) => a + n, 0) * 1000) / 1000;
// Le relevé dit ce que la banque portait avant les salaires et l'extra : tout le reste est en cours, l'écart est nul.
const PIECES: Array<[string, Record<string, unknown>]> = [
  ['accounts', { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', opening: 30000, openingDate: `${annee}-${mm}-01`, isDefault: true, statementBalance: '30000', notes: '' }],
  ...salaries.map((e) => ['employees', e] as [string, Record<string, unknown>]), ...bulletins.map((b) => ['payslips', b] as [string, Record<string, unknown>]),
  ['movements', { id: 'extra', date: dernier, kind: 'salaire', amount: 180.25, accountId: 'biat', method: 'virement', label: 'Extra du samedi Karim Ayadi', reference: '' }],
];
// Ni un prénom, ni un nom, ni un net, écrit à la française ou comme dans un fichier.
const aucunSalarie = (texte: string, quoi: string) => {
  for (const mot of NOMS.flatMap((n) => n.split(' ').filter((x) => x.length > 3))) expect(texte, quoi).not.toContain(mot);
  for (const n of nets) for (const ecrit of [n.toFixed(3), n.toFixed(3).replace('.', ','), argent(n)]) expect(net(texte), quoi).not.toContain(ecrit);
};

describe('1.390.394 : ce que le cabinet reçoit suit son mandat', () => {
  let b: Banc;
  beforeAll(async () => { b = await monterTelephone('mandat-paie'); }, 120_000);
  afterAll(async () => { await b?.fermer(); });

  const onglet = async (p: Page, hash: string, id: string, attend: string) => {
    await p.evaluate((h) => { location.hash = h; }, hash);
    if (hash === '#/compta') await ouvrirOnglet(p, id); else await p.locator(`[data-tab="${id}"]`).first().click({ timeout: 20_000 });
    await p.locator(attend).waitFor({ timeout: 15_000 });
  };
  // Un bouton de la page, ou une ligne de « Exporter » (1.390.463).
  const fichier = async (p: Page, sortie: string | RegExp) => {
    const bouton = typeof sortie === 'string' ? p.locator(sortie) : await sortieDuLivre(p, sortie);
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 15_000 }), bouton.click()]);
    return { nom: d.suggestedFilename(), texte: fs.readFileSync(String(await d.path()), 'utf8') };
  };
  const annuler = async (p: Page) => {
    await p.evaluate(() => { location.hash = '#/paie'; });
    await p.locator('#p-tabs [data-tab="bulletins"]').click({ timeout: 20_000 });
    await choisirLeMoisDePaie(p, annee, mois);
    await p.locator('#p-sous [data-sous="bulletins"]').click();
    await p.locator('#p-body tr[data-bul="p-s1"] .row-menu-btn').click({ timeout: 15_000 });
    await p.getByRole('menuitem', { name: /Annuler le paiement/ }).click();
    await p.locator('#ap-valide').waitFor({ timeout: 10_000 });
    await p.locator('#ap-ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 15_000 }).toContain('Paiement de Karim Ayadi annulé');
    await p.locator('#toast-undo').click();
    const zone = p.locator('#msg-racine textarea').first();
    await expect.poll(() => zone.inputValue().catch(() => ''), { timeout: 15_000 }).toContain('je viens d\'annuler');
    return net(await zone.inputValue());
  };

  it('sans la paie : l\'état de la banque, les écritures, le FEC, le grand livre, l\'e-mail et le lien du mois ne portent aucun salarié ; ce que le serveur lui rend non plus', async () => {
    const a = await b.artisan(PIECES), cab = await b.comptable(a);
    const { cx, p, erreurs } = await b.ouvrir(a, '#/tresorerie', ORDINATEUR);
    await onglet(p, '#/tresorerie', 'rapprochement', '#t-etat-compta');
    // L'écran de la gérante garde ses noms ; le bouton « Envoyer l'état » attend un écart nul.
    expect(net(await p.locator('#t-pend').innerText())).toContain('Karim Ayadi');
    expect(net(await p.locator('#t-etat-compta').innerText())).toBe('Envoyer l\'état à mon comptable');
    const etat = await fichier(p, '#t-etat-csv');
    expect(etat.texte).toContain(`${dernierFr} 5 salaires ${de}`);
    aucunSalarie(etat.texte, 'l\'état exporté');
    await p.locator('#t-etat-compta').click();
    const zone = p.locator('#msg-racine textarea').first();
    await expect.poll(() => zone.inputValue().catch(() => ''), { timeout: 15_000 }).toContain('Pas encore passés à la banque');
    const message = await zone.inputValue();
    await photo(p, 'mandat-paie-message');
    expect(message.split('\n').map(net).slice(1, 5)).toEqual(['Pas encore passés à la banque :', `- ${dernierFr} · Salaires et charges : − 180,250 DT`,
      `- ${dernierFr} · 5 salaires ${de} : − ${argent(TOTAL)} DT`, expect.stringMatching(/^Solde dans SkanFact : /)]);
    aucunSalarie(message, 'le message');
    await zone.fill('');

    // La Comptabilité : la page montre les noms, les fichiers non, et elle le dit.
    await onglet(p, '#/compta', 'ecritures', '#lv-exporter');
    await p.evaluate(() => { const w = window as unknown as { mails: string[] }; w.mails = []; const clic = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.href.startsWith('mailto:')) w.mails.push(decodeURIComponent(this.href)); else clic.call(this); }; });
    if (await p.locator('#c-year').inputValue() !== String(annee)) await p.locator('#c-year').selectOption(String(annee));
    await p.locator('#c-month').selectOption(mm);
    await p.locator('#ecr-t').waitFor();
    expect(net(await p.locator('#ecr-t').innerText())).toContain('Karim Ayadi');
    expect(net(await p.locator('#paie-en-totaux').innerText())).toBe('Dans les fichiers exportés d\'ici, la paie est en totaux, sans le nom ni le net d\'un salarié : ton cabinet n\'a pas la paie dans son mandat. Salarié par salarié, c\'est le journal de paie, dans ta Paie.');
    await p.locator('#paie-en-totaux').scrollIntoViewIfNeeded();
    await photo(p, 'mandat-paie-ecritures');
    const ecritures = await fichier(p, /Les écritures, pour un tableur/), fec = await fichier(p, /Le fichier FEC/);
    expect(ecritures.nom).toBe(`ecritures-${annee}-${mm}.csv`);
    for (const f of [ecritures, fec]) { expect(f.texte).toContain(`Paiement salaire ${enClair}`); aucunSalarie(f.texte, f.nom); }
    const jointe = await fichier(p, /Envoyer/);
    aucunSalarie(jointe.texte, 'le fichier de l\'e-mail');
    const mail = (await p.evaluate(() => (window as unknown as { mails: string[] }).mails)).join('\n');
    // L'e-mail annonce les lignes du fichier qu'il accompagne, pas celles de l'écran.
    expect(net(mail)).toContain(`${jointe.texte.trim().split('\r\n').length - 1} lignes, `);
    expect(net(mail)).toContain('La paie y est en totaux, sans le détail par salarié.');
    await p.locator('#c-plus').click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Les ajouter', exact: true }).click();
    await ouvrirOnglet(p, 'grandlivre');
    await p.locator('#gl-csv').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#c-body').innerText())).toContain('Karim Ayadi');
    const gl = await fichier(p, '#gl-csv');
    expect(gl.texte).toContain(`Paiement salaire ${enClair}`);
    aucunSalarie(gl.texte, gl.nom);

    // Le lien du mois, pour un comptable hors de SkanFact : ce qui monte au serveur.
    const montes: { nom: string; texte: string }[] = [];
    p.on('request', (r) => { if (r.method() === 'POST' && /\/liens-du-mois\/[^/]+\/fichiers$/.test(r.url())) { const c = r.postDataJSON() as { nom: string; contenu: string }; montes.push({ nom: c.nom, texte: Buffer.from(c.contenu, 'base64').toString('utf8') }); } });
    await p.evaluate(() => { location.hash = '#/parametres/comptable'; });
    await p.locator('#lm-creer').click({ timeout: 20_000 });
    await p.locator('#lm-adresse').waitFor({ timeout: 60_000 });
    expect(montes.filter((f) => f.texte.includes(`Paiement salaire ${enClair}`))).toHaveLength(2);
    for (const f of montes) aucunSalarie(f.texte, `lien du mois, ${f.nom}`);
    await p.locator('#modal-root [data-close]').first().click();

    // Et ce que le cabinet lit DU SERVEUR : ses livres et le dossier, sans un salarié (les totaux de la paie y sont).
    type Livre = { ecritures: { libelle: string; lignes: { libelle: string }[] }[] };
    const livres = async () => (await b.api('GET', `/entreprises/${a.ent}/compta/ecritures?du=${annee}-${mm}-01&au=${dernier}&limite=200`, cab.jeton)) as unknown as Livre;
    await expect.poll(async () => (await livres()).ecritures.length, { timeout: 20_000 }).toBeGreaterThan(2);
    const lus = await livres();
    expect(lus.ecritures.filter((e) => e.libelle === 'Salaires et charges')).toHaveLength(1);
    aucunSalarie(JSON.stringify(lus), 'les livres du cabinet');
    aucunSalarie(JSON.stringify(await b.api('GET', `/entreprises/${a.ent}/dossier-v10`, cab.jeton)), 'le dossier, lu par le cabinet');

    // Le mois validé par le cabinet, un paiement qui s'annule : « Le dire à mon comptable » ne nomme personne.
    expect((await b.api('POST', `/entreprises/${a.ent}/compta/valider`, cab.jeton, { jusqua: dernier })).jusqua).toBe(dernier);
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await b.plusTard(p);
    const annule = await annuler(p);
    expect(annule).toContain(`je viens d'annuler le paiement du salaire ${de}, daté du ${dernierFr} : il tombait`);
    aucunSalarie(annule, 'le message d\'un paiement annulé');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('avec la paie dans son mandat, le cabinet reçoit le détail', async () => {
    const a = await b.artisan(PIECES), cab = await b.comptable(a, true, ['comptabilite', 'declarations', 'paie']);
    const { cx, p, erreurs } = await b.ouvrir(a, '#/tresorerie', ORDINATEUR);
    await onglet(p, '#/tresorerie', 'rapprochement', '#t-etat-compta');
    await p.locator('#t-etat-compta').click();
    const zone = p.locator('#msg-racine textarea').first();
    await expect.poll(() => zone.inputValue().catch(() => ''), { timeout: 15_000 }).toContain('Pas encore passés à la banque');
    const message = net(await zone.inputValue());
    bulletins.forEach((x, i) => expect(message).toContain(`- ${dernierFr} · Salaire ${enClair} · ${NOMS[i]} : − ${argent(x.computed.net)} DT`));
    expect(message).not.toContain('5 salaires');
    await zone.fill('');
    await onglet(p, '#/compta', 'ecritures', '#lv-exporter');
    if (await p.locator('#c-year').inputValue() !== String(annee)) await p.locator('#c-year').selectOption(String(annee));
    await p.locator('#c-month').selectOption(mm);
    expect(await p.locator('#paie-en-totaux').count()).toBe(0);
    expect((await fichier(p, /Les écritures, pour un tableur/)).texte).toContain('Karim Ayadi');
    expect((await b.api('POST', `/entreprises/${a.ent}/compta/valider`, cab.jeton, { jusqua: dernier })).jusqua).toBe(dernier);
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await b.plusTard(p);
    expect(await annuler(p)).toContain(`le paiement du salaire de Karim Ayadi ${de}, daté du ${dernierFr} (${argent(nets[0] ?? 0)} DT)`);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('« Demander une correction… » porte un nom et un net : seul un cabinet qui a la paie la reçoit', async () => {
    const aPayer = PIECES.map(([c, x]) => [c, c === 'payslips' ? { ...x, paidDate: '', accountId: '' } : x] as [string, Record<string, unknown>]);
    const bandeau = async (perimetre?: string[]) => {
      const a = await b.artisan(aPayer);
      await b.societe(a, { paieMode: 'tenue' });
      await b.comptable(a, true, perimetre);
      const { cx, p } = await b.ouvrir(a, '#/paie', ORDINATEUR);
      await p.locator('#p-tabs [data-tab="bulletins"]').click({ timeout: 20_000 });
      await choisirLeMoisDePaie(p, annee, mois);
      await p.locator('#p-sous [data-sous="bulletins"]').click();
      await p.locator('#p-prep-b').waitFor({ timeout: 20_000 });
      const n = await p.locator('#p-dem-corr').count();
      await cx.close();
      return n;
    };
    expect([await bandeau(), await bandeau(['comptabilite', 'paie'])]).toEqual([0, 1]);
  }, 120_000);
});
