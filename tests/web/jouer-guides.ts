// (1.390.389) Un guide joué au doigt, du début à la fin, sur un téléphone de 390 × 664 points. Chaque étape dit le geste d'essai
// qui la fait (`essai: { clic | taper | combo | choisir }`, modules/socle/visites) : on le fait vraiment, d'un toucher à
// l'endroit de la cible. À chaque étape on mesure ce qu'une personne verrait : la bulle est dans l'écran, elle ne couvre ni
// ce qu'elle demande de toucher, ni un bouton qu'elle nomme, ni la case où l'on écrit ; le doigt posé sur la cible la touche ;
// le geste fait avance le guide. Chaque manque est nommé, avec sa photo.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { IPHONE, net, PHOTOS, type monterTelephone } from './outils-telephone.ts';

type Rect = { t: number; b: number; l: number; r: number };
export type Etat = {
  id: string; index: number; fin: boolean; perdu: boolean; titre: string; sur: string; faire: boolean; mode: string; essai: { clic?: boolean; taper?: string; combo?: number; choisir?: string };
  court: boolean; cachee: boolean; attend: boolean; bulle: Rect; cible: Rect | null; touchee: boolean; nommes: { nom: string; r: Rect }[]; absents: string[]; sous: boolean; active: Rect | null; prete: boolean; texte: string;
};
type Moteur = {
  enCours: () => { id: string; index: number; fin: boolean; perdu: boolean } | null;
  etapeCourante: () => { cible?: unknown; zone?: unknown; titre?: string; faire?: string; essai?: Etat['essai'] } | null;
  resoudre: (c: unknown) => HTMLElement | null; estFaire: (e: unknown) => boolean; normNom: (t: string) => string; libelleDe: (e: Element) => string; visible: (e: Element) => boolean;
};

export const lireEtape = (p: Page): Promise<Etat | null> => p.evaluate(() => {
  const V = (window as unknown as { Visite?: Moteur }).Visite, c = V?.enCours(), b = document.querySelector('#visite-bulle') as HTMLElement | null;
  if (!V || !c || !b) return null;
  const e = c.fin ? null : V.etapeCourante(), el = e ? V.resoudre(e.cible) : null;
  const rect = (x: Element) => { const q = x.getBoundingClientRect(); return { t: q.top, b: q.bottom, l: q.left, r: q.right }; };
  const dans = (el && el.matches('input[type=checkbox], input[type=radio]') && el.closest('label')) || el;
  const r = dans ? rect(dans) : null;
  const dessous = r ? document.elementFromPoint((Math.max(0, r.l) + Math.min(document.documentElement.clientWidth, r.r)) / 2, (Math.max(0, r.t) + Math.min(innerHeight, r.b)) / 2) : null;
  const nommes: { nom: string; r: { t: number; b: number; l: number; r: number } }[] = [];
  const boutons = [...document.querySelectorAll('button, a[href], [role=button], [role=tab], .combo-btn, select, summary')].filter((x) => V.visible(x) && !x.closest('#visite-bulle'));
  for (const n of b.querySelectorAll('.vb-nomme')) {
    if (!n.getClientRects().length) continue;
    const cle = V.normNom((n.textContent ?? '').replace(/[«»]/g, ''));
    const x = boutons.find((y) => [V.normNom(V.libelleDe(y)), V.normNom(y.textContent ?? '')].includes(cle));
    if (x) nommes.push({ nom: cle, r: rect(x) });
  }
  // Un bouton que la consigne nomme et que l'écran ne porte nulle part : le mot n'est pas le bon.
  const partout = V.normNom([...document.body.children].filter((x) => !/^visite-/.test(x.id)).map((x) => (x as HTMLElement).innerText ?? '').join(' ')) + boutons.map((x) => V.normNom(x.getAttribute('aria-label') ?? '')).join(' ');
  const absents = [...b.querySelectorAll('.vb-action .vb-nomme')].map((n) => V.normNom((n.textContent ?? '').replace(/[«»]/g, ''))).filter((n) => n.length > 1 && !partout.includes(n));
  const qb = b.getBoundingClientRect(), surElle = document.elementFromPoint(qb.left + qb.width / 2, qb.top + 24);
  const a = document.activeElement;
  const suivant = b.querySelector('.vb-suiv') as HTMLButtonElement | null;
  return {
    id: c.id, index: c.index, fin: c.fin, perdu: c.perdu, titre: (b.querySelector('#visite-titre')?.textContent ?? '').trim(), sur: (b.querySelector('.vb-sur')?.textContent ?? '').trim(),
    faire: !!e && V.estFaire(e), mode: e?.faire ?? '', essai: e?.essai ?? {}, court: b.classList.contains('court'), cachee: getComputedStyle(b).visibility === 'hidden', attend: b.classList.contains('vb-attend') || (!!e?.cible && !el && !c.perdu),
    bulle: rect(b), cible: r, touchee: !!dessous && !!dans && (dans === dessous || dans.contains(dessous) || dessous.contains(dans)), nommes, absents, sous: !!surElle && !b.contains(surElle),
    active: a && a.matches('input:not([type=checkbox]):not([type=radio]), textarea') && !b.contains(a) && a.getClientRects().length ? rect(a) : null,
    prete: !!suivant && !suivant.disabled, texte: (b.textContent ?? '').replace(/\s+/g, ' ').trim(),
  };
});

