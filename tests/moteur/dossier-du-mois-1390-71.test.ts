// 1.390.71 — Le dossier du mois pour le comptable qui saisit TOUT lui-même (Skander, 30/11/2026 : « un comptable veut tout
// faire à la main, à la manière traditionnelle… il faut bloquer personne »). Les pièces seules : les factures et avoirs émis
// en PDF, les justificatifs, et la liste des pièces à cocher — aucune écriture, aucun journal.
import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';
import { lireEcran } from '../../commun/assemblage.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const C = ecranDeLaPlateforme('core.js') as Obj;
// Le dossier du mois se charge à la demande (leger, S1) : le fichier tel qu'il est servi, joué avec le moteur.
const fenetre: Obj = {};
vm.runInNewContext(fs.readFileSync('web/public/plateforme/dossier-du-mois.js', 'utf8'), { window: fenetre });
const dossierDuMois = (...a: unknown[]) => fenetre.SkanDossierDuMois(C, ...a);
const co = { ...C.DEFAULT_COMPANY, name: 'Menuiserie <Ben Salah>', currency: 'DT', matricule: '' };
const ligne = (label: string, qty: number, unitPrice: number, vatRate = 19) => ({ label, qty, unitPrice, vatRate });
const U1 = '0b9e6c2a-1f4d-4c55-9a7e-2d8f61c0a111';
const U2 = '0b9e6c2a-1f4d-4c55-9a7e-2d8f61c0a222';
const U3 = '0b9e6c2a-1f4d-4c55-9a7e-2d8f61c0a333';
const piece = (id: string, type: string, date: string, extra: Obj = {}): Obj => ({
  id, type, date, number: id.toUpperCase(), status: 'envoyée', clientId: 'hotel', lines: [], payments: [], applyStamp: false, createdAt: 1, ...extra,
});
const donnees = (): Obj => ({
  company: co,
  clients: [{ id: 'hotel', name: 'Hôtel Dar El Marsa' }],
  suppliers: [{ id: 'bois', name: 'Bois du Sahel' }, { id: 'quinc', name: 'Quincaillerie <Nord>' }],
  catalog: [],
  documents: [
    piece('fac-1', 'facture', '2026-11-05', { lines: [ligne('Porte', 1, 100)], attachments: [{ name: 'bon de commande.pdf', file: U3 }] }),
    piece('avo-1', 'avoir', '2026-11-20', { status: 'émis', creditOf: 'fac-1', lines: [ligne('Reprise', 1, 50)] }),
    piece('fac-oct', 'facture', '2026-10-30', { lines: [ligne('Octobre', 1, 10)] }),
    piece('brouillon', 'facture', '2026-11-10', { status: 'brouillon', number: '', lines: [ligne('Brouillon', 1, 999)] }),
    piece('dev-1', 'devis', '2026-11-12', { status: 'envoyé', lines: [ligne('Devis', 1, 500)] }),
  ],
  purchases: [
    { id: 'a1', kind: 'facture', date: '2026-11-08', number: 'BS-12', supplierId: 'bois', lines: [ligne('Planches', 1, 200)], payments: [],
      attachments: [{ name: 'facture bois.pdf', file: U1 }, { name: 'facture bois.pdf', file: U2 }] },
    { id: 'a2', kind: 'facture', date: '2026-11-09', number: 'Q-7', supplierId: 'quinc', lines: [ligne('Vis', 1, 30)], payments: [] },
    { id: 'a3', kind: 'facture', date: '2026-11-15', number: 'BS-13', supplierId: 'bois', lines: [ligne('Colle', 1, 20)], payments: [],
      attachments: [{ name: 'photo.jpg', file: 'C:/Users/moi/photo.jpg' }] },
  ],
});
const nov = { from: '2026-11-01', to: '2026-11-30' };

