import { UPGRADE_IDS, UPGRADES, type UpgradeId } from '../config/economy';
import { PLAYER_CARS, type PlayerCarId, type VehicleSpec } from '../config/vehicles';

/** Niveau de chaque amélioration, de 0 à 3. */
export type Upgrades = Record<UpgradeId, number>;

export const noUpgrades = (): Upgrades => ({ engine: 0, brakes: 0, tires: 0, suspension: 0, armor: 0 });

/** Prix du prochain niveau, ou `null` si l'amélioration est au maximum. */
export function upgradePrice(car: PlayerCarId, level: number): number | null {
  if (level >= UPGRADES.max) return null;
  return Math.round((UPGRADES.prices[level] * UPGRADES.carFactor[car]) / UPGRADES.round) * UPGRADES.round;
}

/** Caractéristiques physiques d'une voiture améliorée. Tout passe par ici : rien n'est décoratif. */
export function tunedSpec(car: PlayerCarId, up: Upgrades): VehicleSpec {
  const s = PLAYER_CARS[car];
  if (UPGRADE_IDS.every((id) => up[id] === 0)) return s;
  const { engine: E, brakes: B, tires: T, suspension: S, armor: A } = UPGRADES;
  const power = 1 + E.torque * up.engine;
  const grip = 1 + T.grip * up.tires;
  const stiff = 1 + S.frequency * up.suspension;
  const damp = 1 + S.damping * up.suspension;
  const roll = 1 + S.antiRoll * up.suspension;
  return {
    ...s,
    mass: s.mass + A.mass * up.armor,
    cgHeight: s.cgHeight - S.lower * up.suspension,
    toughness: s.toughness * (1 + A.toughness * up.armor),
    engine: { ...s.engine, torque: s.engine.torque.map(([rpm, nm]) => [rpm, nm * power] as const) },
    brakes: { ...s.brakes, torque: s.brakes.torque * (1 + B.torque * up.brakes), bite: s.brakes.bite + B.bite * up.brakes, capacity: s.brakes.capacity * (1 + B.capacity * up.brakes) },
    tires: {
      ...s.tires,
      gripFront: s.tires.gripFront * grip,
      gripRear: s.tires.gripRear * grip,
      slideGrip: s.tires.slideGrip + T.slide * up.tires,
      loadSensitivity: s.tires.loadSensitivity * (1 - S.loadSensitivity * up.suspension),
    },
    suspension: {
      ...s.suspension,
      frequencyFront: s.suspension.frequencyFront * stiff,
      frequencyRear: s.suspension.frequencyRear * stiff,
      bump: s.suspension.bump * damp,
      rebound: s.suspension.rebound * damp,
      antiRollFront: s.suspension.antiRollFront * roll,
      antiRollRear: s.suspension.antiRollRear * roll,
    },
  };
}
