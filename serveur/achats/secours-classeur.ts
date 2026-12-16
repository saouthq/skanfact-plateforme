// Le SECOND système qui ouvre un classeur (Skander, 15/12/2026 : « en avoir deux, un de secours » ; docs/cadrage/README.md).
// Quand le premier (serveur/import/classeur.ts, sur nos serveurs) ne sait pas l'ouvrir — l'ancien format d'Excel (.xls), un
// classeur que nous lisons mal —, le fichier part dans l'espace de travail de Claude chez Anthropic, où la compétence
// officielle « xlsx » et Python l'ouvrent. Ce qui en revient est la même grille que celle du premier système : chaque
// case, son onglet, sa référence, son type, sa valeur — IMPRIMÉE par le programme qui a lu le fichier, jamais recopiée
// par l'IA. La suite (le plan de l'IA, les valeurs prises dans les cases, le recomptage) est la même.
//
// Le fichier est déposé chez Anthropic (Files API), une heure au plus, et EFFACÉ dès la lecture finie, qu'elle ait réussi
// ou non.

import Anthropic, { toFile } from '@anthropic-ai/sdk';
import type { Case, Classeur, Onglet, TypeCase } from '../import/classeur.ts';
import { LIMITES_CLASSEUR, nombreLisible } from '../import/classeur.ts';
import { DELAI_IA_MS, IAIndisponible, MODELE_PAR_DEFAUT, raisonDeLErreur } from './lecture-ia.ts';

export type SecoursClasseur = (fichier: Buffer, extension: string, suivi?: { modele?: string }) => Promise<Classeur>;

const MARQUE = '§CASE';
// Le programme que Claude exécute, tel quel : il cherche le fichier déposé, l'ouvre (openpyxl pour .xlsx, xlrd ou pandas
// pour .xls, pandas pour .ods ; LibreOffice en dernier recours), et imprime une ligne par case non vide.
export const PROGRAMME = `import glob, json, os, sys, subprocess, datetime
NOM = '__FICHIER__'
chemins = [p for p in glob.glob('/mnt/**/' + NOM, recursive=True) + glob.glob('/tmp/**/' + NOM, recursive=True) + glob.glob('./**/' + NOM, recursive=True)]
if not chemins:
    print('§ERREUR fichier introuvable'); sys.exit(0)
f = chemins[0]
n = 0
def sortir(onglet, ref, t, v):
    global n
    if n >= ${LIMITES_CLASSEUR.lignes * 10}: return
    n += 1
    print('${MARQUE}\\t' + json.dumps({'o': onglet, 'r': ref, 't': t, 'v': v}, ensure_ascii=False))
def lettres(c):
    s = ''
    while c > 0:
        c, r = divmod(c - 1, 26); s = chr(65 + r) + s
    return s
def ecrire(onglet, ligne, col, v):
    if v is None or v == '': return
    ref = lettres(col) + str(ligne)
    if isinstance(v, bool): sortir(onglet, ref, 'bool', 'vrai' if v else 'faux')
    elif isinstance(v, (datetime.datetime, datetime.date)): sortir(onglet, ref, 'date', v.strftime('%Y-%m-%d'))
    elif isinstance(v, (int, float)): sortir(onglet, ref, 'nombre', repr(v))
    else: sortir(onglet, ref, 'texte', str(v)[:2000])
def par_pandas(chemin, moteur=None):
    import pandas as pd
    feuilles = pd.read_excel(chemin, sheet_name=None, header=None, engine=moteur)
    for nom_o, df in feuilles.items():
        print('§ONGLET\\t' + json.dumps(str(nom_o), ensure_ascii=False))
        for i, rang in enumerate(df.itertuples(index=False), start=1):
            for j, v in enumerate(rang, start=1):
                try:
                    if pd.isna(v): continue
                except Exception: pass
                if hasattr(v, 'to_pydatetime'): v = v.to_pydatetime()
                ecrire(str(nom_o), i, j, v)
ext = os.path.splitext(f)[1].lower()
try:
    if ext in ('.xlsx', '.xlsm'):
        import openpyxl
        wb = openpyxl.load_workbook(f, data_only=True, read_only=True)
        for ws in wb.worksheets:
            print('§ONGLET\\t' + json.dumps(ws.title, ensure_ascii=False))
            for rang in ws.iter_rows():
                for c in rang:
                    if getattr(c, 'value', None) is not None: ecrire(ws.title, c.row, c.column, c.value)
    elif ext == '.xls':
        try: par_pandas(f, 'xlrd')
        except Exception:
            subprocess.run(['soffice', '--headless', '--convert-to', 'xlsx', '--outdir', '/tmp/conv', f], check=True, capture_output=True)
            par_pandas('/tmp/conv/' + os.path.splitext(os.path.basename(f))[0] + '.xlsx')
    else: par_pandas(f)
    print('§FIN ' + str(n))
except Exception as e:
    print('§ERREUR ' + type(e).__name__ + ': ' + str(e)[:300])
`;

export const CONSIGNE_SECOURS = `Tu ouvres un classeur pour un logiciel de gestion. Exécute EXACTEMENT le programme Python donné, sans le modifier, avec l'outil d'exécution de code. S'il imprime « §ERREUR », tu peux essayer UNE autre façon d'ouvrir le fichier, en imprimant les cases au même format (une ligne « §CASE » puis un objet JSON {"o": onglet, "r": référence comme "B7", "t": "nombre" | "date" | "texte" | "bool", "v": valeur}). Ne recopie jamais toi-même une valeur : seul le programme imprime les cases. Quand c'est fini, réponds seulement « FINI ».`;

