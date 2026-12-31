/** Dessine le plan de la ville en PNG : `npx tsx tools/map.mts captures/plan.png`. */
import { createRequire } from 'node:module';
import type { chromium as Chromium } from '@playwright/test';
import { RoadGraph } from '../src/world/graph';

const { chromium } = createRequire(import.meta.url)('@playwright/test') as { chromium: typeof Chromium };
const out = process.argv[2] ?? 'captures/plan.png';
const g = new RoadGraph();
const colors: Record<string, string> = {
  boulevard: '#f0a23c', street: '#e8e4d8', lane: '#b8c4c0', old: '#c9a27a', alley: '#8fd0d6', path: '#6fd08c', bridge: '#ff6a4a', trench: '#d060d0', tunnel: '#80308a', seam: '#555',
};
const parts: string[] = [];
for (const e of g.edges) {
  const pts = Array.from(e.xs, (x, i) => `${x.toFixed(1)},${e.zs[i].toFixed(1)}`).join(' ');
  parts.push(`<polyline points="${pts}" fill="none" stroke="${colors[e.type]}" stroke-width="${Math.max(1, e.half * 2)}" stroke-linecap="round" ${e.type === 'tunnel' ? 'stroke-dasharray="8 6"' : ''}/>`);
}
for (const n of g.nodes) parts.push(`<circle cx="${n.x}" cy="${n.z}" r="2.4" fill="#111"/><text x="${n.x + 4}" y="${n.z - 4}" font-size="9" fill="#ff5" font-family="monospace">${n.key}</text>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1120 -1120 1780 1780" width="1500" height="1500" style="background:#1c2226">${parts.join('')}</svg>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1500, height: 1500 } });
await p.setContent(`<body style="margin:0">${svg}</body>`);
await p.screenshot({ path: out });
await b.close();
const total = g.edges.reduce((s, e) => s + (e.type === 'seam' ? 0 : e.length), 0);
console.log(`${g.nodes.length} nœuds, ${g.edges.length} segments, ${(total / 1000).toFixed(1)} km de rues`);
