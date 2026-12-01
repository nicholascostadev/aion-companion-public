import type { OverlayStatus } from '../types/companion';

/* Readings of `overlay_status` shared by every control that shows or toggles a panel. */

/** The user's choice to show the DPS meter, kept while focus temporarily hides it. */
export const dpsRequested = (overlay: OverlayStatus) =>
  overlay.requested_visible ?? overlay.visible;

/**
 * The tracker surface as its controls show it: off while it steps aside for a game window, so
 * the next toggle brings it back. `trackers_requested` stays the raw choice the meter follows.
 */
export const trackersShown = (overlay: OverlayStatus) =>
  (overlay.trackers_requested ?? false) && !overlay.trackers_menu_hidden;
