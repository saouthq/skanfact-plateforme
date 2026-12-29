// L'historique d'une pièce dit qui a fait chaque geste (1.390.480 ; constat 96 de la session des vidéos, 29/12/2026 ; docs/equipe.md) : le menu l'annonçait
// (« Historique · qui a fait quoi », « qui a saisi, qui a réglé »), la page de l'équipe le promettait, et aucun nom ne se lisait, ni l'accord de la remise.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { monterComptoir } from './atelier-accords.ts';
import { atelier, enc, jourDe, net, type Obj } from './atelier-ventes.ts';

const C = ecranDeLaPlateforme('core.js') as Obj;
const a = atelier('qui-480');
const jm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
// L'heure change à chaque essai : elle se vérifie par sa forme.
const sansHeure = (t: string) => net(t).replace(/\d{1,2} h \d\d/g, 'H');
const historique = async (p: Page) => {
  await p.locator('#more-btn').click({ timeout: 20_000 });
  await p.getByRole('menuitem', { name: /^Historique/ }).click();
  await p.locator('#ed-histo-p').waitFor();
};

describe('qui a fait quoi, dans l\'historique (1.390.480)', () => {
  it('une facture à deux : créée, accordée, émise, envoyée, encaissée, chacun son nom ; un paiement noté plus tard dit les deux jours', async () => {
    const e = await monterComptoir(a), auj = jourDe(0);
    const co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1 };
    // Karim a fait la facture au-delà de la remise permise ; Nadia l'accorde ; Karim l'émet et l'envoie ; Nadia note l'argent.
    await e.changer('documents', 'b1', { subject: 'Sol de la terrasse' });
    await e.decider(String(e.demandes.remise), { decision: 'accorder' });
    const de = async (jeton: string, cle: string, plus: Obj) => {
      const x = await e.objet('documents', cle) as Obj;
      const r = await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, jeton, { changements: [{ collection: 'documents', cle, rang: x.rang, revision: x.revision, contenu: { ...x.contenu, ...(enc(plus) as Obj) } }] });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    };
    const b1 = await e.objet('documents', 'b1') as Obj, client = await e.objet('clients', 'c2') as Obj;
    const em = await a.api('POST', `/entreprises/${e.ent}/dossier-v10/emettre`, e.karim.jeton, { document: b1.contenu, client: client.contenu, revision: b1.revision, rang: b1.rang, netAPayer: C.computeTotals(e.pieces.b1, co).netToPay.toFixed(3) });
    expect(em.statut, JSON.stringify(em.corps)).toBe(200);
    const numero = String((em.corps.contenu as Obj).number);
    await de(e.karim.jeton, 'b1', { emails: [{ date: auj, to: '+21698123456', kind: 'facture', canal: 'whatsapp' }] });
    await de(e.nadia.jeton, 'b1', { payments: [{ id: 'p1', date: auj, amount: 500, method: 'especes', reference: '', note: '' }] });
    // Une autre facture, un paiement du passé noté aujourd'hui.
    await de(e.nadia.jeton, 'f2', { payments: [{ id: 'p2', date: jourDe(-3), amount: 200, method: 'cheque', reference: '0045', note: '' }] });

    const v = await e.ouvrir(e.nadia, '#/doc/b1'), { p } = v;
    await historique(p);
    const lignes = async () => (await p.locator('#ed-histo-p .h-l').allInnerTexts()).map(sansHeure);
    const jourB = jm(auj);
    await expect.poll(lignes, { timeout: 15_000 }).toEqual([
      `${jourB} · H · Nadia Paiement de 500,000 DT Espèces`,
      `${jourB} · H · Karim Envoyé par WhatsApp +21698123456`,
      `${jourB} · H · Karim Facture ${numero} émise`,
      `${jourB} · H · Nadia Remise de 22 % accordée demandée par Karim`,
      '01/01 · H · Nadia Brouillon créé',
    ]);
    await v.photo('1-facture');
    // Le compte annoncé par le menu est celui de la liste.
    await p.keyboard.press('Escape');
    await p.locator('#more-btn').click();
    expect(net(await p.getByRole('menuitem', { name: /^Historique/ }).innerText())).toBe('Historique 5 gestes');
    await p.keyboard.press('Escape');
    await v.aller('#/doc/f2');
    await expect.poll(async () => net(await p.locator('#view h1').first().innerText()), { timeout: 15_000 }).not.toContain(numero);
    await historique(p);
    await expect.poll(async () => (await lignes())[0], { timeout: 15_000 }).toBe(`${jm(jourDe(-3))} · noté le ${jourB} par Nadia Paiement de 200,000 DT Chèque · 0045`);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);

  it('à l\'écran, un achat dit qui l\'a saisi et qui l\'a réglé', async () => {
    const e = await monterComptoir(a, { sans: 'demandes' });
    const x = await e.objet('purchases', 'a1') as Obj;
    const r = await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, e.ines.jeton, { changements: [{ collection: 'purchases', cle: 'a1', rang: x.rang, revision: x.revision,
      contenu: { ...x.contenu, createdAt: Date.parse(`${jourDe(0)}T09:00:00Z`), payments: [enc({ id: 'r1', date: jourDe(-2), amount: 100, method: 'virement', reference: 'VIR-7', note: '' })] } }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const v = await e.ouvrir(e.nadia, '#/achat/a1'), { p } = v;
    await p.locator('#more-btn').click({ timeout: 20_000 });
    await p.getByRole('menuitem', { name: /^Historique/ }).click();
    const liste = async () => (await p.locator('.modal .ac-histo li').allInnerTexts()).map(sansHeure);
    await expect.poll(liste, { timeout: 15_000 }).toEqual([
      `${jourDe(-2).split('-').reverse().join('/')} Règlement 100,000 DT · Virement · VIR-7 · noté le ${jm(jourDe(0))} par Ines`,
      `${jourDe(0).split('-').reverse().join('/')} Saisie Facture d'achat enregistrée · Nadia`,
    ]);
    await v.photo('2-achat');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 150_000);
});
