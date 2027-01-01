// Une organisation d'essai (0225, 0256, 0313) : la ranger avec les organisations de test, l'en sortir, et le dire sur sa fiche. Une seule fenêtre
// pour la liste des clients, la fiche d'un client et celle d'un cabinet (1.390.471).
import { useState } from 'react';
import { cite, dire, phrase, selon, titre } from '../langue.ts';
import { panneDe, refusDe, useApi, useConsole } from '../contexte.ts';
import { jourCourt, jourDe } from '../temps.ts';
import { Alerte, Bouton, Dialogue, maj, toast, Zone } from '../ui.tsx';

// Ranger une organisation d'essai avec les organisations de test, ou l'en sortir (0225) : la direction seule, avec son
// motif (le journal le garde). Rien ne s'écrit dans le dossier de l'entreprise ; elle sort des listes, et s'y remet.
// (0256) Un cabinet d'essai se range de même ; une entreprise d'essai qui a émis, quand la direction coche que ses pièces
// étaient des essais (l'avertissement se lit avant le geste).
// (0329) Un compte sans entreprise, créé pour essayer, se range de même.
// `tenus` : les dossiers qu'un cabinet tient encore dans la liste ; ils se rangent avec lui, quand la direction dit que ce sont aussi des essais.
export type ARanger = { id: string; nom: string; sorte?: 'entreprise' | 'cabinet' | 'compte'; pieces?: number; tenus?: number };
export function RangerTest({ client, remettre, fermer, fait }: { client: ARanger; remettre: boolean; fermer: () => void; fait: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const cabinet = client.sorte === 'cabinet', compte = client.sorte === 'compte', suite = remettre && compte ? '_compte' : '';
  // La liste peut dater d'une minute : si le serveur répond qu'elle a émis, l'avertissement et sa case apparaissent alors.
  const [emise, setEmise] = useState(!remettre && !cabinet && !compte && (client.pieces ?? 0) > 0);
  const [confirme, setConfirme] = useState(false);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const tenus = !remettre && cabinet ? client.tenus ?? 0 : 0;
  const envoyer = () => {
    if (emise && !confirme) { setRefus(phrase('console.ecran.clients.te.emise_refus')); return; }
    if (tenus && !confirme) { setRefus(phrase('console.ecran.clients.te.tenus_refus')); return; }
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', `/console/${cabinet ? 'cabinets' : compte ? 'comptes' : 'entreprises'}/${client.id}/test`,
          { motif: motif.trim(), remettre, ...(emise ? { memeEmise: true } : {}), ...(tenus ? { avecDossiers: true } : {}) });
        if (!r) return;
        if (r.statut === 200) { toast(phrase(remettre ? `console.ecran.clients.te.remise${suite}` : 'console.ecran.clients.te.rangee', { nom: client.nom })); fait(); return; }
        const dit = refusDe(r);
        if (!remettre && !cabinet && !emise && /confirme que c.étaient des essais/.test(dit)) { setEmise(true); setRefus(null); return; }
        setRefus(dit);
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(remettre ? `console.ecran.clients.te.titre_remettre${suite}` : 'console.ecran.clients.te.titre', { nom: client.nom })} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" occupe={occupe} onClick={envoyer}>{titre(remettre ? 'console.ecran.clients.te.bouton_remettre' : 'console.ecran.clients.te.bouton')}</Bouton>
      </>}>
      <p>{phrase(remettre ? `console.ecran.clients.te.explique_remettre${suite}` : cabinet ? 'console.ecran.clients.te.explique_cabinet' : compte ? 'console.ecran.clients.te.explique_compte' : 'console.ecran.clients.te.explique')}</p>
      {emise ? <>
        <Alerte ton="attention">{phrase('console.ecran.clients.te.emise')}</Alerte>
        <label className="c-pose-garde">
          <input type="checkbox" checked={confirme} onChange={(e) => { setConfirme(e.target.checked); if (e.target.checked) setRefus(null); }} />
          <span>{phrase('console.ecran.clients.te.emise_case')}</span>
        </label>
      </> : null}
      {tenus ? (
        <label className="c-pose-garde">
          <input type="checkbox" checked={confirme} onChange={(e) => { setConfirme(e.target.checked); if (e.target.checked) setRefus(null); }} />
          <span>{maj(`${selon(tenus, 'console.ecran.clients.te.tenus_case')}.`)}</span>
        </label>
      ) : null}
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(remettre ? 'console.ecran.clients.te.motif_aide_remettre' : 'console.ecran.clients.te.motif_aide')} valeur={motif} changer={setMotif} premier faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}

// Rangée avec les tests, sa fiche le dit en tête : depuis quand, par qui, pourquoi, et ce que ça change. Sinon la fiche d'un essai se lisait comme celle
// d'un client, facture à venir comprise.
export type Rangee = { motif: string; le: string; par: string | null };
export function NoteEssai({ test, cabinet = false, remettre }: { test: Rangee; cabinet?: boolean; remettre: (() => void) | null }) {
  return (
    <Alerte ton="info">
      <span>{phrase(cabinet ? 'console.ecran.clients.te.note_cabinet' : 'console.ecran.clients.te.note', { le: jourCourt(jourDe(test.le)), par: test.par ?? '—' })} <span className="c-sous" data-donnee>{cite(test.motif)}</span></span>
      {remettre ? <span><Bouton petit onClick={remettre}>{titre('console.ecran.clients.te.bouton_remettre')}</Bouton></span> : null}
    </Alerte>
  );
}
