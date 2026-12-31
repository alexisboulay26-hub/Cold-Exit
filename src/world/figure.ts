import { FIGURE as F, LOOK } from '../config/people';

/** Partie du corps d'un sommet : le shader la fait tourner autour de ses articulations. */
export const PART = { body: 0, armL: 1, foreArmL: 2, armR: 3, foreArmR: 4, legL: 5, shinL: 6, legR: 7, shinR: 8 } as const;
/** Teinte d'un sommet, choisie dans la tenue de chaque personne. */
export const TONE = { skin: 0, hair: 1, top: 2, low: 3, shoe: 4, bag: 5 } as const;

export interface FigureMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Partie, teinte, accessoire (0 : toujours visible). */
  kinds: Float32Array;
  indices: Uint16Array;
  /** Nombre d'indices de la silhouette détaillée ; ceux qui suivent forment la version simplifiée, pour les ombres. */
  detailed: number;
}

/** Tranche horizontale elliptique : centre, demi-largeurs, puis pente vers l'avant. */
type Ring = readonly [y: number, rx: number, rz: number, x?: number, z?: number, tilt?: number];

class Builder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly kinds: number[] = [];
  readonly indices: number[] = [];
  /** Silhouette d'ombre : deux fois moins de côtés. */
  coarse = false;

  /** Volume lissé passant par des tranches, de bas en haut, fermé aux deux bouts. */
  loft(rings: readonly Ring[], round: number, part: number, tone: number, extra = 0): void {
    const sides = this.coarse ? Math.ceil(round / 2) : round;
    const start = this.positions.length / 3;
    for (const [y, rx, rz, x = 0, z = 0, tilt = 0] of rings) {
      for (let k = 0; k < sides; k++) {
        const a = ((k + 0.5) / sides) * Math.PI * 2;
        const pz = Math.cos(a) * rz;
        this.positions.push(x + Math.sin(a) * rx, y + pz * tilt, z + pz);
        this.kinds.push(part, tone, extra);
        this.normals.push(0, 0, 0);
      }
    }
    const faces: number[] = [];
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < sides; k++) {
        const n = (k + 1) % sides;
        const [a, b, c, d] = [start + i * sides + k, start + i * sides + n, start + (i + 1) * sides + n, start + (i + 1) * sides + k];
        faces.push(a, b, c, a, c, d);
      }
    }
    for (let k = 1; k + 1 < sides; k++) {
      faces.push(start, start + k + 1, start + k);
      const top = start + (rings.length - 1) * sides;
      faces.push(top, top + k, top + k + 1);
    }
    this.smooth(faces);
    this.indices.push(...faces);
  }

  /** Normales lissées à l'intérieur d'un volume. */
  private smooth(faces: readonly number[]): void {
    const { positions: p, normals: n } = this;
    for (let i = 0; i < faces.length; i += 3) {
      const [a, b, c] = [faces[i] * 3, faces[i + 1] * 3, faces[i + 2] * 3];
      const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const k of [a, b, c]) {
        n[k] += x;
        n[k + 1] += y;
        n[k + 2] += z;
      }
    }
    for (const f of new Set(faces)) {
      const l = Math.hypot(n[f * 3], n[f * 3 + 1], n[f * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) n[f * 3 + k] /= l;
    }
  }

  build(detailed: number): FigureMesh {
    return {
      positions: new Float32Array(this.positions), normals: new Float32Array(this.normals), kinds: new Float32Array(this.kinds), indices: new Uint16Array(this.indices), detailed,
    };
  }
}

