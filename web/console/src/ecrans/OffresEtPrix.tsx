// « Offres et prix » (docs/console.md § 1.390.520) : ce qu'on vend, à quel prix, qui l'a, et ce qui va changer. Un seul tableau tient la grille, ce que chaque
// offre comprend et ce qui s'achète en plus : au téléphone avec un client, la réponse est sur une ligne. La direction change, par les fenêtres des réglages ;
// le support lit la même page.
import { Fragment, type ReactNode } from 'react';
import { montant } from '../argent.ts';
import { lesPasSeuls } from '../echeancier.ts';
import { cite, dire, maj, phrase, selon, titre } from '../langue.ts';
import { entier } from '../nombres.ts';
import {
  type Ajout, type AVenir, type Donnees, type Geste, type NosFactures, type QuoiContenu, auLieuDe, cabinetEnMots, caseDeContenu, changementsPrepares, CODES_CABINET, CODES_REMISE, estModule, grilleDepuis,
  joursDesRelances, quiADecide, QUOI_CONTENU, remiseEnMots,
} from '../reglages.ts';
import { dans, jourCourt, quand } from '../temps.ts';
import { Alerte, Bouton, Icone, Lien } from '../ui.tsx';

const K = 'console.ecran.reglages', O = `${K}.of`;
type Page = { d: Donnees; geste: (g: Geste) => void; peut: boolean };

// Un changement préparé, à côté de ce qu'il change : « → 72,000 DT le 30/01/2027 ».
const Bientot = ({ valeur, le }: { valeur: string; le: string }) => <span className="c-of-bientot" data-donnee>{dire(`${K}.c.a_venir`, { valeur, jour: jourCourt(le) })}</span>;

// Le nombre d'entreprises d'une offre, dans une colonne de 88 points au téléphone : dès dix, « 17 entreprises » passe sur deux lignes, le nombre au-dessus de son mot, au lieu de se couper.
const surDeuxLignes = (s: string) => s.replace('\u00a0', ' ');

// ── Les offres ──────────────────────────────────────────────────────────────────────────────────────────────────────
// Ce qui s'achète au-delà de l'offre, sur la ligne de ce qu'il complète. Le stock et la trésorerie ne s'achètent pas seuls.
const EN_PLUS: Partial<Record<QuoiContenu, Ajout>> = { caisses: 'caisse', etablissements: 'etablissement', salaries: 'salarie', paie: 'module_paie', compta: 'module_compta' };
function EnPlus({ q, d }: { q: QuoiContenu; d: Donnees }) {
  const l = d.ajouts.find((x) => x.option === EN_PLUS[q]);
  if (!l) return <span className="c-of-sous">{maj(dire(`${O}.pas_seul.${q}`))}</span>;
  // Compris dans les deux offres, un module n'a plus rien à vendre : l'application ne le propose pas.
  if (estModule(q) && d.contenu.duJour.essentiel[q] === 1 && d.contenu.duJour.complet[q] === 1) return <span className="c-of-sous">{maj(dire(`${O}.partout`))}</span>;
  const venir = (l.aVenir as AVenir[]).map((v) => <Bientot key={`${v.periodicite}${v.aPartirDu}`} valeur={dire(`${O}.prix_de.${v.periodicite}`, { prix: montant(v.ht) })} le={v.aPartirDu} />);
  const prix = (['annuel', 'mensuel'] as const).flatMap((p) => { const c = l[p]; return c ? [{ p, ht: montant(c.ht) }] : []; });
  return (
    <>
      <span data-donnee>{prix.length ? prix.map((x, i) => <span key={x.p} className="c-of-un-prix">{i ? <span className="c-of-point"> · </span> : null}<b>{x.ht}</b> {dire(`${K}.p.periode.${x.p}`)}</span>) : '—'}</span>
      {l.achetes ? <span className="c-of-sous">{maj(selon(l.achetes, `${O}.achete`, { n: entier(l.achetes) }))}</span> : null}
      {venir}
    </>
  );
}

