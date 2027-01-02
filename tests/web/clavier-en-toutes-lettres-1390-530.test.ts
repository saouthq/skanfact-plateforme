// (02/01/2027) Une touche du clavier écrite en toutes lettres dans une phrase (« · Entrée », « les flèches passent d'une case à l'autre ») : là où l'on touche, elle se
// tait et la phrase garde son sens ; à la souris, elle se lit. Les touches dessinées (<kbd>) : tests/web/au-doigt-1390-435.test.ts.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { propositionDeLIA } from '../../serveur/achats/lecture-ia.ts';
import { rendreTout } from '../../textes/index.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { jour, monterTelephone, net, photo, type Artisan, type Ecran } from './outils-telephone.ts';

const TEL: Ecran = { largeur: 390, hauteur: 844, doigt: true }, TABLETTE: Ecran = { largeur: 1180, hauteur: 820, doigt: true }, GRANDE: Ecran = { largeur: 1366, hauteur: 1024, doigt: true };
const SOURIS: Ecran = { largeur: 1366, hauteur: 1024, doigt: false };
// Le mois d'avant, dans son année : un mois fini se pointe et se paie, quel que soit le jour de l'essai.
const AVANT = new Date(`${jour().slice(0, 7)}-15T12:00:00Z`);
AVANT.setUTCMonth(AVANT.getUTCMonth() - 1);
const AN = AVANT.getUTCFullYear(), MOIS = AVANT.getUTCMonth() + 1;

// Ce que la page dit d'un clavier, là où on le voit (les résultats d'une recherche nomment des guides : ceux-là en parlent à bon droit).
const clavier = (p: Page) => p.evaluate(() => {
  const out: string[] = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = (n.nodeValue ?? '').replace(/\s+/g, ' ').trim(), e = n.parentElement;
    if (!e || !/Ctrl|Échap|(?:^|· )Entrée(?: |$)|es flèches |au clavier|↑ ↓/.test(t) || e.closest('script, style, svg, #pal-res') || !e.checkVisibility({ visibilityProperty: true })) continue;
    if (e.getBoundingClientRect().width > 1) out.push(t.slice(0, 90));
  }
  return out;
});
const lu = async (p: Page, ou: string) => net(await p.locator(ou).first().innerText());

