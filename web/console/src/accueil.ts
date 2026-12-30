// Ce que dit une ligne de l'accueil (serveur/console/accueil.ts la range, decider.ts la décide) : de qui on parle, une phrase
// courte, où elle en est (une couleur, une forme ET des mots, ou un montant), et LE geste qui la règle. Le détail reste sur
// l'écran que ce geste ouvre : ici, on choisit par quoi commencer. Pur (tests/console/accueil.test.ts).
import { dire, maj, phrase, selon, titre, typo } from './langue.ts';
import { dans, heureDe, jourCourt, jourDe, jourProche, joursEntre, quand } from './temps.ts';
import { minutes } from './nombres.ts';
import { montant } from './argent.ts';
import type { Canal, Contexte, Etape, NomIcone } from './types.ts';

// `cabinet` (0239, CONS3-2) : une facture d'abonnement d'un cabinet mène à la fiche du cabinet.
export type Qui = { id: string; nom: string; cabinet?: boolean };
type Offre = 'essentiel' | 'complet';
type Periodicite = 'annuel' | 'mensuel';
export type Ligne =
  | { sorte: 'service'; ouvre: 'service'; cle: string; titre: string; faire: string; regle: string | null; depuis: string; grave: boolean }
  // 0130 : un secret à renouveler bientôt, ou en retard (jamais sa valeur).
  | { sorte: 'secret'; ouvre: 'service'; nom: string; echeance: string; jours: number }
  | { sorte: 'veille_silencieuse'; ouvre: 'service'; derniere: string }
  // 0135 : un accès d'urgence qui attend, ou qui a servi cette semaine (la direction seule).
  | { sorte: 'urgence'; ouvre: 'equipe'; id: string; nom: string; etat: 'attend' | 'servi'; ouvertLe: string; jusqua: string; serviLe: string | null; par: string | null; machine: boolean }
  | { sorte: 'en_retard'; ouvre: 'fiche'; entreprise: Qui; echeance: string; lectureSeuleLe: string; jours: number; apresEssai: boolean }
  | { sorte: 'lecture_seule'; ouvre: 'fiche'; entreprise: Qui; depuis: string; raison: 'essai_termine' | 'non_renouvele' | 'resilie' | 'suspendu' }
  | { sorte: 'essai_sans_usage'; ouvre: 'fiche'; entreprise: Qui; jusquAu: string; jours: number; proprietaire: { nom: string; email: string } | null }
  | { sorte: 'support'; ouvre: 'support'; demande: { id: string; numero: number; sujet: string; canal: Canal }; entreprise: Qui; demandeur: string; heures: number; depuis: string; urgente: boolean }
  // 0323 : une demande qu'on avait reportée, et dont c'est le jour ; `mot`, ce qu'on s'était laissé (rien : personne n'a dit pourquoi).
  | { sorte: 'a_reprendre'; ouvre: 'support'; demande: { id: string; numero: number; sujet: string; canal: Canal }; entreprise: Qui; demandeur: string; au: string; par: string | null; mot: string }
  // L'argent (0113), pour la direction : une facture payée puis défaite, une facture qui attend d'être émise, un trop-perçu.
  | { sorte: 'facture_defaite'; ouvre: 'fiche'; entreprise: Qui; numero: string | null; payeeLe: string; fin: string; ecran: string; cause: 'avoir' | 'reglement'; trop: string | null }
  | { sorte: 'a_emettre'; ouvre: 'facture'; entreprise: Qui; debut: string; fin: string; prepareLe: string; jours: number; ecran: string }
  | { sorte: 'designer_editeur'; ouvre: 'reglages'; bloquees: number }
  | { sorte: 'a_facturer'; ouvre: 'fiche'; entreprise: Qui; jusquAu: string; jours: number; offre: Offre; periodicite: Periodicite }
  | { sorte: 'offre_choisie'; ouvre: 'fiche'; entreprise: Qui; offre: Offre; periodicite: Periodicite; le: string; par: string | null; refus?: string | null; rib?: 'attend' | 'pose' | null }
  // 0172 : la facture d'une période de cabinet que le serveur n'a pas pu faire seul, et pourquoi.
  | { sorte: 'facture_cabinet'; ouvre: 'cabinet'; cabinet: Qui; debut: string; le: string; motif: string; rib?: 'attend' | 'pose' | null }
  | { sorte: 'trop_percu'; ouvre: 'paiements'; entreprise: Qui; numero: string | null; trop: string; devise: string; annulee: boolean; ecran: string }
  // 0129 : une facture contestée qui attend sa régularisation depuis une semaine.
  | { sorte: 'contestation'; ouvre: 'fiche'; entreprise: Qui; numero: string | null; ouverteLe: string; jours: number }
  // 0138 : un remboursement déclaré que SkanFact n'a pas encore noté sur la facture.
  | { sorte: 'remboursement_a_noter'; ouvre: 'paiements'; entreprise: Qui; numero: string | null; montant: string; le: string | null }
  // 0131 : la sortie d'un client dont le contrat a pris fin, et ce qui reste à faire.
  | { sorte: 'sortie'; ouvre: 'fiche'; entreprise: Qui; fin: string; jours: number; restantes: Etape[] }
  // 0144 : une demande d'effacement à décider (son échéance de réponse), ou accordée et à faire.
  | { sorte: 'effacement'; ouvre: 'donnees'; id: string; ref: string; etat: 'a_decider' | 'a_faire'; echeance: string; jours: number }
  // 0322 : un rappel que l'équipe a posé sur un client, et dont le jour est venu.
  | { sorte: 'rappel'; ouvre: 'fiche'; entreprise: Qui; id: string; le: string; texte: string; par: string; jours: number }
  // 0145 : un partenaire en pause ; des envois à la TTN qui ne partent plus depuis des heures.
  | { sorte: 'pause'; ouvre: 'service'; partenaire: 'ttn' | 'relances'; jusquAu: string; motif: string }
  | { sorte: 'envois_en_panne'; ouvre: 'service'; n: number; depuis: string; heures: number }
  // 0330 : un incident ouvert ; `public`, la page d'état le dit aux clients.
  | { sorte: 'incident'; ouvre: 'service'; id: string; ref: string; titre: string; niveau: 'mineur' | 'majeur' | 'critique'; ouvertLe: string; public: boolean };

