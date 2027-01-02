// « Le service », vue d'ensemble, en mots (docs/console.md § 1.390.521 ; ecrans/VueDuService.tsx) : l'état en une phrase, ce qui ne va pas en ce moment et
// ce que ça veut dire pour les clients, ce que la veille surveille, et ce qui s'est passé. Pur : rien ne se dessine ici, et
// tests/console/service-en-mots-1390-521.test.ts le relit.
import { dire, maj, phrase, selon, titre, typo } from './langue.ts';
import { decimal, duree, entier, minutes, pourCent } from './nombres.ts';
import type { Gravite, IdBrique } from './panne.ts';
import { dans, depuisQuand, ilYA, jourCourt, quand } from './temps.ts';
import type { NomIcone } from './types.ts';
import { nomDeVersion, type Numeros } from './version.ts';

const K = 'console.ecran.service';
const V = `${K}.vs`;
const P = `${K}.pn`;

// Ce que la veille écrit, à l'écran : ses mots, une majuscule s'il ouvre une ligne, et la typographie de l'écran.
export const enTitre = (s: string) => maj(typo(s));

// ── Ce que le serveur rend (serveur/console/service.ts) ────────────────────────────────────────────────────────────────────
type Probleme = { cle: string; titre: string; grave: boolean; faire: string; depuis: string };
export type Veille = { etat: 'absente' } | { etat: 'silencieuse'; derniere: string } | { etat: 'ok'; derniere: string; problemes: Probleme[] };
export type IncidentOuvert = { id: string; ref: string; titre: string; gravite: Gravite; ouvertLe: string; public: boolean };
export type AlerteOuverte = { id: string; regle: string | null; titre: string; grave: boolean; debut: string; prise: { par: string; moi: boolean } | null };
export type EtatBrique = 'bon' | 'attention' | 'grave' | 'nonmesure';
export type Brique = {
  id: IdBrique; etat: EtatBrique; jours: { jour: string; etat: EtatBrique; alertes: string[] }[];
  ouvertes: { titre: string; grave: boolean; faire: string; debut: string }[]; regles?: string[];
};
export type Resultat = { le: string; ok: boolean };
export type Nuit = { jour: string; sauvegarde: Resultat | null; horsMachine: Resultat | null; copieDeBase: Resultat | null; restauration: Resultat | null };
export type Machine = { minute: string; repond: boolean; charge: number | null; memoire: number | null; processeurs: number | null; disques: { point: string; pourcent: number }[] };
// Ce que la veille a pu lire des requêtes à son dernier relevé (exploitation/veille.ts, `requetes`).
type EtatLu = 'calme' | 'alerte' | 'trop_peu' | 'non_lu';
export type LuDesRequetes = { pannes?: { etat: EtatLu; part: number | null; n: number }; temps?: { etat: EtatLu; p95: number | null; lectures: number } };
export type Dernier = { minute: string; version: string | null; certificat: string | null; archiveLe: string | null; regles: LuDesRequetes | null } | null;
export type Etape = 'copieDeBase' | 'sauvegarde' | 'horsMachine';
export type Evenement =
  | { le: string; type: 'incident'; id: string; ref: string; titre: string; gravite: Gravite; minutes: number }
  | { le: string; type: 'alerte'; id: string; titre: string; grave: boolean; brique: IdBrique | null; minutes: number }
  | { le: string; type: 'maintenance'; id: string; titre: string; minutes: number }
  | { le: string; type: 'versions'; version: string; n: number }
  | { le: string; type: 'retour'; version: string }
  | { le: string; type: 'exercice'; ok: boolean }
  | { le: string; type: 'nuit'; jour: string; manque: Etape[] };

