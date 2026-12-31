// « Établir les bulletins » n'est plus refusé en bloc (1.390.507 ; docs/paie.md), joué à la souris contre le vrai serveur. Un salarié absent tout le mois, un autre dont
// l'absence ne laisse rien, une avance plus grosse que le salaire : le serveur refusait l'envoi entier, « Rien n'a été enregistré », et personne n'avait son bulletin.
// Le calcul se prouve à part (tests/moteur/sans-jour-paye-1390-507.test.ts). L'horloge du navigateur est au 5 janvier 2027 ; noms et chiffres inventés.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { GENS, monterBoutique } from './atelier-paie.ts';

const a = atelier('bulletins-en-lot-1390-507');
const LE_5 = new Date('2027-01-05T10:00:00+01:00');
const qui = (...ids: string[]) => GENS.filter(([id]) => ids.includes(id));
const absent = (employeeId: string, to: string): [string, Obj] => ['leaves', { id: `l-${employeeId}`, employeeId, kind: 'sans-solde', from: '2026-12-01', to, statut: 'accepte', note: '' }];
// Sans pointage réglé : les bulletins s'établissent sur le contrat et les congés saisis.
const SANS_POINTAGE = { feuilles: [], valides: 0, regles: { pointageRegle: '', equipes: [] } };
const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
const lignes = (p: Page) => p.locator('#p-etab-liste tbody tr').evaluateAll((l) => l.map((tr) => [...tr.children].map((td) => (td as HTMLElement).innerText))).then((l) => l.map((c) => c.map(net)));
const texte = (p: Page, s: string) => p.locator(s).first().innerText({ timeout: 500 }).then(net).catch(() => '');
type Dossier = { lire: () => Promise<Obj[]> };
const deDecembre = async (e: Dossier) => (await e.lire()).filter((o) => o.collection === 'payslips' && Number(o.contenu.month) === 12).map((o) => String(o.contenu.employeeId)).sort();

