// Le support, une boîte partagée (1.390.476 ; 0323 ; docs/support.md) :
//   - une demande se reporte à un jour : elle quitte la file et l'accueil, y revient ce jour-là même si notre mot était le dernier, et plus tôt si le client
//     réécrit ; un client qui attend notre réponse ne se fait pas oublier ;
//   - reportée du Support ou de l'accueil, c'est la même chose ;
//   - on la retrouve par son numéro, son client, ou un mot de la conversation, close comprise ;
//   - ce que l'équipe en a fait se lit sur elle, avec le pourquoi ; à côté, ce que ce client a demandé avant, et le mot épinglé sur sa fiche ;
//   - répondre peut clore la demande d'un seul geste, et une seule fois après une coupure ;
//   - quand quelqu'un quitte l'équipe, ou passe à la technique, ses demandes ouvertes changent de main au lieu de rester à son nom.
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { ranger as rangerAccueil } from '../../serveur/console/accueil.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { compter, etatDe, lireCherchees, lireCote, lireFaits, ranger, type LigneDemande } from '../../serveur/console/support.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const MDP = 'Un-bon-mot-de-passe', k = Date.now().toString(36);
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => new Date() };
let app: FastifyInstance;
type Obj = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj & { motif?: string } }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prenom: string) {
  const email = `partage-${prenom.normalize('NFD').replace(/\p{M}/gu, '')}-${k}@exemple.tn`, nom = `${prenom} Partage`;
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, nom, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const p = await personne(prenom), qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), Date.now()) });
  expect(c.corps.etat, JSON.stringify(c.corps)).toBe('connecte');
  return { ...p, console: String(c.corps.jeton) };
}
type Lue = { id: string; numero: number; sujet: string; suiviePar: string | null; extrait?: string | null; report: { au: string; par: string; motif: string } | null; etat: { etat: string; jusquAu?: string; heures?: number }; close: { motif: string } | null };
type Support = { ouvertes: Lue[]; comptes: { ouvertes: number; aRepondre: number }; cherchees: { q: string; n: number; lignes: Lue[] } | null; demande: Obj | null;
  faits: { quoi: string; qui: string; motif: string; suiviePar: string | null; au: string | null; de: string | null }[]; cote: { avant: { n: number; lignes: { sujet: string; closeLe: string | null }[] }; epingle: { texte: string } | null; telephone: string | null } };
