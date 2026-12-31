// Les essais qui datent leurs pièces « il y a N jours » : au début de janvier, les plus anciennes sont encore de l'année qui
// finit. Leur numéro recommence alors à 001, et un livre, une balance, un lettrage se lisent année par année. Un essai qui
// écrit « 2026 » en dur tombe le 1ᵉʳ janvier (relevé de la 1.390.421, joué comme si l'on était le 15 janvier 2027).
import type { Locator, Page } from 'playwright-core';
import { expect } from 'vitest';

/** Le jour de Tunis, à `n` jours d'aujourd'hui, AAAA-MM-JJ. */
export const jourA = (n = 0) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
/** Une écriture ou une pièce à venir se refuse : ce jour-là, ou aujourd'hui s'il n'est pas encore passé. */
export const auPlusTard = (jour: string) => (jour < jourA() ? jour : jourA());
/** Une date comme les écrans l'écrivent : « 15/12 », et « 15/12/2026 » quand son année n'est pas la nôtre. */
export const jourVu = (jour: string) => `${jour.slice(8, 10)}/${jour.slice(5, 7)}${jour.slice(0, 4) === AN ? '' : `/${jour.slice(0, 4)}`}`;
export const anneeDe = (jour: string) => jour.slice(0, 4);
/** L'année du jour de Tunis : celle du numéro d'une pièce émise aujourd'hui. */
export const AN = anneeDe(jourA());
/** Les années où tombent ces jours, la plus ancienne d'abord. */
export const anneesDe = (...jours: string[]) => [...new Set(jours.map(anneeDe))].sort();
/** Le numéro que chaque pièce reçoit, dans l'ordre où elles s'émettent : chaque année a sa suite. */
export function numerosDe<K extends string>(prefixe: string, pieces: readonly (readonly [K, string])[]): Record<K, string> {
  const suite = new Map<string, number>();
  return Object.fromEntries(pieces.map(([cle, jour]) => {
    const an = anneeDe(jour), n = (suite.get(an) ?? 0) + 1;
    suite.set(an, n);
    return [cle, `${prefixe}-${an}-${String(n).padStart(3, '0')}`];
  })) as Record<K, string>;
}
/** Un état « au 31/12 » propose d'office le dernier 31 décembre ; une histoire de 2025 choisit le sien dès que l'année a tourné. */
export async function choisirLe31(carte: Locator, an: number) {
  const champ = carte.locator('.datefield .d-txt');
  await expect.poll(() => champ.inputValue(), { timeout: 10_000 }).toBe(`31/12/${Number(anneeDe(jourA())) - 1}`);
  if (await champ.inputValue() === `31/12/${an}`) return;
  await champ.fill(`31/12/${an}`);
  await champ.press('Tab');
  await expect.poll(() => champ.inputValue()).toBe(`31/12/${an}`);
}
/**
 * La Paie, sur ce mois-là : l'année d'abord, puis le mois dans la bande. La page s'ouvre sur le mois à traiter, qui change avec
 * le jour où l'essai tourne : le mois écoulé, ou le mois en cours à partir du 25 quand rien n'a encore été établi.
 */
export async function choisirLeMoisDePaie(p: Page, an: number, mois: number) {
  const annee = p.locator('#p-an');
  await annee.waitFor({ timeout: 20_000 });
  for (let k = 0; k < 4 && Number(await annee.innerText()) !== an; k++) {
    await p.locator(Number(await annee.innerText()) > an ? '#p-an-prec' : '#p-an-suiv').click();
  }
  expect(Number(await annee.innerText())).toBe(an);
  await p.locator(`#p-mois [data-p-mois="${mois}"]`).click();
  await expect.poll(() => p.locator(`#p-mois [data-p-mois="${mois}"]`).getAttribute('aria-pressed')).toBe('true');
}
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
/** « 1 234,567 DT » en millimes ; une case vide vaut 0. */
export const millimesLus = (t: string | undefined) => Math.round(Number((t ?? '').replace(/DT$/, '').replace(/\s/g, '').replace('−', '-').replace(',', '.') || 0) * 1000);

