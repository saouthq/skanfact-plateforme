// De part et d'autre de l'histoire d'un client (1.390.475) : ce qu'on cherche des yeux pendant qu'il parle. À gauche, le mot épinglé, son abonnement, qui
// entre chez elle, son cabinet ; à droite, sa santé, son argent, ce qu'elle crée et ce qu'elle utilise. Chaque chiffre est celui de l'écran où il mène (C3) ;
// ce qui n'est pas mesuré le dit (C2). Les calculs sont dans client.ts.
import { useState, type ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { abonnementEnMots, offreEtPeriode } from '../abonnement.ts';
import { panneDe, refusDe, useApi, type Role } from '../contexte.ts';
import { heureDe, jourCourt, jourDe, jourEtMoisCourt, moisCourt, moisEnMots, quand, quandCourt } from '../temps.ts';
import { prenomDe } from '../noms.ts';
import { montant } from '../argent.ts';
import { entier, octets } from '../nombres.ts';
import { dejaOffert, porteDe, quiEntre, sesMois, sonArgent, tendanceDe, type Client, type Entree, type Facture, type Freine, type Membre } from '../client.ts';
import { Avatar, Bouton, Icone, maj, toast, Zone } from '../ui.tsx';
import { nomsModules } from './Changements.tsx';
import { FenetreLever } from './Securite.tsx';
import type { Donnees } from './Fiche.tsx';

const F = 'console.ecran.fc';

export function Bloc({ cle, nom, coin, children }: { cle: string; nom: ReactNode; coin?: ReactNode; children: ReactNode }) {
  return (
    <section className={`c-fc-bloc c-fc-bloc-${cle}`} aria-labelledby={`fiche-${cle}`}>
      <div className="c-fc-bloc-tete"><h2 id={`fiche-${cle}`}>{nom}</h2>{coin}</div>
      {children}
    </section>
  );
}
export const L = ({ nom, children }: { nom: string; children: ReactNode }) => <div><dt>{nom}</dt><dd>{children}</dd></div>;

// ── Le mot épinglé ──────────────────────────────────────────────────────────────────────────────────────────────
// Un mot pour toute l'équipe, en haut de la fiche : il se lit avant d'appeler. Il s'écrit et se change ici même.
export type Mot = { texte: string; par: string; le: string };
export function MotEpingle({ client, mot, relire, ecriture }: { client: Client; mot: Mot | null; relire: () => void; ecriture: (oui: boolean) => void }) {
  const api = useApi();
  const [texte, setTexte] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const ecrire = (t: string | null) => { setTexte(t); setFaute(0); ecriture(t !== null); };
  const garder = (t: string) => {
    if (t.trim() !== '' && t.trim().length < 3) { setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `${porteDe(client)}/epingle`, { texte: t.trim() || null });
        if (!r) return;
        if (r.statut === 200) { toast(phrase(t.trim() ? `${F}.epingle.fait` : `${F}.epingle.retire`)); ecrire(null); relire(); return; }
        toast(refusDe(r), true);
      } catch (x) { toast(panneDe(x), true); } finally { setOccupe(false); }
    })();
  };
  if (texte !== null) {
    return (
      <div className="c-fc-epingle c-fc-epingle-ecrire">
        <Zone libelle={titre(`${F}.epingle.titre`)} aide={phrase(`${F}.epingle.aide`)} valeur={texte} changer={setTexte} max={400} premier faute={faute > 0} n={faute}
          touche={(e) => { if (e.key === 'Escape') ecrire(null); }} />
        <div className="c-boutons-ligne">
          <Bouton petit occupe={occupe} onClick={() => garder(texte)}>{titre(`${F}.epingle.garder`)}</Bouton>
          {mot ? <Bouton petit ton="discret" desactive={occupe} onClick={() => garder('')}>{titre(`${F}.epingle.retirer`)}</Bouton> : null}
          <Bouton petit ton="discret" desactive={occupe} onClick={() => ecrire(null)}>{titre('console.ecran.annuler')}</Bouton>
        </div>
      </div>
    );
  }
  return mot ? (
    <div className="c-fc-epingle">
      <Icone nom="epingle" taille={16} />
      <div><p data-donnee>{mot.texte}</p><span className="c-fc-petit">{titre(`${F}.epingle.par`, { qui: prenomDe(mot.par), le: jourEtMoisCourt(jourDe(mot.le)) })}</span>
        <button type="button" className="c-fc-lien" onClick={() => ecrire(mot.texte)}>{titre(`${F}.epingle.changer`)}</button></div>
    </div>
  ) : <button type="button" className="c-fc-epingler" onClick={() => ecrire('')}><Icone nom="epingle" taille={16} />{titre(`${F}.epingle.poser`)}</button>;
}

