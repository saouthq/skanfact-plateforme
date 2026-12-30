// L'histoire d'un client, dite en français (serveur/console/histoire.ts la sert ; ecrans/Histoire.tsx la dessine) : une phrase par fait, qui l'a fait en
// gras, ce qui s'est dit entre guillemets, et ce que ça change dessous. Pur (tests/console/histoire-en-mots.test.ts).
import { dire, maj, phrase, titre } from './langue.ts';
import { heureDe, jourCourt, jourDe, joursEntre, jourDuMois, jourEtMoisCourt, jourProche, moisEnMots } from './temps.ts';
import { enDinars, montant } from './argent.ts';
import { ficheDe } from './client.ts';
import type { NomIcone } from './types.ts';

// « dossiers » : un cabinet seul en a.
export const FAMILLES = ['echanges', 'argent', 'abonnement', 'dossiers', 'equipe'] as const;
export type Famille = (typeof FAMILLES)[number];
export type Fait = { id: string; le: string; famille: Famille; sorte: string; cote: 'equipe' | 'client' | 'systeme' | 'outil'; qui: string | null } & Record<string, unknown>;
export type Histoire = { lignes: Fait[]; suite: string | null; comptes: Record<Famille | 'tout', number> };

// Ce qu'une phrase porte et que le catalogue ne connaît pas : un nom, un numéro, un montant. En gras, ou en lien vers son écran.
export type Morceau = { t: string; fort?: boolean; href?: string; catalogue?: boolean };
export type Vu = {
  icone: NomIcone; ton: 'calme' | 'bon' | 'attend' | 'mal'; cle: string; valeurs: Record<string, Morceau>;
  // Dessous : une phrase de nous ; les mots de quelqu'un, tels quels (leur objet en tête) ; et ce que le geste a changé.
  sous: string | null; mots: { objet: string | null; texte: string | null } | null; change: { avant: Record<string, unknown> | null; apres: Record<string, unknown> | null } | null;
};
// Où en est une facture aujourd'hui, pour la dire à côté de son émission (le même état que « Ses factures »).
export type EtatsDeFactures = ReadonlyMap<string, string>;

const H = 'console.ecran.hi';
const txt = (f: Fait, k: string) => (typeof f[k] === 'string' && f[k] !== '' ? f[k] : null);
const obj = (f: Fait, k: string) => (f[k] && typeof f[k] === 'object' && !Array.isArray(f[k]) ? f[k] as Record<string, unknown> : null);
const nom = (t: string | null): Morceau => ({ t: t ?? dire(`${H}.quelquun`), fort: true, ...(t ? {} : { catalogue: true }) });
const argent = (t: string | null): Morceau => ({ t: t ? montant(t) : '—', fort: true });
export const refDemande = (n: unknown) => `S-${String(typeof n === 'number' ? n : 0).padStart(4, '0')}`;
const demande = (f: Fait): Morceau => ({ t: refDemande(f.numero), ...(txt(f, 'demande') ? { href: `#/support?demande=${txt(f, 'demande') ?? ''}` } : {}) });

