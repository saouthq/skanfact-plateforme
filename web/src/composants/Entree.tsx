// L'habit de l'entrée (lot entrée, 06/10/2026 ; maquettes validées par Skander, docs/entree.md) : la marque, la page en
// deux (la vitrine sombre et le formulaire : se connecter, créer son compte) et la page des étapes (un fond pointé, la
// barre du haut avec le fil compte → entreprise → sécurité). Les dessins sont tracés ici, jamais venus d'une donnée.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { dire, phrase, titre } from '../langue.ts';

const DESSINS: Record<string, string> = {
  fleche: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  retour: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  coche: '<path d="M20 6 9 17l-5-5"/>',
  telephone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/><path d="M9.5 10.5l1.8 1.8 3.4-3.6"/>',
  cadenas: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  bouclier: '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  lignes: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  equipe: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 1.8 6 5.5"/>',
  coupure: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M3 3l18 18"/>',
  boussole: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  batiment: '<path d="M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6"/>',
  cabinet: '<path d="M4 19V9l8-5 8 5v10M9 19v-5h6v5M4 19h16"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/>',
  enveloppe: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  cle: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>',
  ecran: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
};

export function Dessin({ id }: { id: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: DESSINS[id] ?? '' }} />;
}

// La marque : le nom ne se traduit pas (une donnée, pour l'instrument de rendu).
export function Marque() {
  return <span className="ent-marque"><span className="ent-logo" aria-hidden="true" data-donnee>S</span><span data-donnee>SkanFact</span></span>;
}

// La facture d'exemple de la vitrine : des montants justes au millime (828,000 + 157,320 + 1,000 = 986,320).
function FactureExemple() {
  return (
    <div className="ent-facture" aria-hidden="true">
      <div className="ent-facture-haut">
        <div><div className="ent-facture-type">{dire('ecran.vitrine.facture')}</div><div data-chiffres data-donnee>FAC-2026-0142</div></div>
        <span className="ent-facture-badge"><Dessin id="coche" />{titre('ecran.vitrine.acceptee')}</span>
      </div>
      <div className="ent-facture-client" data-donnee>Librairie Ennour · 06/10/2026</div>
      <div className="ent-facture-lignes" data-donnee>
        <div><span>Écran 24 pouces · 2 × 389,000</span><span>778,000</span></div>
        <div><span>Câble HDMI 2 m · 4 × 12,500</span><span>50,000</span></div>
      </div>
      <div className="ent-facture-lignes totaux">
        <div><span>{titre('ecran.vitrine.total_ht')}</span><span>828,000</span></div>
        <div><span>{titre('ecran.vitrine.tva')}</span><span>157,320</span></div>
        <div><span>{titre('ecran.vitrine.timbre')}</span><span>1,000</span></div>
      </div>
      <div className="ent-facture-bas">
        <div className="ent-facture-ttc"><span>{titre('ecran.vitrine.ttc')}</span><strong>986,320 <small>{dire('ecran.vitrine.devise')}</small></strong></div>
        <svg className="ent-facture-qr" viewBox="0 0 7 7" shapeRendering="crispEdges"><rect width="7" height="7" fill="#fff" /><path fill="#13211f" d="M0 0h3v3H0zM4 0h3v3H4zM0 4h3v3H0zM4 4h1v1H4zM6 4h1v2H6zM4 6h2v1H4zM5 5h1v1H5z" /><path fill="#fff" d="M1 1h1v1H1zM5 1h1v1H5zM1 5h1v1H1z" /></svg>
      </div>
    </div>
  );
}

// La vitrine de « se connecter » : ce qu'est SkanFact, et une vraie facture.
export function VitrineConnexion() {
  return (
    <>
      <div className="ent-vitrine-titre"><h2>{titre('ecran.vitrine.titre')}</h2><p>{phrase('ecran.vitrine.sous')}</p></div>
      <div className="ent-vitrine-milieu"><FactureExemple /></div>
      <ul className="ent-points">
        <li><Dessin id="lignes" />{titre('ecran.vitrine.point_ttn')}</li>
        <li><Dessin id="equipe" />{titre('ecran.vitrine.point_cabinet')}</li>
        <li><Dessin id="coupure" />{titre('ecran.vitrine.point_coupure')}</li>
      </ul>
    </>
  );
}