/** Une personne debout de 1,79 m, bras le long du corps. Un seul maillage pour toutes. */
export function buildFigure(): FigureMesh {
  const b = new Builder();
  const { hip, knee, shoulder, elbow } = F;
  // Bassin, buste, cou, tête.
  b.loft([[0.79, 0.1, 0.085], [0.86, 0.158, 0.112], [0.95, 0.158, 0.112], [1.0, 0.148, 0.106]], 8, PART.body, TONE.low);
  b.loft([[0.94, 0.166, 0.12], [1.04, 0.158, 0.114], [1.2, 0.18, 0.122], [1.34, 0.2, 0.122], [1.41, 0.194, 0.106], [1.455, 0.14, 0.09], [1.495, 0.074, 0.074]], 8, PART.body, TONE.top);
  b.loft([[1.44, 0.056, 0.058], [1.57, 0.052, 0.056, 0, 0.008]], 7, PART.body, TONE.skin);
  b.loft([[1.545, 0.04, 0.05, 0, 0.024], [1.585, 0.064, 0.08, 0, 0.014], [1.65, 0.075, 0.096, 0, 0.006], [1.71, 0.076, 0.096], [1.765, 0.046, 0.06]], 8, PART.body, TONE.skin);
  // Nez : un petit volume suffit à donner un sens au visage.
  b.loft([[1.625, 0.013, 0.02, 0, 0.104], [1.665, 0.008, 0.01, 0, 0.1]], 4, PART.body, TONE.skin);
  // Cheveux ou bonnet : la lisière monte vers le front.
  b.loft([[1.672, 0.083, 0.106, 0, -0.007, 0.34], [1.73, 0.084, 0.106, 0, -0.005, 0.16], [1.775, 0.064, 0.084, 0, -0.004], [1.797, 0.026, 0.036, 0, -0.004]], 8, PART.body, TONE.hair);
  b.loft([[1.42, 0.07, 0.03, 0, -0.1], [1.56, 0.086, 0.044, 0, -0.085], [1.72, 0.078, 0.05, 0, -0.06]], 7, PART.body, TONE.hair, LOOK.longHair);
  // Pan de manteau.
  b.loft([[0.6, 0.198, 0.222, 0, -0.01], [0.8, 0.184, 0.186, 0, -0.006], [1.0, 0.167, 0.126]], 8, PART.body, TONE.top, LOOK.coat);
  // Sac de sport en travers du dos, et sa sangle.
  b.loft([[1.0, 0.24, 0.05, 0, -0.215], [1.05, 0.3, 0.105, 0, -0.215], [1.16, 0.31, 0.12, 0, -0.215], [1.25, 0.28, 0.08, 0, -0.215]], 8, PART.body, TONE.bag, LOOK.bag);
  b.loft([[1.19, 0.03, 0.135, -0.13, -0.02], [1.33, 0.03, 0.142, -0.02, -0.01], [1.465, 0.03, 0.1, 0.1, 0]], 6, PART.body, TONE.bag, LOOK.bag);
  for (const [side, arm, fore, leg, shin] of [[1, PART.armL, PART.foreArmL, PART.legL, PART.shinL], [-1, PART.armR, PART.foreArmR, PART.legR, PART.shinR]] as const) {
    const sx = shoulder.x * side;
    b.loft([[elbow - 0.02, 0.042, 0.044, sx * 1.12], [1.28, 0.05, 0.054, sx * 1.05], [1.38, 0.054, 0.059, sx], [1.425, 0.042, 0.048, sx * 0.93], [1.447, 0.02, 0.026, sx * 0.84]], 6, arm, TONE.top);
    b.loft([[0.89, 0.034, 0.037, sx * 1.16], [1.03, 0.042, 0.044, sx * 1.15], [elbow + 0.02, 0.043, 0.045, sx * 1.12]], 6, fore, TONE.top);
    b.loft([[0.775, 0.018, 0.024, sx * 1.16, 0.014], [0.83, 0.024, 0.04, sx * 1.17, 0.01], [0.9, 0.026, 0.03, sx * 1.16]], 6, fore, TONE.skin);
    const hx = hip.x * side;
    b.loft([[knee - 0.02, 0.057, 0.062, hx], [0.7, 0.075, 0.085, hx], [hip.y, 0.086, 0.1, hx * 0.96]], 7, leg, TONE.low);
    b.loft([[0.075, 0.046, 0.052, hx, -0.008], [0.33, 0.054, 0.062, hx, -0.008], [knee + 0.02, 0.058, 0.062, hx]], 7, shin, TONE.low);
    b.loft([[0, 0.05, 0.128, hx, 0.05], [0.045, 0.05, 0.128, hx, 0.05], [0.085, 0.044, 0.075, hx, 0.016], [0.12, 0.04, 0.046, hx, -0.008]], 8, shin, TONE.shoe);
  }
  const detailed = b.indices.length;
  castOutline(b);
  return b.build(detailed);
}

/** La même personne pour les ombres : mêmes articulations, sans visage, mains ni chaussures. */
function castOutline(b: Builder): void {
  const { hip, knee, shoulder, elbow } = F;
  b.coarse = true;
  b.loft([[0.8, 0.15, 0.11], [1.36, 0.2, 0.122], [1.49, 0.07, 0.07]], 8, PART.body, TONE.top);
  b.loft([[1.46, 0.05, 0.05], [1.62, 0.088, 0.108], [1.78, 0.06, 0.08]], 8, PART.body, TONE.skin);
  b.loft([[0.6, 0.198, 0.222, 0, -0.01], [1.0, 0.167, 0.126]], 8, PART.body, TONE.top, LOOK.coat);
  b.loft([[1.0, 0.24, 0.06, 0, -0.215], [1.16, 0.31, 0.12, 0, -0.215], [1.25, 0.28, 0.08, 0, -0.215]], 8, PART.body, TONE.bag, LOOK.bag);
  for (const [side, arm, fore, leg, shin] of [[1, PART.armL, PART.foreArmL, PART.legL, PART.shinL], [-1, PART.armR, PART.foreArmR, PART.legR, PART.shinR]] as const) {
    const sx = shoulder.x * side;
    const hx = hip.x * side;
    b.loft([[elbow - 0.02, 0.046, 0.05, sx * 1.12], [1.44, 0.05, 0.055, sx * 0.93]], 6, arm, TONE.top);
    b.loft([[0.78, 0.03, 0.04, sx * 1.16], [elbow + 0.02, 0.046, 0.05, sx * 1.12]], 6, fore, TONE.top);
    b.loft([[knee - 0.02, 0.062, 0.068, hx], [hip.y, 0.09, 0.1, hx * 0.96]], 7, leg, TONE.low);
    b.loft([[0, 0.055, 0.1, hx, 0.03], [knee + 0.02, 0.06, 0.066, hx]], 7, shin, TONE.low);
  }
}