function LesOffres({ d, geste, peut }: Page) {
  const c = d.contenu, depuis = grilleDepuis(d);
  return (
    <section className="c-en-bloc c-of-offres" aria-labelledby="rg-grille">
      <header className="c-en-tete">
        <h2 id="rg-grille">{titre(`${O}.offres`)}</h2>
        {depuis ? <p>{phrase(`${O}.inchangee`, { jour: jourCourt(depuis) })}</p> : null}
        {peut ? (
          <span className="c-of-gestes">
            <Bouton petit onClick={() => geste({ sorte: 'prix' })}>{titre(`${O}.changer_prix`)}</Bouton>
            <Bouton petit onClick={() => geste({ sorte: 'contenu' })}>{titre(`${O}.changer_contenu`)}</Bouton>
          </span>
        ) : null}
      </header>
      <table className="c-of-grille">
        <thead><tr>
          <th scope="col"><span className="c-cache">{titre(`${O}.col.quoi`)}</span></th>
          {d.grille.map((l) => <th key={l.offre} scope="col">{titre(`${K}.p.offre.${l.offre}`)}</th>)}
          <th scope="col">{titre(`${O}.col.plus`)}</th>
        </tr></thead>
        <tbody>
          {(['annuel', 'mensuel'] as const).map((p) => (
            <tr key={p} className={`c-of-prix c-of-prix-${p}`} data-ligne={p}>
              <th scope="row">{titre(`${O}.prix.${p}`)}</th>
              {d.grille.map((l) => {
                const x = l[p];
                return (
                  <td key={l.offre} data-offre={l.offre}>
                    <b data-donnee>{x ? montant(x.ht) : '—'}</b>
                    {l.aVenir.filter((v) => v.periodicite === p).map((v) => <Bientot key={v.aPartirDu} valeur={montant(v.ht)} le={v.aPartirDu} />)}
                  </td>
                );
              })}
              <td className="c-of-plus" />
            </tr>
          ))}
          <tr data-ligne="abonnes">
            <th scope="row">{titre(`${O}.abonnes`)}</th>
            {d.grille.map((l) => {
              const n = l.abonnes.annuel + l.abonnes.mensuel;
              return (
                <td key={l.offre} data-offre={l.offre}>
                  {n ? <a href={`#/abonnements?vue=actif&offre=${l.offre}`}>{surDeuxLignes(selon(n, `${O}.entreprises`, { n: entier(n) }))}</a> : dire(`${O}.entreprises_0`)}
                  {/* Le détail ne dit que ce qui existe : « 1 au mois », jamais « 0 à l'année · 1 au mois ». */}
                  {n ? <span className="c-of-sous">{(['annuel', 'mensuel'] as const).filter((p) => l.abonnes[p] > 0).map((p, i, tous) => <Fragment key={p}>{i ? ' ' : ''}<span className="c-rg-nowrap">{dire(`${K}.p.detail_${p}`, { n: entier(l.abonnes[p]) })}{i < tous.length - 1 ? ',' : ''}</span></Fragment>)}</span> : null}
                </td>
              );
            })}
            <td className="c-of-plus" />
          </tr>
          {QUOI_CONTENU.map((q) => (
            <tr key={q} data-quoi={q}>
              <th scope="row">{titre(`${O}.quoi.${q}`)}{q === 'salaries' || q === 'paie' || q === 'compta' ? <span className="c-of-sous">{maj(dire(`${O}.aide.${q}`))}</span> : null}</th>
              {d.grille.map((l) => {
                const n = c.duJour[l.offre][q], oui = estModule(q) && n === 1;
                return (
                  <td key={l.offre} data-offre={l.offre}>
                    {estModule(q) && n !== null ? <span className={oui ? 'c-of-oui' : 'c-of-non'}>{oui ? <Icone nom="ok" taille={16} /> : null}{maj(q === 'paie' || q === 'compta' ? dire(`${O}.module_${oui ? 'oui' : 'non'}`) : caseDeContenu(q, n))}</span>
                      : <b data-donnee>{caseDeContenu(q, n)}</b>}
                    {c.aVenir.filter((v) => v.offre === l.offre && v.quoi === q).map((v) => <Bientot key={v.aPartirDu} valeur={caseDeContenu(q, v.nombre)} le={v.aPartirDu} />)}
                  </td>
                );
              })}
              <td className="c-of-plus" data-libelle={titre(`${O}.en_plus`)}><EnPlus q={q} d={d} /></td>
            </tr>
          ))}
          {/* (1.390.527) Ce qu'une offre ne ferme jamais : la case d'une déclaration ne dépend pas d'un prix. Il se lisait seulement dans « Pilotage du site ». */}
          <tr data-ligne="toujours">
            <th scope="row">{titre(`${O}.toujours`)}<span className="c-of-sous">{maj(dire(`${O}.toujours_aide`))}</span></th>
            {d.grille.map((l) => <td key={l.offre} data-offre={l.offre}><span className="c-of-oui"><Icone nom="ok" taille={16} />{titre(`${O}.toujours_oui`)}</span></td>)}
            <td className="c-of-plus"><span className="c-of-sous">{maj(dire(`${O}.toujours_note`))}</span></td>
          </tr>
          <tr data-ligne="utilisateurs">
            <th scope="row">{titre(`${O}.utilisateurs`)}</th>
            {d.grille.map((l) => <td key={l.offre} data-offre={l.offre}>{titre(`${O}.sans_limite`)}</td>)}
            <td className="c-of-plus"><span className="c-of-sous">{maj(dire(`${O}.jamais_compte`))}</span></td>
          </tr>
        </tbody>
      </table>
      <p className="c-of-essai">
        <b>{titre(`${O}.essai`)}</b> <span>{d.essai.jours === null ? phrase(`${K}.p.essai_sous_inconnu`) : maj(`${selon(d.essai.jours, `${O}.essai_dit`)}.`)}</span>{' '}
        {d.essai.enCours ? <a href="#/abonnements?vue=essai">{selon(d.essai.enCours, `${K}.p.essais`, { n: entier(d.essai.enCours) })}</a> : <span>{phrase(`${K}.p.essais_0`)}</span>}
      </p>
    </section>
  );
}

