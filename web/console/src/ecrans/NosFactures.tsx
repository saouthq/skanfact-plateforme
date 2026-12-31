// Nos factures (GET /console/nos-factures ; serveur/console/nosfactures.ts ; docs/console.md C31 et § 1.390.519) : celles que l'entreprise SkanFact a émises dans un
// mois, et les avoirs qui les corrigent. Le mois en trois chiffres ; ce qui attend un geste dans SkanFact (une refusée d'abord, le premier porte le seul bouton
// principal) ; puis chaque pièce, sur une ligne : ce qu'elle paie, où elle en est à la TTN et son paiement. À côté, chaque pas vers la TTN et chaque état du paiement
// avec son nombre : le toucher ouvre ces pièces-là (C3). La console ne refait rien : une pièce s'ouvre dans l'application de SkanFact. L'écran ne recalcule rien.
import { useEffect, useState, type ReactNode } from 'react';
import { dire, phrase, selon, titre } from '../langue.ts';
import { enDevise } from '../encaisser.ts';
import { montant } from '../argent.ts';
import { poserAdresse } from '../adresses.ts';
import { useConsole, useLecture, useRelireQuandOnRegarde } from '../contexte.ts';
import { MoisNav, moisLu } from '../mois.tsx';
import { joursEntre, jourCourt, jourDe, jourEtMoisCourt, moisEnMots, seul } from '../temps.ts';
import { Alerte, Bouton, Icone, Lien, maj, Vide, type NomIcone } from '../ui.tsx';
import { FenetreComptable } from './Comptable.tsx';

// Une facture d'abonnement d'un cabinet (0239, CONS3-2) mène à la fiche du cabinet ; celle d'un abonné, à sa fiche.
const ficheDe = (q: { id: string; cabinet?: boolean }) => (q.cabinet ? `#/cabinets/${q.id}` : `#/clients/${q.id}`);
const ETATS = ['acceptee', 'deposee', 'a_envoyer', 'a_signer', 'sans_fichier', 'refusee'] as const;
type EtatTtn = (typeof ETATS)[number];
const PAIEMENTS = ['payee', 'partielle', 'a_payer', 'en_retard', 'annulee'] as const;
type Paiement = (typeof PAIEMENTS)[number] | 'avoir';
const ONGLETS = ['toutes', 'refusees', 'en_chemin', 'non_payees'] as const;
// Une refusée se lit déjà par son onglet : c'est le même filtre.
type Filtre = (typeof ONGLETS)[number] | Exclude<EtatTtn, 'refusee'> | (typeof PAIEMENTS)[number];
const FILTRES: readonly string[] = [...ONGLETS, ...ETATS.filter((e) => e !== 'refusee'), ...PAIEMENTS];
type Ligne = {
  type: 'facture' | 'avoir'; numero: string; date: string; echeance: string | null; ecran: string; entreprise: { id: string; nom: string; cabinet?: boolean };
  offre: 'essentiel' | 'complet' | null; periodicite: 'annuel' | 'mensuel' | null; debut: string | null; fin: string | null;
  corrige: { numero: string | null; ecran: string } | null; devise: string; net: string; ttn: EtatTtn; motif: string | null;
  deposeLe: string | null; accepteLe: string | null; reference: string | null; paiement: Paiement; reste: string; avoirDeduit: boolean;
  // (1.389.5, CONS3-5) Reçu en trop, et payée puis défaite par ses avoirs : comme Paiements et « À décider ».
  aRendre?: string | null; defaite?: boolean;
};
type Resume = { factures: number; montant: string | null; avoirs: number; montantAvoirs: string | null; autresDevises: number; reste: string | null; nonPayees: number; ttn: Record<EtatTtn, number> };
type Donnees = {
  aujourdhui: string; mois: string; courant: boolean; editeur: { entreprise: string; raisonSociale: string; devise: string; soumise: boolean } | null;
  resume: Resume; filtre: Filtre; comptes: Record<Filtre, number>; refusees: Ligne[]; total: number; lignes: Ligne[]; suite: number | null;
};
const K = 'console.ecran.nosfactures';
const PAGE = 50, REFUSEES_MONTREES = 3;
const TON_TTN: Record<EtatTtn, string> = { acceptee: 'bon', refusee: 'mal', deposee: 'calme', a_envoyer: 'calme', a_signer: 'attend', sans_fichier: 'attend' };
const TON_PAIEMENT: Record<Paiement, string> = { payee: 'bon', partielle: 'attend', a_payer: 'calme', en_retard: 'mal', annulee: 'calme', avoir: 'calme' };
// Un jour proche se lit sans son année ; au-delà de onze mois, avec.
const leJour = (iso: string, aujourdhui: string) => (Math.abs(joursEntre(aujourdhui, iso)) > 330 ? jourCourt(iso) : jourEtMoisCourt(iso));

