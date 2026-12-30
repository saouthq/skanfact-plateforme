// « Incidents et alertes », en une page (docs/console.md § 1.390.489 ; le dessin du 25/12/2026 ; serveur/console/incidents.ts et alertes.ts). Une panne prend
// toute la page : ce qu'il faut faire à gauche, ce que lisent les clients et le fil au milieu, qui est touché et tout le service à droite. Rien en
// cours : la page le dit, et montre ce qui reste à tenir. À côté, trois vues : ce qui s'est passé, la page d'état et les maintenances, se préparer.
// Les règles tiennent : une alerte se lève quand la veille ne voit plus le problème, jamais à la main ; une gravité monte, elle ne descend pas ;
// rien n'est vert sans mesure ; un seul bouton principal, l'étape suivante.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { poserAdresse } from '../adresses.ts';
import { relireLePouls } from '../Cadre.tsx';
import { FICHES_A_DECIDER, TEMPS } from '../carnet.ts';
import { panneDe, refusDe, useApi, useLecture } from '../contexte.ts';
import { Bande } from '../graphes.tsx';
import { dire, phrase, pourUnChamp, selon, titre, typo } from '../langue.ts';
import { entier, minutes, pourCent } from '../nombres.ts';
import {
  enBref, ficheDeLaRegle, filDeLAlerte, filDeLIncident, FILTRES_PASSES, finies, garde, joursDuFil, passees, prochainTemps, sujetChoisi, sujets,
  type AlerteEnCours, type FiltrePasses, type Incident, type LigneFil, type LignePassee, type Sujet,
} from '../panne.ts';
import { aQuelleHeure, heureDe, ilYA, jourDe, jourProche, jusqua, quand } from '../temps.ts';
import { Alerte, Bouton, Dialogue, Icone, maj, Puce, toast, Vide } from '../ui.tsx';
import { Commande, FenetreGeste, nomRegle, QuiEstPrevenu, ReglesDeLaVeille, Rythme, useHauteurGardee, type Donnees as DonneesAlertes, type Geste as GesteAlerte } from './Alertes.tsx';
import {
  ecrireEnCours, ExerciceEnCours, Exercices, Fenetre, Fermee, fermeture, Fiches, lireEnCours, Maintenances, PageDEtat, Prevenir, PuceGravite, Regles, Suites, useEnvoi,
  type Donnees as DonneesIncidents, type EnCours, type Geste,
} from './Incidents.tsx';
import { casesDesJours, EnteteService, enTitre, useRelireTantQueRegarde, type Brique } from './Service.tsx';
import { FenetrePause, FenetreReprendrePause } from './Travaux.tsx';

const K = 'console.ecran.service';
const P = `${K}.pn`;
const A = `${K}.al`;
const I = `${K}.in`;
const PAGE = '#/service/incidents';

const VUES = ['moment', 'passes', 'etat', 'preparer'] as const;
type Vue = (typeof VUES)[number];
type Faire = (g: Geste) => void;
type FaireAlerte = (g: GesteAlerte) => void;
// Les gestes de cette page seule : suivre une fiche, mettre les envois à la TTN en pause, les reprendre.
type GestePage = { sorte: 'suivre'; i: Incident } | { sorte: 'pause'; i: Incident; heures: number } | { sorte: 'reprendre' };

const depuisMin = (debut: string, maintenant: string) => Math.max(0, Math.round((Date.parse(maintenant) - Date.parse(debut)) / 60_000));

