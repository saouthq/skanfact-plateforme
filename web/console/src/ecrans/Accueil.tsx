// L'accueil du matin (serveur/console/accueil.ts ; le dessin du 25/12/2026) : ce qui attend, rangé en « Maintenant »,
// « Aujourd'hui » et « Cette semaine », une phrase et UN geste par ligne ; à côté, le mois, les clients, l'équipe et ce qui
// s'est fait seul. Une ligne se reporte ou se confie ; elle disparaît quand ce dont elle parle est réglé, jamais parce qu'on
// l'a cochée. Une console où rien ne se passe affiche une liste vide, et le dit. La technique n'y lit que le service ; le
// support, que les clients.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dire, phrase, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture, useRelireQuandOnRegarde, type Role } from '../contexte.ts';
import { jourEtMois, jourProche } from '../temps.ts';
import { Alerte, Bouton, Champ, Dialogue, Icone, initiales, Lien, maj, MenuLigne, toast, Vide, type ActionLigne } from '../ui.tsx';
import { AccueilCote, type Cote } from './AccueilCote.tsx';
import { estService, voir, type Groupe, type LigneRangee, type Qui, type Situation } from '../accueil.ts';
import { EcrireAuContact, type Contexte } from './Echanges.tsx';
import { FactureDuMenu } from './Fiche.tsx';

const J = 'console.ecran.jour';
const GROUPES: readonly Groupe[] = ['maintenant', 'aujourdhui', 'semaine'];
export type Membre = { id: string; nom: string; role: Role; vu: string | null; confiees: number; suivies: number };
type LAccueil = Cote & {
  aujourdhui: string; role: Role; tableau: Cote['tableau'] & { support?: { aRepondre: number } };
  decider: LigneRangee[]; reportees: LigneRangee[]; factureIci: boolean; equipe: Membre[];
};
type Filtre = 'tout' | 'moi' | 'clients' | 'service' | 'reportees';

