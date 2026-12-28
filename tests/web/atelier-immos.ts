// L'atelier des immobilisations : une imprimerie qui garde neuf biens (en service, amortis, vendu, mis au rebut) et deux achats sans fiche.
import type { BrowserContextOptions, Page } from 'playwright-core';
import type { atelier } from './atelier-ventes.ts';

type Obj = Record<string, unknown>;
export const LE_28 = new Date('2026-12-28T10:00:00+01:00');
export const BIENS: Obj[] = [
  { id: 'b-presse', label: 'Presse offset', category: 'outillage', date: '2022-03-15', amount: 86500, years: 8, supplierId: 's1' },
  { id: 'b-camion', label: 'Camionnette de livraison', category: 'transport', date: '2021-06-01', amount: 52400, years: 5, supplierId: 's2' },
  { id: 'b-ordi', label: 'Ordinateurs de l\'atelier', category: 'informatique', date: '2024-09-10', amount: 7850, years: 3 },
  { id: 'b-meubles', label: 'Mobilier de l\'accueil', category: 'mobilier', date: '2020-01-20', amount: 4320, years: 10 },
  { id: 'b-massicot', label: 'Massicot électrique', category: 'outillage', date: '2023-05-02', amount: 12900, years: 5, disposal: { date: '2026-10-14', amount: 6500, reason: 'Remplacé par la presse numérique' } },
  { id: 'b-clim', label: 'Climatisation du local', category: 'agencement', date: '2025-07-01', amount: 9600, years: 10, supplierId: 's3', purchaseId: 'a-clim', lineIndex: 0 },
  { id: 'b-logiciel', label: 'Logiciel de mise en page', category: 'logiciel', date: '2023-01-12', amount: 2950, years: 3 },
  { id: 'b-copieur', label: 'Photocopieur', category: 'bureau', date: '2019-02-01', amount: 3480, years: 5, disposal: { date: '2026-11-03', amount: 0, reason: 'Mis au rebut' } },
  { id: 'b-plieuse', label: 'Plieuse', category: 'outillage', date: '2025-02-17', amount: 18400, years: 5, supplierId: 's1' },
];

export async function monterImprimerie(a: ReturnType<typeof atelier>, qui: string, o: { societe?: Obj; biens?: Obj[]; sansAttente?: boolean; objets?: [string, Obj][] } = {}) {
  const moi = await a.personne(qui);
  const immo = (label: string, prix: number): Obj => ({ label, qty: 1, unitPrice: prix, vatRate: 19, destination: 'immobilisation', deductible: true });
  const achat = (id: string, number: string, supplierId: string, date: string, l: Obj): [string, Obj] => ['purchases', { id, kind: 'facture', number, supplierId, date, dueDate: date, currency: 'DT', exchangeRate: 1,
    fees: 0, withholdingRate: 0, category: 'Équipement', createdAt: 5, attachments: [], payments: [], lines: [l] }];
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Imprimerie Carthage', formeJuridique: 'morale', ...o.societe }, objets: [
    ...[['s1', 'Graphi Machines'], ['s2', 'Ennakl Automobiles'], ['s3', 'Froid du Lac'], ['s4', 'Bureautique Plus']].map(([id, name]) => ['suppliers', { id, name }] as [string, Obj]),
    ['clients', { id: 'c1', name: 'Reliure El Manar' }],
    achat('a-clim', 'FL-2025-118', 's3', '2025-07-01', immo('Climatisation du local', 9600)),
    ...(o.sansAttente ? [] : [achat('a-scan', 'BP-2026-0912', 's4', '2026-12-03', immo('Scanner grand format', 8900)), achat('a-etag', 'BP-2026-0874', 's4', '2026-11-18', immo('Étagères du dépôt', 1240))]),
    ...(o.biens ?? BIENS).map((b) => ['assets', { residual: 0, notes: '', supplierId: '', purchaseId: '', lineIndex: null, ...b }] as [string, Obj]),
    ...(o.objets ?? []),
  ] });
  const ouvrir = async (hash = '#/immos', f: BrowserContextOptions & { avant?: (p: Page) => Promise<unknown> } = {}, jeton = moi.jeton) => {
    const { avant, ...x } = f;
    return a.ouvrir(jeton, e.ent, hash, { ...x, avant: async (p) => { await p.context().clock.setFixedTime(LE_28); if (avant) await avant(p); } });
  };
  return { ...e, moi, ouvrir };
}
