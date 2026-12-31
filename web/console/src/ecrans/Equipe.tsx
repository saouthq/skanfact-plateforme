// L'équipe SkanFact (10 § 2.10 ; serveur/console/routes.ts, /console/equipe ; 0083) : qui entre dans la console, avec
// quel rôle, son code du téléphone (sans lui, la console ne s'ouvre pas), sa dernière connexion et où sa session est
// ouverte. La direction ajoute, change un rôle, retire : chaque geste demande un motif et reste au journal. Jamais sur
// soi-même, et l'équipe garde toujours quelqu'un à la direction (la base le tient). Refaite en 1.390.518 : « À régler dans l'équipe »
// quand quelqu'un n'entre pas encore (avec de quoi le lui rappeler) ; ce que chacun a fait sur sept ou trente jours, chaque chiffre ouvrant le
// journal sur ces gestes-là ; à côté, leurs accès (le code, les codes de secours, les appareils) ; les gestes d'une ligne dans son menu
// (MenuLigne) ; et ce que chaque rôle ouvre, par famille (droits.ts) — lu dans la liste des gestes du serveur, jamais recopié ici. L'accès d'urgence
// (0135, C59) : la direction l'ouvre pour un autre membre qui a perdu son téléphone et ses codes de secours ; « À régler »
// dit quand une seule personne tient la direction (seule la machine du serveur pourrait alors la dépanner).
import { useState } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture, type Role } from '../contexte.ts';
import { heureDe, jourCourt, jourDe, quand } from '../temps.ts';
import { part, parFamille, type Droit } from '../droits.ts';
import { TonCompte } from './TonCompte.tsx';
import { Alerte, Avatar, Bouton, Champ, Choix, Dialogue, Icone, Lien, maj, MenuLigne, Puce, toast, Zone, type ActionLigne } from '../ui.tsx';

// `secours` : ses codes de secours qui restent ; `reconnus` : ses appareils reconnus (trente jours) ; `suit` : ses demandes de support
// ouvertes (0323) ; `faits` : ce qu'il a fait au journal, sur sept et sur trente jours (0339).
const PERIODES = ['7j', '30j'] as const;
type Periode = typeof PERIODES[number];
type Faits = { reponses: number; appels: number; messages: number; gestes: number };
type Membre = {
  utilisateur: string; nom: string; email: string; role: Role; actif: boolean; ajouteLe: string; retireLe: string | null;
  code: 'sms' | 'application' | null; moi: boolean; derniereConnexion: string | null; appareils: { nom: string; type: string }[];
  secours?: number; reconnus?: number; suit?: number; faits?: Record<Periode, Faits>;
};
const ROLES: readonly Role[] = ['direction', 'support', 'technique'];
// Ce qu'un rôle ouvre seulement en partie : la nuance se dit à la place du « oui ».
export const NUANCES: Record<string, Partial<Record<Role, string>>> = {
  'console.accueil.voir': { support: 'console.ecran.equipe.droit.console.accueil.voir.support', technique: 'console.ecran.equipe.droit.console.accueil.voir.technique' },
  'console.abonnement.prolonger': { support: 'console.ecran.equipe.droit.console.abonnement.prolonger.support' },
  'console.abonnement.offrir_mois': { support: 'console.ecran.equipe.droit.console.abonnement.offrir_mois.support' },
  'console.journal.voir': { support: 'console.ecran.equipe.droit.console.journal.voir.support' },
};
type Geste = { sorte: 'role'; m: Membre } | { sorte: 'retirer'; m: Membre } | { sorte: 'urgence'; m: Membre } | { sorte: 'annuler_urgence'; m: Membre; a: Urgence };
// Un accès d'urgence (0135) : `par` nul et `machine` : ouvert sur la machine du serveur.
type Urgence = { id: string; membre: string; nom: string; ouvertLe: string; jusqua: string; par: string | null; machine: boolean; motif: string;
  serviLe: string | null; annuleLe: string | null; etat: 'attend' | 'servi' | 'annule' | 'passe' };
// Une date et son heure, à Tunis : « 16 oct., 14:05 ».
const leEtAHeure = (x: string) => `${jourCourt(jourDe(x))}, ${heureDe(x)}`;
// Une invitation qui attend (0118, C41) : son lien vaut sept jours ; `expiree` : il ne vaut plus, à renvoyer.
// `courriel` (0124, l'audit C07) : ce que son e-mail est devenu (rien : une invitation d'avant qu'on le note).
type EtatCourriel = 'parti' | 'refuse' | 'en_attente' | 'sans_relais';
// Ce que la liste en dit (0138, l'audit 1.42.0 A08) : noté dès l'invitation (« à envoyer »), et « sans réponse » quand le
// relais n'a rien dit depuis dix minutes.
type EtatVu = EtatCourriel | 'a_envoyer' | 'sans_reponse';
type Invitation = { id: string; email: string; role: Role; inviteeLe: string; expireLe: string; expiree: boolean; invitePar: string; courriel?: EtatVu | null };
type GesteInvitation = { sorte: 'inviter' } | { sorte: 'renvoyer'; i: Invitation } | { sorte: 'annuler'; i: Invitation };
type Lien = { email: string; role: Role; jeton: string; expire: string; etat: EtatCourriel };

