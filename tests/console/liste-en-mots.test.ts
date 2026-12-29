// La liste des clients et les gestes en lot, dits en mots (1.390.478 ; web/console/src/liste.ts, lots.ts, tableur.ts), purs :
//   - deux textes par case, au plus, et rien ne se redit d'une case à l'autre : l'état dit où il en est, l'offre ce qu'il a, l'échéance le jour qui vient ;
//   - un onglet pose un état ou une vue, jamais les deux ; il compte avec les mêmes chiffres que la liste ;
//   - un geste en lot dit pour chacun ce qu'on ferait, pourquoi on en laisse un de côté, et le message qu'il lira ;
//   - un fichier pour tableur garde un texte en texte.
import { describe, expect, it } from 'vitest';
import {
  arriveeEnMots, AUTRES_VUES, cabinetEnMots, echeanceDeLaLigne, etatDeLaLigne, jourCompte, jourDeLArrivee, nDeLOnglet, numerosDePages, offreDeLaLigne, offreDuGroupe, ONGLETS, ongletDe,
  sousLeNom, usageEnMots, vuEnMots, VUES, type AbonnementDuCabinet, type Arrivee, type CabinetDeLigne, type Ligne, type LigneOrg,
} from '../../web/console/src/liste.ts';
import { boutonEnMots, faitEnMots, gardeEnMots, GESTES_DE_LOT, messageATous, messageDeRelance, raisonEnMots, type Garde, type Raison } from '../../web/console/src/lots.ts';
import { celluleCsv, lignesCsv } from '../../web/console/src/tableur.ts';
import '../../web/console/src/textes.ts';

// Mardi 29 décembre 2026.
const AUJ = '2026-12-29';
const net = (s: string | null) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ');
const FAITS: Ligne['faits'] = { connu: true, essaiJusquAu: null, payeJusquAu: null, offre: null, periodicite: null, resilieLe: null, suspenduLe: null, offert: false, bacASable: false, tenuParCabinet: false };
const ESSENTIEL = { offre: 'essentiel', periodicite: 'mensuel' } as const;
const plus = (p: Partial<Ligne['enPlus']> = {}): Ligne['enPlus'] => ({ piecesMois: 9, essaiJours: 30, prolonge: 0, prolongeUneFois: false, attend: null, ...p });
const facture = (reste: string | null) => ({ ...ESSENTIEL, etat: reste ? 'emise' : 'preparee', reste, devise: 'TND', echeance: '2026-12-25' });
const ligne = (etat: Ligne['etat'], p: Partial<Ligne> = {}): Ligne => ({
  id: 'e', raisonSociale: 'Café Le Patio', matricule: null, active: true, creeLe: '2026-12-05T08:00:00Z', organisation: { id: 'o', type: 'independant', nom: 'Café Le Patio' }, tenuePar: null,
  proprietaire: { nom: 'Yosra Khelifi', email: 'yosra@exemple.tn' }, membres: 2, derniereActivite: null, pieces: 9, faits: FAITS, etat, echeance: null, parAn: null, enPlus: plus(), vues: ['tout'], gestes: [],
  numero: 'E-0008', ville: 'Hammamet', ...p,
});
const essai: Ligne['etat'] = { etat: 'essai', jusquAu: '2027-01-04', jours: 6 }, grace: Ligne['etat'] = { etat: 'en_retard', echeance: '2026-12-25', lectureSeuleLe: '2027-01-02', jours: 4, apresEssai: false };
const actif = (resilie = false): Ligne['etat'] => ({ etat: 'actif', ...ESSENTIEL, jusquAu: '2027-01-28', jours: 30, resilie });
const lecture = (raison: 'essai_termine' | 'non_renouvele' | 'resilie' | 'suspendu'): Ligne['etat'] => ({ etat: 'lecture_seule', depuis: '2026-12-26', raison });
// La ligne entière, comme on la lit : l'état, l'offre, l'échéance.
const lue = (e: Ligne) => { const s = etatDeLaLigne(e, AUJ), o = offreDeLaLigne(e), d = echeanceDeLaLigne(e, AUJ); return [[s.dit, s.sous], [o.dit, o.sous], [d.jour, d.sous]].map((c) => c.filter(Boolean).map(net).join(' | ')); };