// Un geste de la direction sur l'abonnement d'un cabinet, dit sur SA fiche (0220) : « Skander lui a donné 10 dossiers gratuits ». Un prix se garde en millimes.
const DU_CABINET = /^abonnement\.cabinet-([a-z-]+)$/, EN_ARGENT = ['prix', 'plafond'];
// `cabinet` : la fiche où l'on lit est celle d'un cabinet.
export function voirFait(f: Fait, o: { client: string; cabinet?: boolean | undefined; aujourdhui: string; etats?: EtatsDeFactures }): Vu {
  const qui = nom(f.qui);
  const le = (k: string) => { const j = txt(f, k); return j ? jourProche(j, o.aujourdhui) : '—'; };
  const v = (icone: NomIcone, ton: Vu['ton'], cle: string, valeurs: Record<string, Morceau> = {}, plus: Partial<Pick<Vu, 'sous' | 'mots' | 'change'>> = {}): Vu =>
    ({ icone, ton, cle: `${H}.${cle}`, valeurs, sous: null, mots: null, change: null, ...plus });
  const cite = (k: string, objet: string | null = null) => { const t = txt(f, k); return t || objet ? { objet, texte: t } : null; };
  // Le numéro d'une facture ouvre « Ses factures », ici même : son état, son reste et ses gestes y sont.
  const facture = (k = 'numero'): Morceau => ({ t: txt(f, k) ?? dire('console.ecran.decider.sans_numero'), href: ficheDe({ id: o.client, cabinet: o.cabinet }, 'factures'), ...(txt(f, k) ? {} : { catalogue: true }) });
  const periode = () => (txt(f, 'debut') && txt(f, 'fin') ? phrase(`${H}.periode`, { debut: jourCourt(txt(f, 'debut')), fin: jourCourt(txt(f, 'fin')) }) : null);
  switch (f.sorte) {
    case 'appel': {
      const r = f.resultat === 'sans_reponse' || f.resultat === 'message_laisse' ? f.resultat : 'parle';
      return v('appel', r === 'parle' ? 'bon' : 'calme', `appel.${r}`, { qui }, { mots: cite('resume') });
    }
    case 'note': return v('note', 'calme', 'note', { qui }, { mots: cite('texte') });
    case 'message': return v('courriel', 'calme', 'message', { qui, a: nom(txt(f, 'a')), ref: demande(f) }, { mots: cite('texte', txt(f, 'sujet')) });
    case 'demande': {
      const canal = f.canal === 'email' || f.canal === 'whatsapp' || f.canal === 'telephone' ? f.canal : 'application';
      // Rouge et orange pour ce qui attend encore : close, une vieille urgence ne crie plus.
      const ouverte = f.close !== true;
      return v('bulle', !ouverte ? 'calme' : f.urgente === true ? 'mal' : 'attend', `${f.urgente === true ? 'demande_urgente' : 'demande'}.${canal}`, { qui, ref: demande(f) }, { mots: cite('texte', txt(f, 'sujet')) });
    }
    case 'demande_close': return v('ok', 'calme', `demande_close.${f.cote === 'client' ? 'client' : 'equipe'}`, { qui, ref: demande(f) }, { mots: cite('', txt(f, 'sujet')) });
    case 'relance': {
      const r = txt(f, 'rang') ?? '', j = /^j(\d+)$/.exec(r);
      return v('relire', 'calme', r === 'j1' || r === 'lecture_seule' ? `relance.${r}` : 'relance.jours', j && r !== 'j1' ? { n: { t: String(Number(j[1])) } } : {}, { sous: phrase(`${H}.relance.sous`, { le: jourCourt(txt(f, 'echeance')) }) });
    }
    case 'acces_demande': return v('cadenas', 'calme', 'acces_demande', { qui }, { mots: cite('motif') });
    case 'acces_accorde': return v('cadenas', 'bon', f.heures === 1 ? 'acces_accorde_1' : 'acces_accorde_n', { qui, n: { t: String(typeof f.heures === 'number' ? f.heures : 0) } });
    case 'acces_refuse': case 'acces_retire': return v('cadenas', 'attend', f.sorte, { qui });
    case 'rappel': return v('horloge', 'calme', 'rappel', { qui, le: { t: le('pour') } }, { mots: cite('texte') });
    case 'rappel_fait': case 'rappel_retire': return v(f.sorte === 'rappel_fait' ? 'ok' : 'croix', 'calme', f.sorte, { qui, le: { t: le('pour') } }, { mots: cite('texte') });

    case 'facture_preparee': return v('facture', 'calme', f.qui ? 'facture_preparee' : 'facture_preparee_seule', { ...(f.qui ? { qui } : {}), ht: argent(txt(f, 'ht')) }, { sous: periode() });
    case 'facture': {
      const etat = o.etats?.get(txt(f, 'numero') ?? '');
      const du = etat === 'a_payer' || etat === 'en_retard' || etat === 'partielle' || etat === 'annulee' ? phrase(`${H}.facture_${etat}`) : null;
      return v('facture', etat === 'en_retard' ? 'attend' : 'calme', 'facture', { numero: facture(), net: argent(txt(f, 'net')) }, { sous: [periode(), du].filter(Boolean).join(' ') || null });
    }
    case 'avoir': return v('facture', 'calme', 'avoir', { numero: { t: txt(f, 'numero') ?? '—' }, net: argent(txt(f, 'net')), facture: facture('facture') });
    case 'reglement': return v('argent', 'bon', txt(f, 'moyen') ? 'reglement_moyen' : 'reglement', { montant: argent(txt(f, 'montant')), numero: facture(), ...(txt(f, 'moyen') ? { moyen: { t: (txt(f, 'moyen') ?? '').toLowerCase() } } : {}) });
    case 'rejet': return v('argent', 'attend', 'rejet', { montant: argent(txt(f, 'montant')), numero: facture() }, { sous: phrase(`${H}.rejet_sous`) });
    case 'contestation': return v('alerte', 'attend', 'contestation', { qui, numero: facture() }, { mots: cite('dit') });
    case 'contestation_close': {
      const issue = f.issue === 'avoir' || f.issue === 'remboursement' || f.issue === 'maintenue' ? f.issue : 'retiree';
      return v('ok', 'calme', 'contestation_close', { qui, numero: facture() }, { sous: phrase(`${H}.issue.${issue}`), mots: cite('motif') });
    }

    case 'abonnement': {
      const nature = txt(f, 'nature') ?? '', bon = ['paye', 'repris', 'resiliation_annulee', 'periode_commencee'], mal = ['resilie', 'suspendu'];
      // Payé sans personne : c'est sa facture réglée qui l'a fait. Jusqu'à quand suffit : son offre et sa période sont sur la facture.
      if (nature === 'paye' && f.cote === 'systeme') {
        const jusqua = obj(f, 'apres')?.paye_jusqu_au;
        return v('calendrier', 'bon', 'abonnement.paye_seul', {}, { sous: typeof jusqua === 'string' ? phrase(`${H}.abonnement.jusquau`, { le: jourCourt(jusqua) }) : null });
      }
      return v('calendrier', bon.includes(nature) ? 'bon' : mal.includes(nature) ? 'attend' : 'calme', `abonnement.${f.cote === 'equipe' && !f.qui ? 'outil' : f.cote}`,
        { quoi: { t: titre(`console.ecran.nature.${nature}`), fort: true, catalogue: true }, ...(f.cote === 'equipe' && f.qui ? { qui: { t: f.qui } } : {}) },
        { mots: cite('motif'), change: { avant: obj(f, 'avant'), apres: obj(f, 'apres') } });
    }
    // Les dossiers d'un cabinet (0333) : un client qui lui donne son mandat, le lui propose ou s'en va ; ceux qu'il ouvre lui-même, un matin, en une ligne.
    case 'mandat': case 'mandat_propose': case 'mandat_fini': {
      const e = obj(f, 'entreprise'), id = typeof e?.id === 'string' ? e.id : null, n = typeof e?.nom === 'string' ? e.nom : null;
      return v('clients', f.sorte === 'mandat' ? 'bon' : f.sorte === 'mandat_fini' ? 'attend' : 'calme', f.sorte, { client: { ...nom(n), ...(id && n ? { href: ficheDe({ id }) } : {}) } });
    }
    case 'dossiers_ouverts': {
      const noms = Array.isArray(f.noms) ? f.noms.filter((x): x is string => typeof x === 'string') : [], n = typeof f.n === 'number' ? f.n : noms.length, e = obj(f, 'entreprise');
      return v('plus', 'calme', n === 1 ? 'dossier_ouvert' : n > noms.length ? 'dossiers_ouverts_dont' : 'dossiers_ouverts',
        { n: { t: String(n) }, noms: { ...nom(noms.join(', ') || null), ...(n === 1 && typeof e?.id === 'string' ? { href: ficheDe({ id: e.id }) } : {}) } });
    }
    default: {
      // Un geste de l'équipe, sous le nom qu'il porte au journal ; une réponse au support mène à sa demande.
      const geste = txt(f, 'geste') ?? '', apres = obj(f, 'apres'), d = typeof apres?.demande === 'string' ? apres.demande : null, sien = DU_CABINET.exec(geste)?.[1];
      // Le mot épinglé se lit en haut de la fiche ; ici, qui l'a posé ou retiré.
      if (geste === 'clients.epingle' || geste === 'clients.epingle_retiree') return v('epingle', 'calme', geste.slice('clients.'.length), { qui });
      if (sien) {
        const valeur = typeof apres?.valeur === 'string' && /^\d+$/.test(apres.valeur) ? apres.valeur : null, jusquAu = typeof apres?.jusquAu === 'string' ? apres.jusquAu : null;
        return v('calendrier', sien === 'suspendre' ? 'attend' : 'calme', `cab.${sien}`, { qui, ...(valeur ? { valeur: { t: EN_ARGENT.includes(sien) ? dire('console.ecran.cabinet.regle.ht', { montant: montant(enDinars(valeur)) }) : valeur, fort: true } } : {}) },
          { sous: jusquAu ? phrase(`${H}.${sien === 'reporter' ? 'cab_pas_avant' : 'abonnement.jusquau'}`, { le: jourCourt(jusquAu) }) : null, mots: cite('motif') });
      }
      return v(geste.startsWith('support.') ? 'bulle' : 'equipe', 'calme', d ? 'geste_demande' : 'geste', {
        quoi: { t: titre(`console.ecran.journal.g.${geste}`), fort: true, catalogue: true }, qui: { t: f.qui ?? '—' },
        ...(d ? { ref: { t: typeof apres?.numero === 'number' ? refDemande(apres.numero) : dire(`${H}.la_demande`), href: `#/support?demande=${d}`, ...(typeof apres?.numero === 'number' ? {} : { catalogue: true }) } } : {}),
      }, { mots: cite('motif'), change: { avant: obj(f, 'avant'), apres } });
    }
  }
}

