// « Pilotage du site » (docs/pilotage-console.md ; Skander, 25/11/2026 : « avoir la main sur presque tout à partir de la console, mais que pour moi » ;
// ../pilotage.ts, les mots ; docs/console.md § 1.390.527). Réservé au titulaire de la console pour les gestes ; la direction et le support lisent. Quatre commandes :
//   - la lecture seule générale (1.388.75, base 0230) : pendant une grosse opération sur la base, les clients lisent tout et rien ne s'enregistre, jusqu'à l'heure dite ;
//   - la version minimale (1.388.76, base 0231) : après une correction importante, les écrans ouverts avant elle rechargent avant d'enregistrer ;
//   - les limites et les délais (1.388.77, base 0232) : des chiffres du serveur, changés sans nouvelle version, dans des bornes que le code fixe ;
//   - l'entrée de la console (1.388.79, base 0234) : elle ne s'ouvre que depuis les connexions que le titulaire choisit ; tant que la liste est vide, de partout.
// La page répond d'abord à « les clients peuvent-ils travailler ? », puis dit ce qui n'est plus comme à l'origine : une limite montée un soir s'oublie. Ce qui a été
// fait d'ici se lit en une seule histoire, et ce que chaque offre ouvre a rejoint « Offres et prix », qui le disait déjà.
import { useState, type ReactNode } from 'react';
import { ROUVRIR } from '../carnet.ts';
import { cite, dire, enPhrase, maj, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { jourDe, jusqua } from '../temps.ts';
import { Alerte, Bouton, Champ, Dialogue, Zone, toast } from '../ui.tsx';
import { entier } from '../nombres.ts';
import {
  aImposer, apercuEnCours, apercuPrevue, avecUnite, etatDuPilotage, laPeriode, leMinimum, lectureEnCours, lecturesPrevues, lesFaits, lesSujets, parQui,
  type Adresse, type Distants, type Entrees, type Lectures, type LeReglage, type Minimale, type Pilotage as DuPilotage, type UneLecture,
} from '../pilotage.ts';
import { Commande } from './Alertes.tsx';
import { useRelireTantQueRegarde } from './Service.tsx';

const K = 'console.ecran.pilotage';
const versIso = (v: string) => { if (!v) return null; const t = new Date(v); return Number.isNaN(t.getTime()) ? null : t.toISOString(); };
// Les durées proposées (en minutes) ; douze heures au plus, comme une maintenance urgente (la base le revérifie).
const DUREES = [30, 60, 120, 240, 720] as const;

function FenetrePoser({ d, fermer, fait }: { d: Lectures; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const maintenant = Date.parse(d.maintenant) || Date.now();
  const [ouverteLe] = useState(() => Date.now());
  const [quand, setQuand] = useState<'maintenant' | 'date'>('maintenant');
  const [debutTexte, setDebutTexte] = useState('');
  const [duree, setDuree] = useState<number>(60);
  const [message, setMessage] = useState('');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const debutIso = quand === 'date' ? versIso(debutTexte) : null;
  const depart = debutIso ? Date.parse(debutIso) : maintenant;
  const finIso = new Date(depart + duree * 60_000).toISOString(), aujourdhui = jourDe(d.maintenant);
  const faire = () => {
    if (quand === 'date' && !debutIso) { setRefus(phrase(`${K}.ls.date_manque`)); return; }
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        // (1.390.98, revue indépendante NCONS-2) « Tout de suite, 30 min » se compte depuis le GESTE, pas depuis l'ouverture de
        // la page (posée à 05:48:57, elle finissait à 06:17) : l'heure du serveur, avancée du temps passé sur la page.
        const fin = debutIso ? finIso : new Date(maintenant + (Date.now() - ouverteLe) + duree * 60_000).toISOString();
        const r = await api('POST', '/console/lecture-seule', { motif: motif.trim(), message: message.trim() || null, debut: debutIso, fin });
        if (!r) return;
        if (r.statut === 200 || r.statut === 201) { toast(debutIso ? phrase(`${K}.ls.fait_prevue`, { periode: laPeriode(debutIso, fin, aujourdhui) }) : phrase(`${K}.ls.fait`, { jusqua: jusqua(fin, aujourdhui) })); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${K}.ls.g.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={faire}>{titre(debutIso ? `${K}.ls.g.bouton_prevue` : `${K}.ls.g.bouton`)}</Bouton>
      </>}>
      <div className="c-mod-quand">
        <fieldset className="c-mod-segment">
          <legend className="c-champ-libelle">{titre(`${K}.ls.g.quand`)}</legend>
          {(['maintenant', 'date'] as const).map((q) => (
            <label key={q} className={quand === q ? 'c-mod-seg-on' : ''}><input type="radio" name="quand-lecture" checked={quand === q} onChange={() => setQuand(q)} />{titre(`${K}.ls.g.quand_${q}`)}</label>
          ))}
        </fieldset>
        {quand === 'date' ? <Champ libelle={titre(`${K}.ls.g.debut`)} type="datetime-local" valeur={debutTexte} changer={setDebutTexte} /> : null}
        <fieldset className="c-mod-segment">
          <legend className="c-champ-libelle">{titre(`${K}.ls.g.duree`)}</legend>
          {DUREES.map((m) => (
            <label key={m} className={duree === m ? 'c-mod-seg-on' : ''}><input type="radio" name="duree-lecture" checked={duree === m} onChange={() => setDuree(m)} />{titre(`${K}.ls.g.duree_${m}`)}</label>
          ))}
        </fieldset>
      </div>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>
          <li><b>{debutIso ? phrase(`${K}.ls.g.va.de_a`, { periode: laPeriode(debutIso, finIso, aujourdhui) }) : phrase(`${K}.ls.g.va.jusqua`, { jusqua: jusqua(finIso, aujourdhui) })}</b></li>
          <li>{phrase(`${K}.ls.g.va.lire`)}</li>
          <li>{phrase(`${K}.ls.g.va.refus`)}</li>
          <li>{phrase(`${K}.ls.g.va.console`)}</li>
          {debutIso ? <li>{phrase(`${K}.ls.g.va.annonce`)}</li> : null}
          <li>{phrase(`${K}.ls.g.va.retour`)}</li>
        </ul>
      </div>
      <div className="c-mod-message">
        <Zone libelle={titre(`${K}.ls.g.message`)} aide={phrase(`${K}.ls.g.message_aide`)} valeur={message} changer={setMessage} max={300} placeholder={dire(`${K}.ls.g.message_exemple`)} />
        <div className="c-mod-apercu" aria-label={titre(`${K}.ls.g.apercu`)}>
          <span className="c-champ-libelle">{titre(`${K}.ls.g.apercu`)}</span>
          <p className={`c-mod-bandeau ${debutIso ? 'c-mod-bandeau-info' : 'c-pil-bandeau-lecture'}`}>
            <b>{dire(debutIso ? `${K}.ls.g.apercu_prevue` : `${K}.ls.g.apercu_cours`)}</b> {debutIso
              ? apercuPrevue(debutIso, finIso, d.maintenant) : apercuEnCours(finIso, d.maintenant)}{message.trim() ? ` ${message.trim()}` : ''}
          </p>
        </div>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.ls.g.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

function FenetreLever({ l, prevue, aujourdhui, fermer, fait }: { l: UneLecture; prevue: boolean; aujourdhui: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const faire = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/lecture-seule/lever', { id: l.id, motif: motif.trim() });
        if (!r) return;
        if (r.statut === 200) { toast(phrase(prevue ? `${K}.ls.annulee` : `${K}.ls.levee`)); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(prevue ? `${K}.ls.a.titre_annuler` : `${K}.ls.a.titre_lever`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={faire}>{titre(prevue ? `${K}.ls.a.bouton_annuler` : `${K}.ls.a.bouton_lever`)}</Bouton>
      </>}>
      <p>{prevue ? phrase(`${K}.ls.a.quoi_annuler`, { periode: laPeriode(l.debut, l.fin, aujourdhui) }) : phrase(`${K}.ls.a.quoi_lever`, { jusqua: jusqua(l.fin, aujourdhui) })}</p>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.ls.g.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} premier />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

function FenetreImposer({ version, fermer, fait }: { version: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [message, setMessage] = useState('');
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const faire = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/version-minimale', { motif: motif.trim(), message: message.trim() || null });
        if (!r) return;
        if (r.statut === 200 || r.statut === 201) { toast(phrase(`${K}.vm.fait`, { version })); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${K}.vm.g.titre`, { version })} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={faire}>{titre(`${K}.vm.g.bouton`, { version })}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>
          <li><b>{phrase(`${K}.vm.g.va.bandeau`, { version })}</b></li>
          <li>{phrase(`${K}.vm.g.va.refus`)}</li>
          <li>{phrase(`${K}.vm.g.va.rien`)}</li>
          <li>{phrase(`${K}.vm.g.va.retour`)}</li>
        </ul>
      </div>
      <div className="c-mod-message">
        <Zone libelle={titre(`${K}.vm.g.message`)} aide={phrase(`${K}.vm.g.message_aide`)} valeur={message} changer={setMessage} max={300} placeholder={dire(`${K}.vm.g.message_exemple`)} />
        <div className="c-mod-apercu" aria-label={titre(`${K}.vm.g.apercu`)}>
          <span className="c-champ-libelle">{titre(`${K}.vm.g.apercu`)}</span>
          <p className="c-mod-bandeau c-pil-bandeau-lecture">
            <b>{dire(`${K}.vm.g.apercu_sorte`)}</b> {dire(`${K}.vm.g.apercu_texte`)}{message.trim() ? ` ${message.trim()}` : ''}
            <span className="c-pil-apercu-bouton">{dire(`${K}.vm.g.apercu_bouton`)}</span>
          </p>
        </div>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.ls.g.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

function FenetreRetirer({ version, fermer, fait }: { version: string; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const faire = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/version-minimale', { motif: motif.trim(), retirer: true });
        if (!r) return;
        if (r.statut === 200) { toast(phrase(`${K}.vm.retire`)); fait(); return; }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${K}.vm.r.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={faire}>{titre(`${K}.vm.r.bouton`)}</Bouton>
      </>}>
      <p>{phrase(`${K}.vm.r.quoi`, { version })}</p>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.ls.g.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} premier />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

function FenetreReglage({ x: { r, actuel, change }, fermer, fait }: { x: LeReglage; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [quoi, setQuoi] = useState<'valeur' | 'origine'>('valeur');
  // Vide d'abord : le curseur y va, et la fenêtre dit la valeur d'aujourd'hui.
  const [texte, setTexteBrut] = useState('');
  // Un refus se lit pour la valeur qui l'a fait : changer la valeur (ou le choix) l'efface.
  const setTexte = (v: string) => { setTexteBrut(v); setRefus(null); };
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const n = Number(texte.replace(/\s/g, ''));
  const lisible = quoi === 'origine' || (/^\s*\d[\d\s]*$/.test(texte) && Number.isInteger(n));
  const dansLesBornes = quoi === 'origine' || (lisible && n >= r.min && n <= r.max);
  const nouvelle = quoi === 'origine' ? r.defaut : n;
  // (1.390.102, NCONS-10) Ce qui n'est pas un nombre entier se dit comme tel (« 45,7 » tient dans les bornes) ; rien de tapé, ou
  // la même valeur qu'aujourd'hui, ne change rien : le bouton s'éteint.
  const horsBornes = () => phrase(lisible ? `${K}.rd.g.bornes` : `${K}.rd.g.entier`, { min: avecUnite(r, r.min), max: avecUnite(r, r.max) });
  const pareil = quoi === 'valeur' && (!texte.trim() || (lisible && n === actuel));
  const faire = () => {
    if (!dansLesBornes) { setRefus(horsBornes()); return; }
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((x) => x + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = await api('POST', '/console/reglages-distants', { cle: r.cle, valeur: quoi === 'origine' ? null : n, motif: motif.trim() });
        if (!res) return;
        if (res.statut === 200) { toast(phrase(`${K}.rd.fait`, { reglage: dire(`${K}.rd.r.${r.cle}`), valeur: avecUnite(r, nouvelle) })); fait(); return; }
        setRefus(refusDe(res));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${K}.rd.g.titre`, { reglage: dire(`${K}.rd.r.${r.cle}`) })} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} desactive={pareil} onClick={faire}>{titre(quoi === 'origine' ? `${K}.rd.g.bouton_origine` : `${K}.rd.g.bouton`)}</Bouton>
      </>}>
      <p>{phrase(`${K}.rd.q.${r.cle}`)}</p>
      {change ? (
        <fieldset className="c-mod-segment">
          <legend className="c-champ-libelle">{titre(`${K}.rd.g.quoi`)}</legend>
          {(['valeur', 'origine'] as const).map((q) => (
            <label key={q} className={quoi === q ? 'c-mod-seg-on' : ''}><input type="radio" name="quoi-reglage" checked={quoi === q} onChange={() => { setQuoi(q); setRefus(null); }} />{q === 'origine' ? titre(`${K}.rd.g.quoi_origine`, { valeur: avecUnite(r, r.defaut) }) : titre(`${K}.rd.g.quoi_valeur`)}</label>
          ))}
        </fieldset>
      ) : null}
      {quoi === 'valeur' ? (
        <div className="c-pil-valeur">
          <Champ libelle={titre(`${K}.rd.g.valeur`)} valeur={texte} changer={setTexte} inputMode="numeric" faute={!dansLesBornes && !pareil} />
          <span className="c-pil-unite">{dire(`${K}.rd.u.${r.unite}`)}</span>
          <p className="c-sous c-pil-bornes">{phrase(`${K}.rd.g.entre`, { min: avecUnite(r, r.min), max: avecUnite(r, r.max), origine: avecUnite(r, r.defaut) })}</p>
        </div>
      ) : null}
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>
          <li><b>{pareil ? phrase(`${K}.rd.g.va.pareil`, { valeur: avecUnite(r, actuel) }) : dansLesBornes ? phrase(`${K}.rd.g.va.avant_apres`, { avant: avecUnite(r, actuel), apres: avecUnite(r, nouvelle) }) : horsBornes()}</b></li>
          <li>{phrase(`${K}.rd.e.${r.cle}`)}</li>
          <li>{phrase(`${K}.rd.g.va.delai`)}</li>
        </ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.ls.g.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── Les adresses de la console (point 9 ; base 0234) ───────────────────────────────────────────────────────────────────
type GesteAdresse = { sorte: 'ajouter'; plage: string; nom: string } | { sorte: 'retirer'; a: Adresse };

function FenetreAdresse({ g, d, fermer, fait }: { g: GesteAdresse; d: Entrees; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const ajout = g.sorte === 'ajouter';
  const [plage, setPlageBrute] = useState(ajout ? g.plage : '');
  const [nom, setNomBrut] = useState(ajout ? g.nom : '');
  const [motif, setMotifBrut] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  // Un refus se lit pour ce qui l'a fait : changer l'adresse, le nom ou le motif l'efface.
  const setPlage = (v: string) => { setPlageBrute(v); setRefus(null); };
  const setNom = (v: string) => { setNomBrut(v); setRefus(null); };
  const setMotif = (v: string) => { setMotifBrut(v); setRefus(null); setFaute(0); };
  const premiere = ajout && d.adresses.length === 0;
  const faire = () => {
    if (ajout && !plage.trim()) { setRefus(phrase(`${K}.ad.g.plage_vide`)); return; }
    if (ajout && !nom.trim()) { setRefus(phrase(`${K}.ad.g.nom_vide`)); return; }
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((x) => x + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const res = ajout ? await api('POST', '/console/adresses', { plage: plage.trim(), nom: nom.trim(), motif: motif.trim() })
          : await api('POST', '/console/adresses/retirer', { id: g.a.id, motif: motif.trim() });
        if (!res) return;
        if (res.statut === 201 || res.statut === 200) { toast(phrase(ajout ? `${K}.ad.fait_ajout` : `${K}.ad.fait_retrait`, { plage: ajout ? plage.trim() : g.a.plage })); fait(); return; }
        setRefus(refusDe(res));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(ajout ? `${K}.ad.g.titre_ajout` : `${K}.ad.g.titre_retrait`, ajout ? {} : { plage: g.a.plage })} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={faire}>{titre(ajout ? `${K}.ad.g.bouton_ajout` : `${K}.ad.g.bouton_retrait`)}</Bouton>
      </>}>
      {ajout ? (
        <div className="c-rg-dates">
          <Champ libelle={titre(`${K}.ad.g.plage`)} valeur={plage} changer={setPlage} premier autoComplete="off" faute={!!refus && !plage.trim()}
            aide={phrase(`${K}.ad.g.plage_aide`, { ici: d.ici || '—' })} />
          <Champ libelle={titre(`${K}.ad.g.nom`)} valeur={nom} changer={setNom} autoComplete="off" faute={!!refus && !nom.trim()}
            aide={phrase(`${K}.ad.g.nom_aide`)} />
        </div>
      ) : <p>{phrase(`${K}.ad.g.retrait_qui`, { nom: g.a.nom, plage: g.a.plage })}</p>}
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>
          {ajout ? <>
            <li><b>{phrase(premiere ? `${K}.ad.g.va.premiere` : `${K}.ad.g.va.ajout`)}</b></li>
            <li>{phrase(`${K}.ad.g.va.session`)}</li>
            <li>{phrase(`${K}.ad.g.va.change`)}</li>
          </> : <>
            <li><b>{phrase(d.adresses.length === 1 ? `${K}.ad.g.va.derniere` : `${K}.ad.g.va.retrait`)}</b></li>
            <li>{phrase(`${K}.ad.g.va.garde`)}</li>
          </>}
          <li>{phrase(`${K}.ad.g.va.secours`)}</li>
        </ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${K}.ls.g.motif_aide`)} valeur={motif} changer={setMotif} faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── La page ──────────────────────────────────────────────────────────────────────────────────────────────
type Ouverte = { sorte: 'poser' } | { sorte: 'lever'; l: UneLecture; prevue: boolean } | { sorte: 'imposer'; version: string } | { sorte: 'retirer'; version: string }
  | { sorte: 'reglage'; x: LeReglage } | { sorte: 'adresse'; g: GesteAdresse };
type Partie = { d: DuPilotage; aujourdhui: string; peut: boolean; ouvrir: (o: Ouverte) => void };

// Une commande en vigueur dit qui l'a donnée, quand et pourquoi ; et le message que les clients lisent avec elle.
function Faits({ l, message }: { l: readonly string[]; message?: string | null }) {
  return (
    <>
      <p className="c-vs-sujet-sous">{l.map((f) => <span key={f} data-donnee>{f}</span>)}</p>
      {message ? <p className="c-vs-sujet-sous"><span>{titre(`${K}.pg.message`)}</span><span data-donnee>{cite(message)}</span></p> : null}
    </>
  );
}

// Ce qui touche l'application des clients. Un seul bouton principal : celui qui leur rend l'enregistrement.
function LesClients({ d, aujourdhui, peut, ouvrir }: Partie) {
  const ici = lectureEnCours(d.lectures), prevues = lecturesPrevues(d.lectures), m = leMinimum(d.minimale), neuve = aImposer(d.minimale);
  return (
    <section className="c-en-bloc c-pg-clients" aria-labelledby="pg-clients">
      <div className="c-en-tete"><h2 id="pg-clients">{titre(`${K}.pg.c.titre`)}</h2></div>
      <ul>
        <li className="c-pg-commande" data-commande="lecture">
          <div className="c-vs-sujet-texte">
            <p><b>{titre(`${K}.pg.c.lecture`)}</b>{ici ? <> <span className="c-au-ou c-au-ou-attend">{maj(jusqua(ici.fin, aujourdhui))}</span></> : null}</p>
            <p>{phrase(ici ? `${K}.pg.c.lecture_oui` : `${K}.pg.c.lecture_non`)}</p>
            {ici ? <Faits l={parQui(ici.par, ici.poseeLe, ici.motif, aujourdhui)} message={ici.message} /> : null}
          </div>
          {peut ? <div className="c-pg-gestes">{ici ? <Bouton petit ton="principal" onClick={() => ouvrir({ sorte: 'lever', l: ici, prevue: false })}>{titre(`${K}.ls.lever`)}</Bouton>
            : <Bouton petit onClick={() => ouvrir({ sorte: 'poser' })}>{titre(`${K}.ls.poser`)}</Bouton>}</div> : null}
        </li>
        {prevues.map((p) => {
          const periode = laPeriode(p.debut, p.fin, aujourdhui);
          return (
            <li key={p.id} className="c-pg-commande" data-commande="prevue">
              <div className="c-vs-sujet-texte">
                <p><b>{titre(`${K}.pg.c.prevue`)}</b> <span className="c-au-ou c-au-ou-attend">{maj(periode)}</span></p>
                <Faits l={parQui(p.par, p.poseeLe, p.motif, aujourdhui)} message={p.message} />
              </div>
              {peut ? <div className="c-pg-gestes"><Bouton petit onClick={() => ouvrir({ sorte: 'lever', l: p, prevue: true })} etiquette={titre(`${K}.pg.c.annuler_aria`, { periode })}>{titre(`${K}.pg.c.annuler`)}</Bouton></div> : null}
            </li>
          );
        })}
        <li className="c-pg-commande" data-commande="version">
          <div className="c-vs-sujet-texte">
            <p><b>{titre(`${K}.pg.c.version`)}</b>{m ? <> <span className="c-au-ou c-au-ou-calme" data-donnee>{dire(`${K}.pg.c.version_mise`, { version: m.version })}</span></> : null}</p>
            <p>{phrase(m ? `${K}.pg.c.version_oui` : `${K}.pg.c.version_non`)}</p>
            {m ? <Faits l={parQui(m.par, m.le, m.motif, aujourdhui)} message={m.message} /> : null}
            {m && neuve ? <p>{phrase(`${K}.pg.c.version_neuve`, { version: neuve })}</p> : null}
            {d.minimale.enLigne ? null : <p className="c-vs-sujet-sous">{phrase(`${K}.pg.c.sans_numero`)}</p>}
          </div>
          {peut && (neuve || m) ? (
            <div className="c-pg-gestes">
              {neuve ? <Bouton petit onClick={() => ouvrir({ sorte: 'imposer', version: neuve })}>{titre(`${K}.pg.c.imposer`, { version: neuve })}</Bouton> : null}
              {m ? <Bouton petit onClick={() => ouvrir({ sorte: 'retirer', version: m.version })}>{titre(`${K}.vm.retirer`)}</Bouton> : null}
            </div>
          ) : null}
        </li>
      </ul>
    </section>
  );
}

// Une limite et son rythme côte à côte, par sujet : six lignes de même poids ne disaient pas lesquelles vont ensemble. « Valeur d'origine » ne se répète pas : seule
// une valeur changée le dit, avec celle d'origine.
function LesLimites({ d, aujourdhui, peut, ouvrir }: Partie) {
  return (
    <section className="c-en-bloc c-pg-limites" aria-labelledby="pg-limites">
      <div className="c-en-tete"><h2 id="pg-limites">{titre(`${K}.pg.l.titre`)}</h2><p>{phrase(`${K}.pg.l.sous`)}</p></div>
      <ul>
        {lesSujets(d.distants, aujourdhui).map((s) => (
          <li key={s.cle} className="c-pg-sujet" data-sujet={s.cle}>
            <div><b>{s.nom}</b><p>{s.dit}</p></div>
            <dl>
              {s.reglages.map((x) => (
                <div key={x.r.cle} data-reglage={x.r.cle}>
                  <dt>{x.nom}</dt>
                  <dd className="c-pg-valeur">{x.valeur}</dd>
                  {peut ? <dd><button type="button" className="c-lien-bouton" aria-label={titre(`${K}.rd.changer_aria`, { reglage: dire(`${K}.rd.r.${x.r.cle}`) })} onClick={() => ouvrir({ sorte: 'reglage', x })}>{titre(`${K}.rd.changer`)}</button></dd> : null}
                  {x.change ? <dd className="c-pg-change"><p><span className="c-au-ou c-au-ou-calme">{maj(x.change.origine)}</span></p><Faits l={x.change.faits} /></dd> : null}
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}

// D'où la console s'ouvre. Ce qu'il faut savoir avant d'être enfermé dehors (une adresse change, la commande qui rouvre) ne se lit qu'une fois la liste posée.
function LEntree({ d, aujourdhui, peut, ouvrir }: Partie) {
  const e = d.entrees, l = e.adresses;
  const ajouter = (plage: string) => ouvrir({ sorte: 'adresse', g: { sorte: 'ajouter', plage, nom: '' } });
  return (
    <section className="c-en-bloc c-pg-entree" aria-labelledby="pg-entree">
      <div className="c-en-tete">
        <h2 id="pg-entree">{titre(`${K}.pg.n.titre`)}</h2>
        <p>{l.length ? enPhrase(maj(selon(l.length, `${K}.pg.n.depuis`, { n: entier(l.length) }))) : phrase(`${K}.pg.n.partout`)}</p>
        {peut && l.length ? <button type="button" className="c-lien-bouton" onClick={() => ajouter('')}>{titre(`${K}.ad.ajouter`)}</button> : null}
      </div>
      <ul>
        {l.length ? l.map((a) => (
          <li key={a.id} className="c-pg-commande" data-adresse={a.plage}>
            <div className="c-vs-sujet-texte">
              <p><b data-donnee>{a.nom}</b> <span className="c-mono" data-donnee>{a.plage}</span>{a.contientIci ? <> <span className="c-au-ou c-au-ou-bon">{titre(`${K}.pg.n.la_tienne`)}</span></> : null}</p>
              <Faits l={parQui(a.par, a.le, a.motif, aujourdhui)} />
            </div>
            {peut ? <div className="c-pg-gestes"><Bouton petit onClick={() => ouvrir({ sorte: 'adresse', g: { sorte: 'retirer', a } })} etiquette={titre(`${K}.ad.retirer_aria`, { plage: a.plage })}>{titre(`${K}.ad.retirer`)}</Bouton></div> : null}
          </li>
        )) : (
          <li className="c-pg-commande" data-adresse="">
            <div className="c-vs-sujet-texte">
              <p><b>{titre(`${K}.pg.n.ici`)}</b> <span className="c-mono" data-donnee>{e.ici || '—'}</span></p>
              <p>{phrase(`${K}.pg.n.ici_dit`)}</p>
            </div>
            {peut ? <div className="c-pg-gestes"><Bouton petit onClick={() => ajouter(e.ici)}>{titre(`${K}.ad.limiter`)}</Bouton></div> : null}
          </li>
        )}
      </ul>
      {l.length ? <div className="c-pg-secours"><p>{phrase(`${K}.pg.n.change`)}</p><Commande code={ROUVRIR} serre /></div> : null}
    </section>
  );
}

const PREMIERS = 6;
function LHistoire({ d }: { d: DuPilotage }) {
  const [tous, setTous] = useState(false);
  const l = lesFaits(d);
  if (!l.length) return null;
  // Un seul de plus se montre, plutôt qu'un bouton pour lui.
  const plie = l.length > PREMIERS + 1, vus = plie && !tous ? l.slice(0, PREMIERS) : l;
  return (
    <section className="c-en-bloc c-pg-histoire" aria-labelledby="pg-histoire">
      <div className="c-en-tete"><h2 id="pg-histoire">{titre(`${K}.pg.h.titre`)}</h2></div>
      <ul>
        {vus.map((x) => (
          <li key={x.cle} className="c-pg-fait" data-fait={x.cle.slice(0, 2)}>
            <span>{x.quand}</span>
            <div className="c-vs-sujet-texte">
              <p>{x.nom}</p>
              {x.suite ? <p className="c-vs-sujet-sous">{x.suite}</p> : null}
              <p className="c-vs-sujet-sous"><span data-donnee>{x.par}</span><span data-donnee>{cite(x.motif)}</span></p>
              {x.message ? <p className="c-vs-sujet-sous"><span>{titre(`${K}.pg.message`)}</span><span data-donnee>{cite(x.message)}</span></p> : null}
            </div>
          </li>
        ))}
      </ul>
      {plie ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={tous} onClick={() => setTous(!tous)}>{titre(tous ? `${K}.pg.h.moins` : `${K}.pg.h.autres`, { n: entier(l.length - PREMIERS) })}</button></p> : null}
    </section>
  );
}

// À côté : qui fait ces gestes ; et, pour la direction, où sont les autres commandes qui touchent tout le site (le support n'en fait aucune).
const AILLEURS = [['geler', '#/service/versions'], ['modules', '#/versions'], ['pause', '#/service/travaux'], ['adresse', '#/service/securite'], ['messages', '#/reglages?onglet=messages'], ['offres', '#/reglages']] as const;
function ACote({ d }: { d: DuPilotage }) {
  const direction = useConsole().moi.role === 'direction', { titulaire, nomTitulaire } = d.lectures;
  return (
    <>
      <section className="c-au-carte c-pg-qui" aria-labelledby="pg-qui">
        <div className="c-au-carte-tete"><h2 id="pg-qui">{titre(`${K}.pg.q.titre`)}</h2>{direction ? <a href="#/equipe">{titre(`${K}.pg.q.equipe`)}</a> : null}</div>
        <p>{titulaire ? phrase(`${K}.pg.q.toi`) : nomTitulaire ? phrase(`${K}.pg.q.autre`, { nom: nomTitulaire }) : phrase(`${K}.pg.q.personne`)}</p>
      </section>
      {direction ? (
        <section className="c-au-carte c-pg-ailleurs" aria-labelledby="pg-ailleurs">
          <div className="c-au-carte-tete"><h2 id="pg-ailleurs">{titre(`${K}.pg.a.titre`)}</h2></div>
          <ul>{AILLEURS.map(([cle, href]) => <li key={cle}><a href={href}>{titre(`${K}.pg.a.${cle}`)}</a></li>)}</ul>
        </section>
      ) : null}
    </>
  );
}

export function Pilotage({ onglets }: { onglets: ReactNode }) {
  const [a, relireA] = useLecture<Lectures>('/console/lecture-seule', 'lecture-seule'), [b, relireB] = useLecture<Minimale>('/console/version-minimale', 'version-minimale');
  const [c, relireC] = useLecture<Distants>('/console/reglages-distants', 'reglages-distants'), [e, relireE] = useLecture<Entrees>('/console/adresses', 'adresses-console');
  const [ouverte, ouvrir] = useState<Ouverte | null>(null);
  const relire = () => { relireA(); relireB(); relireC(); relireE(); };
  // Une lecture seule finit d'elle-même : la page regardée le dit, sans qu'on la recharge.
  useRelireTantQueRegarde(relire);
  // L'état réunit les quatre réponses : tant qu'une manque, rien ne dit que tout va bien.
  const d: DuPilotage | null = a.etat === 'lu' && b.etat === 'lu' && c.etat === 'lu' && e.etat === 'lu' ? { lectures: a.donnees, minimale: b.donnees, distants: c.donnees, entrees: e.donnees } : null;
  const panne = [a, b, c, e].flatMap((x) => (x.etat === 'panne' ? [x.texte] : []))[0], etat = d ? etatDuPilotage(d) : null;
  const aujourdhui = d ? jourDe(d.lectures.maintenant) : '', partie = d ? { d, aujourdhui, peut: d.lectures.titulaire, ouvrir } : null;
  const fin = { fermer: () => ouvrir(null), fait: () => { ouvrir(null); relire(); } };
  return (
    <div className="c-au c-vs c-pg">
      <section className="c-au-fil" aria-labelledby="pg-titre">
        <div className="c-sv-entete">
          <header className="c-entete c-sv-entete-titre">
            <div className="c-sv-titre"><h1 id="pg-titre">{titre('console.ecran.reglages.onglet.pilotage')}</h1></div>
            {onglets}
            {etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span> <span>{etat.suite}</span></p> : null}
          </header>
        </div>
        {panne ? <div className="c-au-bloc"><Alerte ton="danger"><span>{panne}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {!d && !panne ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {partie ? <><LesClients {...partie} /><LesLimites {...partie} /><LEntree {...partie} /><LHistoire d={partie.d} /></> : null}
      </section>
      <aside className="c-au-cote">{d ? <ACote d={d} /> : null}</aside>
      {!ouverte || !d ? null : ouverte.sorte === 'poser' ? <FenetrePoser d={d.lectures} {...fin} />
        : ouverte.sorte === 'lever' ? <FenetreLever l={ouverte.l} prevue={ouverte.prevue} aujourdhui={aujourdhui} {...fin} />
          : ouverte.sorte === 'imposer' ? <FenetreImposer version={ouverte.version} {...fin} /> : ouverte.sorte === 'retirer' ? <FenetreRetirer version={ouverte.version} {...fin} />
            : ouverte.sorte === 'reglage' ? <FenetreReglage x={ouverte.x} {...fin} /> : <FenetreAdresse g={ouverte.g} d={d.entrees} {...fin} />}
    </div>
  );
}
