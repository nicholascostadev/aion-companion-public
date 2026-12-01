import { describe, expect, it } from 'vitest';
import type { OverlayStatus } from '../types/companion';
import { dpsRequested, trackersShown } from './overlayState';

const base: OverlayStatus = {
  locked: false,
  ready: true,
  visible: false,
  can_lock: true,
  errors: [],
};

describe('overlay status readings', () => {
  it('follows the DPS choice while focus hides the meter, and visibility on older natives', () => {
    expect(dpsRequested({ ...base, requested_visible: true, visible: false })).toBe(true);
    expect(dpsRequested({ ...base, requested_visible: false, visible: true })).toBe(false);
    expect(dpsRequested({ ...base, visible: true })).toBe(true);
  });

  it('shows trackers as off while they step aside for a game window, and the raw request on older natives', () => {
    expect(trackersShown({ ...base, trackers_requested: true })).toBe(true);
    expect(
      trackersShown({
        ...base,
        trackers_requested: true,
        trackers_menu_hidden: false,
      }),
    ).toBe(true);
    expect(
      trackersShown({
        ...base,
        trackers_requested: true,
        trackers_menu_hidden: true,
      }),
    ).toBe(false);
    expect(trackersShown({ ...base, trackers_requested: false })).toBe(false);
    expect(trackersShown(base)).toBe(false);
    // Focus outside the game holds the surface without clearing the choice.
    expect(
      trackersShown({
        ...base,
        trackers_requested: true,
        focus_suppressed: true,
      }),
    ).toBe(true);
  });
});
