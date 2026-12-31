import type { Clip } from './dsp';
import ForgeWorker from './forge.worker?worker&inline';
import { make, type Order } from './recipes';

interface Task {
  order: Order;
  done: (clips: Clip[]) => void;
  failed: (why: unknown) => void;
}

const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Atelier de synthèse : à part quand le navigateur le permet, sinon ici même, par petits morceaux. */
export class Forge {
  private worker: Worker | null = null;
  private readonly waiting = new Map<number, Task>();
  private next = 0;

  constructor() {
    try {
      this.worker = new ForgeWorker();
      this.worker.onmessage = ({ data }: MessageEvent<{ id: number; clips: Clip[] }>) => {
        this.waiting.get(data.id)?.done(data.clips);
        this.waiting.delete(data.id);
      };
      // Interdit par le site qui héberge le jeu, ou panne : on calcule ici ce qui manque.
      this.worker.onerror = (e) => {
        e.preventDefault();
        this.close();
        const left = [...this.waiting.values()];
        this.waiting.clear();
        void this.here(left);
      };
    } catch {
      this.worker = null;
    }
  }

  make(order: Order): Promise<Clip[]> {
    return new Promise((done, failed) => {
      if (!this.worker) return void this.here([{ order, done, failed }]);
      const id = this.next++;
      this.waiting.set(id, { order, done, failed });
      this.worker.postMessage({ id, order });
    });
  }

  private async here(tasks: Task[]): Promise<void> {
    for (const { order, done, failed } of tasks) {
      await breathe();
      try {
        done(make(order));
      } catch (e) {
        failed(e);
      }
    }
  }

  close(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
