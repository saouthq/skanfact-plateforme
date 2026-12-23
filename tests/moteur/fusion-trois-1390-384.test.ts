// (1.390.384, essai du 23/12/2026 ; docs/hors-ligne.md, H16) Deux postes sur le même dossier : la fusion part de ce que les
// deux avaient en COMMUN. Avant, dès qu'un enregistrement était refusé pour un conflit, tout ce que ce poste avait changé et
// qui différait du serveur reprenait la version du serveur : un paiement noté sans réseau se perdait parce qu'un autre
// téléphone avait créé un client. Ce qui est tenu :
//   - ce qu'un seul a changé reste, sans conflit annoncé ;
//   - deux paiements notés sur la même facture s'ajoutent ; s'ils dépassent ce qui reste dû, le second se DIT, avec son montant ;
//   - une fiche changée des deux côtés se fusionne champ par champ ; le même champ : la version du serveur, l'autre mise de côté ;
//   - un brouillon changé des deux côtés reste un désaccord entier (la page fait choisir) ;
//   - les parties hors des listes d'avant (commandes aux fournisseurs, réglages) ne se perdent plus ;
//   - deux devis nés avec le même numéro : celui qui n'est pas parti prend le suivant.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Paiement = { id: string; date: string; amount: number; method: string };
type Doc = { id: string; type: string; number: string; status: string; date: string; clientId: string; lines: unknown[]; payments: Paiement[]; notes?: string; applyStamp?: boolean };
type Dossier = { clients: Record<string, unknown>[]; documents: Doc[]; purchases?: Record<string, unknown>[]; supplierOrders?: Record<string, unknown>[]; company?: Record<string, unknown>;
  payrollSettings?: Record<string, unknown>; counters?: Record<string, number>; closedUntil?: string; deleted?: { id: string; at?: string }[]; conflictArchive?: { id: string; record: Record<string, unknown> }[]; syncWrittenAt?: number };
type Fusion = { data: Required<Dossier>; conflicts: { kind: string; id: string; label: string; champs?: string[]; paiements?: Paiement[] }[]; fusions: { id: string }[]; renumerotes: { avant: string; apres: string }[];
  counts: { conflicts: number; duplicates: number; added: number; fusions: number; renumerotes: number } };
const C = ecranDeLaPlateforme('core.js') as { mergeData: (mine: Dossier, theirs: Dossier, anc?: Dossier) => Fusion; phrasesDeFusion: (m: Fusion, devise?: string) => string[] };
const copie = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const trouver = <T extends { id?: unknown }>(l: T[], id: string): T => { const x = l.find((e) => e.id === id); if (!x) throw new Error(`${id} : absent`); return x; };
// Une facture à 341,000 DT : 285,714 HT, 19 %, timbre 1,000.
const facture = (id = 'f1', number = 'FAC-2029-020'): Doc => ({ id, type: 'facture', number, status: 'envoyée', date: '2029-04-02', clientId: 'c1', applyStamp: true,
  lines: [{ id: 'l1', label: 'Chauffe-eau', qty: 1, unitPrice: 285.714, vatRate: 19 }], payments: [] });
const paiement = (id: string, amount: number): Paiement => ({ id, date: '2029-04-06', amount, method: 'especes' });
const dossier = (): Dossier => ({ clients: [{ id: 'c1', name: 'Hatem Zouari', phone: '98 000 000', city: 'Ariana' }], documents: [facture()], purchases: [], supplierOrders: [],
  company: { name: 'Plomberie Mongi', matricule: '', currency: 'DT', stampDuty: 1 }, payrollSettings: { heuresMois: 208 }, counters: {}, closedUntil: '' });
const auServeur = (d: Dossier): Dossier => Object.assign(d, { syncWrittenAt: Date.now() });

