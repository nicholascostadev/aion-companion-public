//! Native PvP records. The first field is a small index entry, so startup need not read
//! the replay bodies to list fights or enforce retention.
use super::pvp::{Kind, Participant, Summary};
use crate::{persistence, state_validation::valid_log_id, storage::Write};
use companion_core::combat::{Catalogue, CombatLog};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    sync::Arc,
};

const HEADER_BYTES: u64 = 4096;
pub(crate) const MAX_RECORD_BYTES: u64 = 16 * 1024 * 1024;
const PREFIX: &[u8] = b"{\"summary\":";

#[derive(Debug, Deserialize, Serialize)]
pub(crate) struct Record {
    pub summary: Summary,
    pub local_id: u32,
    pub victim_id: u32,
    pub killer_id: Option<u32>,
    pub kill_skill: Option<u32>,
    pub shield_absorbed: Option<u64>,
    pub participants: Vec<Participant>,
    pub log: CombatLog,
}

impl Record {
    pub fn read(path: &Path, id: &str) -> Result<Self, String> {
        let bytes = persistence::read_bounded(path, MAX_RECORD_BYTES)?;
        Self::decode(&bytes, id)
    }

    pub(crate) fn decode(bytes: &[u8], id: &str) -> Result<Self, String> {
        if bytes.len() as u64 > MAX_RECORD_BYTES || !bytes.starts_with(PREFIX) {
            return Err("Invalid PvP record header or size".into());
        }
        let record: Self = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
        if record.summary.id != id
            || record.log.id != id
            || record.log.schema_version != 1
            || record.summary.at_ms > 8_640_000_000_000_000
            || record.local_id == 0
            || record.victim_id == 0
            || record.summary.duration_ms != record.log.duration_ms
            || record.log.duration_ms > 180_000
            || record.log.events.is_empty()
            || record.log.events.len() > 12_001
            || record
                .log
                .events
                .iter()
                .any(|e| e.at_ms > record.log.duration_ms || e.amount > 100_000_000)
            || record.participants.len() > 12_000
        {
            return Err("Invalid PvP record".into());
        }
        Ok(record)
    }

    pub fn report(&self, catalogue: &Catalogue) -> Value {
        let mut report = self
            .log
            .report(catalogue, self.log.duration_ms, false, false);
        // Names in the replay resolve through participant ids, so the workspace can
        // apply its live hide-names setting even to a detail that was already loaded.
        if let Some(events) = report["events"].as_array_mut() {
            for event in events.iter_mut().filter_map(Value::as_object_mut) {
                event.remove("death_killer_name");
                event.remove("death_killer_server");
            }
        }
        json!({
            "summary": self.summary,
            "local_id": self.local_id,
            "victim_id": self.victim_id,
            "killer_id": self.killer_id,
            "kill_skill": self.kill_skill,
            "kill_skill_name": self.kill_skill.and_then(|id| catalogue.skill(id).map(|skill| &skill.name)),
            "shield_absorbed": self.shield_absorbed,
            "participants": self.participants,
            "report": report,
        })
    }
}

#[derive(Clone, Default)]
pub(crate) struct Library {
    root: Option<PathBuf>,
    index: Arc<BTreeMap<String, Summary>>,
    pub error: Option<String>,
}

#[derive(Deserialize)]
#[serde(default)]
struct Query {
    search: String,
    kind: Option<Kind>,
    offset: usize,
    limit: usize,
}

impl Default for Query {
    fn default() -> Self {
        Self {
            search: String::new(),
            kind: None,
            offset: 0,
            limit: 50,
        }
    }
}

fn path_for(root: &Path, id: &str) -> PathBuf {
    root.join(format!("{id}.json"))
}

fn read_header(path: &Path, id: &str) -> Result<Summary, String> {
    let mut bytes = Vec::new();
    File::open(path)
        .and_then(|file| file.take(HEADER_BYTES).read_to_end(&mut bytes))
        .map_err(|error| error.to_string())?;
    let bytes = bytes
        .strip_prefix(PREFIX)
        .ok_or("Invalid PvP record header")?;
    let summary = Summary::deserialize(&mut serde_json::Deserializer::from_slice(bytes))
        .map_err(|error| error.to_string())?;
    if summary.id != id {
        return Err("PvP record identity does not match its file name".into());
    }
    Ok(summary)
}

