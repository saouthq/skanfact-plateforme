// Ce que les essais des « Demandes d'accord » partagent (1.390.466) : un comptoir de matériaux, Nadia qui le tient, Karim qui vend et Ines qui
// commande ; trois demandes qui attendent (une remise, une facture à crédit, une commande fournisseur) et deux déjà décidées. Les prix ne
// tombent pas ronds : une marge ou un encours faux se lit au millime.
import type { BrowserContextOptions } from 'playwright-core';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { enc, jourDe, net, type atelier, type Obj } from './atelier-ventes.ts';

const C = ecranDeLaPlateforme('core.js') as Obj;
type Ligne = [string, string, number, number, number?];
const lignes = (L: Ligne[]) => L.map(([itemId, label, qty, unitPrice, discount]) => ({ itemId, label, description: '', qty, unit: '', unitPrice, vatRate: 19, ...(discount ? { discount } : {}) }));
const facture = (id: string, clientId: string, le: number, L: Ligne[], plus: Obj = {}): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', clientId, date: jourDe(le), dueDate: jourDe(le + 30), createdAt: 10, currency: 'DT', regimeTva: 'reel',
  applyStamp: true, stampFee: 1, discountRate: 0, withholdingRate: 0, exchangeRate: '', payments: [], lines: lignes(L), ...plus });
const CIMENT = ['i1', 'Ciment gris 50 kg'] as const, CARRELAGE = ['i2', 'Carrelage 60 × 60, le m²'] as const, PEINTURE = ['i3', 'Peinture blanche 25 kg'] as const;

// `sans` : 'demandes' (personne n'a rien demandé), 'regles' (et rien ne demande d'accord).
export async function monterComptoir(a: ReturnType<typeof atelier>, o: { societe?: Obj; sans?: 'demandes' | 'regles'; objets?: [string, Obj][] } = {}) {
  const nadia = await a.personne('Nadia'), karim = await a.personne('Karim'), ines = await a.personne('Ines');
  const co = { ...C.DEFAULT_COMPANY, currency: 'DT', stampFee: 1 }, seuils = o.sans === 'regles' ? {} : { encoursAccord: true, remiseAccordAuDela: 10, commandeAccordAuDela: 1000 };
  // Le client à crédit : une facture échue depuis quarante jours, une autre qui court.
  const emises = [facture('f1', 'c1', -70, [[...CIMENT, 120, 24.85]]), facture('f2', 'c1', -12, [[...CIMENT, 30, 24.85]])];
  const b1 = facture('b1', 'c2', 0, [[...CARRELAGE, 24, 48.35], [...PEINTURE, 3, 104.75]], { discountRate: 22 });
  const b2 = facture('b2', 'c1', 0, [[...CARRELAGE, 40, 48.35]]);
  const b3 = facture('b3', 'c3', -6, [[...PEINTURE, 8, 104.75]], { discountRate: 15 }), b4 = facture('b4', 'c1', -9, [[...CARRELAGE, 60, 48.35]]);
  const commande: Obj = { id: 'o1', number: 'BCF-2026-014', status: 'brouillon', supplierId: 's1', date: jourDe(0), dueDate: jourDe(9), currency: 'DT', exchangeRate: 1, lines: lignes([[...CIMENT, 90, 16.875], ['', 'Transport', 1, 120.45]]) };
  const dette: Obj = { id: 'a1', kind: 'facture', number: 'BN-4471', date: jourDe(-50), dueDate: jourDe(-20), supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 1, withholdingRate: 0, category: 'Marchandises', payments: [],
    lines: lignes([[...CIMENT, 60, 16.875]]).map((l) => ({ ...l, destination: 'charge', deductible: true })) };
  const e = await a.entreprise(nadia.jeton, { societe: { name: 'Comptoir El Ons', ...seuils, ...o.societe }, objets: [
    ['clients', { id: 'c1', name: 'Chantier Ennasr', creditLimit: 5000 }], ['clients', { id: 'c2', name: 'Café El Walima' }], ['clients', { id: 'c3', name: 'Hôtel Les Palmiers' }],
    ['suppliers', { id: 's1', name: 'Béton du Nord' }],
    ...([[CIMENT, 24.85, 17.4], [CARRELAGE, 48.35, 31.6], [PEINTURE, 104.75, 72.3]] as const).map(([[id, label], unitPrice, unitCost]) => ['catalog', { id, label, unitPrice, unitCost, vatRate: 19, unit: '' }] as [string, Obj]),
    ...[...emises, b1, b2, b3, b4].map((d) => ['documents', d] as [string, Obj]), ['supplierOrders', commande], ['purchases', dette], ...(o.objets ?? []),
  ] });
  for (const d of emises) await e.emettre(String(d.id), C.computeTotals(d, co).netToPay.toFixed(3));
  for (const [qui, role] of [[karim, 'commercial'], [ines, 'comptabilite_interne']] as const) {
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [qui.email, e.ent, [role]]);
  }
  const attendu = async (r: { statut: number; corps: Obj }) => { if (r.statut !== 200) throw new Error(JSON.stringify(r.corps)); return String(r.corps.id ?? ''); };
  const demander = async (d: Obj) => attendu(await a.api('POST', `/entreprises/${e.ent}/dossier-v10/accord`, karim.jeton, { document: enc(d) }));
  const decider = async (id: string, corps: Obj) => { await attendu(await a.api('POST', `/entreprises/${e.ent}/accords/${id}/decider`, nadia.jeton, corps)); };
  // La base refuse qu'une demande naisse décidée ou se réécrive : l'essai passe par son administrateur, ses règles éteintes le temps d'écrire.
  const sansRegles = async (sql: string, params: unknown[]) => { await a.admin.query('begin'); await a.admin.query('set local session_replication_role = replica'); await a.admin.query(sql, params); await a.admin.query('commit'); };
  // L'heure d'une demande et de sa réponse.
  const dater = (id: string, demande: string, decision = '') => sansRegles(
    `update ventes.accord set demande_le = now() - $2::interval, decide_le = case when $3 = '' then decide_le else now() - nullif($3, '')::interval end where id = $1`, [id, demande, decision]);
  const demandes: Record<string, string> = {};
  if (!o.sans) {
    demandes.faite = await demander(b3); await decider(demandes.faite, { decision: 'accorder' }); await dater(demandes.faite, '6 days 3 hours', '6 days 1 hour');
    demandes.refusee = await demander(b4); await decider(demandes.refusee, { decision: 'refuser', motif: 'Qu\'il règle d\'abord sa facture de l\'autre mois.' }); await dater(demandes.refusee, '9 days 5 hours', '9 days 2 hours');
    demandes.remise = await demander(b1); await dater(demandes.remise, '50 minutes');
    demandes.encours = await demander(b2); await dater(demandes.encours, '25 minutes');
    demandes.commande = await attendu(await a.api('POST', `/entreprises/${e.ent}/dossier-v10/accord-commande`, ines.jeton, { commande: enc(commande) })); await dater(demandes.commande, '12 minutes');
    await e.emettre('b3', C.computeTotals(b3, co).netToPay.toFixed(3));
  }
  const ouvrir = async (qui = nadia, hash = '#/accords', f: BrowserContextOptions = {}) => {
    const v = await a.ouvrir(qui.jeton, e.ent, hash, f), { p } = v;
    return { ...v, lu: async (s: string) => net(await p.locator(s).innerText()), carte: (id: string) => p.locator(`#dac [data-accord="${demandes[id] ?? id}"]`) };
  };
  return { ...e, nadia, karim, ines, demandes, demander, decider, sansRegles, ouvrir, pieces: { b1, b2, b3, b4, commande } };
}
