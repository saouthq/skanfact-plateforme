// Le téléphone perdu, et ses codes de secours avec (1.390.350 ; proposition A ; serveur/telephone-perdu.ts). Deux pages,
// ouvertes par un lien reçu par e-mail : « /?code-perdu=<jeton> » confirme la demande (le code tombe 48 heures plus tard),
// « /?code-garde=<jeton> » l'arrête (« Ce n'est pas moi », pour la personne ou sa gérante). Rien ne se fait à l'ouverture
// du lien : un antivirus qui l'ouvre seul ne décide rien, il faut le clic.
import { useState } from 'react';
import { appeler, ErreurReseau } from '../api.ts';
import { Bouton } from '../composants/Bouton.tsx';
import { Carte } from '../composants/Carte.tsx';
import { Dessin } from '../composants/Entree.tsx';
import { refusDe, useGeste } from '../geste.ts';
import { phrase, titre } from '../langue.ts';

const rien = () => undefined;
const panne = (x: unknown) => ({ texte: phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'), champ: null });
const jour = (iso: string) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ');

export function TelephonePerdu({ jeton, sorte, retour }: { jeton: string; sorte: 'confirmer' | 'annuler'; retour: () => void }) {
  const g = useGeste(rien);
  const [fait, setFait] = useState<string | null>(null);
  // Un lien périmé (ou déjà servi) se dit dans la carte, pas dans un message qui s'efface : il n'y a plus rien à cliquer.
  const [refus, setRefus] = useState<string | null>(null);
  const agir = () => g.geste(async () => {
    let r;
    try { r = await appeler<{ ok: boolean; effet?: string }>('POST', `/connexion/code/perdu/${sorte}`, { jeton }); } catch (x) { g.refuser(panne(x)); return; }
    if (r.statut === 200) { setFait(r.corps.effet ?? ''); return; }
    setRefus(refusDe(r).texte);
  });
  const droite = <button type="button" className="ent-lien" onClick={retour}><Dessin id="retour" />{titre('ecran.code.retour')}</button>;
  if (fait !== null) {
    return (
      <Carte icone={sorte === 'confirmer' ? 'telephone' : 'cle'} droite={droite} titre={titre(sorte === 'confirmer' ? 'ecran.perdu.confirme_titre' : 'ecran.perdu.annule_titre')}
        pied={<Bouton principal onClick={retour}>{titre('ecran.code.retour')}</Bouton>}>
        <p className="ent-message" role="status" id="perdu-fait">{phrase(sorte === 'confirmer' ? 'ecran.perdu.confirme' : 'ecran.perdu.annule', { effet: fait ? jour(fait) : '' })}</p>
      </Carte>
    );
  }
  return (
    <Carte icone={sorte === 'confirmer' ? 'telephone' : 'cle'} droite={droite} titre={titre(sorte === 'confirmer' ? 'ecran.perdu.confirmer_titre' : 'ecran.perdu.annuler_titre')}
      sous={phrase(sorte === 'confirmer' ? 'ecran.perdu.confirmer_sous' : 'ecran.perdu.annuler_sous')} onSubmit={() => { void agir(); }}
      pied={refus ? <Bouton principal onClick={retour}>{titre('ecran.code.retour')}</Bouton>
        : <Bouton principal type="submit" occupe={g.occupe}>{titre(sorte === 'confirmer' ? 'ecran.perdu.confirmer_bouton' : 'ecran.perdu.annuler_bouton')}</Bouton>}>
      {refus ? <p className="ent-message erreur" role="alert" id="perdu-refus">{refus}</p> : null}
    </Carte>
  );
}
