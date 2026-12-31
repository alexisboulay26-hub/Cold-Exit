import { describe, expect, it } from 'vitest';
import { buildCity } from '../../src/world/city';
import { edgeDistance } from '../../src/world/polygon';

const city = buildCity();

describe('mobilier de Port-Salin', () => {
  it('accroche chaque lanterne à une façade', () => {
    const lanterns = city.lamps.filter((l) => l.kind === 'lantern');
    expect(lanterns.length).toBeGreaterThan(40);
    for (const l of lanterns) expect(Math.min(...city.buildings.map((b) => edgeDistance(b.footprint, l.x, l.z)))).toBeLessThan(0.6);
  });

  it('ne plante aucun arbre contre un lampadaire', () => {
    const trees = city.props.filter((p) => p.kind === 'tree' || p.kind === 'treeSmall' || p.kind === 'pine' || p.kind === 'palm');
    for (const t of trees) for (const l of city.lamps) expect(Math.hypot(t.x - l.x, t.z - l.z)).toBeGreaterThan(2);
  });
});
