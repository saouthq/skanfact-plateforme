// Le programme serveur (vision § 5 : un seul programme, rangé en modules) : il lit sa configuration,
// écoute, fait tourner le livreur des avis d'événement, et s'arrête proprement.
//
//   SKANFACT_BASE=postgres://compte-du-serveur@…/skanfact  SKANFACT_ENVIRONNEMENT=test  node serveur/principal.ts
//
// La configuration vient de l'environnement, JAMAIS du dépôt (aucun secret n'y entre) :
//   SKANFACT_BASE            l'adresse de la base, avec le compte du serveur (rattaché à skanfact_app)
//   SKANFACT_ENVIRONNEMENT   « test » ou « production »
//   SKANFACT_PORT, SKANFACT_HOTE   où écouter (8080, 127.0.0.1 par défaut : un proxy https est devant)
//   SKANFACT_LISTE_VOLEE     la liste des mots de passe volés (serveur/donnees/mots-de-passe-courants.txt par défaut)
//   SKANFACT_WEB             l'application web construite (dist/web par défaut), servie à côté de l'API
//   SKANFACT_SMS             « aucun » (par défaut) ou « winsms » : le code de connexion par SMS (décision de
//                            Skander du 12/10/2026 ; 0081). Sans lui, le SMS ne se propose pas : l'e-mail
//                            (par défaut) et l'application d'authentification restent
//   SKANFACT_SMS_CLE         la clé de l'API WinSMS (exigée avec « winsms » ; exploitation/sms.sh la pose)
//   SKANFACT_SMS_EXPEDITEUR  le nom d'expéditeur accordé par WinSMS (« SkanFact ») ; sans lui, celui du compte
//   SKANFACT_SMS_ADRESSE     l'API de WinSMS (https://www.winsmspro.com/sms/sms/api par défaut)
//   SKANFACT_SMTP, SKANFACT_COURRIEL_DE   le relais des e-mails et l'adresse d'où ils partent ; exigés en
//                            production : le code par e-mail est le code de connexion par défaut
//   SKANFACT_BOITE_ESSAI     (essai seulement) le jeton de la boîte d'essai : chaque e-mail se garde aussi en mémoire
//                            et se relit par GET /v1/essai/boite (serveur/boite-essai.ts) ; refusé en production
//                            et porte l'horloge de l'essai (GET/POST /v1/essai/horloge, serveur/horloge-essai.ts)
//   SKANFACT_HORLOGE_PAS     (essai seulement) le pas de l'horloge de l'essai, « jours/minutes » (« 3/15 » : au plus
//                            trois jours d'un coup, quinze minutes vraies au moins entre deux pas) ; sans lui, libre
//   SKANFACT_ADRESSE         l'adresse publique du serveur (https), où reviennent le client et l'avis
//                            du prestataire de paiement ; par défaut, celle où il écoute
//   SKANFACT_CONSOLE_ADRESSE l'adresse de la console de l'équipe (https://console.…), où mène le lien d'une invitation
//                            dans l'équipe ; par défaut, la console sous l'adresse publique (…/console)
//   SKANFACT_KONNECT         l'API de Konnect (https://api.konnect.network/api/v2 par défaut)
//   SKANFACT_DIGIGO          l'API DigiGo de TunTrust (la signature de la facture électronique) ; sans elle,
//                            la signature n'est pas branchée (et le dit)
//   SKANFACT_DIGIGO_CLE      la clé de SkanFact comme « entité d'intégration » DigiGo (exigée avec l'API)
//   SKANFACT_TTN             le service El Fatoora de la TTN (l'envoi des factures électroniques signées) ;
//                            sans lui, les pièces signées attendent (et l'écran le dit)
//   SKANFACT_TTN_MS          le rythme du facteur de la TTN, en millisecondes (60 000 par défaut)
//   SKANFACT_ALERTES_MS      le rythme des alertes par e-mail de la messagerie, en millisecondes (60 000 par
//                            défaut) ; sans relais d'e-mails, aucune ne part
//   SKANFACT_COFFRE          la clé du coffre (32 octets en base64) qui scelle les clés confiées par les
//                            entreprises (serveur/coffre.ts) ; exigée en production, une clé d'essai
//                            connue de tous sinon
//   SKANFACT_VEILLE_FICHIER  ce que la veille du serveur écrit chaque minute (/var/lib/skanfact/veille.json par
//                            défaut) : la console le lit ; absent, elle dit le service « non mesuré »
//   SKANFACT_MESURES_MS      le rythme où le serveur range ses mesures dans la base (60 000 par défaut ;
//                            serveur/service/collecte.ts)

