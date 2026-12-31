// @ts-check
// Lire un tableur dans le navigateur (brique 85 ; 14 § 2.3 : « un tableur : les colonnes sont reconnues par
// leur titre et leur contenu ») : un CSV, ou un classeur Excel (.xlsx). Partagé par l'entreprise
// (plateforme/pont.js : importer ses clients ou son catalogue) et le Cabinet (plateforme/pont-cabinet.js :
// une balance, des écritures) — un seul fichier, qui ne diverge pas.
//
// Un classeur Excel est une archive ZIP : ses fichiers XML se décompressent ici, dans le navigateur (rien
// ne part sur le serveur pour être lu), puis la v10 lit sa première feuille (compta.js, `lireFichierTexte`
// et `texteDeClasseur`, les mêmes que sur l'ordinateur). Plus de 20 Mo pour une entrée, ou de 60 Mo pour le
// classeur, se refuse : un petit fichier peut annoncer des gigaoctets (une « bombe »).
//
// (1.390.443) L'ancien Excel (.xls), LibreOffice (.ods) et le tableau de page web que beaucoup de logiciels
// nomment « .xls » se lisent aussi : chacun se traduit en ce que contient un .xlsx (`enXlsx`), et la suite est
// la même. Une date, un pourcentage, une feuille cachée y donnent donc la même chose d'un format à l'autre.

