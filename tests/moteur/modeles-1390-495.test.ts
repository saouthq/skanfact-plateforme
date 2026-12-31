// (1.390.495, demande de la session vidéos : « un modèle Excel à télécharger dans chaque fenêtre d'import ») L'import devine les colonnes d'un tableau qui
// existe ; à qui part de rien, il ne disait pas quels titres écrire. Ce que la règle tient : le classeur donné se relit par la fenêtre qui l'a donné, chaque
// titre va dans SA case, l'exemple de chaque colonne entre sans un reproche, et une colonne dite « obligatoire » l'est vraiment (les autres, non).

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Colonne = { titre: string; aide: string; exemple: string; oui?: boolean; texte?: boolean; jour?: boolean; valeurs?: string[] };
type Modele = { fichier: string; feuille: string; un: string; titre: string; colonnes: Colonne[] };
type Ligne = { statut: string; avert: string[]; motifs: string[]; objet: Record<string, unknown>; lieu?: string };
type Plan = { lignes: Ligne[]; colonnes: string[]; ignorees: string[]; nouveaux: number; refus: number };
const C = ecranDeLaPlateforme('core.js') as {
  planImport: (type: string, texte: string, data: unknown, company: unknown, choix?: unknown) => Plan; champDeEntete: (type: string, titre: string) => string;
  DEFAULT_COMPANY: Record<string, unknown>; CONTRACT_TYPES: [string, string][];
};
const KC = ecranDeLaPlateforme('compta.js') as { lireFichierTexte: (o: Uint8Array, nom: string, x: unknown) => { ok: boolean; texte: string; feuilles: string[]; motif?: string } };
const L = ecranDeLaPlateforme('lignes-achat.js') as { plan: (texte: string, data: unknown, piece: unknown, company: unknown, choix: unknown) => {
  lignes: Record<string, unknown>[]; champs: string[]; ignorees: string[]; refus: unknown[]; sansPrix: number; cote: unknown[]; total: number } };
const M = ecranDeLaPlateforme('modeles.js') as {
  TYPES: string[]; modele: (type: string, o: Record<string, unknown>) => Modele; bulle: (c: Colonne) => string; classeur: (m: Modele) => { chemin: string; octets: string }[];
};
const societe = { ...C.DEFAULT_COMPANY, currency: 'DT' };
const vide = { clients: [], suppliers: [], catalog: [], employees: [], documents: [], purchases: [], stockMoves: [], company: societe };
const lettre = (i: number) => String.fromCharCode(65 + i);
const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Le classeur, rempli comme un tableur l'écrit : la case garde le format de sa colonne, un nombre et une date y sont des nombres.
function rempli(m: Modele, valeurs: string[]) {
  const cases = m.colonnes.map((c, i) => {
    const v = valeurs[i] ?? '', ref = `${lettre(i)}2`;
    if (!v) return '';
    if (c.jour) { const [j, mo, a] = v.split('/').map(Number); return `<c r="${ref}" s="4"><v>${Date.UTC(a ?? 0, (mo ?? 1) - 1, j) / 86_400_000 + 25_569}</v></c>`; }
    if (!c.texte && /^\d+([.,]\d+)?$/.test(v)) return `<c r="${ref}"><v>${Number(v.replace(',', '.'))}</v></c>`;
    return `<c r="${ref}"${c.texte ? ' s="3"' : ''} t="inlineStr"><is><t>${xml(v)}</t></is></c>`;
  }).join('');
  const entrees = M.classeur(m).map((f) => ({ name: f.chemin, data: () => new TextEncoder().encode(f.chemin === 'xl/worksheets/sheet1.xml' ? f.octets.replace('</sheetData>', `<row r="2">${cases}</row></sheetData>`) : f.octets) }));
  const r = KC.lireFichierTexte(new Uint8Array([0x50, 0x4b, 3, 4]), 'modele.xlsx', { dezipper: () => entrees });
  expect(r.ok, r.motif).toBe(true);
  return r;
}
const exemples = (m: Modele) => m.colonnes.map((c) => c.exemple);
const modele = (type: string, o: Record<string, unknown> = {}) => M.modele(type, { company: societe, stock: true, titre: 'Importer', ...o });

