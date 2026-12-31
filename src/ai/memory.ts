import { MEMORY } from '../config/police';

export interface Remembered {
  edge: number;
  value: number;
}

/**
 * Mémoire de la police : une valeur de 0 à 1 par segment de rue. Elle monte quand le joueur prend un
 * segment sous ses yeux pendant une poursuite, et s'estompe après chaque contrat.
 */
export class StreetMemory {
  readonly values: Float32Array;
  /** Segments appris pendant la fuite en cours. */
  readonly learned = new Set<number>();

  constructor(segments: number, saved?: readonly (readonly [number, number])[]) {
    this.values = new Float32Array(segments);
    if (saved) for (const [edge, value] of saved) if (edge >= 0 && edge < segments) this.values[edge] = Math.max(0, Math.min(MEMORY.max, value));
  }

  /** Le joueur prend un segment sous les yeux de la police. Compte une seule fois par fuite. */
  witness(edge: number): boolean {
    if (this.learned.has(edge)) return false;
    this.learned.add(edge);
    this.values[edge] = Math.min(MEMORY.max, this.values[edge] + MEMORY.gain);
    return true;
  }

  /** Fin de contrat : les ajouts sont déjà faits, tout s'estompe ensuite. */
  settle(): void {
    for (let i = 0; i < this.values.length; i++) {
      this.values[i] *= MEMORY.decay;
      if (this.values[i] < 0.01) this.values[i] = 0;
    }
    this.learned.clear();
  }

  /** Les segments les plus mémorisés, du plus fort au plus faible. */
  top(count: number = MEMORY.shown): Remembered[] {
    const list: Remembered[] = [];
    for (let i = 0; i < this.values.length; i++) if (this.values[i] > 0) list.push({ edge: i, value: this.values[i] });
    list.sort((a, b) => b.value - a.value || a.edge - b.edge);
    return list.slice(0, count);
  }

  /** Forme compacte pour la sauvegarde. */
  serialize(): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i < this.values.length; i++) if (this.values[i] > 0) out.push([i, Math.round(this.values[i] * 1000) / 1000]);
    return out;
  }
}
