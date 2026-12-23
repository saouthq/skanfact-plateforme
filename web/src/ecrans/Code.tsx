// Le code du téléphone, après le mot de passe (lot entrée, 06/10/2026 ; docs/entree.md) : une grande case où le curseur
// attend, et sous elle « Téléphone perdu ou changé ? », qui fait taper un code de secours à la place (le serveur prend
// l'un ou l'autre dans la même case ; l'écran dit seulement lequel il attend). Vu au parcours débutant : rien ne parlait
// du téléphone perdu, sauf dans la bulle « i ».
// Le code par SMS (0081, décision de Skander du 12/10/2026) : le numéro masqué, et un SMS qui n'est pas parti se dit
// (le fournisseur n'a pas pu, ou trop de SMS) avec ses deux sorties : le renvoyer, ou un code de secours.
import { useState } from 'react';
import { appeler, ErreurReseau, session } from '../api.ts';
import { Bouton } from '../composants/Bouton.tsx';
import { Carte } from '../composants/Carte.tsx';
import { Champ } from '../composants/Champ.tsx';
import { Dessin, type Venue } from '../composants/Entree.tsx';
import { refusDe, useGeste } from '../geste.ts';
import { phrase, titre } from '../langue.ts';
import { CodeCourriel, useDecompte } from './CodeCourriel.tsx';
import type { Defi } from './Connexion.tsx';

const rien = () => undefined;

export function Code({ defi, connecte, retour, corrige, venue }: { defi: Defi; connecte: () => void; retour: () => void; corrige?: (adresse: string) => void; venue?: Venue }) {
  // Le code reçu par e-mail a son écran (0076) ; une adresse corrigée se garde avec le défi.
  if (defi.methode === 'courriel') return <CodeCourriel defi={defi} connecte={connecte} retour={retour} corrige={corrige} venue={venue} />;
  return <CodeTelephone defi={defi} connecte={connecte} retour={retour} />;
}