describe('établir les bulletins de tout le monde, sauf ceux qui n\'en ont pas (1.390.507)', () => {
  it('ceux qui se calculent s\'établissent ; les autres restent à faire à la main, et la fenêtre dit pourquoi ; qui n\'a aucun jour payé n\'en attend pas', async () => {
    const e = await monterBoutique(a, 'equipe', { ...SANS_POINTAGE, gens: qui('ah', 'in', 'ka', 'no', 'mo'), objets: [absent('in', '2026-12-31'), absent('ka', '2026-12-30'),
      ['advances', { id: 'av1', employeeId: 'no', date: '2026-12-02', amount: 1500, monthly: 1500, method: 'especes', note: '' }]] });
    const v = await e.paie('bulletins', '', { jour: LE_5 }), { p } = v;
    await expect.poll(() => texte(p, '#p-gen'), { timeout: 20_000 }).toBe('Établir les 4 bulletins');
    await p.locator('#p-gen').click();
    await p.locator('#p-etab-liste').waitFor({ timeout: 10_000 });
    expect(await texte(p, '#modal-root .modal h2')).toBe('Établir 2 bulletins sur 4 de décembre 2026');
    const l = await lignes(p);
    expect(l.map((c) => c[0]?.split(' ').slice(0, 2).join(' '))).toEqual(['Ahmed Jlassi', 'Karim Belhaj', 'Nour Mansouri', 'Mourad Trabelsi']);
    expect([l[0]?.[1], l[3]?.[1]]).toEqual(['1 100,000', '1 200,000']);
    expect(l[1]).toEqual(['Karim Belhaj 26 jours d\'absence sans solde : son brut tombe à zéro. Faire son bulletin à la main', '—', '—']);
    expect(l[2]?.[0]).toMatch(/^Nour Mansouri Les retenues \([\d ,]+\) dépassent le brut du mois \(950,000\) : le net serait négatif\. Une avance se rembourse sur plusieurs mois\. Faire son bulletin à la main$/);
    expect(await texte(p, '#p-etab-sans')).toBe('Ines Gharbi n\'a aucun jour payé en décembre : pas de bulletin.');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => v.toast().then(net), { timeout: 15_000 }).toBe('2 bulletins établis ; Karim Belhaj, Nour Mansouri : leurs bulletins restent à faire à la main');
    await expect.poll(() => deDecembre(e), { timeout: 15_000 }).toEqual(['ah', 'mo']);
    expect(net(await p.locator('body').innerText())).not.toContain('Rien n\'a été enregistré');
    expect(await texte(p, '#p-sans-paie')).toBe('Ines Gharbi n\'a aucun jour payé en décembre : pas de bulletin.');

    // Il ne reste que les deux à faire à la main : rien à « Établir », et chacun s'ouvre d'ici.
    await expect.poll(() => texte(p, '#p-gen')).toBe('Établir les 2 bulletins');
    await p.locator('#p-gen').click();
    await p.locator('#p-etab-liste').waitFor({ timeout: 10_000 });
    expect(await fenetre(p).locator('#ok').isVisible()).toBe(false);
    await fenetre(p).locator('[data-etab-main]').first().click();
    await expect.poll(() => texte(p, '#modal-root .modal h2'), { timeout: 10_000 }).toContain('Karim Belhaj');
    expect(await p.locator('#p-etab-liste').count()).toBe(0);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('au téléphone : la fenêtre et le mois disent la même chose, sans déborder', async () => {
    const e = await monterBoutique(a, 'telephone', { ...SANS_POINTAGE, gens: qui('ah', 'in', 'ka'), objets: [absent('in', '2026-12-31'), absent('ka', '2026-12-30')] });
    const v = await e.paie('bulletins', '', { jour: LE_5, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), { p } = v;
    await p.locator('#p-gen').tap({ timeout: 20_000 });
    await expect.poll(() => texte(p, '#p-etab-sans'), { timeout: 10_000 }).toBe('Ines Gharbi n\'a aucun jour payé en décembre : pas de bulletin.');
    const large = await p.locator('#p-etab-liste').evaluate((t) => { const f = t.closest('.modal')?.getBoundingClientRect(), r = t.getBoundingClientRect(); return !!f && r.right <= f.right && r.left >= f.left; });
    expect(large).toBe(true);
    await fenetre(p).locator('#ok').tap();
    await expect.poll(() => deDecembre(e), { timeout: 15_000 }).toEqual(['ah']);
    await expect.poll(() => p.locator('#p-sans-paie').isVisible(), { timeout: 10_000 }).toBe(true);
    expect(await texte(p, '#p-sans-paie')).toBe('Ines Gharbi n\'a aucun jour payé en décembre : pas de bulletin.');
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('une équipe de personne à payer : le mois le dit, rien ne se réclame', async () => {
    const e = await monterBoutique(a, 'seule', { ...SANS_POINTAGE, gens: qui('in'), objets: [absent('in', '2026-12-31')] });
    const v = await e.paie('bulletins', '', { jour: LE_5 }), { p } = v;
    // La page s'ouvre sur janvier, où elle est revenue : décembre n'attend rien.
    await p.locator('#p-an-prec').click({ timeout: 20_000 });
    await p.locator('#p-mois [data-p-mois="12"]').click();
    await expect.poll(() => texte(p, '#p-vide'), { timeout: 15_000 }).toMatch(/^Rien à établir : Ines Gharbi n'a aucun jour payé en décembre : pas de bulletin\./);
    expect(await p.locator('#p-gen, #p-gen-vide').count()).toBe(0);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);

  it('payé à la journée : zéro jour tapé se refuse sur sa ligne, et les autres s\'établissent', async () => {
    const e = await monterBoutique(a, 'journee', { ...SANS_POINTAGE, gens: qui('ah', 'sa'), mois: [], fiches: { sa: { payeAu: 'jour', taux: 38.5, grossSalary: 0 } } });
    const v = await e.paie('bulletins', '', { jour: LE_5 }), { p } = v;
    await expect.poll(() => texte(p, '#p-gen'), { timeout: 20_000 }).toBe('Établir les 2 bulletins');
    await p.locator('#p-gen').click();
    const jours = p.locator('[data-etab-n="sa"]');
    await jours.fill('0');
    await expect.poll(() => texte(p, '[data-etab-r="sa"]')).toBe('Combien de jours ce mois-ci ? Sans jour, il n\'y a pas de bulletin.');
    await jours.fill('12');
    await expect.poll(() => texte(p, '[data-etab-r="sa"]')).toBe('');
    expect((await lignes(p))[1]?.[1]).toBe('462,000');
    // Vidée, la case ne garde ni refus ni montant.
    await jours.fill('0');
    await jours.fill('');
    await expect.poll(() => texte(p, '[data-etab-r="sa"]')).toBe('');
    expect((await lignes(p))[1]?.[1]).toBe('—');
    await jours.fill('0');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => v.toast().then(net), { timeout: 15_000 }).toBe('1 bulletin établi ; Sami Khelifi : son bulletin reste à faire à la main');
    await expect.poll(() => deDecembre(e), { timeout: 15_000 }).toEqual(['ah']);
    // Seul, et toujours à zéro : la fenêtre reste, et le refus se lit sous sa case.
    await expect.poll(() => texte(p, '#p-gen')).toBe('Établir le bulletin');
    await p.locator('#p-gen').click();
    await jours.fill('0');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => jours.evaluate((x) => !!x.closest('.champ-faute')), { timeout: 5_000 }).toBe(true);
    expect(await p.locator('#p-etab-liste').count()).toBe(1);
    expect(await deDecembre(e)).toEqual(['ah']);
    expect(v.erreurs).toEqual([]);
    await v.cx.close();
  }, 120_000);
});