/** Le 2 janvier, l'année neuve n'a pas de livre, ou n'a encore aucune écriture : sa page le dit, sans case du brouillard. */
async function livreVide(c: Page) {
  await c.locator('#lv-brouillard, #lv-an-avant, button:has-text("Commencer le livre de")').first().waitFor({ timeout: 30_000 });
  return await c.locator('#lv-brouillard').count() === 0;
}

/**
 * La balance âgée du lettrage (au Cabinet), lue pour chaque année et additionnée : `rangee(tiers)` rend ses cases telles qu'à
 * l'écran quand tout tient dans une année ; à cheval sur deux, seul le total se compare (chaque année déduit de son côté), sauf
 * pour un tiers dont l'histoire ne tient que dans une : une facture seule se range de même quel que soit le jour.
 * Le compte : « 401 »…, ou vide pour celui des clients, que la page propose d'office.
 */
export async function ageeDuCabinet(c: Page, dossier: string, annees: string[], compte: string, titre: RegExp) {
  const lues: string[][][] = [];
  for (const an of annees) {
    await c.goto('about:blank');
    await c.goto(`${dossier}/comptabilite/lettrage/${an}`);
    // Les pièces du brouillard comprises : sans elles, un livre pas encore validé n'a rien à lettrer.
    if (await livreVide(c)) { lues.push([]); continue; }
    await c.locator('#lv-brouillard').check();
    await c.locator('#lv-compte').waitFor({ timeout: 30_000 });
    await c.locator('#lv-compte').selectOption(compte);
    const carte = c.locator('h2', { hasText: titre }).locator('xpath=..');
    await carte.waitFor({ timeout: 15_000 });
    lues.push(await carte.locator('tbody tr').evaluateAll((l) => l.map((tr) => [...tr.children].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()))));
  }
  return {
    uneAnnee: annees.length === 1,
    rangee: (tiers: string) => lues.flat().find((r) => r[0]?.includes(tiers)) ?? [],
    total: (tiers: string) => lues.flat().filter((r) => r[0]?.includes(tiers)).reduce((s, r) => s + millimesLus(r.at(-1)), 0),
  };
}

/** La balance auxiliaire du Cabinet, lue pour chaque année et additionnée : le compte d'un tiers à cheval sur deux années. */
export async function auxiliaireDuCabinet(c: Page, dossier: string, annees: string[], qui: 'clients' | 'fournisseurs') {
  const lignes: string[][] = [];
  for (const an of annees) {
    await c.goto('about:blank');
    await c.goto(`${dossier}/comptabilite/balance/${an}`);
    if (await livreVide(c)) continue;
    await c.locator('#lv-brouillard').check();
    await c.locator('button').filter({ hasText: /^Balance auxiliaire$/ }).first().click();
    await c.waitForTimeout(1500);
    await c.locator('select').filter({ has: c.locator('option[value="fournisseurs"]') }).first().selectOption(qui);
    await c.waitForTimeout(500);
    lignes.push(...await c.locator('#c-livres tbody tr').evaluateAll((l) => l.map((tr) => [...tr.children].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()))));
  }
  const somme = (nom: string, i: number) => lignes.filter((r) => net(r[0] ?? '') === nom).reduce((s, r) => s + millimesLus(r[i]), 0);
  return {
    lignes,
    tiers: [...new Set(lignes.filter((r) => r.length >= 6 && /^4/.test(r[1] ?? '')).map((r) => r[0] ?? ''))],
    /** Le compte, le débit, le crédit et le solde (débiteur en plus), en millimes. */
    compte: (nom: string) => ({ compte: lignes.find((r) => r[0] === nom)?.[1] ?? null, debit: somme(nom, 2), credit: somme(nom, 3), solde: somme(nom, 4) - somme(nom, 5) }),
  };
}
