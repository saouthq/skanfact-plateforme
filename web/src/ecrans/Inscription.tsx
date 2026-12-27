// Créer son compte (lot entrée, 06/10/2026 ; docs/entree.md) : à gauche, les trois étapes qui attendent (ton compte, ton
// entreprise, ton activité) ; à droite le nom, l'adresse et le mot de passe, sa jauge qui dit pendant la frappe combien
// il manque (la longueur minimale dite AVANT le geste). Le compte créé, la personne est connectée tout de suite (vu le
// 05/10/2026 en essayant le vrai serveur : on revenait à la connexion, l'adresse à retaper), après avoir vérifié son
// adresse par un code si ce serveur sait envoyer un e-mail (0076) ; si la connexion ne se fait pas, l'écran de
// connexion s'ouvre avec l'adresse déjà remplie.
import { useState } from 'react';
import { LONGUEUR_MINIMALE, motDePasseEvident } from '../../../commun/compte.ts';
import { appeler, ErreurReseau, session } from '../api.ts';
import { Bouton } from '../composants/Bouton.tsx';
import { Champ } from '../composants/Champ.tsx';
import { ChoixCompte, Dessin, estInvite, LienAide, PageDouble, VitrinePremiereFois } from '../composants/Entree.tsx';
import { toast } from '../composants/Toast.tsx';
import { refusDe, useGeste } from '../geste.ts';
import { phrase, titre } from '../langue.ts';
import { nomDeCetAppareil } from '../appareil.ts';
import { defiDe, useOptions, type Defi } from './Connexion.tsx';

const rien = () => undefined;

// La jauge d'un mot de passe : la longueur seule, celle que le serveur exige (le serveur refuse en plus les mots de
// passe déjà volés ailleurs : cela, il le dit au refus).
export function Jauge({ motDePasse }: { motDePasse: string }) {
  const n = [...motDePasse].length;
  const manque = LONGUEUR_MINIMALE - n;
  // (1.390.187) Assez long mais évident : la jauge le dit pendant la frappe, avec la même règle que le serveur.
  const evident = manque <= 0 && motDePasseEvident(motDePasse);
  const niveau = n === 0 ? 0 : manque > 0 || evident ? 1 : n < LONGUEUR_MINIMALE + 4 ? 3 : 4;
  const texte = n === 0 ? phrase('ecran.inscription.mot_de_passe_aide', { min: LONGUEUR_MINIMALE })
    : manque > 0 ? phrase(manque === 1 ? 'ecran.inscription.encore_un' : 'ecran.inscription.encore', { n: manque })
    : evident ? phrase('ecran.inscription.evident') : phrase('ecran.inscription.assez');
  return (
    <>
      <div className={`ent-jauge${manque > 0 || evident ? ' court' : ''}`} aria-hidden="true">
        {[1, 2, 3, 4].map((i) => <span key={i} className={i <= niveau ? 'plein' : ''} />)}
      </div>
      <span className={`ent-aide${n > 0 && manque <= 0 && !evident ? ' ok' : ''}`} aria-live="polite">{texte}</span>
    </>
  );
}

