// Une ligne de la liste des clients (le dessin du 25/12/2026 ; docs/console.md § 1.390.478), quelle que soit l'organisation : son nom et sa ville ; où il en est, ce
// qu'il a, le jour qui vient, ce qu'il rapporte, ce qu'il a fait ce mois, quand on l'a vu, qui s'en occupe ; et le menu de ses gestes. Deux textes par case, au plus
// (les mots sont dans liste.ts). Un clic n'importe où sur la ligne ouvre sa fiche ; la case de gauche le choisit, pour faire le même geste à plusieurs.
import type { MouseEvent as Souris, ReactNode } from 'react';
import { montant } from '../argent.ts';
import { dire, maj, phrase, titre } from '../langue.ts';
import { arriveeEnMots, cabinetEnMots, echeanceDeLaLigne, etatDeLaLigne, jourCompte, jourDeLArrivee, offreDeLaLigne, offreDuGroupe, sousLeNom, usageEnMots, vuEnMots, type Arrivee, type EcheanceDite, type EtatDit, type Ligne, type LigneOrg, type OffreDite, type TenuPar } from '../liste.ts';
import { jourCourt, moisEnMots, seul } from '../temps.ts';
import { Avatar, initiales, MenuLigne, type ActionLigne } from '../ui.tsx';
import type { ARanger } from './Essai.tsx';
import { DETRUIT, libelleDuGeste, nomDuGeste, type Geste } from './Fiche.tsx';

const K = 'console.ecran.lc';
export const lienDe = (o: Pick<LigneOrg, 'id' | 'sorte'>) => (o.sorte === 'groupe' ? `#/clients/groupe/${o.id}` : o.sorte === 'cabinet' ? `#/cabinets/${o.id}` : `#/clients/${o.id}`);

// Le menu « … » d'une ligne (la maquette Clients : un nom et sa phrase, sans icône) : pointer son paiement quand une
// facture l'attend, puis les gestes que le serveur permet sur son abonnement AUJOURD'HUI à ce rôle (la règle de sa
// fiche), nos échanges (noter un appel, écrire au contact), ce qui détruit, et demander l'accès à son dossier ; un trait
// sépare chaque famille. Un geste ouvre sa fenêtre ici, sur la liste : rien ne fait perdre sa place.
export type FaireDuMenu = { geste: (g: Geste) => void; acces: () => void; appel: () => void; ecrire: () => void; test?: () => void };
export function actionsDe(e: Ligne, role: string, faire: FaireDuMenu, tenuPar: TenuPar | null = null): ActionLigne[] {
  const out: ActionLigne[] = [];
  const att = e.enPlus.attend;
  // « À encaisser » n'est ouverte qu'à la direction : le support n'y est jamais envoyé.
  if (role === 'direction' && att && att.reste && (e.etat.etat === 'en_retard' || e.etat.etat === 'essai')) {
    out.push({ titre: titre('console.ecran.clients.m.pointer'), sous: phrase('console.ecran.clients.m.pointer_sous'), faire: () => { location.hash = '#/paiements'; } });
  }
  const action = (g: Geste): ActionLigne => {
    // Le nom, celui de la fiche (libelleDuGeste) ; sa phrase dit le temps qu'il paie, ou qu'il choisisse son offre.
    const cle = g === 'accorder-delai' && e.etat.etat === 'lecture_seule' ? 'accorder_delai_lecture' : g.replace('-', '_');
    const sous = g === 'prolonger' ? phrase(role === 'support' ? 'console.ecran.clients.m.prolonger_support' : e.enPlus.prolongeUneFois ? 'console.ecran.clients.m.prolonger_deja' : 'console.ecran.clients.m.prolonger_sous')
      : g === 'accorder-delai' ? phrase(`console.ecran.clients.m.${cle}${e.faits.offre ? '' : '_choisir'}_sous`)
        : phrase(`console.ecran.clients.m.${cle}_sous`);
    return { titre: libelleDuGeste(g, e.etat), sous, faire: () => faire.geste(g), danger: DETRUIT.has(g) };
  };
  out.push(...e.gestes.filter((g) => !DETRUIT.has(g)).map(action));
  // Ce que sa fiche propose en plus (noter un paiement, offrir, un module) : nommé ici, fait là-bas, où se lit ce que
  // le geste change (issue 5, CONSOLE-10).
  const ailleurs = (e.surFiche ?? []).filter((g) => !DETRUIT.has(g));
  if (ailleurs.length) {
    out.push({ titre: titre('console.ecran.clients.m.sur_fiche'), sous: maj(ailleurs.map((g) => nomDuGeste(g, e.etat)).join(', ')), faire: () => { location.hash = `#/clients/${e.id}`; } });
  }
  // Un dossier qu'un cabinet tient : on parle au cabinet, depuis sa fiche à lui.
  const tenu = e.etat.etat === 'hors' && e.etat.raison === 'tenu_par_cabinet';
  if (tenuPar) {
    const a = tenuPar.associe;
    out.push({ titre: titre('console.ecran.clients.m.son_cabinet'), sous: tenuPar.nom, donnee: true, faire: () => { location.hash = `#/cabinets/${tenuPar.id}`; }, trait: out.length > 0 });
    if (a) out.push({ titre: titre('console.ecran.clients.m.ecrire_cabinet'), sous: `${a.nom} · ${a.email}`, donnee: true, faire: () => { location.href = `mailto:${a.email}`; } });
  }
  if (!tenu) {
    out.push({ titre: titre('console.ecran.clients.m.appel'), sous: phrase('console.ecran.clients.m.appel_sous'), faire: faire.appel, trait: out.length > 0 });
    if (e.membres > 0) {
      out.push({ titre: titre('console.ecran.clients.m.ecrire'), sous: e.proprietaire ? `${e.proprietaire.nom} · ${e.proprietaire.email}` : phrase('console.ecran.clients.m.ecrire_sous'), faire: faire.ecrire, donnee: !!e.proprietaire });
    }
  }
  out.push(...e.gestes.filter((g) => DETRUIT.has(g)).map((g, i) => ({ ...action(g), trait: i === 0 && out.length > 0 })));
  if (!tenu) out.push({ titre: titre('console.ecran.clients.m.acces'), sous: phrase('console.ecran.clients.m.acces_sous'), faire: faire.acces, trait: out.length > 0 });
  // (0225) Une entreprise d'essai : la direction la range avec les organisations de test (le serveur revérifie : jamais
  // une facture d'abonnement ; une pièce émise ou un règlement, seulement si elle confirme que c'étaient des essais, 0256).
  if (faire.test && role === 'direction' && !tenu) {
    out.push({ titre: titre('console.ecran.clients.m.test'), sous: phrase(e.pieces > 0 ? 'console.ecran.clients.m.test_sous_emise' : 'console.ecran.clients.m.test_sous'), faire: faire.test, trait: true });
  }
  return out;
}

