use super::Offline;
use companion_core::{combat::CombatEvent, wire::entities::Entities};
use std::collections::{BTreeSet, VecDeque};

const RAHU: u32 = 2301006;
const KETU: u32 = 2301007;
const ETERNAL_LUDRA: u32 = 2301014;
const OPENING_WINDOW_MS: u64 = 10_000;
const MAX_OPENING_HITS: usize = 2000;

#[derive(Clone, Default)]
pub(super) struct SplitFight {
    target: Option<u32>,
    squad: BTreeSet<u32>,
    opening_hits: VecDeque<(u64, CombatEvent)>,
}

impl SplitFight {
    pub(super) fn end(&mut self) {
        self.target = None;
        self.squad.clear();
    }
}

impl Offline {
    pub(super) fn scope_ludra_damage(
        &mut self,
        event: &CombatEvent,
        entities: &Entities,
        now: u64,
        replay: &mut VecDeque<(u64, CombatEvent)>,
    ) -> bool {
        if event.kind != "damage" || event.amount == 0 {
            if matches!(event.kind.as_str(), "spawn" | "despawn" | "death" | "reset")
                || (event.kind == "hp" && event.current_hp == Some(0))
            {
                self.ludra
                    .opening_hits
                    .retain(|(_, hit)| hit.target != event.target);
            }
            return true;
        }

        let target_npc = self.spawns.get(&event.target).copied();
        let (boss, player, outgoing) = if matches!(target_npc, Some(RAHU | KETU)) {
            (event.target, event.source, true)
        } else if matches!(self.spawns.get(&event.source).copied(), Some(RAHU | KETU)) {
            (event.source, event.target, false)
        } else {
            if self.ludra.target.is_none() {
                return true;
            }
            if target_npc == Some(ETERNAL_LUDRA) && entities.membership(event.source).counts() {
                self.finish_split_boundary();
                return true;
            }
            // Add damage can count once the player is observed fighting our boss.
            return self.ludra.squad.contains(&event.source)
                || (entities.monster(event.source) && self.ludra.squad.contains(&event.target));
        };

        if !entities.membership(player).counts() || entities.spawned(player) {
            return false;
        }
        if self.ludra.target == Some(boss) {
            self.ludra.squad.insert(player);
            return true;
        }
        if self.hp.get(&boss) == Some(&0) {
            return false;
        }

        // The roster covers both squads. Only a hit involving the local character
        // identifies their arena. Keep teammates' opening strikes for its real clock.
        let oldest = now.saturating_sub(OPENING_WINDOW_MS);
        while self
            .ludra
            .opening_hits
            .front()
            .is_some_and(|(at, _)| *at < oldest)
        {
            self.ludra.opening_hits.pop_front();
        }
        if entities.local != Some(player) {
            if outgoing {
                if self.ludra.opening_hits.len() == MAX_OPENING_HITS {
                    self.ludra.opening_hits.pop_front();
                }
                self.ludra.opening_hits.push_back((now, event.clone()));
            }
            return false;
        }

        let mut opening = std::mem::take(&mut self.ludra.opening_hits);
        // A retained opening hit must follow the previous encounter's last hit.
        let previous_end = self.log.origin().map(|origin| {
            if self.kill_pending() {
                self.defeat_time()
            } else if matches!(self.log.end_reason.as_deref(), Some(reason) if reason != "idle") {
                origin.saturating_add(self.log.duration_ms)
            } else {
                self.last_hit
            }
        });
        opening.retain(|(at, hit)| previous_end.is_none_or(|end| *at > end) && hit.target == boss);
        self.finish_split_boundary();
        self.ludra.end();
        self.ludra.target = Some(boss);
        self.ludra.squad.insert(player);
        if opening.is_empty() {
            return true;
        }
        replay.push_front((now, event.clone()));
        while let Some(hit) = opening.pop_back() {
            replay.push_front(hit);
        }
        false
    }

    fn finish_split_boundary(&mut self) {
        if self.kill_pending() {
            self.finish("kill", self.defeat_time());
        } else {
            self.finish("boss_pull", self.last_hit);
        }
    }
}
