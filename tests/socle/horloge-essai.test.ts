// L'horloge de l'essai (1.390.225, 12/12/2026). Les agents de l'essai jouent des mois en quelques heures ; le serveur
// d'essai restait au jour vrai : l'exercice de l'année ne se clôturait pas avant le 1er janvier, et l'agent B s'arrêtait
// là. Sur un serveur qui a une boîte d'essai, l'horloge avance (jamais en arrière), avec le jeton de la boîte ; la base
// suit (`socle.aujourdhui()`), et aucune fonction de la base ne relit le jour sans elle. Sans boîte d'essai, la route
// n'existe pas.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const JETON_BOITE = 'boite-de-l-essai-des-tests-'.repeat(2);
const VraiDate = Date;

describe('l\'horloge de l\'essai', () => {
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await admin.query('delete from socle.horloge_essai');
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_BOITE_ESSAI: JETON_BOITE }), port: 0, livreurMs: 60_000 });
  }, 60_000);
  afterAll(async () => { await serveur?.arreter(); await admin.query('delete from socle.horloge_essai'); await admin.end(); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Obj };
  };
  // La boîte d'essai sait envoyer des e-mails : la première connexion demande le code reçu, lu dans la boîte.
  const entrer = async (email: string) => {
    const c = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } });
    if (c.corps.etat !== 'code') return String(c.corps.jeton);
    // Le code du téléphone : le téléphone, lui, vit au jour vrai ; le serveur le compare au jour vrai.
    if (c.corps.methode === 'application') {
      const code = codeTotp(depuisBase32(cles.get(email) ?? ''), VraiDate.now());
      return String((await api('POST', '/connexion/code', undefined, { defi: c.corps.defi, code })).corps.jeton);
    }
    const b = await (await fetch(`${serveur.adresse}/v1/essai/boite?a=${encodeURIComponent(email)}`, { headers: { 'x-boite-essai': JETON_BOITE } })).json() as Obj;
    const dernier = (b.messages as Obj[]).at(-1) ?? {};
    const code = /\d{6}/.exec(String(dernier.objet))?.[0] ?? '';
    return String((await api('POST', '/connexion/code', undefined, { defi: c.corps.defi, code })).corps.jeton);
  };
  const adresses = new Map<string, string>();
  const cles = new Map<string, string>();
  const personne = async (qui: string) => {
    const email = `${qui}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: qui, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = await entrer(email);
    const mis = await api('POST', '/moi/code', jeton, { methode: 'application' });
    cles.set(email, String(mis.corps.cle));
    adresses.set(jeton, email);
    return jeton;
  };
  const horloge = (jour: string, jeton = JETON_BOITE) => fetch(`${serveur.adresse}/v1/essai/horloge`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-boite-essai': jeton }, body: JSON.stringify({ jour }) });

  it('aucune fonction de la base ne relit le jour sans l\'horloge', async () => {
    const r = await admin.query(`select n.nspname || '.' || p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname not in ('pg_catalog', 'information_schema') and p.proname not in ('aujourdhui', 'decalage_jours')
        and (p.prosrc ~* 'now\\(\\)\\s*at\\s+time\\s+zone\\s+[^)]+\\)\\s*::\\s*date(?!\\s*\\+\\s*socle\\.decalage_jours)'
          or p.prosrc ~* '(now\\(\\)|current_timestamp|localtimestamp)\\s*::\\s*date'
          or p.prosrc ~* '\\mcurrent_date\\M(?!\\s*\\+\\s*socle\\.decalage_jours)')`);
    expect(r.rows.map((x) => x.f)).toEqual([]);
    // (1.390.226) Ni une valeur par défaut d'une colonne.
    const defauts = await admin.query(`select table_schema || '.' || table_name || '.' || column_name c from information_schema.columns
      where table_schema not in ('pg_catalog', 'information_schema') and column_default ~* '(current_date|now\\(\\)\\s*at\\s+time\\s+zone[^)]+\\)\\s*::\\s*date\\s*\\)?$)'`);
    expect(defauts.rows.map((x) => x.c)).toEqual([]);
    // (1.390.386, S8) Ni un instant de la caisse : le jour de sa session borne ce que son Z compte.
    const caisse = await admin.query(`select table_name || '.' || column_name c, column_default d from information_schema.columns
      where table_schema = 'caisse' and data_type = 'timestamp with time zone' and column_default is not null`);
    expect(caisse.rows.filter((x) => !String(x.d).includes('decalage_jours')).map((x) => x.c)).toEqual([]);
    expect(caisse.rows.map((x) => x.c)).toContain('session.ouverte_le');
    // Et elles l'emploient : la clôture, la validation d'une période, le mandat d'un cabinet.
    const emploient = await admin.query(`select p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.prosrc ~ 'socle\\.(aujourdhui|decalage_jours)\\(\\)' and p.proname in ('cloturer_exercice', 'valider', 'mes_entreprises') order by 1`);
    expect(emploient.rows.map((x) => x.f)).toEqual(['cloturer_exercice', 'mes_entreprises', 'valider']);
  });

  it('l\'exercice de l\'année se clôture quand l\'horloge a passé le 31 décembre ; elle ne recule pas, et sans le jeton rien ne bouge', async () => {
    const leila = await personne('leila');
    const cab = await api('POST', '/cabinets', leila, { nom: 'Cabinet Jlassi' });
    const nour = await personne('nour');
    const ent = String((await api('POST', '/entreprises-essai', nour)).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, nour, { codeCabinet: String(cab.corps.code), perimetre: ['comptabilite', 'declarations', 'paie'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.corps.id)}/mandats/${mandat}/accepter`, leila)).statut).toBe(200);
    const an = Number(new VraiDate().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }).slice(0, 4));
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, leila, { annee: an, ouverture: [] })).statut).toBe(201);
    const lu = await (await fetch(`${serveur.adresse}/v1/essai/horloge`)).json() as Obj;
    expect(lu.jours).toBe(0);
    // Au jour vrai, l'année n'est pas finie.
    const avant = await api('POST', `/entreprises/${ent}/compta/exercices/${an}/cloturer`, leila);
    expect(JSON.stringify(avant.corps)).toContain('n\'est pas fini');
    // Sans le jeton de la boîte, l'horloge n'existe pas.
    expect((await horloge(`${an + 1}-01-02`, 'x'.repeat(54))).status).toBe(404);
    const r = await horloge(`${an + 1}-01-02`);
    expect(r.status).toBe(200);
    const h = await r.json() as Obj;
    expect(h.jour).toBe(`${an + 1}-01-02`);
    expect(h.jours).toBeGreaterThan(0);
    // Le programme vit ce jour-là, et la base aussi.
    expect(new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })).toBe(`${an + 1}-01-02`);
    expect(new Date(0).getTime()).toBe(0);
    expect(new Date() instanceof VraiDate).toBe(true);
    // Trois semaines ont passé d'un coup : la session de Leila a expiré, elle se reconnecte.
    expect((await api('POST', `/entreprises/${ent}/compta/exercices/${an}/cloturer`, leila)).statut).toBe(401);
    const leila2 = await entrer(adresses.get(leila) ?? '');
    const clos = await api('POST', `/entreprises/${ent}/compta/exercices/${an}/cloturer`, leila2);
    // Une entreprise créée ce jour-là a son essai gratuit compté depuis le jour de l'horloge (1.390.226 : elle naissait en
    // lecture seule), et son premier jour sur SkanFact est celui-là.
    const nour2 = await entrer(adresses.get(nour) ?? '');
    const neuve = await api('POST', '/entreprises', nour2, { raisonSociale: 'Librairie Ennajah' });
    expect(neuve.statut, JSON.stringify(neuve.corps)).toBe(201);
    const ab = (await admin.query(`select a.essai_jusqu_au::text fin, e.debut_sur_skanfact::text debut from plateforme.abonnement a
      join socle.entreprise e on e.id = a.entreprise where a.entreprise = $1`, [String(neuve.corps.id)])).rows[0];
    expect(ab.debut).toBe(`${an + 1}-01-02`);
    const attendu = (await admin.query(`select ($1::date + (plateforme.regle_du_jour('essai', $1::date))[1])::text f`, [`${an + 1}-01-02`])).rows[0].f;
    expect(ab.fin).toBe(attendu);
    // (1.390.386, S8) Sa caisse s'ouvre ce jour-là aussi : le Z disait « ouverte le 23/12, fermée le 06/04 ».
    const boutique = `/entreprises/${String(neuve.corps.id)}`;
    expect((await api('POST', `${boutique}/dossier-v10`, nour2, { changements: [{ collection: 'accounts', cle: 'k', rang: 0, revision: null, contenu: { id: 'k', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: `${an + 1}-01-02` } }] })).statut).toBe(200);
    expect((await api('POST', `${boutique}/caisse/ouvrir`, nour2, { fond: '0' })).statut).toBe(200);
    const session = (await api('GET', `${boutique}/caisse`, nour2)).corps.session as Obj;
    expect(new VraiDate(String(session.ouverteLe)).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })).toBe(`${an + 1}-01-02`);
    expect(clos.statut, JSON.stringify(clos.corps)).toBe(200);
    expect(clos.corps.jusqua).toBe(`${an}-12-31`);
    // Elle ne recule pas.
    const recul = await horloge(`${an + 1}-01-01`);
    expect(recul.status).toBe(409);
    expect(await recul.json()).toMatchObject({ erreur: 'recul', jour: `${an + 1}-01-02` });
    expect((await admin.query('select jours from socle.horloge_essai')).rows[0].jours).toBe(h.jours);
  }, 60_000);
});