import { menageDesLiens, routesLienDuMois } from './lien-du-mois.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerApp, type Route } from './app.ts';
import { avecTrace, courrielSmtp, type EnvoiCourriel } from './courriel.ts';
import { avecBoite, BoiteEssai, routeBoiteEssai } from './boite-essai.ts';
import { remettreALHeure, reprendreLHorloge, routeHorlogeEssai, type PasHorloge } from './horloge-essai.ts';
import { emettreLesContrats } from './v10/contrats.ts';
import { envoyerHttps, livrerAvis, type Envoyeur } from './avis.ts';
import { creerPool, enTantQue } from './base.ts';
import { aujourdhuiATunis } from './reglements.ts';
import { CLE_DU_COFFRE_D_ESSAI, cleDuCoffre, CoffreFaux } from './coffre.ts';
import type { Contexte } from './connexion.ts';
import { choisirEncodage, compressible, SEUIL_COMPRESSION } from './compression.ts';
import { dejaGarde, fichiersDesEcrans, versionDuCode } from './ecrans.ts';
import { noterPanne, Refus } from './erreurs.ts';
import { relireLesChaines } from './service/chaines.ts';
import { DEMANDES_PAS_MS, faireLaRelectureDemandee } from './service/contenus.ts';
import { Adresses, ADRESSES_PAS_MS } from './adresses.ts';
import { suivreTour } from './service/tours.ts';
import { CHAINES_PAS_MS } from './console/chaines.ts';
import { listeDepuisFichier } from './mot-de-passe.ts';
import { smsWinsms, WINSMS_PAR_DEFAUT } from './sms.ts';
import { routesSocle } from './routes/socle.ts';
import { routesGroupe } from './groupe.ts';
import { routesCaisse } from './caisse/routes.ts';
import { declarerGestesAchats } from './achats/gestes.ts';
import { declarerGestesCaisse } from './caisse/gestes.ts';
import { appelAnthropic, creerLecteurIA, MODELE_PAR_DEFAUT, type AppelIA } from './achats/lecture-ia.ts';
import { appelImportAnthropic, secoursAnthropic, tourDuLecteur, type AppelImport, type SecoursClasseur } from './achats/porte.ts';
import { imprimeurDuServeur } from './pdf/imprimeur.ts';
import { routesPdf } from './pdf/routes.ts';
import { routesAchats } from './achats/routes.ts';
import { declarerGestesCompta } from './compta/gestes.ts';
import { routesCabinet } from './cabinet/routes.ts';
import { routesClasseur } from './cabinet/classeur.ts';
import { routesManques } from './cabinet/porte.ts';
import { routesCompta } from './compta/routes.ts';
import { declarerGestesPaie } from './paie/gestes.ts';
import { routesPaie } from './paie/routes.ts';
import { declarerGestesMessagerie } from './messagerie/gestes.ts';
import { prevenirParCourriel, relancerLesDemandes } from './messagerie/postier.ts';
import { prevenirDesReponses } from './support/postier.ts';
import { prevenirLEquipe } from './console/postier.ts';
import { declarerGestesSupport } from './support/gestes.ts';
import { routesSauvegardes } from './sauvegardes.ts';
import { routesSupport } from './support/routes.ts';
import { relancerLesAbonnements } from './abonnement/relances.ts';
import { executerRetraitsCode } from './telephone-perdu.ts';
import { annoncerLesFactures } from './abonnement/courriels.ts';
import { routesAbonnementCabinet, tourDuFacturier } from './abonnement/cabinet.ts';
import { routesAbonnement } from './abonnement/routes.ts';
import { routesConsole } from './console/routes.ts';
import { FRAIS_MS } from './console/instantane.ts';
import { routesMessageClients } from './console/message-clients.ts';
import { routesLectureSeule } from './lecture-seule.ts';
import { routesVersionMinimale } from './version-minimale.ts';
import { routesReglagesDistants } from './reglages-distants.ts';
import { routesAdressesConsole } from './adresses-console.ts';
import { routesNouveautes, type Nouveaute } from './nouveautes.ts';
import { routesMessagerie } from './messagerie/routes.ts';
import { declarerGestesVentes } from './ventes/gestes.ts';
import { routesVentes } from './ventes/routes.ts';
import { envoyerALaTtn } from './v10/envoi.ts';
import { verifierEnAttente } from './v10/paiement.ts';
import { routesPiecesJointes } from './v10/pieces-jointes.ts';
import { routesQui } from './v10/qui.ts';
import { routesV10 } from './v10/routes.ts';
import { lirePartenaires, routesPartenaires, type Partenaire } from './partenaires.ts';
import { KONNECT_PAR_DEFAUT } from './ventes/konnect.ts';
import { Collecte, envoyerMesures, nomExemplaire } from './service/collecte.ts';

export type Configuration = {
  base: string; environnement: 'test' | 'production'; port: number; hote: string; listeVolee: string;
  // Le fournisseur de SMS (0081) : aucun, ou WinSMS avec sa clé (de l'environnement, jamais du dépôt).
  sms: 'aucun' | { fournisseur: 'winsms'; cle: string; expediteur: string | null; adresse: string }; livreurMs: number; lectureFondMs: number; web: string; adresse: string | null; adresseConsole: string | null; konnect: string; coffre: Buffer; verificationMs: number;
  digigo: { base: string; cle: string } | null;
  ttn: string | null; ttnMs: number; contratsMs: number; alertesMs: number; relancesMs: number; mesuresMs: number;
  // La facture au choix (1.119.0 ; serveur/abonnement/facturier.ts) : branchée en production, ou par
  // SKANFACT_FACTURE_AU_CHOIX=1 ; son tour, chaque minute (SKANFACT_FACTURIER_MS).
  factureAuChoix: boolean; facturierMs: number;
  // La lecture par l'IA de Claude (24/10/2026) : la clé d'Anthropic (ANTHROPIC_API_KEY, de l'environnement, jamais du
  // dépôt) et le modèle (SKANFACT_IA_MODELE) ; null, l'IA ne se propose pas et la lecture reste sur ce serveur.
  ia: { cle: string; modele: string } | null;
  // Le PDF fait par le serveur (docs/pdf.md) : combien à la fois, et le Chromium (celui de Playwright si aucun).
  impressions: number; navigateur: string | null;
  partenaires: Partenaire[];
  // Combien de relais de confiance (le frontal) se tiennent devant le serveur (brique 142) : 0, le serveur est
  // appelé en direct.
  proxy: number;
  // L'envoi des e-mails (lot entrée, 06/10/2026 ; serveur/courriel.ts) : le relais SMTP et l'adresse d'expédition ;
  // null, aucun e-mail ne part (et le mot de passe oublié ne se propose pas).
  courriel: { smtp: string; de: string } | null;
  // (12/12/2026) La boîte d'essai (serveur/boite-essai.ts) : son jeton, sur un serveur d'essai seulement.
  boiteEssai?: string | null;
  // (1.390.230) Le pas de l'horloge de l'essai (serveur/horloge-essai.ts) ; null : libre.
  horlogePas?: PasHorloge | null;
  // La version du code, écrite dans chaque page et au pied du menu (serveur/ecrans.ts) : lue dans le dépôt, sauf si
  // l'environnement la donne (SKANFACT_VERSION).
  version: string;
  // Le fichier où la veille du serveur écrit ce qu'elle voit chaque minute (exploitation/veiller.ts) : la console le lit
  // (docs/console.md). Absent, la console dit le service « non mesuré ».
  veille: string;
  // Combien de temps le calcul de la liste des clients sert toute l'équipe (C65 ; serveur/console/instantane.ts) : une
  // minute en service ; aucun dans un essai, qui relit ce qu'il vient d'écrire (sauf s'il le règle pour l'éprouver).
  consoleFraisMs: number;
};

