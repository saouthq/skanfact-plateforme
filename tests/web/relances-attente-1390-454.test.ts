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
    const { p, erreurs, photo } = await a.ouvrir(e.moi.jeton, e.ent, '#/relances', { viewport: { width: 1440, height: 1100 } });
    for (const [width, lignes] of [[1440, 4], [1280, 5], [1024, 5], [960, 5], [820, 5], [768, 5]] as const) {
      await p.setViewportSize({ width, height: 1100 });
      await p.locator('#r-reportees tbody tr').waitFor();
      await p.waitForTimeout(250);
      await photo(String(width));
      // Celle qui est à relancer garde sa pastille : c'est elle qui choisit le ton.
      expect(net(await p.locator('#r-wrap > table.rl-t .level').first().innerText())).toBe('Rappel à envoyer');
      for (const [bloc, dit] of [['#r-attente', '25 j'], ['#r-reportees', '60 j']] as const) {
        const rang = p.locator(`${bloc} tbody tr`);
        expect(await rang.locator('.level').count(), `${bloc} à ${width}`).toBe(0);
        expect(net(await rang.innerText())).toContain(dit);
        expect(net(await rang.innerText())).not.toContain('à envoyer');
        // La cellule de la dernière relance, comptée en lignes de texte ; rien ne sort de la carte.
        const m = await rang.evaluate((tr) => {
          const td = [...tr.children].find((x) => x.textContent?.includes('Sonia')) as HTMLElement, r = document.createRange();
          r.selectNodeContents(td);
          const hauts = new Set([...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.bottom / 6)));
          const carte = (tr.closest('table') as HTMLElement).getBoundingClientRect();
          return { lignes: hauts.size, dehors: [...tr.querySelectorAll('td, button')].filter((x) => x.getBoundingClientRect().right > carte.right + 1).length };
        });
        expect(m.lignes, `${bloc} à ${width} : ${m.lignes} lignes`).toBeLessThanOrEqual(lignes);
        expect(m.dehors, `${bloc} à ${width}`).toBe(0);
      }
      // Une échéance se lit d'un trait : entre 1024 et 1366 points, « 07/12/20 » et « 26 » étaient l'un sous l'autre.
      const dates = p.locator('#r-wrap table.rl-t tbody td:nth-child(3):visible');
      for (const x of await dates.all()) expect(await x.evaluate((td) => { const r = document.createRange(); r.selectNodeContents(td); const b = r.getBoundingClientRect(); return b.height < 24 && b.right <= td.getBoundingClientRect().right; }), `échéance à ${width}`).toBe(true);
      if (width > 900) expect(await dates.count()).toBe(3);
      expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
    expect(net(await p.locator('#r-attente').innerText())).toContain(`« ${NOTE} »`);
    expect(net(await p.locator('#r-reportees').innerText())).toContain('reporté au');
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('au téléphone non plus : la carte dit le retard, sans « à envoyer »', async () => {
    const e = await entree();
    const { p, erreurs, photo } = await a.ouvrir(e.moi.jeton, e.ent, '#/relances', { viewport: { width: 390, height: 1600 }, isMobile: true, hasTouch: true });
    await p.locator('#r-reportees tbody tr').waitFor();
    await photo('tel');
    expect(await p.locator('#r-attente .level, #r-reportees .level').count()).toBe(0);
    expect(net(await p.locator('#r-attente tbody tr').innerText())).toMatch(/25 j(?! ?Relance)/);
    expect(await p.locator('#r-wrap .level').count()).toBe(1);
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
