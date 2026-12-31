// Les photos d'un classeur d'usine, mises sur les articles qu'il fait entrer (1.390.513 ; docs/catalogue.md, « Les photos du fichier de l'usine »).
//
// L'usine envoie souvent un fichier Excel où chaque article a sa photo. `SkanTableur.photos` les lit, rangée par rangée ; ici, elles se montrent dans l'aperçu
// de l'import, se proposent d'une case, et partent avec lui. Deux fenêtres s'en servent : les lignes d'une facture ou d'une commande (lignes-achat.js), et les
// articles du Catalogue (`importerTableau`, app-1.js).
//
// Trois règles. Une photo ou une icône déjà choisie ne se remplace jamais : quelqu'un l'a mise, le fichier ne sait pas mieux. Les photos partent AVANT que
// l'import ne s'écrive, fenêtre ouverte : un article naît avec la sienne, et « Annuler » défait tout d'un coup. Et ce qui ne part pas (le réseau, une image
// illisible) ne retient rien : l'import entre, et le dit.
//
// Chargé à la demande : le premier classeur ouvert qui porte des photos.
window.SkanPhotosFichier = function ({ $$, pl, bridge }) {
  const A_LA_FOIS = 3, aSonImage = a => !!(a && (a.photo || a.icone));

  // `par` : la photo de chaque rangée, comme `SkanTableur.photos` les rend.
  function avec(par) {
    // Un même fichier d'image sur plusieurs rangées (les tailles d'un article, dans une cellule fusionnée) ne se réduit et ne part qu'une fois.
    const reduites = new Map();
    const reduire = n => {
      const x = par.get(n);
      if (!reduites.has(x.nom)) reduites.set(x.nom, x.octets().then(o => bridge.photoDuFichier(new Blob([o], { type: x.type }))).catch(() => null));
      return reduites.get(x.nom);
    };
    const lot = {
      mettre: true,
      // Une photo par article, celle de sa première rangée. `lignes` : [{ n, article, image }] ; `article` : ce qui le nomme, vide pour une ligne sans article.
      pour(lignes) {
        const a = new Map(), gardent = new Set();
        lignes.forEach(l => {
          if (!l.article || !par.has(l.n)) return;
          if (l.image) gardent.add(l.article); else if (!a.has(l.article)) a.set(l.article, l.n);
        });
        return { a, gardent: gardent.size, combien: lot.mettre ? a.size : 0 };
      },
      // Ce qu'il y a à dire sous l'aperçu : la case, ou pourquoi rien n'est à mettre.
      bloc(x, id) {
        const n = x.a.size, k = x.gardent;
        if (!n) return k ? `<p class="small muted" id="${id}-gardent">${k > 1 ? 'Ces articles ont déjà leur image : les photos du fichier restent' : 'Cet article a déjà son image : la photo du fichier reste'} de côté.</p>` : '';
        const reste = !k ? '' : k > 1 ? ` Les ${k} qui ont déjà une image la gardent.` : ' Celui qui a déjà une image la garde.';
        return `<label class="check" id="${id}-z"><input type="checkbox" id="${id}"${lot.mettre ? ' checked' : ''}> <span>${n > 1 ? `${n} articles ont leur photo dans ce fichier : la mettre sur leur fiche.` : 'Un article a sa photo dans ce fichier : la mettre sur sa fiche.'}${reste}</span></label>`;
      },
      // La photo d'une rangée de l'aperçu : sa place d'abord, pour que rien ne bouge quand elle arrive.
      vignette: n => `<span class="imp-photo"${par.has(n) ? ` data-photo-fichier="${n}"` : ''}></span>`,
      montrer(zone) {
        $$('[data-photo-fichier]', zone).forEach(x => reduire(Number(x.dataset.photoFichier)).then(r => {
          if (!r || !x.isConnected) return;
          const i = new Image(); i.alt = ''; i.src = r.vue; x.replaceChildren(i);
        }));
      },
      // Elles partent, trois à la fois. La fenêtre se fige et son bouton compte ; « Annuler » reste libre, et retire ce qui est parti (`null`).
      async envoyer(x, layer, bouton) {
        const reste = [...x.a], total = reste.length, posees = new Map(), parties = new Map(), corps = $$('.import-tableau > :not(.modal-actions)', layer), fermee = () => !layer.isConnected;
        let faites = 0, illisibles = 0, coupure = '';
        const dire = () => { bouton.textContent = `Photos : ${faites} sur ${total}…`; };
        const une = async ([article, n]) => {
          const nom = par.get(n).nom;
          if (!parties.has(nom)) parties.set(nom, reduire(n).then(r => (r ? r.deposer() : '')));
          const id = await parties.get(nom);
          if (id) posees.set(article, id); else illisibles++;
        };
        const retirer = async () => { for (const id of new Set(posees.values())) await bridge.removeAttachment('', id).catch(() => null); };
        const suivre = async () => {
          while (reste.length && !coupure && !fermee()) {
            try { await une(reste.shift()); faites++; dire(); } catch (e) { coupure = coupure || (e.horsLigne ? 'le réseau a manqué' : String(e.message || e).replace(/\.\s*$/, '')); }
          }
        };
        corps.forEach(e => { e.inert = true; }); bouton.disabled = true; dire();
        await Promise.all(Array.from({ length: A_LA_FOIS }, suivre));
        if (fermee()) { void retirer(); return null; }
        corps.forEach(e => { e.inert = false; });
        const n = posees.size;
        const manque = coupure ? `${coupure}. Pour les autres, rouvre ce fichier dans Catalogue › Importer` : illisibles ? pl(illisibles, 'image ne se lit pas', 'images ne se lisent pas') : '';
        return {
          // Ce que l'import annonce de plus : « 172 lignes ajoutées · 171 articles créés · 171 photos » ; seules : « 171 photos mises sur leurs articles ».
          dit: seules => (manque ? `${n ? `${pl(n, 'photo')} sur ${total}` : 'aucune photo'} : ${manque}` : seules ? pl(n, 'photo mise sur son article', 'photos mises sur leurs articles') : pl(n, 'photo')),
          // Sur leurs articles, `idDe` disant lequel un nom désigne. Un article qui a reçu une image entre-temps la garde. Rend de quoi les reprendre.
          poser(catalogue, idDe) {
            const mises = [...posees].map(([article, id]) => [catalogue.find(c => c.id === (idDe ? idDe(article) : article)), id]).filter(([c]) => c && !aSonImage(c));
            mises.forEach(([c, id]) => { c.photo = id; });
            return ici => {
              mises.forEach(([c, id]) => { const a = ici.find(y => y.id === c.id); if (a && a.photo === id) delete a.photo; });
              void retirer();
            };
          }
        };
      }
    };
    return lot;
  }

  return { avec, aSonImage };
};
