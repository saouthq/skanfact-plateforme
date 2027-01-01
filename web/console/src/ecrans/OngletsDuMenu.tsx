// Les pages d'une rubrique, en une rangée (1.390.494) : sur un ordinateur, elles sont dans le menu ; au téléphone et sur une tablette, où il est
// refermé, la rangée reste sous le titre. Elle se lit dans le menu lui-même (adresses.ts) : une page qui change de rubrique change de rangée.
import { useEffect, useRef } from 'react';
import { menuDe } from '../adresses.ts';
import { nomDuLieu } from '../Cadre.tsx';
import { useConsole } from '../contexte.ts';
import { titre } from '../langue.ts';
import { entier } from '../nombres.ts';

// La rangée défile : un nombre qui arrive élargit un onglet, et poussait hors de l'écran celui où l'on est. `quand` : ce qui a pu l'élargir.
export function useOngletVisible(quand: string) {
  const rangee = useRef<HTMLElement>(null);
  useEffect(() => {
    const r = rangee.current, ici = r?.querySelector<HTMLElement>('[aria-current="page"]');
    if (r && ici) r.scrollLeft = ici.offsetLeft - r.offsetLeft - (r.clientWidth - ici.offsetWidth) / 2;
  }, [quand]);
  return rangee;
}

// `comptes` : ce que chaque page a à dire (des règles à relire, un message affiché), comme dans le menu.
export function OngletsDuMenu({ ici, comptes = {} }: { ici: string; comptes?: Record<string, { n: number; dit: string } | undefined> }) {
  const { moi } = useConsole();
  const rangee = useOngletVisible(`${ici} ${Object.values(comptes).map((c) => c?.n ?? 0).join(' ')}`);
  const rubrique = menuDe(moi.role).find((r) => r.lieux.some((l) => l.cle === ici));
  if (!rubrique || rubrique.lieux.length < 2) return null;
  return (
    <nav ref={rangee} className="c-onglets c-onglets-du-menu" aria-label={titre(`console.ecran.nav.r.${rubrique.cle}`)}>
      {rubrique.lieux.map((l) => {
        const c = comptes[l.cle];
        return (
          <a key={l.cle} href={l.href} aria-current={l.cle === ici ? 'page' : undefined}>{nomDuLieu(l, moi.role)}
            {c?.n ? <><span className="c-onglet-n" aria-hidden="true">{entier(c.n)}</span><span className="c-cache">{c.dit}</span></> : null}</a>
        );
      })}
    </nav>
  );
}