export type Groupe = 'maintenant' | 'aujourdhui' | 'semaine';
export type LigneRangee = Ligne & {
  repere: string; groupe: Groupe; gravite: 0 | 1 | 2 | 3; reportMax: string | null; roles: string[];
  enPlus: { pieces?: number; reste?: { montant: string; devise: string }; ht?: string };
  a: { id: string; nom: string } | null; report: { au: string; par: string | null } | null;
};

// Où elle en est : `mal` (rouge, un triangle), `attend` (orange, un losange), `calme` (gris, un carré) ; ou un montant.
export type Situation = { ton: 'mal' | 'attend' | 'calme'; texte: string } | { montant: string };
// Son geste : un écran à ouvrir, une fenêtre qui s'ouvre ici même (écrire au client, préparer sa facture), ou un rappel qu'on clôt d'un clic.
export type Geste = { texte: string; href: string; ailleurs?: boolean } | { texte: string; ecrire: Contexte } | { texte: string; facturer: true } | { texte: string; clore: string };
export type Vue = { icone: NomIcone; titre: string; client: Qui | null; phrase: string; situation: Situation | null; geste: Geste; donnee?: boolean };

const J = 'console.ecran.jour';
const ficheDe = (q: Qui) => (q.cabinet ? `#/cabinets/${q.id}` : `#/clients/${q.id}`);
const versFiche = (q: Qui, onglet = ''): Geste => ({ texte: titre('console.ecran.decider.ouvrir_fiche'), href: `${ficheDe(q)}${onglet}` });
const factureDe = (numero: string | null) => numero ?? dire('console.ecran.decider.sans_numero');
const offreEnMots = (o: Offre, p: Periodicite) => dire('console.ecran.abo.offre_periodicite', { offre: dire(`console.ecran.abo.offre.${o}`), periodicite: dire(`console.ecran.abo.periodicite.${p}`) });
const depuis = (instant: string, maintenant: number) => minutes(Math.max(1, (maintenant - Date.parse(instant)) / 60_000));

