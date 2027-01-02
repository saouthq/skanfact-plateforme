// Posé devant chaque fichier d'essais (vitest.config.ts) : une demande qui tient deux connexions à la base à la fois fait tomber l'essai qui l'a faite, même quand
// le code qui l'appelle avale l'erreur (docs/mise-en-ligne.md B13 ; serveur/base.ts, `vigie`).
import { afterEach, expect } from 'vitest';
import { vigie } from '../serveur/base.ts';

const vues: string[] = [];
vigie.deuxConnexions = (pile) => { vues.push(pile); };
afterEach(() => { expect(vues.splice(0), 'une demande tient deux connexions à la base à la fois').toEqual([]); });
