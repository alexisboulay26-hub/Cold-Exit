/** Plein écran du navigateur. iPhone ne le permet pas aux pages, et un portail a déjà son propre bouton. */

interface OldRoot extends HTMLElement {
  webkitRequestFullscreen?: () => void;
}
interface OldDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void;
}

const page = (): OldDocument => document;

export const canFill = (): boolean => page().fullscreenEnabled || page().webkitFullscreenEnabled === true;
export const isFull = (): boolean => Boolean(page().fullscreenElement ?? page().webkitFullscreenElement);

/** À appeler pendant un geste du joueur. Un refus du navigateur ne casse rien : le jeu reste dans sa fenêtre. */
export function toggleFull(): void {
  const d = page();
  const root = d.documentElement as OldRoot;
  const quiet = (p: Promise<void> | void): void => void Promise.resolve(p).catch(() => undefined);
  if (isFull()) quiet(d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
  else quiet(root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen?.());
}

export function onFull(changed: () => void): void {
  for (const name of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(name, changed);
}
