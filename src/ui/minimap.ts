import type { Police } from '../ai/dispatch';
import { CITY } from '../config/city';
import { HUD } from '../config/hud';
import { damp, lerp, smoothstep, TAU } from '../core/math';
import type { Run } from '../gameplay/run';
import type { RoadGraph } from '../world/graph';
import { MAP_COLORS, type CityMap } from './cityMap';
import { routeLine } from './routePainter';

const INK = '#0d1114';
const PAPER = '#f1ede2';
const RED = '#ff5b4d';
const BLUE = '#6f9bff';
const CYAN = '#8fe9ee';
const AMBER = '#f3b04c';
const SAND = '#f6d7a0';

/** Ce que la mini-carte montre en plus des rues. */
export interface MapView {
  run: Run;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  /** Atout « scanner » : barrages connus à l'avance. */
  scanner: boolean;
}

/** Mini-carte ronde, orientée dans le sens de la voiture. */
export class Minimap {
  readonly canvas = document.createElement('canvas');
  private readonly c: CanvasRenderingContext2D;
  private readonly map: CityMap;
  private readonly graph: RoadGraph;
  private size = 0;
  private radius: number = HUD.minimap.radiusSlow;
  /** Itinéraire conseillé : x, z, x, z… */
  private route: number[] = [];
  private routeIn = 0;
  private wait = 0;

  constructor(map: CityMap) {
    this.map = map;
    this.graph = map.city.graph;
    this.canvas.className = 'minimap';
    this.c = this.canvas.getContext('2d') as CanvasRenderingContext2D;
  }

  resize(pixels: number): void {
    const n = Math.max(64, Math.round(pixels));
    if (n === this.size) return;
    this.size = this.canvas.width = this.canvas.height = n;
  }

  reset(): void {
    this.route = [];
    this.routeIn = this.wait = 0;
    this.radius = HUD.minimap.radiusSlow;
  }

  update(v: MapView, dt: number, time: number): void {
    this.wait -= dt;
    this.routeIn -= dt;
    if (this.wait > 0) return;
    const step = 1 / HUD.minimap.rate;
    this.wait = Math.max(0, this.wait + step);
    const { police } = v.run;
    const guide = police.mode === 'search' || police.mode === 'lost' || police.mode === 'idle';
    if (!guide) this.route = [];
    else if (this.routeIn <= 0) {
      this.routeIn = HUD.routeEvery;
      this.plan(v);
    }
    const M = HUD.minimap;
    this.radius = damp(this.radius, lerp(M.radiusSlow, M.radiusFast, smoothstep(8, M.fastSpeed, v.speed)), 1.6, step);
    this.draw(v, police, time);
  }

  /** Itinéraire conseillé vers la planque, en pointillés. */
  private plan(v: MapView): void {
    const { run } = v;
    const { road, hideout } = run;
    if (road.edge < 0) return;
    const r = this.graph.route(road.edge, road.s, hideout.edge, hideout.s, {
      heading: 0,
      turnBack: 30,
      weight: (e) => (run.world.passable(e) ? 1 : Infinity),
    });
    this.route = r ? routeLine(this.graph, r.steps, road.s, hideout.s) : [];
  }