// La vitrine de « créer ton compte » : les trois étapes, sans surprise. `code` : ce serveur vérifie l'adresse par un
// code reçu par e-mail (il sait en envoyer) ; sinon la vitrine ne le promet pas.
export function VitrineCompte({ code = false }: { code?: boolean }) {
  const etapes = [['compte', code ? 'ecran.etape.compte_texte_code' : 'ecran.etape.compte_texte'], ['entreprise', 'ecran.etape.entreprise_texte'], ['activite', 'ecran.etape.activite_texte']] as const;
  return (
    <>
      <div className="ent-vitrine-titre"><h2>{titre('ecran.vitrine.compte_titre')}</h2><p>{phrase('ecran.vitrine.compte_sous')}</p></div>
      <ol className="ent-etapes-liste">
        {etapes.map(([e, texte], i) => (
          <li key={e} className={i === 0 ? 'actuelle' : ''}>
            <span className="num" data-donnee>{i + 1}</span>
            <span className="txt"><b>{titre(`ecran.etape.${e}`)}</b><span>{phrase(texte)}</span></span>
          </li>
        ))}
      </ol>
    </>
  );
}

// Arriver par un lien d'invitation (lot équipe, 0079) : pas de « trois étapes » ni d'entreprise à créer — la personne
// rejoint celle qui l'invite. Deux étapes : son compte, puis l'entrée.
export function VitrineInvitation({ ou, qui }: { ou: string; qui: string }) {
  return (
    <>
      <div className="ent-vitrine-titre"><h2>{titre('ecran.vitrine.invitation_titre', { ou })}</h2><p>{phrase('ecran.vitrine.invitation_sous', { qui })}</p></div>
      <ol className="ent-etapes-liste">
        <li className="actuelle"><span className="num" data-donnee>1</span>
          <span className="txt"><b>{titre('ecran.etape.compte')}</b><span>{phrase('ecran.vitrine.invitation_compte')}</span></span></li>
        <li><span className="num" data-donnee>2</span>
          <span className="txt"><b>{titre('ecran.vitrine.invitation_entree_titre')}</b><span>{phrase('ecran.vitrine.invitation_entree', { ou })}</span></span></li>
      </ol>
    </>
  );
}

// Arriver par le lien d'un client qui invite son comptable (1.77.0) : ni facture ni entreprise à créer — son compte, son
// cabinet et le code du téléphone (exigé des comptables), puis le dossier du client, proposé, à accepter.
export function VitrineComptable({ ou, qui }: { ou: string; qui: string }) {
  const etapes = [['ecran.etape.compte', 'ecran.vitrine.comptable_compte'], ['ecran.etape.cabinet', 'ecran.vitrine.comptable_cabinet'],
    ['ecran.vitrine.comptable_dossier_titre', 'ecran.vitrine.comptable_dossier']] as const;
  return (
    <>
      <div className="ent-vitrine-titre"><h2>{titre('ecran.vitrine.comptable_titre', { ou })}</h2><p>{phrase('ecran.vitrine.comptable_sous', { qui })}</p></div>
      <ol className="ent-etapes-liste">
        {etapes.map(([t, texte], i) => (
          <li key={t} className={i === 0 ? 'actuelle' : ''}>
            <span className="num" data-donnee>{i + 1}</span>
            <span className="txt"><b>{titre(t)}</b><span>{phrase(texte, { ou })}</span></span>
          </li>
        ))}
      </ol>
    </>
  );
}

// (1.390.385) La vitrine de la première fois, la même en créant son compte et devant le code reçu par e-mail : le comptable y
// relisait « Ton entreprise, ses factures, ta TVA » juste après avoir demandé un cabinet. Une invitation dit déjà où l'on va.
type Lieu = { ou: string; qui: string } | null | undefined;
export type Venue = { invitation?: Lieu; comptable?: Lieu; dossier?: { ou: string; cabinet: string } | null | undefined; profil?: 'cabinet' | 'entreprise' | null | undefined };
// (1.390.455, Skander : « j'ai appuyé sur le lien, il m'a redirigé vers créer un compte alors que j'en avais un ») Un lien
// d'invitation mène à deux écrans : le choix se lit au-dessus du formulaire, sur les deux. « Se connecter », en petit en haut
// à droite, ne se voyait pas.
export function ChoixCompte({ deja, autre }: { deja: boolean; autre: () => void }) {
  return (
    <div className="ent-choix-compte" role="group" aria-label={titre('ecran.invitation.choix')}>
      {[false, true].map((x) => (
        <button key={String(x)} type="button" id={x ? 'inv-deja' : 'inv-nouveau'} aria-pressed={x === deja} onClick={() => { if (x !== deja) autre(); }}>
          {titre(x ? 'ecran.invitation.deja' : 'ecran.invitation.nouveau')}
        </button>
      ))}
    </div>
  );
}
// (1.390.389) Invité par une entreprise, un client ou un cabinet : ni « étape 1 sur 3 » ni les étapes de quelqu'un d'autre.
export const estInvite = (v: Venue) => !!(v.invitation || v.comptable || v.dossier);
export function VitrinePremiereFois({ invitation, comptable, dossier, profil, code }: Venue & { code: boolean }) {
  return invitation ? <VitrineInvitation ou={invitation.ou} qui={invitation.qui} /> : comptable ? <VitrineComptable ou={comptable.ou} qui={comptable.qui} />
    : dossier ? <VitrineDossier ou={dossier.ou} cabinet={dossier.cabinet} /> : profil === 'cabinet' ? <VitrineCabinet /> : <VitrineCompte code={code} />;
}