// Inviter, renvoyer, annuler : un motif, au journal. Le lien d'une invitation se montre UNE fois, ensuite (FenetreLien).
function FenetreInvitation({ g, fermer, fait }: { g: GesteInvitation; fermer: () => void; fait: (lien: Lien | null) => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('support');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const refuser = (texte: string, champ: string | null) => { setRefus(texte); setFaute(champ ? { champ, n: (faute?.n ?? 0) + 1 } : null); };
  const sur = (champ: string) => ({ faute: faute?.champ === champ, ...(faute?.champ === champ ? { n: faute.n } : {}) });
  const K = 'console.ecran.equipe.inv';
  const faire = () => {
    if (g.sorte === 'inviter' && !email.trim()) { refuser(phrase(`${K}.email_vide`), 'email'); return; }
    if (motif.trim().length < 3) { refuser(phrase('console.ecran.geste.motif_court'), 'motif'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = g.sorte === 'inviter' ? await api<{ jeton: string; expire: string; courrielEtat?: EtatCourriel }>('POST', '/console/equipe/invitations', { email: email.trim(), role, motif: motif.trim() })
          : g.sorte === 'renvoyer' ? await api<{ jeton: string; expire: string; courrielEtat?: EtatCourriel }>('POST', `/console/equipe/invitations/${g.i.id}/renvoyer`, { motif: motif.trim() })
            : await api<{ jeton: string; expire: string; courrielEtat?: EtatCourriel }>('POST', `/console/equipe/invitations/${g.i.id}/annuler`, { motif: motif.trim() });
        if (!r) return;
        if (r.statut === 200 || r.statut === 201) {
          if (g.sorte === 'annuler') { toast(phrase(`${K}.annulee`)); fait(null); return; }
          fait({ email: g.sorte === 'inviter' ? email.trim().toLowerCase() : g.i.email, role: g.sorte === 'inviter' ? role : g.i.role, jeton: r.corps.jeton, expire: r.corps.expire, etat: r.corps.courrielEtat ?? 'sans_relais' });
          return;
        }
        refuser(refusDe(r), r.corps.champ === 'email' || r.corps.champ === 'motif' ? r.corps.champ : null);
      } catch (x) { refuser(panneDe(x), null); } finally { setOccupe(false); }
    })();
  };
  const points = g.sorte === 'annuler' ? ['a1', 'a2', 'a3'] : g.sorte === 'renvoyer' ? ['r1', 'r2', 'r3'] : ['i1', 'i2', 'i3'];
  return (
    <Dialogue titre={titre(`${K}.${g.sorte}_titre`)} sous={g.sorte === 'inviter' ? phrase(`${K}.inviter_sous`) : dire(`${K}.pour`, { email: g.i.email, role: titre(`console.ecran.role.${g.i.role}`) })}
      sousDonnee={g.sorte !== 'inviter'} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton={g.sorte === 'annuler' ? 'danger' : 'principal'} occupe={occupe} onClick={faire}>{titre(`${K}.${g.sorte}_bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{points.map((x) => <li key={x}>{phrase(`${K}.${x}`)}</li>)}</ul>
      </div>
      {g.sorte === 'inviter' ? <>
        <Champ libelle={titre('console.ecran.equipe.email')} aide={phrase(`${K}.email_aide`)} type="email" inputMode="email" valeur={email} changer={setEmail} premier {...sur('email')} />
        <Choix libelle={titre('console.ecran.equipe.role')} aide={phrase(`console.ecran.role_aide.${role}`)} valeur={role} changer={(v) => setRole(v as Role)}
          options={ROLES.map((r) => ({ valeur: r, texte: titre(`console.ecran.role.${r}`) }))} />
      </> : null}
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase('console.ecran.equipe.motif_aide')} valeur={motif} changer={setMotif} {...(g.sorte === 'inviter' ? {} : { premier: true })} {...sur('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// Le lien, montré UNE fois (la base n'en garde que l'empreinte). Un e-mail est déjà parti (0119, C42) quand le serveur a
// un relais : le lien reste ici en secours (le copier, l'envoyer par WhatsApp ou par sa messagerie) ; sans relais, c'est
// le seul chemin, et la fenêtre le dit.
// Ce que la fenêtre du lien dit, selon ce que l'e-mail est devenu (0124, l'audit C07) : « partie » seulement si le relais
// l'a accepté ; refusé ou en attente, le lien à transmettre passe devant.
const PHRASE_LIEN: Record<EtatCourriel, string> = { parti: 'parti', refuse: 'refuse', en_attente: 'attente', sans_relais: 'lien' };
function FenetreLien({ lien, fermer }: { lien: Lien; fermer: () => void }) {
  const K = 'console.ecran.equipe.inv';
  const parti = lien.etat === 'parti';
  const adresse = `${location.origin}${location.pathname}#/invitation/${lien.jeton}`;
  const message = dire(`${K}.message`, { role: dire(`console.ecran.role.${lien.role}`), lien: adresse, le: jourCourt(jourDe(lien.expire)) });
  const copier = () => { void navigator.clipboard?.writeText(adresse).then(() => toast(phrase(`${K}.copie`)), () => toast(phrase('console.ecran.compte.copie_impossible'), true)); };
  return (
    <Dialogue titre={titre(parti ? `${K}.parti_titre` : `${K}.lien_titre`)} sous={phrase(`${K}.${PHRASE_LIEN[lien.etat]}_sous`, { email: lien.email, le: jourCourt(jourDe(lien.expire)) })} fermer={fermer}
      pied={<Bouton ton="principal" onClick={fermer}>{titre(parti ? 'console.ecran.fermer' : `${K}.lien_fait`)}</Bouton>}>
      <div className="c-inv-lien">
        <code className="c-inv-adresse" data-donnee>{adresse}</code>
        <div className="c-inv-envois">
          <Bouton icone="copier" onClick={copier}>{titre(`${K}.copier`)}</Bouton>
          <Lien href={`https://wa.me/?text=${encodeURIComponent(message)}`} ailleurs icone="echange">{titre(`${K}.whatsapp`)}</Lien>
          <Lien href={`mailto:${lien.email}?subject=${encodeURIComponent(maj(dire(`${K}.objet`)))}&body=${encodeURIComponent(message)}`} icone="courriel">{titre(`${K}.courriel`)}</Lien>
        </div>
      </div>
      <p className="c-sous">{phrase(`${K}.${PHRASE_LIEN[lien.etat]}_note`)}</p>
    </Dialogue>
  );
}

// `repreneurs` : à qui ses demandes ouvertes peuvent aller, s'il s'en va ou passe à la technique (0323) ; toi d'abord, tant que tu ne choisis pas.
function FenetreEquipe({ g, repreneurs, fermer, fait }: { g: Geste; repreneurs: Membre[]; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const [releve, setReleve] = useState(repreneurs.find((m) => m.moi)?.utilisateur ?? '');
  const [role, setRole] = useState<Role>(g.sorte === 'role' ? (ROLES.find((r) => r !== g.m.role) ?? 'support') : 'support');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const refuser = (texte: string, champ: string | null) => { setRefus(texte); setFaute(champ ? { champ, n: (faute?.n ?? 0) + 1 } : null); };
  const suit = g.m.suit ?? 0, changentDeMain = suit > 0 && (g.sorte === 'retirer' || (g.sorte === 'role' && role === 'technique'));

  const faire = () => {
    if (motif.trim().length < 3) { refuser(phrase('console.ecran.geste.motif_court'), 'motif'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const reprise = changentDeMain ? { releve: releve || null } : {};
        const r = g.sorte === 'role' ? await api('PUT', `/console/equipe/${g.m.utilisateur}`, { role, motif: motif.trim(), ...reprise })
          : g.sorte === 'urgence' ? await api<{ jusqua: string }>('POST', `/console/equipe/${g.m.utilisateur}/urgence`, { motif: motif.trim() })
            : g.sorte === 'annuler_urgence' ? await api('POST', `/console/equipe/${g.m.utilisateur}/urgence/annuler`, { motif: motif.trim() })
              : await api('POST', `/console/equipe/${g.m.utilisateur}/retirer`, { motif: motif.trim(), ...reprise });
        if (!r) return;
        if (r.statut === 200) {
          toast(g.sorte === 'urgence' ? phrase('console.ecran.equipe.ur.ouvert', { nom: g.m.nom, le: leEtAHeure(String((r.corps as { jusqua?: unknown }).jusqua ?? '')) })
            : phrase(g.sorte === 'role' ? 'console.ecran.equipe.role_change' : g.sorte === 'annuler_urgence' ? 'console.ecran.equipe.ur.annule' : 'console.ecran.equipe.retire')
              + (changentDeMain ? ` ${phrase(`console.ecran.equipe.releve.${releve ? 'fait' : 'libre'}_${suit === 1 ? '1' : 'n'}`, { n: suit, nom: repreneurs.find((m) => m.utilisateur === releve)?.nom ?? '' })}` : ''));
          fait();
          return;
        }
        refuser(refusDe(r), r.corps.champ === 'motif' ? r.corps.champ : null);
      } catch (x) { refuser(panneDe(x), null); } finally { setOccupe(false); }
    })();
  };

  const nom = g.sorte === 'role' ? titre('console.ecran.equipe.changer_role_de', { nom: g.m.nom }) : g.sorte === 'urgence' ? titre('console.ecran.equipe.ur.ouvrir_de', { nom: g.m.nom })
    : g.sorte === 'annuler_urgence' ? titre('console.ecran.equipe.ur.annuler_de', { nom: g.m.nom }) : titre('console.ecran.equipe.retirer_de', { nom: g.m.nom });
  const sous = g.sorte === 'annuler_urgence' ? phrase('console.ecran.equipe.ur.annuler_sous', { le: leEtAHeure(g.a.jusqua) })
    : phrase(g.sorte === 'role' ? 'console.ecran.equipe.changer_sous' : g.sorte === 'urgence' ? 'console.ecran.equipe.ur.ouvrir_sous' : 'console.ecran.equipe.retirer_sous');
  const bouton = g.sorte === 'role' ? 'console.ecran.equipe.changer_role' : g.sorte === 'urgence' ? 'console.ecran.equipe.ur.ouvrir_bouton'
    : g.sorte === 'annuler_urgence' ? 'console.ecran.equipe.ur.annuler_bouton' : 'console.ecran.equipe.retirer';
  const sur = (champ: string) => ({ faute: faute?.champ === champ, ...(faute?.champ === champ ? { n: faute.n } : {}) });
  return (
    <Dialogue titre={nom} sous={sous} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton={g.sorte === 'retirer' ? 'danger' : 'principal'} occupe={occupe} onClick={faire}>{titre(bouton)}</Bouton>
      </>}>
      {g.sorte === 'urgence' ? (
        <div className="c-al-ce-qui-va">
          <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
          <ul>{['u1', 'u2', 'u3', 'u4'].map((x) => <li key={x}>{phrase(`console.ecran.equipe.ur.${x}`)}</li>)}</ul>
        </div>
      ) : null}
      {g.sorte === 'role' ? (
        <Choix libelle={titre('console.ecran.equipe.role')} aide={phrase(`console.ecran.role_aide.${role}`)} valeur={role} changer={(v) => setRole(v as Role)}
          options={ROLES.filter((r) => r !== g.m.role).map((r) => ({ valeur: r, texte: titre(`console.ecran.role.${r}`) }))} />
      ) : null}
      {changentDeMain ? (
        <Choix libelle={titre(`console.ecran.equipe.releve.qui_${suit === 1 ? '1' : 'n'}`, { n: suit })} aide={phrase(`console.ecran.equipe.releve.aide${g.sorte === 'role' ? '_technique' : ''}`)} valeur={releve} changer={setReleve}
          options={[...repreneurs.map((m) => ({ valeur: m.utilisateur, texte: m.moi ? dire('console.ecran.equipe.releve.toi', { nom: m.nom }) : m.nom, donnee: true })), { valeur: '', texte: titre('console.ecran.equipe.releve.personne') }]} />
      ) : null}
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase('console.ecran.equipe.motif_aide')} valeur={motif} changer={setMotif} {...sur('motif')} />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Ses appareils et ses sessions (0114, l'audit F09) ─────────────────────────────────────────────────────────────────
// Ce qui a ouvert la console pour cette personne : chaque appareil, jusqu'à quand il est reconnu, ses sessions ouvertes.
// Fermer une session, oublier un appareil : la direction pour chacun, chacun pour lui-même ; avec son motif, au journal.
// Jamais un mot de passe, un code ni une adresse : l'appareil et ses dates.
type SessionLue = { id: string; ouverteLe: string; derniereActivite: string; expireLe: string; celleCi: boolean };
type AppareilLu = { id: string; nom: string; type: string; premierVu: string; dernierVu: string | null; reconnuJusquAu: string | null; oublieLe: string | null; sessions: SessionLue[] };
type Appareils = { aujourdhui: string; membre: { utilisateur: string; nom: string; email: string; role: Role; actif: boolean; moi: boolean }; appareils: AppareilLu[] };
// Dans la page (Ton compte), les plus récents d'abord ; les autres s'ouvrent d'un clic (la fenêtre de l'équipe montre tout).
const APPAREILS_EN_PAGE = 3;
type GesteAppareil = { sorte: 'fermer'; s: SessionLue; a: AppareilLu } | { sorte: 'oublier'; a: AppareilLu };
// `enPage` : la liste se pose dans la page (Ton compte, la maquette « Tes appareils ») au lieu d'une fenêtre ; les gestes
// d'un appareil gardent la leur.
export function SesAppareils({ membre, fermer, enPage = false }: { membre: { utilisateur: string; nom: string }; fermer?: () => void; enPage?: boolean }) {
  const api = useApi();
  const { moi, sortir } = useConsole();
  const [l, relire] = useLecture<Appareils>(`/console/equipe/${membre.utilisateur}/appareils`);
  const [g, setG] = useState<GesteAppareil | null>(null);
  const [tous, setTous] = useState(false);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const lu = l.etat === 'lu' ? l.donnees : null;
  const faire = () => {
    if (!g) return;
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((x) => x + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = g.sorte === 'fermer' ? await api('POST', `/console/equipe/sessions/${g.s.id}/fermer`, { motif: motif.trim() })
          : await api('POST', `/console/equipe/appareils/${g.a.id}/oublier`, { motif: motif.trim() });
        if (!r) return;
        if (r.statut === 200) {
          // Sa propre session fermée (ou son appareil oublié) : on sort, la phrase le dit.
          const soi = g.sorte === 'fermer' ? g.s.celleCi : g.a.sessions.some((s) => s.celleCi);
          if (soi) { sortir(phrase('console.ecran.equipe.ap.sorti')); return; }
          toast(phrase(g.sorte === 'fermer' ? 'console.ecran.equipe.ap.ferme_fait' : 'console.ecran.equipe.ap.oublie_fait', { appareil: g.a.nom }));
          setG(null); setMotif(''); setRefus(null); relire();
          return;
        }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const date = (x: string) => `${jourCourt(jourDe(x))}, ${heureDe(x)}`;
  const fenetreGeste = g ? (
    <Dialogue titre={titre(g.sorte === 'fermer' ? 'console.ecran.equipe.ap.fermer_titre' : 'console.ecran.equipe.ap.oublier_titre', { appareil: g.a.nom })} titreDonnee
      sous={lu?.membre.nom ?? membre.nom} sousDonnee fermer={() => { setG(null); setMotif(''); setRefus(null); }} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={() => { setG(null); setMotif(''); setRefus(null); }} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton={g.sorte === 'oublier' ? 'danger' : 'principal'} occupe={occupe} onClick={faire}>{titre(g.sorte === 'fermer' ? 'console.ecran.equipe.ap.fermer_bouton' : 'console.ecran.equipe.ap.oublier_bouton')}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{(g.sorte === 'fermer' ? ['f1', 'f2'] : ['o1', 'o2', 'o3']).map((x) => <li key={x}>{phrase(`console.ecran.equipe.ap.${x}`)}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase('console.ecran.equipe.motif_aide')} valeur={motif} changer={setMotif} premier faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  ) : null;
  const liste = (
    <>
      {l.etat === 'panne' ? <Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte> : null}
      {l.etat === 'lecture' ? <p className="c-attente">{titre('console.ecran.lecture')}</p> : null}
      {lu && lu.appareils.length === 0 ? <p className="c-attente">{phrase('console.ecran.equipe.ap.aucun')}</p> : null}
      {lu ? (
        <ul className="c-eq-appareils">
          {(enPage && !tous ? lu.appareils.slice(0, APPAREILS_EN_PAGE) : lu.appareils).map((a) => {
            const reconnu = !a.oublieLe && a.reconnuJusquAu && Date.parse(a.reconnuJusquAu) > Date.now();
            return (
              <li key={a.id} className={a.oublieLe ? 'c-eq-appareil-oublie' : undefined}>
                <div className="c-eq-appareil-tete">
                  <span className="c-texte">
                    <b data-donnee>{a.nom}</b>
                    <span className="c-sous">{titre(`console.ecran.equipe.ap.type.${a.type === 'telephone' || a.type === 'bureau' ? a.type : 'navigateur'}`)}{' · '}
                      {a.oublieLe ? dire('console.ecran.equipe.ap.oublie_le', { le: date(a.oublieLe) })
                        : reconnu && a.reconnuJusquAu ? dire('console.ecran.equipe.ap.reconnu', { le: jourCourt(jourDe(a.reconnuJusquAu)) }) : dire('console.ecran.equipe.ap.plus_reconnu')}</span>
                    <span className="c-sous">{dire('console.ecran.equipe.ap.vu', { premier: jourCourt(jourDe(a.premierVu)), dernier: a.dernierVu ? quand(a.dernierVu, lu.aujourdhui) : dire('console.ecran.temps.jamais') })}</span>
                  </span>
                  {a.oublieLe ? <Puce ton="hors">{dire('console.ecran.equipe.ap.oublie')}</Puce>
                    : <Bouton petit onClick={() => setG({ sorte: 'oublier', a })}>{titre('console.ecran.equipe.ap.oublier')}</Bouton>}
                </div>
                {a.sessions.length ? (
                  <ul className="c-eq-sessions">
                    {a.sessions.map((s) => (
                      <li key={s.id}>
                        <span className="c-texte">
                          <b>{s.celleCi ? titre('console.ecran.equipe.ap.celle_ci') : titre('console.ecran.equipe.ap.session')}</b>
                          <span className="c-sous">{dire('console.ecran.equipe.ap.session_dates', { ouverte: date(s.ouverteLe), activite: quand(s.derniereActivite, lu.aujourdhui) })}</span>
                        </span>
                        <Bouton petit onClick={() => setG({ sorte: 'fermer', s, a })}>{titre('console.ecran.equipe.ap.fermer')}</Bouton>
                      </li>
                    ))}
                  </ul>
                ) : !a.oublieLe ? <p className="c-sous c-eq-sessions-aucune">{dire('console.ecran.equipe.ap.aucune_session')}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {enPage && lu && lu.appareils.length > APPAREILS_EN_PAGE ? (
        <span><Bouton petit {...(tous ? {} : { icone: 'bas' as const })} onClick={() => setTous(!tous)}>
          {tous ? titre('console.ecran.compte.a.moins') : maj(selon(lu.appareils.length - APPAREILS_EN_PAGE, 'console.ecran.compte.a.autres'))}
        </Bouton></span>
      ) : null}
    </>
  );
  if (enPage) {
    return (
      <section className="c-carte c-cp-appareils" aria-labelledby="cp-appareils">
        <h2 id="cp-appareils">{titre('console.ecran.compte.a.titre')}</h2>
        <p className="c-sous">{phrase('console.ecran.compte.a.sous')}</p>
        {liste}
        {fenetreGeste}
      </section>
    );
  }
  if (fenetreGeste) return fenetreGeste;
  return (
    <Dialogue titre={titre(lu?.membre.moi ? 'console.ecran.equipe.mes_appareils' : 'console.ecran.equipe.ap.titre')} sous={lu?.membre.nom ?? membre.nom} sousDonnee fermer={() => fermer?.()}
      pied={<Bouton ferme onClick={() => fermer?.()}>{titre('console.ecran.fermer')}</Bouton>}>
      {liste}
      <p className="c-sous">{phrase('console.ecran.equipe.ap.note')}</p>
    </Dialogue>
  );
}

export function Equipe({ vue = null }: { vue?: string | null }) {
  const { moi } = useConsole();
  // Ton compte : la vue de chacun (le support et la technique n'ont qu'elle) ; la direction y vient par son en-tête.
  if (moi.role !== 'direction' || vue === 'moi') return <TonCompte direction={moi.role === 'direction'} />;
  return <LEquipe />;
}

const E = 'console.ecran.equipe';
type Donnees = { membres: Membre[]; droits: Droit[]; invitations: Invitation[]; urgence?: { directions: number; acces: Urgence[] }; colonnes: Record<string, readonly string[]> };
const COLONNES = ['reponses', 'appels', 'messages', 'gestes'] as const;
const RIEN: Faits = { reponses: 0, appels: 0, messages: 0, gestes: 0 };

function LEquipe() {
  const { moi } = useConsole();
  const [l, relire] = useLecture<Donnees>('/console/equipe');
  const [geste, setGeste] = useState<Geste | null>(null);
  const [invit, setInvit] = useState<GesteInvitation | null>(null);
  const [lien, setLien] = useState<Lien | null>(null);
  const invitations = l.etat === 'lu' ? l.donnees.invitations : [];
  const [appareils, setAppareils] = useState<Membre | null>(null);
  const [periode, setPeriode] = useState<Periode>('7j');
  const membres = l.etat === 'lu' ? l.donnees.membres : [];
  const actifs = membres.filter((m) => m.actif);
  const retires = membres.filter((m) => !m.actif);
  const sansCode = actifs.filter((m) => !m.code);
  // Les accès d'urgence qui attendent (0135), et une direction tenue par une seule personne.
  const urgences = l.etat === 'lu' ? l.donnees.urgence?.acces ?? [] : [];
  const attend = (m: Membre) => urgences.find((a) => a.membre === m.utilisateur && a.etat === 'attend') ?? null;
  const enAttente = actifs.flatMap((m) => { const a = attend(m); return a ? [{ m, a }] : []; });
  const seule = l.etat === 'lu' && (l.donnees.urgence?.directions ?? actifs.filter((m) => m.role === 'direction').length) === 1;
  const aRegler = sansCode.length + invitations.length + enAttente.length + (seule ? 1 : 0);
  // Arrivé depuis moins de sept jours, un membre sans code le pose à sa première connexion (0118) : jusqu'à quel jour.
  const posable = (m: Membre) => {
    const fin = new Date(Date.parse(m.ajouteLe) + 7 * 24 * 3600_000);
    return fin.getTime() > Date.now() ? jourDe(fin.toISOString()) : null;
  };
  // Les gestes d'une ligne : le journal de la personne ; et, sur un autre que soi, changer son rôle ou la retirer.
  const actions = (m: Membre): ActionLigne[] => [
    { icone: 'journal', titre: titre(m.moi ? `${E}.mes_gestes` : `${E}.ses_gestes`), sous: phrase(`${E}.ses_gestes_sous`),
      faire: () => { location.hash = `#/journal?qui=${m.utilisateur}`; } },
    { icone: 'telephone', titre: titre(m.moi ? `${E}.mes_appareils` : `${E}.ses_appareils`), sous: phrase(`${E}.ses_appareils_sous`),
      faire: () => setAppareils(m) },
    ...(m.moi ? [] : [
      { icone: 'echange', titre: titre(`${E}.changer_role`), sous: phrase(`${E}.changer_sous`), faire: () => setGeste({ sorte: 'role', m }) },
      ((a: Urgence | null): ActionLigne => a ? { icone: 'croix', titre: titre(`${E}.ur.annuler_menu`), sous: phrase(`${E}.ur.annuler_menu_sous`, { le: leEtAHeure(a.jusqua) }), faire: () => setGeste({ sorte: 'annuler_urgence', m, a }) }
        : { icone: 'cadenas', titre: titre(`${E}.ur.ouvrir_menu`), sous: phrase(`${E}.ur.ouvrir_menu_sous`), faire: () => setGeste({ sorte: 'urgence', m }) })(attend(m)),
      { icone: 'sortir', titre: titre(`${E}.retirer`), sous: phrase(`${E}.retirer_sous`), faire: () => setGeste({ sorte: 'retirer', m }), danger: true },
    ] satisfies ActionLigne[]),
  ];
  // Un chiffre ouvre le journal sur ce qu'il compte : cette personne, ces gestes-là, cette période (trente jours est la sienne quand l'adresse ne dit rien).
  const colonnes = l.etat === 'lu' ? l.donnees.colonnes : {};
  const auJournal = (qui: string, cle: string) => {
    const p = new URLSearchParams(qui ? { qui } : {}), gestes = colonnes[cle] ?? [];
    if (gestes.length) p.set('geste', gestes.join(','));
    if (periode !== '30j') p.set('plage', periode);
    return `#/journal${p.size ? `?${p.toString().replaceAll('%2C', ',')}` : ''}`;
  };
  const chiffre = (qui: string, nom: string, cle: typeof COLONNES[number], n: number) => (
    <td key={cle} className="c-eq-n" data-libelle={titre(`${E}.fait.${cle}`)}>
      {n ? <a href={auJournal(qui, cle)} aria-label={titre(`${E}.fait.voir`, { quoi: titre(`${E}.fait.${cle}`), n, nom })}>{n}</a> : <span className="c-eq-zero">0</span>}
    </td>
  );
  const enTout = COLONNES.map((cle) => ({ cle, n: actifs.reduce((s, m) => s + (m.faits?.[periode] ?? RIEN)[cle], 0) }));

  return (
    <div className="c-au c-eq">
      <section className="c-au-fil" aria-labelledby="eq-titre">
        <header className="c-entete c-au-tete">
          <div className="c-entete-texte"><h1 id="eq-titre">{titre(`${E}.titre`)}</h1><p className="c-entete-sous">{phrase(`${E}.sous`)}</p></div>
          <div className="c-entete-actions">
            <Lien href="#/equipe?vue=moi" icone="personne">{titre(`${E}.ton_compte`)}</Lien>
            <Bouton ton="principal" icone="plus" onClick={() => setInvit({ sorte: 'inviter' })}>{titre(`${E}.ur.seule_inviter`)}</Bouton>
          </div>
        </header>
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {l.etat === 'lu' ? (
          <>
            {aRegler ? (
              <section className="c-en-bloc c-eq-regler" aria-labelledby="eq-regler">
                <div className="c-en-tete"><h2 id="eq-regler">{titre(`${E}.regler_titre`)} <span className="c-au-n">{aRegler}</span></h2></div>
                <ul className="c-eq-regler-liste">
                  {enAttente.map(({ m, a }) => (
                    <li key={a.id}>
                      <span className="c-eq-regler-icone" aria-hidden="true"><Icone nom="cadenas" /></span>
                      <span className="c-eq-regler-texte">
                        <b>{titre(`${E}.ur.regler`, { nom: m.nom })}</b>
                        <span>{phrase(a.machine ? `${E}.ur.regler_machine` : `${E}.ur.regler_sous`, { qui: a.par ?? '', le: leEtAHeure(a.ouvertLe), fin: leEtAHeure(a.jusqua) })}</span>
                      </span>
                      <Bouton petit onClick={() => setGeste({ sorte: 'annuler_urgence', m, a })}>{titre(`${E}.ur.annuler_court`)}</Bouton>
                    </li>
                  ))}
                  {seule ? (
                    <li>
                      <span className="c-eq-regler-icone" aria-hidden="true"><Icone nom="personne" /></span>
                      <span className="c-eq-regler-texte"><b>{titre(`${E}.ur.seule`)}</b><span>{phrase(`${E}.ur.seule_sous`)}</span></span>
                      <Bouton petit onClick={() => setInvit({ sorte: 'inviter' })}>{titre(`${E}.ur.seule_inviter`)}</Bouton>
                    </li>
                  ) : null}
                  {invitations.map((i) => (
                    <li key={i.id}>
                      <span className="c-eq-regler-icone" aria-hidden="true"><Icone nom="personne" /></span>
                      <span className="c-eq-regler-texte">
                        <b>{dire(i.expiree ? `${E}.inv.regler_passee` : `${E}.inv.regler`, { email: i.email })}</b>
                        <span>{phrase(i.expiree ? `${E}.inv.regler_passee_sous` : `${E}.inv.regler_sous`,
                          { role: dire(`console.ecran.role.${i.role}`), le: jourCourt(jourDe(i.inviteeLe)), qui: i.invitePar, fin: jourCourt(jourDe(i.expireLe)) })}</span>
                        {i.courriel ? <span className={i.courriel === 'refuse' || i.courriel === 'sans_reponse' ? 'c-eq-secours-aucun' : undefined}>{phrase(`${E}.inv.courriel.${i.courriel}`)}</span> : null}
                      </span>
                      <Bouton petit onClick={() => setInvit({ sorte: 'renvoyer', i })}>{titre(`${E}.inv.renvoyer_menu`)}</Bouton>
                      {/* (1.383.0, CONSOLE-11) une invitation partie à la mauvaise adresse s'annule ici aussi : le geste
                          n'existait que dans le menu « … » du tableau, plus bas, et la revue ne l'a pas trouvé. */}
                      <Bouton petit ton="discret" onClick={() => setInvit({ sorte: 'annuler', i })}>{titre(`${E}.inv.annuler_menu`)}</Bouton>
                    </li>
                  ))}
                  {sansCode.map((m) => (
                    <li key={m.utilisateur}>
                      <span className="c-eq-regler-icone" aria-hidden="true"><Icone nom="telephone" /></span>
                      <span className="c-eq-regler-texte"><b>{dire(`${E}.regler_code`, { nom: m.nom })}</b><span>{posable(m) ? phrase(`${E}.sans_code_premiere`, { le: jourCourt(posable(m)) }) : phrase(`${E}.sans_code_sous`)}</span></span>
                      <Lien href={`mailto:${m.email}?subject=${encodeURIComponent(maj(dire(`${E}.rappeler_objet`)))}`} petit>{titre(`${E}.rappeler`)}</Lien>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <section className="c-en-bloc" aria-labelledby="eq-liste">
              <div className="c-en-tete c-eq-liste-tete">
                <h2 id="eq-liste">{titre(`${E}.liste_titre`)}</h2><p>{phrase(`${E}.liste_sous`)}</p>
                <div className="c-pilules" role="group" aria-label={titre('console.ecran.journal.periode')}>
                  {PERIODES.map((x) => <button key={x} type="button" className="c-pilule" aria-pressed={periode === x} onClick={() => setPeriode(x)}>{titre(`console.ecran.journal.plage.${x}`)}</button>)}
                </div>
              </div>
              <table className="c-en-mois c-eq-membres">
                <colgroup><col />{COLONNES.map((c) => <col key={c} className={`c-eq-col-${c}`} />)}<col className="c-eq-col-charge" /><col className="c-eq-col-vu" /><col className="c-eq-col-menu" /></colgroup>
                <thead>
                  <tr>
                    <th scope="col">{titre(`${E}.colonne.personne`)}</th>
                    {COLONNES.map((c) => <th key={c} scope="col">{titre(`${E}.fait.${c}`)}</th>)}
                    <th scope="col">{titre(`${E}.colonne.charge`)}</th>
                    <th scope="col">{titre(`${E}.colonne.vu`)}</th>
                    <th scope="col"><span className="c-cache">{titre('console.ecran.fiche.gestes')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {actifs.map((m) => (
                    <tr key={m.utilisateur}>
                      <td>
                        <div className="c-cellule-nom">
                          <Avatar nom={m.nom} nuit={m.role === 'direction'} />
                          <div><span className="c-nom-ligne"><b data-donnee>{m.nom}</b>{m.moi ? <b className="c-eq-toi">({dire(`${E}.toi`)})</b> : null}<Puce ton={m.role}>{titre(`console.ecran.role.${m.role}`)}</Puce></span>
                            <span className="c-sous c-eq-email" data-donnee title={m.email}>{m.email}</span></div>
                        </div>
                      </td>
                      {COLONNES.map((c) => chiffre(m.utilisateur, m.nom, c, (m.faits?.[periode] ?? RIEN)[c]))}
                      <td className="c-eq-charge" data-libelle={titre(`${E}.colonne.charge`)}>{m.suit ? selon(m.suit, `${E}.charge`) : <span className="c-eq-zero">—</span>}</td>
                      <td className="c-eq-vu" data-libelle={titre(`${E}.colonne.vu`)}>
                        {m.appareils.length ? <span className="c-eq-la" title={titre(`${E}.ouvert_sur`, { appareils: m.appareils.map((a) => a.nom).join(', ') })}>{titre(`${E}.la`)}</span>
                          : maj(m.derniereConnexion ? quand(m.derniereConnexion, moi.aujourdhui) : dire('console.ecran.temps.jamais'))}
                      </td>
                      <td className="c-eq-menu"><MenuLigne etiquette={titre(`${E}.menu`, { nom: m.nom })} actions={actions(m)} /></td>
                    </tr>
                  ))}
                  {actifs.length > 1 ? (
                    <tr className="c-eq-total">
                      <td><b>{titre('console.ecran.journal.toute_l_equipe')}</b></td>
                      {enTout.map((x) => chiffre('', titre('console.ecran.journal.toute_l_equipe'), x.cle, x.n))}
                      <td colSpan={3} />
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </section>
            <LesDroits droits={l.donnees.droits} />
            {retires.length ? (
              <details className="c-cr-pli c-eq-retires">
                <summary><b>{titre(`${E}.retires`)}</b><span>{retires.length}</span><Icone nom="bas" taille={18} /></summary>
                <ul className="c-personnes">
                  {retires.map((m) => (
                    <li key={m.utilisateur}>
                      <Avatar nom={m.nom} />
                      <div className="c-texte"><b data-donnee>{m.nom}</b><span data-donnee>{m.email}</span>
                        <span>{titre(`console.ecran.role.${m.role}`)}, {dire(`${E}.retire_le`, { le: m.retireLe ? jourCourt(jourDe(m.retireLe)) : '—' })}</span></div>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        ) : null}
      </section>
      {l.etat === 'lu' ? (
        <aside className="c-au-cote" aria-label={titre(`${E}.acces.titre`)}>
          <section className="c-au-carte" aria-labelledby="eq-acces">
            <div className="c-au-carte-tete"><h2 id="eq-acces">{titre(`${E}.acces.titre`)}</h2></div>
            <p className="c-au-note">{phrase(`${E}.acces.note`)}</p>
            <ul className="c-eq-acces">
              {actifs.map((m) => (
                <li key={m.utilisateur}>
                  <b data-donnee>{m.nom}</b>
                  <button type="button" className="c-lien-bouton" onClick={() => setAppareils(m)} aria-label={titre(m.moi ? `${E}.mes_appareils` : `${E}.ses_appareils_de`, { nom: m.nom })}>{maj(selon(m.reconnus ?? 0, `${E}.reconnus`))}</button>
                  <span>{m.code ? <>{titre(`${E}.acces.code`, { par: dire(`${E}.code.${m.code}`) })}{m.secours !== undefined ? <>, <span className={m.secours === 0 ? 'c-eq-secours-aucun' : undefined}>{selon(m.secours, `${E}.secours`)}</span></> : null}</>
                    : <span className="c-eq-secours-aucun">{titre(`${E}.acces.sans_code`)}</span>}</span>
                  {attend(m) ? <span className="c-eq-secours-aucun">{titre(`${E}.ur.ligne`)}</span> : null}
                </li>
              ))}
            </ul>
          </section>
          <section className="c-au-carte" aria-labelledby="eq-journal">
            <div className="c-au-carte-tete"><h2 id="eq-journal">{titre(`${E}.journal`)}</h2><a href="#/journal">{titre(`${E}.ouvrir_journal`)}</a></div>
            <p className="c-au-note">{phrase(`${E}.journal_sous`)}</p>
          </section>
        </aside>
      ) : null}
      {geste ? <FenetreEquipe g={geste} repreneurs={actifs.filter((m) => m.role !== 'technique' && m.utilisateur !== geste.m.utilisateur).sort((a, b) => Number(b.moi) - Number(a.moi))} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} /> : null}
      {invit ? <FenetreInvitation g={invit} fermer={() => setInvit(null)} fait={(x) => { setInvit(null); setLien(x); relire(); }} /> : null}
      {lien ? <FenetreLien lien={lien} fermer={() => setLien(null)} /> : null}
      {appareils ? <SesAppareils membre={appareils} fermer={() => { setAppareils(null); relire(); }} /> : null}
    </div>
  );
}

// ── Ce que chaque rôle ouvre, par famille ──────────────────────────────────────────────────────────────────────────────
// Neuf lignes, rangées comme le menu : tout, rien, ou combien sur combien. Une famille s'ouvre sur ses gestes, un par un.
function LesDroits({ droits }: { droits: Droit[] }) {
  return (
    <section className="c-en-bloc c-eq-roles" aria-labelledby="roles-titre">
      <div className="c-en-tete"><h2 id="roles-titre">{titre(`${E}.roles_titre`)}</h2><p>{phrase(`${E}.roles_sous`)}</p></div>
      <div className="c-eq-droit-rang c-eq-droit-tete" aria-hidden="true"><span />{ROLES.map((r) => <span key={r}>{titre(`console.ecran.role.${r}`)}</span>)}<span /></div>
      {parFamille(droits).map((f) => (
        <details key={f.famille} className="c-eq-famille">
          <summary className="c-eq-droit-rang">
            <b>{titre(`console.ecran.nav.r.${f.famille}`)}</b>
            {ROLES.map((r) => {
              const p = part(f.droits, r), texte = p.etat === 'tout' ? titre(`${E}.droit.tout`) : p.etat === 'rien' ? '—' : dire(`${E}.droit.part`, { a: p.ouverts, b: p.sur });
              return <span key={r} className={`c-eq-part c-eq-part-${p.etat}`} data-role={r}><span className="c-eq-part-nom">{titre(`console.ecran.role.${r}`)}</span>{p.etat === 'rien' ? <><span className="c-cache">{dire(`${E}.droit.non`)}</span><span aria-hidden="true">{texte}</span></> : <span>{texte}</span>}</span>;
            })}
            <Icone nom="bas" taille={18} />
          </summary>
          <table className="c-eq-droits">
            <thead className="c-cache"><tr><th scope="col">{titre(`${E}.droit.colonne`)}</th>{ROLES.map((r) => <th key={r} scope="col">{titre(`console.ecran.role.${r}`)}</th>)}</tr></thead>
            <tbody>
              {f.droits.map((d) => (
                <tr key={d.code} className="c-eq-droit-rang" data-droit={d.code}>
                  <td className="c-eq-droit-quoi"><b>{titre(`${E}.droit.${d.code}`)}</b><span className="c-sous">{phrase(`${E}.droit.${d.code}_sous`)}</span></td>
                  {ROLES.map((r) => {
                    const nuance = NUANCES[d.code]?.[r];
                    return (
                      <td key={r} data-libelle={titre(`console.ecran.role.${r}`)}>
                        {!d.roles.includes(r) ? <span className="c-eq-droit-non" aria-label={titre(`${E}.droit.non`)}>—</span>
                          : nuance ? <span className="c-eq-droit c-eq-droit-nuance">{maj(dire(nuance))}</span>
                            : <span className="c-eq-droit"><Icone nom="ok" taille={15} />{titre(`${E}.droit.oui`)}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ))}
    </section>
  );
}
