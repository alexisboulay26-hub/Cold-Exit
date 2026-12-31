import { CityBuilder } from './build';
import { findClosures, showFences } from './closures';
import { buildBorder } from './border';
import { buildFurniture, parkCars } from './furniture';
import { buildGates, buildHideouts, claimHideouts } from './hideouts';
import { buildLandmarks } from './landmarks';
import { buildingBlock, houseBlock } from './lots';
import { buildOutskirt } from './outskirts';
import { appendProp } from './propModels';
import { buildRoads, roadHeight } from './roads';
import { buildArch, buildBridge, buildContainers, buildDepot, buildHangar, buildPark, buildParkings, buildPlaza, buildSilos, buildStairs, buildStation, buildTunnel, buildWorksite, fence } from './works';
import { buildTargets, claimRelays, claimTargets } from './targets';
import { terrainHeight } from './terrain';

export type City = CityBuilder;

/** Un relief plus mince que cela ne se voit que de près (m). */
const THIN = 0.2;

/** Construit toute la ville, toujours identique : la graine est fixe. */
export function buildCity(): City {
  const c = new CityBuilder();
  claimHideouts(c);
  buildRoads(c);
  buildHideouts(c);
  buildGates(c);
  findClosures(c);
  claimTargets(c);
  claimRelays(c);
  buildLandmarks(c);
  buildTunnel(c);
  buildBridge(c);
  buildParkings(c);
  buildHangar(c);
  buildDepot(c);
  buildContainers(c);
  buildSilos(c);
  buildStation(c);
  buildWorksite(c);
  buildArch(c);
  buildStairs(c, terrainHeight);
  c.outline.faces.forEach((f, i) => {
    if (f.outer || buildOutskirt(c, f, c.kinds[i])) return;
    switch (c.kinds[i]) {
      case 'buildings':
        buildingBlock(c, f);
        break;
      case 'houses':
        houseBlock(c, f);
        break;
      case 'park':
        buildPark(c, f);
        break;
      case 'plaza':
        buildPlaza(c, f);
        break;
      case 'worksite':
        fence(c, f, 2.1, 'hoarding');
        break;
    }
  });
  buildTargets(c);
  showFences(c);
  buildBorder(c);
  buildFurniture(c);
  parkCars(c);
  for (const cell of c.cells) cell.mesh.sift(THIN);
  // Les arbres du coteau se voient de loin : ils restent avec les grands volumes.
  for (const p of c.props) c.propRanges.push(appendProp(p.kind === 'forest' ? c.sector(p.x, p.z).solid : c.detail(p.x, p.z), p));
  return c;
}

export { roadHeight };
