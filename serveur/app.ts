// Le serveur web (Fastify). Une seule règle pour toutes les routes (03 D2) :
//   - chaque route DÉCLARE son geste ; une route sans geste, ou avec un geste inconnu, fait échouer
//     le démarrage ;
//   - une route qui porte sur une entreprise passe par la porte avant de travailler ;
//   - le travail se fait dans `enTantQue`, au nom de la personne connectée ;
//   - un refus dit ce qui est refusé, pourquoi, et le bouton qui débloque (motif, qui, bouton).

import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest, type FastifyServerOptions } from 'fastify';
import { z, type ZodType } from 'zod';
import { langueDe, motif, rendre, rendreTout, t, type Langue } from '../textes/index.ts';
import { brancherFermeture } from './fermeture.ts';
import { ecritPendantLectureSeule, lireLectureSeule, refusLectureSeule } from './lecture-seule.ts';
import { refusVersionMinimale } from './version-minimale.ts';
import { reglerLesLimites } from './reglages-distants.ts';
import { refusAdresseConsole } from './adresses-console.ts';
import { auNomDe, pendantLIntervention, enTantQue, type Transaction } from './base.ts';
import { boutonDuRefus, champDuRefus, noterPanne, texteDuRefus } from './erreurs.ts';
import { cleValable } from './cles.ts';
import { Limiteur, LIMITES_PAR_ADRESSE } from './limites.ts';
import { finDIntervention, jetonDUnAppareilRetire, quiEst, remisParCeJeton, type Contexte, type Qui } from './connexion.ts';
import { choisirEncodage, compresser, compressible, SEUIL_COMPRESSION } from './compression.ts';
import { GESTES, GESTES_PERSONNELS } from './porte/gestes.ts';
import { peut } from './porte/porte.ts';
import { noterActivite } from './activite.ts';
import { brancherAbonnement } from './abonnement/condition.ts';
import { GESTES_CONSOLE } from './console/gestes.ts';
import { quiEstConsole } from './console/connexion.ts';
import { nomDuChamp, raison } from './validation.ts';
import type { Collecte } from './service/collecte.ts';

export type Requete<C> = { corps: C; params: Record<string, string>; query: Record<string, string>; qui: Qui | null; requete: FastifyRequest };

export type Route<C = unknown> = {
  methode: 'GET' | 'POST' | 'PUT' | 'DELETE';
  chemin: string;
  // Le geste : un geste d'entreprise (le chemin contient alors :entreprise), un geste personnel,
  // ou « public » (inscription, connexion).
  geste: string;
  corps?: ZodType<C>;
  // Le travail. Pour un geste d'entreprise ou personnel, `tx` est une transaction au nom de la
  // personne ; pour un geste public, il n'y a pas de transaction (le travail ouvre les siennes).
  // (B13) Un travail qui n'en demande pas (`traiter` sans `tx`) ouvre les siennes aussi : celle où la porte a vérifié ses
  // droits se ferme avant lui. Une demande ne tient qu'une connexion à la base à la fois.
  // `apres` (0124, l'audit C07) : ce qui ne se fait qu'une fois la transaction validée (un e-mail qui ne doit partir que
  // pour ce que la base a gardé) ; ce qu'il rend s'ajoute à la réponse.
  // `ensuite` (1.276.0, l'audit G11) : ce qui attend dehors (l'IA, un relais d'e-mails) se fait une fois la
  // transaction close, sans garder de connexion ; les droits de la personne sont revus dans une transaction neuve avant
  // que sa réponse parte (retirés pendant l'attente, elle ne reçoit rien). Ce qu'il rend remplace la réponse.
  traiter: (r: Requete<C>, tx: Transaction | null) => Promise<{ statut?: number; corps: unknown; apres?: () => Promise<Record<string, unknown>>; ensuite?: () => Promise<{ statut?: number; corps: unknown }> }>;
  // La lecture sensible d'UN objet (03 D10) : son type, et le paramètre du chemin qui le nomme. La
  // trace de la lecture dit alors quel objet a été lu, pas seulement qu'on a lu.
  objetLu?: { type: string; param: string };
  // La taille permise du corps, en octets, quand ce n'est pas celle de Fastify (1 Mo) : un livre d'un
  // exercice entier se reprend en une fois (brique 62).
  limiteCorps?: number;
  // Toutes les lectures du travail voient la base au même instant (enTantQue, `instantane`) : l'export complet.
  instantane?: true;
  // Une clé de l'API n'y entre jamais, quel que soit son geste : la route sert l'interface (le dossier v10), et un
  // logiciel branché passe par les routes de chaque module.
  sansCle?: true;
};

