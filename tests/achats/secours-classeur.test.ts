// (1.390.296) Le second système qui ouvre un classeur, de secours (serveur/achats/secours-classeur.ts) : l'ancien .xls et le
// classeur que nous lisons mal s'ouvrent chez Anthropic, par Python. Aucun appel réel ne part : l'API est jouée par un essai.
// Ce qui est garanti :
//   - seules les cases IMPRIMÉES par le programme comptent ; ce que l'IA écrit dans sa réponse ne devient jamais une case ;
//   - les nombres se rendent comme Excel les montre ; une date mal formée, une référence inventée ne passent pas ;
//   - le fichier déposé chez Anthropic est EFFACÉ après la lecture, qu'elle ait réussi ou non ;
//   - ce qui part : le fichier, le programme, la consigne, la compétence « xlsx » et l'outil d'exécution, rien d'autre.

import { describe, expect, it } from 'vitest';
import { IAIndisponible } from '../../serveur/achats/lecture-ia.ts';
import { CONSIGNE_SECOURS, grilleImprimee, secoursAnthropic } from '../../serveur/achats/secours-classeur.ts';

const sortie = (stdout: string) => ({ type: 'bash_code_execution_tool_result', content: { type: 'bash_code_execution_result', stdout, stderr: '', return_code: 0, content: [] } });
const IMPRIME = [
  '§ONGLET\t"Achats"',
  '§CASE\t{"o": "Achats", "r": "A1", "t": "texte", "v": "Fournisseur"}',
  '§CASE\t{"o": "Achats", "r": "A2", "t": "texte", "v": "Le Glaçon"}',
  '§CASE\t{"o": "Achats", "r": "B2", "t": "nombre", "v": "9379.8900000000003"}',
  '§CASE\t{"o": "Achats", "r": "C2", "t": "date", "v": "2026-10-05"}',
  '§CASE\t{"o": "Achats", "r": "D2", "t": "date", "v": "5 octobre"}',
  '§CASE\t{"o": "Achats", "r": "ZZZZ9", "t": "texte", "v": "hors grille"}',
  '§CASE\t{abîmé',
  '§FIN 6',
].join('\n');

describe('le secours : ce que le programme imprime', () => {
  it('les cases imprimées deviennent la grille ; une date mal formée, une référence inventée, une ligne abîmée ne passent pas', () => {
    const c = grilleImprimee([sortie(IMPRIME), { type: 'text', content: '§CASE\t{"o": "Achats", "r": "A3", "t": "nombre", "v": "1000000"}' }]);
    expect(c.onglets).toEqual([{ nom: 'Achats', fusions: [], colonnesMasquees: [], lignes: [
      { numero: 1, cases: [{ ref: 'A1', type: 'texte', valeur: 'Fournisseur' }] },
      { numero: 2, cases: [{ ref: 'A2', type: 'texte', valeur: 'Le Glaçon' }, { ref: 'B2', type: 'nombre', valeur: '9379.89' }, { ref: 'C2', type: 'date', valeur: '2026-10-05' }] },
    ] }]);
  });

  it('rien d\'imprimé, ou une erreur du programme : la lecture n\'aboutit pas, en le disant', () => {
    const raison = (f: () => unknown) => { try { f(); return 'lu'; } catch (e) { return e instanceof IAIndisponible ? `${e.raison} ${e.message}` : 'autre'; } };
    expect(raison(() => grilleImprimee([sortie('§ERREUR ValueError: fichier abîmé')]))).toBe('reponse secours-illisible : ValueError: fichier abîmé');
    expect(raison(() => grilleImprimee([{ type: 'text', content: 'FINI' }]))).toBe('reponse secours-vide');
  });
});

