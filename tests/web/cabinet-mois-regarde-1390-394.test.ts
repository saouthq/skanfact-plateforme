// 1.390.394 (N46, quatrième essai) — le mois montré est le mois affiché, au Cabinet.
//   - « Au kilomètre » ouvert sur « Toute l'année » prend le mois de la pièce en cours ; une pièce rangée dans un mois à venir
//     (« 07/04 » lu 4 juillet) y menait aussi la Banque : un mois sans relevé, qui n'est pas encore arrivé ;
//   - le relevé d'avril choisi dans la Banque : au Lettrage, la liste disait encore « mars » sous le ruban d'avril.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { monterTelephone, net } from './outils-telephone.ts';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('1.390.394 : le mois montré est le mois affiché', () => {
  let b: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { b = await monterTelephone('cab-mois'); }, 120_000);
  afterAll(async () => { await b?.fermer(); });

  it('la Banque s\'ouvre sur un mois arrivé, même quand une pièce est rangée plus loin, et la liste du Lettrage suit le relevé choisi', async () => {
    const cab = await b.comptable({ jeton: '', ent: '' }, false);
    const ent = String((await b.api('POST', `/cabinets/${cab.cabinet}/dossiers`, cab.jeton, { raisonSociale: 'Clinique Dentarel' })).entreprise);
    expect((await b.api('POST', `/entreprises/${ent}/compta/exercices`, cab.jeton, { annee: 2025, ouverture: [] })).motif).toBeUndefined();
    for (const m of ['03', '04']) {
      await b.api('POST', `/entreprises/${ent}/compta/ecritures`, cab.jeton, { date: `2025-${m}-10`, journal: 'VT', piece: `F-${m}`, libelle: 'Soins', lignes: [{ compte: '411', tiers: 'CNAM', debit: '119,000' }, { compte: '706', credit: '119,000' }] });
      expect((await b.api('POST', `/entreprises/${ent}/compta/releves`, cab.jeton, { annee: 2025, compte: '532', banque: 'BIAT', fichier: `${m}.csv`, empreinte: m.slice(1).repeat(64), soldeDebut: '0', soldeFin: '-3,500',
        lignes: [{ date: `2025-${m}-28`, libelle: `FRAIS ${m}`, reference: '', montant: '-3,500' }] })).motif).toBeUndefined();
    }
    expect((await b.api('POST', `/cabinets/${cab.cabinet}/classeur/${ent}/documents`, cab.jeton, { rubrique: 'piece', periode: '2025-07', titre: 'Facture labo', nom: 'labo.png', contenu: PNG })).motif).toBeUndefined();

    // Nous sommes le 2 mai 2025 : juillet n'est pas arrivé.
    const cx = await b.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.clock.install({ time: new Date('2025-05-02T09:00:00+01:00') });
    await p.goto(`${b.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossier/${ent}/comptabilite/saisie/2025`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    await b.plusTard(p);
    const cercle = async () => (await p.locator('.cp-mo.on, .cp-ex.on').allInnerTexts()).map((t) => net(t).split(' ')[0]).join(' ');
    const onglet = async (groupe: string, tab: string) => { await p.locator(`[data-groupe="${groupe}"]`).first().click(); await p.locator(`#c-tabs [data-tab="${tab}"]`).click(); };

    await p.locator('[data-sx-mode="km"]').waitFor({ timeout: 15_000 });
    expect(await cercle()).toBe('Toute');
    await p.locator('[data-sx-mode="km"]').click();
    // La Saisie suit sa pièce, en juillet ; la Banque s'ouvre sur le dernier mois arrivé.
    await expect.poll(cercle).toBe('juil.');
    await onglet('saisir', 'banque');
    await expect.poll(cercle).toBe('avr.');
    await expect.poll(() => p.locator('table.bq-t').innerText().then(net)).toContain('FRAIS 04');
    // Juillet demandé au ruban de la Banque se montre, vide ; il ne revient pas de lui-même.
    await p.locator('[data-cp-mois="2025-07"]').click();
    await expect.poll(cercle).toBe('juil.');
    await onglet('saisir', 'saisie');
    await onglet('saisir', 'banque');
    await expect.poll(cercle).toBe('avr.');

    // Mars au ruban, puis le relevé d'avril dans la liste des relevés ; au Lettrage, tout dit avril.
    await p.locator('[data-cp-mois="2025-03"]').click();
    await expect.poll(cercle).toBe('mars');
    await expect.poll(() => p.locator('table.bq-t').innerText().then(net)).toContain('FRAIS 03');
    await p.locator('#bq-releve').selectOption({ index: 0 });
    await expect.poll(cercle).toBe('avr.');
    await onglet('consulter', 'lettrage');
    await expect.poll(cercle).toBe('avr.');
    expect([await p.locator('#lv-mode').inputValue(), await p.locator('#lv-mois').inputValue()]).toEqual(['mois', '2025-04']);
    // « Toute l'année » au ruban : la liste des mois se retire.
    await p.locator('.cp-ex').click();
    await expect.poll(cercle).toBe('Toute');
    expect([await p.locator('#lv-mode').inputValue(), await p.locator('#lv-mois').isVisible()]).toEqual(['exercice', false]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