describe('(1.390.495) les modèles Excel à remplir se relisent par la fenêtre qui les donne', () => {
  it.each([
    ['clients', ['name', 'contact', 'matricule', 'phone', 'email', 'address', 'complement', 'city', 'country', 'paymentTermsDays', 'withholdingRate', 'creditLimit', 'categorieTarif', 'notes']],
    ['fournisseurs', ['name', 'contact', 'matricule', 'phone', 'email', 'address', 'complement', 'complement', 'complement', 'bank', 'rib', 'paymentTermsDays', 'withholdingRate', 'notes']],
    ['catalogue', ['label', 'code', 'famille', 'unitPrice', 'unitPriceTTC', 'vatRate', 'unit', 'unitCost', 'initialQty', 'minStock', 'stockCible', 'location', 'taille', 'couleur', 'description']],
    ['salaries', ['name', 'cin', 'cnss', 'position', 'contract', 'hireDate', 'grossSalary', 'iban', 'email', 'phone', 'address', 'birthDate', 'children', 'headOfFamily']],
  ] as [string, string[]][])('chaque titre du modèle « %s » va dans sa case, et son exemple entre sans un reproche', (type, cases) => {
    const m = modele(type), r = rempli(m, exemples(m));
    expect(m.colonnes.map((c) => C.champDeEntete(type, c.titre))).toEqual(cases);
    const p = C.planImport(type, r.texte, vide, societe);
    expect([p.nouveaux, p.refus, p.ignorees]).toEqual([1, 0, []]);
    expect(p.lignes[0]?.avert).toEqual([]);
  });

  // (1.390.514 ; docs/depots.md)
  it('à deux dépôts, le modèle demande où est chaque quantité, et se relit ; avec un seul, il n\'en parle pas', () => {
    const m = modele('catalogue', { depots: ['Tunis', 'Sfax'] }), i = m.colonnes.findIndex((c) => c.titre === 'Dépôt');
    expect([m.colonnes[i - 1]?.titre, m.colonnes[i]?.valeurs, m.colonnes[i]?.exemple]).toEqual(['Stock de départ', ['Tunis', 'Sfax'], 'Sfax']);
    const p = C.planImport('catalogue', rempli(m, exemples(m)).texte, { ...vide, depotPrincipalNom: 'Tunis', depots: [{ id: 'sf', nom: 'Sfax' }] }, societe);
    expect([p.nouveaux, p.refus, p.ignorees, p.lignes[0]?.avert, p.lignes[0]?.lieu]).toEqual([1, 0, [], [], 'sf']);
    expect([{ depots: ['Dépôt principal'] }, { stock: false, depots: ['Tunis', 'Sfax'] }].map((o) => modele('catalogue', o).colonnes.some((c) => c.titre === 'Dépôt'))).toEqual([false, false]);
  });

  it('ce qu\'Excel abîme d\'habitude arrive entier : le RIB, le zéro d\'un CIN, une date, un prix à virgule', () => {
    const s = modele('salaries'), x = C.planImport('salaries', rempli(s, exemples(s)).texte, vide, societe).lignes[0]?.objet;
    expect(x).toMatchObject({ name: 'Mourad Ben Ali', cin: '01234567', cnss: '1234567-89', hireDate: '2024-01-02', birthDate: '1990-06-15', grossSalary: 1450, iban: '08100012345678901259', contract: 'cdi', children: 2, headOfFamily: true });
    const a = modele('catalogue'), y = C.planImport('catalogue', rempli(a, exemples(a)).texte, vide, societe).lignes[0]?.objet;
    expect(y).toMatchObject({ label: 'Lanterne en cuivre', code: 'LAN-01', unitPrice: 35.5, vatRate: 19, unitCost: 22, tracked: true, initialQty: 12, minStock: 4, stockCible: 20, location: 'Étagère A' });
    // Les cases qu'un tableur changerait en nombre sont prévues en texte ; les dates ont leur format, jour d'abord.
    const f = M.classeur(s), feuille = f.find((k) => k.chemin === 'xl/worksheets/sheet1.xml')?.octets ?? '', styles = f.find((k) => k.chemin === 'xl/styles.xml')?.octets ?? '';
    const colonne = (t: string) => new RegExp(`<col min="${s.colonnes.findIndex((c) => c.titre === t) + 1}" [^>]*>`).exec(feuille)?.[0] ?? '';
    expect(['CIN', 'N° CNSS', 'RIB', 'Téléphone'].map((t) => / style="3"/.test(colonne(t)))).toEqual([true, true, true, true]);
    expect(colonne('Date d\'embauche')).toContain('style="4"');
    expect(colonne('Salaire brut')).not.toContain('style=');
    const xfs = [...(/<cellXfs[^>]*>(.*?)<\/cellXfs>/s.exec(styles)?.[1] ?? '').matchAll(/<xf numFmtId="(\d+)"/g)].map((k) => k[1]);
    expect([xfs[3], xfs[4]]).toEqual(['49', '164']);
    expect(styles).toContain('<numFmt numFmtId="164" formatCode="dd/mm/yyyy"/>');
  });

  it.each(['clients', 'fournisseurs', 'catalogue', 'salaries'])('dans le modèle « %s », une colonne dite obligatoire l\'est, et les autres peuvent rester vides', (type) => {
    const m = modele(type), tout = exemples(m), refuse = (v: string[]) => C.planImport(type, rempli(m, v).texte, vide, societe, { entete: true }).refus;
    m.colonnes.forEach((c, i) => { expect(refuse(tout.map((v, k) => (k === i ? '' : v))), c.titre).toBe(c.oui ? 1 : 0); });
    // Le strict nécessaire : les seules colonnes obligatoires.
    const p = C.planImport(type, rempli(m, tout.map((v, i) => (m.colonnes[i]?.oui ? v : ''))).texte, vide, societe, { entete: true });
    expect([p.nouveaux, p.refus]).toEqual([1, 0]);
  });

  it('les lignes d\'une facture d\'achat : le modèle rempli se lit en entier, quantité et prix compris', () => {
    const m = modele('lignes'), p = L.plan(rempli(m, exemples(m)).texte, vide, { currency: 'DT', exchangeRate: 1, lines: [] }, societe, {});
    expect(p.champs).toEqual(['code', 'label', 'qty', 'unit', 'prix', 'taux']);
    expect([p.lignes.length, p.total, p.refus, p.sansPrix, p.cote]).toEqual([1, 94, [], 0, []]);
    expect(p.lignes[0]).toMatchObject({ label: 'Poulie de 80', code: 'SR-101', qty: 40, prix: 2.35 });
    // Ce que le modèle dit d'une case vide : une quantité vaut 1, un prix se remplit sur la facture ; sans nom ni référence, la ligne n'entre pas.
    const sans = (...t: string[]) => L.plan(rempli(m, m.colonnes.map((c) => (t.includes(c.titre) ? '' : c.exemple))).texte, vide, { currency: 'DT', exchangeRate: 1, lines: [] }, societe, {});
    expect(m.colonnes.filter((c) => c.oui).map((c) => c.titre)).toEqual(['Désignation']);
    expect(sans('Quantité').lignes[0]).toMatchObject({ qty: 1, prix: 2.35 });
    expect([sans('Prix unitaire HT').lignes.length, sans('Prix unitaire HT').sansPrix]).toEqual([1, 1]);
    expect([sans('Référence').lignes.length, sans('Désignation', 'Référence').lignes.length, sans('Désignation', 'Référence').refus.length]).toEqual([1, 0, 1]);
  });

  it('le modèle suit l\'entreprise : sans stock, sans TVA, sans les coûts, en euros', () => {
    const titres = (o: Record<string, unknown>) => modele('catalogue', o).colonnes.map((c) => c.titre);
    expect(titres({ stock: false })).toEqual(['Désignation', 'Référence', 'Famille', 'Prix de vente HT', 'Prix de vente TTC', 'TVA', 'Unité', 'Prix d\'achat HT', 'Description']);
    // Un forfaitaire ne facture pas de TVA : un seul prix. Le titre se relit aussi, et l'article entre à 0 %.
    const forfait = { ...societe, taxRegime: 'forfaitaire' }, f = modele('catalogue', { company: forfait });
    expect(f.colonnes.map((c) => c.titre).filter((t) => /prix de vente|tva/i.test(t))).toEqual(['Prix de vente']);
    expect(C.planImport('catalogue', rempli(f, exemples(f)).texte, { ...vide, company: forfait }, forfait).lignes[0]).toMatchObject({ statut: 'nouveau', avert: [], objet: { unitPrice: 35.5, vatRate: 0 } });
    expect(modele('lignes', { company: forfait }).colonnes.map((c) => c.titre)).not.toContain('TVA');
    // Qui ne voit pas les coûts ne les reçoit pas dans un fichier.
    expect(titres({ couts: false })).not.toContain('Prix d\'achat HT');
    expect(modele('salaries', { company: { ...societe, currency: 'EUR' } }).colonnes.find((c) => c.titre === 'Salaire brut')?.aide).toBe('Par mois, en euros.');
    expect(modele('salaries').colonnes.find((c) => c.titre === 'Salaire brut')?.aide).toBe('Par mois, en dinars.');
  });

  it('la bulle de chaque case tient dans ce qu\'Excel garde, et la première s\'ouvre avec le classeur', () => {
    for (const type of M.TYPES) {
      const m = modele(type), feuille = M.classeur(m).find((k) => k.chemin === 'xl/worksheets/sheet1.xml')?.octets ?? '';
      expect(m.colonnes.length).toBeGreaterThan(5);
      expect(feuille).toContain('activeCell="A2"');
      // Rien que les titres : une ligne d'exemple deviendrait un client.
      expect((feuille.match(/<row /g) ?? []).length).toBe(1);
      expect(feuille).toContain(`<dataValidations count="${m.colonnes.length}">`);
      m.colonnes.forEach((c, i) => {
        // Au-delà, Excel dit que le classeur est abîmé et refuse de l'ouvrir tel quel.
        expect(c.titre.length, c.titre).toBeLessThanOrEqual(32);
        expect(M.bulle(c).length, c.titre).toBeLessThanOrEqual(255);
        expect((c.valeurs ?? []).join(',').length).toBeLessThanOrEqual(255);
        expect((c.valeurs ?? []).filter((v) => v.includes(','))).toEqual([]);
        expect(M.bulle(c).startsWith('Obligatoire. ')).toBe(!!c.oui);
        expect(feuille).toContain(`sqref="${lettre(i)}2:${lettre(i)}1048576"`);
      });
    }
  });

  it('chaque contrat proposé se relit tel quel, et la feuille « Comment remplir » explique chaque colonne', () => {
    const m = modele('salaries'), rang = m.colonnes.findIndex((c) => c.titre === 'Contrat'), proposes = m.colonnes[rang]?.valeurs ?? [];
    expect(proposes.length).toBe(C.CONTRACT_TYPES.length);
    proposes.forEach((v, i) => {
      const l = C.planImport('salaries', rempli(m, exemples(m).map((x, k) => (k === rang ? v : x))).texte, vide, societe).lignes[0];
      expect([v, l?.objet.contract, l?.avert]).toEqual([v, C.CONTRACT_TYPES[i]?.[0], []]);
    });
    const f = M.classeur(m), aide = f.find((k) => k.chemin === 'xl/worksheets/sheet2.xml')?.octets ?? '';
    m.colonnes.forEach((c) => { expect(aide).toContain(xml(c.titre)); expect(aide).toContain(xml(c.aide)); });
    expect(aide).toContain('Dans la feuille « Salariés », écris un salarié par ligne');
    // L'import lit la première feuille : celle qu'on remplit.
    expect(rempli(m, exemples(m)).feuilles).toEqual(['Salariés', 'Comment remplir']);
  });
});
