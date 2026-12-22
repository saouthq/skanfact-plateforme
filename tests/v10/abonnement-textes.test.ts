// Ce que « Ton abonnement » et le bandeau de l'accueil disent (1.118.0 ; docs/revue-abonnement.md ;
// web/public/plateforme/abonnement.js), lu sans navigateur : le rappel déjà parti (jamais annoncé comme à venir), la
// prochaine qui partira, ce qui rouvre tel que ça se passe, et le bouton du bandeau selon ce qui attend et qui lit.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const code = fs.readFileSync(path.join(import.meta.dirname, '../../web/public/plateforme/abonnement.js'), 'utf8');
const fenetre: Record<string, unknown> = {};
vm.runInNewContext(code, { window: fenetre, Intl, Date, URLSearchParams });
type Etat = Record<string, unknown>;
// Les espaces insécables des nombres (« 7 jours ») se lisent comme des espaces.
const net = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ');
const A = fenetre.SkanAbonnement as {
  etatEnClair: (e: Etat, regles?: { essai?: number; relances?: number[] }, suite?: { aFaire?: string | null; demandeeLe?: string; enLigne?: boolean; auto?: boolean; prolonge?: boolean; rappels?: { rang: string; le: string }[] }) => { titre: string; texte: string; pastille: string; jauge: { texte: string } | null };
  bandeau: (e: Etat | null, gere: boolean) => { titre: string; texte: string; bouton: string; principal: boolean; ecrire: boolean; vers: string | null } | null;
  pastille: (e: Etat | null) => { show: boolean; ton: string; texte: string; raison?: string };
};
const actif = { etat: 'actif', offre: 'essentiel', periodicite: 'mensuel', jusquAu: '2026-11-01', jours: 10, resilie: false };

