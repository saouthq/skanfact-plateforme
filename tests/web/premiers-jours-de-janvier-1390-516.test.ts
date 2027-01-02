// (01/01/2027) Les premiers jours de janvier, joués un 4 janvier : ce qu'on cherche est dans l'année finie, et les pages s'ouvraient sur une année vide.
//   - la première facture de l'année ne cache plus toutes celles d'avant : l'année en cours ne se choisit d'office que si elle remplit une page ;
//   - statistiques, marges, mouvements et « Meilleurs clients » s'ouvrent sur la dernière année où il s'est passé quelque chose ;
//   - l'année d'office se rechoisit quand on rouvre la page, jamais pendant qu'on la lit, et laisse la place à celle qu'on choisit ;
//   - un mouvement de décembre noté en janvier se voit ; « Trimestre » s'ouvre sur le bon ; les mouvements du stock aussi ;
//   - ce que le cabinet a saisi en décembre reste sur la page des achats ;
//   - au cabinet, la prochaine date est celle de la CNSS (le 15 janvier) : elle garde ses capitales.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net } from './atelier-ventes.ts';

type Objet = Record<string, unknown>;
const a = atelier('janvier');
// Le 4 janvier de l'année où l'on est, quel que soit le jour où l'essai tourne ; `avant` : l'année finie.
const an = Number(jourDe(0).slice(0, 4)), avant = an - 1;
const le4 = async (p: Page) => { await p.clock.setFixedTime(new Date(`${an}-01-04T10:00:00+01:00`)); };