  private draw(v: MapView, police: Police, time: number): void {
    const { c, map, size } = this;
    const half = size / 2;
    const k = half / this.radius;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = MAP_COLORS.sea;
    c.fillRect(0, 0, size, size);
    // Repère de la carte : le cap de la voiture vers le haut, elle-même un peu sous le centre.
    const cy = half * 1.24;
    const cos = Math.cos(v.yaw + Math.PI);
    const sin = Math.sin(v.yaw + Math.PI);
    // écran = R · (monde − voiture) · k
    c.setTransform(cos * k, sin * k, -sin * k, cos * k, half - (v.x * cos - v.z * sin) * k, cy - (v.x * sin + v.z * cos) * k);
    const m = 1 / map.scale;
    c.drawImage(map.canvas, CITY.bounds.minX, CITY.bounds.minZ, map.canvas.width * m, map.canvas.height * m);

    if (this.route.length) {
      c.strokeStyle = CYAN;
      c.lineWidth = 3.4 / k;
      c.lineCap = 'round';
      c.setLineDash([5 / k, 6 / k]);
      c.beginPath();
      for (let i = 0; i < this.route.length; i += 2) c.lineTo(this.route[i], this.route[i + 1]);
      c.stroke();
      c.setLineDash([]);
    }
    if (police.zone.active) {
      c.beginPath();
      c.arc(police.zone.x, police.zone.z, police.zone.radius, 0, TAU);
      c.fillStyle = 'rgba(243,176,76,0.13)';
      c.fill();
      c.strokeStyle = AMBER;
      c.lineWidth = 2.4 / k;
      c.setLineDash([9 / k, 6 / k]);
      c.stroke();
      c.setLineDash([]);
    }

    // Symboles : toujours droits, posés en pixels.
    const px = (x: number, z: number): [number, number] => [half + ((x - v.x) * cos - (z - v.z) * sin) * k, cy + ((x - v.x) * sin + (z - v.z) * cos) * k];
    c.setTransform(1, 0, 0, 1, 0, 0);
    const u = size / 170;
    for (const b of police.blocks) this.barrier(...px(b.x, b.z), u, 1);
    if (v.scanner && police.planned) this.barrier(...px(police.planned.x, police.planned.z), u, 0.45 + 0.55 * Math.abs(Math.sin(time * 5)));
    for (const p of police.units) {
      if (!p.active || p.state.is('roadblock')) continue;
      const { pos } = p.car;
      const d = Math.hypot(pos.x - v.x, pos.z - v.z);
      if (d > (p.siren || v.scanner ? HUD.minimap.heard : HUD.minimap.seen)) continue;
      const [x, y] = px(pos.x, pos.z);
      const calm = !police.knows(p);
      this.unit(x, y, wrapScreen(p.car.yaw, v.yaw), u, calm ? PAPER : p.siren && Math.sin(time * 9 + p.id) > 0 ? RED : BLUE);
    }
    for (const p of v.run.traffic.patrols) {
      if (!p.active || Math.hypot(p.pos.x - v.x, p.pos.z - v.z) > (v.scanner ? HUD.minimap.heard : HUD.minimap.seen)) continue;
      const [x, y] = px(p.pos.x, p.pos.z);
      this.unit(x, y, wrapScreen(p.yaw, v.yaw), u, PAPER);
    }
    const { twin } = v.run;
    if (twin && !v.run.leftBehind) this.relay(this.edgeOf(px(twin.pos.x, twin.pos.z), cy, half, u), u);
    this.home(this.edgeOf(px(v.run.hideout.x, v.run.hideout.z), cy, half, u), u, v.run.closed);
    this.me(half, cy, u);
    this.north(v.yaw, half, u);
  }

  private me(x: number, y: number, u: number): void {
    const { c } = this;
    c.beginPath();
    c.moveTo(x, y - 9 * u);
    c.lineTo(x + 6.4 * u, y + 7 * u);
    c.lineTo(x, y + 3.6 * u);
    c.lineTo(x - 6.4 * u, y + 7 * u);
    c.closePath();
    c.fillStyle = PAPER;
    c.strokeStyle = INK;
    c.lineWidth = 2.4 * u;
    c.stroke();
    c.fill();
  }

  /** Voiture de police : losange bleu, qui clignote en rouge quand la sirène hurle, blanc quand elle ne cherche pas le joueur. */
  private unit(x: number, y: number, angle: number, u: number, color: string): void {
    const { c } = this;
    const r = 6.2 * u;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.beginPath();
    c.moveTo(0, -r * 1.25);
    c.lineTo(r * 0.85, 0);
    c.lineTo(0, r * 1.05);
    c.lineTo(-r * 0.85, 0);
    c.closePath();
    c.strokeStyle = INK;
    c.lineWidth = 3 * u;
    c.stroke();
    c.fillStyle = color;
    c.fill();
    c.restore();
  }