// ── Les règles : leur nom, leur valeur, ce qu'elles veulent dire ────────────────────────────────────────────────────
function Bloc({ id, nom, sous, bouton, note, children }: { id: string; nom: string; sous?: string; bouton?: ReactNode; note?: string; children: ReactNode }) {
  return (
    <section className="c-en-bloc c-of-regles" aria-labelledby={id}>
      <header className="c-en-tete"><h2 id={id}>{nom}</h2>{sous ? <p>{sous}</p> : null}{bouton ? <span className="c-of-gestes">{bouton}</span> : null}</header>
      {children}
      {note ? <p className="c-of-note">{note}</p> : null}
    </section>
  );
}
function UneRegle({ code, nom, valeur, quoi, venir, bouton }: { code: string; nom: string; valeur: string; quoi: string; venir?: ReactNode; bouton?: ReactNode }) {
  return <li className="c-of-regle" data-code={code}><b>{nom}</b><span className="c-of-valeur" data-donnee>{valeur}{venir}</span><span className="c-of-quoi">{quoi}</span>{bouton}</li>;
}
function LesRemises({ d, geste, peut }: Page) {
  const r = d.remises;
  return (
    <Bloc id="rg-remises" nom={titre(`${K}.rm.titre`)} note={phrase(`${O}.remises_note`)} bouton={peut ? <Bouton petit onClick={() => geste({ sorte: 'remise' })}>{titre(`${O}.changer_remise`)}</Bouton> : null}>
      <ul>
        {CODES_REMISE.map((code) => {
          const x = r.duJour[code];
          return (
            <UneRegle key={code} code={code} nom={titre(`${O}.remise.${code}`)} valeur={x ? remiseEnMots(code, x.taux, x.mois) : '—'}
              quoi={code === 'groupe' ? [phrase(`${O}.remise.groupe_quoi`), r.enGroupe ? maj(`${selon(r.enGroupe, `${O}.remise.en_groupe`, { n: entier(r.enGroupe), g: selon(r.groupes, `${K}.rm.groupes`) })}.`) : ''].filter(Boolean).join(' ') : phrase(`${O}.remise.cabinet_quoi`)}
              venir={r.aVenir.filter((v) => v.code === code).map((v) => <Bientot key={v.aPartirDu} valeur={remiseEnMots(code, v.taux, v.mois)} le={v.aPartirDu} />)} />
          );
        })}
      </ul>
    </Bloc>
  );
}
function LesCabinets({ d, geste, peut }: Page) {
  const r = d.cabinets;
  return (
    <Bloc id="rg-cabinets" nom={titre(`${K}.cb.titre`)} sous={maj(`${selon(r.cabinets, `${K}.cb.abonnes`, { n: entier(r.cabinets) })}.`)} note={phrase(`${O}.cabinets_note`)}
      bouton={peut ? <Bouton petit onClick={() => geste({ sorte: 'cabinet' })}>{titre(`${O}.changer_cabinet`)}</Bouton> : null}>
      <ul>
        {CODES_CABINET.map((code) => {
          const x = r.duJour[code];
          return <UneRegle key={code} code={code} nom={titre(`${O}.cabinet.${code}`)} valeur={x ? cabinetEnMots(code, x.valeur) : '—'} quoi={phrase(`${O}.cabinet.${code}_quoi`)}
            venir={r.aVenir.filter((v) => v.code === code).map((v) => <Bientot key={v.aPartirDu} valeur={cabinetEnMots(code, v.valeur)} le={v.aPartirDu} />)} />;
        })}
      </ul>
    </Bloc>
  );
}
// Les trois règles d'une échéance, puis le chemin qu'elles tracent : les mêmes pas que dans « Abonnements » (echeancier.ts), jamais une seconde copie.
function UneEcheance({ d, geste, peut }: Page) {
  const e = d.echeance, sans = dire(`${O}.pas_regle`);
  const valeurs = { essai: d.essai.jours === null ? sans : selon(d.essai.jours, `${O}.jours`), relances: joursDesRelances(e.relances) || sans, grace: e.grace === null ? sans : selon(e.grace, `${O}.jours`) };
  return (
    <Bloc id="rg-echeance" nom={titre(`${K}.p.f.titre`)}>
      <ul>
        {(['essai', 'relances', 'grace'] as const).map((code) => (
          <UneRegle key={code} code={code} nom={titre(`${O}.regle.${code}`)} valeur={maj(valeurs[code])} quoi={phrase(`${O}.regle.${code}_quoi`)}
            bouton={peut ? <button type="button" className="c-lien-bouton" onClick={() => geste({ sorte: 'regle', code })} aria-label={titre(`${K}.r.changer.${code}`)}>{titre(`${O}.changer`)}</button> : null} />
        ))}
      </ul>
      <ol className="c-ec-pas c-of-frise">
        {lesPasSeuls({ relances: e.relances, grace: e.grace, avenir: 0 }).map((p) => <li key={p.cle} data-forme={p.forme}><i aria-hidden="true" /><b>{p.quand}</b><span>{maj(p.quoi)}</span></li>)}
      </ol>
    </Bloc>
  );
}

