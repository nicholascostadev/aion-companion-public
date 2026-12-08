/*
 * DEV ONLY. Plain `?mock` is a busy evening with the full data set.
 * - `?mock=fresh` is a first run: the game is not running yet, nothing has been saved, no
 *   window is shown and nothing is chosen, so empty and first-run states can be checked.
 * - `?mock=long` is the same evening with the longest real strings: AION is unfocused, so
 *   every requested in-game window is Auto-hidden, the bosses, pets and maps are the longest
 *   names in the bundled catalogues, fight labels and reminders are long and the overlay
 *   reports an error. Use it to check that nothing overflows.
 * - `?mock=still` is the busy evening with the character standing still: no fresh position,
 *   only the last observed one, so last-known maps and unknown distances can be checked.
 * - `?mock=idle` is the busy evening between fights: capture is live and has identified your
 *   character, but nobody has hit anything since the last New fight, so the meter shows its
 *   idle view (your class emblem and name) with Odyle energy and no death shortcut.
 * - `?mock=raid` is the busy evening in a full 12-member raid room before the run starts, so
 *   the meter shows the party room at its largest roster, with fresh, old and unknown ready
 *   states side by side. `?mock=prep` is the same for a five-member party. Otherwise the busy
 *   evening is inside a dungeon run, so the meter shows the fight.
 * - `?mock=ludra` is the busy evening at Ludra's final boss: ten fictional players, two
 *   parties of five joined again, all dealing damage to Eternal Ludra, so the live meter's
 *   ranking at a ten-player boss can be checked and captured.
 * - `?mock=ludra-prep` is the same ten in Ludra's group of ten before the run, with each
 *   member's party reported (`group_index` 0 or 1). The roster arrives out of slot order and
 *   parties cross slots (slot 2 in the second party, slot 7 in the first, the leader in the
 *   second), so the room's two party sections can be checked against array and slot order.
 * - `?mock=pvp` is the busy evening in player combat: the meter opens on its PvP view (see
 *   `mockPvp.ts`). Plain `?mock` has the same PvP session between fights.
 * - `?mock=abyss` is the busy evening in an Abyss zone between player fights: the meter keeps
 *   its PvP view, idle, with no switch. `?mock=abyss-boss` is the same with a field boss
 *   (Guardian Lord Nahma) confirmed and engaged: PvP still shows first, with the PvP and Boss
 *   switch in its caption, and Boss opens that boss's own meter. Turn on Compact in Settings
 *   to check the switch on both compact lines. `?mock=abyss-farming` is that boss fight
 *   with Abyss Points gained, no player outcome recorded yet and Show Abyss Points farming
 *   off: PvP keeps a short farming sheet that still counts Abyss Points.
 * - `?mock=failing` is the busy evening with a failing bug-report export, so the error and
 *   its window-log fallback in Settings can be checked.
 * - `?mock=update` is the busy evening on a stable build with a new release available, and
 *   `?mock=update-ready` the same with it downloaded and verified, so the header's update pill
 *   and App updates in Settings can be checked. Download in `?mock=update` reaches ready.
 * - `?mock=portable` is the busy evening on a stable portable copy with a new release
 *   available: it cannot update itself, so App updates offers the installer instead.
 * - `?mock=npcap-missing`, `?mock=npcap-unavailable` and `?mock=npcap-unsupported` are the
 *   busy evening's saved data on a PC where live capture cannot run (Npcap not installed,
 *   installed but unusable, or not possible here), so Home's setup band and Setup in
 *   Settings can be checked. In `npcap-missing`, Get Npcap "installs" it and Check again
 *   then finds it ready.
 * - `?mock=access-cli`, `access-signin`, `access-cancel`, `access-invite`, `access-error` and
 *   `access-ready` are the busy evening on a stable private install at one step of the GitHub
 *   access path for private release updates (see `mockUpdateAccess.ts`), so the guide in App
 *   updates can be walked through without a GitHub CLI or an account.
 * - `?mock=backup-restored` and `?mock=backup-rolled-back` start just after a restore that
 *   applied or was rolled back; `?mock=backup-cancel` cancels every backup file dialog;
 *   `?mock=backup-large` has more saved logs than one backup holds. With `?mock=failing` a
 *   chosen backup file is refused. Restoring never quits the preview.
 * - `?mock=maintenance` is the busy evening during an officially announced maintenance of
 *   every Global server (reminders paused), `maintenance-done` the moment the notice marks it
 *   complete (the opt-in "maintenance complete" alert ringing), `notices-down` with the
 *   official notices unreachable for minutes (uncertain, nothing paused) and `game-closed`
 *   with AION not running (reminders held until "Alert while the game is closed" is on).
 * - `?mock=maps-download` is the busy evening on a fresh install: no map art is cached, so
 *   the first showing of each map downloads it over a few seconds (chart and progress first).
 *   `?mock=maps-error` fails each map's first download partway; Retry then succeeds.
 *   Otherwise every map's art is already cached. See `mockMapArt.ts`.
 */
const scenario =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('mock') : null;

export const FRESH = scenario === 'fresh';
export const LONG = scenario === 'long';
export const STILL = scenario === 'still';
/** Capturing between fights: the character is known, the live report is empty. */
export const IDLE = scenario === 'idle';
export const RAID = scenario === 'raid';
/** Ludra's final boss: ten players in the live fight's ranking. */
export const LUDRA = scenario === 'ludra';
/** Ludra's group of ten preparing, every member's party reported: the room in two parties. */
export const LUDRA_PREP = scenario === 'ludra-prep';
/** In a party room whose run has not started: the meter shows the room. */
export const PREP = scenario === 'prep' || RAID || LUDRA_PREP;
export const FAILING = scenario === 'failing';
/** In player combat: the meter shows its PvP view. */
export const PVP = scenario === 'pvp';
/**
 * In an Abyss zone between player fights (`idle`), with a field boss engaged (`boss`), or
 * farming that boss with no player outcome recorded (`farming`).
 */
export const ABYSS: 'idle' | 'boss' | 'farming' | null =
  scenario === 'abyss'
    ? 'idle'
    : scenario === 'abyss-boss'
      ? 'boss'
      : scenario === 'abyss-farming'
        ? 'farming'
        : null;
/** The stable update phase to fake, or null for the default development build. */
export const UPDATE =
  scenario === 'update' ? 'available' : scenario === 'update-ready' ? 'ready' : null;
/** A stable portable copy (`?mock=portable`): it checks releases but cannot restart into one. */
export const PORTABLE = scenario === 'portable';
/** The Npcap problem to fake (`?mock=npcap-…`), or null for a working driver. */
export const NPCAP = scenario?.startsWith('npcap-') ? scenario.slice('npcap-'.length) : null;
/** The GitHub access step to fake (`?mock=access-…`), or null. */
export const ACCESS = scenario?.startsWith('access-') ? scenario.slice('access-'.length) : null;
/** The backup situation to fake (`?mock=backup-…`), or null. */
/** The maintenance or game state to fake (see above), or null for a running game and no window. */
export const NOTICES =
  (['maintenance', 'maintenance-done', 'notices-down', 'game-closed'] as const).find(
    (name) => name === scenario,
  ) ?? null;
export const BACKUP = scenario?.startsWith('backup-') ? scenario.slice('backup-'.length) : null;
/** The map art situation to fake (`?mock=maps-…`), or null for every map already cached. */
export const MAPS =
  scenario === 'maps-download' || scenario === 'maps-error' ? scenario.slice(5) : null;