// Ce que la pièce paie : l'offre, la périodicité, et jusqu'à quand (la période entière, au survol) ; un avoir dit la facture qu'il corrige.
const periodeDe = (l: Ligne) => (l.debut && l.fin ? dire(`${K}.l.periode`, { du: jourCourt(l.debut), au: jourCourt(l.fin) }) : '');
function pour(l: Ligne, aujourdhui: string): string {
  if (l.type === 'avoir') return dire(`${K}.l.avoir_de`, { numero: l.corrige?.numero ?? '—' });
  // La facture annuelle d'un cabinet (0172) n'a pas d'offre : elle paie ses dossiers tenus.
  const offre = l.entreprise.cabinet ? dire(`${K}.l.cabinet`) : l.offre && l.periodicite ? dire(`${K}.l.offre.${l.offre}_${l.periodicite}`) : '';
  return [offre, l.fin ? dire(`${K}.l.jusque`, { au: leJour(l.fin, aujourdhui) }) : ''].filter(Boolean).join(', ');
}
function ttnEnMots(l: Ligne, aujourdhui: string): string {
  if (l.ttn === 'acceptee' && l.accepteLe) return dire(`${K}.ttn.acceptee_le`, { le: leJour(jourDe(l.accepteLe), aujourdhui) });
  if (l.ttn === 'deposee' && l.deposeLe) return dire(`${K}.ttn.deposee_le`, { le: leJour(jourDe(l.deposeLe), aujourdhui) });
  return dire(`${K}.ttn.${l.ttn}`);
}
function paiementEnMots(l: Ligne, aujourdhui: string): string {
  if (l.defaite && l.aRendre) return dire(`${K}.p.defaite`, { rendre: enDevise(l.aRendre, l.devise) });
  const etat = etatEnMots(l, aujourdhui);
  if (l.aRendre) return `${etat}, ${dire(`${K}.p.en_trop`, { rendre: enDevise(l.aRendre, l.devise) })}`;
  // Un avoir venu en déduction, sans règlement : ce qui reste, à côté de l'état.
  return l.avoirDeduit && (l.paiement === 'a_payer' || l.paiement === 'en_retard') ? `${etat}, ${dire(`${K}.p.avoir_deduit`, { reste: enDevise(l.reste, l.devise) })}` : etat;
}
function etatEnMots(l: Ligne, aujourdhui: string): string {
  switch (l.paiement) {
    case 'avoir': return dire(`${K}.p.avoir`, { numero: l.corrige?.numero ?? '—' });
    case 'a_payer': return l.echeance ? dire(`${K}.p.a_payer_le`, { le: leJour(l.echeance, aujourdhui) }) : dire(`${K}.p.a_payer`);
    case 'partielle': return dire(`${K}.p.partielle`, { reste: enDevise(l.reste, l.devise) });
    case 'en_retard': return l.echeance && l.echeance < aujourdhui ? dire(`${K}.p.en_retard_depuis`, { le: leJour(l.echeance, aujourdhui) }) : dire(`${K}.p.en_retard`);
    default: return dire(`${K}.p.${l.paiement}`);
  }
}

