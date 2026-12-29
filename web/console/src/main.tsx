// La console de l'équipe SkanFact (docs/console.md) : une page à part de l'application, servie sous /console/, avec ses
// écrans, sa feuille de style et ses textes. Sa police, Inter, est celle de l'application et vient du serveur lui-même (la
// politique des écrans n'admet rien d'ailleurs). Le service des écrans de l'application ne la garde jamais pour le hors-ligne (sw.js).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './console.css';
import './textes.ts';
import { Console, themeChoisi } from './Console.tsx';

// Le thème choisi se pose avant le premier dessin : jamais un éclair de clair avant le sombre.
const choix = themeChoisi();
if (choix) document.documentElement.dataset.theme = choix;

// La molette ne change jamais un nombre (1.390.480) : sur la case qui a le curseur, le navigateur en changeait la valeur en faisant défiler la page. La même règle que
// l'application (web/public/plateforme/virgule.js) : la case rend le curseur, garde ce qui est écrit, et la page défile.
document.addEventListener('wheel', (e) => {
  const el = e.target;
  if (el instanceof HTMLInputElement && el.type === 'number' && el === document.activeElement) el.blur();
}, { capture: true, passive: true });

const racine = document.getElementById('console');
if (racine) createRoot(racine).render(<StrictMode><Console /></StrictMode>);
