// (1.390.403 ; docs/depots.md, D8) Un camion chargé part avec un bon de sortie : un numéro, sa plaque, et la copie de ce qui part.
// Il ne change pas ; il s'annule tant que le véhicule a encore la marchandise.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Ligne = { itemId: string; code: string; label: string; unit: string; qty: number };
type Bon = { id: string; number: string; status: string; plaque: string; chauffeur: string; deNom: string; versNom: string; transferts: string[]; lines: Ligne[]; date: string };
type Mvt = { id: string; itemId: string; qty: number; bonId?: string; transfertId?: string; depotId?: string };
type Dossier = { depots: Record<string, unknown>[]; catalog: Record<string, unknown>[]; stockAdjustments: Mvt[]; bonsSortie?: Bon[]; counters?: Record<string, number> } & Record<string, unknown>;
type Papier = { sortie?: boolean; number?: string; annule?: boolean; plaque?: string; chauffeur?: string; de: string; vers: string; lignes: Partial<Ligne>[] };
const C = ecranDeLaPlateforme('core.js') as {
  transfertStock: (d: Dossier, t: unknown) => { erreur?: string; ajustements: Mvt[] };
  estVehicule: (d: Dossier, id: string) => boolean;
  bonDeSortie: (d: Dossier, o: unknown) => Bon;
  annulationDuBon: (d: Dossier, id: string) => { erreur?: string; decharger?: { itemId: string; qty: number } | null; retirer?: string[]; bon?: Bon };
  bonDeTransfert: (d: Dossier, id: string) => Papier | null; bonTransfertHtml: (b: Papier, co: unknown) => string;
  stockParDepot: (d: Dossier, id: string) => { depotId: string; qty: number }[];
  stockOf: (d: Dossier, id: string) => { qty: number; cmp: number; value: number };
  mergeData: (a: Dossier, b: Dossier, anc: Dossier | null) => { data: Dossier; renumerotes: { avant: string; apres: string; label: string }[] };
  phrasesDeFusion: (m: unknown, cur: string) => string[];
};
const neuf = (): Dossier => ({
  depots: [{ id: 'cam', nom: 'Camion 1', vehicule: true, plaque: '123 TU 4567' }, { id: 'sfax', nom: 'Magasin Sfax' }],
  catalog: [
    { id: 'jus', label: 'Carton de jus', code: 'JUS-12', unit: 'carton', tracked: true, initialQty: 100, initialCost: 14.5, unitPrice: 21.75 },
    { id: 'eau', label: 'Pack d\'eau', code: '', unit: 'pack', tracked: true, initialQty: 60, initialCost: 3, unitPrice: 4.2 }],
  purchases: [], documents: [], receptions: [], stockAdjustments: [], counters: {},
});
function charger(d: Dossier, id: string, lignes: [string, number][], date = '2026-12-24', o: Record<string, unknown> = {}): Bon {
  const ajustements = lignes.flatMap(([itemId, qty], i) => {
    const r = C.transfertStock(d, { id: `${id}-${i}`, itemId, de: 'principal', vers: 'cam', qty, date, createdAt: 1000 });
    expect(r.erreur).toBeUndefined();
    d.stockAdjustments.push(...r.ajustements);
    return r.ajustements;
  });
  const bon = C.bonDeSortie(d, { id, date, de: 'principal', vers: 'cam', plaque: ' 123 TU 4567 ', chauffeur: 'Sami Trabelsi', note: 'Tournée du Sahel', createdAt: 1000, ajustements, ...o });
  d.bonsSortie = [...(d.bonsSortie ?? []), bon];
  return bon;
}
const vendre = (d: Dossier, itemId: string, qty: number, date: string) => d.stockAdjustments.push({ id: `v-${itemId}-${date}-${qty}`, itemId, qty: -qty, depotId: 'cam', date, reason: 'Vente au camion', createdAt: 5000 } as Mvt);
const auCamion = (d: Dossier, id: string) => C.stockParDepot(d, id).find((x) => x.depotId === 'cam')?.qty;

