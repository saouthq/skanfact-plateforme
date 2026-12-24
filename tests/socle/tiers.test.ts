// Le code d'un tiers recopié tel quel dans les écrans (web/public/tiers) : le dessin des codes QR de la TTN
// (brique 83 ; docs/facture-electronique.md), qrcode-generator (MIT). Il ne se retouche jamais à la main : il
// est, octet pour octet, celui de la version épinglée du paquet npm (une mise à jour passe par le paquet).

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = path.join(import.meta.dirname, '../..');
const lire = (f: string) => fs.readFileSync(path.join(RACINE, f));

describe('le code des tiers dans les écrans', () => {
  it('le dessin des codes QR est celui du paquet épinglé, octet pour octet', () => {
    const paquet = JSON.parse(lire('node_modules/qrcode-generator/package.json').toString('utf8')) as { version: string };
    const nous = JSON.parse(lire('package.json').toString('utf8')) as { devDependencies: Record<string, string> };
    expect(nous.devDependencies['qrcode-generator']).toBe(paquet.version);
    expect(lire('web/public/tiers/qrcode.js').equals(lire('node_modules/qrcode-generator/dist/qrcode.js'))).toBe(true);
  });

  // (1.390.400) Celui-ci n'est pas parmi nos paquets : l'empreinte de chaque fichier, prise sur l'archive publiée, tient sa version.
  it('le lecteur de codes-barres est zxing-wasm 3.1.8, octet pour octet, avec ses deux licences', () => {
    const dossier = 'web/public/tiers/zxing-wasm/', empreinte = (f: string) => createHash('sha256').update(lire(dossier + f)).digest('hex');
    expect([empreinte('zxing-wasm.js'), empreinte('zxing_reader.wasm')]).toEqual(['7eae17ea3809796ea13b63d175a404dcea1e2f737697e90656fb374b16583758', '8451d7fe72f3d8e9ced56c7b6805e8bab88a0c218bfcd25c47c0a999e8188f3d']);
    expect(lire(`${dossier}LISEZMOI.txt`).toString('utf8')).toMatch(/^zxing-wasm 3\.1\.8 /);
    expect([lire(`${dossier}LICENSE`).toString('utf8'), lire(`${dossier}LICENSE-zxing-cpp`).toString('utf8')]).toEqual([expect.stringMatching(/^MIT License/), expect.stringMatching(/^\s*Apache License\s+Version 2\.0/)]);
  });
});
