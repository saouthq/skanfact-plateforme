// À côté de la liste du matin : le mois, les clients, les arrivées, l'équipe, et ce qui s'est fait seul depuis hier. Chaque
// chiffre est celui de l'écran qu'il ouvre (C3) ; ce qui n'est pas mesuré le dit, jamais un zéro à sa place (C2).
import { dire, phrase, selon, titre } from '../langue.ts';
import type { Role } from '../contexte.ts';
import { deMois, heureDe, jourDe, quand } from '../temps.ts';
import { montant } from '../argent.ts';
import { Icone, initiales, maj } from '../ui.tsx';
import { rangLong, type Rang } from '../echeancier.ts';
import type { Membre } from './Accueil.tsx';
import type { Qui } from '../accueil.ts';

const J = 'console.ecran.jour';
type LeMois = { mois: string; encaisse: string; devise: string; reglements: number; couts: { total: string; n: number }; reste: string | null; du: { montant: string; clients: number } };
type Arrivees = { lignes: { entreprise: Qui; franchies: number; sur: number; bloquee: boolean }[] };
export type Cote = {
  tableau: { entreprises?: number; entreprisesDeLaSemaine?: number; essais?: number; actifs?: { total: number }; enRetard?: number; lectureSeule?: number };
  mois: LeMois | null; arrivees: Arrivees | null; relances: { entreprise: Qui; rang: Rang; partieLe: string }[]; sauvegarde: string | null; payes: { n: number; le: string } | null;
};

function Bloc({ cle, nom, lien, children }: { cle: string; nom: string; lien?: { href: string; texte: string } | null; children: React.ReactNode }) {
  return (
    <section className="c-au-carte" aria-labelledby={`cote-${cle}`}>
      <div className="c-au-carte-tete"><h2 id={`cote-${cle}`}>{nom}</h2>{lien ? <a href={lien.href}>{lien.texte}</a> : null}</div>
      {children}
    </section>
  );
}

// Le mois : ce qui est entré et ce qu'il coûte, à la même échelle ; dessous, s'il est couvert et ce qui doit encore rentrer.
function Mois({ m }: { m: LeMois | null }) {
  const lien = { href: '#/paiements?vue=mois', texte: titre(`${J}.mois.lien`) };
  if (!m) return <Bloc cle="mois" nom={titre(`${J}.mois.sans`)}><p className="c-au-note">{phrase('console.ecran.tableau.editeur_absent')}</p></Bloc>;
  const v = (t: string) => Math.max(0, Number(t)), plusGrand = Math.max(v(m.encaisse), v(m.couts.total), 1e-9);
  const barre = (cle: 'encaisse' | 'couts', t: string) => (
    <div><dt>{titre(`${J}.mois.${cle}`)}</dt><dd><i className={`c-au-barre c-au-barre-${cle}`} style={{ width: `${(v(t) / plusGrand) * 100}%` }} /><b data-donnee>{montant(t).replace(/\s*DT$/u, '')}{'\u00a0'}<small>DT</small></b></dd></div>
  );
  const dinars = m.devise === 'TND';
  return (
    <Bloc cle="mois" nom={titre(`${J}.mois.titre`, { mois: deMois(m.mois, false) })} lien={lien}>
      {dinars ? <dl className="c-au-barres">{barre('encaisse', m.encaisse)}{barre('couts', m.couts.total)}</dl> : <p className="c-au-note"><b data-donnee>{m.encaisse} {m.devise}</b></p>}
      <p className="c-au-note">
        {!dinars || m.couts.n === 0 ? phrase(`${J}.mois.sans_couts`) : m.reste?.startsWith('-') ? phrase(`${J}.mois.manque`, { montant: montant(m.reste.slice(1)) }) : phrase(`${J}.mois.couvert`, { montant: montant(m.reste ?? '0') })}
      </p>
      <p className="c-au-note">
        {m.du.clients ? <a href="#/paiements">{phrase(m.du.clients === 1 ? `${J}.mois.du_1` : `${J}.mois.du_n`, { montant: dinars ? montant(m.du.montant) : `${m.du.montant} ${m.devise}`, n: m.du.clients })}</a> : phrase(`${J}.mois.du_0`)}
      </p>
    </Bloc>
  );
}

// Les clients : la part de chaque état, chacun menant à sa liste, une ligne par entreprise (la liste des clients range un groupe sur une seule ligne : elle en montrerait moins).
function Clients({ t }: { t: Cote['tableau'] }) {
  const total = t.entreprises ?? 0;
  const parts = ([['essai', t.essais ?? 0], ['actif', t.actifs?.total ?? 0], ['en_retard', t.enRetard ?? 0], ['lecture_seule', t.lectureSeule ?? 0]] as [string, number][]);
  const hors = total - parts.reduce((s, [, n]) => s + n, 0);
  if (hors > 0) parts.push(['hors', hors]);
  const arrivees = t.entreprisesDeLaSemaine ?? 0;
  return (
    <Bloc cle="clients" nom={maj(selon(total, `${J}.clients.n`))} lien={{ href: '#/clients', texte: titre(`${J}.clients.lien`) }}>
      {total ? <div className="c-au-parts" aria-hidden="true">{parts.filter(([, n]) => n > 0).map(([e, n]) => <i key={e} className={`c-au-p-${e}`} style={{ flex: n }} />)}</div> : null}
      <ul className="c-au-legende">{parts.map(([e, n]) => <li key={e}><a href={`#/abonnements?vue=${e}`}><i className={`c-au-p-${e}`} aria-hidden="true" />{titre(`console.ecran.etat.${e}`)}<b>{n}</b></a></li>)}</ul>
      <p className="c-au-note">{arrivees ? <a href="#/clients?nouvelles=1">{maj(selon(arrivees, `${J}.clients.arrivees`))}</a> : phrase(`${J}.clients.arrivees_0`)}</p>
    </Bloc>
  );
}

