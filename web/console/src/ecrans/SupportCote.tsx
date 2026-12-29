// À côté de la conversation (Support.tsx) : ce qu'on cherche pendant qu'on répond. Où en est ce client (son abonnement, ce qu'il doit, sa dernière visite), la
// personne qui écrit et le mot que l'équipe a épinglé, ce que ce client a demandé avant, l'accès à son dossier avec son accord, et où passer la main si c'est
// un défaut du programme. Chaque chiffre est celui de sa fiche (C3), par les mêmes fonctions.
import type { ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { offreEtPeriode, puceDe, type Etat, type Faits } from '../abonnement.ts';
import { montant } from '../argent.ts';
import { sonArgent, type Facture } from '../client.ts';
import { refDemande } from '../histoire.ts';
import type { Demande } from '../support.ts';
import { lienDuTelephone, telephoneLisible } from '../telephone.ts';
import { jourCourt, jourDe, joursEntre, jourProche, quand } from '../temps.ts';
import { Avatar, Bouton, Icone, Lien, maj, Puce } from '../ui.tsx';
import { AccesDossier } from './AccesDossier.tsx';
import { Bloc } from './FicheCote.tsx';
import type { GesteDemande } from './SupportFil.tsx';

const S = 'console.ecran.support', F = 'console.ecran.fc';
export type Client = { id: string; nom: string; etat: Etat; faits: Faits; membres: number; pieces: number; derniereActivite: string | null };
export type CoteDemande = { avant: { n: number; lignes: { id: string; numero: number; sujet: string; ouverteLe: string; closeLe: string | null }[] }; epingle: { texte: string; par: string; le: string } | null; telephone: string | null; luLe: string | null };

// Les pages de l'application où une demande s'écrit, dites en mots ; une autre se dit telle quelle.
const PAGES = new Set(['dashboard', 'devis', 'factures', 'doc', 'relances', 'autres', 'contrats', 'contrat', 'clients', 'client', 'catalogue', 'achats', 'achat',
  'fournisseurs', 'fournisseur', 'tresorerie', 'marges', 'affaire', 'paie', 'salarie', 'stock', 'article', 'caisse', 'garanties', 'immos', 'immo', 'stats',
  'compta', 'parametres', 'modules', 'licences', 'aide', 'support', 'comptable', 'commandesf', 'commandef', 'reception', 'listesprix', 'listeprix',
  'groupe', 'accords', 'arrivage', 'guide']);
// (1.332.0) Celles du Cabinet, qui a ses propres pages : « production » est son tableau de bord, « dossier » un dossier.
const PAGES_CABINET = new Set(['dossiers', 'dossier', 'production', 'pieces', 'ecritures', 'echeances', 'relances', 'reglages', 'messages',
  'aide', 'guide', 'support', 'equipe']);
const pageDite = (d: Demande) => {
  if (!d.page) return null;
  if (d.ligne.entreprise.cabinet) return PAGES_CABINET.has(d.page) ? dire(`${S}.page_cabinet.${d.page}`) : d.page;
  return PAGES.has(d.page) ? dire(`${S}.page.${d.page}`) : d.page;
};
const L = ({ nom, children }: { nom: string; children: ReactNode }) => <div><dt>{nom}</dt><dd>{children}</dd></div>;

export function Cote({ d, client, cote, factures, aujourdhui, faire }: { d: Demande; client: Client | null; cote: CoteDemande | null; factures: readonly Facture[]; aujourdhui: string; faire: (g: GesteDemande) => void }) {
  const chez = d.ligne.entreprise, fiche = chez.cabinet ? `#/cabinets/${chez.id}` : `#/clients/${chez.id}`, page = pageDite(d), close = d.etat.etat === 'close';
  const e = client?.etat, argent = sonArgent(factures, null, []), avant = cote?.avant;
  const jusqua = !e ? null : e.etat === 'essai' ? [`${F}.a.essai`, e.jusquAu] : e.etat === 'actif' ? [e.resilie ? `${F}.a.finit` : `${F}.a.paye`, e.jusquAu]
    : e.etat === 'en_retard' ? [`${F}.a.lecture`, e.lectureSeuleLe] : e.etat === 'lecture_seule' ? [`${F}.a.lecture_depuis`, e.depuis] : null;
  // Aujourd'hui ou hier, avec l'heure ; plus loin, le jour suffit (le reste au survol).
  const vu = client?.derniereActivite ?? null, visite = vu && joursEntre(jourDe(vu), aujourdhui) > 1 ? dire(`${S}.le_jour`, { quand: jourProche(jourDe(vu), aujourdhui) }) : quand(vu, aujourdhui);
  return (
    <aside className="c-sp-cote" aria-label={titre(`${S}.contexte`)}>
      <div className="c-sp-client"><Avatar nom={chez.nom} /><div><b data-donnee>{chez.nom}</b><a href={fiche}>{titre(`${S}.ouvrir_fiche`)}</a></div></div>
      {client && e ? (
        <Bloc cle="ou" nom={titre(`${S}.cote.ou`)}>
          <dl className="c-fc-lignes">
            <L nom={titre(`${S}.cote.abonnement`)}><Puce ton={puceDe(e).ton}>{puceDe(e).texte}</Puce></L>
            {client.faits.offre && client.faits.periodicite && e.etat !== 'hors' ? <L nom={titre(`${F}.a.offre`)}>{offreEtPeriode(client.faits.offre, client.faits.periodicite)}</L> : null}
            {jusqua ? <L nom={titre(jusqua[0] ?? '')}><span className="c-nombre">{jourCourt(jusqua[1])}</span></L> : null}
            {argent.dues.length ? <L nom={titre(`${S}.cote.reste`)}><span className="c-nombre" data-donnee>{montant(argent.du)}</span></L> : null}
            <L nom={titre(`${S}.cote.visite`)}><span title={quand(client.derniereActivite, aujourdhui)}>{maj(visite)}</span></L>
          </dl>
          {argent.dues.length ? <Lien href={`${fiche}?onglet=factures`} petit>{titre(`${S}.cote.factures`)}</Lien> : null}
        </Bloc>
      ) : chez.cabinet ? <Bloc cle="ou" nom={titre(`${S}.cote.ou`)}><p className="c-fc-note">{phrase(`${S}.cote.un_cabinet`)}</p></Bloc> : null}
      <Bloc cle="personne" nom={<span data-donnee>{d.personne.nom}</span>}>
        <div className="c-sp-personne">
          {d.personne.roles.length ? <span>{maj(d.personne.roles.map((r) => dire(`role.${r}`)).join(', '))}</span> : null}
          {cote?.telephone ? <a href={lienDuTelephone(cote.telephone)}><Icone nom="telephone" taille={14} /><span className="c-nombre" data-donnee>{telephoneLisible(cote.telephone)}</span></a> : null}
          {d.personne.email ? <a href={`mailto:${d.personne.email}`} data-donnee>{d.personne.email}</a> : null}
          {d.version ? <span className="c-fc-note">{phrase(page ? `${S}.ecrite_depuis` : `${S}.ecrite_depuis_sans_page`, { page: page ?? '', version: d.version })}</span> : null}
          {cote?.epingle ? <p className="c-sp-epingle"><Icone nom="epingle" taille={14} /><span data-donnee>{cote.epingle.texte}</span></p> : null}
        </div>
      </Bloc>
      {avant ? (
        <Bloc cle="avant" nom={titre(`${S}.cote.avant`)} coin={avant.n && !chez.cabinet ? <a href={`${fiche}?onglet=support`}>{maj(selon(avant.n, `${S}.cote.avant`))}</a> : <span className="c-fc-petit">{maj(selon(avant.n, `${S}.cote.avant`))}</span>}>
          {avant.lignes.length ? (
            <ul className="c-sp-avant">
              {avant.lignes.map((x) => (
                <li key={x.id}><a href={`#/support?demande=${x.id}`}><span className="c-mono" data-donnee>{refDemande(x.numero)}</span> <span data-donnee>{x.sujet}</span></a>
                  <span>{maj(dire(x.closeLe ? `${S}.cote.close_le` : `${S}.cote.ouverte_le`, { quand: jourProche(jourDe(x.closeLe ?? x.ouverteLe), aujourdhui) }))}</span></li>
              ))}
            </ul>
          ) : null}
        </Bloc>
      ) : null}
      {/* Son dossier (Support S2), avec son accord : on demande, il accorde, en lecture et pour quelques heures. (1.332.0) Un cabinet n'en a pas à ouvrir. */}
      {chez.cabinet ? null : <Bloc cle="acces" nom={titre(`${S}.acces.titre`)}><AccesDossier forme="bande" client={{ id: chez.id, nom: chez.nom }} demande={{ id: d.ligne.id, numero: d.ligne.numero }} aujourdhui={aujourdhui} /></Bloc>}
      {!close && (!d.ligne.technique || !d.ligne.incident) ? (
        <Bloc cle="defaut" nom={titre(`${S}.cote.defaut`)}>
          <div className="c-boutons-ligne c-sp-defaut">
            {d.ligne.technique ? null : <Bouton petit onClick={() => faire('technique')}>{titre(`${S}.s.attend.titre`)}</Bouton>}
            {d.ligne.incident ? null : <Bouton petit onClick={() => faire('incident')}>{titre(`${S}.l.lier.titre`)}</Bouton>}
          </div>
        </Bloc>
      ) : null}
    </aside>
  );
}
