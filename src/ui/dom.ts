/** Petites aides pour construire l'interface sans framework. */

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', parent?: Element, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  parent?.append(e);
  return e;
}

/** Change un texte seulement s'il est différent : évite un recalcul de mise en page à chaque image. */
export function setText(e: Element, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}

/** Change un attribut `data-*` seulement s'il est différent. */
export function setData(e: HTMLElement, key: string, value: string): void {
  if (e.dataset[key] !== value) e.dataset[key] = value;
}

/** Icône vectorielle, décorative : le texte voisin porte le sens. */
export function icon(name: IconName, parent?: Element, className = ''): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', `icon ${className}`.trim());
  s.innerHTML = ICONS[name];
  parent?.append(s);
  return s;
}

/** Dessins originaux, sur une grille de 24. */
export const ICONS = {
  eye: '<path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3.6" fill="currentColor"/>',
  search: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3.6 2.4"/><path d="M12 12 18 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
  hidden: '<path d="M1.5 12S5.5 6 12 6s10.5 6 10.5 6-4 6-10.5 6S1.5 12 1.5 12Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21 20 3" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  radio: '<path d="M7 9h10v12H7Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.5 9V2.5M10 13h4M10 17h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  cuffs: '<circle cx="7" cy="14" r="5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="17" cy="14" r="5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M9 7h6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  home: '<path d="M2.5 11 12 3.5 21.5 11V21h-4.6v-7.2H7.1V21H2.5Z" fill="currentColor"/>',
  video: '<path d="M2 5.5h13.5v13H2Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M17.5 10.5 22.5 7v10l-5-3.5Z" fill="currentColor"/><path d="m7 9 5 3-5 3Z" fill="currentColor"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>',
  play: '<path d="M6 3.5 20 12 6 20.5Z" fill="currentColor"/>',
  bolt: '<path d="M13.5 2 5 13.5h5.2L9 22l9-12h-5.6Z" fill="currentColor"/>',
  check: '<path d="M4 12.5 9.5 18 20 6.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  cross: '<path d="M5 5 19 19M19 5 5 19" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  back: '<path d="M10.5 5 3.5 12l7 7M4 12h17" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  up: '<path d="M12 2.5 21.5 13H16v8.5H8V13H2.5Z" fill="currentColor"/>',
  gem: '<path d="M6.5 4h11L22 9.8 12 21 2 9.8Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M2 9.8h20M8.5 9.8 12 21l3.5-11.2L12 4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  star: '<path d="m12 2.5 2.9 6.3 6.8.8-5 4.7 1.3 6.8-6-3.4-6 3.4 1.3-6.8-5-4.7 6.8-.8Z" fill="currentColor"/>',
  alert: '<path d="M12 3 22.5 21h-21Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 9.5v5.5M12 18v.2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  lock: '<path d="M5 11h14v10H5Z" fill="currentColor"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  sun: '<circle cx="12" cy="12" r="4.6" fill="currentColor"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  dusk: '<path d="M6 16a6 6 0 0 1 12 0Z" fill="currentColor"/><path d="M1.5 16h21M5 20.5h14M12 3.5v3M3.8 7.8 6 10M20.2 7.8 18 10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  moon: '<path d="M20.5 14.6A9 9 0 0 1 9.4 3.5a9 9 0 1 0 11.1 11.1Z" fill="currentColor"/>',
  rain: '<path d="M6.5 14.5a4.3 4.3 0 0 1-.3-8.6 6 6 0 0 1 11.3 1.2 3.8 3.8 0 0 1 .3 7.4Z" fill="currentColor"/><path d="m8 17.5-1.5 4M13 17.5l-1.5 4M18 17.5l-1.5 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  people: '<circle cx="12" cy="7" r="4.2" fill="currentColor"/><path d="M3.5 21.5a8.5 8.5 0 0 1 17 0Z" fill="currentColor"/>',
  scanner: '<path d="M12 22V11.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="9" r="2.2" fill="currentColor"/><path d="M7.8 13.2a6 6 0 0 1 0-8.4M16.2 4.8a6 6 0 0 1 0 8.4M4.7 16.3a10.3 10.3 0 0 1 0-14.6M19.3 1.7a10.3 10.3 0 0 1 0 14.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  gate: '<path d="M2.5 21.5V4.5M21.5 21.5V4.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M2.5 8h7M14.5 8h7M2.5 17h7M14.5 17h7M6 8v9M9.5 6.5v12M14.5 6.5v12M18 8v9" stroke="currentColor" stroke-width="1.8"/>',
  plates: '<path d="M2 6.5h20v11H2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M6 10v4.2M9.5 10v4.2M9.5 12h2.5M14 10h4l-2.6 4.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  relay: '<path d="M3 8.5h13.5M12.5 4l5 4.5-5 4.5M21 15.5H7.5M11.5 11l-5 4.5 5 4.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  decoy: '<path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5v5L3 17.5h18L18.5 14V9A6.5 6.5 0 0 0 12 2.5Z" fill="currentColor"/><path d="M9.5 20.5h5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  joker: '<path d="M8.6 3.2 20.9 5.6 18 20.4 5.7 18Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m13.6 7.3 1 3 3.1.5-2.5 1.9.5 3.1-2.5-1.8-2.9 1.1 1-3-1.9-2.4 3.1.1Z" fill="currentColor"/><path d="M5.2 5.4 2.6 15.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  car: '<path d="M1.6 16.6v-4l3.2-1.4L7.9 7h7.4l3.4 4.1 3.7 1.3v4.2h-2.3a2.9 2.9 0 0 0-5.7 0H9.5a2.9 2.9 0 0 0-5.7 0Z" fill="currentColor"/><circle cx="6.65" cy="17" r="1.9" fill="currentColor"/><circle cx="17.25" cy="17" r="1.9" fill="currentColor"/>',
  wrench: '<path d="M21 6.8a5.3 5.3 0 0 1-7.2 5.7L7 19.3a2.3 2.3 0 0 1-3.3-3.3l6.8-6.8a5.3 5.3 0 0 1 5.7-7.2l-2.7 3.2.5 2.8 2.8.5Z" fill="currentColor"/>',
  engine: '<path d="M7 8.5h7.5l2 2.5H18V9h3.5v9H18v-2h-1.5L14 19H7v-3.5H4.5v2H2v-8h2.5v2H7Z" fill="currentColor"/><path d="M8 5h5.5M10.7 5v3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  brakes: '<circle cx="12" cy="12" r="9.3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6.3v.2M17.7 12h-.2M12 17.7v-.2M6.3 12h.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M18.6 5.4a9.3 9.3 0 0 1 2.3 9.2" fill="none" stroke="currentColor" stroke-width="4.2"/>',
  tires: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="4.4"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" stroke="currentColor" stroke-width="1.5"/>',
  suspension: '<path d="M6 3h12M6 21h12M12 3v3M12 18v3" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><path d="M7.5 6.5 16.5 9l-9 2.5 9 2.5-9 2.5 4.5 1.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  armor: '<path d="M12 2 20.5 5v6.5c0 5-3.5 8.5-8.5 10.5-5-2-8.5-5.5-8.5-10.5V5Z" fill="currentColor"/>',
  gear: '<path d="M10.2 1.8h3.6l.6 3 1.7.7 2.6-1.7 2.5 2.5-1.7 2.6.7 1.7 3 .6v3.6l-3 .6-.7 1.7 1.7 2.6-2.5 2.5-2.6-1.7-1.7.7-.6 3h-3.6l-.6-3-1.7-.7-2.6 1.7-2.5-2.5 1.7-2.6-.7-1.7-3-.6v-3.6l3-.6.7-1.7-1.7-2.6 2.5-2.5 2.6 1.7 1.7-.7ZM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z" fill="currentColor" fill-rule="evenodd"/>',
  lamp: '<path d="M12 5.5c-5 0-8.5 2-8.5 6.5S7 18.5 12 18.5Z" transform="matrix(-1 0 0 1 24 0)" fill="currentColor"/><path d="M9 7 2 5.5M9 10.3 2 9.6M9 13.7 2 14.4M9 17 2 18.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  mirror: '<path d="M4 7.5c5-2 11-2 16 0 .8 3.5.8 5.5 0 9-5 1.5-11 1.5-16 0-.8-3.5-.8-5.5 0-9Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M9.5 12.8 12 15.3l2.5-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  handbrake: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M3.3 5.5a11 11 0 0 0 0 13M20.7 5.5a11 11 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10 16V8h2.6a2.5 2.5 0 0 1 0 5H10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  left: '<path d="M16.5 3 5 12l11.5 9Z" fill="currentColor"/>',
  right: '<path d="M7.5 3 19 12 7.5 21Z" fill="currentColor"/>',
  wheel: '<circle cx="12" cy="12" r="9.6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M2.8 11.5c5-2.2 13.4-2.2 18.4 0M12 13.5v8" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="12" cy="12.3" r="2.6" fill="currentColor"/>',
  phone: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="2.6" y="2.6" width="8.2" height="14.4" rx="1.7" stroke-width="1.4" stroke-dasharray="2.1 2.4"/><rect x="7" y="13.2" width="14.6" height="8.2" rx="1.7" fill="#0d1114" stroke-width="1.7"/><path d="M13.8 4.4c3.2.3 5.1 2.2 5.4 5.2M16.6 7.6l2.7 2.6 2.4-2.9" stroke-width="1.7"/></g>',
  picture: '<path d="M2.5 4.5h19v15h-19Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m4.5 17 5-6 3.5 4 2.5-2.5 4 4.5Z" fill="currentColor"/><circle cx="15.8" cy="8.8" r="1.7" fill="currentColor"/>',
  sound: '<path d="M2.5 9H7l5.5-4.5v15L7 15H2.5Z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  keys: '<path d="M8.5 3.5h7v7h-7ZM1.5 13h6.3v7H1.5ZM8.9 13h6.3v7H8.9ZM16.3 13h6.2v7h-6.2Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  coins: '<ellipse cx="9.5" cy="7" rx="7" ry="3.4" fill="currentColor"/><path d="M2.5 10.4c0 4.4 14 4.4 14 0M2.5 14.4c0 4.4 14 4.4 14 0" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 19.6c1.2 1.6 9.5 1.5 9.5-1.2 0-1.5-1.6-2.3-3.4-2.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  brush: '<path d="M21.5 2.5c-5 1.6-9.4 5-12 9l3 3c4-2.6 7.4-7 9-12Z" fill="currentColor"/><path d="M8.2 13.2c-3.2-.4-4 2-4.2 4.3-.1 1.5-1 2.5-2 3 4 1.8 9 1 9-4.3Z" fill="currentColor"/>',
  arrows: '<path d="M10 5 3 12l7 7Z" fill="currentColor"/><path d="M14 5l7 7-7 7Z" fill="currentColor"/>',
  flag: '<path d="M5 22V3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M6.5 3.8h13l-3.4 4.7 3.4 4.7h-13Z" fill="currentColor"/>',
  route: '<path d="M8.5 2.5 4 21.5M15.5 2.5 20 21.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M12 3.5v3.5M12 10.5v3.5M12 17.5v3.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  calendar: '<path d="M3 5.5h18V21H3Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M3 10h18M8 2.5v5M16 2.5v5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="m8.5 15.5 2.5 2.3 4.5-4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  globe: '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.5 12h19M12 2.5c-6 6-6 13 0 19M12 2.5c6 6 6 13 0 19" fill="none" stroke="currentColor" stroke-width="1.8"/>',
} as const;
export type IconName = keyof typeof ICONS;
