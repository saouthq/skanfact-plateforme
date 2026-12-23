// @ts-check
// Le dossier du mois pour le comptable qui saisit tout lui-même (1.390.71). Chargé à la demande, au premier clic sur
// « Le dossier du mois (pièces seules)… » (Comptabilité) : la première ouverture de l'entreprise n'en porte pas le poids
// (tests/web/leger.test.ts, S1). Le moteur fournit ses fonctions (C) : les journaux, les justificatifs, les montants.
(function () {
  'use strict';
  // (plateforme 1.390.71) Le dossier du mois pour le comptable qui saisit TOUT lui-même (Skander, 30/11/2026 : « un comptable
  // veut tout faire à la main, à la manière traditionnelle… il faut bloquer personne »). Les pièces SEULES : les factures et
  // avoirs émis de la période (en PDF), leurs justificatifs, ceux des achats, et une liste des pièces à imprimer et cocher —
  // aucune écriture, aucun journal, rien de déjà saisi. Pur : l'appelant fabrique le PDF de chaque pièce de vente (`docId`),
  // le pont lit chaque justificatif en ligne (`piece`). Un justificatif joint dans l'application de bureau est resté sur son
  // ordinateur : il est NOMMÉ dans la liste, jamais oublié en silence. Un achat sans justificatif l'est aussi.
  const PIECE_EN_LIGNE = /^[0-9a-f-]{36}$/;
  /** @param {any} C @param {any} data @param {any} company @param {any} period @param {any} [opts] */
  function dossierDuMois(C, data, company, period, opts) {
    opts = opts || {};
    const cur = company.currency || 'TND';
    const esc = C.escapeHtml;
    /** @type {Set<string>} */ const pris = new Set();
    /** @param {string} nom */
    const unique = nom => {
      let n = nom, k = 2;
      const point = nom.lastIndexOf('.') > nom.lastIndexOf('/') ? nom.lastIndexOf('.') : nom.length;
      while (pris.has(n.toLowerCase())) n = `${nom.slice(0, point)}-${k++}${nom.slice(point)}`;
      pris.add(n.toLowerCase());
      return n;
    };
    /** @type {{ name: string, piece?: string, docId?: string, html?: string }[]} */ const fichiers = [];
    /** @type {{ piece: string, nom: string }[]} */ const resteSurOrdinateur = [];
    /** @param {string} dossier @param {string} prefixe @param {string} piece @param {any} x @returns {string[]} */
    const joindre = (dossier, prefixe, piece, x) => C.justificatifsDe(data, x).filter(Boolean).map((/** @type {any} */ a) => {
      if (!PIECE_EN_LIGNE.test(String(a.file || ''))) { resteSurOrdinateur.push({ piece, nom: String(a.name || a.file || '') }); return null; }
      const nom = unique(`${dossier}/${C.dossierDuPaquet(prefixe)}_${C.nomDansPaquet(a)}`);
      fichiers.push({ name: nom, piece: String(a.file) });
      return nom.slice(dossier.length + 1);
    }).filter(Boolean);
    const ventes = C.salesJournal(data, company, period).map((/** @type {any} */ r) => {
      const pdf = unique(`ventes/${C.dossierDuPaquet(r.number)}.pdf`);
      fichiers.push({ name: pdf, docId: r.id });
      const joints = joindre('ventes', r.number, r.number, { source: 'vente', docId: r.id });
      return { id: r.id, number: r.number, date: r.date, type: r.type, tiers: r.client || '', ttc: r.ttc, annulee: r.status === 'annulée', redit: r.factureDeTicket ? r.subject : '', fichiers: [pdf.slice(7), ...joints] };
    });
    const achats = C.purchaseJournal(data, company, period).map((/** @type {any} */ r) => {
      const joints = joindre('achats', `${r.piece}_${r.supplier}`, r.piece, { purchaseId: r.id });
      return { id: r.id, number: r.number || r.piece, date: r.date, kind: r.kind, tiers: r.supplier, ttc: r.ttc, fichiers: joints };
    });
    const sansJustif = achats.filter((/** @type {any} */ a) => !a.fichiers.length);
    const total = (/** @type {any[]} */ l) => C.round3(l.reduce((s, x) => s + (x.ttc || 0), 0));
    const ligne = (/** @type {any} */ x, /** @type {string} */ montant) => `<tr><td class="c">☐</td><td class="n"><b>${esc(x.number || '—')}</b>${x.annulee ? ' <i>(annulée)</i>' : ''}${x.redit ? `<br><span class="redit">${x.ttc ? 'son timbre seul' : 'rien de plus'} : ${esc(x.redit[0].toLowerCase() + x.redit.slice(1))}, déjà comptée</span>` : ''}</td><td>${C.fmtDate(x.date)}</td><td>${esc(x.tiers || '—')}</td><td class="r">${montant}</td><td class="f">${x.fichiers.length ? x.fichiers.map(esc).join('<br>') : '<b>sans justificatif</b>'}</td></tr>`;
    const tableau = (/** @type {string} */ titre, /** @type {any[]} */ liste, /** @type {string} */ quoi) => `<h2>${titre} — ${liste.length}</h2>${liste.length ? `<table><thead><tr><th class="c">Vu</th><th>N°</th><th>Date</th><th>${quoi}</th><th class="r">Montant TTC</th><th>Fichier dans le dossier</th></tr></thead><tbody>${liste.map(x => ligne(x, C.money(x.ttc, cur))).join('')}<tr class="t"><td></td><td colspan="3">Total</td><td class="r">${C.money(total(liste), cur)}</td><td></td></tr></tbody></table>` : '<p class="sub">Aucune pièce sur la période.</p>'}`;
    const label = opts.label || `du ${C.fmtDate(period && period.from)} au ${C.fmtDate(period && period.to)}`;
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 14mm 12mm; }
      * { box-sizing: border-box; }
      body { font: 10pt/1.4 -apple-system, "Segoe UI", Roboto, sans-serif; color: #1b2430; margin: 0; }
      h1 { font-size: 17pt; margin: 0 0 1.5mm; }
      h2 { font-size: 12pt; margin: 7mm 0 2mm; padding-bottom: 1.2mm; border-bottom: 1.2pt solid #1b2430; }
      .sub { color: #5c6875; margin: 0 0 4mm; }
      table { width: 100%; border-collapse: collapse; font-size: 9pt; }
      td, th { text-align: left; padding: 1.4mm 1.6mm; border-bottom: 0.4pt solid #d7dde4; vertical-align: top; }
      th { color: #5c6875; font-weight: 600; font-size: 8pt; text-transform: uppercase; }
      .r { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
      .c { width: 8mm; text-align: center; }
      td.c { font-size: 11pt; }
      .n { white-space: nowrap; }
      .redit { font-size: 8pt; color: #5c6875; white-space: normal; }
      .f { font-size: 8pt; color: #5c6875; word-break: break-all; width: 34%; }
      tr { page-break-inside: avoid; }
      .t td { font-weight: 600; border-bottom: none; border-top: 0.8pt solid #1b2430; }
      .note { font-size: 8.5pt; color: #5c6875; margin-top: 6mm; }
    </style></head><body>
      <h1>Pièces du mois — ${esc(label)}</h1>
      <p class="sub">${esc(company.name || 'Entreprise')}${company.matricule ? ' · Matricule fiscal ' + esc(C.matriculeLisible(company.matricule)) : ''} · liste à cocher pour la saisie : aucune écriture n'y est faite.</p>
      ${tableau('Ventes : factures et avoirs émis', ventes, 'Client')}
      ${tableau('Achats et dépenses', achats, 'Fournisseur')}
      ${sansJustif.length ? `<p class="note"><b>${`${sansJustif.length} achat${sansJustif.length > 1 ? 's' : ''}`} sans justificatif dans le dossier :</b> ${sansJustif.map((/** @type {any} */ a) => esc(`${a.number} (${a.tiers})`)).join(', ')}.</p>` : ''}
      ${resteSurOrdinateur.length ? `<p class="note"><b>Resté sur l'ordinateur de l'application de bureau :</b> ${resteSurOrdinateur.map((x) => esc(`${x.nom} (${x.piece})`)).join(', ')}.</p>` : ''}
      <p class="note">Les montants sont en ${esc(cur)} ; un avoir est en négatif. Chaque fichier se trouve dans le dossier « ventes » ou « achats » du même envoi.</p>
    </body></html>`;
    return { ventes, achats, sansJustif, resteSurOrdinateur, fichiers: [...fichiers, { name: unique('liste-des-pieces.pdf'), html }], html };
  }

  /** @type {any} */ (window).SkanDossierDuMois = dossierDuMois;
})();
