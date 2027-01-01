// (01/01/2027 ; docs/hors-ligne.md, H18) Deux postes se réunissent pendant qu'une fenêtre ou une page est ouverte. La réunion rendait un dossier
// neuf : la fenêtre enregistrait dans l'objet d'avant, que le dossier n'avait plus, et un paiement se perdait sous « payée ». Ce qui est tenu :
//   - le dossier réuni dit exactement ce que la réunion a décidé, et chaque objet qu'on avait déjà garde sa place (le même objet) ;
//   - ce qui est mis de côté garde ce qu'il disait ; rien ne se mélange, même quand deux fiches portent le même identifiant ;
//   - une valeur qu'une saisie ouverte n'avait pas relue reprend celle de la réunion ; une valeur tapée reste.
import { describe, expect, it } from 'vitest';
import { ecranDeLaPlateforme } from './v10.ts';

type Objet = Record<string, unknown>;
type Dossier = Record<string, unknown> & { company: Objet; clients: Objet[]; documents: Objet[]; conflictArchive?: { id: string; record: Objet }[] };
type Change = { liste: string; id: string; champs: Record<string, { avant?: unknown; apres?: unknown }> };
const C = ecranDeLaPlateforme('core.js') as {
  mergeData: (mine: Dossier, theirs: Dossier, anc?: Dossier) => { data: Dossier; renumerotes: { apres: string }[] };
  garderLesObjets: (avant: Dossier, apres: Dossier) => Dossier;
  changesParLaFusion: (avant: Dossier, apres: Dossier) => Change[];
  reprendreLaFusion: (data: Dossier, changes: Change[]) => number;
};
const copie = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const trouver = (l: Objet[], id: string): Objet => { const x = l.find((e) => e.id === id); if (!x) throw new Error(`${id} : absent`); return x; };
// Le dossier relu du serveur est toujours écrit après le nôtre (pont.js) : une heure qui avance à chaque appel, parce que deux réunions de suite tiennent
// dans la même milliseconde sur une machine rapide, et la nôtre gagnait alors.
let ecrit = Date.now();
const auServeur = (d: Dossier): Dossier => Object.assign(d, { syncWrittenAt: (ecrit += 1000) });
const dossier = (): Dossier => ({
  company: { name: 'Plomberie Mongi', phone: '71 000 000', currency: 'DT' },
  clients: [{ id: 'c1', name: 'Hatem Zouari', phone: '98 000 000', city: 'Ariana' }, { id: 'c2', name: 'Atelier Lina', phone: '71 000 002', city: 'Sousse' }],
  documents: [{ id: 'f1', type: 'facture', number: 'FAC-2029-020', status: 'envoyée', date: '2029-04-02', clientId: 'c1', lines: [{ label: 'Chauffe-eau', qty: 1, unitPrice: 100, vatRate: 19 }],
    payments: [{ id: 'p1', date: '2029-04-03', amount: 10, method: 'especes' }] }],
});

