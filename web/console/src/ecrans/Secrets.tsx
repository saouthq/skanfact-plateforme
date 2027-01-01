// Les secrets et leur échéance (0130 ; docs/console.md C53 ; serveur/console/secrets.ts), dans « Sécurité ». Le registre ne montre jamais la valeur d'un secret — il ne
// l'a pas : son nom, à quoi il sert, où il vit, quand il a été renouvelé, et son échéance (le jour où il expire, ou celui où son rythme le rappelle). Le plus pressé
// d'abord ; l'état se lit en mots et par sa forme. La direction et la technique notent un secret, son renouvellement, ou qu'on ne le suit plus ; toujours avec un motif.
import { useState } from 'react';
import { dire, phrase, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole } from '../contexte.ts';
import { entier } from '../nombres.ts';
import { unSecret, type Secret } from '../securite.ts';
import { jourCourt } from '../temps.ts';
import { Alerte, Bouton, Champ, Dialogue, maj, MenuLigne, toast, Zone } from '../ui.tsx';

const S = 'console.ecran.service.se.sc';

function useEnvoi(fait: () => void) {
  const api = useApi();
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const refuser = (texte: string, champ: string) => { setRefus(texte); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const envoyer = (chemin: string, corps: unknown, dit: string) => {
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', chemin, corps);
        if (!r) return;
        if (r.statut === 200 || r.statut === 201) { toast(dit); fait(); return; }
        setRefus(refusDe(r));
        if (typeof r.corps.champ === 'string') setFaute((f) => ({ champ: r.corps.champ as string, n: (f?.n ?? 0) + 1 }));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return { envoyer, refuser, refus, occupe, faute: (c: string) => faute?.champ === c, n: faute?.n ?? 0 };
}
function Qui() {
  const { moi } = useConsole();
  return <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>;
}
function Pied({ fermer, occupe, envoyer, bouton }: { fermer: () => void; occupe: boolean; envoyer: () => void; bouton: string }) {
  return <><Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton><Bouton ton="principal" occupe={occupe} onClick={envoyer}>{bouton}</Bouton></>;
}
const jourValide = (j: string) => /^\d{4}-\d{2}-\d{2}$/.test(j) && !Number.isNaN(new Date(`${j}T00:00:00Z`).getTime()) && new Date(`${j}T00:00:00Z`).toISOString().slice(0, 10) === j;

function FenetreNoter({ aujourdhui, fermer, fait }: { aujourdhui: string; fermer: () => void; fait: () => void }) {
  const e = useEnvoi(fait);
  const [nom, setNom] = useState('');
  const [role, setRole] = useState('');
  const [ou, setOu] = useState('');
  const [renouvele, setRenouvele] = useState(aujourdhui);
  const [expire, setExpire] = useState('');
  const [rythme, setRythme] = useState('');
  const [motif, setMotif] = useState('');
  const envoyer = () => {
    if (nom.trim().length < 3) { e.refuser(phrase(`${S}.n.nom_court`), 'nom'); return; }
    if (role.trim().length < 3) { e.refuser(phrase(`${S}.n.role_court`), 'role'); return; }
    if (ou.trim().length < 3) { e.refuser(phrase(`${S}.n.ou_court`), 'ou'); return; }
    if (!jourValide(renouvele)) { e.refuser(phrase(`${S}.n.jour`), 'renouveleLe'); return; }
    if (expire && !jourValide(expire)) { e.refuser(phrase(`${S}.n.jour`), 'expireLe'); return; }
    const r = rythme.trim() ? Number(rythme.trim()) : null;
    if (r !== null && (!Number.isInteger(r) || r < 1 || r > 3650)) { e.refuser(phrase(`${S}.n.rythme_faux`), 'rotationJours'); return; }
    if (motif.trim().length < 3) { e.refuser(phrase('console.ecran.geste.motif_court'), 'motif'); return; }
    e.envoyer('/console/service/secrets', { nom: nom.trim(), role: role.trim(), ou: ou.trim(), renouveleLe: renouvele, expireLe: expire || null, rotationJours: r, motif: motif.trim() },
      phrase(`${S}.n.fait`, { nom: nom.trim() }));
  };
  return (
    <Dialogue titre={titre(`${S}.n.titre`)} fermer={fermer} occupe={e.occupe} pied={<Pied fermer={fermer} occupe={e.occupe} envoyer={envoyer} bouton={titre(`${S}.n.bouton`)} />}>
      <Alerte ton="attention">{phrase(`${S}.jamais_valeur`)}</Alerte>
      <Champ libelle={titre(`${S}.n.nom`)} aide={phrase(`${S}.n.nom_aide`)} valeur={nom} changer={setNom} premier faute={e.faute('nom')} n={e.n} />
      <Champ libelle={titre(`${S}.n.role`)} aide={phrase(`${S}.n.role_aide`)} valeur={role} changer={setRole} faute={e.faute('role')} n={e.n} />
      <Champ libelle={titre(`${S}.n.ou`)} aide={phrase(`${S}.n.ou_aide`)} valeur={ou} changer={setOu} faute={e.faute('ou')} n={e.n} />
      <Champ libelle={titre(`${S}.n.renouvele`)} type="date" valeur={renouvele} changer={setRenouvele} max={aujourdhui} faute={e.faute('renouveleLe')} n={e.n} />
      <Champ libelle={titre(`${S}.n.expire`)} aide={phrase(`${S}.n.expire_aide`)} type="date" valeur={expire} changer={setExpire} faute={e.faute('expireLe')} n={e.n} />
      <Champ libelle={titre(`${S}.n.rythme`)} aide={phrase(`${S}.n.rythme_aide`)} valeur={rythme} changer={setRythme} inputMode="numeric" faute={e.faute('rotationJours')} n={e.n} />
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${S}.motif_aide`)} valeur={motif} changer={setMotif} faute={e.faute('motif')} n={e.n} />
      <Qui />
      {e.refus ? <Alerte ton="danger">{e.refus}</Alerte> : null}
    </Dialogue>
  );
}

function FenetreRenouvele({ s, aujourdhui, fermer, fait }: { s: Secret; aujourdhui: string; fermer: () => void; fait: () => void }) {
  const e = useEnvoi(fait);
  const [le, setLe] = useState(aujourdhui);
  const [expire, setExpire] = useState('');
  const [motif, setMotif] = useState('');
  const envoyer = () => {
    if (!jourValide(le)) { e.refuser(phrase(`${S}.n.jour`), 'le'); return; }
    if (expire && !jourValide(expire)) { e.refuser(phrase(`${S}.n.jour`), 'expireLe'); return; }
    if (motif.trim().length < 3) { e.refuser(phrase('console.ecran.geste.motif_court'), 'motif'); return; }
    e.envoyer(`/console/service/secrets/${s.id}/renouvele`, { le, expireLe: expire || null, motif: motif.trim() }, phrase(`${S}.r.fait`, { nom: s.nom }));
  };
  return (
    <Dialogue titre={titre(`${S}.r.titre`)} sous={s.nom} sousDonnee fermer={fermer} occupe={e.occupe}
      pied={<Pied fermer={fermer} occupe={e.occupe} envoyer={envoyer} bouton={titre(`${S}.r.bouton`)} />}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>
          <li>{phrase(`${S}.r.p1`, { le: jourCourt(s.renouveleLe) })}</li>
          <li>{phrase(s.rotationJours ? `${S}.r.p2_rythme` : `${S}.r.p2`, { n: s.rotationJours ?? 0 })}</li>
        </ul>
      </div>
      <Champ libelle={titre(`${S}.r.le`)} type="date" valeur={le} changer={setLe} max={aujourdhui} premier faute={e.faute('le')} n={e.n} />
      <Champ libelle={titre(`${S}.n.expire`)} aide={phrase(`${S}.r.expire_aide`)} type="date" valeur={expire} changer={setExpire} faute={e.faute('expireLe')} n={e.n} />
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${S}.motif_aide`)} valeur={motif} changer={setMotif} faute={e.faute('motif')} n={e.n} />
      <Qui />
      {e.refus ? <Alerte ton="danger">{e.refus}</Alerte> : null}
    </Dialogue>
  );
}

