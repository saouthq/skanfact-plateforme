// 1.390.102 — Les petites phrases fausses du pilotage et de la carte du client (revue indépendante du 30/11/2026,
// NCONS-7, NCONS-9, NCONS-10).
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rendre, t } from '../../textes/index.ts';
import '../../serveur/lecture-seule/textes.ts';

const lire = (f: string) => fs.readFileSync(f, 'utf8');

describe('1.390.102 — les phrases du pilotage', () => {
  it('un simple trop-perçu ne parle pas d\'avoir ; « après l\'avoir » seulement quand un avoir a crédité la facture (NCONS-7)', () => {
    const a = lire('web/public/plateforme/abonnement-page.js');
    expect(a).toContain("payés en trop${Number(p.credite || 0) > 0 ? ' après l\\'avoir' : ''} : SkanFact te les doit");
    expect(a).not.toContain("payés en trop après l'avoir : SkanFact");
  });

  it('la carte du retour dit où l\'on revient, jamais l\'état qu\'on coche (NCONS-9)', () => {
    const m = lire('web/console/src/ecrans/Modules.tsx');
    expect(m).toContain('{ etat: dire(`${K}.etat.${retour}`) }');
    expect(m).toMatch(/const retour: Etat = ent \? etatQuiVaut\(m, d\.poses\.filter\(\(p\) => p\.entreprise !== ent\), null\)\.etat : m\.serveur;/);
  });

  it('les phrases du pilotage : l\'élision, l\'onglet qui porte le lien, un début passé, un nombre qui n\'est pas entier, deux « Annuler » (NCONS-10)', () => {
    const m = lire('web/console/src/ecrans/Modules.tsx'), p = lire('web/console/src/ecrans/Pilotage.tsx'), tx = lire('web/console/src/textes.ts');
    expect(tx).toContain("'console.ecran.modules.titre_une': 'les modules {de_nom}'");
    expect(m).toMatch(/de_nom: \/\^\[aeiouyh/);
    expect(tx).toMatch(/ouvre sa fiche dans Clients, onglet Abonnement › « modules de ce client »/);
    expect(m).toContain("etat !== 'serveur' && debutPasse ? <li><b>{phrase(`${K}.g.debut_passe`)}</b></li>");
    expect(p).toContain('phrase(lisible ? `${K}.rd.g.bornes` : `${K}.rd.g.entier`');
    expect(p).toContain('desactive={pareil}');
    expect(tx).toContain("'console.ecran.pilotage.ls.a.bouton_annuler': 'retirer la lecture seule prévue'");
    expect(tx).not.toMatch(/c\\'est l\\'état des modules, plus haut/);
    expect(lire('web/console/src/ecrans/Clients.tsx')).toContain("{ le: jourCourt(jourDe(o.le)), par:");
  });

  it('une lecture seule prévue le jour même dit « Aujourd\'hui » (NCONS-10)', () => {
    expect(rendre(t('lecture_seule.bandeau_prevu_aujourdhui', { debut: '7 h 30', fin: '8 h 30' }), 'fr')).toMatch(/^Aujourd'hui, de 7 h 30 à 8 h 30/);
    expect(lire('serveur/lecture-seule.ts')).toContain("finDite(r.p.debut, maintenant).includes('/') ? 'lecture_seule.bandeau_prevu' : 'lecture_seule.bandeau_prevu_aujourdhui'");
  });
});
