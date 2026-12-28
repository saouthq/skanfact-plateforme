// Les relances qui attendent (1.390.454, constats 153 à 155 de Skander, 27/12/2026) : une facture relancée ou reportée ne dit plus
// « Relance à envoyer » quand la page demande d'attendre, sa dernière relance se lit en quelques lignes, et les trois messages de
// Réglages › E-mails portent leur rang, comme la règle qui les choisit (un cran par message, jamais plus vite que le retard).
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('relances-attente-1390-454');
const NOTE = 'il promet un virement avant la fin du mois, rappeler Sonia';
const facture = (id: string, clientId: string, echue: number, plus: Obj = {}): Obj => ({ id, type: 'facture', number: '', date: jourDe(-echue - 30), dueDate: jourDe(-echue), clientId, subject: 'Aménagement de la boutique', status: 'brouillon',
  lines: [{ label: 'Travaux', description: '', qty: 1, unit: '', unitPrice: 1250, vatRate: 19 }], discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0, regimeTva: 'reel', ...plus });
const CLIENTS: [string, Obj][] = [['clients', { id: 'c1', name: 'Bâtiments Ezzahra' }], ['clients', { id: 'c2', name: 'Hôtel Le Golfe' }], ['clients', { id: 'c3', name: 'Pharmacie des Orangers' }]];
const entree = async () => {
  const moi = await a.personne('vendeur');
  // La première n'a jamais été relancée ; la deuxième l'a été il y a deux jours, au téléphone ; la troisième est reportée.
  const e = await a.entreprise(moi.jeton, { objets: [...CLIENTS, ['documents', facture('f1', 'c1', 20)],
    ['documents', facture('f2', 'c2', 25, { reminders: [{ date: jourDe(-12), level: 1, channel: 'email' }, { date: jourDe(-2), level: 2, channel: 'tel', note: NOTE }] })],
    ['documents', facture('f3', 'c3', 60, { remindAfter: jourDe(9), reminders: [{ date: jourDe(-20), level: 1, channel: 'tel', note: NOTE }] })]] });
  for (const id of ['f1', 'f2', 'f3']) await e.emettre(id, '1487.500');
  return { moi, ...e };
};

describe('les relances qui attendent (1.390.454)', () => {
  it('une facture relancée ou reportée ne demande plus d\'envoyer sa relance, et ce qui a été dit se lit en quelques lignes', async () => {
    const e = await entree();
    // (1.390.469) Celle qui attend une réponse et celle qu'on a mise de côté se rangent ensemble, par jour de retour.
    const { p, erreurs, photo } = await a.ouvrir(e.moi.jeton, e.ent, '#/relances/attente', { viewport: { width: 1440, height: 1100 } });
    const rangs = p.locator('#r-attente tr[data-groupe]');
    await expect.poll(() => rangs.count(), { timeout: 15_000 }).toBe(2);
    expect((await rangs.locator('.rl-qui b').allInnerTexts()).map(net)).toEqual(['Hôtel Le Golfe', 'Pharmacie des Orangers']);
    expect((await rangs.locator('.rl-fait > span').allInnerTexts()).map(net)).toEqual(['On attend sa réponse', 'Mis de côté']);
    expect(net(await rangs.first().innerText())).toContain(`« ${NOTE} »`);
    // Ni ton à envoyer, ni canal : ces lignes demandent d'attendre.
    expect(await p.locator('#r-attente .level, #r-attente [data-rel-client]').count()).toBe(0);
    for (const width of [1440, 1280, 1024, 960, 820, 768]) {
      await p.setViewportSize({ width, height: 1100 });
      await p.waitForTimeout(250);
      await photo(String(width));
      // Ce qui a été dit, compté en lignes de texte ; une échéance d'un trait ; rien ne sort de la carte.
      for (const m of await rangs.evaluateAll((l) => l.map((tr) => {
        const hauts = (x: Element) => { const r = document.createRange(); r.selectNodeContents(x); return new Set([...r.getClientRects()].filter((y) => y.width > 1).map((y) => Math.round(y.bottom / 6))).size; };
        const carte = (tr.closest('.lf-tab') as HTMLElement).getBoundingClientRect(), fait = [...(tr.querySelector('.rl-fait') as Element).children].map((x) => x.getBoundingClientRect());
        // La note se coupe à deux lignes : ce qu'on compte est ce qui se voit.
        return { dit: Math.round((Math.max(...fait.map((x) => x.bottom)) - Math.min(...fait.map((x) => x.top))) / 16.5), echue: hauts(tr.querySelector('.rl-ret small') as Element), revient: hauts(tr.querySelector('.rl-rev b') as Element), dehors: [...tr.querySelectorAll('td, button')].filter((x) => x.getBoundingClientRect().right > carte.right + 1).length };
      }))) { expect(m.dit, `${width} : ${m.dit} lignes`).toBeLessThanOrEqual(4); expect([m.echue, m.revient, m.dehors], `${width}`).toEqual([1, 1, 0]); }
      expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
    // Celle qui est à relancer garde sa pastille : c'est elle qui choisit le ton.
    await p.locator('[data-onglet=jour]').click();
    await expect.poll(() => p.locator('#r-jour .level').allInnerTexts().then((x) => x.map(net))).toEqual(['Rappel']);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('au téléphone non plus : la carte dit le retard, sans « à envoyer »', async () => {
    const e = await entree();
    const { p, erreurs, photo } = await a.ouvrir(e.moi.jeton, e.ent, '#/relances/attente', { viewport: { width: 390, height: 1600 }, isMobile: true, hasTouch: true });
    await p.locator('#r-attente tr[data-groupe]').first().waitFor();
    await photo('tel');
    expect(await p.locator('#r-attente .level').count()).toBe(0);
    expect(net(await p.locator('#r-attente tr[data-groupe]').first().innerText())).toMatch(/25 jours/);
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('Réglages › E-mails : les trois messages portent leur rang, en français comme en anglais', async () => {
    const moi = await a.personne('reglages'), e = await a.entreprise(moi.jeton, {});
    const { p, erreurs, photo } = await a.ouvrir(moi.jeton, e.ent, '#/parametres');
    const noms = (lg: string) => p.locator(`[data-rg-msgs="${lg}"] .mt-l`).evaluateAll((xs) => xs.map((x) => x.textContent));
    await p.locator('#rg [data-rg-page=emails]').first().click();
    await p.locator('[data-rg-msgs="fr"]').waitFor();
    expect(await noms('fr')).toEqual(expect.arrayContaining(['Rappel (1er message)', 'Relance (2e message, après 15 jours de retard)', 'Dernière relance (3e message, après 45 jours)']));
    expect(await noms('en')).toEqual(expect.arrayContaining(['Reminder (1st message)', 'Second reminder (2nd message, more than 15 days late)', 'Final reminder (3rd message, more than 45 days late)']));
    await p.locator('[data-rg-msgs="fr"] .mt-l', { hasText: 'Rappel (1er message)' }).scrollIntoViewIfNeeded();
    await photo('reglages');
    expect(erreurs).toEqual([]);
  }, 60_000);
});