type Accueil = { decider: { sorte: string; groupe: string; repere: string; mot?: string; demande?: { id: string } }[]; reportees: { repere: string; report: { au: string; par: string } }[] };
let direction: Awaited<ReturnType<typeof membre>>, support: typeof direction, technique: typeof direction, cliente: Awaited<ReturnType<typeof personne>>, ent = '';
const jour = aujourdhuiATunis(), dans = (n: number) => { const d = new Date(`${jour}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const lire = async (suite = '', jeton = support.console) => { const r = await appeler('GET', `/console/support${suite}`, jeton); expect(r.statut, JSON.stringify(r.corps).slice(0, 300)).toBe(200); return r.corps as unknown as Support; };
const laLigne = async (id: string) => (await lire(`?entreprise=${ent}`)).ouvertes.find((l) => l.id === id);
const accueil = async (jeton = support.console) => (await appeler('GET', '/console/accueil', jeton)).corps as unknown as Accueil;
const reporter = (id: string, au: string | null, motif?: string, jeton = support.console) => appeler('POST', `/console/support/demandes/${id}/reporter`, jeton, { au, ...(motif ? { motif } : {}) });
const ecrire = (id: string, cote: 'client' | 'equipe', texte: string, le = new Date()) => admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, $2, $3, $4, $5)', [id, cote, cote === 'client' ? cliente.id : support.id, texte, le]);
// Une demande de la cliente, écrite il y a `heures` heures ; `repondue`, notre mot est le dernier.
async function demande(sujet: string, heures: number, o: { repondue?: boolean; texte?: string } = {}) {
  const le = new Date(Date.now() - heures * 3_600_000);
  const id = String((await admin.query('insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le) values ($1, $2, \'application\', $3, $4) returning id', [ent, cliente.id, sujet, le])).rows[0].id);
  await ecrire(id, 'client', o.texte ?? 'Bonjour, ça ne marche pas.', le);
  if (o.repondue) await ecrire(id, 'equipe', 'Je regarde et je vous rappelle.', new Date(le.getTime() + 60_000));
  return id;
}
// Son jour arrive : le report recule, sans avancer l'horloge (elle fermerait les sessions de la console).
const sonJour = (id: string) => admin.query('update plateforme.demande_support set reportee_au = $2 where id = $1', [id, jour]);

beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
  direction = await membre('Skander', 'direction'); support = await membre('Nour', 'support'); technique = await membre('Anis', 'technique');
  cliente = await personne('Inès');
  ent = String((await appeler('POST', '/entreprises', cliente.jeton, { raisonSociale: `Clinique du Partage ${k}` })).corps.id);
}, 120_000);
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('reporter une demande', () => {
  it('elle quitte la file jusqu\'à son jour, où elle est à reprendre, avec le mot laissé ; « C\'est repris » la rend à ce qu\'elle était', async () => {
    const id = await demande('Le contrat à signer', 30, { repondue: true });
    expect((await laLigne(id))?.etat.etat).toBe('attend_client');
    expect((await reporter(id, dans(6), 'Je la rappelle : elle attend son comptable')).statut).toBe(200);
    expect(await laLigne(id)).toMatchObject({ report: { au: dans(6), par: support.nom, motif: 'Je la rappelle : elle attend son comptable' }, etat: { etat: 'reportee', jusquAu: dans(6) } });
    // L'accueil ne la dit pas à faire, mais la garde parmi les reportées, avec son jour et qui l'a reportée.
    let a = await accueil();
    expect(a.decider.filter((l) => l.demande?.id === id)).toEqual([]);
    expect(a.reportees.filter((l) => l.repere.endsWith(id))).toEqual([expect.objectContaining({ report: { au: dans(6), par: support.nom } })]);
    const avant = (await lire()).comptes.aRepondre;
    await sonJour(id);
    expect((await laLigne(id))?.etat.etat).toBe('a_reprendre');
    expect((await lire()).comptes.aRepondre).toBe(avant + 1);
    a = await accueil();
    expect(a.decider.filter((l) => l.demande?.id === id)).toEqual([expect.objectContaining({ sorte: 'a_reprendre', groupe: 'aujourdhui', mot: 'Je la rappelle : elle attend son comptable' })]);
    expect(a.reportees.some((l) => l.repere.endsWith(id))).toBe(false);
    expect((await reporter(id, null)).statut).toBe(200);
    expect(await laLigne(id)).toMatchObject({ report: null, etat: { etat: 'attend_client' } });
    // Reprise deux fois : refusé, et dit.
    expect((await reporter(id, null)).corps.motif).toBe('Cette demande n\'était pas reportée.');
  });

  it('un mot du client la fait revenir aussitôt ; notre réponse aussi met fin au report ; close, elle n\'attend plus aucun jour', async () => {
    const id = await demande('Le logo est flou', 40, { repondue: true });
    await reporter(id, dans(5));
    await ecrire(id, 'client', 'J\'ai retrouvé le fichier, je vous l\'envoie.');
    expect(await laLigne(id)).toMatchObject({ report: null, etat: { etat: 'a_repondre', heures: 0 } });
    await reporter(id, dans(1));
    expect((await laLigne(id))?.etat.etat).toBe('reportee');
    expect((await appeler('POST', `/console/support/demandes/${id}/repondre`, support.console, { texte: 'Merci, je m\'en occupe.', article: null })).statut).toBe(201);
    expect(await laLigne(id)).toMatchObject({ report: null, etat: { etat: 'attend_client' } });
    await reporter(id, dans(5));
    expect((await appeler('POST', `/console/support/demandes/${id}/clore`, support.console, { motif: 'logo remplacé' })).statut).toBe(200);
    expect((await appeler('POST', `/console/support/demandes/${id}/rouvrir`, support.console, { motif: 'il reste flou' })).statut).toBe(200);
    expect(await laLigne(id)).toMatchObject({ report: null });
  });

  it('un client qui attend notre réponse ne se fait pas oublier : à demain au plus ; urgente, on lui répond d\'abord ; et son attente ne repart pas de zéro', async () => {
    const id = await demande('La TVA de novembre', 5);
    expect((await reporter(id, dans(3))).corps.motif).toBe('Ce client attend ta réponse : écris-lui un mot, ou reporte sa demande à demain au plus.');
    expect((await reporter(id, dans(1))).statut).toBe(200);
    await sonJour(id);
    expect(await laLigne(id)).toMatchObject({ etat: { etat: 'nouvelle', heures: 5 } });
    const urgente = await demande('La caisse est arrêtée', 1);
    await appeler('POST', `/console/support/demandes/${urgente}/priorite`, support.console, { priorite: 'urgente', motif: 'plus de tickets' });
    expect((await reporter(urgente, dans(1))).corps.motif).toBe('Une demande urgente attend ta réponse : écris-lui un mot avant de la reporter.');
    // Le jour : demain au plus tôt, dans trente jours au plus ; la technique ne reporte rien.
    const repondue = await demande('Un export à refaire', 50, { repondue: true });
    for (const au of [jour, dans(31)]) expect((await reporter(repondue, au)).corps.motif, au).toBe('Une demande se reporte à demain au plus tôt, et dans trente jours au plus.');
    expect((await reporter(repondue, dans(30))).statut).toBe(200);
    expect((await reporter(repondue, dans(2), undefined, technique.console)).statut).toBe(403);
  });

  it('reportée depuis l\'accueil, elle l\'est au Support ; remise dans la liste d\'ici, elle y revient', async () => {
    const id = await demande('Quelle offre pour deux praticiens ?', 26);
    const repere = `support:${id}`;
    expect((await accueil()).decider.some((l) => l.repere === repere)).toBe(true);
    expect((await appeler('POST', '/console/taches/reporter', support.console, { repere, au: dans(1) })).statut).toBe(200);
    expect((await laLigne(id))?.etat.etat).toBe('reportee');
    let a = await accueil(direction.console);
    expect([a.decider.some((l) => l.demande?.id === id), a.reportees.some((l) => l.repere === `a_reprendre:${id}`)]).toEqual([false, true]);
    expect((await appeler('POST', '/console/taches/reporter', direction.console, { repere: `a_reprendre:${id}`, au: null })).statut).toBe(200);
    a = await accueil();
    expect([a.decider.some((l) => l.repere === repere), a.reportees.some((l) => l.repere.endsWith(id))]).toEqual([true, false]);
    // Confiée d'ici, elle est suivie par cette personne, comme sur sa page.
    await reporter(id, dans(1));
    await sonJour(id);
    expect((await laLigne(id))?.etat.etat).toBe('nouvelle');
  });
});

describe('retrouver une demande', () => {
  it('par son numéro, par son client, par un mot de la conversation, sans accents ; close comprise, après les ouvertes', async () => {
    const id = await demande(`Étiquettes ${k}`, 200, { texte: `L'imprimante Épson ${k} sort des étiquettes blanches.`, repondue: true });
    const autre = await demande(`Une autre question ${k}`, 100, { texte: 'Où trouver le relevé ?', repondue: true });
    await appeler('POST', `/console/support/demandes/${id}/clore`, support.console, { motif: 'rouleau à l\'envers' });
    const chercher = async (q: string) => { const c = (await lire(`?q=${encodeURIComponent(q)}`)).cherchees; return { n: c?.n, ids: c?.lignes.map((l) => l.id) }; };
    expect(await chercher(`epson ${k}`)).toEqual({ n: 1, ids: [id] });
    const numero = (await admin.query('select numero from plateforme.demande_support where id = $1', [id])).rows[0].numero as number;
    for (const q of [`S-${String(numero).padStart(4, '0')}`, String(numero)]) expect((await chercher(q)).ids, q).toContain(id);
    const duClient = await chercher(`clinique du partage ${k}`);
    expect(duClient.ids).toEqual(expect.arrayContaining([id, autre]));
    expect(duClient.ids?.indexOf(autre)).toBeLessThan(duClient.ids?.indexOf(id) ?? -1);
    // Tous les mots, pas l'un d'eux ; un mot que personne n'a écrit : rien, et l'écran sait ce qu'on cherchait.
    expect(await chercher(`epson releve ${k}`)).toEqual({ n: 0, ids: [] });
    expect((await lire('')).cherchees).toBeNull();
    // Ce qui s'est dit autour du mot : le message qui en a le plus, pas le premier venu.
    await ecrire(autre, 'equipe', `Le relevé de l'imprimante ${k} est dans Trésorerie, Banque.`);
    const lignes = (await lire(`?q=${encodeURIComponent(`releve imprimante ${k}`)}`)).cherchees?.lignes ?? [];
    expect(lignes.map((l) => [l.id, l.extrait])).toEqual([[autre, `Le relevé de l'imprimante ${k} est dans Trésorerie, Banque.`]]);
    expect((await appeler('GET', `/console/support?q=${k}`, technique.console)).statut).toBe(403);
  });
});

