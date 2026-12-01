//! Overlay visibility intent is independent from the foreground application's focus.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Target {
    Game,
    Overlay,
    Other,
}

/// Focus-gated panels: DPS meter (which also shows the party room), top menu and damage details.
pub const PANELS: usize = 3;
/// The panels an open game window (menu, inventory, market) hides: the meter and its damage
/// details. The top menu stays, and its meter button brings them back.
const MENU_HIDES: [bool; PANELS] = [true, false, true];

/// The game's own windows as every in-game overlay steps aside for them: whether one is open
/// (settled by `MenuSettle`) and which opening it is, so a show made over one opening never
/// carries over to the next.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct GameMenu {
    open: bool,
    /// Counts the openings; the one in progress while `open`.
    session: u64,
    /// The user is interacting with the overlays (`interaction`): nothing steps aside.
    interacting: bool,
}
impl GameMenu {
    /// A game window is open. Alerts hold game reminders back over it in any mode.
    pub fn open(self) -> bool {
        self.open
    }
    /// Whether the in-game overlays step aside now: a game window is open and the user is
    /// not interacting with the overlays.
    pub fn hides(self) -> bool {
        self.open && !self.interacting
    }
    /// The game opened or closed its windows. Returns whether anything changed.
    pub fn set(&mut self, open: bool) -> bool {
        if open == self.open {
            return false;
        }
        if open {
            self.session += 1;
        }
        self.open = open;
        true
    }
}

/// One overlay's exemption from stepping aside: the user asked for it while a game window
/// was open, so it stays over that window until the game returns to play. The request itself
/// is kept apart, so stepping aside never changes what the user asked for.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct MenuPass(Option<u64>);
impl MenuPass {
    /// The user asked for the overlay now: over an open game window it stays up until play.
    pub fn grant(&mut self, menu: GameMenu) {
        if menu.open {
            self.0 = Some(menu.session);
        }
    }
    /// Whether the overlay steps aside for the game's windows now.
    pub fn hides(self, menu: GameMenu) -> bool {
        menu.hides() && self.0 != Some(menu.session)
    }
}

#[derive(Default)]
pub struct Visibility {
    pub requested: [bool; PANELS],
    pub active: bool,
    pub game_focused: bool,
    /// The game shows one of its own windows (`GameUiReader`), so the overlays step aside.
    pub menu: GameMenu,
    /// The meter or its details were asked for while that window was open: both stay until
    /// the game returns to play.
    meter_pass: MenuPass,
    /// The same for the tracker surface, whose request `overlay` keeps.
    trackers_pass: MenuPass,
    /// "Interact with overlays": while on, nothing steps aside for a game window.
    pub interaction: crate::interaction::Interaction,
}
impl Visibility {
    /// The game's windows as the overlays step aside for them, with the interaction mode.
    pub fn menu(&self) -> GameMenu {
        GameMenu {
            interacting: self.interaction.active(),
            ..self.menu
        }
    }
    /// The user wants this panel: requested, and not stepping aside for a game window.
    pub fn wanted(&self, index: usize) -> bool {
        self.requested[index] && !(MENU_HIDES[index] && self.meter_pass.hides(self.menu()))
    }
    /// A panel was asked for or dismissed. Asking for the meter or its details over an open
    /// game window shows them anyway, until the game returns to play.
    pub fn request(&mut self, index: usize, visible: bool) {
        self.requested[index] = visible;
        if visible && MENU_HIDES[index] {
            self.meter_pass.grant(self.menu);
        }
    }
    /// The tracker surface was asked for: over an open game window it shows anyway, until
    /// the game returns to play.
    pub fn request_trackers(&mut self) {
        self.trackers_pass.grant(self.menu);
    }
    /// Whether the requested tracker surface steps aside for a game window now. Arranging
    /// never does: it is how bars are dragged, which needs the cursor a game window shows.
    pub fn trackers_hidden(&self, editing: bool) -> bool {
        !editing && self.trackers_pass.hides(self.menu())
    }
    /// The game opened or closed its own windows. Returns whether anything changed.
    pub fn set_game_menu(&mut self, open: bool) -> bool {
        self.menu.set(open)
    }
    pub fn observe(&mut self, target: Target) -> bool {
        let previous = (self.active, self.game_focused);
        self.game_focused = target == Target::Game;
        self.active = match target {
            Target::Game => true,
            // Preserve interaction with our own overlay after clicking it over the game.
            Target::Overlay => self.active,
            Target::Other => false,
        };
        previous != (self.active, self.game_focused)
    }
    pub fn visible(&self, index: usize) -> bool {
        self.active && self.wanted(index)
    }
}

