import { stockLook, type CarLook } from '../config/looks';
import { freshCondition, type CarCondition } from './damage';
import { noUpgrades, type Upgrades } from './tuning';

/** Une voiture du joueur : son état, ses améliorations, son aspect. */
export interface OwnedCar {
  condition: CarCondition;
  upgrades: Upgrades;
  look: CarLook;
}

export const newCar = (): OwnedCar => ({ condition: freshCondition(), upgrades: noUpgrades(), look: stockLook() });
