//! Owned report requests. Preparing a request requires capture state; executing it
//! never does. Keep filesystem access, aggregation and JSON construction here.
use crate::offline::{encounter_log::Tail, ReportKey};
use companion_core::combat::{Catalogue, CombatLog};
use serde_json::Value;
use std::{
    fs,
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};

// Keep time-based values fresh at the fastest supported meter refresh rate.
const LIVE_REPORT_MAX_AGE: Duration = Duration::from_millis(50);

/// Identify whether the optional boss view has boss/dummy targets to select.
/// Raw target observations and events stay intact for complete inspection and native logs.
pub(super) fn has_boss_targets(log: &CombatLog) -> bool {
    log.targets.values().any(|target| target.boss || target.dummy)
}

/// The polling report and the reader's own copy of the log it was rendered from.
pub(super) struct CachedReport {
    at: Instant,
    pub key: ReportKey,
    pub summary: Value,
    pub abyss_summary: Option<Value>,
    value: Option<Value>,
    pub log: CombatLog,
}

impl CachedReport {
    /// Whether this report still answers a poll for `key`. Rolling DPS can change
    /// mid-fight between hits. Empty and completed fights only change with the key.
    pub fn current(&self, key: &ReportKey) -> bool {
        self.key == *key
            && (self.log.events.is_empty()
                || self.log.end_reason.is_some()
                || self.at.elapsed() < LIVE_REPORT_MAX_AGE)
    }
    #[cfg(test)]
    pub fn has_full_detail(&self) -> bool {
        self.value.is_some()
    }
    pub fn report(&mut self, full: bool) -> &Value {
        if !full {
            return &self.summary;
        }
        self.value.get_or_insert_with(|| {
            self.log.with_report_details(
                self.summary.clone(),
                &self.log.events[self.log.events.len().saturating_sub(25000)..],
            )
        })
    }
}

/// Only the newly appended event suffix crosses the capture mutex on a poll.
/// Metadata is refreshed as a whole so late identity/HP updates remain visible.
pub(super) struct PollUpdate {
    pub tail: Tail,
    /// Taken with the tail, so the cached copy and its key describe one version.
    pub key: ReportKey,
    pub catalogue: Arc<Catalogue>,
    pub now_ms: u64,
    pub party_only: bool,
    pub boss_only: bool,
    pub abyss_boss: Option<u32>,
}

impl PollUpdate {
    pub fn execute(self, previous: Option<CachedReport>) -> CachedReport {
        let log = self.tail.onto(previous.map(|cached| cached.log));
        let summary = log.report_summary(
            &self.catalogue,
            self.now_ms,
            self.party_only,
            self.boss_only,
        );
        let abyss_summary = self.abyss_boss.map(|id| {
            log.target_summary(&self.catalogue, self.now_ms, self.party_only, id)
        });
        CachedReport {
            at: Instant::now(),
            key: self.key,
            summary,
            abyss_summary,
            value: None,
            log,
        }
    }
}

pub(super) enum LogSource {
    Snapshot(CombatLog),
    File(PathBuf),
}

pub(super) struct ReportRequest {
    pub source: LogSource,
    pub catalogue: Arc<Catalogue>,
    pub now_ms: Option<u64>,
    pub party_only: bool,
    pub boss_only: bool,
    pub detail_limit: Option<usize>,
}

impl LogSource {
    pub fn load(self) -> Result<CombatLog, String> {
        match self {
            Self::Snapshot(log) => Ok(log),
            Self::File(path) => {
                // Check and read the same handle, with a bounded read even if the
                // file grows after metadata is obtained.
                use std::io::Read;
                const MAX_BYTES: u64 = 256 * 1024 * 1024;
                let file = fs::File::open(path).map_err(|e| e.to_string())?;
                if file.metadata().map_err(|e| e.to_string())?.len() > MAX_BYTES {
                    return Err("Log exceeds 256 MiB".into());
                }
                let mut bytes = Vec::new();
                file.take(MAX_BYTES + 1)
                    .read_to_end(&mut bytes)
                    .map_err(|e| e.to_string())?;
                if bytes.len() as u64 > MAX_BYTES {
                    return Err("Log exceeds 256 MiB".into());
                }
                crate::state_validation::log(&bytes, false)
            }
        }
    }
}

impl ReportRequest {
    pub fn execute(self) -> Result<Value, String> {
        let log = self.source.load()?;
        // The saved meter requests the boss view, which falls back to ordinary damage
        // when this fight has no boss. Explicit all-target inspection remains unchanged.
        let boss_only = self.boss_only && has_boss_targets(&log);
        let visible = self.detail_limit.map_or(log.events.as_slice(), |limit| {
            &log.events[log.events.len().saturating_sub(limit)..]
        });
        Ok(log.report_events(
            &self.catalogue,
            self.now_ms.unwrap_or(log.duration_ms),
            self.party_only,
            boss_only,
            visible,
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::offline::Offline;
    use companion_core::combat::CombatEvent;

    #[test]
    fn clock_only_updates_refresh_active_reports_but_keep_idle_reports_cached() {
        let mut offline = Offline::default();
        let mut empty = offline.poll_update(0, None).execute(None);
        empty.at -= Duration::from_millis(100);
        assert!(offline.poll(100, Some(&empty)).is_none());

        offline.log.push(CombatEvent::new("damage"));
        let mut active = offline.poll(100, Some(&empty)).unwrap().execute(Some(empty));
        active.at -= Duration::from_millis(100);
        assert!(offline.poll(200, Some(&active)).is_some());

        offline.log.end("kill", 200);
        let mut ended = offline.poll(200, Some(&active)).unwrap().execute(Some(active));
        ended.at -= Duration::from_millis(100);
        assert!(offline.poll(300, Some(&ended)).is_none());
    }
}
