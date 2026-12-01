// Les règles du compte que le serveur applique ET que l'écran annonce : un seul endroit, pour que
// les deux disent le même chiffre (règle du projet : deux écrans, un chiffre).
export const LONGUEUR_MINIMALE = 10;

// (1.390.187) Un mot de passe « évident » : un mot courant (français, tunisien, du métier) entouré de chiffres ou de
// signes, une suite ou une répétition de chiffres, une rangée du clavier. La liste de mots déjà volés est surtout
// anglaise : `motdepasse123` ou `Tunisie2026` y échappaient. Le serveur le refuse, l'écran le dit pendant la frappe —
// la même fonction des deux côtés.
const MOTS_COURANTS = new Set([
  'motdepasse', 'motdepass', 'mdp', 'password', 'passe', 'secret', 'azerty', 'qwerty', 'azertyuiop', 'qwertyuiop',
  'bonjour', 'salut', 'coucou', 'bienvenue', 'soleil', 'amour', 'jetaime', 'doudou', 'chouchou', 'loulou', 'princesse',
  'chocolat', 'football', 'liberte', 'tunisie', 'tunisia', 'tunis', 'sfax', 'sousse', 'bizerte', 'nabeul', 'monastir',
  'kairouan', 'gabes', 'djerba', 'hammamet', 'carthage', 'france', 'paris', 'esperance', 'etoile', 'clubafricain',
  'allah', 'bismillah', 'admin', 'administrateur', 'utilisateur', 'skanfact', 'facture', 'comptable', 'entreprise',
  'societe', 'cabinet', 'bienvenu', 'abcdef', 'abcdefgh',
]);
const RANGEES = ['azertyuiop', 'qwertyuiop', 'qsdfghjklm', 'asdfghjkl', 'wxcvbn', 'zxcvbnm', '1234567890', '0987654321'];
export function motDePasseEvident(motDePasse: string): boolean {
  const s = motDePasse.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (!s) return false;
  // Un motif répété (« aaaaaaaaaa », « 1212121212 », « abcabcabca ») : un bloc de quatre caractères au plus.
  for (let n = 1; n <= 4; n++) if (s.length > n && s === s.slice(0, n).repeat(Math.ceil(s.length / n)).slice(0, s.length)) return true;
  // Une suite de chiffres, montante ou descendante (« 1234567890 », « 9876543210 »).
  if (/^\d+$/.test(s)) {
    const pas = [...s].slice(1).map((c, i) => (Number(c) - Number(s[i]) + 10) % 10);
    if (pas.every((p) => p === 1) || pas.every((p) => p === 9)) return true;
  }
  // Une rangée du clavier, ou un mot courant, seulement entourés de chiffres ou de signes.
  const lettres = s.replace(/[^\p{L}]/gu, '');
  const autour = s.replace(/\p{L}+/u, '');
  if (lettres && /^[^\p{L}]*$/u.test(autour) && (MOTS_COURANTS.has(lettres) || RANGEES.some((r) => r.startsWith(lettres) && lettres.length >= 5))) return true;
  return false;
}