describe('les textes de l\'abonnement', () => {
  it('le rappel déjà parti se dit avec son jour, et le prochain qui partira ; sans rappel parti, celui qui partira', () => {
    const relances = [15, 7, 1];
    expect(net(A.etatEnClair(actif, { relances }, { rappels: [{ rang: 'j15', le: '2026-10-17' }] }).texte))
      .toBe('Encore 10 jours. Un rappel t\'a été envoyé par e-mail le 17/10/2026 ; le prochain partira 7 jours avant l\'échéance.');
    expect(net(A.etatEnClair({ ...actif, jours: 3 }, { relances }, { rappels: [{ rang: 'j15', le: '2026-10-17' }, { rang: 'j7', le: '2026-10-25' }] }).texte))
      .toBe('Encore 3 jours. Un rappel t\'a été envoyé par e-mail le 25/10/2026 ; le prochain partira la veille de l\'échéance.');
    expect(net(A.etatEnClair({ ...actif, jours: 164 }, { relances }, { rappels: [] }).texte)).toBe('Encore 164 jours. Un rappel partira par e-mail 15 jours avant l\'échéance.');
  });

  it('(1.390.364) la caisse qui « arrive bientôt » n\'est promise par aucune offre ; ouverte, elle y revient', () => {
    const { inclusDe, changementEnClair } = (fenetre.SkanAbonnement as { _: { inclusDe: (k: string, c: unknown, e?: unknown) => string[]; changementEnClair: (v: unknown) => string } })._;
    const c = { caisses: 2, etablissements: 2, salaries: 20, paie: 1, compta: 1, stock: 1, pilotage: 1 };
    const venir = { quoi: 'caisses', nombre: 3, aPartirDu: '2027-02-01' };
    const tout = () => [...inclusDe('essentiel', { ...c, caisses: 1 }), ...inclusDe('complet', c, c), changementEnClair(venir)].join(' | ');
    expect(tout()).toContain('Une caisse au comptoir');
    expect(tout()).toContain('Deux caisses au comptoir');
    fenetre.__aVenir = ['caisse'];
    expect(tout()).not.toMatch(/caisse/i);
    // Un nombre à zéro ne dit pas non plus « Pas de caisse » : la ligne se tait ; le reste de l'offre ne bouge pas.
    expect(inclusDe('essentiel', { ...c, caisses: 0 }).join()).not.toMatch(/caisse/i);
    expect(inclusDe('complet', c, c)).toEqual(['Tout Essentiel', 'La paie, jusqu\'à vingt salariés', 'La comptabilité complète', 'Des utilisateurs sans limite, deux établissements']);
    delete fenetre.__aVenir;
    expect(tout()).toContain('trois caisses comprises');
  });

  it('ce qui rouvre : choisir, régler, ou attendre la facture ; une entreprise suspendue nous écrit', () => {
    const seule = { etat: 'lecture_seule', depuis: '2026-10-20', raison: 'essai_termine' };
    expect(net(A.etatEnClair(seule, {}, {}).texte)).toContain('Choisis ton offre : ta facture arrive ici, et dès qu\'elle est réglée, tout se rouvre, tel que tu l\'as laissé.');
    expect(net(A.etatEnClair(seule, {}, { aFaire: 'payer' }).texte)).toContain('Règle ta facture, juste en dessous : la lecture seule s\'arrête dès que SkanFact a reçu ton virement ou ton chèque. Tu retrouves tout, tel que tu l\'as laissé.');
    // (1.390.366) Ce qui l'arrête, selon le moyen ; et depuis quand la facture est demandée, tant qu'elle n'est pas là.
    expect(net(A.etatEnClair(seule, {}, { aFaire: 'payer', enLigne: true }).texte)).toContain('la lecture seule s\'arrête dès que ton paiement en ligne est confirmé ; par virement ou par chèque, dès que SkanFact l\'a reçu.');
    expect(net(A.etatEnClair(seule, {}, { aFaire: 'attendre', demandeeLe: '2026-10-22' }).texte)).toContain('SkanFact prépare ta facture, demandée le 22/10/2026 : un e-mail te prévient quand elle est prête. La lecture seule s\'arrête dès qu\'elle est réglée.');
    expect(net(A.etatEnClair(seule, {}, { aFaire: 'attendre', auto: true }).texte)).toContain('Ta facture arrive ici dans un instant : réglée, elle arrête la lecture seule.');
    const suspendue = A.etatEnClair({ ...seule, raison: 'suspendu' }, {}, {});
    expect(suspendue.pastille).toBe('Suspendu');
    expect(suspendue.texte).not.toMatch(/abonne-toi|Choisis ton offre/);
    for (const e of [seule, { ...seule, raison: 'non_renouvele' }]) expect(net(A.etatEnClair(e, {}, {}).texte)).not.toContain('aussitôt');
  });

  it('le bandeau de l\'accueil : rien pendant un essai qui court ; son bouton selon ce qui attend et qui lit', () => {
    expect(A.bandeau({ etat: 'essai', jusquAu: '2026-11-30', jours: 20 }, true)).toBeNull();
    expect(A.bandeau({ ...actif, jours: 40 }, true)).toBeNull();
    const grace = { etat: 'en_retard', echeance: '2026-10-20', lectureSeuleLe: '2026-10-28', jours: 6, apresEssai: true };
    expect(A.bandeau(grace, true)).toMatchObject({ bouton: 'Choisir mon offre', principal: true });
    expect(A.bandeau({ ...grace, aFaire: 'payer' }, true)).toMatchObject({ bouton: 'Régler ma facture', principal: true });
    expect(A.bandeau({ ...grace, aFaire: 'attendre' }, true)).toMatchObject({ bouton: 'Voir mon abonnement' });
    expect(A.bandeau(grace, false)).toMatchObject({ bouton: 'Qui le règle ?' });
    // (1.390.377) Sa facture n'est pas encore partie : aucune date ne se promet, et rien ne presse de son côté.
    const attend = { ...grace, attend: true, aFaire: 'attendre' };
    expect(A.bandeau(attend, true)).toMatchObject({ ton: 'attire', bouton: 'Voir mon abonnement', principal: false });
    for (const x of [A.bandeau(attend, true)?.texte, A.etatEnClair(attend, {}, {}).texte]) { expect(net(String(x))).toContain('sept jours pour la régler'); expect(net(String(x))).not.toContain('28/10/2026'); }
    expect(A.bandeau({ ...actif, jours: 10 }, true)).toMatchObject({ bouton: 'Renouveler', principal: false });
    expect(A.bandeau({ etat: 'lecture_seule', depuis: '2026-10-20', raison: 'suspendu' }, true)).toMatchObject({ bouton: 'Écrire à SkanFact', ecrire: true });
  });

  // La recette de tous les états, à la souris (1.122.0 ; 23/10/2026).
  it('la pastille tient sur une ligne, rouge quand l\'état l\'est ; le bouton du bandeau dit où il mène', () => {
    const textes = (e: Etat) => { const p = A.pastille(e); return `${p.ton}|${p.texte}`; };
    expect(net(textes({ etat: 'essai', jusquAu: '2026-11-12', jours: 20 }))).toBe('calme|Essai : 20 jours');
    expect(net(textes({ etat: 'essai', jusquAu: '2026-10-28', jours: 5 }))).toBe('attire|Essai : encore 5 jours');
    expect(net(textes({ etat: 'essai', jusquAu: '2026-10-23', jours: 0 }))).toBe('alerte|Essai : dernier jour');
    expect(textes(actif)).toBe('attire|Échéance le 01/11/2026');
    expect(textes({ ...actif, resilie: true })).toBe('attire|S\'arrête le 01/11/2026');
    expect(textes({ etat: 'en_retard', echeance: '2026-10-20', lectureSeuleLe: '2026-10-28', jours: 5, apresEssai: false })).toBe('alerte|Lecture seule le 28/10/2026');
    expect(textes({ etat: 'lecture_seule', depuis: '2026-10-20', raison: 'non_renouvele' })).toBe('alerte|Lecture seule');
    const grace = { etat: 'en_retard', echeance: '2026-10-20', lectureSeuleLe: '2026-10-28', jours: 5, apresEssai: false };
    expect(A.bandeau(grace, true)).toMatchObject({ titre: 'Ton abonnement n\'est plus payé', bouton: 'Choisir mon offre', vers: 'offres' });
    expect(A.bandeau({ ...grace, aFaire: 'payer' }, true)).toMatchObject({ bouton: 'Régler ma facture', vers: null });
    expect(A.bandeau(actif, true)).toMatchObject({ titre: 'Ton abonnement arrive à échéance le 01/11/2026', bouton: 'Renouveler', vers: null });
    expect(A.etatEnClair(grace, {}, {})).toMatchObject({ pastille: 'Non renouvelé', titre: 'L\'abonnement n\'est plus payé depuis le 21/10/2026' });
  });

  it('une entreprise sans échéance dit ce qu\'elle est ; payé, l\'état montre la facture du renouvellement qui attend', () => {
    expect(A.etatEnClair({ etat: 'hors', raison: 'offert' }, {}, {})).toMatchObject({ pastille: 'Offert', titre: 'Abonnement offert par SkanFact' });
    expect(A.etatEnClair({ etat: 'hors', raison: 'bac_a_sable' }, {}, {})).toMatchObject({ titre: 'Une entreprise pour apprendre' });
    expect(A.etatEnClair({ etat: 'hors', raison: 'tenu_par_cabinet' }, {}, {})).toMatchObject({ titre: 'Ton cabinet tient ce dossier' });
    expect(net(A.etatEnClair(actif, { relances: [15, 7, 1] }, { aFaire: 'payer' }).texte))
      .toBe('Encore 10 jours. Ta facture du renouvellement t\'attend juste en dessous : réglée d\'ici le 01/11/2026, rien ne s\'arrête.');
  });

  // (1.388.58 ; issue 19, CONS2-2) Une entreprise que SkanFact a suspendue ne se fait pas dire « Règle ta facture pour
  // créer » sous la pastille de la barre : la raison voyage avec la pastille, et l'écran la lit avant le rôle.
  it('la pastille d\'une lecture seule porte sa raison ; suspendue, la barre ne renvoie pas à une facture', () => {
    expect(A.pastille({ etat: 'lecture_seule', depuis: '2026-10-20', raison: 'suspendu' })).toMatchObject({ texte: 'Lecture seule', raison: 'suspendu' });
    expect(A.pastille({ etat: 'lecture_seule', depuis: '2026-10-20', raison: 'essai_termine' }).raison).toBe('essai_termine');
    const app2 = fs.readFileSync(path.join(import.meta.dirname, '../../modules/socle/ecrans/entreprise/app-2.js'), 'utf8');
    const sous = /const sous = lecture \? \(([^\n]*)/.exec(app2)?.[1] ?? '';
    expect(sous.indexOf("p.raison === 'suspendu' ? 'Suspendue par SkanFact'")).toBe(0);
    expect(sous).toContain('Règle ta facture pour créer');
  });
});