// Les marches d'une arrivée en cinq points (franchie, bloquée, à venir), chacun dit aussi en mots pour qui ne voit pas
// les couleurs : la couleur n'est jamais seule, le texte à côté nomme la marche qui manque.
export function Marches({ a }: { a: Arrivee }) {
  return (
    <span className="c-ar-points" role="img" aria-label={dire('console.ecran.clients.ar.points', { n: a.franchies, total: a.marches.length })}>
      {a.marches.map((m) => <span key={m.id} className={`c-ar-point${m.faite ? ' c-ar-faite' : a.bloquee?.marche === m.id ? ' c-ar-bloquee' : ''}`} />)}
    </span>
  );
}

// ── Les cases ─────────────────────────────────────────────────────────────────────────────────
// Un nombre et son unité, en petit à côté.
const Nombre = ({ n, unite }: { n: string | number; unite: string }) => <><b>{n}</b> <small>{unite}</small></>;
function CaseEtat({ e, chez }: { e: EtatDit; chez: string | null }) {
  return (
    <td className="c-cl-etat" data-libelle={titre('console.ecran.clients.colonne.etat')}>
      <span className={`c-au-ou c-au-ou-${e.ton}`}>{maj(e.dit)}</span>
      {e.sous ? <span className={`c-sous${e.alerte ? ' c-cl-proche' : ''}`} data-donnee>{chez ? `${chez} : ${e.sous}` : maj(e.sous)}</span> : null}
    </td>
  );
}
function CaseOffre({ o }: { o: OffreDite }) {
  return (
    <td className="c-cl-abo" data-libelle={titre('console.ecran.clients.colonne.abonnement')}>
      <span data-donnee>{maj(o.dit)}</span>
      {o.sous ? <span className={`c-sous${o.remise ? ' c-lc-remise' : ''}`} data-donnee {...(o.titre ? { title: maj(o.titre) } : {})}>{maj(o.sous)}</span> : null}
    </td>
  );
}
function CaseEcheance({ e }: { e: EcheanceDite }) {
  return (
    <td className="c-cl-echeance" data-libelle={titre('console.ecran.clients.colonne.echeance')}>
      {e.jour && e.iso ? <b><time dateTime={e.iso} title={jourCourt(e.iso)}>{seul(e.jour)}</time></b> : e.sous ? null : <span className="c-cl-rien">—</span>}
      {e.sous ? <span className={`c-sous${e.proche ? ' c-cl-proche' : ''}`}>{maj(e.sous)}</span> : null}
    </td>
  );
}
// Les visages de qui s'en occupe : une ligne d'« Aujourd'hui » qui lui est confiée, une demande au support qu'il suit. Deux au plus, les autres se comptent.
export type Suivi = { id: string; nom: string };
export function Visages({ par, equipe }: { par: readonly Suivi[]; equipe: readonly { id: string }[] }) {
  if (!par.length) return null;
  const vus = par.slice(0, 2), reste = par.length - vus.length;
  return (
    <span className="c-lc-visages" role="img" aria-label={titre(`${K}.suivi_par`, { noms: par.map((q) => q.nom).join(', ') })} title={titre(`${K}.suivi_par`, { noms: par.map((q) => q.nom).join(', ') })}>
      {vus.map((q) => <span key={q.id} className={`c-au-visage c-au-teinte-${Math.max(0, equipe.findIndex((m) => m.id === q.id)) % 5}`} data-donnee>{initiales(q.nom)}</span>)}
      {reste > 0 ? <small>+{reste}</small> : null}
    </span>
  );
}

