// Une liste d'anciennes factures donnée à la mauvaise porte (1.390.492 ; constat 170 de la session des vidéos), jouée à la souris. Six ventes d'un ancien logiciel, une par
// ligne, devenaient « une facture de 6 lignes » dans Achats, six articles nommés par leur numéro dans le catalogue, et six lignes dans un achat. Fichiers inventés.
import type { Page } from 'playwright-core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppelImport, PlanIA } from '../../serveur/achats/import-ia.ts';
import type { AppelIA } from '../../serveur/achats/lecture-ia.ts';
import { classeurDe } from '../classeur.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';

const VENTES: (string | number)[][] = [['N° facture', 'Date', 'Client', 'Montant TTC', 'Reste à payer', 'Échéance'], ['F-2026-041', '12/09/2026', 'Hôtel du Lac', 1190, 1190, '12/10/2026'],
  ['F-2026-044', '18/09/2026', 'Garage Belvédère', 595, 200, '18/10/2026'], ['F-2026-050', '02/10/2026', 'Pharmacie Centrale', 2380, 0, '02/11/2026'], ['F-2026-052', '07/10/2026', 'Café Medina', 357, 357, '07/11/2026'],
  ['F-2026-057', '15/10/2026', 'Hôtel du Lac', 833, 833, '15/11/2026'], ['F-2026-060', '22/10/2026', 'Atelier Kram', 1428, 700, '22/11/2026']];
