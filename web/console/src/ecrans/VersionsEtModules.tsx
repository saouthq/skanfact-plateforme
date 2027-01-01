// « Versions et modules », en une page (docs/console.md § 1.390.494 ; le dessin du 25/12/2026). En tête, la version d'avant, celle en ligne et la
// prochaine : revenir en arrière se trouve sans chercher. Dessous, la part des pannes sur trois jours, coupée à la mise en ligne ; puis les modules,
// et le volet de celui qu'on choisit : à qui l'ouvrir, avec les noms, ce qui s'est passé depuis, et le geste. Chacun lit ce que son rôle ouvre : la
// technique, les versions ; le support, les modules ; la direction, les deux. Le détail (l'historique, les consignes, la machine) est dans « Toutes
// les versions » (Versions.tsx) ; les exceptions d'une entreprise, dans Modules.tsx. Le calcul est pur (versions-modules.ts).
import { useId, useState, type ReactNode } from 'react';
import { OUVRE } from '../adresses.ts';
import { nomDesVersions } from '../Cadre.tsx';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { Courbe, echelle, type Contenu } from '../graphes.tsx';
import { cite, dire, phrase, selon, titre } from '../langue.ts';
import { entier, pourCent } from '../nombres.ts';
import { heureDe, jourDe, jourDuMois, jourProche, jusqua, quand } from '../temps.ts';
import { Alerte, Bouton, Champ, Icone, Lien, maj, MenuLigne, toast, Vide, type ActionLigne } from '../ui.tsx';
import { nomDeVersion } from '../version.ts';
import {
  barreDe, bouge, controles, CRANS, cranDe, etatDuCran, pannesAutour, sante, type EtatDeModule, type Nommee, type Ouverture, type Part,
} from '../versions-modules.ts';
import {
  derniersChangements, enVigueur, ETATS, etatQuiVaut, FenetreAnnuler, FenetreModule, FenetreRetour, leJour, Modules, nomEtat, Pastille, type Donnees as DonneesModules, type Module, type Pose,
  type Trace,
} from './Modules.tsx';
import { OngletsDuMenu } from './OngletsDuMenu.tsx';
import { useRelireTantQueRegarde } from './Service.tsx';
import { gelEnCours, lesRegards, retenuesDe, retourOuvert, type Geste as GesteVersion } from '../mises-en-ligne.ts';
import { FenetreGeste, type Donnees as DonneesVersions } from './Versions.tsx';

const K = 'console.ecran.vm';
const V = 'console.ecran.service.ve';
const M = 'console.ecran.modules';
const PAGE = '#/versions';

// ── Ce qui arrête les mises en ligne ────────────────────────────────────────────────────────────────────────────
// Les mots de « Toutes les versions » (lesRegards) ; puis un gel ou un retour en cours, avec de quoi les lever.
function Bandeaux({ d, geste }: { d: DonneesVersions; geste: (g: GesteVersion) => void }) {
  const gel = gelEnCours(d), retour = retourOuvert(d);
  return (
    <>
      {!d.suiveur ? <Alerte ton="attention">{phrase(`${V}.b.illisible`)}</Alerte> : null}
      {lesRegards(d).filter((x) => x.sorte === 'silence' || x.sorte === 'echec' || x.sorte === 'consignes').map((x) => (
        <Alerte key={x.cle} ton="attention"><span><b>{x.nom}.</b> {x.dit}{x.message ? <span className="c-sous c-mono" data-donnee> {x.message}</span> : null}</span>
          {x.geste?.sorte === 'alerte' ? <span><Lien petit href="#/service/incidents?sujet=alerte">{titre(`${V}.a.voir_alerte`)}</Lien></span> : null}</Alerte>
      ))}
      {gel ? (
        <Alerte ton="attention">
          <span>{phrase(`${V}.b.gel`, { jusqua: gel.jusquAu ? jusqua(gel.jusquAu, d.aujourdhui) : '', par: gel.par, motif: gel.motif })}</span>
          <span><Bouton petit onClick={() => geste({ sorte: 'lever', consigne: gel })}>{titre(`${V}.b.lever_gel`)}</Bouton></span>
        </Alerte>
      ) : null}
      {retour?.version ? (
        <Alerte ton="info">
          <span>{phrase(d.suiveur?.consignesLues ? `${V}.b.retour` : `${V}.b.retour_pas_lu`, { version: nomDeVersion(retour.version, d.numeros), par: retour.par })}</span>
          <span><Bouton petit onClick={() => geste({ sorte: 'lever', consigne: retour })}>{titre(`${V}.b.annuler_retour`)}</Bouton></span>
        </Alerte>
      ) : null}
    </>
  );
}

