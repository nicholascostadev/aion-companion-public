import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_ACTIVITY_WINDOW } from '../../types/activityWindows';
import type { CubesStatus } from '../../types/cubes';
import { cubesStatus, NOW } from '../cubes/fixtures';
import type * as CubeSpawns from '../cubes/spawns';
import type { FarmingSpot } from '../gathering/farming';
import type * as GatheringSpawns from '../gathering/spawns';
import { ExploreOverlay } from './ExploreOverlay';
import { ExploreView } from './ExploreView';
import { testPrefsStore, usePrefsControl } from './fixtures';

// Synthetic possible locations, so these tests never depend on the bundled game data.
vi.mock('../cubes/spawns', async (importOriginal) => {
  const actual = await importOriginal<typeof CubeSpawns>();
  const { SPOTS_FILE } = await import('../cubes/fixtures');
  const catalogue = actual.parseCubeSpots(SPOTS_FILE);
  return {
    ...actual,
    cubeSpots: (id: string) => catalogue.get(id) ?? null,
    hasCubeSpots: () => catalogue.size > 0,
  };
});
vi.mock('../gathering/spawns', async (importOriginal) => {
  const actual = await importOriginal<typeof GatheringSpawns>();
  const { SPOTS_FILE } = await import('../gathering/fixtures');
  const catalogue = actual.parseGatheringSpots(SPOTS_FILE);
  const resources = [...catalogue.resources.values()];
  return {
    ...actual,
    gatheringSpots: (id: string) => catalogue.maps.get(id) ?? null,
    gatheringResources: () => resources,
    gatheringMapIds: () => [...catalogue.maps.keys()],
  };
});
// The ranking is tested on its own: here Orichalcum has a walking and a wings spot, and
// every other resource too few places to compare.
const BEST = vi.hoisted((): readonly FarmingSpot[] => [
  {
    x: 20_510,
    y: 150_005,
    radius: 10_000,
    count: 2,
    elevationSpread: 3,
    travel: 'foot',
  },
  {
    x: 40_000,
    y: 160_000,
    radius: 10_000,
    count: 1,
    elevationSpread: 25,
    travel: 'wings',
  },
]);
vi.mock('../gathering/farming', () => ({
  farmingSpots: (r: { resource: { key: string } }) => (r.resource.key === 'item:100' ? BEST : []),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Capturing on Verteron beside the synthetic gathering places. */
const here = (over: Partial<CubesStatus> = {}) =>
  cubesStatus({
    position: { x: 20_000, y: 150_000, z: 0, observed_ms: NOW - 200 },
    ...over,
  });

function View(props: Omit<ComponentProps<typeof ExploreView>, 'prefs'>) {
  const [store] = useState(() => testPrefsStore());
  return <ExploreView {...props} prefs={usePrefsControl(store)} />;
}

function Overlay(props: Omit<ComponentProps<typeof ExploreOverlay>, 'prefs'>) {
  const [store] = useState(() => testPrefsStore());
  return <ExploreOverlay {...props} prefs={usePrefsControl(store)} />;
}

const viewProps = () => ({
  native: true,
  status: here(),
  fresh: new Set<number>() as ReadonlySet<number>,
  error: '',
  clearing: false,
  onClear: vi.fn<() => void>(),
});

const overlayProps = () => ({
  ...viewProps(),
  window: INITIAL_ACTIVITY_WINDOW,
  busy: false,
  onLock: vi.fn<(locked: boolean) => void>(),
  onHide: vi.fn<() => void>(),
});

const areas = (c: HTMLElement) =>
  [...c.querySelectorAll<SVGElement>('[data-area]')]
    .map((el) => `${el.dataset.area}${el.dataset.strong === undefined ? '' : '*'}`)
    .sort();
const camera = (c: HTMLElement) => c.querySelector<HTMLElement>('.world-map')!.dataset.camera;
// The map's own drawing, not an icon's.
const viewBox = (c: HTMLElement) => c.querySelector('.world-map > svg')!.getAttribute('viewBox');
const option = (c: HTMLElement, travel: string) =>
  c.querySelector<HTMLButtonElement>(`[data-farming] [data-travel="${travel}"]`)!;
const best = () => screen.queryByRole('button', { name: 'Best spots' });
const onlyOrichalcum = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Show only Orichalcum' }));

describe('Best farming spots in the Explore tab', () => {
  it('is offered once a single resource is shown, and frames both ways of getting there', () => {
    const { container } = render(<View {...viewProps()} />);
    expect(best()).toBeNull();
    onlyOrichalcum();
    expect(camera(container)).toBe('follow');
    fireEvent.click(best()!);
    // Both rings drawn and framed together; the map stays free to pan and select.
    expect(areas(container)).toEqual(['foot*', 'wings*']);
    expect(camera(container)).toBe('free');
    const card = screen.getByRole('region', { name: 'Best spots' });
    expect(card.textContent).toContain('Orichalcum');
    expect(option(container, 'foot').textContent).toContain('On foot');
    expect(option(container, 'foot').textContent).toContain('2 possible locations');
    expect(option(container, 'foot').textContent).toContain('5 m away');
    expect(option(container, 'wings').textContent).toContain('With wings');
    expect(option(container, 'wings').textContent).toContain('Heights vary by 25 m');
    expect(card.textContent).toContain('within 100 m');
    const both = viewBox(container);

    // One option looks at its own ring; Compare all frames both again.
    fireEvent.click(option(container, 'wings'));
    expect(option(container, 'wings').getAttribute('aria-pressed')).toBe('true');
    expect(areas(container)).toEqual(['foot', 'wings*']);
    expect(viewBox(container)).not.toBe(both);
    fireEvent.click(screen.getByRole('button', { name: 'Compare all' }));
    expect(areas(container)).toEqual(['foot*', 'wings*']);
    expect(viewBox(container)).toBe(both);

    fireEvent.click(screen.getByRole('button', { name: 'Hide best spots' }));
    expect(areas(container)).toEqual([]);
    expect(screen.queryByRole('region', { name: 'Best spots' })).toBeNull();
    expect(best()).toBeTruthy();
  });

  it('lets go once the filter, the layer or the map changes', () => {
    const { container } = render(<View {...viewProps()} />);
    const open = () => {
      onlyOrichalcum();
      fireEvent.click(best()!);
      expect(areas(container)).toHaveLength(2);
    };
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(areas(container)).toEqual([]);
    expect(best()).toBeNull();

    open();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Gathering/ }));
    expect(areas(container)).toEqual([]);
    fireEvent.click(screen.getByRole('checkbox', { name: /^Gathering/ }));
    expect(areas(container)).toEqual([]);

    fireEvent.click(best()!);
    expect(areas(container)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /^Altgard/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Verteron/ }));
    expect(areas(container)).toEqual([]);
  });

  it('says why when too few places are listed to compare', () => {
    render(<View {...viewProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show only Kukuru' }));
    const button = best() as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Too few possible locations of Kukuru on this map to compare spots');
  });
});