const coupe = (a: Rect, b: Rect, jeu = 1) => a.t < b.b - jeu && a.b > b.t + jeu && a.l < b.r - jeu && a.r > b.l + jeu;

// L'étape posée : la même, au même endroit, deux fois de suite (la page a fini de défiler, la bulle de glisser). Une étape facultative qui attend encore sa
// zone n'est pas posée : elle va se montrer ou se passer toute seule (sur une machine chargée, l'essai cherchait « Suivant » dans une étape déjà passée). Ni une
// étape dont l'endroit manque à l'écran : elle le trouve, ou elle dit « On s'est perdus de vue », ce que lit celui qui prend le temps de lire (31/12/2026).
export async function etapePosee(p: Page): Promise<Etat | null> {
  let avant = '';
  for (let i = 0; i < 40; i++) {
    const e = await lireEtape(p);
    const cle = JSON.stringify([e?.index, e?.fin, e?.titre, e?.bulle, e?.cible, e?.cachee]);
    if (cle === avant && !e?.attend && (!e?.cachee || i > 8)) return e;
    avant = cle;
    await p.waitForTimeout(170);
  }
  return lireEtape(p);
}

// `id` : le guide, lancé de « Me guider » ; `id@facture` : lancé par « Guide-moi », depuis une facture émise. `saisie` : ce
// qu'on tape à une étape qui ne dit pas quoi (un code que seul le comptable connaît).
export async function jouerGuide(p: Page, id: string, { max = 45, photos = false, saisie = '' } = {}) {
  const manques: string[] = [], etapes: string[] = [];
  const dire = async (quoi: string, e: Etat | null) => {
    manques.push(`${id} · ${e?.sur ?? ''} · ${e?.titre ?? ''} : ${quoi}`);
    await p.screenshot({ path: path.join(PHOTOS, `essai4-guide-${id}-${e?.index ?? 'x'}.png`) });
  };
  const [guide, lieu] = id.split('@');
  await p.evaluate(() => { location.hash = '#/guide'; });
  const carte = p.locator(`#view [data-visite="${guide}"]`).first();
  await carte.waitFor({ timeout: 15_000 });
  if (await carte.isDisabled()) return { manques: [`${id} : éteint dans « Me guider »`], etapes, fin: false };
  if (lieu) {
    const titre = await p.evaluate((g) => {
      const w = window as unknown as { __data: { documents: { id: string; type: string; number?: string; status: string }[] }; SkanVisites: { parcours: (c: unknown) => { id: string; titre: string }[] } };
      location.hash = `#/doc/${w.__data.documents.find((d) => d.type === 'facture' && d.number && d.status === 'envoyée')?.id ?? ''}`;
      return w.SkanVisites.parcours({ data: () => w.__data }).find((v) => v.id === g)?.titre ?? '';
    }, guide);
    await p.locator('#ed-geste').waitFor({ timeout: 15_000 });
    await p.locator('#guide-moi').tap();
    await p.locator('.guide-menu').getByText(titre, { exact: true }).tap();
  } else {
    await carte.scrollIntoViewIfNeeded();
    await carte.tap();
  }
  await p.waitForTimeout(500);
  let tours = 0;
  for (; tours < max; tours++) {
    const e = await etapePosee(p);
    if (!e || e.fin) return { manques, etapes, fin: !!e };
    etapes.push(`${e.sur} — ${e.titre}`);
    if (photos) await p.waitForTimeout(500); // l'anneau a fini de glisser
    if (photos) await p.screenshot({ path: path.join(PHOTOS, `essai4-guide-${id}-${String(e.index).padStart(2, '0')}.png`) });
    if (e.perdu) { await dire('la bulle dit qu\'elle a perdu l\'endroit', e); await p.locator('#visite-bulle [data-v=passer]').tap({ timeout: 4_000 }).catch(() => undefined); await p.waitForTimeout(300); continue; }
    if (e.cachee) await dire('la bulle s\'est effacée', e);
    if (!e.cachee && e.sous) await dire('la bulle est sous autre chose', e);
    // L'anneau, une fois posé, entoure ce que la bulle demande de toucher.
    if (e.faire && e.cible && e.cible.b - e.cible.t < 260) {
      const autour = () => p.evaluate((c: Rect) => { const q = document.querySelector('#visite-anneau')?.getBoundingClientRect(); return !!q && q.top <= c.t + 6 && q.bottom >= c.b - 6 && q.left <= c.l + 6 && q.right >= c.r - 6; }, e.cible as Rect);
      let pose = false;
      for (let i = 0; i < 12 && !(pose = await autour()); i++) await p.waitForTimeout(100);
      if (!pose) await dire('l\'anneau n\'entoure pas ce qu\'il faut toucher', e);
    }
    if (e.absents.length) await dire(`la consigne nomme « ${e.absents.join(' », « ')} », que l'écran ne porte pas`, e);
    const ecran = p.viewportSize() ?? { width: 390, height: 664 };
    if (e.bulle.t < 0 || e.bulle.b > ecran.height + 1 || e.bulle.l < 0 || e.bulle.r > ecran.width + 1) await dire('la bulle sort de l\'écran', e);
    if (e.faire && e.cible && coupe(e.bulle, e.cible) && e.cible.b - e.cible.t < 260) await dire('la bulle couvre ce qu\'elle demande de toucher', e);
    if (e.faire && e.cible && (e.cible.t < 0 || e.cible.b > ecran.height) && e.cible.b - e.cible.t < 260) await dire('la cible est hors de l\'écran', e);
    if (e.faire && e.cible && !e.touchee) await dire('un doigt sur la cible touche autre chose', e);
    if (e.active && coupe(e.bulle, e.active, 3)) await dire('la bulle couvre la case où l\'on écrit', e);
    for (const n of e.nommes) if (coupe(e.bulle, n.r, 3) && n.r.b > 0 && n.r.t < ecran.height) await dire(`la bulle couvre « ${n.nom} », qu'elle nomme`, e);
    if (!e.cible && e.faire) await dire('rien à toucher : la cible n\'est pas à l\'écran', e);

    // Le geste, au doigt.
    const avance = async (ms: number) => { for (let i = 0; i < ms / 120; i++) { const f = await lireEtape(p); if (!f || f.fin || f.index !== e.index) return true; await p.waitForTimeout(120); } return false; };
    const toucher = async (r: Rect) => { await p.touchscreen.tap((Math.max(0, r.l) + Math.min(ecran.width, r.r)) / 2, (Math.max(0, r.t) + Math.min(ecran.height, r.b)) / 2); };
    if (!e.faire) { await p.locator('#visite-bulle [data-v=suiv]').first().tap({ timeout: 4_000 }).catch(() => undefined); if (!await avance(4_000)) { await dire('« Suivant » ne mène nulle part', e); await p.evaluate(() => (window as unknown as { Visite: { suivant: () => void } }).Visite.suivant()); } continue; }
    if (e.cible) {
      if (e.essai.choisir) {
        await p.evaluate((quoi) => {
          const V = (window as unknown as { Visite: Moteur }).Visite, x = V.resoudre(V.etapeCourante()?.cible) as HTMLElement;
          const s = (x.matches('select') ? x : x.querySelector('select')) as HTMLSelectElement;
          s.value = quoi === 'premier' ? [...s.options].find((o) => o.value && !o.disabled && !o.hidden)?.value ?? '' : quoi; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
        }, e.essai.choisir);
      } else {
        await toucher(e.cible);
        const mots = e.essai.taper ?? (e.mode === 'valeur' && e.essai.combo === undefined ? saisie : '');
        if (mots) {
          await p.waitForTimeout(250);
          await p.evaluate(() => { const a = document.activeElement as HTMLInputElement | null; if (a && 'select' in a) a.select(); });
          await p.keyboard.type(mots, { delay: 8 });
        } else if (e.essai.combo !== undefined) {
          const option = p.locator('.combo-pop:visible [role=option]:not([aria-disabled=true]), .combo-pop:visible li[data-v], #ed-pq-liste [role=option][data-cl]').nth(0);
          await option.waitFor({ timeout: 3_000 }).catch(() => undefined);
          await p.waitForTimeout(400);
          const b = await lireEtape(p), o = await option.boundingBox().catch(() => null);
          if (b && o && !b.cachee && coupe(b.bulle, { t: o.y, b: o.y + o.height, l: o.x, r: o.x + o.width }, 3)) await dire('la bulle couvre la liste ouverte', b);
          await option.tap({ timeout: 3_000 }).catch(() => undefined);
        }
      }
    }
    // Un toucher peut n'ouvrir que la feuille où se fait le geste (« + », puis « Devis ») : on touche alors ce que l'étape éclaire.
    for (let k = 0; k < 4 && !await avance(1_300); k++) {
      const f = await etapePosee(p);
      if (!f || f.fin || f.index !== e.index) break;
      if (f.mode === 'valeur' && f.prete) { await p.locator('#visite-bulle [data-v=suiv]').tap({ timeout: 2_000 }).catch(() => undefined); continue; }
      const oui = p.locator('.modal:visible .modal-actions .btn-primary, .modal:visible .modal-actions .btn-danger').last();
      if (f.texte.includes('La visite t\'attend') && await oui.count()) { await oui.tap({ timeout: 2_000 }).catch(() => undefined); continue; }
      const libre = p.locator('.t-feuille [data-tf-libre]');
      if (await libre.count()) { await libre.tap(); continue; }
      if (f.mode === 'clic' && f.cible) { if (f.touchee) await toucher(f.cible); }
    }
    const g = await lireEtape(p);
    if (g && !g.fin && g.index === e.index) {
      await dire(`le geste ne fait pas avancer (${net(g.texte).slice(0, 120)})`, g);
      if (!await p.locator('#visite-bulle [data-v=passer]').tap({ timeout: 2_000 }).then(() => true, () => false)) return { manques, etapes, fin: false };
      await p.waitForTimeout(300);
    }
  }
  manques.push(`${id} : pas fini après ${tours} étapes`);
  return { manques, etapes, fin: false };
}
// Le guide rangé, et chaque fenêtre refermée, avant le suivant.
export async function ranger(p: Page) {
  await p.evaluate(() => (window as unknown as { Visite: { quitter: () => void } }).Visite.quitter()).catch(() => undefined);
  await p.reload();
  await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
}

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const TICKET = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// Un comptable relié, et sa question sur une facture de l'exemple : « Répondre à mon comptable » n'existe pas sans elle.
async function uneQuestion(T: Outil, a: { jeton: string; ent: string }) {
  const { jeton } = await T.comptable(a);
  const objets = (await T.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as { collection: string; contenu: { type?: string; number?: string; date?: string } }[];
  const piece = objets.filter((o) => o.collection === 'documents' && o.contenu.type === 'facture' && o.contenu.number).map((o) => o.contenu).sort((x, y) => String(y.date).localeCompare(String(x.date)))[0];
  const q = await T.api('POST', `/entreprises/${a.ent}/compta/questions`, jeton, { periode: String(piece?.date).slice(0, 7), piece: String(piece?.number), compte: '411', objet: 'Montant', texte: 'Peux-tu confirmer le montant de cette facture ?', attendu: 'confirmation' });
  if (!q.id) throw new Error(`la question est refusée : ${String(q.motif)}`);
}

// Chaque lot est un téléphone et une entreprise à lui, en parallèle ; `vide` : une entreprise neuve au lieu de l'exemple ; `montre` : l'étape qu'un guide doit
// montrer en chemin (une visite qui ne trouve pas un endroit passe parfois à la suite sans rien dire).
// À la main : `GUIDES=achat,regler` n'en joue que quelques-uns, `GUIDES_PHOTOS=1` photographie chaque étape (`GUIDES_SOMBRE=1` : en sombre).
export async function jouerLots(T: Outil, lots: string[][], nom: string, { vide = [] as string[][], montre = {} as Record<string, string> } = {}) {
  const choisis = (process.env.GUIDES ?? '').split(',').filter(Boolean);
  const garder = (l: string[][]) => l.map((x) => x.filter((id) => !choisis.length || choisis.includes(id))).filter((x) => x.length);
  const tous: string[] = [], journal: Record<string, unknown> = {};
  await Promise.all([...garder(lots).map((l) => [l, true] as const), ...garder(vide).map((l) => [l, false] as const)].map(async ([lot, exemple]) => {
    const a = await T.artisan();
    if (exemple) {
      const r = await fetch(`${T.serveur.adresse}/v1/entreprises/${a.ent}/exemple`, { method: 'POST', headers: { authorization: `Bearer ${a.jeton}` } });
      if (!r.ok) throw new Error(`l'exemple ne se verse pas : ${r.status}`);
    }
    if (lot.includes('repondre-comptable')) await uneQuestion(T, a);
    const saisie = lot.includes('relier-comptable') ? (await T.comptable(a, false)).code : '';
    const { p, erreurs } = await T.ouvrir(a, '#/guide', IPHONE, { sombre: !!process.env.GUIDES_SOMBRE });
    p.on('filechooser', (f) => { void f.setFiles({ name: 'facture-steg.png', mimeType: 'image/png', buffer: TICKET }).catch(() => undefined); });
    for (const id of lot) {
      const debut = Date.now();
      // L'exemple a ses bulletins jusqu'au mois dernier : ceux de ce mois-ci s'établissent au début du suivant.
      if (id === 'bulletin') { const d = new Date(); await p.clock.install({ time: new Date(d.getFullYear(), d.getMonth() + 1, 3, 9) }); await ranger(p); }
      const x = await jouerGuide(p, id, { photos: !!process.env.GUIDES_PHOTOS, saisie: id === 'relier-comptable' ? saisie : '' }).catch(async (y: Error) => {
        await p.screenshot({ path: path.join(PHOTOS, `essai4-guide-${id}-casse.png`) }).catch(() => undefined);
        return { manques: [`${id} : ${y.message.slice(0, 200)}`], etapes: [] as string[], fin: false };
      });
      if (!x.fin) x.manques.push(`${id} : ne va pas au bout`);
      const dite = montre[id];
      if (dite && !x.etapes.some((y) => y.endsWith(`— ${dite}`))) x.manques.push(`${id} : « ${dite} » ne s'est pas montrée`);
      journal[id] = { ...x, secondes: Math.round((Date.now() - debut) / 1000) };
      tous.push(...x.manques);
      fs.writeFileSync(path.join(PHOTOS, `essai4-${nom}.json`), JSON.stringify(journal, null, 1));
      await ranger(p);
    }
    tous.push(...erreurs);
  }));
  return tous;
}
