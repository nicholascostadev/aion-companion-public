import { useEffect, useMemo, useState } from 'react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Meter } from '../../components/ui/Data';
import { SearchInput, Select } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';
import { Pressable } from '../../components/ui/Pressable';
import { UNKNOWN } from '../../i18n/formatters';
import { useFormat, useTranslation } from '../../i18n/provider';
import { foldText } from '../settings/categories';
import { cn } from '../../lib/cn';
import type { ReportEvent } from '../../types/offline';
import type { PvpDetail } from '../../types/pvp';
import { eventNames, playerName, skillNames } from './model';

/** Event groups the replay filters by; every native kind belongs to one. */
export const REPLAY_KINDS = [
  'damage',
  'heal',
  'buff',
  'debuff',
  'dispel',
  'cast',
  'death',
  'other',
] as const;
export type ReplayKind = (typeof REPLAY_KINDS)[number];

export const replayKind = (kind: string): ReplayKind =>
  kind === 'damage' ||
  kind === 'heal' ||
  kind === 'cast' ||
  kind === 'death' ||
  kind === 'debuff' ||
  kind === 'dispel'
    ? kind
    : kind === 'buff' || kind === 'buff_end'
      ? 'buff'
      : kind === 'debuff_end'
        ? 'debuff'
        : kind === 'revive'
          ? 'death'
          : 'other';

const KIND_TINTS: Record<ReplayKind, string> = {
  damage: 'bg-ember/16 text-ember-ink',
  heal: 'bg-jade/16 text-jade-ink',
  buff: 'bg-sky/16 text-sky-ink',
  debuff: 'bg-berry/16 text-berry-ink',
  dispel: 'bg-fern/16 text-fern-ink',
  cast: 'bg-iris/16 text-iris-ink',
  death: 'bg-rose/16 text-rose-ink',
  other: 'bg-ink/8 text-ink-3',
};

/** The rows the event list draws at most; the filters narrow the rest. */
const MAX_ROWS = 400;
/** Replay speed: fight milliseconds per wall-clock millisecond. */
const SPEED = 1;

/** Latest HP sample of `entity` at or before `at`; null when none was recorded. */
function hpAt(detail: PvpDetail, entity: number, at: number) {
  let found: { current: number; max: number } | null = null;
  for (const sample of detail.report.hp) {
    if (String(sample.entity) !== String(entity) || sample.at_ms > at) continue;
    found = { current: sample.current, max: sample.max };
  }
  return found;
}

/**
 * The event's replay: a clock that plays or scrubs through the fight, the HP of you and the
 * victim at that moment, and every recorded event with its time, filterable by kind,
 * participant and words. Events after the clock are dimmed; pressing one moves the clock
 * there. A shield or the game's own outcome on a hit shows only when native observed it.
 */
