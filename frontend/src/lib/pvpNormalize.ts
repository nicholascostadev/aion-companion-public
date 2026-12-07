import {
  PVP_KINDS,
  type PvpAttribution,
  type PvpKind,
  type PvpLogPage,
  type PvpParticipant,
  type PvpPlayer,
  type PvpStatus,
  type PvpSummary,
} from '../types/pvp';

/*
 * Native PvP payloads are untrusted shapes. A fact that is absent, null or malformed is
 * `null` (unavailable): points, ranks and gear are never read as zero when the game did not
 * send them, and an attribution native did not state is `unknown`, never confirmed.
 */

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Bag) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
/** A count or total native always sends; malformed reads as nothing counted. */
const count = (value: unknown) => Math.max(0, num(value) ?? 0);
const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null;
/** Native ids are u32 where 0 means "not observed". */
const id = (value: unknown): number | null => {
  const n = num(value);
  return n === null || n === 0 ? null : n;
};
const present = <T>(items: (T | null)[]): T[] => items.filter((item): item is T => item !== null);

const isKind = (value: unknown): value is PvpKind => PVP_KINDS.includes(value as PvpKind);
const attribution = (value: unknown): PvpAttribution =>
  value === 'observed' || value === 'inferred' ? value : 'unknown';

export function normalizePvpPlayer(value: unknown): PvpPlayer | null {
  if (!value || typeof value !== 'object') return null;
  const v = bag(value);
  const entity = id(v.id);
  if (entity === null) return null;
  return {
    id: entity,
    name: str(v.name),
    class: str(v.class),
    server_id: id(v.server_id),
    gear_score: num(v.gear_score),
    combat_power: num(v.combat_power),
    abyss_rank: num(v.abyss_rank),
    max_hp: num(v.max_hp),
  };
}

export function normalizePvpParticipant(value: unknown): PvpParticipant | null {
  const player = normalizePvpPlayer(value);
  return player && { ...player, damage: count(bag(value).damage) };
}

export function normalizePvpSummary(value: unknown): PvpSummary | null {
  const v = bag(value);
  const key = str(v.id) ?? (num(v.id) === null ? null : String(v.id));
  const at = num(v.at_ms);
  if (key === null || at === null || !isKind(v.kind)) return null;
  return {
    id: key,
    kind: v.kind,
    at_ms: at,
    duration_ms: count(v.duration_ms),
    zone_id: id(v.zone_id),
    opponent: normalizePvpPlayer(v.opponent),
    damage: count(v.damage),
    total_damage: count(v.total_damage),
    other_attackers: count(v.other_attackers),
    ranking_points: num(v.ranking_points),
    abyss_points: num(v.abyss_points),
    attribution: attribution(v.attribution),
  };
}

/** `offline_status.pvp`; null when native reports no PvP status (older engines). */
export function normalizePvpStatus(value: unknown): PvpStatus | null {
  if (!value || typeof value !== 'object') return null;
  const v = bag(value);
  return {
    active: v.active === true,
    context: typeof v.context === 'boolean' ? v.context || v.active === true : v.active === true,
    kills: count(v.kills),
    deaths: count(v.deaths),
    assists: count(v.assists),
    dealt: count(v.dealt),
    taken: count(v.taken),
    ranking_points: num(v.ranking_points),
    abyss_points: num(v.abyss_points),
    abyss_points_per_hour: num(v.abyss_points_per_hour),
    recent: present(list(v.recent).map(normalizePvpSummary)),
    error: str(v.error),
  };
}

export function normalizePvpPage(value: unknown): PvpLogPage {
  const v = bag(value);
  const items = present(list(v.items).map(normalizePvpSummary));
  return { items, total: Math.max(items.length, count(v.total)) };
}