  private barrier(x: number, y: number, u: number, alpha: number): void {
    const { c } = this;
    const w = 9 * u;
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = INK;
    c.fillRect(x - w - 2 * u, y - 5.5 * u, w * 2 + 4 * u, 11 * u);
    c.fillStyle = PAPER;
    c.fillRect(x - w, y - 3.5 * u, w * 2, 7 * u);
    c.fillStyle = RED;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      const a = x - w + i * w * 0.7;
      c.moveTo(a, y + 3.5 * u);
      c.lineTo(a + w * 0.32, y + 3.5 * u);
      c.lineTo(a + w * 0.62, y - 3.5 * u);
      c.lineTo(a + w * 0.3, y - 3.5 * u);
      c.fill();
    }
    c.restore();
  }

  /** Ramène au bord du cercle un repère trop loin pour être visible. */
  private edgeOf([x, y]: [number, number], cy: number, half: number, u: number): [number, number] {
    const limit = half - 12 * u;
    const dx = x - half;
    const dy = y - half;
    if (Math.hypot(dx, dy) <= limit) return [x, y];
    // Le trait part de la voiture, pas du centre : la direction reste juste.
    const ay = cy - half;
    const vy = dy - ay;
    const a = dx * dx + vy * vy;
    const b = 2 * ay * vy;
    const e = ay * ay - limit * limit;
    const t = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * e))) / (2 * a);
    return [half + dx * t, half + ay + vy * t];
  }

  /** Voiture relais : deux flèches tête-bêche. */
  private relay([x, y]: [number, number], u: number): void {
    const { c } = this;
    const s = 6.4 * u;
    c.beginPath();
    c.arc(x, y, s * 1.35, 0, TAU);
    c.fillStyle = '#4a3a1c';
    c.fill();
    c.strokeStyle = SAND;
    c.lineWidth = 1.8 * u;
    c.stroke();
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    for (const k of [1, -1]) {
      c.moveTo(x - 0.75 * s * k, y - 0.34 * s * k);
      c.lineTo(x + 0.75 * s * k, y - 0.34 * s * k);
      c.lineTo(x + 0.36 * s * k, y - 0.74 * s * k);
    }
    c.stroke();
  }

  /** Planque : maison, barrée quand elle est fermée au joueur. */
  private home([x, y]: [number, number], u: number, closed: boolean): void {
    const { c } = this;
    const s = 7.4 * u;
    c.beginPath();
    c.arc(x, y, s * 1.35, 0, TAU);
    c.fillStyle = closed ? '#5a2a26' : '#0d4a4f';
    c.fill();
    c.strokeStyle = closed ? RED : CYAN;
    c.lineWidth = 1.8 * u;
    c.stroke();
    c.fillStyle = PAPER;
    c.beginPath();
    c.moveTo(x, y - s * 0.85);
    c.lineTo(x + s * 0.85, y - s * 0.05);
    c.lineTo(x + s * 0.6, y - s * 0.05);
    c.lineTo(x + s * 0.6, y + s * 0.7);
    c.lineTo(x - s * 0.6, y + s * 0.7);
    c.lineTo(x - s * 0.6, y - s * 0.05);
    c.lineTo(x - s * 0.85, y - s * 0.05);
    c.closePath();
    c.fill();
    if (closed) {
      c.strokeStyle = RED;
      c.lineWidth = 2.6 * u;
      c.beginPath();
      c.moveTo(x - s * 0.9, y + s * 0.9);
      c.lineTo(x + s * 0.9, y - s * 0.9);
      c.stroke();
    }
  }

  private north(yaw: number, half: number, u: number): void {
    const { c } = this;
    // Le nord (−z) tourne avec la carte.
    const a = yaw + Math.PI;
    const x = half + Math.sin(a) * (half - 9 * u);
    const y = half - Math.cos(a) * (half - 9 * u);
    c.font = `700 ${12 * u}px "Barlow Condensed", sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 3.4 * u;
    c.strokeStyle = INK;
    c.strokeText('N', x, y);
    c.fillStyle = PAPER;
    c.fillText('N', x, y);
  }
}

/** Angle écran d'une voiture, quand la carte tourne avec le joueur (0 : vers le haut, sens horaire). */
const wrapScreen = (yaw: number, mine: number): number => mine - yaw;
