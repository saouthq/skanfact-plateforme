// L'écran « Relances » (1.390.469 ; docs/relances.md) : une ligne par client, une seule liste à la fois, un canal qui manque se complète de la ligne,
// l'appel note une date promise, et « Relancer les N clients » enchaîne les messages. La menuiserie de l'atelier doit 43 772,600 DT à récupérer chez
// six clients ; une résidence attend, une clinique est mise de côté, une école conteste, deux factures arrivent à échéance, deux devis attendent.
import type { Locator, Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';
import { CLIENTS, monterMenuiserie } from './atelier-relances.ts';

const a = atelier('relances-1390-469');
const fr = (iso: string) => iso.split('-').reverse().join('/');
// La date telle que la liste l'écrit : jour et mois quand elle est de cette année.
// L'année se dit quand elle n'est pas celle du jour où l'on regarde (les derniers jours de décembre, une promesse tombe l'an prochain).
const court = (iso: string, vuLe = jourDe(0)) => (iso.slice(0, 4) === vuLe.slice(0, 4) ? fr(iso).slice(0, 5) : fr(iso));
// « 62 jours, depuis le 03/11 » : le nombre de jours dit déjà de quelle année il s'agit, l'échéance s'écrit sans elle.
const depuis = (n: number) => fr(jourDe(-n)).slice(0, 5);
// Ce qui partirait : la conversation WhatsApp ouverte, le message remis à la messagerie.
const guetterEnvois = (p: Page) => p.context().addInitScript(() => {
  const w = window as unknown as { __wa: { location: { href?: string } }[]; __mails: string[] };
  w.__wa = []; w.__mails = [];
  window.open = (() => { const f = { closed: false, opener: null, close: () => undefined, location: {} as { href?: string } }; w.__wa.push(f); return f; }) as unknown as typeof window.open;
  document.addEventListener('click', (e) => { const x = e.target as HTMLElement; if (x instanceof HTMLAnchorElement && x.href.startsWith('mailto:')) { e.preventDefault(); w.__mails.push(x.href); } }, true);
});
const wa = (p: Page) => p.evaluate(() => (window as unknown as { __wa: { location: { href?: string } }[] }).__wa.map((x) => decodeURIComponent(x.location.href ?? '')));
const mails = (p: Page) => p.evaluate(() => (window as unknown as { __mails: string[] }).__mails.map((x) => decodeURIComponent(x)));
// Une ligne telle qu'on la lit : sans les initiales de sa pastille.
const dit = (l: Locator) => l.evaluateAll((xs) => xs.map((x) => { const av = [...x.querySelectorAll<HTMLElement>('.av')]; for (const v of av) v.style.display = 'none'; const t = (x as HTMLElement).innerText; for (const v of av) v.style.display = ''; return t.replace(/\s+/g, ' ').trim(); }));
const phrase = (p: Page) => p.locator('#rl-dit').innerText().then(net);
const clients = (p: Page) => p.locator('#r-wrap tr[data-groupe] .rl-qui b').allInnerTexts();
const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
const choisirDate = async (p: Page, nom: string, iso: string) => { const c = fenetre(p).locator(`.datefield:has([name=${nom}]) .d-txt`); await c.fill(fr(iso)); await c.press('Tab'); };

describe('l\'écran « Relances » (1.390.469)', () => {
  it('une ligne par client, le plus gros montant d\'abord, une seule liste à la fois, et chaque chiffre une seule fois', async () => {
    const e = await monterMenuiserie(a, 'nadia'), { p, erreurs, aller } = await e.ouvrir();
    await expect.poll(() => clients(p), { timeout: 15_000 }).toEqual(['Hôtel Le Golfe', 'Agencement Lyon Sud', 'Promotion Ezzahra', 'Café de la Médina', 'Pharmacie des Orangers', 'Cabinet dentaire Mansour']);
    expect(await phrase(p)).toBe('6 clients à relancer : 43 772,600 DT à récupérer, dont 12 400,000 DT depuis plus de 45 jours');
    // Les onglets comptent ce qu'ils montrent ; le premier est le chiffre du menu.
    expect((await p.locator('#rl-onglets [role=tab]').allInnerTexts()).map(net)).toEqual(['Aujourd\'hui 9', 'En attente 2', 'Contestées 1', 'Bientôt échues 2', 'Devis sans réponse 2']);
    expect(net(await p.locator('#nav-relances').innerText())).toBe('9');
    expect(await p.locator('#r-wrap table').count()).toBe(1);
    // Chez l'hôtel, trois factures d'une ligne : ce qu'il doit, depuis quand, ce qu'on lui a dit, le ton du message.
    const hotel = p.locator('tr[data-groupe=hotel]');
    expect(await dit(hotel)).toEqual([`Hôtel Le Golfe 3 factures 62 jours depuis le ${depuis(62)} 20 235,500 Relancé 2 fois le ${court(jourDe(-18))}, par e-mail Dernière relance Portable E-mail Appeler`]);
    expect(net(await p.locator('tr[data-groupe=lyon] .rl-du').innerText())).toBe('10 816,000 3 200,00 EUR');
    expect(net(await p.locator('tfoot').innerText())).toBe('6 clients 9 factures 43 772,600');
    // Dépliée, chaque facture dit son échéance, ce qui en reste, et ce qui s'est passé.
    expect(await p.locator('.rl-f').count()).toBe(0);
    await hotel.locator('.rl-fait').click();
    expect((await p.locator('.rl-f').allInnerTexts()).map(net)).toEqual([
      `${e.numeros.h1} Portes des chambres, 2e étage échue le ${fr(jourDe(-62))} 62 jours de retard ${court(jourDe(-18))} par e-mail, relance ${court(jourDe(-40))} par e-mail, rappel 12 400,000 DT`,
      `${e.numeros.h2} Comptoir de la réception échue le ${fr(jourDe(-31))} 31 jours de retard jamais relancée 4 860,500 DT`,
      `${e.numeros.h3} Plinthes du restaurant échue le ${fr(jourDe(-9))} 9 jours de retard jamais relancée 2 975,000 DT`]);
    // Au clavier aussi : le bouton de la ligne la replie, et dit son état.
    const plier = hotel.locator('[data-plier]');
    expect(await plier.getAttribute('aria-expanded')).toBe('true');
    await plier.focus(); await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('.rl-f').count()).toBe(0);
    // Un onglet a son adresse : le retour d'une facture le rouvre.
    await p.locator('[data-onglet=attente]').click();
    expect(await p.evaluate(() => location.hash)).toBe('#/relances/attente');
    expect(await dit(p.locator('#r-attente tr[data-groupe]'))).toEqual([
      `Résidence Les Jasmins ${e.numeros.r1} · Portes du hall 26 jours depuis le ${depuis(26)} 3 748,500 On attend sa réponse appelé le ${court(jourDe(-2))} « le syndic promet un virement jeudi, rappeler Karim » ${court(jourDe(5))} Paiement reçu…`,
      `Clinique du Lac ${e.numeros.c1} · Mobilier de l'accueil 38 jours depuis le ${depuis(38)} 6 664,000 Mis de côté appelé le ${court(jourDe(-15))} « paiement après leur clôture » ${court(jourDe(9))} Paiement reçu…`]);
    await p.locator('#r-attente tr[data-groupe^=resid] [data-plier]').click();
    await p.locator('.rl-f a').click();
    await p.locator('#view .ed-tete, #view .editor').first().waitFor();
    await p.goBack();
    await expect.poll(() => p.locator('#rl-onglets [aria-selected=true]').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('En attente 2');
    await aller('#/relances/devis');
    await expect.poll(() => dit(p.locator('#r-devis tbody tr'))).toEqual([
      `Bureau d'études Atlas DEV-2026-011 · Bureaux et rangements il y a 35 jours a expiré le ${court(jourDe(-5))} 3 284,400 DT jamais relancé WhatsApp E-mail`,
      `Restaurant La Voile DEV-2026-014 · Agencement de la salle il y a 21 jours valable jusqu'au ${court(jourDe(9))} 14 637,000 DT jamais relancé WhatsApp E-mail`]);
    // La recherche garde l'onglet, compte partout, et dit où sont les autres. Les onglets restent en place : rien ne bouge sous le curseur.
    await p.locator('#rel-q').fill('golfe');
    await expect.poll(() => p.locator('#rl-onglets [role=tab]').allInnerTexts().then((x) => x.map(net))).toEqual(['Aujourd\'hui 3', 'En attente', 'Contestées', 'Bientôt échues 1', 'Devis sans réponse']);
    expect(net(await p.locator('#r-devis').innerText())).toContain('Rien ne correspond à « golfe » ici');
    await p.locator('[data-vers-onglet=bientot]').click();
    await expect.poll(() => dit(p.locator('#r-bientot tbody tr'))).toEqual([`Hôtel Le Golfe ${e.numeros.s2} · Bibliothèque du salon dans 6 jours ${fr(jourDe(6))} 5 950,000 DT Paiement reçu…`]);
    // La recherche réduit la liste, pas la journée : la phrase du haut et « Relancer les 6 clients » ne bougent pas, même quand rien ne correspond.
    await p.locator('#rel-q').fill('zzz-aucun');
    await expect.poll(() => p.locator('#r-bientot').innerText().then(net)).toContain('Rien ne correspond à « zzz-aucun » ici');
    await p.locator('[data-onglet=jour]').click();
    expect([await phrase(p), net(await p.locator('#rl-tous').innerText())]).toEqual(['6 clients à relancer : 43 772,600 DT à récupérer, dont 12 400,000 DT depuis plus de 45 jours', 'Relancer les 6 clients']);
    await p.locator('#reset-f').click();
    await expect.poll(() => clients(p).then((x) => x.length)).toBe(6);
    // De l'accueil, « Voir les échéances » ouvre le bon onglet, pas la liste des retards.
    await aller('#/dashboard');
    await p.locator('#todo-more').click();
    await p.locator('[data-todo="echeances"]').first().click();
    await expect.poll(() => p.locator('#rl-onglets [aria-selected=true]').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('Bientôt échues 2');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un numéro ou une adresse qui manque se dit à sa place, se complète de la ligne, et le canal s\'ouvre', async () => {
    const e = await monterMenuiserie(a, 'sonia', { devis: false }), { p, erreurs, toast } = await e.ouvrir();
    const canaux = (id: string) => p.locator(`tr[data-groupe=${id}] .rl-canaux .btn:not(.ico)`).evaluateAll((x) => x.map((b) => `${b.classList.contains('rl-manque') ? '+ ' : ''}${b.textContent?.trim()}`));
    await p.locator('tr[data-groupe=hotel]').waitFor();
    expect(await canaux('hotel')).toEqual(['+ Portable', 'E-mail', 'Appeler']); // un fixe ne reçoit pas WhatsApp
    expect(await canaux('promo')).toEqual(['WhatsApp', 'E-mail', 'Appeler']);
    expect(await canaux('pharma')).toEqual(['WhatsApp', '+ E-mail', 'Appeler']);
    expect(await canaux('cafe')).toEqual(['+ Numéro', 'E-mail']);
    expect(await canaux('dent')).toEqual(['+ Numéro', '+ E-mail']);
    // D'une ligne à l'autre, « E-mail » reste sous « E-mail », et le ton ne touche pas le bouton d'à côté.
    const x = await p.locator('.rl-canaux > .rl-email').evaluateAll((l) => l.map((b) => Math.round(b.getBoundingClientRect().left)));
    expect(new Set(x).size, x.join()).toBe(1);
    expect(await p.locator('.rl-canaux').evaluateAll((l) => l.map((g) => { const t = g.querySelector('.level')?.getBoundingClientRect(), b = g.querySelector('.btn')?.getBoundingClientRect(); return !!t && !!b && t.right <= b.left; }))).toEqual([true, true, true, true, true, true]);
    await p.locator('[data-completer=cafe]').click();
    await fenetre(p).locator('[name=valeur]').fill('5512');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => fenetre(p).innerText().then(net)).toContain('« 5512 » est trop court : un numéro tunisien a huit chiffres.');
    await fenetre(p).locator('[name=valeur]').fill('55 120 987');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => canaux('cafe')).toEqual(['WhatsApp', 'E-mail', 'Appeler']);
    expect(await toast()).toContain('Gardé sur la fiche de Café de la Médina.');
    // Un portable s'ajoute au fixe, sans l'effacer.
    await p.locator('[data-completer=hotel]').click();
    expect(net(await fenetre(p).innerText())).toContain('Gardé sur sa fiche, à côté du 71 740 118');
    await fenetre(p).locator('[name=valeur]').fill('20 445 118');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => canaux('hotel')).toEqual(['WhatsApp', 'E-mail', 'Appeler']);
    await a.attendre(async () => ((await e.objet('clients', 'hotel')) as Obj).contenu.phone, { timeout: 10_000 }).toBe('71 740 118 / 20 445 118');
    await p.locator('[data-completer=dent][data-champ=email]').click();
    await fenetre(p).locator('[name=valeur]').fill('mansour');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => fenetre(p).innerText().then(net)).toContain('Cette adresse n\'est pas complète');
    await p.keyboard.press('Escape');
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('l\'appel note ce qu\'il répond : une date promise le met de côté jusqu\'au lendemain, et se redit si elle n\'est pas tenue', async () => {
    const e = await monterMenuiserie(a, 'karim', { devis: false }), { p, erreurs, cx, toast } = await e.ouvrir();
    await p.locator('[data-rel-client=hotel][data-par=appel]').click();
    const f = fenetre(p);
    expect(net(await f.innerText())).toMatch(/^Appeler Hôtel Le Golfe 71 740 118 Sonia Mabrouk Copier/);
    // Une promesse sans date se demande ; écrire la date choisit la réponse.
    await f.locator('[name=reponse][value=promet]').check();
    await f.locator('#ok').click();
    await expect.poll(() => f.innerText().then(net)).toContain('Quel jour a-t-il promis ?');
    await f.locator('[name=reponse][value=rien]').check();
    await choisirDate(p, 'promis', jourDe(3));
    expect(await f.locator('[name=reponse]:checked').getAttribute('value')).toBe('promet'); // et Tab, qui passe par l'autre date, ne la change pas
    // Il n'a parlé que des deux plus anciennes.
    await f.locator('.pop-case', { hasText: e.numeros.h3 ?? '?' }).locator('input').uncheck();
    await f.locator('[name=note]').fill('le virement part jeudi');
    await f.locator('#ok').click();
    await expect.poll(toast).toContain(`Hôtel Le Golfe : paiement promis pour le ${fr(jourDe(3))}.`);
    await expect.poll(() => p.locator('tr[data-groupe=hotel]').innerText().then(net)).toContain(`${e.numeros.h3} · Plinthes du restaurant 9 jours`);
    await p.locator('[data-onglet=attente]').click();
    const ligne = p.locator('tr[data-groupe^=hotel]');
    expect(await dit(ligne)).toEqual([`Hôtel Le Golfe 2 factures 62 jours depuis le ${depuis(62)} 17 260,500 Paiement promis pour le ${court(jourDe(3))} appelé le ${court(jourDe(0))} « le virement part jeudi » ${court(jourDe(4))} Paiement reçu…`]);
    await a.attendre(async () => { const d = ((await e.objet('documents', 'h2')) as Obj).contenu; return [d.remindAfter, (d.reminders as Obj[]).map((r) => [r.channel, r.promis, r.note, r.groupe])]; }, { timeout: 10_000 })
      .toEqual([jourDe(4), [['tel', jourDe(3), 'le virement part jeudi', true]]]);
    // Le lendemain de la promesse, sans paiement : il revient de lui-même, et la ligne le rappelle.
    await cx.clock.setFixedTime(new Date(`${jourDe(4)}T10:00:00+01:00`));
    await p.reload();
    await p.locator('[data-onglet=jour]').click({ timeout: 20_000 });
    await expect.poll(() => dit(p.locator('tr[data-groupe=hotel]')).then((x) => x.join())).toContain('Hôtel Le Golfe 3 factures');
    expect(net(await p.locator('tr[data-groupe=hotel] .rl-fait').innerText())).toContain(`devait payer le ${court(jourDe(3), jourDe(4))}`);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('l\'appel note aussi un désaccord ou un jour où rappeler, et « Annuler » remet tout en place', async () => {
    const e = await monterMenuiserie(a, 'lina', { devis: false }), { p, erreurs, toast } = await e.ouvrir();
    const appeler = async (id: string, k: string) => { await p.locator(`[data-rel-client=${id}][data-par=appel]`).click(); await fenetre(p).locator(`[name=reponse][value=${k}]`).check(); };
    const nombres = () => p.locator('#rl-onglets [role=tab]').allInnerTexts().then((x) => x.map(net));
    await p.locator('tr[data-groupe=promo]').waitFor();
    await appeler('promo', 'conteste');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => fenetre(p).innerText().then(net)).toContain('Écris ce qu\'il conteste');
    await fenetre(p).locator('[name=note]').fill('un placard sur deux est posé');
    await fenetre(p).locator('#ok').click();
    await expect.poll(nombres).toEqual(['Aujourd\'hui 8', 'En attente 2', 'Contestées 2', 'Bientôt échues 2']);
    expect(await toast()).toContain('Promotion Ezzahra : 1 facture contestée.');
    await p.locator('#toast-undo').click();
    await expect.poll(nombres).toEqual(['Aujourd\'hui 9', 'En attente 2', 'Contestées 1', 'Bientôt échues 2']);
    expect(net(await p.locator('tr[data-groupe=promo] .rl-fait').innerText())).toBe(`Relancé une fois le ${court(jourDe(-10))}, par WhatsApp`);
    // Demain par défaut ; un jour passé se refuse.
    await appeler('pharma', 'rappeler');
    await choisirDate(p, 'rappel', jourDe(-1));
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => fenetre(p).innerText().then(net)).toContain('Choisis un jour à venir.');
    await choisirDate(p, 'rappel', jourDe(2));
    await fenetre(p).locator('#ok').click();
    await expect.poll(nombres).toEqual(['Aujourd\'hui 8', 'En attente 3', 'Contestées 1', 'Bientôt échues 2']);
    // Reporter tout un client, sans appel : ses factures se rangent ensemble.
    await p.locator('[data-rowmenu="g:cafe"]').click();
    await p.locator('.row-menu').getByText('Ne pas relancer avant…').click();
    await choisirDate(p, 'remindAfter', jourDe(6));
    await fenetre(p).locator('#ok').click();
    await expect.poll(nombres).toEqual(['Aujourd\'hui 6', 'En attente 5', 'Contestées 1', 'Bientôt échues 2']);
    await p.locator('[data-onglet=attente]').click();
    expect(net(await p.locator('tr[data-groupe^=cafe]').innerText())).toContain(`2 factures 17 jours depuis le ${depuis(17)} 1 713,600 Mis de côté ${court(jourDe(6))}`);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('« Relancer les 6 clients » enchaîne : un message par client, « Passer » n\'écrit rien, et le bilan dit qui a été relancé', async () => {
    // L'hôtel a un portable, mais on lui écrit par e-mail depuis le début : la suite continue par e-mail.
    const e = await monterMenuiserie(a, 'imen', { devis: false, clients: CLIENTS.map((c) => (c.id === 'hotel' ? { ...c, phone: '98 740 118' } : c)) }), { p, erreurs } = await e.ouvrir('#/relances', { avant: guetterEnvois });
    await p.locator('#rl-tous').waitFor();
    expect(net(await p.locator('#rl-tous').innerText())).toBe('Relancer les 6 clients');
    // Un seul bouton vert : celui de tous. Les lignes n'en ont pas.
    expect(await p.locator('#r-wrap .btn-primary').count()).toBe(0);
    await p.locator('#rl-tous').click();
    const f = () => fenetre(p), titre = () => f().locator('h2').innerText(), rang = () => f().locator('.rl-suite span').innerText().then(net);
    // 1. L'hôtel, par e-mail comme la dernière fois : un message pour ses trois factures ; la note attend qu'on dise qu'il est parti.
    await expect.poll(titre).toBe('Relancer Hôtel Le Golfe');
    expect(await rang()).toBe('Client 1 sur 6');
    expect(await f().evaluate((x) => [x.scrollTop, document.activeElement?.id])).toEqual([0, 'ok']); // le haut de la fenêtre se voit, Entrée envoie
    expect(net(await f().locator('#rg-vers').innerText())).toBe('À compta@hotel-legolfe.example');
    await p.keyboard.press('Enter');
    await expect.poll(titre).toBe('Le message est-il parti ?');
    await p.locator('#rg-envoye').click();
    // 2. Lyon, qui n'a qu'une adresse. « Pas envoyé, passer » : rien ne se note.
    await expect.poll(titre).toBe('Relancer Agencement Lyon Sud');
    await f().locator('#ok').click();
    await p.locator('#rg-pas-envoye').click();
    // 3. Le promoteur : WhatsApp s'ouvre sur sa conversation, avec le lien de la facture, et le suivant est déjà là.
    await expect.poll(titre).toBe('Relancer Promotion Ezzahra');
    expect(await rang()).toBe('Client 3 sur 6');
    expect(net(await f().locator('#ok').innerText())).toBe('Ouvrir WhatsApp');
    await f().locator('#ok').click();
    await expect.poll(titre).toBe('Relancer Café de la Médina');
    await f().locator('#ok').click(); await p.locator('#rg-envoye').click();
    await expect.poll(titre).toBe('Relancer Pharmacie des Orangers');
    await f().locator('#ok').click();
    // 6. Ni numéro ni adresse : la fenêtre le demande, on passe.
    await expect.poll(titre).toBe('Relancer Cabinet dentaire Mansour');
    await f().locator('#ok').click();
    await expect.poll(() => f().innerText().then(net)).toContain('Le numéro WhatsApp du client manque.');
    await p.locator('#rl-passer').click();
    await expect.poll(titre).toBe('4 clients relancés');
    expect((await f().locator('.rl-bilan li').allInnerTexts()).map(net)).toEqual(['Hôtel Le Golfe e-mail 20 235,500 DT', 'Promotion Ezzahra WhatsApp 8 925,000 DT', 'Café de la Médina e-mail 1 713,600 DT', 'Pharmacie des Orangers WhatsApp 1 487,500 DT',
      'Agencement Lyon Sud passé 10 816,000 DT', 'Cabinet dentaire Mansour passé 595,000 DT']);
    const [w1, w2] = await wa(p), [m1] = await mails(p);
    expect(w1).toMatch(new RegExp(`^https://wa\\.me/21698412630\\?text=Bonjour,[\\s\\S]*${e.numeros.p1}[\\s\\S]*https?://`));
    expect(w2).toMatch(/^https:\/\/wa\.me\/21622905471\?text=/);
    expect(m1).toMatch(/^mailto:compta@hotel-legolfe\.example\?subject=Dernière relance : 3 factures/);
    await f().locator('[data-close]').last().click();
    expect(await clients(p)).toEqual(['Agencement Lyon Sud', 'Cabinet dentaire Mansour']);
    expect((await p.locator('#rl-onglets [role=tab]').allInnerTexts()).map(net).slice(0, 2)).toEqual(['Aujourd\'hui 2', 'En attente 9']);
    await a.attendre(async () => { const l = await e.lire(); return ['h1', 'h3', 'l1', 'p1', 'm2', 'o1', 'd1'].map((id) => { const d = l.find((x) => x.collection === 'documents' && x.cle === id)?.contenu as Obj, r = (d.reminders ?? []) as Obj[]; return `${id} ${r.length} ${r.length ? `${r[r.length - 1]?.channel} ${r[r.length - 1]?.level}` : ''}`.trim(); }); }, { timeout: 10_000 })
      .toEqual(['h1 3 email 3', 'h3 1 email 3', 'l1 0', 'p1 2 whatsapp 2', 'm2 1 email 1', 'o1 1 whatsapp 1', 'd1 0']);
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('« Arrêter là » rend la main sans perdre ce qui est fait, et « Annuler » retire la dernière note', async () => {
    const e = await monterMenuiserie(a, 'yassine', { devis: false }), { p, erreurs, toast } = await e.ouvrir('#/relances', { avant: guetterEnvois });
    await p.locator('#rl-tous').click();
    await fenetre(p).locator('#ok').click(); await p.locator('#rg-envoye').click();
    await expect.poll(() => fenetre(p).locator('h2').innerText()).toBe('Relancer Agencement Lyon Sud');
    await fenetre(p).getByRole('button', { name: 'Arrêter là' }).click();
    await expect.poll(toast).toBe('1 client relancé sur 6 : les autres t\'attendent dans la liste.');
    expect((await clients(p))[0]).toBe('Agencement Lyon Sud');
    // Une seule relance, puis le remords : la note s'en va, le client revient.
    await p.locator('[data-rel-client=promo][data-par=whatsapp]').click();
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => clients(p)).not.toContain('Promotion Ezzahra');
    await p.locator('#toast-undo').click();
    await expect.poll(() => clients(p)).toContain('Promotion Ezzahra');
    await a.attendre(async () => (((await e.objet('documents', 'p1')) as Obj).contenu.reminders as Obj[]).length, { timeout: 10_000 }).toBe(1);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('qui lit seulement voit la liste sans un geste ; quelques factures choisies se montrent ensemble', async () => {
    const e = await monterMenuiserie(a, 'hedi', { devis: false }), lecteur = await a.personne('lecteur');
    await a.admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = lower($1)', [lecteur.email, e.ent, ['lecture']]);
    const l = await e.ouvrir('#/relances', {}, lecteur.jeton);
    await expect.poll(() => clients(l.p).then((x) => x.length), { timeout: 15_000 }).toBe(6);
    expect(await l.p.locator('#rl-tous, [data-rel-client], [data-completer], .rl-ton').count()).toBe(0);
    await l.p.locator('[data-rowmenu="g:hotel"]').click();
    expect((await l.p.locator('.row-menu .rm-l').allInnerTexts()).map(net)).toEqual(['Ouvrir sa fiche', 'Relevé de compte du client…']);
    expect(l.erreurs).toEqual([]);
    await l.cx.close();
    // Depuis la liste des factures : deux à relancer, une contestée.
    const { p, erreurs } = await e.ouvrir('#/factures');
    for (const id of ['o1', 'd1', 'e1']) await p.locator(`tr[data-id=${id}] td.cx input`).check();
    await p.locator('.barre-choix').getByRole('button', { name: /Relancer/ }).click();
    await p.locator('#rel-choix').waitFor();
    expect(net(await p.locator('#rel-choix').innerText())).toBe('3 factures choisies : 2 à relancer · 1 contestée par le client, à régler avec lui Tout montrer');
    expect(await clients(p)).toEqual(['Pharmacie des Orangers', 'Cabinet dentaire Mansour']);
    expect(net(await p.locator('#rl-tous').innerText())).toBe('Relancer les 2 clients');
    expect(net(await p.locator('#r-litiges').innerText())).toContain('École Les Petits Pas');
    await p.locator('#rel-tout').click();
    await expect.poll(() => clients(p).then((x) => x.length)).toBe(6);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone : moins de trois écrans, des boutons au doigt, « Appeler » compose le numéro', async () => {
    const e = await monterMenuiserie(a, 'mouna');
    const { p, erreurs } = await e.ouvrir('#/relances', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await p.locator('tr[data-groupe=dent]').waitFor();
    const mesure = () => p.evaluate(() => ({ dehors: document.documentElement.scrollWidth - document.documentElement.clientWidth, haut: document.documentElement.scrollHeight / 844,
      petits: [...document.querySelectorAll<HTMLElement>('.rl-g > .btn')].filter((b) => b.getBoundingClientRect().height < 44).length,
      coupes: [...document.querySelectorAll<HTMLElement>('.rl-g > .btn:not(.ico)')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent) }));
    const m = await mesure();
    expect([m.dehors, m.petits, m.coupes]).toEqual([0, 0, []]);
    expect(m.haut).toBeLessThan(3);
    // Un étage par client : le ton, puis ses trois boutons et son menu d'un seul trait.
    expect(await p.locator('tr[data-groupe=promo] .rl-canaux > .btn').evaluateAll((l) => new Set(l.map((b) => Math.round(b.getBoundingClientRect().top))).size)).toBe(1);
    expect(net(await p.locator('tr[data-groupe=promo] .rl-ret').evaluate((x) => `${x.textContent}`))).toContain('22 jours');
    expect(await p.locator('tr[data-groupe=promo] [data-par=appel]').getAttribute('href')).toBe('tel:98412630');
    for (const t of ['attente', 'litiges', 'bientot', 'devis']) { await p.locator(`[data-onglet=${t}]`).click(); await p.locator(`#r-${t} tbody tr`).first().waitFor(); expect({ t, d: (await mesure()).dehors }).toEqual({ t, d: 0 }); }
    await p.setViewportSize({ width: 360, height: 780 });
    await p.locator('[data-onglet=jour]').click();
    expect((await mesure()).coupes).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 90_000);
});
