// « Travaux et envois » en mots (docs/console.md C25, C69 et § 1.390.523 ; ecrans/Travaux.tsx) : l'état en une phrase, ce qui est à débloquer et par qui,
// chez qui ça part, et ce que le serveur fait tout seul. Pur : rien ne se dessine ici, et tests/console/travaux-en-mots-1390-523.test.ts le relit.
import { dire, maj, phrase, selon, titre } from './langue.ts';
import { entier, minutes } from './nombres.ts';
import { jusqua, quand } from './temps.ts';

const T = 'console.ecran.service.tr';

// ── Ce que le serveur rend (serveur/console/travaux.ts) ───────────────────────────────────────────────────────────────
export type Partenaire = 'ttn' | 'signature' | 'sms' | 'paiements' | 'relances' | 'courriel';
type Compte = { n: number; bons: number; refus: number };
export type Pausable = 'ttn' | 'relances';
export type Pause = { id: string; partenaire: Pausable; le: string; jusquAu: string; motif: string; par: string; leveeLe: string | null; enCours: boolean };
export type EtatTour = 'bon' | 'refus' | 'casse' | 'echec' | 'arrete' | 'jamais';
export type Tour = {
  nom: string; pasMs: number; branche: 'ttn' | 'courriel' | 'lecture' | 'facture' | null; etat: EtatTour;
  tour: { le: string; dureeMs: number; ok: boolean; compte: Record<string, number>; echecLe: string | null; echec: string | null } | null;
};
export type ARegarder = {
  sorte: 'ttn' | 'signature' | 'paiement'; cle: string; entreprise: { id: string; nom: string } | null; statut: string;
  essais: number | null; prochain: string | null; deposeLe: string | null; depuis: string; pieces: number | null;
  attente: 'seul' | 'entreprise'; motifCle: string | null; motifTexte: string | null;
};
export type Travaux = {
  maintenant: string; aujourdhui: string; tours: Tour[];
  partenaires: { nom: Partenaire; jours: (Compte & { jour: string })[]; heures: (Compte & { heure: string })[] }[];
  ttn: { enFile: number; medianeS: number | null }; pauses: Pause[]; enPanne: { n: number; depuis: string | null; heures: number }; aRegarder: ARegarder[];
  branches: { ttn: boolean; courriel: boolean; signature: boolean; sms: boolean; paiements: boolean; lecture: boolean; facture: boolean };
};
export type Ton = 'bon' | 'attend' | 'mal' | 'calme';

// La pause en cours d'un partenaire (la même règle que le serveur : serveur/console/travaux.ts, pauseEnCours).
export const pauseDe = (d: Pick<Travaux, 'pauses' | 'maintenant'>, p: Partenaire): Pause | null =>
  d.pauses.find((x) => x.partenaire === p && x.enCours && Date.parse(x.jusquAu) > Date.parse(d.maintenant)) ?? null;
// Un partenaire qu'aucun réglage ne branche sur ce serveur (la TTN sans adresse, DigiGo, le relais d'e-mails, les SMS, le paiement en ligne) ; les relances
// partent par le relais d'e-mails.
const estBranche = (d: Travaux, p: Partenaire) => d.branches[p === 'relances' ? 'courriel' : p];