// ── En ce moment ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Une ligne par chose à regarder : les incidents d'abord (des clients le sentent), puis les alertes, dans l'ordre du serveur ; enfin ce que la veille vient
// de voir et qui n'est pas encore une alerte (une clé qu'aucune alerte ouverte ne porte). Chacune dit ce que ça veut dire pour les clients.
export type Sujet = {
  cle: string; sorte: 'incident' | 'alerte' | 'vu'; ton: 'mal' | 'attend'; nom: string; dit: string | null; genre: string; depuis: string; qui: string | null; pris: boolean; href: string | null;
};
const PAGE = '#/service/incidents';
// Depuis quand, et depuis combien de temps : « depuis 21:45, il y a 12 min » ; dans sa première minute, « à l'instant ». La page des alertes dit la même phrase.
export function depuisEnMots(iso: string, maintenant: string, aujourdhui: string): string {
  const n = Math.max(0, Math.round((Date.parse(maintenant) - Date.parse(iso)) / 60_000));
  const quand = depuisQuand(iso, aujourdhui);
  return n ? dire(`${P}.depuis`, { quand, duree: minutes(n) }) : dire(`${P}.depuis_instant`, { quand });
}
export function enCeMoment(o: { veille: Veille; incidents: readonly IncidentOuvert[]; alertes: readonly AlerteOuverte[]; cles: readonly string[]; maintenant: string; aujourdhui: string }): Sujet[] {
  const depuis = (iso: string) => depuisEnMots(iso, o.maintenant, o.aujourdhui);
  const vus = o.veille.etat === 'ok' ? o.veille.problemes.filter((p) => !o.cles.includes(p.cle)) : [];
  return [
    ...o.incidents.map((i): Sujet => ({
      cle: i.id, sorte: 'incident', ton: i.gravite === 'mineur' ? 'attend' : 'mal', nom: enTitre(i.titre), dit: phrase(`${V}.lisent_${i.public ? 'oui' : 'non'}`),
      genre: maj(dire(`${V}.genre.incident_${i.gravite}`)), depuis: depuis(i.ouvertLe), qui: null, pris: false, href: `${PAGE}?sujet=${i.id}`,
    })),
    ...o.alertes.map((a): Sujet => ({
      cle: a.id, sorte: 'alerte', ton: a.grave ? 'mal' : 'attend', nom: enTitre(a.titre), dit: a.regle ? phrase(`${K}.regle.${a.regle}.enjeu`) : null,
      genre: maj(dire(`${V}.genre.alerte${a.grave ? '_grave' : ''}`)), depuis: depuis(a.debut),
      qui: a.prise ? (a.prise.moi ? dire(`${P}.prise_moi`) : dire(`${P}.prise_par`, { nom: a.prise.par })) : dire(`${P}.prise_personne`), pris: a.prise !== null,
      href: `${PAGE}?sujet=${a.id}`,
    })),
    ...vus.map((p): Sujet => ({
      cle: p.cle, sorte: 'vu', ton: p.grave ? 'mal' : 'attend', nom: enTitre(p.titre), dit: phrase(`${V}.vu`), genre: maj(dire(`${V}.genre.vu`)), depuis: depuis(p.depuis), qui: null, pris: false, href: null,
    })),
  ];
}

// ── L'état en une phrase ──────────────────────────────────────────────────────────────────────────────────────────────
// Ce qu'on lit d'abord : tout marche, ou combien de choses à regarder ; et quand la veille a regardé. Sans elle, on ne dit jamais que tout marche (C2).
export function enUnePhrase(v: Veille, sujets: readonly Pick<Sujet, 'ton'>[], aujourdhui: string, maintenant?: number): { ton: 'bon' | 'attend' | 'mal' | 'calme'; dit: string; suite: string } {
  const n = sujets.length, graves = sujets.filter((s) => s.ton === 'mal').length;
  const choses = graves === n ? selon(n, `${V}.graves`) : graves ? `${selon(n, `${V}.choses`)}, ${selon(graves, `${V}.dont`)}` : selon(n, `${V}.choses`);
  const ton = graves ? 'mal' : 'attend';
  if (v.etat === 'absente') return { ton: n ? ton : 'calme', dit: n ? maj(choses) : titre(`${K}.absente_titre`), suite: phrase(`${K}.absente`) };
  if (v.etat === 'silencieuse') return { ton: 'mal', dit: titre(`${K}.silencieuse_titre`), suite: phrase(`${K}.silencieuse`, { quand: quand(v.derniere, aujourdhui) }) };
  return n ? { ton, dit: maj(choses), suite: phrase(`${V}.regarde`, { quand: ilYA(v.derniere, maintenant) }) }
    : { ton: 'bon', dit: titre(`${V}.marche`), suite: phrase(`${P}.rien_sous`, { quand: ilYA(v.derniere, maintenant) }) };
}

