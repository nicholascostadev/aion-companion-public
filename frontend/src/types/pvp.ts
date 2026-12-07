import type { CombatReport } from './offline';

/*
 * Player-versus-player DTOs, as native reports them in `offline_status.pvp` and the
 * `pvp_*` commands. Every payload passes through `lib/pvpNormalize.ts`. A fact the game did
 * not send is `null` (unavailable), never zero and never implied.
 */

/** How a fight ended for you: you killed the opponent, helped kill them, or died. */
export type PvpKind = 'kill' | 'assist' | 'death';
export const PVP_KINDS: readonly PvpKind[] = ['kill', 'assist', 'death'];

/**
 * How native knows who landed the kill: read from the game's own report (`observed`),
 * reasoned from the last hits it recorded (`inferred`), or not known (`unknown`).
 */
export type PvpAttribution = 'observed' | 'inferred' | 'unknown';

/** A player as native observed them; every fact the game did not send is null. */
export interface PvpPlayer {
  id: number;
  name: string | null;
  class: string | null;
  server_id: number | null;
  gear_score: number | null;
  combat_power: number | null;
  abyss_rank: number | null;
  max_hp: number | null;
}

/** One finished PvP event: a kill, an assist or a death. */
export interface PvpSummary {
  id: string;
  kind: PvpKind;
  /** Wall-clock time the event ended (epoch ms). */
  at_ms: number;
  duration_ms: number;
  zone_id: number | null;
  /** The player you killed or helped kill, or who killed you; null when not observed. */
  opponent: PvpPlayer | null;
  /** Your damage to the opponent (kill, assist) or theirs to you (death). */
  damage: number;
  /** Every attacker's damage in the event. */
  total_damage: number;
  /** Attackers besides you and the opponent. */
  other_attackers: number;
  /**
   * Points that changed around this outcome, signed. Associated by time with the event, not
   * confirmed by the game as its reward.
   */
  ranking_points: number | null;
  abyss_points: number | null;
  attribution: PvpAttribution;
}

/** `offline_status.pvp`: the session's PvP tally and its latest events. */
export interface PvpStatus {
  /** Player combat is under way right now. */
  active: boolean;
  /**
   * PvP context: player combat was observed in this zone, gaps between fights included. It
   * clears on a zone change or renewed PvE once player combat is idle. Older natives send
   * none; it then follows `active`.
   */
  context: boolean;
  kills: number;
  deaths: number;
  assists: number;
  dealt: number;
  taken: number;
  /** Your ranking points total as the game last reported it; null when it sent none. */
  ranking_points: number | null;
  /**
   * Abyss Points gained since the counter was last reset, derived from increases of the
   * game's weekly counter; null when the game sent none.
   */
  abyss_points: number | null;
  abyss_points_per_hour: number | null;
  /** Newest first. */
  recent: PvpSummary[];
  error: string | null;
}

export interface PvpLogQuery {
  search?: string;
  kind?: PvpKind;
  offset?: number;
  limit?: number;
}

export interface PvpLogPage {
  items: PvpSummary[];
  total: number;
}

/** A participant of an event and the damage they dealt in it. */
export interface PvpParticipant extends PvpPlayer {
  damage: number;
}

/** `pvp_log`: one saved event with its participants and its combat report. */
export interface PvpDetail {
  summary: PvpSummary;
  /** Your entity id in the report. */
  local_id: number;
  victim_id: number;
  /** Who landed the final blow; null when not observed. */
  killer_id: number | null;
  /** The skill of the final blow; null when not observed. */
  kill_skill: number | null;
  /** The killing skill's name when native knows it but no damage row names it. */
  kill_skill_name: string | null;
  /** Damage the victim's shields absorbed; null when not observed. */
  shield_absorbed: number | null;
  participants: PvpParticipant[];
  report: CombatReport;
}

export type PvpActionName = 'clear' | 'reset_farming';

/** When the in-game tracker bars show. */
export type PvpTrackers = 'fights' | 'cooldowns' | 'always';
/** How saved PvP history is trimmed at startup. */
export type PvpRetention = 'off' | 'age' | 'size';

/** The history filters: free text and one outcome, or every outcome. */
export interface PvpFilters {
  search: string;
  kind: PvpKind | null;
}

/** The one event the history has opened in full, while it reads or once it has. */
export interface OpenedEvent {
  id: string;
  detail: PvpDetail | null;
  loading: boolean;
  error: string;
}

/** The saved PvP history as the workspace holds it (see `usePvpHistory`). */
export interface PvpHistoryState {
  filters: PvpFilters;
  setFilters: (patch: Partial<PvpFilters>) => void;
  items: PvpSummary[];
  total: number | null;
  loading: boolean;
  error: string;
  more: boolean;
  loadMore: () => void;
  refresh: () => void;
  opened: OpenedEvent | null;
  open: (id: string) => void;
  close: () => void;
  remove: (ids: string[]) => Promise<boolean>;
}