/// What the game's own interface is doing, read from its mouse cursor.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum GameUi {
    /// Nothing is known yet, or the cursor cannot tell (see `GameUiReader`).
    #[default]
    Unknown,
    /// Playing: the game hides the cursor while the camera follows the mouse.
    Play,
    /// One of the game's windows is open: it shows the cursor to point at it.
    Menu,
}

/// One reading taken while a game window is the foreground window and the cursor is on its
/// monitor.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CursorReading {
    /// The game process in front.
    pub process: u32,
    /// The system cursor is shown (`CURSOR_SHOWING` with a cursor set).
    pub cursor_shown: bool,
    /// Alt is held down, as `GetAsyncKeyState` reports it.
    pub alt: bool,
    /// A mouse button is held down, as `GetAsyncKeyState` reports it.
    pub button: bool,
}

/// The game counts as hiding its cursor for play once it stayed hidden this long.
const PLAY_HIDES_CURSOR: std::time::Duration = std::time::Duration::from_millis(500);

/// Tells the game's play from its open windows (Esc menu, inventory, market and the windows
/// opened from them) by the cursor: the game hides it while playing and shows it over its
/// windows, however they are opened, closed or nested. Closing a window opened from the menu
/// leaves the menu, and the cursor, on screen, so the meter stays hidden until play resumes.
///
/// - A shown cursor means a game window only once the cursor stayed hidden for
///   `PLAY_HIDES_CURSOR` in this process, so login and character screens, which keep the
///   cursor, never count.
/// - Alt frees the cursor over play, so a shown cursor with Alt held is not a game window.
/// - A held mouse button may drag or change the cursor, so it keeps the last state.
///
/// An administrator game hides its keys from a companion that is not one too
/// (`GetAsyncKeyState` reads zero): there Alt over play reads as a game window and hides the
/// meter until Alt is released and the cursor hidden again.
#[derive(Default)]
pub struct GameUiReader {
    process: u32,
    hidden_since: Option<std::time::Instant>,
    hides_cursor: bool,
    ui: GameUi,
}
impl GameUiReader {
    /// The state after `reading` at `now`. With no reading (the game is not in front, or the
    /// cursor is on another monitor) the last state stays: its windows are still open.
    pub fn read(&mut self, reading: Option<CursorReading>, now: std::time::Instant) -> GameUi {
        let Some(reading) = reading else {
            return self.ui;
        };
        if reading.process != self.process {
            *self = Self {
                process: reading.process,
                ..Self::default()
            };
        }
        if reading.button {
            self.hidden_since = None;
            return self.ui;
        }
        if reading.cursor_shown {
            self.hidden_since = None;
            if reading.alt {
                return self.ui;
            }
            self.ui = if self.hides_cursor {
                GameUi::Menu
            } else {
                GameUi::Unknown
            };
        } else {
            let since = *self.hidden_since.get_or_insert(now);
            if now.duration_since(since) >= PLAY_HIDES_CURSOR {
                self.hides_cursor = true;
            }
            self.ui = GameUi::Play;
        }
        self.ui
    }
}

/// How long a new game state must hold before the meter follows it, so a cursor flicker
/// while a window opens or closes does not flash the meter.
const UI_SETTLES: std::time::Duration = std::time::Duration::from_millis(100);

