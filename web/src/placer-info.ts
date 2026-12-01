// (1.390.196, issue 4 ENTREE-18) Où poser la bulle « i » : jamais sur la case qu'elle explique. Pure, testée sans
// navigateur (tests/v10/entree-1390-196.test.ts).
type Boite = { left: number; top: number; right: number; bottom: number; width: number };
// Où poser la bulle (pure, testée) : `r` le « i », `champ` la case qu'il explique (ou rien), `w`×`h` la bulle, `lw`×`lh`
// la fenêtre.
export function placerInfo(r: Boite, champ: Boite | null, w: number, h: number, lw: number, lh: number): { left: number; top: number } {
  const dans = (v: number, max: number) => Math.min(Math.max(8, v), Math.max(8, max));
  if (champ && lw - champ.right >= w + 20) return { left: champ.right + 12, top: dans(r.top - 10, lh - h - 8) };
  const left = dans(r.left + r.width / 2 - w / 2, lw - w - 8);
  const sous = (champ ? champ.bottom : r.bottom) + 8;
  if (sous + h <= lh - 8) return { left, top: sous };
  return { left, top: Math.max(8, r.top - h - 8) };
}
