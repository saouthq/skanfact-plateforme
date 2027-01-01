// La dernière ligne d'une fenêtre qui fait un geste (1.390.530) : qui le fait, avec quel rôle, et qu'il entre au journal de la console. Elle se lisait à trois
// endroits de la même fenêtre (sous le motif, dans « Ce qui va se passer », et en bas) ; elle ne s'écrit plus qu'ici, une fois, toujours au même endroit.

import { useConsole } from '../contexte.ts';
import { dire, phrase } from '../langue.ts';

export function ParQui() {
  const { moi } = useConsole();
  return <p className="c-al-qui">{phrase('console.ecran.service.al.geste.qui', { nom: moi.nom, role: dire(`console.ecran.role.${moi.role}`) })}</p>;
}