// ── D'où viennent ces règles : chacune, qui l'a posée et pourquoi. Repliées : elles se cherchent, elles ne se lisent pas chaque jour ─────────────────────
function QuiADecide({ d }: { d: Donnees }) {
  const liste = quiADecide(d);
  if (!liste.length) return null;
  return (
    <details className="c-cr-pli c-of-pli">
      <summary><b>{titre(`${O}.decide.titre`)}</b><span>{phrase(`${O}.decide.sous`)}</span><Icone nom="bas" taille={18} /></summary>
      <ul>
        {liste.map((x) => (
          <li key={x.cle}><b>{x.nom}</b><span><span className="c-motif" data-donnee>{cite(x.motif)}</span> <small>{x.par && x.le ? maj(dire(`${O}.decide.par`, { nom: x.par, quand: quand(x.le, d.aujourdhui) })) : titre(`${O}.decide.depart`)}</small></span></li>
        ))}
      </ul>
    </details>
  );
}

// ── À côté : ce qui va changer, et l'entreprise où naissent nos factures ────────────────────────────────────────────
function CeQuiVaChanger({ d, geste, peut }: Page) {
  const liste = changementsPrepares(d), p = d.preavis;
  return (
    <section className="c-au-carte" aria-labelledby="rg-venir">
      <div className="c-au-carte-tete"><h2 id="rg-venir">{titre(`${O}.venir.titre`)}{liste.length ? <> <span className="c-au-n">{entier(liste.length)}</span></> : null}</h2></div>
      {liste.length ? (
        <ul className="c-of-venir">
          {liste.map((x) => (
            <li key={x.cle} data-cle={x.cle}>
              <span className="c-of-venir-jour">{titre(`${O}.venir.le`, { jour: jourCourt(x.jour), dans: dans(x.jour, d.aujourdhui) })}</span>
              <span><b>{x.quoi}</b> {x.dit}{x.avant ? <> <small>{auLieuDe(x.avant)}</small></> : null}</span>
              <small>{x.par && x.le ? titre(`${K}.p.venir.par`, { nom: x.par, quand: quand(x.le, d.aujourdhui) }) : phrase(`${K}.p.venir.migration`)}{x.motif ? <> <span className="c-motif" data-donnee>{cite(x.motif)}</span></> : null}</small>
              {peut ? <button type="button" className="c-lien-bouton" onClick={() => geste(x.geste)} aria-label={titre(`${O}.venir.retirer_de`, { quoi: x.quoi })}>{titre(`${O}.venir.retirer`)}</button> : null}
            </li>
          ))}
        </ul>
      ) : <p className="c-of-venir-rien">{phrase(`${O}.venir.rien`)}</p>}
      <p className="c-au-note c-of-preavis">{p ? maj(`${selon(p.jours, `${O}.preavis`)}.`) : phrase(`${K}.p.preavis_aucun`)}{' '}
        {peut ? <button type="button" className="c-lien-bouton" onClick={() => geste({ sorte: 'preavis' })} aria-label={titre(`${K}.p.changer_preavis`)}>{titre(`${O}.changer`)}</button> : null}</p>
    </section>
  );
}
// Nos factures : où elles naissent. Désignée, l'entreprise se nomme ; tant qu'aucune facture n'y est préparée, elle se change encore. Sans elle, la carte dit ce qui
// ne se fait pas, et le geste qui le rend possible.
function OuNaissentNosFactures({ f, aujourdhui, geste, peut }: { f: NosFactures; aujourdhui: string; geste: (g: Geste) => void; peut: boolean }) {
  const e = f.editeur, autre = f.possibles.some((p) => p.entreprise !== e?.entreprise);
  return (
    <section className="c-au-carte c-of-factures" aria-labelledby="rg-factures">
      <div className="c-au-carte-tete"><h2 id="rg-factures">{titre(`${K}.nf.titre`)}</h2>{e && peut ? <a href="#/nos-factures">{titre(`${O}.nf.voir`)}</a> : null}</div>
      {e ? (
        <>
          <p className="c-of-editeur"><b data-donnee>{e.raisonSociale}</b>{e.matricule ? <small data-donnee>{e.matricule}</small> : null}</p>
          {e.sansRib ? <Alerte ton="attention"><span>{phrase(`${O}.nf.sans_rib`)}</span></Alerte> : null}
          {e.aMoi ? null : <Alerte ton="info" icone="cadenas"><span>{phrase(`${K}.nf.pas_a_moi`)}</span></Alerte>}
          <p className="c-au-note">{phrase(`${O}.nf.sous`)} {phrase(`${K}.nf.designee`, { nom: e.posePar ?? '—', quand: quand(e.poseLe, aujourdhui) })} {e.factures ? maj(`${selon(e.factures, `${O}.nf.fixe`, { n: entier(e.factures) })}.`) : null}</p>
          {peut && e.factures === 0 && autre ? <Bouton petit onClick={() => geste({ sorte: 'editeur' })}>{titre(`${K}.nf.changer`)}</Bouton> : null}
        </>
      ) : (
        <>
          <p className="c-of-manque">{phrase(autre ? `${K}.nf.aucune` : `${K}.nf.aucune_possible`)} {!autre && f.monAdresse ? <span data-donnee>{phrase(`${K}.g.editeur.pas_la`, { email: f.monAdresse })}</span> : null}</p>
          {/* (1.82.0) « Crée l'entreprise SkanFact dans l'application » mène à l'application : sans ce lien, il fallait deviner son adresse depuis la console. */}
          {autre ? (peut ? <Bouton ton="principal" onClick={() => geste({ sorte: 'editeur' })}>{titre(`${K}.nf.designer`)}</Bouton> : null) : <Lien href="/" petit fleche ailleurs>{titre(`${K}.nf.ouvrir_app`)}</Lien>}
        </>
      )}
    </section>
  );
}

