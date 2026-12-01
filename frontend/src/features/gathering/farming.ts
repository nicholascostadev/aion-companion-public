import type { GatheringPlacement, ResourceSpots } from './spawns';

const RADIUS_CM = 10_000;
const WALK_SPREAD_CM = 1_200;
const CLOSE_DISTANCE_CM = 1_000;
const CLOSE_RISE_CM = 600;

export interface FarmingSpot {
  x: number;
  y: number;
  /** Planar distance from the centre in world centimetres. */
  radius: number;
  /** Distinct map locations inside the circle (nearby placements share a marker). */
  count: number;
  /** Highest minus lowest known placement in metres, or null when incomplete. */
  elevationSpread: number | null;
  travel: 'foot' | 'wings' | 'unknown';
}

const ranked = new WeakMap<ResourceSpots, readonly FarmingSpot[]>();

function distanceSquared(a: GatheringPlacement, b: GatheringPlacement): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function elevationOf(points: readonly GatheringPlacement[]): {
  elevationSpread: number | null;
  travel: FarmingSpot['travel'];
} {
  const known = points.flatMap(({ x, y, z }) => (z === undefined ? [] : [{ x, y, z }]));
  if (known.length < 2) return { elevationSpread: null, travel: 'unknown' };

  const heights = known.map(({ z }) => z);
  const spread = Math.max(...heights) - Math.min(...heights);
  const complete = known.length === points.length;
  const wings =
    spread > WALK_SPREAD_CM ||
    known.some((a, i) =>
      known.some(
        (b, j) =>
          j > i &&
          Math.abs(a.z - b.z) > CLOSE_RISE_CM &&
          distanceSquared(a, b) <= CLOSE_DISTANCE_CM ** 2,
      ),
    );
  return {
    elevationSpread: complete ? spread / 100 : null,
    travel: wings ? 'wings' : complete ? 'foot' : 'unknown',
  };
}

/**
 * Compare equal-area circles centred on actual map locations. More distinct locations
 * win, then locations closer to the centre. Preserve heights of stacked placements
 * for the travel estimate even when their map marker is shared.
 */
export function farmingSpots(resource: ResourceSpots): readonly FarmingSpot[] {
  const cached = ranked.get(resource);
  if (cached) return cached;

  const best = new Map<FarmingSpot['travel'], { spot: FarmingSpot; distanceTotal: number }>();
  for (const centre of resource.places) {
    let count = 0;
    let distanceTotal = 0;
    for (const place of resource.places) {
      const distance = distanceSquared(centre, place);
      if (distance > RADIUS_CM ** 2) continue;
      count++;
      distanceTotal += distance;
    }
    const nearby = resource.placements.filter(
      (point) => distanceSquared(centre, point) <= RADIUS_CM ** 2,
    );
    const elevation = elevationOf(nearby);
    const previous = best.get(elevation.travel);
    if (
      previous &&
      (previous.spot.count > count ||
        (previous.spot.count === count && previous.distanceTotal <= distanceTotal))
    )
      continue;

    const spot = { x: centre.x, y: centre.y, radius: RADIUS_CM, count, ...elevation };
    best.set(spot.travel, { spot, distanceTotal });
  }

  const classified = [best.get('foot')?.spot, best.get('wings')?.spot].filter(
    (spot) => spot !== undefined,
  );
  const unknown = best.get('unknown')?.spot;
  const result = classified.length ? classified : unknown ? [unknown] : [];
  ranked.set(resource, result);
  return result;
}