// Les inscrits de la semaine : où en est chacun de ses cinq marches (serveur/console/arrivee.ts).
function Arrivees({ a, total }: { a: Arrivees; total: number }) {
  return (
    <Bloc cle="arrivees" nom={titre(`${J}.arrivees.titre`)} lien={total > a.lignes.length ? { href: '#/clients?nouvelles=1', texte: titre(`${J}.arrivees.toutes`, { n: total }) } : null}>
      <ul className="c-au-arrivees">
        {a.lignes.map((x) => (
          <li key={x.entreprise.id}>
            <a href={`#/clients/${x.entreprise.id}`} data-donnee>{x.entreprise.nom}</a>
            <span className={`c-au-marches${x.bloquee ? ' c-au-bloquee' : ''}`} aria-hidden="true">{Array.from({ length: x.sur }, (_, i) => <i key={i} className={i < x.franchies ? 'c-oui' : undefined} />)}</span>
            <b>{dire(`${J}.arrivees.sur`, { n: x.franchies, sur: x.sur })}</b>
          </li>
        ))}
      </ul>
    </Bloc>
  );
}

// Qui fait quoi : ce qui est confié à chacun, les demandes qu'il suit ; sinon sa dernière visite (la direction seule la lit).
// Le support et la technique ne lisent qu'une part de la liste : ils y voient qui a quelque chose, jamais que quelqu'un n'a rien.
function Equipe({ equipe, moi, role, aujourdhui }: { equipe: Membre[]; moi: string; role: Role; aujourdhui: string }) {
  const dits = equipe.map((m, i) => ({ m, i })).filter(({ m }) => role === 'direction' || m.confiees > 0 || m.suivies > 0);
  const dit = (m: Membre) => [m.confiees ? selon(m.confiees, `${J}.equipe.confiees`) : '', m.suivies ? selon(m.suivies, `${J}.equipe.suivies`) : ''].filter(Boolean).join(', ')
    || (m.vu && m.id !== moi ? dire(`${J}.equipe.vu`, { quand: quand(m.vu, aujourdhui) }) : dire(`${J}.equipe.rien`));
  return !dits.length ? null : (
    <Bloc cle="equipe" nom={titre(`${J}.equipe.titre`)} lien={role === 'direction' ? { href: '#/equipe', texte: titre(`${J}.equipe.lien`) } : null}>
      <ul className="c-au-equipe">
        {dits.map(({ m, i }) => (
          <li key={m.id}><span className={`c-au-visage c-au-teinte-${i % 5}`} aria-hidden="true" data-donnee>{initiales(m.nom)}</span><div><b data-donnee>{m.nom}</b><span>{maj(dit(m))}</span></div></li>
        ))}
      </ul>
    </Bloc>
  );
}

// Ce que le serveur a fait sans qu'on y touche : personne ne relance une seconde fois à la main, personne ne se demande si
// la nuit a été sauvegardée.
const RELANCES_MONTREES = 4;
function ToutSeul({ d, aujourdhui }: { d: Cote; aujourdhui: string }) {
  const heure = (instant: string) => (jourDe(instant) === aujourdhui ? heureDe(instant) : dire('console.ecran.temps.hier'));
  const montrees = d.relances.slice(0, RELANCES_MONTREES), reste = d.relances.length - montrees.length;
  return (
    <Bloc cle="seul" nom={titre(`${J}.seul.titre`)}>
      {d.sauvegarde || d.payes || montrees.length ? (
        <ul className="c-au-seul">
          {d.sauvegarde ? <li><Icone nom="ok" taille={15} /><a href="#/service/sauvegardes">{titre(`${J}.seul.sauvegarde`)}</a><time>{heure(d.sauvegarde)}</time></li> : null}
          {d.payes ? <li><Icone nom="ok" taille={15} /><a href="#/paiements?vue=mois">{maj(selon(d.payes.n, `${J}.seul.payes`))}</a><time>{heure(d.payes.le)}</time></li> : null}
          {montrees.map((r) => (
            <li key={`${r.entreprise.id}-${r.rang}`}><Icone nom="ok" taille={15} /><a href={`#/clients/${r.entreprise.id}`} title={maj(rangLong(r.rang))} data-donnee>{titre(`${J}.seul.relance`, { nom: r.entreprise.nom })}</a><time>{heure(r.partieLe)}</time></li>
          ))}
          {reste > 0 ? <li><span /><a href="#/abonnements">{maj(selon(reste, `${J}.seul.autres`))}</a></li> : null}
        </ul>
      ) : <p className="c-au-note">{phrase(`${J}.seul.rien`)}</p>}
    </Bloc>
  );
}

export function AccueilCote({ d, role, equipe, moi, aujourdhui }: { d: Cote; role: Role; equipe: Membre[]; moi: string; aujourdhui: string }) {
  return (
    <aside className="c-au-cote" aria-label={titre(`${J}.cote`)}>
      {role === 'direction' ? <Mois m={d.mois} /> : null}
      {role !== 'technique' ? <Clients t={d.tableau} /> : null}
      {d.arrivees?.lignes.length ? <Arrivees a={d.arrivees} total={d.tableau.entreprisesDeLaSemaine ?? 0} /> : null}
      {equipe.length > 1 ? <Equipe equipe={equipe} moi={moi} role={role} aujourdhui={aujourdhui} /> : null}
      <ToutSeul d={d} aujourdhui={aujourdhui} />
    </aside>
  );
}
