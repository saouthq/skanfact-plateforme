// 1.390.415 — « La demande de novembre », à la souris.
//
// Le cabinet refaisait chaque mois la même demande, à tout le monde. La fenêtre lit les livres de chaque client et ne coche que ce
// qui manque : le relevé d'une banque suivie, un achat sans justificatif, un paiement que rien n'explique, des ventes et des achats
// absents. Ce que le parcours vérifie, à l'écran ET dans la conversation de chaque client :
//   - chacun reçoit seulement les siennes ; un client à jour ne reçoit rien, celui qui vient d'envoyer des pièces attend qu'on les classe ;
//     un client confié pour sa seule paie, ou dont la mission commence après ce mois, n'y paraît pas ;
//   - une fois partie, la demande ne se repropose pas, et la ligne du tableau de bord s'en va ;
//   - un envoi raté garde son client dans la fenêtre, et lui seul ;
//   - au téléphone, tout se lit et se touche.
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Artisan, type Ecran, IPHONE, ORDINATEUR, boite, monterTelephone, net, photo } from './outils-telephone.ts';

type Banc = Awaited<ReturnType<typeof monterTelephone>>;
type Message = { cote: string; texte: string; demande: { texte: string; pour: string | null } | null };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const auj = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Tunis' });
const mois = (n: number) => new Date(Date.UTC(Number(auj.slice(0, 4)), Number(auj.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 7);
const M = mois(1), AVANT = mois(2), jm = (j: string) => `${j}/${M.slice(5, 7)}`;
const NOM = new Date(`${M}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' }), DE = `${/^[aeiou]/.test(NOM.normalize('NFD')) ? 'd\'' : 'de '}${NOM}`;
const TITRE = `La demande ${DE}`;

describe('1.390.415 : la demande du mois', () => {
  let b: Banc, cab: { jeton: string; cabinet: string; code: string };
  let elAmal: Artisan, rim: Artisan, kairos: Artisan, atlas: Artisan, paie: Artisan, neuf: Artisan;
  const ok = async (r: Promise<Record<string, unknown>>) => { const x = await r; expect(x.motif).toBeUndefined(); return x; };
  const achat = (id: string, number: string, jour: string, ht: number) => ({ id, kind: 'facture', supplierId: 's1', number, date: `${M}-${jour}`, currency: 'DT', exchangeRate: 1, fees: 0, tvaRecuperable: true,
    lines: [{ label: 'Électricité', qty: 1, unitPrice: ht, vatRate: 19, destination: 'charge', deductible: true }], payments: [] });
  let empreintes = 0;
  const releve = (a: Artisan, banque: string, compte: string, lignes: [string, string, string][]) => ok(b.api('POST', `/entreprises/${a.ent}/compta/releves`, cab.jeton, { annee: Number(lignes[0]?.[0].slice(0, 4)), compte, banque, fichier: 'releve.csv', empreinte: String(++empreintes).padStart(64, '0'), soldeDebut: '5000,000',
    soldeFin: ((5_000_000 + lignes.reduce((s, l) => s + Math.round(Number(l[2].replace(',', '.')) * 1000), 0)) / 1000).toFixed(3).replace('.', ','), lignes: lignes.map(([date, libelle, montant]) => ({ date, libelle, reference: '', montant })) }));
  const ouvrir = async (hash: string, e: Ecran = ORDINATEUR) => {
    const cx = await b.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: e.doigt, hasTouch: e.doigt });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${b.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await b.plusTard(p);
    return { cx, p, erreurs };
  };
  const fil = async (a: Artisan) => ((await b.api('GET', `/entreprises/${a.ent}/messages?cote=cabinet`, cab.jeton)).messages as Message[]).filter((m) => m.cote === 'cabinet')
    .map((m) => ({ texte: net(m.texte || ''), demande: net(m.demande?.texte || ''), pour: m.demande?.pour })).filter((m) => m.texte || m.demande).reverse(); // le serveur rend le plus récent d'abord
  const fen = (p: Page) => p.locator('#modal-root .modal').last();
  const carte = (p: Page, nom: string) => fen(p).locator('.dmo-c').filter({ hasText: nom });
  const lignes = async (p: Page, nom: string) => (await carte(p, nom).locator('.dmo-i').evaluateAll((l) => l.map((x) => [x.querySelector('input')?.checked, x.textContent]))).map(([c, t]) => `${c ? '✓' : '–'} ${net(String(t))}`);

  beforeAll(async () => {
    b = await monterTelephone('demande-mois');
    const steg = { id: 's1', name: 'STEG' };
    elAmal = await b.artisan([['suppliers', steg], ['purchases', achat('a1', 'FF-1', '03', 100)]]);
    cab = await b.comptable(elAmal);
    rim = await b.artisan(); kairos = await b.artisan([['suppliers', steg], ['purchases', achat('a9', 'FK-9', '08', 10)]]); atlas = await b.artisan([['suppliers', steg], ['purchases', achat('a5', 'FA-5', '08', 10)]]);
    paie = await b.artisan(); neuf = await b.artisan();
    for (const a of [rim, kairos, atlas, paie, neuf]) {
      const m = await ok(b.api('POST', `/entreprises/${a.ent}/mandat`, a.jeton, { codeCabinet: cab.code, ...(a === paie ? { perimetre: ['paie'] } : {}) }));
      await ok(b.api('POST', `/cabinets/${cab.cabinet}/mandats/${String(m.mandat)}/accepter`, cab.jeton));
    }
    for (const [a, name, contact] of [[elAmal, 'Boulangerie El Amal', 'Sarra Mansour'], [rim, 'Café Rim', ''], [kairos, 'Studio Kairos', 'Youssef Kairos'], [atlas, 'Atlas Bois', 'Nejla Atlas'], [paie, 'Paie Seule', ''], [neuf, 'Nouveau Client', '']] as const) {
      await b.admin.query('update socle.entreprise set raison_sociale = $2 where id = $1', [a.ent, name]);
      await ok(b.api('PUT', `/cabinets/${cab.cabinet}/fiches/${a.ent}`, cab.jeton, { contenu: { contact, from: a === neuf ? mois(0) : M }, revision: null }));
    }
    // El Amal : BIAT envoyé d'habitude, rien ce mois-ci ; Attijari là, son rapprochement commencé, un virement que rien n'explique.
    await releve(elAmal, 'BIAT', '532', [[`${AVANT}-04`, 'VIR CLIENT', '250,500']]);
    await releve(elAmal, 'Attijari', '5321', [[`${AVANT}-04`, 'VIR CLIENT', '100,000']]);
    const e1 = await ok(b.api('POST', `/entreprises/${elAmal.ent}/compta/ecritures`, cab.jeton, { date: `${M}-02`, journal: 'BQ', piece: 'VIR-1', libelle: 'VIR-1', lignes: [{ compte: '5321', debit: '90,250', credit: '' }, { compte: '411', debit: '', credit: '90,250' }] }));
    const r = await releve(elAmal, 'Attijari', '5321', [[`${M}-02`, 'VIR CLIENT', '90,250'], [`${M}-12`, 'VIR STE ALPHA', '-340'], [`${M}-28`, 'FRAIS TENUE DE COMPTE', '-7,500']]);
    const lu = ((await b.api('GET', `/entreprises/${elAmal.ent}/compta/releves?annee=${M.slice(0, 4)}`, cab.jeton)).releves as { id: string; lignes: { id: string; libelle: string }[] }[]).find((x) => x.id === r.id);
    const face = ((await b.api('GET', `/entreprises/${elAmal.ent}/compta/ecritures?limite=50`, cab.jeton)).ecritures as { id: string; lignes: { id: string; compte: string }[] }[]).find((x) => x.id === e1.id)?.lignes.find((l) => l.compte === '5321')?.id;
    await ok(b.api('POST', `/entreprises/${elAmal.ent}/compta/releves/${String(r.id)}/rapprochements`, cab.jeton, { poses: [{ ligne: lu?.lignes.find((l) => l.libelle === 'VIR CLIENT')?.id, ecritureLigne: face, niveau: 'certain' }] }));
    // Kairos est à jour : son achat a sa facture. Atlas vient d'en envoyer une, que personne n'a classée.
    for (const a of [kairos, atlas]) {
      const f = await ok(b.api('POST', `/entreprises/${a.ent}/messages/fichiers`, a.jeton, { cote: 'entreprise', nom: 'facture-steg.png', contenu: PNG }));
      const m = await ok(b.api('POST', `/entreprises/${a.ent}/messages`, a.jeton, { cote: 'entreprise', texte: '', fichier: f.id }));
      if (a === atlas) continue;
      const manque = ((await b.api('GET', `/cabinets/${cab.cabinet}/manques?mois=${M}`, cab.jeton)).dossiers as { entreprise: string; achats: { ecriture: string }[] }[]).find((x) => x.entreprise === a.ent);
      await ok(b.api('POST', `/entreprises/${a.ent}/messages/${String(m.id)}/jointe`, cab.jeton, { ecriture: manque?.achats[0]?.ecriture }));
    }
  }, 240_000);
  afterAll(async () => { await b?.fermer(); });

  it('chacun reçoit seulement ce qui lui manque ; celui qui est à jour, rien ; et rien ne se redemande', async () => {
    const { cx, p, erreurs } = await ouvrir('#/production');
    // La ligne du tableau de bord nomme les clients, et mène à la fenêtre. Rien ne presse : elle attend sous « À voir ».
    await p.locator('#tb-avoir').click({ timeout: 20_000 });
    const ligne = p.locator('#tb-afaire .afaire-ligne').filter({ hasText: TITRE });
    await expect.poll(async () => net(await ligne.innerText().catch(() => '')), { timeout: 20_000 }).toMatch(new RegExp(`${TITRE} Boulangerie El Amal, Café Rim · 5 choses manquent ; chaque client reçoit seulement les siennes Préparer…$`));
    await ligne.getByRole('button', { name: 'Préparer…' }).click();
    await expect.poll(() => carte(p, 'El Amal').count(), { timeout: 15_000 }).toBe(1);
    expect(await lignes(p, 'El Amal')).toEqual([`✓ Le relevé BIAT ${DE}`, `✓ La facture STEG n° FF-1 (119,000 DT, du ${jm('03')})`, `✓ La facture du paiement de 340,000 DT du ${jm('12')} (VIR STE ALPHA)`]);
    expect(await lignes(p, 'Café Rim')).toEqual([`✓ Ses ventes et ses achats ${DE}`, `✓ Le relevé bancaire ${DE}`]);
    // Atlas a envoyé une photo : on la classe d'abord ; rien n'est coché pour lui.
    expect(net(await carte(p, 'Atlas Bois').locator('.dmo-ct small').innerText())).toBe('1 pièce reçue, à classer d\'abord');
    expect((await lignes(p, 'Atlas Bois')).every((l) => l.startsWith('–'))).toBe(true);
    expect(await fen(p).locator('.dmo-c b').allInnerTexts()).toEqual(['Boulangerie El Amal', 'Café Rim', 'Atlas Bois']);
    expect(net(await fen(p).locator('#dmo-ajour').innerText())).toBe('Rien ne manque à Studio Kairos : pas de message pour ce client.');
    expect(net(await fen(p).locator('#dmo-res').innerText())).toBe('2 clients · 4 pièces demandées');
    expect(net(await fen(p).locator('#ok').innerText())).toBe('Envoyer aux 2 clients');
    // Ce que recevra le premier, mot à mot ; puis Rim, dont on vient de toucher une case.
    expect(net(await fen(p).locator('#dmo-apercu').innerText())).toMatch(new RegExp(`^Ce que Sarra recevra Bonjour Sarra, voici ce qu'il me manque pour tenir votre comptabilité ${DE}\\. Pour chaque pièce demandée ci-dessous, une photo ou un PDF suffit\\. Merci\\. Pièce demandée Le relevé BIAT`));
    await photo(p, 'demande-mois');
    await carte(p, 'Café Rim').getByText('Le relevé bancaire').click();
    expect(net(await fen(p).locator('.dmo-msg').innerText())).toBe(`Bonjour Mongi, voici ce qu'il me manque pour tenir votre comptabilité ${DE}. Vos ventes et vos achats ${DE} ne sont pas encore dans SkanFact : enregistrez-les, je les vois dès qu'ils y sont, sans rien avoir à m'envoyer. Merci.`);
    expect(net(await fen(p).locator('#dmo-res').innerText())).toBe('2 clients · 3 pièces demandées');

    // Le serveur refuse Rim une fois : El Amal est partie, Rim reste seul dans la fenêtre avec son motif, et repart.
    let refus = true;
    await p.route(`**/entreprises/${rim.ent}/messages`, async (r) => { if (refus && r.request().method() === 'POST') { refus = false; await r.abort(); } else await r.continue(); });
    // (01/01/2027) La page se relit derrière la fenêtre, une fois les pièces relues : cette lecture-là, tenue ici tant qu'on n'a pas renvoyé, ne retient pas le bouton.
    // Elle part ici après la fin du geste : partie avant, elle ne retiendrait rien, même avec le défaut (c'est pourquoi le retour du réseau, qui la hâterait, se tait).
    // L'heure est figée : la garde du double clic compte les dixièmes de seconde depuis le clic, et une machine lente la passerait.
    let relues = 0, lacher = () => { /* posée juste après */ }, rendre = lacher;
    const renvoye = new Promise<void>((suite) => { lacher = suite; }), rendu = new Promise<void>((suite) => { rendre = suite; });
    await p.route(/\/cabinets\/[^/]+\/pieces$/, async (r) => { if (!refus) await rendu; await r.continue(); });
    await p.evaluate(() => { for (const x of ['online', 'offline']) window.addEventListener(x, (e) => { e.stopImmediatePropagation(); }, true); });
    await p.route(/\/manques\?/, async (r) => { relues++; await renvoye; await r.continue(); });
    await p.clock.setFixedTime(new Date());
    await fen(p).locator('#ok').click();
    await expect.poll(async () => [refus, await fen(p).locator('#ok').getAttribute('data-occupe')], { timeout: 20_000 }).toEqual([false, null]);
    rendre();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 20_000 }).toBe('1 message parti, 1 pas parti : réessaie.');
    expect(await carte(p, 'El Amal').count()).toBe(0);
    expect(net(await carte(p, 'Café Rim').locator('.dmo-ct small').innerText())).toMatch(/^pas parti : /);
    await photo(p, 'demande-mois-rate');
    await expect.poll(() => relues, { timeout: 20_000 }).toBeGreaterThan(0);
    await fen(p).getByRole('button', { name: 'Envoyer au client' }).click();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 20_000 }).toBe('Demande envoyée à Café Rim, dans sa conversation.');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    lacher();

    const pour = new Date(Date.parse(`${auj}T12:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
    const chezElAmal = await fil(elAmal);
    expect(chezElAmal.map((m) => m.demande).filter(Boolean)).toEqual([`Le relevé BIAT ${DE}`, `La facture STEG n° FF-1 (119,000 DT, du ${jm('03')})`, `La facture du paiement de 340,000 DT du ${jm('12')} (VIR STE ALPHA)`]);
    expect(new Set(chezElAmal.filter((m) => m.demande).map((m) => m.pour))).toEqual(new Set([pour]));
    expect(chezElAmal.filter((m) => m.texte).map((m) => m.texte.split('.')[0])).toEqual([`Bonjour Sarra, voici ce qu'il me manque pour tenir votre comptabilité ${DE}`]);
    expect((await fil(rim)).map((m) => [m.demande, m.texte.includes('Vos ventes et vos achats')])).toEqual([['', true]]);
    expect([await fil(kairos), await fil(atlas)]).toEqual([[], []]);

    // Partie, la demande ne se repropose pas : la ligne s'en va, et la fenêtre dit ce qui est déjà demandé.
    await expect.poll(() => ligne.count(), { timeout: 15_000 }).toBe(0);
    await p.evaluate(() => { location.hash = '#/relances'; });
    await p.locator('#rl-mois').click();
    await expect.poll(() => carte(p, 'El Amal').count(), { timeout: 15_000 }).toBe(1);
    const jour = `${pour.slice(8, 10)}/${pour.slice(5, 7)}`;
    expect(await lignes(p, 'El Amal')).toEqual([`– Le relevé BIAT ${DE}déjà demandé, pour le ${jour}`, `– La facture STEG n° FF-1 (119,000 DT, du ${jm('03')})déjà demandé, pour le ${jour}`, `– La facture du paiement de 340,000 DT du ${jm('12')} (VIR STE ALPHA)déjà demandé, pour le ${jour}`]);
    // Le relevé que le comptable avait décoché pour Rim ne revient pas demain : la fenêtre le dit, et il se recoche.
    expect(await lignes(p, 'Café Rim')).toEqual([`– Ses ventes et ses achats ${DE}déjà demandé aujourd'hui`, `– Le relevé bancaire ${DE}laissé de côté le ${auj.slice(8)}/${auj.slice(5, 7)}`]);
    expect([net(await carte(p, 'El Amal').locator('.dmo-ct small').innerText()), await fen(p).locator('#ok').isDisabled(), net(await fen(p).locator('#dmo-res').innerText())]).toEqual(['relancé aujourd\'hui', true, 'Coche les clients à qui écrire.']);
    await photo(p, 'demande-mois-deja');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('au téléphone : du menu des Messages, tout se lit et se touche', async () => {
    const { cx, p, erreurs } = await ouvrir('#/messages', IPHONE);
    await p.locator('#msg-page-menu').tap();
    await p.locator('[data-msg-pm="demande"]').tap();
    await expect.poll(() => carte(p, 'Atlas Bois').count(), { timeout: 15_000 }).toBe(1);
    // Cocher le client reprend tout ce que SkanFact proposait pour lui.
    await carte(p, 'Atlas Bois').locator('.dmo-ct').tap();
    expect((await lignes(p, 'Atlas Bois')).every((l) => l.startsWith('✓'))).toBe(true);
    const M1 = await boite(fen(p)), large = await p.evaluate(() => document.documentElement.clientWidth);
    expect([M1.gauche >= 0, M1.droite <= large]).toEqual([true, true]);
    for (const l of await fen(p).locator('.dmo-i, .dmo-ct').all()) expect((await boite(l)).grand).toBeGreaterThanOrEqual(43.5);
    await photo(p, 'demande-mois-tel');
    await fen(p).locator('#ok').scrollIntoViewIfNeeded();
    await photo(p, 'demande-mois-tel-bas');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
