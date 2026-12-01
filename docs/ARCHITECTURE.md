# Architecture

Aion Companion is a local Windows application with a React interface and a Rust
backend hosted by Tauri 2. Keep it a modular monolith: one native process owns
capture and durable state, while separate WebView windows render the workspace
and overlays. A separate service or a web server is not required at runtime.

If you know React web applications, think of Rust commands as the local backend
API. `invoke` is the transport between the WebView and that backend. Each window
has its own JavaScript environment: a React context, module variable, or hook
instance in one window does not share state with another window. Persistent state
and cross-window authority belong in Rust.

## Ownership and dependencies

| Area                         | Owns                                                                                           | Must not own                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `crates/companion-core`      | Bounded wire decoding, normalized recordings, deterministic combat analysis                    | Windows APIs, Tauri, storage, window state                   |
| `crates/companion-capture`   | Npcap lifecycle, live observations, encounters, local library, alerts, pet and activity models | React, Tauri windows, UI presentation                        |
| `src-tauri`                  | IPC adapters, startup/shutdown, windows, tray, hotkeys, local update handoff                   | A second combat engine or duplicate persistent feature state |
| `frontend/src/services`      | Typed command calls, response normalization, native events and window adapters                 | React rendering or feature state                             |
| `frontend/src/hooks`         | Polling, action ordering, transient application state, subscription cleanup                    | Durable game state or protocol interpretation                |
| `frontend/src/app`           | Window and tab composition; hooks wired to views                                               | Packet parsing or direct filesystem access                   |
| `frontend/src/features`      | Feature views and pure display models                                                          | Native command calls in view components                      |
| `frontend/src/components/ui` | Reusable primitives and design-system behavior                                                 | Game rules or feature-specific persistence                   |
| `frontend/src/lib`, `types`  | Pure helpers and shared contracts                                                              | Window orchestration or application state                    |

Rust dependencies point from `src-tauri` to the two crates, and from
`companion-capture` to `companion-core`. Core forbids unsafe code. Keep platform
FFI in native adapters rather than bringing it into parsers and analysis.

`companion_core::players` owns player identity. It joins an entity's name and server,
the party roster, the local combat power update and remembered values into one
`PlayerRow`. Report players, `live_status.players[]` and `group_status.members[]` read
that row; none of them joins on its own. `Sighting::membership` is the only "in my
group" rule. Combat power and gear score take the own update first, then the current
roster value, then the remembered value, then the value held on the previous row.
Capture supplies recorded fights for recovery and holds the `Players` value inside
`Offline`. Polls read rows without writing to the remembered store, so how often a
window polls cannot change a report.

The frontend already checks import cycles and restricts services, hooks, and Tauri
imports in feature views and shared components through `.oxlintrc.json`. New
abstractions should strengthen these boundaries, not bypass them.

## Frontend execution

The [translation architecture](TRANSLATION_ARCHITECTURE.md) defines
English and Brazilian Portuguese resources, native preference ownership and
synchronization between windows using i18next and react-i18next.

`app/views.ts` is the window-route registry. `main.tsx` selects one view from the
native window URL and dynamically imports it before the first render. Each
WebView loads its own dependency graph rather than eagerly importing every
workspace and overlay component. Keep the development mock installation before
that first render; production builds exclude the mock transport.

`useNativePoll` owns polling schedules, skips overlapping scheduled reads, and
orders scheduled and manual reads together, discarding overtaken results and
results invalidated by a write, a replaced read function, or schedule cleanup.
Explicit refresh remains available while the schedule is paused. `useNativeState`
adds one-at-a-time actions and separate read/action errors; refresh requests made
during an action wait for it and share one subsequent read. Window controllers
build on these primitives; feature-specific queued edits, such as pet and alert
preferences, retain their own conflict-resolution rules. Do not replace those
queues with a generic last-write-wins state setter.

What the DPS meter shows is decided in `features/live/meterState.ts`. `meterStart` and
`meterStep` are pure transitions over the reader's choices (Group or DPS view, pinned
saved fight, focus per fight, History) and the idle clock. `meterShows` turns that
state and native status into the sheet (room, strip or fight) and every line the meter
draws. `OverlayApp` runs `useMeter` once and uses the result for both `DpsOverlay` and
the locked meter's hit regions. Test meter decisions at `meterState`; render tests
cover wiring, DOM, words and accessibility.

