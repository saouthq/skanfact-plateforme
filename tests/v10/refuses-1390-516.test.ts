// (01/01/2027 ; docs/hors-ligne.md, H21) Ce que le serveur refuse de ce qui attendait le réseau, au point de contact (modules/socle/pont/refuses.js), dans un bac à
// sable, devant un serveur imité qui juge chaque envoi. Le parcours à la souris, devant le vrai : tests/web/refus-au-retour-1390-516.test.ts. Ici, ce qui se compte :
//   - chaque changement est jugé, le reste passe, et un achat jugé avant son fournisseur (créé lui aussi sans réseau) n'est pas mis à part pour autant ;
//   - ce qui a changé ailleurs n'est pas un refus : il reste dans les données, et la réunion en décide ;
//   - une panne au milieu ne trie rien ; deux cents changements ne font pas deux cents envois ;
//   - l'objet refusé rend sa place à celui du serveur, et l'appareil retiré remet aussi ce qui était à part.
import { describe, expect, it } from 'vitest';
import { chargerPont, type Reponse, type Routes } from './bac-pont.ts';

const ENT = '00000000-0000-4000-8000-0000000000c3', POSTER = `POST /v1/entreprises/${ENT}/dossier-v10`, LIRE = `GET /v1/entreprises/${ENT}/dossier-v10`;
type Changement = { collection: string; cle: string; rang: number | null; revision: number | null; contenu: Record<string, unknown> | string | null; motif?: string };
type Refuses = { trier: (e: unknown, data: unknown) => Promise<Changement[]>; lire: () => Promise<Changement[]>; decrire: (c: unknown) => string; dire: () => Promise<void> };
type Juge = (c: Changement, recus: Map<string, Changement>) => number;   // 200 : pris ; 409 : changé ailleurs ; 403 : refusé ; 503 : en panne

// Le serveur imité : un envoi est tout pris, ou rien. Le poste garde ce qu'on lui confie (`copie` : celle qu'il a du dossier).
const monter = (juge: Juge, attente: unknown = null, routes: Routes = {}, copie: unknown = null, globaux: Record<string, unknown> = {}) => {
  const recus = new Map<string, Changement>(), gardes = new Map<string, unknown>(attente ? [[ENT, attente]] : []);
  let envois = 0;
  const poster = (corps: unknown): Reponse => {
    envois++;
    const { changements } = corps as { changements: Changement[] }, enFaisant = new Map(recus);
    changements.forEach((c) => enFaisant.set(`${c.collection}/${c.cle}`, c));
    const statut = changements.map((c) => juge(c, enFaisant)).find((s) => s !== 200);
    if (statut) return { statut, corps: { motif: statut === 403 ? 'La période est close.' : 'Plus tard.' } };
    changements.forEach((c) => recus.set(`${c.collection}/${c.cle}`, c));
    return { statut: 200, corps: { revisions: changements.map((c) => ({ revision: (c.revision ?? 0) + 1 })) } };
  };
  const t = chargerPont<{ loadData: () => Promise<{ data: Record<string, unknown> }>; listDossiers: () => Promise<unknown>; saveData: (d: unknown) => Promise<unknown> }>(ENT, { [POSTER]: poster, ...routes }, {}, globaux, {
    garde: () => true, ecrireCopie: async () => undefined, lireCopie: async () => (copie ? { contenu: copie, le: 1 } : null),
    lireAttente: async (k: string) => (gardes.has(k) ? { contenu: gardes.get(k), le: 1 } : null),
    ecrireAttente: async (k: string, x: unknown) => { gardes.set(k, JSON.parse(JSON.stringify(x))); }, effacerAttente: async (k: string) => { gardes.delete(k); },
  });
  return { ...t, refuses: t.refuses as Refuses, recus, gardes, envois: () => envois };
};
const REFUS = Object.assign(new Error('La période est close.'), { statut: 403 });
const objet = (collection: string, cle: string, contenu: unknown) => ({ collection, cle, rang: collection === '_racine' ? null : 0, revision: 2, contenu }), droits = { tout: true };
const cles = (l: Iterable<Changement>) => [...l].map((c) => `${c.collection}/${c.cle}`).sort();