(function () {
  const MAX_ENTREE = 20 * 1024 * 1024;
  const MAX_CLASSEUR = 60 * 1024 * 1024;
  const TROP_GROS = 'Ce classeur est anormalement gros : refusé.';

  /** @param {Uint8Array} corps @param {number} permis ce que l'entrée peut encore occuper */
  async function inflater(corps, permis) {
    const lecteur = new Blob([new Uint8Array(corps)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    /** @type {Uint8Array[]} */ const morceaux = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      total += value.length;
      if (total > Math.min(MAX_ENTREE, permis)) { await lecteur.cancel(); throw new Error(TROP_GROS); }
      morceaux.push(value);
    }
    const tout = new Uint8Array(total);
    let o = 0;
    for (const m of morceaux) { tout.set(m, o); o += m.length; }
    return tout;
  }

  // Les entrées XML d'une archive ZIP, décompressées d'avance (la v10 les lit ensuite d'un trait).
  /** @param {Uint8Array} u8 */
  async function dezipper(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let fin = -1;
    for (let i = u8.length - 22; i >= 0 && i >= u8.length - 22 - 65535; i--) if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) return null;
    const n = dv.getUint16(fin + 10, true);
    if (n > 5000) return null;
    /** @type {{ name: string, data: () => Uint8Array, brut?: () => Promise<Uint8Array> }[]} */ const entrees = [];
    let p = dv.getUint32(fin + 16, true);
    let lu = 0;
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) return null;
      const methode = dv.getUint16(p + 10, true), taille = dv.getUint32(p + 20, true);
      const lnom = dv.getUint16(p + 28, true), lextra = dv.getUint16(p + 30, true), lcom = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const nom = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + lnom));
      const debut = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const corps = u8.subarray(debut, debut + taille);
      // Seuls les fichiers XML servent à lire une feuille : les images et le reste restent fermés.
      const data = /\.(xml|rels)$/.test(nom) ? (methode === 8 ? await inflater(corps, MAX_CLASSEUR - lu) : corps.slice()) : null;
      lu += data ? data.length : 0;
      // Une image ne s'ouvre que si on la demande (`brut`) : le poids d'un fichier d'usine est presque tout dans ses photos.
      entrees.push({ name: nom, data: () => { if (!data) throw new Error('entrée non lue'); return data; }, brut: async () => (methode === 8 ? inflater(corps, MAX_ENTREE) : corps.slice()) });
      p += 46 + lnom + lextra + lcom;
    }
    return entrees;
  }

  // ---------- les autres formats, traduits en .xlsx ----------
  /** @typedef {{ r: number, c: number, v: string | number, x?: number }} Cellule `x` : son format, pour une date */
  /** @typedef {{ nom: string, cellules: Cellule[] }} Feuille */
  const MAX_CELLULES = 1_000_000;
  const xml = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lettres = (/** @type {number} */ c) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };

  /** @param {Feuille[]} feuilles @param {{ formats?: number[], codes?: Map<number, string>, an1904?: boolean }} [o] */
  function enXlsx(feuilles, o) {
    const { formats = [], codes = new Map(), an1904 = false } = o || {};
    /** @type {[string, string][]} */ const textes = [
      ['xl/workbook.xml', `<workbook><workbookPr date1904="${an1904 ? 1 : 0}"/><sheets>${feuilles.map((f, i) => `<sheet name="${xml(f.nom)}" sheetId="${i + 1}" r:id="f${i}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<Relationships>${feuilles.map((_, i) => `<Relationship Id="f${i}" Target="worksheets/f${i}.xml"/>`).join('')}</Relationships>`],
      ['xl/styles.xml', `<styleSheet><numFmts>${[...codes].map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${xml(code)}"/>`).join('')}</numFmts><cellXfs>${formats.map((id) => `<xf numFmtId="${id}"/>`).join('')}</cellXfs></styleSheet>`]];
    feuilles.forEach((f, i) => {
      /** @type {Map<number, Cellule[]>} */ const rangees = new Map();
      for (const x of f.cellules) { const l = rangees.get(x.r); if (l) l.push(x); else rangees.set(x.r, [x]); }
      textes.push([`xl/worksheets/f${i}.xml`, `<sheetData>${[...rangees].sort((a, b) => a[0] - b[0]).map(([r, l]) => `<row r="${r + 1}">${l.sort((a, b) => a.c - b.c)
        .map((x) => `<c r="${lettres(x.c)}${r + 1}"${typeof x.v === 'number' ? ` s="${x.x || 0}"><v>${x.v}</v>` : ` t="str"><v>${xml(x.v)}</v>`}</c>`).join('')}</row>`).join('')}</sheetData>`]);
    });
    return textes.map(([name, t]) => ({ name, data: () => new TextEncoder().encode(t) }));
  }

  // Un .xls est un petit disque dans un fichier (« OLE2 ») : des secteurs chaînés, un répertoire, et le classeur dans l'entrée
  // « Workbook ». Le même disque porte un .xlsx protégé par un mot de passe. Un fichier abîmé lève une erreur : l'appelant refuse.
  /** @param {Uint8Array} u8 @returns {Map<string, () => Uint8Array>} */
  function disque(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), taille = 1 << dv.getUint16(30, true), mini = 1 << dv.getUint16(32, true), parSecteur = taille / 4;
    const debutDe = (/** @type {number} */ s) => (s + 1) * taille, secteurs = Math.ceil(u8.length / taille);
    /** @type {number[]} */ const tables = [];
    for (let i = 0; i < 109; i++) tables.push(dv.getUint32(76 + i * 4, true));
    for (let s = dv.getUint32(68, true), n = dv.getUint32(72, true); n > 0 && s < 0xfffffffa && tables.length < secteurs + 109; n--) {
      for (let i = 0; i < parSecteur - 1; i++) tables.push(dv.getUint32(debutDe(s) + i * 4, true));
      s = dv.getUint32(debutDe(s) + taille - 4, true);
    }
    /** @type {number[]} */ const fat = [];
    for (const s of tables) if (s < 0xfffffffa) for (let i = 0; i < parSecteur; i++) fat.push(dv.getUint32(debutDe(s) + i * 4, true));
    // Une chaîne qui boucle s'arrête : jamais plus de maillons que le fichier n'a de secteurs.
    const chaine = (/** @type {number} */ s, /** @type {number[]} */ suite) => { const l = []; while (s < 0xfffffffa && s < suite.length && l.length <= suite.length) { l.push(s); s = suite[s] ?? 0xffffffff; } return l; };
    const assembler = (/** @type {Uint8Array} */ d, /** @type {number[]} */ l, /** @type {number} */ pas, /** @type {(s: number) => number} */ ou) => {
      const tout = new Uint8Array(l.length * pas);
      l.forEach((s, i) => tout.set(d.subarray(ou(s), ou(s) + pas), i * pas));
      return tout;
    };
    const flux = (/** @type {number} */ s) => assembler(u8, chaine(s, fat), taille, debutDe);
    const rep = flux(dv.getUint32(48, true)), dr = new DataView(rep.buffer), seuil = dv.getUint32(56, true);
    const petiteFat = flux(dv.getUint32(60, true)), dp = new DataView(petiteFat.buffer);
    const suiteMini = Array.from({ length: petiteFat.length >> 2 }, (_, i) => dp.getUint32(i * 4, true));
    const racine = rep.length >= 128 ? flux(dr.getUint32(116, true)) : new Uint8Array(0);
    /** @type {Map<string, () => Uint8Array>} */ const entrees = new Map();
    for (let p = 0; p + 128 <= rep.length; p += 128) {
      const n = dr.getUint16(p + 64, true), debut = dr.getUint32(p + 116, true), long = dr.getUint32(p + 120, true);
      if (rep[p + 66] !== 2 || n < 2 || n > 64) continue;
      entrees.set(new TextDecoder('utf-16le').decode(rep.subarray(p, p + n - 2)), () => (long < seuil ? assembler(racine, chaine(debut, suiteMini), mini, (s) => s * mini) : flux(debut)).subarray(0, long));
    }
    return entrees;
  }

  // Le classeur lui-même (« BIFF8 », d'Excel 97 à 2003) : une suite d'enregistrements, chacun son numéro, sa longueur, son contenu.
  /** @param {Uint8Array} u8 @returns {{ feuilles: Feuille[], formats: number[], codes: Map<number, string>, an1904: boolean } | null} null : protégé */
  function lireBiff(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const o8 = (/** @type {number} */ p) => dv.getUint8(p), u16 = (/** @type {number} */ p) => dv.getUint16(p, true), u32 = (/** @type {number} */ p) => dv.getUint32(p, true);
    if (u16(0) !== 0x809 || u16(4) !== 0x600) throw new Error('un Excel d\'avant 1997');
    /** @type {{ nom: string, ou: number }[]} */ const listees = [];
    /** @type {string[]} */ const partages = [];
    /** @type {number[]} */ const formats = [];
    /** @type {Map<number, string>} */ const codes = new Map();
    let an1904 = false;
    // Un texte : sa longueur, puis un octet qui dit si chaque lettre en prend un ou deux. Long, il continue dans l'enregistrement suivant
    // (`suites`), qui redit d'abord cet octet : une lettre chinoise y change la taille des autres.
    const texte = (/** @type {number} */ p, /** @type {number} */ n, /** @type {{ p: number, fin: number }[]} */ suites) => {
      let fin = suites[0]?.fin ?? u8.length, seg = 0, large = o8(p) & 1;
      const riche = o8(p) & 8, etendu = o8(p) & 4;
      p++;
      let reste = 0;
      if (riche) { reste += u16(p) * 4; p += 2; }
      if (etendu) { reste += u32(p); p += 4; }
      const suivant = () => { const x = suites[++seg]; if (!x) throw new Error('un texte coupé'); ({ p, fin } = x); };
      let s = '';
      while (n > 0) {
        if (p >= fin) { suivant(); large = o8(p) & 1; p++; }
        const k = Math.min(n, large ? (fin - p) >> 1 : fin - p);
        if (k <= 0) throw new Error('un texte coupé');
        for (let i = 0; i < k; i++) s += String.fromCharCode(large ? u16(p + i * 2) : o8(p + i));
        p += large ? k * 2 : k; n -= k;
      }
      while (reste > 0) { if (p >= fin) suivant(); const k = Math.min(reste, fin - p); p += k; reste -= k; }
      return { s, p, seg };
    };
    const simple = (/** @type {number} */ p, /** @type {number} */ n) => texte(p, n, []).s;

    for (let p = 0; p + 4 <= u8.length;) {
      const t = u16(p), l = u16(p + 2), d = p + 4;
      p = d + l;
      if (t === 0x0a) break;
      if (t === 0x2f) return null;
      if (t === 0x22) an1904 = u16(d) === 1;
      else if (t === 0x85 && o8(d + 5) === 0) listees.push({ ou: u32(d), nom: simple(d + 7, o8(d + 6)) });
      else if (t === 0x41e) codes.set(u16(d), simple(d + 4, u16(d + 2)));
      else if (t === 0xe0) formats.push(u16(d + 2));
      else if (t === 0xfc) {
        const suites = [{ p: d, fin: p }];
        while (u16(p) === 0x3c) { const f = p + 4 + u16(p + 2); suites.push({ p: p + 4, fin: f }); p = f; }
        let q = d + 8, seg = 0;
        for (let k = u32(d + 4); k > 0; k--) {
          if (q >= (suites[seg]?.fin ?? 0)) { const x = suites[++seg]; if (!x) break; q = x.p; }
          const r = texte(q + 2, u16(q), suites.slice(seg));
          partages.push(r.s); q = r.p; seg += r.seg;
        }
      }
    }

    // Un nombre court : trente bits d'entier ou de virgule flottante, et peut-être divisé par cent.
    const tampon = new DataView(new ArrayBuffer(8));
    const court = (/** @type {number} */ p) => {
      const v = dv.getInt32(p, true);
      let n = v >> 2;
      if (!(v & 2)) { tampon.setUint32(4, v & 0xfffffffc, true); n = tampon.getFloat64(0, true); }
      return v & 1 ? n / 100 : n;
    };
    let total = 0;
    const feuilles = listees.map(({ nom, ou }) => {
      /** @type {Cellule[]} */ const cellules = [];
      const poser = (/** @type {number} */ d, /** @type {string | number} */ v) => { if (++total > MAX_CELLULES) throw new Error(TROP_GROS); cellules.push({ r: u16(d), c: u16(d + 2), x: u16(d + 4), v }); };
      let fond = 0, attend = -1;
      for (let p = ou; p + 4 <= u8.length;) {
        const t = u16(p), l = u16(p + 2), d = p + 4;
        p = d + l;
        // Un graphique posé sur la feuille ouvre et ferme sa propre suite : ses nombres ne sont pas des cellules.
        if (t === 0x809) { fond++; continue; }
        if (t === 0x0a) { if (--fond <= 0) break; continue; }
        if (fond !== 1) continue;
        if (t === 0xfd) poser(d, partages[u32(d + 6)] || '');
        else if (t === 0x204 || t === 0xd6) poser(d, simple(d + 8, u16(d + 6)));
        else if (t === 0x203) poser(d, dv.getFloat64(d + 6, true));
        else if (t === 0x27e) poser(d, court(d + 6));
        else if (t === 0xbd) for (let i = 0; i < (l - 6) / 6; i++) { if (++total > MAX_CELLULES) throw new Error(TROP_GROS); cellules.push({ r: u16(d), c: u16(d + 2) + i, x: u16(d + 4 + i * 6), v: court(d + 6 + i * 6) }); }
        else if (t === 0x205 && !o8(d + 7)) poser(d, o8(d + 6) ? 'VRAI' : 'FAUX');
        else if (t === 6) {
          // Une formule garde son dernier résultat : un nombre ; ou un texte, écrit juste après ; ou vrai, faux, une erreur.
          if (u16(d + 12) !== 0xffff) poser(d, dv.getFloat64(d + 6, true));
          else if (o8(d + 6) === 0) attend = d;
          else if (o8(d + 6) === 1) poser(d, o8(d + 8) ? 'VRAI' : 'FAUX');
        } else if (t === 0x207 && attend >= 0) { poser(attend, simple(d + 2, u16(d))); attend = -1; }
      }
      return { nom, cellules };
    });
    return { feuilles, formats, codes, an1904 };
  }

  // Un classeur LibreOffice : une seule page XML, où une case ou une rangée répétée ne s'écrit qu'une fois.
  /** @param {string} page @returns {Feuille[]} */
  function lireOds(page) {
    const lu = (/** @type {string} */ att, /** @type {string} */ nom) => { return new RegExp(`\\b${nom}="([^"]*)"`).exec(att)?.[1] ?? ''; };
    const sans = (/** @type {string} */ s) => s.replace(/<text:s\b([^>]*)\/>/g, (_, a) => ' '.repeat(Math.min(Number(lu(a, 'text:c')) || 1, 100))).replace(/<text:(tab|line-break)\/>/g, ' ').replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16))).replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(Number(x))).replace(/&amp;/g, '&');
    let total = 0;
    return [...page.matchAll(/<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g)].map((m) => {
      /** @type {Cellule[]} */ const cellules = [];
      let r = 0;
      for (const l of (m[2] ?? '').matchAll(/<table:table-row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
        const fois = Number(lu(l[1] ?? '', 'table:number-rows-repeated')) || 1;
        /** @type {Cellule[]} */ const rangee = [];
        let c = 0;
        for (const x of (l[2] ?? '').matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
          const att = x[1] ?? '', n = Number(lu(att, 'table:number-columns-repeated')) || 1, sorte = lu(att, 'office:value-type'), valeur = lu(att, 'office:value');
          const jour = /^(\d{4})-(\d\d)-(\d\d)/.exec(lu(att, 'office:date-value'));
          const corps = (x[2] || '').replace(/<office:annotation\b[\s\S]*?<\/office:annotation>/g, '');
          const v = jour ? `${jour[3]}/${jour[2]}/${jour[1]}` : sorte === 'boolean' ? (lu(att, 'office:boolean-value') === 'true' ? 'VRAI' : 'FAUX') : valeur !== '' && sorte !== 'string' ? Number(valeur)
            : [...corps.matchAll(/<text:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:p>)/g)].map((y) => sans(y[1] || '')).join('\n');
          if (v !== '') for (let i = 0; i < Math.min(n, 256); i++) rangee.push({ r, c: c + i, v });
          c += n;
        }
        // Les milliers de rangées vides de la fin ne se recopient pas ; une rangée pleine répétée, si.
        if (rangee.length) for (let i = 0; i < fois; i++) { total += rangee.length; if (total > MAX_CELLULES) throw new Error(TROP_GROS); cellules.push(...rangee.map((x) => ({ ...x, r: r + i }))); }
        r += fois;
      }
      return { nom: sans(lu(m[1] ?? '', 'table:name')), cellules };
    });
  }

  // Une page web nommée « .xls » : ce qu'exportent beaucoup de logiciels. Un tableau, une feuille ; un tableau qui en contient d'autres
  // n'est qu'une mise en page. La page ne s'exécute pas, et n'appelle aucune image : elle n'est jamais posée à l'écran.
  /** @param {Uint8Array} octets @returns {Feuille[] | null} */
  function lirePageWeb(octets) {
    const debut = new TextDecoder('windows-1252').decode(octets.subarray(0, 2048));
    if (!/^[^<]{0,40}(<\?xml[^>]*>\s*)?<(!doctype html|html|head|meta|table|style)\b/i.test(debut)) return null;
    /** @type {string} */ let page;
    try { page = new TextDecoder(/charset=["']?([\w-]+)/i.exec(debut)?.[1] || 'utf-8', { fatal: true }).decode(octets); } catch { page = new TextDecoder('windows-1252').decode(octets); }
    const tables = [...new DOMParser().parseFromString(page, 'text/html').querySelectorAll('table')].filter((t) => !t.querySelector('table') && t.rows.length > 1);
    return tables.map((t, i) => {
      /** @type {Cellule[]} */ const cellules = [];
      /** @type {Set<string>} */ const prises = new Set();
      [...t.rows].forEach((l, r) => {
        let c = 0;
        for (const x of l.cells) {
          while (prises.has(`${r} ${c}`)) c++;
          const v = (x.textContent || '').replace(/\s+/g, ' ').trim();
          if (v) cellules.push({ r, c, v });
          // Un titre sur deux rangées garde sa colonne dans la rangée d'en dessous.
          for (let i = 1; i < Math.min(x.rowSpan, 50); i++) for (let j = 0; j < x.colSpan; j++) prises.add(`${r + i} ${c + j}`);
          c += x.colSpan;
        }
      });
      return { nom: `Tableau ${i + 1}`, cellules };
    });
  }

  // Ses entrées traduites, si le fichier n'est pas un .xlsx, ou la phrase qui le refuse ; null : il se lit comme avant.
  /** @param {Uint8Array} octets @param {string} nom @param {{ name: string, data: () => Uint8Array }[] | null} entrees */
  function traduire(octets, nom, entrees) {
    if (entrees) {
      const page = entrees.some((e) => e.name === 'xl/workbook.xml') ? null : entrees.find((e) => e.name === 'content.xml');
      const feuilles = page ? lireOds(new TextDecoder().decode(page.data())) : [];
      return feuilles.length ? { entrees: enXlsx(feuilles) } : null;
    }
    if (octets[0] === 0xd0 && octets[1] === 0xcf && octets[2] === 0x11 && octets[3] === 0xe0) {
      const d = disque(octets), livre = d.get('Workbook');
      const b = livre ? lireBiff(livre()) : null;
      if (b) return { entrees: enXlsx(b.feuilles, b) };
      return livre || d.has('EncryptedPackage') ? { motif: `« ${nom || 'Ce fichier'} » est protégé par un mot de passe : ouvre-le dans Excel, retire le mot de passe, enregistre-le et choisis-le de nouveau. Tu peux aussi copier ses lignes et les coller.` } : null;
    }
    const feuilles = lirePageWeb(octets);
    if (feuilles && feuilles.length) return { entrees: enXlsx(feuilles) };
    // Une page sans tableau, ou l'« Excel 2003 XML » : du code, qu'il ne faut pas montrer comme des lignes.
    return feuilles || new TextDecoder('windows-1252').decode(octets.subarray(0, 2048)).includes('urn:schemas-microsoft-com:office:spreadsheet')
      ? { motif: `« ${nom || 'Ce fichier'} » ne se lit pas tel quel. Ouvre-le dans Excel, puis Fichier → Enregistrer sous… → « Classeur Excel (.xlsx) », et choisis ce fichier-là.` } : null;
  }

  // Ce que la v10 lit d'un fichier de tableur : { ok, texte } ou { ok: false, motif } (sa phrase, avec le
  // geste qui marche). Une archive abîmée se lit comme la v10 le dit (« enregistre-le de nouveau ») ; un
  // classeur trop gros se refuse avec sa raison.
  /** @param {Uint8Array} octets @param {string} nom @param {number} [feuille] son rang, la première sans rien dire (1.390.442) @returns {Promise<{ ok: boolean, texte?: string, motif?: string, classeur?: boolean, feuilles?: string[] }>} */
  async function lire(octets, nom, feuille) {
    /** @type {any} */ const KC = /** @type {any} */ (window).SkanCompta;
    let entrees = null;
    if (octets[0] === 0x50 && octets[1] === 0x4b) {
      try { entrees = await dezipper(octets); } catch (e) {
        if (e instanceof Error && e.message === TROP_GROS) return { ok: false, motif: TROP_GROS };
        entrees = null;
      }
    }
    // Un vieux classeur abîmé garde la phrase d'avant : « enregistre-le en .xlsx ».
    let autre = null;
    try { autre = traduire(octets, nom, entrees); } catch (e) { if (e instanceof Error && e.message === TROP_GROS) return { ok: false, motif: TROP_GROS }; }
    if (autre && autre.motif) return { ok: false, motif: autre.motif };
    if (autre && autre.entrees) { entrees = autre.entrees; octets = new Uint8Array([0x50, 0x4b]); }
    return KC.lireFichierTexte(octets, nom, entrees ? { dezipper: () => entrees, feuille: feuille || 0 } : {});
  }

  // ---------- les images d'une feuille, rangée par rangée (1.390.513 ; docs/catalogue.md, « Les photos du fichier de l'usine ») ----------
  // L'usine met souvent la photo de chaque article dans son fichier, et ce fichier ne passe pas par un seul logiciel : la photo est posée par-dessus sa rangée
  // (Excel, LibreOffice, et l'ancien .xls), dans la cellule par WPS Office (`DISPIMG`, le tableur de beaucoup d'usines), ou dans la cellule par Excel 365. Une photo
  // posée est celle de la rangée qu'elle couvre le plus ; des cellules fusionnées la donnent à toutes leurs rangées. Rien ne se devine d'autre : une photo sur le
  // mauvais article ferait vendre l'un pour l'autre.
  /** @typedef {{ type: string, nom: string, octets: () => Promise<Uint8Array> }} Photo */
  /** @typedef {{ r: number, haut: number, r2: number, bas: number, c: number, x: Photo }} Posee `haut` et `bas` : la part de la rangée où elle commence, et de celle où elle finit */
  /** @typedef {{ r1: number, r2: number, c1: number, c2: number }} Fusion */
  /** @type {Record<string, string>} */ const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
  const EMU = 12700; // dans un dessin, un point de hauteur
  /** @param {string} dossier @param {string} cible l'adresse d'un fichier de l'archive, dite depuis un dossier */
  const adresse = (dossier, cible) => {
    if (cible.startsWith('/')) return cible.slice(1);
    const l = dossier.split('/').filter(Boolean);
    for (const x of cible.split('/')) { if (x === '..') l.pop(); else if (x && x !== '.') l.push(x); }
    return l.join('/');
  };
  /** @param {string} t @param {RegExp} re */
  const attribut = (t, re) => { const m = re.exec(t); return m ? m[1] || '' : ''; };
  const colonneNo = (/** @type {string} */ s) => { let n = 0; for (const x of s) n = n * 26 + x.charCodeAt(0) - 64; return n; };

  /** @param {{ r: number, c: number, x: Photo }[]} dedans dans leur cellule @param {Posee[]} posees par-dessus @param {Fusion[]} fusions @param {(r: number) => boolean} cachee */
  function parRangee(dedans, posees, fusions, cachee) {
    /** @type {Map<number, Photo>} */ const rendu = new Map();
    /** @type {Set<number>} */ const partagees = new Set();
    const poser = (/** @type {number} */ r, /** @type {number} */ c, /** @type {Photo} */ x) => {
      // Une rangée qui a sa photo la garde : la première, de gauche à droite.
      if (!rendu.has(r) || partagees.has(r)) { rendu.set(r, x); partagees.delete(r); }
      const f = fusions.find((z) => r >= z.r1 && r <= z.r2 && c >= z.c1 && c <= z.c2);
      if (f) for (let i = f.r1; i <= f.r2; i++) if (!rendu.has(i)) { rendu.set(i, x); partagees.add(i); }
    };
    for (const d of dedans) poser(d.r, d.c, d.x);
    // La rangée la plus couverte, la première à égalité : une photo qui déborde d'un geste de souris reste à son article.
    const laSienne = (/** @type {Posee} */ p) => {
      let r = p.r, part = -1;
      for (let i = p.r; i <= Math.min(p.r2, p.r + 400); i++) {
        const k = cachee(i) ? 0 : (i === p.r2 ? p.bas : 1) - (i === p.r ? p.haut : 0);
        if (k > part + 0.02) { part = k; r = i; }
      }
      return r;
    };
    for (const p of [...posees].sort((u, v) => u.c - v.c)) poser(laSienne(p), p.c, p.x);
    return rendu;
  }

  // Un .xls : les octets de ses images sont au début du classeur, et chaque feuille dit où elle les pose (« Escher », le dessin d'Office).
  /** @param {Uint8Array} u8 @param {number} rang */
  function photosBiff(u8, rang) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), u16 = (/** @type {number} */ p) => dv.getUint16(p, true);
    // Les morceaux d'un dessin se recollent : il continue dans les enregistrements suivants, et un objet peut s'écrire entre deux.
    const dessin = (/** @type {number} */ p, /** @type {number} */ sorte, /** @type {(t: number, d: number, l: number) => void} */ voir) => {
      /** @type {Uint8Array[]} */ const morceaux = [];
      let fond = 0, dernier = 0, total = 0;
      while (p + 4 <= u8.length) {
        const t = u16(p), l = u16(p + 2), d = p + 4;
        p = d + l;
        if (t === 0x809) fond++;
        else if (t === 0x0a) { if (--fond <= 0) break; }
        else if (fond === 1) { if (t === sorte || (t === 0x3c && (dernier === sorte || dernier === 0x5d))) { const m = u8.subarray(d, p); morceaux.push(m); total += m.length; } else voir(t, d, l); }
        if (t !== 0x3c) dernier = t;
      }
      const tout = new Uint8Array(total);
      let o = 0;
      for (const m of morceaux) { tout.set(m, o); o += m.length; }
      return tout;
    };
    // Une boîte de dessin en contient d'autres : `voir` reçoit chacune, son numéro, son rang, et où elle commence et finit.
    const boites = (/** @type {Uint8Array} */ b, /** @type {number} */ p, /** @type {number} */ fin, /** @type {(t: number, n: number, d: number, f: number) => void} */ voir) => {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      while (p + 8 <= fin) { const d = p + 8, f = Math.min(fin, d + v.getUint32(p + 4, true)); voir(v.getUint16(p + 2, true), v.getUint16(p, true) >> 4, d, f); p = f; }
    };
    /** @type {number[]} */ const ous = [];
    const tete = dessin(0, 0xeb, (t, d) => { if (t === 0x85 && dv.getUint8(d + 5) === 0) ous.push(dv.getUint32(d, true)); });
    /** @type {(Photo | null)[]} */ const images = [];
    const image = (/** @type {number} */ t, /** @type {number} */ n, /** @type {number} */ d, /** @type {number} */ f) => {
      const type = t === 0xf01e ? 'image/png' : t === 0xf01d || t === 0xf02a ? 'image/jpeg' : '', o = tete.subarray(d + (n & 1 ? 33 : 17), f);
      return type ? { type, nom: `image${images.length + 1}`, octets: async () => o } : null;
    };
    boites(tete, 0, tete.length, (t, _n, d, f) => { if (t === 0xf000) boites(tete, d, f, (t1, _n1, d1, f1) => { if (t1 === 0xf001) boites(tete, d1, f1, (t2, n2, d2, f2) => {
      /** @type {Photo | null} */ let x = null;
      if (t2 === 0xf007) boites(tete, d2 + 36 + (tete[d2 + 33] || 0), f2, (t3, n3, d3, f3) => { x = x || image(t3, n3, d3, f3); }); else x = image(t2, n2, d2, f2);
      images.push(x);
    }); }); });
    /** @type {Fusion[]} */ const fusions = [];
    /** @type {Posee[]} */ const posees = [];
    const ou = ous[rang];
    if (ou === undefined || !images.some(Boolean)) return parRangee([], [], [], () => false);
    const page = dessin(ou, 0xec, (t, d, l) => { if (t === 0xe5) for (let i = 0; i < Math.min(u16(d), (l - 2) >> 3); i++) { const q = d + 2 + i * 8; fusions.push({ r1: u16(q) + 1, r2: u16(q + 2) + 1, c1: u16(q + 4) + 1, c2: u16(q + 6) + 1 }); } });
    const vp = new DataView(page.buffer);
    const formes = (/** @type {number} */ de, /** @type {number} */ fin, /** @type {number} */ fond) => boites(page, de, fin, (t, _n, d, f) => {
      if ((t === 0xf002 || t === 0xf003) && fond < 8) return formes(d, f, fond + 1);
      if (t !== 0xf004) return;
      let no = 0, ancre = -1;
      boites(page, d, f, (t1, n1, d1, f1) => {
        if (t1 === 0xf00b) for (let i = 0; i < n1 && d1 + i * 6 + 6 <= f1; i++) { if ((vp.getUint16(d1 + i * 6, true) & 0x3fff) === 0x104) no = vp.getUint32(d1 + i * 6 + 2, true); }
        if (t1 === 0xf010 && f1 - d1 >= 18) ancre = d1;
      });
      const x = images[no - 1], v = (/** @type {number} */ i) => vp.getUint16(ancre + i * 2, true);
      if (x && ancre >= 0) posees.push({ c: v(1) + 1, r: v(3) + 1, haut: v(4) / 256, r2: v(7) + 1, bas: v(8) / 256, x });
    });
    formes(0, page.length, 0);
    return parRangee([], posees, fusions, () => false);
  }

  /**
   * @param {Uint8Array} octets @param {number} [feuille] son rang, comme pour `lire`
   * @returns {Promise<Map<number, Photo>>} par numéro de rangée (la première est 1)
   */
  async function photos(octets, feuille) {
    /** @type {Map<number, Photo>} */ const rien = new Map();
    // Un fichier abîmé, ou une image que rien ici ne sait lire : pas de photo, et ses lignes entrent comme avant.
    if (octets[0] === 0xd0 && octets[1] === 0xcf) { try { const livre = disque(octets).get('Workbook'); return livre ? photosBiff(livre(), feuille || 0) : rien; } catch { return rien; } }
    if (octets[0] !== 0x50 || octets[1] !== 0x4b) return rien;
    const entrees = await dezipper(octets).catch(() => null);
    if (!entrees) return rien;
    const par = new Map(entrees.map((e) => [e.name, e]));
    const lireXml = (/** @type {string} */ n) => { const e = par.get(n); if (!e) return ''; try { return new TextDecoder().decode(e.data()); } catch { return ''; } };
    // Les liens d'un fichier de l'archive : l'identifiant, puis le fichier qu'il désigne.
    const liens = (/** @type {string} */ part) => {
      const d = part.slice(0, part.lastIndexOf('/') + 1), t = lireXml(`${d}_rels/${part.slice(d.length)}.rels`);
      return new Map([...t.matchAll(/<Relationship\b[^>]*>/g)].map((m) => [attribut(m[0], /\bId="([^"]+)"/), adresse(d, attribut(m[0], /\bTarget="([^"]+)"/))]));
    };
    const image = (/** @type {string | undefined} */ part) => {
      const e = part && par.get(part), type = part ? TYPES[(part.split('.').pop() || '').toLowerCase()] : '';
      return e && e.brut && type ? { type, nom: e.name, octets: e.brut } : null;
    };
    const wb = lireXml('xl/workbook.xml'), feuilles = [...wb.matchAll(/<sheet\b[^>]*\br:id="([^"]+)"[^>]*>/g)].map((m) => m[1] || '');
    const page = liens('xl/workbook.xml').get(feuilles[feuille || 0] || '') || 'xl/worksheets/sheet1.xml', t = lireXml(page);
    if (!t) return rien;
    const fusions = [...t.matchAll(/<mergeCell\b[^>]*\bref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)].map((m) => ({ c1: colonneNo(m[1] || 'A'), r1: Number(m[2]), c2: colonneNo(m[3] || 'A'), r2: Number(m[4]) }));

    // Dans la cellule : WPS écrit `DISPIMG("ID_…",1)`, Excel 365 un numéro (`vm`) qui mène à l'image par trois fichiers.
    /** @type {{ r: number, c: number, x: Photo }[]} */ const dedans = [];
    const wps = 'xl/cellimages.xml', tWps = lireXml(wps), lWps = tWps ? liens(wps) : new Map();
    const parNom = new Map([...tWps.matchAll(/<(?:\w+:)?cellImage\b[\s\S]*?<\/(?:\w+:)?cellImage>/g)].map((m) => [attribut(m[0], /<(?:\w+:)?cNvPr\b[^>]*\bname="([^"]+)"/), lWps.get(attribut(m[0], /<(?:\w+:)?blip\b[^>]*\br:embed="([^"]+)"/))]));
    const meta = lireXml('xl/metadata.xml'), riche = 'xl/richData/richValueRel.xml', lRiche = meta ? liens(riche) : new Map();
    const blocs = (/** @type {RegExp} */ re) => [...attribut(meta, re).matchAll(/<bk>([\s\S]*?)<\/bk>/g)].map((m) => m[1] || '');
    const valeurs = blocs(/<valueMetadata\b[^>]*>([\s\S]*?)<\/valueMetadata>/).map((b) => Number(attribut(b, /<rc\b[^>]*\bv="(\d+)"/)));
    const futures = blocs(/<futureMetadata\b[^>]*\bname="XLRICHVALUE"[^>]*>([\s\S]*?)<\/futureMetadata>/).map((b) => Number(attribut(b, /\brvb\b[^>]*\bi="(\d+)"/)));
    const riches = [...(meta ? lireXml('xl/richData/rdrichvalue.xml') : '').matchAll(/<rv\b[^>]*>\s*<v>(\d+)<\/v>/g)].map((m) => Number(m[1])), relsRiches = [...(meta ? lireXml(riche) : '').matchAll(/<rel\b[^>]*\br:id="([^"]+)"/g)].map((m) => m[1] || '');
    const deVm = (/** @type {number} */ vm) => { const i = futures[valeurs[vm - 1] ?? -1], j = i === undefined ? undefined : riches[i]; return j === undefined ? undefined : lRiche.get(relsRiches[j] || ''); };
    if (tWps || meta) for (const m of t.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)(\d+)"/.exec(m[1] || ''), vm = attribut(m[1] || '', /\bvm="(\d+)"/), nom = attribut((m[2] || '').replace(/&quot;/g, '"'), /DISPIMG\("([^"]+)"/);
      const x = ref && (vm || nom) ? image(nom ? parNom.get(nom) : deVm(Number(vm))) : null;
      if (ref && x) dedans.push({ r: Number(ref[2]), c: colonneNo(ref[1] || 'A'), x });
    }

    // Posée sur la feuille : d'une cellule à une autre, ou d'une cellule avec sa hauteur, ou à une distance du haut.
    /** @type {Posee[]} */ const posees = [];
    /** @type {Map<number, number>} */ const hauteurs = new Map();
    const dessin = liens(page).get(attribut(t, /<drawing\b[^>]*\br:id="([^"]+)"/)) || '', d = dessin ? lireXml(dessin) : '';
    if (d) {
      const lDessin = liens(dessin), defaut = Number(attribut(t, /<sheetFormatPr\b[^>]*\bdefaultRowHeight="([\d.]+)"/)) || 15;
      for (const m of t.matchAll(/<row\b([^>]*)>/g)) { const r = Number(attribut(m[1] || '', /\br="(\d+)"/)); if (r) hauteurs.set(r, /\bhidden="(1|true)"/.test(m[1] || '') ? 0 : Number(attribut(m[1] || '', /\bht="([\d.]+)"/)) || defaut); }
      const haute = (/** @type {number} */ r) => (hauteurs.get(r) ?? defaut) * EMU;
      // De la rangée `r`, `y` plus bas : la rangée où l'on arrive, et la part qu'on y a descendue.
      const descendre = (/** @type {number} */ r, /** @type {number} */ y) => { for (const fin = r + 100_000; r < fin && y > haute(r); r++) y -= haute(r); return { r, part: haute(r) ? y / haute(r) : 0 }; };
      for (const m of d.matchAll(/<(?:\w+:)?(twoCellAnchor|oneCellAnchor|absoluteAnchor)\b[\s\S]*?<\/(?:\w+:)?\1>/g)) {
        const a = m[0], x = image(lDessin.get(attribut(a, /<(?:\w+:)?blip\b[^>]*\br:embed="([^"]+)"/)));
        if (!x) continue;
        const coin = (/** @type {string} */ n) => { const z = attribut(a, new RegExp(`<(?:\\w+:)?${n}>([\\s\\S]*?)</(?:\\w+:)?${n}>`)); return z ? (/** @type {string} */ k) => Number(attribut(z, new RegExp(`<(?:\\w+:)?${k}>\\s*(-?\\d+)\\s*<`))) || 0 : null; };
        const de = coin('from'), a2 = coin('to'), h = Number(attribut(a, /<(?:\w+:)?ext\b[^>]*\bcy="(\d+)"/)) || 0, y = Number(attribut(a, /<(?:\w+:)?pos\b[^>]*\by="(-?\d+)"/)) || 0;
        const haut = de ? descendre(de('row') + 1, Math.max(0, de('rowOff'))) : descendre(1, Math.max(0, y)), bas = a2 ? descendre(a2('row') + 1, Math.max(0, a2('rowOff'))) : descendre(haut.r, haut.part * haute(haut.r) + h);
        posees.push({ c: de ? de('col') + 1 : 1, r: haut.r, haut: haut.part, r2: bas.r, bas: bas.part, x });
      }
    }
    return parRangee(dedans, posees, fusions, (r) => hauteurs.get(r) === 0);
  }

  // Ce qui pèse trop pour être lu, ou rien. Un classeur d'usine porte ses photos : soixante mégaoctets. Une liste sans image en fait rarement plus d'un, et à cinq ce
  // n'est plus elle.
  /** @param {{ name: string, size: number }} f @param {string} quoi ce qu'on attendait : « la facture d'un fournisseur » */
  const tropLourd = (f, quoi) => {
    const classeur = /\.xls[xm]?$/i.test(f.name), dit = `« ${f.name} » fait ${Math.round(f.size / 1048576)} Mo : `;
    if (f.size <= (classeur ? 60 : 5) * 1048576) return '';
    return dit + (classeur ? 'ses photos sont trop lourdes pour être lues ici. Dans Excel, clique une photo, puis Format de l\'image › Compresser les images ; enregistre le fichier, et choisis-le de nouveau.'
      : `${quoi} en fait rarement plus d'un. Ce n'est probablement pas le bon fichier.`);
  };

  /** @type {any} */ (window).SkanTableur = { lire, photos, tropLourd, TROP_GROS };
})();