describe('ce que l\'équipe a fait, et ce qu\'on voit à côté', () => {
  it('qui la suit, sa priorité, reportée, close : dans l\'ordre, avec le pourquoi, et chacun de ceux qui répondent les lit tous', async () => {
    const id = await demande('Une histoire à suivre', 60, { repondue: true });
    await appeler('POST', `/console/support/demandes/${id}/suivre`, support.console, { membre: direction.id, motif: `un geste commercial ${k}` });
    await reporter(id, dans(4), 'Il revient de voyage', direction.console);
    await appeler('POST', `/console/support/demandes/${id}/clore`, direction.console, { motif: 'réglé au téléphone' });
    for (const jeton of [support.console, direction.console]) {
      const f = (await lire(`?demande=${id}`, jeton)).faits;
      expect(f.map((x) => [x.quoi, x.qui, x.motif])).toEqual([['confiee', support.nom, `un geste commercial ${k}`], ['reportee', direction.nom, 'Il revient de voyage'], ['clore', direction.nom, 'réglé au téléphone']]);
      expect([f[0]?.suiviePar, f[1]?.au]).toEqual([direction.nom, dans(4)]);
    }
  });

  it('prise ou confiée en un clic, sans rien écrire : la conversation ne prête aucun mot à personne, et le journal dit d\'où vient le geste', async () => {
    const id = await demande('Prise d\'un clic', 3);
    expect((await appeler('POST', `/console/support/demandes/${id}/suivre`, support.console, { membre: null })).statut).toBe(200);
    expect((await appeler('POST', `/console/support/demandes/${id}/suivre`, support.console, { membre: direction.id })).statut).toBe(200);
    await reporter(id, dans(1));
    const f = (await lire(`?demande=${id}`)).faits;
    expect(f.map((x) => [x.quoi, x.suiviePar, x.motif])).toEqual([['confiee', support.nom, ''], ['confiee', direction.nom, ''], ['reportee', null, '']]);
    expect((await laLigne(id))?.report?.motif).toBe('');
    const j = (await admin.query('select motif from plateforme.geste_console where apres ->> \'demande\' = $1 order by le, id', [id])).rows.map((x) => x.motif);
    expect(j).toEqual(['prise ou confiée depuis le support', 'prise ou confiée depuis le support', 'reportée']);
  });

  it('ce que le client a lu, jusqu\'où la demande se reporte, et nos réponses validées qui parlent de la même chose', async () => {
    const id = await demande(`Le cachet ${k}`, 2, { texte: `Comment ajouter le cachet${k} de l'entreprise sur mes devis ?` });
    const fiche = async (titre: string, texte: string) => {
      const f = String((await appeler('POST', '/console/support/documentation', support.console, { id: null, sorte: 'reponse', titre, texte })).corps.id);
      const lue = ((await appeler('GET', '/console/support/documentation', direction.console)).corps.fiches as { id: string; ecriteLe: string }[]).find((x) => x.id === f)?.ecriteLe;
      expect((await appeler('POST', `/console/support/documentation/${f}/valider`, direction.console, { lue })).statut, titre).toBe(200);
      return f;
    };
    const texte2 = await fiche(`Le tampon x${k}`, 'Il se pose sur tes devis, comme le logo de l\'entreprise.');
    const bonne = await fiche(`Ajouter le cachet${k}`, 'Dans Réglages, Documents : choisis l\'image.');
    // Un seul mot commun, perdu dans le texte (« entreprise ») : ce n'est pas la bonne réponse.
    await fiche(`Relancer un client x${k}`, 'Un message par client, au nom de l\'entreprise.');
    type Ouverte = { demande: { propositions: string[]; reportMax: string | null }; cote: { luLe: string | null } };
    let d = await lire(`?demande=${id}`) as unknown as Ouverte;
    expect([d.demande.propositions, d.demande.reportMax, d.cote.luLe]).toEqual([[bonne, texte2], dans(1), null]);
    await ecrire(id, 'equipe', 'C\'est dans Réglages, Documents.');
    await admin.query('update plateforme.demande_support set lu_le = now() where id = $1', [id]);
    d = await lire(`?demande=${id}`) as unknown as Ouverte;
    expect([d.demande.reportMax, typeof d.cote.luLe]).toEqual([dans(30), 'string']);
  });

  it('ce que ce client a demandé avant, le mot épinglé sur sa fiche ; le téléphone de la personne, si elle est propriétaire et l\'a vérifié', async () => {
    const id = await demande(`La dernière ${k}`, 1);
    await appeler('POST', `/console/entreprises/${ent}/epingle`, support.console, { texte: 'Appeler après 14 h.' });
    let c = (await lire(`?demande=${id}`)).cote;
    const autres = Number((await admin.query('select count(*) n from plateforme.demande_support where entreprise = $1 and id <> $2', [ent, id])).rows[0].n);
    expect([c.avant.n, c.avant.lignes.length, c.avant.lignes.some((l) => l.sujet.includes('La dernière'))]).toEqual([autres, 3, false]);
    expect([c.epingle?.texte, c.telephone]).toEqual(['Appeler après 14 h.', null]);
    await admin.query('update socle.utilisateur set telephone = \'+21621600105\', telephone_verifie_le = now() where id = $1', [cliente.id]);
    expect((await lire(`?demande=${id}`)).cote.telephone).toBe('+21621600105');
    await admin.query('update socle.membre set roles = \'{commercial}\' where entreprise = $1 and utilisateur = $2', [ent, cliente.id]);
    c = (await lire(`?demande=${id}`)).cote;
    await admin.query('update socle.membre set roles = \'{proprietaire}\' where entreprise = $1 and utilisateur = $2', [ent, cliente.id]);
    expect(c.telephone).toBeNull();
  });

  it('répondre et clore, d\'un seul geste ; renvoyée après une coupure, la même réponse ne clôt pas deux fois', async () => {
    const id = await demande('Une question vite réglée', 2), commande = randomUUID();
    const corps = { texte: 'C\'est dans Réglages, Documents.', article: null, commande, ensuite: 'clore' };
    expect((await appeler('POST', `/console/support/demandes/${id}/repondre`, support.console, corps)).statut).toBe(201);
    expect((await appeler('POST', `/console/support/demandes/${id}/repondre`, support.console, corps)).statut).toBe(201);
    const d = (await lire(`?demande=${id}`)).demande as { ligne: Lue; messages: unknown[]; etat: { etat: string } };
    expect([d.etat.etat, d.messages.length, d.ligne.close?.motif]).toEqual(['close', 2, 'réglée avec cette réponse']);
  });
});