// (1.379.3) Le comptable venu créer son cabinet : ses trois étapes à lui, pas celles d'une entreprise.
export function VitrineCabinet() {
  const etapes = [['ecran.etape.compte', 'ecran.etape.compte_texte'], ['ecran.etape.cabinet', 'ecran.vitrine.cabinet_cabinet'],
    ['ecran.vitrine.cabinet_depart_titre', 'ecran.vitrine.cabinet_depart']] as const;
  return (
    <>
      <div className="ent-vitrine-titre"><h2>{titre('ecran.vitrine.cabinet_titre')}</h2><p>{phrase('ecran.vitrine.cabinet_sous')}</p></div>
      <ol className="ent-etapes-liste">
        {etapes.map(([t, texte], i) => (
          <li key={t} className={i === 0 ? 'actuelle' : ''}>
            <span className="num" data-donnee>{i + 1}</span>
            <span className="txt"><b>{titre(t)}</b><span>{phrase(texte)}</span></span>
          </li>
        ))}
      </ol>
    </>
  );
}

// Arriver par le lien d'un cabinet qui invite son client tenu (1.78.0) : son compte, avec l'adresse invitée, puis son
// dossier, qu'il trouve tenu à jour et dont il devient le propriétaire.
export function VitrineDossier({ ou, cabinet }: { ou: string; cabinet: string }) {
  const etapes = [['ecran.etape.compte', 'ecran.vitrine.dossier_compte'], ['ecran.vitrine.dossier_titre_etape', 'ecran.vitrine.dossier_entree']] as const;
  return (
    <>
      <div className="ent-vitrine-titre"><h2>{titre('ecran.vitrine.dossier_titre', { ou })}</h2><p>{phrase('ecran.vitrine.dossier_sous', { cabinet })}</p></div>
      <ol className="ent-etapes-liste">
        {etapes.map(([t, texte], i) => (
          <li key={t} className={i === 0 ? 'actuelle' : ''}>
            <span className="num" data-donnee>{i + 1}</span>
            <span className="txt"><b>{titre(t)}</b><span>{phrase(texte, { ou, cabinet })}</span></span>
          </li>
        ))}
      </ol>
    </>
  );
}

// « Besoin d'aide ? » (1.379.0, issue 4, ENTREE-3) : le lien menait à une page du site qui ne répond pas (une alerte de
// sécurité du navigateur, puis « introuvable »). L'adresse de SkanFact se LIT à l'écran, et se copie : un lien `mailto`
// ne fait rien chez qui n'a pas de messagerie installée.
export const CONTACT = 'contact@skanfact.tn';
export function LienAide() {
  const [ouvert, setOuvert] = useState(false);
  const [copie, setCopie] = useState(false);
  const copier = () => { void navigator.clipboard?.writeText(CONTACT).then(() => setCopie(true)).catch(() => undefined); };
  // (issue 4, contre-vérification du 30/11) La carte ouverte se ferme à Échap et au clic à côté, comme toute bulle : elle
  // restait posée sur la phrase de la connexion. Le curseur revient au lien qui l'a ouverte.
  const porte = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return;
        e.preventDefault(); setOuvert(false); porte.current?.querySelector<HTMLButtonElement>('button')?.focus(); return;
      }
      if (porte.current && !porte.current.contains(e.target as Node)) setOuvert(false);
    };
    document.addEventListener('keydown', fermer); document.addEventListener('pointerdown', fermer);
    return () => { document.removeEventListener('keydown', fermer); document.removeEventListener('pointerdown', fermer); };
  }, [ouvert]);
  return (
    <span className="ent-aide-porte" ref={porte}>
      <button type="button" className="ent-lien" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>{titre('ecran.connexion.aide')}</button>
      {ouvert ? (
        <span className="ent-aide-carte" role="note">
          <b>{titre('ecran.aide.titre')}</b>
          <span>{phrase('ecran.aide.texte')}</span>
          <a className="ent-aide-adresse" href={`mailto:${CONTACT}`}>{CONTACT}</a>
          <button type="button" className="ent-lien" onClick={copier}>{titre(copie ? 'ecran.aide.copiee' : 'ecran.aide.copier')}</button>
        </span>
      ) : null}
    </span>
  );
}

