// L'argent passé d'une caisse à l'autre (1.390.391 ; docs/caisse.md, « Le fond de l'ouverture entre dans la Trésorerie »). Un tiroir
// s'ouvre avec quarante dinars de plus, et le responsable dit qu'ils viennent de l'autre caisse. Un virement les dit, sauf si
// l'autre tiroir a été recompté depuis : ce comptage a déjà ramené son solde à ce qu'il contient, et le virement sortirait les
// mêmes quarante dinars une seconde fois.
//
// UNE règle, quel que soit l'ordre des gestes : un virement ne touche jamais un tiroir recompté depuis. Un tiroir se recompte deux
// fois par session, et chacun de ces comptages a pu voir l'argent :
//   - à son OUVERTURE : l'écart est dans un mouvement à préciser (`fond-<session>`). C'est le même argent : le virement le remplace,
//     ou le diminue quand les deux comptages diffèrent de quelques millimes ;
//   - à son Z : l'écart est passé au 658 (il manquait) ou au 758 (il y en avait trop). L'argent n'est pas perdu : le mouvement de
//     l'ouverture prend la même contrepartie, dans l'autre sens, et la fausse perte s'annule.

import type { Transaction } from '../base.ts';
import { compteDuTiroir } from './sortie.ts';

type Session = { id: string; avant: boolean; dejaFermee: boolean; fermee: boolean; dansLaFenetre: boolean; proche: boolean; ecart: string | null; pris: boolean };
export type FondADire = { cle: string; valeur: bigint; compris: string[] };
// Ce qu'il faut écrire : un virement (`marque` : le Z de l'autre caisse ne le compte pas), ou la contrepartie d'un Z ; et ce que
// devient l'ouverture de l'autre caisse qui portait le même argent (`reste` nul : elle est dite).
export type Issue = { virement: true; marque: boolean; autre?: { cle: string; reste: bigint } } | { virement: false; ecartDe: string | null };

// Moins d'un dinar d'écart entre les deux comptages : le même argent, compté à quelques pièces près.
const PRESQUE = 1;

export async function argentEntreCaisses(tx: Transaction, ent: string, o: {
  session: string; autre: string; montant: bigint; decimales: number;
  // Les ouvertures de l'autre caisse encore à préciser, avec ce que chacune a trouvé (en plus, positif ; en moins, négatif).
  aDire: (cles: string[]) => Promise<FondADire[]>;
  // Un virement déjà tapé dans la Trésorerie (sa clé), et les sessions encore ouvertes qui l'ont compté.
  tape?: string;
}): Promise<Issue> {
  const caisses = [];
  for (const k of (await tx.query('select id, compte_v10 from caisse.caisse where entreprise = $1', [ent])).rows as { id: string; compte_v10: string | null }[]) {
    if (await compteDuTiroir(tx, ent, k.compte_v10) === o.autre) caisses.push(k.id);
  }
  const simple: Issue = { virement: true, marque: false };
  if (!caisses.length) return simple;
  // Les sessions de l'autre caisse, situées par rapport à l'ouverture qu'on précise. La fenêtre : depuis le Z précédent du tiroir
  // qui s'ouvrait (avant lui, l'argent y aurait déjà été compté).
  const sessions = (await tx.query(`select s.id, s.ouverte_le <= x.ouverte_le avant, coalesce(s.fermee_le <= x.ouverte_le, false) "dejaFermee", s.fermee_le is not null fermee,
        coalesce(s.fermee_le <= x.ouverte_le, false) and s.fermee_le > coalesce((select max(p.fermee_le) from caisse.session p where p.caisse = x.caisse and p.fermee_le <= x.ouverte_le), '-infinity') "dansLaFenetre",
        abs(extract(epoch from s.ouverte_le - x.ouverte_le)) <= 7 * 86400 proche, s.ecart::text ecart,
        exists (select 1 from socle.dossier_v10 d where d.entreprise = $1 and d.collection = 'movements' and d.contenu->>'ecartDe' = s.id::text) pris
      from caisse.session s, caisse.session x
     where x.id = $2 and x.entreprise = $1 and s.entreprise = $1 and s.caisse = any($3::uuid[]) and s.id <> x.id
     order by abs(extract(epoch from s.ouverte_le - x.ouverte_le)), s.id`, [ent, o.session, caisses])).rows as Session[];
  // Ce que l'autre tiroir a perdu (négatif) ou reçu : l'inverse de ce que celui-ci a trouvé.
  const attendu = -o.montant;
  const fonds = new Map((await o.aDire(sessions.map((s) => `fond-${s.id}`))).filter((f) => !o.tape || !f.compris.includes(o.tape)).map((f) => [f.cle, f.valeur]));
  const valeurDe = (s: Session) => fonds.get(`fond-${s.id}`);
  const dite = (s: Session): Issue => ({ virement: true, marque: true, autre: { cle: `fond-${s.id}`, reste: (valeurDe(s) ?? 0n) - attendu } });

  // 1. Une ouverture de l'autre caisse a vu exactement cette somme, dans l'autre sens : le même argent.
  const jumelle = sessions.find((s) => s.proche && valeurDe(s) === attendu);
  if (jumelle) return dite(jumelle);
  // 2. Un Z de l'autre caisse, fait juste avant cette ouverture, l'a trouvé manquant (ou de trop), et rien ne l'a encore repris.
  const vue = sessions.find((s) => s.dansLaFenetre && !s.pris && s.ecart !== null && BigInt(s.ecart) === attendu);
  if (vue) return { virement: false, ecartDe: vue.id };
  // 3. L'autre caisse était ouverte à ce moment-là : comptée à quelques pièces près à son ouverture, c'est le même argent ; sinon il
  // en est sorti dans sa journée. Son Z le compte s'il reste à faire ; déjà fait, il l'a déjà vu partir.
  const alors = sessions.find((s) => s.avant && !s.dejaFermee);
  if (alors) {
    const v = valeurDe(alors), ecart = v === undefined ? null : v - attendu;
    if (ecart !== null && (v as bigint) < 0n === attendu < 0n && (ecart < 0n ? -ecart : ecart) < BigInt(PRESQUE) * 10n ** BigInt(o.decimales)) return dite(alors);
    return alors.fermee ? { virement: false, ecartDe: alors.id } : simple;
  }
  // 4. L'autre caisse était fermée : son ouverture suivante a compté sans cet argent. Encore à préciser, elle en rend sa part ; déjà
  // dite (autrement), elle ne bouge plus. Un virement déjà tapé, lui, a pu être compté par elle : on n'y touche pas.
  const suivante = sessions.filter((s) => !s.avant).at(0);
  if (!suivante || o.tape) return simple;
  return valeurDe(suivante) === undefined ? { virement: false, ecartDe: null } : dite(suivante);
}
