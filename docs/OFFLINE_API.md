# Offline combat expansion contract

Combat storage and features are local. This API has no accounts, uploads,
community leaderboards, external timer integrations or telemetry. The desktop
launcher and updater have separate lifecycle responsibilities.

## Native commands

- `offline_status()` -> `{ settings, report, library_count, trackers, alerts, catalogue, capabilities, error, last_death, pvp, abyss }` with bounded full live detail
- `offline_live_status()` -> the same envelope with compact live aggregates, omitting timeline detail
- `offline_configure({settings})` -> validated merged settings object, saved atomically
- `offline_positions({presetId,positions:[{bar_id,x,y}]})` -> atomically merges tracker coordinates into current settings without overwriting another window's edits
- `offline_logs({query})` -> array of log metadata. Query supports `search`, `boss`, `zone_id`, `run_id`, `from_ms`, `to_ms`, `sort` (`newest`, `damage`, `dps`), `limit`, `offset`, and `outcome`: `kill` (end reason `kill` or `clear`), `attempt` (`reset` or `wipe`) or `dummy` (`dummy_cap`); other end reasons say nothing about the result and match no group. Every filter applies before `offset` and `limit`. The status capability `log_outcome_filter` tells the interface that this engine filters by outcome.
- `offline_log({id,bossOnly?})` -> full combat report; `bossOnly:true` automatically counts boss/training-dummy damage when those targets exist, otherwise ordinary encounter damage. Omitted/false preserves all-target analysis.
- `offline_inspect({id,bossOnly?})` -> complete current/saved report for exactly that encounter, without live detail clipping; the optional target filter has the same semantics as `offline_log`
- `offline_log_rename({id,label})` -> metadata
- `offline_log_delete({ids})` -> deleted count; only selected local IDs, no arbitrary paths
- `offline_export({id})` -> path of an original-format local JSON export
- `offline_catalogue_import({json})` -> catalogue summary. JSON `{skills:[{id,name,class?,cooldown_ms?,specialties?:[{slot,name,description}]}],npcs:[{id,name,boss?,dummy?,berserk_seconds?}]}`
- `offline_summary({id,multiline})` -> clipboard-ready text; null id means live report
- `offline_copy_text({text})` -> copies up to 1 MiB through the native Windows clipboard without moving keyboard focus
- `offline_action({action,summary?})` -> status; actions `save`, `reset`, `clear`, `open_data_folder`; `summary:true` requests compact aggregates, default full for existing callers
- `pvp_logs({query})` -> `{items,total}` with optional `search`, `kind` (`kill`, `assist`, `death`), `offset` and `limit`
- `pvp_log({id})` -> the saved outcome summary, participants, attribution evidence and full combat report for that outcome
- `pvp_log_delete({ids})` -> deleted count; only selected native PvP IDs
- `pvp_action({action})` -> PvP status; `clear` resets the live score and feed, and `reset_farming` resets the session Abyss Points counter

## PvP outcomes

The PvP overlay becomes active on observed combat between the local player and
another identified player. Totals and the recent feed survive a zone change
within the capture session. With auto-save enabled, outcomes are saved in `offline/pvp` and
included when a native backup includes logs. Age and disk-size limits apply
at startup. The general fight library remains independent of outcome records.
The PvP status keeps its tracker context between fights in the same zone.
A zone change or a new attack on a monster after PvP goes idle clears that context.

The game can name a killer and killing skill in a death notice. When it
withholds the killer, a recent damage event may identify the last hitter.
An assist represents observed damage contribution to the player who died.
The outcome records identify whether attribution was observed, inferred or
unknown. Ranking Point and Abyss Point changes are matched by time only when
there is a single nearby death. The session Abyss Points total counts observed
increases in the character's currency balance. Until the first balance appears,
it uses changes in the weekly earnings counter. Both sources need a baseline.
Unknown facts are returned as null.

## Abyss overlay

`abyss` is null until capture observes entry to a Reshanta layer, and clears on
zone exit or disconnect. In Reshanta it contains `{zone_id, boss, report}`.
`boss` is null or `{id, npc_id, name}` for a field boss observed in local view
or damaged by the local player. The NPC must be in the bundled field boss
roster for the current map. The overlay offers a separate boss view and keeps
PvP selected by default. `abyss.report` is null until the live encounter
contains damage to that boss. The compact report includes only damage dealt
to or received from that boss. The ordinary report and saved logs keep their
existing target scope.

