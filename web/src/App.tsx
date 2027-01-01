// L'entrée de SkanFact. Sans session : se connecter (ou créer son compte), puis le code du téléphone.
// Avec une session : le code à mettre en place si le rôle l'exige ; sinon ce qui a été ouvert la
// dernière fois sur ce navigateur (une entreprise : /v10/?e=<entreprise> ; un cabinet :
// /v10/cabinet/?c=<cabinet>), à défaut la première entreprise de la personne, puis son premier
// cabinet ; et la porte de la première fois si elle n'a ni l'une ni l'autre. Les entreprises qu'elle
// voit par un mandat de son cabinet ne s'ouvrent pas ici : elles sont des dossiers du Cabinet.
// Un lien d'invitation (`/?invitation=<jeton>`, brique 46) se garde le temps de se connecter (ou de créer
// son compte avec l'adresse invitée) ; il s'accepte alors, et ce qu'il fait rejoindre s'ouvre.
// Lot entrée (06/10/2026 ; docs/entree.md) : le lien du mot de passe oublié (`/?reinitialiser=<jeton>`) ouvre le choix
// d'un nouveau mot de passe ; et ce qui s'ouvre passe par l'écran d'ouverture, qui coche ce qui est fait.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { appeler, ErreurReseau, patience, session } from './api.ts';
import { toast, Toast } from './composants/Toast.tsx';
import { Bouton } from './composants/Bouton.tsx';
import { Carte } from './composants/Carte.tsx';
import { Code } from './ecrans/Code.tsx';
import { CodeRequis } from './ecrans/CodeRequis.tsx';
import { Connecter, type DemandeConnexion, type EntrepriseDeMoi } from './ecrans/Connecter.tsx';
import { Connexion, type Defi } from './ecrans/Connexion.tsx';
import { EntrepriseNeuve, type DepuisOu } from './ecrans/EntrepriseNeuve.tsx';
import { ExemplePrepare } from './ecrans/ExemplePrepare.tsx';
import { Inscription } from './ecrans/Inscription.tsx';
import { NouveauMotDePasse, Oubli } from './ecrans/Oubli.tsx';
import { TelephonePerdu } from './ecrans/TelephonePerdu.tsx';
import { Ouverture, type Ouvrir } from './ecrans/Ouverture.tsx';
import { Porte } from './ecrans/Porte.tsx';
import { phrase, titre } from './langue.ts';

// (1.379.3) Le profil : la personne dit d'emblée si elle vient pour son entreprise ou pour son cabinet (les boutons de
// l'écran de connexion, ou les adresses `/cabinet` et `/entreprise` qu'on donne à quelqu'un) ; chacun tombe sur son écran.
export type Profil = 'cabinet' | 'entreprise';
const PROFIL = 'skanfact.profil';
export const profil = {
  lire(): Profil | null { try { const v = sessionStorage.getItem(PROFIL); return v === 'cabinet' || v === 'entreprise' ? v : null; } catch { return null; } },
  poser(v: Profil | null) { try { if (v) sessionStorage.setItem(PROFIL, v); else sessionStorage.removeItem(PROFIL); } catch { /* sans stockage : la porte propose les deux */ } },
};
// L'adresse donnée à quelqu'un : `/cabinet` (ou `/?pour=cabinet`) et `/entreprise` ouvrent la création du compte de ce profil.
const PROFIL_DEMANDE: Profil | null = (() => {
  const chemin = location.pathname.replace(/\/+$/, '');
  const q = new URLSearchParams(location.search);
  const v = chemin === '/cabinet' || q.get('pour') === 'cabinet' ? 'cabinet' : chemin === '/entreprise' || q.get('pour') === 'entreprise' ? 'entreprise' : null;
  if (!v) return null;
  profil.poser(v);
  q.delete('pour');
  history.replaceState(null, '', `/${q.size ? `?${q}` : ''}`);
  return v;
})();
type Accueil = { ecran: 'connexion'; email?: string; note?: string } | { ecran: 'inscription' } | { ecran: 'code'; defi: Defi } | { ecran: 'dedans' }
  | { ecran: 'oubli'; email: string } | { ecran: 'nouveau'; jeton: string } | { ecran: 'perdu'; jeton: string; sorte: 'confirmer' | 'annuler' };
// (issue 4, ENTREE-12) Les écrans de l'entrée qui ont leur page dans l'historique du navigateur.
const ENTREE_HISTOIRE = new Set<Accueil['ecran']>(['connexion', 'inscription', 'oubli', 'code']);
type Moi = { id: string; code_methode: string | null; codeAConfigurer: boolean; entreprises: EntrepriseDeMoi[]; cabinets: { id: string; nom: string }[] };

