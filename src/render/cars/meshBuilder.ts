/** Assemble des surfaces, puis calcule des normales lisses qui respectent les arêtes vives. */

export interface CarMeshData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  /** Numéro du feu auquel appartient le sommet (voir `LIGHT`), 0 pour la carrosserie. */
  lights: Float32Array;
  indices: Uint16Array;
  /** Sommets de même position et de même normale : sert à recalculer l'éclairage après un choc. */
  groups: Uint16Array;
  groupCount: number;
}

export class MeshBuilder {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly light: number[] = [];
  private readonly tri: number[] = [];

  vertex(x: number, y: number, z: number, u: number, v: number, light = 0): number {
    this.pos.push(x, y, z);
    this.uv.push(u, v);
    this.light.push(light);
    return this.pos.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    if (a !== b && b !== c && a !== c) this.tri.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.triangle(a, b, c);
    this.triangle(a, c, d);
  }

  /** Relie une grille de sommets `rows` x `cols`. `flip` inverse la face visible. */
  grid(ids: readonly number[], cols: number, rows: number, flip: boolean): void {
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = ids[r * cols + c];
        const b = ids[r * cols + c + 1];
        const d = ids[(r + 1) * cols + c];
        const e = ids[(r + 1) * cols + c + 1];
        if (flip) this.quad(a, d, e, b);
        else this.quad(a, b, e, d);
      }
    }
  }

  /** Pavé droit, éventuellement incliné autour de l'axe x. */
  box(
    cx: number, cy: number, cz: number, hx: number, hy: number, hz: number,
    u: number, v: number, light = 0, tilt = 0,
  ): void {
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const ids: number[] = [];
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? hx : -hx;
      const y = i & 2 ? hy : -hy;
      const z = i & 4 ? hz : -hz;
      ids.push(this.vertex(cx + x, cy + y * c - z * s, cz + y * s + z * c, u, v, light));
    }
    const [a, b, d, e, f, g, h, k] = ids;
    this.quad(a, d, e, b); // arrière
    this.quad(f, g, k, h); // avant
    this.quad(a, f, h, d); // côté -x
    this.quad(b, e, k, g); // côté +x
    this.quad(d, h, k, e); // dessus
    this.quad(a, b, g, f); // dessous
  }

  /** Bloc aux arêtes adoucies : deux anneaux octogonaux, face avant plus petite (rétroviseur, feux). */
  pod(cx: number, cy: number, z0: number, z1: number, hx: number, hy: number, taper: number, u: number, v: number, uBack: number, vBack: number): void {
    const cut = 0.34;
    const shape: [number, number][] = [[1, 1 - cut], [1 - cut, 1], [cut - 1, 1], [-1, 1 - cut], [-1, cut - 1], [cut - 1, -1], [1 - cut, -1], [1, cut - 1]];
    const n = shape.length;
    const rings = [[z0, 1], [z0 + (z1 - z0) * 0.45, 1], [z0 + (z1 - z0) * 0.85, (1 + taper) / 2 + 0.12], [z1, taper]].map(([z, k]) =>
      shape.map(([x, y]) => this.vertex(cx + x * hx * k, cy + y * hy * k, z, u, v)),
    );
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.quad(rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]);
      }
    }
    const front = rings[rings.length - 1];
    const back = shape.map(([x, y]) => this.vertex(cx + x * hx * 0.97, cy + y * hy * 0.97, z0, uBack, vBack));
    for (let i = 1; i < n - 1; i++) {
      this.triangle(front[0], front[i], front[i + 1]);
      this.triangle(back[0], back[i + 1], back[i]);
    }
  }

  /** Tube court le long de z, fermé à l'arrière par un disque sombre. */
  pipe(cx: number, cy: number, z0: number, z1: number, radius: number, u: number, v: number, uIn: number, vIn: number): void {
    const n = 8;
    const outer: number[] = [];
    const inner: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a);
      const y = Math.sin(a);
      outer.push(this.vertex(cx + x * radius, cy + y * radius, z0, u, v), this.vertex(cx + x * radius, cy + y * radius, z1, u, v));
      inner.push(this.vertex(cx + x * radius * 0.94, cy + y * radius * 0.94, z0 + 0.012, uIn, vIn));
    }
    const mid = this.vertex(cx, cy, z0 + 0.012, uIn, vIn);
    for (let i = 0; i < n; i++) {
      this.quad(outer[i * 2], outer[i * 2 + 2], outer[i * 2 + 3], outer[i * 2 + 1]);
      this.triangle(mid, inner[i + 1], inner[i]);
    }
  }

  build(creaseDeg: number): CarMeshData {
    const { pos, tri } = this;
    const triCount = tri.length / 3;
    const cosCrease = Math.cos((creaseDeg * Math.PI) / 180);

    // Sommets confondus.
    const posKey = new Map<string, number>();
    const posId = new Int32Array(pos.length / 3);
    for (let i = 0; i < posId.length; i++) {
      const k = `${Math.round(pos[i * 3] * 5000)},${Math.round(pos[i * 3 + 1] * 5000)},${Math.round(pos[i * 3 + 2] * 5000)}`;
      let id = posKey.get(k);
      if (id === undefined) {
        id = posKey.size;
        posKey.set(k, id);
      }
      posId[i] = id;
    }

    const faceN = new Float32Array(triCount * 3);
    const faceU = new Float32Array(triCount * 3);
    const around: number[][] = Array.from({ length: posKey.size }, () => []);
    const kept: number[] = [];
    for (let t = 0; t < triCount; t++) {
      const a = tri[t * 3] * 3;
      const b = tri[t * 3 + 1] * 3;
      const c = tri[t * 3 + 2] * 3;
      const ux = pos[b] - pos[a];
      const uy = pos[b + 1] - pos[a + 1];
      const uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a];
      const vy = pos[c + 1] - pos[a + 1];
      const vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-8) continue; // Triangle écrasé (tour de roue) : inutile.
      faceN.set([nx, ny, nz], t * 3);
      faceU.set([nx / l, ny / l, nz / l], t * 3);
      kept.push(t);
      for (let k = 0; k < 3; k++) around[posId[tri[t * 3 + k]]].push(t);
    }

    const outPos: number[] = [];
    const outNor: number[] = [];
    const outUv: number[] = [];
    const outLight: number[] = [];
    const outGroup: number[] = [];
    const indices: number[] = [];
    const seen = new Map<string, number>();
    const groups = new Map<string, number>();
    for (const t of kept) {
      const ux = faceU[t * 3];
      const uy = faceU[t * 3 + 1];
      const uz = faceU[t * 3 + 2];
      for (let k = 0; k < 3; k++) {
        const v = tri[t * 3 + k];
        let nx = 0;
        let ny = 0;
        let nz = 0;
        for (const o of around[posId[v]]) {
          if (faceU[o * 3] * ux + faceU[o * 3 + 1] * uy + faceU[o * 3 + 2] * uz < cosCrease) continue;
          nx += faceN[o * 3];
          ny += faceN[o * 3 + 1];
          nz += faceN[o * 3 + 2];
        }
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const nKey = `${Math.round(nx * 60)},${Math.round(ny * 60)},${Math.round(nz * 60)}`;
        const key = `${v}|${nKey}`;
        let id = seen.get(key);
        if (id === undefined) {
          id = outPos.length / 3;
          seen.set(key, id);
          outPos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
          outNor.push(nx, ny, nz);
          outUv.push(this.uv[v * 2], this.uv[v * 2 + 1]);
          outLight.push(this.light[v]);
          const gKey = `${posId[v]}|${nKey}`;
          let g = groups.get(gKey);
          if (g === undefined) {
            g = groups.size;
            groups.set(gKey, g);
          }
          outGroup.push(g);
        }
        indices.push(id);
      }
    }
    return {
      positions: new Float32Array(outPos),
      normals: new Float32Array(outNor),
      uvs: new Float32Array(outUv),
      lights: new Float32Array(outLight),
      indices: new Uint16Array(indices),
      groups: new Uint16Array(outGroup),
      groupCount: groups.size,
    };
  }
}