export class RouteSansGeste extends Error {}

// Les adresses de l'API portent leur version (14 § 2.5) : une intégration écrite pour /v1 ne casse
// pas le jour où /v2 existe.
export const VERSION = '/v1';

const PERSONNELS = new Set<string>(GESTES_PERSONNELS);

function verifierDeclaration(r: Route<never>) {
  if (!r.geste) throw new RouteSansGeste(`la route ${r.methode} ${r.chemin} ne déclare aucun geste (03 D2)`);
  const deLaConsole = GESTES_CONSOLE.has(r.geste);
  const connu = GESTES.has(r.geste) || PERSONNELS.has(r.geste) || deLaConsole;
  if (!connu) throw new RouteSansGeste(`la route ${r.methode} ${r.chemin} déclare un geste inconnu : ${r.geste}`);
  const parEntreprise = GESTES.has(r.geste);
  if (parEntreprise !== r.chemin.includes(':entreprise')) {
    throw new RouteSansGeste(`la route ${r.methode} ${r.chemin} : un geste d'entreprise porte :entreprise dans son chemin, et lui seul`);
  }
  // La console vit sous /console/ (docs/console.md), et rien d'autre n'y vit, sinon son entrée et le lien d'une invitation
  // dans l'équipe (publics, C41).
  const sousConsole = r.chemin.startsWith('/console/');
  if (deLaConsole !== sousConsole && !(r.geste === 'public' && (r.chemin.startsWith('/console/connexion') || r.chemin.startsWith('/console/invitation/')))) {
    throw new RouteSansGeste(`la route ${r.methode} ${r.chemin} : un geste de la console vit sous /console/, et lui seul`);
  }
}

// Les refus de la base (socle.refus) et du serveur (serveur/erreurs.ts) arrivent avec le code 42501 :
// on les rend dans la langue du lecteur, avec le bouton qui débloque s'il y en a un.
// La suite d'une route, une fois sa transaction validée : ce qu'elle rend s'ajoute à la réponse.
async function avecLaSuite(res: { corps: unknown; apres?: () => Promise<Record<string, unknown>> }): Promise<unknown> {
  if (!res.apres) return res.corps;
  return { ...(res.corps as Record<string, unknown>), ...await res.apres() };
}

function erreurVersReponse(e: unknown, reponse: FastifyReply, langue: Langue) {
  const err = e as { code?: string; message?: string; bouton?: string | null; texte?: unknown };
  const envoyer = (statut: number, corps: unknown) => reponse.code(statut).send(rendreTout(corps, langue));
  if (err.code === '42501') {
    // Un refus qui tient à un champ le nomme (E5) : l'écran marque ce champ.
    const texte = texteDuRefus(err);
    const champ = champDuRefus(texte);
    return envoyer(403, { motif: texte, qui: [], bouton: err.bouton ?? boutonDuRefus(texte), ...(champ ? { champ } : {}) });
  }
  if (err.code === 'introuvable') return envoyer(404, { motif: motif('commun.introuvable') });
  // Changé ailleurs entre-temps (01 R15) : du serveur (Perimee), ou de la base (errcode SK409).
  if (err.code === 'perimee' || err.code === 'SK409') return envoyer(409, { motif: texteDuRefus(err), bouton: 'recharger' });
  return panne(e, reponse, langue);
}

