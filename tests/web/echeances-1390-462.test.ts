// 1.390.462 — « Échéances » : ce qui est en retard, ce qui arrive, ce qui est déposé, ce qui te concerne, une ligne par déclaration. Avant, un
// tableau disait « Marquer déposée » à chaque ligne sans montant, le réglage était en bas de page, et quatre retards se notaient un par un.
import type { Locator, Page } from 'playwright-core';
import { expect, it } from 'vitest';
import { monterDossier } from './atelier-cabinet-client.ts';
import { monterStudio } from './atelier-mois.ts';
import { atelier, net, type Obj } from './atelier-ventes.ts';
import { jouerGuide } from './jouer-guides.ts';

const a = atelier('echeances');
const texte = async (p: Page, quoi: string) => net(await p.locator(quoi).innerText());
const textes = async (l: Locator) => (await l.allInnerTexts()).map(net);
// Une carte, ligne par ligne : le jour, le nom, ce qu'elle dit, son montant, son bouton.
const lignes = (p: Page, carte: string) => p.locator(`${carte} .ec-l`).evaluateAll((L) => L.map((l) => [...l.querySelectorAll('.ec-j, .tx b, .tx span, .m, .btn')].map((x) => (x.textContent ?? '').replace(/\s+/g, ' ').trim())));
const rangees = async (lire: () => Promise<Obj[]>, quoi: string) => (await lire()).filter((x) => x.collection === quoi).map((x) => x.contenu as Obj);
const verts = (p: Page) => textes(p.locator('#view .btn-primary').filter({ visible: true }));
const nombre = (t: string) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'));
const RETARDS = [['28sept.', 'Déclaration d\'août', 'en retard de 3 mois', '799,134', 'Préparer'], ['15oct.', 'CNSS du 3e trimestre', 'en retard de 2 mois', '2 142,135', 'Préparer'],
  ['28oct.', 'Déclaration de septembre', 'en retard de 2 mois', '1 090,034', 'Préparer'], ['28nov.', 'Déclaration d\'octobre', 'en retard d\'un mois', '1 141,229', 'Préparer']];
const JUILLET: [string, Obj][] = [['fiscalFilings', { id: 'tva@2026-08-28', at: Date.parse('2026-08-26T10:00:00+01:00') }], ['socialFilings', { id: 'cnss-2026-T2', filedAt: '2026-07-12', paidDate: '2026-07-12', amount: 100, label: 'Déclaration CNSS 2e trimestre 2026' }]];
// La page ouverte sur les Échéances, comme une personne : par son onglet.
async function echeances(p: Page, doigt = false) {
  const b = p.locator('#c-tabs [data-tab="calendrier"]');
  await (doigt ? b.tap() : b.click());
  await p.locator('#ec-page').waitFor({ timeout: 15_000 });
}

