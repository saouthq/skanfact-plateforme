// 1.390.399 (V46) — la Banque du Cabinet et les écritures contre-passées, à la souris : le chèque revenu impayé trouve ses deux
// lignes, et la page dit pourquoi ; un règlement contre-passé par erreur laisse la place à la facture qu'il payait.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { monterTelephone, net, photo } from './outils-telephone.ts';

type Releve = { lignes: { libelle: string; rapprochement: { ecriture: string } | null }[] };

describe('1.390.399 : la Banque et les écritures contre-passées', () => {
  let b: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { b = await monterTelephone('cab-impaye'); }, 120_000);
  afterAll(async () => { await b?.fermer(); });

  it('le chèque impayé se confirme ligne par ligne ; contre-passé par erreur, c\'est la facture qui se propose', async () => {
    const cab = await b.comptable({ jeton: '', ent: '' }, false);
    const ent = String((await b.api('POST', `/cabinets/${cab.cabinet}/dossiers`, cab.jeton, { raisonSociale: 'Hôtel Dar Zine' })).entreprise);
    expect((await b.api('POST', `/entreprises/${ent}/compta/exercices`, cab.jeton, { annee: 2025, ouverture: [] })).motif).toBeUndefined();
    const ecrire = async (date: string, journal: string, piece: string, lignes: { compte: string; tiers?: string; debit?: string; credit?: string }[]) => String((await b.api('POST', `/entreprises/${ent}/compta/ecritures`, cab.jeton, { date, journal, piece, libelle: piece, lignes })).id);
    const vente = await ecrire('2025-02-10', 'VT', 'FAC-044', [{ compte: '411', tiers: 'Café Zembra', debit: '903,118' }, { compte: '706', credit: '903,118' }]);
    const achat = await ecrire('2025-02-12', 'AC', 'ME-340', [{ compte: '601', debit: '1200,125' }, { compte: '401', tiers: 'Medequip', credit: '1200,125' }]);
    const cheque = await ecrire('2025-03-04', 'BQ', 'CHQ-44', [{ compte: '532', debit: '903,118' }, { compte: '411', tiers: 'Café Zembra', credit: '903,118' }]);
    const erreur = await ecrire('2025-03-20', 'BQ', 'VIR-7', [{ compte: '401', tiers: 'Medequip', debit: '1200,125' }, { compte: '532', credit: '1200,125' }]);
    expect((await b.api('POST', `/entreprises/${ent}/compta/ecritures/valider`, cab.jeton, { ids: [vente, achat, cheque, erreur] })).motif).toBeUndefined();
    expect((await b.api('POST', `/entreprises/${ent}/compta/ecritures/${cheque}/contrepasser`, cab.jeton, { date: '2025-03-10' })).motif).toBeUndefined();
    expect((await b.api('POST', `/entreprises/${ent}/compta/ecritures/${erreur}/contrepasser`, cab.jeton, { date: '2025-03-21' })).motif).toBeUndefined();
    expect((await b.api('POST', `/entreprises/${ent}/compta/releves`, cab.jeton, { annee: 2025, compte: '532', banque: 'BIAT', fichier: 'mars.csv', empreinte: 'd'.repeat(64), soldeDebut: '0', soldeFin: '-1200,125', lignes: [
      { date: '2025-03-04', libelle: 'REMISE CHEQUE', reference: '', montant: '903,118' }, { date: '2025-03-10', libelle: 'RETOUR IMPAYE', reference: '', montant: '-903,118' },
      { date: '2025-03-20', libelle: 'VIR EMIS 0412', reference: '', montant: '-1200,125' }] })).motif).toBeUndefined();

    const cx = await b.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${b.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossier/${ent}/comptabilite/banque/2025`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    await b.plusTard(p);
    const ligne = (t: string) => p.locator('table.bq-t [data-bq-ligne]').filter({ hasText: t });
    const lue = async (t: string) => net(await ligne(t).innerText({ timeout: 700 }).catch(() => ''));

    // Les deux lignes de la banque trouvent chacune la sienne, et la page dit pourquoi.
    await expect.poll(() => lue('REMISE CHEQUE'), { timeout: 15_000 }).toContain('contre-passée, et le relevé porte aussi la ligne inverse');
    expect(await lue('RETOUR IMPAYE')).toContain('contre-passée, et le relevé porte aussi la ligne inverse');
    // Contre-passé par erreur, le virement paie de nouveau sa facture.
    expect(await lue('VIR EMIS 0412')).toContain('ME-340 · Medequip');
    expect(await lue('VIR EMIS 0412')).not.toContain('VIR-7');
    await photo(p, 'cab-impaye');

    // Confirmée, la ligne est rapprochée ; l'autre se propose toujours.
    await ligne('RETOUR IMPAYE').locator('td').nth(1).click();
    await expect.poll(() => p.locator('.bq-lh').innerText()).toContain('RETOUR IMPAYE');
    await p.locator('#bq-principal').click();
    const rapprochees = async () => ((await b.api('GET', `/entreprises/${ent}/compta/releves?annee=2025`, cab.jeton)).releves as Releve[]).flatMap((r) => r.lignes).filter((l) => l.rapprochement?.ecriture).map((l) => l.libelle);
    await expect.poll(rapprochees, { timeout: 15_000 }).toEqual(['RETOUR IMPAYE']);
    await expect.poll(() => lue('REMISE CHEQUE'), { timeout: 15_000 }).toContain('contre-passée, et le relevé porte aussi la ligne inverse');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 200_000);
});
