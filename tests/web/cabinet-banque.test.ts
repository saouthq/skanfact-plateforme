// La banque, à la souris (brique 40 ; docs/cabinet.md, C19 à C21 ; 1.206.0, l'écran en deux colonnes de la
// maquette docs/maquettes/cabinet/comptabilite.html). Les écrans sont ceux du Cabinet v10 ; le relevé se lit
// dans le navigateur, et tout s'écrit au serveur. Ce que le parcours vérifie, écran ET serveur :
//   - l'écran vide montre ce qui viendra ; un relevé CSV (un titre au-dessus du tableau) s'importe quand il se
//     boucle, et ce qui est sûr se rapproche d'office à l'import ; le compte et la banque se retiennent ;
//   - les lignes se rangent par ce qu'elles demandent (proposées, à traiter, rapprochées), le livre en face ;
//   - la proposée se rapproche à la touche Entrée, « Annuler » la défait ; « Valider la proposée » la repose ;
//   - l'écriture manquante s'écrit depuis la ligne : un brouillard, rapproché du même geste, la règle retenue ;
//   - le pied fait l'équation du relevé jusqu'au millime, l'état de rapprochement le montre ;
//   - tout se défait d'un coup, « Annuler » repose tout ; le relevé se retire sans toucher aux écritures ;
//   - au téléphone, des cartes : le tableau du bureau se cache, le livre en face garde ses tableaux.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la banque, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-banque-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const personne = async (nom: string) => {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };

  type Releve = { id: string; lignes: { id: string; niveau: string; rapprochement: { ecriture: string; rang: number; niveau: string; auto: boolean } | null }[] };
  const releves = async (ent: string, jeton: string) => (await api('GET', `/entreprises/${ent}/compta/releves?annee=2026`, jeton)).corps.releves as Releve[];

  it('l\'écran vide, puis un relevé s\'importe et se rapproche d\'office ; la proposée se rapproche à la touche Entrée et se défait ; l\'écriture manquante s\'écrit depuis la ligne ; l\'équation du relevé au millime, l\'état ; tout se défait et se repose ; au téléphone, des cartes', async () => {
    const associe = await personne('associe');
    const cab = await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' });
    const cabinet = String(cab.corps.id);
    const cafe = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Café des Arts' })).corps.entreprise);
    const saisir = async (date: string, piece: string, libelle: string, lignes: [string, string, string][]) =>
      String((await api('POST', `/entreprises/${cafe}/compta/ecritures`, associe, { date, journal: 'BQ', piece, libelle, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) })).corps.id);
    // Le solde de la banque au 1er mars ; le virement du client ; deux chèques du même montant, à deux jours d'écart.
    const nouveau = await saisir('2026-01-01', 'AN-1', 'Solde de la banque repris', [['532', '10000,500', ''], ['101', '', '10000,500']]);
    const virement = await saisir('2026-03-02', 'VIR-1', 'Virement du client Dupont, facture FA-2026-0042 de février', [['532', '1190,250', ''], ['411', '', '1190,250']]);
    const cheque1 = await saisir('2026-03-10', 'CHQ-1234', 'Chèque 1234', [['6061', '700', ''], ['532', '', '700']]);
    const cheque2 = await saisir('2026-03-12', 'CHQ-1235', 'Chèque 1235', [['6061', '700', ''], ['532', '', '700']]);
    expect((await api('POST', `/entreprises/${cafe}/compta/ecritures/valider`, associe, { ids: [nouveau, virement, cheque1, cheque2] })).statut).toBe(200);

    const erreurs: string[] = [];
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const aller = async () => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${cafe}/comptabilite/banque/2026`);
      await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
      await p.waitForTimeout(800);
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    };
    const fenetre = p.locator('#modal-root .modal').first();
    const menu = async (cle: string) => { await p.locator(`[data-rowmenu="${cle}"]`).first().click(); return p.getByRole('menuitem'); };
    // Une ligne du tableau (au bureau) et son groupe ; les pastilles de compte ; le pied.
    const ligne = (id: string | undefined) => p.locator(`table.bq-t [data-bq-ligne="${id}"]`);
    const groupes = async () => p.locator('table.bq-t [data-bq-ligne]').evaluateAll((ls) => ls.map((l) => (l as HTMLElement).dataset.groupe));
    const pied = () => p.locator('.bqp').innerText().then((t) => t.replace(/\s+/g, ' '));
    const annuler = () => p.locator('#toast').getByRole('button', { name: 'Annuler' }).click();
    // (1.207.0) Le geste d'une ligne se dit dans la carte, au-dessus de la liste (maquette), avec son « Annuler ».
    const annonce = () => p.locator('#bq-annonce').innerText().catch(() => '');

    // ── L'écran vide : l'aperçu de ce qui viendra, et l'import ──────────────────────────────────
    await aller();
    await expect.poll(() => p.locator('#view').innerText()).toMatch(/Le relevé n'est pas encore là/);
    // (1.209.0, maquette) L'import est une page de la Banque, avec ce qui est vérifié avant que rien n'entre.
    await p.locator('#bq-import').first().click();
    const imp = p.locator('.bqi-page');
    await imp.locator('[name=banque]').fill('BIAT');
    const csv = ['Relevé de compte BIAT — mars 2026', 'Date;Libellé;Référence;Débit;Crédit',
      '02/03/2026;VIR CLIENT DUPONT;R1;;1 190,250', '05/03/2026;PRLV STEG;R2;85,125;', '10/03/2026;CHQ 1234;R3;700,000;'].join('\r\n');
    const [fichier] = await Promise.all([p.waitForEvent('filechooser'), imp.locator('#rv-fichier').click()]);
    await fichier.setFiles({ name: 'releve-mars.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    await expect.poll(() => imp.locator('#rv-apercu').innerText()).toMatch(/3 lignes lues · mouvements 405,125/);
    expect(await imp.locator('[name=compte]').inputValue()).toBe('532');
    await imp.locator('[name=debut]').fill('10000,500');
    await imp.locator('[name=fin]').fill('10405,625');
    await expect.poll(() => imp.locator('#rv-fin-hint').innerText()).toMatch(/Ça tombe juste/);
    await expect.poll(() => imp.locator('.bqi-av').innerText()).toMatch(/Avant d'importer[\s\S]*La période : du 02\/03\/2026 au 10\/03\/2026, 3 mouvements[\s\S]*Le premier relevé de ce compte[\s\S]*Début \+ mouvements = la fin du relevé : aucune ligne ne manque[\s\S]*Aucune ligne n'est déjà dans un relevé de ce compte/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-banque-1-import.png') });
    await imp.getByRole('button', { name: 'Importer', exact: true }).click();
    // Ce qui est sûr se rapproche à l'import : le virement ; le chèque de 700 (deux en face) attend qu'on le confirme.
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 10_000 }).toBe('Relevé importé : 3 lignes, dont 1 rapprochée d\'office.');
    const [R] = await releves(cafe, associe);
    const [L1, L2, L3] = R?.lignes.map((l) => l.id) ?? [];
    expect(R?.lignes.map((l) => [l.rapprochement?.ecriture ?? null, l.rapprochement?.auto ?? null])).toEqual([[virement, true], [null, null], [null, null]]);
    await expect.poll(async () => ((await api('GET', `/cabinets/${cabinet}/reglages`, associe)).corps.contenu as { banques?: Record<string, unknown> }).banques?.BIAT).toBeTruthy();
    await expect.poll(async () => ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { banque?: unknown } }[])
      .find((f) => f.entreprise === cafe)?.contenu.banque).toEqual({ compte: '532', banque: 'BIAT' });

    // (1.217.0, maquette « bqvide ») Un mois sans relevé le dit, avec où en est le mois d'avant ; il ne montre pas celui de mars.
    await p.locator('[data-cp-mois="2026-04"]').click();
    await expect.poll(() => p.locator('.bq-ecran').first().innerText().then((t) => t.replace(/\s+/g, ' '))).toMatch(/^Banque · avril 2026 532 BIAT mars : 2 lignes encore à rapprocher · le relevé d'avril n'est pas encore là Le relevé d'avril n'est pas encore là Importe le fichier de la BIAT/);
    expect(await p.locator('.bq-f').count()).toBe(0);
    await p.locator('[data-cp-mois="2026-03"]').click();
    await p.locator('.bq-f').waitFor();

    // ── Les lignes rangées par ce qu'elles demandent, le livre en face ─────────────────────────
    await expect.poll(() => p.locator('.bq-f').innerText().then((t) => t.replace(/\s+/g, ' '))).toMatch(/3 Toutes 1 Rapprochées 1 Proposées 1 À traiter 0 En attente (du client|de \S+)/);
    expect(await groupes()).toEqual(['prop', 'dec']);
    // La pièce se nomme par son numéro, sans le code du journal devant (maquette : « FA-0919 · STEG »).
    expect(await ligne(L3).innerText()).toMatch(/CHQ-1234 · Chèque 1234[\s\S]*même montant/);
    expect(await ligne(L3).innerText()).not.toMatch(/BQ CHQ-1234/);
    expect(await ligne(L2).innerText()).toMatch(/Rien dans le livre en face/);
    // La proposée est choisie d'office ; le livre en face la montre, cochée, l'écart à zéro.
    await expect.poll(() => p.locator('.bq-livre').innerText()).toMatch(/en face de\s+CHQ 1234[\s\S]*CHQ-1234[\s\S]*écart 0/);
    // L'équation : le relevé, les deux lignes pas encore au livre, l'écriture du chèque pas encore en banque.
    expect(await pied()).toMatch(/Relevé au 10\/03 10 405,625 \+ 2 lignes pas encore au livre 785,125 − 1 écriture pas encore en banque 700,000 = Attendu au livre 532 10 490,750 Écart expliqué au millime/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-banque-2-deux-colonnes.png') });

    // ── La touche Entrée rapproche la proposée ; « Annuler » la défait ; « Valider la proposée » la repose ─
    await p.locator('.bq-aide').click();
    await p.keyboard.press('Enter');
    await expect.poll(annonce, { timeout: 10_000 }).toMatch(/^« CHQ 1234 » : Rapprochée avec CHQ-1234/);
    await expect.poll(async () => (await releves(cafe, associe))[0]?.lignes[2]?.rapprochement).toMatchObject({ ecriture: cheque1, auto: false });
    await p.locator('#bq-annuler').click();
    await expect.poll(async () => (await releves(cafe, associe))[0]?.lignes[2]?.rapprochement ?? null, { timeout: 10_000 }).toBeNull();
    await expect.poll(() => groupes()).toEqual(['prop', 'dec']);
    await p.locator('table.bq-t [data-bq-valider]').click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 10_000 }).toMatch(/^1 ligne rapprochée : chacune avec l'écriture proposée\./);
    await expect.poll(async () => (await releves(cafe, associe))[0]?.lignes[2]?.rapprochement?.ecriture).toBe(cheque1);

    // ── Une écriture d'un autre montant, trouvée par la recherche, ne se rapproche pas : l'écart se dit ──────
    await ligne(L2).click();
    await p.locator('#bq-cherche').fill('Solde');
    await p.locator('[data-bq-choix]', { hasText: 'AN-1' }).click();
    await expect.poll(() => p.locator('#bq-ecart-refus').innerText().catch(() => '')).toMatch(/Les deux montants ne sont pas égaux \(écart\s[\s\S]*\)/);
    expect(await p.locator('#bq-principal').count()).toBe(0);
    expect((await releves(cafe, associe))[0]?.lignes[1]?.rapprochement ?? null).toBeNull();
    await p.locator('#bq-cherche').fill('');
    await p.locator('#bq-cherche').press('Escape');

    // ── L'écriture manquante, depuis la ligne : un brouillard rapproché, et la règle retenue ────────
    // (CABSAISIE-21) Menu ouvert, la lettre annoncée au bout de l'entrée la joue : E écrit autre chose, pour CETTE ligne.
    await (await menu(`LIG:${L2}`)).filter({ hasText: 'Écrire autre chose…' }).waitFor();
    await p.keyboard.press('e');
    await expect.poll(() => fenetre.innerText()).toMatch(/Aucune règle ne reconnaît ce libellé/);
    // (CABSAISIE-20) Le journal se choisit dans ceux du dossier : BQ proposé, OD au choix, pas d'à-nouveaux.
    expect(await fenetre.locator('select[name=journal]').inputValue()).toBe('BQ');
    const opts = await fenetre.locator('select[name=journal] option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    expect(opts).toContain('OD');
    expect(opts).not.toContain('AN');
    await fenetre.locator('[name=compte]').fill('6061');
    // (1.390.288, essai A) La TVA comprise : un taux qui n'en est pas un se refuse sur sa case ; 19 sépare HT et TVA.
    await fenetre.locator('[name=tva]').fill('19x');
    await fenetre.getByRole('button', { name: 'Créer le brouillard' }).click();
    await expect.poll(() => p.locator('body').innerText()).toContain('« 19x » n\'est pas un taux');
    await fenetre.locator('[name=tva]').fill('19');
    await fenetre.locator('[name=retenir]').check();
    await fenetre.locator('[name=motif]').fill('STEG');
    await fenetre.getByRole('button', { name: 'Créer le brouillard' }).click();
    // (1.390.303) Trois appels se suivent (l'écriture, la règle, le rapprochement) : la fenêtre se ferme quand le dernier a
    // répondu, ou garde l'erreur dans sa case. On attend l'un ou l'autre et on lit l'erreur, s'il y en a une — la grande
    // vérification du 16/12/2026, sur une machine chargée, n'avait vu qu'un rapprochement encore vide au bout de 10 s.
    await expect.poll(async () => (await fenetre.isVisible().catch(() => false))
      ? ((await fenetre.locator('#bf-err').isVisible().catch(() => false)) ? `erreur : ${await fenetre.locator('#bf-err').innerText()}` : 'ouverte') : 'fermée', { timeout: 30_000 }).toBe('fermée');
    // (1.343.0) Plus de message en bas de l'écran : c'était la dernière ligne, et la carte du mois rapproché le dit.
    await expect.poll(async () => (await releves(cafe, associe))[0]?.lignes[1]?.rapprochement?.niveau ?? '', { timeout: 10_000 }).toBe('certain');
    const lu = (await releves(cafe, associe))[0];
    const steg = lu?.lignes[1]?.rapprochement;
    expect(steg).toMatchObject({ rang: 1, niveau: 'certain', auto: false });
    const ecrite = (await api('GET', `/entreprises/${cafe}/compta/ecritures?limite=500`, associe)).corps.ecritures as { id: string; statut: string; lignes: { compte: string; debit: string; credit: string }[] }[];
    expect(ecrite.find((e) => e.id === steg?.ecriture)).toMatchObject({ statut: 'brouillard', lignes: [{ compte: '532', debit: '0.000', credit: '85.125' },
      { compte: '6061', debit: '71.534', credit: '0.000' }, { compte: '4366', debit: '13.591', credit: '0.000' }] });
    expect(((await api('GET', `/cabinets/${cabinet}/reglages`, associe)).corps.contenu as { libelles?: unknown }).libelles).toEqual([{ motif: 'STEG', compte: '6061', tva: { taux: '19', compte: '4366' } }]);

    // ── Tout est rapproché : le mois le dit, le pied boucle, les règles et l'état se lisent ─────────
    // Le relevé rapproché en entier : la carte au milieu de l'écran (maquette), ses trois gestes.
    await expect.poll(() => p.locator('.bq-fini2').innerText()).toMatch(/Mars 2026 est rapproché jusqu'au 10\/03 à la BIAT[\s\S]*3 mouvements sur 3 ont leur écriture[\s\S]*Importer la suite de mars…[\s\S]*Revoir mars/);
    expect(await pied()).toMatch(/Relevé au 10\/03 10 405,625 = Attendu au livre 532 10 405,625 Écart expliqué au millime plus rien à écrire/);
    // Les règles se lisent aussi du ⋯ de la page : la carte du mois rapproché ne garde que ses trois gestes.
    await (await menu(`F:${cafe}`)).filter({ hasText: 'Les règles de la banque' }).click();
    // (1.209.0, maquette) Les règles sont une page de la Banque : la règle, son compte, les lignes de ce dossier qu'elle prend.
    await expect.poll(() => p.locator('.bqr-page').innerText()).toMatch(/Les règles de la banque · 1[\s\S]*STEG[\s\S]*les deux[\s\S]*6061[\s\S]*1\s*ici · la dernière le 05\/03/);
    // Une nouvelle règle dit ce qu'elle prendrait AVANT d'être enregistrée, et à quelle règle ces lignes allaient.
    await p.locator('#bqr-nouvelle').click();
    await p.locator('#bqr-motif').fill('PRLV STEG');
    await p.locator('#bqr-sens').selectOption('debit');
    await p.locator('#bqr-compte').fill('6062');
    await expect.poll(() => p.locator('#bqr-ap').innerText()).toMatch(/^Elle prendrait 1 ligne des relevés de ce dossier \(85,125\sDT\)\s*Les voir\s*1 ligne allait à « STEG » : celle-ci, plus précise, passe devant$/);
    // Un mot trop courant se refuse sur son champ : il prendrait n'importe quelle ligne.
    await p.locator('#bqr-motif').fill('VIR');
    await p.locator('#bqr-ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/« VIR » est trop courant dans les relevés/);
    expect(await p.locator('#bqr-motif').getAttribute('aria-invalid')).toBe('true');
    // Enregistrée, la règle bornée (débit) va au serveur et prend sa ligne ; « STEG » n'en prend plus aucune ici.
    await p.locator('#bqr-motif').fill('PRLV STEG');
    await p.locator('#bqr-ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/La règle « PRLV STEG » proposera le 6062 aux lignes qui la contiennent/);
    await expect.poll(() => p.locator('.bqr-t').innerText().then((t) => t.replace(/\s+/g, ' '))).toMatch(/STEG les deux 6061 .* 0 aucune ligne ici .* PRLV STEG débit 6062 .* 1 ici · la dernière le 05\/03/);
    await p.locator('#bqr-retour').click();
    await p.locator('.bq-fini2 [data-bq-etat]').click();
    // (1.209.0, maquette) L'état est une page : la feuille, « Joindre au dossier de révision », « Télécharger le PDF ».
    const etat = p.locator('.bqe-page');
    await expect.poll(() => etat.locator('.bqe').innerText()).toMatch(/Solde du relevé au 10\/03\/2026\s+10\s405,625[\s\S]*Solde du livre au 10\/03\/2026\s+10\s405,625[\s\S]*Les deux soldes rectifiés sont égaux : 10\s405,625\sDT/);
    expect(await etat.locator('.bq-h').innerText()).toMatch(/définitif : chaque ligne du relevé a son écriture/);
    expect(await etat.locator('.bqe').getAttribute('class')).not.toMatch(/prov/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-banque-3-etat.png') });
    // Joint : le PDF va au classeur du client, au mois du relevé, dans « Le travail du cabinet » ; rouvert, la page le sait.
    await etat.getByRole('button', { name: 'Joindre au dossier de révision' }).click();
    await expect.poll(() => p.locator('#bqe-joint').innerText(), { timeout: 20_000 }).toMatch(/^\s*Joint au classeur du dossier : Mars 2026 › Le travail du cabinet\. Le voir dans le classeur$/);
    const docs = (await api('GET', `/cabinets/${cabinet}/classeur/${cafe}/documents`, associe)).corps.documents as { titre: string; periode: string; rubrique: string; raison: string; fichier: { type: string } }[];
    expect(docs.filter((d) => d.titre.startsWith('État de rapprochement')).map((d) => [d.titre, d.periode, d.rubrique, d.raison, d.fichier.type]))
      .toEqual([['État de rapprochement du relevé 532 BIAT au 10/03/2026', '2026-03', 'piece', 'banque', 'application/pdf']]);
    await p.locator('#bqe-retour').click();
    await p.locator('.bq-fini2 [data-bq-etat]').click();
    await expect.poll(() => p.locator('#bqe-joint').innerText()).toMatch(/^\s*Déjà au classeur depuis le \d\d\/\d\d\/\d{4}/);
    expect(await etat.getByRole('button', { name: 'Joindre à nouveau (remplace)' }).count()).toBe(1);
    // (1.390.233, essai A du 11/07/2028) Un écart non expliqué le laisse provisoire : une écriture de février au 532 (avant le
    // relevé, que rien ne rectifie) fait un écart de 18,375 ; la page ne se dit plus « définitif », la feuille porte PROVISOIRE.
    const fevrier = await saisir('2026-02-15', 'OD-7', 'Remise oubliée', [['532', '18,375', ''], ['471', '', '18,375']]);
    expect((await api('POST', `/entreprises/${cafe}/compta/ecritures/valider`, associe, { ids: [fevrier] })).statut).toBe(200);
    await p.reload();
    await p.locator('.bq-fini2 [data-bq-etat]').click({ timeout: 20_000 });
    await expect.poll(() => etat.locator('.bqe').innerText(), { timeout: 15_000 }).toMatch(/Écart non expliqué : [−-]?18,375\sDT/);
    expect(await etat.locator('.bq-h').innerText()).toMatch(/provisoire : chaque ligne du relevé a son écriture, mais un écart de [−-]?18,375\sDT reste à expliquer/);
    expect(await etat.locator('.bqe').getAttribute('class')).toMatch(/prov/);
    expect(await etat.locator('.bqe-p').innerText()).toMatch(/provisoire : un écart reste à expliquer/);
    await p.locator('#bqe-retour').click();
    // Un relevé de mai alors qu'avril n'est pas là : refusé avant que rien n'entre, avec ce qui débloque.
    await p.locator('.bq-fini2 #bq-import').click();
    const mai = ['Date;Libellé;Débit;Crédit', '04/05/2026;VIR CLIENT DUPONT;;300,000'].join('\r\n');
    const [fMai] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.bqi-page #rv-fichier').click()]);
    await fMai.setFiles({ name: 'releve-mai.csv', mimeType: 'text/csv', buffer: Buffer.from(mai, 'utf8') });
    await expect.poll(() => p.locator('#rv-trou').innerText().catch(() => '')).toMatch(/^Ce relevé est celui de mai : celui d'avril manque\s*Rien n'est importé[\s\S]*Dernier relevé importé\s*mars · fin 10\s405,625\sDT\s*du 02\/03\/2026 au 10\/03\/2026\s*Avril\s*pas encore importé\s*Ce fichier\s*mai · 1 mouvement[\s\S]*le fichier est bien un relevé de la BIAT, 532\s*aucun doublon\s*Importer d'abord celui d'avril…/);
    // (1.385.5, issue 11 constat 22) Le titre nomme le mois du fichier choisi (mai), plus celui qu'on attendait (avril).
    expect((await p.locator('.bqi-page #rv-titre').innerText()).replace(/\s+/g, ' ')).toMatch(/^Importer le relevé de mai · 532/);
    // (1.218.0, maquette) Le refus prend la page : le formulaire se cache, « L'importer quand même » le rend.
    expect(await p.locator('.bqi-page .bqi-2').isVisible()).toBe(false);
    expect(await p.locator('.bqi-page #ok').isDisabled()).toBe(true);
    // Le solde de début proposé est la fin du relevé de mars (le chiffre de la banque).
    expect(await p.locator('.bqi-page [name=debut]').inputValue()).toMatch(/^10\s405,625$/);
    // (1.384.6, issue 11 constat 22) Un autre compte bancaire : le solde de début n'est plus celui de l'ancien compte.
    await p.locator('.bqi-page [name=compte]').evaluate((c: HTMLInputElement) => { c.value = '5321'; c.dispatchEvent(new Event('change', { bubbles: true })); });
    await expect.poll(() => p.locator('.bqi-page [name=debut]').inputValue()).not.toMatch(/405,625/);
    await p.locator('.bqi-page [name=compte]').evaluate((c: HTMLInputElement) => { c.value = '532'; c.dispatchEvent(new Event('change', { bubbles: true })); });
    await expect.poll(() => p.locator('.bqi-page [name=debut]').inputValue()).toMatch(/^10\s405,625$/);
    // Une fin tapée qui ne tombe pas juste : l'écart est chiffré (10 405,625 + 300 = 10 705,625 ; tapé 10 700).
    // (Le formulaire est caché sous le refus du mois manquant : la case se remplit sans la souris.)
    await p.locator('.bqi-page [name=fin]').evaluate((c: HTMLInputElement) => { c.value = '10700'; c.dispatchEvent(new Event('input', { bubbles: true })); });
    await expect.poll(async () => ((await p.locator('.bqi-page #rv-fin-hint').textContent()) ?? '').replace(/[\u00a0\u202f]/g, ' ')).toBe('début + mouvements donne 10 705,625 DT : 5,625 DT d\'écart avec cette fin');
    await p.locator('.bqi-page').locator('.bq-h [data-close]').click();

    // ── Au téléphone : des cartes ; le tableau du bureau se cache ; le livre en face garde ses tableaux ─
    await p.setViewportSize({ width: 390, height: 860 });
    await p.locator('#bq-revoir').click();
    await expect.poll(() => p.locator('table.bq-t').isVisible()).toBe(false);
    // (1.343.0) Revoir un mois tout rapproché, c'est voir ses lignes : elles sont dépliées d'office, sans « Les voir ».
    expect(await p.locator('.bq-km [data-bq-voir]').count()).toBe(0);
    await p.locator('.bq-km [data-bq-ligne]').first().waitFor();
    // Rien ne déborde : le mois rapproché (sa phrase, son bouton) tient dans la carte, la carte dans l'écran.
    await expect.poll(() => p.locator('.bq-fini').innerText()).toMatch(/est rapproché/);
    expect(await p.evaluate(() => {
      const e = document.querySelector('.bq-ecran') as HTMLElement, parent = e.parentElement as HTMLElement;
      return [e.getBoundingClientRect().width <= parent.clientWidth + 1, document.documentElement.scrollWidth <= document.documentElement.clientWidth];
    })).toEqual([true, true]);
    await expect.poll(() => p.locator('.bq-km [data-bq-ligne]').count()).toBeGreaterThan(0);
    // Le livre en face d'une rapprochée montre son écriture : un vrai tableau, pas des cartes. On choisit le virement,
    // dont le libellé est long : une écriture au libellé court tiendrait même dans un tableau qui déborde.
    await p.locator(`.bq-km [data-bq-ligne="${L1}"]`).click();
    await expect.poll(() => p.locator('table.bq-ec').first().innerText().catch(() => '')).toMatch(/facture FA-2026-0042/);
    // (1.324.2) Les cartes se posent à l'image qui suit un changement (telephone.js) : on lit après deux images, sinon on lit
    // un tableau que personne n'a encore regardé (la preuve « banque 10 » restait verte la nuit).
    expect(await p.evaluate(() => new Promise<boolean[]>((ok) => requestAnimationFrame(() => requestAnimationFrame(() =>
      ok([...document.querySelectorAll('table.bq-ec')].map((t) => t.getAttribute('data-cartes') === 'oui'))))))).not.toContain(true);
    // Et il tient dans son cadre : la colonne Crédit n'en sort pas.
    expect(await p.locator('table.bq-ec').first().evaluate((t) => [t.scrollWidth <= t.clientWidth + 1, t.getBoundingClientRect().right <= (t.closest('.bq-livre') as HTMLElement).getBoundingClientRect().right])).toEqual([true, true]);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-banque-4-telephone.png'), fullPage: true });
    await p.setViewportSize({ width: 1440, height: 900 });

    // ── Tout défaire d'un coup ; « Annuler » repose chaque ligne sur son écriture, l'automatique gardé ─
    const avant = (await releves(cafe, associe))[0]?.lignes.map((l) => [l.rapprochement?.ecriture, l.rapprochement?.rang, l.rapprochement?.auto]);
    // Les gestes du relevé vivent dans le ⋯ de la page (maquette : deux boutons seulement à côté du relevé).
    await (await menu(`F:${cafe}`)).filter({ hasText: 'Défaire tous les rapprochements' }).click();
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/^3 rapprochements défaits\./);
    expect((await releves(cafe, associe))[0]?.lignes.map((l) => l.rapprochement)).toEqual([null, null, null]);
    await annuler();
    await expect.poll(async () => (await releves(cafe, associe))[0]?.lignes.map((l) => [l.rapprochement?.ecriture, l.rapprochement?.rang, l.rapprochement?.auto]), { timeout: 10_000 }).toEqual(avant);

    // ── Retirer le relevé : les écritures restent ─────────────────────────────────────────────
    await (await menu(`F:${cafe}`)).filter({ hasText: 'Retirer ce relevé' }).click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Retirer' }).click();
    await expect.poll(async () => (await releves(cafe, associe)).length, { timeout: 10_000 }).toBe(0);
    expect(((await api('GET', `/entreprises/${cafe}/compta/ecritures?limite=500`, associe)).corps.ecritures as unknown[]).length).toBe(6);
    expect(L1).toBeTruthy();
    expect(erreurs).toEqual([]);
  }, 180_000);

  // (1.390.385, essai du cabinet) N22 : « Créer le brouillard » enchaîne l'écriture puis le rapprochement ; le second clic,
  // pendant que la suite partait, écrivait les frais une seconde fois. N21 : un compte à découvert se lit avec son signe.
  it('des clics répétés n\'écrivent les frais qu\'une fois ; un rapprochement qui échoue le dit sans réécrire ; le découvert a son signe', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Garage du Lac' })).corps.entreprise);
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-03-02', journal: 'OD', piece: 'OD-1', libelle: 'Honoraires', lignes: [{ compte: '6226', debit: '100,000' }, { compte: '401', credit: '100,000' }] })).statut).toBe(201);
    expect((await api('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: 2026, compte: '532', banque: 'BIAT', fichier: 'mars.csv', empreinte: 'd'.repeat(64), soldeDebut: '-12000,000', soldeFin: '-12832,680', lignes: [
      { date: '2026-03-05', libelle: 'FRAIS TENUE DE COMPTE', reference: '', montant: '-32,680' },
      { date: '2026-03-28', libelle: 'PRLV CNSS T1', reference: '', montant: '-800,000' }] })).statut).toBe(201);
    const banque = async () => ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as { journal: string; libelle: string }[]).filter((e) => e.journal === 'BQ').length;
    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/banque/2026`);
    await p.locator('table.bq-t [data-bq-ligne]').first().waitFor({ timeout: 20_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    // N21 : le relevé finit à découvert ; les deux bouts de l'équation portent leur signe.
    await expect.poll(async () => (await p.locator('.bqp-eq').innerText().catch(() => '')).replace(/\s+/g, ' ')).toMatch(/^Relevé au \d\d\/03 [-−]12 832,680 /);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-banque-385-decouvert.png') });

    const fenetre = p.locator('#modal-root .modal').first();
    const ecrire = async (libelle: string, compte: string) => {
      await p.locator('table.bq-t [data-bq-ligne]').filter({ hasText: libelle }).locator('td').nth(1).click();
      await expect.poll(() => p.locator('.bq-lh').innerText()).toContain(libelle);
      await p.keyboard.press('e');
      await fenetre.locator('[name=compte]').fill(compte);
      await fenetre.locator('[name=compte]').press('Tab');
    };
    // N22 : l'écriture met 0,7 seconde, le rapprochement deux ; on clique tant que la fenêtre est là.
    await p.route('**/compta/ecritures', async (r) => { if (r.request().method() === 'POST') await new Promise((ok) => setTimeout(ok, 700)); await r.continue(); });
    await p.route('**/rapprochements', async (r) => { await new Promise((ok) => setTimeout(ok, 2_000)); await r.continue(); });
    await ecrire('FRAIS TENUE', '6275');
    const creer = fenetre.getByRole('button', { name: 'Créer le brouillard' });
    for (let i = 0; i < 12 && await creer.isVisible().catch(() => false); i++) { await creer.click({ force: true, timeout: 500 }).catch(() => undefined); await p.waitForTimeout(200); }
    await expect.poll(async () => (await releves(ent, associe))[0]?.lignes[0]?.rapprochement?.niveau ?? '', { timeout: 15_000 }).toBe('certain');
    await expect.poll(() => fenetre.isVisible().catch(() => false)).toBe(false);
    expect(await banque()).toBe(1);

    // Le rapprochement échoue après l'écriture : la fenêtre se ferme et dit ce qui reste, au lieu d'inviter à recommencer.
    await p.unroute('**/rapprochements');
    await p.route('**/rapprochements', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"erreur":"indisponible","message":"Le serveur est occupé."}' }));
    await ecrire('PRLV CNSS', '4531');
    await creer.click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 15_000 }).toMatch(/^Le brouillard est créé, mais pas rapproché : [\s\S]*Choisis-le en face de la ligne\./);
    expect(await fenetre.isVisible().catch(() => false)).toBe(false);
    expect(await banque()).toBe(2);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
