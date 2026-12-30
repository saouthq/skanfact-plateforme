// @ts-check
// « Tes premiers pas » de la plateforme (lot onboarding ; maquette « Tes premiers pas » validée par Skander le
// 09/10/2026 ; docs/entree.md). Dans l'ordre où ils servent : ton compte, ton entreprise, ton activité (les trois que la
// porte et l'assistant viennent de faire), ton RIB quand on te paie par virement, la protection de ton compte, ton
// premier client, ton premier devis ; puis, facultatifs, ta facture à ton image et ton comptable. Une boutique qui a la
// caisse : son premier article, sa première vente au comptoir, son premier achat (1.390.386).
//
// La v10 les lit partout de la même façon (l'accueil, la jauge de fin de visite, « Me guider »), et un compteur se
// calcule avec la liste qu'il annonce. Ce qui vit sur le serveur (l'adresse vérifiée, le code du téléphone, le mandat confié à un cabinet) arrive
// par le point de contact (`etatDuDemarrage`) ; tant qu'il n'est pas lu, rien ne se dit fait ni à faire de travers : le
// compte compte comme fait, le code comme à faire.
(function () {
  'use strict';

  /** @param {unknown} v */
  const txt = (v) => String(v == null ? '' : v).trim();
  // Les métiers qui vendent d'abord au comptoir ; le grossiste a une caisse, mais il livre et vend à crédit.
  const COMPTOIRS = ['commerce', 'alimentation', 'boulangerie', 'restauration', 'beaute'];

  /**
   * Une étape, sous la forme que la v10 lit ; `badge`, `reco`, `recommande` et `attente` sont de la
   * plateforme.
   * @typedef {{ id: string, titre: string, fait: boolean, action: string | null, quoi: string, badge?: string,
   *   reco?: boolean, recommande?: boolean, facultatif?: boolean, attente?: string }} Etape
   */

  /**
   * Les premiers pas d'une entreprise, et ce qu'en tire la v10 : combien sont faits, s'ils occupent encore l'accueil
   * (`demarrage`), et l'étape suivante (la première à faire qui n'est pas facultative).
   * @param {any} C le moteur de la v10
   * @param {any} data le dossier
   * @param {any} co la fiche de l'entreprise
   * @param {{ compte?: { adresseVerifiee: boolean, courriel: boolean, codeActif: boolean, codeCourriel?: boolean, sms?: boolean } | null, mandat?: string | null, essai?: boolean, caisse?: boolean, equipe?: number, choisitCabinet?: boolean }} [etat]
   *   `caisse` : cette personne ouvre la Caisse ; `equipe` : les autres membres et les invitations qui attendent ;
   *   `choisitCabinet` : faux pour un administrateur (le cabinet se choisit par un propriétaire)
   */
  function etapes(C, data, co, etat) {
    const d = data || {};
    const c = co || {};
    const e = etat || {};
    const compte = e.compte || null;
    const docs = d.documents || [];

    // 1. Ton compte : fait dès qu'il existe ; son adresse se vérifie quand le serveur sait envoyer un e-mail.
    const verifiee = !!(compte && compte.adresseVerifiee);
    const aVerifier = !!(compte && compte.courriel && !compte.adresseVerifiee);
    /** @type {Etape[]} */
    const lesEtapes = [
      aVerifier
        ? { id: 'compte', titre: 'Vérifie ton adresse e-mail', fait: false, action: 'adresse',
          quoi: 'Un code part à ton adresse : il prouve qu\'elle est à toi, et c\'est elle qui te rend ton compte si tu oublies ton mot de passe.' }
        : { id: 'compte', titre: verifiee ? 'Ton compte et ton adresse vérifiée' : 'Ton compte', fait: true, action: null, quoi: '' },
    ];

    // 2. Ton entreprise et où te joindre : ce qui s'imprime en haut de chaque facture.
    const mf = txt(c.matricule);
    const manque = [];
    if (!txt(c.name)) manque.push('ta raison sociale');
    if (!mf) manque.push('ton matricule fiscal');
    else if (!C.matriculeBienForme(mf)) manque.push('un matricule fiscal valide (1234567A/A/M/000)');
    if (![c.address, c.phone, c.email].some((x) => txt(x))) manque.push('où te joindre (une adresse, un téléphone ou un e-mail)');
    const mfManque = !mf || !C.matriculeBienForme(mf);
    lesEtapes.push({ id: 'societe', titre: 'Ton entreprise et où te joindre', fait: !manque.length, action: 'societe',
      quoi: !manque.length ? '' : `Il manque ${C.liste(manque)} : ${mfManque ? 'une facture sans matricule fiscal n\'est pas conforme.' : 'tes clients le lisent sous ton nom, sur chaque facture.'}` });

    // 3. Ton activité, ta TVA et ton menu : l'assistant les a demandés ; un métier laissé « Plus tard » se choisit ici.
    const activite = !!c.setupDone && !!txt(c.activity);
    lesEtapes.push({ id: 'activite', titre: 'Ton activité, ta TVA et ton menu', fait: activite, action: 'assistant',
      quoi: activite ? '' : 'Ton métier prépare ton catalogue et le nom de tes factures ; ta TVA décide de leurs colonnes. Deux minutes.' });

    // 4. Ton RIB, seulement quand on attend un virement (un commerce ou un salon encaissent sur place : `ribAttendu`).
    // (1.390.210, revue du 30/11, MET2-6) Une profession libérale émet des notes d'honoraires.
    const piece = C.estLiberal(c) ? 'note d\'honoraires' : 'facture';
    if (C.ribAttendu(c)) {
      const rib = txt(c.rib);
      const bon = !!rib && C.verifRib(rib).ok;
      lesEtapes.push({ id: 'rib', titre: 'Ton RIB, pour être payé par virement', fait: bon, action: 'rib',
        quoi: bon ? '' : rib ? `Ton RIB n'est pas valide (${C.verifRib(rib).court}) : corrige-le, il s'imprime sous chaque ${piece}.`
          : `Il s'imprime sous chaque ${piece}. Sans lui, un client qui veut payer par virement doit te le demander.` });
    }

    // 5. Protège ton compte : recommandé, jamais imposé (le code n'est exigé que d'un comptable de cabinet). Il ne retient
    // pas le panneau à l'accueil. Faite quand un code protège vraiment le compte : celui du téléphone (SMS, application),
    // ou le code par e-mail sur un nouvel appareil, s'il a été CHOISI. (1.390.220, l'essai d'Amira) Depuis 0219, ce code
    // est un choix (non par défaut) : un serveur qui sait envoyer des e-mails cochait l'étape sans que rien ne protège rien.
    const code = !!(compte && (compte.codeActif || compte.codeCourriel));
    // (1.390.309, revue des captures du 16/12/2026) Les voies que SkanFact ouvre vraiment : le SMS ne se propose que s'il en
    // envoie (Ton compte le dit « Pas encore ouvert »), l'e-mail que s'il en envoie ; l'application, toujours.
    const voies = [compte && compte.courriel ? 'par e-mail' : '', compte && compte.sms ? 'par SMS' : '', 'dans une application'].filter(Boolean);
    const parVoies = voies.length > 1 ? `${voies.slice(0, -1).join(', ')} ou ${voies[voies.length - 1]}` : voies[0];
    lesEtapes.push({ id: 'code', titre: 'Protège ton compte', fait: code, action: 'code', badge: 'Recommandé', reco: true, recommande: true,
      quoi: code ? '' : `Ton code de connexion, ${parVoies}, en plus du mot de passe : même avec ton mot de passe, personne n'entre sans lui. Deux minutes.` });

    // 6. et 7. Ton premier client, ton premier devis (ou ta première facture : qui facture sans devis a commencé aussi).
    // (1.390.386, S10 ; docs/entree.md) Une boutique qui a la caisse commence autrement : ses articles, puis sa première vente
    // au comptoir, où l'acheteur ne se nomme pas. Le client y devient facultatif, et la vente compte quel que soit le chemin
    // (un ticket, une facture, un devis). Le grossiste, qui vend à crédit, garde son client et son devis.
    const comptoir = !!e.caisse && COMPTOIRS.includes(txt(c.activity));
    /** @type {Etape} */
    const client = { id: 'client', titre: 'Ton premier client', fait: (d.clients || []).length > 0, action: 'client',
      quoi: 'Son adresse et son matricule se reporteront tout seuls sur tes devis et tes factures.' };
    if (!comptoir) lesEtapes.push(client);
    const unDevis = docs.some((/** @type {any} */ x) => x.type === 'devis');
    // (1.388.84, CE2-09) Un ticket de caisse est rangé en « facture » : il ne coche pas « Ta première facture ».
    const uneFacture = docs.some((/** @type {any} */ x) => x.type === 'facture' && !C.estTicket(x));
    // (1.388.29, ENTACHATS-13) Un commerce, un restaurant ou un atelier commencent souvent par acheter et ranger leur
    // marchandise : pour eux, leur premier article (un article à eux, pas un exemple posé par l'assistant) et leur premier
    // achat. Les métiers sont ceux que le moteur connaît (`natureProposee`) : l'épicier, le boulanger et le grossiste manquaient.
    const metierDArticles = C.natureProposee(c, false) !== 'services';
    if (metierDArticles || comptoir) {
      lesEtapes.push({ id: 'article', titre: 'Ton premier article', action: 'article',
        fait: (d.catalog || []).some((/** @type {any} */ x) => x && !x.fromSetup && !x.archived),
        quoi: `Ce que tu vends, avec son prix : il ${comptoir ? 'arrive tout de suite dans la caisse' : 'se reporte tout seul sur tes factures'}, et suivi en stock il se compte à chaque achat et chaque vente.` });
    }
    if (comptoir) {
      lesEtapes.push({ id: 'vente', titre: 'Ta première vente à la caisse', action: 'caisse', fait: docs.some((/** @type {any} */ x) => C.estTicket(x)) || unDevis || uneFacture,
        quoi: 'Ouvre la caisse avec le fond de ton tiroir, touche un article, encaisse : la monnaie à rendre se calcule, et le ticket sort.' });
    }
    if (metierDArticles) {
      lesEtapes.push({ id: 'achat', titre: 'Ton premier achat', action: 'achat', fait: (d.purchases || []).length > 0,
        quoi: 'La facture de ton fournisseur ou une dépense du comptoir : la TVA payée dessus se déduit de celle que tu dois.' });
    }
    if (!comptoir) {
      lesEtapes.push({ id: 'devis', titre: !unDevis && uneFacture ? 'Ta première facture' : 'Ton premier devis', fait: unDevis || uneFacture, action: 'devis',
        quoi: 'Un devis annonce un prix avant de travailler. Il se transforme en facture en un clic.' });
    } else {
      // Ceux qui vendent avec toi : seulement quand le serveur a dit qui est là, sinon l'étape resterait à faire pour toujours.
      if (e.equipe != null) {
        lesEtapes.push({ id: 'equipe', titre: 'Invite ceux qui vendent avec toi', fait: e.equipe > 0, action: 'equipe', facultatif: true, badge: 'Facultatif',
          quoi: 'Un caissier ouvre la caisse et encaisse sous son nom ; il ne voit ni tes achats, ni ta banque.' });
      }
      lesEtapes.push({ ...client, facultatif: true, badge: 'Facultatif', quoi: 'Pour celui qui veut une facture, qui paie plus tard ou qui gagne des points. Au comptoir, personne n\'a besoin de donner son nom.' });
    }

    // 8. et 9. Facultatifs : ta facture à ton image, ton comptable (son cabinet, par le mandat ; proposé, ta part est faite,
    // et ce qui reste se dit : une étape faite cache son explication, pas ce qu'elle attend encore).
    lesEtapes.push({ id: 'marque', titre: `Ta ${piece} à ton image`, fait: !!C.marquePersonnalisee(c), action: 'marque', facultatif: true, badge: 'Facultatif',
      quoi: `Ton logo et ta couleur, vus sur une vraie ${piece} avant d'enregistrer.` });
    const mandat = txt(e.mandat);
    // (1.390.501) Un administrateur a les premiers pas du propriétaire, sauf celui-ci, qu'il ne peut pas faire ; déjà fait, il le lit.
    if (e.choisitCabinet !== false || mandat === 'actif') lesEtapes.push({ id: 'comptable', titre: 'Invite ton comptable', fait: mandat === 'actif' || mandat === 'propose', action: 'mandat', facultatif: true, badge: 'Facultatif',
      quoi: 'Il voit tes pièces, prépare tes déclarations et te pose ses questions ici, en face de la pièce.',
      attente: mandat === 'propose' ? 'Ta proposition attend que ton cabinet l\'accepte.' : '' });

    const faits = lesEtapes.filter((x) => x.fait).length;
    // Le panneau occupe l'accueil tant qu'une étape du métier attend ; ni une facultative, ni le code recommandé ne le
    // retiennent (un panneau qui ne partirait jamais serait celui qu'on apprend à ne plus lire). Jamais dans l'entreprise
    // d'essai : l'exemple a déjà tout, et y proposer « ton premier client » mentirait ; une entreprise d'essai essayée
    // avant l'exemple (`essai`, lu au serveur) n'est pas non plus ta vraie entreprise.
    const exemple = !!C.estDemo(d) || !!e.essai;
    const demarrage = !exemple && lesEtapes.some((x) => !x.fait && !x.facultatif && !x.recommande);
    const suivante = exemple ? null : lesEtapes.find((x) => !x.fait && !x.facultatif) || null;
    return { etapes: lesEtapes, faits, total: lesEtapes.length, fini: faits === lesEtapes.length, demarrage, suivante, exemple };
  }

  /** @type {any} */ (window).SkanPremiersPas = { etapes };
})();