describe('sans boîte d\'essai', () => {
  it('l\'horloge n\'existe pas, et le jour reste le vrai', async () => {
    const s = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, livreurMs: 60_000 });
    try {
      expect((await fetch(`${s.adresse}/v1/essai/horloge`)).status).toBe(404);
      expect(Math.abs(Date.now() - VraiDate.now())).toBeLessThan(1000);
    } finally { await s.arreter(); }
  });
});

// (1.390.230) Le pas de l'horloge : un agent qui joue « comme un utilisateur, tous les jours » avance de quelques jours,
// pas d'un an. Au plus 3 jours d'un coup, et 15 minutes vraies entre deux pas.
describe('le pas de l\'horloge de l\'essai', () => {
  it('au plus trois jours d\'un coup, et pas deux pas de suite ; rester au même jour reste permis', async () => {
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    await admin.query('delete from socle.horloge_essai');
    const s = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_BOITE_ESSAI: JETON_BOITE, SKANFACT_HORLOGE_PAS: '3/15' }), port: 0, livreurMs: 60_000 });
    try {
      const jourDans = (n: number) => new VraiDate(VraiDate.now() + n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
      const avancer = async (n: number) => {
        const r = await fetch(`${s.adresse}/v1/essai/horloge`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-boite-essai': JETON_BOITE }, body: JSON.stringify({ jour: jourDans(n) }) });
        return { statut: r.status, corps: await r.json() as Obj };
      };
      expect(await avancer(4)).toEqual({ statut: 429, corps: { erreur: 'pas_trop_grand', auPlus: 3, jour: jourDans(0) } });
      expect((await avancer(3)).corps.jours).toBe(3);
      // Le pas suivant attend quinze minutes vraies ; redire le même jour ne bouge rien et passe.
      const tot = await avancer(4);
      expect([tot.statut, tot.corps.erreur, tot.corps.minutes]).toEqual([429, 'trop_tot', 15]);
      expect((await avancer(3)).statut).toBe(200);
      expect((await (await fetch(`${s.adresse}/v1/essai/horloge`)).json() as Obj).jours).toBe(3);
    } finally { await s.arreter(); await admin.query('delete from socle.horloge_essai'); await admin.end(); }
  });

  it('un pas mal écrit arrête le serveur au démarrage', () => {
    expect(() => lireConfiguration({ SKANFACT_BASE: 'postgres://x', SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_BOITE_ESSAI: JETON_BOITE, SKANFACT_HORLOGE_PAS: 'trois jours' })).toThrow(/SKANFACT_HORLOGE_PAS/);
  });
});