// ── Les trois versions ────────────────────────────────────────────────────────────────
function Etat({ ton, children }: { ton: 'bon' | 'attend' | 'mal' | 'calme'; children: string }) {
  return <p className={`c-au-ou c-au-ou-${ton} c-vm-etat`}>{maj(children)}</p>;
}
function UneVersion({ nom, version, d, ici, children }: { nom: string; version: string | null; d: DonneesVersions; ici?: true; children: ReactNode }) {
  return (
    <div className={`c-vm-v${ici ? ' c-vm-v-ici' : ''}`}>
      <h2>{nom}</h2>
      {version ? <b className="c-vm-num" data-donnee title={version}>{nomDeVersion(version, d.numeros)}</b> : null}
      {children}
    </div>
  );
}
// Pendant combien de temps celle d'avant a tourné : un jour et ses heures, ou deux dates.
function pendant(du: string, au: string, aujourdhui: string): string {
  const a = jourDe(du), b = jourDe(au);
  return a === b ? dire(`${K}.avant_le_jour`, { quand: jourProche(a, aujourdhui), de: heureDe(du), a: heureDe(au) }) : dire(`${K}.avant_du_au`, { du: jourDuMois(a), au: jourDuMois(b) });
}
function LesVersions({ d, geste }: { d: DonneesVersions; geste: (g: GesteVersion) => void }) {
  const s = d.suiveur, p = d.prochaine, avant = d.avant, enLigne = d.historique.find((l) => l.statut === 'en_service');
  const retenues = retenuesDe(d), gel = gelEnCours(d), retour = retourOuvert(d);
  const va = sante(d.effets, s?.version ?? null);
  const c = p ? controles(p, s?.verification ?? 'toutes') : null;
  const geler = gel || !s ? null : <Bouton petit onClick={() => geste({ sorte: 'geler' })}>{titre(`${K}.geler`)}</Bouton>;
  return (
    <section className="c-vm-trois" aria-label={titre(`${K}.trois`)}>
      <UneVersion nom={titre(`${K}.avant`)} version={avant?.version ?? null} d={d}>
        {avant ? <p className="c-vm-dit">{maj(pendant(avant.le, enLigne?.le ?? d.maintenant, d.aujourdhui))}</p> : <p className="c-vm-dit">{phrase(`${K}.avant_rien`)}</p>}
        {avant && avant.possible && !retour && !retenues.has(avant.version)
          ? <div className="c-vm-gestes"><Bouton petit icone="retour" onClick={() => geste({ sorte: 'revenir', version: avant.version })}>{titre(`${K}.y_revenir`)}</Bouton></div>
          : avant && !retour ? <Etat ton="calme">{dire(retenues.has(avant.version) ? `${K}.avant_retenue` : `${K}.avant_vieille`)}</Etat> : null}
      </UneVersion>
      <UneVersion nom={titre(`${K}.en_ligne`)} version={s?.version ?? null} d={d} ici>
        {s?.version ? (
          <>
            <p className="c-vm-dit">{maj([s.installeeLe ? dire(`${K}.depuis`, { quand: quand(s.installeeLe, d.aujourdhui) }) : dire(`${K}.depuis_inconnu`), va.pannes ? dire(`${K}.pannes.${va.pannes}`) : ''].filter(Boolean).join(', '))}</p>
            {va.etat === 'regarder' ? <Etat ton="mal">{dire(`${K}.sante.regarder`, { quoi: va.pire.map((x) => dire(`${V}.e.pire.${x}`).toLowerCase()).join(', ') })}</Etat>
              : <Etat ton={va.etat === 'bien' ? 'bon' : 'calme'}>{dire(`${K}.sante.${va.etat}`)}</Etat>}
          </>
        ) : <p className="c-vm-dit">{phrase(`${V}.b.illisible`)}</p>}
      </UneVersion>
      <UneVersion nom={titre(p?.etat === 'prete' ? `${K}.prete` : `${K}.prochaine`)} version={p?.version ?? null} d={d}>
        {p ? (
          <>
            <p className="c-vm-dit c-vm-titre" data-donnee title={p.titre}>{p.titre}</p>
            {p.etat === 'prete' || p.etat === 'attend_verification' || p.etat === 'attend_preuves'
              ? c && c.sur ? <Etat ton={c.passes === c.sur ? 'bon' : 'attend'}>{selon(c.passes, `${K}.controles`, { sur: c.sur })}</Etat> : <Etat ton="bon">{dire(`${V}.etat.${p.etat}`)}</Etat>
              : <Etat ton={p.etat === 'rouge' || p.etat === 'echouee' ? 'mal' : 'attend'}>{dire(`${V}.etat.${p.etat}`)}</Etat>}
            <div className="c-vm-gestes">
              {p.etat !== 'retenue' ? <Bouton petit onClick={() => geste({ sorte: 'retenir', version: p.version })}>{titre(`${K}.retenir`)}</Bouton> : null}{geler}
            </div>
          </>
        ) : (
          <>
            <b className="c-vm-num c-vm-rien">{titre(`${K}.rien`)}</b>
            <p className="c-vm-dit">{phrase(s ? `${K}.rien_sous` : `${V}.p.sans_suiveur`)}</p>
            {geler ? <div className="c-vm-gestes">{geler}</div> : null}
          </>
        )}
      </UneVersion>
    </section>
  );
}