## Latest death

`last_death` is the local character's latest death this capture session, or null:
`{at_ms, last_hit}` with `at_ms` in epoch milliseconds. `last_hit` is the last damage the
local character took within the ten seconds before it, or null when none was recorded:
`{name, server_id, class, player}`. `player` is true only for a character observed by name;
its `server_id` was observed together with that name, and `class` comes from a class skill.
For the same `at_ms`, a missing `server_id` can become known on a later poll when it is
observed directly on the same named entity. Later party roster matches alone do not
complete it. Once set, the server is never replaced.
A monster or unidentified source has a null name and server. This shortcut uses the
last hit observation. It is kept apart from the fight log
(a reset, a fight ending or a party filter never drops it), is not saved, and is never part
of a recording. See [Shugo.gg profile links](SHUGO_PROFILES.md).

## Report

`{id,label,started_ms,duration_ms,end_reason,zone_id,run_id,party_id,players,targets,events,buffs,hp,highlights,warnings,coverage}`.
Optional/unknown facts are null, never invented. Full reports add
`detail_level:"full"`, `event_count`, `events_truncated` and
`event_window_start_ms`. Live status limits event detail to the latest 25,000
observations; its player totals and buff/HP spans still use the full encounter.
Saved/inspected reports preserve every recorded event.

Live meter reports count all outgoing targets by default. `target_mode:"boss"`
selects boss/training-dummy damage when those targets exist, falling back to all
targets otherwise. Saved and inspected meter reports use the corresponding
`bossOnly` flag. Player totals, DPS and skills share that native filter. Raw events
and target observations stay intact for complete inspection.

An identified boss's first positive hit from the local player or group starts a
new encounter even when path combat is still active. The preceding ordinary
encounter ends with `end_reason:"boss_pull"` and follows the normal auto-save
preference. The boss's `started_ms`, elapsed duration, DPS denominator and timer
observations therefore begin at that boss engagement; earlier path damage and
time are kept out. Existing boss phases retain their original encounter clock.

In Ludra, the raid roster covers both miniboss arenas. The meter uses damage
dealt to or received from Rahu or Ketu by the local character to identify their
fight. A bounded buffer keeps verified teammates' opening hits on that boss for
up to ten seconds. During the split, add damage counts for raid members observed
fighting that boss. Eternal Ludra starts a new encounter with the full raid.

Ordinary encounters end with `end_reason:"despawn"` when every engaged target
has a confirmed death and an observed defeat removal (reason 3 in the `source`
field of a `despawn` observation). The final removal timestamp fixes
the encounter duration, and subsequent outgoing damage starts a new encounter.
Removing one target keeps the encounter open while another remains. A fresh
spawn or positive hit clears that target's earlier removal. Removal alone does
not mark a target dead. Other removal reasons, including reason 1 even at zero
HP, leave idle detection in charge. A living or unconfirmed target leaving view keeps idle
detection in charge. Idle encounters include the full configured timeout after
the last eligible positive outgoing damage; healing and incoming damage do not
extend that deadline, and a late poll does not lengthen it. Boss phase/reset grace
and training-dummy caps retain their separate behavior.

Boss defeat reports freeze at the confirmed death observation, including any
interval after the final hit. The phase-transition grace delays completion without
extending that denominator; a live phase cancels the pending defeat.

Repeated complete private-attribute records can identify the local entity before
its name/server metadata arrives, including records with no changed attributes.
Conflicting entity IDs invalidate that fallback; an explicit self record remains
authoritative. Missing display metadata does not block damage collection.

Before self identity is known, up to 2,000 startup observations are held in memory
for at most ten seconds. Once verified, that character's eligible buffered damage
and target lifecycle observations replay chronologically at their original times.
Verified party damage remains available immediately. Historical identity and
party snapshots prevent later membership from admitting earlier unrelated damage.
Recovery corrects provisional encounter history and preserves distinct completed
pulls. Replaced provisional files move to `logs/superseded` after corrected saves,
retaining their data without letting startup reindex them as duplicate fights.
Expired entries and explicitly cleared startup observations are discarded.
Unverified damage cannot start a pull or appear in a report.