// `choix` : la case à cocher de la ligne (la direction ; un cabinet n'en a pas : on lui écrit depuis sa fiche). `vue` : la colonne de l'usage dit l'arrivée, ou les signes de départ.
export function LigneDeLaListe({ o, aujourdhui, role, reserve, vue, suivi, equipe, choix, faireDuMenu, rangerCabinet }: {
  o: LigneOrg; aujourdhui: string; role: string; reserve: string | null; vue: 'arrivees' | 'a_risque' | null; suivi: readonly Suivi[]; equipe: readonly { id: string }[];
  choix: { la: boolean; changer: (etendre: boolean) => void } | null; faireDuMenu: (e: Ligne) => FaireDuMenu; rangerCabinet?: (c: ARanger) => void;
}) {
  const e = o.societes[0] ?? null, groupe = o.sorte === 'groupe', nom = o.nom;
  const ca = e ? null : cabinetEnMots(o.cabinet, aujourdhui);
  const etat = e ? etatDeLaLigne(e, aujourdhui, vue === null) : ca?.etat ?? null, offre = groupe ? offreDuGroupe(o.societes) : e ? offreDeLaLigne(e) : ca?.offre ?? null;
  const echeance = e ? echeanceDeLaLigne(e, aujourdhui) : ca?.echeance ?? null;
  const vu = vuEnMots(o.vu, aujourdhui), silencieux = o.societes.some((x) => x.vues.includes('silencieux'));
  const membres = o.sorte === 'cabinet' ? (o.cabinet?.collaborateurs ?? 0) : o.societes.reduce((n, x) => n + x.membres, 0), dossiers = (o.cabinet?.comptes.client ?? 0) + (o.cabinet?.comptes.tenu ?? 0);
  // Les vues des arrivées et du risque : la société qui presse le plus, quand c'est un groupe.
  const arrivee = vue === 'arrivees' ? o.societes.find((x) => x.arrivee)?.arrivee ?? null : null, ar = arrivee ? arriveeEnMots(arrivee) : null;
  const risque = vue === 'a_risque' ? o.societes.find((x) => (x.risque?.signes.length ?? 0) > 0)?.risque ?? null : null;
  // Toucher ouvre : la ligne entière, sauf ce qui a son propre geste, et sauf quand on est en train de sélectionner du texte.
  const ouvrir = (s: Souris<HTMLTableRowElement>) => {
    if (s.defaultPrevented || s.metaKey || s.ctrlKey || (s.target as HTMLElement).closest('a, button, input, label, select, .c-menu-liste') || window.getSelection()?.toString()) return;
    location.hash = lienDe(o);
  };
  let usage: ReactNode;
  if (risque) {
    usage = <><span className="c-cl-proche">{maj(risque.signes.map((x) => dire(`console.ecran.clients.ri.${x}`)).join(', '))}</span><span className="c-sous">{maj(usageEnMots(risque.usage))}</span></>;
  } else if (arrivee && ar) {
    usage = <><span className="c-ar-ligne" title={maj(jourDeLArrivee(arrivee))}><Marches a={arrivee} /><small>{maj(jourCompte(arrivee))}</small></span><span className={`c-sous${ar.alerte ? ' c-cl-proche' : ''}`}>{maj(ar.texte)}</span></>;
  } else if (o.sorte === 'cabinet') {
    usage = <><span>{dossiers ? <Nombre n={dossiers} unite={dire(dossiers === 1 ? `${K}.dossier` : `${K}.dossiers`)} /> : maj(dire('console.ecran.clients.cab.aucun_dossier'))}</span>
      <span className="c-sous">{maj(dire(membres === 1 ? 'console.ecran.clients.cab.collaborateur' : 'console.ecran.clients.cab.collaborateurs', { n: membres }))}</span></>;
  } else if (o.sorte === 'tenu') usage = <span className="c-cl-rien" title={titre(`${K}.chez_son_cabinet`)}>—</span>;
  else {
    usage = <>{o.usage ? <span><Nombre n={o.usage} unite={dire(o.usage === 1 ? `${K}.piece` : `${K}.pieces`)} /></span>
      : <span className={o.societes.every((x) => x.pieces === 0) ? 'c-cl-proche' : 'c-cl-rien'}>{maj(dire(`${K}.aucune_piece`))}</span>}
      <span className="c-sous">{maj(membres === 0 ? dire('console.ecran.clients.aucun_membre') : dire(membres === 1 ? 'console.ecran.clients.membre' : 'console.ecran.clients.membres', { n: membres }))}</span></>;
  }
  return (
    <tr onClick={ouvrir} {...(choix?.la ? { 'data-choisi': '' } : {})}>
      {choix || role === 'direction' ? (
        <td className="c-lc-coche">
          {choix ? <label><input type="checkbox" checked={choix.la} aria-label={titre(`${K}.choisir`, { nom })} onChange={(c) => choix.changer((c.nativeEvent as globalThis.MouseEvent).shiftKey === true)} /></label> : null}
        </td>
      ) : null}
      <td>
        <div className="c-cellule-nom">
          <Avatar nom={nom} nuit={groupe} />
          <div>
            <a href={lienDe(o)} title={nom}><b data-donnee>{nom}</b></a>
            <span className="c-sous" data-donnee>{sousLeNom(o).map((x, i) => <span key={i} className="c-insecable">{i ? '\u00a0· ' : null}{x}</span>)}</span>
          </div>
        </div>
      </td>
      {etat ? <CaseEtat e={etat} chez={groupe && e && etat.alerte ? e.raisonSociale : null} /> : <td />}
      {offre ? <CaseOffre o={offre} /> : <td />}
      {echeance ? <CaseEcheance e={echeance} /> : <td />}
      <td className="c-droite c-cl-par-an" data-libelle={titre('console.ecran.clients.colonne.par_an')}>
        {o.parAnHt ? <b data-donnee>{montant(o.parAnHt)}</b>
          : o.attenduHt ? <><b className="c-cl-attendu" data-donnee>{montant(o.attenduHt)}</b><span className="c-sous">{maj(dire(`${K}.attendu`))}</span></> : <span className="c-cl-rien">—</span>}
      </td>
      <td className="c-cl-usage" data-libelle={titre(vue === 'arrivees' ? 'console.ecran.clients.colonne.arrivee' : vue === 'a_risque' ? 'console.ecran.clients.colonne.risque' : `${K}.colonne.pieces`, { mois: moisEnMots(aujourdhui.slice(0, 7), false) })}>{usage}</td>
      <td className={`c-cl-vu${silencieux ? ' c-cl-proche' : ''}`} data-libelle={titre(`${K}.colonne.vu`)} {...(vu.titre ? { title: vu.titre } : {})}>{maj(vu.dit)}</td>
      <td className="c-lc-suivi" {...(suivi.length ? { 'data-libelle': titre(`${K}.colonne.suivi`) } : {})}><Visages par={suivi} equipe={equipe} /></td>
      <td className="c-cl-ouvrir">
        {e ? (
          <MenuLigne etiquette={titre('console.ecran.clients.menu', { nom })} note={reserve}
            actions={o.societes.flatMap((x) => actionsDe(x, role, faireDuMenu(x), o.tenuPar ?? null).map((a) => (groupe ? { ...a, section: x.raisonSociale } : a)))} />
        ) : role === 'direction' && rangerCabinet ? (
          // (0256) Un cabinet d'essai : la direction le range avec les organisations de test (le serveur revérifie
          // qu'aucun de ses dossiers n'est resté dans la liste).
          <MenuLigne etiquette={titre('console.ecran.clients.menu', { nom })} note={reserve}
            actions={[{ titre: titre('console.ecran.clients.m.test'), sous: phrase('console.ecran.clients.m.test_cabinet_sous'), faire: () => rangerCabinet({ id: o.id, nom, sorte: 'cabinet', tenus: o.cabinet?.comptes.tenu ?? 0 }) }]} />
        ) : <span className="c-cl-sans-menu" aria-hidden="true" />}
      </td>
    </tr>
  );
}
