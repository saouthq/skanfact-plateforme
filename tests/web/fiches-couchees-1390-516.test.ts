// La tablette couchée et la petite fenêtre (31/12/2026). La fiche d'un bien et celle d'un contrat portent un tableau de chiffres
// plus large que leur colonne de gauche entre 1 121 et 1 300 points : la colonne passait sous celle de droite, et la VNC, le
// net à payer, le reste ne se lisaient plus. La bande des douze mois de la paie, elle, laissait « déclarée » mordre sur le mois
// d'à côté. Les largeurs sont celles de vraies tablettes couchées (1 024, 1 133, 1 180, 1 280, 1 366) et de petites fenêtres.
import type { Page } from 'playwright-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { atelier, jourDe } from './atelier-ventes.ts';

type Objet = { collection: string; cle: string; rang: number; revision: string; contenu: Record<string, unknown> };
const DOIGT = [1024, 1121, 1133, 1180, 1280, 1366], SOURIS = [1121, 1180, 1279, 1280, 1366, 1440];

// Ce qui se chevauche, sort de la fiche, ou ne se lit qu'en faisant défiler son tableau.
const malRange = (p: Page) => p.evaluate(() => {
  const fiche = document.querySelector<HTMLElement>('#view .ed-fiche');
  if (!fiche) return ['pas de fiche'];
  const nom = (x: Element) => x.id || x.className || x.tagName, mal: string[] = [], bord = fiche.getBoundingClientRect();
  const cartes = [...fiche.querySelectorAll<HTMLElement>(':scope > * > *')].filter((x) => x.getClientRects().length).map((x) => ({ qui: nom(x), r: x.getBoundingClientRect() }));
  if (cartes.length < 5) mal.push(`${cartes.length} cartes seulement`);
  cartes.forEach((a, i) => {
    if (a.r.right > bord.right + 1) mal.push(`${a.qui} sort de la fiche de ${Math.round(a.r.right - bord.right)} points`);
    for (const b of cartes.slice(i + 1)) {
      const large = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), haut = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (large > 1 && haut > 1) mal.push(`${a.qui} et ${b.qui} se chevauchent sur ${Math.round(large)} points`);
    }
  });
  const tableaux = [...fiche.querySelectorAll<HTMLElement>('.scroll-x, #c-docs')];
  if (!tableaux.some((t) => t.querySelectorAll('tbody tr').length > 2)) mal.push('aucun tableau rempli');
  for (const t of tableaux) if (t.scrollWidth > t.clientWidth + 1) mal.push(`${t.querySelector('table')?.id || nom(t)} défile de ${t.scrollWidth - t.clientWidth} points`);
  return mal;
});

