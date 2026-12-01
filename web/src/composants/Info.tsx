// La bulle « i » de la v10 (`button.i`, `#info-pop`) : un titre et son explication, posés par-dessus
// la page, sous le bouton (au-dessus s'il n'y a pas la place). Rien ne bouge dessous ; une seule
// bulle ouverte à la fois ; un clic ailleurs, Échap ou un changement de taille la ferme. La touche Tab ne s'y arrête
// pas : elle va d'un champ au suivant (recette du 20/10/2026 : arrêtée sur chaque « i », l'adresse se perdait et le mot
// de passe tombait en clair dans la case de l'e-mail) ; la bulle s'ouvre à la souris, au doigt ou au lecteur d'écran.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { titre as enTitre } from '../langue.ts';
import { placerInfo } from '../placer-info.ts';

let fermerLaBulleOuverte: (() => void) | null = null;


export function Info({ titre, texte }: { titre: string; texte: string }) {
  const [ouverte, setOuverte] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const bulle = useRef<HTMLDivElement>(null);

  // (1.390.196, issue 4 ENTREE-18) Jamais sur la case qu'elle explique : posée sous le « i », elle couvrait la saisie
  // (« Adresse e-mail — Celle avec laquelle tu as créé ton compte » sur la case de l'adresse). À côté du champ quand la
  // place y est (l'ordinateur), sinon sous le champ entier, sinon au-dessus du « i » ; jamais hors de l'écran.
  useLayoutEffect(() => {
    if (!ouverte || !bouton.current || !bulle.current) return;
    setPos(placerInfo(bouton.current.getBoundingClientRect(), bouton.current.closest('.field')?.getBoundingClientRect() ?? null,
      bulle.current.offsetWidth, bulle.current.offsetHeight, window.innerWidth, window.innerHeight));
  }, [ouverte]);

  useEffect(() => {
    if (!ouverte) return;
    const fermer = () => setOuverte(false);
    const ailleurs = (e: MouseEvent) => {
      if (!bulle.current?.contains(e.target as Node) && !bouton.current?.contains(e.target as Node)) fermer();
    };
    const echap = (e: KeyboardEvent) => { if (e.key === 'Escape') fermer(); };
    document.addEventListener('mousedown', ailleurs);
    document.addEventListener('keydown', echap);
    window.addEventListener('resize', fermer);
    return () => {
      document.removeEventListener('mousedown', ailleurs);
      document.removeEventListener('keydown', echap);
      window.removeEventListener('resize', fermer);
    };
  }, [ouverte]);

  const basculer = () => {
    if (ouverte) { setOuverte(false); return; }
    fermerLaBulleOuverte?.();
    fermerLaBulleOuverte = () => setOuverte(false);
    setPos(null);
    setOuverte(true);
  };

  return (
    <>
      <button ref={bouton} type="button" className="i" tabIndex={-1} aria-expanded={ouverte}
        aria-label={enTitre('ecran.explication', { sujet: titre })} title={enTitre('ecran.quest_ce')}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); basculer(); }}>i</button>
      {ouverte ? createPortal(
        <div id="info-pop" ref={bulle} role="dialog" aria-label={titre} style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}>
          <div className="ip-head">{titre}<button type="button" className="ip-close" aria-label={enTitre('ecran.fermer')} onClick={() => setOuverte(false)}><span data-donnee>✕</span></button></div>
          <div className="ip-body">{texte}</div>
        </div>, document.body) : null}
    </>
  );
}

// Un libellé suivi de sa bulle, sur une seule ligne (`.fl` de la v10).
export function Libelle({ texte, aide }: { texte: string; aide?: string | undefined }) {
  return aide ? <span className="fl">{texte} <Info titre={texte} texte={aide} /></span> : <span>{texte}</span>;
}

