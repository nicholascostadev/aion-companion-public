//! "Interact with overlays": one shared shortcut (Ctrl+Shift+F10 by default) that frees the
//! cursor over the in-game overlays, and a second press that gives the game its control back.
//!
//! - **Entry.** Only while AION (or one of our overlays over it) is in front. Every requested
//!   in-game panel shows, even one stepping aside for a game window (`focus::GameMenu`), and
//!   one owned overlay (preferably the Companion bar) is lent the
//!   foreground with `SetForegroundWindow`, which the hotkey press entitles this process to.
//!   AION releases its cursor when it loses the foreground. A panel the user closed stays
//!   closed, the lock and click-through state of every overlay stay as they are, alerts keep
//!   their own rules, and capture is never touched. A refusal by Windows ends the mode at
//!   once and is reported for `DENIED_FOR`.
//! - **Cursor.** If a confinement (`ClipCursor`) outlives the game's own release one focus
//!   tick after entry, while one of our overlays still holds the foreground, it is released
//!   once (`profile_focus::native::release_cursor`), as the profile does. Nothing else
//!   touches the cursor, and nothing is sent to, hooked into or read from the game.
//! - **During.** The foreground may move between our overlays (a click into the profile, a
//!   text field, the profile's Close handing it back to the bar): the mode stays. It ends as
//!   soon as the foreground leaves them: a click on the game takes the cursor back, Alt+Tab
//!   goes elsewhere, the game closes or minimises.
//! - **Exit.** A second press, the bar's button or the shortcut being cleared hands the
//!   foreground back to the AION window it was taken from, only while one of our overlays
//!   still holds it and that window still belongs to a running, unminimised AION.
//!
//! The mode is never saved: it is off at every start.
use std::time::{Duration, Instant};

/// How long the bar reports a refused entry.
pub const DENIED_FOR: Duration = Duration::from_secs(5);

/// One step for the native side to run after a focus tick (outside any lock).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tick {
    Nothing,
    /// Release a cursor confinement left after entry, once, while ours holds the foreground.
    ReleaseClip,
    /// The foreground left our overlays: the mode ended, with nothing to give back.
    Ended,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Held {
    /// The AION window the foreground was taken from, if known.
    restore: Option<isize>,
    clip_checked: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Interaction {
    held: Option<Held>,
    /// When the last entry was refused by Windows; cleared by the next press.
    denied: Option<Instant>,
}

impl Interaction {
    /// The user is interacting with the overlays: nothing steps aside for a game window.
    pub fn active(&self) -> bool {
        self.held.is_some()
    }
    /// An entry was refused within `DENIED_FOR` of `now`, and nothing was pressed since.
    pub fn denied(&self, now: Instant) -> bool {
        self.denied
            .is_some_and(|at| now.saturating_duration_since(at) < DENIED_FOR)
    }
    /// The shortcut entered the mode; `restore` is the AION window in front (or last seen
    /// there). The panels show at once, so the window to lend the foreground to is known.
    pub fn begin(&mut self, restore: Option<isize>) {
        self.held = Some(Held {
            restore,
            clip_checked: false,
        });
        self.denied = None;
    }
    /// Windows kept the game in front (or no overlay was shown to take it): off again.
    pub fn refused(&mut self, now: Instant) {
        self.held = None;
        self.denied = Some(now);
    }
    /// One focus tick. `ours` is whether one of our overlays holds the foreground over a
    /// running game (`focus::Target::Overlay`).
    pub fn tick(&mut self, ours: bool) -> Tick {
        let Some(held) = &mut self.held else {
            return Tick::Nothing;
        };
        if !ours {
            self.held = None;
            return Tick::Ended;
        }
        if held.clip_checked {
            return Tick::Nothing;
        }
        held.clip_checked = true;
        Tick::ReleaseClip
    }
    /// A second press, the bar's button or the shortcut cleared: the AION window to give the
    /// foreground back to, only while one of our overlays still holds it.
    pub fn end(&mut self, ours: bool) -> Option<isize> {
        self.denied = None;
        self.held.take().filter(|_| ours).and_then(|h| h.restore)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GAME: isize = 0x100;

    #[test]
    fn a_press_enters_and_a_second_press_returns_to_the_game_it_came_from() {
        let mut mode = Interaction::default();
        assert!(!mode.active());
        assert_eq!(mode.tick(true), Tick::Nothing);
        mode.begin(Some(GAME));
        assert!(mode.active());
        // One cursor check after entry, never repeated.
        assert_eq!(mode.tick(true), Tick::ReleaseClip);
        for _ in 0..5 {
            assert_eq!(mode.tick(true), Tick::Nothing);
        }
        assert_eq!(mode.end(true), Some(GAME));
        assert!(!mode.active());
        // Off, a stray end gives nothing back.
        assert_eq!(mode.end(true), None);
    }

    #[test]
    fn leaving_our_overlays_ends_the_mode_without_taking_anything_back() {
        let mut mode = Interaction::default();
        mode.begin(Some(GAME));
        mode.tick(true);
        // A click on the game, Alt+Tab, or the game closing.
        assert_eq!(mode.tick(false), Tick::Ended);
        assert!(!mode.active());
        assert_eq!(mode.tick(false), Tick::Nothing);
        assert_eq!(mode.end(false), None);
    }

    #[test]
    fn an_end_while_another_app_holds_the_foreground_never_takes_it() {
        let mut mode = Interaction::default();
        mode.begin(Some(GAME));
        // The shortcut is pressed after the foreground moved but before a tick saw it.
        assert_eq!(mode.end(false), None);
        assert!(!mode.active());
        // Entered from an overlay with no AION window seen: nothing to restore.
        mode.begin(None);
        assert_eq!(mode.end(true), None);
    }

    #[test]
    fn a_refusal_turns_the_mode_off_and_is_reported_briefly() {
        let now = Instant::now();
        let mut mode = Interaction::default();
        mode.begin(Some(GAME));
        mode.refused(now);
        assert!(!mode.active() && mode.denied(now));
        assert_eq!(mode.tick(true), Tick::Nothing);
        assert!(mode.denied(now + DENIED_FOR / 2));
        assert!(!mode.denied(now + DENIED_FOR));
        // The next press clears it, whatever it does.
        mode.refused(now);
        mode.begin(Some(GAME));
        assert!(mode.active() && !mode.denied(now));
        mode.refused(now);
        assert_eq!(mode.end(true), None);
        assert!(!mode.denied(now));
    }
}