// ── Ce que SkanFact surveille ─────────────────────────────────────────────────────────────────────────────────────────
// Ce que la veille a relevé de chaque règle, en une phrase : la vue d'ensemble le dit à côté de chaque chose surveillée, la page des alertes dans la colonne
// « en ce moment » de chaque règle — une seule fonction pour les deux (C3). Rien de relevé : null, et l'appelant dit ce que la règle surveille.
export type EnLigne = { version: string; depuis: string | null; vueArriver: boolean } | null;
export type Faits = { aujourdhui: string; dernier: Dernier; nuit: Nuit | null; exercice: { jour: string; restauration: Resultat } | null; machine: Machine | null; jour: { mesurees: number; bas: number } | null; enLigne: EnLigne; numeros: Numeros | undefined };
export function faitDeRegle(regle: string, f: Faits): { texte: string; donnee?: boolean } | null {
  const nuit = f.nuit;
  const reussi = (r: Resultat) => dire(`${K}.fait.derniere_${r.ok ? 'ok' : 'echec'}`, { quand: quand(r.le, f.aujourdhui) });
  switch (regle) {
    case 'service':
      return f.jour && f.jour.mesurees ? { texte: dire(`${K}.fait.programme`, { ok: entier(f.jour.mesurees - f.jour.bas), n: entier(f.jour.mesurees) }) } : null;
    case 'requetes': {
      // Ce que la veille a pu juger à son dernier relevé : les pannes sur leurs minutes, le 95e centile des listes et des
      // fiches. La nuit, trop peu de requêtes : elle le dit, sans chiffre.
      const r = f.dernier?.regles;
      const juge = (e: EtatLu | undefined) => e === 'calme' || e === 'alerte';
      const part = juge(r?.pannes?.etat) ? r?.pannes?.part ?? null : null;
      const p95 = juge(r?.temps?.etat) ? r?.temps?.p95 ?? null : null;
      if (part !== null && p95 !== null) return { texte: dire(`${K}.fait.requetes`, { pannes: pourCent(part, 1), duree: duree(p95) }) };
      if (part !== null) return { texte: dire(`${K}.fait.requetes_pannes`, { pannes: pourCent(part, 1) }) };
      return r?.pannes || r?.temps ? { texte: dire(`${K}.fait.requetes_peu`) } : null;
    }
    case 'installation': return f.enLigne ? { texte: dire(`${K}.fait.installation${f.enLigne.vueArriver && f.enLigne.depuis ? '_vue' : ''}`, { version: nomDeVersion(f.enLigne.version, f.numeros), quand: quand(f.enLigne.depuis, f.aujourdhui) }) } : null;
    case 'sauvegarde': return nuit?.sauvegarde ? { texte: reussi(nuit.sauvegarde) } : null;
    case 'copie-de-base': return nuit?.copieDeBase ? { texte: reussi(nuit.copieDeBase) } : null;
    case 'archivage': return f.dernier?.archiveLe ? { texte: dire(`${K}.fait.archive`, { quand: quand(f.dernier.archiveLe, f.aujourdhui) }) } : null;
    // Une sauvegarde faite, et rien de parti : la copie n'est pas réglée. Les mots de la page « Sauvegardes ».
    case 'hors-machine': return nuit?.horsMachine ? { texte: dire(`${K}.fait.hors_${nuit.horsMachine.ok ? 'ok' : 'retard'}`, { jour: jourCourt(nuit.jour) }) }
      : nuit?.sauvegarde ? { texte: dire(`${K}.sg.l.hors.pas_reglee`) } : null;
    case 'restauration': return f.exercice ? { texte: dire(`${K}.fait.exercice_${f.exercice.restauration.ok ? 'ok' : 'echec'}`, { jour: jourCourt(f.exercice.jour) }) } : null;
    case 'disques': return f.machine?.disques.length ? { texte: f.machine.disques.map((x) => `${x.point} ${pourCent(x.pourcent / 100, 0)}`).join(' · '), donnee: true } : null;
    case 'certificat': return f.dernier?.certificat ? { texte: dire(`${K}.fait.certificat`, { jour: jourCourt(f.dernier.certificat), dans: dans(f.dernier.certificat, f.aujourdhui) }) } : null;
    default: return null;
  }
}
// La règle qui dit le fait de chaque brique (une brique en couvre parfois plusieurs : la première parle pour elle).
const REGLE_DE_LA_BRIQUE: Partial<Record<IdBrique, string>> = {
  programme: 'service', requetes: 'requetes', 'mises-a-jour': 'installation', sauvegarde: 'sauvegarde', 'a-la-minute': 'archivage', 'hors-machine': 'hors-machine',
  restauration: 'restauration', disques: 'disques', certificat: 'certificat', chaines: 'chaine',
};
// La page du service où chacune se lit en détail ; les disques et le programme se lisent ici même, à côté.
const PAGE_DE_LA_BRIQUE: Partial<Record<IdBrique, { href: string; cle: string }>> = {
  requetes: { href: '#/service/performances', cle: 'performances' }, 'mises-a-jour': { href: '#/service/versions', cle: 'versions' },
  sauvegarde: { href: '#/service/sauvegardes', cle: 'sauvegardes' }, 'a-la-minute': { href: '#/service/sauvegardes', cle: 'sauvegardes' },
  'hors-machine': { href: '#/service/sauvegardes', cle: 'sauvegardes' }, restauration: { href: '#/service/sauvegardes', cle: 'sauvegardes' },
  certificat: { href: '#/service/securite', cle: 'securite' }, chaines: { href: '#/service/securite', cle: 'securite' },
};
export const pageDeLaBrique = (id: IdBrique) => PAGE_DE_LA_BRIQUE[id] ?? null;
// Ce que chacune dit d'elle-même aujourd'hui : son alerte ouverte, sinon un fait relevé, sinon ce qu'elle surveille.
export function faitDe(b: Pick<Brique, 'id' | 'ouvertes'>, f: Faits): { texte: string; donnee?: boolean } {
  const ouverte = b.ouvertes[0];
  if (ouverte) return { texte: ouverte.titre, donnee: true };
  const regle = REGLE_DE_LA_BRIQUE[b.id];
  return (regle ? faitDeRegle(regle, f) : null) ?? { texte: dire(`${K}.brique.${b.id}.quoi`) };
}
// Ce qui ne va pas d'abord ; le reste garde son ordre. La page des alertes range sa colonne de même.
const RANG: Record<EtatBrique, number> = { grave: 0, attention: 1, nonmesure: 2, bon: 2 };
export const parUrgence = <B extends { etat: EtatBrique }>(briques: readonly B[]): B[] => [...briques].sort((x, y) => RANG[x.etat] - RANG[y.etat]);
// « 8 sur 10 vont bien » : la même phrase que la page des alertes ; rien de mesuré se dit.
export const vontBien = (briques: readonly { etat: EtatBrique }[]) => (briques.some((b) => b.etat !== 'nonmesure')
  ? dire(`${P}.vont_bien`, { n: briques.filter((b) => b.etat === 'bon').length, total: briques.length }) : dire(`${P}.rien_mesure`));