describe('une ligne de la liste, en mots', () => {
  it('l\'état, l\'offre et l\'échéance, chacun en deux textes, et rien ne se dit deux fois', () => {
    const arriere = { faits: { ...FAITS, ...ESSENTIEL } };
    const cas: [string, Ligne, string[]][] = [
      ['un essai tranquille', ligne(essai, { echeance: '2027-01-04' }), ['essai', 'essai, 30 jours', '4 janv. | dans 6 j']],
      ['un essai que son cabinet a amené', ligne(essai, { echeance: '2026-12-30', remise: { nature: 'cabinet', taux: 20 }, venuePar: { cabinet: 'Expertise Carthage', depuis: '2026-12-01' } }), ['essai', 'essai, 30 jours | −20 % la 1re année', '30 déc. | demain']],
      ['un essai prolongé', ligne(essai, { enPlus: plus({ prolonge: 7 }) }), ['essai', 'essai, 30 jours | prolongé de 7 jours', '']],
      ['un essai qui n\'a rien fait', ligne(essai, { vues: ['tout', 'a_appeler'] }), ['essai | n\'a encore rien fait', 'essai, 30 jours', '']],
      ['un essai qui a choisi, sa facture à émettre', ligne(essai, { enPlus: plus({ attend: facture(null) }) }), ['essai | sa facture est à émettre', 'Essentiel, au mois | choisi pendant l\'essai', '']],
      ['un essai qui a sa facture', ligne(essai, { enPlus: plus({ attend: facture('47.410') }) }), ['essai | 47,410 DT à payer', 'Essentiel, au mois | choisi pendant l\'essai', '']],
      ['un abonné', ligne(actif(), { ...arriere, echeance: '2027-01-28' }), ['abonné', 'Essentiel, au mois', '28 janv. | dans 30 j']],
      ['un abonné qui a résilié', ligne(actif(true), { faits: { ...FAITS, ...ESSENTIEL, resilieLe: '2027-01-28' }, echeance: '2027-01-28' }), ['abonné | s\'arrête à l\'échéance', 'Essentiel, au mois | résilié le 28 janv.', '28 janv. | dans 30 j']],
      ['un abonné qui se tait', ligne(actif(), { risque: { signes: ['silencieux', 'usage_en_baisse'], usage: { trente: 2, avant: 9 } } }), ['abonné | pas ouverte depuis 10 j', 'Essentiel, au mois', '']],
      ['une grâce, sa facture due', ligne(grace, { ...arriere, echeance: '2027-01-02', enPlus: plus({ attend: facture('47.410') }) }), ['en grâce | 47,410 DT à payer', 'Essentiel, au mois | échue le 25 déc.', '2 janv. | lecture seule dans 4 j']],
      ['une grâce sans offre', ligne({ ...grace, apresEssai: true }, { echeance: '2027-01-02' }), ['en grâce | aucune offre choisie', 'aucune offre choisie | essai fini le 25 déc.', '2 janv. | lecture seule dans 4 j']],
      ['une grâce qui attend notre facture : aucun jour ne se promet', ligne({ ...grace, attend: true }, { ...arriere, echeance: '2027-01-02', enPlus: plus({ attend: facture(null) }) }), ['en grâce | sa facture est à émettre', 'Essentiel, au mois | échue le 25 déc.', 'après l\'envoi de sa facture']],
      ['une lecture seule', ligne(lecture('non_renouvele'), arriere), ['lecture seule | depuis le 26 déc.', 'Essentiel, au mois | pas renouvelé', '']],
      ['un essai fini sans offre', ligne(lecture('essai_termine'), { faits: { ...FAITS, essaiJusquAu: '2026-12-18' } }), ['lecture seule | depuis le 26 déc.', 'aucune offre choisie | essai fini le 18 déc.', '']],
      ['suspendue par nous', ligne(lecture('suspendu'), arriere), ['lecture seule | depuis le 26 déc.', 'suspendu par SkanFact', '']],
      ['un dossier tenu', ligne({ etat: 'hors', raison: 'tenu_par_cabinet' }, { tenuePar: 'Fiduciaire du Golfe' }), ['sans échéance', 'pas abonné | tenu par Fiduciaire du Golfe', '']],
    ];
    for (const [nom, e, attendu] of cas) expect(lue(e), nom).toEqual(attendu);
    // Depuis ce matin, sans la date ; l'an dernier, avec son année : « depuis le 26 déc. » se lirait de la semaine passée.
    expect(etatDeLaLigne(ligne({ ...lecture('non_renouvele'), depuis: AUJ } as Ligne['etat']), AUJ).sous).toBe('depuis ce matin');
    expect(etatDeLaLigne(ligne({ ...lecture('non_renouvele'), depuis: '2025-12-26' } as Ligne['etat']), AUJ).sous).toBe('depuis le 26/12/2025');
    expect(net(echeanceDeLaLigne(ligne(actif(), { echeance: '2027-12-22' }), AUJ).jour)).toBe('22/12/2027');
  });

  it('ce qui presse se lit en orange, une couleur et une forme par état ; un signe se tait là où une colonne le dit déjà', () => {
    const ton = (e: Ligne, signes = true) => { const s = etatDeLaLigne(e, AUJ, signes); return [s.ton, s.alerte, s.sous === null ? '' : 'dit']; };
    expect(ton(ligne(essai))).toEqual(['calme', false, '']);
    expect(ton(ligne(essai, { vues: ['a_appeler'] }))).toEqual(['attend', true, 'dit']);
    expect(ton(ligne(actif()))).toEqual(['bon', false, '']);
    expect(ton(ligne(grace))).toEqual(['attend', true, 'dit']);
    expect(ton(ligne(lecture('non_renouvele')))).toEqual(['mal', false, 'dit']);
    const tait = ligne(actif(), { risque: { signes: ['silencieux'], usage: null } }), bloque = ligne(essai, { arrivee: { jours: 9, marches: [], franchies: 2, suivante: 'premiere_piece', bloquee: { marche: 'premiere_piece', depuis: 4 } } });
    expect([ton(tait), ton(tait, false)]).toEqual([['bon', true, 'dit'], ['bon', false, '']]);
    expect(net(etatDeLaLigne(bloque, AUJ).sous)).toBe('bloqué : première pièce');
    expect(etatDeLaLigne(bloque, AUJ, false).sous).toBeNull();
    // Trois jours ou moins : l'échéance se lit en orange.
    expect(['2027-01-01', '2027-01-02'].map((echeance) => echeanceDeLaLigne(ligne(actif(), { echeance }), AUJ).proche)).toEqual([true, false]);
  });

  it('où en est une arrivée, ce qu\'elle a émis, quand on l\'a vue', () => {
    const a = (p: Partial<Arrivee>): Arrivee => ({ jours: 16, franchies: 4, suivante: 'abonnee', bloquee: null, marches: [{ id: 'abonnee', faite: false, le: null, avant: '2027-01-12' }], ...p });
    const ou = (x: Arrivee) => { const m = arriveeEnMots(x); return [net(m.texte), m.alerte]; };
    expect(ou(a({}))).toEqual(['abonnement payé d\'ici le 12/01', false]);
    expect(ou(a({ bloquee: { marche: 'premiere_facture', depuis: 15 } }))).toEqual(['première facture : 15 j de retard', true]);
    expect(arriveeEnMots(a({ suivante: null, marches: [] })).texte).toBe('arrivée complète');
    expect([jourCompte(a({})), jourDeLArrivee(a({})), jourDeLArrivee(a({ jours: 45 }))].map(net)).toEqual(['jour 17', 'jour 17 sur 30', 'jour 46 · après les 30 jours']);
    expect([{ trente: 0, avant: 8 }, { trente: 1, avant: 8 }, { trente: 12, avant: 13 }, null].map((u) => net(usageEnMots(u))))
      .toEqual(['aucune pièce en 30 j, 8 avant', 'une pièce en 30 j, 8 avant', '12 pièces en 30 j, 13 avant', 'aucune pièce émise ces 60 jours']);
    const vu = (le: string | null) => net(vuEnMots(le, AUJ).dit);
    expect([null, '2026-12-29T07:00:00Z', '2026-12-28T20:00:00Z', '2026-12-26T09:00:00Z', '2026-12-17T09:00:00Z', '2025-12-17T09:00:00Z'].map(vu)).toEqual(['jamais', 'aujourd\'hui', 'hier', 'il y a 3 jours', 'le 17/12', 'le 17/12/2025']);
    expect(net(vuEnMots('2026-12-28T20:00:00Z', AUJ).titre)).toBe('28/12/2026, 21:00');
  });

  it('un groupe, un cabinet, un dossier tenu ; ce qui se lit sous le nom', () => {
    const org = (sorte: LigneOrg['sorte'], societes: Ligne[] = [ligne(essai)]): LigneOrg => ({ id: 'o', sorte, numero: sorte === 'cabinet' ? 'C-0002' : 'E-0008', nom: 'x', ville: sorte === 'cabinet' ? null : 'Sfax', cabinet: null, parAnHt: null, attenduHt: null, usage: 0, vu: null, societes });
    expect([org('entreprise'), org('groupe', [ligne(essai), ligne(essai)]), org('tenu'), org('cabinet', [])].map(sousLeNom)).toEqual([['Sfax', 'E-0008'], ['Groupe de 2', 'Sfax'], ['Dossier tenu', 'Sfax', 'E-0008'], ['Cabinet', 'C-0002']]);
    const o = offreDuGroupe([ligne(actif(), { faits: { ...FAITS, ...ESSENTIEL } }), ligne(actif(), { faits: { ...FAITS, offre: 'complet', periodicite: 'mensuel' }, remise: { nature: 'groupe', taux: 10 } })]);
    expect([o.dit, net(o.sous)]).toEqual(['Essentiel + Complet', '−10 %, remise de groupe']);
    const ab = (p: Partial<AbonnementDuCabinet>): CabinetDeLigne => ({ id: 'c', nom: 'x', associes: [], collaborateurs: 3, comptes: { client: 4, tenu: 9, en_attente: 0 }, derniereActivite: null,
      abonnement: { etat: 'gratuit', categorie: 'hors', payants: 0, parAnHt: null, attendu: false, echeance: null, jusquAu: null, depuis: null, reporteAu: null, suspendu: false, offert: false, sansEditeur: false, ...p } });
    const dit = (c: CabinetDeLigne) => { const x = cabinetEnMots(c, AUJ); return [x.etat.sous, x.offre.dit, x.offre.sous, x.echeance.jour].map(net); };
    expect(dit(ab({}))).toEqual(['', 'gratuit', '9 dossiers tenus', '']);
    expect(dit(ab({ etat: 'a_payer', categorie: 'en_retard', payants: 6, echeance: '2027-01-05' }))).toEqual([expect.stringContaining('05/01/2027'), '6 dossiers payants', '9 dossiers tenus', '5 janv.']);
  });

  it('les onglets : un état ou une vue, jamais les deux ; chacun compte avec la liste ; les pages sautées se voient', () => {
    const tous = [...ONGLETS, ...AUTRES_VUES];
    expect(tous.filter((o) => o.etat !== null && o.vue !== 'tout')).toEqual([]);
    expect(new Set(tous.map((o) => o.cle)).size).toBe(tous.length);
    // Chaque vue du métier et chaque état a sa place ; une adresse d'avant qui porte les deux ouvre la vue.
    expect(VUES.map((v) => ongletDe(v, null).vue)).toEqual([...VUES]);
    expect((['essai', 'actif', 'en_retard', 'lecture_seule', 'hors'] as const).map((e) => ongletDe('tout', e).etat)).toEqual(['essai', 'actif', 'en_retard', 'lecture_seule', 'hors']);
    expect(ongletDe('a_risque', 'actif').cle).toBe('a_risque');
    const comptes = { vues: Object.fromEntries(VUES.map((v, i) => [v, 100 + i])) as Record<(typeof VUES)[number], number>, comptes: { essai: 1, actif: 2, en_retard: 3, lecture_seule: 4, hors: 5 } };
    expect(ONGLETS.map((o) => nDeLOnglet(o, comptes))).toEqual([100, 1, 2, 3, 4, 105, 102, 103]);
    expect([numerosDePages(1, 1), numerosDePages(1, 3), numerosDePages(5, 9)]).toEqual([[1], [1, 2, 3], [1, null, 4, 5, 6, null, 9]]);
  });
});