describe('1.390.71 — le dossier du mois : les pièces seules, sans écriture', () => {
  it('les factures et avoirs émis de la période, et eux seuls, deviennent chacun un PDF du dossier « ventes »', () => {
    const dm = dossierDuMois(donnees(), co, nov, { label: 'novembre 2026' });
    expect(dm.ventes.map((v: Obj) => v.number)).toEqual(['FAC-1', 'AVO-1']);
    const pdf = dm.fichiers.filter((f: Obj) => f.docId);
    expect(pdf).toEqual([{ name: 'ventes/FAC-1.pdf', docId: 'fac-1' }, { name: 'ventes/AVO-1.pdf', docId: 'avo-1' }]);
    // La pièce jointe d'une facture part avec elle, dans le même dossier.
    expect(dm.fichiers).toContainEqual({ name: 'ventes/FAC-1_bon de commande.pdf', piece: U3 });
  });

  it('la facture tirée d\'un ticket dit qu\'elle redit une vente déjà comptée (1.390.396)', () => {
    const d = donnees(), t = piece('tic-1', 'facture', '2026-11-06', { ticket: true, prixTtc: true, clientId: '', lines: [ligne('Ceinture', 1, 41.176471)] });
    d.documents.push(t);
    const redite = (id: string, plus: Obj) => ({ ...t, ticket: undefined, id, number: id.toUpperCase(), date: '2026-11-07', client: { name: 'Hôtel Carthage' }, duTicket: { id: 'tic-1', number: 'TIC-1' }, applyStamp: true, stampFee: 1, payments: [], ...plus });
    d.facturesDeTickets = [redite('fac-9', {}), redite('fac-10', { applyStamp: false, stampFee: 0 })];
    const html = String(dossierDuMois(d, co, nov, { label: 'novembre 2026' }).html);
    expect(html).toContain('<b>FAC-9</b><br><span class="redit">son timbre seul : vente du ticket TIC-1, déjà comptée</span>');
    expect(html).toContain('<b>FAC-10</b><br><span class="redit">rien de plus : vente du ticket TIC-1, déjà comptée</span>');
    expect(html.match(/déjà comptée/g)).toHaveLength(2);
  });

  it('un justificatif d\'achat en ligne part tel quel, un second du même nom ne l\'écrase pas, un fichier du bureau est nommé', () => {
    const dm = dossierDuMois(donnees(), co, nov, { label: 'novembre 2026' });
    const achats = dm.fichiers.filter((f: Obj) => f.piece && f.name.startsWith('achats/'));
    expect(achats).toEqual([
      { name: 'achats/BS-12_Bois_du_Sahel_facture bois.pdf', piece: U1 },
      { name: 'achats/BS-12_Bois_du_Sahel_facture bois-2.pdf', piece: U2 },
    ]);
    // Le fichier joint dans l'application de bureau ne se lit pas en ligne : il ne part pas, et il est NOMMÉ.
    expect(dm.resteSurOrdinateur).toEqual([{ piece: 'BS-13', nom: 'photo.jpg' }]);
    expect(dm.sansJustif.map((a: Obj) => a.number)).toEqual(['Q-7', 'BS-13']);
  });

  it('la liste des pièces à cocher est le dernier fichier : montants faits à la main, avoir en moins, aucun journal', () => {
    const dm = dossierDuMois(donnees(), co, nov, { label: 'novembre 2026' });
    const liste = dm.fichiers[dm.fichiers.length - 1];
    expect(liste.name).toBe('liste-des-pieces.pdf');
    const h = String(liste.html);
    // 100 HT + 19 % = 119 ; l'avoir de 50 HT = 59,500 en moins ; total des ventes 59,500.
    expect(h).toContain(C.money(119, 'DT'));
    expect(h).toContain(C.money(-59.5, 'DT'));
    expect(h).toContain(C.money(59.5, 'DT'));
    // Achats : 238 + 35,700 + 23,800 = 297,500.
    expect(h).toContain(C.money(297.5, 'DT'));
    expect(h).toContain('sans justificatif');
    expect(h).toContain('photo.jpg (BS-13)');
    // Ce qui vient des données est échappé.
    expect(h).toContain('Menuiserie &lt;Ben Salah&gt;');
    expect(h).not.toContain('<Nord>');
    // Rien de déjà saisi : ni brouillon, ni devis, ni mois voisin, ni journal ou écriture.
    expect(h).not.toMatch(/BROUILLON|DEV-1|FAC-OCT/);
    expect(dm.fichiers.some((f: Obj) => /\.csv$/i.test(f.name))).toBe(false);
    expect(h).not.toMatch(/Débit|Crédit|411|401/);
  });

  it('le pont lit un justificatif tel quel et garde son nom ; une pièce de vente reste un PDF fait par le serveur', () => {
    const pont = lireEcran('plateforme/pont.js');
    const corps = pont.slice(pont.indexOf('async function exportPdfMany('), pont.indexOf('function zipSansCompression('));
    expect(corps).toMatch(/f\.piece \? await appel\('GET', `\/pieces-jointes\/\$\{f\.piece\}`\) : await appelCompte\('POST', '\/pdf'/);
    expect(corps).toMatch(/nom: String\(f\.piece \? f\.name : lu\.nom\)/);
    expect(corps).toMatch(/f\.piece \? lu\.contenu : lu\.pdf/);
  });

  it('la Comptabilité propose le dossier, sur toute la période, depuis « Exporter » et depuis « Envoyer au comptable »', () => {
    const app = fs.readFileSync('modules/socle/ecrans/entreprise/app-2.js', 'utf8');
    // (1.390.463) Une ligne de « Exporter », dans le livre des ventes comme dans celui des achats.
    expect(app.match(/label: 'Le dossier du mois \(pièces seules\)…', hint: '[^'\n]+', run: dossierPiecesSeules \}/g)).toHaveLength(2);
    expect(app).toContain('id="cpf-dossier">Le dossier du mois (pièces seules)…</button>');
    const f = app.slice(app.indexOf('const dossierPiecesSeules = async () => {'), app.indexOf('const tete = (phrase, gestes) => {'));
    // (1.390.460) « Le mois » propose le même dossier, avec le même geste.
    expect(app).toContain('dossierPieces: dossierPiecesSeules,');
    expect(f.length).toBeGreaterThan(500);
    expect(f.length).toBeLessThan(4000);
    // Toute la période (p), jamais les seules lignes de la recherche (rows).
    expect(f).toMatch(/window\.SkanDossierDuMois\(C, data, company\(\), p,/);
    // Chargé à la demande : la première ouverture de l'entreprise n'en porte pas le poids, et le moteur ne le porte pas.
    expect(f).toContain("chargerScript('../plateforme/dossier-du-mois.js')");
    expect(fs.readFileSync('modules/socle/moteur/core-2.js', 'utf8')).not.toContain('function dossierDuMois');
    expect(f).not.toMatch(/\brows\b/);
    // La pièce de vente est imprimée comme les autres exports : avec son tampon.
    expect(f).toMatch(/C\.documentHtml\(d, clientById\(d\.clientId\), company\(\), \{ stampText: stampFor\(d\) \}\)/);
    expect(f).toMatch(/bridge\.exportPdfMany\(files,/);
    expect(app).toMatch(/\$\('#cpf-dossier', root\)\.onclick = \(\) => \{ close\(\); dossierPiecesSeules\(\); \}/);
  });

  it('(L16) la facture électronique ne part plus avec la page : chaque usage la charge avant de s\'en servir', () => {
    const page = fs.readFileSync('web/public/v10/index.html', 'utf8');
    expect(page).not.toMatch(/<script src="teif\.js">/);
    const app = fs.readFileSync('modules/socle/ecrans/entreprise/app-1.js', 'utf8');
    // (1.390.393) `fond` : chargé d'avance, sans que la personne l'ait demandé, une autre version du module ne recharge pas la page.
    expect(app).toContain("const chargerTeif = fond => (window.SkanTeif ? Promise.resolve(true) : chargerScript('teif.js', fond));");
    // Le contrôle avant émission ne laisse jamais passer une pièce sans l'avoir vérifiée : s'il manque, il le dit et refuse.
    const bloque = app.slice(app.indexOf('function bloqueParEfacture(doc) {'), app.indexOf('async function exporterTeif(doc) {'));
    expect(bloque.length).toBeLessThan(1500);
    expect(bloque).toMatch(/if \(!window\.SkanTeif\) \{ chargerTeif\(\); toast\([^)]*\); return true; \}/);
    // L'export, la lecture d'un XML reçu et l'aperçu d'un XML joint attendent le module.
    const exp = app.slice(app.indexOf('async function exporterTeif(doc) {'), app.indexOf('const T = window.SkanTeif;'));
    expect(exp).toContain('if (!await chargerTeif())');
    const lit = app.slice(app.indexOf('const lireTeifDe = async r => {'), app.indexOf('const l = window.SkanTeif.lireTeif(r.texte'));
    expect(lit).toContain('if (!await chargerTeif())');
    expect(app).toContain('Promise.all([r.blob.text(), chargerTeif(true)]).then(([t]) => {\n          if (!window.SkanTeif) return;');
    // Une facture d'une entreprise soumise : le module se charge dès l'ouverture, pour que l'émission ne l'attende pas.
    expect(app).toContain("if (company().efacture && !aVenir('efacture') && ['facture', 'avoir'].includes(doc.type)) chargerTeif(true);");
  });
});
