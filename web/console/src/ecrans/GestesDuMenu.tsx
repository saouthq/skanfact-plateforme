// Les gestes du menu « … » d'un client et leurs fenêtres (1.390.519) : « Abonnements » et la fiche d'un groupe les ouvrent d'ici, sur place, comme la liste des
// clients. Un geste sur l'abonnement passe par la fenêtre de la fiche, lue à cet instant (GesteDuMenu) ; écrire et appeler ouvrent les mêmes fenêtres que partout.
import { useState, type ReactNode } from 'react';
import type { Ligne } from '../liste.ts';
import { Demander } from './AccesDossier.tsx';
import type { FaireDuMenu } from './ClientsLigne.tsx';
import { contexteDe, EcrireAuContact, NoterAppel, type Contexte } from './Echanges.tsx';
import { GesteDuMenu, type Geste } from './Fiche.tsx';

type Client = { id: string; nom: string };
type Fenetre = { sorte: 'geste'; id: string; geste: Geste } | { sorte: 'acces'; client: Client } | { sorte: 'appel'; client: Client } | { sorte: 'ecrire'; client: Client; contexte: Contexte };
// `fait` : après un geste ou un appel noté, la page se relit. `ouvert` : une fenêtre est là, la page ne se relit pas d'elle-même dessous.
export function useGestesDuMenu(fait: () => void): { faireDuMenu: (x: Ligne) => FaireDuMenu; ouvert: boolean; fenetres: ReactNode } {
  const [f, ouvrir] = useState<Fenetre | null>(null);
  const fermer = () => ouvrir(null), fini = () => { ouvrir(null); fait(); };
  const faireDuMenu = (x: Ligne): FaireDuMenu => {
    const client = { id: x.id, nom: x.raisonSociale };
    return { geste: (geste) => ouvrir({ sorte: 'geste', id: x.id, geste }), acces: () => ouvrir({ sorte: 'acces', client }), appel: () => ouvrir({ sorte: 'appel', client }),
      ecrire: () => ouvrir({ sorte: 'ecrire', client, contexte: contexteDe(x.etat) }) };
  };
  const fenetres = !f ? null : f.sorte === 'geste' ? <GesteDuMenu id={f.id} geste={f.geste} fermer={fermer} fait={fini} />
    : f.sorte === 'acces' ? <Demander client={f.client} demande={null} fermer={fermer} fait={fermer} />
      : f.sorte === 'appel' ? <NoterAppel client={f.client} fermer={fermer} fait={fini} />
        : <EcrireAuContact client={f.client} contexte={f.contexte} fermer={fermer} fait={fermer} />;
  return { faireDuMenu, ouvert: f !== null, fenetres };
}