describe('la fusion part de ce que les deux postes avaient en commun (1.390.384)', () => {
  it('un paiement noté sans réseau reste quand l\'autre poste n\'a fait que créer un client', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    trouver(ici.documents, 'f1').payments.push(paiement('p-ici', 25));
    srv.clients.push({ id: 'c2', name: 'Sami Guesmi' });
    const m = C.mergeData(ici, auServeur(srv), anc);
    expect(trouver(m.data.documents, 'f1').payments.map((p) => p.amount)).toEqual([25]);
    expect(m.data.clients.map((c) => c.name)).toEqual(['Hatem Zouari', 'Sami Guesmi']);
    expect([m.counts.conflicts, m.counts.fusions]).toEqual([0, 0]);
    // Et dans l'autre sens : ce que l'autre seul a changé vaut, sans conflit.
    const m2 = C.mergeData(copie(anc), auServeur(copie(ici)), anc);
    expect(trouver(m2.data.documents, 'f1').payments.map((p) => p.amount)).toEqual([25]);
    expect(m2.counts.conflicts).toBe(0);
  });

  it('deux paiements sur la même facture s\'ajoutent ; un de trop se dit avec son montant, sans entrer', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    trouver(ici.documents, 'f1').payments.push(paiement('p-mongi', 7));
    trouver(srv.documents, 'f1').payments.push(paiement('p-emna', 20));
    const m = C.mergeData(ici, auServeur(srv), anc);
    expect(trouver(m.data.documents, 'f1').payments.map((p) => [p.id, p.amount])).toEqual([['p-emna', 20], ['p-mongi', 7]]);
    expect([m.counts.conflicts, m.counts.fusions]).toEqual([0, 1]);
    expect(C.phrasesDeFusion(m, 'DT')).toEqual([]);
    // Les 341,000 notés par les deux : la facture n'est payée qu'une fois, et la phrase dit lequel n'est pas entré.
    const a = copie(anc), b = copie(anc);
    trouver(a.documents, 'f1').payments.push(paiement('p-mongi', 341)); trouver(b.documents, 'f1').payments.push(paiement('p-emna', 341));
    const deux = C.mergeData(a, auServeur(b), anc);
    expect(trouver(deux.data.documents, 'f1').payments.map((p) => p.id)).toEqual(['p-emna']);
    expect(deux.conflicts.map((c) => [c.id, c.champs, c.paiements?.map((p) => p.amount)])).toEqual([['f1', ['payments'], [341]]]);
    expect(C.phrasesDeFusion(deux, 'DT').join(' ').replace(/[\s\u202f\u00a0]+/g, ' '))
      .toBe('Ton paiement de 341,000 DT du 06/04/2029 sur Facture FAC-2029-020 n\'est pas entré : l\'autre poste avait déjà noté de quoi régler cette pièce. S\'il est bien en plus, note-le de nouveau.');
    expect(trouver(deux.data.conflictArchive, 'f1').record.payments).toEqual([paiement('p-mongi', 341)]);
  });

  it('un achat : les deux règlements restent aussi', () => {
    const achat = { id: 'a1', kind: 'facture', number: 'X-1', date: '2029-04-01', supplierId: 's1', lines: [{ id: 'l1', label: 'Tuyau', qty: 1, unitPrice: 100, vatRate: 19 }], payments: [] as Paiement[] };
    const anc: Dossier = { ...dossier(), purchases: [achat] }, ici = copie(anc), srv = copie(anc);
    (trouver(ici.purchases ?? [], 'a1').payments as Paiement[]).push(paiement('p1', 30));
    (trouver(srv.purchases ?? [], 'a1').payments as Paiement[]).push(paiement('p2', 40));
    const m = C.mergeData(ici, auServeur(srv), anc);
    expect((trouver(m.data.purchases, 'a1').payments as Paiement[]).map((p) => p.amount)).toEqual([40, 30]);
    expect(m.counts.conflicts).toBe(0);
  });

  it('une fiche client : la ville de l\'un et l\'adresse de l\'autre restent ; le téléphone changé des deux côtés se dit', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    Object.assign(trouver(ici.clients, 'c1'), { city: 'La Marsa', phone: '55 111 111' });
    Object.assign(trouver(srv.clients, 'c1'), { address: '8 rue de Marseille', phone: '22 222 222' });
    const m = C.mergeData(ici, auServeur(srv), anc);
    expect(trouver(m.data.clients, 'c1')).toMatchObject({ city: 'La Marsa', address: '8 rue de Marseille', phone: '22 222 222' });
    expect(m.conflicts.map((c) => [c.id, c.champs])).toEqual([['c1', ['phone']]]);
    expect(trouver(m.data.conflictArchive, 'c1').record.phone).toBe('55 111 111');
  });

  it('un brouillon changé des deux côtés reste un désaccord entier : rien ne se mélange', () => {
    const anc = dossier(); anc.documents.push({ ...facture('b1', ''), status: 'brouillon' });
    const ici = copie(anc), srv = copie(anc);
    trouver(ici.documents, 'b1').notes = 'à livrer mardi';
    (trouver(srv.documents, 'b1').lines[0] as { qty: number }).qty = 3;
    const m = C.mergeData(ici, auServeur(srv), anc);
    expect([trouver(m.data.documents, 'b1').notes, (trouver(m.data.documents, 'b1').lines[0] as { qty: number }).qty]).toEqual([undefined, 3]);
    expect(m.conflicts.map((c) => c.id)).toEqual(['b1']);
  });

  it('ce qui n\'était pas dans la fusion reste : une commande au fournisseur, un réglage de la paie, un champ de la société, une clôture', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    ici.supplierOrders = [{ id: 'bcf1', number: 'BCF-2029-001', status: 'brouillon' }];
    ici.payrollSettings = { heuresMois: 173.33 }; ici.closedUntil = '2029-03-31';
    Object.assign(ici.company ?? {}, { phone: '71 000 000' });
    srv.supplierOrders = [{ id: 'bcf2', number: 'BCF-2029-002', status: 'envoyée' }];
    Object.assign(srv.company ?? {}, { address: 'Rue de la Liberté' }); srv.clients.push({ id: 'c2', name: 'Autre' });
    const m = C.mergeData(ici, auServeur(srv), anc);
    expect(m.data.supplierOrders.map((o) => o.id)).toEqual(['bcf2', 'bcf1']);
    expect([m.data.payrollSettings.heuresMois, m.data.closedUntil]).toEqual([173.33, '2029-03-31']);
    expect(m.data.company).toMatchObject({ phone: '71 000 000', address: 'Rue de la Liberté' });
    expect(m.counts.conflicts).toBe(0);
  });

  it('une pièce retirée par l\'autre, intacte ici, ne revient pas ; changée ici, elle reste', () => {
    const anc = dossier(); anc.clients.push({ id: 'c2', name: 'À retirer' }, { id: 'c3', name: 'À garder' });
    const ici = copie(anc), srv = copie(anc);
    srv.clients = srv.clients.filter((c) => c.id === 'c1');
    trouver(ici.clients, 'c3').name = 'À garder, corrigé';
    const m = C.mergeData(ici, auServeur(srv), anc);
    expect(m.data.clients.map((c) => c.name)).toEqual(['Hatem Zouari', 'À garder, corrigé']);
  });

  it('deux devis nés chacun sur son poste avec le même numéro : celui qui n\'est pas parti prend le suivant, et cela se dit', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    const devis = (id: string, n: number): Doc => ({ ...facture(id, 'DEV-2029-004'), type: 'devis', status: 'brouillon', notes: String(n) });
    ici.documents.push(devis('d-ici', 110)); ici.counters = { 'devis-2029': 4 };
    srv.documents.push(devis('d-srv', 140)); srv.counters = { 'devis-2029': 4 };
    const m = C.mergeData(ici, auServeur(srv), anc);
    expect(m.data.documents.filter((d) => d.type === 'devis').map((d) => [d.id, d.number])).toEqual([['d-srv', 'DEV-2029-004'], ['d-ici', 'DEV-2029-005']]);
    expect(m.data.counters['devis-2029']).toBe(5);
    expect(C.phrasesDeFusion(m, 'DT')).toEqual(['Devis DEV-2029-004 devient DEV-2029-005 : l\'autre poste avait pris le même numéro entre-temps.']);
    // Le client a déjà reçu le mien : son numéro ne change pas, et le doublon se signale.
    const envoye = copie(ici); trouver(envoye.documents, 'd-ici').status = 'envoyé';
    const srv2 = copie(srv); trouver(srv2.documents, 'd-srv').status = 'envoyé';
    const m2 = C.mergeData(envoye, auServeur(srv2), anc);
    expect([m2.counts.renumerotes, m2.counts.duplicates]).toEqual([0, 1]);
  });

  it('sans ce que les deux avaient en commun, rien ne change : la version la plus récente en entier, l\'autre mise de côté', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    trouver(ici.documents, 'f1').payments.push(paiement('p-ici', 25)); trouver(srv.documents, 'f1').payments.push(paiement('p-srv', 20));
    const m = C.mergeData(ici, auServeur(srv));
    expect(trouver(m.data.documents, 'f1').payments.map((p) => p.amount)).toEqual([20]);
    expect(m.counts.conflicts).toBe(1);
  });
});
