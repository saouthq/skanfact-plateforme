// L'horloge de l'essai, côté écran (1.390.225, serveur/horloge-essai.ts). Sur le serveur d'essai, les agents avancent le
// jour du serveur ; l'écran doit vivre le même jour, sinon il dirait « l'exercice n'est pas fini » quand le serveur a
// déjà passé l'année. Chargé juste après les registres, avant les écrans : il décale `Date` de la page du nombre de jours que le serveur
// annonce (gardé d'une ouverture à l'autre), et le dit en haut de l'écran. Si le serveur a avancé depuis, la page se
// recharge une fois au bon jour.
//
// Il ne demande l'horloge qu'au serveur d'essai (dev.…) ou quand un décalage est déjà gardé : la production ne la
// porte pas, et une page de production ne fait pas de requête pour rien.
(function () {
  const CLE = 'skanfact.horloge_jours';
  const JOUR = 86400000;
  const VraiDate = window.Date;
  /** @param {number} n */
  const poser = (n) => {
    const d = n * JOUR;
    /** @type {any} */
    const Decale = function (/** @type {any[]} */ ...a) {
      if (!new.target) return new VraiDate(VraiDate.now() + d).toString();
      return a.length ? new (/** @type {any} */ (VraiDate))(...a) : new VraiDate(VraiDate.now() + d);
    };
    Object.defineProperties(Decale, { prototype: { value: VraiDate.prototype }, now: { value: () => VraiDate.now() + d }, UTC: { value: VraiDate.UTC }, parse: { value: VraiDate.parse } });
    /** @type {any} */ (window).Date = Decale;
  };
  let garde = 0;
  try { garde = Number(localStorage.getItem(CLE)) || 0; } catch { /* sans stockage : pas de décalage gardé */ }
  if (garde > 0) poser(garde);
  const bandeau = (/** @type {string} */ jour) => {
    const b = document.createElement('div');
    b.id = 'horloge-essai';
    b.setAttribute('role', 'status');
    b.textContent = `Horloge de l'essai : nous sommes le ${jour.split('-').reverse().join('/')}`;
    // (1.390.228, essai C) Au téléphone, la pastille en haut cachait le nom de l'entreprise : elle se range debout contre
    // le bord droit, au milieu de l'écran, là où rien ne se lit.
    const etroit = window.matchMedia && window.matchMedia('(max-width: 700px)').matches;
    b.style.cssText = (etroit
      ? 'position:fixed;top:50%;right:0;transform:translateY(-50%);writing-mode:vertical-rl;padding:8px 1px;border-radius:6px 0 0 6px;font:600 9px/1.4 system-ui,sans-serif;'
      : 'position:fixed;top:2px;left:50%;transform:translateX(-50%);padding:0 10px;border-radius:9px;font:600 11px/1.6 system-ui,sans-serif;')
      + 'z-index:2147483000;pointer-events:none;background:#7a4b00;color:#fff;opacity:.88';
    const poserB = () => document.body.appendChild(b);
    if (document.body) poserB(); else document.addEventListener('DOMContentLoaded', poserB);
  };
  if (!/^dev\./.test(location.hostname) && !garde) {
    try { if (localStorage.getItem('skanfact.horloge_essai') !== '1') return; } catch { return; }
  }
  fetch('/v1/essai/horloge', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((h) => {
    const n = h && Number.isInteger(h.jours) && h.jours > 0 ? h.jours : 0;
    if (n !== garde) {
      let ecrit = false;
      try { if (n) localStorage.setItem(CLE, String(n)); else localStorage.removeItem(CLE); ecrit = (Number(localStorage.getItem(CLE)) || 0) === n; } catch { /* sans stockage */ }
      // Une page au mauvais jour se recharge une fois ; sans stockage (elle se rechargerait sans fin), elle se décale ici.
      if (ecrit) { location.reload(); return; }
      poser(n);
    }
    if (n) bandeau(String(h.jour));
  }).catch(() => { /* pas d'horloge : la page reste à l'heure */ });
})();