describe('les premiers jours de janvier (01/01/2027)', () => {
  const ligne = { label: 'Pose', qty: 1, unitPrice: 100, vatRate: 19 };
  const piece = (id: string, type: string, date: string, plus: Objet = {}): [string, Objet] => ['documents', { id, type, status: 'brouillon', number: '', date, clientId: 'c1', subject: `Pièce ${id}`, lines: [ligne], payments: [], ...plus }];
  const CLIENTS: [string, Objet][] = [['clients', { id: 'c1', name: 'Hôtel Marhaba' }], ['clients', { id: 'c2', name: 'Café du Lac' }]];
  const plusieurs = (n: number, type: string, date: string): [string, Objet][] => Array.from({ length: n }, (_, i) => piece(`${type}-${date}-${i}`, type, date, type === 'devis' ? { clientId: 'c2' } : {}));
  const monter = async (qui: string, objets: [string, Objet][]) => {
    const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets: [...CLIENTS, ...objets] });
    return { ...e, jeton, ouvrir: (hash: string) => a.ouvrir(jeton, e.ent, hash, { avant: le4 }) };
  };
  const annee = (p: Page, s: string) => p.locator(s).inputValue();

  it('la première pièce de l\'année ne cache pas celles de l\'année finie', async () => {
    const m = await monter('hedi', [...plusieurs(30, 'facture', `${avant}-12-10`), piece('neuve', 'facture', `${an}-01-01`), ...plusieurs(30, 'devis', `${avant}-12-10`), piece('offre', 'devis', `${an}-01-01`)]);
    const { p, cx, vue, aller, erreurs } = await m.ouvrir('#/factures');
    for (const page of ['#/factures', '#/devis']) {
      await aller(page);
      await expect.poll(() => p.locator('#view tbody tr[data-id]').count(), { timeout: 15_000 }).toBe(25);
      expect(await vue()).not.toContain('choisie d\'office');
    }
    // Une tuile pressée puis relâchée rend la liste entière, elle aussi.
    await aller('#/factures');
    const tuile = p.locator('#lf-haut [data-tuile]').last();
    for (let i = 0; i < 2; i++) await tuile.click();
    await expect.poll(vue).not.toContain('choisie d\'office');
    expect(await p.locator('#view tbody tr[data-id]').count()).toBe(25);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une année qui remplit une page est choisie d\'office', async () => {
    const m = await monter('sonia', [...plusieurs(26, 'devis', `${an}-01-01`), ...plusieurs(5, 'devis', `${avant}-12-10`), ...plusieurs(26, 'facture', `${an}-01-01`), ...plusieurs(5, 'facture', `${avant}-12-10`)]);
    const { p, cx, vue, aller, erreurs } = await m.ouvrir('#/devis');
    for (const page of ['#/devis', '#/factures']) {
      await aller(page);
      await expect.poll(vue, { timeout: 15_000 }).toContain(`Année ${an} · choisie d'office`);
    }
    // Une tuile lit toutes les années ; relâchée, l'année revient.
    const tuile = p.locator('#lf-haut [data-tuile]').last();
    await tuile.click();
    await expect.poll(vue).not.toContain('choisie d\'office');
    await tuile.click();
    await expect.poll(vue).toContain(`Année ${an} · choisie d'office`);
    // Les devis n'ont les leurs qu'au téléphone, où les filtres se comptent.
    const t = await a.ouvrir(m.jeton, m.ent, '#/devis', { avant: le4, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), puce = t.p.locator('#lf-puces [data-tuile]').last();
    const lignes = () => t.p.locator('#view tbody tr[data-id]').count();
    await expect.poll(t.vue, { timeout: 15_000 }).toContain('Filtres 1 ');
    await puce.click();
    await expect.poll(lignes).toBe(0);
    await puce.click();
    await expect.poll(lignes).toBe(25);
    expect(await t.vue()).toContain('Filtres 1 ');
    expect([...erreurs, ...t.erreurs]).toEqual([]);
    await cx.close(); await t.cx.close();
  }, 90_000);

  it('statistiques, marges et meilleurs clients s\'ouvrent sur l\'année finie, tant que rien n\'est vendu', async () => {
    const m = await monter('karim', [piece('dec', 'facture', `${avant}-12-10`), piece('offre', 'devis', `${avant}-12-10`, { clientId: 'c2' }), piece('neuve', 'facture', `${an}-01-01`)]);
    await m.emettre('dec', '120.000');
    const { p, cx, vue, aller, erreurs } = await m.ouvrir('#/dashboard');
    const meilleurs = async () => net(await p.locator('#view .a-top').innerText().catch(() => ''));
    await expect.poll(meilleurs, { timeout: 15_000 }).toMatch(new RegExp(`^Meilleurs clients ${avant} .*Hôtel Marhaba 100,000$`));
    // Chaque client dit ce qu'il a acheté en un an : en janvier, l'année en cours ne sait encore rien.
    await aller('#/clients');
    await expect.poll(async () => net(await p.locator('#view tr[data-cid=c1]').innerText())).toContain('1 facture en un an');
    expect(net(await p.locator('#view tr[data-cid=c2]').innerText())).toContain('rien depuis un an');
    await aller('#/stats');
    await expect.poll(() => annee(p, '#s-year')).toBe(String(avant));
    expect(await vue()).toMatch(/Vendu HT i? ?100,000 DT/);
    // Une année finie : son dernier trimestre, son dernier mois.
    await p.locator('#s-kind').selectOption('trimestre');
    expect(await annee(p, '#s-n')).toBe('4');
    await p.locator('#s-kind').selectOption('mois');
    expect(await annee(p, '#s-n')).toBe('12');
    expect(await vue()).toMatch(/Vendu HT i? ?100,000 DT/);
    await aller('#/marges');
    await p.locator('#mg-tabs [data-tab=analyse]').click();
    await expect.poll(async () => net(await p.locator('#view select').filter({ hasText: String(avant) }).first().evaluate((s) => (s as HTMLSelectElement).value))).toBe(String(avant));
    // La première vente de l'année arrive d'un autre poste pendant qu'on lit : la page ne bouge pas.
    await aller('#/stats');
    await expect.poll(() => annee(p, '#s-year')).toBe(String(avant));
    await m.emettre('neuve', '120.000');
    await p.evaluate(() => (window as unknown as { __relireQuestions: () => unknown }).__relireQuestions());
    await expect.poll(() => p.evaluate(() => (window as unknown as { __data: { documents: { id: string; number: string }[] } }).__data.documents.some((d) => d.id === 'neuve' && !!d.number)), { timeout: 20_000 }).toBe(true);
    expect([await annee(p, '#s-year'), await annee(p, '#s-n')]).toEqual([String(avant), '12']);
    // Rouverte, elle est sur l'année en cours, et sur son mois d'aujourd'hui.
    await aller('#/marges');
    await expect.poll(() => annee(p, '#mg-year')).toBe(String(an));
    await aller('#/stats');
    await expect.poll(() => annee(p, '#s-year')).toBe(String(an));
    expect(await annee(p, '#s-n')).toBe('1');
    await p.locator('#s-kind').selectOption('trimestre');
    expect(await annee(p, '#s-n')).toBe('1');
    // Une année qu'on choisit reste, elle.
    await p.locator('#s-year').selectOption(String(avant));
    await aller('#/dashboard');
    await expect.poll(meilleurs).toContain(`Meilleurs clients ${an}`);
    await aller('#/stats');
    await expect.poll(() => annee(p, '#s-year')).toBe(String(avant));
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('les mouvements s\'ouvrent sur l\'année finie, et un mouvement de décembre noté en janvier se voit', async () => {
    const m = await monter('leila', [['accounts', { id: 'k1', name: 'Banque', kind: 'banque', opening: 1000, openingDate: `${avant}-11-01`, isDefault: true }],
      ['movements', { id: 'loyer', date: `${avant}-12-05`, kind: 'autre-sortie', amount: 300, accountId: 'k1', label: 'Loyer de décembre', method: 'virement' }],
      ['movements', { id: 'promis', date: `${an + 1}-02-01`, kind: 'autre-sortie', amount: 70, accountId: 'k1', label: 'Chèque promis', method: 'cheque' }],   // daté de l'an prochain : la page ne s'ouvre pas dessus
      ['catalog', { id: 'a1', code: 'LAN', label: 'Lanterne', unit: 'pièce', price: 25, vatRate: 19, tracked: true }], ['stockAdjustments', { id: 'j1', date: `${avant}-12-12`, itemId: 'a1', qty: 4, reason: 'Comptage' }],
      ['suppliers', { id: 's1', name: 'Papeterie du Lac' }], ['purchases', { id: 'p1', kind: 'facture', number: 'A-1', supplierId: 's1', date: `${avant}-12-06`, lines: [{ label: 'Papier', qty: 1, unitPrice: 40, vatRate: 19 }], payments: [] }]]);
    const { p, cx, aller, erreurs } = await m.ouvrir('#/tresorerie');
    await p.locator('#t-tabs [data-tab=mouvements]').click();
    const liste = async () => net(await p.locator('#t-body').innerText());
    await expect.poll(liste, { timeout: 15_000 }).toContain('Loyer de décembre');
    expect(await annee(p, '#t-year')).toBe(String(avant));
    const noter = async (jour: string, libelle: string) => {
      await p.locator('#new-move').click();
      const f = p.locator('#modal-root .modal').last();
      await f.locator('[name="date"] ~ .d-txt').fill(jour); await f.locator('[name="date"] ~ .d-txt').press('Tab');
      await f.locator('[name=label]').fill(libelle); await f.locator('[name=amount]').fill('50');
      await f.locator('#ok').click();
      await expect.poll(liste).toContain(libelle);
    };
    await noter(`01/01/${an}`, 'Frais de janvier');
    expect(await annee(p, '#t-year')).toBe(String(an));
    await noter(`30/12/${avant}`, 'Assurance oubliée');
    expect(await annee(p, '#t-year')).toBe(String(avant));
    // Qui n'a encore rien vendu : les statistiques s'ouvrent sur l'année de ses achats.
    await aller('#/stats');
    await expect.poll(() => annee(p, '#s-year')).toBe(String(avant));
    // Les mouvements du stock, eux aussi ; l'année qu'on y choisit, même vide, reste quand on revient.
    const stock = async () => { await aller('#/stock'); await p.locator('#st-tabs [data-tab=mouvements]').click(); return net(await p.locator('#st-body').innerText()); };
    await expect.poll(stock, { timeout: 15_000 }).toContain('Lanterne');
    expect(await annee(p, '#st-year')).toBe(String(avant));
    await p.locator('#st-year').selectOption(String(an));
    await aller('#/stats');
    await expect.poll(stock).toContain(`Aucun mouvement en ${an}`);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('ce que le cabinet a saisi en décembre reste sur la page des achats', async () => {
    const moi = await a.personne('amine'), leila = await a.personne('nadia');
    const e = await a.entreprise(moi.jeton, { objets: [['suppliers', { id: 's1', name: 'Papeterie du Lac' }], ...[an, avant].map((x): [string, Objet] => ['purchases', { id: `p${x}`, kind: 'facture', number: `A-${x}`, supplierId: 's1', date: `${x}-01-01`, lines: [{ label: 'Papier', qty: 1, unitPrice: 40, vatRate: 19 }], payments: [] }])] });
    const poster = async (chemin: string, jeton: string, corps?: unknown) => { const r = await a.api('POST', chemin, jeton, corps); expect(r.statut, `${chemin} ${JSON.stringify(r.corps)}`).toBeLessThan(300); return r.corps; };
    const cab = await poster('/cabinets', leila.jeton, { nom: 'Cabinet Ennour' });
    const { mandat } = await poster(`/entreprises/${e.ent}/mandat`, moi.jeton, { codeCabinet: String(cab.code), perimetre: ['comptabilite', 'saisie_achats'] });
    await poster(`/cabinets/${String(cab.id)}/mandats/${String(mandat)}/accepter`, leila.jeton);
    await a.admin.query('update socle.mandat set debut = $2 where id = $1', [mandat, `${avant}-01-05`]);
    await poster(`/entreprises/${e.ent}/compta/ecritures`, leila.jeton, { date: `${avant}-12-20`, journal: 'AC', piece: 'GP-117', libelle: 'Pneus, garage Ennasr',
      lignes: [{ compte: '6063', debit: '412.370', credit: '' }, { compte: '4456', debit: '78.350', credit: '' }, { compte: '401', debit: '', credit: '490.720' }] });
    const { p, cx, erreurs } = await a.ouvrir(moi.jeton, e.ent, '#/achats', { avant: le4 });
    const saisies = async () => net(await p.locator('#la-cabinet').innerText().catch(() => ''));
    await expect.poll(saisies, { timeout: 20_000 }).toMatch(new RegExp(`^Saisis par ton cabinet 1 pièce en ${avant} .*GP-117 Pneus, garage Ennasr 490,720 DT`));
    // Le panneau suit l'année du filtre, et une année choisie ne montre qu'elle.
    await p.locator('#yr').selectOption(String(an));
    await expect.poll(() => p.locator('#la-cabinet').isVisible(), { timeout: 15_000 }).toBe(false);
    await p.locator('#yr').selectOption(String(avant));
    await expect.poll(() => p.locator('#la-cabinet').isVisible(), { timeout: 15_000 }).toBe(true);
    expect(await saisies()).toContain(`1 pièce en ${avant}`);
    // Une réponse lente ne remplace pas celle de l'année qu'on a choisie depuis. `__lues` : les réponses que la page a fini de lire ; compter les dixièmes de
    // seconde ne dirait rien sur une machine chargée.
    await p.evaluate(() => {
      type Lire = (x: string) => Promise<unknown>;
      const w = window as unknown as { __lues: number; skanfact: { messagerie: { saisiesDuCabinet: Lire } } }, vrai = w.skanfact.messagerie.saisiesDuCabinet;
      w.__lues = 0;
      w.skanfact.messagerie.saisiesDuCabinet = (x) => { const r = vrai(x), lue = () => { setTimeout(() => { w.__lues++; }, 0); }; r.then(lue, lue); return r; };
    });
    let rendre = () => {};
    const retenue = new Promise<void>((ok) => { rendre = ok; });
    await p.route(new RegExp(`journal=(AC|CA)&du=${an}-01-01`), async (r) => { await retenue; await r.continue(); });
    await p.locator('#yr').selectOption(String(an));
    await p.locator('#yr').selectOption(String(avant));
    rendre();
    await expect.poll(() => p.evaluate(() => (window as unknown as { __lues: number }).__lues), { timeout: 20_000 }).toBe(2);
    expect(await p.locator('#la-cabinet').isVisible()).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au cabinet, la prochaine date garde les capitales de la CNSS', async () => {
    const moi = await a.personne('sami'), leila = await a.personne('leila'), e = await a.entreprise(moi.jeton, {});
    const poster = async (chemin: string, jeton: string, corps?: unknown, methode = 'POST') => { const r = await a.api(methode, chemin, jeton, corps); expect(r.statut, chemin).toBeLessThan(300); return r.corps; };
    const cab = await poster('/cabinets', leila.jeton, { nom: 'Cabinet Ennour' });
    const { mandat } = await poster(`/entreprises/${e.ent}/mandat`, moi.jeton, { codeCabinet: String(cab.code) });
    await poster(`/cabinets/${String(cab.id)}/mandats/${String(mandat)}/accepter`, leila.jeton);
    await poster(`/cabinets/${String(cab.id)}/fiches/${e.ent}`, leila.jeton, { contenu: { contact: 'Sami', from: `${avant}-09` }, revision: null }, 'PUT');
    const p = await a.visiteur();
    await le4(p);
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', '{"proposer":false}'); } }, leila.jeton);
    await p.goto(`${a.adresse()}/v10/cabinet/?c=${String(cab.id)}#/messages`);
    await expect.poll(async () => net(await p.locator('[data-msg-calme]').innerText().catch(() => '')), { timeout: 25_000 }).toMatch(/Prochaine date : \S+ 15\/01, CNSS du 4ᵉ trimestre/);
    await p.context().close();
  }, 120_000);
});
