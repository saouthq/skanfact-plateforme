// (01/01/2027 ; docs/hors-ligne.md, H20) Un réseau qui est là et ne donne plus rien : ce qu'en fait le point de contact (web/public/plateforme/pont.js), dans un bac à
// sable. La patience elle-même se compte dans tests/v10/poste-reseau-1390-516.test.ts ; le parcours à la souris, dans tests/web/reseau-qui-se-tait-1390-516.test.ts.
//   - ce qu'on enregistre se garde ici pendant qu'on attend la réponse, et il n'en reste rien quand elle arrive, même si c'est un refus ;
//   - rien ne retient le premier dessin : ni le compte, ni l'abonnement, ni les modules ;
//   - ouverte sur la copie, la page reprend au retour là où elle en était ;
//   - une facture ne part pas dans le vide.
import { describe, expect, it } from 'vitest';
import { chargerPont, type Routes } from './bac-pont.ts';

const ENT = '00000000-0000-4000-8000-0000000000c4', DOSSIER = `/v1/entreprises/${ENT}/dossier-v10`, MOI = 'GET /v1/moi';
type Pont = {
  loadData: () => Promise<{ data: Record<string, unknown> }>; saveData: (d: unknown) => Promise<unknown>; licenceStatus: (m: string) => Promise<unknown>; aUneVraieEntreprise: () => boolean | null;
  emettre: (doc: unknown, client: unknown, net: number) => Promise<unknown>;
};
const SANS_REPONSE = Object.assign(new Error('Le réseau ne répond pas : réessaie dans un instant.'), { horsLigne: true }), droits = { tout: true };
const c1 = { collection: 'clients', cle: 'c1', rang: 0, revision: 2, contenu: { id: 'c1', name: 'Café' } };
const souffler = (ms = 20) => new Promise((r) => { setTimeout(r, ms); });
const enTemps = (d: Promise<unknown>) => Promise.race([d.then(() => 'faite'), souffler(1_500).then(() => 'attend')]);

// Un poste qui garde (« mon ordinateur »), devant un serveur imité. `muet` : ce que le poste ne veut plus attendre (sa patience, en millisecondes), comme s'il venait de
// la passer ; `tenir` : les réponses arrivent quand on le dit (`repondre`) ; `sonner` : trois secondes sont passées depuis l'envoi.
function monter({ statut = 200, objets = [c1] as unknown[], copie = null as unknown, attente = null as unknown, routes = {} as Routes, poste = {} as Record<string, unknown>, globaux = {} as Record<string, unknown> } = {}) {
  const gardes = new Map<string, unknown>(attente ? [[ENT, attente]] : []), ecrits: unknown[] = [], patiences: number[] = [], horsLigne: unknown[] = [], ajours: boolean[] = [];
  const s = { statut, muet: [] as number[], tenir: false, hors: false, sonner: () => undefined as unknown, repondre: () => undefined as unknown, revenir: () => undefined as unknown };
  const t = chargerPont<Pont>(ENT, {
    [MOI]: () => ({ statut: 200, corps: { entreprises: [] } }), [`GET /v1/entreprises/${ENT}/compta/questions`]: () => ({ statut: 200, corps: { questions: [] } }),
    [`GET ${DOSSIER}`]: () => ({ statut: 200, corps: { objets, droits } }), [`POST ${DOSSIER}`]: () => ({ statut: s.statut, corps: s.statut === 200 ? { revisions: [{ revision: 3 }] } : { motif: 'La période est close.' } }),
    ...routes,
  }, {}, { setTimeout: (f: () => void, ms: number) => { if (ms === 3_000) { s.sonner = f; return 0; } return setTimeout(f, ms); }, SkanAbonnement: { licence: (x: unknown) => ({ de: x }) }, SkanCore: { decimalsFor: () => 3, poserReglesDuJour: () => undefined }, ...globaux }, {
    garde: () => true, ecrireCopie: async () => undefined, lireCopie: async () => (copie ? { contenu: copie, le: 7 } : null), lireAttente: async (k: string) => (gardes.has(k) ? { contenu: gardes.get(k), le: 1 } : null),
    ecrireAttente: async (k: string, x: unknown) => { if (k === ENT) ecrits.push(x); gardes.set(k, JSON.parse(JSON.stringify(x))); }, effacerAttente: async (k: string) => { gardes.delete(k); },
    sansSilence: async (d: Promise<unknown>, ms: number) => {
      d.catch(() => undefined);
      patiences.push(ms);
      if (s.muet.includes(ms)) throw SANS_REPONSE;
      if (s.tenir) await new Promise<void>((ok) => { s.repondre = ok; });
      return d;
    },
    etat: () => ({ hors: s.hors }), horsLigne: (o: unknown) => { horsLigne.push(o); }, aJour: (pris: boolean) => { ajours.push(pris); }, auRetour: (f: () => void) => { s.revenir = f; }, ...poste,
  });
  return { ...t, s, gardes, ecrits, patiences, horsLigne, ajours };
}

