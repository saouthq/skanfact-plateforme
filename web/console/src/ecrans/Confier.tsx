// Confier une ligne à quelqu'un, de l'accueil comme de « À encaisser » (1.390.477) : à qui lit cette ligne, soi d'abord ; le visage dit à qui elle est. `garde` :
// une demande du support garde toujours quelqu'un. Seul dans l'équipe, rien ne se propose.
import { titre } from '../langue.ts';
import type { Role } from '../contexte.ts';
import { Icone, initiales, MenuLigne, type ActionLigne } from '../ui.tsx';

const J = 'console.ecran.jour';
export type AQuiConfier = { id: string; nom: string; role: Role };
export function Confier({ a, roles, equipe, moi, quoi, garde = false, confier }: { a: { id: string; nom: string } | null; roles: readonly string[]; equipe: readonly AQuiConfier[]; moi: string; quoi: string; garde?: boolean;
  confier: (membre: string | null) => void }) {
  if (equipe.length < 2) return null;
  const teinte = `c-au-visage c-au-teinte-${Math.max(0, a ? equipe.findIndex((m) => m.id === a.id) : 0) % 5}`;
  const actions: ActionLigne[] = [
    ...equipe.filter((m) => roles.includes(m.role) && m.id !== a?.id).sort((x, y) => Number(y.id === moi) - Number(x.id === moi))
      .map((m) => ({ titre: m.id === moi ? titre(`${J}.a_moi`) : m.nom, nomPropre: m.id !== moi, sous: titre(`console.ecran.role.${m.role}`), faire: () => confier(m.id) })),
    ...(a && !garde ? [{ icone: 'croix' as const, titre: titre(`${J}.a_personne`), trait: true, faire: () => confier(null) }] : []),
  ];
  return (
    <span className="c-au-qui">
      {actions.length ? (
        <MenuLigne actions={actions} classe="c-au-confier" bulle={a ? titre(`${J}.confiee_a`, { nom: a.nom }) : titre(`${J}.confier`)}
          etiquette={a ? titre(`${J}.confiee_a_etiquette`, { nom: a.nom, quoi }) : titre(`${J}.confier_etiquette`, { quoi })}
          bouton={a ? <span className={teinte} data-donnee>{initiales(a.nom)}</span> : <span className="c-au-visage c-au-sans"><Icone nom="personne" taille={14} /></span>} />
      ) : a ? <span className={teinte} title={a.nom} data-donnee>{initiales(a.nom)}</span> : null}
    </span>
  );
}
