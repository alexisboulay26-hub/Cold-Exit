import type { SurfaceMesh } from './mesh';

/** Boîte alignée sur les axes, de (x0, z0) à (x1, z1). */
export function block(m: SurfaceMesh, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, tint: number, layer: number, bottom = false, topTint = tint, topLayer = layer): void {
  m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, 1, 0, Math.abs(x1 - x0) / 2, Math.abs(z1 - z0) / 2, y1 - y0, tint, layer, topTint, topLayer, bottom);
}

/** Poutre droite entre deux points quelconques, de section carrée. */
export function beam(m: SurfaceMesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number, half: number, tint: number, layer: number): void {
  m.tube([ax, ay, az, bx, by, bz], half * 1.414, 4, tint, layer);
}

/** Cylindre vertical avec couvercle. */
export function column(m: SurfaceMesh, x: number, z: number, y0: number, y1: number, r0: number, r1: number, sides: number, tint: number, layer: number, lid = true): void {
  m.tube([x, y0, z, x, y1, z], r0, sides, tint, layer, r1);
  if (!lid) return;
  const center = m.vertex(x, y1, z, 0, 1, 0, x, z, tint, layer);
  const ring: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    ring.push(m.vertex(x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1, 0, 1, 0, x + Math.cos(a) * r1, z + Math.sin(a) * r1, tint, layer));
  }
  for (let i = 0; i < sides; i++) m.orientedUp(center, ring[i], ring[(i + 1) % sides]);
}

/** Dôme ou cône : profil de rayons et de hauteurs, du bas vers le haut. */
export function lathe(m: SurfaceMesh, x: number, z: number, profile: readonly (readonly [number, number])[], sides: number, tint: number, layer: number): void {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    const slope = Math.hypot(y1 - y0, r0 - r1) || 1;
    const nr = (y1 - y0) / slope;
    const ny = (r0 - r1) / slope;
    const low: number[] = [];
    const high: number[] = [];
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      low.push(m.vertex(x + cx * r0, y0, z + cz * r0, cx * nr, ny, cz * nr, (k / sides) * r0 * 6.28, y0, tint, layer));
      high.push(m.vertex(x + cx * r1, y1, z + cz * r1, cx * nr, ny, cz * nr, (k / sides) * r0 * 6.28, y0 + slope, tint, layer));
    }
    for (let k = 0; k < sides; k++) m.quad(low[k + 1], low[k], high[k], high[k + 1]);
  }
}

/** Pylône en treillis à base carrée : quatre faces ajourées. */
export function lattice(m: SurfaceMesh, x: number, z: number, y0: number, y1: number, half: number, tint: number, layer: number): void {
  const c = [[-half, -half], [half, -half], [half, half], [-half, half]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = c[(i + 1) % 4];
    const [bx, bz] = c[i];
    m.wall(x + ax, z + az, x + bx, z + bz, y0, y0, y1, y1, tint, layer);
    m.wall(x + bx, z + bz, x + ax, z + az, y0, y0, y1, y1, tint, layer);
  }
}

/** Plaque verticale visible des deux côtés. */
export function sheet(m: SurfaceMesh, ax: number, az: number, bx: number, bz: number, y0a: number, y0b: number, y1a: number, y1b: number, tint: number, layer: number): void {
  m.wall(ax, az, bx, bz, y0a, y0b, y1a, y1b, tint, layer);
  m.wall(bx, bz, ax, az, y0b, y0a, y1b, y1a, tint, layer);
}
