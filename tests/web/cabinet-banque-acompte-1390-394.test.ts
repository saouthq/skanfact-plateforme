// 1.390.394 (N45, quatrième essai) — la Banque du Cabinet, à la souris : l'acompte sur une facture se règle en partie et dit ce
// qui reste ; une facture se paie moins son avoir, et les deux se lettrent ; « Écrire l'écriture » au 401 demande lequel.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { monterTelephone, net, photo } from './outils-telephone.ts';

type Ligne = { compte: string; debit: string; credit: string; tiers: string | null; lettre: string | null };
type Ecriture = { id: string; journal: string; piece: string; statut: string; lignes: Ligne[] };

describe('1.390.394 : l\'acompte, l\'avoir et le fournisseur, dans la Banque', () => {
  let b: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { b = await monterTelephone('cab-acompte'); }, 120_000);
  afterAll(async () => { await b?.fermer(); });

  it('un acompte se règle en partie, une facture se paie moins son avoir, et le 401 demande quel fournisseur', async () => {
    const cab = await b.comptable({ jeton: '', ent: '' }, false);
    const ent = String((await b.api('POST', `/cabinets/${cab.cabinet}/dossiers`, cab.jeton, { raisonSociale: 'Clinique Dentarel' })).entreprise);
    expect((await b.api('POST', `/entreprises/${ent}/compta/exercices`, cab.jeton, { annee: 2025, ouverture: [] })).motif).toBeUndefined();
    const ecrire = async (date: string, piece: string, lignes: { compte: string; tiers?: string; debit?: string; credit?: string }[]) => String((await b.api('POST', `/entreprises/${ent}/compta/ecritures`, cab.jeton, { date, journal: 'AC', piece, libelle: piece, lignes })).id);
    const achat = (date: string, piece: string, tiers: string, ttc: string) => ecrire(date, piece, [{ compte: '601', debit: ttc }, { compte: '401', tiers, credit: ttc }]);
    const ids = [await achat('2025-02-10', 'ME-311', 'MEDEQUIP TUNISIE', '8093,000'), await achat('2025-02-12', 'ST-88', 'Stérilab', '900,250'),
      await ecrire('2025-02-20', 'AV-9', [{ compte: '401', tiers: 'Stérilab', debit: '150,125' }, { compte: '609', credit: '150,125' }])];
    expect((await b.api('POST', `/entreprises/${ent}/compta/ecritures/valider`, cab.jeton, { ids })).motif).toBeUndefined();
    expect((await b.api('POST', `/entreprises/${ent}/compta/releves`, cab.jeton, { annee: 2025, compte: '532', banque: 'BIAT', fichier: 'mars.csv', empreinte: 'e'.repeat(64), soldeDebut: '0', soldeFin: '-5083,458', lignes: [
      { date: '2025-03-04', libelle: 'VIR EMIS MEDEQUIP TUNISIE ACOMPTE ME-311', reference: '', montant: '-4000,000' }, { date: '2025-03-06', libelle: 'VIR EMIS STERILAB', reference: '', montant: '-750,125' },
      { date: '2025-03-09', libelle: 'VIR EMIS 0777', reference: '', montant: '-333,333' }] })).motif).toBeUndefined();
    const ecritures = async () => (await b.api('GET', `/entreprises/${ent}/compta/ecritures?limite=100`, cab.jeton)).ecritures as Ecriture[];
    const banque = async () => (await ecritures()).filter((e) => e.journal === 'BQ').map((e) => [e.statut, ...e.lignes.map((l) => `${l.compte} ${l.tiers ?? ''} ${l.debit}/${l.credit}${l.lettre ? ` ${l.lettre}` : ''}`)].join(' | ')).sort();

    const cx = await b.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${b.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossier/${ent}/comptabilite/banque/2025`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    await b.plusTard(p);
    const ligne = (t: string) => p.locator('table.bq-t [data-bq-ligne]').filter({ hasText: t });
    const choisir = async (t: string) => { await ligne(t).locator('td').nth(1).click(); await expect.poll(() => p.locator('.bq-lh').innerText()).toContain(t); };
    const annonce = () => p.locator('#bq-annonce').innerText().then(net, () => ''), principal = () => p.locator('#bq-principal').innerText().then(net, () => '');

    // ── L'acompte : la facture que le libellé nomme, cochée, et ce qui lui restera.
    await expect.poll(() => ligne('ACOMPTE ME-311').getAttribute('data-groupe')).toBe('dec');
    expect(net(await ligne('ACOMPTE ME-311').innerText())).toContain('ME-311 · MEDEQUIP TUNISIE en partie · il lui resterait 4 093,000');
    await choisir('VIR EMIS MEDEQUIP');
    expect(net(await p.locator('.bq-som').innerText())).toBe('La ligne −4 000,000 DT cochée −8 093,000 DT en partie · reste 4 093,000');
    expect(net(await p.locator('#bq-partiel').innerText())).toContain('ME-311 est payée en partie : il lui reste 4 093,000 DT.');
    expect(await principal()).toBe('Régler en partie Entrée');
    await photo(p, 'cab-acompte');
    await p.locator('#bq-principal').click();
    await expect.poll(annonce).toMatch(/ME-311 : payée en partie, au brouillard, et rapproché ; il reste 4 093,000 DT/);
    const acompte = 'brouillard | 532  0.000/4000.000 | 401 MEDEQUIP TUNISIE 4000.000/0.000';
    expect(await banque()).toEqual([acompte]);

    // ── La facture moins son avoir : proposées ensemble, l'écriture solde chacune, et le lettrage les referme.
    expect(await ligne('VIR EMIS STERILAB').getAttribute('data-groupe')).toBe('prop');
    await choisir('VIR EMIS STERILAB');
    expect((await p.locator('.bq-fo tr.on').allInnerTexts()).map(net)).toEqual([expect.stringMatching(/^ST-88 du 12\/02\/2025 .* 900,250$/), expect.stringMatching(/^AV-9 avoir du 20\/02\/2025 .* −150,125$/)]);
    expect(await principal()).toBe('Rapprocher et lettrer les 2 Entrée');
    await photo(p, 'cab-avoir');
    await p.locator('#bq-principal').click();
    await expect.poll(async () => (await banque()).length, { timeout: 15_000 }).toBe(2);
    await expect.poll(async () => (await ecritures()).filter((e) => ['ST-88', 'AV-9'].includes(e.piece)).map((e) => !!e.lignes.find((l) => l.compte === '401')?.lettre), { timeout: 15_000 }).toEqual([true, true]);
    expect((await banque()).find((x) => x.startsWith('validee'))).toMatch(/^validee \| 532 {2}0\.000\/750\.125 \| 401 Stérilab 900\.250\/0\.000 \w+ \| 401 Stérilab 0\.000\/150\.125 \w+$/);

    // ── « Écrire l'écriture » au 401 : lequel ? Sans nom, la fenêtre refuse sur sa case.
    await choisir('VIR EMIS 0777');
    await p.locator('#bq-principal').click();
    const f = p.locator('#modal-root .modal').last();
    expect(await f.locator('.bf-t').isVisible()).toBe(false);
    await f.locator('[name=compte]').fill('401');
    await expect.poll(() => f.locator('.bf-t').isVisible()).toBe(true);
    await f.locator('#ok').click();
    await expect.poll(() => p.locator('#toast').innerText().then(net)).toContain('Quel fournisseur ? Sans son nom, ce paiement ne solderait la facture de personne.');
    await f.locator('[name=tiers]').fill('medequip tunisie');
    await photo(p, 'cab-quel-fournisseur');
    await f.locator('#ok').click();
    // Écrit autrement (sans majuscules), c'est le même fournisseur : son nom au livre.
    await expect.poll(banque, { timeout: 15_000 }).toContain('brouillard | 532  0.000/333.333 | 401 MEDEQUIP TUNISIE 333.333/0.000');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 200_000);

  // (N47) Quatre loyers de 1 500,000 du même bailleur, la banque en paie un de 1 350,000 : sa retenue de 10 % ôtée, chacun tombe
  // juste. La ligne disait « Rien dans le livre en face » au-dessus des quatre.
  it('quatre loyers possibles se disent, et la phrase de la fenêtre ne promet que ce que la case fait', async () => {
    const cab = await b.comptable({ jeton: '', ent: '' }, false);
    const ent = String((await b.api('POST', `/cabinets/${cab.cabinet}/dossiers`, cab.jeton, { raisonSociale: 'Clinique Dentarel' })).entreprise);
    expect((await b.api('POST', `/entreprises/${ent}/compta/exercices`, cab.jeton, { annee: 2025, ouverture: [] })).motif).toBeUndefined();
    for (const m of ['01', '02', '03', '04']) await b.api('POST', `/entreprises/${ent}/compta/ecritures`, cab.jeton, { date: `2025-${m}-01`, journal: 'AC', piece: `LOY-${m}`, libelle: 'Loyer', lignes: [{ compte: '613', debit: '1500,000' }, { compte: '401', tiers: 'Immobilière Ennasr', credit: '1500,000' }] });
    expect((await b.api('POST', `/entreprises/${ent}/compta/releves`, cab.jeton, { annee: 2025, compte: '532', banque: 'BIAT', fichier: 'avril.csv', empreinte: 'f'.repeat(64), soldeDebut: '0', soldeFin: '-1362,500', lignes: [
      { date: '2025-04-05', libelle: 'VIR EMIS IMMOBILIERE ENNASR', reference: '', montant: '-1350,000' }, { date: '2025-04-30', libelle: 'FRAIS DIVERS 88', reference: '', montant: '-12,500' }] })).motif).toBeUndefined();
    const cx = await b.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${b.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossier/${ent}/comptabilite/banque/2025`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    await b.plusTard(p);
    const loyer = p.locator('table.bq-t [data-bq-ligne]').filter({ hasText: 'IMMOBILIERE' }), dit = () => loyer.innerText().then(net);
    // Sans taux réglé, une retenue ne se devine pas : les quatre factures se disent quand même.
    await expect.poll(dit).toContain('4 factures ouvertes d\'Immobilière Ennasr · aucune de ce montant : coche celle que la ligne paie');
    await p.locator('#bq-regles').click();
    await p.locator('#bq-taux').fill('10');
    await p.locator('#bq-taux-ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/1 taux retenu : 10 %/);
    await p.goto('about:blank');
    await p.goto(`${b.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossier/${ent}/comptabilite/banque/2025`);
    await expect.poll(dit, { timeout: 20_000 }).toContain('4 factures d\'Immobilière Ennasr possibles : laquelle ? · chacune fait la ligne, sa retenue ôtée');
    await b.plusTard(p);
    await loyer.locator('td').nth(1).click();
    await p.locator('.bq-fo tr', { hasText: 'LOY-04' }).click();
    await expect.poll(() => p.locator('.bq-som').innerText().then(net)).toContain('net de sa retenue 150,000');
    await photo(p, 'cab-loyers');
    // « Il sera retenu » n'était vrai que la case cochée : la phrase le dit.
    await p.locator('table.bq-t [data-bq-ligne]').filter({ hasText: 'FRAIS DIVERS' }).locator('td').nth(1).click();
    await p.locator('#bq-principal').click();
    const f = p.locator('#modal-root .modal').last();
    expect(net(await f.innerText())).toContain('Aucune règle ne reconnaît ce libellé : choisis le compte. Pour que le prochain relevé le propose tout seul, coche « Proposer ce compte… ».');
    expect(await f.locator('[name=retenir]').isChecked()).toBe(false);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 200_000);
});