export function PvpReplay({ detail, hideNames }: { detail: PvpDetail; hideNames: boolean }) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const { report } = detail;
  const duration = Math.max(report.duration_ms, ...report.events.map((e) => e.at_ms), 0);
  const [at, setAt] = useState(duration);
  // Playing: the clock time and wall-clock moment the play started from.
  const [run, setRun] = useState<{ from: number } | null>(null);
  const playing = run !== null;
  const [kinds, setKinds] = useState<ReplayKind[]>(['damage', 'heal', 'debuff', 'dispel', 'death']);
  const [who, setWho] = useState('');
  const [search, setSearch] = useState('');
  const nameOf = useMemo(() => eventNames(detail, hideNames, t), [detail, hideNames, t]);
  const skillOf = useMemo(() => skillNames(detail, t), [detail, t]);

  useEffect(() => {
    if (!run) return;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const next = Math.min(duration, run.from + (now - start) * SPEED);
      setAt(next);
      if (next >= duration) setRun(null);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [run, duration]);

  const words = foldText(search).split(/\s+/).filter(Boolean);
  const events = report.events.filter((event) => {
    if (!kinds.includes(replayKind(event.kind))) return false;
    if (who && String(event.source) !== who && String(event.target) !== who) return false;
    if (!words.length) return true;
    const text = foldText(
      `${nameOf(event.source)} ${nameOf(event.target)} ${event.skill == null ? '' : skillOf(event.skill)}`,
    );
    return words.every((word) => text.includes(word));
  });
  const shown = events.slice(0, MAX_ROWS);
  const lanes = [
    {
      id: detail.local_id,
      label: hideNames ? t(($) => $.player.you) : nameOf(detail.local_id),
    },
    ...(detail.victim_id !== detail.local_id
      ? [{ id: detail.victim_id, label: nameOf(detail.victim_id) }]
      : []),
  ];
  const toggleKind = (kind: ReplayKind) =>
    setKinds((current) =>
      current.includes(kind) ? current.filter((k) => k !== kind) : [...current, kind],
    );

  return (
    <section aria-labelledby="pvp-replay" className="flex flex-col gap-3" data-ui="pvp-replay">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="pvp-replay" className="m-0 text-lg">
          {t(($) => $.replay.title)}
        </h3>
        {report.events_truncated && (
          <span className="text-xs text-warn">{t(($) => $.replay.truncated)}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="primary"
          icon={<Icon name={playing ? 'pause' : 'play'} size={14} />}
          disabled={duration <= 0}
          onClick={() => setRun(playing ? null : { from: at >= duration ? 0 : at })}
        >
          {playing ? t(($) => $.replay.pause) : t(($) => $.replay.play)}
        </Button>
        <input
          type="range"
          className="h-8 min-w-40 flex-1 cursor-pointer accent-accent"
          min={0}
          max={Math.max(1, duration)}
          step={100}
          value={Math.min(at, duration)}
          aria-label={t(($) => $.replay.clock)}
          aria-valuetext={fmt.preciseClock(at)}
          onChange={(e) => {
            setRun(null);
            setAt(Number(e.target.value));
          }}
        />
        <output className="text-sm font-semibold text-ink figures" aria-live="off">
          {fmt.preciseClock(at)} / {fmt.preciseClock(duration)}
        </output>
      </div>
      <div className="grid gap-2 @xl:grid-cols-2">
        {lanes.map((lane) => {
          const hp = hpAt(detail, lane.id, at);
          const fraction = hp && hp.max > 0 ? Math.max(0, Math.min(1, hp.current / hp.max)) : null;
          return (
            <div key={lane.id} className="flex flex-col gap-1" data-lane={lane.id}>
              <span className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-ink-2">{lane.label}</span>
                <span className="text-ink-3 figures">
                  {hp
                    ? `${fmt.integer.format(hp.current)} / ${fmt.integer.format(hp.max)}`
                    : t(($) => $.replay.hpUnknown)}
                </span>
              </span>
              <Meter
                fraction={fraction}
                tone={lane.id === detail.victim_id ? 'bad' : 'good'}
                label={t(($) => $.replay.hpOf, { name: lane.label })}
                size="sm"
              />
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {REPLAY_KINDS.map((kind) => (
          <Chip
            key={kind}
            size="xs"
            pressed={kinds.includes(kind)}
            onPressedChange={() => toggleKind(kind)}
            count={report.events.filter((e) => replayKind(e.kind) === kind).length}
          >
            {t(($) => $.replay.kinds[kind])}
          </Chip>
        ))}
        <Select
          size="sm"
          wrapperClassName="w-44"
          aria-label={t(($) => $.replay.participant)}
          value={who}
          onChange={(e) => setWho(e.target.value)}
        >
          <option value="">{t(($) => $.replay.everyone)}</option>
          {detail.participants.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {playerName(p, hideNames, t)}
            </option>
          ))}
        </Select>
        <SearchInput
          size="sm"
          wrapperClassName="min-w-40 flex-1"
          className="w-full"
          aria-label={t(($) => $.replay.search)}
          placeholder={t(($) => $.replay.searchPlaceholder)}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {shown.length ? (
        <ol
          className="m-0 flex max-h-[28rem] list-none flex-col overflow-y-auto rounded-lg border border-line-soft p-1"
          aria-label={t(($) => $.replay.events)}
        >
          {shown.map((event, index) => (
            <li key={`${event.at_ms}:${index}`}>
              <EventRow
                event={event}
                past={event.at_ms <= at}
                local={detail.local_id}
                nameOf={nameOf}
                skillOf={skillOf}
                onSeek={() => {
                  setRun(null);
                  setAt(event.at_ms);
                }}
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="m-0 rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-ink-3">
          {report.events.length ? t(($) => $.replay.noMatch) : t(($) => $.replay.noEvents)}
        </p>
      )}
      {events.length > MAX_ROWS && (
        <p className="m-0 text-xs text-ink-3">
          {t(($) => $.replay.limited, {
            shown: fmt.integer.format(MAX_ROWS),
            total: fmt.integer.format(events.length),
          })}
        </p>
      )}
    </section>
  );
}

function EventRow({
  event,
  past,
  local,
  nameOf,
  skillOf,
  onSeek,
}: {
  event: ReportEvent;
  past: boolean;
  local: number;
  nameOf: (id: ReportEvent['source']) => string;
  skillOf: (id: ReportEvent['skill']) => string;
  onSeek: () => void;
}) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const kind = replayKind(event.kind);
  const mine = String(event.source) === String(local);
  return (
    <Pressable
      className={cn(
        'grid w-full grid-cols-[4.5rem_5rem_minmax(0,1fr)_auto] items-baseline gap-x-2 rounded-sm px-2 py-1 text-xs',
        'transition-[background-color,opacity] duration-150 hover:bg-row-hover',
        !past && 'opacity-45',
      )}
      data-kind={event.kind}
      data-state={past ? 'past' : 'ahead'}
      aria-label={t(($) => $.replay.seek, {
        time: fmt.preciseClock(event.at_ms),
      })}
      onClick={onSeek}
    >
      <span className="text-ink-3 figures">+{fmt.preciseClock(event.at_ms)}</span>
      <span className={cn('w-fit rounded-xs px-1 text-2xs font-semibold', KIND_TINTS[kind])}>
        {t(($) => $.replay.kindWords[kind])}
      </span>
      <span className="min-w-0 text-ink-2">
        <span className={cn('font-semibold', mine ? 'text-accent' : 'text-ink')}>
          {nameOf(event.source)}
        </span>
        {event.target != null && event.target !== event.source && (
          <>
            {' '}
            <span className="text-ink-4" aria-hidden="true">
              →
            </span>{' '}
            <span className="font-semibold text-ink">{nameOf(event.target)}</span>
          </>
        )}
        {event.skill != null && <span className="text-ink-3"> · {skillOf(event.skill)}</span>}
        {event.outcome && (
          <Badge shape="tag" tone="danger" className="ml-1.5 align-middle">
            {t(($) => $.replay.outcome, {
              outcome: event.outcome.replace(/_/g, ' '),
            })}
          </Badge>
        )}
        {event.death_killer_name && (
          <span className="ml-1.5 text-ink-3">
            {t(($) => $.replay.killerNamed, { name: event.death_killer_name })}
          </span>
        )}
      </span>
      <span className="text-right whitespace-nowrap figures">
        {event.amount == null ? (
          kind === 'damage' || kind === 'heal' ? (
            <span className="text-ink-4">{UNKNOWN}</span>
          ) : null
        ) : (
          <b className={cn('font-semibold', kind === 'heal' ? 'text-jade-ink' : 'text-ink')}>
            {fmt.integer.format(event.amount)}
          </b>
        )}
        {event.critical && (
          <span className="ml-1 text-2xs font-semibold text-warn">{t(($) => $.replay.crit)}</span>
        )}
        {event.shield_absorbed != null && (
          <span className="ml-1 text-2xs text-sky-ink">
            {t(($) => $.replay.shielded, {
              value: fmt.integer.format(event.shield_absorbed),
            })}
          </span>
        )}
      </span>
    </Pressable>
  );
}
