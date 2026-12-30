// Ce que la fiche d'une entreprise et celle d'un cabinet ont en commun (1.390.496) : ce qui attend, les rappels à venir, et ses demandes au support.
import type { ReactNode } from 'react';
import { dire, phrase, titre } from '../langue.ts';
import { refDemande } from '../histoire.ts';
import { depuisEnMots, etatEnMots, type LigneDemande } from '../support.ts';
import { jourProche } from '../temps.ts';
import { Bouton, Icone, Lien, Puce, Vide, type NomIcone, type TonPuce } from '../ui.tsx';

// L'état d'une facture d'abonnement, comme une pastille : ce qui attend un geste se voit, ce qui est réglé se calme.
export type EtatFacture = 'a_emettre' | 'supprimee' | 'payee' | 'annulee' | 'partielle' | 'en_retard' | 'a_payer';
export const PUCE_FACTURE: Record<EtatFacture, TonPuce> = {
  a_emettre: 'semaine', supprimee: 'hors', a_payer: 'essai', partielle: 'essai', en_retard: 'en_retard', payee: 'actif', annulee: 'hors',
};

// ── Ce qui attend ──────────────────────────────────────────────────────────────────────────────────────────────
// Une ligne dite pour la fiche : sans le nom du client (c'est sa fiche). Le geste de la première est vert : c'est l'étape suivante.
export type UrgenceAttente = 'urgent' | 'aujourdhui' | 'semaine';
export type EnMots = { icone: NomIcone; titre: string; desc: string; urgence: UrgenceAttente & TonPuce };
export type GesteAttente = { texte: string; faire?: () => void; href?: string; ailleurs?: boolean };
export function CeQuiAttend({ lignes }: { lignes: readonly (EnMots & { cle: string; donnee: boolean; geste: GesteAttente | null })[] }) {
  return !lignes.length ? null : (
    <section className="c-fiche-attend" aria-labelledby="fiche-attend">
      <h2 id="fiche-attend">{titre('console.ecran.fiche.attend.titre')}</h2>
      <ul>
        {lignes.map(({ cle, geste: g, ...v }, i) => (
          <li key={cle}>
            <span className={`c-ligne-icone c-${v.urgence}`}><Icone nom={v.icone} /></span>
            <span className="c-fiche-attend-texte"><b>{v.titre}</b><span {...(v.donnee ? { 'data-donnee': '' } : {})}>{v.desc}</span></span>
            {g?.faire ? <Bouton {...(i === 0 ? { ton: 'principal' as const } : {})} onClick={g.faire}>{g.texte}</Bouton>
              : g?.href ? <Lien href={g.href} {...(g.ailleurs ? { ailleurs: true } : {})} {...(i === 0 ? { ton: 'principal' as const } : {})}>{g.texte}</Lien> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
// Les lignes que les deux fiches connaissent : une demande au support, une demande à reprendre, un rappel.
export type AttenteCommune =
  | { sorte: 'support'; demande: { id: string; numero: number; sujet: string }; demandeur: string; heures: number; urgente: boolean }
  | { sorte: 'a_reprendre'; demande: { id: string; numero: number; sujet: string }; demandeur: string; mot: string }
  | { sorte: 'rappel'; id: string; le: string; texte: string; par: string; jours: number };
export function communeEnMots(a: AttenteCommune, aujourdhui: string): EnMots {
  switch (a.sorte) {
    case 'support':
      return { icone: 'courriel', titre: titre(a.urgente ? 'console.ecran.fiche.attend.support_urgent' : 'console.ecran.fiche.attend.support', { n: a.heures }), urgence: a.urgente ? 'urgent' : 'aujourdhui',
        desc: phrase(a.urgente ? 'console.ecran.support.fiche.attend_urgent' : 'console.ecran.support.fiche.attend', { sujet: a.demande.sujet, qui: a.demandeur }) };
    case 'a_reprendre':
      return { icone: 'horloge', titre: titre('console.ecran.fiche.attend.a_reprendre'), urgence: 'aujourdhui',
        desc: a.mot ? phrase('console.ecran.jour.ligne.reprendre_mot', { sujet: a.demande.sujet, mot: a.mot }) : phrase('console.ecran.jour.ligne.support', { sujet: a.demande.sujet, qui: a.demandeur }) };
    case 'rappel':
      return { icone: 'horloge', titre: titre('console.ecran.fiche.attend.rappel_titre', { quand: jourProche(a.le, aujourdhui), qui: a.par }), urgence: 'aujourdhui', desc: a.texte };
  }
}

// Ce qui y répond : la demande s'ouvre au support, le rappel se clôt d'ici.
export function reponseCommune(a: AttenteCommune, clore: (id: string, retire: boolean) => void): GesteAttente {
  if (a.sorte === 'rappel') return { texte: titre('console.ecran.jour.geste.fait'), faire: () => clore(a.id, false) };
  return { texte: titre(a.sorte === 'support' ? 'console.ecran.decider.repondre' : 'console.ecran.jour.geste.demande'), href: `#/support?demande=${a.demande.id}` };
}

// ── Les rappels à venir ────────────────────────────────────────────────────────────────────────────────────────
export function RappelsAVenir({ rappels, aujourdhui, clore }: { rappels: readonly { id: string; le: string; texte: string }[]; aujourdhui: string; clore: (id: string, retire: boolean) => void }) {
  const aVenir = rappels.filter((r) => r.le > aujourdhui);
  return !aVenir.length ? null : (
    <ul className="c-fc-rappels" aria-label={titre('console.ecran.fc.rappel.liste')}>
      {aVenir.map((r) => (
        <li key={r.id}><Icone nom="horloge" taille={16} /><p><b>{titre('console.ecran.fc.rappel.prevu', { le: jourProche(r.le, aujourdhui) })}</b> <span data-donnee>{r.texte}</span></p>
          <Bouton petit onClick={() => clore(r.id, false)}>{titre('console.ecran.jour.geste.fait')}</Bouton>
          <Bouton petit ton="discret" onClick={() => clore(r.id, true)}>{titre('console.ecran.fc.rappel.retirer')}</Bouton></li>
      ))}
    </ul>
  );
}

// ── Ses demandes au support ────────────────────────────────────────────────────────────────────────────────────
export function SesDemandes({ demandes, aujourdhui, noter }: { demandes: readonly LigneDemande[]; aujourdhui: string; noter?: ReactNode }) {
  return (
    <section className="c-carte c-liste-carte c-fiche-support" aria-labelledby="fiche-support">
      <div className="c-carte-tete">
        <div>
          <h2 id="fiche-support">{titre('console.ecran.support.fiche.titre')}</h2>
          <p className="c-carte-sous">{phrase('console.ecran.support.fiche.sous')}</p>
        </div>
        {noter}
      </div>
      {!demandes.length ? <Vide icone="courriel">{phrase('console.ecran.support.fiche.vide')}</Vide> : (
        <ul className="c-fiche-demandes">
          {demandes.map((d) => {
            const x = etatEnMots(d.etat);
            return (
              <li key={d.id}>
                <a href={`#/support?demande=${d.id}`}>
                  <span className="c-fiche-demande-haut"><span className="c-mono" data-donnee>{refDemande(d.numero)}</span><b data-donnee>{d.sujet}</b><Puce ton={x.ton}>{x.texte}</Puce></span>
                  <span className="c-sous"><span data-donnee>{d.demandeur.nom}</span> · {dire(`console.ecran.support.canal.${d.canal}`)} · {depuisEnMots(d.etat, aujourdhui)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
