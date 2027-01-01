// L'accès à l'API de SkanFact, depuis l'écran : la même API que celle des partenaires (vision :
// l'API d'abord). Le jeton de session vit dans l'onglet (sessionStorage) et, sur « mon ordinateur »,
// aussi dans le navigateur (localStorage, brique 72) : l'application installée se rouvre, même sans
// réseau ; jamais sur l'ordinateur d'un autre. L'appareil reconnu vit dans le navigateur, pour ne
// pas redemander le code pendant 30 jours.
import { typoFr } from '../../textes/textes.ts';
import { LANGUE } from './langue.ts';

export type Reponse<T = Record<string, unknown>> = { statut: number; corps: T & { motif?: string; champ?: string | null; raison?: string; bouton?: string | null; effacer?: boolean } };

const lire = (cle: string, ou: Storage) => { try { return ou.getItem(cle); } catch { return null; } };
const ecrire = (cle: string, v: string | null, ou: Storage) => { try { if (v === null) ou.removeItem(cle); else ou.setItem(cle, v); } catch { /* stockage refusé : la session vit en mémoire */ } };

let jeton: string | null = lire('skanfact.jeton', sessionStorage) ?? lire('skanfact.jeton', localStorage);
// Ce que le poste garde pour le hors-ligne (plateforme/poste.js) : les copies chiffrées, ce qui attend
// le réseau, et leur clé ; et à qui c'est.
const appareilsConnus = (): string[] => {
  try { const l = JSON.parse(lire('skanfact.appareils', localStorage) ?? '[]') as unknown; return Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 8) : []; } catch { return []; }
};
function effacerLePoste() {
  ecrire('skanfact.hors_ligne', null, localStorage);
  ecrire('skanfact.poste_de', null, localStorage);
  try { indexedDB.deleteDatabase('skanfact-poste'); } catch { /* rien de gardé */ }
}
export const session = {
  jeton: () => jeton,
  ouvrir: (j: string, garder: boolean) => {
    jeton = j;
    ecrire('skanfact.jeton', j, sessionStorage); ecrire('skanfact.jeton', garder ? j : null, localStorage);
  },
  // Ce que le poste garde est à UNE personne (brique 73) : elle le retrouve à sa connexion suivante —
  // une session finie pendant une coupure ne perd pas ce qui attendait le réseau ; une autre personne
  // qui se connecte sur ce navigateur, avec « mon ordinateur », le trouve effacé.
  personne: (id: string) => {
    if (!lire('skanfact.jeton', localStorage)) return;
    const avant = lire('skanfact.poste_de', localStorage);
    if (avant && avant !== id) effacerLePoste();
    ecrire('skanfact.poste_de', id, localStorage);
  },
  fermer: () => { jeton = null; ecrire('skanfact.jeton', null, sessionStorage); ecrire('skanfact.jeton', null, localStorage); },
  // Se déconnecter : la session, et tout ce que le poste gardait.
  quitter: () => { session.fermer(); effacerLePoste(); },
  // L'entreprise dont le poste a une copie : sans réseau, l'entrée l'ouvre.
  horsLigne: () => (jeton ? lire('skanfact.hors_ligne', localStorage) : null),
  appareil: () => lire('skanfact.appareil', localStorage),
  retenirAppareil: (id: string | null) => {
    ecrire('skanfact.appareil', id, localStorage);
    if (id) ecrire('skanfact.appareils', JSON.stringify([id, ...appareilsConnus().filter((x) => x !== id)].slice(0, 8)), localStorage);
  },
  // (1.390.455) Quelqu'un est déjà entré dans SkanFact avec ce navigateur : il a donc un compte.
  dejaVenu: () => !!lire('skanfact.appareil', localStorage) || appareilsConnus().length > 0,
  // Les appareils que ce navigateur a été, un par personne qui s'y connecte : sans eux, deux personnes à tour de rôle en
  // déclaraient un nouveau à chaque fois.
  autresAppareils: () => appareilsConnus().filter((x) => x !== lire('skanfact.appareil', localStorage)),
};

