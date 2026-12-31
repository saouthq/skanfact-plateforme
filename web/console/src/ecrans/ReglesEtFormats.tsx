// « Règles fiscales » et « Formats officiels » (docs/console.md C28 et § 1.390.520) : ce que la loi fixe pour tout le monde, chaque règle avec sa source et le comptable qui l'a
// relue ; et les fichiers que l'administration attend, rangés par où on en est. Rien ne se change d'ici : une règle et un format arrivent avec une version de SkanFact. La
// direction note une relecture, et copie les règles à faire relire.
import type { ReactNode } from 'react';
import { dire, maj, phrase, selon, titre } from '../langue.ts';
import { entier } from '../nombres.ts';
import { type Donnees, type Format, type Geste, type Regle, etatDeRegle, jour, naturesDe, nomDeRegle, reglesAEnvoyer, valeurDeRegleDite } from '../reglages.ts';
import { jourDe, quand } from '../temps.ts';
import { Bouton, Icone, toast, Vide } from '../ui.tsx';

const K = 'console.ecran.reglages', F = `${K}.rf`, G = `${K}.f`;

function Cadre({ classe, nom, sous, geste, onglets, cote, children }: { classe: string; nom: string; sous: string; geste?: ReactNode; onglets: ReactNode; cote: ReactNode; children: ReactNode }) {
  return (
    <div className={`c-au ${classe}`}>
      <section className="c-au-fil" aria-labelledby="rg-titre">
        <header className="c-entete c-au-tete"><div className="c-entete-texte"><h1 id="rg-titre">{nom}</h1><p className="c-entete-sous">{sous}</p></div>{geste}</header>
        {onglets}
        {children}
      </section>
      <aside className="c-au-cote" aria-label={titre(`${F}.cote`)}>{cote}</aside>
    </div>
  );
}

// ── Règles fiscales ─────────────────────────────────────────────────────────────────────────────────────────────────
function UneRegle({ r, aujourdhui, relire }: { r: Regle; aujourdhui: string; relire: (() => void) | null }) {
  const e = etatDeRegle(r, aujourdhui), natures = naturesDe(r), nom = nomDeRegle(r);
  return (
    <li className="c-rf-regle" data-code={r.code}>
      <div className="c-rf-quoi">
        <b {...(r.valeurLue.connue ? {} : { 'data-donnee': '' })}>{nom}</b>
        <small>{maj(r.fin ? dire(`${K}.r.du_au`, { du: jour(r.debut), au: jour(r.fin) }) : dire(`${F}.depuis`, { du: jour(r.debut) }))} <code data-donnee>{r.code}</code></small>
      </div>
      <span className="c-rf-valeur">{natures ? selon(natures.length, `${F}.natures`, { n: entier(natures.length) }) : r.valeurLue.connue ? maj(valeurDeRegleDite(r)) : <span data-donnee>{r.valeurLue.texte}</span>}</span>
      <div className="c-rf-etat">
        <span className={`c-au-ou c-au-ou-${e.ton}`}>{maj(e.dit)}</span>
        {relire ? <button type="button" className="c-lien-bouton" onClick={relire} aria-label={titre(`${F}.relire_de`, { nom })}>{titre(`${F}.relire`)}</button> : null}
      </div>
      <details>
        <summary>{titre(r.relectures.length ? `${F}.source_et_relectures` : `${F}.source`)}</summary>
        <p>« <span data-donnee>{r.source}</span> »</p>
        {natures ? <ul className="c-rf-natures">{natures.map((n) => <li key={n.nom} data-donnee><span>{n.nom}</span><b>{n.taux}</b></li>)}</ul> : null}
        {r.relectures.map((l) => (
          <p key={l.le} className="c-rf-relue">{phrase(l.avis === 'juste' ? `${K}.r.relue_juste` : `${K}.r.relue_corriger`, { jour: jour(jourDe(l.le)), qui: l.reluePar, par: l.par })}{l.dit ? <> « <span data-donnee>{l.dit}</span> »</> : null}</p>
        ))}
        {r.relectures.length ? null : <p className="c-rf-relue">{phrase(`${F}.jamais_relue`)}</p>}
      </details>
    </li>
  );
}
export function ReglesFiscales({ d, geste, peut, onglets }: { d: Donnees; geste: (g: Geste) => void; peut: boolean; onglets: ReactNode }) {
  const aRelire = d.registre.filter((r) => r.aRelire);
  // Celles qui attendent un comptable d'abord ; celles qui ont fini, à la fin.
  const rang = (r: Regle) => (r.aRelire ? 0 : r.enVigueur ? 1 : 2), liste = [...d.registre].sort((a, b) => rang(a) - rang(b));
  const copier = () => {
    navigator.clipboard.writeText(reglesAEnvoyer(aRelire)).then(() => toast(phrase(`${F}.copie`)), () => toast(phrase(`${F}.pas_copie`), true));
  };
  return (
    <Cadre classe="c-rf" nom={titre(`${K}.onglet.regles`)} sous={phrase(`${F}.sous`)} onglets={onglets}
      geste={peut && aRelire.length ? <Bouton icone="copier" onClick={copier}>{titre(`${F}.copier`)}</Bouton> : null}
      cote={(
        <>
          <section className="c-au-carte" aria-labelledby="rg-lf">
            <div className="c-au-carte-tete"><h2 id="rg-lf">{titre(`${K}.r.lf.titre`)}</h2></div>
            <ol className="c-rf-pas">{['lire', 'ecrire', 'relire', 'publier'].map((e) => <li key={e}><b>{titre(`${K}.r.lf.${e}`)}</b><span>{phrase(`${K}.r.lf.${e}_quoi`)}</span></li>)}</ol>
          </section>
          <section className="c-au-carte" aria-labelledby="rg-hors">
            <div className="c-au-carte-tete"><h2 id="rg-hors">{titre(`${K}.r.hors.titre`)}</h2></div>
            <dl className="c-rf-ailleurs">{['paie', 'tva', 'retenue', 'echeances'].map((h) => <div key={h}><dt>{titre(`${K}.r.hors.${h}`)}</dt><dd>{phrase(`${K}.r.hors.${h}_ou`)}</dd></div>)}</dl>
          </section>
        </>
      )}>
      <section className="c-en-bloc" aria-labelledby="rg-registre">
        <header className="c-en-tete"><h2 id="rg-registre">{titre(`${F}.registre`)} <span className="c-au-n">{entier(d.registre.length)}</span></h2>
          <p>{aRelire.length ? maj(`${selon(aRelire.length, `${F}.a_relire`, { n: entier(aRelire.length) })}.`) : d.registre.length ? phrase(`${F}.toutes_relues`) : null}</p></header>
        {liste.length ? <ul>{liste.map((r) => <UneRegle key={r.id} r={r} aujourdhui={d.aujourdhui} relire={peut ? () => geste({ sorte: 'relire', regle: r }) : null} />)}</ul> : <Vide icone="info">{phrase(`${K}.r.vide`)}</Vide>}
      </section>
    </Cadre>
  );
}

