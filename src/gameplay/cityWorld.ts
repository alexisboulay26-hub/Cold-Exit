import { LaneNet } from '../ai/lanes';
import { GATE_HEIGHT, HIDEOUT, type GateId, type HideoutId } from '../config/places';
import { ZONE_IDS, type ZoneId } from '../config/outskirts';
import { FILTER } from '../config/physics';
import { DOORS } from '../config/world';
import { CLOSURE } from '../config/zones';
import { approach } from '../core/math';
import { addCityColliders } from '../physics/cityColliders';
import { PhysicsWorld, type RapierCollider } from '../physics/world';
import type { City } from '../world/city';
import type { RoadEdge, RoadGraph } from '../world/graph';
import { terrainHeight } from '../world/terrain';
import { Walks } from '../world/walks';
import { ParkedCars } from './parked';
import { PropField } from './props';

/** Porte ou portail : `open` va de 0 (fermé) à 1. */
export interface Barrier {
  open: number;
  wanted: boolean;
  speed: number;
  readonly colliders: RapierCollider[];
}

/**
 * Le monde persistant : décor fixe, mobilier cassable, voitures garées, portes. Créé une fois ;
 * `reset()` le remet à neuf entre deux fuites sans rien recréer.
 */
export class CityWorld {
  readonly city: City;
  readonly graph: RoadGraph;
  /** Voies ouvertes aux civils. */
  readonly lanes: LaneNet;
  /** Trottoirs où marchent les passants. */
  readonly walks: Walks;
  readonly physics = new PhysicsWorld();
  readonly props: PropField;
  readonly parked: ParkedCars;
  readonly doors = new Map<HideoutId, Barrier>();
  readonly gates = new Map<GateId, Barrier>();
  /** Barrages des quartiers fermés, dans l'ordre de `city.closures`. */
  private readonly closures: RapierCollider[][] = [];
  /** Quartiers ouverts. Change entre deux contrats, jamais pendant. */
  zones: readonly ZoneId[] = ZONE_IDS;
  /** Portail de chaque rue fermée, par rang de rue. */
  private readonly gateOf = new Map<number, GateId>();

  constructor(city: City) {
    this.city = city;
    this.graph = city.graph;
    this.lanes = new LaneNet(city);
    this.walks = new Walks(city, this.physics);
    addCityColliders(this.physics, city);
    for (const h of city.hideouts) {
      const c = this.physics.addWallBox(
        { x: h.x + h.ix * 0.15, y: h.y + HIDEOUT.doorHeight / 2, z: h.z + h.iz * 0.15 },
        { x: HIDEOUT.door / 2, y: HIDEOUT.doorHeight / 2, z: 0.12 },
        Math.atan2(h.ix, h.iz),
      );
      this.doors.set(h.id, { open: 0, wanted: false, speed: DOORS.doorSpeed, colliders: [c] });
    }
    for (const g of city.gates) {
      const c = this.physics.addWallBox({ x: g.x, y: g.y + GATE_HEIGHT / 2, z: g.z }, { x: g.width / 2, y: GATE_HEIGHT / 2, z: 0.1 }, g.yaw);
      const b = this.gates.get(g.id);
      if (b) b.colliders.push(c);
      else this.gates.set(g.id, { open: 0, wanted: false, speed: DOORS.gateSpeed, colliders: [c] });
      this.gateOf.set(g.edge, g.id);
    }
    for (const c of city.closures) {
      const parts = [this.physics.addWallBox({ x: c.x, y: c.y, z: c.z }, { x: c.half + (this.graph.edges[c.edge].border ? CLOSURE.verge : 0), y: CLOSURE.height, z: CLOSURE.thickness }, c.yaw, FILTER.closure)];
      for (const [ax, az, bx, bz] of c.walls) {
        const l = Math.hypot(bx - ax, bz - az);
        const [low, high] = [Math.min(terrainHeight(ax, az), terrainHeight(bx, bz)) - 0.5, Math.max(terrainHeight(ax, az), terrainHeight(bx, bz)) + CLOSURE.height];
        parts.push(this.physics.addWallBox({ x: (ax + bx) / 2, y: (low + high) / 2, z: (az + bz) / 2 }, { x: l / 2 + 0.1, y: (high - low) / 2, z: CLOSURE.skin }, Math.atan2(-(bz - az), bx - ax), FILTER.closure));
      }
      for (const wall of parts) wall.setEnabled(false);
      this.closures.push(parts);
    }
    this.props = new PropField(city, this.physics);
    this.parked = new ParkedCars(city, this.physics);
    // Un pas à vide : les rayons voient le décor dès la première image.
    this.physics.step();
  }

  /** Ouvre ces quartiers et barre l'entrée des autres. */
  setZones(open: readonly ZoneId[]): void {
    this.zones = [...open];
    this.city.closures.forEach((c, i) => {
      for (const wall of this.closures[i]) wall.setEnabled(!open.includes(c.zone));
    });
    if (this.graph.setZones(open)) this.lanes.refresh();
  }

  /** Vrai si une voiture peut emprunter cette rue : barrages et portails fermés arrêtent tout le monde. */
  passable(e: RoadEdge): boolean {
    if (e.closed) return false;
    if (!e.gate) return true;
    const id = this.gateOf.get(e.id);
    return id !== undefined && (this.gates.get(id)?.open ?? 0) >= DOORS.passable;
  }

  private move(b: Barrier, dt: number): void {
    const before = b.open;
    b.open = approach(b.open, b.wanted ? 1 : 0, b.speed * dt);
    if (before === b.open) return;
    const solid = b.open < DOORS.passable;
    for (const c of b.colliders) if (c.isEnabled() !== solid) c.setEnabled(solid);
  }

  /** Ouvre ou ferme aussitôt un portail (préparation du contrat). */
  setGate(id: GateId, open: boolean): void {
    const b = this.gates.get(id);
    if (!b) return;
    b.wanted = open;
    this.move(b, 1 / b.speed);
  }

  update(x: number, z: number, dt: number): void {
    for (const b of this.doors.values()) this.move(b, dt);
    for (const b of this.gates.values()) this.move(b, dt);
    this.parked.update(x, z, dt);
    this.props.update(dt);
  }

  reset(): void {
    for (const b of [...this.doors.values(), ...this.gates.values()]) {
      b.wanted = false;
      this.move(b, 1 / b.speed);
    }
    this.props.reset();
    this.parked.reset();
  }

  dispose(): void {
    this.physics.free();
  }
}
