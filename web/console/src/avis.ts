// Un avis de la cloche, en mots (1.390.479 ; docs/console.md), pur (tests/console/avis-en-mots.test.ts) : de qui il s'agit, ce qui s'est passé, et où l'on va.
// Le serveur les réunit (serveur/console/avis.ts) ; rien ne se recompte ici.
import { dire, maj, phrase, selon, titre } from './langue.ts';
import type { NomIcone } from './types.ts';

export type Client = { id: string; nom: string; cabinet: boolean };
export type Avis = { cle: string; le: string; neuf: boolean } & (
  | { sorte: 'client'; demande: string; numero: number; urgente: boolean; client: Client; par: string; sujet: string; confiePar: string | null }
  | { sorte: 'confie'; demande: string | null; numero: number | null; clients: Client[]; n: number; par: string; sujet: string | null }
  | { sorte: 'inscrit' | 'offre'; client: Client }
  | { sorte: 'service'; titre: string });
// `relais` : ce serveur envoie des e-mails ; sinon rien ne part, vérifiée ou non.
export type Reglage = { client: boolean; confie: boolean; nouveau: boolean; adresse: string; verifiee: boolean; relais: boolean };
export type Cloche = { neufs: number; jusqua: string | null; avis: Avis[]; reglage: Reglage };

const K = 'console.ecran.av';
// `nom` : le titre est un nom de client, ou les mots de la veille ; `ton` : la couleur de son pavé, la même que sur « Aujourd'hui ».
export type AvisDit = { titre: string; nom: boolean; dit: string; note: string | null; href: string; icone: NomIcone; ton: 'mal' | 'attend' | 'bon' | 'calme' };

export const NOMS_MONTRES = 2;
// « Café Le Patio, Studio Lumen et 8 autres ».
export function nomsEnMots(clients: readonly Client[]): string {
  const montres = clients.length === NOMS_MONTRES + 1 ? clients.length : NOMS_MONTRES, noms = clients.slice(0, montres).map((c) => c.nom), reste = clients.length - noms.length;
  const fin = reste > 0 ? selon(reste, `${K}.autres`) : noms.length > 1 ? noms.pop() ?? '' : '';
  return fin ? dire(`${K}.et`, { debut: noms.join(', '), fin }) : noms.join(', ');
}
const ficheDe = (c: Client) => `#/${c.cabinet ? 'cabinets' : 'clients'}/${c.id}`;

export function avisEnMots(a: Avis): AvisDit {
  switch (a.sorte) {
    case 'client': return {
      titre: a.client.nom, nom: true, dit: phrase(`${K}.client`, { sujet: a.sujet }), href: `#/support?demande=${a.demande}`, icone: 'bulle', ton: a.urgente ? 'mal' : 'attend',
      note: [a.par, a.urgente ? dire(`${K}.urgente`) : '', a.confiePar ? dire(`${K}.confie_par`, { par: a.confiePar }) : ''].filter(Boolean).join(' · ') || null };
    case 'confie': {
      const [un] = a.clients;
      if (a.demande && un) return { titre: un.nom, nom: true, dit: phrase(`${K}.confie_demande`, { par: a.par, sujet: a.sujet ?? '' }), note: null, href: `#/support?demande=${a.demande}`, icone: 'equipe', ton: 'calme' };
      // Des lignes d'« Aujourd'hui » : leurs boutons y sont, sous « À moi ».
      const commun = { note: null, href: '#/?pour=moi', icone: 'equipe' as const, ton: 'calme' as const };
      if (!un) return { ...commun, titre: titre(a.n === 1 ? `${K}.service_1` : `${K}.service_n`, { n: a.n }), nom: false, dit: phrase(a.n === 1 ? `${K}.confie_1` : `${K}.confie_n`, { par: a.par }) };
      if (a.clients.length === 1) return { ...commun, titre: un.nom, nom: true, dit: phrase(`${K}.confie_1`, { par: a.par }) };
      return { ...commun, titre: titre(`${K}.clients_n`, { n: a.clients.length }), nom: false, dit: phrase(`${K}.confie_noms`, { par: a.par, noms: nomsEnMots(a.clients) }) };
    }
    case 'inscrit': return { titre: a.client.nom, nom: true, dit: phrase(a.client.cabinet ? `${K}.inscrit_cabinet` : `${K}.inscrit`), note: null, href: ficheDe(a.client), icone: 'clients', ton: 'bon' };
    case 'offre': return { titre: a.client.nom, nom: true, dit: phrase(`${K}.offre`), note: null, href: ficheDe(a.client), icone: 'argent', ton: 'bon' };
    default: return { titre: maj(a.titre), nom: true, dit: phrase(`${K}.service`), note: null, href: '#/service/incidents?sujet=alerte', icone: 'alerte', ton: 'mal' };
  }
}
// Le nombre sur la cloche : au-delà de neuf, « 9+ » tient encore dans sa pastille.
export const pastille = (n: number): string => (n > 9 ? '9+' : String(n));
// Le titre de l'onglet du navigateur : « (3) Console de SkanFact », lisible d'un autre onglet.
export const titreDOnglet = (n: number): string => (n > 0 ? `(${pastille(n)}) ${titre('console.ecran.onglet')}` : titre('console.ecran.onglet'));
