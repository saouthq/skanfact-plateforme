// Ton compte (docs/console.md C40 et § 1.390.529 ; serveur/console/routes.ts, /console/moi/… ; 0117, 0341). Chacun, quel que soit son rôle : son compte est-il en ordre,
// comment il entre, ses appareils, ce qui le prévient ; à côté, son rôle et ses derniers gestes. Les mots sont dans ton-compte.ts. Il change son mot de passe, son code et refait
// ses codes de secours d'ici, par les mêmes étapes que dans l'application (serveur/compte.ts) : un membre de l'équipe n'a pas toujours une entreprise où les faire. Son rôle,
// c'est la direction qui le change ; son code, personne d'autre que lui.
import qrcode from 'qrcode-generator';
import { useState } from 'react';
import { LONGUEUR_MINIMALE } from '../../../../commun/compte.ts';
import type { Cloche as Avis } from '../avis.ts';
import { dire, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole, useLecture } from '../contexte.ts';
import { jourDe, leJourDit } from '../temps.ts';
import { ceQueTonRoleOuvre, commentTuEntres, etatDuCompte, tesGestes, type Appareils, type Compte, type Entree, type Methode } from '../ton-compte.ts';
import { Alerte, Avatar, Bouton, Champ, Dialogue, Icone, maj, Pilules, toast } from '../ui.tsx';
import { nomDeLaFamille } from '../Cadre.tsx';
import { TesAppareils } from './Appareils.tsx';
import { CeQuiMePrevient } from './Cloche.tsx';

const K = 'console.ecran.compte';

// Le code QR de l'adresse « otpauth:// », en <svg> (comme à l'entrée de l'application, web/src/ecrans/CodeRequis.tsx).
function svgDuQr(adresse: string): string {
  const q = qrcode(0, 'M');
  q.addData(adresse);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
}
const parQuatre = (cle: string) => cle.replace(/(.{4})(?=.)/g, '$1 ');
const copier = (texte: string, fait: string) => {
  void navigator.clipboard?.writeText(texte).then(() => toast(fait), () => toast(phrase(`${K}.copie_impossible`), true));
};

function CeQuiVa({ points }: { points: string[] }) {
  return (
    <div className="c-al-ce-qui-va">
      <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
      <ul>{points.map((x) => <li key={x}>{phrase(x)}</li>)}</ul>
    </div>
  );
}

// Le code actuel, qui prouve que c'est bien toi : celui de l'application, ou celui qu'on t'envoie par SMS ; un code de
// secours vaut aussi.
function PreuveCode({ parSms, valeur, changer, faute, n, premier }: { parSms: boolean; valeur: string; changer: (v: string) => void; faute: boolean; n: number; premier?: boolean }) {
  const api = useApi();
  const [envoi, setEnvoi] = useState(false);
  const envoyer = () => {
    void (async () => {
      setEnvoi(true);
      try {
        const r = await api<{ telephone: string }>('POST', '/console/moi/code/preuve-sms');
        if (!r) return;
        if (r.statut === 202) toast(phrase(`${K}.preuve.parti`, { numero: r.corps.telephone })); else toast(refusDe(r), true);
      } catch (x) { toast(panneDe(x), true); } finally { setEnvoi(false); }
    })();
  };
  return (
    <div className="c-cp-preuve">
      <Champ libelle={titre(`${K}.preuve.libelle`)} aide={phrase(parSms ? `${K}.preuve.aide_sms` : `${K}.preuve.aide_application`)} inputMode="numeric"
        autoComplete="one-time-code" valeur={valeur} changer={changer} faute={faute} n={n} {...(premier ? { premier } : {})} />
      {parSms ? <Bouton petit icone="telephone" occupe={envoi} onClick={envoyer}>{titre(`${K}.preuve.envoyer`)}</Bouton> : null}
    </div>
  );
}

// Les dix codes de secours, montrés UNE fois : ils ne sont gardés qu'en empreinte.
function CodesDeSecours({ codes, fait, sous }: { codes: string[]; fait: () => void; sous: string }) {
  return (
    <Dialogue titre={titre(`${K}.s.nouveaux`)} sous={sous} fermer={fait}
      pied={<>
        <Bouton onClick={() => copier(codes.join('\n'), phrase(`${K}.s.copies`))} icone="copier">{titre(`${K}.s.copier`)}</Bouton>
        <Bouton ton="principal" onClick={fait}>{titre(`${K}.s.notes`)}</Bouton>
      </>}>
      <ol className="c-cp-secours" data-donnee>{codes.map((c) => <li key={c}>{c}</li>)}</ol>
      <p className="c-sous">{phrase(`${K}.s.nouveaux_note`)}</p>
    </Dialogue>
  );
}