impl Library {
    pub fn initialize(&mut self, root: PathBuf, settings: &Value, now: u64) -> Result<(), String> {
        fs::create_dir_all(&root).map_err(|error| error.to_string())?;
        let mut rows = Vec::new();
        for item in fs::read_dir(&root).map_err(|error| error.to_string())? {
            let item = item.map_err(|error| error.to_string())?;
            let path = item.path();
            let Some(id) = path
                .file_stem()
                .and_then(|s| s.to_str())
                .filter(|id| id.starts_with("pvp-") && valid_log_id(id))
            else {
                continue;
            };
            if path.extension().is_none_or(|ext| ext != "json")
                || !item
                    .file_type()
                    .map_err(|error| error.to_string())?
                    .is_file()
            {
                continue;
            }
            let size = item.metadata().map_err(|error| error.to_string())?.len();
            match read_header(&path, id) {
                Ok(summary) if size <= MAX_RECORD_BYTES => rows.push((summary, size)),
                Ok(_) => {
                    self.error = Some("A saved PvP replay exceeds the record size limit".into())
                }
                Err(error) => self.error = Some(error),
            }
        }
        rows.sort_unstable_by(|(a, _), (b, _)| (a.at_ms, &a.id).cmp(&(b.at_ms, &b.id)));
        let mut retained = rows.iter().map(|(_, bytes)| bytes).sum::<u64>();
        let mode = settings["pvp_retention"].as_str().unwrap_or("off");
        let min_time =
            now.saturating_sub(settings["pvp_retention_days"].as_u64().unwrap_or(30) * 86_400_000);
        let size_limit = settings["pvp_retention_mib"].as_u64().unwrap_or(1024) * 1024 * 1024;
        let mut index = BTreeMap::new();
        for (summary, size) in rows {
            let remove = match mode {
                "age" => summary.at_ms < min_time,
                "size" => retained > size_limit,
                _ => false,
            };
            if remove {
                match persistence::remove(&path_for(&root, &summary.id)) {
                    Ok(()) => {
                        retained = retained.saturating_sub(size);
                        continue;
                    }
                    Err(error) => self.error = Some(error),
                }
            }
            index.insert(summary.id.clone(), summary);
        }
        self.root = Some(root);
        self.index = Arc::new(index);
        Ok(())
    }

    pub fn add(&mut self, record: Arc<Record>) -> Option<Write> {
        let id = &record.summary.id;
        let root = self.root.as_ref()?;
        Arc::make_mut(&mut self.index).insert(id.clone(), record.summary.clone());
        Some(Write::json_arc(path_for(root, id), record))
    }

    pub fn path(&self, id: &str) -> Result<PathBuf, String> {
        if !valid_log_id(id) || !self.index.contains_key(id) {
            return Err("PvP record unavailable".into());
        }
        self.root
            .as_ref()
            .map(|root| path_for(root, id))
            .ok_or("PvP history unavailable".into())
    }

    pub fn list(&self, query: Value) -> Result<Value, String> {
        let query: Query = serde_json::from_value(query).map_err(|error| error.to_string())?;
        if query.search.len() > 512 || !(1..=200).contains(&query.limit) {
            return Err("Invalid PvP history filter".into());
        }
        let text = query.search.trim().to_lowercase();
        let mut matches: Vec<_> = self
            .index
            .values()
            .filter(|row| query.kind.is_none_or(|kind| row.kind == kind))
            .filter(|row| {
                text.is_empty()
                    || row
                        .opponent
                        .as_ref()
                        .and_then(|p| p.name.as_ref())
                        .is_some_and(|name| name.to_lowercase().contains(&text))
            })
            .collect();
        matches.sort_unstable_by(|a, b| (b.at_ms, &b.id).cmp(&(a.at_ms, &a.id)));
        let total = matches.len();
        let rows: Vec<_> = matches
            .into_iter()
            .skip(query.offset)
            .take(query.limit)
            .collect();
        Ok(json!({"items": rows, "total": total}))
    }

    pub fn remove(&mut self, ids: &BTreeSet<String>) -> Vec<Write> {
        let Some(root) = &self.root else {
            return Vec::new();
        };
        let index = Arc::make_mut(&mut self.index);
        ids.iter()
            .filter_map(|id| {
                index.remove(id)?;
                Some(Write::remove(path_for(root, id)))
            })
            .collect()
    }
}
