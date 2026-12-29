// Reporter, d'une ligne de l'accueil comme d'une demande du support (1.390.476) : demain, dans trois jours, lundi, ou un jour à soi. Ce qui attend tout de
// suite se reporte à demain au plus ; `max` absent : ça ne se reporte pas, et rien n'est proposé.
import { useState } from 'react';
import { dire, phrase, titre } from '../langue.ts';
import { jourEtMois, jourProche, plusJours } from '../temps.ts';
import { Alerte, Bouton, Champ, Dialogue, maj, type ActionLigne } from '../ui.tsx';

const J = 'console.ecran.jour';

// `au` : le jour où elle est déjà reportée ; elle se remet alors dans la liste.
export function gestesDuReport({ aujourdhui, max, au, remettre, reporter, dater }: { aujourdhui: string; max: string | null; au: string | null; remettre: () => void; reporter: (jour: string) => void; dater: () => void }): ActionLigne[] {
  if (max === null) return [];
  const demain = plusJours(aujourdhui, 1), trois = plusJours(aujourdhui, 3), lundi = plusJours(aujourdhui, ((8 - new Date(`${aujourdhui}T00:00:00Z`).getUTCDay()) % 7) || 7);
  return [
    ...(au ? [{ icone: 'retour' as const, titre: titre(`${J}.remettre`), faire: remettre }] : []),
    ...[...new Set([demain, trois, lundi])].filter((x) => x <= max && x !== au).sort().map((x, i) => ({
      titre: maj(x === demain ? jourProche(x, aujourdhui) : x === trois ? dire('console.ecran.temps.dans', { n: 3 }) : dire(`${J}.lundi`)), sous: maj(jourEtMois(x)), donnee: true,
      faire: () => reporter(x), ...(au && i === 0 ? { trait: true } : {}) })),
    ...(max > demain ? [{ icone: 'calendrier' as const, titre: titre(`${J}.un_autre_jour`), trait: true, faire: dater }] : []),
  ];
}

export function ChoisirUnJour({ max, aujourdhui, fermer, choisir }: { max: string; aujourdhui: string; fermer: () => void; choisir: (au: string, mot: string) => void }) {
  const [au, setAu] = useState(plusJours(aujourdhui, 1));
  const [mot, setMot] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const faire = () => {
    if (!(au > aujourdhui && au <= max)) { setRefus(phrase(`${J}.date_refus`, { max: jourProche(max, aujourdhui) })); setN((x) => x + 1); return; }
    choisir(au, mot.trim());
  };
  return (
    <Dialogue titre={titre(`${J}.date_titre`)} fermer={fermer}
      pied={<><Bouton ferme onClick={fermer}>{titre('console.ecran.annuler')}</Bouton><Bouton ton="principal" onClick={faire}>{titre(`${J}.reporter`)}</Bouton></>}>
      <Champ libelle={titre(`${J}.date_jour`)} type="date" valeur={au} changer={(v) => { setAu(v); setRefus(null); }} min={plusJours(aujourdhui, 1)} max={max} premier faute={!!refus} n={n} />
      <Champ libelle={titre(`${J}.date_mot`)} aide={phrase(`${J}.date_mot_aide`)} valeur={mot} changer={setMot} />
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}