// ── Les vues, et le geste qu'on doit trouver sans chercher ─────────────────────────────────────────────────────────────
function Barre({ vue, ouvrir }: { vue: Vue; ouvrir: () => void }) {
  const zone = useRef<HTMLElement>(null);
  // Au téléphone, les vues tiennent sur une rangée qui défile : celle qu'on lit s'y amène.
  useEffect(() => {
    const n = requestAnimationFrame(() => zone.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
    return () => cancelAnimationFrame(n);
  }, [vue]);
  return (
    <div className="c-pn-barre">
      <nav ref={zone} className="c-onglets c-pn-vues" aria-label={titre(`${P}.vues`)}>
        {VUES.map((v) => <a key={v} href={v === 'moment' ? PAGE : `${PAGE}?vue=${v}`} aria-current={vue === v ? 'page' : undefined}>{titre(`${P}.vue.${v}`)}</a>)}
      </nav>
      {/* Au téléphone, il n'est plus qu'un « + » au bout de la rangée : ce qui se passe reste en haut de l'écran. */}
      <Bouton petit icone="plus" etiquette={titre(`${I}.ouvrir`)} onClick={ouvrir}><span>{titre(`${I}.ouvrir`)}</span></Bouton>
    </div>
  );
}

// ── Plusieurs choses à la fois : une rangée, un clic change de sujet ───────────────────────────────────────────────────
const tonDe = (s: Sujet) => (s.sorte === 'incident' ? s.i.gravite === 'mineur' ? 'attend' : 'mal' : s.a.grave ? 'mal' : 'attend');
function RangeeDesSujets({ tous, ici, maintenant }: { tous: Sujet[]; ici: Sujet; maintenant: string }) {
  if (tous.length < 2) return null;
  return (
    <nav className="c-pn-sujets" aria-label={titre(`${P}.sujets`)}>
      {tous.map((s) => (
        <a key={s.id} href={`${PAGE}?sujet=${s.id}`} data-sujet={s.sorte} aria-current={s.id === ici.id ? 'true' : undefined}>
          <span className={`c-au-ou c-au-ou-${tonDe(s)}`}>{maj(dire(`${P}.sujet.${s.sorte}`))}</span>
          <b data-donnee>{enTitre(s.sorte === 'incident' ? s.i.titre : s.a.titre)}</b>
          <span className="c-sous">{minutes(depuisMin(s.sorte === 'incident' ? s.i.ouvertLe : s.a.debut, maintenant))}</span>
        </a>
      ))}
    </nav>
  );
}

// ── Le bandeau : ce qui se passe, depuis quand, et les deux gestes qui comptent ────────────────────────────────────────
function Bandeau({ ton, nom, children, gestes }: { ton: 'mineur' | 'majeur' | 'critique'; nom: string; children: ReactNode; gestes: ReactNode }) {
  return (
    <section className={`c-pn-bandeau c-pn-bandeau-${ton}`} aria-labelledby="pn-titre">
      <span className="c-pn-bandeau-icone" aria-hidden="true"><Icone nom="alerte" taille={22} /></span>
      <div className="c-pn-bandeau-texte"><h2 id="pn-titre" data-donnee>{nom}</h2><p>{children}</p></div>
      <div className="c-pn-bandeau-gestes">{gestes}</div>
    </section>
  );
}
function BandeauIncident({ i, d, faire, principal }: { i: Incident; d: DonneesIncidents; faire: Faire; principal: boolean }) {
  const n = depuisMin(i.ouvertLe, d.maintenant);
  return (
    <Bandeau ton={i.gravite} nom={maj(i.titre)} gestes={<>
      <Bouton onClick={() => faire({ sorte: 'clore', i })}>{titre(`${P}.clore`)}</Bouton>
      <Bouton ton={principal ? 'principal' : 'secondaire'} icone="annonce" onClick={() => faire({ sorte: 'point', i, public: true })}>{titre(`${P}.dire`)}</Bouton>
    </>}>
      <PuceGravite g={i.gravite} /> <span className="c-mono" data-donnee>{i.ref}</span>{' '}
      <span>{maj(dire(n < 1 ? `${P}.ouvert_instant` : `${P}.ouvert`, { quand: aQuelleHeure(i.ouvertLe, d.aujourdhui), nom: i.ouvertPar, duree: minutes(n) }))}</span>
    </Bandeau>
  );
}
function BandeauAlerte({ a, d, faire, principal }: { a: AlerteEnCours; d: DonneesAlertes; faire: FaireAlerte; principal: boolean }) {
  const prise = a.prise ? (a.prise.moi ? dire(`${P}.prise_moi`) : dire(`${P}.prise_par`, { nom: a.prise.par })) : dire(`${P}.prise_personne`);
  const { regle, sourdine } = a;
  return (
    <Bandeau ton={a.grave ? 'majeur' : 'mineur'} nom={enTitre(a.titre)} gestes={<>
      {regle && sourdine ? <Bouton icone="cloche" onClick={() => faire({ sorte: 'lever', regle, sourdine })}>{titre(`${A}.lever`)}</Bouton>
        : regle ? <Bouton icone="sourdine" onClick={() => faire({ sorte: 'sourdine', regle, grave: a.grave })}>{titre(`${A}.sourdine`)}</Bouton> : null}
      {!a.prise ? <Bouton ton={principal ? 'principal' : 'secondaire'} icone="personne" onClick={() => faire({ sorte: 'prendre', a })}>{titre(`${A}.prendre`)}</Bouton>
        : !a.prise.moi ? <Bouton icone="personne" onClick={() => faire({ sorte: 'prendre', a })}>{titre(`${A}.reprendre`)}</Bouton> : null}
    </>}>
      <Puce ton={a.grave ? 'urgent' : 'en_retard'}>{dire(`${K}.${a.grave ? 'grave' : 'a_regarder'}`)}</Puce>{' '}
      <span>{maj(dire(`${P}.depuis`, { quand: aQuelleHeure(a.debut, d.aujourdhui), duree: minutes(depuisMin(a.debut, d.maintenant)) }))}</span>{' '}
      <span className={a.prise ? 'c-pn-prise' : 'c-pn-libre'}>{maj(prise)}</span>
      {sourdine ? <> <span>{maj(dire(`${A}.regles.sourdine`, { jusqua: jusqua(sourdine.fin, d.aujourdhui) }))}</span></> : null}
    </Bandeau>
  );
}

// ── Que faire : les quatre temps de la fiche, ou les étapes de l'alerte ────────────────────────────────────────────────
function Colonne({ classe, id, nom, droite, children }: { classe: string; id: string; nom: string; droite?: ReactNode; children: ReactNode }) {
  return (
    <section className={classe} aria-labelledby={id}>
      <div className="c-fc-bloc-tete"><h3 id={id}>{nom}</h3>{droite}</div>
      {children}
    </section>
  );
}
function QueFaire({ i, d, faire, page, fait }: { i: Incident; d: DonneesIncidents; faire: Faire; page: (g: GestePage) => void; fait: () => void }) {
  const api = useApi();
  const [occupe, setOccupe] = useState<number | null>(null);
  const { fiche } = i;
  const cocher = (temps: number, oui: boolean) => {
    void (async () => {
      setOccupe(temps);
      try {
        const r = await api('POST', `/console/service/incidents/${i.id}/temps`, { temps, fait: oui });
        if (!r) return;
        if (r.statut === 201) fait(); else toast(refusDe(r), true);
      } catch (x) { toast(panneDe(x), true); } finally { setOccupe(null); }
    })();
  };
  if (!fiche) {
    return (
      <Colonne classe="c-pn-faire" id="pn-faire" nom={titre(`${A}.que_faire`)}>
        <p className="c-fc-note">{phrase(`${P}.sans_fiche`)}</p>
        <Bouton petit icone="note" onClick={() => page({ sorte: 'suivre', i })}>{titre(`${P}.choisir_fiche`)}</Bouton>
      </Colonne>
    );
  }
  const suivant = prochainTemps(i.temps);
  // Un temps coché se rouvre ; « Dire », fait en publiant, se défait en retirant le message.
  const coche = (n: number) => i.points.filter((p) => p.temps === n && p.fiche === fiche).at(-1)?.fait === true;
  const { ttn } = d;
  return (
    <Colonne classe="c-pn-faire" id="pn-faire" nom={titre(`${A}.que_faire`)} droite={<span className="c-pn-droite">{dire(`${P}.faits`, { n: i.temps.filter(Boolean).length, total: TEMPS.length })}</span>}>
      <p className="c-pn-fiche">{phrase(`${P}.selon`, { fiche: dire(`${I}.fiche.${fiche}.nom`) })}</p>
      <ol className="c-pn-pas">
        {TEMPS.map((t, k) => {
          const n = k + 1, x = i.temps[k] ?? null, ici = k === suivant;
          return (
            <li key={t} data-temps={n} className={x ? 'c-pn-pas-fait' : ici ? 'c-pn-pas-ici' : undefined} aria-current={ici ? 'step' : undefined}>
              <span className="c-pn-n" aria-hidden="true">{x ? <Icone nom="ok" taille={14} /> : n}</span>
              <div>
                <h4>{titre(`${P}.temps.${n}`)}</h4>
                {x ? (
                  <p>{maj(dire(coche(n) ? `${P}.fait` : `${P}.publie`, { nom: x.par, quand: aQuelleHeure(x.le, d.aujourdhui) }))}
                    {coche(n) ? <> <button type="button" className="c-fc-lien" disabled={occupe !== null} aria-label={titre(`${P}.rouvrir_de`, { temps: dire(`${P}.temps.${n}`) })} onClick={() => cocher(n, false)}>{titre(`${P}.rouvrir`)}</button></> : null}</p>
                ) : <p>{phrase(`${I}.fiche.${fiche}.${t}`)}</p>}
                {/* La TTN ne répond plus : arrêter d'essayer pour rien, le temps qu'on choisit. Rien ne se perd, tout repart à la fin. */}
                {t === 'contenir' && fiche === 'partenaire' && ttn ? (
                  ttn.pause ? (
                    <p className="c-pn-pause">{maj(dire(`${P}.en_pause`, { jusqua: jusqua(ttn.pause.jusquAu, d.aujourdhui) }))}{' '}
                      <button type="button" className="c-fc-lien" onClick={() => page({ sorte: 'reprendre' })}>{titre(`${P}.reprendre`)}</button></p>
                  ) : !x ? (
                    <div className="c-pn-pauses" role="group" aria-label={titre(`${P}.mettre_en_pause`)}>
                      <span>{titre(`${P}.mettre_en_pause`)}</span>
                      {ttn.durees.map((h) => <Bouton key={h} petit onClick={() => page({ sorte: 'pause', i, heures: h })}>{titre(h === 24 ? `${K}.tr.pz.un_jour` : h === 1 ? `${K}.tr.pz.une_heure` : `${K}.tr.pz.heures`, { n: h })}</Bouton>)}
                    </div>
                  ) : null
                ) : null}
                {x ? null : n < TEMPS.length ? <Bouton petit ton={ici ? 'secondaire' : 'discret'} occupe={occupe === n} desactive={occupe !== null} etiquette={titre(`${P}.est_fait_de`, { temps: dire(`${P}.temps.${n}`) })} onClick={() => cocher(n, true)}>{titre(`${P}.est_fait`)}</Bouton>
                  : <p className="c-fc-petit">{phrase(`${P}.en_cloturant`)}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="c-pn-liens">
        <button type="button" className="c-fc-lien" onClick={() => faire({ sorte: 'fiche', f: fiche })}>{titre(`${P}.lire_fiche`)}</button>
        <button type="button" className="c-fc-lien" onClick={() => page({ sorte: 'suivre', i })}>{titre(`${P}.autre_fiche`)}</button>
      </div>
    </Colonne>
  );
}
function QueFaireAlerte({ a, faire }: { a: AlerteEnCours; faire: Faire }) {
  const fiche = ficheDeLaRegle(a.regle);
  const nom = enTitre(a.titre);
  return (
    <Colonne classe="c-pn-faire" id="pn-faire" nom={titre(`${A}.que_faire`)}>
      <ol className="c-al-etapes">
        {a.etapes.map((e, k) => (
          <li key={k}>
            <span className="c-al-n c-num" aria-hidden="true">{k + 1}</span>
            <div className="c-al-etape"><p data-donnee>{maj(typo(e.texte))}</p>{e.code ? <Commande code={e.code} serre /> : null}</div>
          </li>
        ))}
      </ol>
      <p className="c-al-note"><Icone nom="info" taille={16} /><span>{phrase(`${A}.seule`)}</span></p>
      {/* Une alerte n'est pas un incident tant que personne n'en souffre ; dès que des clients le sentent, il s'ouvre d'ici, déjà rempli. */}
      <div className="c-pn-aussi">
        <p>{fiche ? phrase(`${P}.si_senti`, { fiche: dire(`${I}.fiche.${fiche}.nom`) }) : phrase(`${P}.si_senti_sans`)}</p>
        <div className="c-boutons-ligne">
          <Bouton petit icone="plus" onClick={() => faire({ sorte: 'ouvrir', fiche, titre: pourUnChamp(nom), gravite: a.grave ? 'majeur' : 'mineur', motif: pourUnChamp(phrase(`${P}.motif_alerte`, { alerte: nom })) })}>{titre(`${P}.ouvrir_avec`)}</Bouton>
          {fiche ? <Bouton petit ton="discret" onClick={() => faire({ sorte: 'fiche', f: fiche })}>{titre(`${P}.lire_fiche`)}</Bouton> : null}
        </div>
      </div>
    </Colonne>
  );
}

// ── Ce que lisent les clients, et le fil ───────────────────────────────────────────────────────────────────────────────
function CeQuIlsLisent({ i, d, faire }: { i: Incident; d: DonneesIncidents; faire: Faire }) {
  const attend = !!i.public && !!i.publicLe && !!d.page && Date.parse(i.publicLe) > Date.parse(d.page.le);
  return (
    <Colonne classe="c-pn-lisent" id="pn-lisent" nom={titre(`${P}.lisent`)}
      droite={i.public ? <span className="c-pn-droite">{maj(dire(`${P}.publie_depuis`, { quand: aQuelleHeure(i.publicLe ?? i.ouvertLe, d.aujourdhui) }))}</span> : undefined}>
      {i.public ? (
        <>
          <div className="c-pn-annonce"><Icone nom="annonce" taille={18} /><div><b>{titre(`${I}.page.incident_${i.gravite}`)}</b><p data-donnee>{i.public}</p></div></div>
          {attend ? <p className="c-fc-note">{phrase(`${I}.page.attend`)}</p> : null}
          <div className="c-pn-liens">
            <button type="button" className="c-fc-lien" onClick={() => faire({ sorte: 'point', i, public: true })}>{titre(`${I}.ouvert.changer_public`)}</button>
            <button type="button" className="c-fc-lien" onClick={() => faire({ sorte: 'retirer', i })}>{titre(`${I}.retirer.ouvrir`)}</button>
            <a className="c-fc-lien" href="/etat" target="_blank" rel="noopener">{titre(`${P}.voir_page`)}</a>
          </div>
        </>
      ) : <p className="c-fc-note">{phrase(`${P}.rien_dit`)}</p>}
    </Colonne>
  );
}
// D'une alerte : ce que la règle protège, et si c'est la première fois. Ce qui revient ne se traite pas comme ce qui arrive.
function EnJeu({ regle, fois }: { regle: string; fois: number }) {
  return (
    <Colonne classe="c-pn-lisent" id="pn-enjeu" nom={titre(`${P}.enjeu`)}
      droite={fois ? <a href={`${PAGE}?vue=passes&regle=${regle}`}>{maj(selon(fois, `${P}.deja`))}</a> : <span className="c-pn-droite">{maj(selon(0, `${P}.deja`))}</span>}>
      <p>{phrase(`${K}.regle.${regle}.enjeu`)}</p>
    </Colonne>
  );
}
function Ajouter({ i, fait }: { i: Incident; fait: () => void }) {
  const id = useId();
  const champ = useRef<HTMLInputElement>(null);
  const [texte, setTexte] = useState('');
  const e = useEnvoi(() => { setTexte(''); champ.current?.focus(); fait(); });
  const envoyer = () => {
    if (texte.trim().length < 3) { e.refuser(phrase(`${I}.point.court`), 'texte'); champ.current?.focus(); return; }
    e.envoyer(`/console/service/incidents/${i.id}/points`, { texte: texte.trim(), public: false, gravite: null }, phrase(`${I}.point.fait`));
  };
  return (
    <form className="c-pn-ajouter" onSubmit={(x) => { x.preventDefault(); if (!e.occupe) envoyer(); }}>
      <div className={`c-champ${e.refus ? ' c-champ-faute' : ''}`}>
        <label className="c-cache" htmlFor={id}>{titre(`${I}.point.texte`)}</label>
        <input ref={champ} id={id} type="text" value={texte} maxLength={1000} placeholder={titre(`${P}.ajouter_ici`)} aria-invalid={e.refus ? true : undefined}
          onChange={(x) => { setTexte(x.target.value); e.setRefus(null); }} />
      </div>
      <Bouton type="submit" occupe={e.occupe}>{titre(`${P}.ajouter`)}</Bouton>
      {e.refus ? <p className="c-hi-refus" role="alert">{e.refus}</p> : null}
    </form>
  );
}
function UneLigne({ x }: { x: LigneFil }) {
  return (
    <li className={`c-hi-fait${x.futur ? ' c-pn-futur' : ''}`}>
      <time dateTime={x.le} data-donnee>{heureDe(x.le)}</time>
      <span className={`c-hi-icone c-hi-${x.ton}`} aria-hidden="true"><Icone nom={x.icone} taille={15} /></span>
      <div className="c-hi-dit">
        <p>{x.qui ? <><b data-donnee>{x.qui}</b> {x.dit}</> : <b>{maj(x.dit)}</b>}</p>
        {x.mots ? <p className="c-pn-mots" data-donnee>{x.mots}</p> : null}
        {x.sous ? <p className="c-hi-sous">{x.sous}</p> : null}
        {x.canaux ? <p className="c-al-canaux">{x.canaux.map((c) => <span key={c.texte} className={`c-al-canal c-al-canal-${c.etat}`}>{maj(c.texte)}</span>)}</p> : null}
      </div>
    </li>
  );
}
function LeFil({ lignes, aujourdhui, children }: { lignes: LigneFil[]; aujourdhui: string; children?: ReactNode }) {
  return (
    <Colonne classe="c-pn-fil" id="pn-fil" nom={titre(`${P}.fil`)}>
      {children}
      {joursDuFil(lignes, aujourdhui).map((j) => (
        <div key={j.cle} className="c-hi-jour">
          {j.nom ? <h4 {...(j.donnee ? { 'data-donnee': '' } : {})}>{j.nom}</h4> : null}
          <ol>{j.lignes.map((x) => <UneLigne key={x.cle} x={x} />)}</ol>
        </div>
      ))}
    </Colonne>
  );
}

// ── À côté : qui est touché, tout le service, les trente derniers jours, qui est prévenu ───────────────────────────────
function QuiEstTouche({ i, d, faire }: { i: Incident; d: DonneesIncidents; faire: Faire }) {
  const { ttn } = d;
  const file = ttn && (i.fiche === 'partenaire' || ttn.n > 0) ? ttn : null;
  return (
    <Colonne classe="c-fc-bloc c-pn-touche" id="pn-touche" nom={titre(`${P}.touche`)}>
      <dl className="c-pn-chiffres-2">
        <div><dt>{selon(i.demandes.n, `${P}.demandes`)}{i.demandes.n ? <small>{selon(i.demandes.ouvertes, `${I}.demandes.ouvertes`)}</small> : null}</dt><dd>{entier(i.demandes.n)}</dd></div>
        {file ? <div><dt>{selon(file.n, `${P}.factures`)}{file.n && file.depuis ? <small>{selon(file.entreprises, `${P}.de_entreprises`)}, {dire(`${P}.la_plus_vieille`, { quand: aQuelleHeure(file.depuis, d.aujourdhui) })}</small> : null}</dt><dd>{entier(file.n)}</dd></div> : null}
      </dl>
      <Prevenir cible={{ id: i.id, ref: i.ref, titre: i.titre, ouvertes: i.demandes.ouvertes }} faire={faire} />
    </Colonne>
  );
}
const FORME = { bon: 'bon', attention: 'attend', grave: 'mal', nonmesure: 'calme' } as const;
function ToutLeService({ briques, a }: { briques: Brique[]; a: DonneesAlertes }) {
  const bonnes = briques.filter((b) => b.etat === 'bon').length, mesurees = briques.some((b) => b.etat !== 'nonmesure');
  // Ce qui ne va pas d'abord, avec ce que la veille en dit ; le reste garde son ordre.
  const rang = { grave: 0, attention: 1, bon: 2, nonmesure: 2 } as const;
  const rangees = [...briques].sort((x, y) => rang[x.etat] - rang[y.etat]);
  return (
    <Colonne classe="c-fc-bloc c-pn-service" id="pn-service" nom={titre(`${P}.service`)} droite={<a href="#/service">{mesurees ? dire(`${P}.vont_bien`, { n: bonnes, total: briques.length }) : titre(`${P}.rien_mesure`)}</a>}>
      <ul>
        {rangees.map((b) => {
          const o = b.ouvertes[0], bref = o ? null : enBref(b.id, a.faits, a.aujourdhui);
          return (
            <li key={b.id} data-etat={b.etat}>
              <span className={`c-pn-etat c-pn-etat-${FORME[b.etat]}`}>{titre(`${P}.brique.${b.id}`)}</span>
              <span className="c-cache">{dire(`${K}.etat.${b.etat}`)}</span>
              {o ? <span className="c-pn-brique-dit" data-donnee>{enTitre(o.titre)}</span> : <span className="c-pn-bref">{b.etat === 'nonmesure' ? dire(`${K}.etat.nonmesure`) : bref ?? dire(`${K}.etat.${b.etat}`)}</span>}
            </li>
          );
        })}
      </ul>
    </Colonne>
  );
}
function TrenteJours({ a }: { a: DonneesAlertes }) {
  const bas = a.jours.reduce((n, j) => n + j.bas, 0);
  return (
    <Colonne classe="c-fc-bloc c-pn-trente" id="pn-trente" nom={titre(`${P}.trente`)} droite={<b className="c-pn-taux">{a.taux === null ? dire(`${K}.etat.nonmesure`) : pourCent(a.taux, 2)}</b>}>
      <Bande petite cases={casesDesJours(a.jours)} etiquette={dire(`${K}.dispo.bande`)} />
      <p className="c-fc-note">{a.taux === null ? phrase(`${P}.trente_non_mesure`) : bas ? phrase(`${P}.trente_bas`, { duree: minutes(bas) }) : phrase(`${P}.trente_bon`)}</p>
    </Colonne>
  );
}
// Une alerte ne vaut que si quelqu'un la reçoit : les deux moyens en deux lignes, et le chemin pour les essayer.
function Prevenus({ a }: { a: DonneesAlertes }) {
  const x = a.prevenus.destinataires;
  return (
    <Colonne classe="c-fc-bloc c-pn-prevenus" id="pn-prevenus" nom={titre(`${P}.prevenus`)} droite={<a href={`${PAGE}?vue=preparer`}>{titre(`${P}.essayer`)}</a>}>
      {!x ? <p className="c-fc-note">{phrase(`${A}.prevenus.inconnu`)}</p> : (
        <>
          <dl className="c-fc-lignes">
            {(['courriel', 'sms'] as const).map((m) => <div key={m}><dt>{titre(`${A}.moyen.${m}`)}</dt><dd>{x[m]?.pret ? <span className="c-mono" data-donnee>{x[m]?.a}</span> : <span className="c-fc-zero">{dire(x[m] ? `${P}.pas_pret` : `${A}.moyen.pas_regle`)}</span>}</dd></div>)}
          </dl>
          {!x.courriel?.pret && !x.sms?.pret ? <p className="c-pn-personne">{phrase(`${P}.personne`)}</p> : null}
        </>
      )}
    </Colonne>
  );
}

// ── Rien en cours ──────────────────────────────────────────────────────────────────────────────────────────────────────
function Calme({ d, a, faire }: { d: DonneesIncidents; a: DonneesAlertes; faire: Faire }) {
  const v = a.veille;
  const derniere = passees(d.passes.annee.lignes, a.histoire, null)[0] ?? null;
  // La prochaine : les maintenances à venir viennent en tête, la plus proche d'abord (serveur/console/incidents.ts).
  const vient = d.maintenances.find((m) => m.sorte === 'annoncee' && (m.etat === 'a_venir' || m.etat === 'en_cours'));
  return (
    <div className="c-pn-calme">
      <section className="c-pn-rien" aria-labelledby="pn-titre">
        {v.etat === 'ok' ? <span className="c-sv-pouls" aria-hidden="true" /> : null}
        <div>
          <h2 id="pn-titre">{titre(v.etat === 'ok' ? `${P}.rien` : `${P}.rien_sans_veille`)}</h2>
          <p>{v.etat === 'ok' ? phrase(`${P}.rien_sous`, { quand: ilYA(v.derniere) }) : phrase(`${P}.rien_sans_veille_sous`)}</p>
        </div>
      </section>
      <dl className="c-pn-lignes">
        <div>
          <dt>{titre(`${P}.vient`)}</dt>
          <dd>{vient?.sorte === 'annoncee' ? <><b data-donnee>{maj(vient.titre)}</b> <span>{maj(jourProche(jourDe(vient.debut), d.aujourdhui))}, {heureDe(vient.debut)} → {heureDe(vient.fin)}</span></> : phrase(`${P}.vient_rien`)}</dd>
          <a href={`${PAGE}?vue=etat`}>{titre(`${P}.vient_voir`)}</a>
        </div>
        <div>
          <dt>{titre(`${P}.derniere`)}</dt>
          <dd>{!derniere ? phrase(`${P}.derniere_aucune`) : derniere.sorte === 'incident'
            ? <><b data-donnee>{maj(derniere.p.titre)}</b> <span>{maj(dire(`${P}.quand_duree`, { quand: quand(derniere.le, d.aujourdhui), duree: minutes(derniere.p.minutes) }))}</span></>
            : <><b data-donnee>{enTitre(derniere.h.titre)}</b> <span>{maj(dire(`${P}.quand_duree`, { quand: quand(derniere.le, d.aujourdhui), duree: minutes(derniere.h.minutes) }))}</span></>}</dd>
          <a href={`${PAGE}?vue=passes`}>{titre(`${P}.derniere_voir`)}</a>
        </div>
        {d.suites.length ? null : <div><dt>{titre(`${I}.suites.titre`)}</dt><dd>{phrase(`${I}.suites.vide${d.suitesFaites ? '_faites' : ''}`)}</dd></div>}
      </dl>
      {d.suites.length ? <Suites d={d} faire={faire} /> : null}
    </div>
  );
}

// ── Ce qui s'est passé : les incidents et les alertes dans une seule liste ─────────────────────────────────────────────
const PAR_PAGE = 12;
function CommentFini({ l }: { l: LignePassee }) {
  if (l.sorte === 'incident') {
    const { faites, total } = l.p.suites;
    return <span className={`c-in-suites-etat c-in-suites-${total === 0 ? 'aucune' : faites === total ? 'faites' : 'reste'}`}>
      {maj(total === 0 ? dire(`${P}.sans_suite`) : faites === total ? dire(`${P}.suites_toutes`) : dire(`${P}.suites_sur`, { f: faites, n: total }))}</span>;
  }
  const { h } = l;
  return <>{maj(h.reglee === 'prise' ? dire(`${P}.reglee_prise`, { nom: h.prise?.par ?? '—' }) : dire(`${P}.reglee_seule`))}</>;
}
function Passes({ d, a, regle, faire }: { d: DonneesIncidents; a: DonneesAlertes; regle: string | null; faire: Faire }) {
  const [sur, setSur] = useState<'trente' | 'annee'>('trente');
  const [filtre, setFiltre] = useState<FiltrePasses>('tout');
  const [combien, setCombien] = useState(PAR_PAGE);
  const stable = useHauteurGardee(`${regle ?? ''}${sur}`);
  useEffect(() => { setCombien(PAR_PAGE); }, [filtre, regle, sur]);
  const p = d.passes[sur];
  const toutes = useMemo(() => passees(p.lignes, a.histoire, regle), [p, a, regle]);
  const choisies = toutes.filter((l) => garde(filtre, l));
  const alertes = finies(a.histoire);
  // Une règle ne parle que d'alertes : les filtres qui ne la concernent pas s'effacent.
  const filtres = FILTRES_PASSES.filter((f) => !regle || (f !== 'incidents' && f !== 'alertes'));
  return (
    <section ref={stable.zone} className="c-pn-passes" aria-labelledby="pn-passes" style={stable.style}>
      <h2 id="pn-passes" className="c-cache">{titre(`${P}.vue.passes`)}</h2>
      <div className="c-pn-passes-tete">
        <div className="c-segments" role="group" aria-label={dire(`${I}.passes.periode`)}>
          <button type="button" className="c-pilule" aria-pressed={sur === 'trente'} onClick={() => setSur('trente')}>{titre(`${I}.passes.trente`)}</button>
          <button type="button" className="c-pilule" aria-pressed={sur === 'annee'} onClick={() => setSur('annee')}>{titre(`${I}.passes.annee`, { annee: d.passes.annee_n })}</button>
        </div>
      </div>
      <div className="c-pn-quatre">
        <div><span>{titre(`${I}.passes.n`)}</span><b>{entier(p.n)}</b><small>{selon(p.graves, `${P}.dont_graves`)}</small></div>
        <div><span>{titre(`${P}.alertes_trente`)}</span><b>{entier(alertes.length)}</b><small>{selon(alertes.filter((h) => h.grave).length, `${P}.dont_graves_f`)}</small></div>
        <div><span>{titre(`${I}.passes.arret`)}</span><b>{p.arret === null ? '—' : minutes(p.arret)}</b><small>{dire(p.arret === null ? `${P}.pas_releve` : `${P}.arret_sous`)}</small></div>
        <div><span>{titre(`${I}.passes.dispo`)}</span><b>{p.disponibilite === null ? '—' : pourCent(p.disponibilite)}</b><small>{dire(p.disponibilite === null ? `${P}.pas_releve` : `${P}.dispo_sous`)}</small></div>
      </div>
      <div className="c-pilules c-pn-filtres" role="group" aria-label={dire(`${P}.filtrer`)}>
        {filtres.map((f) => (
          <button key={f} type="button" className="c-pilule" aria-pressed={filtre === f} onClick={() => { stable.garder(); setFiltre(f); }}>
            {titre(`${P}.filtre.${f}`)}<span className="c-pilule-n">{entier(toutes.filter((l) => garde(f, l)).length)}</span>
          </button>
        ))}
        {regle ? <a className="c-pilule c-al-filtre-regle" href={`${PAGE}?vue=passes`} aria-label={dire(`${A}.histoire.filtre.regle_retirer`)}>{titre(`${A}.histoire.filtre.regle`, { regle: nomRegle(regle) })}<Icone nom="croix" taille={14} /></a> : null}
      </div>
      {choisies.length === 0 ? <Vide icone="ok">{phrase(toutes.length ? `${P}.vide_filtre` : `${P}.vide`)}</Vide> : (
        <ul className="c-pn-liste">
          {choisies.slice(0, combien).map((l) => (
            <li key={l.cle} data-sorte={l.sorte}>
              <time dateTime={l.le}>{maj(quand(l.le, d.aujourdhui))}</time>
              <div className="c-pn-quoi">
                <b data-donnee>{l.sorte === 'incident' ? maj(l.p.titre) : enTitre(l.h.titre)}</b>
                {l.sorte === 'incident' ? <span><span className="c-mono" data-donnee>{l.p.ref}</span>{l.p.effet ? <> · <span data-donnee>{l.p.effet}</span></> : null}{l.p.demandes.n ? ` ${phrase(`${P}.demandes_liees`, { n: l.p.demandes.n })}` : ''}</span>
                  : l.h.regle && !regle ? <span>{maj(dire(`${P}.regle_nom`, { regle: nomRegle(l.h.regle) }))}</span> : null}
              </div>
              <span className="c-pn-gravite">{l.sorte === 'incident' ? <PuceGravite g={l.p.gravite} /> : <Puce ton={l.h.grave ? 'urgent' : 'en_retard'}>{dire(`${A}.histoire.${l.h.grave ? 'grave' : 'normale'}`)}</Puce>}</span>
              <span className="c-pn-duree c-num">{minutes(l.sorte === 'incident' ? l.p.minutes : l.h.minutes)}</span>
              <span className="c-pn-fini"><CommentFini l={l} /></span>
              <span className="c-pn-lire">{l.sorte === 'incident' ? <Bouton petit onClick={() => faire({ sorte: 'lire', p: l.p })} etiquette={dire(`${I}.passes.lire_de`, { ref: l.p.ref })}>{titre(`${I}.passes.lire`)}</Bouton> : null}</span>
            </li>
          ))}
        </ul>
      )}
      {choisies.length > combien ? <p className="c-pn-plus"><Bouton petit onClick={() => setCombien(combien + PAR_PAGE)}>{titre(`${A}.histoire.plus`, { n: Math.min(PAR_PAGE, choisies.length - combien) })}</Bouton></p> : null}
      <p className="c-fc-note">{phrase(sur === 'annee' ? `${P}.note_annee` : `${P}.note_trente`)}</p>
    </section>
  );
}

// ── Se préparer : ce qui se lit et s'essaie quand tout va bien ─────────────────────────────────────────────────────────
function SePreparer({ d, a, faire, faireA, enCours }: { d: DonneesIncidents; a: DonneesAlertes; faire: Faire; faireA: FaireAlerte; enCours: boolean }) {
  const branchees = a.regles.filter((r) => r.branchee).length;
  return (
    <div className="c-pn-preparer">
      <div className="c-pn-prep-grand">
        <Fiches d={d} faire={faire} enCours={enCours} />
        <Exercices d={d} faire={faire} enCours={enCours} />
      </div>
      <div className="c-pn-prep-cote">
        <QuiEstPrevenu d={a} essai={() => faireA({ sorte: 'essai' })} />
        <Rythme d={a} />
      </div>
      <details className="c-pn-regles">
        <summary><b>{titre(`${I}.regles.titre`)}</b> <span>{dire(`${P}.gravites_compte`)}</span></summary>
        <Regles />
      </details>
      <details className="c-pn-regles">
        <summary><b>{titre(`${A}.regles.titre`)}</b> <span>{dire(`${P}.regles_compte`, { branchees, prevues: a.regles.length - branchees })}</span></summary>
        <ReglesDeLaVeille d={a} faire={faireA} />
      </details>
    </div>
  );
}

// ── Suivre une fiche, ou une autre ─────────────────────────────────────────────────────────────────────────────────────
function FenetreSuivre({ i, fiches, fermer, fait }: { i: Incident; fiches: string[]; fermer: () => void; fait: () => void }) {
  const e = useEnvoi(fait);
  const [fiche, setFiche] = useState(i.fiche);
  const envoyer = () => {
    if (!fiche) { e.refuser(phrase(`${P}.suivre.aucune`), 'fiche'); return; }
    if (fiche === i.fiche) { fermer(); return; }
    e.envoyer(`/console/service/incidents/${i.id}/fiche`, { fiche }, phrase(`${P}.suivre.fait`, { fiche: dire(`${I}.fiche.${fiche}.nom`) }));
  };
  return (
    <Dialogue titre={titre(`${P}.suivre.titre`)} sous={phrase(`${P}.suivre.sous`)} fermer={fermer} occupe={e.occupe}
      pied={<><Bouton ferme onClick={fermer} desactive={e.occupe}>{titre('console.ecran.annuler')}</Bouton><Bouton ton="principal" occupe={e.occupe} onClick={envoyer}>{titre(`${P}.suivre.bouton`)}</Bouton></>}>
      <fieldset className="c-mod-choix c-pn-choix">
        <legend className="c-cache">{titre(`${P}.suivre.titre`)}</legend>
        {fiches.map((f) => (
          <label key={f} className={`c-mod-carte${fiche === f ? ' c-mod-carte-on' : ''}`}>
            <input type="radio" name="fiche" checked={fiche === f} onChange={() => { setFiche(f); e.setRefus(null); }} />
            <span><b>{maj(dire(`${I}.fiche.${f}.nom`))}{FICHES_A_DECIDER[f] ? <> <span className="c-in-badge">{dire(`${I}.${FICHES_A_DECIDER[f]}`)}</span></> : null}</b><span>{phrase(`${I}.fiche.${f}.situation`)}</span></span>
          </label>
        ))}
      </fieldset>
      {e.refus ? <Alerte ton="danger">{e.refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── La page ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function IncidentsEtAlertes({ vue: demandee, sujet: voulu, regle, ouvrir }: { vue: string | null; sujet: string | null; regle: string | null; ouvrir: string | null }) {
  const vue: Vue = VUES.find((v) => v === demandee) ?? 'moment';
  const [li, relireIncidents] = useLecture<DonneesIncidents>('/console/service/incidents', 'service-incidents');
  const [la, relireAlertes] = useLecture<DonneesAlertes>('/console/service/alertes', 'service-alertes');
  const relire = useCallback(() => { relireIncidents(); relireAlertes(); }, [relireIncidents, relireAlertes]);
  useRelireTantQueRegarde(relire);
  const [geste, setGeste] = useState<Geste | null>(null);
  const [gesteAlerte, setGesteAlerte] = useState<GesteAlerte | null>(null);
  const [gestePage, setGestePage] = useState<GestePage | null>(null);
  const [enCours, setEnCours] = useState<EnCours | null>(lireEnCours);
  const poser = (e: EnCours | null) => { ecrireEnCours(e); setEnCours(e); };
  const d = li.etat === 'lu' ? li.donnees : null, a = la.etat === 'lu' ? la.donnees : null;
  // Arrivé pour ouvrir un incident sur une fiche (l'écran Sécurité, 0142 ; Travaux) : la fenêtre s'ouvre une fois, remplie, et l'adresse s'en défait
  // (revenir sur la page ne la rouvre pas).
  const aOuvrir = useRef(ouvrir);
  useEffect(() => {
    const f = aOuvrir.current;
    if (!d || !f) return;
    aOuvrir.current = null;
    poserAdresse(PAGE);
    if (d.fichesConnues.includes(f)) setGeste({ sorte: 'ouvrir', fiche: f });
  }, [d]);
  const tous = d && a ? sujets(d.ouverts, a.enCours) : [];
  const ici = sujetChoisi(tous, voulu);
  const fermee = d ? fermeture(d) : null;
  const panne = li.etat === 'panne' ? li.texte : la.etat === 'panne' ? la.texte : null;
  // Un incident ouvert, clos, monté d'un cran : le haut de la page et le menu le disent aussitôt.
  const fini = () => { setGeste(null); setGesteAlerte(null); setGestePage(null); relire(); relireLePouls(); };
  return (
    <div className="c-pn">
      <div className="c-pn-haut">
        <EnteteService vue="incidents" d={d} relire={relire} occupe={(li.etat === 'lu' && li.enCours) || (la.etat === 'lu' && la.enCours)} />
        <Barre vue={vue} ouvrir={() => setGeste({ sorte: 'ouvrir' })} />
      </div>
      {panne ? <div className="c-pn-marge"><Alerte ton="danger"><span>{panne}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
      {!panne && (!d || !a) ? <p className="c-attente c-pn-marge">{titre('console.ecran.lecture')}</p> : null}
      {d && a ? (
        <>
          {enCours ? <ExerciceEnCours en={enCours} poser={poser} faire={setGeste} /> : null}
          {fermee ? <Fermee m={fermee} d={d} faire={setGeste} /> : null}
          {vue === 'moment' ? (
            <>
              {a.veille.etat === 'absente' ? <div className="c-pn-marge"><Alerte ton="attention" icone="serveur"><span>{phrase(`${A}.veille_absente`)}</span></Alerte></div> : null}
              {a.veille.etat === 'silencieuse' ? <div className="c-pn-marge"><Alerte ton="danger"><span>{phrase(`${A}.veille_silencieuse`, { quand: quand(a.veille.derniere, a.aujourdhui) })}</span></Alerte></div> : null}
              {ici ? <RangeeDesSujets tous={tous} ici={ici} maintenant={d.maintenant} /> : null}
              {ici?.sorte === 'incident' ? <BandeauIncident i={ici.i} d={d} faire={setGeste} principal={!fermee} /> : null}
              {ici?.sorte === 'alerte' ? <BandeauAlerte a={ici.a} d={a} faire={setGesteAlerte} principal={!fermee} /> : null}
              <div className={`c-pn-trois${ici ? ` c-pn-trois-${ici.sorte}` : ' c-pn-trois-calme'}`}>
                {ici?.sorte === 'incident' ? (
                  <>
                    <QueFaire key={ici.id} i={ici.i} d={d} faire={setGeste} page={setGestePage} fait={relire} />
                    <div className="c-pn-milieu">
                      <CeQuIlsLisent i={ici.i} d={d} faire={setGeste} />
                      <LeFil lignes={filDeLIncident(ici.i, a.enCours, d.aujourdhui)} aujourdhui={d.aujourdhui}><Ajouter key={ici.id} i={ici.i} fait={relire} /></LeFil>
                    </div>
                  </>
                ) : ici ? (
                  <>
                    <QueFaireAlerte a={ici.a} faire={setGeste} />
                    <div className="c-pn-milieu">
                      {ici.a.regle ? <EnJeu regle={ici.a.regle} fois={passees([], a.histoire, ici.a.regle).length} /> : null}
                      <LeFil lignes={filDeLAlerte(ici.a, { aujourdhui: a.aujourdhui, rappelH: a.rythme.rappelH, moyens: a.prevenus.destinataires })} aujourdhui={a.aujourdhui} />
                    </div>
                  </>
                ) : <Calme d={d} a={a} faire={setGeste} />}
                <div className="c-pn-cote">
                  {ici?.sorte === 'incident' ? <QuiEstTouche i={ici.i} d={d} faire={setGeste} /> : null}
                  <ToutLeService briques={a.briques} a={a} />
                  <TrenteJours a={a} />
                  <Prevenus a={a} />
                </div>
              </div>
              {ici && d.suites.length ? <Suites d={d} faire={setGeste} /> : null}
            </>
          ) : null}
          {vue === 'passes' ? <Passes d={d} a={a} regle={regle && a.regles.some((r) => r.id === regle) ? regle : null} faire={setGeste} /> : null}
          {vue === 'etat' ? <div className="c-in-duo"><PageDEtat d={d} faire={setGeste} /><Maintenances d={d} faire={setGeste} /></div> : null}
          {vue === 'preparer' ? <SePreparer d={d} a={a} faire={setGeste} faireA={setGesteAlerte} enCours={!!enCours} /> : null}
        </>
      ) : null}
      {geste && d ? <Fenetre g={geste} d={d} fermer={() => setGeste(null)} fait={fini} changer={setGeste} poser={poser} /> : null}
      {gesteAlerte && a ? <FenetreGeste g={gesteAlerte} d={a} fermer={() => setGesteAlerte(null)} fait={fini} /> : null}
      {gestePage?.sorte === 'suivre' && d ? <FenetreSuivre i={gestePage.i} fiches={d.fichesConnues} fermer={() => setGestePage(null)} fait={fini} /> : null}
      {gestePage?.sorte === 'pause' && d?.ttn ? <FenetrePause partenaire="ttn" durees={d.ttn.durees} aujourdhui={d.aujourdhui} heures={gestePage.heures} motif={`${gestePage.i.ref} : ${maj(gestePage.i.titre)}`} fermer={() => setGestePage(null)} fait={fini} /> : null}
      {gestePage?.sorte === 'reprendre' && d?.ttn?.pause ? <FenetreReprendrePause pause={{ id: d.ttn.pause.id, partenaire: 'ttn', jusquAu: d.ttn.pause.jusquAu }} aujourdhui={d.aujourdhui} fermer={() => setGestePage(null)} fait={fini} /> : null}
    </div>
  );
}