// ── Ce que le serveur fait tout seul ───────────────────────────────────────────────────────────────────────
// Ce que chaque tâche compte, dans l'ordre où on le dit ; ce qu'une tâche rend d'autre (combien de contrats regardés) ne se montre pas.
const COMPTES: Readonly<Record<string, readonly string[]>> = {
  facteur: ['avancees'], paiements: ['encaisses'], lecteur: ['lues', 'pasLues', 'reportees'], contrats: ['emises', 'refusees'], facturier: ['emises', 'refusees'], relances: ['parties'],
  echeances: ['commencees'], postier: ['alertes'], livreur: ['livres', 'echecs'], 'retraits-code': ['retires'], liens: ['fichiers', 'brouillons'],
  chaines: ['cassees', 'contenusCasses', 'maillons', 'pieces'],
};
function compteEnMots(t: Tour): string | null {
  const cles = COMPTES[t.nom];
  if (!cles || !t.tour) return null;
  const compte = t.tour.compte, dits = cles.filter((c) => (compte[c] ?? 0) > 0).map((c) => selon(compte[c] ?? 0, `${T}.c.${t.nom}.${c}`, { n: entier(compte[c] ?? 0) }));
  return dits.length ? dits.join(', ') : dire(`${T}.c.rien`);
}
export type Tache = { nom: string; ton: Ton; titre: string; dit: string; effet: string; rythme: string; arretee?: true };
export function laTache(t: Tour, d: Travaux): Tache {
  // Ce que son arrêt empêche ; ou ce qu'elle a trouvé d'abîmé, quand elle tourne et que c'est son travail de le voir.
  const base = { nom: t.nom, titre: titre(`${T}.t.tour.${t.nom}`), effet: phrase(t.etat === 'casse' ? `${T}.e.${t.nom}_casse` : `${T}.e.${t.nom}`), rythme: dire(t.pasMs >= 3_600_000 ? `${T}.t.chaque_heure` : `${T}.t.chaque_minute`) };
  if (t.branche && !d.branches[t.branche]) return { ...base, ton: 'calme', dit: maj(dire(`${T}.t.debranche_${t.branche}`)) };
  if (!t.tour) return { ...base, ton: 'calme', dit: maj(dire(`${T}.t.jamais`)) };
  const q = { quand: quand(t.tour.le, d.aujourdhui) }, compte = compteEnMots(t);
  if (t.etat === 'arrete') return { ...base, ton: 'mal', arretee: true, dit: maj(dire(`${T}.t.arrete`, q)) };
  if (t.etat === 'echec') return { ...base, ton: 'mal', dit: maj(dire(`${T}.t.echec`, { ...q, nature: t.tour.echec ?? '—' })) };
  return { ...base, ton: t.etat === 'casse' ? 'mal' : t.etat === 'refus' ? 'attend' : 'bon', dit: maj(compte ? dire(`${T}.t.passee_fait`, { ...q, fait: compte }) : dire(`${T}.t.passee`, q)) };
}
const RANG: Record<Ton, number> = { mal: 0, attend: 1, bon: 2, calme: 3 };
export const lesTaches = (d: Travaux): Tache[] => d.tours.map((t) => laTache(t, d)).sort((a, b) => RANG[a.ton] - RANG[b.ton]);
// Combien tournent, parmi celles que ce serveur fait tourner : une tâche qu'aucun réglage ne branche ne manque pas.
export const tachesEnMots = (l: readonly Tache[]) => {
  const vues = l.filter((t) => t.ton !== 'calme').length, n = l.filter((t) => t.ton === 'bon').length;
  return maj(vues && n === vues ? dire(`${T}.t.toutes`, { n }) : selon(n, `${T}.t.tournent`, { total: vues }));
};