// ── La part des pannes, avant et après ─────────────────────────────────────────────────────────
function LesPannes({ d }: { d: DonneesVersions }) {
  const { points, pas } = d.courbe, le = d.suiveur?.installeeLe ?? null;
  const x = pannesAutour(points, pas, le);
  const valeurs = [...x.avant, ...x.apres].flatMap((v) => (v === null ? [] : [v]));
  // Une échelle d'au moins 0,2 % : sans panne, la ligne reste au pied au lieu de remplir le cadre avec des miettes.
  const { haut, graduations } = echelle(Math.max(0.2, ...valeurs), 2);
  const debut = Date.parse(points[0]?.debut ?? d.maintenant), duree = pas * points.length;
  // Les autres mises en ligne de ces trois jours : un trait, leur version dans la bulle.
  const poses = d.historique.filter((l) => l.ok && Date.parse(l.le) >= debut);
  const indice = (iso: string) => Math.min(points.length - 1, Math.floor((Date.parse(iso) - debut) / pas));
  const marques = [...new Set(poses.map((l) => indice(l.le)))].filter((i) => i !== x.ligne).map((i) => ({ i, texte: '' }));
  if (x.ligne !== null && le) marques.push({ i: x.ligne, texte: maj(dire(`${K}.mise_en_ligne`, { jour: jourDuMois(jourDe(le)), heure: heureDe(le) })) });
  const bulle = (i: number): Contenu => {
    const p = points[i];
    if (!p) return { titre: '', lignes: [] };
    const fin = new Date(Date.parse(p.debut) + pas).toISOString();
    const lignes: Contenu['lignes'] = p.n ? [{ texte: dire(`${K}.bulle.pannes`), valeur: dire(`${K}.sur`, { a: entier(p.pannes), b: entier(p.n) }) }, { texte: dire(`${K}.bulle.part`), valeur: pourCent(p.pannes / p.n, 2) }]
      : [{ texte: dire(`${K}.bulle.aucune`) }];
    for (const l of poses.filter((y) => indice(y.le) === i)) lignes.push({ texte: maj(dire(`${K}.bulle.arrivee`, { heure: heureDe(l.le) })), valeur: nomDeVersion(l.version, d.numeros) });
    return { titre: maj(dire(`${K}.bulle.titre`, { jour: jourDuMois(jourDe(p.debut)), de: heureDe(p.debut), a: heureDe(fin) })), lignes };
  };
  // Un repère à chaque minuit, et « maintenant » au bout : il vaut pour aujourd'hui, dont le minuit serait trop près de lui pour se lire.
  const minuits = points.filter((p, i) => i > 0 && jourDe(p.debut) !== jourDe(points[i - 1]?.debut ?? p.debut) && jourDe(p.debut) !== d.aujourdhui);
  const abscisses = [{ x: 0, texte: jourDuMois(jourDe(points[0]?.debut ?? d.maintenant)) }, ...minuits.map((p) => ({ x: (Date.parse(p.debut) - debut) / duree, texte: jourDuMois(jourDe(p.debut)) })), { x: 1, texte: dire(`${K}.maintenant`) }];
  return (
    <section className="c-vm-pannes" aria-labelledby="vm-pannes">
      <div className="c-vm-tete"><h2 id="vm-pannes">{titre(`${K}.pannes_titre`)}</h2><p className="c-sous">{titre(`${K}.trois_jours`)}</p></div>
      {x.mesures ? (
        <Courbe series={[{ cle: 'avant', valeurs: x.avant }, { cle: 'trafic', valeurs: x.apres }]} haut={haut} hauteur={128} marques={marques} peu={x.peu}
          graduations={graduations.map((v) => ({ valeur: v, texte: v === 0 ? '' : pourCent(v / 100, v < 1 ? 1 : 0) }))} abscisses={abscisses} etiquette={titre(`${K}.pannes_titre`)} bulle={bulle} />
      ) : <Vide icone="info">{phrase(`${K}.pannes_peu`)}</Vide>}
    </section>
  );
}