const TEXTE = VENTES.map((r) => r.map((x) => String(x).replace('.', ',')).join('\t')).join('\n');
// La même liste, chez ses fournisseurs, sans ce qui reste à payer. (1.390.497, 1.390.498) Dès qu'une liste dit ce qui reste, elle se reprend sans l'IA :
// tests/web/avant-skanfact-1390-497.test.ts et tests/web/fournisseurs-avant-1390-498.test.ts.
const ACHATS = VENTES.map((r, i) => r.filter((_, k) => k !== 4).map((x) => (!i && x === 'Client' ? 'Fournisseur' : x))), TEXTE_ACHATS = ACHATS.map((r) => r.map((x) => String(x).replace('.', ',')).join('\t')).join('\n');
const FICHIER_ACHATS = { name: 'anciens-achats.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: classeurDe([['Achats', ACHATS]]) };
const FICHIER = { name: 'anciennes-ventes.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: classeurDe([['Ventes', VENTES]]) };
const RIEN = { date: '', fournisseur: '', matricule: '', numero: '', objet: '', ht: '', tva: '', timbre: '', ttc: '', paye: '', echeance: '' };

describe('1.390.492 : une liste de factures n\'est ni une facture, ni un catalogue', () => {
  const envois: string[] = [];
  const importIA: AppelImport = async (r) => {
    const vu = JSON.stringify(r.contenu); envois.push(vu);
    const achats = vu.includes('Fournisseur');
    const plan: PlanIA = { nature: achats ? 'achats' : 'ventes', vu: `une liste de 6 factures ${achats ? 'd\'achat' : 'de vente'}`, caseDuTotal: '', remarques: [],
      onglets: [{ nom: vu.includes('Fichier') ? 'Fichier' : achats ? 'Achats' : 'Ventes', premiereLigne: 2, derniereLigne: 7, lignesExclues: [], colonnes: { ...RIEN, date: 'B', fournisseur: 'C', numero: 'A', ttc: 'D', echeance: achats ? 'E' : 'F' } }] };
    return { stop_reason: 'end_turn', modele: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify(plan) }] };
  };
  const ia: AppelIA = async () => ({ stop_reason: 'end_turn', content: [] });
  const a = atelier('liste-de-factures-492', null, { ia, importIA });
  beforeEach(() => { envois.length = 0; });
  const titre = async (p: Page) => net(await p.locator('#modal-root .modal h2').last().innerText());
  const lu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  const donner = async (p: Page, bouton: string, fichier = FICHIER) => { const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator(bouton).click()]); await choix.setFiles(fichier); };
  const monter = async (qui: string, hash: string, societe: Obj = {}, objets: [string, Obj][] = []) => {
    const { jeton } = await a.personne(qui);
    const { ent } = await a.entreprise(jeton, { societe: { name: 'Ateliers du Lac', activity: 'commerce', ...societe }, objets: [['suppliers', { id: 's1', name: 'Sopal' }], ...objets] });
    return { ...await a.ouvrir(jeton, ent, hash), jeton, ent };
  };

  it('dans Achats, « Importer avec l\'IA » pose sa question au lieu d\'y voir une facture, et les six ventes se relisent', async () => {
    const { p, erreurs, photo, cx } = await monter('hedi', '#/achats');
    await donner(p, '#import-ia');
    await expect.poll(() => titre(p), { timeout: 20_000 }).toBe('Importer « anciennes-ventes.xlsx » avec l\'IA ?');
    expect(envois).toEqual([]);
    await photo('achats');
    await p.locator('#imp-ia-ok').click();
    await expect.poll(() => titre(p), { timeout: 20_000 }).toBe('Importer 6 factures d\'avant SkanFact de « anciennes-ventes.xlsx »');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('dans le catalogue, elle se dit avec sa sortie ; collée ou ouverte, l\'IA la prend, et la case des titres passe outre', async () => {
    const { p, erreurs, photo, cx } = await monter('leila', '#/catalogue');
    const ouvrir = async () => { await p.locator('#imp-catalogue').first().click(); await p.locator('#imp-fichier').waitFor(); };
    await ouvrir();
    await p.locator('#imp-texte').fill(TEXTE_ACHATS);
    await p.locator('#imp-autre').waitFor();
    expect(await lu(p, '.imp-autre')).toBe('Cette liste ressemble à une liste de factures, pas à un catalogue — ses titres : N° facture, Date, Fournisseur et Échéance. Importée ici, chaque ligne deviendrait un article : « N° facture », « F-2026-041 »… '
      + 'L\'importer avec l\'IA C\'est bien ton catalogue ? Coche « La première ligne donne les titres des colonnes » et choisis ce que contient chaque colonne.');
    // Un seul bouton vert, et rien n'entre d'ici.
    expect([await p.locator('#imp-ok').isDisabled(), await p.locator('#imp-apercu .btn-primary').count(), await p.locator('.imp-table').count()]).toEqual([true, 1, 0]);
    await photo('catalogue');
    await p.locator('#imp-autre').click();
    await expect.poll(() => titre(p), { timeout: 20_000 }).toBe('Importer « Tableau collé.csv » avec l\'IA ?');
    await p.locator('#imp-ia-ok').click();
    await expect.poll(() => titre(p), { timeout: 20_000 }).toBe('Importer 6 achats de « Tableau collé.csv »');
    await p.locator('#modal-root .modal').last().locator('[data-close]').click();
    await p.locator('#modal-root .modal').waitFor({ state: 'detached' });
    // Le fichier ouvert garde son nom, et part tel quel.
    await ouvrir();
    await donner(p, '#imp-fichier', FICHIER_ACHATS);
    await p.locator('#imp-autre').click({ timeout: 20_000 });
    await expect.poll(() => titre(p), { timeout: 20_000 }).toBe('Importer « anciens-achats.xlsx » avec l\'IA ?');
    await p.locator('#modal-root .modal').last().locator('[data-close]').click();
    await p.locator('#modal-root .modal').waitFor({ state: 'detached' });
    await ouvrir();
    await p.locator('#imp-texte').fill(TEXTE);
    await p.locator('#imp-autre').waitFor();
    await p.locator('#imp-entete').check();
    await expect.poll(() => p.locator('.imp-table').count()).toBe(1);
    expect([await p.locator('.imp-autre').count(), await p.locator('#imp-historique').count()]).toEqual([0, 0]);
    // Un historique de ventes : ce n'est pas UNE facture. Ses articles entrent, sans stock.
    await p.locator('#imp-texte').fill([['Date', 'Client', 'Article', 'Quantité', 'Prix unitaire', 'Montant'], ['01/09/2026', 'Hôtel du Lac', 'Lanterne', '4', '35', '140'], ['02/09/2026', 'Garage Belvédère', 'Plateau', '2', '50', '100'],
      ['05/09/2026', 'Café Medina', 'Lanterne', '1', '35', '35']].map((r) => r.join('\t')).join('\n'));
    await expect.poll(() => lu(p, '.imp-bilan')).toBe('2 nouveaux articles · 1 ligne en double dans ta liste');
    expect([await lu(p, '#imp-historique'), await p.locator('#imp-facture').count()]).toEqual([
      'C\'est un historique de ventes ou d\'achats : chaque article entre une seule fois, et ses quantités ne font pas un stock.', 0]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('l\'IA coupée dans les réglages : la fenêtre le dit, et ce qui est collé reste là', async () => {
    const { p, erreurs, cx } = await monter('samia', '#/clients', { lectureIA: false });
    await p.locator('#imp-clients:visible, #vide-import:visible').first().click();
    await p.locator('#imp-texte').fill(TEXTE_ACHATS);
    await p.locator('#imp-autre').click();
    await expect.poll(() => titre(p)).toBe('L\'import avec l\'IA n\'est pas disponible');
    await p.keyboard.press('Escape');
    await expect.poll(() => titre(p)).toMatch(/^Importer mes clients/);
    expect(await p.locator('#imp-texte').inputValue()).toContain('F-2026-041');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('des clients collés chez les fournisseurs se disent, et y vont d\'un geste', async () => {
    const { p, erreurs, cx } = await monter('karim', '#/fournisseurs');
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('Importer mes fournisseurs');
    await p.locator('#pal-res .res[data-i]').filter({ hasText: 'Importer mes fournisseurs' }).first().click();
    await p.locator('#imp-texte').fill([['Client', 'Téléphone', 'Solde'], ['Hôtel du Lac', '71 000 111', '1190'], ['Garage Belvédère', '71 000 222', '0']].map((r) => r.join('\t')).join('\n'));
    await p.locator('#imp-autre').waitFor();
    expect(await lu(p, '.imp-autre')).toMatch(/^Cette liste ressemble à une liste de clients, pas à une liste de fournisseurs — ses titres : Client et Téléphone\./);
    await p.locator('#imp-autre').click();
    await expect.poll(() => titre(p)).toMatch(/^Importer mes clients/);
    await expect.poll(() => lu(p, '.imp-bilan')).toBe('2 nouveaux clients');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('dans un achat, elle se dit et rien n\'entre avant qu\'on ait dit ce que contient chaque colonne ; une vraie facture sans titres entre comme avant', async () => {
    const { p, erreurs, photo, cx } = await monter('nour', '#/achat/new/s1');
    await p.locator('#b-importer-lignes').click();
    await p.locator('#la-texte').fill(TEXTE);
    await p.locator('#la-registre').waitFor();
    expect(await lu(p, '#la-registre')).toBe('Cette liste ressemble à plusieurs factures, pas aux lignes d\'une seule — ses titres : « N° facture », « Date », « Client », « Reste à payer »… '
      + 'Achats › « Importer avec l\'IA » lit une liste de factures. Ce sont bien les lignes de cette facture ? Dis ci-dessous ce que contient chaque colonne.');
    // Ni total inventé, ni « article à créer » sous l'avertissement.
    expect([await p.locator('#la-ok').isDisabled(), await p.locator('#la-bilan').count(), await p.locator('#la-creer-z').count(), await p.locator('#la-apercu .badge').count()]).toEqual([true, 0, 0, 0]);
    expect(await p.locator('#la-apercu [data-col]').evaluateAll((l) => l.map((x) => (x as HTMLSelectElement).value))).toEqual(['', '', '', '', '', '']);
    await photo('achat');
    // On dit ses colonnes : ce qu'on n'a pas dit reste dehors, et le total est celui de la colonne choisie.
    await p.locator('#la-apercu [data-col="0"]').selectOption('label');
    await expect.poll(() => lu(p, '#la-bilan')).toBe('Aucune ligne à lire : choisis ci-dessous la colonne de la désignation et celle du prix.');
    expect(await p.locator('#la-ok').isDisabled()).toBe(true);
    await p.locator('#la-apercu [data-col="3"]').selectOption('total');
    await expect.poll(() => lu(p, '#la-bilan')).toBe('6 lignes · 6 783,000 DT hors taxes');
    expect(await p.locator('#la-ok').isDisabled()).toBe(false);
    await p.locator('#la-texte').fill([['SR-101', 'Poulie', '40', '2,350', '94,000'], ['SR-102', 'Courroie', '12', '8,500', '102,000'], ['SR-103', 'Tendeur', '6', '14,000', '84,000']].map((r) => r.join('\t')).join('\n'));
    await expect.poll(() => lu(p, '#la-bilan')).toBe('3 lignes · 280,000 DT hors taxes');
    expect([await p.locator('#la-registre').count(), await p.locator('#la-ok').isDisabled()]).toEqual([0, false]);
    // Des titres de lignes, mais un fournisseur qui change : tout entrerait dans le même achat. Elle le dit, sans rien fermer.
    await p.locator('#la-texte').fill([['Date', 'Fournisseur', 'Article', 'Quantité', 'Prix unitaire', 'Montant'], ['01/09/2026', 'Sopal', 'Robinet', '4', '35', '140'], ['05/09/2026', 'Ciment du Sud', 'Sac', '10', '9', '90'], ['06/09/2026', 'Ciment du Sud', 'Colle', '3', '8', '24']].map((r) => r.join('\t')).join('\n'));
    await expect.poll(() => p.locator('#la-registre').count()).toBe(1);
    expect([await lu(p, '#la-registre'), await lu(p, '#la-bilan'), await p.locator('#la-ok').isDisabled()]).toEqual([
      'Ce tableau semble porter plusieurs factures : « Fournisseur » change d\'une ligne à l\'autre, et tout entrerait dans celle-ci. Achats › « Importer avec l\'IA » lit une liste de factures.', '3 lignes · 254,000 DT hors taxes', false]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone, l\'avertissement et son bouton tiennent dans la fenêtre, à la taille d\'un doigt', async () => {
    const { jeton, ent, cx: bureau } = await monter('rym', '#/catalogue');
    await bureau.close();
    const { p, erreurs, photo, cx } = await a.ouvrir(jeton, ent, '#/catalogue', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    await p.locator('#imp-catalogue:visible').first().click();
    await p.locator('#imp-texte').fill(TEXTE);
    await p.locator('#imp-autre').waitFor();
    expect(await p.locator('#imp-autre').evaluate((x) => { const r = x.getBoundingClientRect(); return [r.left >= 0 && r.right <= document.documentElement.clientWidth, r.height >= 40]; })).toEqual([true, true]);
    expect(await p.locator('#modal-root .modal').evaluate((m) => m.scrollWidth <= m.clientWidth + 1)).toBe(true);
    await photo('telephone');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