export function OffresEtPrix({ d, geste, peut, onglets }: Page & { onglets: ReactNode }) {
  const e = d.factures.editeur, factures = <OuNaissentNosFactures f={d.factures} aujourdhui={d.aujourdhui} geste={geste} peut={peut} />;
  // Sans entreprise désignée, ou sans son RIB, aucune facture ne part : c'est la première chose à lire à côté.
  const dabord = !e || e.sansRib === true;
  return (
    <div className="c-au c-of">
      <section className="c-au-fil" aria-labelledby="of-titre">
        <header className="c-entete c-au-tete"><div className="c-entete-texte"><h1 id="of-titre">{titre(`${K}.onglet.prix`)}</h1><p className="c-entete-sous">{phrase(`${O}.sous`)}</p></div></header>
        {onglets}
        {peut ? null : <div className="c-au-bloc"><Alerte ton="info" icone="cadenas"><span><b>{titre(`${K}.reserve`)}</b> {phrase(`${K}.reserve_texte`)}</span></Alerte></div>}
        <LesOffres d={d} geste={geste} peut={peut} />
        <LesRemises d={d} geste={geste} peut={peut} />
        <LesCabinets d={d} geste={geste} peut={peut} />
        <UneEcheance d={d} geste={geste} peut={peut} />
        <QuiADecide d={d} />
      </section>
      <aside className="c-au-cote" aria-label={titre(`${O}.cote`)}>{dabord ? factures : null}<CeQuiVaChanger d={d} geste={geste} peut={peut} />{dabord ? null : factures}</aside>
    </div>
  );
}