// ── Les trente derniers jours ─────────────────────────────────────────────────────────────────────────────────────────
// Combien de fois il n'a pas répondu, et la dernière ; et sur combien de minutes on le sait, quand il en manque (C2).
export function coupuresEnMots(o: { taux: number | null; mesurees: number; bas: number; coupures: number; derniere: { debut: string; minutes: number } | null; possibles: number; aujourdhui: string }): string[] {
  if (o.taux === null) return [phrase(`${P}.trente_non_mesure`)];
  const d = o.derniere;
  const dites = !o.coupures || !d ? phrase(`${P}.trente_bon`)
    : phrase(`${K}.dispo.${o.coupures === 1 ? 'une_coupure' : 'coupures'}`, { n: o.coupures, total: minutes(o.bas), duree: minutes(d.minutes), quand: quand(d.debut, o.aujourdhui) });
  return [dites, ...(o.mesurees < o.possibles ? [phrase(`${K}.dispo.couverture`, { mesurees: entier(o.mesurees), possibles: entier(o.possibles) })] : [])];
}

// ── L'activité : trois chiffres, un graphique ────────────────────────────────────────────────────────────────────────────
export const MESURES = ['requetes', 'temps', 'pannes'] as const;
export type Mesure = (typeof MESURES)[number];
type Total = { n: number; pannes: number; partPannes: number | null; lectures: number; p50: number | null; p95: number | null; sousBudget: number | null };
const MINUTES_DE = { '1h': 60, '24h': 1440, '7j': 7 * 1440, '30j': 30 * 1440 } as const;
export type ChiffreDuService = { mesure: Mesure; valeur: string; sous: string; mal: boolean };
export function chiffres(o: { total: Total; trafic: { parMinute: number; minutes: number }; periode: keyof typeof MINUTES_DE; budget: number; seuils: { pannes: number; lectures: number } }): ChiffreDuService[] {
  const t = o.total, heure = o.trafic.minutes ? dire(`${V}.m.derniere_heure`, { n: decimal(o.trafic.parMinute, 1) }) : null;
  const moyenne = dire(`${V}.m.par_minute`, { n: decimal(o.periode === '1h' && o.trafic.minutes ? o.trafic.parMinute : t.n / MINUTES_DE[o.periode], 1) });
  return [
    { mesure: 'requetes', valeur: entier(t.n), sous: !t.n ? phrase(`${K}.pannes.sans_requete`) : maj(heure && o.periode !== '1h' ? `${moyenne}, ${heure}` : moyenne), mal: false },
    { mesure: 'temps', valeur: t.p95 === null ? '—' : duree(t.p95),
      sous: t.p95 !== null ? maj(dire(`${V}.m.temps_${t.p95 > o.budget ? 'mal' : 'sous'}`, { budget: duree(o.budget) }))
        : t.lectures ? phrase(`${K}.temps.trop_peu`, { n: entier(t.lectures), min: o.seuils.lectures }) : phrase(`${K}.temps.vide`), mal: t.p95 !== null && t.p95 > o.budget },
    { mesure: 'pannes', valeur: t.partPannes === null ? '—' : pourCent(t.partPannes, 2),
      sous: t.partPannes === null ? phrase(`${K}.pannes.sans_requete`) : maj(selon(t.pannes, `${V}.m.pannes`, { total: entier(t.n), seuil: pourCent(o.seuils.pannes, 0) })), mal: t.partPannes !== null && t.partPannes > o.seuils.pannes },
  ];
}