function CodeTelephone({ defi, connecte, retour }: { defi: Exclude<Defi, { methode: 'courriel' }>; connecte: () => void; retour: () => void }) {
  const g = useGeste(rien);
  const [code, setCode] = useState('');
  const [secours, setSecours] = useState(false);
  const [envoi, setEnvoi] = useState(defi.methode === 'sms' ? defi.envoi : 'parti');
  const [renvoye, setRenvoye] = useState(false);
  const [perime, setPerime] = useState(false);
  const [restants, setRestants] = useState<number | null>(null);
  // (1.390.350) Le téléphone perdu, et les codes de secours avec : la question, puis « un lien est parti ».
  const [perdu, setPerdu] = useState<'question' | 'parti' | null>(null);
  const decompte = useDecompte();
  const sms = defi.methode === 'sms';

  const envoyer = () => g.geste(async () => {
    let r;
    try {
      r = await appeler<{ etat: string; jeton?: string; secoursRestants?: number }>('POST', '/connexion/code', { defi: defi.defi, code: code.replace(/\s/g, ''), posteDUnAutre: defi.posteDUnAutre });
    } catch (x) { g.refuser({ texte: phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'), champ: null }); return; }
    if (r.corps.etat === 'connecte' && r.corps.jeton) {
      session.ouvrir(r.corps.jeton, !defi.posteDUnAutre);
      // (1.390.32, issue 4 ENTREE-24) Entré par un code de secours : on dit combien il en reste avant d'ouvrir l'application
      // (un message passager ne survivrait pas à son chargement), et quoi faire quand c'est peu.
      if (typeof r.corps.secoursRestants === 'number') setRestants(r.corps.secoursRestants); else connecte();
    }
    // Un code faux tient au champ du code, même quand le serveur ne le nomme pas.
    // (ENTREE-10) Un défi périmé ne se répare pas en retapant : on recommence la connexion.
    else if ((r.corps as { perime?: boolean }).perime) { setPerime(true); g.refuser({ ...refusDe(r), champ: null }); }
    else g.refuser({ ...refusDe(r), champ: 'code' });
  });
  // « Renvoyer le SMS » : un nouveau code remplace l'ancien (30 secondes entre deux envois, cinq au plus).
  const renvoyer = () => g.geste(async () => {
    let r;
    try { r = await appeler('POST', '/connexion/code/renvoyer', { defi: defi.defi }); } catch (x) { g.refuser({ texte: phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'), champ: null }); return; }
    if (r.statut === 202) { setEnvoi('parti'); setRenvoye(true); setCode(''); decompte.repartir(); } else g.refuser({ ...refusDe(r), champ: null });
  });
  const demanderLien = () => g.geste(async () => {
    let r;
    try { r = await appeler('POST', '/connexion/code/perdu', { defi: defi.defi }); } catch (x) { g.refuser({ texte: phrase(x instanceof ErreurReseau ? 'ecran.erreur_reseau' : 'ecran.erreur_serveur'), champ: null }); return; }
    if (r.statut === 202) setPerdu('parti'); else g.refuser({ ...refusDe(r), champ: null });
  });
  // Ce que dit la carte d'un défi par SMS : le numéro où le code est parti, ou pourquoi il n'est pas parti.
  const sousSms = defi.methode !== 'sms' ? null : envoi === 'parti'
    ? <>{titre('ecran.code.sms_parti')} <b data-donnee className="ent-numero">{defi.telephone}</b>. {phrase('ecran.code.sms_valable')}</>
    : phrase(envoi === 'limite' ? 'ecran.code.sms_limite' : 'ecran.code.sms_rate');
  const renvoi = sms && !secours && envoi !== 'limite' ? (
    <span className="ent-renvoi"><span>{titre('ecran.courriel.rien_recu_court')}</span>
      <button type="button" className="ent-lien" disabled={decompte.reste > 0 || g.occupe} onClick={() => { void renvoyer(); }}>
        {decompte.reste > 0 ? titre('ecran.code.renvoyer_dans', { n: decompte.reste }) : titre('ecran.code.renvoyer')}
      </button>
      {renvoye ? <span className="ent-aide ok ent-renvoye" aria-live="polite"><Dessin id="coche" />{phrase('ecran.code.renvoye')}</span> : null}
    </span>
  ) : null;

  if (restants !== null) return (
    <Carte icone="cle" titre={titre('ecran.code.entre_secours')}
      sous={phrase(restants === 0 ? 'ecran.code.secours_aucun' : restants === 1 ? 'ecran.code.secours_reste_un' : 'ecran.code.secours_reste', { n: restants })}
      onSubmit={connecte} pied={<Bouton principal type="submit">{titre('ecran.code.continuer')}</Bouton>} />
  );

  // (1.390.350) Plus de téléphone, plus de codes de secours : un lien à l'adresse du compte, puis 48 heures pendant
  // lesquelles la personne et sa gérante peuvent tout arrêter. Le support ne retire jamais un code lui-même.
  if (perdu === 'parti') return (
    <Carte icone="enveloppe" titre={titre('ecran.perdu.parti_titre')} droite={<button type="button" className="ent-lien" onClick={retour}><Dessin id="retour" />{titre('ecran.code.retour')}</button>}
      pied={<Bouton principal onClick={retour}>{titre('ecran.code.retour')}</Bouton>}>
      <p className="ent-message" role="status" id="perdu-parti">{phrase('ecran.perdu.parti')}</p>
    </Carte>
  );
  if (perdu === 'question') return (
    <Carte icone="telephone" titre={titre('ecran.perdu.titre')} sous={phrase('ecran.perdu.sous')}
      droite={<button type="button" className="ent-lien" onClick={() => { setPerdu(null); g.effacer(); }}><Dessin id="retour" />{titre('ecran.perdu.revenir')}</button>}
      onSubmit={() => { void demanderLien(); }}
      pied={<Bouton principal type="submit" occupe={g.occupe}>{titre('ecran.perdu.bouton')}</Bouton>}>
      <ol className="ent-perdu" id="perdu-etapes">
        <li>{phrase('ecran.perdu.etape1')}</li><li>{phrase('ecran.perdu.etape2')}</li><li>{phrase('ecran.perdu.etape3')}</li>
      </ol>
    </Carte>
  );

  return (
    <Carte icone={secours ? 'cle' : 'telephone'} titre={titre(secours ? 'ecran.code.titre_secours' : 'ecran.code.titre')}
      sous={secours ? phrase('ecran.code.sous_secours') : sousSms ?? phrase('ecran.code.application')}
      droite={<button type="button" className="ent-lien" onClick={retour}><Dessin id="retour" />{titre('ecran.code.retour')}</button>}
      onSubmit={() => { if (perime) retour(); else void envoyer(); }}
      pied={perime ? <Bouton principal type="submit">{titre('ecran.code.recommencer')}</Bouton> : <Bouton principal type="submit" occupe={g.occupe}>{titre('ecran.code.bouton')}</Bouton>}
      aide={<>
        {renvoi}
        <b>{titre(secours ? 'ecran.code.retrouve' : 'ecran.code.perdu')}</b>
        <button type="button" id="code-perdu" className="ent-lien" onClick={() => { setSecours(!secours); setCode(''); g.effacer(); }}>{titre(secours ? 'ecran.code.utiliser_telephone' : 'ecran.code.utiliser_secours')}</button>
        {secours ? <button type="button" id="code-tout-perdu" className="ent-lien" onClick={() => { setPerdu('question'); g.effacer(); }}>{titre('ecran.perdu.lien')}</button> : null}
      </>}>
      <Champ key={secours ? 'secours' : 'telephone'} classe={`ent-code${secours ? ' secours' : ''}`} libelle={titre(secours ? 'ecran.code.champ_secours' : sms ? 'ecran.code.sms_champ' : 'ecran.code.champ')}
        aide={phrase('ecran.code.champ_aide')} valeur={code} changer={setCode} autoComplete="one-time-code" inputMode={secours ? 'text' : 'numeric'} premier
        dessous={<span className="ent-aide">{phrase(secours ? 'ecran.code.secours_aide' : sms ? 'ecran.code.sms_dernier' : 'ecran.code.change')}</span>} {...g.sur('code')} />
    </Carte>
  );
}
