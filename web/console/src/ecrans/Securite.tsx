// « Sécurité » (10 § 2.8, 03 § 6 ; serveur/console/routes.ts, GET /console/service/securite ; ../securite.ts, les mots ; docs/console.md C26, C53, C66, C67 et
// § 1.390.525), dans l'ordre où on se pose les questions : quelqu'un est-il attendu ; qui entre, et qui se fait refuser ; rien n'a-t-il changé dans ce qui est
// scellé ; nos clés sont-elles à jour ; et qui, de l'équipe, entre ici. Cinq règles :
//   - « à regarder » ne compte que ce qui attend quelqu'un : un compte freiné par des mots de passe faux est une règle qui a fait son travail, il se lit plus bas ;
//   - des codes faux après un bon mot de passe passent devant : quelqu'un connaît ce mot de passe. L'équipe d'abord, un accès à la console vaut tous les dossiers ;
//   - bloquer une adresse ferme l'entrée seule, une heure ou un jour : ceux qui sont déjà connectés continuent (0143) ; une attente se lève à l'appel de la personne ;
//   - une chaîne cassée ne se répare jamais : elle ouvre un incident, sur sa fiche réflexe. Elle se relit d'ici, toutes, ou une entreprise pour la direction (0142) ;
//   - un secret se suit par son nom et ses dates, jamais par sa valeur (0130) ; la technique ne reçoit ni nom ni adresse entière d'un client.
import { Fragment, useState } from 'react';
import { cite, dire, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { Bande, Barres, type Case } from '../graphes.tsx';
import { entier } from '../nombres.ts';
import { heureDe, jusqua, quand } from '../temps.ts';
import { Alerte, Bouton, Champ, Dialogue, Icone, Lien, maj, toast, Zone } from '../ui.tsx';
import {
  etatDeSecurite, laPreuve, leCertificat, lesConnexions, lesPassages, lesRegards, nomNumero, uneCassee, unMembre,
  type ARegarder, type Bloquee, type Chaines, type Demande, type Geste as GesteDuRegard, type Nommee, type Passage, type Regard, type Securite as LaSecurite,
} from '../securite.ts';
import { FenetreDuSecret, Secrets, type GesteSecret } from './Secrets.tsx';
import { abscisses, EnteteService, titreJour, useRelireTantQueRegarde, type AlertesEnCours, type Veille } from './Service.tsx';

const K = 'console.ecran.service';
const S = `${K}.se`;
type Donnees = LaSecurite & { veille: Veille; alertesEnCours: AlertesEnCours };
type Geste = GesteSecret | { sorte: 'bloquer'; adresse: string | null } | { sorte: 'debloquer'; b: Bloquee } | { sorte: 'lever'; r: ARegarder } | { sorte: 'relire'; client: Nommee | null };
type Faire = (g: Geste) => void;

// ── À regarder ─────────────────────────────────────────────────────────────────────────────────────
// Le premier seul porte le bouton principal. Ce qu'on ne peut pas faire d'ici (prévenir une personne) n'a pas de bouton : la phrase dit quoi faire.
function LeGeste({ g, premier, faire }: { g: GesteDuRegard; premier: boolean; faire: Faire }) {
  const ton = premier ? 'principal' as const : 'secondaire' as const;
  if (g.sorte === 'secret') return <Bouton petit ton={ton} onClick={() => faire({ sorte: 'renouvele', s: g.s })}>{titre(`${S}.sc.renouvele`)}</Bouton>;
  const [href, texte] = g.sorte === 'incident' ? g.ouvert ? [`#/service/incidents?sujet=${g.ouvert.id}`, titre(`${S}.ch.i.suivre`, { ref: g.ouvert.ref })] : [`#/service/incidents?ouvrir=${g.fiche}`, titre(`${S}.ch.i.ouvrir`)]
    : g.sorte === 'equipe' ? ['#/equipe', titre(`${S}.r.voir_equipe`)] : g.sorte === 'travaux' ? ['#/service/travaux', titre(`${S}.a.voir_travaux`)] : g.sorte === 'alerte' ? ['#/service/incidents?sujet=alerte', titre(`${S}.a.voir_alerte`)]
      : [`#/clients?vue=comptes&q=${encodeURIComponent(g.q)}`, titre(`${S}.a.voir_compte`)];
  return <Lien petit ton={ton} href={href}>{texte}</Lien>;
}
function ARegarderDAbord({ l, faire }: { l: readonly Regard[]; faire: Faire }) {
  const premier = l.find((x) => x.geste !== null) ?? null;
  if (!l.length) return null;
  return (
    <section className="c-en-bloc c-se-regards" aria-labelledby="se-regards">
      <div className="c-en-tete"><h2 id="se-regards">{titre(`${S}.a.titre`)}</h2></div>
      <ul>
        {l.map((x) => (
          <li key={x.cle} className="c-vs-sujet" data-regard={x.sorte}>
            <span className={`c-ligne-icone${x.ton === 'mal' ? ' c-urgent' : ''}`} aria-hidden="true"><Icone nom={x.sorte === 'secret' ? 'cadenas' : x.ton === 'mal' ? 'alerte' : 'horloge'} /></span>
            <div className="c-vs-sujet-texte">
              <b>{x.personne ? <><span data-donnee>{x.personne}</span>{'\u202f: '}</> : null}{x.nom}</b>
              {x.dit ? <p>{x.dit}</p> : null}
              {x.etat || x.faits.length || x.donnees.length ? <p className="c-vs-sujet-sous">{x.etat ? <span className={`c-au-ou c-au-ou-${x.ton}`}>{x.etat}</span> : null}{x.faits.map((f) => <Fragment key={f}> <span>{f}</span></Fragment>)}{x.donnees.map((f) => <Fragment key={f}> <span data-donnee>{f}</span></Fragment>)}</p> : null}
            </div>
            {x.geste ? <LeGeste g={x.geste} premier={x === premier} faire={faire} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Qui entre, et qui se fait refuser ───────────────────────────────────────────────────────────────────
// Les vingt-quatre dernières heures, puis une ligne par adresse ou par compte : ce qui est fermé, l'adresse qui frappe fort, ce qui attend, le reste.
const PREMIERS = 6;
function UnPassage({ p, faire }: { p: Passage; faire: Faire }) {
  const g = p.geste;
  return (
    <li className="c-se-passage" data-passage={p.cle.slice(0, p.cle.indexOf(':'))}>
      <p className="c-se-passage-nom"><b className={p.code ? 'c-mono' : undefined} data-donnee>{p.nom}</b>{p.sous ? <span data-donnee>{p.sous}</span> : null}</p>
      <div className="c-se-passage-dit">
        <p><span className={p.ton ? `c-au-ou c-au-ou-${p.ton}` : undefined}>{p.dit}</span>{p.faits.map((f) => <Fragment key={f}> <span className="c-se-fait">{f}</span></Fragment>)}</p>
        {p.motif ? <p data-donnee>{cite(p.motif)}</p> : null}
      </div>
      {g?.sorte === 'debloquer' ? <Bouton petit onClick={() => faire(g)} etiquette={titre(`${S}.ad.debloquer_aria`, { adresse: p.nom })}>{titre(`${S}.ad.debloquer`)}</Bouton>
        : g?.sorte === 'lever' ? <Bouton petit onClick={() => faire(g)}>{titre(`${S}.r.lever`)}</Bouton>
          : g ? <button type="button" className="c-lien-bouton" aria-label={titre(`${S}.ad.bloquer_aria`, { adresse: p.nom })} onClick={() => faire(g)}>{titre(`${S}.ad.bloquer`)}</button> : null}
    </li>
  );
}
function QuiEntre({ d, faire }: { d: Donnees; faire: Faire }) {
  const [tous, setTous] = useState(false);
  const x = lesConnexions(d), l = lesPassages(d), finies = d.adresses?.finies ?? [], sommes = d.heures.map((h) => h.reussies + h.codesFaux);
  // Une seule de plus se montre, plutôt qu'un bouton pour elle.
  const plie = l.length > PREMIERS + 1, vus = plie && !tous ? l.slice(0, PREMIERS) : l;
  return (
    <section className="c-en-bloc c-se-entree" aria-labelledby="se-entree">
      <div className="c-en-tete">
        <h2 id="se-entree">{titre(`${S}.p.titre`)}</h2><p>{titre(`${S}.p.depuis`)}</p>
        <Bouton petit onClick={() => faire({ sorte: 'bloquer', adresse: null })}>{titre(`${S}.ad.bloquer_une`)}</Bouton>
      </div>
      <p className="c-se-note c-se-legende"><b className={x.sansReussie ? undefined : 'c-se-repere'}>{x.reussies}</b> <b className={x.sansCodeFaux ? undefined : 'c-se-repere c-se-faux'}>{x.codes}</b> <span>{x.mots}</span></p>
      <div className="c-se-heures">
        <Barres valeurs={sommes} rouges={d.heures.map((h) => h.codesFaux)} haut={Math.max(1, ...sommes)} seuil={null} hauteur={54} etiquette={x.toutes}
          bulle={(i) => ({ titre: d.heures[i] ? heureDe(d.heures[i].heure) : '', lignes: [{ texte: titre(`${S}.c.reussies`), valeur: entier(d.heures[i]?.reussies ?? 0) }, { texte: titre(`${S}.c.codes`), valeur: entier(d.heures[i]?.codesFaux ?? 0) }] })}
          abscisses={abscisses(d.heures.map((h) => h.heure), '24h')} />
      </div>
      {vus.length ? <ul>{vus.map((p) => <UnPassage key={p.cle} p={p} faire={faire} />)}</ul> : <p className="c-se-note c-se-rien">{phrase(`${S}.p.vide`)}</p>}
      {plie ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={tous} onClick={() => setTous(!tous)}>{tous ? titre(`${K}.tr.b.moins`) : maj(dire(`${K}.tr.b.autres`, { n: entier(l.length - PREMIERS) }))}</button></p> : null}
      {finies.length ? <p className="c-se-note c-se-finies">{phrase(`${S}.ad.finies`, { liste: finies.map((f) => `${f.adresse} (${dire(f.levee ? `${S}.ad.levee` : `${S}.ad.finie`, { quand: quand(f.fin, d.aujourdhui) })})`).join(', ') })}</p> : null}
    </section>
  );
}

// ── Les pièces scellées ───────────────────────────────────────────────────────────────────────
const TON_JOUR: Record<Chaines['jours'][number]['etat'], Case['ton']> = { bon: 'bon', casse: 'grave', rien: 'nonmesure' };
const casesDesJours = (jours: Chaines['jours']): Case[] => jours.map((j) => ({ ton: TON_JOUR[j.etat], contenu: { titre: titreJour(j.jour), lignes: [{ texte: dire(`${S}.ch.jour.${j.etat}`) }] } }));
// La relecture demandée : où elle en est (le serveur la prend dans la minute), ou ce qu'elle a trouvé.
function DemandeEnCours({ d, aujourdhui }: { d: Demande; aujourdhui: string }) {
  const sur = d.toutes ? dire(`${S}.ch.r.toutes`) : d.entreprise ? nomNumero(d.entreprise) : dire(`${S}.ch.r.une`);
  const qui = phrase(`${S}.ch.r.qui`, { par: d.par, quand: quand(d.demandeeLe, aujourdhui), sur });
  if (d.finieLe) {
    return (
      <p className="c-se-note" data-relecture="finie">
        {qui} {phrase(d.cassees ? `${S}.ch.r.finie_casse` : `${S}.ch.r.finie`, {
          quand: quand(d.finieLe, aujourdhui), chaines: selon(d.faites, `${S}.ch.chaines`, { n: entier(d.faites) }), pieces: selon(d.pieces, `${S}.ch.pieces`, { n: entier(d.pieces) }), cassees: selon(d.cassees, `${S}.ch.cassees`),
        })}
      </p>
    );
  }
  const total = d.total ?? 0;
  return (
    <div className="c-se-relecture" data-relecture="en-cours">
      <p>{qui}</p>
      {d.commencee && d.total !== null ? (
        <>
          <div className="c-se-jauge" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={d.faites} aria-label={titre(`${S}.ch.r.jauge`)}>
            <span style={{ width: `${total ? Math.round((100 * d.faites) / total) : 100}%` }} />
          </div>
          <p>{phrase(`${S}.ch.r.avance`, { faites: entier(d.faites), total: selon(total, `${S}.ch.chaines`, { n: entier(total) }), pieces: selon(d.pieces, `${S}.ch.pieces`, { n: entier(d.pieces) }) })}</p>
        </>
      ) : <p>{phrase(`${S}.ch.r.attend`)}</p>}
      {d.arretee ? <Alerte ton="attention"><span>{phrase(`${S}.ch.r.arretee`, { quand: quand(d.nouvelleLe ?? d.demandeeLe, aujourdhui) })}</span></Alerte> : null}
    </div>
  );
}

function LaPreuve({ c, d, faire }: { c: Chaines | undefined; d: Donnees; faire: Faire }) {
  const [verifie, setVerifie] = useState(false);
  const p = laPreuve(c, d.aujourdhui), enCours = !!c?.demande && !c.demande.finieLe;
  return (
    <section className="c-en-bloc c-se-chaine" aria-labelledby="se-chaine">
      <div className="c-en-tete"><h2 id="se-chaine">{titre(`${S}.ch.titre`)}</h2><p><span className={`c-pn-etat c-pn-etat-${p.ton}`}>{p.etat}</span></p></div>
      {p.dit ? <p className="c-se-note">{p.dit}</p> : null}
      {c ? (
        <>
          <div className="c-se-jours">
            <Bande petite cases={casesDesJours(c.jours)} etiquette={phrase(`${S}.ch.frise_aria`)} />
            <p className="c-vs-axe" aria-hidden="true"><span>{titre(`${S}.ch.frise_debut`)}</span><span>{titre('console.ecran.temps.aujourdhui')}</span></p>
          </div>
          {c.cassees.length ? (
            <ul>
              {c.cassees.map((x, i) => {
                const y = uneCassee(x, d.aujourdhui), e = x.entreprise;
                return (
                  <li key={`${x.sorte}-${x.quoi}-${x.le ?? ''}-${i}`} className="c-se-cassee">
                    <p className="c-se-passage-nom">{e ? <a href={`#/clients/${e.id}`} data-donnee>{nomNumero(e)}</a> : <b>{titre(`${S}.ch.c.cachee`)}</b>}<span>{y.sorte}</span></p>
                    <div className="c-se-passage-dit"><p><span className="c-au-ou c-au-ou-mal">{y.ou}</span>{y.vue ? <> <span className="c-se-fait">{y.vue}</span></> : null}</p></div>
                    {d.role === 'direction' && e ? <Bouton petit desactive={enCours} onClick={() => faire({ sorte: 'relire', client: e })} etiquette={titre(`${S}.ch.c.relire_aria`, { nom: e.nom })}>{titre(`${S}.ch.c.relire`)}</Bouton> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {c.demande ? <DemandeEnCours d={c.demande} aujourdhui={d.aujourdhui} /> : null}
          <p className="c-vs-suite">
            {enCours ? <span>{phrase(`${S}.ch.r.une_a_la_fois`)}</span> : <button type="button" className="c-lien-bouton" onClick={() => faire({ sorte: 'relire', client: null })}>{titre(`${S}.ch.r.bouton`)}</button>}
            <button type="button" className="c-lien-bouton" aria-expanded={verifie} aria-controls="se-verifie" onClick={() => setVerifie(!verifie)}>{titre(`${S}.ch.p.titre`)}</button>
          </p>
          {verifie ? (
            <div className="c-se-verifie" id="se-verifie">
              <dl>
                {(['liens', 'contenu', 'caisse', 'journal'] as const).map((x) => <div key={x}><dt>{titre(`${S}.ch.p.${x}`)}</dt><dd>{phrase(`${S}.ch.p.${x}_sous`, { lot: entier(c.parLot), contenus: entier(c.contenusParLot) })}</dd></div>)}
              </dl>
              <p>{phrase(`${S}.ch.jamais_reparer`)}</p>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

// ── L'équipe ────────────────────────────────────────────────────────────────────────────────────────
function LEquipe({ d }: { d: Donnees }) {
  const { moi } = useConsole();
  return (
    <section className="c-en-bloc c-se-equipe" aria-labelledby="se-equipe">
      <div className="c-en-tete"><h2 id="se-equipe">{titre(`${S}.e.titre`)}</h2>{d.role === 'direction' ? <a href="#/equipe">{titre(`${S}.e.gerer`)}</a> : null}</div>
      <ul>
        {d.equipe.map((m) => {
          const x = unMembre(m, d.aujourdhui);
          return (
            <li key={m.id} className="c-se-membre" data-membre={m.id}>
              <p className="c-se-passage-nom"><span><b data-donnee>{m.nom}</b>{m.id === moi.utilisateur ? ` ${dire(`${S}.e.toi`)}` : ''}</span><span>{titre(`console.ecran.role.${m.role}`)}</span></p>
              <p><span className={x.sansCode ? 'c-se-mal' : undefined}>{x.code}</span>{x.fautes ? <span className="c-se-mal">{x.fautes}</span> : null}</p>
              <p><span>{x.sessions}</span><span>{x.appareils}{x.noms ? <>{'\u202f: '}<span data-donnee>{x.noms}</span></> : null}</span></p>
              <p><span>{x.derniere}</span><span className={x.peuDeSecours ? 'c-se-mal' : undefined}>{x.secours}</span></p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ── À côté : le certificat, qui commande le serveur, ce qui freine ─────────────────────────────────────────────────────
function Cote({ d }: { d: Donnees }) {
  const c = leCertificat(d), actives = d.cles?.filter((x) => !x.retiree) ?? [], retirees = d.cles?.filter((x) => x.retiree) ?? [];
  return (
    <>
      <section className="c-au-carte c-se-certificat" aria-labelledby="se-certificat">
        <div className="c-au-carte-tete"><h2 id="se-certificat">{titre(`${S}.k.certificat`)}</h2><span className={`c-au-ou c-au-ou-${c.ton}`}>{c.etat}</span></div>
        <p>{c.dit}</p>
      </section>
      <section className="c-au-carte c-se-cles" aria-labelledby="se-cles">
        <div className="c-au-carte-tete"><h2 id="se-cles">{titre(`${S}.cl.titre`)}</h2></div>
        {d.cles === null ? <p className="c-se-mal">{phrase(`${S}.cl.illisible`)}</p> : actives.length === 0 ? <p>{phrase(`${S}.cl.aucune`)}</p>
          : <ul className="c-se-cles-liste">{actives.map((x) => <li key={x.id}><Icone nom="cadenas" /><span className="c-mono" data-donnee>{x.id}</span></li>)}</ul>}
        {d.cles !== null ? <p className="c-au-note">{phrase(`${S}.cl.sous`)}</p> : null}
        {retirees.length ? <p className="c-au-note">{maj(selon(retirees.length, `${S}.cl.retirees`))}{'\u202f: '}<span data-donnee>{retirees.map((x) => x.id).join(', ')}</span></p> : null}
      </section>
      <section className="c-au-carte c-se-regles" aria-labelledby="se-regles">
        <div className="c-au-carte-tete"><h2 id="se-regles">{titre(`${S}.g.titre`)}</h2></div>
        <ul className="c-se-regles-liste">{d.regles.map((r) => <li key={r.nom} data-regle={r.nom}><b>{titre(`${S}.g.${r.nom}.nom`)}</b><span>{phrase(`${S}.g.${r.nom}.dit`, r.valeurs)}</span></li>)}</ul>
        <p className="c-au-note">{phrase(`${S}.g.pied`)}</p>
        {d.role === 'direction' ? <p className="c-vs-suite"><a href="#/reglages?onglet=pilotage">{titre(`${S}.g.regler`)}</a></p> : null}
      </section>
    </>
  );
}

// ── Les gestes sur une adresse ──────────────────────────────────────────────────────────────────────────────────────
// Une adresse qui a la forme d'une adresse : quatre nombres de 0 à 255 (IPv4), ou des groupes hexadécimaux séparés par des
// deux-points (IPv6). La base, elle, la lit en entier ; ceci ne fait que refuser tôt ce qui n'en est clairement pas une.
function adresseLisible(a: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  if (v4) return v4.slice(1).every((n) => Number(n) <= 255);
  return a.includes(':') && /^[0-9a-f:.]+$/i.test(a);
}

function FenetreBloquer({ adresse, durees, fermer, fait }: { adresse: string | null; durees: number[]; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [ip, setIp] = useState(adresse ?? '');
  const [heures, setHeures] = useState(durees[0] ?? 1);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: 'adresse' | 'motif'; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fauter = (champ: 'adresse' | 'motif', texte: string) => { setRefus(texte); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const envoyer = () => {
    if (ip.trim().length < 2) { fauter('adresse', phrase(`${S}.ad.f.adresse_vide`)); return; }
    // Les champs se refusent dans leur ordre : une adresse illisible avant le motif, sans attendre le serveur (recette du
    // 22/10/2026 : « 999.1.2.3 » passait le premier essai, refusé pour son motif seul). Le serveur relit l'adresse en entier.
    if (!adresseLisible(ip.trim())) { fauter('adresse', phrase(`${S}.ad.f.adresse_illisible`)); return; }
    if (motif.trim().length < 3) { fauter('motif', phrase('console.ecran.geste.motif_court')); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', '/console/service/securite/adresses', { adresse: ip.trim(), heures, motif: motif.trim() });
        if (!res) return;
        if (res.statut === 201) { toast(phrase(`${S}.ad.f.fait`, { adresse: ip.trim() })); fait(); return; }
        setRefus(refusDe(res));
        setFaute((f) => ({ champ: res.corps.champ === 'motif' ? 'motif' : 'adresse', n: (f?.n ?? 0) + 1 }));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${S}.ad.f.titre`)} sous={adresse ?? undefined} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${S}.ad.f.bouton`)}</Bouton>
      </>}>
      {adresse ? null : (
        <Champ libelle={titre(`${S}.ad.f.adresse`)} aide={phrase(`${S}.ad.f.adresse_aide`)} valeur={ip} changer={setIp} placeholder="196.203.12.34"
          autoComplete="off" faute={faute?.champ === 'adresse'} n={faute?.n ?? 0} />
      )}
      <div className="c-champ">
        <span className="c-champ-libelle" id="se-bloquer-duree">{titre(`${S}.ad.f.duree`)}</span>
        <div className="c-pilules c-in-pilules" role="group" aria-labelledby="se-bloquer-duree">
          {durees.map((h) => (
            <button key={h} type="button" className="c-pilule" aria-pressed={heures === h} onClick={() => setHeures(h)}>{maj(dire(`${S}.ad.f.heures_${h === 1 ? '1' : 'n'}`, { n: h }))}</button>
          ))}
        </div>
      </div>
      <Alerte ton="attention"><span>{phrase(`${S}.ad.f.partagee`)}</span></Alerte>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre(`${K}.al.geste.ce_qui_va`)}</span>
        <ul>
          <li>{phrase(`${S}.ad.f.p1`)}</li>
          <li>{phrase(`${S}.ad.f.p2`)}</li>
          <li>{phrase(`${S}.ad.f.p3`)}</li>
        </ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${S}.ad.f.motif_aide`)} valeur={motif} changer={setMotif} faute={faute?.champ === 'motif'} n={faute?.n ?? 0} />
      <p className="c-al-qui">{phrase(`${K}.al.geste.qui`, { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

function FenetreDebloquer({ b, aujourdhui, fermer, fait }: { b: Bloquee; aujourdhui: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((x) => x + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', `/console/service/securite/adresses/${b.id}/debloquer`, { motif: motif.trim() });
        if (!res) return;
        if (res.statut === 200) { toast(phrase(`${S}.ad.d.fait`, { adresse: b.adresse })); fait(); return; }
        setRefus(refusDe(res));
        setFaute((x) => x + 1);
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${S}.ad.d.titre`)} sous={b.adresse} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre(`${S}.ad.d.garder`)}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${S}.ad.d.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre(`${K}.al.geste.ce_qui_va`)}</span>
        <ul>
          <li>{phrase(`${S}.ad.d.p1`, { jusqua: jusqua(b.jusquAu, aujourdhui) })}</li>
          <li>{phrase(`${S}.ad.d.p2`)}</li>
        </ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${S}.ad.d.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} premier />
      <p className="c-al-qui">{phrase(`${K}.al.geste.qui`, { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Le geste : relire maintenant ────────────────────────────────────────────────────────────────────────────────────
// Toutes les chaînes (la direction et la technique), ou celles d'une entreprise nommée par son numéro de client (la
// direction seule : la technique ne reçoit aucun identifiant de client).
function FenetreRelire({ role, client, fermer, fait }: { role: LaSecurite['role']; client: Nommee | null; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [une, setUne] = useState(client !== null);
  const [numero, setNumero] = useState(client?.numero ?? '');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: 'numero' | 'motif'; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fauter = (champ: 'numero' | 'motif', texte: string) => { setRefus(texte); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const envoyer = () => {
    const cible = une ? (client && !client.numero ? client.id : numero.trim()) : null;
    if (une && !cible) { fauter('numero', phrase(`${S}.ch.r.f.numero_vide`)); return; }
    if (motif.trim().length < 3) { fauter('motif', phrase('console.ecran.geste.motif_court')); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', '/console/service/securite/relire', { client: cible, motif: motif.trim() });
        if (!res) return;
        if (res.statut === 201) { toast(phrase(`${S}.ch.r.f.fait`)); fait(); return; }
        setRefus(refusDe(res));
        if (res.corps.champ === 'motif') setFaute((f) => ({ champ: 'motif', n: (f?.n ?? 0) + 1 }));
        else if (une) setFaute((f) => ({ champ: 'numero', n: (f?.n ?? 0) + 1 }));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${S}.ch.r.f.titre`)} sous={client ? nomNumero(client) : undefined} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${S}.ch.r.f.bouton`)}</Bouton>
      </>}>
      {role === 'direction' && !client ? (
        <div className="c-champ">
          <span className="c-champ-libelle" id="se-relire-quoi">{titre(`${S}.ch.r.f.quoi`)}</span>
          <div className="c-pilules c-in-pilules" role="group" aria-labelledby="se-relire-quoi">
            <button type="button" className="c-pilule" aria-pressed={!une} onClick={() => setUne(false)}>{maj(dire(`${S}.ch.r.toutes`))}</button>
            <button type="button" className="c-pilule" aria-pressed={une} onClick={() => setUne(true)}>{maj(dire(`${S}.ch.r.f.une`))}</button>
          </div>
        </div>
      ) : null}
      {/* Le champ se garde en place (caché, jamais retiré) : choisir « une entreprise » ne pousse pas le motif sous le curseur. */}
      {role === 'direction' && !client ? (
        <div className={une ? undefined : 'c-invisible'} aria-hidden={!une || undefined}>
          <Champ libelle={titre(`${S}.ch.r.f.numero`)} aide={phrase(`${S}.ch.r.f.numero_aide`)} valeur={numero} changer={setNumero}
            placeholder="E-0012" autoComplete="off" faute={faute?.champ === 'numero'} n={faute?.n ?? 0} />
        </div>
      ) : null}
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre(`${K}.al.geste.ce_qui_va`)}</span>
        <ul>
          <li>{phrase(`${S}.ch.r.f.p1`)}</li>
          <li>{phrase(`${S}.ch.r.f.p2`)}</li>
          <li>{phrase(`${S}.ch.r.f.p3`)}</li>
        </ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${S}.ch.r.f.motif_aide`)} valeur={motif} changer={setMotif} faute={faute?.champ === 'motif'} n={faute?.n ?? 0} />
      <p className="c-al-qui">{phrase(`${K}.al.geste.qui`, { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Le geste : lever l'attente d'un compte ──────────────────────────────────────────────────────────────────────────
export function FenetreLever({ r, fermer, fait }: { r: Pick<ARegarder, 'id' | 'erreurs' | 'qui' | 'adresse'>; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((x) => x + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', `/console/service/securite/attentes/${r.id}/lever`, { motif: motif.trim() });
        if (!res) return;
        if (res.statut === 200) { toast(phrase(`${S}.l.fait`)); fait(); return; }
        setRefus(refusDe(res));
        if (res.corps.champ === 'motif') setFaute((x) => x + 1);
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${S}.l.titre`)} sous={r.qui ?? r.adresse ?? undefined} sousDonnee fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre(`${S}.l.garder`)}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(`${S}.l.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre(`${K}.al.geste.ce_qui_va`)}</span>
        <ul>
          <li>{phrase(`${S}.l.p1`, { n: entier(r.erreurs) })}</li>
          <li>{phrase(`${S}.l.p2`)}</li>
          <li>{phrase(`${S}.l.p3`)}</li>
        </ul>
      </div>
      {/* Le refus reste jusqu'au clic suivant : effacé à la frappe, il ferait remonter le bouton sous le curseur. */}
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${S}.l.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase(`${K}.al.geste.qui`, { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── L'écran ───────────────────────────────────────────────────────────────────────────────────────
export function Securite() {
  const [l, relire] = useLecture<Donnees>('/console/service/securite', 'service-securite');
  const d = l.etat === 'lu' ? l.donnees : null, etat = d ? etatDeSecurite(d) : null;
  // Une relecture en cours se suit de près (toutes les cinq secondes) ; sinon, chaque minute.
  useRelireTantQueRegarde(relire, d?.chaines?.demande && !d.chaines.demande.finieLe ? 5_000 : undefined);
  const [geste, setGeste] = useState<Geste | null>(null);
  const fermer = () => setGeste(null), fait = () => { setGeste(null); relire(); };
  return (
    <div className="c-au c-vs c-se">
      <section className="c-au-fil">
        <EnteteService vue="securite" d={d} relire={relire} occupe={l.etat === 'lu' && l.enCours} dit={etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span> <span>{etat.suite}</span></p> : null} />
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d ? <><ARegarderDAbord l={lesRegards(d)} faire={setGeste} /><QuiEntre d={d} faire={setGeste} /><LaPreuve c={d.chaines} d={d} faire={setGeste} /><Secrets secrets={d.secrets} aujourdhui={d.aujourdhui} faire={setGeste} /><LEquipe d={d} /></> : null}
      </section>
      <aside className="c-au-cote">{d ? <Cote d={d} /> : null}</aside>
      {geste?.sorte === 'lever' ? <FenetreLever r={geste.r} fermer={fermer} fait={fait} /> : null}
      {d && geste?.sorte === 'bloquer' ? <FenetreBloquer adresse={geste.adresse} durees={d.dureesBlocage ?? [1, 24]} fermer={fermer} fait={fait} /> : null}
      {d && geste?.sorte === 'debloquer' ? <FenetreDebloquer b={geste.b} aujourdhui={d.aujourdhui} fermer={fermer} fait={fait} /> : null}
      {d && geste?.sorte === 'relire' ? <FenetreRelire role={d.role} client={geste.client} fermer={fermer} fait={fait} /> : null}
      {d && (geste?.sorte === 'noter' || geste?.sorte === 'renouvele' || geste?.sorte === 'retirer') ? <FenetreDuSecret geste={geste} aujourdhui={d.aujourdhui} fermer={fermer} fait={fait} /> : null}
    </div>
  );
}