// ── Une date à soi, pour reporter ────────────────────────────────────────────────────────────────────────────────────
const plus = (jour: string, n: number) => new Date(Date.parse(`${jour}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
function ChoisirUnJour({ ligne, aujourdhui, fermer, choisir }: { ligne: LigneRangee; aujourdhui: string; fermer: () => void; choisir: (au: string, mot: string) => void }) {
  const [au, setAu] = useState(plus(aujourdhui, 1));
  const [mot, setMot] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const max = ligne.reportMax ?? plus(aujourdhui, 1);
  const faire = () => {
    if (!(au > aujourdhui && au <= max)) { setRefus(phrase(`${J}.date_refus`, { max: jourProche(max, aujourdhui) })); setN((x) => x + 1); return; }
    choisir(au, mot.trim());
  };
  return (
    <Dialogue titre={titre(`${J}.date_titre`)} fermer={fermer}
      pied={<><Bouton ferme onClick={fermer}>{titre('console.ecran.annuler')}</Bouton><Bouton ton="principal" onClick={faire}>{titre(`${J}.reporter`)}</Bouton></>}>
      <Champ libelle={titre(`${J}.date_jour`)} type="date" valeur={au} changer={(v) => { setAu(v); setRefus(null); }} min={plus(aujourdhui, 1)} max={max} premier faute={!!refus} n={n} />
      <Champ libelle={titre(`${J}.date_mot`)} aide={phrase(`${J}.date_mot_aide`)} valeur={mot} changer={setMot} />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Une ligne ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Où elle en est : une forme et une couleur, et toujours des mots ; un montant se lit seul.
function Ou({ s }: { s: Situation | null }) {
  if (!s) return <span className="c-au-ou" />;
  return 'montant' in s ? <span className="c-au-ou c-au-montant" data-donnee>{s.montant}</span> : <span className={`c-au-ou c-au-ou-${s.ton}`}>{s.texte}</span>;
}

type Gestes = { reporter: (l: LigneRangee, au: string | null, mot?: string) => void; confier: (l: LigneRangee, membre: string | null) => void; dater: (l: LigneRangee) => void;
  ecrire: (q: Qui, contexte: Contexte) => void; facturer: (q: Qui) => void; clore: (l: LigneRangee, rappel: string) => void };
function UneLigne({ l, aujourdhui, factureIci, equipe, moi, ici, prendre, gestes, occupee }: {
  l: LigneRangee; aujourdhui: string; factureIci: boolean; equipe: Membre[]; moi: string; ici: boolean; prendre: () => void; gestes: Gestes; occupee: boolean;
}) {
  const v = voir(l, aujourdhui, factureIci);
  const situation: Situation | null = l.report ? { ton: 'calme', texte: titre(`${J}.etat.revient`, { quand: jourProche(l.report.au, aujourdhui) }) } : v.situation;
  const alerte = l.groupe === 'maintenant' && v.situation && 'ton' in v.situation ? v.situation.ton : 'calme';
  // Reporter : demain, dans trois jours, lundi, ou un jour à soi ; ce qui attend tout de suite, à demain au plus ; ce qui
  // empêche quelqu'un de travailler ne se reporte pas : pas d'horloge.
  const max = l.reportMax;
  const jours = [...new Set([plus(aujourdhui, 1), plus(aujourdhui, 3), plus(aujourdhui, ((8 - new Date(`${aujourdhui}T00:00:00Z`).getUTCDay()) % 7) || 7)])].filter((x) => max !== null && x <= max && x !== l.report?.au).sort();
  const report: ActionLigne[] = max === null ? [] : [
    ...(l.report ? [{ icone: 'retour' as const, titre: titre(`${J}.remettre`), faire: () => gestes.reporter(l, null) }] : []),
    ...jours.map((x, i) => ({ titre: maj(x === plus(aujourdhui, 1) ? jourProche(x, aujourdhui) : x === plus(aujourdhui, 3) ? dire('console.ecran.temps.dans', { n: 3 }) : dire(`${J}.lundi`)), sous: maj(jourEtMois(x)), donnee: true, faire: () => gestes.reporter(l, x), ...(l.report && i === 0 ? { trait: true } : {}) })),
    ...(max > plus(aujourdhui, 1) ? [{ icone: 'calendrier' as const, titre: titre(`${J}.un_autre_jour`), trait: true, faire: () => gestes.dater(l) }] : []),
  ];
  // Confier : à qui lit cette ligne sur son accueil. Une demande de support garde toujours quelqu'un.
  const quiPeut = equipe.filter((m) => l.roles.includes(m.role) && m.id !== l.a?.id).sort((x, y) => Number(y.id === moi) - Number(x.id === moi));
  const confier: ActionLigne[] = equipe.length < 2 ? [] : [
    ...quiPeut.map((m) => ({ titre: m.id === moi ? titre(`${J}.a_moi`) : m.nom, nomPropre: m.id !== moi, sous: titre(`console.ecran.role.${m.role}`), faire: () => gestes.confier(l, m.id) })),
    ...(l.a && l.sorte !== 'support' ? [{ icone: 'croix' as const, titre: titre(`${J}.a_personne`), trait: true, faire: () => gestes.confier(l, null) }] : []),
  ];
  const quiEst = l.a ? equipe.findIndex((m) => m.id === l.a?.id) : -1;
  const g = v.geste;
  const ton = ici ? 'principal' as const : 'secondaire' as const;
  return (
    <li className={`c-ligne-decision c-au-ligne${ici ? ' c-au-ici' : ''}`} data-repere={l.repere} aria-busy={occupee || undefined} onFocus={prendre} onMouseDown={prendre}>
      <span className={`c-ligne-icone c-au-icone-${alerte}`}><Icone nom={v.icone} taille={17} /></span>
      <div className="c-ligne-texte">
        <span className="c-ligne-titre" {...(v.client || v.donnee ? { 'data-donnee': true } : {})}>
          {v.client ? <a href={v.client.cabinet ? `#/cabinets/${v.client.id}` : `#/clients/${v.client.id}`}>{v.titre}</a> : v.titre}
        </span>
        <span className="c-ligne-desc" {...(v.donnee ? { 'data-donnee': true } : {})}>{v.phrase}</span>
      </div>
      <Ou s={situation} />
      <div className="c-au-gestes">
      {equipe.length > 1 ? (
        <span className="c-au-qui">
          {confier.length ? (
            <MenuLigne actions={confier} classe="c-au-confier" bulle={l.a ? titre(`${J}.confiee_a`, { nom: l.a.nom }) : titre(`${J}.confier`)}
              etiquette={l.a ? titre(`${J}.confiee_a_etiquette`, { nom: l.a.nom, quoi: v.titre }) : titre(`${J}.confier_etiquette`, { quoi: v.titre })}
              bouton={l.a ? <span className={`c-au-visage c-au-teinte-${Math.max(0, quiEst) % 5}`} data-donnee>{initiales(l.a.nom)}</span> : <span className="c-au-visage c-au-sans"><Icone nom="personne" taille={14} /></span>} />
          ) : l.a ? <span className={`c-au-visage c-au-teinte-${Math.max(0, quiEst) % 5}`} title={l.a.nom} data-donnee>{initiales(l.a.nom)}</span> : null}
        </span>
      ) : null}
      <div className="c-au-fait">
        {l.report ? <Bouton petit onClick={() => gestes.reporter(l, null)}>{titre(`${J}.remettre_court`)}</Bouton>
          : 'href' in g ? <Lien href={g.href} petit ton={ton} {...(g.ailleurs ? { ailleurs: true } : {})}>{g.texte}</Lien>
            : <Bouton petit ton={ton} onClick={() => { if ('clore' in g) gestes.clore(l, g.clore); else if (v.client) { if ('ecrire' in g) gestes.ecrire(v.client, g.ecrire); else gestes.facturer(v.client); } }}>{g.texte}</Bouton>}
        <span className="c-au-report">
          {report.length ? <MenuLigne actions={report} classe="c-au-horloge" bulle={titre(`${J}.reporter`)} etiquette={titre(`${J}.reporter_etiquette`, { quoi: v.titre })} bouton={<Icone nom="horloge" taille={17} />}
            note={max === plus(aujourdhui, 1) ? phrase(`${J}.demain_au_plus`) : null} /> : null}
        </span>
      </div>
      </div>
    </li>
  );
}

