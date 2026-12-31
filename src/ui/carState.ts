import { HUD } from '../config/hud';
import type { CarCondition } from '../gameplay/damage';
import { setData } from './dom';

/** Voiture vue de dessus : zones hachurées de plus en plus serré, pneus barrés, jauge du moteur. */
const markup = (id: number): string => `
<svg viewBox="0 0 46 84" class="car-state" aria-hidden="true">
  <defs>
    <pattern id="wear-${id}-1" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.5" height="5" fill="#f3b04c"/></pattern>
    <pattern id="wear-${id}-2" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.4" height="4" fill="#f58a3c"/></pattern>
  </defs>
  <g class="tires"><rect x="1.5" y="14" width="5" height="14" rx="1.6"/><rect x="39.5" y="14" width="5" height="14" rx="1.6"/><rect x="1.5" y="57" width="5" height="14" rx="1.6"/><rect x="39.5" y="57" width="5" height="14" rx="1.6"/></g>
  <path class="zone" d="M9 27V13C9 6 14 2.5 23 2.5S37 6 37 13v14L31 31H15Z"/>
  <path class="zone" d="M9 58v14c0 7 5 9.5 14 9.5S37 79 37 72V58l-6-4H15Z"/>
  <path class="zone" d="M9 28.5 14 32v21L9 56.5Z"/>
  <path class="zone" d="M37 28.5 32 32v21l5 3.5Z"/>
  <rect class="cabin" x="15.6" y="33" width="14.8" height="19" rx="3"/>
</svg>`;

const level = (v: number): string => {
  let n = 0;
  for (const step of HUD.zoneSteps) if (v >= step) n++;
  return String(n);
};

let count = 0;

/** Dessin de l'état de la voiture, partagé par l'affichage de conduite, le résultat et le garage. */
export class CarState {
  readonly root = document.createElement('div');
  private readonly zones: SVGElement[];
  private readonly tires: SVGElement[];

  constructor(parent?: Element) {
    this.root.className = 'car-state-box';
    // Chaque dessin a ses propres hachures : celles d'un écran masqué ne s'affichent pas partout.
    const id = ++count;
    this.root.innerHTML = markup(id);
    this.root.style.setProperty('--wear-1', `url(#wear-${id}-1)`);
    this.root.style.setProperty('--wear-2', `url(#wear-${id}-2)`);
    this.zones = [...this.root.querySelectorAll<SVGElement>('.zone')];
    this.tires = [...this.root.querySelectorAll<SVGElement>('.tires rect')];
    parent?.append(this.root);
  }

  /** Zones dans l'ordre avant, arrière, gauche, droite. */
  update(c: CarCondition): void {
    this.zones.forEach((z, i) => setData(z as unknown as HTMLElement, 'level', level(1 - c.zones[i])));
    this.tires.forEach((r, i) => setData(r as unknown as HTMLElement, 'flat', c.tires[i] < 0.5 ? '1' : '0'));
  }
}