export class ConfigurationFausse extends Error {}

export function lireConfiguration(env: Record<string, string | undefined>): Configuration {
  const base = env.SKANFACT_BASE;
  if (!base) throw new ConfigurationFausse('SKANFACT_BASE manque : l\'adresse de la base, avec le compte du serveur');
  const environnement = env.SKANFACT_ENVIRONNEMENT;
  if (environnement !== 'test' && environnement !== 'production') throw new ConfigurationFausse('SKANFACT_ENVIRONNEMENT : « test » ou « production »');
  // La clé du coffre : celle de la production ne vient que de l'environnement (jamais la clé d'essai).
  if (environnement === 'production' && !env.SKANFACT_COFFRE) throw new ConfigurationFausse('SKANFACT_COFFRE manque : la production scelle les clés des entreprises avec SA clé');
  let coffre: Buffer;
  try { coffre = env.SKANFACT_COFFRE ? cleDuCoffre(env.SKANFACT_COFFRE) : CLE_DU_COFFRE_D_ESSAI; } catch (e) {
    if (!(e instanceof CoffreFaux)) throw e;
    throw new ConfigurationFausse('SKANFACT_COFFRE : la clé du coffre fait 32 octets, écrits en base64 (openssl rand -base64 32)');
  }
  // En production, le nombre de relais se dit toujours (même 0) : oublié derrière le frontal, chaque visiteur aurait
  // l'adresse de la machine, que la limite par adresse ne compte pas (brique 142).
  if (environnement === 'production' && env.SKANFACT_PROXY === undefined) throw new ConfigurationFausse('SKANFACT_PROXY manque : combien de relais de confiance (le frontal) se tiennent devant le serveur, 0 s\'il n\'y en a pas');
  const choixSms = env.SKANFACT_SMS ?? 'aucun';
  if (choixSms !== 'aucun' && choixSms !== 'winsms') throw new ConfigurationFausse(`SKANFACT_SMS « ${choixSms} » : « aucun » ou « winsms »`);
  let sms: Configuration['sms'] = 'aucun';
  if (choixSms === 'winsms') {
    if (!env.SKANFACT_SMS_CLE) throw new ConfigurationFausse('SKANFACT_SMS_CLE manque : la clé de l\'API WinSMS (exploitation/sms.sh la pose)');
    const adresseSms = (env.SKANFACT_SMS_ADRESSE ?? WINSMS_PAR_DEFAUT).replace(/\/+$/, '');
    if (!/^https:\/\//.test(adresseSms)) throw new ConfigurationFausse(`SKANFACT_SMS_ADRESSE « ${adresseSms} » : l'API de WinSMS, en https`);
    const expediteur = env.SKANFACT_SMS_EXPEDITEUR?.trim() || null;
    if (expediteur && !/^[A-Za-z0-9 ]{1,11}$/.test(expediteur)) throw new ConfigurationFausse('SKANFACT_SMS_EXPEDITEUR : le nom d\'expéditeur accordé par WinSMS, onze lettres ou chiffres au plus');
    sms = { fournisseur: 'winsms', cle: env.SKANFACT_SMS_CLE, expediteur, adresse: adresseSms };
  }
  const port = Number(env.SKANFACT_PORT ?? 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigurationFausse(`SKANFACT_PORT « ${env.SKANFACT_PORT} » n'est pas un port`);
  const ici = path.dirname(fileURLToPath(import.meta.url));
  const adresse = env.SKANFACT_ADRESSE ? env.SKANFACT_ADRESSE.replace(/\/+$/, '') : null;
  if (adresse && !/^https?:\/\/[^/]+$/.test(adresse)) throw new ConfigurationFausse(`SKANFACT_ADRESSE « ${adresse} » : une origine (https://nom), sans chemin`);
  const adresseConsole = env.SKANFACT_CONSOLE_ADRESSE ? env.SKANFACT_CONSOLE_ADRESSE.replace(/\/+$/, '') : null;
  if (adresseConsole && !/^https?:\/\/[^/]+$/.test(adresseConsole)) throw new ConfigurationFausse(`SKANFACT_CONSOLE_ADRESSE « ${adresseConsole} » : une origine (https://nom), sans chemin`);
  const konnect = (env.SKANFACT_KONNECT ?? KONNECT_PAR_DEFAUT).replace(/\/+$/, '');
  if (!/^https?:\/\//.test(konnect)) throw new ConfigurationFausse(`SKANFACT_KONNECT « ${konnect} » n'est pas une adresse`);
  const digigo = env.SKANFACT_DIGIGO ? env.SKANFACT_DIGIGO.replace(/\/+$/, '') : null;
  if (digigo && !/^https?:\/\//.test(digigo)) throw new ConfigurationFausse(`SKANFACT_DIGIGO « ${digigo} » n'est pas une adresse`);
  if (digigo && !env.SKANFACT_DIGIGO_CLE) throw new ConfigurationFausse('SKANFACT_DIGIGO_CLE manque : la clé de SkanFact comme entité d\'intégration DigiGo');
  const ttn = env.SKANFACT_TTN ? env.SKANFACT_TTN.replace(/\/+$/, '') : null;
  if (ttn && !/^https?:\/\//.test(ttn)) throw new ConfigurationFausse(`SKANFACT_TTN « ${ttn} » n'est pas une adresse`);
  const impressions = Number(env.SKANFACT_IMPRESSIONS ?? 2);
  if (!Number.isInteger(impressions) || impressions < 1 || impressions > 16) throw new ConfigurationFausse(`SKANFACT_IMPRESSIONS « ${env.SKANFACT_IMPRESSIONS} » : un nombre de PDF à la fois, de 1 à 16`);
  const proxy = Number(env.SKANFACT_PROXY ?? 0);
  if (!Number.isInteger(proxy) || proxy < 0 || proxy > 5) throw new ConfigurationFausse(`SKANFACT_PROXY « ${env.SKANFACT_PROXY} » : le nombre de relais de confiance devant le serveur, de 0 à 5`);
  const smtp = env.SKANFACT_SMTP ?? null;
  if (smtp && !/^smtps?:\/\/[^/]+$/.test(smtp)) throw new ConfigurationFausse('SKANFACT_SMTP : l\'adresse du relais, smtp://utilisateur:mot-de-passe@hote:587 (ou smtps://…:465)');
  const de = env.SKANFACT_COURRIEL_DE ?? null;
  if (smtp && !(de && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(de))) throw new ConfigurationFausse('SKANFACT_COURRIEL_DE : l\'adresse d\'où partent les e-mails (par exemple ne-pas-repondre@send.skanfact.tn)');
  // Le code par e-mail est le code de connexion par défaut (0081) : sans relais, la production n'en aurait aucun.
  const boiteEssai = env.SKANFACT_BOITE_ESSAI?.trim() || null;
  if (boiteEssai && environnement === 'production') throw new ConfigurationFausse('SKANFACT_BOITE_ESSAI : la boîte d\'essai n\'existe que sur un serveur d\'essai, jamais en production');
  if (boiteEssai && boiteEssai.length < 32) throw new ConfigurationFausse('SKANFACT_BOITE_ESSAI : un jeton de 32 caractères au moins');
  const pasTexte = env.SKANFACT_HORLOGE_PAS?.trim() || '';
  const pasLu = /^(\d{1,4})\/(\d{1,4})$/.exec(pasTexte);
  if (pasTexte && !pasLu) throw new ConfigurationFausse('SKANFACT_HORLOGE_PAS : « jours/minutes », par exemple 3/15');
  const horlogePas: PasHorloge | null = pasLu ? { jours: Number(pasLu[1]), minutes: Number(pasLu[2]) } : null;
  if (environnement === 'production' && !smtp) throw new ConfigurationFausse('SKANFACT_SMTP manque : la production envoie le code de connexion par e-mail (exploitation/courriel.sh pose le relais)');
  let partenaires: Partenaire[];
  // Les partenaires déclarés (brique 133) : ceux du dépôt (serveur/partenaires.json : des adresses et des empreintes,
  // rien de secret), sauf si l'environnement en donne d'autres. Un serveur d'essai admet aussi un retour sur le poste.
  try { partenaires = lirePartenaires(env.SKANFACT_PARTENAIRES ?? fs.readFileSync(path.join(ici, 'partenaires.json'), 'utf8'), { essai: environnement === 'test' }); } catch {
    throw new ConfigurationFausse('SKANFACT_PARTENAIRES : la liste des partenaires en JSON (code, nom, retours https, empreinteSecret, gestes)');
  }
  return {
    base, environnement, port, hote: env.SKANFACT_HOTE ?? '127.0.0.1', sms,
    // (1.388.98) Par défaut, les mots de passe les plus répandus (serveur/donnees, 9 248 empreintes) : la liste des tests
    // n'en portait que quatre, et une production sans SKANFACT_LISTE_VOLEE acceptait « 1234567890 ».
    listeVolee: env.SKANFACT_LISTE_VOLEE ?? path.join(ici, 'donnees/mots-de-passe-courants.txt'),
    livreurMs: Number(env.SKANFACT_LIVREUR_MS ?? 15_000),
    lectureFondMs: Number(env.SKANFACT_LECTURE_FOND_MS ?? 5_000),
    web: env.SKANFACT_WEB ?? path.join(ici, '../dist/web'),
    adresse, adresseConsole, konnect, coffre, verificationMs: Number(env.SKANFACT_VERIFICATION_MS ?? 60_000),
    digigo: digigo ? { base: digigo, cle: env.SKANFACT_DIGIGO_CLE ?? '' } : null,
    ttn, ttnMs: Number(env.SKANFACT_TTN_MS ?? 60_000), contratsMs: Number(env.SKANFACT_CONTRATS_MS ?? 3_600_000),
    alertesMs: Number(env.SKANFACT_ALERTES_MS ?? 60_000),
    relancesMs: Number(env.SKANFACT_RELANCES_MS ?? 3_600_000),
    factureAuChoix: (env.SKANFACT_FACTURE_AU_CHOIX ?? (environnement === 'production' ? '1' : '0')) === '1',
    facturierMs: Number(env.SKANFACT_FACTURIER_MS ?? 60_000),
    mesuresMs: Number(env.SKANFACT_MESURES_MS ?? 60_000),
    ia: env.ANTHROPIC_API_KEY?.trim() ? { cle: env.ANTHROPIC_API_KEY.trim(), modele: env.SKANFACT_IA_MODELE?.trim() || MODELE_PAR_DEFAUT } : null,
    impressions, navigateur: env.SKANFACT_NAVIGATEUR || null, partenaires, proxy, version: env.SKANFACT_VERSION ?? versionDuCode(),
    courriel: smtp && de ? { smtp, de } : null,
    boiteEssai, horlogePas,
    veille: env.SKANFACT_VEILLE_FICHIER ?? path.join(env.SKANFACT_ETAT ?? '/var/lib/skanfact', 'veille.json'),
    consoleFraisMs: Number(env.SKANFACT_CONSOLE_FRAIS_MS ?? (environnement === 'test' ? 0 : FRAIS_MS)),
  };
}

// Sans fournisseur, un SMS ne part jamais en silence : l'écran ne le propose pas (`disponible`), et un envoi demandé
// quand même se refuse en invitant à choisir l'e-mail ou l'application.
export const smsAucun: Contexte['sms'] = { disponible: false, envoyer: async () => { throw new Refus('connexion.sms_indisponible', { bouton: 'compte.code.configurer' }); } };

// Les écrans : l'application web construite, servie à la même adresse que l'API (même origine).
// Une adresse inconnue rend l'application (elle choisit son écran) ; une adresse inconnue de l'API,
// jamais. Les en-têtes interdisent tout script venu d'ailleurs et l'intégration dans un autre site.
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  // pdf.js (tiers/pdfjs, l'aperçu d'un PDF) : des modules, refusés par le navigateur sans leur type (« nosniff »).
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  // Les polices de l'entrée, et celles que l'assistant de démarrage charge depuis plateforme/polices : déjà compressées.
  '.woff2': 'font/woff2',
  // (1.390.400) Le lecteur de codes-barres (tiers/zxing-wasm) : sans son type, le navigateur télécharge le programme deux fois.
  '.wasm': 'application/wasm',
};
// L'aperçu d'un document de la v10 se dessine dans un cadre (`frame-src` : data: et blob:, comme sa
// propre politique le permet).
const POLITIQUE = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' data: blob:; "
  + "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
// (1.390.329) Le lecteur des photos d'iPhone (plateforme/heic-travailleur.js) compile libheif en WebAssembly : lui seul en a
// le droit ('wasm-unsafe-eval' n'autorise que WebAssembly, jamais eval), dans son travailleur ; la page garde la politique stricte.
// (1.390.400) Le lecteur de codes-barres (ZXing-C++) de même, dans le sien. Ces deux travailleurs, et aucun autre fichier.
const POLITIQUE_WASM = POLITIQUE.replace("script-src 'self';", "script-src 'self' 'wasm-unsafe-eval';");
const AVEC_WASM = ['heic-travailleur.js', 'lire-codes-travailleur.js'];
export function servirLesEcrans(app: ReturnType<typeof creerApp>, dossier: string, version = 'dev') {
  const racine = path.resolve(dossier);
  if (!fs.existsSync(path.join(racine, 'index.html'))) return;
  const ecrans = fichiersDesEcrans(racine, version);
  app.get('/*', async (requete, reponse) => {
    const chemin = decodeURIComponent(new URL(requete.url, 'http://x').pathname);
    if (chemin.startsWith('/v1/') || chemin === '/v1') return reponse.code(404).send({});
    let fichier = path.resolve(racine, `.${chemin}`);
    if (!fichier.startsWith(racine + path.sep) && fichier !== racine) return reponse.code(404).send({});
    // Un dossier sert sa propre page d'entrée (/v10/ : l'application v10) ; une adresse inconnue,
    // l'entrée de l'application.
    if (fs.existsSync(fichier) && fs.statSync(fichier).isDirectory()) fichier = path.join(fichier, 'index.html');
    // Un « nom.br » préparé à la construction ne part que compressé, pour son fichier (serveur/ecrans.ts).
    if (!fs.existsSync(fichier) || fichier.endsWith('.br')) fichier = path.join(racine, 'index.html');
    // Léger sur une connexion lente (brique 118 ; docs/leger.md) : un fichier demandé avec son empreinte (« ?v= ») ne
    // change jamais et se garde un an ; sans elle, il se revalide (304 s'il n'a pas changé) ; il part compressé.
    const f = ecrans.lire(fichier);
    const type = TYPES[path.extname(fichier)] ?? 'application/octet-stream';
    const etag = `"${f.empreinte}"`;
    const immuable = fichier.includes(`${path.sep}assets${path.sep}`) || new URL(requete.url, 'http://x').searchParams.get('v') === f.empreinte;
    reponse.header('content-type', type)
      .header('content-security-policy', AVEC_WASM.includes(path.basename(fichier)) ? POLITIQUE_WASM : POLITIQUE).header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer')
      .header('cache-control', immuable ? 'public, max-age=31536000, immutable' : 'no-cache')
      .header('etag', etag).header('vary', 'accept-encoding');
    if (dejaGarde(requete.headers['if-none-match'], etag)) return reponse.code(304).send();
    const encodage = f.contenu.length > SEUIL_COMPRESSION && compressible(type) ? choisirEncodage(requete.headers['accept-encoding']) : null;
    if (encodage) return reponse.header('content-encoding', encodage).send(ecrans.compresse(f, encodage));
    return reponse.send(f.contenu);
  });
}

// Toutes les routes du serveur, chaque module déclarant d'abord ses gestes : ce que le serveur sert, et ce qu'un test lit
// sans le démarrer (le contexte n'est lu qu'au moment de servir).
export function routesDuServeur(ctx: Contexte, options: { veille: string | null; consoleFraisMs?: number }): Route<never>[] {
  declarerGestesVentes();
  declarerGestesCaisse();
  declarerGestesAchats();
  declarerGestesPaie();
  declarerGestesCompta();
  declarerGestesMessagerie();
  declarerGestesSupport();
  const toutes = [...routesSocle(ctx), ...routesLienDuMois(ctx), ...routesGroupe(ctx), ...routesVentes(ctx), ...routesCaisse(), ...routesAchats(ctx), ...routesPaie(ctx), ...routesCompta(ctx),
    ...routesCabinet(ctx), ...routesClasseur(ctx), ...routesManques(), ...routesV10(ctx), ...routesPiecesJointes(), ...routesQui(), ...routesPartenaires(ctx), ...routesMessagerie(ctx), ...routesSupport(ctx), ...routesSauvegardes(ctx), ...routesAbonnement(ctx), ...routesAbonnementCabinet(ctx), ...routesConsole(ctx, options),
    ...routesMessageClients(ctx.maintenant), ...routesLectureSeule(ctx), ...routesVersionMinimale(ctx), ...routesReglagesDistants(ctx), ...routesAdressesConsole(ctx), ...routesNouveautes(ctx), ...routesPdf(ctx)];
  ctx.gestesDesAdresses = new Map(toutes.map((r) => [`${r.methode} ${r.chemin}`, r.geste]));
  return toutes;
}

export async function demarrer(c: Configuration, dependances: { envoyer?: Envoyeur; courriel?: EnvoiCourriel; sms?: Contexte['sms']; nouveautes?: readonly Nouveaute[]; ia?: AppelIA; importIA?: AppelImport; secoursClasseur?: SecoursClasseur } = {}): Promise<{ adresse: string; arreter: () => Promise<void> }> {
  const pool = creerPool(c.base);
  // L'adresse publique : réglée, sinon celle où le serveur écoute (connue une fois qu'il écoute).
  let publique = c.adresse ?? '';
  // Le fournisseur de SMS (un essai en donne un autre, qui garde ce qu'il reçoit) ; sans lui, aucun SMS ne part.
  const sms = dependances.sms ?? (c.sms === 'aucun' ? smsAucun : smsWinsms({ cle: c.sms.cle, expediteur: c.sms.expediteur, adresse: c.sms.adresse }));
  const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(c.listeVolee), sms, version: c.version, factureAuChoix: c.factureAuChoix, paiement: { konnect: c.konnect, coffre: c.coffre, adresse: () => publique },
    ...(c.digigo ? { efacture: { digigo: c.digigo.base, cleDigigo: c.digigo.cle } } : {}), ttn: { adresse: c.ttn, coffre: c.coffre },
    lecteurIA: creerLecteurIA(dependances.ia ?? (c.ia ? appelAnthropic(c.ia.cle, c.ia.modele) : null)),
    importIA: dependances.importIA ?? (c.ia ? appelImportAnthropic(c.ia.cle, c.ia.modele) : null),
    secoursClasseur: dependances.secoursClasseur ?? (c.ia ? secoursAnthropic(c.ia.cle, c.ia.modele) : null), imprimeur: imprimeurDuServeur({ simultanees: c.impressions, navigateur: c.navigateur }), partenaires: { liste: c.partenaires, cle: c.coffre },
    // Les nouveautés que ce serveur porte : celles du code (serveur/nouveautes.ts), sauf dans un essai.
    ...(dependances.nouveautes ? { nouveautes: dependances.nouveautes } : {}),
    // Les adresses internet de l'entrée (0143) : comptées, et fermées depuis la console.
    adresses: new Adresses(),
    // (1.390.0) Les clés d'accès : leur origine est l'adresse publique.
    cles: { adresse: () => publique } };
  // Le relais des e-mails (un essai en donne un autre, qui garde ce qu'il reçoit) ; sans lui, aucun e-mail ne part.
  // Chaque e-mail laisse sa trace (0115) : l'instant et s'il est parti, rien d'autre.
  const relaisReel = dependances.courriel ?? (c.courriel ? courrielSmtp(c.courriel.smtp, c.courriel.de) : null);
  // (12/12/2026) Sur un serveur d'essai qui a une boîte d'essai, chaque e-mail s'y garde aussi (serveur/boite-essai.ts).
  const boite = c.boiteEssai ? new BoiteEssai() : null;
  const relais = boite ? avecBoite(boite, relaisReel) : relaisReel;
  const envoiCourriel = relais ? avecTrace(pool, relais) : null;
  if (envoiCourriel) ctx.courriel = { envoi: envoiCourriel, adresse: () => publique, console: () => (c.adresseConsole ? `${c.adresseConsole}/console` : `${publique}/console`) };
  const collecte = new Collecte();
  const app = creerApp(ctx, routesDuServeur(ctx, { veille: c.veille, consoleFraisMs: c.consoleFraisMs }), { proxy: c.proxy, collecte });
  if (boite && c.boiteEssai) routeBoiteEssai(app, boite, c.boiteEssai);
  // (1.390.225) L'horloge de l'essai vit avec la boîte d'essai : ailleurs, elle n'existe pas et ne décale rien.
  if (c.boiteEssai) { await reprendreLHorloge(pool); routeHorlogeEssai(app, pool, c.boiteEssai, c.horlogePas ?? null); }
  servirLesEcrans(app, c.web, c.version);
  const adresse = await app.listen({ port: c.port, host: c.hote });
  if (!publique) publique = adresse;

  // Le livreur des avis : un tour à la fois, jamais deux en même temps.
  const envoyer = dependances.envoyer ?? envoyerHttps;
  let tour: Promise<unknown> = Promise.resolve();
  let enCours = false;
  const minuterie = setInterval(() => {
    if (enCours) return;
    enCours = true;
    tour = suivreTour(pool, 'livreur', () => livrerAvis(pool, envoyer)).catch((e: unknown) => { noterPanne('tâche livrerAvis', e); }).finally(() => { enCours = false; });
  }, c.livreurMs);

  // (1.390.312) Le lecteur des factures envoyées en lot (achats/lecture-fond.ts) : une à la fois, un seul tour à la fois.
  let lecture: Promise<unknown> = Promise.resolve();
  let enLecture = false;
  const lecteurFond = setInterval(() => {
    if (enLecture || !ctx.lecteurIA?.disponible) return;
    enLecture = true;
    lecture = suivreTour(pool, 'lecteur', () => tourDuLecteur(ctx)).catch((e: unknown) => { noterPanne('tâche tourDuLecteur', e); }).finally(() => { enLecture = false; });
  }, c.lectureFondMs);

  // Le filet du paiement en ligne (brique 78) : chaque minute, les demandes restées ouvertes se
  // redemandent au prestataire ; un seul tour à la fois.
  let verification: Promise<unknown> = Promise.resolve();
  let verifie = false;
  const veilleur = setInterval(() => {
    if (verifie) return;
    verifie = true;
    verification = suivreTour(pool, 'paiements', async () => ({ encaisses: await verifierEnAttente(ctx) })).catch((e: unknown) => { noterPanne('tâche verifierEnAttente', e); }).finally(() => { verifie = false; });
  }, c.verificationMs);

  // (1.390.323) Le ménage des liens du mois (base 0265) : chaque heure ; un seul tour à la fois.
  let menageLiens = false;
  const menagere = setInterval(() => {
    if (menageLiens) return;
    menageLiens = true;
    void suivreTour(pool, 'liens', () => menageDesLiens(ctx)).catch((e: unknown) => { noterPanne('tâche menageDesLiens', e); }).finally(() => { menageLiens = false; });
  }, 3_600_000);

  // Le facteur de la TTN (brique 82) : les pièces signées à déposer, celles déposées à relire ; un seul
  // tour à la fois.
  let tournee: Promise<unknown> = Promise.resolve();
  let enTournee = false;
  const facteur = setInterval(() => {
    if (enTournee || !c.ttn) return;
    enTournee = true;
    tournee = suivreTour(pool, 'facteur', async () => ({ avancees: await envoyerALaTtn(ctx) })).catch((e: unknown) => { noterPanne('tâche envoyerALaTtn', e); }).finally(() => { enTournee = false; });
  }, c.ttnMs);

  // Les factures périodiques émises seules (brique 129) : au démarrage (un serveur redémarré plus souvent qu'une fois
  // l'heure ne les oublierait pas), puis chaque heure, les contrats dus ; un seul tour à la fois.
  let echeancier: Promise<unknown> = Promise.resolve();
  let enEcheances = false;
  const tourDesContrats = () => {
    if (enEcheances) return;
    enEcheances = true;
    echeancier = suivreTour(pool, 'contrats', () => emettreLesContrats(ctx)).catch((e: unknown) => { noterPanne('tâche emettreLesContrats', e); }).finally(() => { enEcheances = false; });
  };
  tourDesContrats();
  const contrats = setInterval(tourDesContrats, c.contratsMs);

  // Les alertes par e-mail de la messagerie (lot messagerie) et du support (docs/support.md) : chaque minute, qui a un
  // message ou une réponse à lire depuis cinq minutes, et (1.116.0) les relances des pièces demandées restées sans
  // réponse à leur date, et (1.118.0) les e-mails des factures de l'abonnement, émises puis payées ; et (1.390.479) l'équipe
  // de SkanFact, quand un client lui écrit ; un seul tour à la fois, et rien sans relais d'e-mails.
  let alertes: Promise<unknown> = Promise.resolve();
  let enAlertes = false;
  const postier = setInterval(() => {
    if (enAlertes || !ctx.courriel) return;
    enAlertes = true;
    alertes = suivreTour(pool, 'postier', async () => ({ alertes: await prevenirParCourriel(ctx) + await relancerLesDemandes(ctx) + await prevenirDesReponses(ctx) + await annoncerLesFactures(ctx) + await prevenirLEquipe(ctx) }))
      .catch((e: unknown) => { noterPanne('tâche prevenirParCourriel', e); }).finally(() => { enAlertes = false; });
  }, c.alertesMs);

  // Les factures au choix (1.119.0) et celles des cabinets (1.120.0) : chaque minute, les choix d'offre qui attendent
  // leur facture, puis les périodes de cabinet à facturer ; un seul tour à la fois, là où la facture au choix est branchée.
  let factures: Promise<unknown> = Promise.resolve();
  let enFactures = false;
  const facturier = setInterval(() => {
    if (enFactures || !ctx.factureAuChoix) return;
    enFactures = true;
    factures = suivreTour(pool, 'facturier', () => tourDuFacturier(ctx)).catch((e: unknown) => { noterPanne('tâche facturerLesChoix', e); }).finally(() => { enFactures = false; });
  }, c.facturierMs);

  // Les relances de l'abonnement (docs/abonnement.md) : au démarrage, puis chaque heure, les échéances proches ; un seul
  // tour à la fois, et rien sans relais d'e-mails.
  let relances: Promise<unknown> = Promise.resolve();
  let enRelances = false;
  const tourDesRelances = () => {
    if (enRelances || !ctx.courriel) return;
    enRelances = true;
    relances = suivreTour(pool, 'relances', async () => ({ parties: await relancerLesAbonnements(ctx) })).catch((e: unknown) => { noterPanne('tâche relancerLesAbonnements', e); }).finally(() => { enRelances = false; });
  };
  tourDesRelances();
  const relanceur = setInterval(tourDesRelances, c.relancesMs);

  // (1.390.350, 0271) Le téléphone perdu : chaque heure, les codes dont les 48 heures d'attente sont passées tombent.
  let retraits: Promise<unknown> = Promise.resolve();
  let enRetraits = false;
  const tourDesRetraits = () => {
    if (enRetraits) return;
    enRetraits = true;
    retraits = suivreTour(pool, 'retraits-code', async () => ({ retires: await executerRetraitsCode(ctx) })).catch((e: unknown) => { noterPanne('tâche executerRetraitsCode', e); }).finally(() => { enRetraits = false; });
  };
  tourDesRetraits();
  const retireur = setInterval(tourDesRetraits, c.relancesMs);

  // Les périodes payées d'avance qui commencent (0121, l'audit C01) : au démarrage, puis chaque heure, ce qu'elles
  // changent s'applique à leur jour (un client garde au pire une heure de plus ce qu'il avait payé, jamais moins).
  let bascules: Promise<unknown> = Promise.resolve();
  let enBascule = false;
  const tourDesEcheances = () => {
    if (enBascule) return;
    enBascule = true;
    bascules = suivreTour(pool, 'echeances', () => enTantQue(pool, null, async (tx) =>
      ({ commencees: Number((await tx.query('select plateforme.basculer_abonnements($1::date) n', [aujourdhuiATunis(ctx.maintenant?.() ?? new Date())])).rows[0]?.n ?? 0) })))
      .catch((e: unknown) => { noterPanne('tâche basculer_abonnements', e); }).finally(() => { enBascule = false; });
  };
  tourDesEcheances();
  const basculeur = setInterval(tourDesEcheances, c.relancesMs);

  // La relecture des chaînes d'empreintes (0115 ; docs/console.md C38) : au démarrage, puis chaque heure, un lot des
  // chaînes les moins récemment relues ; un seul tour à la fois.
  let relecture: Promise<unknown> = Promise.resolve();
  let enRelecture = false;
  const tourDesChaines = () => {
    if (enRelecture) return;
    enRelecture = true;
    relecture = suivreTour(pool, 'chaines', () => relireLesChaines(pool)).catch((e: unknown) => { noterPanne('tâche relireLesChaines', e); }).finally(() => { enRelecture = false; });
  };
  tourDesChaines();
  const gardien = setInterval(tourDesChaines, CHAINES_PAS_MS);
  // Une relecture demandée depuis la console (0142 ; docs/console.md C66) : cherchée chaque minute, faite ici, une à la fois.
  // Elle note elle-même où elle en est (la console le montre) ; une panne laisse la demande ouverte, reprise cinq minutes après.
  let relectureDemandee: Promise<unknown> = Promise.resolve();
  let enRelectureDemandee = false, arretDemande = false;
  const demandesDeRelecture = setInterval(() => {
    if (enRelectureDemandee) return;
    enRelectureDemandee = true;
    relectureDemandee = faireLaRelectureDemandee(pool, () => new Date(), () => arretDemande).catch((e: unknown) => { noterPanne('tâche faireLaRelectureDemandee', e); }).finally(() => { enRelectureDemandee = false; });
  }, DEMANDES_PAS_MS);

  // Les adresses de l'entrée (0143 ; docs/console.md C67) : au démarrage puis chaque demi-minute, ce qui a été compté part
  // à la base et la liste des adresses bloquées en revient ; le dernier compte part à l'arrêt.
  const lesAdresses = ctx.adresses;
  let passage: Promise<unknown> = Promise.resolve();
  let enPassage = false;
  const passerLesAdresses = () => {
    if (enPassage || !lesAdresses) return;
    enPassage = true;
    passage = lesAdresses.passer(pool).catch((e: unknown) => { noterPanne('tâche passerLesAdresses', e); }).finally(() => { enPassage = false; });
  };
  passerLesAdresses();
  const portier = setInterval(passerLesAdresses, ADRESSES_PAS_MS);

  // Les mesures du service (docs/console.md, C12) : chaque minute, ce qui s'est ajouté part dans la base ; un envoi à la
  // fois (une base lente ne les empile pas), et le dernier part à l'arrêt (une installation ne perd pas sa minute).
  const exemplaire = nomExemplaire(os.hostname(), new URL(adresse).port);
  let mesures: Promise<unknown> = Promise.resolve();
  let enMesures = false;
  const mesureur = setInterval(() => {
    if (enMesures) return;
    enMesures = true;
    mesures = suivreTour(pool, 'mesureur', () => envoyerMesures(pool, exemplaire, collecte)).catch(() => undefined).finally(() => { enMesures = false; });
  }, c.mesuresMs);

  return {
    adresse,
    arreter: async () => {
      clearInterval(minuterie);
      clearInterval(lecteurFond);
      clearInterval(menagere);
      clearInterval(veilleur);
      clearInterval(facteur);
      clearInterval(contrats);
      clearInterval(postier);
      clearInterval(relanceur); clearInterval(retireur);
      clearInterval(facturier);
      clearInterval(basculeur);
      clearInterval(mesureur);
      clearInterval(gardien);
      clearInterval(demandesDeRelecture);
      clearInterval(portier);
      arretDemande = true;
      await tour;
      await lecture;
      await verification;
      await tournee;
      await echeancier;
      await alertes;
      await factures;
      await relances; await retraits;
      await bascules;
      await relecture;
      await relectureDemandee;
      await passage;
      await app.close();
      if (c.boiteEssai) remettreALHeure();
      await lesAdresses?.passer(pool).catch(() => undefined);
      await mesures;
      await envoyerMesures(pool, exemplaire, collecte);
      await ctx.imprimeur?.arreter();
      await pool.end();
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const c = lireConfiguration(process.env);
    const s = await demarrer(c);
    console.log(`SkanFact écoute sur ${s.adresse} (${c.environnement})`);
    const fin = () => { void s.arreter().then(() => process.exit(0)); };
    process.on('SIGTERM', fin);
    process.on('SIGINT', fin);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(e instanceof ConfigurationFausse ? 2 : 1);
  }
}
