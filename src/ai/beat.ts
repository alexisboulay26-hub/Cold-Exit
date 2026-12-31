import { PATROL } from '../config/patrol';
import { TRAFFIC } from '../config/traffic';
import type { CivilCar } from './civilCar';
import type { Police } from './dispatch';
import type { Traffic } from './traffic';

/** Ce que risque le joueur devant une patrouille : rien, être regardé, être sur le point de se faire prendre. */
export type Eye = 'none' | 'watched' | 'caught';

/**
 * Patrouilles ordinaires. Elles roulent dans la circulation, sans gyrophare, et ne connaissent pas la voiture
 * recherchée : sans infraction sous leurs yeux, elles laissent passer le joueur. Sinon, celle qui l'a vu se lance
 * à sa poursuite d'où elle est, et devient une unité comme les autres.
 */
export class Beat {
  private readonly police: Police;
  private readonly traffic: Traffic;
  private step = 0;

  constructor(police: Police, traffic: Traffic) {
    this.police = police;
    this.traffic = traffic;
  }

  update(dt: number): void {
    const { police, traffic } = this;
    if (police.mode === 'idle') return;
    const n = TRAFFIC.slices;
    this.step = (this.step + 1) % n;
    for (const car of traffic.patrols) {
      if (!car.active) {
        car.watch.reset();
        continue;
      }
      if (car.index % n !== this.step) continue;
      if (car.watch.update(police.inView(car.pos, car.yaw), police.offences.current, dt * n)) this.react(car);
    }
  }

  private react(car: CivilCar): void {
    const { police } = this;
    const offence = police.offences.current;
    if (!offence) return;
    const able = !car.free || car.shock < TRAFFIC.recover.shock;
    const unit = able ? police.join(car, offence) : null;
    if (unit) car.leave();
    else {
      // Voiture hors d'usage, ou déjà assez de monde : elle donne la position par radio.
      police.tip(offence);
      car.watch.reset();
      car.watch.rest = PATROL.rest;
    }
  }

  /** Ce que le joueur risque en ce moment. Poursuivi, la question ne se pose plus. */
  get eye(): Eye {
    const { police } = this;
    if (police.mode !== 'lost' && police.mode !== 'search') return 'none';
    let eye: Eye = 'none';
    const look = (w: { sight: boolean; doubt: number }): void => {
      if (!w.sight) return;
      eye = w.doubt > 0 ? 'caught' : eye === 'none' ? 'watched' : eye;
    };
    for (const car of this.traffic.patrols) if (car.active) look(car.watch);
    if (police.mode === 'lost') for (const u of police.units) if (u.active && !police.knows(u)) look(u.watch);
    return eye;
  }
}