// Ce qui n'a pas pu se faire de notre côté, noté au journal : une panne (500), ou trop de monde d'un coup (503, B13 : aucune connexion à la base ne s'est libérée à
// temps). Partout la même réponse : l'attente commence souvent avant la route, à la lecture de la session.
function panne(e: unknown, reponse: FastifyReply, langue: Langue) {
  noterPanne(`${reponse.request.method} ${reponse.request.routeOptions.url ?? '(sans route)'}`, e);
  const occupee = (e as { code?: string } | null)?.code === 'base_occupee';
  return reponse.code(occupee ? 503 : 500).send(rendreTout({ motif: motif(occupee ? 'commun.serveur_occupe' : 'commun.erreur_serveur') }, langue));
}

// La description des routes au format OpenAPI (14 § 2.5) : le chemin, le geste et ce qu'il fait
// (au catalogue), le corps attendu (tiré des mêmes vérifications que celles du serveur).
export function documentation(routes: Route<never>[]) {
  const chemins: Record<string, Record<string, unknown>> = {};
  // La console n'est pas l'API des partenaires : ses routes ne se décrivent pas ici (docs/console.md).
  for (const r of routes.filter((x) => !x.chemin.startsWith('/console/'))) {
    const chemin = VERSION + r.chemin.replace(/:([a-z_]+)/g, '{$1}');
    const resume = GESTES.has(r.geste) ? t(`geste.${r.geste}`) : t(r.geste === 'public' ? 'doc.public' : 'doc.personnel');
    chemins[chemin] = {
      ...chemins[chemin],
      [r.methode.toLowerCase()]: {
        summary: rendre(resume, 'fr'),
        'x-geste': r.geste,
        parameters: [...r.chemin.matchAll(/:([a-z_]+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } })),
        ...(r.corps ? { requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(r.corps, { unrepresentable: 'any' }) } } } } : {}),
        security: r.geste === 'public' ? [] : [{ jeton: [] }],
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'SkanFact', version: VERSION.slice(2) },
    components: { securitySchemes: { jeton: { type: 'http', scheme: 'bearer', description: rendre(t('doc.jeton'), 'fr') } } },
    paths: chemins,
  };
}

// Les méthodes que les routes déclarent (Route.methode) : la tête d'une lecture (HEAD), que Fastify ajoute seul, ne se
// mesure pas.
const METHODES_MESUREES = new Set(['GET', 'POST', 'PUT', 'DELETE']);

