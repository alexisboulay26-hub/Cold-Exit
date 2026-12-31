/**
 * Le jeu entier dans un seul fichier, à ouvrir d'un double-clic, sans serveur ni installation :
 * `npm run build:single` écrit `dist/cold-exit.html`. Pour essayer et montrer le jeu ; les portails veulent les
 * builds normaux.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build, type Rolldown } from 'vite';

const result = await build({
  logLevel: 'error',
  build: {
    write: false,
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const { output } = (Array.isArray(result) ? result[0] : result) as Rolldown.RolldownOutput;
let html = '';
let code = '';
let css = '';
for (const f of output) {
  if (f.type === 'chunk') code += f.code;
  else if (f.fileName.endsWith('.css')) css += String(f.source);
  else if (f.fileName.endsWith('.html')) html = String(f.source);
}
if (!html || !code || !css) throw new Error('build incomplet');
const image = (name: string): string => `data:image/svg+xml;base64,${readFileSync(`public/${name}`).toString('base64')}`;
const licences = readFileSync('public/licences.txt', 'utf8').replaceAll('--', '- -');
// Une fonction de remplacement : le code du jeu contient des « $& » que `replace` interpréterait.
html = html
  .replace(/\s*<script type="module"[^>]*><\/script>/, '')
  .replace(/\s*<link rel="stylesheet"[^>]*>/, () => `\n    <style>${css}</style>`)
  .replace('./icon.svg', () => image('icon.svg'))
  .replace('./logo.svg', () => image('logo.svg'))
  .replace('</body>', () => `  <script type="module">${code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')}</script>\n    <!--\n${licences}\n-->\n  </body>`);
const left = html.match(/(?:src|href)="\.\/[^"]*"/g);
if (left) throw new Error(`fichiers encore séparés : ${left.join(', ')}`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/cold-exit.html', html);
console.log(`dist/cold-exit.html : ${(Buffer.byteLength(html) / 1e6).toFixed(1)} Mo`);
