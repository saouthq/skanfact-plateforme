// (01/01/2027 ; docs/hors-ligne.md, H20) Le réseau est là et ne donne plus rien : ce qu'en fait le poste (plateforme/poste.js), à la seconde près, dans un bac à sable
// dont on avance l'horloge. Le parcours à la souris, devant le vrai serveur : tests/web/reseau-qui-se-tait-1390-516.test.ts. Ici, ce qui se compte :
//   - une demande attend tant que le serveur donne quelque chose, à elle ou à une autre ; passé sa patience sans un signe, la page fait comme sans réseau ;
//   - le silence une fois constaté ne se paie plus en entier, jusqu'à ce que le serveur réponde ;
//   - la page guette elle-même un retour que le navigateur ne voit pas, et prévient les écrans ;
//   - le bandeau ne demande pas de recharger ce qui se met à jour tout seul.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { lireEcran } from '../../commun/assemblage.ts';

const POSTE = lireEcran('plateforme/poste.js');
type Lecteur = { read: () => Promise<{ done: boolean; value?: Uint8Array }> };
type Poste = {
  sansSilence: <T>(demande: Promise<T>, patience: number, o?: { octets?: number; sinon?: () => Promise<unknown> }) => Promise<T>;
  lireTexte: (r: { body: { getReader: () => Lecteur } }) => Promise<string>;
  horsLigne: (o?: { copieLe?: number; suit?: boolean }) => void; enLigne: (serveur?: boolean) => void; sansReseau: () => boolean;
  etat: () => { hors: boolean; attente: number; texte: string }; attente: (n: number) => void; envoye: (n: number, conflits?: number) => void; aJour: (pris: boolean) => void;
  retenus: (n: number, suite: string, bouton: string, geste: () => void) => void; ouverture: (quoi: string) => void; sansCopie: (motif: string) => void; repond: () => Promise<boolean>;
};
type Element = { className: string; innerHTML: string; hidden: boolean; onclick?: () => void };
const SANS_FIN = new Promise<never>(() => {});

// `debutDeLaPage` : quand son premier octet est arrivé ; `note` : le silence noté par l'écran d'avant, il y a tant de millisecondes.
const monter = ({ debutDeLaPage = 80, note = null as number | null } = {}) => {
  let heure = Date.UTC(2027, 0, 4, 9), numero = 0;
  const debut = heure, minuteurs = new Map<number, { a: number; f: () => unknown }>();
  const t = { serveur: 'muet' as 'muet' | 'repond', demandes: [] as number[], evenements: [] as string[], onLine: true, cachee: false };
  const ecoutes: Record<string, ((e: unknown) => void)[]> = {}, boutons = new Map<string, { onclick?: () => void }>();
  const session = new Map<string, string>(note === null ? [] : [['skanfact.silence', String(heure - note)]]), local = new Map<string, string>();
  const range = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } });
  let bandeau: Element | null = null;
  const element = () => {
    const e = {
      id: '', className: '', hidden: false, offsetHeight: 30, textContent: '', innerHTML: '', setAttribute: () => undefined, appendChild: () => undefined, remove: () => undefined,
      classList: { contains: (c: string): boolean => e.className.split(' ').includes(c) }, insertAdjacentHTML: (_: string, x: string) => { e.innerHTML += x; },
      querySelector: () => ({ outerHTML: /<span>[\s\S]*?<\/span>/.exec(e.innerHTML)?.[0] ?? '' }),
    };
    return e;
  };
  const html = { style: { setProperty: () => undefined }, appendChild: (e: Element & { id: string }) => { if (e.id === 'poste-bandeau') bandeau = e; } };
  class Horloge extends Date { constructor(...x: [] | [number]) { super(...(x.length ? x : [heure]) as [number]); } static override now() { return heure; } }
  const bac = vm.createContext({
    Date: Horloge, Event, CustomEvent, AbortController, TextDecoder, TextEncoder, console,
    setTimeout: (f: (...x: unknown[]) => unknown, ms: number, ...x: unknown[]) => { minuteurs.set(++numero, { a: heure + ms, f: () => f(...x) }); return numero; }, clearTimeout: (n: number) => { minuteurs.delete(n); },
    location: { search: '' }, localStorage: range(local), sessionStorage: range(session), performance: { getEntriesByType: () => [{ responseStart: debutDeLaPage }] },
    navigator: { get onLine() { return t.onLine; } },
    document: {
      get hidden() { return t.cachee; }, head: { appendChild: () => undefined }, documentElement: html, createElement: element, querySelector: () => null,
      getElementById: (id: string) => { if (!bandeau?.innerHTML.includes(`id="${id}"`)) return null; if (!boutons.has(id)) boutons.set(id, {}); return boutons.get(id); },
    },
    addEventListener: (nom: string, f: (e: unknown) => void) => { (ecoutes[nom] ??= []).push(f); },
    dispatchEvent: (e: Event) => { if (e.type !== 'skanposte') t.evenements.push(e.type); (ecoutes[e.type] ?? []).forEach((f) => { f(e); }); },
    fetch: (adresse: string, o: { signal: AbortSignal }) => new Promise((ok, non) => {
      if (adresse !== '/v1/connexion/options') { non(new Error(adresse)); return; }
      t.demandes.push(Math.round((heure - debut) / 1000));
      if (t.serveur === 'repond') ok({ ok: true }); else o.signal.addEventListener('abort', () => { non(new Error('abandonnée')); });
    }),
  });
  bac.window = bac;
  vm.runInContext(POSTE, bac);
  const poste = bac.SkanPoste as Poste;
  const souffler = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  // Le temps passe : chaque minuteur sonne à son heure, et ce qu'il provoque se fait avant le suivant.
  const avancer = async (ms: number) => {
    const fin = heure + ms;
    for (;;) {
      await souffler();
      const suivant = [...minuteurs].filter(([, m]) => m.a <= fin).sort((x, y) => x[1].a - y[1].a || x[0] - y[0])[0];
      if (!suivant) break;
      minuteurs.delete(suivant[0]);
      heure = Math.max(heure, suivant[1].a);
      suivant[1].f();
    }
    heure = fin;
    await souffler();
  };
  // Une demande : « attend », ce qu'elle a rendu, ou « hors ligne ».
  const suivre = (d: Promise<unknown>) => { const s = { etat: 'attend' }; d.then((x) => { s.etat = String(x); }, (e: { horsLigne?: boolean }) => { s.etat = e.horsLigne ? 'hors ligne' : 'refusée'; }); return s; };
  // Ce que le navigateur dit de lui-même.
  const navigateurDit = (nom: 'online' | 'offline') => { t.onLine = nom === 'online'; (ecoutes[nom] ?? []).forEach((f) => { f(new Event(nom)); }); };
  return { ...t, t, poste, navigateurDit, avancer, suivre, note: () => session.get('skanfact.silence') ?? null, clic: (id: string) => boutons.get(id)?.onclick?.(), lu: () => (bandeau && !bandeau.hidden ? bandeau.innerHTML.replace(/<button[^>]*>([^<]*)<\/button>/g, ' [$1]').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).trim() : '') };
};