`lib/playerRow` owns a player on a row for the meter, live totals, reports and compare:
name privacy (hidden label, private class and colour, profile links, combat power),
combat power validity and its named formats, and the row chrome shared with the party
room. `features/group/model.groupRoom` owns the room's readiness and freshness rules.

`useNativeEvent` owns asynchronous event registration and eventual unsubscription,
including the case where the component unmounts before registration completes.
`usePageVisible` lets screen-only workspace polling pause while hidden and resume
when shown. Native capture, reminder delivery, and updater work continue regardless
of whether the workspace is rendering.

Explore also receives `world-motion-updated` events carrying only the captured
world context, own position, facing and observation clock. Capture queues a bounded
wakeup, not a history of positions; the native publisher reads the latest state
and emits outside the capture lock. Its timeout checks position and facing expiry
even when packets stop. `world_motion_status` provides bootstrap and recovery
snapshots. Cube observations and their confirmed distances retain their existing
polling path. A pushed coordinate is still limited by the packet observations
available; delivery does not turn a predicted position into a measurement.

Position collection uses the existing incoming packet reader. Game-process memory
scanning, session-key extraction and outgoing traffic decryption are excluded.
Faster event delivery changes how existing observations reach the overlay; it does
not add a new game access method or establish publisher permission for packet capture.

