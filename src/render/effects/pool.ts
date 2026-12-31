import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry, type BufferAttribute } from 'three';

/** Au-delà, mieux vaut tout renvoyer d'un coup. */
const RANGES = 24;

/**
 * Signale à la carte graphique les places `from` à `from + count` d'un anneau de `capacity` places. Le moteur
 * vide lui-même la liste après l'envoi : rien ne se perd si aucune image n'est dessinée entre deux appels.
 */
export function touch(a: BufferAttribute, from: number, count: number, capacity: number, size: number): void {
  if (a.updateRanges.length > RANGES) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, capacity * size);
  } else {
    const first = Math.min(count, capacity - from);
    a.addUpdateRange(from * size, first * size);
    if (first < count) a.addUpdateRange(0, (count - first) * size);
  }
  a.needsUpdate = true;
}

/**
 * Réserve de particules en anneau : la plus ancienne laisse sa place. On n'envoie à la carte graphique que
 * les nouvelles ; leur mouvement se calcule entièrement dans le shader.
 */
export class Pool {
  readonly geometry = new InstancedBufferGeometry();
  readonly capacity: number;
  private readonly attributes: InstancedBufferAttribute[] = [];
  private next = 0;
  private filled = 0;
  private dirtyFrom = 0;
  private dirty = 0;

  /** `names` : attributs de quatre nombres, lus dans cet ordre par `write`. */
  constructor(capacity: number, names: readonly string[]) {
    this.capacity = Math.max(1, Math.round(capacity));
    const quad = new PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    for (const name of names) {
      const a = new InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4).setUsage(DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
      this.attributes.push(a);
    }
    this.geometry.instanceCount = 0;
  }

  /** Réserve une place et renvoie son rang. */
  take(): number {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    this.filled = Math.min(this.capacity, this.filled + 1);
    this.dirty = Math.min(this.capacity, this.dirty + 1);
    return i;
  }

  write(i: number, attribute: number, x: number, y: number, z: number, w: number): void {
    this.attributes[attribute].setXYZW(i, x, y, z, w);
  }

  /** Envoie les places remplies depuis l'image précédente. */
  flush(): void {
    this.geometry.instanceCount = this.filled;
    if (this.dirty === 0) return;
    for (const a of this.attributes) touch(a, this.dirtyFrom, this.dirty, this.capacity, 4);
    this.dirtyFrom = this.next;
    this.dirty = 0;
  }

  clear(): void {
    this.next = this.filled = this.dirty = this.dirtyFrom = 0;
    this.geometry.instanceCount = 0;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