type Bloc = { type: string; content?: unknown };
// Les cases imprimées par le programme, lues dans les résultats d'exécution de la réponse ; rien d'autre n'est cru.
export function grilleImprimee(blocs: Bloc[]): Classeur {
  const sorties: string[] = [];
  for (const b of blocs) {
    if (b.type !== 'bash_code_execution_tool_result' && b.type !== 'code_execution_tool_result') continue;
    const r = b.content as { stdout?: unknown } | undefined;
    if (r && typeof r.stdout === 'string') sorties.push(r.stdout);
  }
  const onglets = new Map<string, Map<number, Case[]>>();
  const ordre: string[] = [];
  let erreur: string | null = null;
  for (const ligne of sorties.join('\n').split('\n')) {
    if (ligne.startsWith('§ERREUR')) { erreur = ligne.slice(8, 300); continue; }
    if (ligne.startsWith('§ONGLET\t')) {
      try { const nom = String(JSON.parse(ligne.slice(8))).slice(0, LIMITES_CLASSEUR.caractères); if (!onglets.has(nom)) { onglets.set(nom, new Map()); ordre.push(nom); } } catch { /* une ligne abîmée ne compte pas */ }
      continue;
    }
    if (!ligne.startsWith(`${MARQUE}\t`)) continue;
    let x: { o?: unknown; r?: unknown; t?: unknown; v?: unknown };
    try { x = JSON.parse(ligne.slice(MARQUE.length + 1)) as typeof x; } catch { continue; }
    const nom = String(x.o ?? '').slice(0, LIMITES_CLASSEUR.caractères), ref = String(x.r ?? '');
    const m = /^([A-Z]{1,3})(\d{1,7})$/.exec(ref);
    if (!nom || !m) continue;
    const t = (['nombre', 'date', 'texte', 'bool'].includes(String(x.t)) ? x.t : 'texte') as TypeCase;
    let v = String(x.v ?? '').slice(0, LIMITES_CLASSEUR.caractères);
    if (t === 'nombre') { const l = nombreLisible(v); if (l == null) continue; v = l; }
    if (t === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) continue;
    if (!onglets.has(nom)) { onglets.set(nom, new Map()); ordre.push(nom); }
    const lignes = onglets.get(nom) as Map<number, Case[]>;
    const numero = Number(m[2]);
    if (!lignes.has(numero)) lignes.set(numero, []);
    (lignes.get(numero) as Case[]).push({ ref, type: t, valeur: v });
  }
  const liste: Onglet[] = ordre.slice(0, LIMITES_CLASSEUR.onglets).map((nom) => ({
    nom, fusions: [], colonnesMasquees: [],
    lignes: [...(onglets.get(nom) ?? new Map<number, Case[]>()).entries()].sort((a, b) => a[0] - b[0]).map(([numero, cases]) => ({ numero, cases })),
  }));
  if (!liste.some((o) => o.lignes.length)) throw new IAIndisponible(erreur ? `secours-illisible : ${erreur}` : 'secours-vide', 'reponse');
  return { format: 'xlsx', onglets: liste };
}

// L'appel réel : déposer le fichier, le faire ouvrir, lire ce que le programme a imprimé, effacer le fichier.
export function secoursAnthropic(cle: string, modele = MODELE_PAR_DEFAUT, o: { ms?: number; fetch?: typeof fetch; nouvellesTentatives?: number } = {}): SecoursClasseur {
  const client = new Anthropic({ apiKey: cle, timeout: 90_000, maxRetries: o.nouvellesTentatives ?? 3, ...(o.fetch ? { fetch: o.fetch } : {}) });
  return async (fichier, extension, suivi) => {
    const ext = /^(xlsx|xlsm|xls|ods)$/.test(extension) ? extension : 'xlsx';
    const nom = `classeur.${ext}`;
    const signal = AbortSignal.timeout(o.ms ?? DELAI_IA_MS);
    let id: string | null = null;
    try {
      try {
        id = (await client.files.upload({ file: await toFile(fichier, nom), expires_in_seconds: 3_600 }, { signal })).id;
        const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: 'user', content: [
          { type: 'text', text: `Le programme :\n\n${PROGRAMME.replace('__FICHIER__', nom)}` },
          { type: 'container_upload', file_id: id },
        ] }];
        const blocs: Bloc[] = [];
        let conteneur: string | null = null;
        // Une exécution longue peut s'interrompre (« pause_turn ») : on la relance, trois fois au plus.
        for (let tour = 0; tour < 4; tour++) {
          const r = await client.beta.messages.stream({
            model: modele, max_tokens: 16_000, system: CONSIGNE_SECOURS,
            container: conteneur ? { id: conteneur, skills: [{ type: 'anthropic', skill_id: 'xlsx', version: 'latest' }] } : { skills: [{ type: 'anthropic', skill_id: 'xlsx', version: 'latest' }] },
            tools: [{ type: 'code_execution_20260521', name: 'code_execution' }],
            messages,
          }, { signal }).finalMessage();
          if (suivi && r.model) suivi.modele = r.model;
          blocs.push(...(r.content as Bloc[]));
          conteneur = (r as { container?: { id?: string } | null }).container?.id ?? conteneur;
          if (r.stop_reason !== 'pause_turn') break;
          messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        }
        return grilleImprimee(blocs);
      } catch (e) {
        if (e instanceof IAIndisponible) throw e;
        throw new IAIndisponible(e instanceof Anthropic.APIError ? `secours-api-${e.status ?? e.type ?? 'reseau'}` : 'secours-appel', raisonDeLErreur(e), { cause: e });
      }
    } finally {
      if (id) await client.files.delete(id).catch((e: unknown) => { console.error(`le classeur déposé chez Anthropic n'a pas pu être effacé (${id}) : ${e instanceof Error ? e.message : String(e)}`); });
    }
  };
}