// ── La page ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Accueil() {
  const { moi, compterDecisions, compterSupport } = useConsole();
  const api = useApi();
  const [l, relire] = useLecture<LAccueil>('/console/accueil');
  const lu = l.etat === 'lu' ? l.donnees : null;
  useEffect(() => { if (lu) { compterDecisions(lu.decider.length); compterSupport(lu.tableau.support?.aRepondre ?? null); } }, [lu, compterDecisions, compterSupport]);
  const [voulu, setFiltre] = useState<Filtre>('tout');
  const [courante, setCourante] = useState<string | null>(null);
  const [occupee, setOccupee] = useState<string | null>(null);
  const [date, setDate] = useState<LigneRangee | null>(null);
  const [ecrire, setEcrire] = useState<{ client: Qui; contexte: Contexte } | null>(null);
  const [facture, setFacture] = useState<Qui | null>(null);
  const zone = useRef<HTMLDivElement>(null);
  const aujourdhui = lu?.aujourdhui ?? moi.aujourdhui;
  // Relu tant qu'on le regarde, jamais sous un geste en cours ni sous un menu ouvert.
  useRelireQuandOnRegarde(relire, { attendre: () => occupee !== null || date !== null || ecrire !== null || facture !== null || !!zone.current?.querySelector('.c-menu-liste') });

  const lignes = useMemo(() => lu?.decider ?? [], [lu]), reportees = useMemo(() => lu?.reportees ?? [], [lu]);
  const comptes: Record<Filtre, number> = {
    tout: lignes.length, moi: lignes.filter((x) => x.a?.id === moi.utilisateur).length, clients: lignes.filter((x) => !estService(x)).length, service: lignes.filter(estService).length, reportees: reportees.length,
  };
  // Un filtre vide ne se propose pas ; vidé par un geste, il rend la main à « Tout ». Clients et Service ne se séparent que
  // quand il y a des deux.
  const proposes = (['tout', 'moi', 'clients', 'service', 'reportees'] as const).filter((f) => f === 'tout' || (comptes[f] > 0 && (f === 'moi' || f === 'reportees' || (comptes.clients > 0 && comptes.service > 0))));
  const filtre: Filtre = proposes.includes(voulu) ? voulu : 'tout';
  const montrees = filtre === 'reportees' ? reportees : lignes.filter((x) => filtre === 'tout' || (filtre === 'moi' ? x.a?.id === moi.utilisateur : (filtre === 'service') === estService(x)));
  // La ligne en cours : celle qu'on a prise ; partie, celle qui a pris sa place ; sinon la première.
  const rang = useRef(0);
  const iCourante = montrees.findIndex((x) => x.repere === courante);
  const i = Math.max(0, Math.min(iCourante >= 0 ? iCourante : rang.current, montrees.length - 1));
  useEffect(() => { rang.current = i; }, [i]);
  const ici = montrees[i]?.repere ?? null;

  const envoyer = useCallback((repere: string, chemin: string, corps: Record<string, unknown>, dit: string) => {
    void (async () => {
      setOccupee(repere);
      try {
        const r = await api('POST', chemin, chemin.startsWith('/console/taches/') ? { repere, ...corps } : corps);
        if (!r) return;
        if (r.statut === 200) toast(dit); else toast(refusDe(r), true);
        relire();
      } catch (x) { toast(panneDe(x), true); } finally { setOccupee(null); }
    })();
  }, [api, relire]);
  const gestes: Gestes = {
    reporter: (x, au, mot) => envoyer(x.repere, '/console/taches/reporter', { au, ...(mot && mot.length >= 3 ? { motif: mot } : {}) }, au ? phrase(`${J}.reportee`, { quand: jourProche(au, aujourdhui) }) : phrase(`${J}.remise`)),
    confier: (x, membre) => envoyer(x.repere, '/console/taches/confier', { membre }, membre === null ? phrase(`${J}.rendue`) : membre === moi.utilisateur ? phrase(`${J}.prise`) : phrase(`${J}.confiee`, { nom: lu?.equipe.find((m) => m.id === membre)?.nom ?? '' })),
    dater: setDate,
    clore: (x, rappel) => envoyer(x.repere, `/console/rappels/${rappel}/clore`, {}, phrase('console.ecran.fc.rappel.fait')),
    ecrire: (client, contexte) => setEcrire({ client, contexte }),
    facturer: setFacture,
  };

  // Le clavier : les flèches passent d'une ligne à l'autre, Entrée fait le geste, R reporte, C confie. Jamais dans une
  // saisie, une fenêtre ou un menu ouverts ; jamais avec une touche de raccourci du navigateur.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const cible = e.target as HTMLElement | null;
      const dedans = !!cible && !!zone.current?.contains(cible);
      if (e.ctrlKey || e.metaKey || e.altKey || !(dedans || cible === document.body) || cible?.closest('input, textarea, select, .c-menu-liste') || document.querySelector('.c-dialogue, .c-menu-liste')) return;
      const lis = [...zone.current?.querySelectorAll<HTMLElement>('li[data-repere]') ?? []];
      const n = lis.findIndex((x) => x.dataset.repere === ici), li = lis[n];
      if (!li) return;
      const geste = (x: HTMLElement | undefined) => x?.querySelector<HTMLElement>('.c-au-fait > .c-btn');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const vers = lis[li.contains(document.activeElement) ? Math.max(0, Math.min(lis.length - 1, n + (e.key === 'ArrowDown' ? 1 : -1))) : n];
        geste(vers)?.focus({ preventScroll: true });
        vers?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && cible === document.body) { e.preventDefault(); geste(li)?.click(); }
      else if (/^[rRcC]$/.test(e.key)) {
        const b = li.querySelector<HTMLElement>(`${/[rR]/.test(e.key) ? '.c-au-report' : '.c-au-qui'} button`);
        if (b) { e.preventDefault(); b.click(); }
      }
    };
    document.addEventListener('keydown', touche);
    return () => document.removeEventListener('keydown', touche);
  }, [ici]);

  const prenom = moi.nom.split(/\s+/)[0] ?? moi.nom;
  const presse = lignes.filter((x) => x.groupe === 'maintenant').length;
  const groupes: { cle: string; nom: string; aide: string; lignes: LigneRangee[] }[] = filtre === 'reportees'
    ? [{ cle: 'reportees', nom: titre(`${J}.groupe.reportees`), aide: phrase(`${J}.groupe_aide.reportees`), lignes: montrees }]
    : GROUPES.map((g) => ({ cle: g, nom: titre(`${J}.groupe.${g}`), aide: phrase(`${J}.groupe_aide.${g}`), lignes: montrees.filter((x) => x.groupe === g) })).filter((g) => g.lignes.length > 0);
  return (
    <div className="c-au" ref={zone}>
      <section className="c-au-fil c-decider" aria-labelledby="jour-titre">
        <header className="c-entete c-au-tete">
          <div className="c-entete-texte">
            <h1 id="jour-titre">{titre('console.ecran.accueil.bonjour', { nom: prenom })}</h1>
            <p className="c-entete-sous"><span data-donnee>{maj(jourEtMois(aujourdhui))}</span>{lu ? <>. {presse > 0 && lignes.length > 1 ? phrase(presse === 1 ? `${J}.resume_presse_1` : `${J}.resume_presse_n`, { n: lignes.length, m: presse }) : phrase(`${J}.resume_${Math.min(lignes.length, 2)}`, { n: lignes.length })}</> : null}</p>
          </div>
          {proposes.length > 1 ? (
            <div className="c-pilules" role="group" aria-label={titre(`${J}.filtres`)}>
              {proposes.map((f) => (
                <button key={f} type="button" className="c-pilule" aria-pressed={filtre === f} onClick={() => setFiltre(f)}>{titre(`${J}.filtre.${f}`)} <span className="c-pilule-n">{comptes[f]}</span></button>
              ))}
            </div>
          ) : null}
        </header>
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {lu ? groupes.map((g) => (
          <section key={g.cle} className="c-au-groupe" aria-labelledby={`jour-${g.cle}`}>
            <div className="c-au-groupe-tete"><h2 id={`jour-${g.cle}`}>{g.nom} <span className="c-au-n">{g.lignes.length}</span></h2><p>{g.aide}</p></div>
            <ul className="c-lignes">
              {g.lignes.map((x) => <UneLigne key={x.repere} l={x} aujourdhui={aujourdhui} factureIci={lu.factureIci} equipe={lu.equipe} moi={moi.utilisateur} ici={x.repere === ici} prendre={() => setCourante(x.repere)} gestes={gestes} occupee={occupee === x.repere} />)}
            </ul>
          </section>
        )) : null}
        {lu && !groupes.length ? <div className="c-au-bloc"><Vide>{phrase(`console.ecran.decider.vide_${lu.role}`)}</Vide></div> : null}
        {lu ? (
          <footer className="c-au-pied">
            {groupes.length ? <p className="c-au-touches" aria-hidden="true">
              <span><kbd>↑</kbd><kbd>↓</kbd>{titre(`${J}.touche.ligne`)}</span><span><kbd>{titre(`${J}.touche.entree`)}</kbd>{titre(`${J}.touche.geste`)}</span><span><kbd>R</kbd>{titre(`${J}.reporter`)}</span>{lu.equipe.length > 1 ? <span><kbd>C</kbd>{titre(`${J}.confier`)}</span> : null}
            </p> : null}
            <p className="c-trace">{phrase('console.ecran.trace')}</p>
          </footer>
        ) : null}
      </section>
      {lu ? <AccueilCote d={lu} role={lu.role} equipe={lu.equipe} moi={moi.utilisateur} aujourdhui={aujourdhui} /> : null}
      {date ? <ChoisirUnJour ligne={date} aujourdhui={aujourdhui} fermer={() => setDate(null)} choisir={(au, mot) => { const x = date; setDate(null); gestes.reporter(x, au, mot); }} /> : null}
      {ecrire ? <EcrireAuContact client={{ id: ecrire.client.id, nom: ecrire.client.nom }} contexte={ecrire.contexte} fermer={() => setEcrire(null)} fait={() => { setEcrire(null); relire(); }} /> : null}
      {facture ? <FactureDuMenu id={facture.id} fermer={() => setFacture(null)} fait={() => { setFacture(null); relire(); }} /> : null}
    </div>
  );
}