// ── Les jours ───────────────────────────────────────────────────────────────────────────────────────────────────
// « Aujourd'hui », « Hier », puis le mois en cours, puis chaque mois d'avant : en tête, le jour qu'on cherche ; devant chaque fait, son heure, ou son jour.
export type Jour = { cle: string; nom: string; faits: { f: Fait; quand: string; entier: string }[] };
export function parJour(lignes: readonly Fait[], aujourdhui: string): Jour[] {
  const jours: Jour[] = [];
  for (const f of lignes) {
    const j = jourDe(f.le), n = joursEntre(j, aujourdhui), mois = j.slice(0, 7), ceMois = mois === aujourdhui.slice(0, 7);
    const cle = n <= 0 ? 'aujourdhui' : n === 1 ? 'hier' : mois;
    const quand = n > 1 ? (ceMois ? jourDuMois(j) : jourEtMoisCourt(j)) : f.jourSeul === true ? '' : heureDe(f.le);
    const entier = f.jourSeul === true ? jourCourt(j) : dire('console.ecran.temps.le_a', { jour: jourCourt(j), heure: heureDe(f.le) });
    let g = jours.at(-1);
    if (g?.cle !== cle) {
      g = { cle, faits: [], nom: cle === 'aujourdhui' || cle === 'hier' ? titre(`console.ecran.temps.${cle}`)
        : ceMois ? titre(`${H}.plus_tot`, { mois: moisEnMots(mois, false) }) : maj(moisEnMots(mois, mois.slice(0, 4) !== aujourdhui.slice(0, 4))) };
      jours.push(g);
    }
    g.faits.push({ f, quand, entier });
  }
  return jours;
}
// La page d'après se range sous la première ; relue entre-temps, la première garde les faits neufs, et aucun ne s'écrit deux fois.
export function ajouterPage(lues: readonly Fait[], page: readonly Fait[]): Fait[] {
  const deja = new Set(lues.map((f) => f.id));
  return [...lues, ...page.filter((f) => !deja.has(f.id))];
}