describe('quelqu\'un quitte l\'équipe', () => {
  const faits = async (id: string) => (await lire(`?demande=${id}`)).faits.map((f) => [f.quoi, f.qui, f.de, f.suiviePar, f.motif]);
  const releves = async (qui: string) => (await admin.query('select motif, avant -> \'numeros\' numeros, apres ->> \'a\' a from plateforme.geste_console where geste = \'equipe.releve\' and membre = $1 order by le, id', [qui])).rows;
  const suivre = (id: string, qui: string) => appeler('POST', `/console/support/demandes/${id}/suivre`, support.console, { membre: qui });

  it('ses demandes ouvertes vont à qui la direction choisit, ses lignes de l\'accueil reviennent à tous ; la conversation le dit, sans dire pourquoi', async () => {
    const partant = await membre('Karim', 'support');
    const une = await demande('Suivie par Karim', 4), deux = await demande('Suivie aussi par Karim', 5, { repondue: true }), close = await demande('Close par Karim', 6), autre = await demande('Suivie par Nour', 7);
    for (const id of [une, deux, close]) await suivre(id, partant.id);
    await suivre(autre, support.id);
    await appeler('POST', `/console/support/demandes/${close}/clore`, partant.console, { motif: 'réglé' });
    await admin.query('insert into plateforme.console_tache (repere, confiee_a, confiee_par, confiee_le) values ($1, $2, $3, now())', [`essai:${ent}`, partant.id, support.id]);
    const equipe = async () => (await appeler('GET', '/console/equipe', direction.console)).corps.membres as unknown as { utilisateur: string; suit: number; actif: boolean }[];
    expect((await equipe()).find((m) => m.utilisateur === partant.id)?.suit).toBe(2);
    // À la technique, qui ne lit pas les clients : refusé, et rien n'a bougé.
    const r = await appeler('POST', `/console/equipe/${partant.id}/retirer`, direction.console, { motif: `fin de mission ${k}`, releve: technique.id });
    expect([r.statut, r.corps.motif]).toEqual([403, 'Une demande se confie à un membre de l\'équipe qui répond au support : la direction ou le support.']);
    expect((await equipe()).find((m) => m.utilisateur === partant.id)).toMatchObject({ actif: true, suit: 2 });
    expect((await appeler('POST', `/console/equipe/${partant.id}/retirer`, direction.console, { motif: `fin de mission ${k}`, releve: support.id })).statut).toBe(200);
    expect([(await laLigne(une))?.suiviePar, (await laLigne(deux))?.suiviePar, (await laLigne(autre))?.suiviePar]).toEqual([support.nom, support.nom, support.nom]);
    expect((await equipe()).find((m) => m.utilisateur === partant.id)).toMatchObject({ actif: false, suit: 0 });
    // La close reste à son nom : c'est son travail.
    expect((await admin.query('select suivie_par from plateforme.demande_support where id = $1', [close])).rows[0].suivie_par).toBe(partant.id);
    expect((await admin.query('select confiee_a, confiee_par, confiee_le from plateforme.console_tache where repere = $1', [`essai:${ent}`])).rows).toEqual([{ confiee_a: null, confiee_par: null, confiee_le: null }]);
    expect((await faits(une)).at(-1)).toEqual(['releve', direction.nom, partant.nom, support.nom, '']);
    expect((await faits(autre)).some((f) => f[0] === 'releve')).toBe(false);
    // Une seule ligne au journal pour le tout, avec son motif, que la direction lit.
    const numeros = (await admin.query('select numero from plateforme.demande_support where id = any($1) order by numero', [[une, deux]])).rows.map((x) => x.numero);
    expect(await releves(partant.id)).toEqual([{ motif: `fin de mission ${k}`, numeros, a: support.nom }]);
  });

  it('sans personne choisie, elles redeviennent à prendre ; passer à la technique fait de même, garder un rôle qui répond ne change rien', async () => {
    const m = await membre('Selma', 'support'), id = await demande('Suivie par Selma', 2);
    await suivre(id, m.id);
    expect((await appeler('PUT', `/console/equipe/${m.id}`, direction.console, { role: 'direction', motif: 'elle dirige aussi' })).statut).toBe(200);
    expect([(await laLigne(id))?.suiviePar, (await releves(m.id)).length]).toEqual([m.nom, 0]);
    expect((await appeler('PUT', `/console/equipe/${m.id}`, direction.console, { role: 'technique', motif: 'rejoint la technique' })).statut).toBe(200);
    expect((await laLigne(id))?.suiviePar).toBeNull();
    expect((await faits(id)).at(-1)).toEqual(['releve', direction.nom, m.nom, null, '']);
    // Elle ne suit plus rien : son départ n'écrit pas une seconde ligne.
    expect((await appeler('POST', `/console/equipe/${m.id}/retirer`, direction.console, { motif: 'départ' })).statut).toBe(200);
    expect(await releves(m.id)).toEqual([{ motif: 'rejoint la technique', numeros: [expect.any(Number)], a: null }]);
    expect((await appeler('POST', `/console/equipe/${m.id}/retirer`, support.console, { motif: 'départ' })).statut).toBe(403);
  });
});