Compact reports add `detail_level:"summary"` and the total `event_count`, and
retain players, skills, targets, highlights, coverage and warnings. Their `events`
and `buffs` arrays are deliberately empty. `hp` contains at most two current-HP
observations per target: first/last in the 20 seconds ending at that target's latest
HP observation, sorted by time. These endpoints preserve the meter's HP-slope
estimate without transmitting the full HP timeline. Timeline views must request
full detail. `events_truncated:false` in a summary does not mean that its detail
arrays describe the complete encounter.

Player: `{id,name,class,local,party,server_id,level,gear_score,combat_power,damage,healing,received,deaths,casts,hits,crits,back,front,perfect,double,parry,multi,edps,adps,current_dps,active_pct,skills,targets}`.

Every player's gear score and combat power, the local player's included, retain their
last recorded roster values for the exact verified server and character name, including
during solo encounters and after that player leaves the group. Startup recovers this
metadata from recent native logs (at most 128 files and 32 MiB total, up to 1024
characters, preferring the local player within each log). Roster values are remembered
on receipt, including lobby snapshots before any member deals damage, so a roster clear
before the first hit does not lose that observation. Current roster values
refresh it, replacing the least recently observed entry when the store is full. An unknown
server, a placeholder name or a different server/name cannot borrow another character's
values. Players never observed in a group roster have null values: no other native
record supplies combat power. This is last observed profile metadata, not a fresh
equipment lookup.
Skill: `{id,name,damage,healing,received,casts,hits,crits,back,front,perfect,double,parry,multi,min,max,avg,cast_gap_ms,charge,specialties}`.
Player target: `{id,name,damage,healing,received}`.
Target: `{id,npc_id,name,boss,dummy,current_hp,max_hp,dead,damage,berserk_seconds}`.
Event: `{at_ms,kind,source?,target?,skill?,amount?,hit_count?,critical?,back?,front?,perfect?,double?,parry?,instance?,duration_ms?,current_hp?,max_hp?,zone_id?,charge?}`; kinds damage, heal, cast, buff, buff_end, hp, death, revive, zone, reset, spawn, position. Position may add x/y.
Buff span: `{source,target,skill,instance,start_ms,end_ms}`; still active has null end_ms.
HP sample: `{entity,at_ms,current,max}`.
Highlight: `{kind,player,value,at_ms?}` (biggest_hit,first_hit,healing,healing_received,damage_taken).
Coverage is a set of booleans for observed packet families; UI must explain unavailable data rather than render fabricated rates/readiness.

## Settings

`dps_mode`: encounter/active; `target_mode`: all/boss; `party_only`: boolean;
`idle_timeout_seconds`: 1..600; `dummy_length_seconds`: 0 or 10..300;
`dummy_cooldown_seconds`: 0..300; `auto_save`: boolean; `refresh_ms`: 50..1000;
`opacity`: .15..1; `scale`: .75..2; `fade_after_seconds`: 0..600 (default 30; 0 never fades);
`fade_opacity`: .05..1; `hide_names`, `compact_strip`, `boss_alerts`, `event_alerts`: boolean;
`region`: global/twkr; `locale`: en/pt-BR/pt/de/es/fr/ja/ko/zh/ru;
`hotkeys`: {toggle_overlay,toggle_lock,reset,copy_summary,compact_strip};
`presets`: [{id,name,class,keybind,bars:[{id,name,mode:cooldowns/buffs/both,skills:number[],x,y,icon_size,appearance:icons/bars,hidden}]}];
`active_preset`: string or null;
`alerts`: [{id,name,enabled,at_ms?,repeat_seconds?,lead_seconds,volume,sound}].
Unknown names are refused, except a setting an earlier version saved and a later one removed
(`hide_on_escape`, 0.7.60), which is dropped so its settings file and backups still load.
Alert times are user-defined local schedules; game observations may supplement them.
Global setting behavior is applied by native backend/overlay host. Frontend may use CSS for scale/opacity/compact and sound playback for due local alerts.

`target_mode` selects all targets or boss/training-dummy targets across live and
saved meter views. It changes aggregation without discarding recorded events.