it('une ligne par déclaration : les retards d\'abord, leur somme, puis ce qui arrive ; les mêmes chiffres que « Le mois » et « À faire »', async () => {
  const e = await monterStudio(a, 'amel', { societe: { formeJuridique: 'morale' }, clos: '2026-07-31', objets: JUILLET }), { p, erreurs, cx } = await e.mois(), bandeau = await texte(p, '#cm-retard .tx b');
  expect(await textes(p.locator('#cm-arrive .cm-ec'))).toEqual(['Demain Déclaration de novembre', 'Demain Acompte sur l\'impôt 2026', '15 janv. CNSS du 4e trimestre', '28 janv. Déclaration de décembre']);
  await echeances(p);
  expect(await texte(p, '#c-phrase')).toBe('Quatre déclarations en retard, deux pour demain');
  expect(await lignes(p, '#ec-retard')).toEqual(RETARDS);
  expect(await texte(p, '#ec-retard .tard')).toBe('5 172,532 DT à verser');
  expect(Math.round(RETARDS.reduce((t, l) => t + nombre(String(l[3])), 0) * 1000) / 1000).toBe(5172.532);
  expect(bandeau).toBe('4 déclarations en retard, 5 172,532 DT à verser');
  expect(await textes(p.locator('#c-tabs [role=tab]'))).toEqual(['Le mois', 'Échéances 4', 'Livres', 'Immobilisations', 'Cabinet']);
  expect(await textes(p.locator('#ec-avenir .ec-mois'))).toEqual(['Demain, lundi 28 décembre', 'Janvier', 'Mars']);
  expect(await lignes(p, '#ec-avenir')).toEqual([['28déc.', 'Déclaration de novembre', 'TVA, timbres, impôt et taxes sur les salaires', '470,641', 'Préparer'],
    ['28déc.', 'Acompte sur l\'impôt 2026', 'le troisième et dernier ; seulement si tu as payé de l\'impôt l\'an dernier', '', 'C\'est payé'], ['15janv.', 'CNSS du 4e trimestre', 'se remplit jusqu\'au 31 décembre', '1 428,090pour l\'instant', 'Voir'],
    ['28janv.', 'Déclaration de décembre', 'se remplit jusqu\'au 31 décembre', '187,276pour l\'instant', 'Voir'], ['25mars', 'Déclaration annuelle 2026', 'ton bilan et l\'impôt sur les sociétés', '']]);
  // D'une ligne à l'autre, les montants s'alignent, que le bouton dise « Préparer » ou « Voir ».
  const bords = () => p.locator('#ec-avenir .ec-l').evaluateAll((L) => L.filter((l) => l.querySelector('.m')?.textContent?.trim()).map((l) => [l.querySelector('.btn')?.textContent, Math.round(l.querySelector('.m')?.getBoundingClientRect().right ?? 0)]));
  expect((await bords()).map((x) => x[0])).toEqual(['Préparer', 'Voir', 'Voir']);
  expect(new Set((await bords()).map((x) => x[1])).size).toBe(1);
  // Un seul bouton vert : la déclaration qui tombe demain, avant les vieux retards.
  expect(await verts(p)).toEqual(['Préparer novembre']);
  expect(await textes(p.locator('#ec-faites .ec-f'))).toEqual(['Déclaration de juillet déposée le 26 août', 'CNSS du 2e trimestre déposée le 12 juillet, payée le même jour']);
  expect(await textes(p.locator('#ec-regles .ec-f'))).toEqual(['La déclaration du mois chaque mois, au plus tard le 28', 'La CNSS chaque trimestre, au plus tard le 15', 'L\'acompte sur l\'impôt juin, septembre et décembre, le 28',
    'La déclaration annuelle une fois par an, le 25 mars', 'La déclaration d\'employeur une fois par an, le 30 avril', '– La taxe sur les établissements : pas suivie chaque mois, avec la déclaration']);
  // La CNSS en retard s'ouvre dans la Paie, sur SON trimestre.
  await p.locator('[data-ec="cnss-2026-T3"] .btn').click();
  await expect.poll(() => p.url(), { timeout: 15_000 }).toContain('#/paie');
  const trimestre = () => p.evaluate(() => { const s = [...document.querySelectorAll<HTMLSelectElement>('#view select')].find((x) => /trimestre/i.test(x.textContent ?? '')); return s?.selectedOptions[0]?.textContent?.trim() ?? ''; });
  await expect.poll(trimestre, { timeout: 15_000 }).toMatch(/^3e trimestre/);
  // Celui en cours aussi, sur le sien : la Paie ouvre d'elle-même le plus en retard (1.390.481), le 3e ne prouvait plus rien.
  await p.evaluate(() => { location.hash = '#/compta'; });
  await p.locator('#c-tabs [data-tab="calendrier"]').click({ timeout: 15_000 });
  await p.locator('[data-ec="cnss-2026-T4"] .btn').click();
  await expect.poll(() => p.url(), { timeout: 15_000 }).toContain('#/paie');
  await expect.poll(trimestre, { timeout: 15_000 }).toMatch(/^4e trimestre/);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('« Préparer » ouvre la déclaration de la ligne, et la note sans quitter la page ; un mois en cours mène à son mois', async () => {
  const e = await monterStudio(a, 'bilel', { clos: '2026-07-31' }), { p, erreurs, cx, toast } = await e.mois(), f = p.locator('#modal-root .modal');
  await echeances(p);
  await p.locator('[data-ec="tva-2026-09"] .btn').click();
  expect([net(await f.locator('h2').innerText()), await texte(p, '[data-cm-case="total"] .mnt')]).toEqual(['Ta déclaration de septembre', '1 090,034']);
  await f.locator('#ok').click();
  await expect.poll(async () => (await lignes(p, '#ec-retard')).map((l) => l[1])).toEqual(['Déclaration d\'août', 'CNSS du 3e trimestre', 'Déclaration d\'octobre']);
  // Notée après la date limite : la page dit quel jour elle a été notée, jamais quel jour elle a été déposée.
  expect([await toast(), await texte(p, '#ec-faites .ec-f'), await texte(p, '#c-tabs .tab-n')]).toEqual([expect.stringContaining('Septembre est noté déclaré'), 'Déclaration de septembre notée déposée le 27 décembre', '3']);
  await expect.poll(async () => (await rangees(e.lire, 'fiscalFilings')).map((x) => x.id), { timeout: 15_000 }).toEqual(['tva@2026-10-28']);
  await p.locator('#toast-undo').click();
  await expect.poll(() => lignes(p, '#ec-retard')).toEqual(RETARDS);
  // « Le mois » a gardé le sien : novembre, à déclarer.
  await p.locator('#c-tabs [data-tab="mois"]').click();
  await expect.poll(() => texte(p, '#c-phrase')).toBe('Novembre se déclare au plus tard demain');
  await p.locator('#c-tabs [data-tab="calendrier"]').click();
  await p.locator('[data-ec="tva-2026-12"] .btn').click();
  await expect.poll(() => texte(p, '#c-phrase')).toBe('Décembre est en cours : il se déclare au plus tard le 28 janvier');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('plusieurs déclarations se notent déposées d\'un coup, et « Annuler » les remet toutes ; la dernière se note d\'un clic', async () => {
  const e = await monterStudio(a, 'chiheb', { clos: '2026-07-31' }), { p, erreurs, cx, toast } = await e.mois(), f = p.locator('#modal-root .modal');
  const notes = async () => [(await rangees(e.lire, 'fiscalFilings')).map((x) => String(x.id)).sort(), (await rangees(e.lire, 'socialFilings')).map((x) => [x.id, x.filedAt])];
  await echeances(p);
  expect(await texte(p, '#ec-retard .ec-pied')).toBe('Les marquer déposées… Tu les as déjà faites ? Un seul geste suffit pour les quatre.');
  await p.locator('#ec-deposees').click();
  expect(await textes(f.locator('.ec-c'))).toEqual(['Déclaration d\'août à déposer avant le 28 septembre 799,134', 'CNSS du 3e trimestre à déposer avant le 15 octobre 2 142,135', 'Déclaration de septembre à déposer avant le 28 octobre 1 090,034', 'Déclaration d\'octobre à déposer avant le 28 novembre 1 141,229']);
  const ok = f.locator('#ok');
  expect(net(await ok.innerText())).toBe('Marquer ces 4 déposées');
  for (const i of [0, 1, 2, 3]) await f.locator(`[data-ec-coche="${i}"]`).uncheck();
  expect([net(await ok.innerText()), await ok.isDisabled()]).toEqual(['Coche ce qui est fait', true]);
  for (const i of [0, 1, 2]) await f.locator(`[data-ec-coche="${i}"]`).check();
  expect(net(await ok.innerText())).toBe('Marquer ces 3 déposées');
  await ok.click();
  await expect.poll(() => lignes(p, '#ec-retard')).toEqual([RETARDS[3]]);
  expect(await toast()).toContain('Trois déclarations notées déposées');
  await expect.poll(notes, { timeout: 15_000 }).toEqual([['tva@2026-09-28', 'tva@2026-10-28'], [['cnss-2026-T3', '2026-12-27']]]);
  await p.locator('#toast-undo').click();
  await expect.poll(() => lignes(p, '#ec-retard')).toEqual(RETARDS);
  await expect.poll(notes, { timeout: 15_000 }).toEqual([[], []]);
  // Trois à nouveau, puis la dernière : sans fenêtre, et la page dit que plus rien n'est en retard.
  await p.locator('#ec-deposees').click();
  await f.locator('[data-ec-coche="3"]').uncheck();
  await ok.click();
  await expect.poll(() => texte(p, '#ec-retard .ec-pied')).toBe('La marquer déposée Tu l\'as déjà faite ? Note-le ici.');
  await p.locator('#ec-deposees').click();
  await expect.poll(() => p.locator('#ec-retard').count()).toBe(0);
  expect([await texte(p, '#c-phrase'), await p.locator('#c-tabs .tab-n').count()]).toEqual(['Rien en retard, deux pour demain', 0]);
  // L'acompte se note payé d'un clic, et ne revient pas.
  await p.locator('[data-ec="acompte@2026-12-28"] .btn').click();
  await expect.poll(() => texte(p, '#c-phrase')).toBe('Rien en retard. Déclaration de novembre : demain');
  expect(await toast()).toContain('Acompte noté payé');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('« Déjà fait » garde tout, et une erreur se retire : elle redevient en retard ; un paiement noté se demande d\'abord', async () => {
  const e = await monterStudio(a, 'dorra', { clos: '2026-07-31', objets: [...JUILLET, ['fiscalFilings', { id: 'tva@2026-10-28', at: Date.parse('2026-10-20T10:00:00+01:00') }],
    ['socialFilings', { id: 'cnss-2026-T3', filedAt: '2026-10-12', paidDate: '2026-10-13', amount: 2142.135, accountId: 'biat', method: 'virement', label: 'Déclaration CNSS 3e trimestre 2026' }]] }), { p, erreurs, cx, toast } = await e.mois(), f = p.locator('#modal-root .modal');
  await echeances(p);
  expect(await textes(p.locator('#ec-faites .ec-f b'))).toEqual(['Déclaration de septembre', 'CNSS du 3e trimestre', 'Déclaration de juillet']);
  await p.locator('[data-ec-geste="faites"]').click();
  expect(await textes(f.locator('.ec-f'))).toEqual(['Déclaration de septembre déposée le 20 octobre Retirer', 'CNSS du 3e trimestre déposée le 12 octobre, payée le 13 Retirer', 'Déclaration de juillet déposée le 26 août Retirer', 'CNSS du 2e trimestre déposée le 12 juillet, payée le même jour Retirer']);
  await f.locator('[data-ec-retirer="tva-2026-09"]').click();
  await expect.poll(async () => (await lignes(p, '#ec-retard')).map((l) => l[1])).toEqual(['Déclaration d\'août', 'Déclaration de septembre', 'Déclaration d\'octobre']);
  expect(await toast()).toContain('Déclaration de septembre : plus notée déposée');
  // Le jour où elle avait été notée revient avec elle.
  await p.locator('#toast-undo').click();
  await expect.poll(() => texte(p, '#ec-faites .ec-f >> nth=0')).toBe('Déclaration de septembre déposée le 20 octobre');
  await p.locator('[data-ec-geste="faites"]').click();
  await f.locator('[data-ec-retirer="cnss-2026-T3"]').click();
  await expect.poll(() => f.innerText().then(net), { timeout: 15_000 }).toMatch(/^.*Le paiement noté pour la CNSS du 3e trimestre part avec la mention : 2 142,135 DT/);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('« Changer » : ce qui te concerne se coche, un jour se corrige, et seul ce qui a changé s\'écrit', async () => {
  const e = await monterStudio(a, 'emna', { societe: { formeJuridique: 'morale' }, clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois(), f = p.locator('#modal-root .modal');
  await echeances(p);
  await p.locator('[data-ec-geste="regler"]').click();
  expect(await textes(f.locator('.ec-r .ec-c'))).toEqual(['La déclaration du mois le 28 pour une société, le 20 si elle déclare et paie en ligne', 'La CNSS les cotisations du trimestre, si tu as des salariés', 'L\'acompte sur l\'impôt trois fois par an, sur l\'impôt de l\'année d\'avant',
    'La déclaration annuelle le 25 mars pour une société dont l\'année finit en décembre', 'La déclaration d\'employeur les salaires et les retenues de l\'année', 'La taxe sur les établissements sur ton chiffre d\'affaires local, avec la déclaration du mois']);
  await f.locator('[name="cnss-day"]').fill('40');
  await f.locator('#ok').click();
  expect(net(await f.innerText())).toContain('Un jour entre 1 et 31.');
  await f.locator('[name="cnss-day"]').fill('20');
  await f.locator('[name="acompte-active"]').uncheck();
  await f.locator('#ok').click();
  await expect.poll(() => textes(p.locator('#ec-avenir .ec-l .tx b'))).toEqual(['Déclaration de novembre', 'CNSS du 4e trimestre', 'Déclaration de décembre', 'Déclaration annuelle 2026']);
  expect([await texte(p, '[data-ec="cnss-2026-T4"] .ec-j'), await texte(p, '#ec-regles [data-ec-regle="acompte"] b')]).toEqual(['20 janv.', 'L\'acompte sur l\'impôt : pas suivie']);
  // La déclaration du mois, jamais touchée, suit toujours la forme juridique.
  await expect.poll(async () => (await e.lire()).find((x) => x.collection === '_racine' && x.cle === 'fiscalDeadlines')?.contenu ?? (await rangees(e.lire, 'fiscalDeadlines')), { timeout: 15_000 }).toEqual([{ id: 'cnss', day: 20 }, { id: 'acompte', active: false }]);
  await p.locator('#toast-undo').click();
  await expect.poll(() => texte(p, '[data-ec="cnss-2026-T4"] .ec-j')).toBe('15 janv.');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('chez un cabinet : ses retards ont leur carte, l\'onglet ne compte que les tiens ; tu lui écris, ou tu dis que tu l\'as déposée', async () => {
  const e = await monterDossier(a, 'farah', { deposees: [['08', '2026-09-24'], ['09', '2026-10-26']], preparees: ['10'] }), { p, erreurs, cx } = await e.ouvrir({});
  await echeances(p);
  await expect.poll(() => lignes(p, '#ec-cabinet').catch(() => []), { timeout: 20_000 }).toEqual([['28nov.', 'Déclaration d\'octobre', 'préparée, pas encore déposée', expect.any(String), '']]);
  expect([await p.locator('#ec-retard').count(), await p.locator('#c-tabs .tab-n').count(), await texte(p, '#c-phrase')]).toEqual([0, 0, expect.stringMatching(/^Rien en retard de ton côté, une chez ton cabinet/)]);
  expect((await lignes(p, '#ec-avenir')).filter((l) => String(l[1]).startsWith('Déclaration de')).map((l) => l.slice(1, 3))).toEqual([['Déclaration de novembre', 'ton cabinet la dépose'], ['Déclaration de décembre', 'se remplit jusqu\'au 31 décembre ; ton cabinet la déposera']]);
  // Rien à préparer ici : pas de bouton vert. Ce qu'il a déposé se lit, avec ce qu'il reste à verser.
  expect(await verts(p)).toEqual([]);
  expect(await textes(p.locator('#ec-faites .ec-f'))).toEqual([expect.stringMatching(/^Déclaration de septembre déposée par ton cabinet le 26 octobre.* DT à verser$/), expect.stringMatching(/^Déclaration d'août déposée par ton cabinet le 24 septembre.* DT à verser$/)]);
  // Un mois pas fini ne se note pas déposé, même par toi.
  await p.locator('[data-ec="tva-2026-12"] .btn').click();
  expect(await p.locator('.row-menu button', { hasText: 'Je l\'ai déposée moi-même' }).count()).toBe(0);
  expect(await p.locator('.row-menu button').count()).toBe(2);
  await p.keyboard.press('Escape');
  await p.locator('[data-ec="tva-2026-10"] .btn').click();
  expect((await textes(p.locator('.row-menu button'))).map((t) => t.split(' · ')[0])).toEqual([expect.stringContaining('Écrire à ton cabinet'), expect.stringContaining('Voir le mois'), expect.stringContaining('Je l\'ai déposée moi-même')]);
  await p.locator('.row-menu button', { hasText: 'Je l\'ai déposée moi-même' }).click();
  await expect.poll(() => p.locator('#ec-cabinet').count()).toBe(0);
  // L'onglet du cabinet et « Le mois » le savent aussi.
  await p.locator('#c-tabs [data-tab="cabinet"]').click();
  await expect.poll(() => p.locator('#dc-mois tr[data-mois="2026-10"]').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain('Déposée par toi');
  await p.locator('#c-tabs [data-tab="mois"]').click();
  await expect.poll(() => p.locator('.cm-bande [data-cm-mois="10"]').innerText().then(net)).toBe('oct. déclaré');
  await p.locator('#c-tabs [data-tab="calendrier"]').click();
  await p.locator('[data-ec-geste="faites"]').click();
  await p.locator('#modal-root [data-ec-retirer="tva-2026-10"]').click();
  await expect.poll(() => p.locator('#ec-cabinet').count()).toBe(1);
  await p.locator('#ec-ecrire').click();
  await expect.poll(() => p.locator('#msg-racine textarea').first().inputValue().catch(() => ''), { timeout: 20_000 }).toBe('Bonjour, où en est ma déclaration d\'octobre ? La date limite était le 28/11/2026.');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('un mois dû avant que le cabinet prenne le dossier n\'est pas son retard, et ne disparaît pas : il se note, ou se voit', async () => {
  const e = await monterDossier(a, 'karim', { debut: '2026-12-01', deposees: [['08', '2026-09-24']] }), { p, erreurs, cx } = await e.ouvrir({});
  await echeances(p);
  await expect.poll(() => lignes(p, '#ec-avant').catch(() => []), { timeout: 20_000 }).toEqual([['28oct.', 'Déclaration de septembre', 'la date limite était le 28 octobre', expect.any(String), 'Voir'], ['28nov.', 'Déclaration d\'octobre', 'la date limite était le 28 novembre', expect.any(String), 'Voir']]);
  expect([await p.locator('#ec-cabinet').count(), await p.locator('#ec-retard').count(), await p.locator('#c-tabs .tab-n').count()]).toEqual([0, 0, 0]);
  await p.locator('#ec-avant-deposees').click();
  await p.locator('#modal-root [data-ec-coche="0"]').uncheck();
  await p.locator('#modal-root #ok').click();
  await expect.poll(async () => (await lignes(p, '#ec-avant')).map((l) => l[1])).toEqual(['Déclaration de septembre']);
  await p.locator('[data-ec="tva-2026-09"] .btn').click();
  await expect.poll(() => p.locator('.cm-bande .on').innerText().then(net), { timeout: 10_000 }).toMatch(/^sept\./);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('en lecture seule, les échéances se lisent et rien ne s\'offre à écrire', async () => {
  const e = await monterStudio(a, 'ghazi', { clos: '2026-07-31' }), lecteur = await a.personne('ghazi-lecteur');
  await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [lecteur.email, e.ent, ['lecture']]);
  const { p, erreurs, cx } = await e.ouvrir({}, lecteur.jeton);
  await echeances(p);
  // Ce rôle ne lit pas la paie : la CNSS n'est pas dans ses retards, et la page le dit en haut.
  expect((await lignes(p, '#ec-retard')).map((l) => l[1])).toEqual(['Déclaration d\'août', 'Déclaration de septembre', 'Déclaration d\'octobre']);
  expect([await p.locator('#ec-deposees').count(), await p.locator('[data-ec-geste="regler"]').count(), await p.locator('[data-ec-geste="fait"]').count(), await verts(p)]).toEqual([0, 0, 0, []]);
  await p.locator('[data-ec="tva-2026-10"] .btn').click();
  expect([await texte(p, '#modal-root .modal h2'), await p.locator('#modal-root .modal #ok').count()]).toEqual(['Ta déclaration d\'octobre', 0]);
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('au téléphone, la ligne entière se touche ; ce qui n\'a pas d\'écran à lui se dit avant de se noter', async () => {
  const e = await monterStudio(a, 'hela', { clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), f = p.locator('#modal-root .modal');
  await echeances(p, true);
  expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  // Le bouton couvre sa ligne : elle répond à ses deux bouts, et le chevron le dit.
  const zones = await p.locator('#ec-page .ec-l').evaluateAll((L) => L.map((l) => { const r = l.getBoundingClientRect(), b = l.querySelector('.btn'), k = b?.getBoundingClientRect(); return !b || !k ? 'sans bouton' : k.width >= r.width - 2 && k.height >= 44 ? 'ligne' : `${Math.round(k.width)}×${Math.round(k.height)}`; }));
  expect(zones).toEqual([...Array(8).fill('ligne'), 'sans bouton']);
  const ligne = p.locator('[data-ec="tva-2026-10"]');
  await ligne.scrollIntoViewIfNeeded();
  const r = await ligne.boundingBox();
  await p.touchscreen.tap((r?.x ?? 0) + 70, (r?.y ?? 0) + (r?.height ?? 0) / 2);
  await expect.poll(() => f.locator('h2').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('Ta déclaration d\'octobre');
  await f.locator('[data-close]').tap();
  await p.locator('[data-ec="acompte@2026-12-28"] .btn').tap();
  expect(await textes(f.locator('p'))).toEqual(['À payer au plus tard demain, lundi 28. Le troisième et dernier ; seulement si tu as payé de l\'impôt l\'an dernier.', 'SkanFact ne paie rien : tu notes ici ce que tu as fait.']);
  await f.locator('#ok').tap();
  await expect.poll(() => p.locator('[data-ec="acompte@2026-12-28"]').count()).toBe(0);
  // Chez un cabinet aussi, où le bouton n'est que trois points.
  const c = await monterDossier(a, 'hela-suite', { deposees: [['08', '2026-09-24'], ['09', '2026-10-26']], preparees: ['10'] }), w = await c.ouvrir({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await echeances(w.p, true);
  await w.p.locator('#ec-cabinet').waitFor({ timeout: 20_000 });
  expect(await w.p.locator('#ec-page .ec-l:has(.ico)').evaluateAll((L) => L.map((l) => { const r = l.getBoundingClientRect(), k = l.querySelector('.btn')?.getBoundingClientRect(); return !!k && k.width >= r.width - 2 && k.height >= 44; }))).toEqual([true, true, true]);
  await w.cx.close();
  // Le bouton vert est en bas, à la place que « Le mois » lui donne.
  expect(await p.locator('#cm-geste').evaluate((b) => getComputedStyle(b).position)).toBe('fixed');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('la visite « Noter ce que j\'ai déjà déposé » se joue au doigt jusqu\'au bout ; sans retard, elle dit pourquoi elle ne se lance pas', async () => {
  const e = await monterStudio(a, 'lamia', { clos: '2026-07-31' }), { p, erreurs, cx } = await e.mois({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  const g = await jouerGuide(p, 'noter-deposees');
  expect([g.manques, g.etapes.length, g.fin]).toEqual([[], 3, true]);
  expect(net(await p.locator('#visite-bulle').innerText())).toContain('C\'est noté');
  await expect.poll(async () => [(await rangees(e.lire, 'fiscalFilings')).length, (await rangees(e.lire, 'socialFilings')).length], { timeout: 15_000 }).toEqual([3, 1]);
  await p.evaluate(() => { location.hash = '#/guide'; });
  await expect.poll(async () => net(await p.locator('.g-ligne', { hasText: 'Noter ce que j\'ai déjà déposé' }).first().innerText()), { timeout: 10_000 }).toContain('Pas encore : aucune déclaration n\'est en retard');
  expect(erreurs).toEqual([]);
  await cx.close();
}, 180_000);

it('une entreprise qui commence : rien en retard, rien d\'un mois d\'avant elle ; au forfait, un mois sans rien à verser ne se réclame pas', async () => {
  const e = await monterStudio(a, 'ines', { sansPaie: true, ventes: [['1205', '2026-12-05', 980.4]], achats: [] }), v = await e.mois();
  await echeances(v.p);
  expect(await v.p.locator('#ec-retard').count()).toBe(0);
  expect(await textes(v.p.locator('#ec-avenir .ec-l .tx b'))).toEqual(['Acompte sur l\'impôt 2026', 'Déclaration de décembre', 'Déclaration annuelle 2026']);
  expect([v.erreurs, await v.p.locator('#ec-faites').count()]).toEqual([[], 0]);
  await v.cx.close();
  const g = await monterStudio(a, 'jalel', { societe: { taxRegime: 'forfaitaire' }, sansPieces: true }), w = await g.mois();
  await echeances(w.p);
  expect((await textes(w.p.locator('#ec-avenir .ec-l .tx b'))).filter((t) => t.startsWith('Déclaration de'))).toEqual([]);
  expect(w.erreurs).toEqual([]);
  await w.cx.close();
}, 180_000);