// La page en deux : la vitrine à gauche (au téléphone, la marque seule en haut), le formulaire à droite.
export function PageDouble({ vitrine, haut, bas, children }: { vitrine: ReactNode; haut?: ReactNode; bas?: ReactNode; children: ReactNode }) {
  // (issue 4, ENTREE-4, contre-vérification du 30/11) Le formulaire est centré dans sa colonne : un refus qui paraît
  // sous une case le faisait grandir des deux côtés, le titre remontait et « Se connecter » descendait sous le curseur.
  // Une fois dessiné, son haut se fige là où le centrage l'a posé : ce qui grandit ne pousse plus que vers le bas. Le
  // centrage se refait quand la fenêtre change de taille (au téléphone, la colonne part déjà du haut).
  const milieu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const m = milieu.current;
    if (!m) return undefined;
    const figer = () => {
      m.style.removeProperty('align-items'); m.style.removeProperty('padding-top');
      if (getComputedStyle(m).alignItems !== 'center' || !m.firstElementChild) return;
      const haut = m.firstElementChild.getBoundingClientRect().top - m.getBoundingClientRect().top;
      m.style.alignItems = 'flex-start'; m.style.paddingTop = `${Math.max(0, Math.round(haut))}px`;
    };
    figer();
    window.addEventListener('resize', figer);
    return () => window.removeEventListener('resize', figer);
  }, []);
  return (
    <div className="ent ent-double">
      <aside className="ent-vitrine"><Marque />{vitrine}</aside>
      <main className="ent-cote">
        <div className="ent-cote-haut">{haut}</div>
        <div className="ent-cote-milieu" ref={milieu}>{children}</div>
        {bas ? <div className="ent-cote-bas">{bas}</div> : null}
      </main>
    </div>
  );
}

// Le fil des étapes de la première fois : ton compte → ton entreprise → ton activité ; pour un cabinet comptable, ton
// compte → ton cabinet → la sécurité (le code du téléphone lui est exigé).
export function Fil({ etape, cabinet = false }: { etape: 1 | 2 | 3; cabinet?: boolean }) {
  const noms = cabinet ? ['compte', 'cabinet', 'depart'] : ['compte', 'entreprise', 'activite'];
  return (
    <ol className="ent-fil" aria-label={titre('ecran.etape.fil')}>
      {noms.map((n, i) => {
        const etat = i + 1 < etape ? 'fait' : i + 1 === etape ? 'actuelle' : '';
        return [
          i > 0 ? <li key={`t${n}`} className={`trait${i + 1 <= etape ? ' fait' : ''}`} aria-hidden="true" /> : null,
          <li key={n} className={etat} {...(etat === 'actuelle' ? { 'aria-current': 'step' as const } : {})}>
            <span className="rond">{etat === 'fait' ? <Dessin id="coche" /> : <span data-donnee>{i + 1}</span>}</span>
            <span className="nom">{titre(`ecran.etape.${n}`)}</span>
          </li>,
        ];
      })}
    </ol>
  );
}

// La page des étapes : la marque, le fil (s'il y en a un) et ce qui se fait à droite (se déconnecter, revenir).
export function PageEtapes({ etape, cabinet = false, droite, etroite = false, children }: { etape?: 1 | 2 | 3 | undefined; cabinet?: boolean; droite?: ReactNode; etroite?: boolean; children: ReactNode }) {
  return (
    <div className="ent ent-etapes">
      <header className="ent-barre"><Marque />{etape ? <Fil etape={etape} cabinet={cabinet} /> : null}<span className="ent-droite"><LienAide />{droite}</span></header>
      <main className={`ent-scene${etroite ? ' etroite' : ''}`}>{children}</main>
    </div>
  );
}
