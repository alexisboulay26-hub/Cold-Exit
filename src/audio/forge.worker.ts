import { make, type Order } from './recipes';

/** Calcule les sons à l'écart du fil d'affichage : le jeu ne se fige pas pendant ce temps. */
self.onmessage = ({ data }: MessageEvent<{ id: number; order: Order }>): void => {
  const clips = make(data.order);
  (self as unknown as Worker).postMessage({ id: data.id, clips }, clips.flatMap((c) => c.channels.map((x) => x.buffer)));
};