describe('(1.390.403) le bon de sortie d\'un véhicule', () => {
  it('prend son numéro, copie ce qui part, et marque ses mouvements', () => {
    const d = neuf();
    expect([C.estVehicule(d, 'cam'), C.estVehicule(d, 'sfax'), C.estVehicule(d, 'principal')]).toEqual([true, false, false]);
    const bon = charger(d, 'b1', [['jus', 40], ['eau', 12.5]]);
    expect(bon).toMatchObject({ number: 'BS-2026-001', status: 'validé', plaque: '123 TU 4567', chauffeur: 'Sami Trabelsi', deNom: 'Dépôt principal', versNom: 'Camion 1', transferts: ['b1-0', 'b1-1'] });
    expect(bon.lines).toEqual([{ itemId: 'jus', code: 'JUS-12', label: 'Carton de jus', unit: 'carton', qty: 40 }, { itemId: 'eau', code: '', label: 'Pack d\'eau', unit: 'pack', qty: 12.5 }]);
    expect(d.stockAdjustments.map((a) => a.bonId)).toEqual(['b1', 'b1', 'b1', 'b1']);
    expect(charger(d, 'b2', [['jus', 5]]).number).toBe('BS-2026-002');
    // La série repart à 001 chaque année.
    expect(charger(d, 'b3', [['jus', 5]], '2027-01-04').number).toBe('BS-2027-001');
  });

  it('s\'imprime de sa copie : ni l\'article renommé, ni la plaque changée depuis, ni aucun prix', () => {
    const d = neuf();
    charger(d, 'b1', [['jus', 40]]);
    Object.assign(d.catalog[0] as object, { label: 'Jus 2027' }); Object.assign(d.depots[0] as object, { nom: 'Ancien camion', plaque: '999 TU 1' });
    const papier = C.bonDeTransfert(d, 'b1-0') as Papier;
    expect(papier).toMatchObject({ sortie: true, number: 'BS-2026-001', annule: false, vers: 'Camion 1', plaque: '123 TU 4567' });
    const texte = (b: Papier) => C.bonTransfertHtml(b, { name: 'Électro & Fils' }).replace(/<style>[\s\S]*<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(texte(papier)).toMatch(/Bon de sortie N° BS-2026-001/);
    expect(texte(papier)).toContain('Véhicule (immatriculation) 123 TU 4567');
    expect(texte(papier)).toContain('Chauffeur Sami Trabelsi');
    expect(texte(papier)).toContain('Carton de jus');
    expect(texte(papier)).not.toMatch(/14,5|21,75|DT|ANNULÉ/);
    // Hors ligne, le numéro n'est pas encore sûr : le papier part sans.
    expect(texte({ ...papier, number: '' })).toContain('Numéro donné au retour du réseau');
    expect(texte({ ...papier, annule: true })).toContain('ANNULÉ');
    // Un transfert vers un magasin garde son papier d'avant : ni numéro, ni plaque.
    d.stockAdjustments.push(...C.transfertStock(d, { id: 't9', itemId: 'jus', de: 'principal', vers: 'sfax', qty: 3, date: '2026-12-24', createdAt: 9 }).ajustements);
    expect(texte(C.bonDeTransfert(d, 't9') as Papier)).toMatch(/Bon de transfert 24\/12\/2026/);
    expect(texte(C.bonDeTransfert(d, 't9') as Papier)).not.toMatch(/N° BS|Véhicule/);
  });

  it('s\'annule en rendant la marchandise, sans toucher à la quantité totale, à la valeur ni au coût', () => {
    const d = neuf(), avant = C.stockOf(d, 'jus');
    charger(d, 'b1', [['jus', 40]]); charger(d, 'b2', [['jus', 7]]);
    expect(auCamion(d, 'jus')).toBe(47);
    expect(C.stockOf(d, 'jus')).toMatchObject({ qty: avant.qty, cmp: avant.cmp, value: avant.value });
    const a = C.annulationDuBon(d, 'b1');
    expect(a.erreur).toBeUndefined();
    expect(a.retirer).toEqual(d.stockAdjustments.filter((x) => x.transfertId === 'b1-0').map((x) => x.id));
    d.stockAdjustments = d.stockAdjustments.filter((x) => !a.retirer?.includes(x.id));
    expect(auCamion(d, 'jus')).toBe(7);
    expect(C.stockOf(d, 'jus')).toMatchObject({ qty: avant.qty, cmp: avant.cmp, value: avant.value });
    Object.assign(d.bonsSortie?.[0] as Bon, { status: 'annulé' });
    expect(C.annulationDuBon(d, 'b1').erreur).toBe('Le bon BS-2026-001 est déjà annulé.');
    expect(C.annulationDuBon(d, 'absent').erreur).toMatch(/n'existe plus/);
  });

  it('ne s\'annule plus quand le camion a vendu, même s\'il a été rechargé le lendemain', () => {
    const d = neuf();
    charger(d, 'b1', [['jus', 40], ['eau', 10]]);
    vendre(d, 'jus', 31, '2026-12-24');
    expect(C.annulationDuBon(d, 'b1')).toMatchObject({ decharger: { itemId: 'jus', qty: 9 }, erreur: 'Camion 1 n\'a plus que 9 des 40 cartons de « Carton de jus » : le reste a été vendu ou déchargé. Ce bon a servi, il ne s\'annule plus.' });
    charger(d, 'b2', [['jus', 40]], '2026-12-25');
    expect(auCamion(d, 'jus')).toBe(49);
    expect(C.annulationDuBon(d, 'b1').erreur).toMatch(/n'a plus que 9 des 40 cartons/);
    expect(C.annulationDuBon(d, 'b2').erreur).toBeUndefined();
    // Tout vendu : rien à décharger.
    vendre(d, 'eau', 10, '2026-12-25');
    vendre(d, 'jus', 49, '2026-12-25');
    expect(C.annulationDuBon(d, 'b2')).toMatchObject({ decharger: null, erreur: expect.stringMatching(/^Camion 1 n'a plus aucun des 40 cartons/) as string });
  });

  it('chargés en même temps sur deux postes, deux bons ne gardent pas le même numéro : celui du serveur ne bouge pas', () => {
    const anc = neuf(), copie = () => JSON.parse(JSON.stringify(anc)) as Dossier, ici = copie(), serveur = copie();
    charger(ici, 'b1', [['jus', 40]]); charger(serveur, 'b2', [['eau', 5]]);
    for (const [aTime, bTime] of [[1, 2], [2, 1]]) {
      const m = C.mergeData({ ...ici, syncWrittenAt: aTime } as Dossier, { ...serveur, syncWrittenAt: bTime } as Dossier, anc);
      expect(Object.fromEntries((m.data.bonsSortie as Bon[]).map((b) => [b.id, b.number]))).toEqual({ b1: 'BS-2026-002', b2: 'BS-2026-001' });
      expect(C.phrasesDeFusion(m, 'DT')).toEqual(['Bon de sortie BS-2026-001 devient BS-2026-002 : l\'autre poste avait pris le même numéro entre-temps.']);
      expect(m.data.stockAdjustments.filter((x) => x.bonId === 'b1').length).toBe(2);
    }
    // Un bon que le serveur a déjà garde son numéro, quoi qu'il arrive.
    const seul = C.mergeData(serveur, serveur, anc);
    expect(seul.renumerotes).toEqual([]);
  });
});
