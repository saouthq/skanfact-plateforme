// Ce qu'un client de Berlin reçoit, relu mot à mot (1.390.395, Y43 et Y8 ; docs/facture-details.md). Toutes les pièces en
// anglais sont fabriquées avec un contenu tapé en anglais, sans un accent : le moindre mot français qui reste vient de
// SkanFact. Puis les clauses d'un contrat, qui suivent sa langue et ce qu'il vend, sans toucher à celle qu'on a réécrite.

import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Obj = Record<string, unknown>;
type Lignes = Obj[];
const C = ecranDeLaPlateforme('core.js') as {
  documentHtml: (d: Obj, c: Obj | null, s: Obj, o?: Obj) => string; convertDoc: (d: Obj, t: string, s: Obj, j: string, c?: Obj) => Obj;
  depositLines: (q: Obj, p: number, s: Obj) => Lignes; depositLinesMontant: (q: Obj, m: number, s: Obj) => { lines: Lignes } | Lignes;
  settlementLines: (q: Obj, a: Obj[], d: Obj, s: Obj) => Lignes; buildRecurringInvoice: (r: Obj, j: string, s: Obj, c: Obj) => Obj;
  ligneDeMaintenance: (x: Obj) => Obj; releveClient: (d: Obj, id: string, s: Obj, o?: Obj) => Obj; releveHtml: (r: Obj, s: Obj, o?: Obj) => string;
  recuDeCompteHtml: (r: Obj, s: Obj) => string; clausesDuContrat: (d: Obj, s?: Obj) => Record<string, string>; clausesProposees: (d: Obj, s?: Obj) => Record<string, string>;
  clausesEnFrancais: (d: Obj, s?: Obj) => [string, string][]; CLAUSE_LABELS: [string, string][]; DEFAULT_CLAUSES: Record<string, string>; MOTIFS_AVOIR: [string, string][];
  dansSaLangue: (t: unknown, l: string, contrat?: boolean) => string; factureDeLaProforma: (d: Obj, p: Obj) => Obj | null;
};
const K = ecranDeLaPlateforme('compta.js') as { nomDeFichier: (nom: unknown) => string };
const lisible = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&[a-z]+;/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
// Une lettre accentuée, ou un mot que l'anglais n'écrit pas (ou pas dans ce sens) : les pièces de cet essai n'en tapent aucun.
// (1.390.481, constat 87) Une date en chiffres se lit à l'envers à Londres (« 03/04/2026 ») : sur une pièce en anglais, le mois s'écrit.
const FRANCAIS = /[àâçéèêëîïôœùûüÀÂÇÉÈÊÎÔŒÙÛ]|\b(?:le|la|les|du|des|une|et|est|sur|pour|par|avec|sans|aux?|dans|chaque|cette|qui|que|facture|devis|avoir|acompte|solde|remise|retenue|timbre|objet|motif|montant|reste|taux|jour|jours|mois|annee|forfait|heure|unite|banque|carte|espèces|contrat|bon|livraison|commande|fournisseur|matricule|fiscal|capital social|prestations?|prestataire|paiement|client de passage|tva|ttc|ht|dt|janvier|avril|mai|juin|juillet|septembre|octobre|novembre)\b|\b\d{2}\/\d{2}\/\d{4}\b/i;
// La mention du timbre reste en français, la loi la donne ainsi (docs/facture-details.md, 1.390.392) : la seule exception.
const LOI = /Droit de timbre payé sur déclaration(, autorisation n° \S+)?/g;
const restes = (html: string) => { const t = lisible(html).replace(LOI, ''), vus: string[] = []; for (const m of t.matchAll(new RegExp(FRANCAIS.source, 'gi'))) vus.push(t.slice(Math.max(0, m.index - 25), m.index + 25)); return vus; };

const societe: Obj = { name: 'Studio Kairos SUARL', matricule: '1234567A/A/M/000', address: '12 Lake Street', city: 'Tunis', currency: 'DT', stampFee: 1, capital: '10000', rc: 'B0123452020', phone: '71 000 000', email: 'hello@example.tn',
  bank: 'BIAT', rib: '08006000671000000123', iban: 'TN5908006000671000000123', bic: 'BIATTNTT', taglineEn: 'Websites and identities', tagline: 'Sites et identités', footerEn: 'Thank you for your trust', footer: 'Merci de votre confiance',
  paymentTerms: 'Paiement par virement.', paymentTermsEn: 'Payment by bank transfer.', quoteTerms: 'Acompte de 30 % à la commande.', quoteTermsEn: '30% deposit on order.', fodec: true };