// ── Formats officiels ───────────────────────────────────────────────────────────────────────────────────────────────
// Le registre que le code déclare (serveur/console/formats.ts) et ce que la plateforme en a fait : des comptes, toutes entreprises ensemble. Une pièce retenue ou refusée par
// la TTN demande un geste chez un client : elle passe devant.
const GROUPES: readonly { cle: string; qui: (f: Format) => boolean }[] = [
  { cle: 'geste', qui: (f) => f.alerte }, { cle: 'en_place', qui: (f) => f.etat === 'en_place' || f.etat === 'calcule' }, { cle: 'simule', qui: (f) => f.etat === 'simule' },
  { cle: 'sans_ecran', qui: (f) => f.etat === 'sans_ecran' }, { cle: 'pas_encore', qui: () => true },
];
// Ce que le format a fait, en phrases courtes ; seulement ce qui existe (« 3 acceptées », jamais « 0 refusée »).
function chiffresDuFormat(f: Format, aujourdhui: string): { texte: string; alerte?: boolean }[] {
  const c = f.chiffres ?? {};
  const n = (k: string) => (typeof c[k] === 'number' ? c[k] as number : 0);
  const compte = (k: string, cle: string) => selon(n(k), `${G}.${cle}`, { n: entier(n(k)) });
  // Le dernier, accordé à ce qu'il date : un fichier écrit, une pièce signée, une pièce acceptée.
  const dernier = (k: string) => (typeof c[k] === 'string' ? [{ texte: dire(`${G}.${f.code}.dernier`, { quand: quand(c[k] as string, aujourdhui) }) }] : []);
  if (f.code === 'teif') {
    return [{ texte: [compte('fichiers', 'teif.fichiers'), n('entreprises') ? compte('entreprises', 'teif.chez') : ''].filter(Boolean).join(' ') },
      ...(n('autres') ? [{ texte: compte('autres', 'teif.autres') }] : []), ...dernier('dernier'), { texte: compte('soumises', 'teif.soumises') }];
  }
  if (f.code === 'signature') {
    return [{ texte: compte('signees', 'signature.signees') }, ...(n('aSigner') ? [{ texte: compte('aSigner', 'signature.a_signer') }] : []), ...dernier('dernier')];
  }
  if (f.code === 'ttn') {
    const lignes = ([['retenues', 'retenues', true], ['refusees', 'refusees', true], ['acceptees', 'acceptees', false], ['deposees', 'deposees', false], ['enRoute', 'en_route', false],
      ['sansEnvoi', 'sans_envoi', false]] as const).filter(([k]) => n(k) > 0).map(([k, cle, alerte]) => ({ texte: compte(k, `ttn.${cle}`), alerte }));
    return lignes.length ? [...lignes, ...dernier('derniereAcceptee')] : [{ texte: dire(`${G}.ttn.rien`) }];
  }
  return [];
}
function UnFormat({ f, aujourdhui }: { f: Format; aujourdhui: string }) {
  const v = { version: f.version ?? '—' }, chiffres = chiffresDuFormat(f, aujourdhui);
  return (
    <li className="c-ff-format" data-code={f.code}>
      <div className="c-rf-quoi">
        <b>{titre(`${K}.f.${f.code}.nom`)}</b>
        <small>{maj(dire(`${K}.f.${f.code}.pour`))}{f.version ? <> · <span data-donnee>{f.code === 'teif' ? dire(`${G}.teif.version`, v) : f.version}</span></> : null}</small>
      </div>
      <div className="c-ff-fait">
        <p>{phrase(`${K}.f.${f.code}.fait`, v)}</p>
        {chiffres.length ? <ul>{chiffres.map((c) => <li key={c.texte} className={c.alerte ? 'c-ff-mal' : undefined}>{maj(c.texte)}</li>)}</ul> : null}
        {f.branche === false ? <p className="c-ff-attend">{phrase(`${G}.branche.${f.code === 'ttn' ? 'ttn' : 'digigo'}_non`)}</p> : null}
        <details>
          <summary>{titre(f.aVerifier ? `${F}.contre_et_verifier` : `${F}.contre`)}</summary>
          <p><b>{titre(`${G}.col.contre`)}</b> {phrase(`${K}.f.${f.code}.contre`, v)}</p>
          {f.aVerifier ? <p>{dire(`${G}.a_verifier`, { quoi: dire(`${K}.f.${f.code}.verifier`) })}.</p> : null}
        </details>
      </div>
    </li>
  );
}
export function FormatsOfficiels({ d, peut, onglets }: { d: Donnees; peut: boolean; onglets: ReactNode }) {
  const pris = new Set<string>();
  const groupes = GROUPES.map((g) => { const l = d.formats.filter((f) => !pris.has(f.code) && g.qui(f)); l.forEach((f) => pris.add(f.code)); return { cle: g.cle, l }; }).filter((g) => g.l.length);
  const de = (code: Format['code']) => d.formats.find((f) => f.code === code);
  // Ce qu'aucune version de SkanFact ne donnera seule : un accès, une adhésion, une homologation.
  const attendus = [de('ttn')?.branche === false ? 'ttn' : '', de('signature')?.branche === false ? 'digigo' : '', de('caisse')?.etat === 'non_homologue' ? 'nacef' : ''].filter(Boolean);
  return (
    <Cadre classe="c-ff" nom={titre(`${K}.onglet.formats`)} sous={phrase(`${F}.formats_sous`)} onglets={onglets}
      cote={(
        <section className="c-au-carte" aria-labelledby="rg-attendus">
          <div className="c-au-carte-tete"><h2 id="rg-attendus">{titre(`${F}.attendus.titre`)}</h2></div>
          {attendus.length ? <dl className="c-rf-ailleurs">{attendus.map((x) => <div key={x}><dt>{titre(`${F}.attendus.${x}`)}</dt><dd>{phrase(`${F}.attendus.${x}_quoi`)}</dd></div>)}</dl> : <p className="c-au-note">{phrase(`${F}.attendus.rien`)}</p>}
          <p className="c-au-note">{phrase(`${G}.note`)}</p>
        </section>
      )}>
      {groupes.map((g) => (
        <section key={g.cle} className="c-en-bloc c-ff-groupe" data-groupe={g.cle} aria-labelledby={`ff-${g.cle}`}>
          <header className="c-en-tete"><h2 id={`ff-${g.cle}`}>{g.cle === 'geste' ? <Icone nom="alerte" taille={16} /> : null}{titre(`${F}.groupe.${g.cle}`)} <span className="c-au-n">{entier(g.l.length)}</span></h2><p>{phrase(`${F}.groupe.${g.cle}_quoi`)}</p>{/* Chez qui : la file des envois les nomme, à la direction. */}{g.cle === 'geste' && peut ? <a href="#/service/travaux">{titre(`${F}.groupe.geste_voir`)}</a> : null}</header>
          <ul>{g.l.map((f) => <UnFormat key={f.code} f={f} aujourdhui={d.aujourdhui} />)}</ul>
        </section>
      ))}
    </Cadre>
  );
}