describe('les fiches sur une tablette couchée', () => {
  const a = atelier('fiches-couchees');
  let jeton = '', ent = '', bien = '', contrat = '';
  beforeAll(async () => {
    ({ jeton } = await a.personne('Ines'));
    ent = String((await a.api('POST', '/entreprises-essai', jeton, {})).corps.id);
    await a.api('POST', `/entreprises/${ent}/exemple`, jeton);   // cinq ans d'exemple : un plan d'amortissement et un contrat facturé douze fois
    const objets = ((await a.api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets ?? []) as Objet[];
    bien = objets.find((o) => o.collection === 'assets')?.cle ?? '';
    const c = objets.find((o) => o.collection === 'recurring' && objets.filter((d) => d.collection === 'documents' && d.contenu.recurringId === o.cle).length > 2);
    contrat = c?.cle ?? '';
    // Émise seule : la fiche porte une phrase d'avertissement, qui se lit avant le geste.
    const r = await a.api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'recurring', cle: contrat, rang: c?.rang, revision: c?.revision, contenu: { ...c?.contenu, emettreSeul: true, active: true, nextDate: jourDe(20) } }] });
    expect(r.statut).toBe(200);
  }, 120_000);

  const ecran = (doigt: boolean, largeur: number) => ({ ...(doigt ? { hasTouch: true, isMobile: true } : {}), viewport: { width: largeur, height: 820 } });
  const taille = async (p: Page, largeur: number) => {
    await p.setViewportSize({ width: largeur, height: 820 });
    await p.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
  };

  it('la fiche d\'un bien et celle d\'un contrat : rien ne se chevauche et chaque tableau se lit en entier, au doigt comme à la souris', async () => {
    const mal: string[] = [];
    for (const doigt of [true, false]) {
      const { cx, p, aller } = await a.ouvrir(jeton, ent, `#/immo/${bien}`, ecran(doigt, 1180));
      for (const [quoi, hash, repere] of [['bien', `#/immo/${bien}`, '#im-plan tbody tr'], ['contrat', `#/contrat/${contrat}`, '#c-docs tbody tr']] as const) {
        await aller(hash);
        await p.locator(repere).first().waitFor({ timeout: 20_000 });
        for (const largeur of doigt ? DOIGT : SOURIS) {
          await taille(p, largeur);
          for (const m of await malRange(p)) mal.push(`${quoi}, ${largeur} ${doigt ? 'au doigt' : 'à la souris'} : ${m}`);
        }
      }
      await cx.close();
    }
    expect(mal).toEqual([]);
  }, 120_000);

  it('un tableau plus large que sa colonne défile dans son cadre : il ne pousse pas la fiche sous la colonne de droite', async () => {
    const { cx, p, aller } = await a.ouvrir(jeton, ent, `#/immo/${bien}`, ecran(false, 1440));
    for (const [hash, tableau] of [[`#/immo/${bien}`, '#im-plan'], [`#/contrat/${contrat}`, '#c-docs table']] as const) {
      await aller(hash);
      await p.locator(`${tableau} tbody tr`).first().waitFor({ timeout: 20_000 });
      await p.locator(tableau).evaluate((t) => { t.style.minWidth = '1500px'; });
      const mal = await malRange(p), cadre = await p.locator(tableau).evaluate((t) => { const c = t.closest<HTMLElement>('.scroll-x, #c-docs'); return { defile: c ? c.scrollWidth > c.clientWidth + 100 : false, comment: c ? getComputedStyle(c).overflowX : '' }; });
      expect(mal.filter((m) => !/défile/.test(m)), hash).toEqual([]);
      expect(cadre, hash).toEqual({ defile: true, comment: 'auto' });
    }
    await cx.close();
  }, 60_000);

  it('sur une colonne, l\'avertissement, puis les totaux et le geste, et l\'aperçu à la fin', async () => {
    const { cx, p } = await a.ouvrir(jeton, ent, `#/contrat/${contrat}`, ecran(true, 1180));
    await p.locator('#c-docs tbody tr').first().waitFor({ timeout: 20_000 });
    const ordre = async () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('#view .ed-fiche > * > *')].map((x) => ({ x, r: x.getBoundingClientRect() })).sort((u, v) => u.r.top - v.r.top || u.r.left - v.r.left)
      .map(({ x }) => x.id || ['ed-totaux', 'ed-apercu'].find((c) => x.classList.contains(c)) || x.querySelector('h2, .danger-text')?.textContent?.trim().slice(0, 12) || x.tagName));
    const une = await ordre();
    expect(une.slice(0, 4)).toEqual(['c-seul', 'ed-totaux', 'ed-geste', 'c-frise']);
    expect(une.at(-1)).toBe('ed-apercu');
    // La même que sur une tablette un peu plus étroite, où elle l'a toujours été.
    await taille(p, 1080);
    expect(await ordre()).toEqual(une);
    await cx.close();
  }, 60_000);

  it('couchée, la bande des douze mois de la paie garde l\'état de chaque mois dans sa case', async () => {
    const mal: string[] = [];
    for (const doigt of [true, false]) {
      const { cx, p } = await a.ouvrir(jeton, ent, '#/paie', ecran(doigt, 1180));
      await p.locator('#p-tabs [data-tab="bulletins"]').click();
      await p.locator('.pa-bande [data-p-mois="12"]').waitFor({ timeout: 20_000 });
      // Le plus long des états d'un mot, dans les douze cases : ce que montre une année finie, quel que soit le jour où l'essai passe.
      await p.evaluate(() => { for (const s of document.querySelectorAll('.pa-bande .cp-mo small')) s.textContent = 'déclarée'; });
      for (const largeur of doigt ? DOIGT : SOURIS) {
        await taille(p, largeur);
        const m = await p.evaluate(() => {
          const cases = [...document.querySelectorAll<HTMLElement>('.pa-bande .cp-mo')], mot = document.createRange();
          return { n: cases.length, sortent: cases.filter((c) => { mot.selectNodeContents(c); return mot.getBoundingClientRect().right > c.getBoundingClientRect().right - 1; }).length, page: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        if (m.n !== 12 || m.sortent || m.page > 0) mal.push(`${largeur} ${doigt ? 'au doigt' : 'à la souris'} : ${JSON.stringify(m)}`);
      }
      await cx.close();
    }
    expect(mal).toEqual([]);
  }, 120_000);
});