const client: Obj = { id: 'c1', name: 'Nordwind Studio GmbH', matricule: 'DE123456789', city: 'Berlin', country: 'Germany', lang: 'en', email: 'jonas@example.de' };
const ligne = (label: string, qty: number, unit: string, prix = 100, plus: Obj = {}): Obj => ({ label, description: '', qty, unit, unitPrice: prix, vatRate: 19, ...plus });
const piece = (type: string, plus: Obj = {}): Obj => ({ id: `${type}-1`, type, number: `${type.slice(0, 3).toUpperCase()}-2026-001`, status: 'envoyée', lang: 'en', date: '2026-12-01', dueDate: '2026-12-31', clientId: 'c1', subject: 'Brand site', reference: 'PO 4501',
  currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, applyStamp: true, stampFee: 1, withholdingRate: 0, discountRate: 0, payments: [], notes: 'Delivered by email.',
  lines: [{ kind: 'titre', label: 'Design' }, ligne('Landing page', 1, 'forfait', 1200), ligne('Workshop', 2, 'j', 350.5, { discount: 5 }), ligne('Hosting', 12, 'mois', 40)], ...plus });

describe('1.390.395 : aucune pièce en anglais ne garde un mot français', () => {
  const quote = piece('devis', { status: 'envoyé', number: 'DEV-2026-004', discountRate: 10 });
  const produits = piece('devis', { number: 'DEV-2026-005', status: 'accepté', fodecRate: 1, lines: [ligne('Chair', 10, 'u', 80, { fodec: true }), ligne('Delivery', 1, 'forfait', 50)] });
  const lignesDe = (x: { lines: Lignes } | Lignes) => (Array.isArray(x) ? x : x.lines);
  const acompte = piece('facture', { id: 'fa', number: 'FAC-2026-010', deposit: { percent: 30, quoteId: 'devis-1', quoteNumber: 'DEV-2026-004' }, lines: C.depositLines(quote, 32.5, societe) });
  const pieces: [string, Obj, Obj?][] = [
    ['devis', quote],
    ['devis expiré, sans TVA', piece('devis', { status: 'envoyé', regimeTva: 'forfaitaire', lines: [ligne('Advice', 3, 'h', 60, { vatRate: 0 })] }), { taxRegime: 'forfaitaire' }],
    ['devis exonéré', piece('devis', { status: 'envoyé', regimeTva: 'exonere', lines: [ligne('Care', 3, 'séance', 60, { vatRate: 0 })] }), { taxRegime: 'exonere' }],
    ['facture', piece('facture', { withholdingRate: 1.5, discountRate: 5 })],
    ['facture à l\'exportation', piece('facture', { export: true, currency: 'EUR', exchangeRate: 3.4, applyStamp: false, lines: [ligne('Landing page', 1, 'forfait', 1200, { vatRate: 0 })] })],
    ['facture au client exonéré de retenue', piece('facture', { exonerationRS: { numero: '123', au: '2026-12-31' } })],
    ['facture validée par la TTN', piece('facture', { ttn: { reference: 'TTN-1', qr: '', date: '2026-12-02' } })],
    ['facture payable à réception', piece('facture', { dueDate: '2026-12-01' })],
    ['facture sans fiche de client', piece('facture', { clientId: '', passage: { nom: '', matricule: '' } })],
    ['note d\'honoraires', piece('facture'), { activity: 'juridique' }],
    ['facture de deux bons', piece('facture', { bonsLivraison: [{ id: 'b1', number: 'BL-2026-001' }, { id: 'b2', number: 'BL-2026-002' }] })],
    ['facture d\'acompte en pourcentage', acompte],
    ['facture d\'acompte en montant', piece('facture', { deposit: { montant: 500, quoteId: 'devis-1', quoteNumber: 'DEV-2026-004' }, lines: lignesDe(C.depositLinesMontant(quote, 1500, societe)) })],
    ['acompte d\'un produit fabriqué', piece('facture', { fodecRate: 1, lines: C.depositLines(produits, 50, societe) })],
    ['facture de solde', piece('facture', { settles: { quoteId: 'devis-1', quoteNumber: 'DEV-2026-004' }, lines: C.settlementLines(quote, [acompte], { documents: [quote, acompte] }, societe) })],
    ['facture d\'un contrat, « {mois} »', { ...piece('facture'), ...C.buildRecurringInvoice({ clientId: 'c1', subject: 'Hosting — {mois}', lines: [ligne('Hosting — {mois}', 1, 'mois', 40, { description: 'Period: {mois} {annee}' })], currency: 'DT', lang: 'en' }, '2026-08-01', societe, client), number: 'FAC-2026-020', status: 'envoyée', recurringId: 'k1', lang: 'en' }],
    ['facture d\'un contrat sans objet', { ...piece('facture'), subject: 'Contrat CTR-2026-001 — août 2026', recurringId: 'k1' }],
    ['devis de maintenance', piece('devis', { status: 'envoyé', lines: [{ ...ligne('', 1, 'an', 90), ...C.ligneDeMaintenance({ itemLabel: 'Router', serial: 'SN-12', warrantyEndDate: '2026-12-31' }) }] })],
    ['facture d\'un bien revendu', piece('facture', { assetId: 'b1', lines: [ligne('Cession : Van', 1, '', 9000)] })],
    ...C.MOTIFS_AVOIR.map(([fr]): [string, Obj] => [`avoir : ${fr}`, piece('avoir', { status: 'émis', creditOf: 'facture-1', creditOfNumber: 'FAC-2026-001', subject: 'Avoir sur facture FAC-2026-001 — Brand site', creditReason: fr })]),
    ['avoir libre', piece('avoir', { status: 'émis', subject: '' })],
    ['avoir d\'une note d\'honoraires', piece('avoir', { status: 'émis', creditOf: 'facture-1', creditOfNumber: 'FAC-2026-001' }), { activity: 'juridique' }],
    ['proforma', piece('proforma', { fromDocId: 'devis-1', fromDocNumber: 'DEV-2026-004' })],
    ['proforma en brouillon', piece('proforma', { status: 'brouillon' })],
    ['bon de commande', piece('commande', { status: 'reçue' })],
    ['bon de livraison', piece('livraison', { status: 'émis' })],
    ['bon de livraison avec ses prix', piece('livraison', { status: 'signé', hidePrices: false })],
    ['contrat', C.convertDoc(quote, 'contrat', societe, '2026-12-02', client)],
    ['commande passée à un fournisseur', { ...piece('commande'), type: 'commandeFournisseur', status: 'envoyée' }],
    ['demande de prix', { ...piece('commande'), type: 'commandeFournisseur', status: 'demande' }],
  ];
  it.each(pieces)('%s', (_nom, doc, plus = {}) => {
    expect(restes(C.documentHtml(doc, doc.passage ? null : client, { ...societe, ...plus }, {}))).toEqual([]);
  });

  it('le relevé, le reçu et l\'essai lui-même', () => {
    const base = (id: string, type: string, plus: Obj) => piece(type, { id, number: `${id.toUpperCase()}-1`, ...plus });
    const data: Obj = { company: societe, clients: [client], purchases: [], documents: [
      base('f1', 'facture', { subject: 'Hosting — août 2026', recurringId: 'k1', date: '2026-08-01', dueDate: '2026-08-31' }),
      base('f2', 'facture', { currency: 'EUR', exchangeRate: 3.4 }),
      base('a1', 'avoir', { status: 'émis', subject: 'Avoir sur facture FAC-2025-009', lines: [ligne('Workshop', 1, 'j', 10)] }),
      base('f3', 'facture', { payments: [{ id: 'p', date: '2026-12-02', amount: 9000 }] })] };
    const releve = C.releveHtml(C.releveClient(data, 'c1', societe, { natif: true, date: '2026-12-20' }), societe);
    expect(lisible(releve)).toContain('Hosting — August 2026');
    expect(lisible(releve)).toContain('Credit note on invoice FAC-2025-009');
    expect(restes(releve)).toEqual([]);
    for (const mode of ['especes', 'carte', 'cheque']) {
      expect(restes(C.recuDeCompteHtml({ nom: 'Nordwind Studio GmbH', lang: 'en', date: '2026-12-02', montant: 50, mode, pieces: ['TIC-1', 'TIC-2'], reste: 12 }, societe))).toEqual([]);
    }
    expect(lisible(C.recuDeCompteHtml({ nom: 'Amel', date: '2026-12-02', montant: 50, mode: 'especes', pieces: ['TIC-1', 'TIC-2'], reste: 12 }, societe))).toContain('Reçu en espèces 50,000 DT Pour TIC-1 et TIC-2 Reste dû 12,000 DT');
    // L'essai voit bien le français : la même facture en français en est pleine.
    expect(restes(C.documentHtml(piece('facture', { lang: 'fr' }), client, societe, {})).length).toBeGreaterThan(10);
  });

  it('ce que la personne a tapé ne se traduit pas, et la pièce en français ne change pas d\'un mot', () => {
    expect(C.dansSaLangue('Avoir sur facture FAC-2026-001 — Site vitrine', 'en')).toBe('Credit note on invoice FAC-2026-001 — Site vitrine');
    expect(C.dansSaLangue('Audit de mars 2026', 'en')).toBe('Audit de mars 2026');
    expect(C.dansSaLangue('Audit — mars 2026', 'en', true)).toBe('Audit — March 2026');
    expect(C.dansSaLangue('Remise accordée au salon', 'en')).toBe('Remise accordée au salon');
    expect(C.dansSaLangue('Acompte de 32,5 % sur le devis DEV-2026-004', 'en')).toBe('Deposit of 32.5% on quote DEV-2026-004');
    expect(C.dansSaLangue('Acompte de 1\u00a0500,000\u00a0DT TTC sur le devis DEV-2026-004 (soumis à la FODEC)', 'en')).toBe('Deposit of 1,500.000\u00a0TND incl. VAT on quote DEV-2026-004 (subject to FODEC)');
    for (const t of ['Avoir sur facture FAC-2026-001', 'Prestation non faite', 'Acompte déjà facturé (FAC-1)']) expect(C.dansSaLangue(t, 'fr', true)).toBe(t);
  });
});

