// Le Cabinet sur une tablette couchée et dans une petite fenêtre (31/12/2026). Dans les Échéances, quatre colonnes ne laissaient que trente points au
// nom du client : « Exe… » ne disait plus de qui il s'agissait. Dans « Tous les dossiers », le tableau sortait de sa carte, et « ⋯ » avec lui : l'état
// « début de mission à préciser » tenait en un seul morceau, et chaque titre gardait la place de son double chevron.
import type { Page } from 'playwright-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { atelier, jourDe } from './atelier-ventes.ts';

const DOIGT = [1024, 1121, 1133, 1180, 1240, 1280, 1366], SOURIS = [1024, 1121, 1180, 1240, 1280, 1440];
const CLIENTS = ['Société Méditerranéenne de Matériaux de Construction', 'Librairie du Lac', 'Café El Medina'];

describe('le Cabinet, couché', () => {
  const a = atelier('cabinet-couche');
  let jeton = '', suivis = '', neufs = '';
  beforeAll(async () => {
    ({ jeton } = await a.personne('Sonia'));
    // Deux cabinets : le premier sait depuis quand il tient ses clients (leurs déclarations se réclament), le second ne l'a pas encore dit.
    const monter = async (nom: string, fiche: Record<string, unknown>) => {
      const cabinet = String((await a.api('POST', '/cabinets', jeton, { nom })).corps.id);
      for (const raisonSociale of CLIENTS) expect((await a.api('POST', `/cabinets/${cabinet}/dossiers`, jeton, { raisonSociale, fiche })).statut).toBe(201);
      return cabinet;
    };
    suivis = await monter('Cabinet Ennour', { from: jourDe(-70).slice(0, 7) });
    // Des fiches remplies : qui on appelle, son numéro, ce qu'il paie. Une colonne vide ne prend pas la place d'une vraie.
    neufs = await monter('Cabinet du Lac', { contact: 'Abderrahmane Ben Salem', phone: '+216 98 412 330', fees: 1250500, forme: 'SUARL', ville: 'Hammam-Lif' });
  }, 60_000);

  const ouvrir = async (cabinet: string, doigt: boolean, hash: string) => {
    const p = await a.visiteur({ ...(doigt ? { hasTouch: true, isMobile: true } : {}), viewport: { width: 1180, height: 820 } });
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, jeton);
    await p.goto(`${a.adresse()}/v10/cabinet/?c=${cabinet}${hash}`);
    return p;
  };
  const taille = async (p: Page, largeur: number) => {
    await p.setViewportSize({ width: largeur, height: 820 });
    await p.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
  };
  const partout = async (cabinet: string, hash: string, repere: string, mesurer: (p: Page) => Promise<string[]>) => {
    const mal: string[] = [];
    for (const doigt of [true, false]) {
      const p = await ouvrir(cabinet, doigt, hash);
      await expect.poll(() => p.locator(repere).count(), { timeout: 25_000 }).toBeGreaterThanOrEqual(CLIENTS.length);
      for (const largeur of doigt ? DOIGT : SOURIS) {
        await taille(p, largeur);
        for (const m of await mesurer(p)) mal.push(`${largeur} ${doigt ? 'au doigt' : 'à la souris'} : ${m}`);
      }
      await p.context().close();
    }
    return mal;
  };

  it('dans les Échéances, chaque client se lit en entier, et rien de sa ligne ne se recouvre', async () => {
    expect(await partout(suivis, '#/echeances', '.ec-det .ec-r', (p) => p.evaluate(() => {
      const mal: string[] = [];
      for (const r of document.querySelectorAll<HTMLElement>('.ec-det .ec-r')) {
        const nom = r.querySelector<HTMLElement>('.ec-rd b'), qui = (nom?.textContent ?? '').trim(), bord = r.getBoundingClientRect();
        if (!nom || nom.scrollWidth > nom.clientWidth + 1) mal.push(`« ${qui} » est coupé`);
        // Cinquante-deux lettres tiennent en trois lignes : plus, c'est que la colonne ne laisse la place que d'un mot.
        else if (nom.getBoundingClientRect().height > 3.4 * parseInt(getComputedStyle(nom).fontSize, 10) * 1.6) mal.push(`« ${qui} » s'empile`);
        const cases = [...r.children].filter((x) => x.getClientRects().length).map((x) => ({ c: x.className, b: x.getBoundingClientRect() }));
        if (cases.length !== 4) mal.push(`« ${qui} » : ${cases.length} cases`);
        cases.forEach((x, i) => {
          if (x.b.right > bord.right + 1) mal.push(`« ${qui} » : ${x.c} sort de la ligne`);
          for (const y of cases.slice(i + 1)) if (Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left) > 1 && Math.min(x.b.bottom, y.b.bottom) - Math.max(x.b.top, y.b.top) > 1) mal.push(`« ${qui} » : ${x.c} et ${y.c} se recouvrent`);
        });
      }
      return mal;
    }))).toEqual([]);
  }, 120_000);

  it('« Tous les dossiers » tient dans sa carte : l\'état du mois passe à la ligne, et « ⋯ » reste dedans', async () => {
    expect(await partout(neufs, '#/dossiers', '.cd-table tbody tr[data-id]', (p) => p.evaluate(() => {
      const t = document.querySelector<HTMLElement>('.cd-table'), carte = t?.closest<HTMLElement>('.panel'), mal: string[] = [];
      if (!t || !carte) return ['pas de tableau'];
      const trop = Math.round(t.getBoundingClientRect().right - carte.getBoundingClientRect().right);
      if (trop > 1) mal.push(`le tableau sort de sa carte de ${trop} points`);
      const dit = t.innerText.replace(/[\s\u00a0\u202f]+/g, ' ');
      for (const mot of ['début de mission à préciser', 'Abderrahmane', '+216 98 412 330', '1 250,500']) if (!dit.includes(mot)) mal.push(`« ${mot} » n'est pas dans le tableau`);
      return mal;
    }))).toEqual([]);
  }, 120_000);
});