// ── Ce qui attend un geste dans SkanFact ─────────────────────────────────────────────────────────────────────────────────────────
// Dans l'ordre où il se fait : une refusée (ce que la TTN répond), des pièces sans fichier, des pièces à signer. La première qui se fait porte le bouton principal.
type Geste = { cle: string; icone: NomIcone; titre: ReactNode; textes: ReactNode[]; lien: { href: string; texte: string; etiquette?: string } | null };
function gestesDuMois(d: Donnees): Geste[] {
  const dansSkanFact = (ecran: string) => (d.editeur ? `/v10/?e=${d.editeur.entreprise}#/${ecran}` : '#'), t = d.resume.ttn;
  const refusees = d.refusees.slice(0, REFUSEES_MONTREES).map((l): Geste => ({
    cle: l.numero, icone: 'alerte',
    titre: <><span data-donnee>{l.numero}</span> {dire(`${K}.r.refusee`)}{l.deposeLe ? <small>{maj(dire(`${K}.r.deposee_le`, { le: jourCourt(jourDe(l.deposeLe)) }))}</small> : null}</>,
    textes: [
      <><a href={ficheDe(l.entreprise)} data-donnee>{l.entreprise.nom}</a>, {pour(l, d.aujourdhui)}, <span data-donnee>{enDevise(l.net, l.devise)}</span>, {dire(l.paiement === 'payee' ? `${K}.r.deja_payee` : `${K}.r.pas_payee`)}</>,
      <span className="c-nf-motif">{l.motif ? <>{dire(`${K}.r.la_ttn_repond`)} <b data-donnee>{l.motif}</b></> : dire(`${K}.r.sans_motif`)}</span>,
      <span className="c-nf-verifier">{dire(`${K}.r.a_verifier`)}</span>],
    lien: { href: l.ecran, texte: titre(`${K}.r.ouvrir`), etiquette: titre(`${K}.r.ouvrir_de`, { numero: l.numero }) },
  }));
  const fichier: Geste[] = t.sans_fichier ? [{
    cle: 'sans_fichier', icone: 'facture', titre: maj(selon(t.sans_fichier, `${K}.a.sans_fichier`)),
    textes: [phrase(d.editeur?.soumise ? `${K}.a.soumise` : `${K}.a.non_soumise`), ...(d.editeur?.soumise ? [] : [<span className="c-nf-verifier">{dire(`${K}.a.qui_est_soumis`)}</span>])],
    lien: d.editeur?.soumise ? null : { href: dansSkanFact('parametres'), texte: titre(`${K}.a.ouvrir_fiche`) },
  }] : [];
  const signer: Geste[] = t.a_signer ? [{ cle: 'a_signer', icone: 'sablier', titre: maj(selon(t.a_signer, `${K}.a.a_signer`)), textes: [phrase(`${K}.a.a_signer_sous`)], lien: { href: dansSkanFact('factures'), texte: titre(`${K}.a.signer`) } }] : [];
  return [...refusees, ...fichier, ...signer];
}
function ARegler({ d, voirRefusees }: { d: Donnees; voirRefusees: () => void }) {
  const gestes = gestesDuMois(d), principal = gestes.find((g) => g.lien !== null)?.cle, autres = d.refusees.length - REFUSEES_MONTREES;
  if (!gestes.length) return null;
  return (
    <section className="c-en-bloc c-nf-regler" aria-labelledby="nf-regler">
      <div className="c-en-tete"><h2 id="nf-regler">{titre(`${K}.a.titre`)}</h2></div>
      <ul>
        {gestes.map((g) => (
          <li key={g.cle} data-geste={g.icone === 'alerte' ? 'refusee' : g.cle}>
            <span className="c-nf-icone" aria-hidden="true"><Icone nom={g.icone} taille={18} /></span>
            <div className="c-nf-geste"><h3>{g.titre}</h3>{g.textes.map((x, i) => <p key={i}>{x}</p>)}</div>
            {g.lien ? <Lien petit ailleurs href={g.lien.href} {...(g.cle === principal ? { ton: 'principal' as const } : {})} {...(g.lien.etiquette ? { etiquette: g.lien.etiquette } : {})}>{g.lien.texte}</Lien> : null}
          </li>
        ))}
        {autres > 0 ? <li className="c-nf-autres"><button type="button" className="c-lien-bouton" onClick={voirRefusees}>{maj(selon(autres, `${K}.a.autres_refusees`))}</button></li> : null}
      </ul>
    </section>
  );
}