/// Whether a game window is open, settled over `UI_SETTLES`.
#[derive(Default)]
pub struct MenuSettle {
    open: bool,
    pending: Option<(bool, std::time::Instant)>,
}
impl MenuSettle {
    /// The settled value when `ui` at `now` changes it, otherwise none.
    pub fn next(&mut self, ui: GameUi, now: std::time::Instant) -> Option<bool> {
        let open = ui == GameUi::Menu;
        if open == self.open {
            self.pending = None;
            return None;
        }
        let since = match self.pending {
            Some((value, since)) if value == open => since,
            _ => {
                self.pending = Some((open, now));
                now
            }
        };
        if now.duration_since(since) < UI_SETTLES {
            return None;
        }
        self.open = open;
        self.pending = None;
        Some(open)
    }
}

/// The cursor, Alt and mouse buttons while a window of a game process is the foreground
/// window and the cursor is on that window's monitor; none otherwise. Only reads state
/// Windows reports to every process: nothing is sent to, hooked into or opened in the game.
#[cfg(windows)]
pub fn cursor_reading(game_ids: &[u32]) -> Option<CursorReading> {
    use windows_sys::Win32::{
        Graphics::Gdi::{MonitorFromPoint, MonitorFromWindow, MONITOR_DEFAULTTONULL},
        UI::{
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_MENU, VK_RBUTTON,
            },
            WindowsAndMessaging::{
                GetCursorInfo, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, CURSORINFO,
                CURSOR_SHOWING,
            },
        },
    };
    let foreground = unsafe { GetForegroundWindow() };
    if foreground.is_null() || unsafe { IsIconic(foreground) } != 0 {
        return None;
    }
    let mut process = 0;
    unsafe {
        GetWindowThreadProcessId(foreground, &mut process);
    }
    if !game_ids.contains(&process) {
        return None;
    }
    let mut info = CURSORINFO {
        cbSize: std::mem::size_of::<CURSORINFO>() as u32,
        ..unsafe { std::mem::zeroed() }
    };
    if unsafe { GetCursorInfo(&mut info) } == 0 {
        return None;
    }
    // A cursor on another monitor is not pointing at the game.
    let game_monitor = unsafe { MonitorFromWindow(foreground, MONITOR_DEFAULTTONULL) };
    if game_monitor.is_null()
        || unsafe { MonitorFromPoint(info.ptScreenPos, MONITOR_DEFAULTTONULL) } != game_monitor
    {
        return None;
    }
    let down = |key: u16| (unsafe { GetAsyncKeyState(i32::from(key)) } as u16 & 0x8000) != 0;
    Some(CursorReading {
        process,
        cursor_shown: info.flags & CURSOR_SHOWING != 0 && !info.hCursor.is_null(),
        alt: down(VK_MENU),
        button: [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON].into_iter().any(down),
    })
}
#[cfg(not(windows))]
pub fn cursor_reading(_: &[u32]) -> Option<CursorReading> {
    None
}

#[cfg(windows)]
pub fn game_process_ids() -> Vec<u32> {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, INVALID_HANDLE_VALUE},
        System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        },
    };
    let mut ids = Vec::new();
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snapshot == INVALID_HANDLE_VALUE {
        return ids;
    }
    let mut row = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    unsafe {
        let mut exists = Process32FirstW(snapshot, &mut row);
        while exists != 0 {
            let end = row
                .szExeFile
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(row.szExeFile.len());
            if String::from_utf16_lossy(&row.szExeFile[..end]).eq_ignore_ascii_case("AION2.exe") {
                ids.push(row.th32ProcessID);
            }
            exists = Process32NextW(snapshot, &mut row);
        }
        CloseHandle(snapshot);
    }
    ids
}

