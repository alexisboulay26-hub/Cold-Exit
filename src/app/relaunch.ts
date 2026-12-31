import { DISPLAY } from '../config/display';

const KEY = 'cold-exit.relaunch';

/** Relances déjà faites pendant cette visite, à cause d'un affichage perdu. */
export function relaunches(): number {
  try {
    return Math.max(0, Number(sessionStorage.getItem(KEY)) || 0);
  } catch {
    return 0;
  }
}

/** Compte une relance. Faux si le navigateur ne retient rien : relancer seul tournerait alors en rond. */
function count(): boolean {
  const n = relaunches() + 1;
  try {
    sessionStorage.setItem(KEY, String(n));
  } catch {
    return false;
  }
  return relaunches() === n;
}

/** Recharge la page en version légère. `asked` : le joueur l'a demandé. Sinon, renvoie faux après trop d'essais. */
export function relaunch(asked: boolean): boolean {
  if (!asked && relaunches() >= DISPLAY.relaunches) return false;
  if (!count() && !asked) return false;
  location.reload();
  return true;
}