// `invitation` : arrivée par un lien d'invitation (lot équipe) : l'adresse invitée est déjà remplie, la vitrine dit où
// la personne entre, et il n'y a pas d'entreprise à créer ensuite.
// `comptable` : un client invite son comptable (1.77.0) : son adresse déjà remplie, et la vitrine du comptable.
// `dossier` : un cabinet invite son client tenu à rejoindre son dossier (1.78.0) : son adresse remplie, sa vitrine.
export function Inscription({ connecte, code, aConnecter, connexion, sous, parLien = false, invitation, comptable, dossier, profil, changerProfil }: {
  connecte: () => void; code: (d: Defi) => void; aConnecter: (email: string, note?: string) => void; connexion: () => void; sous?: string | null;
  // (1.390.455) Un lien d'invitation est tenu, que sa réponse soit arrivée ou non : le choix ne pousse rien en arrivant.
  parLien?: boolean;
  invitation?: { email: string; ou: string; qui: string } | null; comptable?: { email: string; ou: string; qui: string } | null;
  dossier?: { email: string; ou: string; cabinet: string } | null;
  // (1.379.3) Venu pour son cabinet ou pour son entreprise : le titre, la vitrine et la suite le suivent.
  profil?: 'cabinet' | 'entreprise' | null; changerProfil?: (p: 'cabinet' | 'entreprise') => void;
}) {
  const g = useGeste(rien);
  const options = useOptions();
  // (1.390.449) Ce que dit le lien arrive parfois après les premières frappes (un réseau lent) : l'adresse invitée remplit
  // sa case, et le nom et le mot de passe déjà tapés restent.
  const recue = invitation?.email ?? comptable?.email ?? dossier?.email ?? '';
  const [tapee, setEmail] = useState('');
  const email = recue || tapee;
  const [nom, setNom] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  // Une invitation dit déjà où l'on va : le profil ne s'y ajoute pas.
  const seul = !invitation && !comptable && !dossier;

  const envoyer = () => g.geste(async () => {
    // (issue 4, ENTREE-11, contre-vérification du 30/11) Comme à la connexion : chaque case vide dit ce qui lui manque,
    // avant l'envoi. Le serveur ne rendait qu'un refus, celui de l'adresse, et les deux autres cases se taisaient.
    const manque = [
      ...(nom.trim() ? [] : [{ champ: 'nom', texte: phrase('ecran.inscription.nom_manque') }]),
      ...(email.trim() ? [] : [{ champ: 'email', texte: phrase('ecran.connexion.email_manque') }]),
      ...(motDePasse ? [] : [{ champ: 'motDePasse', texte: phrase('ecran.connexion.mot_de_passe_manque') }]),
    ];
    if (manque.length) { g.refuserTous(manque); return; }
    let r;
    try { r = await appeler('POST', '/inscription', { email, nom, motDePasse }); } catch (x) {
      g.refuser({ texte: phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'), champ: null });
      return;
    }
    if (r.statut !== 201) { g.refuser(refusDe(r)); return; }
    // Le compte existe : on se connecte avec ce qu'on vient de taper (un compte neuf n'a encore aucun rôle qui exige le
    // code du téléphone). Un serveur qui sait envoyer un e-mail fait d'abord vérifier l'adresse par un code (0076).
    try {
      const c = await appeler<Parameters<typeof defiDe>[0]>('POST', '/connexion', {
        email, motDePasse, posteDUnAutre: false, appareil: { nom: nomDeCetAppareil(), type: 'navigateur' },
      });
      if (c.corps.etat === 'connecte' && c.corps.jeton) {
        session.ouvrir(c.corps.jeton, true);
        session.retenirAppareil(c.corps.appareil ?? null);
        toast(phrase('ecran.inscription.faite_dedans'));
        connecte();
        return;
      }
      const defi = defiDe(c.corps, false);
      if (defi) {
        session.retenirAppareil(c.corps.appareil ?? null);
        code(defi);
        return;
      }
    } catch { /* la connexion se fera à la main */ }
    // (issue 4, ENTREE-16) Ce qui vient de se passer reste écrit sur l'écran de connexion, au lieu d'un message qui s'efface.
    aConnecter(email, phrase(options.oubli ? 'ecran.inscription.faite_courriel' : 'ecran.inscription.faite'));
  });

  return (
    <PageDouble vitrine={<VitrinePremiereFois invitation={invitation} comptable={comptable} dossier={dossier} profil={profil} code={options.courriel} />}
      haut={<>
        <span className="etape">{titre(estInvite({ invitation, comptable, dossier }) ? 'ecran.invitation.etape' : 'ecran.inscription.etape')}</span>
        <span className="ent-droite">{parLien ? null : <span>{titre('ecran.inscription.deja')} <button type="button" className="ent-lien" onClick={connexion}>{titre('ecran.inscription.se_connecter')}</button></span>}<LienAide /></span>
      </>}>
      <form noValidate className="ent-formulaire" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
        <div className="ent-entete"><h1 id="ins-titre">{titre(seul && profil === 'cabinet' ? 'ecran.inscription.titre_cabinet' : seul && profil === 'entreprise' ? 'ecran.inscription.titre_entreprise' : 'ecran.inscription.titre')}</h1>
          <p>{sous ?? phrase(seul && profil === 'cabinet' ? 'ecran.inscription.sous_cabinet' : seul && profil === 'entreprise' ? 'ecran.inscription.sous_entreprise' : 'ecran.inscription.sous')}</p></div>
        {parLien ? <ChoixCompte deja={false} autre={connexion} /> : null}
        <Champ obligatoire libelle={titre('ecran.inscription.nom')} aide={phrase('ecran.inscription.nom_aide')} valeur={nom} changer={setNom} autoComplete="name" premier {...g.sur('nom')} />
        {/* 1.77.0 — « username » : le navigateur retient l'adresse avec le mot de passe (recette du 20/10/2026 : il retenait
            le nom, qu'il remettait ensuite dans la case de l'e-mail à la connexion). */}
        <Champ obligatoire libelle={titre('ecran.connexion.email')} aide={phrase('ecran.connexion.email_aide')} valeur={email} changer={setEmail} type="email" autoComplete="username" inputMode="email" {...g.sur('email')}
          lecture={!seul && !!(invitation?.email ?? comptable?.email ?? dossier?.email)} />
        <Champ obligatoire libelle={titre('ecran.connexion.mot_de_passe')} aide={phrase('ecran.inscription.mot_de_passe_aide', { min: LONGUEUR_MINIMALE })} valeur={motDePasse} changer={setMotDePasse}
          type="password" autoComplete="new-password" revelable dessous={<Jauge motDePasse={motDePasse} />} {...g.sur('motDePasse')} />
        <Bouton principal type="submit" occupe={g.occupe}>{titre('ecran.inscription.bouton')}<Dessin id="fleche" /></Bouton>
        {seul && profil && changerProfil ? <p className="ent-autre-profil">{phrase(profil === 'cabinet' ? 'ecran.inscription.pas_comptable' : 'ecran.inscription.es_comptable')}{' '}
          <button type="button" className="ent-lien" id="ins-autre" onClick={() => changerProfil(profil === 'cabinet' ? 'entreprise' : 'cabinet')}>{titre(profil === 'cabinet' ? 'ecran.inscription.vers_entreprise' : 'ecran.inscription.vers_cabinet')}</button></p> : null}
      </form>
    </PageDouble>
  );
}