Native host visibility is also mirrored to the WebView2 controller, including
minimized and initially hidden windows. Hiding an HWND alone does not hide its
browser content. `webview_visibility.rs` updates the controller on overlay
visibility and window resize events, with a periodic reconciliation on the
existing focus worker. Each callback reads the current host state so an old hide
cannot overtake a reopen. Hidden pages can throttle work while retaining their
state; capture and reminders stay in Rust. The same callback requests WebView2's
`Low` memory target after hiding a controller and restores `Normal` before showing
it. Memory advice failures cannot prevent the visibility update, and older runtimes
without the optional interface retain the visibility-only behavior. This is a
best-effort cache/paging policy, not a heap limit or a page reload; scripts and
window-local state remain alive. Do not mix it with `TrySuspend`/`Resume`, which
have their own memory policy. See the
[WebView2 memory-target API](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2_19#put_memoryusagetargetlevel).

The meter's Odyle balance comes from incoming resource-status messages, exposed
as `live_status.odyle` with absolute `base`, `bonus` and an `observed_ms` timestamp.
It is ephemeral connection state: character changes, disconnects and capture
failures clear it, while a combat reset preserves it. A missing or unsupported
observation stays null; a supported empty resource record is a known zero. The
meter uses its existing live poll and never substitutes manual estimates or
client-side regeneration for captured balances. No recording or profile schema
changes are needed.

Each `live_status.players[]` row also carries the `server_id` observed with its name, null
until then, and the `gear_score` and `combat_power` of the shared player row, null when
unknown. With report players' `server_id` it lets the meters offer a character's
profile, and the compact offline status carries `last_death`, the last hit before your
latest death, so the meter never polls a full report for it.

The focus-gated `character-profile` window (`profile_window.rs`) owns which character it
shows: every open bumps a native revision and lends the window the foreground once, and a
click activates it like any dialog (`no_activate::Activation::OnClick`), the one overlay
exception to `no_activate`, so the game lets go of the mouse (`profile_focus.rs`: Close
gives it back to AION; after the user leaves, only their next click takes it back), and hidden names close it as soon as the setting
is saved (`offline_configure` applies it to the window owner, not only the page's poll).
`profile_identity.rs` owns which observed characters the official service can look up and
the `region` each request names. `profile_api.rs`
reads NCSOFT's official character service with its own bounded blocking client and cache,
never under a capture or window lock, and serves official artwork through the
`profile-art` scheme so the content policy trusts no remote image host. No command accepts
a URL, and its data reader refuses any host but NCSOFT's two official data hosts. The page
drops answers for an earlier revision. No other source supplies profile data: skill facts
NCSOFT does not publish are reported as unavailable. `profile_favorites.rs` keeps up to 50 saved
characters, carried by the window status and hidden with the names, each with the server
name an official sheet gave (or its number when none has). Native still builds the
Shugo.gg address itself (`shugo_open_profile`, `shugo_copy_profile_link`) for the window's
Open and Copy profile link actions; see
[Character profiles](CHARACTER_PROFILES.md) and [Shugo.gg profile links](SHUGO_PROFILES.md).

The experimental Cube Finder observes world objects independently of pet NPCs.
Core emits bounded lifecycle and validated spatial observations; a small ephemeral
capture-owned state keeps at most 128 objects. Status clones this bounded state
under the capture lock and builds JSON after releasing it. Character, connection
and zone-load changes invalidate sightings. Confirmed fresh own position controls
distance and optional height; display predictions never become measurements.
The Explore workspace and focus-gated `explore-overlay` share this authority
through IPC. Snapshots also carry the native observation clock, last confirmed
position and validated own-character facing from the same wire observations as
Pets. A shared bounded motion model animates the player marker without changing
confirmed measurements. The in-game minimap follows the current map and player;
workspace map browsing remains independent.
See [Cube Finder](CUBES.md) for observation semantics and validation limits.

The shared `features/maps` atlas, camera and `WorldMap` canvas use the original
map artwork and calibrated projection. The canvas consumes world-coordinate
markers independently of cube lifecycle or native polling; the cube adapter decides
which context and observations may be drawn. This is also the extension point for
gathering layers. Browsing the atlas and its coordinate chart does not need the pet
catalogue or a network request. Original artwork downloads per map on first use;
verified cached artwork works offline. The bundled original-client `cube-spawns.json` supplies static
possible locations separately from capture: the generic spots model groups them
for display without losing their counts. A failed cube read hides live geometry
while retaining the shown map and its possible locations. Static selections have
no lifecycle; distance requires a fresh matching player position.

`src-tauri/src/map_art.rs` owns map downloads and the content-addressed local cache,
independently of capture. Its compiled map index pins the release asset, exact length
and SHA-256 of each map pack and image. The `map_art_ensure` command starts one
background job per map across all windows; `map_art_status` only reads progress.
`useMapArt` requests artwork only while that map is shown and the page is visible,
and retains pan, zoom and selection while showing download or retry state over the
coordinate chart. Cache verification after restart needs no network. The `map-art`
protocol serves only indexed images whose bytes verify, through a hash filename
rather than a frontend-provided filesystem path. Packs have no paths: their
length-prefixed image bytes are interpreted only against the compiled index.

The Gathering Finder supplies resource-specific static spot layers from the
original-client `gathering-spawns.json`, with native localized names and local
original item artwork. Explore supplies the same validated capture-owned spatial
context already used by cubes, without another status poll, another capture or a
dependency on a saved pet profile. Static placements never become confirmed
gathering sightings. The context-only native `gathering_status` adapter remains
available for compatibility, but Explore does not call it.
See [Gathering Finder](GATHERING.md) for provenance and availability semantics.

Workspace location finders share one [Explore tab](EXPLORE.md) and one map canvas.
Layer models supply their own data, filters, counts and selection details while
the workspace owns the common map choice, camera and player context. New real
layers extend this surface rather than adding top-level workspace tabs. The
single Explore overlay mirrors the durable shared layer and resource choices.
Its native controller owns one focus-gated window; revisioned preference patches
and change events synchronize it with the workspace without overwriting unrelated
choices or persisting transient camera and mark selections.

Pet maps release their artwork after their tab or window has stayed hidden for
30 seconds. The map and its controls remain mounted to retain the chosen pet,
filters, pan and zoom. Tile selection scales its decoded-pixel budget to the
device-pixel viewport, with room for a tile-grid corner and the existing global
ceiling. This bounds the tiles currently referenced by a view; browser image
caches and GPU surfaces have their own lifetimes.

The workspace shares one translated pet index between Home and Pets, and catalogue
normalization shares repeated map strings within each window. The Logs tab releases
its opened report after 30 seconds away while retaining the selected log, filters,
page and selection; returning reloads that same native log. Minimizing the workspace
keeps the mounted report and its view state. Replay and pinned detail snapshots remain
retained because they are required state rather than replaceable caches.

The native pet collector retains only typed IDs, source monsters, spawn coordinates,
map/zone associations and NPC names, borrowing strings from the bundled catalogue.
Artwork and other display metadata stay in the bundled JSON rather than a retained
generic JSON tree. `pets_catalogue` returns that complete document directly as a JSON
IPC response; it must remain an object payload, not a JSON-encoded string or binary
response. Each WebView still owns its parsed display catalogue.

Replay snapshot requests also have backpressure: only one native snapshot read is
in flight. Playback ticks and scrubs update the requested time immediately and
coalesce pending positions to the newest one. Completed frames can be shown in
request order while the engine catches up; results for a replaced recording are
discarded. This bounds native work without freezing playback on a slow engine.

The alert popup treats native pushes as complete current delivery lists. Once a
push arrives, it takes precedence over the initial ready-command reply. If this
protocol changes to partial updates, introduce explicit ordering/version rules
rather than reusing the complete-list assumption.

## Native execution and lock rules

The capture worker owns adapter polling and decoding. Closing, hiding, minimizing,
or unmounting a React window must not stop capture. Focus controls whether an
overlay is displayed and receives input; it does not own the capture lifecycle.

`src-tauri/src/main.rs` is the composition root. It registers state, runs setup in
order, and registers commands. Command implementations live in domain adapters
such as `capture_commands.rs`, `recordings.rs`, `offline.rs`, and `pets.rs`.

Commands that can wait on capture state, read/write files, parse recordings, or
build reports use `background::run` or `background::capture`. An `async fn` alone
does not move CPU or synchronous I/O to another thread. Short native window
operations may stay in their window adapters. Never hold a Rust mutex across an
`.await`.

The pet radar, Timers, Explore and the character profile share one lifecycle,
`game_window::Surface`: request and ready flags, create-once with rollback, the focus
gate, the click-through lock with rollback, saved geometry, a capped error list, and a
close that only hides. Each window module keeps its commands, payloads and own rules,
and states its differences in a `Spec`; do not copy the lifecycle into a new window
module. Tauri and Win32 sit behind `game_window::Host`, with two adapters:
`game_window_host::TauriHost` and the in-memory one in the module's tests, which check
the order of native calls and every rollback without an `AppHandle`. A window's own
state (`Policy`, such as the profile's selection, hide-names setting and lease) lives
under the same mutex as its lifecycle, and no lock is held across a `Host` call.
`game_window_host` also owns the builder chain and the locked-window click-through
toggle used by every in-game window, including the meter, menu, trackers, details and
alert popup, which keep their own lifecycles. `overlay.rs` still owns the focus state
and calls each window's focus pass in a fixed order.

Every in-game overlay except the top menu also steps aside while the game shows one of its
own windows (Esc menu, inventory, market and the windows opened from them): the meter, its
damage details, the tracker surface, the pet radar, Timers, Explore, the character profile
and the alert popup's reminders.
`focus::GameUiReader` reads this from the system cursor, which AION hides while playing
and shows over its windows, with `GetCursorInfo`, `MonitorFromWindow`/`MonitorFromPoint`
and `GetAsyncKeyState` while a game window is in front and the cursor is on its monitor;
nothing is sent to or opened in the game. Closing a window opened from the menu leaves the
menu and its cursor up, so the meter returns only once play resumes. A shown cursor counts
only after the game was seen hiding it for half a second in that process, so login and
character screens never do. A shown cursor with Alt held is not a game window, and a held
mouse button keeps the last state. An administrator game hides its keys from a companion
that is not one too, so there Alt over play reads as a game window and hides the meter
until Alt is released.
`focus::MenuSettle` waits 100 ms before the overlays follow, and `overlay.rs` then runs every
window's focus pass at once. `focus::GameMenu` numbers each opening, and a window's
`focus::MenuPass` keeps it up over the opening during which the user asked for it (the top
menu, tray, a hotkey or another control), until play resumes; the next opening hides it
again. Showing the meter keeps its damage details up too, as before; every other window's
pass is its own. Stepping aside never changes a request or a saved choice: statuses report
a window stepping aside as not requested, with `game_menu` set, so toggles show it rather
than hide it, and the request returns once play resumes. `trackers_requested` stays the
request itself, because the meter lists trackers in place while the surface is off;
`trackers_menu_hidden` reports the surface stepping aside. Arranging trackers never steps
aside (dragging bars needs the cursor a game window shows), and arranging or Done over a
game window keeps the surface up until play resumes. The profile steps aside like a focus
loss: a profile holding the foreground already keeps the game from reporting its windows,
and a hide gives back only a foreground it still holds. The alert popup treats an open game
window like being outside the game: reminders are held back but expire on time, while
maintenance completion (and Dev test previews) still show. Sounds play natively and are
never held back.

"Interact with overlays" (`interaction.rs`, the shared `interact_overlays` shortcut) is
the deliberate way to the cursor. While AION or one of our overlays is in front, a press
sets `Visibility::interaction`, so `Visibility::menu()` stops every pass from hiding
(`GameMenu::hides`) and requested windows show at once. The alert popup reads the raw
`GameMenu::open`. The Companion bar or a visible overlay takes the foreground using the
profile's `SetForegroundWindow` helper. The next focus tick releases any remaining
`ClipCursor` confinement once. A refusal turns the mode off (`interact_denied`). A second
press, Back to game (`overlay_interact_end`) or clearing the shortcut returns the foreground
to the original AION window while an overlay still owns it. Switching away from the overlays
ends the mode. Closing the profile during interaction can pass the foreground to another panel.
Settings saved before the shortcut existed get Ctrl+Shift+F10 unless another binding
already uses it (`offline/settings.rs`).

`LiveCapture` has distinct locks with these responsibilities:

- `worker`: start/stop ownership and joining the capture thread.
- `shared`: mutable capture observations and application models.
- `report_cache`: one polling report computation at a time, including requests
  from different WebViews. Capture never acquires this lock.
- `settings_transaction`: serializes preferences, tracker positions, compact-mode
  shortcuts, and settings side effects. Capture never acquires this lock.
- Pet and alert models have independent `Arc<Mutex<_>>` owners. Clone the owner
  under `shared`, release `shared`, and only then wait for that owner. Alert
  observations transfer as owned batches after each packet; delivery claims can
  wait for persistence without locking capture state.
- `Storage.dispatch` orders encounter/library transactions. Acquire it before
  capture state. `storage_api.rs` releases capture state for every writer wait.

Acquire `worker`, `report_cache`, or `settings_transaction` **before** `shared`
when both are needed. Never acquire those outer locks while holding `shared`, and
never nest report work inside a settings side-effect callback. A settings callback
may apply native configuration but must not reenter a settings mutation.

`offline_configure_with` validates a patch, applies the native side effect, and
persists the result as one transaction. If persistence fails, it restores the
previous native configuration. The callback runs without the capture mutex.
This keeps Tauri out of the application crate while preserving shortcut rollback.
Saved settings remain authoritative; errors must stay visible to the caller.

## Reports and replay

`offline_api.rs` prepares owned report inputs under the capture lock.
`reports.rs` executes them after that lock is released. Saved-report requests
carry a validated local path and an immutable catalogue reference; file reads,
aggregation, and report JSON construction happen outside capture state.

Live polling keeps its own event snapshot. The first poll copies the available
events; later polls copy only the appended suffix and refresh encounter metadata.
Merging that suffix, aggregating, and constructing JSON happen outside `shared`.
The snapshot adds a second in-memory event history, bounded by the existing event
limit. Explicit live inspection still takes a complete snapshot once.

The live encounter is an `EncounterLog` (`offline/encounter_log.rs`). It owns the
events, the metadata, the clock origin and two versions, and is the only code that can
change any of them:

- `stream` names one append-only event history. Appending keeps it; reset, replace and
  trim take a new one, and so does every new or copied log. A reader holding the first
  events of a stream holds a prefix of that log.
- `revision` changes when something a report shows changes without an appended event:
  any metadata edit, the end of the encounter, or `touch()` for inputs owned elsewhere
  (entity observations, the catalogue).

The report cache refreshes time-based values in active fights after 50 ms, matching
the fastest meter setting. Empty and completed fights reuse the cache until the report
key changes. Versions are unique in the process, so a startup replay needs no version
carry-over. Code that changes the catalogue must call `replace_catalogue`.

The log version, shown end reason and filters make up the report cache key. The cache
has a short freshness limit for time-based values.
Do not use the cache as durable state. A saved/inspected encounter request must
never fall back to another encounter when the requested one is unavailable.

`offline_live_status` returns aggregates with `detail_level: "summary"`, the total
`event_count`, empty event/buff arrays, and at most two recent HP endpoints per
target to preserve the meter's kill-time estimate. It skips constructing full
detail arrays in core. `offline_status` retains the bounded full report (latest 25,000
events); that JSON is built lazily once per cached version, reusing the summary's
aggregates rather than recalculating them. Both use the same
aggregation and snapshot. Full queries never reuse empty summary arrays as detail.
Explicit inspection and saved reports preserve the complete encounter.
Frontend services and normalizers distinguish summary/full reports. Meters,
trackers and workspace tabs without analysis poll summaries; visible live analysis
requests full detail. Mutation replies select the current polling detail level.

Meter aggregates count all outgoing targets by default. `target_mode` can select
boss/training-dummy targets when present, falling back to all targets otherwise.
Live reports include that selection in the report cache key; discovering a boss
or changing scope re-aggregates the existing event prefix. Saved and inspected
meter reports pass the corresponding `bossOnly` flag. Player totals, DPS and
skills use the same filter; raw target observations and events remain complete.

Temporary spell NPCs can acquire a player owner from an unambiguous matching
Sorcerer cast variant immediately preceding their spawn, or an observed spell
release feedback record. Cast/spawn evidence is bounded and expires; ambiguous
casters remain unresolved. Explicit ownership wins, and reused NPC IDs clear
ownership. Ordinary monster attacks never establish a spell owner.

Live encounters and the fallback meter start only on positive outgoing damage
from the observed local player or group. Other players' damage is admitted only
on targets that group has engaged during the current pull; unrelated nearby fights
cannot start a pull or replace a completed result. Unidentified sources wait for
identity evidence rather than being assumed to belong to the local group.
The group's first hit on an identified boss closes any preceding ordinary
encounter at its last combat time (`boss_pull`) and starts a separate boss log
and report stream. This applies even without an idle gap, so path combat cannot
lengthen the boss's DPS denominator, elapsed clock or rage countdown. Saving the
preceding encounter still follows `auto_save`. Another boss target during an
existing boss encounter retains the clock for phase transitions.
An observed boss kill freezes report duration and rolling DPS immediately at the
confirmed death observation, including during the internal phase-transition grace period.
Add damage, incoming hits from adds and healing cannot extend that final duration.
Reports expose `end_reason: "kill"` during that grace; damage to another living boss
resumes the same encounter. Storage still waits for the phase decision before
finalizing the log. Spawned NPC/summon entities cannot become ranked actors;
confirmed summon ownership is resolved to the player by the decoder.
Within an observed dungeon, the observed group also bounds player rankings in
both report and fallback meters, even when a trap's spawn/owner record is missing.
Unbound damage stays in the native log; ownership is never inferred from class
or skill alone. Recovery healing and delayed hits on dead targets leave completed
boss results selected until damage to a living or newly spawned target starts a pull.
The versioned native recording and log formats stay unchanged by these execution
details.

Replay uses a separate `recordings::Session`. It stores `Arc<Recording>` behind a
short mutex: taking a snapshot shares immutable data, and replacing a replay swaps
the pointer. Parsing, snapshot computation, JSON writing, and large clones happen
outside that mutex. Live capture and replay cannot replace each other's state.

## Storage and lifecycle

JSON documents are the current storage format. The log index is derived from log
files and can be rebuilt. Active encounter checkpoints support crash recovery.
Alert claims, pet collections, and window preferences have
their own state owners and persistence rules. See [development](DEVELOPMENT.md)
for the independent Stable/Dev data folders.

Closing a window with X or Alt+F4 hides it while the tray and capture keep running.
The tray's Workspace action restores the workspace. Tray check marks show the
requested overlays, not focus-gated visibility (a meter or tracker surface stepping aside for
a game window, `focus::Visibility`, reads as not requested until it is shown again); each
visibility pass reconciles them, whichever path changed the intent. Explicit Quit from the app or
tray and update handoff share the save-and-quit transaction. Run it on a blocking
worker: it joins capture, saves collected results, flushes positions, and then
exits. A save failure cancels
quit and attempts to resume capture. Do not replace that transaction with a direct
process kill or rely on destructors as the only save mechanism.
Windows launchers reuse a recognized running companion across versions and
channels. They never signal quit or send `WM_CLOSE` to switch builds. Native Dev
preparation refuses an active session; Rust file watching is disabled to prevent
automatic capture restarts during coding. The process-specific legacy quit event
remains available for older launchers, but current launchers never send it.

`storage.rs` owns runtime library, settings, pet and alert file writes on one
thread. Its acknowledged request queue holds at most four requests; callers wait
outside capture state. Three replaceable checkpoint mailboxes retain only the
latest active encounter, pet state and alert observation snapshot. JSON encoding,
file syncing and atomic replacement happen on the writer. Windows replacement
retains the write-through policy; no persisted schema changed.

Completed encounter/library batches are prepared under capture state and retained
until acknowledged. `storage_api.rs` drains them before the next mutation or
packet; a failed batch remains at the front for retry. Reset/clear cannot publish
an empty active checkpoint before the completed save succeeds. This intentionally
applies backpressure at encounter boundaries on slow storage; it does not promise
unlimited ingestion through a stalled disk. Capture state remains accessible.
The producer drains after each packet, and user library mutations enter through
the dispatch gate; do not introduce producers that accumulate an unbounded outbox.

Checkpoint failures remain visible and retry on a newer snapshot or explicit
flush. An acknowledged snapshot supersedes older pending/failed checkpoints;
failure preserves a superseded checkpoint for retry. Alert delivery still requires
a confirmed claim save before notification. `stop()` flushes observations, pending
encounters, pet state and checkpoints before save-and-quit may continue. Startup
recovery happens synchronously before capture starts. It preserves an already
finished save when the active checkpoint is stale,
and prefers a newer unfinished manual save. Unreadable collisions are preserved
and reported. Periodic full checkpoint snapshots still copy events under capture
state; reducing that copy and stronger
corrupt-file validation remain documented follow-ups in the architecture review.

## Extending the app

Start with the state owner. Put protocol evidence and deterministic calculations
in core; put durable feature rules and capture integration in the application
crate; expose them through a small Tauri adapter. Add the frontend service and
normalizer, then the hook/controller, then pass data and callbacks into views.
Avoid making a component authoritative for settings shown by several windows.

Keep IPC names and native file schemas compatible during internal refactors.
Introduce explicit schema migrations before changing durable formats. Prefer
small typed Rust request/response structs for new commands; avoid extending
unvalidated JSON payloads merely because older commands use them.

`live_status` and `group_status` are typed in `crates/companion-capture/src/live_status.rs`
and `group_status.rs`; each file is the whole contract. `fixtures/contracts/*.json` holds
one synthetic payload each. The capture crate's `contract_fixtures` test fails when a
payload stops serialising to its fixture. Change a payload by editing its struct,
rewriting the fixture with
`UPDATE_CONTRACT_FIXTURES=1 bash dev.sh exec -- cargo test --locked -p companion-capture contract_fixtures`,
and updating the normalizer in the same change.

The frontend reads both payloads only through `lib/liveStatusNormalize` and
`lib/groupStatusNormalize`, which `services/companion` applies to `live_status`,
`live_reset`, `live_configure` and `group_status`. Their tests and the dev mock read the
same `fixtures/contracts` files: the normalizer must return each fixture unchanged, and
every mock reply must have the fixture's keys at every level. A renamed or added native
field therefore fails a frontend test until `types/companion.ts` and the normalizer
follow. Keys outside the contract, such as the development build's `protocol_diagnostic`,
are dropped. Tests build these payloads with `test/companionStatus`.

Settings and catalogue validation are pure functions in `offline/settings.rs`. A new
`Offline` field must be placed in the startup replay's field list as carried or
replayed; the compiler enforces it.

Use regression tests for observable guarantees: old reads cannot replace newer
actions, unsupported observations remain unknown, report totals do not change,
resets discard old snapshots, write failures preserve prior state, and shutdown
does not acknowledge success before saving. See [contributing](../CONTRIBUTING.md)
for the commands and review requirements.