#[cfg(windows)]
pub fn foreground_target(game_ids: &[u32], overlay_handles: &[isize]) -> Target {
    use windows_sys::Win32::{
        Foundation::{HWND, LPARAM},
        UI::WindowsAndMessaging::{
            EnumWindows, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
        },
    };
    let foreground = unsafe { GetForegroundWindow() };
    if foreground.is_null() {
        return Target::Other;
    }
    let mut pid = 0;
    unsafe {
        GetWindowThreadProcessId(foreground, &mut pid);
    }
    if game_ids.contains(&pid) && unsafe { IsIconic(foreground) } == 0 {
        return Target::Game;
    }
    if pid != std::process::id() || !overlay_handles.contains(&(foreground as isize)) {
        return Target::Other;
    }
    struct Search<'a> {
        ids: &'a [u32],
        visible: bool,
    }
    unsafe extern "system" fn visit(hwnd: HWND, data: LPARAM) -> i32 {
        let search = unsafe { &mut *(data as *mut Search<'_>) };
        let mut pid = 0;
        unsafe {
            GetWindowThreadProcessId(hwnd, &mut pid);
        }
        if search.ids.contains(&pid)
            && unsafe { IsWindowVisible(hwnd) } != 0
            && unsafe { IsIconic(hwnd) } == 0
        {
            search.visible = true;
            return 0;
        }
        1
    }
    let mut search = Search {
        ids: game_ids,
        visible: false,
    };
    unsafe {
        EnumWindows(Some(visit), &mut search as *mut Search<'_> as LPARAM);
    }
    if search.visible {
        Target::Overlay
    } else {
        Target::Other
    }
}

#[cfg(not(windows))]
pub fn game_process_ids() -> Vec<u32> {
    Vec::new()
}
#[cfg(not(windows))]
pub fn foreground_target(_: &[u32], _: &[isize]) -> Target {
    Target::Other
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn switching_apps_hides_and_restores_only_requested_panels() {
        let mut state = Visibility {
            requested: [false, true, true],
            ..Default::default()
        };
        assert!(!state.visible(1));
        state.observe(Target::Game);
        assert!(!state.visible(0));
        assert!(state.visible(1));
        assert!(state.visible(2));
        state.observe(Target::Other);
        assert!((0..PANELS).all(|i| !state.visible(i)));
        assert_eq!(state.requested, [false, true, true]);
        state.observe(Target::Game);
        assert!(!state.visible(0));
        assert!(state.visible(2));
    }
    fn ms(start: std::time::Instant, ms: u64) -> std::time::Instant {
        start + std::time::Duration::from_millis(ms)
    }
    fn reading(process: u32, cursor_shown: bool, alt: bool, button: bool) -> Option<CursorReading> {
        Some(CursorReading {
            process,
            cursor_shown,
            alt,
            button,
        })
    }
    fn play(process: u32) -> Option<CursorReading> {
        reading(process, false, false, false)
    }
    fn window(process: u32) -> Option<CursorReading> {
        reading(process, true, false, false)
    }
    /// Alt held, which shows the cursor.
    fn alt(process: u32) -> Option<CursorReading> {
        reading(process, true, true, false)
    }
    /// A mouse button held, with the cursor shown or hidden.
    fn drag(process: u32, cursor_shown: bool) -> Option<CursorReading> {
        reading(process, cursor_shown, false, true)
    }
    /// A reader that has seen this game hide its cursor for play.
    fn proven(start: std::time::Instant) -> GameUiReader {
        let mut reader = GameUiReader::default();
        reader.read(play(7), start);
        assert_eq!(reader.read(play(7), ms(start, 500)), GameUi::Play);
        reader
    }
    #[test]
    fn inventory_opens_as_a_game_window_without_any_key_or_button_seen_first() {
        // Play with no input sampled at all, then I opens the inventory.
        let start = std::time::Instant::now();
        let mut reader = GameUiReader::default();
        let mut settle = MenuSettle::default();
        for t in (0..=500).step_by(25) {
            let ui = reader.read(play(7), ms(start, t));
            assert_eq!(ui, GameUi::Play);
            assert_eq!(settle.next(ui, ms(start, t)), None);
        }
        assert_eq!(reader.read(window(7), ms(start, 525)), GameUi::Menu);
        assert_eq!(settle.next(GameUi::Menu, ms(start, 525)), None);
        assert_eq!(reader.read(window(7), ms(start, 625)), GameUi::Menu);
        assert_eq!(settle.next(GameUi::Menu, ms(start, 625)), Some(true));
        // Closing it hides the cursor again: the meter comes back after the same wait.
        assert_eq!(reader.read(play(7), ms(start, 650)), GameUi::Play);
        assert_eq!(settle.next(GameUi::Play, ms(start, 650)), None);
        assert_eq!(settle.next(GameUi::Play, ms(start, 750)), Some(false));
    }
    #[test]
    fn nested_game_windows_keep_the_meter_away_until_play_resumes() {
        let start = std::time::Instant::now();
        let mut reader = proven(start);
        // Esc opens the menu, the market opens from it, and Esc closes the market: the menu
        // is still open, with its cursor, so the state stays Menu throughout.
        for t in [700, 1_000, 1_500, 2_000] {
            assert_eq!(reader.read(window(7), ms(start, t)), GameUi::Menu);
        }
        // Closing the menu hides the cursor: play resumes.
        assert_eq!(reader.read(play(7), ms(start, 2_100)), GameUi::Play);
        // Inventory (I) is a game window like any other.
        assert_eq!(reader.read(window(7), ms(start, 2_500)), GameUi::Menu);
    }
    #[test]
    fn alt_over_play_is_not_a_game_window() {
        let start = std::time::Instant::now();
        let mut reader = proven(start);
        // Alt frees the cursor over play: still playing, the meter stays.
        assert_eq!(reader.read(alt(7), ms(start, 700)), GameUi::Play);
        assert_eq!(reader.read(alt(7), ms(start, 1_500)), GameUi::Play);
        assert_eq!(reader.read(play(7), ms(start, 1_525)), GameUi::Play);
        // Alt pressed over an open game window keeps it open.
        assert_eq!(reader.read(window(7), ms(start, 1_600)), GameUi::Menu);
        assert_eq!(reader.read(alt(7), ms(start, 1_700)), GameUi::Menu);
        // Alt hides nothing on its own: released over play, the next shown cursor is a window.
        assert_eq!(reader.read(play(7), ms(start, 1_800)), GameUi::Play);
        assert_eq!(reader.read(window(7), ms(start, 1_900)), GameUi::Menu);
    }
    #[test]
    fn a_held_mouse_button_keeps_the_last_state() {
        let start = std::time::Instant::now();
        let mut reader = proven(start);
        // Dragging in a game window, even one that hides the cursor while dragging.
        assert_eq!(reader.read(window(7), ms(start, 600)), GameUi::Menu);
        assert_eq!(reader.read(drag(7, false), ms(start, 700)), GameUi::Menu);
        assert_eq!(reader.read(drag(7, true), ms(start, 800)), GameUi::Menu);
        // Turning the camera over play with a button that shows the cursor.
        assert_eq!(reader.read(play(7), ms(start, 900)), GameUi::Play);
        assert_eq!(reader.read(drag(7, true), ms(start, 1_000)), GameUi::Play);
        assert_eq!(
            reader.read(reading(7, true, true, true), ms(start, 1_100)),
            GameUi::Play
        );
    }
    #[test]
    fn a_shown_cursor_means_nothing_until_the_game_is_seen_hiding_it() {
        let start = std::time::Instant::now();
        // Login and character screens keep the cursor: never a menu.
        let mut reader = GameUiReader::default();
        assert_eq!(reader.read(window(7), start), GameUi::Unknown);
        assert_eq!(reader.read(window(7), ms(start, 5_000)), GameUi::Unknown);
        // A brief hide is not proof the game plays with a hidden cursor.
        reader.read(play(7), ms(start, 5_010));
        reader.read(play(7), ms(start, 5_300));
        assert_eq!(reader.read(window(7), ms(start, 5_325)), GameUi::Unknown);
        // Nor is a hide that a held button interrupts.
        reader.read(play(7), ms(start, 6_000));
        reader.read(drag(7, false), ms(start, 6_300));
        reader.read(play(7), ms(start, 6_400));
        assert_eq!(reader.read(window(7), ms(start, 6_700)), GameUi::Unknown);
        // A new game process starts over.
        let mut reader = proven(start);
        assert_eq!(reader.read(window(8), ms(start, 700)), GameUi::Unknown);
    }
    #[test]
    fn another_app_in_front_keeps_the_game_state() {
        let start = std::time::Instant::now();
        let mut reader = proven(start);
        assert_eq!(reader.read(window(7), ms(start, 700)), GameUi::Menu);
        assert_eq!(reader.read(None, ms(start, 800)), GameUi::Menu);
        assert_eq!(reader.read(window(7), ms(start, 900)), GameUi::Menu);
    }
    #[test]
    fn the_menu_state_settles_before_the_meter_follows_it() {
        let start = std::time::Instant::now();
        let mut settle = MenuSettle::default();
        assert_eq!(settle.next(GameUi::Play, start), None);
        // A flicker shorter than the settle time changes nothing.
        assert_eq!(settle.next(GameUi::Menu, ms(start, 25)), None);
        assert_eq!(settle.next(GameUi::Play, ms(start, 50)), None);
        assert_eq!(settle.next(GameUi::Menu, ms(start, 75)), None);
        assert_eq!(settle.next(GameUi::Menu, ms(start, 150)), None);
        assert_eq!(settle.next(GameUi::Menu, ms(start, 175)), Some(true));
        assert_eq!(settle.next(GameUi::Menu, ms(start, 400)), None);
        // Unknown is not a game window.
        assert_eq!(settle.next(GameUi::Unknown, ms(start, 425)), None);
        assert_eq!(settle.next(GameUi::Unknown, ms(start, 525)), Some(false));
    }
    #[test]
    fn a_game_window_hides_the_meter_and_details_but_keeps_every_request() {
        let mut state = Visibility {
            requested: [true, true, true],
            ..Default::default()
        };
        state.observe(Target::Game);
        assert!(state.set_game_menu(true));
        assert_eq!(
            [state.visible(0), state.visible(1), state.visible(2)],
            [false, true, false]
        );
        assert_eq!(state.requested, [true, true, true]);
        assert!(!state.wanted(0));
        // Back to play: everything the user asked for returns.
        assert!(state.set_game_menu(false));
        assert!((0..PANELS).all(|i| state.visible(i)));
        // A meter the user closed stays closed after the game window too.
        state.request(0, false);
        state.set_game_menu(true);
        state.set_game_menu(false);
        assert!(!state.visible(0));
    }
    #[test]
    fn asking_for_the_meter_over_a_game_window_shows_it_until_play_resumes() {
        let mut state = Visibility {
            requested: [true, true, false],
            ..Default::default()
        };
        state.observe(Target::Game);
        state.set_game_menu(true);
        // Asking for the top menu changes nothing; asking for the meter shows it.
        state.request(1, true);
        assert!(!state.visible(0));
        state.request(0, true);
        assert!(state.visible(0));
        assert!(!state.set_game_menu(true));
        assert!(state.visible(0));
        // The next game window hides it again.
        state.set_game_menu(false);
        state.set_game_menu(true);
        assert!(!state.visible(0));
    }
    #[test]
    fn a_show_over_a_game_window_lasts_only_for_that_window() {
        let mut menu = GameMenu::default();
        let mut pass = MenuPass::default();
        // Asked for during play: nothing to exempt from.
        pass.grant(menu);
        assert!(!pass.hides(menu));
        assert!(menu.set(true));
        assert!(pass.hides(menu));
        pass.grant(menu);
        assert!(!pass.hides(menu));
        // Settling the same state again changes nothing and keeps the pass.
        assert!(!menu.set(true));
        assert!(!pass.hides(menu));
        // Play resumes and the next game window opens, however quickly: hidden again, even
        // when nobody saw the game in play in between.
        assert!(menu.set(false));
        assert!(!pass.hides(menu));
        assert!(menu.set(true));
        assert!(pass.hides(menu));
        // Another overlay's pass is its own.
        let other = MenuPass::default();
        pass.grant(menu);
        assert!(other.hides(menu) && !pass.hides(menu));
    }
    #[test]
    fn trackers_step_aside_unless_shown_over_the_window_or_arranged() {
        let mut state = Visibility::default();
        state.observe(Target::Game);
        assert!(!state.trackers_hidden(false));
        state.set_game_menu(true);
        assert!(state.trackers_hidden(false));
        // Arranging needs the cursor the game window shows: it never steps aside.
        assert!(!state.trackers_hidden(true));
        // The meter's own show does not bring the trackers back, nor the reverse.
        state.requested[0] = true;
        state.request(0, true);
        assert!(state.visible(0) && state.trackers_hidden(false));
        state.set_game_menu(false);
        state.set_game_menu(true);
        state.request_trackers();
        assert!(!state.trackers_hidden(false) && !state.visible(0));
        // Back to play and into the next window: hidden again.
        state.set_game_menu(false);
        assert!(!state.trackers_hidden(false));
        state.set_game_menu(true);
        assert!(state.trackers_hidden(false));
    }
    #[test]
    fn overlay_interactions_preserve_game_context_but_cannot_start_it() {
        let mut state = Visibility {
            requested: [true, true, true],
            ..Default::default()
        };
        state.observe(Target::Overlay);
        assert!(!state.active);
        state.observe(Target::Game);
        state.observe(Target::Overlay);
        assert!(state.active);
        assert!(!state.game_focused);
        assert!(state.visible(0));
        state.observe(Target::Other);
        state.observe(Target::Overlay);
        assert!(!state.active);
    }
    #[test]
    fn manual_choices_while_unfocused_are_used_when_game_returns() {
        let mut state = Visibility {
            requested: [true, false, false],
            ..Default::default()
        };
        state.observe(Target::Game);
        state.observe(Target::Other);
        state.requested[0] = false;
        state.requested[1] = true;
        assert!((0..PANELS).all(|i| !state.visible(i)));
        state.observe(Target::Game);
        assert!(!state.visible(0));
        assert!(state.visible(1));
        state.requested[2] = true;
        // An open damage-details panel follows the same focus gate as the meter.
        assert!(state.visible(2));
        state.observe(Target::Other);
        assert!(!state.visible(2));
    }
    #[test]
    fn interacting_shows_requested_panels_over_a_game_window_only_while_it_lasts() {
        let mut state = Visibility {
            requested: [true, true, false],
            ..Default::default()
        };
        state.observe(Target::Game);
        // The Esc menu, or Alt read as one by an administrator game.
        state.set_game_menu(true);
        assert!(!state.visible(0) && state.trackers_hidden(false));
        // The shortcut lends the bar the foreground: the meter and trackers come back, the
        // details the user closed stay closed, and alerts still see the game window.
        state.interaction.begin(None);
        state.observe(Target::Overlay);
        assert!(state.visible(0) && state.visible(1) && !state.visible(2));
        assert!(!state.trackers_hidden(false));
        assert!(state.menu().open() && !state.menu().hides());
        // Closing the meter during the mode is a choice like any other.
        state.request(0, false);
        assert!(!state.visible(0));
        state.request(0, true);
        assert!(state.visible(0));
        // A show during the mode is a show over the game window, kept until play resumes.
        state.interaction.end(true);
        state.observe(Target::Game);
        assert!(state.visible(0) && state.trackers_hidden(false));
        state.set_game_menu(false);
        state.set_game_menu(true);
        assert!(!state.visible(0));
        // Normal play: nothing was hidden, so nothing changes.
        state.set_game_menu(false);
        state.interaction.begin(None);
        assert!(state.visible(0) && !state.trackers_hidden(false));
        state.interaction.end(true);
        assert!(state.visible(0));
    }
}