// ── À débloquer ───────────────────────────────────────────────────────────────────────────────────
// Une panne se réessaie toute seule ; un refus, un compte retenu, une signature ou un paiement échoués attendent l'entreprise (serveur : attenteDe).
export type EnvoiDit = { r: ARegarder; quoi: string; ton: Ton; statut: string; ou: string; suite: string; geste: 'reprendre' | 'prevenir' | null };
// Une facture pas encore déposée qui attend l'entreprise (son compte refusé, absent) est « retenue », pas « en attente ».
const statutVu = (r: ARegarder) => (r.sorte === 'ttn' && r.statut === 'a_envoyer' && r.attente === 'entreprise' ? 'retenue' : r.statut);
const PERDU: readonly string[] = ['refusee', 'echouee', 'echoue'];
// Les motifs que la console dit avec ses mots (le motif de l'application parle à l'entreprise : « branche-le ») ; un motif qu'elle ne connaît pas se lit tel
// quel, par la direction seule.
const MOTIFS: readonly string[] = ['ttn.sans_compte', 'ttn.compte_refuse', 'ttn.compte_illisible', 'ttn.depot_refuse', 'ttn.refusee', 'ttn.injoignable', 'ttn.panne'];
export function unEnvoi(r: ARegarder, d: Travaux): EnvoiDit {
  const seul = r.attente === 'seul', pause = r.sorte === 'ttn' ? pauseDe(d, 'ttn') : null;
  // Reprendre une panne de la TTN : la direction et la technique, et pas pendant une pause ; prévenir l'entreprise : la direction, qui seule sait de qui il s'agit.
  const reprendre = r.sorte === 'ttn' && seul && !pause && !!r.prochain && Date.parse(r.prochain) > Date.parse(d.maintenant);
  return {
    r, quoi: maj(dire(`${T}.g.quoi.${r.sorte}`)), ton: PERDU.includes(r.statut) ? 'mal' : 'attend', statut: titre(`${T}.l.statut.${statutVu(r)}`),
    ou: r.motifCle && MOTIFS.includes(r.motifCle) ? phrase(`${T}.l.m.${r.motifCle.replace('.', '_')}`) : r.motifTexte ?? phrase(`${T}.l.m.${r.sorte}_${r.statut}`),
    suite: seul && pause ? phrase(`${T}.l.suite.pause`, { jusqua: jusqua(pause.jusquAu, d.aujourdhui) }) : seul && r.prochain ? phrase(`${T}.l.prochain`, { quand: quand(r.prochain, d.aujourdhui) })
      : phrase(`${T}.l.suite.${r.sorte === 'ttn' && r.statut !== 'refusee' ? 'ttn_retenue' : r.sorte}`),
    geste: reprendre ? 'reprendre' : !seul && r.entreprise ? 'prevenir' : null,
  };
}
export type Bloque = { taches: Tache[]; panne: { n: number; dit: string; suite: string } | null; entreprise: EnvoiDit[]; seuls: EnvoiDit[]; n: number };
// `n` ne compte que ce qui attend quelqu'un : un envoi qui repart tout seul n'est pas à débloquer, sauf quand la TTN ne les prend plus depuis des heures.
export function aDebloquer(d: Travaux): Bloque {
  const taches = lesTaches(d).filter((t) => t.ton === 'mal'), envois = d.aRegarder.map((r) => unEnvoi(r, d));
  // Des factures que la TTN ne prend plus depuis des heures : elle n'y arrive pas toute seule, quelqu'un doit le savoir. En pause, on l'a voulu.
  const p = d.enPanne, panne = p.n > 0 && p.depuis && !pauseDe(d, 'ttn')
    ? { n: p.n, dit: maj(selon(p.n, `${T}.ep.titre`, { heures: p.heures })), suite: phrase(`${T}.ep.texte`, { quand: quand(p.depuis, d.aujourdhui) }) } : null;
  const entreprise = envois.filter((x) => x.r.attente === 'entreprise');
  return { taches, panne, entreprise, seuls: envois.filter((x) => x.r.attente === 'seul'), n: taches.length + (panne ? 1 : 0) + entreprise.length };
}

// Ce qui est parti (ou qui essaie) depuis minuit, et ce qui a été refusé, tous partenaires confondus. Une relance part par e-mail : elle est déjà comptée avec eux.
export function depuisMinuit(d: Pick<Travaux, 'partenaires'>): { n: number; refus: number } {
  const jour = d.partenaires.filter((p) => p.nom !== 'relances').map((p) => p.jours.at(-1)).filter((x) => x !== undefined);
  return { n: jour.reduce((s, x) => s + x.n, 0), refus: jour.reduce((s, x) => s + x.refus, 0) };
}

// ── L'état en une phrase ───────────────────────────────────────────────────────────────────────────────
export function etatDesTravaux(d: Travaux): { ton: Ton; dit: string; suite: string } {
  const b = aDebloquer(d), seuls = b.seuls.length, combien = (n: number, k: string) => (n ? [selon(n, `${T}.et.${k}`)] : []);
  const pauses = (['ttn', 'relances'] as const).map((p) => pauseDe(d, p)).filter((x) => x !== null), [premiere] = pauses;
  const enPause = premiere ? dire(`${T}.et.pause_${pauses.length > 1 ? 'deux' : premiere.partenaire}`) : null;
  // De quoi c'est fait ; ce que chacune empêche est sur sa ligne, juste dessous. Puis ce qui n'attend personne : une pause qu'on a voulue, ou ce qui repart tout
  // seul (une panne de la TTN l'a déjà nommé).
  if (b.n) {
    const quoi = [...combien(b.taches.length, 'taches'), ...(b.panne ? [dire(`${T}.et.panne`)] : []), ...combien(b.entreprise.length, 'entreprise')].join(', ');
    const aussi = enPause ?? (seuls && !b.panne ? selon(seuls, `${T}.et.seuls`) : null);
    return { ton: b.taches.length || b.panne ? 'mal' : 'attend', dit: maj(selon(b.n, `${T}.et.choses`)), suite: aussi ? phrase(`${T}.et.et_aussi`, { quoi, aussi }) : `${maj(quoi)}.` };
  }
  if (premiere && enPause) return { ton: 'attend', dit: maj(enPause), suite: pauses.length > 1 ? phrase(`${T}.et.pause_deux_sous`) : phrase(`${T}.et.pause_sous`, { jusqua: jusqua(premiere.jusquAu, d.aujourdhui) }) };
  // Rien n'est vert sans mesure : un serveur dont aucune tâche n'a laissé de trace ne dit pas que tout part.
  if (!lesTaches(d).some((t) => t.ton === 'bon' || t.ton === 'attend')) return { ton: 'calme', dit: titre(`${T}.et.non_mesure`), suite: phrase(`${T}.et.non_mesure_sous`) };
  if (seuls) return { ton: 'bon', dit: titre(`${T}.et.rien`), suite: `${maj(selon(seuls, `${T}.et.que_seuls`))}.` };
  const { n, refus } = depuisMinuit(d);
  return { ton: 'bon', dit: titre(`${T}.et.tout`), suite: phrase(`${T}.et.tout_sous`, { envois: selon(n, `${T}.et.envois`, { n: entier(n) }), refus: n ? `, ${selon(refus, `${T}.et.refus`, { n: entier(refus) })}` : '' }) };
}