// Une facture payée puis défaite, en mots : sa cause dit le geste (0113). Annulée par un avoir et payée quand même, elle
// dit aussi ce qui est à rendre : une seule ligne pour un seul événement. (La fiche du client l'écrit ainsi, en entier.)
export function defaiteEnMots(l: { numero: string | null; payeeLe: string; fin: string; cause: 'avoir' | 'reglement'; trop: string | null }): string {
  const v = { numero: factureDe(l.numero), le: jourCourt(jourDe(l.payeeLe)), fin: jourCourt(l.fin) };
  if (l.cause === 'reglement') return phrase('console.ecran.decider.defaite', v);
  return l.trop ? phrase('console.ecran.decider.defaite_avoir_trop', { ...v, montant: montant(l.trop) }) : phrase('console.ecran.decider.defaite_avoir', v);
}

export function voir(l: LigneRangee, aujourdhui: string, factureIci: boolean, maintenant = Date.now()): Vue {
  const le = (jour: string) => jourProche(jour, aujourdhui);
  const client = 'entreprise' in l ? l.entreprise : null;
  const p = (cle: string, valeurs: Record<string, string | number> = {}) => phrase(`${J}.ligne.${cle}`, valeurs);
  const s = (ton: 'mal' | 'attend' | 'calme', cle: string, valeurs: Record<string, string | number> = {}): Situation => ({ ton, texte: titre(`${J}.etat.${cle}`, valeurs) });
  const facturer = (q: Qui): Geste => (factureIci && !q.cabinet ? { texte: titre(`${J}.geste.facturer`), facturer: true } : versFiche(q));
  // Ce qu'il a déjà fait, et ce qu'il doit : de quoi savoir qui appeler d'abord.
  const pieces = l.enPlus.pieces ? ` ${maj(selon(l.enPlus.pieces, `${J}.pieces`))}.` : '';
  const doit = l.enPlus.reste ? ` ${p('doit', { montant: montant(l.enPlus.reste.montant) })}` : '';
  switch (l.sorte) {
    case 'service': {
      // Une chaîne d'empreintes (0115, 0142) : son geste est sur l'écran Sécurité (ouvrir l'incident, relire).
      const securite = l.cle.startsWith('chaine');
      return { icone: 'serveur', titre: typo(maj(l.titre)), client: null, donnee: true,
        // Ce qui est en jeu, en clair ; ce qu'il faut taper sur le serveur se lit sur la page de l'alerte.
        phrase: l.regle ? phrase(`console.ecran.service.regle.${l.regle}.enjeu`) : typo(maj(l.faire)),
        situation: !l.depuis ? null : l.grave ? s('mal', 'depuis', { duree: depuis(l.depuis, maintenant) }) : s('calme', 'signale', { quand: quand(l.depuis, aujourdhui) }),
        geste: securite ? { texte: titre('console.ecran.decider.ouvrir_securite'), href: '#/service/securite' } : { texte: titre('console.ecran.decider.ouvrir_alerte'), href: '#/service/incidents?sujet=alerte' } };
    }
    case 'incident':
      return { icone: 'alerte', titre: maj(l.titre), client: null, donnee: true, phrase: p(l.public ? 'incident_dit' : 'incident_tu', { gravite: dire(`console.ecran.service.in.page.incident_${l.niveau}`), ref: l.ref }),
        situation: s(l.niveau === 'mineur' ? 'attend' : 'mal', 'depuis', { duree: depuis(l.ouvertLe, maintenant) }),
        geste: { texte: titre('console.ecran.decider.ouvrir_incident'), href: `#/service/incidents?sujet=${l.id}` } };
    case 'secret':
      return { icone: 'cadenas', titre: maj(l.nom), client: null, donnee: true, phrase: p('secret'),
        situation: l.jours < 0 ? s('mal', l.jours === -1 ? 'retard_1' : 'retard_n', { n: -l.jours }) : s(l.jours <= 7 ? 'attend' : 'calme', 'renouveler', { quand: le(l.echeance) }),
        geste: { texte: titre('console.ecran.decider.ouvrir_securite'), href: '#/service/securite' } };
    case 'urgence': {
      const qui = l.machine ? dire('console.ecran.decider.urgence_machine') : l.par ?? dire('console.ecran.decider.urgence_quelquun');
      return { icone: 'cadenas', titre: l.nom, client: null, donnee: true, phrase: p(l.etat === 'attend' ? 'urgence_attend' : 'urgence_servi', { qui }),
        situation: l.etat === 'attend' ? s('attend', 'jusqua', { quand: quand(l.jusqua, aujourdhui) }) : s('calme', 'servi', { quand: quand(l.serviLe ?? l.ouvertLe, aujourdhui) }),
        geste: { texte: titre('console.ecran.decider.ouvrir_equipe'), href: '#/equipe' } };
    }
    case 'veille_silencieuse':
      return { icone: 'alerte', titre: titre('console.ecran.decider.veille_titre'), client: null, phrase: p('veille'), situation: s('mal', 'depuis', { duree: depuis(l.derniere, maintenant) }),
        geste: { texte: titre('console.ecran.decider.ouvrir_service'), href: '#/service' } };
    case 'envois_en_panne':
      return { icone: 'alerte', titre: titre(l.n === 1 ? `${J}.ligne.panne_titre_1` : `${J}.ligne.panne_titre_n`, { n: l.n }), client: null, phrase: p('panne'), situation: s('mal', 'depuis', { duree: depuis(l.depuis, maintenant) }),
        geste: { texte: titre('console.ecran.decider.ouvrir_travaux'), href: '#/service/travaux' } };
    case 'pause':
      return { icone: 'sablier', titre: titre('console.ecran.decider.pause_titre', { nom: dire(`console.ecran.service.tr.p.${l.partenaire}.nom`) }), client: null, phrase: p('pause', { motif: l.motif }), donnee: true,
        situation: s('calme', 'reprend', { quand: jourDe(l.jusquAu) === aujourdhui ? dire('console.ecran.temps.a_heure', { heure: heureDe(l.jusquAu) }) : quand(l.jusquAu, aujourdhui) }),
        geste: { texte: titre('console.ecran.decider.ouvrir_travaux'), href: '#/service/travaux' } };
    case 'support':
      return { icone: 'bulle', titre: l.entreprise.nom, client, donnee: true, phrase: p('support', { sujet: l.demande.sujet, qui: l.demandeur }),
        situation: l.urgente ? s('mal', l.heures < 1 ? 'urgente_0' : 'urgente', { n: l.heures }) : s('attend', 'attend', { n: l.heures }),
        geste: { texte: titre('console.ecran.decider.repondre'), href: `#/support?demande=${l.demande.id}` } };
    case 'a_reprendre':
      return { icone: 'bulle', titre: l.entreprise.nom, client, donnee: true, phrase: l.mot ? p('reprendre_mot', { sujet: l.demande.sujet, mot: l.mot }) : p('support', { sujet: l.demande.sujet, qui: l.demandeur }),
        situation: s('calme', 'a_reprendre'), geste: { texte: titre(`${J}.geste.demande`), href: `#/support?demande=${l.demande.id}` } };
    case 'en_retard':
      return { icone: 'calendrier', titre: l.entreprise.nom, client, phrase: `${p(l.apresEssai ? 'essai_fini' : doit ? 'abonnement_fini_doit' : 'abonnement_fini', { quand: le(l.echeance) })}${doit}${l.apresEssai ? pieces : ''}`,
        situation: s(l.groupe === 'semaine' ? 'calme' : 'attend', 'lecture', { quand: le(l.lectureSeuleLe) }), geste: { texte: titre(`${J}.geste.ecrire`), ecrire: l.apresEssai ? 'essai_fini' : 'en_retard' } };
    case 'lecture_seule':
      return { icone: 'cadenas', titre: l.entreprise.nom, client, phrase: `${p(`lecture.${l.raison}`)}${l.raison === 'essai_termine' ? pieces : ''}`,
        situation: l.enPlus.reste ? { montant: montant(l.enPlus.reste.montant) } : s('calme', 'lecture_depuis', { quand: le(l.depuis) }), geste: { texte: titre(`${J}.geste.ecrire`), ecrire: 'lecture_seule' } };
    case 'essai_sans_usage':
      return { icone: 'sablier', titre: l.entreprise.nom, client, phrase: p('sans_usage'), situation: s(l.jours <= 2 ? 'attend' : 'calme', 'fin_essai', { quand: le(l.jusquAu) }),
        geste: { texte: titre(`${J}.geste.ecrire`), ecrire: 'essai' } };
    case 'a_facturer':
      return { icone: 'facture', titre: l.entreprise.nom, client, phrase: p('a_facturer', { quoi: offreEnMots(l.offre, l.periodicite), quand: le(l.jusquAu) }),
        situation: l.enPlus.ht ? { montant: dire(`${J}.ht`, { montant: montant(l.enPlus.ht) }) } : s('attend', 'fin', { quand: le(l.jusquAu) }), geste: facturer(l.entreprise) };
    case 'offre_choisie': {
      // Sa facture part d'elle-même une fois le RIB posé : la préparer à la main en ferait deux.
      const seule = l.rib === 'attend' || l.rib === 'pose';
      return { icone: 'facture', titre: l.entreprise.nom, client, donnee: !!l.refus && !l.rib,
        phrase: p(l.rib === 'attend' ? 'choisie_rib' : l.rib === 'pose' ? 'choisie_rib_pose' : l.refus ? 'choisie_refus' : 'choisie', { quoi: offreEnMots(l.offre, l.periodicite), motif: l.refus ?? '' }),
        situation: l.enPlus.ht ? { montant: dire(`${J}.ht`, { montant: montant(l.enPlus.ht) }) } : s('attend', 'choisie', { quand: le(jourDe(l.le)) }), geste: seule ? versFiche(l.entreprise) : facturer(l.entreprise) };
    }
    case 'facture_cabinet':
      return { icone: 'facture', titre: l.cabinet.nom, client: { ...l.cabinet, cabinet: true }, donnee: !l.rib, phrase: p(l.rib === 'attend' ? 'cabinet_rib' : l.rib === 'pose' ? 'cabinet_rib_pose' : 'cabinet', { debut: jourCourt(l.debut), motif: l.motif }),
        situation: s('attend', 'essaye', { quand: le(jourDe(l.le)) }), geste: { texte: titre('console.ecran.decider.ouvrir_cabinet'), href: `#/cabinets/${l.cabinet.id}` } };
    case 'designer_editeur':
      return { icone: 'facture', titre: titre('console.ecran.decider.designer_titre'), client: null, phrase: p('designer'), situation: l.bloquees ? s('attend', l.bloquees === 1 ? 'bloquees_1' : 'bloquees_n', { n: l.bloquees }) : null,
        geste: { texte: titre('console.ecran.decider.designer_bouton'), href: '#/reglages?onglet=factures' } };
    case 'a_emettre':
      return { icone: 'facture', titre: l.entreprise.nom, client, phrase: p('a_emettre', { debut: jourCourt(l.debut), fin: jourCourt(l.fin), le: le(jourDe(l.prepareLe)) }), situation: s('attend', 'a_emettre'),
        geste: { texte: titre(`${J}.geste.emettre`), href: l.ecran, ailleurs: true } };
    case 'facture_defaite':
      return { icone: 'alerte', titre: l.entreprise.nom, client, phrase: p(l.cause === 'reglement' ? 'defaite' : 'defaite_avoir', { numero: factureDe(l.numero), fin: jourCourt(l.fin) }),
        situation: l.trop ? { montant: montant(l.trop) } : s('attend', 'defaite'), geste: { texte: titre(`${J}.geste.factures`), href: `${ficheDe(l.entreprise)}?onglet=factures` } };
    case 'contestation':
      return { icone: 'alerte', titre: l.entreprise.nom, client, phrase: p('contestation', { numero: factureDe(l.numero), le: le(l.ouverteLe) }), situation: s('attend', 'attend_jours', { n: l.jours }),
        geste: { texte: titre(`${J}.geste.factures`), href: `${ficheDe(l.entreprise)}?onglet=factures` } };
    case 'remboursement_a_noter':
      return { icone: 'echange', titre: l.entreprise.nom, client, phrase: p('remboursement', { numero: factureDe(l.numero) }), situation: { montant: montant(l.montant) },
        geste: { texte: titre('console.ecran.decider.ouvrir_a_rendre'), href: '#/paiements?vue=a-rendre' } };
    case 'trop_percu':
      return { icone: 'echange', titre: l.entreprise.nom, client, phrase: p(l.annulee ? 'trop_annulee' : 'trop', { numero: factureDe(l.numero) }), situation: { montant: montant(l.trop) },
        geste: { texte: titre('console.ecran.decider.ouvrir_a_rendre'), href: '#/paiements?vue=a-rendre' } };
    case 'sortie':
      return { icone: 'sortir', titre: l.entreprise.nom, client, phrase: l.restantes.length ? p('sortie', { quoi: l.restantes.map((e) => dire(`console.ecran.sortie.reste.${e}`)).join(dire('console.ecran.sortie.et')) }) : p('sortie_reglee'),
        situation: s('calme', joursEntre(aujourdhui, l.fin) > 0 ? 'part' : 'parti', { quand: le(l.fin) }), geste: { texte: titre(`${J}.geste.sortie`), href: ficheDe(l.entreprise) } };
    case 'rappel':
      return { icone: 'horloge', titre: l.entreprise.nom, client, donnee: true, phrase: p('rappel', { texte: l.texte, qui: l.par }), situation: l.jours > 0 ? s('attend', 'prevu', { quand: le(l.le) }) : s('calme', 'prevu', { quand: le(l.le) }),
        geste: { texte: titre(`${J}.geste.fait`), clore: l.id } };
    case 'effacement':
      return { icone: 'personne', titre: titre(`${J}.ligne.effacement_titre`, { ref: l.ref }), client: null, phrase: p(l.etat === 'a_faire' ? 'effacement_faire' : 'effacement'),
        situation: l.etat === 'a_faire' ? s('attend', 'a_faire') : l.jours < 0 ? s('mal', l.jours === -1 ? 'retard_1' : 'retard_n', { n: -l.jours }) : s(l.jours <= 3 ? 'attend' : 'calme', 'reponse_due', { quand: dans(l.echeance, aujourdhui) }),
        geste: { texte: titre('console.ecran.decider.ouvrir_donnees'), href: `#/donnees?demande=${l.id}` } };
  }
}

// L'accès d'urgence de l'équipe (0135) se range avec le service : la sécurité de la console, pas un client.
export const estService = (l: Ligne) => l.ouvre === 'service' || l.ouvre === 'equipe';
