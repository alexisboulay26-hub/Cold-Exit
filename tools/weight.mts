/**
 * Contrôle des trois builds livrés : `npm run weight` (après les builds).
 * Poids compressé au premier chargement, nombre de fichiers, adresses externes, restes de développement.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { CRAZYGAMES_SCRIPT, POKI_SCRIPT } from '../src/config/platform';

/** Objectif interne du cahier des charges : moins de 6 Mo compressés au premier chargement. */
const BUDGET = 6e6;
/** Adresses écrites dans le code des bibliothèques (espaces de noms, liens de documentation) : jamais appelées. */
const HARMLESS = /^https?:\/\/(www\.w3\.org|github\.com|jcgt\.org|threejs\.org|rapier\.rs|docs\.rs)\b/;
const LEFTOVERS = ['__game', '__ready', '__run', '__portal', 'fakePortal', 'console.log', 'debugger', 'TODO'];
/** Déjà compressés : le serveur les envoie tels quels. */
const PACKED = /\.(woff2|png|jpg|webp)$/;

const mb = (n: number): string => `${(n / 1e6).toFixed(2)} Mo`;
let failed = false;

for (const build of ['local', 'poki', 'crazygames'] as const) {
  const root = `dist/${build}`;
  if (!existsSync(root)) {
    console.log(`${build} : build absent (npm run build:${build})`);
    failed = true;
    continue;
  }
  const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
  let raw = 0;
  let gzip = 0;
  let brotli = 0;
  const urls = new Set<string>();
  const left = new Set<string>();
  for (const f of files) {
    const data = readFileSync(f);
    // Le texte des licences n'est lu que si on l'ouvre.
    if (f.endsWith('licences.txt')) continue;
    raw += data.length;
    gzip += PACKED.test(f) ? data.length : gzipSync(data, { level: 9 }).length;
    brotli += PACKED.test(f) ? data.length : brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).length;
    if (PACKED.test(f)) continue;
    // Le seul journal toléré est l'enveloppe de Three.js, que le jeu livré fait taire (src/render/stage.ts).
    const text = data.toString('utf8').replace(/console\.log\(t,\.\.\.e\)/, '');
    for (const [url] of text.matchAll(/https?:\/\/[^\s"'`<>()\\,;]+/g)) if (!HARMLESS.test(url)) urls.add(url);
    for (const word of LEFTOVERS) if (text.includes(word)) left.add(word);
    if (/(src|href)="\//.test(text)) left.add('chemin absolu');
  }
  const allowed: string[] = { local: [], poki: [POKI_SCRIPT], crazygames: [CRAZYGAMES_SCRIPT] }[build];
  const strange = [...urls].filter((u) => !allowed.includes(u));
  const ok = gzip < BUDGET && !strange.length && !left.size;
  failed ||= !ok;
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${build.padEnd(11)} ${mb(raw)} brut, ${mb(gzip)} gzip, ${mb(brotli)} brotli, ${files.length} fichiers`);
  if (strange.length) console.log('      adresses inattendues :', strange.join(' '));
  if (left.size) console.log('      restes de développement :', [...left].join(', '));
}
process.exitCode = failed ? 1 : 0;
