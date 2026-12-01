import { describe, expect, it } from 'vitest';
import { ALTGARD, VERTERON } from '../maps/atlas';
import { farmingSpots } from './farming';
import { gatheringSpots, parseGatheringSpots } from './spawns';

function resourceWith(points: readonly (readonly number[])[]) {
  return parseGatheringSpots({
    version: 1,
    resources: [{ id: 1, category: 'ore', name: { en: 'Test ore' } }],
    maps: [{ map_id: ALTGARD, groups: [{ env_object_ids: [1], points }] }],
  }).maps.get(ALTGARD)!.resources[0]!;
}

describe('farming spots', () => {
  it('finds the densest walking and wings areas for the resource independently', () => {
    const resource = resourceWith([
      [0, 0, 23_000],
      [1_000, 0, 23_050],
      [2_000, 0, 23_100],
      [3_000, 0, 23_200],
      [30_000, 0, 10_000],
      [32_000, 0, 9_200],
      [34_000, 0, 8_500],
      [36_000, 0, 8_400],
      [38_000, 0, 8_500],
      [60_000, 0, 1_000],
      [61_000, 0, 1_000],
    ]);

    expect(farmingSpots(resource)).toEqual([
      { x: 1_000, y: 0, radius: 10_000, count: 4, elevationSpread: 2, travel: 'foot' },
      { x: 34_000, y: 0, radius: 10_000, count: 5, elevationSpread: 16, travel: 'wings' },
    ]);
  });

  it('uses the elevations of stacked placements without counting their shared map marker twice', () => {
    const resource = resourceWith([
      [0, 0, -900],
      [50, 50, 0],
      [2_000, 0, 0],
    ]);

    expect(resource.placements[0]).toMatchObject({ z: -900 });
    expect(resource.placements[1]).toMatchObject({ z: 0 });
    expect(farmingSpots(resource)).toEqual([
      { x: 0, y: 0, radius: 10_000, count: 2, elevationSpread: 9, travel: 'wings' },
    ]);
  });

  it('keeps positions with missing or non-finite heights and avoids a walking estimate', () => {
    const resource = resourceWith([
      [0, 0, 0],
      [1_000, 0],
      [2_000, 0, Number.POSITIVE_INFINITY],
    ]);

    expect(farmingSpots(resource)).toEqual([
      { x: 1_000, y: 0, radius: 10_000, count: 3, elevationSpread: null, travel: 'unknown' },
    ]);
  });

  it('finds at least one area for each bundled resource on both maps', () => {
    for (const mapId of [ALTGARD, VERTERON]) {
      for (const resource of gatheringSpots(mapId)!.resources) {
        expect(farmingSpots(resource)[0]?.count).toBeGreaterThan(1);
      }
    }
  });
});
