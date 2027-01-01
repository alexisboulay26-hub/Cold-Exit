/**
 * Monte une vidéo de présentation : les plans tournés par `film.mts`, les textes de `story.json` dans une langue,
 * la bande-son de `music.py` :
 * `npx tsx tools/trailer/edit.mts dossier_des_plans son.wav langue sortie.mp4 [images=60] [taille=1080x1920] [crf=21] [voir=0.2,3.4 dossier]`.
 * Aucune parole : tout est écrit. Les textes évitent les zones couvertes par les boutons des applications de vidéo.
 * `voir` : n'écrit que ces instants (en temps de la musique), en images séparées, pour vérifier le montage.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { chromium as Chromium } from '@playwright/test';

const { chromium } = createRequire(import.meta.url)('@playwright/test') as { chromium: typeof Chromium };
const root = new URL('../../', import.meta.url).pathname;
const [folder, sound, lang, out, ...rest] = process.argv.slice(2);
const args = new Map(rest.filter((a) => a.includes('=')).map((a) => a.split('=') as [string, string]));
const fps = Number(args.get('images') ?? 60);
const [width, height] = (args.get('taille') ?? '1080x1920').split('x').map(Number);
const story = JSON.parse(readFileSync(new URL('story.json', import.meta.url), 'utf8'));
const beats: number = story.shots.reduce((n: number, s: [string, number]) => n + s[1], 0);
const frames = Math.round(beats * story.beat * fps);

/** Image tournée à montrer à l'image `k` du film ; `null` pendant le noir. */
function source(k: number): string | null {
  let from = 0;
  for (const [name, n] of story.shots as [string, number][]) {
    const count = Math.round((from + n) * story.beat * fps) - Math.round(from * story.beat * fps);
    const i = k - Math.round(from * story.beat * fps);
    if (i < count) {
      for (let j = i; j >= 0 && name !== 'black'; j--) {
        const path = `${folder}/${name}/${String(j).padStart(4, '0')}.jpg`;
        if (existsSync(path)) return path;
      }
      return null;
    }
    from += n;
  }
  return null;
}

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
page.on('pageerror', (e) => console.log('[erreur]', e.stack?.slice(0, 1500)));
await page.route('http://montage/**', async (route) => {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body>' });
  const weight = /^\/police-(\d+)$/.exec(pathname)?.[1];
  if (weight) return route.fulfill({ contentType: 'font/woff2', body: readFileSync(`${root}node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-${weight}-normal.woff2`) });
  if (pathname === '/logo') return route.fulfill({ contentType: 'image/svg+xml', body: readFileSync(`${root}public/logo.svg`, 'utf8').replace('<svg ', '<svg width="1280" height="264" ') });
  const path = source(Number(pathname.slice(1)));
  return path ? route.fulfill({ contentType: 'image/jpeg', body: readFileSync(path) }) : route.fulfill({ status: 204 });
});
await page.goto('http://montage/');
await page.evaluate('window.__name = (f) => f');
await page.evaluate(async ({ story, lang, fps, width, height }) => {
  const w = window as any;
  for (const weight of ['600', '700', '900']) document.fonts.add(await new FontFace('Affiche', 'url(/police-' + weight + ')', { weight }).load());
  const load = (url: string): Promise<HTMLImageElement | null> => new Promise((done) => {
    const i = new Image();
    i.onload = () => done(i);
    i.onerror = () => done(null);
    i.src = url;
  });
  const logo = (await load('/logo')) as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d') as CanvasRenderingContext2D;
  /** Tout est mesuré sur une affiche de 1080 sur 1920. */
  const [W, H, unit] = [1080, 1920, width / 1080];
  const [PAPER, AMBER, INK, GO] = ['#f6f2e7', '#ffa53d', '#0a0e11', '#4fbf73'];
  const clamp = (v: number): number => Math.min(1, Math.max(0, v));
  const ease = (v: number): number => 1 - (1 - clamp(v)) ** 3;
  /** Retombée d'un choc : 1 au choc, 0 ensuite. `beats` en temps. */
  const fall = (since: number, speed: number): number => (since < 0 ? 0 : Math.exp(-since * speed));

  const starts: { name: string; at: number; n: number }[] = [];
  let sum = 0;
  for (const [name, n] of story.shots) {
    starts.push({ name, at: sum, n });
    sum += n;
  }
  const at = (name: string): number => (starts.find((s) => s.name === name) as { at: number }).at;
  const slams: number[] = story.texts.filter((t: any) => ['slam', 'giant', 'flat'].includes(t.style)).map((t: any) => t.at);
  slams.push(story.logo.at);

  interface Word { text: string; hot: boolean }
  const parse = (s: string): Word[] => s.split('*').map((text, i) => ({ text, hot: i % 2 === 1 })).filter((o) => o.text);
  const font = (size: number, weight = 900): void => {
    c.font = `${weight} ${size}px Affiche`;
    c.letterSpacing = `${(-0.012 * size).toFixed(2)}px`;
  };
  const measure = (s: string, size: number, weight = 900): number => {
    font(size, weight);
    return c.measureText(s).width;
  };
  /** Écrit une ligne centrée sur zéro, avec son ombre portée dure. */
  const write = (words: Word[], size: number, colors: { plain: string; hot: string }, shadow = true, limit = Infinity): number => {
    font(size);
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    const total = measure(words.map((o) => o.text).join(''), size);
    let x = -total / 2;
    let left = limit;
    for (const o of words) {
      const text = o.text.slice(0, Math.max(0, left));
      left -= o.text.length;
      if (shadow) {
        c.fillStyle = INK;
        for (const d of [0.055, 0.035, 0.015]) c.fillText(text, x + size * d, size * d);
        c.strokeStyle = INK;
        c.lineWidth = size * 0.05;
        c.lineJoin = 'round';
        c.strokeText(text, x, 0);
      }
      c.fillStyle = o.hot ? colors.hot : colors.plain;
      c.fillText(text, x, 0);
      x += c.measureText(o.text).width;
    }
    return total;
  };
  /** Taille de chaque ligne pour remplir la même largeur : un bloc d'affiche. */
  const fit = (lines: Word[][], box: number, most: number): number[] => lines.map((l) => Math.min(most, (box / measure(l.map((o) => o.text).join(''), 100)) * 100));

  const block = (lines: Word[][], sizes: number[], colors: { plain: string; hot: string }, shadow = true, limit = Infinity): void => {
    // Hauteur de capitale de la police : 0,7 ; 0,1 entre les lignes.
    const heights = sizes.map((s) => s * 0.7);
    const gap = Math.max(...sizes) * 0.13;
    let y = -(heights.reduce((a, b) => a + b, 0) + gap * (lines.length - 1)) / 2;
    let left = limit;
    lines.forEach((l, i) => {
      y += heights[i];
      c.save();
      c.translate(0, y);
      write(l, sizes[i], colors, shadow, left);
      c.restore();
      left -= l.reduce((n, o) => n + o.text.length, 0);
      y += gap;
    });
  };

  const draw = (t: any, b: number): void => {
    // Le tout premier texte est déjà posé : c'est lui qu'on voit sur la vignette.
    const since = b - t.at + (t.at ? 0 : 0.3);
    if (since < 0 || b >= t.end) return;
    const lines: Word[][] = t[lang].map(parse);
    const colors = { plain: PAPER, hot: t.accent ?? AMBER };
    if (t.accent) colors.plain = t.accent;
    const pulse = 1 + 0.022 * fall(b % 1, 5);
    // Arrivée : trois fois trop grand, écrasé en place en un quart de temps.
    const landing = 1 + 1.5 * (1 - ease(since / 0.26)) - 0.05 * Math.sin(clamp((since - 0.22) / 0.4) * Math.PI);
    const drift = 1 + 0.018 * (since / (t.end - t.at));
    c.save();
    c.translate(W / 2, t.y * H);
    if (t.style === 'slam' || t.style === 'giant') {
      const sizes = fit(lines, t.style === 'giant' ? 900 : 860, t.style === 'giant' ? 430 : 330);
      c.transform(1, 0, -0.07, 1, 0, 0);
      const s = landing * pulse * drift;
      c.scale(s, s);
      c.globalAlpha = clamp(since / 0.1 + 0.25);
      const split = fall(since - 0.12, 5) * 26 + (since < 0.3 ? 8 : 0);
      if (split > 0.8) {
        // Décalage rouge et bleu : l'image encaisse le choc, aux couleurs des gyrophares.
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.translate(-split, 0);
        block(lines, sizes, { plain: 'rgba(255,40,50,.75)', hot: 'rgba(255,40,50,.75)' }, false);
        c.translate(split * 2, 0);
        block(lines, sizes, { plain: 'rgba(40,110,255,.85)', hot: 'rgba(40,110,255,.85)' }, false);
        c.restore();
      }
      block(lines, sizes, colors);
    } else if (t.style === 'type') {
      const letters = lines.flat().reduce((n, o) => n + o.text.length, 0);
      const sizes = fit(lines, 800, 260);
      c.transform(1, 0, -0.07, 1, 0, 0);
      c.scale(drift * pulse, drift * pulse);
      block(lines, sizes, colors, true, Math.ceil((since / 1.4) * letters));
    } else if (t.style === 'flat') {
      const sizes = fit(lines, 780, 380);
      c.transform(1, 0, -0.07, 1, 0, 0);
      const s = 1 + 0.5 * (1 - ease(since / 0.2));
      c.scale(s, s);
      block(lines, sizes, { plain: PAPER, hot: '#ff3b2f' });
    } else if (t.style === 'count') {
      const n = Math.min(story.cars.length, 1 + Math.floor(since / story.carStep + 1e-6));
      const last = since - (n - 1) * story.carStep;
      c.transform(1, 0, -0.07, 1, 0, 0);
      const s = (1 + 0.3 * (1 - ease(last / 0.22))) * (n === story.cars.length ? drift * pulse : 1);
      c.save();
      c.scale(s, s);
      write([{ text: String(n), hot: true }], 400, colors);
      c.restore();
      c.translate(0, 180);
      write([{ text: t[lang][n > 1 ? 0 : 1], hot: false }], 190, colors);
      // Nom de la voiture, comme une plaque.
      const name = story.cars[n - 1].toUpperCase();
      c.translate(0, 770);
      const size = 104;
      const tw = measure(name, size, 900) + 90;
      c.fillStyle = AMBER;
      c.fillRect(-tw / 2, -88, tw, 122);
      c.textAlign = 'center';
      c.fillStyle = INK;
      c.fillText(name, 0, 10);
    } else if (t.style === 'line') {
      const size = Math.min(132, ...t[lang].map((s: string) => (800 / measure(s, 100, 700)) * 100));
      c.globalAlpha = ease(since / 0.5);
      c.translate(0, 26 * (1 - ease(since / 0.5)));
      font(size, 700);
      c.textAlign = 'center';
      c.shadowColor = 'rgba(0,0,0,.9)';
      c.shadowBlur = 26 * unit;
      c.fillStyle = PAPER;
      t[lang].forEach((s: string, i: number) => c.fillText(s, 0, size * (i - 0.1)));
    } else if (t.style === 'button') {
      const [text, under] = t[lang];
      const size = Math.min(84, (690 / measure(text, 100, 700)) * 100);
      const tw = measure(text, size, 700);
      const tap = b - (t.at + 3);
      const press = 1 - 0.07 * fall(Math.abs(tap), 9);
      const s = (1 + 0.5 * (1 - ease(since / 0.3))) * press * (1 + 0.03 * fall(b % 1, 5));
      c.globalAlpha = clamp(since / 0.15);
      const [hw, hh, nose] = [tw / 2 + 60, 84, 58];
      c.save();
      c.scale(s, s);
      c.beginPath();
      c.moveTo(-hw, -hh);
      c.lineTo(hw - 10, -hh);
      c.lineTo(hw - 10 + nose, 0);
      c.lineTo(hw - 10, hh);
      c.lineTo(-hw, hh);
      c.closePath();
      c.shadowColor = 'rgba(79,191,115,.75)';
      c.shadowBlur = (40 + 50 * fall(b % 1, 4)) * unit;
      c.fillStyle = tap > 0 && tap < 0.5 ? '#8af0ad' : GO;
      c.fill();
      c.shadowBlur = 0;
      font(size, 700);
      c.textAlign = 'center';
      c.fillStyle = '#06140b';
      c.fillText(text, 6, size * 0.34);
      c.restore();
      if (tap > 0) {
        // Onde du doigt qui appuie.
        c.globalAlpha = fall(tap, 2.2) * 0.9;
        c.strokeStyle = '#fff';
        c.lineWidth = 9;
        c.beginPath();
        c.arc(hw * 0.5, 20, 40 + 190 * ease(tap / 1.4), 0, Math.PI * 2);
        c.stroke();
      }
      c.globalAlpha = ease((since - 0.6) / 0.5);
      font(54, 700);
      c.textAlign = 'center';
      c.shadowColor = 'rgba(0,0,0,.95)';
      c.shadowBlur = 20 * unit;
      c.fillStyle = PAPER;
      c.fillText(under, 0, hh + 82);
    }
    c.restore();
  };

  const wash = (from: number, to: number, alpha: number): void => {
    const g = c.createLinearGradient(0, from, 0, to);
    g.addColorStop(0, `rgba(6,10,13,${alpha})`);
    g.addColorStop(1, 'rgba(6,10,13,0)');
    c.fillStyle = g;
    c.fillRect(0, Math.min(from, to), W, Math.abs(to - from));
  };

  /** Dessine l'image `k` du film. */
  w.frame = async (k: number): Promise<string> => {
    const b = k / fps / story.beat + 1e-6;
    const shot = starts.find((s) => b < s.at + s.n) ?? starts[starts.length - 1];
    const since = b - shot.at;
    c.setTransform(unit, 0, 0, unit, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = '#05080a';
    c.fillRect(0, 0, W, H);
    const image = shot.name === 'black' ? null : await load('/' + k);
    // Secousse sous chaque texte, coup de zoom à chaque coupe, battement pendant la course.
    const hit = Math.max(0, ...slams.map((s) => fall(b - s, 4.5)));
    const racing = (b >= at('go') && b < at('map')) || (b >= at('cars') && b < at('bust')) || (b >= at('end') && b < at('end') + 8);
    if (image) {
      const zoom = 1.012 + 0.07 * fall(since, 5) + 0.03 * hit + (racing ? 0.014 * fall(b % 1, 5) : 0);
      const [dx, dy] = [Math.sin(k * 2.9) * 15 * hit, Math.cos(k * 3.7) * 15 * hit];
      c.save();
      c.translate(W / 2 + dx, H / 2 + dy);
      c.scale(zoom, zoom);
      c.drawImage(image, -W / 2, -H / 2, W, H);
      c.restore();
      const g = c.createRadialGradient(W / 2, H * 0.52, H * 0.3, W / 2, H * 0.52, H * 0.68);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,.5)');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
    if (['hook', 'rush', 'bust'].includes(shot.name)) {
      // Lueur des gyrophares sur les bords.
      // Une alternance par temps, soit 2,5 par seconde : sous le seuil gênant pour les personnes sensibles aux flashs.
      const beat = b % 1;
      for (const [side, color, on] of [[0, '255,30,40', beat < 0.5], [W, '40,90,255', beat >= 0.5]] as const) {
        if (!on) continue;
        const g = c.createLinearGradient(side, 0, side ? W - 330 : 330, 0);
        g.addColorStop(0, `rgba(${color},${0.5 * (1 - (beat % 0.5) * 1.4)})`);
        g.addColorStop(1, `rgba(${color},0)`);
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
        c.globalCompositeOperation = 'source-over';
      }
    }
    if (shot.name === 'end') {
      wash(0, H * 0.5, 0.92 * ease(since / 2));
      wash(H, H * 0.5, 0.85 * ease((b - (shot.at + 4)) / 2));
      const age = b - story.logo.at;
      const s = (1 + 1.6 * (1 - ease(age / 0.3))) * (1 + 0.02 * fall(b % 1, 5));
      const [lw, lh] = [860, (860 * 132) / 640];
      c.save();
      c.translate(W / 2, story.logo.y * H);
      c.scale(s, s);
      c.globalAlpha = clamp(age / 0.12);
      c.shadowColor = 'rgba(0,0,0,.8)';
      c.shadowBlur = 40 * unit;
      c.drawImage(logo, -lw / 2, -lh / 2, lw, lh);
      c.restore();
    } else if (shot.name === 'map') wash(0, H * 0.42, 0.95);
    else if (shot.name === 'crew') since < shot.n / 2 ? wash(H, H * 0.42, 0.7) : wash(0, H * 0.5, 0.5);
    else if (image) wash(0, H * 0.5, 0.42);
    for (const t of story.texts) draw(t, b);
    // Éclair à chaque coupe de la course.
    const cut = shot.name === 'black' ? 0 : fall(since, 9) * (shot.at === 0 ? 0 : racing || shot.name === 'end' ? 0.6 : 0.35);
    if (cut > 0.01) {
      c.fillStyle = `rgba(255,250,240,${cut})`;
      c.fillRect(0, 0, W, H);
    }
    // Dernier demi-temps : fondu au noir.
    const close = clamp((b - (sum - 0.6)) / 0.55);
    if (close > 0) {
      c.fillStyle = `rgba(5,8,10,${close})`;
      c.fillRect(0, 0, W, H);
    }
    const blob: Blob = await new Promise((done) => canvas.toBlob(done as BlobCallback, 'image/jpeg', 0.96));
    return new Promise((done) => {
      const f = new FileReader();
      f.onload = () => done((f.result as string).slice((f.result as string).indexOf(',') + 1));
      f.readAsDataURL(blob);
    });
  };
}, { story, lang, fps, width, height });

const render = async (k: number): Promise<Buffer> => Buffer.from(await page.evaluate((n) => (window as any).frame(n) as Promise<string>, k), 'base64');

const wanted = args.get('voir');
if (wanted) {
  mkdirSync(out, { recursive: true });
  for (const b of wanted.split(',').map(Number)) writeFileSync(`${out}/${lang}-${b.toFixed(2).padStart(5, '0')}.jpg`, await render(Math.round(b * story.beat * fps)));
} else {
  const ffmpeg = spawn('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-i', sound,
    '-vf', 'scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', args.get('crf') ?? '21', '-profile:v', 'high', '-g', String(fps * 2),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', String(frames / fps), '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let k = 0; k < frames; k++) if (!ffmpeg.stdin.write(await render(k))) await new Promise((next) => ffmpeg.stdin.once('drain', next));
  ffmpeg.stdin.end();
  const code = await new Promise((done) => ffmpeg.on('close', done));
  if (code) throw new Error(`ffmpeg : ${code}`);
  console.log(`${out} : ${frames} images, ${frames / fps} s`);
}
await browser.close();