describe('1.390.395 : une proforma dont la facture est émise est finie', () => {
  const doc = (id: string, type: string, plus: Obj = {}): Obj => piece(type, { id, number: id.toUpperCase(), status: 'brouillon', ...plus });
  const facturee = (...docs: Obj[]) => (C.factureDeLaProforma({ company: societe, clients: [client], documents: [doc('p', 'proforma'), ...docs] }, { id: 'p' }) ?? {}).id ?? null;
  it('tirée d\'elle, ou de son bon ; pas en brouillon, ni annulée, ni la facture d\'une autre', () => {
    const emise = { status: 'envoyée' };
    expect(facturee(doc('f', 'facture', { ...emise, fromDocId: 'p' }))).toBe('f');
    expect(facturee(doc('b', 'livraison', { fromDocId: 'p' }), doc('f', 'facture', { ...emise, fromDocId: 'b' }))).toBe('f');
    expect(facturee(doc('b', 'livraison', { fromDocId: 'p' }), doc('f', 'facture', { ...emise, bonsLivraison: [{ id: 'z', number: 'Z' }, { id: 'b', number: 'B' }] }))).toBe('f');
    expect(facturee(doc('f', 'facture', { number: '', fromDocId: 'p' }))).toBe(null);
    expect(facturee(doc('f', 'facture', { status: 'annulée', fromDocId: 'p' }))).toBe(null);
    expect(facturee(doc('f', 'facture', { ...emise, fromDocId: 'autre' }))).toBe(null);
    // Un acompte demandé sur le devis d'origine ne la termine pas.
    expect(facturee(doc('f', 'facture', { ...emise, fromDocId: 'p', deposit: { percent: 30, quoteId: 'q', quoteNumber: 'DEV-1' } }))).toBe(null);
  });
});