describe('un même geste sur plusieurs clients, en mots', () => {
  const garde = (p: Partial<Garde> = {}): Garde => ({ id: 'e', nom: 'Clinique Azur', empreinte: 'x', a: { id: 'p', nom: 'Dr Ines Hamdi' }, contact: null, part: false, contexte: null, facture: null, finEssai: null, aPartirDu: null, dejaProlonge: 0, lignes: [], ...p });
  const due: Garde['facture'] = { numero: 'FAC-2026-142', reste: '47.410', devise: 'TND', echeance: '2026-12-25', autres: 0, etapes: [{ pas: 'lecture', etat: 'a_venir', le: '2027-01-02' } as never] };

  it('relancer : à qui, pour quelle facture, et le message qu\'il lira, sans un mot à remplir', () => {
    const g = garde({ contexte: 'facture_due', facture: due });
    expect(net(gardeEnMots('relancer', g, AUJ).dit)).toBe('À Dr Ines Hamdi, pour la facture FAC-2026-142 (47,410 DT), qui était à régler le 25 décembre.');
    expect(net(gardeEnMots('relancer', garde({ contexte: 'facture_due', facture: { ...due, autres: 2 } }), AUJ).dit)).toContain('2 autres factures attendent aussi.');
    const m = messageDeRelance(g, 'Skander Ben Amor', AUJ);
    expect(m.sujet).toBe('Ta facture FAC-2026-142');
    expect(net(m.texte)).toMatch(/^Bonjour Ines,\n\nTa facture FAC-2026-142, 47,410 DT, était à régler le 25 décembre\. .*lecture seule le 2 janvier[^]*\n\nSkander Ben Amor, l'équipe SkanFact$/);
    // Chaque raison d'écrire a son message, et rien n'y reste entre accolades.
    for (const contexte of ['essai', 'essai_fini', 'en_retard', 'lecture_seule', 'facture_due', 'autre'] as const) {
      const x = garde({ contexte, facture: contexte === 'facture_due' ? due : null, finEssai: '2026-12-25' }), t = messageDeRelance(x, 'Nour Ayari', AUJ);
      expect(`${t.sujet} ${t.texte} ${gardeEnMots('relancer', x, AUJ).dit}`, contexte).not.toMatch(/[{}]|undefined|null/);
    }
  });

  it('écrire à plusieurs : chacun son prénom, le même texte, signé ; un départ ouvert se dit avant d\'envoyer', () => {
    expect(messageATous('  Le bureau ferme le 1er janvier.  ', 'Dr Ines Hamdi', 'Skander Ben Amor')).toBe('Bonjour Ines,\n\nLe bureau ferme le 1er janvier.\n\nSkander Ben Amor, l\'équipe SkanFact');
    expect(gardeEnMots('ecrire', garde({ part: true }), AUJ)).toEqual({ dit: 'À Dr Ines Hamdi', note: 'son départ est ouvert', alerte: true });
    // Notre dernier mot : son heure aujourd'hui et hier, son jour ensuite, en gris.
    const contact = (le: string, resultat: 'parle' | 'sans_reponse' | null) => gardeEnMots('ecrire', garde({ contact: { le, sorte: resultat ? 'appel' : 'message', resultat, qui: 'Nour Ayari' } as never }), AUJ);
    expect([contact('2026-12-29T08:00:00Z', 'sans_reponse'), contact('2026-12-28T08:00:00Z', null), contact('2026-12-04T08:00:00Z', 'parle')].map((x) => [net(x.note), x.alerte]))
      .toEqual([['Nour Ayari a appelé à 09:00, sans réponse', false], ['Nour Ayari lui a écrit hier à 09:00', false], ['Nour Ayari lui a parlé le 4 décembre', false]]);
  });

  it('prolonger : la fin d\'avant et la nouvelle, comptée depuis la fin ; un essai déjà fini, depuis aujourd\'hui', () => {
    const p = (g: Partial<Garde>, jours: number | null) => net(gardeEnMots('prolonger', garde(g), AUJ, jours).dit);
    expect(p({ finEssai: '2027-01-04', aPartirDu: '2027-01-04' }, 7)).toBe('Fin de l\'essai : 4 janv. → 11 janv.');
    expect(p({ finEssai: '2026-12-25', aPartirDu: AUJ }, 7)).toBe('Fin de l\'essai : 25 déc. → 5 janv.');
    expect(p({ finEssai: '2027-01-04', aPartirDu: '2027-01-04' }, null)).toBe('Fin de l\'essai : 4 janv.');
    const deja = gardeEnMots('prolonger', garde({ finEssai: '2027-01-04', dejaProlonge: 7 }), AUJ, 7);
    expect([net(deja.note), deja.alerte]).toEqual(['déjà prolongé de 7 jours', true]);
  });

  it('chaque raison de laisser quelqu\'un de côté est une phrase entière ; le bouton et le compte rendu s\'accordent', () => {
    const raisons: Raison[] = ['introuvable', 'tenu', 'part', 'personne', 'meme', 'aujourdhui', 'a_emettre', 'pas_encore', 'a_jour', 'suspendu', 'resilie', 'pas_un_essai', 'rien', 'change'];
    for (const raison of raisons) expect(raisonEnMots({ raison, valeurs: { cabinet: 'Fiduciaire du Golfe', par: 'Nour', avec: 'Pâtisserie', a: 'Walid', le: '2027-02-20' } }), raison).toMatch(/^[A-ZÀ-Ý«][^{}]+\.$/);
    expect(net(raisonEnMots({ raison: 'pas_encore', valeurs: { le: '2027-02-20' } }))).toBe('Rien ne presse avant le 20 février.');
    for (const g of GESTES_DE_LOT) for (const n of [0, 1, 3]) expect(`${boutonEnMots(g, n)} ${faitEnMots(g, n)}`).not.toMatch(/[{}]|undefined/);
    expect([boutonEnMots('relancer', 1), boutonEnMots('relancer', 3), faitEnMots('prolonger', 1), faitEnMots('confier', 4)].map(net)).toEqual(['Envoyer la relance', 'Envoyer 3 relances', 'Un essai est prolongé', '4 clients sont confiés']);
  });
});

describe('un fichier pour tableur', () => {
  it('un texte reste un texte, même quand il commence comme un calcul ; un nombre reste un nombre', () => {
    expect(['=1+1', '+216 71 123 456', '-5', '@somme', 'Café Le Patio', null].map(celluleCsv)).toEqual(['\'=1+1', '\'+216 71 123 456', '\'-5', '\'@somme', 'Café Le Patio', '']);
    expect([-5, 0, 12].map(celluleCsv)).toEqual(['-5', '0', '12']);
    // Un point-virgule, un guillemet, un retour à la ligne : la case se met entre guillemets, la ligne reste une ligne.
    expect(lignesCsv([['Nom', 'Note'], ['Dupont ; fils', 'dit « "oui" »'], ['=A1;B2', 3]])).toBe('Nom;Note\r\n"Dupont ; fils";"dit « ""oui"" »"\r\n"\'=A1;B2";3');
  });
});