describe('ce qu\'on enregistre se garde ici pendant qu\'on attend la réponse', () => {
  const envoyer = async (o: Parameters<typeof monter>[0] = {}) => {
    const t = monter(o), data = { clients: [{ id: 'c1', name: 'Café du Port' }] };
    await t.pont.loadData();
    t.s.tenir = true; t.ecrits.length = 0;
    const fini = t.pont.saveData(data).then(() => 'enregistré', (e: { statut?: number }) => `refusé ${e.statut}`);
    await souffler();
    return { ...t, data, sonner: async () => { t.s.sonner(); await souffler(); }, repondre: async () => { t.s.repondre(); const r = await fini; await souffler(); return r; } };
  };

  it.each([['enregistré', 200], ['refusé 403', 403]])('au bout de trois secondes, avec la copie qu\'il suit ; la réponse venue (%s), il ne reste rien à remettre', async (dit, statut) => {
    const t = await envoyer({ statut });
    expect(t.gardes.has(ENT)).toBe(false);
    await t.sonner();
    expect(t.gardes.get(ENT)).toMatchObject({ filet: true, data: t.data, copie: { objets: [c1] } });
    expect(await t.repondre()).toBe(dit);
    expect(t.gardes.has(ENT)).toBe(false);
  });

  it('jamais à la place de ce qu\'un autre onglet garde, ni au-delà de ce que ce poste a le droit de garder', async () => {
    const t = await envoyer();
    t.gardes.set(ENT, 'celui de l\'autre onglet');
    await t.sonner();
    await t.repondre();
    expect([t.ecrits, t.gardes.get(ENT)]).toEqual([[], 'celui de l\'autre onglet']);
    for (const poste of [{ limite: () => 'Plus de 72 heures sans contact avec le serveur.' }, { garde: () => false }]) {
      const n = await envoyer({ poste });
      await n.sonner();
      expect(n.ecrits).toEqual([]);
      await n.repondre();
    }
  });

  it('ce qui attendait déjà le réseau reste ce qui attendait : au retour, on le dira', async () => {
    const t = await envoyer({ statut: 503, attente: { data: { clients: [{ id: 'c1', name: 'Café du Lac' }] }, copie: { objets: [c1], droits } }, copie: { objets: [c1], droits } });
    await t.sonner();
    expect(t.gardes.get(ENT)).toMatchObject({ filet: false, data: t.data });
  });

  it('changé ailleurs, et le réseau se tait pendant qu\'on relit : le changement se garde, comme sans réponse', async () => {
    const t = monter({ copie: { objets: [c1], droits } }), data = { clients: [{ id: 'c1', name: 'Café du Port' }] };
    await t.pont.loadData();
    t.s.statut = 409; t.s.muet = [8_000];
    expect(await t.pont.saveData(data)).toMatchObject({ horsLigne: true });
    expect(t.gardes.get(ENT)).toMatchObject({ data, copie: { objets: [c1] } });
    expect((t.gardes.get(ENT) as { filet?: boolean }).filet).toBe(undefined);
  });
});