describe('les touches du clavier écrites en toutes lettres', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan, cab: { jeton: string; cabinet: string };
  beforeAll(async () => {
    t = await monterTelephone('clavier');
    const compta = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, s: unknown, b: unknown) => unknown; baremesPaie: (x: unknown) => unknown };
    const e = { id: 'e1', name: 'Amel Trabelsi', role: 'Vendeuse', grossSalary: 1250.5, hireDate: '2024-01-15', contract: 'cdi', active: true }, saisie = { gross: 1250.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const q = propositionDeLIA({ estUneFacture: true, vu: 'une facture', nature: 'facture', fournisseur: 'Droguerie du Port', matricules: [], numero: 'D-7001', date: jour(-3), echeance: null, objet: null, refFacture: null, devise: 'TND', prixLignes: '',
      lignes: [{ designation: 'Robinets', quantite: '1', prixUnitaire: '47.000', montant: '47.000', tauxTva: '19', remise: null }], totalHT: '47.000', totalTVA: '8.930', tvas: [], remiseTotale: null, timbre: null, fodec: null, retenue: null, totalTTC: '55.930', netAPayer: '55.930', ou: [], doutes: [] }, { notreMatricule: null });
    a = await t.artisan([['clients', { id: 'c1', name: 'École Ibn Khaldoun' }], ['suppliers', { id: 's1', name: 'Droguerie du Port' }], ['employees', e],
      ['payslips', { id: 'b1', employeeId: 'e1', year: AN, month: MOIS, ...saisie, computed: compta.computePayslip(e, saisie, compta.baremesPaie({})), paidDate: '', accountId: '', method: 'especes', reference: '', issuedAt: `${AN}-${String(MOIS).padStart(2, '0')}-28` }],
      ['aVerifier', { id: 'photo1', nom: 'IMG_0001.JPG', statut: 'lue', creeLe: new Date().toISOString(), lecture: rendreTout({ ...q.lecture, remarques: q.remarques, ou: q.ou, zones: q.zones, doutes: q.doutes, moteur: 'ia' }, 'fr') as Record<string, unknown> }]]);
    await t.societe(a, { setupDone: true });
    cab = await t.comptable(a, true, ['comptabilite', 'declarations', 'paie']);
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  const aller = async (p: Page, hash: string, ou: string) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.locator(ou).first().waitFor({ timeout: 20_000 }); await t.plusTard(p); };

  it('dans l\'entreprise : « Enregistrer et passer à la suivante », la grille du mois, le mois d\'un salarié, les modules, les lignes d\'une facture', async () => {
    for (const [nom, e] of [['tel', TEL], ['tablette', TABLETTE], ['grande', GRANDE], ['souris', SOURIS]] as const) {
      const d = e.doigt, { cx, p, erreurs } = await t.ouvrir(a, '#/achats/verifier', e), vu: string[] = [];
      const noter = async () => { vu.push(...await clavier(p)); };
      await p.locator('[data-vs-item="photo1"]').click({ timeout: 20_000 });
      await expect.poll(() => lu(p, '#vs-ok').catch(() => ''), { message: nom }).toBe(`Enregistrer et passer à la suivante${d ? '' : ' · Entrée'}`);
      await noter();
      await aller(p, '#/modules', '#p-modules');
      expect(await lu(p, '#p-modules .cd'), nom).toContain(`ses pages restent atteignables par la recherche${d ? '' : ' (Ctrl+K)'}, et un module masqué revient tout seul`);
      await noter();
      await aller(p, '#/doc/new/facture', '#save');
      await noter();
      await aller(p, '#/paie', '#p-tabs');
      await p.locator('#p-tabs [data-tab="bulletins"]').click();
      await p.locator('#p-sous [data-sous="pointage"]').click();
      await p.locator('#p-sous [data-sous="pt-salarie"]').click();
      await p.locator('#pt-sal .pa-note').waitFor();
      expect(await lu(p, '#pt-sal .pa-note'), nom).toMatch(d ? /^Ses jours de travail/ : /^Les flèches passent d'un jour à l'autre, une lettre pose son code \(P, D, A, C, M, F\)\. Ses jours de travail/);
      await noter();
      await p.locator('#p-sous [data-sous="pointage"]').click();
      const grille = p.locator('#pt-vue-grille');
      if (await grille.isVisible()) {
        await grille.click();
        await p.locator('#pt-panneau').waitFor();
        expect(await lu(p, '#pt-panneau .pa-carte-t .mu'), nom).toBe(`un clic sur une case dit ce que chaque choix fait ; ${d ? '' : 'sa lettre au clavier la pose d\'un coup ; les flèches passent d\'une case à l\'autre ; '}une case vide : présent`);
        await photo(p, `clavier-grille-${nom}`);
        await noter();
      } else expect(nom).toBe('tel');   // au téléphone, on pointe à la journée
      if (d) expect(vu, nom).toEqual([]); else expect(vu.length).toBeGreaterThanOrEqual(4);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 240_000);

  it('au Cabinet : les bulletins du mois, la grille du pointage ; la recherche d\'une tablette se ferme d\'une croix', async () => {
    for (const [nom, e] of [['tablette', TABLETTE], ['souris', SOURIS]] as const) {
      const d = e.doigt, cx = await t.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, deviceScaleFactor: 1, isMobile: d, hasTouch: d, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
      await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
      const p = await cx.newPage(), erreurs: string[] = [], vu: string[] = [];
      p.on('pageerror', (x) => erreurs.push(x.message));
      await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossier/${a.ent}/comptabilite/paie/${AN}`);
      await p.locator('#pa-mois').waitFor({ timeout: 30_000 });
      await t.plusTard(p);
      await p.locator('#pa-mois').selectOption(String(MOIS));
      await p.locator('#pa-bulletins tr[data-bul]').first().waitFor({ timeout: 15_000 });
      expect(await p.locator('.cp-pa-touches').isVisible(), nom).toBe(!d);
      vu.push(...await clavier(p));
      await p.locator('#pa-frise li[data-pa-vue="pointage"]').click();
      await p.locator('#pt-grille').waitFor({ timeout: 15_000 });
      expect(await lu(p, '#pt-panneau > p'), nom).toMatch(d ? /^Clique une case pour changer son code\. / : /^Clique une case pour changer son code, ou tape sa lettre ; les flèches passent d'une case à l'autre\. /);
      vu.push(...await clavier(p));
      await p.locator('#nav-search').click();
      await p.locator('#palette-root #pal-q').waitFor();
      expect(await lu(p, '#palette-root .hint'), nom).toBe(d ? 'Touche un résultat pour l\'ouvrir' : '↑ ↓ pour choisir · Entrée pour ouvrir · Échap pour fermer');
      vu.push(...await clavier(p));
      await photo(p, `clavier-recherche-${nom}`);
      expect(await p.locator('#palette-root .pal-fermer').count(), nom).toBe(d ? 1 : 0);
      if (d) await p.locator('#palette-root .pal-fermer').tap(); else await p.keyboard.press('Escape');
      await expect.poll(() => p.locator('#palette-root').count()).toBe(0);
      if (d) expect(vu, nom).toEqual([]); else expect(vu.length).toBeGreaterThanOrEqual(3);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 240_000);

  it('chaque touche écrite en toutes lettres dans un écran est rangée là où elle se tait sous le doigt', () => {
    const fichiers = ['modules/socle/ecrans/entreprise/lecture.js', 'modules/socle/ecrans/entreprise/app-1.js', 'modules/socle/ecrans/entreprise/app-2.js', 'modules/socle/ecrans/entreprise/reglages.js',
      'modules/personnel/ecrans/entreprise/paie.js', 'modules/personnel/ecrans/cabinet/paie.js'];
    let lues = 0;
    const nues = fichiers.flatMap((f) => readFileSync(path.join(import.meta.dirname, '../..', f), 'utf8').split('\n').flatMap((l, i) => {
      if (/^\s*(?:\/\/|\*)/.test(l)) return [];
      const sans = l.replace(/<(span|div)[^>]*\btouche-ecrite\b[^>]*>.*?<\/\1>|\$\{auDoigt\(\) \? '' : `[^`]*`\}/g, () => { lues++; return ''; });
      return /> ?· Entrée<|es flèches passent|au clavier l[ae] pose|Entrée sur la dernière ligne|\(\$\{MOD\}\+K\)/.test(sans) ? [`${f}:${String(i + 1)}`] : [];
    }));
    expect(lues).toBeGreaterThanOrEqual(10);
    expect(nues).toEqual([]);
  });

  // (02/01/2027) La règle prenait un nom que le scanner emploie quand on tape un code : sans appareil photo, l'écran entier disparaissait sous le doigt.
  it('ce que la règle éteint partout sous le doigt n\'est l\'état d\'aucun écran', () => {
    const racine = path.join(import.meta.dirname, '../..');
    const regle = /body :is\(([^)]*)\) \{ display: none !important; \}/.exec(readFileSync(path.join(racine, 'web/public/plateforme/tablette.css'), 'utf8'))?.[1] ?? '';
    const noms = [...regle.matchAll(/\.([\w-]+)(?=,|$)/g)].map((m) => m[1] ?? '');
    expect(noms.length).toBeGreaterThanOrEqual(7);
    const ecrans = ['modules', 'web/public'].flatMap((d) => readdirSync(path.join(racine, d), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`));
    expect(ecrans.length).toBeGreaterThan(80);
    const poses = ecrans.flatMap((f) => [...readFileSync(path.join(racine, f), 'utf8').matchAll(/classList\.\w+\(([^)]*)\)/g)].flatMap((m) => noms.filter((n) => new RegExp(`['"\`]${n}['"\`]`).test(m[1] ?? '')).map((n) => `${f} : .${n}`)));
    expect(poses).toEqual([]);
  });
});