describe('Best farming spots in the Explore window over the game', () => {
  it('toggles from the filter row and lists each spot under the followed map', () => {
    const { container } = render(<Overlay {...overlayProps()} />);
    const select = screen.getByRole<HTMLSelectElement>('combobox', {
      name: 'Resources',
    });
    const followYou = () => screen.queryByRole('button', { name: 'Follow you' });
    const footChip = () =>
      screen.getByRole('button', {
        name: 'On foot · best spot, 2 possible locations',
      });
    const wingsChip = () =>
      screen.getByRole('button', {
        name: 'With wings · best spot, 1 possible location',
      });
    expect(best()).toBeNull();
    fireEvent.change(select, { target: { value: 'resource:item:100' } });
    // A followed view zoomed out, to go back to once the spots let go.
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    const followed = viewBox(container);
    expect(camera(container)).toBe('follow');
    expect(followYou()).toBeNull();

    // Turning the spots on frames the chosen ring, with Follow to go back to you.
    fireEvent.click(best()!);
    expect(best()!.getAttribute('aria-pressed')).toBe('true');
    expect(areas(container)).toEqual(['foot*', 'wings']);
    expect(camera(container)).toBe('free');
    expect(followYou()).toBeTruthy();
    const foot = viewBox(container);
    expect(foot).not.toBe(followed);
    expect(footChip().getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-farming]')?.textContent).toContain('5 m away');

    // Another chip frames its own ring.
    fireEvent.click(wingsChip());
    expect(areas(container)).toEqual(['foot', 'wings*']);
    expect(container.querySelector('[data-farming]')?.textContent).toContain('224 m away');
    expect(camera(container)).toBe('free');
    expect(viewBox(container)).not.toBe(foot);

    // Follow goes back to you as you were, rings kept; a chip frames again.
    fireEvent.click(followYou()!);
    expect(camera(container)).toBe('follow');
    expect(viewBox(container)).toBe(followed);
    expect(areas(container)).toEqual(['foot', 'wings*']);
    expect(followYou()).toBeNull();
    fireEvent.click(footChip());
    expect(camera(container)).toBe('free');
    expect(viewBox(container)).toBe(foot);

    // Hiding the spots goes back to following you.
    fireEvent.click(screen.getByRole('button', { name: 'Hide best spots' }));
    expect(areas(container)).toEqual([]);
    expect(camera(container)).toBe('follow');
    expect(viewBox(container)).toBe(followed);
    expect(best()!.getAttribute('aria-pressed')).toBe('false');

    // So does the gathering layer going off, or another filter.
    fireEvent.click(best()!);
    expect(camera(container)).toBe('free');
    fireEvent.click(screen.getByRole('button', { name: 'Gathering' }));
    expect(areas(container)).toEqual([]);
    expect(camera(container)).toBe('follow');
    fireEvent.click(screen.getByRole('button', { name: 'Gathering' }));
    expect(camera(container)).toBe('follow');

    fireEvent.click(best()!);
    expect(camera(container)).toBe('free');
    // Drawn again with the layer, so found again.
    fireEvent.change(screen.getByRole('combobox', { name: 'Resources' }), {
      target: { value: 'all' },
    });
    expect(best()).toBeNull();
    expect(areas(container)).toEqual([]);
    expect(camera(container)).toBe('follow');
    expect(viewBox(container)).toBe(followed);
  });
});