describe('la réunion de deux postes garde les objets qu\'une saisie tient (01/01/2027)', () => {
  it('le dossier dit ce que la réunion a décidé, dans les objets d\'avant : la facture, son paiement, la fiche du client, la société', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    trouver(srv.clients, 'c1').city = 'Bizerte';
    trouver(srv.documents, 'f1').notes = 'Passer le matin';
    srv.clients.push({ id: 'c3', name: 'Sami Guesmi' });
    srv.company.phone = '71 999 999';
    trouver(ici.clients, 'c1').phone = '98 111 111';
    const facture = trouver(ici.documents, 'f1'), paiement = (facture.payments as Objet[])[0], client = trouver(ici.clients, 'c1'), societe = ici.company;
    const m = C.mergeData(ici, auServeur(srv), anc), attendu = JSON.stringify(m.data);
    const reuni = C.garderLesObjets(ici, m.data);
    expect(JSON.stringify(reuni)).toBe(attendu);
    expect(reuni).toBe(ici);
    expect(trouver(reuni.documents, 'f1')).toBe(facture);
    expect((trouver(reuni.documents, 'f1').payments as Objet[])[0]).toBe(paiement);
    expect(trouver(reuni.clients, 'c1')).toBe(client);
    expect(reuni.company).toBe(societe);
    expect([client.phone, client.city, societe.phone, facture.notes]).toEqual(['98 111 111', 'Bizerte', '71 999 999', 'Passer le matin']);
    // Le paiement qu'une fenêtre ouverte avant la réunion note ensuite entre dans la facture du dossier.
    (facture.payments as Objet[]).push({ id: 'p2', amount: 25 });
    expect((trouver(reuni.documents, 'f1').payments as Objet[]).map((p) => p.amount)).toEqual([10, 25]);
  });

  it('ce que la réunion met de côté garde ce qu\'il disait, même quand c\'est l\'objet qu\'on tenait', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    trouver(ici.clients, 'c1').city = 'Nabeul';
    trouver(srv.clients, 'c1').city = 'Bizerte';
    const m = C.mergeData(ici, auServeur(srv), anc), reuni = C.garderLesObjets(ici, m.data);
    expect(trouver(reuni.clients, 'c1').city).toBe('Bizerte');
    const misDeCote = (d: Dossier) => (d.conflictArchive ?? []).map((x) => [x.id, x.record.city]);
    expect(misDeCote(reuni)).toEqual([['c1', 'Nabeul']]);
    // Un second désaccord sur la même fiche, fenêtre toujours ouverte : ce qu'on avait mis de côté la première fois ne se remplace pas.
    const base = copie(reuni), autre = copie(reuni);
    trouver(reuni.clients, 'c1').city = 'Tozeur'; trouver(autre.clients, 'c1').city = 'Gabès';
    const suite = C.mergeData(reuni, auServeur(autre), base), changes = C.changesParLaFusion(reuni, suite.data), data = C.garderLesObjets(reuni, suite.data);
    C.reprendreLaFusion(data, changes);
    expect([misDeCote(data), trouver(data.clients, 'c1').city]).toEqual([[['c1', 'Nabeul'], ['c1', 'Tozeur']], 'Gabès']);
  });

  it('deux fiches au même identifiant, ou un objet tenu à deux endroits : chacun garde ce que la réunion lui a donné', () => {
    const tenu = { id: 'x', v: 1 }, avant = { ...dossier(), a: [tenu], b: [tenu] } as Dossier;
    const apres = { ...copie(dossier()), a: [{ id: 'x', v: 2 }, { id: 'x', v: 3 }], b: [{ id: 'x', v: 4 }] } as Dossier;
    const attendu = JSON.stringify(apres), reuni = C.garderLesObjets(avant, apres);
    expect(JSON.stringify(reuni)).toBe(attendu);
    expect((reuni.a as Objet[])[0]).toBe(tenu);
  });

  it('au hasard, trois cents dossiers : le résultat est celui de la réunion, au caractère près, et ce qu\'on avait reste le même objet', () => {
    let g = 20270101;
    const n = (max: number) => { g = (g * 1103515245 + 12345) % 2147483648; return g % max; };
    const valeur = (p: number): unknown => { const t = n(p > 2 ? 5 : 8); return t === 0 ? null : t === 1 ? n(50) : t === 2 ? `t${n(9)}` : t === 3 ? n(2) === 0 : t === 4 ? '' : t === 5 ? liste(p + 1) : t === 6 ? fiche(p + 1, false) : [n(5), n(5)]; };
    const fiche = (p: number, id: string | false): Objet => { const o: Objet = id ? { id } : {}; for (let i = n(5); i >= 0; i--) o[`k${n(6)}`] = valeur(p); return o; };
    const liste = (p: number): Objet[] => { const sans = n(6) === 0; return Array.from({ length: n(5) }, () => fiche(p, sans && n(2) === 0 ? false : `i${n(7)}`)); };
    let gardes = 0;
    for (let tour = 0; tour < 300; tour++) {
      const avant = { ...fiche(0, false), company: fiche(1, false), clients: liste(1), documents: liste(1) } as Dossier, apres = { ...fiche(0, false), company: fiche(1, false), clients: liste(1), documents: liste(1) } as Dossier;
      const attendu = JSON.stringify(apres), tenus = new Map(avant.clients.filter((x) => x.id).map((x) => [x.id, x])), reuni = C.garderLesObjets(avant, apres);
      if (JSON.stringify(reuni) !== attendu) throw new Error(`tour ${tour} :\n${JSON.stringify(reuni)}\n${attendu}`);
      const vus = new Set<unknown>();
      if (apres.clients.every((x) => x.id)) for (const x of reuni.clients) if (!vus.has(x.id)) { vus.add(x.id); if (tenus.has(x.id)) { expect(x === tenus.get(x.id)).toBe(true); gardes++; } }
    }
    expect(gardes).toBeGreaterThan(60);
  });

  it('une valeur que la saisie ouverte n\'avait pas relue reprend celle de la réunion ; une valeur tapée reste ; deux réunions de suite aussi', () => {
    const anc = { ...dossier(), payrollSettings: { workedDays: 26, offDays: [0] } } as Dossier, ici = copie(anc), srv = copie(anc);
    Object.assign(trouver(anc.clients, 'c2'), { fax: '71 000 009' }); Object.assign(trouver(ici.clients, 'c2'), { fax: '71 000 009' });
    Object.assign(trouver(srv.clients, 'c2'), { city: 'Sfax', note: 'Rappeler mardi' });
    srv.company.phone = '71 999 999';
    srv.payrollSettings = { workedDays: 22, offDays: [0] };
    const m = C.mergeData(ici, auServeur(srv), anc), changes = C.changesParLaFusion(ici, m.data), data = C.garderLesObjets(ici, m.data);
    // (La société de cet essai est courte : la mise au format lui ajoute ses réglages, comme à l'ouverture.)
    expect(changes.filter((x) => x.liste !== 'company').map((x) => [x.liste, x.id, Object.keys(x.champs).sort()])).toEqual([['clients', 'c2', ['city', 'fax', 'note']], ['payrollSettings', '', ['workedDays']]]);
    // Une seconde réunion, pendant que la même fenêtre est ouverte.
    const plus = copie(data); trouver(plus.clients, 'c2').city = 'Gabès';
    const suite = [...changes, ...C.changesParLaFusion(data, plus)];
    C.garderLesObjets(data, plus);
    // La fenêtre montrait encore Sousse, son fax (que l'autre a retiré) et pas de note : elle écrit toutes ses cases, avec le téléphone qu'on vient de taper.
    Object.assign(trouver(data.clients, 'c2'), { phone: '72 222 222', city: 'Sousse', note: undefined, fax: '71 000 009' });
    // Et les réglages ouverts, le téléphone de la société d'avant ; ceux de la paie, un objet neuf, avec le jour de repos qu'on vient de choisir.
    data.company.phone = '71 000 000';
    data.payrollSettings = { workedDays: 26, offDays: [0, 6] };
    expect([C.reprendreLaFusion(data, suite), data.company.phone, data.payrollSettings]).toEqual([6, '71 999 999', { workedDays: 22, offDays: [0, 6] }]);
    expect(trouver(data.clients, 'c2')).toEqual({ id: 'c2', name: 'Atelier Lina', phone: '72 222 222', city: 'Gabès', note: 'Rappeler mardi' });
    // Une ville vraiment tapée, elle, reste.
    trouver(data.clients, 'c2').city = 'Tozeur';
    expect([C.reprendreLaFusion(data, suite), trouver(data.clients, 'c2').city]).toEqual([0, 'Tozeur']);
    // La fiche a disparu, ou rien n'a changé : rien à reprendre.
    data.clients = []; expect([C.reprendreLaFusion(data, suite), C.changesParLaFusion(data, copie(data))]).toEqual([0, []]);
  });

  it('un devis renuméroté par la réunion garde son numéro neuf quand sa page, restée ouverte, s\'enregistre', () => {
    const anc = dossier(), ici = copie(anc), srv = copie(anc);
    const devis = (id: string): Objet => ({ id, type: 'devis', number: 'DEV-2029-001', status: 'brouillon', date: '2029-04-05', clientId: 'c1', lines: [], payments: [] });
    ici.documents.push(devis('ici')); srv.documents.push(devis('srv'));
    const m = C.mergeData(ici, auServeur(srv), anc), changes = C.changesParLaFusion(ici, m.data), data = C.garderLesObjets(ici, m.data), neuf = String(trouver(data.documents, 'ici').number);
    expect([neuf, m.renumerotes.map((x) => x.apres)]).toEqual(['DEV-2029-002', ['DEV-2029-002']]);
    // La page du devis remplace la pièce par sa copie, prise avant la réunion.
    data.documents = data.documents.map((d) => (d.id === 'ici' ? { ...devis('ici'), subject: 'Chaudière' } : d));
    C.reprendreLaFusion(data, changes);
    expect([trouver(data.documents, 'ici').number, trouver(data.documents, 'ici').subject, trouver(data.documents, 'srv').number]).toEqual(['DEV-2029-002', 'Chaudière', 'DEV-2029-001']);
  });
});