function FenetreMotDePasse({ fermer, fait }: { fermer: () => void; fait: (n: number) => void }) {
  const api = useApi();
  const [actuel, setActuel] = useState('');
  const [nouveau, setNouveau] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const refuser = (texte: string, champ: string | null) => { setRefus(texte); setFaute(champ ? { champ, n: (faute?.n ?? 0) + 1 } : null); };
  const faire = () => {
    if (!actuel) { refuser(phrase(`${K}.m.actuel_vide`), 'actuel'); return; }
    if (!nouveau) { refuser(phrase(`${K}.m.nouveau_vide`), 'nouveau'); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api<{ sessionsFermees: number }>('POST', '/console/moi/mot-de-passe', { actuel, nouveau });
        if (!r) return;
        if (r.statut === 200) { fait(Number(r.corps.sessionsFermees ?? 0)); return; }
        refuser(refusDe(r), r.corps.champ === 'actuel' || r.corps.champ === 'nouveau' ? r.corps.champ : null);
      } catch (x) { refuser(panneDe(x), null); } finally { setOccupe(false); }
    })();
  };
  const sur = (champ: string) => ({ faute: faute?.champ === champ, ...(faute?.champ === champ ? { n: faute.n } : {}) });
  return (
    <Dialogue titre={titre(`${K}.m.titre`)} sous={phrase(`${K}.m.sous`, { min: LONGUEUR_MINIMALE })} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={faire}>{titre(`${K}.m.bouton`)}</Bouton>
      </>}>
      <CeQuiVa points={[`${K}.m.p1`, `${K}.m.p2`, `${K}.m.p3`]} />
      <Champ libelle={titre(`${K}.m.actuel`)} type="password" autoComplete="current-password" revelable valeur={actuel} changer={setActuel} premier {...sur('actuel')} />
      <Champ libelle={titre(`${K}.m.nouveau`)} aide={phrase(`${K}.m.nouveau_aide`, { min: LONGUEUR_MINIMALE })} type="password" autoComplete="new-password" revelable
        valeur={nouveau} changer={setNouveau} {...sur('nouveau')} />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// Changer de code : l'application ou le SMS (jamais l'e-mail pour l'équipe). Le code actuel prouvé, le nouveau préparé