// ── Son abonnement ──────────────────────────────────────────────────────────────────────────────────────────────
// Ce qu'elle a, jusqu'à quand, et ce que coûtera la suite ; dessous, ce qui va changer. Le détail et le groupe sont dans l'onglet.
export function SonAbonnement({ f, versOnglet, changer }: { f: Donnees; versOnglet: string; changer: (() => void) | null }) {
  const l = f.ligne, e = f.etat, fini = !!l?.resilie_le || !!l?.suspendu_le;
  const offert = dejaOffert(f.evenements);
  const notes: string[] = [];
  // (1.388.58) Une offre suivante ne s'annonce plus sur un abonnement résilié ou suspendu : il n'aura pas de suite.
  if (f.offreSuivante && !f.ligne?.resilie_le && !f.ligne?.suspendu_le) notes.push(phrase('console.ecran.fiche.offre_suivante', { offre: offreEtPeriode(f.offreSuivante.offre, f.offreSuivante.periodicite), le: jourCourt(f.offreSuivante.aPartirDu) }));
  if (f.delai && e.etat === 'en_retard') notes.push(phrase('console.ecran.fiche.delai'));
  if (l?.mois_offerts) notes.push(phrase('console.ecran.fiche.mois_offert'));
  // 0121 : une période payée d'avance — elle commence à son jour, avec son offre, sans les modules qui partent.
  if (l?.a_venir_le && l.a_venir_offre && l.a_venir_periodicite) {
    notes.push(phrase((l.a_venir_retraits ?? []).length ? 'console.ecran.fiche.a_venir_sans' : 'console.ecran.fiche.a_venir', {
      le: jourCourt(l.a_venir_le), offre: offreEtPeriode(l.a_venir_offre, l.a_venir_periodicite), modules: nomsModules(l.a_venir_retraits) }));
  }
  if (l?.paye_jusqu_au) for (const m of l.modules_a_retirer ?? []) notes.push(phrase('console.ecran.fiche.module_part', { module: titre(`console.ecran.abo.module.${m}`), le: jourCourt(l.paye_jusqu_au) }));
  if (f.enPlus?.prolonge) notes.push(phrase('console.ecran.fiche.prolonge', { n: f.enPlus.prolonge }));
  if (!f.active) notes.push(phrase('console.ecran.fiche.inactive_long'));
  const jusqua = e.etat === 'essai' ? [`${F}.a.essai`, e.jusquAu] : e.etat === 'actif' ? [e.resilie ? `${F}.a.finit` : `${F}.a.paye`, e.jusquAu]
    : e.etat === 'en_retard' ? [`${F}.a.lecture`, e.lectureSeuleLe] : e.etat === 'lecture_seule' ? [`${F}.a.lecture_depuis`, e.depuis] : null;
  const remise = !fini && f.groupe.remise ? f.groupe.remise : null;
  // La suivante ne s'annonce qu'à venir : déjà partie, elle est dans « Son argent ».
  const suivante = f.prochaineFacture && f.prochaineFacture.debut >= f.aujourdhui && !f.factures.lignes.some((x) => x.debut === f.prochaineFacture?.debut && x.etat !== 'supprimee' && x.etat !== 'annulee') ? f.prochaineFacture.debut : null;
  return (
    <Bloc cle="abonnement" nom={titre(`${F}.abonnement`)} coin={<a href={versOnglet}>{titre(`${F}.detail`)}</a>}>
      <dl className="c-fc-lignes">
        <L nom={titre(`${F}.a.offre`)}>{f.faits.offre && f.faits.periodicite && e.etat !== 'hors' ? offreEtPeriode(f.faits.offre, f.faits.periodicite) : maj(abonnementEnMots(e, f.faits))}</L>
        {jusqua ? <L nom={titre(jusqua[0] ?? '')}><span className="c-nombre">{jourCourt(jusqua[1])}</span></L> : null}
        {f.prochaineFacture ? <L nom={titre(`${F}.a.prix`)}><span className="c-nombre" data-donnee>{dire('console.ecran.fiche.fa.ht_de', { montant: montant(f.prochaineFacture.montantHt) })}</span>{suivante ? <small className="c-nombre">{dire(`${F}.a.prochaine`, { le: jourCourt(suivante) })}</small> : null}</L> : null}
        {remise ? <L nom={titre(`${F}.a.remise`)}><span className="c-nombre">{dire('console.ecran.fiche.gr.moins', { taux: remise.taux })}</span><small>{dire(`console.ecran.fiche.gr.nature.${remise.nature}`)}</small></L> : null}
        {l ? <L nom={titre(`${F}.a.options`)}>{nomsModules(l.modules) || titre(`${F}.a.options_0`)}</L> : null}
        {l ? <L nom={titre(`${F}.a.offert`)}>{l.offert ? titre(`${F}.a.offert_tout`) : offert.length ? maj(offert.map((x) => selon(x.n, `${F}.a.offert.${x.quoi}`)).join(', ')) : titre(`${F}.a.offert_0`)}</L> : null}
      </dl>
      {notes.map((n) => <p key={n} className="c-fc-note">{n}</p>)}
      {changer ? <Bouton petit onClick={changer}>{titre(`${F}.a.changer`)}</Bouton> : null}
    </Bloc>
  );
}

