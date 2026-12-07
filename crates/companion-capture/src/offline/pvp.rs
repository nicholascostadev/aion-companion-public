//! Player combat observations and the local, outcome-based PvP history.
use super::pvp_library::{Library, Record};
use companion_core::{
    combat::{CombatEvent, CombatLog, TargetInfo},
    players::{Held, Players, SkillUse},
    wire::{entities::Entities, player_skill},
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    sync::Arc,
};

const IDLE_MS: u64 = 10_000;
const POINT_WINDOW_MS: u64 = 1_000;
// Leave time for both the killing hit and the point notices, in either order.
const SETTLE_MS: u64 = POINT_WINDOW_MS * 2;
const REPLAY_MS: u64 = 180_000;
const MAX_EVENTS: usize = 12_000;
const MAX_DEATHS: usize = 512;
const RECENT_LIMIT: usize = 10;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Kind {
    Kill,
    Assist,
    Death,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Attribution {
    Observed,
    Inferred,
    Unknown,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct Player {
    pub id: u32,
    pub name: Option<String>,
    pub class: Option<String>,
    pub server_id: Option<u16>,
    pub gear_score: Option<u32>,
    pub combat_power: Option<u64>,
    pub abyss_rank: Option<u8>,
    pub max_hp: Option<u64>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct Summary {
    pub id: String,
    pub kind: Kind,
    pub at_ms: u64,
    pub duration_ms: u64,
    pub zone_id: Option<u32>,
    pub opponent: Option<Player>,
    pub damage: u64,
    pub total_damage: u64,
    pub other_attackers: usize,
    pub ranking_points: Option<i64>,
    pub abyss_points: Option<i64>,
    pub attribution: Attribution,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct Participant {
    #[serde(flatten)]
    pub player: Player,
    pub damage: u64,
}

#[derive(Clone, Default)]
pub(crate) struct Pvp {
    pub library: Library,
    session: Session,
    // Never reset with a scope change. Several results can have the same timestamp.
    sequence: u64,
}

#[derive(Clone, Default)]
struct Session {
    local: Option<u32>,
    name: Option<String>,
    server: Option<u16>,
    zone: Option<u32>,
    fight: Fight,
    farming: Farming,
    ranking: Option<u64>,
}

#[derive(Clone, Default)]
struct Fight {
    kills: u64,
    assists: u64,
    deaths: u64,
    dealt: u64,
    taken: u64,
    active_at: Option<u64>,
    events: VecDeque<CombatEvent>,
    peers: BTreeMap<u32, Player>,
    pools: BTreeMap<(u32, u32), (u32, u32)>,
    dead: BTreeMap<u32, u64>,
    pending: VecDeque<Death>,
    // Include unrelated deaths in this window. A point change then has no unique cause.
    death_marks: VecDeque<(u64, u32)>,
    changes: VecDeque<PointChange>,
    recent: VecDeque<Arc<Record>>,
}

#[derive(Clone)]
struct Death {
    at: u64,
    clock: u64,
    event: CombatEvent,
}

#[derive(Clone, Copy)]
struct PointChange {
    at: u64,
    ranking: bool,
    delta: i64,
}

#[derive(Clone, Default)]
struct Farming {
    baseline: Option<(u64, u64)>,
    balance: Option<u64>,
    started_at: Option<u64>,
    earned: u64,
}

impl Farming {
    fn weekly(&mut self, now: u64, total: u64, cap: u64) -> Option<i64> {
        let previous = self.baseline.replace((total, cap));
        self.started_at.get_or_insert(now);
        let (old, old_cap) = previous?;
        if self.balance.is_some() {
            return None;
        }
        // A falling weekly counter is a reset. We can't see gains across that boundary.
        if cap != old_cap || total <= old {
            return None;
        }
        let gain = total - old;
        Some(self.earn(gain))
    }

    fn inventory(&mut self, now: u64, total: u64, update: bool) -> Option<i64> {
        let old = self.balance.replace(total);
        self.started_at.get_or_insert(now);
        let gain = total.saturating_sub(old?);
        (update && gain > 0).then(|| self.earn(gain))
    }

    fn earn(&mut self, gain: u64) -> i64 {
        self.earned = self.earned.saturating_add(gain);
        gain as i64
    }
}

impl Pvp {
    pub fn status(&self, settings: &Value, now: u64) -> Value {
        let session = &self.session;
        let fight = &session.fight;
        let farming = &session.farming;
        let rate = farming.started_at.and_then(|at| {
            let elapsed = now.saturating_sub(at);
            (elapsed >= 1000)
                .then(|| (farming.earned as f64 * 3_600_000.0 / elapsed as f64).round())
        });
        let rows = settings["pvp_max_rows"].as_u64().unwrap_or(5) as usize;
        json!({
            "active": settings["pvp_enabled"] == true
                && fight.active_at.is_some_and(|at| now.saturating_sub(at) < IDLE_MS),
            "context": settings["pvp_enabled"] == true && fight.active_at.is_some(),
            "kills": fight.kills, "deaths": fight.deaths, "assists": fight.assists,
            "dealt": fight.dealt, "taken": fight.taken, "ranking_points": session.ranking,
            "abyss_points": farming.started_at.map(|_| farming.earned),
            "abyss_points_per_hour": rate,
            "recent": fight.recent.iter().take(rows).map(|r| &r.summary).collect::<Vec<_>>(),
            "error": self.library.error,
        })
    }

    pub fn clear(&mut self, keep_active: bool) {
        let active_at = keep_active
            .then_some(self.session.fight.active_at)
            .flatten();
        self.session.fight = Fight {
            active_at,
            ..Fight::default()
        };
    }

    fn clear_context(&mut self) {
        let Fight {
            kills,
            deaths,
            assists,
            dealt,
            taken,
            recent,
            ..
        } = std::mem::take(&mut self.session.fight);
        self.session.fight = Fight {
            kills,
            deaths,
            assists,
            dealt,
            taken,
            recent,
            ..Fight::default()
        };
    }

    pub fn reset_farming(&mut self, now: u64) {
        let farming = &mut self.session.farming;
        farming.earned = 0;
        farming.started_at =
            (farming.baseline.is_some() || farming.balance.is_some()).then_some(now);
    }

    pub fn disconnect(&mut self) -> Vec<Arc<Record>> {
        let records = self.settle(u64::MAX);
        self.session = Session::default();
        records
    }

    pub fn remove_recent(&mut self, ids: &BTreeSet<String>) {
        self.session
            .fight
            .recent
            .retain(|record| !ids.contains(&record.summary.id));
    }

    pub fn recent(&self, id: &str) -> Option<Arc<Record>> {
        self.session
            .fight
            .recent
            .iter()
            .find(|r| r.summary.id == id)
            .cloned()
    }

    pub fn receive(
        &mut self,
        events: &[CombatEvent],
        entities: &Entities,
        players: &mut Players,
        now: u64,
        epoch: u64,
        enabled: bool,
    ) -> Vec<Arc<Record>> {
        let local = entities.local;
        let name = local.and_then(|id| entities.name(id));
        let server = entities.local_server_id();
        let mut completed = Vec::new();
        if local != self.session.local
            || self
                .session
                .name
                .as_deref()
                .zip(name)
                .is_some_and(|(a, b)| a != b)
            || self.session.server.zip(server).is_some_and(|(a, b)| a != b)
        {
            if self.session.local.is_none() {
                // The login can send self-only currency snapshots before its entity id.
                // They supply a baseline but cannot accrue gains or player outcomes yet.
                self.session.local = local;
            } else {
                completed.extend(self.disconnect());
                self.session.local = local;
            }
        }
        if let Some(name) = name {
            self.session.name = Some(name.into());
        }
        if server.is_some() {
            self.session.server = server;
        }
        for event in events {
            if event.kind == "zone" && self.session.zone != event.zone_id {
                if self.session.zone.is_some() {
                    completed.extend(self.settle(u64::MAX));
                    self.clear_context();
                }
                self.session.zone = event.zone_id;
            }
            let Some(local) = local else {
                match event.kind.as_str() {
                    "pvp_ranking_points" => self.session.ranking = Some(event.amount),
                    "pvp_abyss_points" => {
                        if let Some(cap) = event.max_hp {
                            let farming = &mut self.session.farming;
                            farming.baseline = Some((event.amount, cap));
                            farming.started_at.get_or_insert(now);
                        }
                    }
                    "pvp_abyss_inventory" | "pvp_abyss_balance" => {
                        self.session.farming.inventory(now, event.amount, false);
                    }
                    _ => {}
                }
                continue;
            };
            match event.kind.as_str() {
                "pvp_ranking_points" => {
                    if let Some(old) = self.session.ranking.replace(event.amount) {
                        self.session
                            .fight
                            .points(now, true, event.amount as i64 - old as i64);
                    }
                }
                "pvp_abyss_points" => {
                    if let Some(cap) = event.max_hp {
                        if let Some(delta) = self.session.farming.weekly(now, event.amount, cap) {
                            self.session.fight.points(now, false, delta);
                        }
                    }
                }
                "pvp_abyss_inventory" | "pvp_abyss_balance" => {
                    let update = event.kind == "pvp_abyss_balance";
                    if let Some(delta) = self.session.farming.inventory(now, event.amount, update) {
                        self.session.fight.points(now, false, delta);
                    }
                }
                _ if enabled => self
                    .session
                    .fight
                    .observe(event, local, entities, players, now, epoch),
                _ => {}
            }
        }
        completed.extend(self.settle(now));
        completed
    }

    pub fn settle(&mut self, now: u64) -> Vec<Arc<Record>> {
        let mut completed = Vec::new();
        let Some(local) = self.session.local else {
            return completed;
        };
        let fight = &mut self.session.fight;
        while fight
            .pending
            .front()
            .is_some_and(|death| death.at.saturating_add(SETTLE_MS) <= now)
        {
            let death = fight.pending.pop_front().expect("pending death");
            self.sequence = self.sequence.saturating_add(1);
            let id = format!("pvp-{}-{:08}", death.clock, self.sequence);
            let Some(record) = fight.record(death, local, self.session.zone, id) else {
                continue;
            };
            match record.summary.kind {
                Kind::Kill => fight.kills += 1,
                Kind::Assist => fight.assists += 1,
                Kind::Death => fight.deaths += 1,
            }
            let record = Arc::new(record);
            fight.recent.push_front(record.clone());
            fight.recent.truncate(RECENT_LIMIT);
            completed.push(record);
        }
        if now != u64::MAX {
            fight.prune(now);
        }
        completed
    }
}

impl Fight {
    fn points(&mut self, now: u64, ranking: bool, delta: i64) {
        if delta != 0 {
            if self.changes.len() == MAX_DEATHS {
                self.changes.pop_front();
            }
            self.changes.push_back(PointChange {
                at: now,
                ranking,
                delta,
            });
        }
    }

    fn prune(&mut self, now: u64) {
        while self
            .events
            .front()
            .is_some_and(|e| now.saturating_sub(e.at_ms) > REPLAY_MS)
        {
            self.events.pop_front();
        }
        let stale = |at| now.saturating_sub(at) > SETTLE_MS + POINT_WINDOW_MS;
        while self.death_marks.front().is_some_and(|(at, _)| stale(*at)) {
            if let Some((at, victim)) = self.death_marks.pop_front() {
                if !self.peers.contains_key(&victim) && self.dead.get(&victim) == Some(&at) {
                    self.dead.remove(&victim);
                }
            }
        }
        while self.changes.front().is_some_and(|e| stale(e.at)) {
            self.changes.pop_front();
        }
    }

    fn observe(
        &mut self,
        e: &CombatEvent,
        local: u32,
        entities: &Entities,
        players: &mut Players,
        now: u64,
        epoch: u64,
    ) {
        let pool_key = (e.target, e.instance);
        match e.kind.as_str() {
            "pvp_pool_applied" => {
                if self.pools.len() < MAX_EVENTS || self.pools.contains_key(&pool_key) {
                    self.pools.insert(pool_key, (e.source, e.skill));
                }
                return;
            }
            "pvp_pool_update" => {
                if let Some(update) = self.pool_update(e, now) {
                    self.observe(&update, local, entities, players, now, epoch);
                }
                return;
            }
            "buff_end" => {
                self.pools.remove(&pool_key);
            }
            "heal" if e.outcome.as_deref() == Some("pool_balance") => return,
            _ => {}
        }
        let player = |id| id > 0 && entities.known_player(id) && !entities.spawned(id);
        let direct = if e.source == local && e.target != local && player(e.target) {
            Some((e.target, true))
        } else if e.target == local && e.source != local && player(e.source) {
            Some((e.source, false))
        } else {
            None
        };
        if e.kind == "damage"
            && (e.amount > 0 || e.outcome.is_some() || e.shield_absorbed.is_some())
        {
            if let Some((_, outgoing)) = direct {
                self.active_at = Some(now);
                if outgoing {
                    self.dealt = self.dealt.saturating_add(e.amount);
                } else {
                    self.taken = self.taken.saturating_add(e.amount);
                }
            } else if e.source == local
                && e.amount > 0
                && entities.monster(e.target)
                && self
                    .active_at
                    .is_some_and(|at| now.saturating_sub(at) >= IDLE_MS)
            {
                self.active_at = None;
            }
        }
        let observed_killer = e.kind == "death" && e.death_killer_name.is_some();
        if player(e.source) || observed_killer {
            self.remember(e.source, local, e, entities, players);
        }
        if e.target != e.source && player(e.target) {
            self.remember(e.target, local, e, entities, players);
        }
        if matches!(e.kind.as_str(), "revive" | "spawn" | "despawn")
            || (e.kind == "hp" && e.current_hp.is_some_and(|hp| hp > 0))
        {
            self.dead.remove(&e.target);
        }
        let zero_hp = e.kind == "hp" && e.current_hp == Some(0);
        if e.kind == "death" || zero_hp {
            if let Some(pending) = self.pending.iter_mut().rev().find(|death| {
                death.event.target == e.target
                    && now.saturating_sub(death.at) < SETTLE_MS
                    && self.dead.get(&e.target) == Some(&death.at)
            }) {
                if e.kind == "death" {
                    pending.event = e.clone();
                }
            } else if self.dead.len() < MAX_EVENTS && !self.dead.contains_key(&e.target) {
                self.dead.insert(e.target, now);
                self.death_marks.push_back((now, e.target));
                if (player(e.target) || e.target == local || observed_killer && e.source == local)
                    && self.pending.len() < MAX_DEATHS
                {
                    self.pending.push_back(Death {
                        at: now,
                        clock: epoch.saturating_add(now),
                        event: e.clone(),
                    });
                }
            }
        }
        let keep = match e.kind.as_str() {
            "damage" => (player(e.source) && player(e.target)) || e.target == local,
            "heal" | "cast" | "buff" | "buff_end" | "dispel" | "hp" | "revive" => {
                player(e.target) || player(e.source)
            }
            _ => false,
        };
        if keep {
            let mut event = e.clone();
            event.at_ms = now;
            if self.events.len() == MAX_EVENTS {
                self.events.pop_front();
            }
            self.events.push_back(event);
        }
    }

    fn pool_update(&self, event: &CombatEvent, now: u64) -> Option<CombatEvent> {
        // These skill families carry shield pools. For other families, require a
        // matching application and either its caster or the sender's adjacent hit.
        let shield = matches!(
            event.skill / 10_000,
            1275 | 1213 | 1207 | 1232 | 1824 | 1777 | 1742 | 1873
        );
        let caster = self
            .pools
            .get(&(event.target, event.instance))
            .filter(|(_, skill)| *skill == event.skill)
            .map(|(caster, _)| *caster);
        let adjacent_hit = || {
            self.events
                .iter()
                .rev()
                .take_while(|hit| now.saturating_sub(hit.at_ms) <= 150)
                .any(|hit| {
                    hit.kind == "damage"
                        && hit.amount > 0
                        && hit.source == event.source
                        && hit.target == event.target
                })
        };
        let mut observed = event.clone();
        observed.tick = true;
        if event.source != event.target
            && (shield || caster.is_some_and(|caster| caster != event.source) && adjacent_hit())
        {
            observed.kind = "damage".into();
            observed.amount = 0;
            observed.shield_absorbed = Some(event.amount);
            observed.outcome = Some("absorbed".into());
        } else if caster == Some(event.source) && !shield {
            observed.kind = "heal".into();
            observed.hit_count = 1;
        } else {
            return None;
        }
        Some(observed)
    }

    fn remember(
        &mut self,
        id: u32,
        local: u32,
        event: &CombatEvent,
        entities: &Entities,
        players: &mut Players,
    ) {
        if id == 0 || (self.peers.len() >= MAX_EVENTS && !self.peers.contains_key(&id)) {
            return;
        }
        let old = self.peers.get(&id);
        let mut sighting = entities.sighting(id);
        if event.source == id {
            if let Some(name) = &event.death_killer_name {
                sighting.name = Some(name);
                sighting.server_id = event.death_killer_server;
            }
        }
        let held = old.map(|p| Held {
            name: p.name.as_deref(),
            server_id: p.server_id,
            class: p.class.as_deref(),
            gear_score: p.gear_score,
            combat_power: p.combat_power,
            level: None,
        });
        let skill =
            (event.source == id && event.shield_absorbed.is_none() && player_skill(event.skill))
                .then_some(SkillUse {
                    skill: event.skill,
                    attack: matches!(event.kind.as_str(), "damage" | "death"),
                });
        let row = players.observe(&sighting, held, skill);
        let same = old.filter(|p| {
            p.name == row.name && p.server_id.zip(row.server_id).is_none_or(|(a, b)| a == b)
        });
        let (gear_score, combat_power, abyss_rank) = if row.name.as_deref() == entities.name(id) {
            entities.pvp_attributes(id)
        } else {
            (None, None, None)
        };
        self.peers.insert(
            id,
            Player {
                id,
                name: row.name,
                class: row.class.or_else(|| {
                    (id == local)
                        .then(|| entities.local_class())
                        .flatten()
                        .map(str::to_owned)
                }),
                server_id: row.server_id,
                gear_score: row.gear_score.or(gear_score),
                combat_power: row.combat_power.or(combat_power),
                abyss_rank,
                max_hp: (event.target == id)
                    .then_some(event.max_hp)
                    .flatten()
                    .or_else(|| same.and_then(|p| p.max_hp)),
            },
        );
    }

    fn record(
        &mut self,
        death: Death,
        local: u32,
        zone: Option<u32>,
        id: String,
    ) -> Option<Record> {
        let at = death.at;
        let notice = death.event;
        let victim = notice.target;
        let inbound = victim == local;
        let latest = |target| {
            self.events.iter().rev().find(|e| {
                e.target == target
                    && e.kind == "damage"
                    && e.amount > 0
                    && e.at_ms <= at
                    && at - e.at_ms < IDLE_MS
            })
        };
        let last = latest(victim);
        let combat_start = |inbound| {
            let mut start = at;
            let relevant = |e: &&CombatEvent| {
                e.kind == "damage"
                    && e.amount > 0
                    && e.at_ms <= at
                    && if inbound {
                        e.target == local && self.peers.contains_key(&e.source)
                    } else {
                        (e.source == local && e.target == victim)
                            || (e.source == victim && e.target == local)
                    }
            };
            for event in self.events.iter().rev().filter(relevant) {
                if start - event.at_ms >= IDLE_MS {
                    break;
                }
                start = event.at_ms;
            }
            start
        };
        let named = notice.death_killer_name.is_some();
        let explicit = (notice.kind == "death"
            && notice.source > 0
            && notice.death_killer_npc.is_none()
            && (named || self.peers.contains_key(&notice.source)))
        .then_some(notice.source);
        let (kind, attribution, killer, opponent, start) = if inbound {
            if notice.death_killer_npc.is_some() {
                return None;
            }
            let inferred = last
                .filter(|e| self.peers.contains_key(&e.source))
                .map(|e| e.source);
            let source = explicit.or(inferred)?;
            let start = combat_start(true);
            (
                Kind::Death,
                if explicit.is_some() {
                    Attribution::Observed
                } else {
                    Attribution::Inferred
                },
                Some(source),
                source,
                start,
            )
        } else {
            if !self.peers.contains_key(&victim) || notice.death_killer_npc.is_some() {
                return None;
            }
            let start = combat_start(false);
            let contributed = self
                .events
                .iter()
                .rev()
                .take_while(|e| e.at_ms >= start)
                .any(|e| {
                    e.at_ms <= at
                        && e.kind == "damage"
                        && e.source == local
                        && e.target == victim
                        && e.amount > 0
                });
            if explicit != Some(local) && !contributed {
                return None;
            }
            let killer = explicit.or_else(|| {
                last.filter(|e| self.peers.contains_key(&e.source))
                    .map(|e| e.source)
            });
            let kind = if killer == Some(local) {
                Kind::Kill
            } else {
                Kind::Assist
            };
            // An assist is inferred from our recorded contribution and a death. The game
            // can withhold the killer and does not include a list of credited assists here.
            let attribution = match (kind, explicit, killer) {
                (Kind::Kill, Some(_), _) => Attribution::Observed,
                (_, _, Some(_)) => Attribution::Inferred,
                _ => Attribution::Unknown,
            };
            (kind, attribution, killer, victim, start)
        };
        let start = start.max(at.saturating_sub(REPLAY_MS));
        let mut involved = BTreeSet::from([local, victim, opponent]);
        let mut damage = BTreeMap::<u32, u64>::new();
        let mut absorbed = None;
        let mut skill = (notice.skill > 0).then_some(notice.skill);
        for e in self.events.iter().filter(|e| {
            (start..=at).contains(&e.at_ms)
                && e.target == victim
                && e.kind == "damage"
                && self.peers.contains_key(&e.source)
        }) {
            involved.insert(e.source);
            let total = damage.entry(e.source).or_default();
            *total = total.saturating_add(e.amount);
            if let Some(value) = e.shield_absorbed {
                absorbed = Some(absorbed.unwrap_or(0u64).saturating_add(value));
            }
        }
        if skill.is_none() && explicit.is_none() {
            skill = last
                .filter(|e| Some(e.source) == killer && e.skill > 0)
                .map(|e| e.skill);
        }
        if let Some(killer) = killer {
            involved.insert(killer);
        }
        let between = |e: &&CombatEvent| {
            (start..=at).contains(&e.at_ms)
                && (involved.contains(&e.target) || (e.target == 0 && involved.contains(&e.source)))
                && (e.source == 0
                    || involved.contains(&e.source)
                    || matches!(e.kind.as_str(), "heal" | "buff" | "dispel"))
        };
        let peer_contacts: BTreeSet<_> = self
            .events
            .iter()
            .filter(between)
            .filter(|e| e.kind == "damage" && e.source != e.target && e.amount > 0)
            .flat_map(|e| [(e.source, e.target), (e.target, e.source)])
            .collect();
        let supporters = self
            .events
            .iter()
            .filter(between)
            .filter(|e| matches!(e.kind.as_str(), "heal" | "buff" | "dispel"))
            .map(|e| e.source);
        let participant_ids: BTreeSet<_> = involved.iter().copied().chain(supporters).collect();
        let participants: Vec<_> = participant_ids
            .iter()
            .filter_map(|id| self.peers.get(id))
            .map(|player| Participant {
                player: player.clone(),
                damage: damage.get(&player.id).copied().unwrap_or(0),
            })
            .collect();
        let mut log = CombatLog {
            schema_version: 1,
            id: id.clone(),
            label: "PvP".into(),
            started_ms: death.clock.saturating_sub(at - start),
            duration_ms: at - start,
            end_reason: Some("pvp".into()),
            zone_id: zone,
            ..CombatLog::default()
        };
        for p in &participants {
            let player = &p.player;
            log.actors.insert(
                player.id,
                companion_core::combat::ActorInfo {
                    id: player.id,
                    name: player
                        .name
                        .clone()
                        .unwrap_or_else(|| format!("Player #{}", player.id)),
                    class: player.class.clone(),
                    local: player.id == local,
                    party: player.id == local,
                    server_id: player.server_id,
                    level: None,
                    gear_score: player.gear_score,
                    combat_power: player.combat_power,
                },
            );
        }
        let dead = self.peers.get(&victim);
        log.targets.insert(
            victim,
            TargetInfo {
                id: victim,
                name: dead
                    .and_then(|p| p.name.clone())
                    .unwrap_or_else(|| format!("Player #{victim}")),
                dead: true,
                current_hp: Some(0),
                max_hp: dead.and_then(|p| p.max_hp),
                damage: damage.values().sum(),
                ..TargetInfo::default()
            },
        );
        log.events
            .extend(self.events.iter().filter(between).cloned().map(|mut e| {
                e.at_ms -= start;
                if e.kind == "buff" && peer_contacts.contains(&(e.source, e.target)) {
                    e.kind = "debuff".into();
                }
                e
            }));
        if let (Some(killer), Some(skill)) = (explicit, skill) {
            if let Some(hit) = log
                .events
                .iter_mut()
                .rev()
                .find(|event| event.kind == "damage" && event.target == victim && event.amount > 0)
                .filter(|event| {
                    event.source == killer
                        && event.skill == skill
                        && log.duration_ms.saturating_sub(event.at_ms) <= 750
                        && event.outcome.is_none()
                })
            {
                hit.outcome = Some("final_blow".into());
            }
        }
        let mut terminal = notice;
        terminal.kind = "death".into();
        terminal.source = killer.unwrap_or(0);
        terminal.skill = skill.unwrap_or(0);
        terminal.at_ms = at - start;
        log.events.push(terminal);
        let mut points = [None, None];
        for change in &self.changes {
            if change.at.abs_diff(at) <= POINT_WINDOW_MS
                && self
                    .death_marks
                    .iter()
                    .filter(|(t, _)| t.abs_diff(change.at) <= POINT_WINDOW_MS)
                    .count()
                    == 1
                && (change.delta < 0) == inbound
            {
                let slot = &mut points[usize::from(change.ranking)];
                *slot = Some(slot.unwrap_or(0i64).saturating_add(change.delta));
            }
        }
        self.active_at = Some(self.active_at.map_or(at, |last| last.max(at)));
        let opponent = self.peers.get(&opponent).cloned();
        Some(Record {
            summary: Summary {
                id,
                kind,
                at_ms: death.clock,
                duration_ms: at - start,
                zone_id: zone,
                opponent,
                damage: damage
                    .get(&if inbound { killer.unwrap_or(0) } else { local })
                    .copied()
                    .unwrap_or(0),
                total_damage: damage.values().sum(),
                other_attackers: damage
                    .keys()
                    .filter(|&&id| Some(id) != if inbound { killer } else { Some(local) })
                    .count(),
                ranking_points: points[1],
                abyss_points: points[0],
                attribution,
            },
            local_id: local,
            victim_id: victim,
            killer_id: killer,
            kill_skill: skill,
            shield_absorbed: absorbed,
            participants,
            log,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::offline::Offline;

    const EPOCH: u64 = 1_800_000_000_000;

    fn world() -> Entities {
        let mut entities = Entities::default();
        entities.local = Some(1);
        for (id, name) in [(1, b"Local"), (2, b"Rival"), (3, b"Other")] {
            let mut frame = vec![0x04, 0x8d, 0, 0, 0, 0, 0, id];
            frame.extend_from_slice(&1304u16.to_le_bytes());
            frame.push(name.len() as u8);
            frame.extend_from_slice(name);
            entities.observe(&frame).unwrap();
        }
        entities
    }

    fn hit(source: u32, target: u32, amount: u64) -> CombatEvent {
        CombatEvent {
            source,
            target,
            amount,
            skill: 15_010_000,
            ..CombatEvent::new("damage")
        }
    }

    fn death(target: u32, source: u32, name: Option<&str>) -> CombatEvent {
        CombatEvent {
            source,
            target,
            skill: if name.is_some() { 15_010_000 } else { 0 },
            death_killer_name: name.map(str::to_owned),
            death_killer_server: name.map(|_| 1304),
            ..CombatEvent::new("death")
        }
    }

    fn points(kind: &str, amount: u64, cap: Option<u64>) -> CombatEvent {
        CombatEvent {
            amount,
            max_hp: cap,
            ..CombatEvent::new(kind)
        }
    }

    #[test]
    fn abyss_farming_uses_the_wallet_after_its_baseline_without_double_counting() {
        let mut tracker = Farming::default();
        assert_eq!(tracker.weekly(100, 1000, 1200), None);
        assert_eq!(tracker.weekly(200, 1100, 1200), Some(100));
        assert_eq!(tracker.inventory(200, 1500, false), None);
        assert_eq!(tracker.weekly(300, 1200, 1200), None);
        assert_eq!(tracker.inventory(300, 1600, true), Some(100));
        assert_eq!(tracker.inventory(400, 1550, true), None);
        assert_eq!(tracker.inventory(500, 1650, true), Some(100));
        assert_eq!(tracker.earned, 300);

        let mut pvp = Pvp::default();
        let mut players = Players::default();
        pvp.receive(
            &[points("pvp_abyss_inventory", 1500, None)],
            &Entities::default(),
            &mut players,
            900,
            EPOCH,
            true,
        );
        let entities = world();
        pvp.receive(
            &[points("pvp_abyss_balance", 1600, None)],
            &entities,
            &mut players,
            1000,
            EPOCH,
            true,
        );
        assert_eq!(
            pvp.status(&crate::offline::defaults(), 1000)["abyss_points"],
            100
        );
    }

    #[test]
    fn a_death_notice_in_the_hit_batch_saves_a_playable_record_and_points() {
        let root =
            std::env::temp_dir().join(format!("companion-pvp-history-{}", std::process::id()));
        let mut offline = Offline::default();
        offline
            .pvp
            .library
            .initialize(root.clone(), &offline.settings, EPOCH)
            .unwrap();
        let entities = world();
        offline.receive(
            vec![
                points("pvp_ranking_points", 1200, None),
                points("pvp_abyss_points", 900, Some(2500)),
                hit(1, 2, 25),
                hit(2, 1, 11),
            ],
            &entities,
            1000,
            EPOCH,
        );
        assert_eq!(offline.pvp.status(&offline.settings, 1000)["active"], true);
        offline.receive(
            vec![
                death(2, 1, Some("Local")),
                hit(1, 2, 75),
                points("pvp_ranking_points", 1210, None),
                points("pvp_abyss_points", 921, Some(2500)),
            ],
            &entities,
            1600,
            EPOCH,
        );
        offline.tick(3600);
        let status = offline.pvp.status(&offline.settings, 3600);
        assert_eq!(status["kills"], 1);
        assert_eq!(status["taken"], 11);
        assert_eq!(status["dealt"], 100);
        assert_eq!(status["ranking_points"], 1210);
        assert_eq!(status["abyss_points"], 21);
        assert_eq!(status["recent"][0]["ranking_points"], 10);
        assert_eq!(status["recent"][0]["abyss_points"], 21);
        assert_eq!(status["recent"][0]["attribution"], "observed");
        let id = status["recent"][0]["id"].as_str().unwrap();
        offline.clear_pvp(true);
        assert_eq!(offline.pvp.status(&offline.settings, 3600)["kills"], 0);
        assert_eq!(offline.pvp.status(&offline.settings, 3600)["active"], true);
        let between_fights = offline.pvp.status(&offline.settings, 11_600);
        assert_eq!(between_fights["active"], false);
        assert_eq!(between_fights["context"], true);
        let mut reopened = Library::default();
        reopened
            .initialize(root.clone(), &offline.settings, EPOCH + 4000)
            .unwrap();
        assert_eq!(
            reopened
                .list(json!({"kind": "kill", "search": "RIV"}))
                .unwrap()["total"],
            1
        );
        let saved = Record::read(&reopened.path(id).unwrap(), id).unwrap();
        assert_eq!(saved.summary.duration_ms, 600);
        assert_eq!(saved.killer_id, Some(1));
        assert_eq!(saved.log.events.last().unwrap().kind, "death");
        assert!(saved
            .log
            .events
            .iter()
            .any(|event| event.amount == 75 && event.outcome.as_deref() == Some("final_blow")));
        assert_eq!(
            saved.report(&offline.catalogue)["report"]["events"]
                .as_array()
                .unwrap()
                .last()
                .unwrap()["death_killer_name"],
            Value::Null
        );
        assert_eq!(
            saved
                .log
                .events
                .iter()
                .filter(|e| e.kind == "damage")
                .count(),
            3
        );
        let bytes = std::fs::read(reopened.path(id).unwrap()).unwrap();
        assert!(crate::state_validation::file(&format!("offline/pvp/{id}.json"), &bytes).is_ok());
        assert!(crate::state_validation::file("offline/pvp/pvp-other.json", &bytes).is_err());
        let age = json!({"pvp_retention": "age", "pvp_retention_days": 1});
        reopened
            .initialize(root.clone(), &age, EPOCH + 172_800_000)
            .unwrap();
        assert_eq!(reopened.list(json!({})).unwrap()["total"], 0);
        std::fs::remove_dir(root).unwrap();
    }

    #[test]
    fn masked_notices_stay_inferred_and_a_nearby_death_prevents_point_attribution() {
        let mut pvp = Pvp::default();
        let mut players = Players::default();
        let entities = world();
        pvp.receive(
            &[
                points("pvp_ranking_points", 1200, None),
                hit(1, 2, 14),
                hit(3, 2, 42),
            ],
            &entities,
            &mut players,
            1000,
            EPOCH,
            true,
        );
        pvp.receive(
            &[
                death(2, 0, None),
                death(8, 1, Some("Local")),
                points("pvp_ranking_points", 1210, None),
            ],
            &entities,
            &mut players,
            1200,
            EPOCH,
            true,
        );
        let saved = pvp.settle(3200);
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].summary.kind, Kind::Assist);
        assert_eq!(saved[0].summary.attribution, Attribution::Inferred);
        assert_eq!(saved[0].summary.ranking_points, None);
        assert_eq!(saved[0].summary.damage, 14);
        assert_eq!(saved[0].summary.total_damage, 56);
    }

    #[test]
    fn shield_absorption_and_fallback_attribution_keep_deaths_distinct_from_pve() {
        let mut pvp = Pvp::default();
        let mut players = Players::default();
        let entities = world();
        let shield = CombatEvent {
            source: 2,
            target: 1,
            skill: 12_070_000,
            amount: 28,
            instance: 7,
            ..CombatEvent::new("pvp_pool_update")
        };
        pvp.receive(
            &[hit(2, 1, 50), shield],
            &entities,
            &mut players,
            1000,
            EPOCH,
            true,
        );
        let zero = CombatEvent {
            target: 1,
            current_hp: Some(0),
            ..CombatEvent::new("hp")
        };
        pvp.receive(
            &[zero.clone(), death(1, 0, None), zero],
            &entities,
            &mut players,
            1200,
            EPOCH,
            true,
        );
        let saved = pvp.settle(3200);
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].summary.attribution, Attribution::Inferred);
        assert_eq!(saved[0].summary.damage, 50);
        assert_eq!(saved[0].shield_absorbed, Some(28));
        pvp.receive(
            &[
                CombatEvent {
                    target: 1,
                    ..CombatEvent::new("revive")
                },
                hit(2, 1, 50),
                hit(9, 1, 40),
                CombatEvent {
                    death_killer_npc: Some(123),
                    ..death(1, 9, None)
                },
            ],
            &entities,
            &mut players,
            3800,
            EPOCH,
            true,
        );
        assert!(pvp.settle(5800).is_empty());
    }
}
