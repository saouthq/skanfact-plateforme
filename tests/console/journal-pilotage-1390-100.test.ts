// 1.390.100 — Le journal de la console dit les gestes du pilotage (revue indépendante du 30/11/2026, NCONS-5) : le NOM du
// module et ses états, ses heures à l'heure de Tunis (jamais « Période payée, au 2026-11-30T05:42:40+00:00 ») ; le
// réglage à distance par son nom et ses deux valeurs (jamais « le message aux clients ») ; une lecture seule prévue, ses heures.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { moduleDuGeste } from '../../serveur/console/routes.ts';
import { sujetDesReglages } from '../../serveur/console/reglages.ts';

describe('1.390.100 — le journal dit les gestes du pilotage', () => {
  it('un module : son nom, l\'état d\'avant et le nouveau, ses heures et sa part ; une annulation, ce qu\'elle retire', () => {
    const m = moduleDuGeste('modules.etat', { module: 'achats', etat: 'ouvert', message: null, part: null },
      { module: 'achats', etat: 'ferme', message: null, debut: '2026-11-30T04:45:00+00:00', fin: '2026-11-30T05:45:00+00:00', part: null });
    expect(m).toMatchObject({ annule: false, avant: 'ouvert', apres: 'ferme', debut: '2026-11-30T04:45:00.000Z', fin: '2026-11-30T05:45:00.000Z', part: null });
    expect(m?.nom).toMatch(/^Achats/);
    const a = moduleDuGeste('modules.annuler', { module: 'achats', etat: 'progressif', debut: '2026-12-01T08:00:00+00:00', fin: null, part: 25 }, null);
    expect(a).toMatchObject({ annule: true, avant: null, apres: 'progressif', debut: '2026-12-01T08:00:00.000Z', fin: null });
    expect(moduleDuGeste('reglages.preavis', null, null)).toBeUndefined();
    expect(moduleDuGeste('modules.etat', { module: 'inconnu' }, { module: 'inconnu', etat: 'ferme' })).toBeUndefined();
  });

  it('un réglage à distance : sa clé, son unité, sa valeur d\'origine ; ramené à l\'origine, la nouvelle vaut `null`', () => {
    expect(sujetDesReglages('reglages.distant', { cle: 'connexion.lien_minutes', valeur: 30 }, { cle: 'connexion.lien_minutes', valeur: 45 })?.distant)
      .toEqual({ cle: 'connexion.lien_minutes', unite: 'minutes', defaut: 30, avant: 30, apres: 45 });
    expect(sujetDesReglages('reglages.distant_origine', { cle: 'connexion.lien_minutes', valeur: 45 }, { cle: 'connexion.lien_minutes', valeur: null })?.distant)
      .toEqual({ cle: 'connexion.lien_minutes', unite: 'minutes', defaut: 30, avant: 45, apres: null });
    expect(sujetDesReglages('reglages.preavis', { jours: 30 }, { jours: 45 })?.distant).toBeNull();
  });

  it('l\'écran du journal lit le module, le réglage à distance et les heures d\'une lecture seule, à l\'heure de Tunis', () => {
    const j = fs.readFileSync('web/console/src/ecrans/Journal.tsx', 'utf8');
    expect(j).toContain('l.module ? <LeModule m={l.module} />');
    expect(j).toContain("l.geste.startsWith('service.lecture_seule') ? <LaLectureSeule");
    expect(j).toContain('if (r.distant) return <a href="#/reglages?onglet=pilotage">');
    expect(j).toMatch(/const quandTunis = \(iso: string\) => dire\('console\.ecran\.journal\.le_a', \{ jour: jourCourt\(jourDe\(iso\)\), heure: heureDe\(iso\) \}\)/);
  });
});
