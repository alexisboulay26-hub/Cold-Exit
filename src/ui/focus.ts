/** Déplacement du choix actif au clavier ou à la manette, vers le voisin le plus proche. */

const TARGETS = 'button:not(:disabled), input:not(:disabled), [tabindex="0"]';

export function moveFocus(root: HTMLElement, dx: number, dy: number): void {
  const list = [...root.querySelectorAll<HTMLElement>(TARGETS)].filter((e) => e.offsetParent !== null);
  if (!list.length) return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !list.includes(active)) {
    list[0].focus();
    return;
  }
  const from = active.getBoundingClientRect();
  const x = (from.left + from.right) / 2;
  const y = (from.top + from.bottom) / 2;
  let best: HTMLElement | null = null;
  let cost = Infinity;
  for (const e of list) {
    if (e === active) continue;
    const r = e.getBoundingClientRect();
    const ox = (r.left + r.right) / 2 - x;
    const oy = (r.top + r.bottom) / 2 - y;
    const along = ox * dx + oy * dy;
    if (along <= 2) continue;
    // Écart perpendiculaire : nul si les deux boutons se recouvrent dans l'autre direction.
    const across = dx !== 0 ? Math.max(0, r.top - from.bottom, from.top - r.bottom, Math.abs(oy) * 0.2) : Math.max(0, r.left - from.right, from.left - r.right, Math.abs(ox) * 0.2);
    const c = along + across * 2.4;
    if (c < cost) {
      cost = c;
      best = e;
    }
  }
  best?.focus();
}