describe('ce que le serveur refuse, au point de contact', () => {
  it('chacun est jugé : l\'achat passe après son fournisseur, et seul le congé refusé est mis à part, avec sa raison', async () => {
    const t = monter((c, recus) => (c.collection === 'leaves' || (c.collection === 'purchases' && !recus.has(`suppliers/${String((c.contenu as { supplierId?: string }).supplierId)}`)) ? 403 : 200));
    const data = { purchases: [{ id: 'a1', number: 'F-7', supplierId: 'f1' }], leaves: [{ id: 'cg1', employeeId: 'e1' }], clients: [{ id: 'c1', name: 'Café' }, { id: 'c2', name: 'Salon' }], suppliers: [{ id: 'f1', name: 'Usine' }] };
    const a = await t.refuses.trier(REFUS, data);
    expect(cles(t.recus.values())).toEqual(['clients/c1', 'clients/c2', 'purchases/a1', 'suppliers/f1']);
    expect([cles(a), cles(await t.refuses.lire()), (await t.refuses.lire())[0]?.motif]).toEqual([['leaves/cg1'], ['leaves/cg1'], 'La période est close.']);
    // Il sort des données de la page (le serveur ne l'a pas) ; les autres y restent.
    expect([data.leaves, data.purchases.length, data.clients.length]).toEqual([[], 1, 2]);
    // Le même, trié une seconde fois (le réseau avait coupé juste après) : il ne se compte qu'une fois. Un autre s'ajoute.
    data.leaves = [{ id: 'cg1', employeeId: 'e1' }, { id: 'cg2', employeeId: 'e1' }];
    await t.refuses.trier(REFUS, data);
    expect(cles(await t.refuses.lire())).toEqual(['leaves/cg1', 'leaves/cg2']);
    data.leaves = [{ id: 'cg3', employeeId: 'e1' }];
    await t.refuses.trier(REFUS, data);
    expect(cles(await t.refuses.lire())).toEqual(['leaves/cg1', 'leaves/cg2', 'leaves/cg3']);
  });

  it('changé ailleurs n\'est pas refusé : il reste dans les données, et rien n\'est mis à part', async () => {
    const t = monter((c) => (c.cle === 'c1' ? 409 : c.cle === 'c2' ? 403 : 200));
    const data = { clients: [{ id: 'c1', name: 'Café' }, { id: 'c2', name: 'Salon' }, { id: 'c3', name: 'Garage' }] };
    expect(cles(await t.refuses.trier(REFUS, data))).toEqual(['clients/c2']);
    expect([cles(t.recus.values()), data.clients.map((c) => c.id)]).toEqual([['clients/c3'], ['c1', 'c3']]);
  });

  it('une panne au milieu ne trie rien : tout attend encore', async () => {
    const t = monter((c) => (c.cle === 'c1' ? 403 : c.cle === 'c4' ? 503 : 200));
    const data = { clients: ['c1', 'c2', 'c3', 'c4'].map((id) => ({ id, name: id })) };
    await expect(t.refuses.trier(REFUS, data)).rejects.toMatchObject({ statut: 503 });
    expect([await t.refuses.lire(), data.clients.length]).toEqual([[], 4]);
    // Et ce qui passera tout seul n'est pas un refus : rien ne se juge. (Sans réponse du tout, l'erreur n'a pas de statut.)
    const avant = t.envois();
    for (const e of [{ statut: 503 }, { horsLigne: true }, { statut: 404 }, { statut: 409 }, { statut: 429 }, { statut: 403, lectureSeule: 'Une maintenance est en cours.' }, { statut: 403, versionTropAncienne: true }]) {
      await expect(t.refuses.trier(Object.assign(new Error('Plus tard.'), e), data)).rejects.toMatchObject(e);
    }
    expect(t.envois()).toBe(avant);
  });

  it('un refus parmi deux cents changements se trouve en une vingtaine d\'envois', async () => {
    const t = monter((c) => (c.cle === 'c137' ? 403 : 200));
    const data = { clients: Array.from({ length: 200 }, (_, i) => ({ id: `c${i}`, name: `Client ${i}` })) };
    expect(cles(await t.refuses.trier(REFUS, data))).toEqual(['clients/c137']);
    expect([t.recus.size, data.clients.length]).toEqual([199, 199]);
    expect(t.envois()).toBeLessThanOrEqual(20);
  });

  it('à l\'ouverture, la fiche et le réglage refusés reprennent ce que le serveur a', async () => {
    const objets = [objet('_racine', 'company', { name: 'Atelier', rib: '1' }), objet('clients', 'c1', { id: 'c1', name: 'Café' })];
    const t = monter((c) => (['company', 'c1'].includes(c.cle) ? 403 : 200),
      { data: { company: { name: 'Atelier', rib: '2' }, clients: [{ id: 'c1', name: 'Café du Port' }, { id: 'c2', name: 'Salon' }] }, copie: { objets, droits } },
      { [LIRE]: () => ({ statut: 200, corps: { objets, droits } }), [`${LIRE.replace('dossier-v10', 'compta/questions')}`]: () => ({ statut: 200, corps: { questions: [] } }),
        'GET /v1/moi': () => ({ statut: 200, corps: { email: 'nadia@exemple.tn', entreprises: [{ id: ENT, essai: false, roles: ['proprietaire'] }] } }) });
    const { data } = await t.pont.loadData();
    expect(data).toMatchObject({ company: { rib: '1' }, clients: [{ id: 'c1', name: 'Café' }] });
    expect([cles(t.recus.values()), cles(await t.refuses.lire()), t.gardes.has(ENT)]).toEqual([['clients/c2'], ['_racine/company', 'clients/c1'], false]);
  });

  it('sans cesse refusé, ce qui attend ne se représente pas toutes les trente secondes ; en panne, si', async () => {
    const objets = [objet('clients', 'c1', { id: 'c1', name: 'Café' })], data = { clients: [{ id: 'c1', name: 'Café du Port' }] };
    let statut = 503, relances = 0;
    const t = monter(() => statut, { data, copie: { objets, droits } }, {}, { objets, droits }, { __enregistrerMaintenant: () => { relances++; } });
    await t.pont.loadData();
    const trenteSecondes = async () => { t.intervalles.filter((x) => x.ms === 30_000).forEach((x) => { x.f(); }); await new Promise((r) => { setTimeout(r, 20); }); return relances; };
    expect(await trenteSecondes()).toBe(1);
    statut = 403;
    await expect(t.pont.saveData(data)).rejects.toMatchObject({ statut: 403, garde: 'refuse' });
    expect(await trenteSecondes()).toBe(1);
    // Ce qui s'y est ajouté est gardé aussi, avec ce que la page a du serveur.
    await expect(t.pont.saveData({ clients: [...data.clients, { id: 'c2', name: 'Salon' }] })).rejects.toMatchObject({ statut: 403 });
    expect(t.gardes.get(ENT)).toMatchObject({ data: { clients: [{ id: 'c1' }, { id: 'c2' }] }, copie: { objets } });
  });

  it('un autre enregistre sans cesse : à la troisième réunion, tout passe ; au-delà, la page s\'ouvre sur ce qui attend, et rien ne se dit enregistré', async () => {
    const objets = [objet('clients', 'c1', { id: 'c1', name: 'Café' })], data = { clients: [{ id: 'c1', name: 'Café du Port' }], company: { currency: 'DT' } };
    const SkanCore = { mergeData: (d: unknown) => ({ data: d, counts: { conflicts: 0 } }), phrasesDeFusion: () => [], poserReglesDuJour: () => undefined };
    // `refus` : combien d'envois de suite trouvent le client déjà changé ailleurs.
    const ouvrir = async (refus: number) => {
      let n = 0;
      const t = monter((c) => (c.cle === 'c1' && ++n <= refus ? 409 : 200), { data, copie: { objets, droits } }, { [LIRE]: () => ({ statut: 200, corps: { objets, droits } }), 'GET /v1/moi': () => ({ statut: 200, corps: { entreprises: [] } }),
        [`GET /v1/entreprises/${ENT}/compta/questions`]: () => ({ statut: 200, corps: { questions: [] } }) }, { objets, droits }, { SkanCore });
      const noms = ((await t.pont.loadData()).data.clients as { name: string }[]).map((c) => c.name);
      return [noms, t.gardes.has(ENT), (await t.refuses.lire()).length];
    };
    expect((await ouvrir(3)).slice(1)).toEqual([false, 0]);
    expect(await ouvrir(4)).toEqual([['Café du Port'], true, 0]);
  });

  it('un appareil retiré remet aussi ce qui était à part, et se compare à la copie que l\'attente suit', async () => {
    // La copie du poste a avancé sans ce qui attendait (c7, qu'un autre a créé) : comparée à elle, la remise disait c7 supprimé.
    const c1 = objet('clients', 'c1', { id: 'c1', name: 'Café' }), c7 = objet('clients', 'c7', { id: 'c7', name: 'Nour' }), remises: { changements: Changement[] }[] = [];
    const t = monter(() => 200, { data: { clients: [{ id: 'c1', name: 'Café du Port' }] }, copie: { objets: [c1], droits } }, {
      'GET /v1/moi': () => ({ statut: 401, corps: { effacer: true } }),
      'POST /v1/quarantaine': (corps) => { remises.push(corps as { changements: Changement[] }); return { statut: 200, corps: { recus: 2 } }; },
    }, { objets: [c1, c7], droits });
    t.gardes.set(`${ENT}#refuses`, { changements: [{ collection: 'leaves', cle: 'cg1', rang: 0, revision: null, contenu: { id: 'cg1' }, motif: 'La période est close.' }] });
    await t.pont.listDossiers().catch(() => undefined);
    await expect.poll(() => remises.length).toBe(1);
    expect((remises[0]?.changements ?? []).map((c) => [c.collection, c.cle, c.revision, c.contenu === null])).toEqual([['clients', 'c1', 2, false], ['leaves', 'cg1', null, false]]);
  });

  it('la session finie à l\'ouverture n\'est pas un refus : la page part, elle ne s\'ouvre pas sur ce qui attend', async () => {
    const objets = [objet('clients', 'c1', { id: 'c1', name: 'Café' })];
    const t = monter(() => 401, { data: { clients: [{ id: 'c1', name: 'Café du Port' }] }, copie: { objets, droits } }, {}, { objets, droits });
    expect(await Promise.race([t.pont.loadData().then(() => 'ouverte'), new Promise((ok) => { setTimeout(ok, 300, 'fermée'); })])).toBe('fermée');
    expect([t.ouverts, t.gardes.has(ENT)]).toEqual([['remplace /'], true]);
  });

  it('réessayer : ce qui passe s\'en va ; le reste dit pourquoi, et une panne se dit sans rien effacer', async () => {
    const detail: { refuses: { quoi: string; motif: string }[]; reessayer: () => Promise<{ passes: number; panne: string }>; abandonner: () => Promise<void> }[] = [];
    const reponses: Record<string, number> = { cg1: 200, cg2: 409, cg3: 503, cg4: 403 }, t = monter((c) => reponses[c.cle] ?? 200, null, {}, null, { dispatchEvent: (e: CustomEvent) => { if (e.type === 'skanfact-refuses') detail.push(e.detail); return true; } });
    let relectures = 0;
    (t.bac as { __relireQuestions: () => void }).__relireQuestions = () => { relectures++; };
    t.gardes.set(`${ENT}#refuses`, { changements: ['cg1', 'cg2', 'cg3', 'cg4'].map((cle) => ({ collection: 'leaves', cle, rang: 0, revision: null, contenu: { id: cle, label: cle }, motif: 'Le mois de décembre est clos : rien n\'a été enregistré.' })) });
    // « Voir » vient de rouvrir la page : la fenêtre se montre tout de suite, et cette fois-là seulement.
    t.stockage.set('skanfact.voir_refuses', '1');
    await t.refuses.dire();
    expect([detail.length, detail[0]?.refuses[0], t.stockage.has('skanfact.voir_refuses')]).toEqual([1, { quoi: 'Congé « cg1 » ajouté', motif: 'Le mois de décembre est clos.' }, false]);
    await t.refuses.dire();
    expect(detail.length).toBe(1);
    expect([await detail[0]?.reessayer(), relectures]).toEqual([{ passes: 1, panne: 'Plus tard.' }, 1]);
    expect((await t.refuses.lire()).map((c) => [c.cle, c.motif])).toEqual([['cg2', 'Changé sur le serveur depuis : c\'est sa version qui est gardée.'], ['cg3', 'Le mois de décembre est clos : rien n\'a été enregistré.'], ['cg4', 'La période est close.']]);
    // Ce qui reste se remontre ; abandonné, il s'efface.
    expect(detail[1]?.refuses.map((c) => c.quoi)).toEqual(['Congé « cg2 » ajouté', 'Congé « cg3 » ajouté', 'Congé « cg4 » ajouté']);
    await detail[1]?.abandonner();
    expect(t.gardes.has(`${ENT}#refuses`)).toBe(false);
  });

  it('un changement se nomme : par son nom, par son salarié et son mois, et s\'accorde', async () => {
    const t = monter(() => 200);
    const dit = (collection: string, contenu: unknown, revision: number | null = null) => t.refuses.decrire({ collection, cle: 'x', revision, contenu });
    expect([dit('clients', { name: 'Café' }), dit('documents', { number: 'D-7' }, 3), dit('timesheets', { employeeId: 'e9', year: 2026, month: 12 }, 1), dit('_racine', 'x', 1), dit('inconnue', {})])
      .toEqual(['Client « Café » ajouté', 'Pièce « D-7 » modifiée', 'Pointage « décembre 2026 » modifié', 'Réglage du dossier modifié', 'Élément ajouté']);
    // Supprimé, il se nomme par ce que le serveur en avait.
    const objets = [objet('clients', 'c1', { id: 'c1', name: 'Café' })], n = monter(() => 503, { data: { clients: [] }, copie: { objets, droits } }, {}, { objets, droits });
    await n.pont.loadData();
    expect(n.refuses.decrire({ collection: 'clients', cle: 'c1', revision: 2, contenu: null })).toBe('Client « Café » supprimé');
  });
});
