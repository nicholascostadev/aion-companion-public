use crate::alert_catalogue::{self, Boss};
use companion_core::combat::CombatEvent;
use serde::Serialize;
use std::collections::BTreeMap;

pub(super) fn is_zone(zone: u32) -> bool {
    // Chaotic Lower, Middle and Outer Reshanta (formerly Upper).
    matches!(zone, 20 | 22 | 23)
}

pub(super) fn field_boss(zone: Option<u32>, npc_id: u32) -> Option<&'static Boss> {
    let zone = zone.filter(|&zone| is_zone(zone))?;
    alert_catalogue::data()
        .bosses
        .iter()
        .find(|boss| boss.map_id == zone && boss.npc_id == npc_id)
}

#[derive(Clone, Copy, Serialize)]
pub(super) struct VisibleBoss {
    pub id: u32,
    pub npc_id: u32,
    pub name: &'static str,
}

/// Spawns observed in local view, with preference for the last boss the player hit.
#[derive(Clone, Default)]
pub(super) struct NearbyBosses {
    by_entity: BTreeMap<u32, VisibleBoss>,
    selected: Option<u32>,
}

impl NearbyBosses {
    pub fn observe(&mut self, event: &CombatEvent, zone: u32, hit_npc: Option<u32>) {
        let id = event.target;
        match event.kind.as_str() {
            "spawn" => {
                if let Some(boss) = field_boss(Some(zone), event.skill) {
                    self.insert(id, boss);
                    self.selected.get_or_insert(id);
                } else {
                    self.remove(id);
                }
            }
            "despawn" => self.remove(id),
            "damage" => {
                if let Some(boss) = hit_npc.and_then(|npc| field_boss(Some(zone), npc)) {
                    self.insert(id, boss);
                    self.selected = Some(id);
                }
            }
            _ => {}
        }
    }

    fn insert(&mut self, id: u32, boss: &'static Boss) {
        self.by_entity.insert(
            id,
            VisibleBoss {
                id,
                npc_id: boss.npc_id,
                name: &boss.name,
            },
        );
    }

    fn remove(&mut self, id: u32) {
        if self.by_entity.remove(&id).is_some() && self.selected == Some(id) {
            self.selected = self.by_entity.keys().next().copied();
        }
    }

    pub fn selected(&self) -> Option<VisibleBoss> {
        self.selected
            .and_then(|id| self.by_entity.get(&id).copied())
    }

    pub fn npc_id(&self, id: u32) -> Option<u32> {
        self.by_entity.get(&id).map(|boss| boss.npc_id)
    }
}