On the first startup with the all-target migration, every profile sets
`target_mode` to `all` once and preserves its other validated preferences. The
profile-local `target-scope-migration.json` records completion separately from
settings, keeping preferences readable by older versions. Later explicit target
choices survive restarts and native backup restores within that profile. A
failed preference write leaves the migration pending; startup cannot continue
until both the preferences and completion marker are durable.

The translated interface supports `en` and `pt-BR`. Legacy `pt` resolves to
Brazilian Portuguese; other saved language values remain valid and render with
English fallback. Only an explicit language selection changes that preference.
Language does not change the game region or schedule time zone.

`ui_preferences()` returns `{locale}` from saved settings without building a
combat report. Every successful `offline_configure` emits the app-wide
`ui-preferences-changed` invalidation event after persistence. Consumers reread
preferences rather than treating event payloads as snapshots. Failed saves emit
no event. The native tray, window titles and copied combat summaries use the
same saved preference; recording and log serialization remain language-neutral.

Trackers status: array `{bar_id,skill,name,remaining_ms,kind:cooldown/buff,source,target,estimated,basis}`. Cooldown values need three consistent observed wall-clock slopes or an imported catalogue duration; raw wire units are never silently called milliseconds. Buff durations come from the actual observed effect record, including outside combat.
Alerts status: array `{id,name,due_ms,remaining_ms,sound,volume}`.
Catalogue summary: `{skills,npcs}` counts. Library metadata: `{id,label,started_ms,duration_ms,damage,dps,players,boss,zone_id,run_id,end_reason}`.

Players and skills additionally expose `direct_hits`, `critical_hits_observed`,
`flags_observed`, and `inferred_casts`. Crit-rate denominator is
`critical_hits_observed`; positional-rate denominator is `flags_observed`.
Unavailable flag counters are null. Native cast totals use observed skill-start
notices only and remain null when none were recorded for a skill. `inferred_casts`
is retained for compatibility and is zero for new native reports. `active_pct` uses one-second
bins containing outgoing damage/healing; `activity_method` describes this approximation.
Skill variants remain separate and known charged skills expose their actual release
stage. Numeric variant choices are observed; descriptions need local catalogue data.

For damage-only tables, players and skills expose `damage_hits`, `damage_crits`
and `damage_critical_hits_observed`. Hits count outgoing damage observations,
including periodic ticks; crit numerator/denominator count only direct damage
with an observed crit flag. Healing and incoming damage never contribute to these
fields. `damage_crits` is null when no direct damage crit flags were observed.

## Group additions

There is no separate Group window: the DPS meter shows the party room. The
`group_ready`, `group_show`, `group_hide` and `group_fit` commands and the
`group_*` fields of `overlay_status` were removed with it.

`group_status.room` is true for an active capture with a structured roster carrying
party ID, lobby title, capacity (1–12) and at least one member. Unclassified party
members alone are insufficient. `group_status.run` reports the observed dungeon run:
`phase` (`unknown`, `outside`, `running`, `cleared`), `dungeon_id`, `run_id` and the
last `zone_id`. `group_status.dungeon_id` is the dungeon named by the roster header, or
null when that field is zero or no structured roster is held. `group_status.preparing` is
`room && dungeon_id != null` with `run.phase` `unknown` or `outside`; the meter then opens
on the room, with a Group and DPS switch to the live meter. See [group protocol](GROUP_PROTOCOL.md) for the run evidence.

Existing group_status remains authoritative. Members gain `character_id` (string),
`slot`, `group_index`, `ready_observed_ms`; Group status gains `ready_check` with
`active`, `started_ms`, `observed_ms`, `oldest_observed_ms`, `expires_ms`, `source`, `supported`.
The member-ready packet does not prove a timed round's active/start/expiry state;
those fields remain null. `observed_ms` is the last observed member readiness update;
`oldest_observed_ms` gives the age of the oldest state contributing to the summary.
Readiness is tri-state: null = not observed, false = observed not ready, true =
observed ready. Membership/GS/CP flags must never be treated as readiness.
Inspections may expose verified CP/server when present. No applicant automation is
claimed without an observed layout.

## UI ownership

All UI design/layout/interaction implementation is by Opus 5.5 High. Primary agent
owns Rust collection/aggregation/storage/native command implementation and this API.
Existing app, replay, Group automation, borderless windows, focus gating and tray
must continue working. No computer use or game interaction while user plays.
