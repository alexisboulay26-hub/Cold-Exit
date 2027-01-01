/**
 * Vignettes et aperçus muets de CrazyGames : `npx tsx tools/trailer/portal.mts dossier_des_plans sortie`.
 * Le dossier contient `land` et `port` (plans de `preview.mts` en 1920x1080 et 1080x1620, 30 images par seconde), et
 * `still/land`, `still/port`, `still/carre` (première image du plan `cover`, en grand). Chaque aperçu démarre sur sa
 * vignette, puis le titre s'efface. Ni son, ni texte, ni écran noir : les règles du portail.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { PREVIEW } from './preview.mjs';

const FPS = 30;
/** Le titre reste ce temps, puis s'efface (s). */
const TITLE = { stay: 0.35, fade: 0.35 };
const COVERS = [
  { name: 'crazygames-landscape-1920x1080', still: 'land', video: 'land', size: [1920, 1080], logo: 0.5, top: 0.075 },
  { name: 'crazygames-portrait-800x1200', still: 'port', video: 'port', size: [800, 1200], logo: 0.86, top: 0.075 },
  { name: 'crazygames-square-800x800', still: 'carre', video: null, size: [800, 800], logo: 0.84, top: 0.07 },
] as const;
const VIDEOS = { land: ['crazygames-preview-landscape-1920x1080', 1920, 1080], port: ['crazygames-preview-portrait-1080x1620', 1080, 1620] } as const;

const [from, out] = process.argv.slice(2).map((p) => resolve(p));
mkdirSync(out, { recursive: true });
const ffmpeg = (...args: string[]): void => void execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
const logo = readFileSync('public/logo.svg', 'utf8');
const browser = await chromium.launch();

/** Titre seul sur fond transparent, avec une ombre douce qui le détache des fenêtres éclairées. */
async function title(width: number, height: number, share: number, top: number, file: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>
    body { margin: 0; height: 100vh; background: linear-gradient(rgba(6,9,12,.62), rgba(6,9,12,.34) ${(top + 0.16) * 100}%, transparent ${(top + 0.34) * 100}%); }
    svg { position: absolute; top: ${top * 100}vh; left: ${(50 - share * 50)}vw; width: ${share * 100}vw; height: auto; filter: drop-shadow(0 .6vh 1.6vh rgba(0,0,0,.75)); }
  </style>${logo}`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}

for (const c of COVERS) {
  const [w, h] = c.size;
  const over = join(from, `${c.name}-titre.png`);
  await title(w, h, c.logo, c.top, over);
  ffmpeg('-i', join(from, 'still', c.still, 'cover/0000.jpg'), '-i', over, '-filter_complex', `[0]scale=${w}:${h}:flags=lanczos[a];[a][1]overlay`, '-q:v', '2', '-frames:v', '1', join(out, `${c.name}.jpg`));
  if (!c.video) continue;
  const [name, vw, vh] = VIDEOS[c.video];
  await title(vw, vh, c.logo, c.top, over);
  const list = join(from, `${c.video}.txt`);
  const images: string[] = [];
  for (const shot of PREVIEW) for (let k = 0; k < Math.round(shot.seconds * FPS); k++) {
    const file = join(from, c.video, shot.name, `${String(k).padStart(4, '0')}.jpg`);
    if (!existsSync(file)) throw new Error(`image absente : ${file}`);
    images.push(`file '${file}'\nduration ${1 / FPS}`);
  }
  writeFileSync(list, images.join('\n'));
  ffmpeg(
    '-r', String(FPS), '-f', 'concat', '-safe', '0', '-i', list, '-loop', '1', '-framerate', String(FPS), '-t', '1', '-i', over,
    '-filter_complex', `[1]format=rgba,fade=out:st=${TITLE.stay}:d=${TITLE.fade}:alpha=1[t];[0][t]overlay=eof_action=pass,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-r', String(FPS), '-frames:v', String(images.length), '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-maxrate', '18M', '-bufsize', '18M', '-profile:v', 'high',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', join(out, `${name}.mp4`),
  );
  console.log(`${name} : ${images.length} images, ${(images.length / FPS).toFixed(1)} s`);
}
await browser.close();