describe('1.390.395 : le nom d\'un fichier garde son numéro et son extension', () => {
  it('sans accent, sans lettre qu\'une machine refuse', () => {
    const lus: [string, string][] = [['FAC-2026-028_Pâtisserie_Nesrine.pdf', 'FAC-2026-028_Patisserie_Nesrine.pdf'], ['FAC-2026-028_Pa\u0302tisserie_Œuvre.pdf', 'FAC-2026-028_Patisserie_OEuvre.pdf'],
      ['FAC-2026-028_مخبزة.pdf', 'FAC-2026-028.pdf'], ['عقد.pdf', 'document.pdf'], ['Relevé — août 2026.csv', 'Releve - aout 2026.csv'], ['a/b:c.zip', 'a_b_c.zip'], ['export', 'export']];
    for (const [nom, lu] of lus) expect(K.nomDeFichier(nom)).toBe(lu);
  });
});

describe('1.390.395 : les clauses d\'un contrat suivent sa langue et ce qu\'il vend', () => {
  const contrat = (plus: Obj = {}): Obj => piece('contrat', { status: 'brouillon', lines: [ligne('Landing page', 1, 'forfait', 1200)], ...plus });
  it('sept clauses en anglais, avec leurs titres, et la facturation au prix du forfait', () => {
    const fr = C.clausesDuContrat(contrat({ lang: 'fr' })), en = C.clausesDuContrat(contrat());
    expect(Object.keys(en)).toEqual(C.CLAUSE_LABELS.map(([k]) => k));
    expect(en.paiement).toBe('The services are invoiced at the price stated above, less any amounts already paid, and payable within thirty (30) days of the invoice date. Any late payment may lead to the suspension of the services.');
    expect(fr.paiement).toBe('Les prestations sont facturées au prix indiqué ci-dessus, déduction faite des sommes déjà versées, et payables à trente (30) jours date de facture. Tout retard de paiement pourra entraîner la suspension des prestations.');
    const lu = lisible(C.documentHtml(contrat(), client, societe, {}));
    for (const x of ['1. Purpose of the agreement', '5. Payment terms', '7. Disputes', 'competent courts of Tunis']) expect(lu).toContain(x);
    expect(lisible(C.documentHtml(contrat({ lang: 'fr' }), client, societe, {}))).toContain('1. Objet du contrat');
  });
  it('au mois, à l\'année, ou au prix des lignes', () => {
    const p = (unites: string[], lang = 'fr') => C.clausesDuContrat(contrat({ lang, lines: unites.map((u) => ligne('X', 1, u)) })).paiement ?? '';
    expect(p(['mois'])).toBe(C.DEFAULT_CLAUSES.paiement);
    expect(p(['forfait', 'Mois'])).toContain('facturées mensuellement');
    expect(p(['an'])).toContain('facturées annuellement');
    expect(p(['années'], 'en')).toContain('invoiced yearly');
    expect(p(['mois'], 'en')).toContain('invoiced monthly');
    expect(p(['j'])).toContain('au prix indiqué ci-dessus');
  });
  it('un texte proposé suit ; une clause réécrite ou vidée reste, et se dit restée en français', () => {
    const brouillon = contrat({ clauses: { ...C.DEFAULT_CLAUSES, duree: 'Le contrat court jusqu\'à la livraison du site, puis pour six mois.', litiges: '' } });
    const c = C.clausesDuContrat(brouillon);
    expect(c.objet).toBe('The provider undertakes to perform for the client the services described above, under the terms of this agreement.');
    expect(c.duree).toBe('Le contrat court jusqu\'à la livraison du site, puis pour six mois.');
    expect(c.litiges).toBe('');
    expect(C.clausesEnFrancais(brouillon)).toEqual([['duree', 'Durée']]);
    expect(C.clausesEnFrancais({ ...brouillon, lang: 'fr' })).toEqual([]);
    expect(C.clausesEnFrancais(contrat({ clauses: { duree: 'This agreement ends on delivery; the client pays 30% on order.' } }))).toEqual([]);
    // Revenu en français, le texte proposé en anglais redevient français.
    expect(C.clausesDuContrat({ ...brouillon, lang: 'fr', clauses: C.clausesProposees(brouillon) }).preavis).toBe(C.DEFAULT_CLAUSES.preavis);
  });
  it('parti chez le client, un contrat garde son texte et ses titres', () => {
    const signe = contrat({ status: 'signé', clauses: { ...C.DEFAULT_CLAUSES } });
    const lu = lisible(C.documentHtml(signe, client, societe, {}));
    expect(lu).toContain('1. Objet du contrat');
    expect(lu).toContain('facturées mensuellement');
    expect(lu).not.toContain('Payment terms');
    // Tiré d'un devis en anglais, il naît en anglais.
    const tire = C.convertDoc(piece('devis', { status: 'accepté', lines: [ligne('Hosting', 12, 'mois')] }), 'contrat', societe, '2026-12-02', client);
    expect((tire.clauses as Record<string, string>).paiement).toContain('invoiced monthly');
  });
});
