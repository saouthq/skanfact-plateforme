// Exporter des clients dans un fichier pour un tableur (docs/console.md C32 ; 0110) : la liste telle qu'elle est filtrée, toutes ses pages, ou les seuls clients choisis
// (1.390.478). La direction seule, avec son motif.
import { useState } from 'react';
import { panneDe, refusDe, useApi, useConsole } from '../contexte.ts';
import { dire, phrase, selon, titre } from '../langue.ts';
import { telechargerCsv } from '../tableur.ts';
import { jourCourt, jourDe } from '../temps.ts';
import { Alerte, Bouton, Dialogue, maj, toast, Zone } from '../ui.tsx';

type LigneExport = {
  entreprise: string; matricule: string | null; organisation: string | null; typeOrganisation: string; cabinet: string | null; offre: string | null;
  periodicite: string | null; etat: string; echeance: string | null; parAnHt: string | null; attenduHt: string | null; pieces: number; membres: number;
  proprietaire: string | null; email: string | null; inscriteLe: string; derniereActivite: string | null;
};

// Le fichier de l'export (../tableur.ts) : une ligne par entreprise, les noms des colonnes au catalogue.
const C = 'console.ecran.clients.ex.col';
const COLONNES: [string, (l: LigneExport) => string | number | null][] = [
  ['entreprise', (l) => l.entreprise], ['matricule', (l) => l.matricule], ['organisation', (l) => l.organisation], ['cabinet', (l) => l.cabinet],
  ['offre', (l) => (l.offre ? titre(`console.ecran.clients.offre.${l.offre}`) : null)],
  ['periodicite', (l) => (l.periodicite ? dire(`console.ecran.clients.ex.periodicite.${l.periodicite}`) : null)],
  ['etat', (l) => titre(`console.ecran.etat.${l.etat === 'actif' || l.etat === 'essai' || l.etat === 'en_retard' || l.etat === 'lecture_seule' ? l.etat : 'hors'}`)],
  ['echeance', (l) => (l.echeance ? jourCourt(l.echeance) : null)], ['par_an', (l) => l.parAnHt?.replace('.', ',') ?? null],
  ['attendu', (l) => l.attenduHt?.replace('.', ',') ?? null], ['pieces', (l) => l.pieces], ['membres', (l) => l.membres],
  ['proprietaire', (l) => l.proprietaire], ['email', (l) => l.email], ['inscrite', (l) => jourCourt(l.inscriteLe)],
  ['vu', (l) => (l.derniereActivite ? jourCourt(jourDe(l.derniereActivite)) : null)],
];
const telecharger = (lignes: LigneExport[], jour: string) => telechargerCsv(`${dire('console.ecran.clients.ex.fichier')}-${jour}`, [COLONNES.map(([c]) => maj(dire(`${C}.${c}`))), ...lignes.map((l) => COLONNES.map(([, f]) => f(l)))]);

export function FenetreExport({ total, filtres, choisis, fermer }: { total: number; filtres: Record<string, string>; choisis?: readonly string[]; fermer: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const envoyer = () => {
    if (motif.trim().length < 3) { setRefus(phrase('console.ecran.geste.motif_court')); setFaute((n) => n + 1); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api('POST', '/console/entreprises/export', { motif: motif.trim(), ...(choisis ? { clients: choisis } : { filtres }) });
        if (!r) return;
        if (r.statut === 201) {
          const c = r.corps as { aujourdhui: string; lignes: LigneExport[] };
          telecharger(c.lignes, c.aujourdhui);
          toast(`${maj(selon(c.lignes.length, 'console.ecran.clients.ex.fait'))}.`);
          fermer();
          return;
        }
        setRefus(refusDe(r));
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(choisis ? 'console.ecran.clients.ex.titre_choisis' : 'console.ecran.clients.ex.titre')} sous={maj(selon(total, 'console.ecran.clients.resume_tout'))} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" icone="telecharger" occupe={occupe} onClick={envoyer}>{titre('console.ecran.clients.ex.bouton')}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{[choisis ? 'p1_choisis' : 'p1', 'p2', 'p3'].map((x) => <li key={x}>{phrase(`console.ecran.clients.ex.${x}`)}</li>)}</ul>
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase('console.ecran.clients.ex.motif_aide')} valeur={motif} changer={setMotif} premier faute={faute > 0} n={faute} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}