// ── Le mois en trois chiffres ────────────────────────────────────────────────────────────────────────────────────────────────────
// Ce qui est émis ; ce qui reste à encaisser et ce que la TTN a accepté ouvrent leurs pièces.
function LeMois({ d, aujourdhui, choisir }: { d: Donnees; aujourdhui: string; choisir: (f: Filtre) => void }) {
  const r = d.resume, pieces = r.factures + r.avoirs, chemin = ETATS.filter((e) => e !== 'acceptee' && r.ttn[e] > 0).map((e) => selon(r.ttn[e], `${K}.s.ttn.${e}`)).join(', ');
  const emis = [selon(r.factures, `${K}.s.factures`), r.avoirs ? `${selon(r.avoirs, `${K}.s.avoirs`)}${r.montantAvoirs ? ` (${montant(r.montantAvoirs)})` : ''}` : ''].filter(Boolean).join(' ');
  return (
    <section className="c-en-chiffres c-nf-chiffres" aria-label={titre(`${K}.s.titre`)}>
      <div className="c-en-chiffre" data-chiffre="emis">
        <span>{titre(d.courant ? `${K}.s.emis_au` : `${K}.s.emis`, { mois: moisEnMots(d.mois, false), jour: Number(aujourdhui.slice(8, 10)) })}</span>
        <b data-donnee>{montant(r.montant ?? '0')}</b><small>{maj(emis)}{r.autresDevises ? `. ${maj(selon(r.autresDevises, `${K}.s.autres_devises`))}` : ''}</small>
      </div>
      <button type="button" className="c-en-chiffre" data-chiffre="reste" onClick={() => choisir('non_payees')}>
        <span>{titre(`${K}.s.reste`)}</span>{r.reste ? <b data-donnee>{montant(r.reste)}</b> : <b>{titre(`${K}.s.rien`)}</b>}<small>{maj(selon(r.nonPayees, `${K}.s.non_payees`))}</small>
      </button>
      <button type="button" className="c-en-chiffre" data-chiffre="ttn" onClick={() => choisir(r.ttn.refusee ? 'refusees' : chemin ? 'en_chemin' : 'acceptee')}>
        <span>{titre(`${K}.s.acceptees`)}</span><b>{dire(`${K}.s.sur`, { n: r.ttn.acceptee, total: pieces })}</b><small>{chemin ? maj(chemin) : titre(`${K}.s.toutes_acceptees`)}</small>
      </button>
    </section>
  );
}

// ── À côté : chaque état, son nombre, et ses pièces ──────────────────────────────────────────────────────────────────────────────
function Etats({ cle, etats, d, filtre, choisir }: { cle: 'ttn' | 'p'; etats: readonly Filtre[]; d: Donnees; filtre: Filtre; choisir: (f: Filtre) => void }) {
  const la = etats.filter((e) => d.comptes[e] > 0 || filtre === e);
  if (!la.length) return null;
  return (
    <section className="c-au-carte" aria-labelledby={`nf-${cle}`}>
      <div className="c-au-carte-tete"><h2 id={`nf-${cle}`}>{titre(`${K}.e.${cle}`)}</h2></div>
      <div className="c-jr-choix" role="group" aria-labelledby={`nf-${cle}`}>
        {la.map((e) => <button key={e} type="button" data-etat={e} aria-pressed={filtre === e} onClick={() => choisir(filtre === e ? 'toutes' : e)}><span>{titre(`${K}.e.l.${e}`)}</span><b>{d.comptes[e]}</b></button>)}
      </div>
    </section>
  );
}