// ── Les modules ──────────────────────────────────────────────────────────────────
type Fenetre = { sorte: 'changer'; m: Module; depart?: { etat: EtatDeModule; part: number | null; motif: string } } | { sorte: 'retour'; m: Module; t: Trace } | { sorte: 'annuler'; m: Module; p: Pose };
const prevus = (d: DonneesModules, m: Module, a: number) => d.poses.filter((p) => p.module === m.id && p.entreprise === null && p.debut && Date.parse(p.debut) > a);
const exceptionsDe = (d: DonneesModules, m: Module, a: number) => d.poses.filter((p) => p.module === m.id && p.entreprise !== null && enVigueur(d.poses, m.id, p.entreprise, a) === p);
// Le dernier changement de l'état de tout le monde : le seul qui se reprend d'ici.
const reprenable = (d: DonneesModules, m: Module, derniers: ReadonlySet<string>) => d.historique.find((t) => t.entreprise === null && t.apres?.module === m.id && derniers.has(t.id));

function LesModules({ d, choisi, fenetre }: { d: DonneesModules; choisi: string | null; fenetre: (f: Fenetre) => void }) {
  const a = Date.parse(d.maintenant) || Date.now(), derniers = derniersChangements(d.historique), vol = d.volontaires;
  const compte = ETATS.map((e) => [e, d.modules.filter((m) => etatQuiVaut(m, d.poses, null, a).etat === e).length] as const).filter(([, n]) => n);
  return (
    <section className="c-vm-modules" aria-labelledby="vm-modules">
      <div className="c-vm-tete"><h2 id="vm-modules">{titre(`${K}.modules`)}</h2><p className="c-sous">{maj(compte.map(([e, n]) => selon(n, `${K}.compte.${e}`)).join(', '))}</p></div>
      {d.titulaire ? null : <Alerte ton="info" icone="cadenas"><span>{phrase(`${M}.lecture_seule`, { nom: d.nomTitulaire ?? '—' })}</span></Alerte>}
      <table className="c-table c-vm-table">
        <thead><tr>
          <th scope="col">{titre(`${M}.col.module`)}</th><th scope="col">{titre(`${K}.col.etat`)}</th><th scope="col">{titre(`${K}.col.ouvert`)}</th><th scope="col">{titre(`${K}.col.usage`)}</th>
          <th scope="col"><span className="c-cache">{titre(`${M}.col.geste`)}</span></th>
        </tr></thead>
        <tbody>
          {d.modules.map((m) => {
            const v = etatQuiVaut(m, d.poses, null, a), exc = exceptionsDe(d, m, a).length, prevu = prevus(d, m, a)[0], t = reprenable(d, m, derniers), total = d.progressif?.[m.id]?.total ?? 0;
            const gestes: ActionLigne[] = d.titulaire ? [
              { icone: 'clients', titre: titre(`${K}.ligne.ouvrir`), sous: phrase(`${K}.ligne.ouvrir_sous`), faire: () => { location.hash = `${PAGE}?module=${m.id}`; } },
              { icone: 'reglages', titre: titre(`${K}.ligne.changer`), sous: phrase(`${K}.ligne.changer_sous`), faire: () => fenetre({ sorte: 'changer', m }) },
              ...(t ? [{ icone: 'retour' as const, titre: titre(`${K}.ligne.revenir`), sous: phrase(`${K}.ligne.revenir_sous`, { jour: leJour(t.le) }), faire: () => fenetre({ sorte: 'retour', m, t }) }] : []),
            ] : [];
            return (
              <tr key={m.id} data-module={m.id} className={choisi === m.id ? 'c-vm-ici' : undefined}>
                <td className="c-vm-nom"><a href={`${PAGE}?module=${m.id}`} aria-current={choisi === m.id ? 'true' : undefined}><b>{m.nom}</b><span className="c-sous">{maj(m.quoi)}</span></a></td>
                <td data-libelle={titre(`${K}.col.etat`)}><Pastille etat={v.etat} />
                  {prevu ? <span className="c-sous c-bloc">{maj(dire(`${K}.prevu`, { quand: leJour(prevu.debut ?? '') }))}</span> : v.pose?.fin ? <span className="c-sous c-bloc">{maj(dire(`${K}.jusqua`, { quand: leJour(v.pose.fin) }))}</span> : null}</td>
                <td data-libelle={titre(`${K}.col.ouvert`)}><span className="c-vm-a-qui">
                  <span className="c-vm-barre" aria-hidden="true"><span style={{ width: `${barreDe(v.etat, v.pose?.part, vol?.n ?? 0, total)}%` }} /></span>
                  <span>{maj(v.etat === 'progressif' ? dire(`${K}.ouvert.part`, { part: v.pose?.part ?? 0 }) : v.etat === 'volontaires' ? selon(vol?.n ?? 0, `${K}.ouvert.volontaires`) : dire(cranDe(v.etat) ? `${K}.ouvert.tous` : `${K}.ouvert.personne`))}</span></span>
                  {exc ? <span className="c-sous c-bloc">{selon(exc, `${K}.sauf`)}</span> : null}</td>
                <td className="c-vm-usage" data-libelle={titre(`${K}.col.usage`)}>{maj(selon(m.usage, `${K}.usage`))}</td>
                <td className="c-droite"><MenuLigne etiquette={titre(`${K}.ligne.gestes`, { nom: m.nom })} actions={gestes} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="c-sous c-vm-vol">{vol?.n ? <>{phrase(`${M}.vol.liste_${vol.n === 1 ? '1' : 'n'}`, { n: vol.n }).replace(/\.$/, '')} {vol.noms.slice(0, 8).map((x, i) => <span key={x.id}>{i ? ', ' : ''}<a href={`#/clients/${x.id}`} data-donnee>{x.nom}</a></span>)}
        {vol.n > 8 ? dire(`${M}.vol.et_autres`, { n: vol.n - 8 }) : ''}</> : phrase(`${M}.vol.liste_0`)}</p>
    </section>
  );
}

// ── Le volet d'un module : à qui l'ouvrir ─────────────────────────────────────────────────────────────────
// Cinq noms en tout (les premiers de chaque groupe) : « Déjà » pour qui l'a, un rond pour qui l'aurait en plus ou le perdrait ; le reste se compte.
function Noms({ part, marque, mot, combien }: { part: Part; marque: 'deja' | 'gagne' | 'perd'; mot?: string | undefined; combien: number }) {
  if (!part.n) return null;
  const vus: readonly Nommee[] = part.noms.slice(0, part.n > combien ? combien - 1 : combien), reste = part.n - vus.length;
  return (
    <>
      {vus.map((x) => <li key={x.id} className={`c-vm-${marque}`}><a href={`#/clients/${x.id}`} data-donnee>{x.nom}</a>{mot ? <span className="c-sous">{mot}</span> : null}</li>)}
      {reste ? <li className={`c-vm-${marque}`}><span>{maj(selon(reste, `${K}.autres`))}</span></li> : null}
    </>
  );
}
type ReponseOuverture = Ouverture & { exceptions: number; servent: number;
  depuis: { le: string; demandes: number; reussis: { ok: number; n: number } | null; pannes: { pannes: number; n: number } | null } | null };

function AQui({ m, d, o, fenetre, fait }: { m: Module; d: DonneesModules; o: ReponseOuverture; fenetre: (f: Fenetre) => void; fait: () => void }) {
  const api = useApi();
  const nom = useId();
  const a = Date.parse(d.maintenant) || Date.now(), v = etatQuiVaut(m, d.poses, null, a), pose = v.pose;
  const ici = cranDe(v.etat, pose?.part), t = reprenable(d, m, derniersChangements(d.historique));
  const [cran, setCran] = useState<number | null>(ici);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const change = cran !== null && cran !== ici;
  const vers = cran === null ? null : etatDuCran(cran, v.etat);
  // Une part qui n'est pas proposée (posée avant) : ses tranches la connaissent, on compte à partir d'elle.
  const b = bouge(o, v.etat === 'volontaires' ? 'volontaires' : ici ?? pose?.part ?? 0, change ? cran : ici ?? pose?.part ?? 0);
  const poser = () => {
    if (!vers) return;
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/modules', { module: m.id, entreprise: null, etat: vers.etat, part: vers.part, motif: motif.trim(), message: pose?.message ?? null, debut: null, fin: null });
        if (!r) return;
        if (r.statut === 200 || r.statut === 201) { toast(phrase(`${M}.fait`, { module: m.nom })); fait(); return; }
        setRefus(refusDe(r));
        if (r.corps.champ === 'motif') setFaute((n) => n + 1);
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  const nomDuCran = (c: number) => titre(c === 0 ? `${K}.ouvert.personne` : c === 100 ? `${K}.ouvert.tous` : `${K}.ouvert.part`, { part: c });
  const geste = cran === 0 ? titre(`${K}.b.personne`) : titre(`${K}.b.${b.sens === 'moins' ? 'revenir' : 'ouvrir'}${cran === 100 ? '_tous' : ''}`, { part: cran ?? 0 });
  const place = CRANS.indexOf(cran ?? -1), iciPlace = CRANS.indexOf(ici ?? -1);
  return (
    <>
      <section className="c-vm-qui" aria-labelledby={`${nom}-t`}>
        <h3 id={`${nom}-t`}>{titre(`${K}.qui`)}</h3>
        {d.titulaire ? (
          <div className="c-vm-crans" role="radiogroup" aria-labelledby={`${nom}-t`} style={{ ['--c-vm-place' as string]: place < 0 ? 0 : place, ['--c-vm-pas' as string]: CRANS.length - 1 }}>
            <span className="c-vm-rail" aria-hidden="true"><span />{iciPlace >= 0 ? <i style={{ insetInlineStart: `${(iciPlace / (CRANS.length - 1)) * 100}%` }} /> : null}</span>
            {CRANS.map((c) => (
              <label key={c} className={c === cran ? 'c-vm-cran-on' : undefined}>
                <input type="radio" name={nom} value={c} checked={c === cran} onChange={() => { setCran(c); setRefus(null); }} />
                <span className="c-vm-point" aria-hidden="true" /><span>{nomDuCran(c)}</span>{c === ici ? <span className="c-cache">{dire(`${K}.actuel`)}</span> : null}
              </label>
            ))}
          </div>
        ) : null}
        <p className="c-vm-phrase">{!change ? <b>{maj(ici === 100 ? dire(`${K}.dit.tous`) : v.etat === 'volontaires' ? selon(b.avant, `${K}.dit.volontaires`) : selon(b.avant, `${K}.dit.ont`))}</b>
          : b.sens === 'pareil' ? <b>{phrase(`${K}.dit.pareil`)}</b> : b.sens === 'plus' && !b.avant ? <b>{maj(selon(b.apres, `${K}.dit.premieres`))}</b>
            : <><b>{phrase(b.apres === 1 ? `${K}.dit.de_a_1` : `${K}.dit.de_a`, { avant: entier(b.avant), apres: entier(b.apres) })}</b>{' '}{maj(selon(b.changent.n, b.sens === 'plus' ? `${K}.dit.ajoute` : `${K}.dit.perd`))}</>}</p>
        {ici === 100 && !change ? null : (
          <ul className="c-vm-noms">
            <Noms part={b.gardent} marque="deja" mot={change && b.sens === 'plus' ? titre(`${K}.deja`) : undefined} combien={change ? 3 : 8} />
            {change ? <Noms part={b.changent} marque={b.sens === 'plus' ? 'gagne' : 'perd'} mot={b.sens === 'moins' ? titre(`${K}.perd`) : undefined} combien={5} /> : null}
          </ul>
        )}
        {change && b.sens === 'moins' && m.usage ? <p className="c-sous">{phrase(`${K}.dit.donnees`)}</p> : null}
        {d.titulaire && !change ? <p className="c-sous">{phrase(`${K}.dit.choisis`)}</p> : null}
      </section>
      {o.depuis ? (
        <section className="c-vm-depuis" aria-labelledby={`${nom}-d`}>
          <div className="c-vm-tete"><h3 id={`${nom}-d`}>{titre(`${K}.d.titre`)}</h3><span className="c-sous">{maj(selon(Math.max(0, Math.floor((a - Date.parse(o.depuis.le)) / 86_400_000)), `${K}.d.jours`))}</span></div>
          <dl>
            <div><dt>{titre(`${K}.d.servent`)}</dt><dd>{entier(o.servent)}</dd></div>
            {o.depuis.reussis ? <div><dt>{titre(`${K}.d.reussis_${m.id}`)}</dt><dd>{o.depuis.reussis.n ? dire(`${K}.sur`, { a: entier(o.depuis.reussis.ok), b: entier(o.depuis.reussis.n) }) : dire(`${K}.d.aucun`)}</dd></div> : null}
            <div><dt>{titre(`${K}.d.demandes`)}</dt><dd>{entier(o.depuis.demandes)}</dd></div>
            {o.depuis.pannes ? <div><dt>{titre(`${K}.d.pannes`)}</dt><dd>{o.depuis.pannes.n ? dire(`${K}.sur`, { a: entier(o.depuis.pannes.pannes), b: entier(o.depuis.pannes.n) }) : dire(`${K}.d.aucun`)}</dd></div> : null}
          </dl>
        </section>
      ) : null}
      {d.titulaire ? (
        <section className="c-vm-geste">
          {change ? (
            <>
              <Champ libelle={titre(`${K}.motif`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} placeholder={dire(`${K}.motif_exemple`)} />
              <div className="c-vm-boutons">
                <Bouton ton="principal" occupe={occupe} onClick={poser}>{geste}</Bouton>
                <Bouton icone="horloge" desactive={occupe} onClick={() => fenetre({ sorte: 'changer', m, depart: { etat: vers?.etat ?? v.etat, part: vers?.part ?? null, motif: motif.trim() } })}>{titre(`${K}.b.plus_tard`)}</Bouton>
              </div>
              {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
              {pose?.fin ? <p className="c-sous">{phrase(`${K}.fin_tombe`, { quand: leJour(pose.fin) })}</p> : null}
              {pose?.message ? <p className="c-sous">{phrase(`${K}.message_reste`, { message: pose.message })}</p> : null}
            </>
          ) : null}
          <p className="c-sous">{change ? `${phrase(`${K}.tout_de_suite`)} ` : ''}{t ? <>{change ? `${titre(`${K}.arriere`)} ` : ''}<button type="button" className="c-lien c-vm-annuler" onClick={() => fenetre({ sorte: 'retour', m, t })}>{change ? dire(`${K}.annuler_dernier`) : titre(`${K}.annuler_dernier`)}</button></> : change ? phrase(`${K}.arriere_seul`) : null}</p>
        </section>
      ) : null}
    </>
  );
}

function Volet({ m, d, fenetre, fait, tour }: { m: Module; d: DonneesModules; fenetre: (f: Fenetre) => void; fait: () => void; tour: number }) {
  const [l, relire] = useLecture<ReponseOuverture>(`/console/modules/${m.id}/ouverture?t=${tour}`, `ouverture-${m.id}`);
  const a = Date.parse(d.maintenant) || Date.now(), v = etatQuiVaut(m, d.poses, null, a), exc = exceptionsDe(d, m, a), attendus = prevus(d, m, a);
  const traces = d.historique.filter((t) => (t.apres ?? t.avant)?.module === m.id).slice(0, 4);
  return (
    <aside className="c-vm-volet" aria-labelledby="vm-volet">
      <div className="c-vm-volet-tete">
        <a className="c-vm-retour" href={PAGE}><Icone nom="droite" taille={17} />{titre(`${K}.modules`)}</a>
        <div className="c-vm-volet-nom"><h2 id="vm-volet">{m.nom}</h2><Pastille etat={v.etat} part={v.pose?.part} />
          <a className="c-vm-fermer" href={PAGE} aria-label={titre(`${K}.fermer`)} title={titre(`${K}.fermer`)}><Icone nom="croix" /></a></div>
        <p>{maj(m.quoi)}.</p>
        {v.source === 'general' && v.pose ? <p className="c-sous">{phrase(`${M}.source.pose`, { jour: leJour(v.pose.le), par: v.pose.par ?? '—', motif: v.pose.motif })}</p> : <p className="c-sous">{phrase(`${M}.source.serveur`)}</p>}
        {v.pose?.fin ? <p className="c-mod-prog">{phrase(`${M}.prog.jusqua`, { quand: leJour(v.pose.fin) })}</p> : null}
        {attendus.map((p) => <p key={p.id} className="c-mod-prog">{maj(dire(`${M}.prog.a_partir`, { quand: leJour(p.debut ?? '') }))} <Pastille etat={p.etat} part={p.part} />
          {d.titulaire ? <> <button type="button" className="c-lien c-mod-annuler" onClick={() => fenetre({ sorte: 'annuler', m, p })}>{dire(`${M}.prog.annuler`)}</button></> : null}</p>)}
      </div>
      {l.etat === 'panne' ? <Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte> : null}
      {l.etat === 'lecture' ? <p className="c-attente">{titre('console.ecran.lecture')}</p> : null}
      {l.etat === 'lu' ? <AQui key={`${v.etat}-${v.pose?.id ?? 0}`} m={m} d={d} o={l.donnees} fenetre={fenetre} fait={fait} /> : null}
      <section className="c-vm-bas" aria-labelledby="vm-exc">
        <h3 id="vm-exc">{titre(`${K}.exc.titre`)}</h3>
        {exc.length ? <ul className="c-vm-noms">{exc.map((x) => <li key={x.id}><a href={`${PAGE}?entreprise=${x.entreprise ?? ''}`} data-donnee>{x.nom ?? '—'}</a><Pastille etat={x.etat} part={x.part} /></li>)}</ul> : <p className="c-sous">{phrase(`${K}.exc.vide`)}</p>}
      </section>
      {traces.length ? (
        <section className="c-vm-bas" aria-labelledby="vm-histo">
          <h3 id="vm-histo">{titre(`${K}.h.titre`)}</h3>
          <ul className="c-vm-histo">{traces.map((t) => (
            <li key={t.id}><span className="c-mod-h-chg">{t.geste === 'modules.annuler' ? <>{maj(dire(`${M}.h.annule`))} {nomEtat(t.avant?.etat ?? 'serveur')}</>
              : <>{nomEtat(t.avant?.etat ?? 'serveur', t.avant?.part)}<span aria-hidden="true">→</span><span className="c-cache">{dire(`${M}.h.vers`)}</span>{nomEtat(t.apres?.etat ?? 'serveur', t.apres?.part)}</>}</span>
            <span className="c-sous">{leJour(t.le)} · <span data-donnee>{t.par ?? '—'}</span>{t.entreprise ? <> · <span data-donnee>{t.nom ?? '—'}</span></> : null}</span>
            <span className="c-sous" data-donnee>{cite(t.motif)}</span></li>
          ))}</ul>
        </section>
      ) : null}
    </aside>
  );
}

// ── La page ─────────────────────────────────────────────────────────────────────
function PartieVersions() {
  const [l, relire] = useLecture<DonneesVersions>('/console/service/versions', 'service-versions');
  useRelireTantQueRegarde(relire);
  const [geste, setGeste] = useState<GesteVersion | null>(null);
  if (l.etat === 'panne') return <div className="c-vm-marge"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div>;
  if (l.etat === 'lecture') return <p className="c-attente c-vm-marge">{titre('console.ecran.lecture')}</p>;
  const d = l.donnees;
  return (
    <>
      <div className="c-vm-bandeaux"><Bandeaux d={d} geste={setGeste} /></div>
      <LesVersions d={d} geste={setGeste} />
      <LesPannes d={d} />
      {geste ? <FenetreGeste g={geste} d={d} fermer={() => setGeste(null)} fait={() => { setGeste(null); relire(); }} /> : null}
    </>
  );
}

// Les modules et leur volet partagent une lecture ; le volet se pose à droite de toute la page. `demande` : le module de l'adresse. Sans rien
// demander, celui qui attend une décision (une ouverture en cours) s'ouvre de lui-même, là où il y a la place (console.css).
function AvecModules({ demande, haut }: { demande: string | null; haut: ReactNode }) {
  const [l, relire] = useLecture<DonneesModules>('/console/modules', '/console/modules');
  const [fenetre, setFenetre] = useState<Fenetre | null>(null);
  const [tour, setTour] = useState(0);
  const d = l.etat === 'lu' ? l.donnees : null, a = d ? Date.parse(d.maintenant) || Date.now() : 0;
  const voulu = d?.modules.find((m) => m.id === demande), attend = d?.modules.find((m) => etatQuiVaut(m, d.poses, null, a).etat === 'progressif');
  const m = voulu ?? attend;
  const fait = () => { setFenetre(null); setTour((n) => n + 1); relire(); };
  return (
    <div className={`c-vm-grille${m ? ' c-vm-deux' : ''}${voulu ? ' c-vm-ouvert' : ''}`}>
      <div className="c-vm-corps">
        {haut}
        {l.etat === 'panne' ? <div className="c-vm-marge"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-vm-marge">{titre('console.ecran.lecture')}</p> : null}
        {d ? <LesModules d={d} choisi={m?.id ?? null} fenetre={setFenetre} /> : null}
      </div>
      {d && m ? <Volet key={m.id} m={m} d={d} fenetre={setFenetre} fait={fait} tour={tour} /> : null}
      {fenetre?.sorte === 'changer' && d ? <FenetreModule m={fenetre.m} d={d} entreprise={null} depart={fenetre.depart} fermer={() => setFenetre(null)} fait={fait} /> : null}
      {fenetre?.sorte === 'retour' ? <FenetreRetour t={fenetre.t} m={fenetre.m} fermer={() => setFenetre(null)} fait={fait} /> : null}
      {fenetre?.sorte === 'annuler' ? <FenetreAnnuler p={fenetre.p} m={fenetre.m} fermer={() => setFenetre(null)} fait={fait} /> : null}
    </div>
  );
}

export function VersionsEtModules({ module: demande, entreprise }: { module: string | null; entreprise: string | null }) {
  const { moi } = useConsole();
  const versions = OUVRE.service.includes(moi.role), modules = OUVRE.reglages.includes(moi.role);
  return (
    <div className="c-vm">
      <header className="c-entete c-vm-haut">
        <div className="c-entete-texte"><h1>{nomDesVersions(moi.role)}</h1></div>
        <OngletsDuMenu ici="versions_ensemble" />
        {moi.role === 'direction' && !entreprise ? <Lien href="#/reglages?onglet=messages&ecrire=1" icone="annonce">{titre(`${K}.annoncer`)}</Lien> : null}
      </header>
      {entreprise && modules ? <div className="c-vm-marge"><Modules entreprise={entreprise} /></div>
        : modules ? <AvecModules demande={demande} haut={versions ? <PartieVersions /> : null} /> : <div className="c-vm-corps"><PartieVersions /></div>}
    </div>
  );
}