// ── Ce qui s'est passé ────────────────────────────────────────────────────────────────────────────────────────────────
// Une ligne par fait (le serveur les range, `journal`) : son nom — les mots de l'équipe ou de la veille, tels quels —, ce qui en a été, et où le lire en entier.
export type Fait = { cle: string; le: string; icone: NomIcone; ton: 'calme' | 'bon' | 'attend' | 'mal'; nom: string; donnee: boolean; dit: string | null; href: string };
// Une nuit se nomme par ses deux jours, comme on le dit : « nuit du 12 au 13/10 », « nuit du 30/09 au 01/10 ».
export function nuitDu(jour: string): { veille: string; jour: string } {
  const [a = '', m = '', j = ''] = jour.split('-');
  const avant = new Date(Date.UTC(Number(a), Number(m) - 1, Number(j)) - 86_400_000);
  const mAvant = String(avant.getUTCMonth() + 1).padStart(2, '0'), jAvant = String(avant.getUTCDate()).padStart(2, '0');
  return { veille: mAvant === m ? String(Number(jAvant)) : `${jAvant}/${mAvant}`, jour: `${j}/${m}` };
}
export const manqueEnMots = (manque: readonly Etape[]) => maj(manque.map((x) => dire(`${V}.f.manque.${x}`)).join(' ; '));
// Combien de nuits se sont faites sans rien manquer : la vue d'ensemble et la page des sauvegardes le disent pareil.
export const nuitsEnMots = (n: { tenues: number; relevees: number }) => maj(!n.relevees ? dire(`${K}.nuits.relevees_0`)
  : n.tenues === n.relevees ? selon(n.tenues, `${V}.nuits_toutes`) : selon(n.tenues, `${V}.nuits_part`, { relevees: n.relevees }));
export function unFait(e: Evenement, k: number, numeros: Numeros | undefined): Fait {
  const base = { cle: `${e.type}-${k}`, le: e.le };
  switch (e.type) {
    case 'incident': return { ...base, icone: 'alerte', ton: e.gravite === 'mineur' ? 'attend' : 'mal', nom: enTitre(e.titre), donnee: true,
      dit: maj(dire(`${V}.f.incident_${e.gravite}`, { duree: minutes(e.minutes) })), href: `${PAGE}?vue=passes` };
    case 'alerte': return { ...base, icone: 'cloche', ton: e.grave ? 'mal' : 'attend', nom: enTitre(e.titre), donnee: true,
      dit: maj(dire(`${V}.f.alerte${e.grave ? '_grave' : ''}`, { duree: minutes(e.minutes) })), href: `${PAGE}?vue=passes` };
    case 'maintenance': return { ...base, icone: 'reglages', ton: 'calme', nom: enTitre(e.titre), donnee: true, dit: maj(dire(`${V}.f.maintenance`, { duree: minutes(e.minutes) })), href: `${PAGE}?vue=etat` };
    case 'versions': return { ...base, icone: 'version', ton: 'bon', nom: maj(selon(e.n, `${V}.f.versions`, { version: nomDeVersion(e.version, numeros) })), donnee: false, dit: null, href: '#/service/versions' };
    case 'retour': return { ...base, icone: 'retour', ton: 'attend', nom: maj(dire(`${V}.f.retour`, { version: nomDeVersion(e.version, numeros) })), donnee: false, dit: phrase(`${V}.f.retour_sous`), href: '#/service/versions' };
    case 'exercice': return { ...base, icone: 'base', ton: e.ok ? 'bon' : 'mal', nom: maj(dire(`${V}.f.exercice_${e.ok ? 'ok' : 'echec'}`)), donnee: false, dit: phrase(`${V}.f.exercice_${e.ok ? 'ok' : 'echec'}_sous`), href: '#/service/sauvegardes' };
    default: return { ...base, icone: 'base', ton: 'mal', nom: maj(dire(`${V}.f.nuit`, nuitDu(e.jour))), donnee: false, dit: manqueEnMots(e.manque), href: '#/service/sauvegardes' };
  }
}
