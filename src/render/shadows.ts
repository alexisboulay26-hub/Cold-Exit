import { DoubleSide, InstancedMesh, MeshBasicMaterial, MeshDepthMaterial, type Camera, type Mesh } from 'three';

/**
 * Couche des objets qui portent une ombre. La carte d'ombre ne lit qu'elle : les bâtiments et les
 * voitures y sont remplacés par des formes simplifiées, que la caméra du jeu ne voit pas.
 */
export const SHADOW_LAYER = 1;

/** Caméra de la première cascade, renseignée par la scène : elle couvre les abords du joueur. */
export const cascades = { near: null as Camera | null };

/** Matière de profondeur : une ombre n'a besoin ni de la texture ni de la transparence de l'objet. */
function caster(): MeshDepthMaterial {
  const m = new MeshDepthMaterial();
  Object.defineProperties(m, { map: { get: () => null, set: () => undefined }, alphaTest: { get: () => 0, set: () => undefined } });
  return m;
}

/**
 * Une matière par sorte d'objet. Partagée entre objets simples et objets en lot, elle obligerait Three.js à
 * rechercher son programme à chaque alternance, des dizaines de fois par image.
 */
const casters = { single: caster(), many: caster(), tinted: caster() };

function setCaster(mesh: Mesh): void {
  if (mesh.customDepthMaterial) return;
  mesh.customDepthMaterial = !(mesh instanceof InstancedMesh) ? casters.single : mesh.instanceColor ? casters.tinted : casters.many;
}

/** L'objet porte sa propre ombre. */
export function castShadow<T extends Mesh>(mesh: T): T {
  mesh.castShadow = true;
  setCaster(mesh);
  mesh.layers.enable(SHADOW_LAYER);
  return mesh;
}

/** L'objet ne sert qu'aux ombres. */
export function onlyShadow<T extends Mesh>(mesh: T): T {
  mesh.castShadow = true;
  setCaster(mesh);
  mesh.receiveShadow = false;
  mesh.layers.set(SHADOW_LAYER);
  return mesh;
}

/**
 * Ombre dessinée dans la première cascade seulement : inutile au loin pour un petit objet.
 * `start` et `count` désignent la portion du tampon d'indices qui porte l'ombre.
 */
export function castNearShadow<T extends Mesh>(mesh: T, start = 0, count = Infinity): T {
  castShadow(mesh);
  let first = 0;
  let size = Infinity;
  mesh.onBeforeShadow = (_renderer, _object, _camera, shadowCamera, geometry): void => {
    first = geometry.drawRange.start;
    size = geometry.drawRange.count;
    // Une longueur négative fait renoncer le moteur avant tout envoi au GPU.
    if (shadowCamera === cascades.near) geometry.setDrawRange(start, count);
    else geometry.setDrawRange(0, -1);
  };
  mesh.onAfterShadow = (_renderer, _object, _camera, _shadowCamera, geometry): void => geometry.setDrawRange(first, size);
  return mesh;
}

/** Matière des formes qui ne servent qu'aux ombres. */
export const makeShadowMaterial = (): MeshBasicMaterial => new MeshBasicMaterial({ side: DoubleSide });