const RETENUE = 'skanfact.entreprise';
const INVITATION = 'skanfact.invitation';
// Le défi en cours (le code à taper), gardé dans l'onglet le temps de sa validité : au téléphone, aller lire le code dans
// l'application d'e-mails puis revenir recharge parfois la page, et l'écran du code se perdait (une nouvelle connexion
// envoyait un autre code, et le premier, tapé, était refusé). Il ne donne rien sans le code.
const DEFI = 'skanfact.defi';
const DEFI_MS = 15 * 60_000;
const defiEnCours = {
  lire: (): Defi | null => {
    try {
      const t = sessionStorage.getItem(DEFI);
      const d = t ? JSON.parse(t) as { defi: Defi; le: number } : null;
      return d && Date.now() - d.le < DEFI_MS ? d.defi : null;
    } catch { return null; }
  },
  garder: (defi: Defi) => { try { sessionStorage.setItem(DEFI, JSON.stringify({ defi, le: Date.now() })); } catch { /* sans stockage : l'écran ne survit pas au rechargement */ } },
  oublier: () => { try { sessionStorage.removeItem(DEFI); } catch { /* rien à oublier */ } },
};
// Le jeton du mot de passe oublié, arrivé dans l'adresse : retiré de l'adresse aussitôt (il ne se garde nulle part).
const REINITIALISER = (() => {
  const q = new URLSearchParams(location.search);
  const j = q.get('reinitialiser');
  if (!j) return null;
  q.delete('reinitialiser');
  history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
  return j;
})();
// (1.390.350) Les liens du téléphone perdu : confirmer la demande (`code-perdu`), ou l'arrêter (`code-garde`). Retirés de
// l'adresse aussitôt, comme celui du mot de passe oublié.
const PERDU = (() => {
  const q = new URLSearchParams(location.search);
  const c = q.get('code-perdu'), a = q.get('code-garde');
  if (!c && !a) return null;
  q.delete('code-perdu'); q.delete('code-garde');
  history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
  return c ? { jeton: c, sorte: 'confirmer' as const } : { jeton: a as string, sorte: 'annuler' as const };
})();
// (1.390.440) Les raccourcis de l'application installée (manifest.webmanifest : un appui long sur l'icône) : la page à ouvrir
// dans l'entreprise. Une liste fermée, retirée de l'adresse aussitôt.
const RACCOURCI = (() => {
  const q = new URLSearchParams(location.search);
  const o = q.get('ouvrir');
  if (!o) return '';
  q.delete('ouvrir');
  history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
  return o === 'facture' ? '#/doc/new/facture' : o === 'caisse' ? '#/caisse' : '';
})();
// Le jeton d'une invitation arrivé dans l'adresse : gardé dans l'onglet, retiré de l'adresse.
{
  const q = new URLSearchParams(location.search);
  const j = q.get('invitation');
  if (j) {
    try { sessionStorage.setItem(INVITATION, j); } catch { /* sans stockage : l'invitation ne survit pas à la connexion */ }
    q.delete('invitation');
    history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
  }
}
// Une demande de connexion d'un partenaire (`/connecter?partenaire=…&retour=…&etat=…`, brique 133) : gardée dans l'onglet
// le temps de se connecter (ou de créer son compte, puis son entreprise), retirée de l'adresse.
const CONNEXION = 'skanfact.connecter';
if (location.pathname === '/connecter') {
  const q = new URLSearchParams(location.search);
  const d: DemandeConnexion = { partenaire: q.get('partenaire') ?? '', retour: q.get('retour') ?? '', etat: q.get('etat') ?? '' };
  try { sessionStorage.setItem(CONNEXION, JSON.stringify(d)); } catch { /* sans stockage : la demande ne survit pas à la connexion */ }
  history.replaceState(null, '', '/');
}
const connexionDemandee = {
  lire: (): DemandeConnexion | null => { try { const t = sessionStorage.getItem(CONNEXION); return t ? JSON.parse(t) as DemandeConnexion : null; } catch { return null; } },
  oublier: () => { try { sessionStorage.removeItem(CONNEXION); } catch { /* rien à oublier */ } },
};
// L'adresse demandée avant la connexion (brique 127) : seulement une entreprise de la personne, dans la v10.
const DESTINATION = 'skanfact.destination';
function destination(siennes: { id: string }[]): { adresse: string; entreprise: string } | null {
  let d: string | null = null;
  try { d = sessionStorage.getItem(DESTINATION); sessionStorage.removeItem(DESTINATION); } catch { /* sans stockage : l'accueil */ }
  const e = d ? /^\/v10\/\?e=([0-9a-f-]{36})(#\/.*)?$/.exec(d)?.[1] : undefined;
  return d && e && siennes.some((x) => x.id === e) ? { adresse: d, entreprise: e } : null;
}
const invitation = {
  lire: () => { try { return sessionStorage.getItem(INVITATION); } catch { return null; } },
  oublier: () => { try { sessionStorage.removeItem(INVITATION); } catch { /* rien à oublier */ } },
};
// Le lien d'un client qui invite son comptable (`/?comptable=<jeton>`, 1.77.0) : gardé dans l'onglet le temps de créer son
// compte puis son cabinet (ou de se connecter) ; le dossier arrive alors proposé dans son cabinet, qui s'ouvre.
const COMPTABLE = 'skanfact.comptable';
{
  const q = new URLSearchParams(location.search);
  const j = q.get('comptable');
  if (j) {
    try { sessionStorage.setItem(COMPTABLE, j); } catch { /* sans stockage : le lien ne survit pas à la connexion */ }
    q.delete('comptable');
    history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
  }
}
const comptable = {
  lire: () => { try { return sessionStorage.getItem(COMPTABLE); } catch { return null; } },
  oublier: () => { try { sessionStorage.removeItem(COMPTABLE); } catch { /* rien à oublier */ } },
};
// Le lien d'un cabinet qui invite son client tenu à rejoindre son dossier (`/?dossier=<jeton>`, 1.78.0) : gardé le temps de
// créer son compte (ou de se connecter) avec l'adresse invitée ; il en devient alors le propriétaire, et son dossier s'ouvre.
const DOSSIER = 'skanfact.dossier';
{
  const q = new URLSearchParams(location.search);
  const j = q.get('dossier');
  if (j) {
    try { sessionStorage.setItem(DOSSIER, j); } catch { /* sans stockage : le lien ne survit pas à la connexion */ }
    q.delete('dossier');
    history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
  }
}
const dossierTenu = {
  lire: () => { try { return sessionStorage.getItem(DOSSIER); } catch { return null; } },
  oublier: () => { try { sessionStorage.removeItem(DOSSIER); } catch { /* rien à oublier */ } },
};
// Une demande venue d'une page de l'entreprise (lot onboarding ; web/public/plateforme/pont.js) : préparer l'exemple
// (`/?exemple=<visite>`), ou créer une entreprise (`/?entreprise=exemple|menu&retour=<entreprise>&visite=<visite>`). Elle
// reste dans l'adresse : un rechargement retrouve le même écran (la préparation reprend sans rien faire deux fois).
type Demande = { ecran: 'exemple'; visite: string } | { ecran: 'entreprise'; depuis: DepuisOu; retour: string | null; visite: string };
const VISITE_ID = /^[a-z0-9-]{1,60}$/;
const DEMANDE: Demande | null = (() => {
  const q = new URLSearchParams(location.search);
  const exemple = q.get('exemple');
  if (exemple !== null) return { ecran: 'exemple', visite: VISITE_ID.test(exemple) ? exemple : 'exemple' };
  const depuis = q.get('entreprise');
  if (depuis !== 'exemple' && depuis !== 'menu') return null;
  const retour = q.get('retour') ?? '';
  const visite = q.get('visite') ?? '';
  return { ecran: 'entreprise', depuis, retour: /^[0-9a-f-]{36}$/.test(retour) ? retour : null, visite: VISITE_ID.test(visite) ? visite : '' };
})();
// Ouvrir une entreprise avec la visite à y lancer (pont.js, `visiteDemandee`) ; « exemple » : l'exemple seul.
function ouvrirAvecVisite(id: string, visite: string) {
  if (visite && visite !== 'exemple') try { sessionStorage.setItem('skanfact.visite', visite); } catch { /* sans stockage : l'entreprise s'ouvre, sans la visite */ }
  ouvrirEntreprise(id);
}
// Une entreprise créée depuis l'exemple ou le menu : l'assistant de démarrage s'y ouvre, comme depuis la porte, puis la
// visite demandée (pont.js, `assistantDemande`).
function ouvrirLaCreee(id: string, visite: string) {
  try { sessionStorage.setItem('skanfact.assistant', id); } catch { /* sans stockage : l'entreprise s'ouvre sur ses premiers pas */ }
  ouvrirAvecVisite(id, visite);
}
// L'entreprise à ouvrir la prochaine fois (sur ce navigateur).
function retenir(id: string) {
  try { localStorage.setItem(RETENUE, id); } catch { /* sans stockage : la première entreprise la prochaine fois */ }
}
// Ouvrir l'application v10 d'une entreprise, et s'en souvenir.
export function ouvrirEntreprise(id: string, page = '') {
  retenir(id);
  location.assign(`/v10/?e=${encodeURIComponent(id)}${page}`);
}
// Ouvrir le Cabinet v10, et s'en souvenir.
export function ouvrirCabinet(id: string) {
  retenir(id);
  location.assign(`/v10/cabinet/?c=${encodeURIComponent(id)}`);
}

// Un lien d'invitation est tenu dans cet onglet : une équipe, un client qui invite son comptable, un dossier tenu.
const lienTenu = () => !!(invitation.lire() || comptable.lire() || dossierTenu.lire());

export function App() {
  const [accueil, setAccueilBrut] = useState<Accueil>(() => {
    if (REINITIALISER) return { ecran: 'nouveau', jeton: REINITIALISER };
    if (PERDU) return { ecran: 'perdu', ...PERDU };
    if (session.jeton()) return { ecran: 'dedans' };
    const defi = defiEnCours.lire();
    // Un lien d'invitation est le plus souvent ouvert par quelqu'un qui n'a pas encore de compte (un vendeur, une
    // caissière) : il arrive sur la création du compte, l'adresse invitée déjà remplie (lot équipe).
    // (1.390.455) Sauf dans un navigateur où quelqu'un est déjà entré dans SkanFact : il a un compte, il se connecte. Le
    // choix entre les deux se lit au-dessus du formulaire, des deux côtés (`ChoixCompte`).
    return defi ? { ecran: 'code', defi } : { ecran: PROFIL_DEMANDE || (lienTenu() && !session.dejaVenu()) ? 'inscription' : 'connexion' };
  });
  // L'écran du code se garde dans l'onglet ; tout autre écran l'oublie.
  // (ENTREE-12) « Précédent » revient à l'écran d'avant. Le code ne se rouvre jamais par l'historique (son défi a pu
  // servir ou périmer) : on revient à la connexion. Une session ouverte ignore l'historique de l'entrée.
  const vu = useRef<Accueil>(accueil);
  const setAccueil = useCallback((a: Accueil) => {
    if (a.ecran === 'code') defiEnCours.garder(a.defi); else defiEnCours.oublier();
    if (ENTREE_HISTOIRE.has(a.ecran) && a.ecran !== vu.current.ecran) { try { history.pushState({ ...(history.state ?? {}), entree: a }, '', location.href); } catch { /* l'écran change quand même */ } }
    vu.current = a;
    setAccueilBrut(a);
  }, []);
  useEffect(() => { vu.current = accueil; }, [accueil]);
  useEffect(() => {
    if (ENTREE_HISTOIRE.has(vu.current.ecran)) { try { history.replaceState({ ...(history.state ?? {}), entree: vu.current }, '', location.href); } catch { /* rien */ } }
    const revenir = (e: PopStateEvent) => {
      const a = (e.state as { entree?: Accueil } | null)?.entree;
      if (!a || !ENTREE_HISTOIRE.has(a.ecran) || session.jeton()) return;
      const b: Accueil = a.ecran === 'code' ? { ecran: 'connexion' } : a;
      defiEnCours.oublier();
      vu.current = b;
      setAccueilBrut(b);
    };
    addEventListener('popstate', revenir);
    return () => removeEventListener('popstate', revenir);
  }, []);
  const [moi, setMoi] = useState<Moi | null>(null);
  const [profilChoisi, setProfilChoisi] = useState<Profil | null>(profil.lire);
  // Ce qui s'ouvre (l'écran d'ouverture le montre le temps que l'application arrive).
  const [ouvrir, setOuvrir] = useState<Ouvrir | null>(null);
  const [demandeConnexion, setDemandeConnexion] = useState<DemandeConnexion | null>(connexionDemandee.lire);
  const [demande, setDemande] = useState<Demande | null>(DEMANDE);
  // Envoyée par un partenaire : la connexion (et la création du compte) disent qui attend, et pourquoi.
  const [attend, setAttend] = useState<string | null>(null);
  useEffect(() => {
    if (!demandeConnexion) return;
    void appeler<{ nom: string }>('GET', `/partenaires/${encodeURIComponent(demandeConnexion.partenaire)}?retour=${encodeURIComponent(demandeConnexion.retour)}`)
      .then((r) => { if (r.statut === 200) setAttend(phrase('ecran.connecter.connexion_sous', { partenaire: r.corps.nom })); }).catch(() => undefined);
  }, [demandeConnexion]);

  // Arrivé par un lien d'invitation, sans session : ce que le lien dit (où il mène, qui invite, l'adresse avec laquelle
  // entrer), lu avant de se connecter (0079). Un lien qui ne vaut plus se dit tout de suite, et s'oublie.
  type Apercu = { valable: false } | { valable: true; email: string; ou: string; invitePar: string };
  const [apercu, setApercu] = useState<Apercu | null>(null);
  useEffect(() => {
    const jeton = invitation.lire();
    if (!jeton || session.jeton()) return;
    void appeler<Apercu>('POST', '/invitations/apercu', { jeton }).then((r) => {
      if (r.statut !== 200) return;
      setApercu(r.corps);
      if (!r.corps.valable) { invitation.oublier(); setAccueilBrut((a) => (a.ecran === 'inscription' ? { ecran: 'connexion' } : a)); }
    }).catch(() => undefined);
  }, []);
  // Arrivé par le lien d'un client qui invite son comptable : ce que le lien dit, de même (1.77.0).
  type ApercuComptable = { valable: false } | { valable: true; email: string; entreprise: string; invitePar: string };
  const [client, setClient] = useState<ApercuComptable | null>(null);
  useEffect(() => {
    const jeton = comptable.lire();
    if (!jeton) return;
    void appeler<ApercuComptable>('POST', '/invitations-comptable/apercu', { jeton }).then((r) => {
      if (r.statut !== 200) return;
      // Un lien qui ne vaut plus se dit, et s'oublie : il ne retient plus personne sur la porte du cabinet.
      if (!r.corps.valable) comptable.oublier();
      // Connecté, le lien qui ne vaut plus se dit aussi : sans ce mot, le cabinet arrivait sur un tableau de bord vide.
      if (!r.corps.valable && session.jeton()) setRefusInvitation(phrase('ecran.comptable.perimee'));
      setClient(r.corps);
      if (!r.corps.valable && !session.jeton()) setAccueilBrut((a) => (a.ecran === 'inscription' ? { ecran: 'connexion' } : a));
    }).catch(() => undefined);
  }, []);
  // Arrivé par le lien d'un cabinet qui l'invite à rejoindre son dossier tenu : ce que le lien dit, de même (1.78.0).
  type ApercuDossier = { valable: false } | { valable: true; email: string; entreprise: string; cabinet: string; invitePar: string };
  const [tenu, setTenu] = useState<ApercuDossier | null>(null);
  useEffect(() => {
    const jeton = dossierTenu.lire();
    if (!jeton) return;
    void appeler<ApercuDossier>('POST', '/invitations-dossier/apercu', { jeton }).then((r) => {
      if (r.statut !== 200) return;
      if (!r.corps.valable) dossierTenu.oublier();
      setTenu(r.corps);
      if (!r.corps.valable && !session.jeton()) setAccueilBrut((a) => (a.ecran === 'inscription' ? { ecran: 'connexion' } : a));
    }).catch(() => undefined);
  }, []);
  const invite = apercu?.valable ? { email: apercu.email, ou: apercu.ou, qui: apercu.invitePar } : null;
  const sousInvitation = (ecran: 'inscription' | 'connexion') => (tenu !== null ? (tenu.valable
    ? phrase(ecran === 'inscription' ? 'ecran.dossier.sous_inscription' : 'ecran.dossier.sous_connexion', { cabinet: tenu.cabinet, ou: tenu.entreprise, email: tenu.email })
    : phrase('ecran.dossier.perimee'))
    : client !== null ? (client.valable
    ? phrase(ecran === 'inscription' ? 'ecran.comptable.sous_inscription' : 'ecran.comptable.sous_connexion', { qui: client.invitePar, ou: client.entreprise })
    : phrase('ecran.comptable.perimee'))
    : apercu === null ? null : invite
    ? phrase(ecran === 'inscription' ? 'ecran.invitation.sous_inscription' : 'ecran.invitation.sous_connexion', { qui: invite.qui, ou: invite.ou, email: invite.email })
    : phrase('ecran.invitation.perimee'));
  const emailDuClient = client?.valable ? client.email : undefined;
  const duClient = client?.valable ? { email: client.email, ou: client.entreprise, qui: client.invitePar } : null;
  const duDossier = tenu?.valable ? { email: tenu.email, ou: tenu.entreprise, cabinet: tenu.cabinet } : null;

  const sortir = useCallback(async () => {
    await appeler('POST', '/deconnexion').catch(() => undefined);
    session.quitter();
    setMoi(null);
    setAccueil({ ecran: 'connexion' });
  }, []);

  const charger = useCallback(async () => {
    try {
      const r = await appeler<Moi>('GET', '/moi', undefined, session.horsLigne() ? patience() : 0);
      if (r.statut === 401) {
        // Un appareil retiré (brique 74) : ce que le poste gardait est effacé (api.ts), et l'écran le dit.
        // (issue 18, ENT2-2) Le motif vit sur l'écran de connexion, qui reste, et non plus dans un message qui s'efface.
        if (r.corps.effacer) try { sessionStorage.setItem('skanfact.sortie', 'retire'); sessionStorage.setItem('skanfact.sortie_motif', r.corps.motif ?? ''); } catch { toast(r.corps.motif ?? '', true); }
        session.fermer();
        setAccueil({ ecran: 'connexion' });
        return;
      }
      session.personne(r.corps.id);
      setMoi(r.corps);
    } catch (x) {
      // Sans réseau, l'entreprise dont ce poste garde une copie s'ouvre quand même (brique 72) ; (1.104.0) ou le cabinet
      // (« c:<cabinet> », plateforme/poste.js).
      const copie = x instanceof ErreurReseau ? session.horsLigne() : null;
      if (copie) {
        location.assign(copie.startsWith('c:') ? `/v10/cabinet/?c=${encodeURIComponent(copie.slice(2))}` : `/v10/?e=${encodeURIComponent(copie)}${RACCOURCI}`);
        return;
      }
      toast(phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'), true);
    }
  }, []);
  useEffect(() => { if (accueil.ecran === 'dedans') void charger(); }, [accueil, charger]);

  // Une invitation en attente s'accepte d'abord : ce qu'elle fait rejoindre s'ouvre ; refusée, la
  // raison se lit, et « Continuer » reprend le chemin habituel.
  const [refusInvitation, setRefusInvitation] = useState<string | null>(null);
  const [autreAdresse, setAutreAdresse] = useState<{ jeton: string; apercu: Extract<Apercu, { valable: true }> } | null>(null);
  // (1.390.173, ENT2-3) Un lien (invitation, comptable, dossier tenu) se lit puis s'efface dans son effet ; l'effet qui ouvre
  // la dernière entreprise passe JUSTE APRÈS, dans le même rendu, et ne le voyait plus : la personne déjà connectée partait
  // chez elle avant la réponse, et le refus (ou l'arrivée dans le cabinet qui l'invitait) ne se voyait jamais.
  const lienEnCours = useRef(false);
  useEffect(() => {
    if (!moi || moi.codeAConfigurer) return;
    const jeton = invitation.lire();
    if (!jeton) return;
    lienEnCours.current = true;
    invitation.oublier();
    setRefusInvitation('');
    void (async () => {
      try {
        const r = await appeler<{ cabinet: string | null; entreprise: string | null }>('POST', '/invitations/accepter', { jeton });
        if (r.statut === 200 && r.corps.cabinet) { ouvrirCabinet(r.corps.cabinet); return; }
        if (r.statut === 200 && r.corps.entreprise) { ouvrirEntreprise(r.corps.entreprise); return; }
        // (issue 18, ENT2-3) Ouverte avec un autre compte que celui de l'adresse invitée : le refus la nomme, et propose
        // d'entrer avec elle. Le lien se relit (l'aperçu) pour connaître l'adresse : le refus du serveur ne la dit pas.
        const a = await appeler<Apercu>('POST', '/invitations/apercu', { jeton }).catch(() => null);
        if (a?.statut === 200 && a.corps.valable) setAutreAdresse({ jeton, apercu: a.corps });
        setRefusInvitation(r.corps.motif ?? phrase('ecran.erreur_serveur'));
      } catch (x) {
        setRefusInvitation(phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'));
      }
    })();
  }, [moi]);

  // Le lien d'un client (1.77.0) : le comptable qui a un cabinet y reçoit le dossier, proposé, et son cabinet s'ouvre ;
  // sans cabinet, la porte lui fait créer le sien d'abord (le lien attend). Refusé, la raison se lit.
  useEffect(() => {
    if (!moi || moi.codeAConfigurer || invitation.lire()) return;
    const jeton = comptable.lire();
    const cabinet = moi.cabinets[0];
    if (!jeton || !cabinet) return;
    lienEnCours.current = true;
    comptable.oublier();
    setRefusInvitation('');
    void (async () => {
      try {
        const r = await appeler<{ entreprise: string }>('POST', `/cabinets/${encodeURIComponent(cabinet.id)}/invitations-comptable/rejoindre`, { jeton });
        if (r.statut === 200) { ouvrirCabinet(cabinet.id); return; }
        setRefusInvitation(r.corps.motif ?? phrase('ecran.erreur_serveur'));
      } catch (x) {
        setRefusInvitation(phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'));
      }
    })();
  }, [moi]);

  // Le lien d'un cabinet (1.78.0) : la personne rejoint son dossier tenu, en devient la propriétaire, et il s'ouvre.
  // Refusé (une autre adresse, un lien qui ne vaut plus), la raison se lit.
  useEffect(() => {
    if (!moi || moi.codeAConfigurer || invitation.lire()) return;
    const jeton = dossierTenu.lire();
    if (!jeton) return;
    lienEnCours.current = true;
    dossierTenu.oublier();
    setRefusInvitation('');
    void (async () => {
      try {
        const r = await appeler<{ entreprise: string }>('POST', '/invitations-dossier/rejoindre', { jeton });
        if (r.statut === 200) { ouvrirEntreprise(r.corps.entreprise); return; }
        setRefusInvitation(r.corps.motif ?? phrase('ecran.erreur_serveur'));
      } catch (x) {
        setRefusInvitation(phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'));
      }
    })();
  }, [moi]);

  // Une entreprise ou un cabinet existe et le code est en place : l'application v10 s'ouvre.
  const miennes = moi ? moi.entreprises.filter((x) => !x.parCabinet) : [];
  useEffect(() => {
    if (!moi || moi.codeAConfigurer || refusInvitation !== null || invitation.lire() || comptable.lire() || dossierTenu.lire() || demandeConnexion || demande) return;
    if (lienEnCours.current) { lienEnCours.current = false; return; }
    let retenue: string | null = null;
    try { retenue = localStorage.getItem(RETENUE); } catch { /* pas de mémoire : la première */ }
    const siennes = moi.entreprises.filter((x) => !x.parCabinet);
    const demandee = destination(siennes);
    if (demandee) { retenir(demandee.entreprise); location.assign(demandee.adresse); return; }
    const cabinet = moi.cabinets.find((x) => x.id === retenue);
    // (1.390.389) Sur un appareil neuf, rien n'est retenu : la VRAIE entreprise d'abord. L'exemple, créé avant elle, s'ouvrait.
    const e = siennes.find((x) => x.id === retenue) ?? siennes.find((x) => !x.essai) ?? siennes[0];
    const protege = moi.code_methode === 'sms' || moi.code_methode === 'application';
    // Un raccourci (« Nouvelle facture », « Caisse ») vise l'entreprise, même quand le cabinet s'est ouvert en dernier.
    if (cabinet && !(RACCOURCI && e)) { setOuvrir({ type: 'cabinet', nom: cabinet.nom, protege }); ouvrirCabinet(cabinet.id); }
    else if (e) { setOuvrir({ type: 'entreprise', nom: e.raison_sociale, protege }); ouvrirEntreprise(e.id, RACCOURCI); }
    else if (moi.cabinets[0]) { setOuvrir({ type: 'cabinet', nom: moi.cabinets[0].nom, protege }); ouvrirCabinet(moi.cabinets[0].id); }
  }, [moi, refusInvitation, demandeConnexion, demande]);

  const vers = (e: Accueil) => () => setAccueil(e);
  const choisirProfil = (v: Profil) => { profil.poser(v); setProfilChoisi(v); };
  const finirConnexion = () => { connexionDemandee.oublier(); setDemandeConnexion(null); };
  let ecran: ReactNode;
  switch (accueil.ecran) {
    case 'inscription': ecran = <Inscription connecte={vers({ ecran: 'dedans' })} code={(defi) => setAccueil({ ecran: 'code', defi })}
      aConnecter={(email, note) => setAccueil({ ecran: 'connexion', email, ...(note ? { note } : {}) })} connexion={vers({ ecran: 'connexion' })} sous={attend ?? sousInvitation('inscription')} parLien={lienTenu()}
      invitation={invite} comptable={duClient} dossier={duDossier} profil={profilChoisi} changerProfil={choisirProfil} />; break;
    case 'code': {
      const defi = accueil.defi;
      ecran = <Code defi={defi} connecte={vers({ ecran: 'dedans' })} retour={vers({ ecran: 'connexion' })} venue={{ invitation: invite, comptable: duClient, dossier: duDossier, profil: profilChoisi }}
        corrige={(adresse) => { if (defi.methode === 'courriel') setAccueil({ ecran: 'code', defi: { ...defi, adresse } }); }} />;
      break;
    }
    case 'connexion': ecran = <Connexion connecte={vers({ ecran: 'dedans' })} code={(defi) => setAccueil({ ecran: 'code', defi })} oubli={(email) => setAccueil({ ecran: 'oubli', email })}
      inscription={(v) => { choisirProfil(v); setAccueil({ ecran: 'inscription' }); }} sous={attend ?? sousInvitation('connexion')} key={accueil.email ?? ''}
      creer={lienTenu() ? vers({ ecran: 'inscription' }) : null}
      {...(accueil.email ? { email: accueil.email } : invite ? { email: invite.email } : emailDuClient ? { email: emailDuClient } : duDossier ? { email: duDossier.email } : {})} {...(accueil.note ? { note: accueil.note } : {})} />; break;
    case 'oubli': ecran = <Oubli email={accueil.email} retour={vers({ ecran: 'connexion', email: accueil.email })} />; break;
    case 'perdu': ecran = <TelephonePerdu jeton={accueil.jeton} sorte={accueil.sorte} retour={vers({ ecran: 'connexion' })} />; break;
    case 'nouveau': ecran = <NouveauMotDePasse jeton={accueil.jeton} fait={() => { session.quitter(); setMoi(null); setAccueil({ ecran: 'connexion' }); }}
      redemander={vers({ ecran: 'oubli', email: '' })} retour={vers({ ecran: 'connexion' })} />; break;
    default:
      if (refusInvitation) {
        const a = autreAdresse;
        // (issue 18, ENT2-3) L'adresse attendue est nommée, et le geste principal est d'entrer avec elle : le lien reste
        // gardé, l'écran de connexion s'ouvre sur cette adresse. « Continuer » garde le compte ouvert.
        const changer = a ? () => {
          try { sessionStorage.setItem(INVITATION, a.jeton); } catch { /* sans stockage : il faudra rouvrir le lien */ }
          setApercu(a.apercu); setAutreAdresse(null); setRefusInvitation(null);
          void sortir();
        } : null;
        ecran = <Carte titre={titre('ecran.invitation.titre')} pied={<>
          {a && changer ? <Bouton principal onClick={changer}>{titre('ecran.invitation.changer_compte', { email: a.apercu.email })}</Bouton> : null}
          <Bouton principal={!changer} onClick={() => { setAutreAdresse(null); setRefusInvitation(null); }}>{titre('ecran.invitation.continuer')}</Bouton></>}>
          <p role="alert">{a ? phrase('ecran.invitation.autre_adresse', { email: a.apercu.email, ou: a.apercu.ou }) : refusInvitation}</p></Carte>;
      } else if (refusInvitation !== null) ecran = <Ouverture ouvrir={null} />;
      // Le code du téléphone, exigé des seuls comptables d'un cabinet (0076).
      else if (moi?.codeAConfigurer) ecran = <CodeRequis pose={() => { void charger(); }} deconnecte={() => { void sortir(); }} cabinet={moi.cabinets[0]?.nom} />;
      // Un partenaire attend l'accord : la page « Connecter » passe avant l'entreprise (ou la porte).
      else if (moi && demandeConnexion) {
        ecran = <Connecter demande={demandeConnexion} entreprises={moi.entreprises} creee={() => { void charger(); }} partir={(adresse) => { connexionDemandee.oublier(); location.assign(adresse); }} fini={finirConnexion} deconnecte={() => { void sortir(); }} />;
      }
      // « On prépare l'exemple », et « Ta vraie entreprise » (lot onboarding) : demandés par une page de l'entreprise, ou
      // par la porte.
      else if (moi && demande?.ecran === 'exemple') {
        ecran = <ExemplePrepare visite={demande.visite} ouvrir={ouvrirAvecVisite} deconnecte={() => { void sortir(); }} />;
      } else if (moi && demande?.ecran === 'entreprise') {
        ecran = <EntrepriseNeuve depuis={demande.depuis} retour={demande.retour} visite={demande.visite} creee={ouvrirLaCreee} deconnecte={() => { void sortir(); }} />;
      }
      // L'entreprise ou le cabinet créé, on relit le compte : un cabinet exige le code du téléphone d'abord.
      // (1.78.0) Un lien de dossier tenu attend : le dossier s'ouvre, pas la porte d'une entreprise à créer.
      else if (moi && !dossierTenu.lire() && moi.cabinets.length === 0 && (miennes.length === 0 || comptable.lire())) {
        ecran = <Porte creee={(id) => { retenir(id); void charger(); }} cabinetCree={(id) => { retenir(id); void charger(); }} deconnecte={() => { void sortir(); }} personne={moi?.id}
          pourUnClient={comptable.lire() && client?.valable ? client.entreprise : null} key={client?.valable ? 'client' : 'porte'} profil={profilChoisi}
          decouvrir={() => { history.replaceState(null, '', '/?exemple=decouvrir'); setDemande({ ecran: 'exemple', visite: 'decouvrir' }); }} />;
      }
      // Le compte se lit, ou l'application s'ouvre : l'écran d'ouverture, jamais une page blanche.
      else ecran = <Ouverture ouvrir={ouvrir} />;
  }
  return <>{ecran}<Toast /></>;
}