describe('rien ne retient l\'ouverture', () => {
  it('le compte et l\'abonnement restés sans réponse ne retiennent pas l\'ouverture ; hors ligne, l\'abonnement ne s\'attend même pas', async () => {
    // L'exemple : la page lit le compte pour dire « Créer ma vraie entreprise ». L'abonnement, lui, n'a pas de route ici : il ne répond jamais.
    const objets = [{ collection: '_racine', cle: 'demo', rang: null, revision: 1, contenu: true }];
    const t = monter({ objets });
    t.s.muet = [8_000];
    expect([await enTemps(t.pont.loadData()), await enTemps(t.pont.licenceStatus('')), t.patiences]).toEqual(['faite', 'faite', [8_000, 8_000]]);
    const h = monter({ objets });
    await h.pont.loadData();
    h.patiences.length = 0; h.s.hors = true;
    expect([await enTemps(h.pont.licenceStatus('')), h.patiences]).toEqual(['faite', []]);
  });

  it('ouverte sur la copie, la page prend au retour ce que les autres ont fait, et relit le compte, sans repartir préparer l\'exemple', async () => {
    const t = monter({
      copie: { objets: [c1], droits, marque: 'm1', profil: 'p1' },
      routes: {
        [`GET ${DOSSIER}?depuis=m1&profil=p1`]: () => ({ statut: 200, corps: { partiel: true, objets: [], retires: [], droits, marque: 'm2', profil: 'p1' } }),
        [MOI]: () => ({ statut: 200, corps: { entreprises: [{ id: ENT, essai: true, roles: ['proprietaire'] }] } }),
      },
    });
    t.s.muet = [8_000];
    expect((await t.pont.loadData()).data).toMatchObject({ clients: [{ id: 'c1', name: 'Café' }] });
    expect([t.horsLigne, t.pont.aUneVraieEntreprise()]).toEqual([[{ copieLe: 7, suit: true }], null]);
    t.s.muet = [];
    t.s.revenir();
    await expect.poll(() => t.pont.aUneVraieEntreprise()).toBe(false);
    expect([t.ajours, t.ouverts]).toEqual([[true], []]);
    // Une copie d'avant les marques ne se complète pas : au retour, la page proposera de recharger.
    const n = monter({ copie: { objets: [c1], droits } });
    n.s.muet = [8_000];
    await n.pont.loadData();
    expect(n.horsLigne).toEqual([{ copieLe: 7, suit: false }]);
  });
});

describe('sans réponse, rien ne part dans le vide', () => {
  it('une facture ne s\'émet pas tant que le serveur se tait ; il répond, elle part', async () => {
    let la = false;
    const partis: unknown[] = [], t = monter({ poste: { repond: async () => la }, routes: { [`POST ${DOSSIER}/emettre`]: (x) => { partis.push(x); return { statut: 200, corps: { revision: 3, contenu: { id: 'f1', number: 'FAC-2027-001' } } }; } } });
    await t.pont.loadData();
    t.s.hors = true;
    const emettre = () => t.pont.emettre({ id: 'f1', type: 'facture' }, null, 120);
    await expect(emettre()).rejects.toThrow('Hors ligne : une facture ou un avoir s\'émet par le serveur');
    expect(partis).toEqual([]);
    la = true;
    expect(await emettre()).toMatchObject({ number: 'FAC-2027-001' });
  });

  it('hors ligne, ce qui attend ne se représente pas toutes les trente secondes : le poste guette le retour', async () => {
    let relances = 0;
    const t = monter({ attente: { data: { clients: [] }, copie: { objets: [c1], droits } }, copie: { objets: [c1], droits }, globaux: { __enregistrerMaintenant: () => { relances++; } } });
    t.s.muet = [12_000];
    await t.pont.loadData();
    const trenteSecondes = async () => { t.intervalles.filter((x) => x.ms === 30_000).forEach((x) => { x.f(); }); await souffler(); return relances; };
    t.s.hors = true;
    expect(await trenteSecondes()).toBe(0);
    t.s.hors = false;
    expect(await trenteSecondes()).toBe(1);
  });
});