function FenetreRetirer({ s, fermer, fait }: { s: Secret; fermer: () => void; fait: () => void }) {
  const e = useEnvoi(fait);
  const [motif, setMotif] = useState('');
  const envoyer = () => {
    if (motif.trim().length < 3) { e.refuser(phrase('console.ecran.geste.motif_court'), 'motif'); return; }
    e.envoyer(`/console/service/secrets/${s.id}/retirer`, { motif: motif.trim() }, phrase(`${S}.x.fait`, { nom: s.nom }));
  };
  return (
    <Dialogue titre={titre(`${S}.x.titre`)} sous={s.nom} sousDonnee fermer={fermer} occupe={e.occupe}
      pied={<Pied fermer={fermer} occupe={e.occupe} envoyer={envoyer} bouton={titre(`${S}.x.bouton`)} />}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul><li>{phrase(`${S}.x.p1`)}</li><li>{phrase(`${S}.x.p2`)}</li></ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${S}.motif_aide`)} valeur={motif} changer={setMotif} premier faute={e.faute('motif')} n={e.n} />
      <Qui />
      {e.refus ? <Alerte ton="danger">{e.refus}</Alerte> : null}
    </Dialogue>
  );
}

export type GesteSecret = { sorte: 'noter' } | { sorte: 'renouvele'; s: Secret } | { sorte: 'retirer'; s: Secret };
export function FenetreDuSecret({ geste, aujourdhui, fermer, fait }: { geste: GesteSecret; aujourdhui: string; fermer: () => void; fait: () => void }) {
  if (geste.sorte === 'noter') return <FenetreNoter aujourdhui={aujourdhui} fermer={fermer} fait={fait} />;
  return geste.sorte === 'renouvele' ? <FenetreRenouvele s={geste.s} aujourdhui={aujourdhui} fermer={fermer} fait={fait} /> : <FenetreRetirer s={geste.s} fermer={fermer} fait={fait} />;
}

const PREMIERS = 8;
export function Secrets({ secrets, aujourdhui, faire }: { secrets: Secret[] | undefined; aujourdhui: string; faire: (g: GesteSecret) => void }) {
  const [tous, setTous] = useState(false);
  const l = secrets ?? [], plie = l.length > PREMIERS + 1, vus = plie && !tous ? l.slice(0, PREMIERS) : l;
  return (
    <section className="c-en-bloc c-se-secrets" aria-labelledby="se-secrets">
      <div className="c-en-tete"><h2 id="se-secrets">{titre(`${S}.titre`)}</h2><Bouton petit onClick={() => faire({ sorte: 'noter' })}>{titre(`${S}.noter`)}</Bouton></div>
      {vus.length ? (
        <ul>
          {vus.map((s) => {
            const x = unSecret(s, aujourdhui);
            return (
              <li key={s.id} className="c-se-secret" data-etat={s.etat}>
                <p className="c-se-passage-nom"><b data-donnee>{s.nom}</b><span data-donnee>{s.role}</span></p>
                <p><span data-donnee>{s.ou}</span><span>{x.renouvele}</span></p>
                <p><span><span className={`c-au-ou c-au-ou-${x.ton}`}>{x.dit}</span></span>{x.pourquoi ? <span>{x.pourquoi}</span> : null}</p>
                <MenuLigne etiquette={titre(`${S}.menu`, { nom: s.nom })} actions={[
                  { titre: titre(`${S}.renouvele`), sous: phrase(`${S}.renouvele_sous`), faire: () => faire({ sorte: 'renouvele', s }) },
                  { titre: titre(`${S}.retirer`), sous: phrase(`${S}.retirer_sous`), faire: () => faire({ sorte: 'retirer', s }), danger: true, trait: true },
                ]} />
              </li>
            );
          })}
        </ul>
      ) : <p className="c-se-note c-se-rien">{phrase(`${S}.aucun`)}</p>}
      {plie ? <p className="c-vs-suite"><button type="button" className="c-lien-bouton" aria-expanded={tous} onClick={() => setTous(!tous)}>{tous ? titre('console.ecran.service.tr.b.moins') : maj(dire('console.ecran.service.tr.b.autres', { n: entier(l.length - PREMIERS) }))}</button></p> : null}
    </section>
  );
}