// Les adresses de la machine elle-même.
const MACHINE = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
// « 20/10/2026 à 14:05 », à Tunis : la fin d'un blocage, dite à qui l'entrée est fermée (0143).
const quandATunis = (d: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} à ${p.hour}:${p.minute}`;
};

// `proxy` : combien de relais de confiance (le frontal) se tiennent devant le serveur. L'adresse de l'appelant se lit
// alors dans ce qu'ils ajoutent (X-Forwarded-For) ; sans relais déclaré, elle ne s'y lit jamais : n'importe qui
// pourrait y écrire l'adresse de son choix, et passer la limite par adresse.
// `collecte` : les mesures du service (serveur/service/collecte.ts) ; sans elle, rien ne se mesure (un test).
export function creerApp(ctx: Contexte, routes: Route<never>[], options: { limiteur?: Limiteur; limiteurPublic?: Limiteur; proxy?: number; collecte?: Collecte } = {}): FastifyInstance {
  // Le démarrage échoue AVANT d'écouter si une seule route est mal déclarée.
  for (const r of routes) verifierDeclaration(r);
  // La lecture seule d'un abonnement (docs/abonnement.md) : la porte de tout serveur la porte, une fois.
  brancherAbonnement();

  // (Les `proxy` premiers relais en partant du serveur sont de confiance ; l'adresse lue est celle d'avant eux.)
  const relais = options.proxy ?? 0;
  const reglages: FastifyServerOptions = { logger: false, trustProxy: (_adresse: string, rang: number) => rang < relais };
  const app = Fastify(reglages);
  const limiteur = options.limiteur ?? new Limiteur();
  const limiteurPublic = options.limiteurPublic ?? new Limiteur(LIMITES_PAR_ADRESSE);
  // (1.390.450) Le caractère nul n'a pas de sens dans un texte et la base le refuse : une désignation copiée d'un tableur qui
  // en portait un faisait échouer tout l'enregistrement. Il se retire à l'entrée ; « \\u0000 » écrit en toutes lettres reste.
  const lireJson = app.getDefaultJsonParser('error', 'error');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (requete, corps, fini) => {
    const texte = String(corps);
    lireJson(requete, texte.includes('\\u0000') ? texte.replace(/\\(?:u0000|[^])/g, (x) => (x === '\\u0000' ? '' : x)) : texte, fini);
  });
  // Un entier de 64 bits (un rang, un compteur) sort en texte : un nombre JSON au-delà de 2^53
  // perdrait ses derniers chiffres chez celui qui le lit. L'argent, lui, sort toujours en texte
  // décimal (versTexte), jamais en unités brutes.
  app.setReplySerializer((corps) => JSON.stringify(corps, (_cle, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)));
  // (1.107.0) L'application fermée aux clients pendant une maintenance (serveur/fermeture.ts) : la console reste ouverte.
  brancherFermeture(app, ctx);

  // Une réponse de l'API ne se garde dans aucun cache (brique 113 bis) : ni le navigateur ni un intermédiaire ne doit
  // la resservir (un dossier d'hier montré pour celui d'aujourd'hui), ni la laisser sur le disque (des données
  // comptables : 05 § 5, INPDP).
  // « /v1 » seul ou « /v1/… », jamais « /v10/… » : les écrans de la v10 ne sont pas l'API (défaut trouvé le 01/10/2026,
  // brique 118 : ils partaient « no-store », et chaque ouverture les retéléchargeait entiers).
  const deLApi = (url: string) => url === VERSION || url.startsWith(`${VERSION}/`) || url.startsWith(`${VERSION}?`);
  app.addHook('onSend', async (requete, reponse) => { if (deLApi(requete.url)) reponse.header('cache-control', 'no-store'); });
  // Une réponse de l'API de plus de 1 Ko part compressée quand le navigateur l'accepte (brique 118 ; docs/leger.md, S3) :
  // un dossier en JSON pèse quatre fois moins sur une connexion lente.
  app.addHook('onSend', async (requete, reponse, corps) => {
    if (!deLApi(requete.url) || reponse.getHeader('content-encoding')) return corps;
    if (typeof corps !== 'string' && !Buffer.isBuffer(corps)) return corps;
    if (!compressible(String(reponse.getHeader('content-type') ?? ''))) return corps;
    reponse.header('vary', 'accept-encoding');
    const brut = Buffer.isBuffer(corps) ? corps : Buffer.from(corps);
    const encodage = brut.length > SEUIL_COMPRESSION ? choisirEncodage(requete.headers['accept-encoding']) : null;
    if (!encodage) return corps;
    reponse.header('content-encoding', encodage).removeHeader('content-length');
    return compresser(brut, encodage);
  });

  // Les mesures du service (docs/console.md, C12) : chaque réponse d'une route de l'API se note, sa route par son MODÈLE
  // de chemin (jamais l'adresse appelée), son statut, sa durée. Ni les écrans, ni une adresse qui ne mène à aucune route,
  // ni la documentation (la veille la demande chaque minute pour savoir si le programme répond : ce n'est pas du trafic).
  const collecte = options.collecte;
  if (collecte) {
    app.addHook('onResponse', async (requete, reponse) => {
      const modele = requete.routeOptions.url;
      if (!modele || !modele.startsWith(`${VERSION}/`) || !METHODES_MESUREES.has(requete.method)) return;
      const chemin = modele.slice(VERSION.length);
      if (chemin === '/documentation') return;
      collecte.noter(requete.method, chemin, reponse.statusCode, reponse.elapsedTime, new Date());
    });
  }

  // (1.390.96, revue du 30/11, BACK-8) Ce que la bibliothèque refuse avant toute route (un JSON cassé, un corps trop gros,
  // un type de contenu inconnu) et une adresse qui ne mène à aucune route se disent en français, comme tout refus :
  // « Body is not valid JSON… » et « Route PATCH:/v1/… not found » remontaient tels quels.
  app.setErrorHandler((e: { statusCode?: number; code?: string }, requete, reponse) => {
    const langue = langueDe(requete.headers);
    const statut = typeof e.statusCode === 'number' && e.statusCode >= 400 && e.statusCode < 500 ? e.statusCode : 500;
    if (statut === 500) return panne(e, reponse, langue);
    const cle = statut === 413 ? 'commun.corps_trop_gros' : statut === 415 ? 'commun.corps_type' : e.code === 'FST_ERR_CTP_INVALID_JSON_BODY' || e.code === 'FST_ERR_CTP_EMPTY_JSON_BODY' ? 'commun.corps_illisible' : 'commun.requete_invalide';
    return reponse.code(statut).send(rendreTout({ motif: motif(cle) }, langue));
  });
  app.setNotFoundHandler((requete, reponse) => reponse.code(404).send(rendreTout({ motif: motif('commun.adresse_inconnue') }, langueDe(requete.headers))));

  // La documentation de l'API, écrite depuis les routes elles-mêmes : jamais en retard sur elles.
  const doc = documentation(routes);
  app.get(`${VERSION}/documentation`, async () => doc);

  for (const r of routes) {
    app.route({
      method: r.methode,
      url: VERSION + r.chemin,
      ...(r.limiteCorps ? { bodyLimit: r.limiteCorps } : {}),
      handler: async (requete, reponse) => {
        const langue = langueDe(requete.headers);
        // (1.276.0, l'audit G12) Un refus « réessaie dans N secondes » le dit aussi aux programmes (Retry-After).
        const envoyer = (statut: number, corps: unknown) => {
          const attendre = (corps as { attendreSecondes?: unknown } | null)?.attendreSecondes;
          if ((statut === 429 || statut === 503) && typeof attendre === 'number') reponse.header('retry-after', String(attendre));
          return reponse.code(statut).send(rendreTout(corps, langue));
        };
        let corps: unknown = undefined;
        if (r.corps) {
          const lu = r.corps.safeParse(requete.body ?? {});
          if (!lu.success) {
            const p = lu.error.issues[0];
            const champ = nomDuChamp(p, 'corps');
            const pourquoi = p ? raison(p, requete.body) : motif('champ.valeur');
            // `raison` seule, pour l'écran qui la montre SOUS le champ (le nom technique du champ n'y
            // a rien à faire) ; `motif` entier, pour qui lit la réponse sans écran.
            return envoyer(400, { motif: motif('commun.champ_invalide', { champ, raison: pourquoi }), champ: p ? champ : null, raison: pourquoi });
          }
          corps = lu.data;
        }
        const params = requete.params as Record<string, string>;
        const query = requete.query as Record<string, string>;

        if (r.geste === 'public') {
          // La limite par adresse (brique 142), avant tout travail : un appel refusé ne coûte rien. La machine elle-même
          // n'est pas limitée (ses outils, ses tests) : derrière le frontal déclaré, l'adresse lue est celle du visiteur,
          // jamais celle de la machine.
          // Une adresse bloquée depuis la console (0143, C67) : l'entrée lui est fermée, la phrase dit jusqu'à quand.
          const machine = MACHINE.has(requete.ip);
          const bloquee = machine ? null : ctx.adresses?.bloquee(requete.ip) ?? null;
          if (bloquee) return envoyer(403, { motif: motif('porte.adresse_bloquee', { quand: quandATunis(bloquee) }), bloqueeJusquAu: bloquee.toISOString() });
          // (1.388.77, base 0232) Les chiffres réglés depuis la console, s'il y en a.
          if (!machine) await reglerLesLimites(ctx, limiteurPublic, limiteur);
          const v = machine ? null : limiteurPublic.appel(requete.ip);
          if (v && !v.permis) {
            ctx.adresses?.noter(requete.ip, 'frein');
            return envoyer(429, { motif: v.attendreSecondes === 1 ? motif('porte.trop_de_demandes_une') : motif('porte.trop_de_demandes', { secondes: v.attendreSecondes }), attendreSecondes: v.attendreSecondes });
          }
          try {
            const res = await r.traiter({ corps: corps as never, params, query, qui: null, requete }, null);
            // Ce que l'entrée refuse (un mot de passe ou un code faux) ou freine (trop d'essais sur un compte) se compte par
            // adresse (0143) : rien d'autre de la demande.
            if (!machine && (res.statut === 401 || res.statut === 429)) ctx.adresses?.noter(requete.ip, res.statut === 401 ? 'echec' : 'frein');
            return envoyer(res.statut ?? 200, res.corps);
          } catch (e) { return erreurVersReponse(e, reponse, langue); }
        }

        // Toutes les autres routes demandent une session, ou une clé de l'API (03 § 8).
        const jeton = /^Bearer (.+)$/.exec(requete.headers.authorization ?? '')?.[1];

        // La console (0083, docs/console.md) : SA session, jamais celle de l'application ni une clé de l'API. La
        // transaction s'ouvre au nom du membre de l'équipe, avec sa session posée pour la base, qui revérifie le rôle.
        // Une relecture automatique de l'écran (`x-console-auto: 1`, aucun geste humain depuis dix secondes) lit la session
        // sans repousser son inaction (0114).
        const gesteConsole = GESTES_CONSOLE.get(r.geste);
        if (gesteConsole) {
          // (1.388.79, 0234) La console limitée à des adresses : une session ouverte ailleurs ne sert plus depuis une
          // autre adresse. Avant même de lire la session : rien ne se fait depuis une adresse refusée.
          const horsAdresse = await refusAdresseConsole(ctx, requete.ip);
          if (horsAdresse) return envoyer(403, { ...horsAdresse, qui: [], bouton: null });
          const qc = jeton ? await quiEstConsole(ctx, jeton, requete.headers['x-console-auto'] !== '1') : null;
          if (!qc) return envoyer(401, { motif: motif('console.connexion_requise'), bouton: 'console.connexion' });
          if (!gesteConsole.roles.includes(qc.role)) {
            return envoyer(403, { motif: motif('console.role_refuse', { role: t(`role.${qc.role}`), geste: t(`geste.${gesteConsole.code}`) }), qui: [], bouton: null });
          }
          const quiConsole: Qui = { utilisateur: qc.utilisateur, session: qc.session, appareil: qc.appareil, posteDUnAutre: false, codeAConfigurer: false, console: { role: qc.role } };
          try {
            const res = await enTantQue(ctx.pool, qc.utilisateur, async (tx) => {
              await tx.query('select set_config(\'app.session_console\', $1, true)', [qc.session]);
              return r.traiter({ corps: corps as never, params, query, qui: quiConsole, requete }, tx);
            });
            return envoyer(res.statut ?? 200, await avecLaSuite(res));
          } catch (e) { return erreurVersReponse(e, reponse, langue); }
        }
        const cle = jeton ? await cleValable(ctx, jeton) : null;
        // Les limites d'appels d'une clé (14 § 2.5), avant tout travail : un appel refusé ne coûte rien.
        if (cle) {
          await reglerLesLimites(ctx, limiteurPublic, limiteur);
          const v = limiteur.appel(cle.id);
          reponse.header('ratelimit-limit', String(limiteur.limite)).header('ratelimit-remaining', String(v.restants));
          if (!v.permis) {
            return envoyer(429, { motif: v.attendreSecondes === 1 ? motif('api.trop_d_appels_une') : motif('api.trop_d_appels', { secondes: v.attendreSecondes }), attendreSecondes: v.attendreSecondes });
          }
        }
        const qui: Qui | null = cle
          ? { utilisateur: cle.creePar, session: '', appareil: null, posteDUnAutre: false, codeAConfigurer: false, cle: { id: cle.id, gestes: cle.gestes } }
          : jeton ? await quiEst(ctx, jeton) : null;
        if (!qui) {
          // Une intervention du support qui ne court plus (0328) : l'écran du support se ferme sur sa raison, jamais sur une page de connexion.
          const fin = jeton && !cle ? await finDIntervention(ctx, jeton) : null;
          if (fin) return envoyer(401, { motif: motif(`porte.intervention_${fin}`), intervention: fin });
          // Un appareil retiré l'apprend à sa reconnexion : il efface ce qu'il garde (04 § 7, brique 74),
          // et ce qu'il avait remis en quarantaine se dit (brique 74 bis).
          if (jeton && !cle && await jetonDUnAppareilRetire(ctx, jeton)) {
            const remis = await remisParCeJeton(ctx, jeton);
            const m = remis > 1 ? motif('connexion.appareil_retire_remis', { n: remis }) : remis === 1 ? motif('connexion.appareil_retire_remis_un') : motif('connexion.appareil_retire');
            return envoyer(401, { motif: m, bouton: 'connexion', effacer: true });
          }
          return envoyer(401, { motif: motif('commun.connexion_requise'), bouton: 'connexion' });
        }
        // Une clé n'est pas une personne : son compte, ses appareils, ses invitations ne la regardent pas.
        if (qui.cle && !GESTES.has(r.geste)) return envoyer(403, { motif: motif('porte.cle_personnelle'), qui: [], bouton: null });
        if (qui.cle && r.sansCle) return envoyer(403, { motif: motif('porte.cle_refuse', { geste: t(`geste.${r.geste}`) }), qui: [], bouton: null });
        // Une session ouverte par un code de caisse (brique 123) ne sert qu'à SA caisse : ni le compte (sauf se
        // déconnecter), ni une autre entreprise de la personne. Quatre chiffres n'ouvrent rien d'autre.
        if (qui.caisseDe) {
          if (!GESTES.has(r.geste) && r.geste !== 'compte.deconnecter') return envoyer(403, { motif: motif('porte.session_de_caisse'), qui: [], bouton: 'session_de_caisse' });
          if (GESTES.has(r.geste) && params.entreprise !== qui.caisseDe) return envoyer(404, { motif: motif('commun.introuvable') });
        }
        // Le support qui modifie le dossier d'un client, avec son accord (0328) : cette entreprise, et elle seule ; de son compte, son nom.
        if (qui.intervention) {
          if (!GESTES.has(r.geste) && !['compte.voir', 'compte.deconnecter', 'compte.pdf.imprimer'].includes(r.geste)) return envoyer(403, { motif: motif('porte.intervention_compte'), qui: [], bouton: null });
          if (GESTES.has(r.geste) && params.entreprise !== qui.intervention.entreprise) return envoyer(404, { motif: motif('commun.introuvable') });
        }
        // (1.388.75, base 0230) La lecture seule générale : tout se lit, rien de ce qui écrit ne passe, jusqu'à l'heure dite.
        if (ecritPendantLectureSeule(r.geste, r.methode)) {
          const ici = (ctx.maintenant ?? (() => new Date()))();
          const l = await lireLectureSeule(ctx, ici);
          if (l) return envoyer(503, refusLectureSeule(l, ici));
          // (1.388.76, base 0231) Un écran plus ancien que la version imposée n'enregistre plus : il recharge d'abord.
          const v = await refusVersionMinimale(ctx, requete.headers['x-skanfact-code']);
          // 426 (« mise à jour requise »), jamais 409 : l'application lit 409 comme un conflit entre deux postes et fusionne.
          if (v) return envoyer(426, v);
        }

        return pendantLIntervention(qui.intervention?.acces, async () => { try {
          // La transaction est ouverte au nom de la personne, ou au nom de la CLÉ (jamais de celui
          // qui l'a créée : la clé ne voit que son entreprise, et seulement tant qu'elle vaut).
          const travail = { corps: corps as never, params, query, qui, requete };
          const passe = await enTantQue(ctx.pool, qui.cle ? null : qui.utilisateur, async (tx) => {
            // Le code sur le téléphone se juge à CHAQUE requête : un rôle reçu après la connexion
            // (créer son entreprise, être promu administrateur) l'exige aussitôt. Un serveur qui envoie des e-mails ne
            // l'exige pas : le code par e-mail en tient lieu (0081, décision de Skander du 12/10/2026).
            if (!ctx.courriel && !qui.cle && !qui.codeAConfigurer && (await tx.query('select socle.code_manquant() m')).rows[0].m) qui.codeAConfigurer = true;
            if (qui.codeAConfigurer && !['compte.code.configurer', 'compte.voir', 'compte.deconnecter'].includes(r.geste)) {
              return { statut: 403, corps: { motif: motif('commun.code_requis'), qui: [], bouton: 'compte.code.configurer' } };
            }
            if (GESTES.has(r.geste)) {
              const entreprise = params.entreprise ?? '';
              if (!/^[0-9a-f-]{36}$/i.test(entreprise)) return { statut: 404, corps: { motif: motif('commun.introuvable') } };
              const d = await peut(tx, qui, entreprise, r.geste, r.methode !== 'GET');
              if (!d.ok) return { statut: d.raison === 'invisible' ? 404 : 403, corps: { motif: d.motif, qui: d.qui, bouton: d.bouton } };
              // Une lecture de donnée sensible se trace, pas seulement les modifications (D10).
              if (d.geste.sensible && r.methode === 'GET') {
                const lu = r.objetLu ? params[r.objetLu.param] ?? '' : '';
                const objet = r.objetLu && /^[0-9a-f-]{36}$/i.test(lu) ? [r.objetLu.type, lu] : [null, null];
                await tx.query(`insert into socle.audit (entreprise, utilisateur, cle_api, appareil, geste, objet_type, objet_id, lecture)
                  values ($1, socle.moi(), socle.ma_cle(), $2, $3, $4, $5, true)`, [entreprise, qui.appareil, r.geste, ...objet]);
              }
            }
            return r.traiter.length < 2 ? null : r.traiter(travail, tx);
          }, qui.cle?.id ?? null, { instantane: r.instantane === true });
          const res = passe ?? await r.traiter(travail, null);
          // La dernière activité d'une personne DANS cette entreprise (0114) : après une requête acceptée, jamais pour une clé.
          if (GESTES.has(r.geste) && !qui.cle && !qui.intervention && (res.statut ?? 200) < 400) noterActivite(ctx, qui.utilisateur, params.entreprise ?? '');
          if (res.ensuite && (res.statut ?? 200) < 400) {
            const fin = await res.ensuite();
            if (GESTES.has(r.geste)) {
              const refus = await auNomDe(ctx.pool, qui, async (relu) => {
                const d = await peut(relu, qui, params.entreprise ?? '', r.geste, r.methode !== 'GET');
                return d.ok ? null : { statut: d.raison === 'invisible' ? 404 : 403, corps: { motif: d.motif, qui: d.qui, bouton: d.bouton } };
              });
              if (refus) return envoyer(refus.statut, refus.corps);
            }
            return envoyer(fin.statut ?? 200, fin.corps);
          }
          return envoyer(res.statut ?? 200, await avecLaSuite(res));
        } catch (e) { return erreurVersReponse(e, reponse, langue); } });
      },
    });
  }
  return app;
}

export { z };