// ── Pur ───────────────────────────────────────────────────────────────────────────────────────
describe('l\'état et le rang d\'une demande reportée', () => {
  const T = new Date('2026-12-28T10:00:00Z');
  const ligne = (o: Partial<LigneDemande>): LigneDemande => ({ id: 'd', numero: 1, sujet: 's', canal: 'application', ouverteLe: '2026-12-20T08:00:00Z', entreprise: { id: 'e', nom: 'E', essai: false, cabinet: false, test: false },
    demandeur: { id: 'p', nom: 'P' }, noteePar: null, suiviePar: null, suivieParId: null, priorite: 'normale', technique: null, dernierClientLe: '2026-12-20T08:00:00Z', dernierEquipeLe: '2026-12-21T08:00:00Z',
    dernierCote: 'equipe', attendClientLe: null, attendClientApresTechniqueLe: null, messages: 2, close: null, incident: null, correction: null, report: null, ...o });
  const report = (au: string) => ({ au, le: '2026-12-22T08:00:00Z', par: 'Nour', motif: 'je le rappelle' });

  it('jusqu\'à son jour au soir, à Tunis ; ce jour-là, à reprendre, ou à répondre si le client attend', () => {
    expect(etatDe(ligne({ report: report('2026-12-29') }), T)).toEqual({ etat: 'reportee', jusquAu: '2026-12-29', depuis: '2026-12-22T08:00:00Z' });
    // 23 h 30 le 28 à Londres : le 29 a commencé à Tunis.
    expect(etatDe(ligne({ report: report('2026-12-29') }), new Date('2026-12-28T23:30:00Z')).etat).toBe('a_reprendre');
    expect(etatDe(ligne({ report: report('2026-12-28'), dernierCote: 'client', attendClientLe: '2026-12-26T10:00:00Z' }), T)).toEqual({ etat: 'a_repondre', attendDepuis: '2026-12-26T10:00:00Z', heures: 48, sansReponse: true, avant: '2026-12-27T10:00:00.000Z' });
    expect(etatDe(ligne({ report: report('2026-12-28'), technique: { le: '2026-12-22T09:00:00Z', motif: 'x' } }), T).etat).toBe('a_reprendre');
  });

  it('à reprendre compte dans la file ; reportée, non : elle vient après tout ce qui est ouvert, la première à revenir d\'abord', () => {
    const l = [ligne({ id: 'loin', report: report('2027-01-10') }), ligne({ id: 'proche', report: report('2026-12-30') }), ligne({ id: 'client' }), ligne({ id: 'reprendre', report: report('2026-12-28') }),
      ligne({ id: 'nouvelle', dernierCote: 'client', dernierEquipeLe: null, attendClientLe: '2026-12-28T09:00:00Z' })];
    expect(ranger(l, T).map((x) => x.id)).toEqual(['nouvelle', 'reprendre', 'client', 'proche', 'loin']);
    expect(compter(l, T)).toEqual({ ouvertes: 5, aRepondre: 2, sansReponse: 0, attenteMax: 1 });
    // L'accueil garde les reportées à part, avec leur jour ; celle du jour n'y est plus.
    expect(rangerAccueil([], [], l, '2026-12-28').reportees.map((x) => [x.repere, x.report?.au])).toEqual([['a_reprendre:proche', '2026-12-30'], ['a_reprendre:loin', '2027-01-10']]);
  });

  it('une lecture illisible vaut « rien », jamais une ligne devinée', () => {
    expect(lireCherchees({ n: 'beaucoup', lignes: [{ id: 'x' }, null] })).toEqual({ n: 0, lignes: [] });
    expect(lireFaits([{ id: 'a', le: 'x', qui: 'N', geste: 'support.doc_ecrite' }, { id: 'b', geste: 'support.clore' }, null])).toEqual([]);
    expect(lireCote(null)).toEqual({ avant: { n: 0, lignes: [] }, epingle: null, telephone: null, luLe: null });
  });
});