// ── Qui entre chez elle ─────────────────────────────────────────────────────────────────────────────────────────
// « Je n'arrive plus à entrer » : d'un coup d'œil, qui est freiné et jusqu'à quand. Lever l'attente est à la direction ; le support dit à la personne ce
// qui la laisse entrer tout de suite.
const MONTRES = 6;
export function LesGens<M extends Membre>({ gens, role, aujourdhui, versTous, tous: motsTous, relire }: { gens: readonly Entree<M>[]; role: Role; aujourdhui: string; versTous: string; tous: string; relire: () => void }) {
  const [lever, setLever] = useState<{ freine: Freine; nom: string } | null>(null);
  return (
    <>
      <ul className="c-fc-gens">
        {gens.slice(0, MONTRES).map(({ m, proprietaire, freine, loin }) => (
          <li key={m.email}>
            <Avatar nom={m.nom} />
            <div className="c-fc-qui"><b data-donnee>{m.nom}</b><span>{maj(m.roles.map((r) => dire(`role.${r}`)).join(', '))}</span></div>
            <span className={`c-fc-vu c-fc-vu-${freine ? 'mal' : !m.derniereConnexion || loin ? 'calme' : 'bon'}`}
              title={m.derniereConnexion ? titre('console.ecran.fiche.connecte', { quand: quand(m.derniereConnexion, aujourdhui) }) : titre('console.ecran.fiche.jamais_connecte')}>
              {freine ? titre(`${F}.entre.freine`, { heure: heureDe(freine.jusquAu) }) : m.derniereConnexion ? maj(quandCourt(m.derniereConnexion, aujourdhui)) : titre(`${F}.entre.jamais`)}
            </span>
            {proprietaire ? <a className="c-fc-adresse" href={`mailto:${m.email}`} data-donnee>{m.email}</a> : null}
            {freine ? (
              <p className="c-fc-note">{phrase(`${F}.entre.freine_dit`, { n: freine.erreurs })}
                {role === 'direction' ? <> <button type="button" className="c-fc-lien" onClick={() => setLever({ freine, nom: m.nom })}>{titre(`${F}.entre.lever`)}</button></> : null}</p>
            ) : null}
          </li>
        ))}
      </ul>
      {gens.length > MONTRES ? <a className="c-fc-lien" href={versTous}>{motsTous}</a> : null}
      {lever ? <FenetreLever r={{ id: lever.freine.compte, erreurs: lever.freine.erreurs, qui: lever.nom, adresse: lever.freine.email }} fermer={() => setLever(null)} fait={() => { setLever(null); relire(); }} /> : null}
    </>
  );
}
export function QuiEntre({ f, role, versOnglet, relire }: { f: Donnees; role: Role; versOnglet: string; relire: () => void }) {
  const tous = quiEntre(f.membres, f.freines ?? [], f.aujourdhui), tenue = f.faits.tenuParCabinet;
  return (
    <Bloc cle="entre" nom={titre(`${F}.entre`)} coin={tous.length ? <a href={versOnglet}>{maj(selon(tous.length, `${F}.entre.n`))}</a> : undefined}>
      {tous.length ? <LesGens gens={tous} role={role} aujourdhui={f.aujourdhui} versTous={versOnglet} tous={titre(`${F}.entre.tous`, { n: tous.length })} relire={relire} />
        : <p className="c-fc-note">{phrase(tenue ? 'console.ecran.fiche.membres_vide_tenue' : 'console.ecran.fiche.membres_vide')}</p>}
      {!tenue && tous.length && !tous.some((x) => x.proprietaire) ? <p className="c-fc-note">{phrase('console.ecran.fiche.sans_proprietaire')}</p> : null}
    </Bloc>
  );
}

