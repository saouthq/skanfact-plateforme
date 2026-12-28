// Ouvre un onglet de la Comptabilité (1.390.460) : les journaux, la TVA, les écritures et les clôtures sont sous « Livres », un cran plus bas.
import type { Page } from 'playwright-core';

const LIVRES = new Set(['ventes', 'achats', 'tva', 'resultat', 'ecritures', 'grandlivre', 'balance', 'etats', 'clotures']);
export async function ouvrirOnglet(p: Page, id: string, timeout = 20_000) {
  if (LIVRES.has(id)) await p.locator('#c-tabs [data-tab="livres"]').click({ timeout });
  await p.locator(`${LIVRES.has(id) ? '#c-sous' : '#c-tabs'} [data-tab="${id}"]`).click({ timeout });
}
// Le livre d'un mois (« 2026-12 ») : il s'ouvre sur celui que « Le mois » montre, le dernier à déclarer, pas forcément celui en cours.
export async function ouvrirLivre(p: Page, id: string, mois: string) {
  await ouvrirOnglet(p, id);
  await p.locator('#c-year').selectOption(mois.slice(0, 4));
  await p.locator('#c-month').selectOption(mois.slice(5, 7));
}
// Ce qui sort d'un livre (tableur, FEC, PDF, e-mail) tient dans un seul menu, « Exporter » (1.390.463) : il s'ouvre, et la ligne cherchée se rend.
export async function sortieDuLivre(p: Page, quoi: RegExp, timeout = 20_000) {
  await p.locator('#lv-exporter').click({ timeout });
  const ligne = p.locator('.row-menu [role=menuitem]').filter({ hasText: quoi });
  await ligne.waitFor({ timeout });
  return ligne;
}
