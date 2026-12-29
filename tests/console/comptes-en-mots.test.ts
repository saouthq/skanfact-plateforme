// « Sans entreprise », dit en mots (1.390.485 ; web/console/src/comptes.ts), pur :
//   - où la personne s'est arrêtée : ce qui attend quelqu'un d'abord, puis ce qui l'empêche de recevoir nos e-mails, puis ce qu'elle a commencé ;
//   - le mot qu'on lui écrit parle de ce qui l'arrête, elle, et la tutoie ; il part de notre messagerie ou de WhatsApp, avec le bon indicatif.
import { describe, expect, it } from 'vitest';
import { arretDe, arretEnMots, lienCourriel, lienWhatsApp, motPour, visiteEnMots, type Compte } from '../../web/console/src/comptes.ts';
import '../../web/console/src/textes.ts';

const AUJ = '2026-12-28', net = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, ' ');
const compte = (o: Partial<Compte> = {}): Compte => ({ id: 'u', nom: 'Dr Ines Hamdi', email: 'ines.hamdi+essai@exemple.tn', telephone: null, inscritLe: '2026-12-25T09:00:00Z', verifieLe: '2026-12-25T09:05:00Z', vuLe: null,
  essaiLe: null, invite: null, demande: null, etaitChez: null, ...o });
const invite = { chez: 'Atelier Kram', le: '2026-12-27T09:00:00Z' }, demande = { chez: 'Moulin du Nord', le: '2026-12-26T09:00:00Z' };

describe('un compte sans entreprise', () => {
  it.each<[string, Partial<Compte>, [string, string, string, string]]>([
    ['rien commencé', {}, ['rien', 'calme', 'Rien commencé', 'Un compte, et aucune entreprise créée.']],
    ['parti de son équipe', { etaitChez: 'Garage Zarzouna' }, ['partie', 'calme', 'Dans aucune équipe', 'Était chez « Garage Zarzouna ».']],
    ['l\'entreprise d\'essai ouverte', { essaiLe: '2026-12-25T10:00:00Z', etaitChez: 'Garage Zarzouna' }, ['essai', 'bon', 'Découvre l\'exemple', 'Entreprise d\'essai ouverte le 25 décembre, la vraie pas encore créée.']],
    ['l\'adresse pas vérifiée passe avant ce qu\'elle a commencé', { verifieLe: null, essaiLe: '2026-12-25T10:00:00Z' }, ['adresse', 'attend', 'Adresse pas vérifiée', 'Aucune entreprise créée, et nos e-mails ne lui arrivent peut-être pas.']],
    ['une invitation l\'attend', { verifieLe: null, invite }, ['invite', 'attend', 'Invitation reçue', 'Chez « Atelier Kram », hier, pas encore acceptée.']],
    ['un accès demandé, d\'abord', { invite, demande }, ['demande', 'attend', 'Accès demandé', 'À « Moulin du Nord », le 26 décembre, pas encore de réponse.']],
  ])('%s', (_nom, o, [arret, ton, mot, suite]) => {
    const c = compte(o), a = arretEnMots(c, AUJ);
    expect([arretDe(c), a.ton, net(a.mot), net(a.suite)]).toEqual([arret, ton, mot, suite]);
  });

  it('la dernière visite se dit quand elle apprend quelque chose : ni le jour de l\'inscription, ni deux fois la même date', () => {
    const dit = (vuLe: string | null, inscritLe = '2026-12-20T09:00:00Z') => { const v = visiteEnMots(compte({ inscritLe, vuLe }), AUJ); return v && net(v.dit); };
    expect([dit(null), dit('2026-12-20T09:05:00Z'), dit('2026-12-27T09:00:00Z'), dit('2026-12-28T09:00:00Z')]).toEqual(['aucune visite depuis', 'aucune visite depuis', 'dernière visite : hier', 'dernière visite : aujourd\'hui']);
    expect([dit(null, '2026-12-28T09:00:00Z'), dit('2026-12-28T10:00:00Z', '2026-12-28T09:00:00Z')]).toEqual([null, null]);
  });

  it('le mot dit son prénom, son jour et ce qui l\'arrête ; il se signe', () => {
    const m = motPour(compte(), 'Skander Essai');
    expect(m.objet).toBe('Ton compte SkanFact');
    expect(net(m.texte).split('\n\n')).toEqual(['Bonjour Ines,',
      'Tu as créé ton compte SkanFact le 25 décembre, et ton entreprise n\'est pas encore créée. Connecte-toi sur https://app.skanfact.tn et choisis « Créer mon entreprise » : son nom suffit pour commencer.',
      'Si quelque chose te bloque, réponds à ce message : je t\'aide à démarrer.', 'Skander, de SkanFact']);
    const corps = (o: Partial<Compte>) => net(motPour(compte(o), 'Skander').texte).split('\n\n')[1] ?? '';
    expect(corps({ essaiLe: '2026-12-25T10:00:00Z' })).toContain('« Créer ma vraie entreprise »');
    expect(corps({ verifieLe: null })).toContain('Vérifie aussi ton adresse dans « Ton compte »');
    expect(corps({ invite })).toContain('une invitation de « Atelier Kram » t\'attend');
    expect(corps({ demande })).toContain('demandé l\'accès à « Moulin du Nord »');
    expect(corps({ etaitChez: 'Garage Zarzouna' })).toContain('tu n\'es plus dans l\'équipe de « Garage Zarzouna »');
  });

  it('il part tel quel : dans la messagerie, ou par WhatsApp avec l\'indicatif', () => {
    const u = new URL(lienCourriel('ines.hamdi+essai@exemple.tn', { objet: 'Ton compte SkanFact', texte: 'Bonjour,\n\nÀ toi & merci.' }));
    expect([u.protocol, decodeURIComponent(u.pathname), u.searchParams.get('subject'), u.searchParams.get('body')]).toEqual(['mailto:', 'ines.hamdi+essai@exemple.tn', 'Ton compte SkanFact', 'Bonjour,\r\n\r\nÀ toi & merci.']);
    expect(['21 600 105', '+216 21 600 105', '0033 6 12 34 56 78'].map((n) => new URL(lienWhatsApp(n, 'Bonjour & merci')).pathname)).toEqual(['/21621600105', '/21621600105', '/33612345678']);
    expect(new URL(lienWhatsApp('21600105', 'Bonjour & merci')).searchParams.get('text')).toBe('Bonjour & merci');
  });
});
