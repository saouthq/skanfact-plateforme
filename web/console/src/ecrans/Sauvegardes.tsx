// « Sauvegardes » (10 § 2.8 ; 06 § 4 ; serveur/console/routes.ts, GET /console/service/sauvegardes ; ../sauvegardes.ts, les mots ; docs/console.md C14 et
// § 1.390.522), dans l'ordre où on se pose les questions. Est-ce que tout est copié ; que perdrait-on si un malheur arrivait ; une nuit a-t-elle manqué ; et
// comment on ramène une entreprise qui s'est trompée. Trois règles :
//   - une promesse ne se dit tenue qu'avec une mesure ET une preuve faite sur ce serveur : sinon « à prouver » ;
//   - ce que la console ne peut pas voir (le verrou de la copie chez le fournisseur) se dit, sans vert ni rouge ;
//   - la console ne touche jamais au serveur : un geste est une commande composée, à copier dans sa console — repliée, sous la copie qu'elle concerne.
import { useEffect, useState, type ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { Barres, echelle } from '../graphes.tsx';
import { entier } from '../nombres.ts';
import {
  aTunis, enMinutes, etatDesCopies, lesCopies, lignesEnMots, minutes, nuitsManquees, promise, raisonDe, remiseEnMots,
  type EtatPromesse, type Exercice, type IdCopie, type Nuit, type PourLesCopies, type Promesse, type Remise,
} from '../sauvegardes.ts';
import { nuitsEnMots, type Resultat, type Veille } from '../service.ts';
import { heureDe, jourCourt, jourMois, quand } from '../temps.ts';
import { Alerte, Bouton, Champ, Dialogue, Icone, maj, toast, Zone } from '../ui.tsx';
import { Commande } from './Alertes.tsx';
import { EnteteService, LigneSurveillee, useRelireTantQueRegarde, type AlertesEnCours, type Brique } from './Service.tsx';

const K = 'console.ecran.service';
const G = `${K}.sg`;

type Donnees = PourLesCopies & {
  maintenant: string; role: 'direction' | 'technique'; veille: Veille; briques: Brique[]; alertesEnCours: AlertesEnCours;
  promesses: Promesse[]; nuits: Nuit[]; nuitsComptees: { tenues: number; relevees: number };
  lignes: { jour: string; lignes: number }[]; retards: { heure: string; plusLong: number | null }[];
  pointLePlusAncien: string | null; exercices: Exercice[]; remisesFaites: { n: number; derniere: string | null }; remises: Remise[] | null;
  calendrier: { sauvegarde: string; copieDeBase: string; exercice: { jourDuMois: number; heure: string } };
  garde: { nuits: number; jours: number }; commandes: { exercice: readonly string[]; copie: readonly string[] };
};
const premierDuMois = (d: Donnees) => (d.calendrier.exercice.jourDuMois === 1 ? dire(`${G}.e.premier`) : String(d.calendrier.exercice.jourDuMois));

// ── Les copies, une par ligne ─────────────────────────────────────────────────────────────────────────────────────────
// Ouverte, chacune dit comment elle se fait ; la copie hors de la machine montre son retard heure par heure et l'exercice ses derniers résultats, chacun avec
// la commande qui le relance.
const Commandes = ({ texte, codes }: { texte: string; codes: readonly string[] }) => <div className="c-sg-geste"><p>{texte}</p>{codes.map((c) => <Commande key={c} code={c} />)}</div>;
function LeRetard({ d }: { d: Donnees }) {
  const r = d.retards, seuil = d.seuils.horsMachineMin;
  if (d.situation.hors.regle === false) return null;
  if (!r.some((x) => x.plusLong !== null)) return <p>{phrase(`${G}.a.rien_lu`)}</p>;
  return (
    <figure className="c-sg-graphe">
      <figcaption>{titre(`${G}.a.retard_titre`)}</figcaption>
      <Barres valeurs={r.map((x) => x.plusLong)} haut={echelle(Math.max(seuil * 1.5, ...r.map((x) => x.plusLong ?? 0))).haut} seuil={{ valeur: seuil, texte: dire(`${G}.a.seuil`, { n: seuil }) }} hauteur={96}
        etiquette={dire(`${G}.a.retard_titre`)}
        bulle={(i) => { const x = r[i]; return { titre: heureDe(x?.heure ?? d.maintenant), lignes: [x?.plusLong == null ? { texte: dire(`${G}.a.bulle_rien`) } : { texte: dire(`${G}.a.bulle`), valeur: x.plusLong ? minutes(x.plusLong) : dire(`${G}.p.rien`) }] }; }}
        abscisses={[{ x: 0, texte: heureDe(r[0]?.heure ?? d.maintenant) }, { x: 0.5, texte: heureDe(r[12]?.heure ?? d.maintenant) }, { x: 1, texte: dire(`${G}.a.maintenant`) }]} />
    </figure>
  );
}
function LesExercices({ d }: { d: Donnees }) {
  if (!d.exercices.length) return null;
  return (
    <ul className="c-sg-exercices">
      {d.exercices.map((x) => (
        <li key={x.le}>
          <span className={`c-au-ou c-au-ou-${x.ok ? 'bon' : 'mal'}`}>{titre(x.ok ? `${G}.e.reussi` : `${G}.e.rate`)}</span> <span>{maj(quand(x.le, d.aujourdhui))}</span>{' '}
          <span>{[x.secondes != null ? enMinutes(x.secondes) : null, x.lignes != null ? selon(x.lignes, `${G}.b.total`, { lignes: entier(x.lignes) }) : null].filter(Boolean).join(', ') || '—'}</span>
        </li>
      ))}
    </ul>
  );
}
function LesCopies({ d }: { d: Donnees }) {
  const lignes = lesCopies(d), vues = lignes.filter((x) => x.etat !== 'ailleurs');
  const c = d.calendrier;
  const v: Record<IdCopie, Record<string, string | number>> = {
    sauvegarde: { heure: aTunis(c.sauvegarde), nuits: d.garde.nuits }, 'a-la-minute': { heure: aTunis(c.copieDeBase), jours: d.garde.jours }, 'hors-machine': { seuil: d.seuils.horsMachineMin },
    restauration: { jour: premierDuMois(d), heure: aTunis(c.exercice.heure), j: d.seuils.exerciceJ }, verrou: {}, secours: {},
  };
  const plus: Partial<Record<IdCopie, ReactNode>> = {
    'hors-machine': <><LeRetard d={d} /><Commandes texte={maj(dire(`${G}.a.geste`))} codes={d.commandes.copie} /></>,
    restauration: <><LesExercices d={d} /><Commandes texte={maj(dire(`${G}.e.geste`))} codes={d.commandes.exercice} /></>,
  };
  return (
    <section className="c-en-bloc c-vs-surveille c-sg-copies" aria-labelledby="sg-copies">
      <div className="c-en-tete">
        <h2 id="sg-copies">{titre(`${G}.l.titre`)}</h2>
        <p><b>{maj(vues.some((x) => x.etat !== 'nonmesure') ? dire(`${K}.pn.vont_bien`, { n: vues.filter((x) => x.etat === 'bon').length, total: vues.length }) : dire(`${K}.pn.rien_mesure`))}</b></p>
        <span className="c-vs-trente" aria-hidden="true">{maj(dire(`${K}.pn.trente`))}</span>
      </div>
      <ul>
        {lignes.map((x) => (
          <LigneSurveillee key={x.id} id={x.id} etat={x.etat} nom={x.nom} dit={x.dit} jours={d.briques.find((b) => b.id === x.id)?.jours}>
            <p>{phrase(`${G}.d.${x.id}`, v[x.id])}</p>{plus[x.id] ?? null}
          </LigneSurveillee>
        ))}
      </ul>
    </section>
  );
}

// ── Si un malheur arrive (06 § 4.1) ───────────────────────────────────────────────────────────────────────────────────
// Ce qu'on accepte de perdre et le temps pour revenir, écrits d'avance ; et en face une seule raison : ce qui le prouve, ou ce qui manque pour le prouver.
const FORME: Record<EtatPromesse, 'bon' | 'attend' | 'mal' | 'calme'> = { tenue: 'bon', a_prouver: 'attend', pas_tenue: 'mal', pas_encore: 'calme', inverifiable: 'calme' };
function Malheurs({ d }: { d: Donnees }) {
  const tenues = d.promesses.filter((p) => p.etat === 'tenue').length;
  return (
    <section className="c-en-bloc c-sg-malheurs" aria-labelledby="sg-malheurs">
      <div className="c-en-tete"><h2 id="sg-malheurs">{titre(`${G}.m.titre`)}</h2><p>{maj(selon(tenues, `${G}.m.tenues`, { total: d.promesses.length }))}</p></div>
      <p className="c-sg-note">{phrase(`${G}.m.sous`)}</p>
      <table>
        <thead><tr><th scope="col">{titre(`${G}.p.col.si`)}</th><th scope="col">{titre(`${G}.p.col.perte`)}</th><th scope="col">{titre(`${G}.p.col.retour`)}</th><th scope="col">{titre(`${G}.m.ou`)}</th></tr></thead>
        <tbody>
          {d.promesses.map((p) => (
            <tr key={p.id} data-promesse={p.id} data-etat={p.etat}>
              <th scope="row"><b>{titre(`${G}.p.${p.id}.si`)}</b> <small>{phrase(`${G}.p.${p.id}.exemple`)}</small></th>
              <td className="c-num" data-col={titre(`${G}.p.col.perte`)}>{maj(promise(p.perte))}</td>
              <td className="c-num" data-col={titre(`${G}.p.col.retour`)}>{maj(promise(p.retour))}</td>
              <td className="c-sg-ou"><span className={`c-au-ou c-au-ou-${FORME[p.etat]}`}>{titre(`${G}.p.etat.${p.etat}`)}</span> <span>{raisonDe(p, d)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// ── Nuit par nuit ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Celles où quelque chose a manqué, puis toutes d'un geste.
function Marque({ r, quoi }: { r: Resultat | null; quoi: string }) {
  if (!r) return <span className="c-sous">—</span>;
  return (
    <span className={`c-sg-marque c-ton-${r.ok ? 'bon' : 'grave'}`}>
      <Icone nom={r.ok ? 'ok' : 'croix'} taille={14} /><span className="c-num">{heureDe(r.le)}</span><span className="c-cache">{dire(r.ok ? `${G}.n.reussie` : `${G}.n.ratee`, { quoi })}</span>
    </span>
  );
}
const COLONNES = ['nuit', 'sauvegarde', 'lignes', 'copie', 'hors', 'exercice'] as const;
function Nuits({ d }: { d: Donnees }) {
  const [toutes, setToutes] = useState(false);
  const manquees = nuitsManquees(d.nuits), col = (c: typeof COLONNES[number]) => titre(`${G}.n.col.${c}`);
  return (
    <section className="c-en-bloc c-sg-nuits" aria-labelledby="sg-nuits">
      <div className="c-en-tete"><h2 id="sg-nuits">{titre(`${G}.n.titre`)}</h2><p>{maj(dire(`${K}.pn.trente`))}</p></div>
      {manquees.length ? <ul>{manquees.map((n) => <li key={n.jour} className="c-sg-manquee"><span className="c-au-ou c-au-ou-mal">{n.nom}</span> <span>{n.dit}</span></li>)}</ul> : null}
      <p className="c-vs-suite">
        <span>{d.nuits.length ? nuitsEnMots(d.nuitsComptees) : phrase(`${G}.n.aucune`)}</span>
        {d.nuits.length ? <button type="button" className="c-lien-bouton" aria-expanded={toutes} onClick={() => setToutes(!toutes)}>{toutes ? titre(`${G}.n.cacher`) : maj(selon(d.nuits.length, `${G}.n.voir`))}</button> : null}
      </p>
      {toutes ? (
        <div className="c-defile" tabIndex={0} role="region" aria-labelledby="sg-nuits">
          <table className="c-table c-sg-table">
            <thead><tr>{COLONNES.map((c) => <th key={c} scope="col" className={c === 'lignes' ? 'c-droite' : undefined}>{col(c)}</th>)}</tr></thead>
            <tbody>
              {d.nuits.map((n) => (
                <tr key={n.jour}>
                  <th scope="row" className="c-num">{jourCourt(n.jour)}</th>
                  <td><Marque r={n.sauvegarde} quoi={dire(`${G}.n.col.sauvegarde`)} /></td>
                  <td className="c-droite c-num">{n.sauvegarde?.ok && n.sauvegarde.lignes != null ? entier(n.sauvegarde.lignes) : '—'}</td>
                  <td><Marque r={n.copieDeBase} quoi={dire(`${G}.n.col.copie`)} /></td>
                  <td>{n.hors === 'arrivee' && n.horsMachine ? <Marque r={n.horsMachine} quoi={dire(`${G}.n.col.hors`)} /> : <span className={`c-sg-hors-${n.hors}`}>{titre(`${G}.n.hors.${n.hors}`)}</span>}</td>
                  <td><Marque r={n.restauration} quoi={dire(`${G}.n.col.exercice`)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

// ── Remettre une entreprise ───────────────────────────────────────────────────────────────────────────────────────────
// Leur nombre pour tous ; leur détail nomme le client : la direction seule (03 § 5).
function Remises({ d, preparer }: { d: Donnees; preparer: () => void }) {
  const r = d.remises;
  return (
    <section className="c-en-bloc c-sg-remises" aria-labelledby="sg-remises">
      <div className="c-en-tete"><h2 id="sg-remises">{titre(`${G}.r.titre`)}</h2>{d.role === 'direction' ? <Bouton petit icone="retour" onClick={preparer}>{titre(`${G}.r.preparer`)}</Bouton> : null}</div>
      <p className="c-sg-note">{phrase(`${G}.r.sous`)}</p>
      {r?.length ? (
        <ul>
          {r.map((x) => (
            <li key={`${x.le}-${x.entreprise}`} className="c-sg-remise">
              <time dateTime={x.le}>{maj(quand(x.le, d.aujourdhui))}</time>
              <div>
                <a href={`#/clients/${x.entreprise}`} data-donnee>{x.nom}</a>
                <p data-donnee>{x.motif}</p>
                <p className="c-sg-remise-sous">{remiseEnMots(x)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="c-sg-note">{r === null && d.remisesFaites.n ? maj(selon(d.remisesFaites.n, `${G}.r.technique`, { quand: quand(d.remisesFaites.derniere, d.aujourdhui) })) : phrase(`${G}.r.aucune`)}</p>}
    </section>
  );
}

// ── À côté : jusqu'où on sait revenir, le calendrier, la base ─────────────────────────────────────────────────────────────
function Cote({ d }: { d: Donnees }) {
  const c = d.calendrier, l = lignesEnMots(d.lignes);
  return (
    <>
      <section className="c-au-carte c-sg-revenir" aria-labelledby="sg-revenir">
        <div className="c-au-carte-tete"><h2 id="sg-revenir">{titre(`${G}.v.titre`)}</h2></div>
        {d.pointLePlusAncien ? <><p className="c-vs-version"><b>{maj(quand(d.pointLePlusAncien, d.aujourdhui))}</b></p><p>{phrase(`${G}.v.sous`)}</p></> : <p>{phrase(`${G}.a.plus_ancien_aucun`)}</p>}
        <p className="c-au-note">{phrase(`${G}.v.garde`, d.garde)}</p>
      </section>
      <section className="c-au-carte c-sg-calendrier" aria-labelledby="sg-calendrier">
        <div className="c-au-carte-tete"><h2 id="sg-calendrier">{titre(`${G}.cal.titre`)}</h2></div>
        <dl>
          <div><dt>{titre(`${G}.cal.sauvegarde`)}</dt><dd>{maj(dire(`${G}.cal.nuit`, { heure: aTunis(c.sauvegarde) }))}</dd></div>
          <div><dt>{titre(`${G}.cal.copie`)}</dt><dd>{maj(dire(`${G}.cal.nuit`, { heure: aTunis(c.copieDeBase) }))}</dd></div>
          <div><dt>{titre(`${G}.cal.exercice`)}</dt><dd>{maj(dire(`${G}.cal.mois`, { jour: premierDuMois(d), heure: aTunis(c.exercice.heure) }))}</dd></div>
        </dl>
      </section>
      {l ? (
        <section className="c-au-carte c-sg-base" aria-labelledby="sg-base">
          <div className="c-au-carte-tete"><h2 id="sg-base">{titre(`${G}.b.titre`)}</h2><b className="c-num">{l.total}</b></div>
          <Barres valeurs={d.lignes.map((x) => x.lignes)} haut={echelle(Math.max(1, ...d.lignes.map((x) => x.lignes))).haut} seuil={null} hauteur={72} etiquette={dire(`${G}.n.lignes_titre`)}
            bulle={(i) => ({ titre: jourCourt(d.lignes[i]?.jour), lignes: [{ texte: dire(`${G}.n.lignes_bulle`), valeur: entier(d.lignes[i]?.lignes ?? 0) }] })}
            abscisses={[{ x: 0, texte: jourMois(d.lignes[0]?.jour) }, { x: 1, texte: jourMois(d.lignes.at(-1)?.jour) }]} />
          <p>{l.dit}</p>
          {l.baisse ? <p className="c-sg-creux">{l.baisse}</p> : null}
        </section>
      ) : null}
    </>
  );
}

// ── Préparer une remise : la console compose l'essai puis la remise ─────────────────────────────────────────────────
type Client = { id: string; raisonSociale: string };
function FenetreRemise({ d, fermer, fait }: { d: Donnees; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [q, setQ] = useState('');
  const [trouves, setTrouves] = useState<Client[] | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [minute, setMinute] = useState('');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<{ texte: string; champ: string | null } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [commandes, setCommandes] = useState<{ essai: string; remise: string } | null>(null);
  // Chercher un client : par son nom ou son matricule, les huit premiers.
  useEffect(() => {
    if (client || q.trim().length < 2) { setTrouves(null); return undefined; }
    let fini = false;
    const t = setTimeout(() => {
      void api('GET', `/console/entreprises?q=${encodeURIComponent(q.trim())}&limite=8`).then((r) => {
        if (fini || !r || r.statut !== 200) return;
        const l = (r.corps as { lignes?: { id: string; raisonSociale: string }[] }).lignes ?? [];
        setTrouves(l.map((x) => ({ id: x.id, raisonSociale: x.raisonSociale })));
      }).catch(() => undefined);
    }, 250);
    return () => { fini = true; clearTimeout(t); };
  }, [q, client, api]);
  // Le client choisi, la liste se ferme et le curseur va à la case suivante : la minute (rien ne bouge sous la souris).
  const choisir = (c: Client) => {
    setClient(c); setRefus(null);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.c-dialogue input[name="minute"]')?.focus());
  };
  const envoyer = () => {
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/service/remise', { entreprise: client?.id ?? '', minute: minute.trim(), motif: motif.trim() });
        if (!r) return;
        if (r.statut === 201) { setCommandes(r.corps as { essai: string; remise: string }); toast(phrase(`${G}.r.preparee_toast`)); return; }
        setRefus({ texte: refusDe(r), champ: typeof r.corps.champ === 'string' ? r.corps.champ : null });
      } catch (x) { setRefus({ texte: panneDe(x), champ: null }); } finally { setOccupe(false); }
    })();
  };
  if (commandes) {
    return (
      <Dialogue titre={titre(`${G}.r.f.composees`)} pour={client?.raisonSociale} fermer={fait}
        pied={<Bouton ton="principal" onClick={fait}>{titre('console.ecran.fermer')}</Bouton>}>
        <ol className="c-sg-etapes">
          <li><b>{titre(`${G}.r.f.etape_essai`)}</b><span>{phrase(`${G}.r.f.etape_essai_sous`)}</span><Commande code={commandes.essai} /></li>
          <li><b>{titre(`${G}.r.f.etape_remise`)}</b><span>{phrase(`${G}.r.f.etape_remise_sous`)}</span><Commande code={commandes.remise} /></li>
        </ol>
        <p className="c-al-qui">{phrase(`${G}.r.f.journal`)}</p>
      </Dialogue>
    );
  }
  const faute = (c: string) => refus?.champ === c;
  return (
    <Dialogue titre={titre(`${G}.r.f.titre`)} sous={phrase(`${G}.r.f.sous`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${G}.r.f.composer`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre(`${A_CE_QUI_VA}`)}</span>
        <ul>
          <li>{phrase(`${G}.r.f.p1`)}</li>
          <li>{phrase(`${G}.r.f.p2`)}</li>
          <li>{phrase(`${G}.r.f.p3`, { quand: d.pointLePlusAncien ? quand(d.pointLePlusAncien, d.aujourdhui) : '—' })}</li>
        </ul>
      </div>
      {client ? (
        <div className="c-champ">
          <span className="c-champ-libelle">{titre(`${G}.r.f.client`)}</span>
          <div className="c-sg-client"><b data-donnee>{client.raisonSociale}</b><Bouton petit ton="discret" onClick={() => { setClient(null); setRefus(null); }}>{titre(`${G}.r.f.changer`)}</Bouton></div>
        </div>
      ) : (
        <div className="c-champ">
          <Champ libelle={titre(`${G}.r.f.client`)} aide={phrase(`${G}.r.f.client_aide`)} valeur={q} changer={(v) => { setQ(v); setRefus(null); }} faute={faute('entreprise')} premier />
          {trouves ? (trouves.length ? (
            <ul className="c-sg-trouves" aria-label={dire(`${G}.r.f.trouves`)}>
              {trouves.map((c) => <li key={c.id}><button type="button" onClick={() => choisir(c)} data-donnee>{c.raisonSociale}</button></li>)}
            </ul>
          ) : <p className="c-sous">{phrase(`${G}.r.f.aucun_client`)}</p>) : null}
        </div>
      )}
      <Champ libelle={titre(`${G}.r.f.minute`)} aide={phrase(`${G}.r.f.minute_aide`)} valeur={minute} changer={(v) => { setMinute(v); setRefus(null); }}
        faute={faute('minute')} placeholder="2026-10-12 14:03" inputMode="numeric" nom="minute" />
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${G}.r.f.motif_aide`)} valeur={motif} changer={(v) => { setMotif(v); setRefus(null); }} faute={faute('motif')} />
      <p className="c-al-qui">{phrase(`${G}.r.f.qui`, { nom: moi.nom })}</p>
      {refus ? <Alerte ton="danger">{refus.texte}</Alerte> : null}
    </Dialogue>
  );
}
const A_CE_QUI_VA = `${K}.al.geste.ce_qui_va`;

// ── L'écran ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Sauvegardes() {
  const [l, relire] = useLecture<Donnees>('/console/service/sauvegardes', 'service-sauvegardes');
  useRelireTantQueRegarde(relire);
  const [remise, setRemise] = useState(false);
  const d = l.etat === 'lu' ? l.donnees : null, etat = d ? etatDesCopies(d, lesCopies(d)) : null;
  return (
    <div className="c-au c-vs c-sg">
      <section className="c-au-fil">
        <EnteteService vue="sauvegardes" d={d} relire={relire} occupe={l.etat === 'lu' && l.enCours} dit={etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span> <span>{etat.suite}</span></p> : null} />
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d ? <><LesCopies d={d} /><Malheurs d={d} /><Nuits d={d} /><Remises d={d} preparer={() => setRemise(true)} /></> : null}
      </section>
      <aside className="c-au-cote">{d ? <Cote d={d} /> : null}</aside>
      {remise && d ? <FenetreRemise d={d} fermer={() => setRemise(false)} fait={() => { setRemise(false); relire(); }} /> : null}
    </div>
  );
}