export function NosFactures({ mois: moisDemande, filtre: filtreDemande, tour }: { mois: string | null; filtre: string | null; tour: number }) {
  const { moi } = useConsole();
  const courant = moi.aujourdhui.slice(0, 7);
  const lu = (f: string | null): Filtre => (f !== null && FILTRES.includes(f) ? f as Filtre : 'toutes');
  const [mois, setMois] = useState(moisLu(moisDemande, courant));
  const [filtre, setFiltre] = useState<Filtre>(lu(filtreDemande));
  const [debut, setDebut] = useState(0);
  // Ce qu'on tape, et ce qu'on a demandé au serveur : une demande par mot, pas par lettre.
  const [q, setQ] = useState(''), [qLue, setQLue] = useState('');
  const [exporter, setExporter] = useState(false);
  useEffect(() => { const t = setTimeout(() => { if (q.trim() !== qLue) { setQLue(q.trim()); setDebut(0); } }, 250); return () => clearTimeout(t); }, [q, qLue]);
  useEffect(() => { setMois(moisLu(moisDemande, courant)); setFiltre(lu(filtreDemande)); setDebut(0); }, [moisDemande, filtreDemande, tour]);
  useEffect(() => {
    const p = [mois === courant ? '' : `mois=${mois}`, filtre === 'toutes' ? '' : `filtre=${filtre}`].filter(Boolean).join('&');
    poserAdresse(`#/nos-factures${p ? `?${p}` : ''}`);
  }, [mois, filtre]);
  const [l, relire] = useLecture<Donnees>(`/console/nos-factures?mois=${mois}&filtre=${filtre}&limite=${PAGE}&debut=${debut}${qLue ? `&q=${encodeURIComponent(qLue)}` : ''}`, 'nos-factures');
  // Une pièce se signe et se règle dans un autre onglet : au retour sur celui-ci, la page se relit d'elle-même.
  useRelireQuandOnRegarde(relire, { attendre: () => exporter });
  const d = l.etat === 'lu' ? l.donnees : null, aujourdhui = d?.aujourdhui ?? moi.aujourdhui;
  const aller = (m: string) => { setMois(m); setDebut(0); }, choisir = (f: Filtre) => { setFiltre(f); setDebut(0); };
  const pieces = d ? d.resume.factures + d.resume.avoirs : 0, vide = d !== null && pieces === 0;

  return (
    <div className="c-au c-nf">
      <section className="c-au-fil" aria-labelledby="nf-titre">
        <header className="c-entete c-au-tete">
          <div className="c-entete-texte"><h1 id="nf-titre">{titre(`${K}.titre`)}</h1><p className="c-entete-sous">{phrase(`${K}.sous`)}</p></div>
          <div className="c-entete-actions"><MoisNav mois={mois} courant={courant} aller={aller} /></div>
        </header>
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {d && !d.editeur ? <div className="c-au-bloc"><Alerte ton="info"><span>{phrase(`${K}.sans_editeur`)}</span><span><Lien petit ton="principal" href="#/reglages?onglet=factures">{titre(`${K}.sans_editeur_lien`)}</Lien></span></Alerte></div> : null}
        {d && d.editeur && !vide ? <LeMois d={d} aujourdhui={aujourdhui} choisir={choisir} /> : null}
        {d && d.editeur && !vide ? <ARegler d={d} voirRefusees={() => choisir('refusees')} /> : null}
        {d && vide ? <Vide icone="facture">{phrase(`${K}.vide_mois`, { mois: moisEnMots(d.mois) })}</Vide> : null}
        {d && !vide ? (
          <>
            <div className="c-lc-onglets c-nf-onglets">
              <div className="c-lc-rang" role="group" aria-label={titre(`${K}.filtres`)}>
                {ONGLETS.map((f) => <button key={f} type="button" className="c-lc-onglet" data-onglet={f} aria-pressed={filtre === f} onClick={() => choisir(f)}>{titre(`${K}.f.${f}`)} <b>{d.comptes[f]}</b></button>)}
              </div>
              <label className="c-recherche">
                <span className="c-cache">{titre('console.ecran.chercher_label')}</span><Icone nom="chercher" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={titre(`${K}.chercher`)} />
              </label>
            </div>
            {d.total === 0 ? <Vide icone="facture"><span>{phrase(qLue ? `${K}.vide_mot` : `${K}.vide_filtre`, { mois: moisEnMots(d.mois) })}</span> <Bouton ton="discret" petit onClick={() => { setQ(''); setQLue(''); choisir('toutes'); }}>{titre(`${K}.voir_toutes`)}</Bouton></Vide> : (
              <div className="c-nf-liste">
                <div className="c-nf-ligne c-nf-entete" aria-hidden="true">
                  <span>{titre(`${K}.col.piece`)}</span><span>{titre(`${K}.col.client`)}</span><span>{titre(`${K}.col.ttn`)}<span className="c-nf-aussi">, {dire(`${K}.col.paiement`)}</span></span><span>{titre(`${K}.col.paiement`)}</span><span>{titre(`${K}.col.montant`)}</span>
                </div>
                <ol className="c-nf-lignes" aria-label={titre(`${K}.liste`, { mois: moisEnMots(d.mois, false) })}>
                  {d.lignes.map((x) => (
                    <li key={`${x.type}-${x.numero}`} className="c-nf-ligne">
                      <div className="c-nf-piece"><a href={x.ecran} target="_blank" rel="noopener" data-donnee aria-label={titre(`${K}.l.ouvrir_de`, { numero: x.numero })}>{x.numero}</a><small><time dateTime={x.date} title={jourCourt(x.date)}>{seul(jourEtMoisCourt(x.date))}</time></small></div>
                      <div className="c-nf-qui"><a href={ficheDe(x.entreprise)}><b data-donnee>{x.entreprise.nom}</b></a><small title={maj(periodeDe(x))}>{pour(x, aujourdhui)}</small></div>
                      <div className="c-nf-etat c-nf-etat-ttn"><span className={`c-au-ou c-au-ou-${TON_TTN[x.ttn]}`}>{maj(ttnEnMots(x, aujourdhui))}</span></div>
                      <div className="c-nf-etat c-nf-etat-paie"><span className={`c-au-ou c-au-ou-${TON_PAIEMENT[x.paiement]}`}>{maj(paiementEnMots(x, aujourdhui))}</span></div>
                      <b className="c-nf-montant" data-donnee>{x.type === 'avoir' ? `\u2212${enDevise(x.net, x.devise)}` : enDevise(x.net, x.devise)}</b>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {d.total > PAGE ? (
              <div className="c-liste-pied">
                <span>{phrase('console.ecran.clients.page', { debut: debut + 1, fin: debut + d.lignes.length, total: d.total })}</span>
                <span className="c-liste-pied-boutons">
                  <Bouton petit desactive={debut === 0} onClick={() => setDebut(Math.max(0, debut - PAGE))}>{titre('console.ecran.clients.precedentes')}</Bouton>
                  <Bouton petit desactive={d.suite === null} onClick={() => { if (d.suite !== null) setDebut(d.suite); }}>{titre('console.ecran.clients.suivantes')}</Bouton>
                </span>
              </div>
            ) : null}
          </>
        ) : null}
      </section>
      {d?.editeur ? (
        <aside className="c-au-cote" aria-label={titre(`${K}.cote`)}>
          {vide ? null : <><Etats cle="ttn" etats={['acceptee', 'deposee', 'a_envoyer', 'a_signer', 'sans_fichier', 'refusees']} d={d} filtre={filtre} choisir={choisir} /><Etats cle="p" etats={PAIEMENTS} d={d} filtre={filtre} choisir={choisir} /></>}
          <section className="c-au-carte c-nf-maison" aria-labelledby="nf-maison">
            <div className="c-au-carte-tete"><h2 id="nf-maison">{titre(`${K}.e.maison`)}</h2><a href={`/v10/?e=${d.editeur.entreprise}#/dashboard`} target="_blank" rel="noopener">{titre(`${K}.e.ouvrir`)}</a></div>
            <p className="c-au-note"><span data-donnee>{d.editeur.raisonSociale}</span></p>
            <Bouton petit icone="telecharger" onClick={() => setExporter(true)}>{titre('console.ecran.en.exporter')}</Bouton>
            <p className="c-au-note">{phrase(`${K}.pied`)}</p>
          </section>
        </aside>
      ) : null}
      {exporter ? <FenetreComptable aujourdhui={aujourdhui} fermer={() => setExporter(false)} /> : null}
    </div>
  );
}
