// Ce que les essais de l'onglet « Cabinet » de la Comptabilité (1.390.459) partagent : une menuiserie, le cabinet qui la tient, et cinq
// mois à des états différents. L'horloge du navigateur est au 20/12/2026 : l'essai dit la même chose toute l'année.
import type { BrowserContextOptions, Page } from 'playwright-core';
import { expect } from 'vitest';
import type { atelier, Obj } from './atelier-ventes.ts';

export const LE_20 = new Date('2026-12-20T10:00:00+01:00');
// Un mois : ce qu'il a vendu et acheté hors taxe. Des montants qui ne tombent pas ronds : une somme fausse se lit au millime.
const MOIS: [string, number, number][] = [['08', 4310.5, 1180.25], ['09', 5120.75, 2045.6], ['10', 6890.4, 1575.3], ['11', 7015.2, 2210.85], ['12', 3240.9, 640.15]];
const r3 = (n: number) => Math.round(n * 1000 + 1e-6) / 1000;
const tva = (ht: number) => r3(ht * 0.19);
const fin = (m: string) => `2026-${m}-${m === '09' || m === '11' ? '30' : '31'}`;

export interface Dossier { perimetre?: string[]; debut?: string; accepte?: boolean; valides?: [string, string][]; deposees?: [string, string][]; preparees?: string[]; questions?: Obj[]; objets?: [string, Obj][] }

type Fenetre = BrowserContextOptions & { jour?: Date; avant?: (p: Page) => Promise<unknown> };

// `valides` : [mois, le jour où le cabinet l'a validé] ; `deposees` : [mois, le jour du dépôt] ; `preparees` : les mois dont il a rempli les cases.
export async function monterDossier(a: ReturnType<typeof atelier>, qui: string, o: Dossier = {}) {
  const moi = await a.personne(qui), associe = await a.personne(`${qui}-cabinet`);
  const e = await a.entreprise(moi.jeton, { societe: { name: 'Menuiserie du Lac', managerName: 'Sami Trabelsi' }, objets: [
    ['clients', { id: 'c1', name: 'Hôtel Marhaba' }], ['suppliers', { id: 's1', name: 'Bois du Nord' }],
    ...MOIS.map(([m, ht], i) => ['documents', { id: `f${m}`, type: 'facture', number: '', status: 'brouillon', clientId: 'c1', date: `2026-${m}-09`, dueDate: `2026-${m}-28`, createdAt: 10 + i, currency: 'DT', regimeTva: 'reel', applyStamp: true, stampFee: 1,
      discountRate: 0, withholdingRate: 0, exchangeRate: '', payments: [], lines: [{ label: 'Meubles sur mesure', description: '', qty: 1, unit: '', unitPrice: ht, vatRate: 19 }] }] as [string, Obj]),
    ...MOIS.map(([m, , ht]) => ['purchases', { id: `a${m}`, kind: 'facture', number: `BN-${m}26`, date: `2026-${m}-06`, dueDate: `2026-${m}-28`, supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true, payments: [], attachments: [],
      lines: [{ label: 'Panneaux', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge', deductible: true }] }] as [string, Obj]), ...(o.objets ?? []),
  ] });
  for (const [m, ht] of MOIS) await e.emettre(`f${m}`, r3(ht + tva(ht) + 1).toFixed(3));

  const cab = await a.api('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Ennour' }), cabinet = String(cab.corps.id);
  const mandat = String((await a.api('POST', `/entreprises/${e.ent}/mandat`, moi.jeton, { codeCabinet: String(cab.corps.code), perimetre: o.perimetre ?? ['comptabilite', 'declarations', 'saisie_achats'] })).corps.mandat);
  const url = `/entreprises/${e.ent}/compta`;
  const faire = async (methode: string, chemin: string, corps?: unknown) => { const r = await a.api(methode, chemin, associe.jeton, corps); expect(r.statut, `${chemin} ${JSON.stringify(r.corps)}`).toBeLessThan(300); return r.corps; };
  if (o.accepte !== false) {
    await faire('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`);
    await a.admin.query('update socle.mandat set debut = $2 where id = $1', [mandat, o.debut ?? '2026-01-05']);
    for (const m of [...(o.deposees ?? []).map(([x]) => x), ...(o.preparees ?? [])]) {
      const [, v, x] = MOIS.find(([k]) => k === m) as [string, number, number], net = r3(tva(v) - tva(x));
      await faire('PUT', `${url}/declarations/2026-${m}`, { cases: { tvaCollectee: tva(v).toFixed(3), tvaDeductible: tva(x).toFixed(3), netAPayer: net.toFixed(3), timbre: '1.000', aDecaisser: r3(net + 1).toFixed(3) } });
    }
    for (const [m, le] of o.deposees ?? []) await faire('POST', `${url}/declarations/2026-${m}/pointer`, { quoi: 'deposee', le, reference: `DM-${m}` });
    // Le jour de la validation est celui du serveur : l'essai le pose là où le cabinet l'aurait fait.
    for (const [m, le] of o.valides ?? []) {
      await faire('POST', `${url}/valider`, { jusqua: fin(m) });
      await a.admin.query('set session_replication_role = replica');
      await a.admin.query('update compta.ecriture set validee_le = $3 where entreprise = $1 and to_char(date_ecriture, \'YYYY-MM\') = $2', [e.ent, `2026-${m}`, `${le}T10:00:00+01:00`]);
      await a.admin.query('set session_replication_role = origin');
    }
    // Une date « pour le » se pose aujourd'hui ou plus tard : celle de l'essai se range à la main, l'horloge du serveur ne compte plus.
    for (const { pour, ...q } of o.questions ?? []) {
      const { id } = await faire('POST', `${url}/questions`, q);
      if (pour) await a.admin.query('update compta.question set pour_le = $2 where id = $1', [id, pour]);
    }
  }
  const ouvrir = ({ jour, avant, ...opts }: Fenetre = {}, jeton = moi.jeton, hash = '#/compta') =>
    a.ouvrir(jeton, e.ent, hash, { ...opts, avant: async (p) => { await p.context().clock.setFixedTime(jour ?? LE_20); if (avant) await avant(p); } });
  // L'onglet ouvert et lu : le mandat puis les livres arrivent du serveur.
  const onglet = async (opts: Fenetre = {}, jeton = moi.jeton) => {
    const v = await ouvrir(opts, jeton);
    // Les chiffres du mois arrivent et redessinent la page : redessinée entre l'appui et le relâchement, elle perd le clic (vu une fois sur GitHub).
    const bouton = v.p.locator('#c-tabs [data-tab="cabinet"]');
    const ouvert = () => bouton.evaluate((x) => x.classList.contains('active')).catch(() => false);
    await expect.poll(async () => { if (!(await ouvert())) await bouton.click({ timeout: 5_000 }).catch(() => undefined); return ouvert(); }, { timeout: 20_000 }).toBe(true);
    await v.p.locator('#dc-confie, #cab-pair > *').first().waitFor({ timeout: 20_000 });
    await expect.poll(async () => (await v.p.locator('#dc-mois .dc-et > span').allInnerTexts()).includes('…'), { timeout: 20_000 }).toBe(false);
    return v;
  };
  return { ...e, moi, associe, cabinet, mandat, faire, ouvrir, onglet };
}