// (rien ne change), puis activé par son premier code juste : alors seulement l'ancien s'arrête. Une fenêtre fermée en
// route ne change rien.
type EtapeCode = { sorte: 'debut' } | { sorte: 'application'; adresse: string; cle: string; secours: string[] } | { sorte: 'sms'; telephone: string } | { sorte: 'codes'; secours: string[] };
function FenetreCode({ compte, fermer, fait }: { compte: Compte; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const [etape, setEtape] = useState<EtapeCode>({ sorte: 'debut' });
  const [methode, setMethode] = useState<Methode>(compte.code ?? 'application');
  const [preuve, setPreuve] = useState('');
  const [telephone, setTelephone] = useState('');
  const [essai, setEssai] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const refuser = (texte: string, champ: string | null) => { setRefus(texte); setFaute(champ ? { champ, n: (faute?.n ?? 0) + 1 } : null); };
  const sur = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const geste = (f: () => Promise<void>) => {
    void (async () => { setOccupe(true); try { await f(); } catch (x) { refuser(panneDe(x), null); } finally { setOccupe(false); } })();
  };

  const preparer = () => {
    if (!preuve.trim()) { refuser(phrase(compte.code === 'sms' ? 'compte.preuve_sms_manque' : 'compte.code_actuel_manque'), 'code'); return; }
    if (methode === 'sms' && !telephone.trim()) { refuser(phrase(`${K}.c.telephone_vide`), 'telephone'); return; }
    geste(async () => {
      if (methode === 'application') {
        const r = await api<{ adresseApplication: string; cle: string; codesDeSecours: string[] }>('POST', '/console/moi/code/preparer', { code: preuve.trim() });
        if (!r) return;
        if (r.statut === 200) { setEtape({ sorte: 'application', adresse: r.corps.adresseApplication, cle: r.corps.cle, secours: r.corps.codesDeSecours }); setRefus(null); setFaute(null); return; }
        refuser(refusDe(r), r.corps.champ === 'code' ? 'code' : null);
        return;
      }
      const r = await api<{ telephone: string }>('POST', '/console/moi/code/sms/preparer', { telephone: telephone.trim(), code: preuve.trim() });
      if (!r) return;
      if (r.statut === 200) { setEtape({ sorte: 'sms', telephone: r.corps.telephone }); setRefus(null); setFaute(null); return; }
      refuser(refusDe(r), r.corps.champ === 'code' || r.corps.champ === 'telephone' ? r.corps.champ : null);
    });
  };
  const activer = () => {
    if (!essai.trim()) { refuser(phrase(`${K}.c.essai_vide`), 'essai'); return; }
    geste(async () => {
      if (etape.sorte === 'application') {
        const r = await api('POST', '/console/moi/code/activer', { code: essai.trim() });
        if (!r) return;
        if (r.statut === 200) { setEtape({ sorte: 'codes', secours: etape.secours }); return; }
        // Plus d'une heure depuis la préparation : on recommence depuis le début (le refus le dit).
        if (r.corps.champ !== 'code') { setEtape({ sorte: 'debut' }); setEssai(''); setPreuve(''); }
        refuser(refusDe(r), r.corps.champ === 'code' ? 'essai' : null);
        return;
      }
      const r = await api<{ codesDeSecours: string[] }>('POST', '/console/moi/code/sms/activer', { code: essai.trim() });
      if (!r) return;
      if (r.statut === 200) { setEtape({ sorte: 'codes', secours: r.corps.codesDeSecours }); return; }
      refuser(refusDe(r), r.corps.champ === 'code' ? 'essai' : null);
    });
  };

  if (etape.sorte === 'codes') return <CodesDeSecours codes={etape.secours} fait={fait} sous={phrase(`${K}.c.fait`, { methode: dire(`${K}.code.court.${methode}`) })} />;
  const annuler = <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>;
  if (etape.sorte === 'application' || etape.sorte === 'sms') {
    return (
      <Dialogue titre={titre(`${K}.c.titre`)} sous={phrase(etape.sorte === 'application' ? `${K}.c.sous_application` : `${K}.c.sous_sms`, { numero: etape.sorte === 'sms' ? etape.telephone : '' })}
        fermer={fermer} occupe={occupe}
        pied={<>{annuler}<Bouton ton="principal" occupe={occupe} onClick={activer}>{titre(`${K}.c.activer`)}</Bouton></>}>
        {etape.sorte === 'application' ? (
          <div className="c-cp-qr">
            <div className="c-cp-qr-image" data-donnee role="img" aria-label={phrase(`${K}.c.qr`)} dangerouslySetInnerHTML={{ __html: svgDuQr(etape.adresse) }} />
            <div className="c-cp-qr-texte">
              <p className="c-sous">{maj(dire(`${K}.c.scanner`))}</p>
              <code className="c-cp-cle" data-donnee>{parQuatre(etape.cle)}</code>
              <span><Bouton petit icone="copier" onClick={() => copier(etape.cle, phrase(`${K}.c.cle_copiee`))}>{titre(`${K}.c.copier_cle`)}</Bouton></span>
            </div>
          </div>
        ) : null}
        <Champ libelle={titre(etape.sorte === 'application' ? `${K}.c.essai_application` : `${K}.c.essai_sms`)} aide={phrase(`${K}.c.essai_aide`)} inputMode="numeric"
          autoComplete="one-time-code" valeur={essai} changer={setEssai} premier {...sur('essai')} />
        {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
      </Dialogue>
    );
  }
  return (
    <Dialogue titre={titre(`${K}.c.titre`)} sous={phrase(`${K}.c.sous`)} fermer={fermer} occupe={occupe}
      pied={<>{annuler}<Bouton ton="principal" occupe={occupe} onClick={preparer}>{titre(`${K}.c.continuer`)}</Bouton></>}>
      <CeQuiVa points={[`${K}.c.p1`, `${K}.c.p2`, `${K}.c.p3`]} />
      <Pilules libelle={titre(`${K}.c.methode`)} valeur={methode} changer={setMethode}
        choix={[{ valeur: 'application', texte: titre(`${K}.code.court.application`) }, { valeur: 'sms', texte: titre(`${K}.code.court.sms`) }]} />
      {methode === 'sms' ? <Champ libelle={titre(`${K}.c.telephone`)} aide={phrase(`${K}.c.telephone_aide`)} type="tel" inputMode="tel" autoComplete="tel"
        valeur={telephone} changer={setTelephone} {...sur('telephone')} /> : null}
      <PreuveCode parSms={compte.code === 'sms'} valeur={preuve} changer={setPreuve} {...sur('code')} />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// Refaire ses codes de secours : le code actuel d'abord ; les dix nouveaux se montrent UNE fois, ici.
function FenetreSecours({ compte, fermer, fait }: { compte: Compte; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const faire = () => {
    if (!code.trim()) { setRefus(phrase(compte.code === 'sms' ? 'compte.preuve_sms_manque' : 'compte.code_actuel_manque')); setFaute((f) => f + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api<{ codesDeSecours: string[] }>('POST', '/console/moi/codes-secours', { code: code.trim() });
        if (!r) return;
        if (r.statut === 200 && Array.isArray(r.corps.codesDeSecours)) { setCodes(r.corps.codesDeSecours.map(String)); setRefus(null); return; }
        setRefus(refusDe(r)); setFaute((f) => f + 1);
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  if (codes) return <CodesDeSecours codes={codes} fait={fait} sous={phrase(`${K}.s.nouveaux_sous`)} />;
  return (
    <Dialogue titre={titre(`${K}.s.titre`)} sous={phrase(`${K}.s.sous`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={faire}>{titre(`${K}.s.bouton`)}</Bouton>
      </>}>
      <CeQuiVa points={[`${K}.s.p1`, `${K}.s.p2`, `${K}.s.p3`]} />
      <PreuveCode parSms={compte.code === 'sms'} valeur={code} changer={setCode} faute={faute > 0} n={faute} premier />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// ── La page ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Une ligne par chose qui fait entrer, et le geste en face. Ce qui manque de codes de secours prend la couleur de l'état.
function CommentTuEntres({ c, direction, presse, ouvrir }: { c: Compte; direction: boolean; presse: boolean; ouvrir: (g: Entree['quoi']) => void }) {
  return (
    <section className="c-en-bloc c-cp-entrer" aria-labelledby="cp-entrer">
      <div className="c-en-tete"><h2 id="cp-entrer">{titre(`${K}.e.titre`)}</h2><p>{phrase(`${K}.e.sous`)}</p></div>
      <ul>
        {commentTuEntres(c).map((x) => (
          <li key={x.quoi} className="c-vs-sujet" data-quoi={x.quoi}>
            <span className={`c-ligne-icone${x.attend ? ' c-au-icone-attend' : ''}`} aria-hidden="true"><Icone nom={x.icone} taille={17} /></span>
            <div className="c-vs-sujet-texte"><b>{x.nom}</b><p>{x.dit}</p></div>
            <Bouton petit ton={presse && x.attend ? 'principal' : 'secondaire'} etiquette={x.geste.entier} onClick={() => ouvrir(x.quoi)}>{x.geste.court}</Bouton>
          </li>
        ))}
      </ul>
      <p className="c-cp-note">{phrase(direction ? `${K}.e.perdu_direction` : `${K}.e.perdu`)}</p>
    </section>
  );
}

// À côté : qui elle est, ce que son rôle ouvre, ce qu'elle vient de faire.
function ACote({ c, direction }: { c: Compte; direction: boolean }) {
  const gestes = tesGestes(c);
  return (
    <>
      <section className="c-au-carte c-cp-toi" aria-labelledby="cp-toi">
        <div className="c-cp-qui"><Avatar nom={c.nom} /><div><h2 id="cp-toi" data-donnee>{c.nom}</h2><p data-donnee>{c.email}</p></div></div>
        <dl>
          <div><dt>{titre(`${K}.toi.role`)}</dt><dd>{titre(`console.ecran.role.${c.role}`)}</dd></div>
          <div><dt>{titre(`${K}.toi.depuis`)}</dt><dd>{maj(leJourDit(jourDe(c.depuis), c.aujourdhui))}</dd></div>
        </dl>
      </section>
      <section className="c-au-carte c-cp-role" aria-labelledby="cp-role">
        <div className="c-au-carte-tete"><h2 id="cp-role">{titre(`${K}.role.titre`)}</h2></div>
        {direction ? <p className="c-au-note">{phrase(`${K}.role.direction`)}</p> : (
          <>
            {ceQueTonRoleOuvre(c.droits, c.role).map((f) => (
              <details key={f.famille} data-famille={f.famille}>
                <summary><b>{nomDeLaFamille(f.famille, c.role)}</b><span>{selon(f.gestes.length, `${K}.role.gestes`)}</span><Icone nom="bas" taille={16} /></summary>
                <ul>{f.gestes.map((g) => <li key={g.code} data-droit={g.code}>{g.dit}{g.nuance ? <small>{g.nuance}</small> : null}</li>)}</ul>
              </details>
            ))}
            <p className="c-au-note">{phrase(`${K}.role.reste`)}</p>
          </>
        )}
      </section>
      <section className="c-au-carte c-cp-gestes" aria-labelledby="cp-gestes">
        <div className="c-au-carte-tete"><h2 id="cp-gestes">{titre(`${K}.faits.titre`)}</h2>
          {gestes.length && c.droits.includes('console.journal.voir') ? <a href={`#/journal?qui=${c.utilisateur}`}>{titre(`${K}.faits.tous`)}</a> : null}</div>
        {gestes.length ? (
          <ul>
            {gestes.map((g) => (
              <li key={g.cle}><p><b>{g.quoi}</b><time title={g.entier}>{g.quand}</time></p><p data-donnee>{g.chez ?? g.motif}</p></li>
            ))}
          </ul>
        ) : <p className="c-au-note">{phrase(`${K}.faits.aucun`)}</p>}
      </section>
    </>
  );
}

export function TonCompte({ direction }: { direction: boolean }) {
  const { moi } = useConsole();
  const [l, relire] = useLecture<Compte>('/console/moi/compte');
  const [avis, relireAvis] = useLecture<Avis>('/console/avis');
  const [appareils, relireAppareils] = useLecture<Appareils>(`/console/equipe/${moi.utilisateur}/appareils`);
  const [geste, setGeste] = useState<Entree['quoi'] | null>(null);
  // L'état réunit deux réponses : sans la seconde, rien ne dit que tout est en ordre.
  const c = l.etat === 'lu' ? l.donnees : null, etat = c && avis.etat === 'lu' ? etatDuCompte(c, avis.donnees.reglage) : null;
  const fait = (texte: string) => { setGeste(null); toast(texte); relire(); relireAppareils(); };
  return (
    <div className="c-au c-vs c-cp">
      <section className="c-au-fil" aria-labelledby="cp-titre">
        <div className="c-sv-entete">
          <header className="c-entete c-sv-entete-titre">
            <div className="c-sv-titre"><h1 id="cp-titre">{titre(`${K}.titre`)}</h1></div>
            {direction ? <p className="c-cp-vers"><a href="#/equipe">{titre(`${K}.vers_equipe`)}</a></p> : null}
            {etat ? <p className="c-vs-etat"><span className={`c-au-ou c-au-ou-${etat.ton}`}>{etat.dit}</span>{etat.suite ? <> <span>{etat.suite}</span></> : null}</p> : null}
          </header>
        </div>
        {l.etat === 'panne' ? <div className="c-au-bloc"><Alerte ton="danger"><span>{l.texte}</span><span><Bouton petit onClick={relire}>{titre('console.ecran.reessayer')}</Bouton></span></Alerte></div> : null}
        {l.etat === 'lecture' ? <p className="c-attente c-au-bloc">{titre('console.ecran.lecture')}</p> : null}
        {c ? <><CommentTuEntres c={c} direction={direction} presse={etat?.geste === 'secours'} ouvrir={setGeste} /><TesAppareils lu={appareils} relire={relireAppareils} /><CeQuiMePrevient lu={avis} relire={relireAvis} presse={etat?.geste === 'adresse'} /></> : null}
      </section>
      <aside className="c-au-cote">{c ? <ACote c={c} direction={direction} /> : null}</aside>
      {geste === 'mdp' ? <FenetreMotDePasse fermer={() => setGeste(null)} fait={(n) => fait(maj(selon(n, `${K}.m.fait`)))} /> : null}
      {geste === 'code' && c ? <FenetreCode compte={c} fermer={() => setGeste(null)} fait={() => fait(phrase(`${K}.c.toast`))} /> : null}
      {geste === 'secours' && c ? <FenetreSecours compte={c} fermer={() => setGeste(null)} fait={() => fait(phrase(`${K}.s.toast`))} /> : null}
    </div>
  );
}