describe('un réseau qui se tait, à la seconde près', () => {
  it('douze secondes sans rien du serveur, et la page fait comme sans réseau ; un morceau reçu, même par une autre demande, repousse d\'autant', async () => {
    const m = monter(), seule = m.suivre(m.poste.sansSilence(SANS_FIN, 12_000));
    await m.avancer(11_900);
    expect([seule.etat, m.poste.etat().hors]).toEqual(['attend', false]);
    await m.avancer(200);
    expect([seule.etat, m.poste.etat().hors, m.poste.sansReseau()]).toEqual(['hors ligne', true, true]);

    // Un gros dossier qui arrive par morceaux, un toutes les cinq secondes : ni lui, ni l'enregistrement parti pendant ce temps ne passent pour un silence.
    const n = monter();
    let rendre: (x: { done: boolean; value?: Uint8Array }) => void = () => undefined;
    const gros = n.suivre(n.poste.sansSilence(n.poste.lireTexte({ body: { getReader: () => ({ read: () => new Promise((ok) => { rendre = ok; }) }) } }), 8_000)), envoi = n.suivre(n.poste.sansSilence(SANS_FIN, 12_000));
    for (let i = 0; i < 6; i++) { await n.avancer(5_000); rendre({ done: false, value: new TextEncoder().encode('é') }); }
    await n.avancer(1_000);
    expect([gros.etat, envoi.etat]).toEqual(['attend', 'attend']);
    rendre({ done: true });
    await n.avancer(0);
    expect([gros.etat, n.poste.etat().hors]).toEqual(['éééééé', false]);
    await n.avancer(11_100);
    expect(envoi.etat).toBe('hors ligne');
  });

  it('un serveur interrogé qui se tait met la page hors ligne ; quand il répond, elle ne l\'est plus', async () => {
    const m = monter(), muet = m.suivre(m.poste.repond());
    await m.avancer(4_100);
    expect([muet.etat, m.poste.etat().hors, m.t.evenements]).toEqual(['false', true, ['offline']]);
    m.t.serveur = 'repond';
    const la = m.suivre(m.poste.repond());
    await m.avancer(0);
    expect([la.etat, m.poste.etat().hors, m.t.evenements]).toEqual(['true', false, ['offline', 'online']]);
  });

  it('ce qui part pèse son temps : dix kilo-octets la seconde', async () => {
    const m = monter(), lourd = m.suivre(m.poste.sansSilence(SANS_FIN, 12_000, { octets: 30_000 }));
    await m.avancer(14_900);
    expect(lourd.etat).toBe('attend');
    await m.avancer(200);
    expect(lourd.etat).toBe('hors ligne');
  });

  it('le silence une fois constaté, quatre secondes suffisent, deux si l\'appareil a de quoi répondre, jusqu\'à ce que le serveur réponde', async () => {
    const m = monter(), apres = async (ms: number, sinon?: () => Promise<unknown>) => { const s = m.suivre(m.poste.sansSilence(SANS_FIN, 12_000, sinon ? { sinon } : {})); await m.avancer(ms - 100); const avant = s.etat; await m.avancer(200); return [avant, s.etat]; };
    expect(await apres(12_000)).toEqual(['attend', 'hors ligne']);
    expect(await apres(4_000)).toEqual(['attend', 'hors ligne']);
    expect(await apres(2_000, async () => 'la copie')).toEqual(['attend', 'hors ligne']);
    m.poste.enLigne();
    expect(m.poste.etat().hors).toBe(false);
    expect(await apres(12_000)).toEqual(['attend', 'hors ligne']);
  });

  it('une page qui a tardé elle-même, ou l\'entrée qui l\'a noté, a déjà constaté ce silence ; une vieille note ne dit plus rien', async () => {
    const quand = async (o: Parameters<typeof monter>[0]) => { const m = monter(o), s = m.suivre(m.poste.sansSilence(SANS_FIN, 12_000)); let n = 0; while (s.etat === 'attend' && n < 20) { await m.avancer(1_000); n++; } return n; };
    expect([await quand({}), await quand({ debutDeLaPage: 5_020 }), await quand({ note: 2_000 }), await quand({ note: 90_000 })]).toEqual([12, 4, 4, 12]);
    // Le serveur répond : la note s'efface, et la page suivante lui laisse tout son temps.
    const m = monter({ note: 2_000 });
    m.poste.enLigne();
    expect(m.note()).toBe(null);
  });

  it('ce que l\'appareil n\'a jamais lu attend toujours ; pendant une ouverture, le voile le dit déjà', async () => {
    const m = monter(), d = m.suivre(m.poste.sansSilence(SANS_FIN, 8_000, { sinon: async () => null }));
    await m.avancer(60_000);
    expect([d.etat, m.poste.etat().hors]).toEqual(['attend', true]);
    const n = monter();
    n.poste.ouverture('ton cabinet');
    const e = n.suivre(n.poste.sansSilence(SANS_FIN, 8_000, { sinon: async () => null }));
    await n.avancer(60_000);
    expect([e.etat, n.poste.etat().hors]).toEqual(['attend', false]);
  });
});