export class ErreurReseau extends Error {}

// (01/01/2027 ; docs/hors-ligne.md, H20) Ce que l'entrée attend quand ce poste peut s'ouvrir sans elle : huit secondes, ou trois si la page elle-même a tardé (le
// service des écrans a fini par la rendre de sa copie). Le silence se note : l'écran qui s'ouvre ensuite ne l'attend pas une seconde fois (plateforme/poste.js).
export const patience = () => {
  const page = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return page && page.responseStart > 4_500 ? 3_000 : 8_000;
};
const auPlusTard = <T>(demande: Promise<T>, ms: number) => new Promise<T>((ok, non) => {
  const minuteur = setTimeout(() => { ecrire('skanfact.silence', String(Date.now()), sessionStorage); non(new ErreurReseau()); }, ms);
  demande.then(ok, non).finally(() => { clearTimeout(minuteur); });
});

export async function appeler<T = Record<string, unknown>>(methode: 'GET' | 'POST' | 'PUT' | 'DELETE', chemin: string, corps?: unknown, auPlus = 0): Promise<Reponse<T>> {
  const entetes: Record<string, string> = { 'x-langue': LANGUE };
  if (corps !== undefined) entetes['content-type'] = 'application/json';
  if (jeton) entetes.authorization = `Bearer ${jeton}`;
  let r: Response;
  try {
    const demande = fetch(`/v1${chemin}`, { method: methode, headers: entetes, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    r = await (auPlus ? auPlusTard(demande, auPlus) : demande);
  } catch {
    throw new ErreurReseau();
  }
  const texte = await r.text();
  // Une réponse qui ne vient pas du serveur (un relais qui coupe une demande trop longue, la page d'erreur du frontal
  // pendant une installation : vu le 05/10/2026) se dit comme un serveur qui ne répond pas, jamais par son texte brut.
  let lu: Reponse<T>['corps'];
  try { lu = (texte ? JSON.parse(texte) : {}) as Reponse<T>['corps']; } catch { throw new ErreurReseau(); }
  // Un appareil retiré (briques 74 et 74 bis ; docs/hors-ligne.md, H9 et H10), quel que soit l'écran
  // qui l'apprend : si le poste garde une entreprise, son écran passe d'abord — il remet au serveur ce
  // qui attendait le réseau, efface tout ce que le poste garde, et revient ici. Sans entreprise gardée,
  // le poste ne garde rien (la copie et ce qui attend s'écrivent avec elle).
  if (r.status === 401 && lu.effacer) {
    const gardee = lire('skanfact.hors_ligne', localStorage);
    // (1.104.0) Le Cabinet ne garde que ce qu'il a lu (rien n'attend le réseau) : sa copie s'efface ici, et l'entrée dit
    // pourquoi.
    if (gardee && gardee.startsWith('c:')) effacerLePoste();
    else if (gardee && jeton) {
      location.replace(`/v10/?e=${encodeURIComponent(gardee)}`);
      return await new Promise<never>(() => { /* la page s'en va */ });
    }
    // (1.276.1) Sans entreprise gardée, rien n'attend le réseau : ce qui resterait du poste s'efface ici. L'écran de
    // l'entreprise a pu partir avant que sa suppression aboutisse (une lecture encore ouverte la retient), et l'entrée,
    // qui n'ouvre jamais la base du poste, la finit.
    else effacerLePoste();
  }
  // (1.390.64) Le motif d'un refus est la prose de l'écran qui le montre : sa ponctuation double prend l'espace insécable,
  // comme les phrases de l'écran (langue.ts), sinon « : » ou « ? » commencent la ligne suivante au téléphone.
  if (LANGUE === 'fr' && lu && typeof lu === 'object') {
    if (typeof lu.motif === 'string') lu.motif = typoFr(lu.motif);
    if (typeof lu.raison === 'string') lu.raison = typoFr(lu.raison);
  }
  return { statut: r.status, corps: lu };
}