describe('le secours : l\'appel', () => {
  const ev = (type: string, data: Record<string, unknown>) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const flux = (blocs: Record<string, unknown>[]) => new Response([
    ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 }, container: { id: 'cont_1', expires_at: '2026-12-16T12:00:00Z' } } }),
    ...blocs.flatMap((b, i) => [ev('content_block_start', { index: i, content_block: b }), ev('content_block_stop', { index: i })]),
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } }),
    ev('message_stop', {}),
  ].join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });

  it('dépose le fichier, le fait ouvrir par le programme, lit ce qu\'il imprime, puis EFFACE le fichier', async () => {
    const vus: { methode: string; url: string; corps?: Record<string, unknown> }[] = [];
    const faux: typeof fetch = async (url, init) => {
      const u = String(url), methode = init?.method ?? 'GET';
      if (u.endsWith('/v1/files') && methode === 'POST') { vus.push({ methode, url: u }); return new Response(JSON.stringify({ id: 'file_essai', type: 'file', filename: 'classeur.xls', mime_type: 'application/vnd.ms-excel', size_bytes: 8, created_at: '2026-12-16T10:00:00Z' }), { status: 200, headers: { 'content-type': 'application/json' } }); }
      if (u.includes('/v1/files/file_essai') && methode === 'DELETE') { vus.push({ methode, url: u }); return new Response(JSON.stringify({ id: 'file_essai', type: 'file_deleted' }), { status: 200, headers: { 'content-type': 'application/json' } }); }
      vus.push({ methode, url: u, corps: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return flux([{ type: 'server_tool_use', id: 'x1', name: 'bash_code_execution', input: { command: 'python3 lire.py' } }, { ...sortie(IMPRIME), tool_use_id: 'x1' }, { type: 'text', text: 'FINI' }]);
    };
    const suivi: { modele?: string } = {};
    const c = await secoursAnthropic('cle', 'claude-opus-5-5', { fetch: faux, nouvellesTentatives: 0 })(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), 'xls', suivi);
    expect(c.onglets[0]?.lignes).toHaveLength(2);
    expect(suivi.modele).toBe('claude-opus-5-5');
    expect(vus.map((v) => `${v.methode} ${new URL(v.url).pathname}`)).toEqual(['POST /v1/files', 'POST /v1/messages', 'DELETE /v1/files/file_essai']);
    const corps = vus[1]?.corps ?? {};
    expect(Object.keys(corps).sort()).toEqual(['container', 'max_tokens', 'messages', 'model', 'stream', 'system', 'tools']);
    expect(corps).toMatchObject({ system: CONSIGNE_SECOURS, container: { skills: [{ type: 'anthropic', skill_id: 'xlsx', version: 'latest' }] }, tools: [{ type: 'code_execution_20260521', name: 'code_execution' }] });
    const contenu = JSON.stringify(corps.messages);
    expect(contenu).toContain('{"type":"container_upload","file_id":"file_essai"}');
    expect(contenu).toContain('NOM = \'classeur.xls\'');
  });

  it('une panne au milieu : le fichier est effacé quand même', async () => {
    const vus: string[] = [];
    const faux: typeof fetch = async (url, init) => {
      const u = String(url), methode = init?.method ?? 'GET';
      if (u.includes('/v1/')) vus.push(`${methode} ${new URL(u).pathname}`);
      if (u.endsWith('/v1/files')) return new Response(JSON.stringify({ id: 'file_2', type: 'file', filename: 'classeur.xlsx', mime_type: 'x', size_bytes: 1, created_at: '2026-12-16T10:00:00Z' }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (methode === 'DELETE') return new Response(JSON.stringify({ id: 'file_2', type: 'file_deleted' }), { status: 200, headers: { 'content-type': 'application/json' } });
      return new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'non' } }), { status: 400, headers: { 'content-type': 'application/json' } });
    };
    await expect(secoursAnthropic('cle', undefined, { fetch: faux, nouvellesTentatives: 0 })(Buffer.from('x'), 'xlsx')).rejects.toBeInstanceOf(IAIndisponible);
    expect(vus).toEqual(['POST /v1/files', 'POST /v1/messages', 'DELETE /v1/files/file_2']);
  });
});