describe('le retour, que le navigateur ne voit pas', () => {
  it('la page le guette trois secondes après, puis toutes les dix ; rangée, elle ne demande rien', async () => {
    const m = monter();
    m.poste.horsLigne();
    await m.avancer(30_000);
    expect(m.t.demandes).toEqual([3, 17]);   // trois secondes ; puis dix après que la précédente a été abandonnée, au bout de quatre
    m.t.cachee = true;
    await m.avancer(60_000);
    expect(m.t.demandes).toEqual([3, 17]);
    m.t.cachee = false; m.t.serveur = 'repond';
    await m.avancer(10_000);
    expect([m.t.demandes.length, m.poste.etat().hors, m.t.evenements]).toEqual([3, false, ['offline', 'online']]);
    // Revenue, elle ne demande plus rien.
    await m.avancer(60_000);
    expect(m.t.demandes.length).toBe(3);
  });

  it('chaque coupure a son propre guet', async () => {
    const m = monter();
    m.poste.horsLigne();
    await m.avancer(1_000);
    m.poste.enLigne();
    await m.avancer(1_000);
    m.poste.horsLigne();
    await m.avancer(2_500);
    expect(m.t.demandes).toEqual([]);
    await m.avancer(1_000);
    expect(m.t.demandes).toEqual([5]);
    // Une page close par sa raison (rien de gardé ici) ne guette plus rien, et rien ne recouvre cette raison.
    const n = monter();
    n.poste.horsLigne();
    n.poste.sansCopie('Rien n\'est gardé sur ce poste.');
    await n.avancer(30_000);
    expect(n.t.demandes).toEqual([]);
    n.t.serveur = 'repond';
    await n.poste.repond();
    n.poste.retenus(1, '', 'Voir', () => undefined);
    expect([n.lu(), n.t.evenements]).toEqual(['Rien n\'est gardé sur ce poste. [Réessayer]', ['offline']]);
  });

  it('les écrans l\'apprennent une fois ; quand le navigateur le dit lui-même, rien ne se répète', async () => {
    const m = monter();
    m.poste.horsLigne(); m.poste.horsLigne();
    expect(m.t.evenements).toEqual(['offline']);
    m.poste.enLigne();
    expect(m.t.evenements).toEqual(['offline', 'online']);
    const n = monter();
    n.navigateurDit('offline');
    expect(n.poste.etat().hors).toBe(true);
    await n.avancer(30_000);
    expect(n.t.demandes).toEqual([]);   // il dira lui-même que le réseau revient, et la page le croit aussitôt
    n.navigateurDit('online');
    expect([n.t.evenements, n.poste.etat().hors]).toEqual([[], false]);
    // Demandé quand tout va bien (avant d'émettre une facture), le serveur répond, et rien ne s'annonce.
    n.t.serveur = 'repond';
    expect([await n.poste.repond(), n.t.evenements]).toEqual([true, []]);
  });
});