export function SesCabinets({ f }: { f: Donnees }) {
  const parrain = f.groupe.remise && f.groupe.remise.nature === 'cabinet' ? f.groupe.remise : null;
  return !f.cabinets.length ? null : (
    <Bloc cle="cabinets" nom={titre(f.cabinets.length > 1 ? 'console.ecran.fiche.cabinets_plusieurs' : 'console.ecran.fiche.cabinets')}>
      <ul className="c-fc-gens">
        {f.cabinets.map((c) => (
          <li key={c.id}><Avatar nom={c.nom} />
            <div className="c-fc-qui c-fc-qui-large"><a href={`#/cabinets/${c.id}`} data-donnee>{c.nom}</a>
              <span>{maj(c.mandat ? dire(`console.ecran.fiche.cabinet.${c.place}`, { le: jourCourt(c.mandat.debut) }) : dire(`console.ecran.fiche.cabinet.${c.place}_sans_date`))}</span>
              {parrain ? <span>{phrase('console.ecran.fiche.cabinet.parrainage', { taux: parrain.taux })}</span> : null}</div></li>
        ))}
      </ul>
    </Bloc>
  );
}

// ── Sa santé ────────────────────────────────────────────────────────────────────────────────────────────────────
// Ses signes de départ (la fonction de la vue « à risque » de la liste) et son usage, comparé à lui-même.
export function SaSante({ f }: { f: Donnees }) {
  const r = f.risque;
  if (!r?.payant) return null;
  const t = tendanceDe(r.usage), usage = r.usage && t !== 'rien' ? phrase(`${F}.sante.${t}`, { trente: r.usage.trente, avant: r.usage.avant }) : phrase('console.ecran.clients.ri.usage_rien');
  return (
    <Bloc cle="risque" nom={titre(`${F}.sante`)} coin={<span className={`c-fc-vu c-fc-vu-${r.signes.length ? 'attend' : 'bon'}`}>{titre(`${F}.sante.${r.signes.length ? 'surveiller' : 'bien'}`)}</span>}>
      <ul className="c-fc-signes">
        {r.signes.map((x) => <li key={x} className="c-fc-vu-attend" title={maj(dire(`console.ecran.fiche.ri.${x}`))}><b>{maj(dire(`console.ecran.clients.ri.${x}`))}</b></li>)}
        <li className={`c-fc-vu-${t === 'plus' || t === 'autant' ? 'bon' : 'calme'}`}>{usage}</li>
      </ul>
    </Bloc>
  );
}

// ── Son argent ──────────────────────────────────────────────────────────────────────────────────────────────────
// `recus` : les paiements notés par l'équipe, hors de nos factures. `tenu` : c'est son cabinet qui paie son dossier.
type Habitude = { n: number; jours: number; moyen: string | null };
export function Argent({ factures, paye, recus = [], habitude: h, tenu = false, versOnglet }: { factures: readonly Facture[]; paye: string | null; recus?: readonly string[]; habitude: Habitude | null; tenu?: boolean; versOnglet: string }) {
  const a = sonArgent(factures, paye, recus), n = factures.length;
  const jour = !h ? '' : h.jours === 0 ? dire(`${F}.argent.a_l_heure`) : selon(Math.abs(h.jours), `${F}.argent.${h.jours > 0 ? 'apres' : 'avant'}`);
  return (
    <Bloc cle="argent" nom={titre(`${F}.argent`)} coin={n ? <a href={versOnglet}>{maj(selon(n, `${F}.argent.factures`))}</a> : undefined}>
      {tenu ? <p className="c-fc-note">{phrase(`${F}.argent.cabinet`)}</p> : a.dues.length ? (
        <p className={`c-fc-gros${a.enRetard ? ' c-fc-gros-mal' : ''}`}><b data-donnee>{montant(a.du)}</b><span>{a.dues.length === 1 ? titre(`${F}.argent.a_regler`, { numero: a.dues[0] || dire('console.ecran.decider.sans_numero') }) : titre(`${F}.argent.a_regler_n`, { n: a.dues.length })}</span></p>
      ) : <p className="c-fc-gros c-fc-gros-rien">{titre(`${F}.argent.rien`)}</p>}
      {a.brouillon ? <p className="c-fc-note">{phrase(`${F}.argent.brouillon`, { montant: montant(a.brouillon) })}</p> : null}
      {a.paye || h ? (
        <dl className="c-fc-lignes">
          {a.paye ? <L nom={titre(`${F}.argent.paye`)}><span className="c-nombre" data-donnee>{montant(a.paye)}</span></L> : null}
          {h ? <L nom={titre(h.n > 1 ? `${F}.argent.habitude` : `${F}.argent.derniere`)}>{h.moyen ? <span data-donnee>{maj(h.moyen)}</span> : null}<small>{h.moyen ? jour : maj(jour)}</small></L> : null}
        </dl>
      ) : null}
    </Bloc>
  );
}
export function SonArgent({ f, versOnglet }: { f: Donnees; versOnglet: string }) {
  const recus = f.evenements.flatMap((e) => (e.nature === 'paye' && e.par === 'exploitation' && typeof e.apres?.montant === 'string' ? [e.apres.montant] : []));
  return <Argent factures={f.factures.lignes} paye={f.paye ?? null} recus={recus} habitude={f.habitude ?? null} tenu={f.faits.tenuParCabinet} versOnglet={versOnglet} />;
}

