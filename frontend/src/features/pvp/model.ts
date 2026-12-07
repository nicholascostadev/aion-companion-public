import type { Tone } from '../../components/ui/Badge';
import { UNKNOWN, type Formatters } from '../../i18n/formatters';
import type { Translate } from '../../i18n/provider';
import { canonicalClass, skillArt } from '../../lib/gameArt';
import type { EntityId } from '../../types/offline';
import type {
  PvpAttribution,
  PvpDetail,
  PvpKind,
  PvpPlayer,
  PvpStatus,
  PvpSummary,
} from '../../types/pvp';

/*
 * How a PvP event reads, the same on the meter and in the workspace. A fact native did not
 * observe stays unavailable (a dash, with the word in its title), never a zero; names follow
 * the reader's privacy choice.
 */

type T = Translate<'pvp'>;

export const KIND_TONES: Record<PvpKind, Tone> = {
  kill: 'success',
  assist: 'info',
  death: 'danger',
};

/** Ink for a kind's figure or tag text. */
export const KIND_INK: Record<PvpKind, string> = {
  kill: 'text-success',
  assist: 'text-info',
  death: 'text-danger',
};

/** The canonical class (the game's internal names mapped), or the native word, or null. */
export const classOf = (player: Pick<PvpPlayer, 'class'> | null) =>
  player ? (canonicalClass(player.class) ?? player.class) : null;

/**
 * A player's name as the reader may see it. With hidden names, a player is their class
 * (or "Hidden player"); an observed name is verbatim; a name the game never sent is
 * "Unknown player".
 */
export function playerName(player: PvpPlayer | null, hideNames: boolean, t: T): string {
  if (!player) return t(($) => $.player.unknown);
  if (hideNames) {
    const cls = classOf(player);
    return cls ? t(($) => $.player.hiddenClass, { class: cls }) : t(($) => $.player.hidden);
  }
  return player.name ?? t(($) => $.player.unknown);
}

/** A figure native may not have sent: the formatted value, or a dash. */
export const maybe = (value: number | null, format: (n: number) => string) =>
  value === null ? UNKNOWN : format(value);

/** Points gained or lost, signed: `+12`, `−4`, `0`; unavailable is a dash. */
export function points(fmt: Formatters, value: number | null) {
  if (value === null) return UNKNOWN;
  const text = fmt.integer.format(Math.abs(value));
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

/** The title of a figure: its name, and "unavailable" when native did not send it. */
export const figureTitle = (t: T, label: string, value: number | null) =>
  value === null ? t(($) => $.unavailableFigure, { figure: label }) : label;

/** Combat power as the meter writes it (`312.4K CP`). */
export const combatPower = (t: T, fmt: Formatters, value: number | null) =>
  value === null ? UNKNOWN : t(($) => $.figures.cpValue, { value: fmt.compact.format(value) });

/** Abyss rank as a short word (`Rank 5`). */
export const abyssRank = (t: T, value: number | null) =>
  value === null ? UNKNOWN : t(($) => $.figures.rankValue, { rank: value });

/** Server id as written in the game's own lists; unavailable is a dash. */
export const server = (t: T, value: number | null) =>
  value === null ? UNKNOWN : t(($) => $.figures.serverValue, { server: value });

/** Your share of all damage in the event; null when nobody dealt any. */
export const share = (summary: Pick<PvpSummary, 'damage' | 'total_damage'>) =>
  summary.total_damage > 0 ? Math.min(1, summary.damage / summary.total_damage) : null;

/** Kills · Deaths · Assists as the game writes them: `3/1/2`. */
export const kda = (status: Pick<PvpStatus, 'kills' | 'deaths' | 'assists'>) =>
  `${status.kills}/${status.deaths}/${status.assists}`;

/** Kill participation, the words beside a kill or death that native only inferred. */
export function attributionNote(t: T, kind: PvpKind, attribution: PvpAttribution) {
  if (attribution === 'observed') return null;
  if (attribution === 'inferred')
    return {
      label: t(($) => $.attribution.inferred),
      title:
        kind === 'death'
          ? t(($) => $.attribution.inferredDeathTitle)
          : t(($) => $.attribution.inferredTitle),
    };
  return {
    label: t(($) => $.attribution.unknown),
    title: t(($) => $.attribution.unknownTitle),
  };
}

/** The others besides you and the opponent, as a short line (`+2 others`), or null for none. */
export const othersLine = (t: T, summary: Pick<PvpSummary, 'other_attackers'>) =>
  summary.other_attackers > 0
    ? t(($) => $.figures.others, { count: summary.other_attackers })
    : null;

/**
 * Who each entity in an event is, as the reader may see them: participants by their
 * observed name (or class while names are hidden), anyone else in the report by its name.
 */
export function eventNames(
  detail: PvpDetail,
  hideNames: boolean,
  t: Parameters<typeof playerName>[2],
) {
  const names = new Map<string, string>();
  for (const player of detail.report.players)
    names.set(
      String(player.id),
      hideNames
        ? playerName({ ...EMPTY_PLAYER, class: player.class }, true, t)
        : (player.name ?? ''),
    );
  for (const p of detail.participants) names.set(String(p.id), playerName(p, hideNames, t));
  for (const target of detail.report.targets)
    if (!names.has(String(target.id)) && target.name) names.set(String(target.id), target.name);
  if (hideNames)
    names.set(
      String(detail.local_id),
      t(($) => $.player.you),
    );
  return (id: EntityId | null | undefined) =>
    id === null || id === undefined
      ? t(($) => $.player.unknown)
      : names.get(String(id)) || t(($) => $.player.entity, { id: String(id) });
}

const EMPTY_PLAYER = {
  id: 0,
  name: null,
  class: null,
  server_id: null,
  gear_score: null,
  combat_power: null,
  abyss_rank: null,
  max_hp: null,
};

/** Skill names from the report's own skill rows, then the verified artwork's catalogue name. */
export function skillNames(detail: PvpDetail, t: Parameters<typeof playerName>[2]) {
  const names = new Map<string, string>();
  // Native may name the killing skill when no damage row does.
  if (detail.kill_skill !== null && detail.kill_skill_name)
    names.set(String(detail.kill_skill), detail.kill_skill_name);
  for (const player of detail.report.players)
    for (const skill of player.skills) if (skill.name) names.set(String(skill.id), skill.name);
  return (id: EntityId | null | undefined) => {
    if (id === null || id === undefined) return t(($) => $.detail.unknownSkill);
    return (
      names.get(String(id)) ?? skillArt(id)?.name ?? t(($) => $.detail.skillId, { id: String(id) })
    );
  };
}