describe('ce que le bandeau en dit', () => {
  it('ouverte sur la copie, la page prend le reste toute seule : rien à recharger, et le bandeau s\'en va', async () => {
    const m = monter();
    m.poste.horsLigne({ copieLe: Date.UTC(2027, 0, 4, 8), suit: true });
    expect(m.lu()).toContain('Tu consultes la copie de ce poste');
    m.poste.enLigne();
    expect(m.lu()).toBe('');
    // Une fois à jour, une autre coupure ne parle plus de la copie.
    m.poste.aJour(true);
    m.poste.horsLigne();
    expect(m.lu()).toContain('Ce que tu vois reste à l\'écran.');

    const n = monter();
    n.poste.horsLigne({ copieLe: Date.UTC(2027, 0, 4, 8), suit: true });
    n.poste.attente(1);
    n.poste.enLigne();
    expect(n.lu()).toBe('Le réseau est revenu : ton changement part…');
    n.poste.envoye(1);
    expect(n.lu()).toBe('Le réseau est revenu : ton changement fait hors ligne est enregistré.');
    await n.avancer(8_100);
    expect(n.lu()).toBe('');
  });

  it('si le serveur ne sait pas compléter cette copie-là, la page propose de recharger, à la suite de ce qu\'elle vient de dire', async () => {
    const m = monter();
    m.poste.horsLigne({ copieLe: Date.UTC(2027, 0, 4, 8), suit: true });
    m.poste.enLigne();
    m.poste.aJour(false);
    expect(m.lu()).toBe('Le réseau est revenu. Recharge pour voir ce que les autres ont fait depuis ta copie. [Recharger]');
    const n = monter();
    n.poste.horsLigne({ copieLe: Date.UTC(2027, 0, 4, 8), suit: true });
    n.poste.attente(1);
    n.poste.enLigne();
    n.poste.envoye(1);
    n.poste.aJour(false);
    await n.avancer(20_000);
    expect(n.lu()).toBe('Le réseau est revenu : ton changement fait hors ligne est enregistré. [Recharger]');
  });

  it('ce que le serveur n\'a pas pris se dit après ce qui est passé, et pas tant que le réseau manque', () => {
    const m = monter(), gestes: string[] = [];
    m.poste.horsLigne();
    m.poste.attente(2);
    m.poste.retenus(1, '', 'Voir', () => undefined);
    expect(m.lu()).toMatch(/^Hors ligne depuis/);
    m.poste.enLigne();
    m.poste.envoye(1);
    m.poste.retenus(1, '', 'Voir', () => { gestes.push('voir'); });
    expect(m.lu()).toBe('Le réseau est revenu : ton changement fait hors ligne est enregistré.Un changement fait hors ligne n\'est pas enregistré. Il reste gardé sur ce poste. [Voir]');
    // Redit à l'essai suivant, il ne s'ajoute pas à lui-même.
    m.poste.retenus(1, '', 'Voir', () => { gestes.push('voir'); });
    m.poste.retenus(1, '', 'Voir', () => { gestes.push('voir'); });
    expect(m.lu()).toBe('Un changement fait hors ligne n\'est pas enregistré. Il reste gardé sur ce poste. [Voir]');
    m.clic('poste-retenus');
    expect([gestes, m.lu()]).toEqual([['voir'], '']);
    // « … part… » ne se garde pas à côté d'un refus.
    const n = monter();
    n.poste.horsLigne();
    n.poste.attente(1);
    n.poste.enLigne();
    n.poste.retenus(2, ', et partiront tout seuls', 'Réessayer', () => undefined);
    expect(n.lu()).toBe('2 changements faits hors ligne ne sont pas enregistrés. Ils restent gardés sur ce poste, et partiront tout seuls. [Réessayer]');
  });
});
