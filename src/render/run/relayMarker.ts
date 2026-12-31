import { Group, Mesh, type Material, type PerspectiveCamera } from 'three';
import { VIEW } from '../../config/view';
import { clamp } from '../../core/math';
import { SurfaceMesh } from '../../world/mesh';
import { surfaceGeometry } from '../city/cityView';
import { plate } from './arrivalMarker';

/** Deux flèches tête-bêche : changer de voiture. */
function swapSign(): SurfaceMesh {
  const s = new SurfaceMesh();
  const arrow = [-0.8, 0.12, -0.8, 0.46, 0.12, 0.46, 0.12, 0.78, 0.82, 0.29, 0.12, -0.2, 0.12, 0.12];
  plate(s, arrow.map((v, i) => (i % 2 ? v + 0.12 : v)), 0.07, VIEW.relay);
  plate(s, arrow.map((v, i) => (i % 2 ? -v - 0.12 : -v)), 0.07, VIEW.relay);
  return s;
}

/** Signe flottant au-dessus de la voiture relais. */
export class RelayMarker {
  readonly group = new Group();
  private readonly sign: Mesh;

  constructor(material: Material) {
    this.sign = new Mesh(surfaceGeometry(swapSign()), material);
    this.group.add(this.sign);
    this.group.visible = false;
  }

  update(camera: PerspectiveCamera, at: { x: number; y: number; z: number } | null, time: number): void {
    this.group.visible = at !== null;
    if (!at) return;
    const A = VIEW.arrival;
    const { x, z } = camera.position;
    const size = A.signSize * clamp(Math.hypot(x - at.x, z - at.z) / A.growFrom, 1, A.growMax);
    this.sign.position.set(at.x, at.y + VIEW.relayHeight + size * 0.5 + Math.sin(time * 3) * A.bob, at.z);
    this.sign.rotation.y = Math.atan2(x - at.x, z - at.z);
    this.sign.scale.setScalar(size);
  }

  dispose(): void {
    this.sign.geometry.dispose();
  }
}