// ── Ce qu'elle crée, ce qu'elle utilise ─────────────────────────────────────────────────────────────────────────
// Des nombres, jamais ce qu'ils comptent : la console ne lit pas le dossier d'un client.
export function SesPieces({ f }: { f: Donnees }) {
  const mois = sesMois(f.comptes.piecesEmises, f.creeLe, f.aujourdhui), haut = Math.max(1, ...mois.map((m) => m.n));
  const douze = f.comptes.piecesEmises.reduce((s, x) => s + x.n, 0);
  return (
    <Bloc cle="pieces" nom={titre('console.ecran.fiche.c.emises')} coin={<span className="c-fc-petit">{douze ? dire(`${F}.pieces.douze`, { n: entier(douze) }) : null}</span>}>
      {douze ? (
        <ul className="c-fc-mois">
          {mois.map((m) => <li key={m.mois} title={moisEnMots(m.mois)}><b>{entier(m.n)}</b><i style={{ height: `${Math.max(m.n ? 3 : 1, Math.round((62 * m.n) / haut))}px` }} aria-hidden="true" /><span data-donnee>{moisCourt(m.mois)}</span></li>)}
        </ul>
      ) : <p className="c-fc-note">{phrase('console.ecran.fiche.emises_aucune')}</p>}
      <p className="c-fc-note">{phrase(`${F}.pieces.dit`)} {f.derniereActivite ? phrase(`${F}.pieces.activite`, { quand: quand(f.derniereActivite, f.aujourdhui) }) : phrase(`${F}.pieces.jamais`)}</p>
    </Bloc>
  );
}
export function CeQuElleUtilise({ f }: { f: Donnees }) {
  const m = f.mesures;
  // Un zéro se lit sans se remarquer ; ce qui n'est pas mesuré le dit (C2).
  const N = ({ n }: { n: number | undefined }) => (n === undefined ? <span className="c-cl-rien" title={maj(dire('console.ecran.fiche.c.non_mesure'))}>—</span> : <span className={n ? 'c-nombre' : 'c-fc-zero'}>{entier(n)}</span>);
  return (
    <Bloc cle="usage" nom={titre(`${F}.usage`)}>
      <dl className="c-fc-lignes">
        <L nom={titre(`${F}.usage.etablissements`)}><N n={f.comptes.etablissements} /></L>
        <L nom={titre(`${F}.usage.caisses`)}><N n={f.comptes.caisses} /></L>
        <L nom={titre(`${F}.usage.salaries`)}><N n={f.comptes.salaries} /></L>
        <L nom={titre(`${F}.usage.sms`)}><N n={m?.sms} /></L>
        <L nom={titre(`${F}.usage.lus`)}><N n={m?.lus} /></L>
        <L nom={titre(`${F}.usage.place`)}>{m?.fichiers ? <>{octets(m.octets)}<small>{selon(m.fichiers, `${F}.usage.fichiers`)}</small></> : <N n={m ? 0 : undefined} />}</L>
        <L nom={titre(`${F}.usage.cles`)}><N n={m?.cles} />{m?.cles ? <small>{m.cleServie ? dire('console.ecran.fiche.c.api_servie', { quand: quand(m.cleServie, f.aujourdhui) }) : dire('console.ecran.fiche.c.api_jamais')}</small> : null}</L>
      </dl>
    </Bloc>
  );
}
