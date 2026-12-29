// « Exporter pour le comptable » (POST /console/argent/export, serveur/console/comptable.ts ; 1.390.477) : les mois, le motif, et un classeur de cinq feuilles qui
// se télécharge sur cet ordinateur. Rien ne part ailleurs ; le journal garde le motif, les mois et le nombre de lignes.
import { useState } from 'react';
import { archive, fichiersDuClasseur } from '../classeur.ts';
import { feuillesDuComptable, nomDuFichier, type Tables } from '../comptable.ts';
import { panneDe, refusDe, useApi, useConsole } from '../contexte.ts';
import { dire, phrase, titre } from '../langue.ts';
import { moisVoisin } from '../mois.tsx';
import { moisEnMots, seul } from '../temps.ts';
import { Alerte, Bouton, Choix, Dialogue, maj, toast, Zone } from '../ui.tsx';

const X = 'console.ecran.en.x';

export function FenetreComptable({ aujourdhui, fermer }: { aujourdhui: string; fermer: () => void }) {
  const api = useApi();
  const { moi } = useConsole();
  const courant = aujourdhui.slice(0, 7), dernier = moisVoisin(courant, -1);
  // Le mois dernier d'abord : c'est un mois fini que le comptable attend.
  const [du, setDu] = useState(dernier), [au, setAu] = useState(dernier);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);
  const [faute, setFaute] = useState<{ champ: string; n: number } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const mois = Array.from({ length: 24 }, (_, i) => moisVoisin(courant, -i)).map((m) => ({ valeur: m, texte: seul(maj(moisEnMots(m))) }));
  const refuser = (champ: string, t: string) => { setRefus(t); setFaute((f) => ({ champ, n: (f?.n ?? 0) + 1 })); };
  const fauteDe = (champ: string) => ({ faute: faute?.champ === champ, n: faute?.champ === champ ? faute.n : 0 });
  const envoyer = () => {
    if (motif.trim().length < 3) { refuser('motif', phrase('console.ecran.geste.motif_court')); return; }
    void (async () => {
      setOccupe(true);
      try {
        const r = await api<{ tables: Tables }>('POST', '/console/argent/export', { du, au, motif: motif.trim() });
        if (!r) return;
        if (r.statut !== 201) { refuser(typeof r.corps.champ === 'string' ? r.corps.champ : 'motif', refusDe(r)); return; }
        const a = document.createElement('a'), octets = archive(fichiersDuClasseur(feuillesDuComptable(r.corps.tables)));
        a.href = URL.createObjectURL(new Blob([octets as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        a.download = nomDuFichier(du, au);
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
        toast(phrase(`${X}.fait`)); fermer();
      } catch (x) { setRefus(panneDe(x)); } finally { setOccupe(false); }
    })();
  };
  return (
    <Dialogue titre={titre(`${X}.titre`)} fermer={fermer} occupe={occupe}
      pied={<>
        <Bouton ferme onClick={fermer} desactive={occupe}>{titre('console.ecran.annuler')}</Bouton>
        <Bouton ton="principal" icone="telecharger" occupe={occupe} onClick={envoyer}>{titre(`${X}.bouton`)}</Bouton>
      </>}>
      <div className="c-al-ce-qui-va">
        <span className="c-champ-libelle">{titre('console.ecran.service.al.geste.ce_qui_va')}</span>
        <ul>{['p1', 'p2', 'p3'].map((p) => <li key={p}>{phrase(`${X}.${p}`)}</li>)}</ul>
      </div>
      <div className="c-en-deux">
        <Choix libelle={titre(`${X}.du`)} valeur={du} changer={(v) => { setDu(v); if (au < v) setAu(v); setRefus(null); }} options={mois} {...fauteDe('du')} />
        <Choix libelle={titre(`${X}.au`)} valeur={au} changer={(v) => { setAu(v); setRefus(null); }} options={mois.filter((m) => m.valeur >= du)} {...fauteDe('au')} />
      </div>
      <Zone libelle={titre('console.ecran.geste.motif')} aide={phrase(`${X}.motif_aide`)} valeur={motif} changer={(v) => { setMotif(v); setRefus(null); }} premier {...fauteDe('motif')} />
      <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>
      {refus ? <Alerte ton="danger">{refus}</Alerte> : null}
    </Dialogue>
  );
}