// ── Chez qui ça part ─────────────────────────────────────────────────────────────────────────────────
export type Vue = 'jours' | 'heures';
export type Barre = { cle: string; quand: string; n: number; refus: number };
export type LigneDePartenaire = { id: Partenaire; nom: string; quoi: string; ton: Ton; etat: string; n: number; unite: string; barres: Barre[]; total: string; refus: string | null; reponse: string | null; pause: Pause | null };
const DE_LA_SORTE: Record<ARegarder['sorte'], Partenaire> = { ttn: 'ttn', signature: 'signature', paiement: 'paiements' };
// Ceux que ce serveur emploie, une ligne chacun ; ceux qu'aucun réglage ne branche et chez qui rien n'est parti se nomment ensemble, jamais à zéro. Une pause en
// cours garde sa ligne : c'est là qu'on la reprend.
export function lesPartenaires(d: Travaux, vue: Vue): { lignes: LigneDePartenaire[]; sans: string[] } {
  const lignes: LigneDePartenaire[] = [], sans: string[] = [];
  for (const p of d.partenaires) {
    const K = `${T}.p.${p.nom}`, nom = maj(dire(`${K}.nom`)), siens = d.aRegarder.filter((r) => DE_LA_SORTE[r.sorte] === p.nom), attendus = siens.filter((r) => r.attente === 'entreprise').length, seuls = siens.length - attendus;
    const branche = estBranche(d, p.nom), pause = pauseDe(d, p.nom), panne = p.nom === 'ttn' ? aDebloquer(d).panne : null;
    if (!branche && !siens.length && !pause && !p.jours.some((j) => j.n > 0)) { sans.push(dire(`${K}.nom`)); continue; }
    const barres: Barre[] = vue === 'jours' ? p.jours.map((x) => ({ cle: x.jour, quand: x.jour, n: x.n, refus: x.refus })) : p.heures.map((x) => ({ cle: x.heure, quand: x.heure, n: x.n, refus: x.refus }));
    const total = barres.reduce((s, x) => s + x.n, 0), refus = barres.reduce((s, x) => s + x.refus, 0), n = p.jours.at(-1)?.n ?? 0, m = d.ttn.medianeS;
    lignes.push({
      id: p.nom, nom, quoi: maj(dire(`${K}.quoi`)), n, unite: selon(n, `${K}.unite`), barres, pause,
      ton: !branche ? 'calme' : pause ? 'attend' : panne ? 'mal' : attendus ? 'attend' : 'bon',
      etat: maj(!branche ? dire(`${T}.p.debranche`) : pause ? dire(`${T}.pz.depuis`, { jusqua: jusqua(pause.jusquAu, d.aujourdhui) }) : panne ? selon(panne.n, `${T}.p.panne`)
        : attendus ? selon(attendus, `${T}.p.voir`) : seuls ? selon(seuls, `${T}.et.seuls`) : dire(`${T}.p.bien`)),
      total: maj(dire(vue === 'jours' ? `${T}.p.quatorze` : `${T}.p.vingt_quatre`, { n: entier(total) })),
      refus: refus ? selon(refus, `${T}.p.refus`, { n: entier(refus) }) : null,
      // En panne, dire qu'elle répond en trente-huit secondes serait faux.
      reponse: p.nom === 'ttn' && branche && !panne && m !== null ? dire(`${T}.p.mediane`, { duree: m < 120 ? `${entier(m)}\u00a0s` : minutes(Math.round(m / 60)) }) : null,
    });
  }
  return { lignes, sans };
}
