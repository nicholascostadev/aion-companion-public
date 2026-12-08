import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/Feedback';
import { Checkbox, Input, SearchInput, Select } from '../../components/ui/Field';
import { ClassIcon, ClassLabel } from '../../components/ui/GameArt';
import { Icon } from '../../components/ui/Icon';
import { CaptionState } from '../../components/ui/Overlay';
import { UNKNOWN } from '../../i18n/formatters';
import { useFormat, useTranslation, type Translate } from '../../i18n/provider';
import { classColor } from '../../lib/classColors';
import { cn } from '../../lib/cn';
import { powerText, rowChrome } from '../../lib/playerRow';
import type { GroupStatus } from '../../types/companion';
import { Chevron, Comparison, ComparisonSide, ReadyMark } from './GroupIcons';
import { InspectedProfiles } from './InspectedProfiles';
import {
  ago,
  PARTY_SIZE,
  roomClockTicks,
  rosterColumns,
  type Freshness,
  type MemberCard,
  type Party,
  type Room,
} from './model';

type Sort = 'slot' | 'gear' | 'power' | 'name';

/**
 * The party room as the DPS meter shows it before a run: the roster's own content, drawn
 * straight onto the meter's sheet under its caption (no panel or caption of its own).
 * `GroupCount` and `GroupState` are the pieces the caption carries. Every piece reads the one
 * `Room` (`groupRoom`) computed for this status and moment.
 */
interface Props {
  status: GroupStatus | null;
  room: Room;
  native: boolean;
  error: string;
  /** The clock readiness ages are measured against (`useGroupClock`). */
  now: number;
}

/** A clock for readiness ages; it ticks only while a readiness time is shown. */
export function useGroupClock(status: GroupStatus | null) {
  const [now, setNow] = useState(() => Date.now());
  const ticking = roomClockTicks(status);
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}

/** The roster's freshness in words. */
function useFreshness(freshness: Freshness) {
  const { t } = useTranslation(['group', 'common']);
  switch (freshness.kind) {
    case 'preview':
      return t(($) => $.freshness.preview);
    case 'capture':
      return t(($) => $.capture.label[freshness.capture], { ns: 'common' });
    case 'waiting':
      return t(($) => $.freshness.waitingForGroup);
    case 'live':
      return t(($) => $.freshness.live);
    case 'seen':
      return t(($) => $.freshness.seen, { ago: ago(freshness.ageMs, t) });
  }
}

/** Members over the room's size, for the caption: 3/5. */
export function GroupCount({ room }: { room: Room }) {
  const { t } = useTranslation('group');
  const members = room.cards.length;
  const { capacity } = room;
  return (
    <span
      className="shrink-0 text-2xs font-semibold text-ink-2 figures"
      aria-label={
        capacity === null
          ? t(($) => $.caption.members, { count: members })
          : t(($) => $.caption.membersOf, { members, count: capacity })
      }
    >
      {members}
      {capacity !== null && `/${capacity}`}
    </span>
  );
}

/** Readiness when observed, else how fresh the roster is, for the caption. */
export function GroupState({ room }: { room: Room }) {
  const { t } = useTranslation('group');
  const freshness = useFreshness(room.freshness);
  const { ready, readiness: state, oldestAge, untimed, stale, running } = room;
  if (!ready || !state)
    return (
      <CaptionState
        tone={stale ? 'warn' : running ? 'live' : 'muted'}
        title={t(($) => $.caption.readyChecksNotObserved)}
      >
        {freshness}
      </CaptionState>
    );
  return (
    <span
      data-state={state}
      className={cn(
        'shrink-0 text-2xs font-semibold whitespace-nowrap',
        state === 'all' ? 'text-success' : state === 'old' ? 'text-ink-3' : 'text-warn',
      )}
      title={[
        ready.known < ready.total
          ? t(($) => $.caption.readyKnownFor, { known: ready.known, total: ready.total })
          : t(($) => $.caption.memberReadiness),
        oldestAge !== null
          ? t(($) => $.caption.oldestObservation, { ago: ago(oldestAge, t) })
          : null,
        untimed > 0 ? t(($) => $.caption.untimed, { count: untimed }) : null,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      {t(($) => $.caption.ready, { count: ready.ready })}
    </span>
  );
}

function cardTitle(card: MemberCard, t: Translate<'group'>) {
  const heading = t(($) => $.member.heading, {
    name: card.name,
    className: card.className ?? t(($) => $.classUnknown),
  });
  const server =
    card.serverId === null
      ? t(($) => $.member.serverUnknown)
      : t(($) => $.member.server, { id: card.serverId });
  return `${heading}\n${
    card.slot === null ? server : t(($) => $.member.serverSlot, { server, slot: card.slot })
  }`;
}

/**
 * A member uses the meter's player row (`rowChrome`), so both keep one height: filled in its
 * class colour like a full meter bar, the solid class emblem, name over class, gear score and
 * level, with Combat Power where the meter shows DPS, then the ready mark. Names always show
 * here, hidden names or not: the room names who you group with.
 */
function Member({
  card,
  dim,
  below,
  compare,
  now,
}: {
  card: MemberCard;
  dim: boolean;
  below: boolean;
  now: number;
  compare?:
    | { checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }
    | undefined;
}) {
  const { t } = useTranslation('group');
  const fmt = useFormat();
  const chrome = rowChrome(classColor(card.className));
  return (
    <li
      className={cn(
        'grid bg-mark-fade-25',
        chrome.className,
        compare
          ? 'grid-cols-[1rem_1.375rem_minmax(0,1fr)_auto_1rem]'
          : 'grid-cols-[1.375rem_minmax(0,1fr)_auto_1rem]',
        dim && 'opacity-60',
      )}
      style={chrome.style}
      title={cardTitle(card, t)}
      data-hit="row"
      data-meter-row
    >
      {compare && (
        <Checkbox
          aria-label={t(($) => $.member.compare, { name: card.name })}
          checked={compare.checked}
          disabled={compare.disabled}
          onCheckedChange={(checked) => compare.onChange(checked)}
        />
      )}
      <span className="flex size-5.5 items-center justify-center">
        <ClassIcon name={card.className} size={22} solid />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1 text-xs font-semibold">
          <span className="truncate">{card.name}</span>
          {card.leader && (
            <span className="shrink-0 text-accent" title={t(($) => $.member.leader)}>
              <Icon name="leader" size={11} />
              <span className="sr-only">{t(($) => $.member.leader)}</span>
            </span>
          )}
          {below && (
            <Badge tone="warn" shape="tag">
              {t(($) => $.member.belowMin)}
            </Badge>
          )}
        </span>
        <span className="flex min-w-0 items-baseline gap-1 text-3xs whitespace-nowrap text-ink-3 figures">
          <span
            className={cn(
              'shrink-0',
              card.className ? 'font-semibold text-ink-2' : 'font-medium italic',
            )}
          >
            {card.className ?? t(($) => $.classUnknown)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="min-w-0 truncate">
            {t(($) => $.stats, {
              gearScore: fmt.maybe(card.gearScore),
              level: card.level ?? UNKNOWN,
            })}
          </span>
        </span>
      </span>
      <span
        className="flex flex-col items-end"
        title={
          card.combatPower === null
            ? t(($) => $.member.combatPowerUnknown)
            : t(($) => $.member.combatPower)
        }
      >
        <b
          className={cn(
            'text-xs leading-4 font-bold whitespace-nowrap figures',
            card.combatPower === null ? 'font-medium text-ink-3' : 'text-ink',
          )}
        >
          {powerText(card.combatPower, 'full', fmt)}
        </b>
        <span className="text-4xs font-semibold text-ink-3" aria-hidden="true">
          {t(($) => $.footer.unit)}
        </span>
        <span className="sr-only"> {t(($) => $.member.combatPower)}</span>
      </span>
      <ReadyMark
        ready={card.ready}
        observedMs={card.readyObservedMs}
        leader={card.leader}
        now={now}
      />
    </li>
  );
}

/**
 * One party of a split group: a quiet caps label over a hairline, its members over its size
 * at the end, then its rows. The section of members whose party is unknown spans the meter
 * and lays its rows out two wide when the parties do.
 */
function PartySection({ party, children }: { party: Party; children: ReactNode }) {
  const { t } = useTranslation('group');
  const heading = useId();
  const members = party.cards.length;
  const known = party.index !== null;
  return (
    <li className={cn('min-w-0', !known && '@min-[34rem]:col-span-2')}>
      <h3
        id={heading}
        className="mx-0.5 mt-0 mb-0.5 flex items-center gap-1.5 text-4xs leading-4 font-semibold tracking-caps text-ink-3 uppercase"
        title={known ? undefined : t(($) => $.party.unknownTitle)}
      >
        <span className="shrink-0">
          {known
            ? t(($) => $.party.label, { number: (party.index ?? 0) + 1 })
            : t(($) => $.party.unknown)}
        </span>
        <span className="h-px min-w-2 flex-1 bg-line-soft" aria-hidden="true" />
        {known && (
          <span
            className="shrink-0 tracking-normal text-ink-2 figures"
            aria-label={t(($) => $.party.membersOf, {
              members,
              count: PARTY_SIZE,
            })}
          >
            {members}/{PARTY_SIZE}
          </span>
        )}
      </h3>
      <ul
        className={cn(
          'm-0 grid list-none grid-cols-1 gap-0.5 p-0',
          !known && '@min-[34rem]:grid-cols-2 @min-[34rem]:gap-x-1.5',
        )}
        aria-labelledby={heading}
      >
        {children}
      </ul>
    </li>
  );
}

/** An empty place in the roster: a dashed outline where a member would stand. */
const slot =
  'grid min-h-7 place-items-center rounded-sm border border-dashed border-line-strong text-3xs text-ink-3';
/** A quiet line of context under the lobby name (readiness, a stale roster). */
const note = 'mx-0.5 mt-0 mb-1 flex gap-1.5 text-3xs';
/** The secondary actions under the roster: text-like, lighting up on hover. */
const more = 'h-6 justify-start rounded-sm px-1.5 text-3xs font-normal text-ink-3';

export function GroupRoster({ status, room, native, error, now }: Props) {
  const { t } = useTranslation(['group', 'common']);
  const fmt = useFormat();
  const [inspecting, setInspecting] = useState(false);
  const [tools, setTools] = useState(false);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('slot');
  const [minGear, setMinGear] = useState(0);
  const [minPower, setMinPower] = useState(0);
  const [compare, setCompare] = useState<string[]>([]);
  const freshness = useFreshness(room.freshness);
  const {
    cards,
    check,
    capture,
    running,
    age,
    newestMs,
    oldestMs,
    oldestAge,
    openSlots,
    ready,
    stale,
    average,
  } = room;
  const captureError =
    native && capture === 'error'
      ? status?.message || t(($) => $.capture.label.error, { ns: 'common' })
      : '';
  const lobby = status?.lobby_name?.trim();
  const inspections = status?.inspections.length ?? 0;

  // Party order: a split group's parties one after the other, otherwise slot order.
  const ordered = room.parties ? room.parties.flatMap((party) => party.cards) : cards;
  // The tools search and sort one list; the parties show while they are closed.
  const parties = tools ? null : room.parties;
  const shown = (() => {
    if (!tools) return cards;
    const needle = search.trim().toLocaleLowerCase();
    const filtered = needle
      ? ordered.filter((c) => `${c.name} ${c.className ?? ''}`.toLocaleLowerCase().includes(needle))
      : ordered;
    const by: Record<Sort, (a: MemberCard, b: MemberCard) => number> = {
      slot: () => 0,
      gear: (a, b) => (b.gearScore ?? -1) - (a.gearScore ?? -1),
      power: (a, b) => (b.combatPower ?? -1) - (a.combatPower ?? -1),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...filtered].sort(by[sort]);
  })();
  const below = (card: MemberCard) =>
    tools &&
    ((minGear > 0 && card.gearScore !== null && card.gearScore < minGear) ||
      (minPower > 0 && card.combatPower !== null && card.combatPower < minPower));
  const compared = cards.filter((c) => compare.includes(c.key));
  // A raid reads as its parties side by side once the meter is wide enough for two columns.
  const places = tools ? Math.max(1, shown.length) : cards.length + openSlots;
  const columns = rosterColumns(places);
  const rows = Math.ceil(places / 2);
  const dim = (native && !running) || stale;
  const member = (card: MemberCard) => (
    <Member
      key={card.key}
      card={card}
      now={now}
      dim={dim}
      below={below(card)}
      compare={
        tools
          ? {
              checked: compare.includes(card.key),
              disabled: compare.length >= 2 && !compare.includes(card.key),
              onChange: (on) =>
                setCompare(on ? [...compare, card.key] : compare.filter((k) => k !== card.key)),
            }
          : undefined
      }
    />
  );
  // An open place counts as a line, as the member who takes it will.
  const openSlotRows = (count: number, key: string) =>
    Array.from({ length: count }, (_, i) => (
      <li key={`${key}-${i}`} className={slot} data-meter-row>
        {t(($) => $.roster.openSlot)}
      </li>
    ));

  return (
    <>
      {/* The meter grows with the room up to five lines of members (`useMeterFit`), or all
          ten of a group of ten (`room.lines`), then this scrolls under the caption and above
          the footer, as it does when the screen is too short. */}
      <div
        className="@container min-h-0 flex-1 overflow-y-auto"
        data-meter-viewport
        data-meter-lines={room.lines ?? undefined}
        data-hit-clip
      >
        <div className="px-1.5 pt-1 pb-1" data-meter-content>
          {(lobby || cards.length > 0) && (
            <h2
              className={cn(
                'mx-0.5 mt-0 mb-1 truncate text-xs leading-snug',
                lobby ? 'font-semibold text-ink' : 'font-normal text-ink-3 italic',
              )}
              title={lobby || t(($) => $.lobby.notDetected)}
            >
              {lobby || t(($) => $.lobby.unknown)}
            </h2>
          )}
          {(error || captureError) && (
            <output
              className="mb-1 block rounded-sm border border-danger-line bg-danger-soft px-2 py-1 text-left text-3xs text-danger-strong"
              aria-label={t(($) => $.error)}
            >
              {error || captureError}
            </output>
          )}
          {check?.active ? (
            // Only an explicit round from the game earns a "Ready check" banner.
            <output
              className={cn(
                note,
                'rounded-sm border border-success-line bg-success-soft px-1.5 py-0.5 text-left text-ink-2',
              )}
              title={check.source ?? undefined}
            >
              <b className="text-success">{t(($) => $.readyCheck.title)}</b>
              {check.startedMs !== null && (
                <span>
                  {t(($) => $.readyCheck.started, {
                    ago: ago(Math.max(0, now - check.startedMs), t),
                  })}
                </span>
              )}
              {check.expiresMs !== null && check.expiresMs > now && (
                <span>
                  ·{' '}
                  {t(($) => $.readyCheck.left, {
                    seconds: Math.ceil((check.expiresMs - now) / 1000),
                  })}
                </span>
              )}
            </output>
          ) : (
            check &&
            newestMs !== null &&
            ready && (
              <p className={cn(note, 'text-ink-3')} title={check.source ?? undefined}>
                {t(($) => $.readyCheck.observed, {
                  ago: ago(Math.max(0, now - newestMs), t),
                })}
                {oldestAge !== null && oldestMs !== newestMs && (
                  <> · {t(($) => $.readyCheck.oldest, { ago: ago(oldestAge, t) })}</>
                )}
              </p>
            )
          )}
          {stale && cards.length > 0 && (
            <p className={cn(note, 'text-warn')}>
              {t(($) => $.rosterStale, { ago: ago(age ?? 0, t) })}
            </p>
          )}
          {tools && cards.length > 0 && (
            <div
              className="mb-1 flex flex-wrap gap-1"
              aria-label={t(($) => $.tools.label)}
              data-hit
            >
              <SearchInput
                size="sm"
                wrapperClassName="basis-full"
                aria-label={t(($) => $.tools.find)}
                placeholder={t(($) => $.tools.findPlaceholder)}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Select
                size="sm"
                wrapperClassName="flex-1"
                aria-label={t(($) => $.tools.sort)}
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
              >
                <option value="slot">{t(($) => $.tools.sortSlot)}</option>
                <option value="gear">{t(($) => $.tools.sortGear)}</option>
                <option value="power">{t(($) => $.tools.sortPower)}</option>
                <option value="name">{t(($) => $.tools.sortName)}</option>
              </Select>
              <Input
                size="sm"
                className="w-18"
                type="number"
                aria-label={t(($) => $.tools.minGear)}
                placeholder={t(($) => $.tools.minGearPlaceholder)}
                min={0}
                value={minGear || ''}
                onChange={(e) =>
                  setMinGear(Math.max(0, Math.min(1_000_000, Number(e.target.value))))
                }
              />
              <Input
                size="sm"
                className="w-18"
                type="number"
                aria-label={t(($) => $.tools.minPower)}
                placeholder={t(($) => $.tools.minPowerPlaceholder)}
                min={0}
                value={minPower || ''}
                onChange={(e) =>
                  setMinPower(Math.max(0, Math.min(100_000_000, Number(e.target.value))))
                }
              />
            </div>
          )}
          {cards.length > 0 && parties ? (
            // A group of ten as its two parties: side by side once the meter is wide enough,
            // one above the other otherwise. Members whose party is unknown follow both.
            <ul
              className="m-0 grid list-none grid-cols-1 gap-x-1.5 gap-y-1 p-0 @min-[34rem]:grid-cols-2"
              aria-label={t(($) => $.roster.label)}
            >
              {parties.map((party) => (
                <PartySection key={party.index ?? 'unknown'} party={party}>
                  {party.cards.map(member)}
                  {openSlotRows(party.openSlots, `slot-${party.index ?? 'unknown'}`)}
                </PartySection>
              ))}
            </ul>
          ) : cards.length > 0 ? (
            <ul
              className={cn(
                'm-0 grid list-none grid-cols-1 gap-0.5 p-0',
                // Column by column, so slots 1..6 and 7..12 read as the raid's parties.
                columns === 2 &&
                  '@min-[34rem]:grid-flow-col @min-[34rem]:grid-cols-2 @min-[34rem]:grid-rows-(--group-rows)',
              )}
              style={{ '--group-rows': `repeat(${rows}, minmax(0, 1fr))` } as CSSProperties}
              aria-label={t(($) => $.roster.label)}
            >
              {shown.map(member)}
              {!tools && openSlotRows(openSlots, 'slot')}
              {tools && !shown.length && <li className={slot}>{t(($) => $.roster.noMatch)}</li>}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<Icon name="group" size={18} />}
              title={t(($) => $.roster.emptyTitle)}
            >
              {running || !native
                ? t(($) => $.roster.emptyRunning)
                : t(($) => $.roster.emptyWaiting)}
            </EmptyState>
          )}
          {tools && compared.length > 0 && (
            <Comparison
              label={t(($) => $.compare.members)}
              note={
                compared.length === 1 ? (
                  t(($) => $.compare.selectMember)
                ) : (
                  <>
                    {t(($) => $.compare.gsDifference)}{' '}
                    <b className="text-ink">
                      {compared[0]?.gearScore === null || compared[1]?.gearScore === null
                        ? UNKNOWN
                        : fmt.number.format(
                            Math.abs((compared[0]?.gearScore ?? 0) - (compared[1]?.gearScore ?? 0)),
                          )}
                    </b>{' '}
                    · {t(($) => $.compare.cpDifference)}{' '}
                    <b className="text-ink">
                      {compared[0]?.combatPower === null || compared[1]?.combatPower === null
                        ? UNKNOWN
                        : fmt.number.format(
                            Math.abs(
                              (compared[0]?.combatPower ?? 0) - (compared[1]?.combatPower ?? 0),
                            ),
                          )}
                    </b>
                    . {t(($) => $.compare.membersCaveat)}
                  </>
                )
              }
            >
              {compared.map((c) => (
                <ComparisonSide
                  key={c.key}
                  name={c.name}
                  sub={
                    <>
                      <ClassLabel name={c.className} size={14}>
                        {c.className ?? t(($) => $.classUnknown)}
                      </ClassLabel>{' '}
                      · {t(($) => $.level, { level: c.level ?? UNKNOWN })}
                    </>
                  }
                  figures={t(($) => $.figures, {
                    gearScore: fmt.maybe(c.gearScore),
                    combatPower: powerText(c.combatPower, 'full', fmt),
                  })}
                />
              ))}
            </Comparison>
          )}
          <div className="mt-1 flex gap-1">
            <Button
              variant="ghost"
              size="sm"
              className={cn(more, 'flex-1')}
              data-hit
              aria-expanded={inspecting}
              onClick={() => setInspecting(!inspecting)}
            >
              {t(($) => $.actions.inspected)}{' '}
              <span className="rounded-full bg-surface-3 px-1.5 text-ink-2 figures">
                {inspections}
              </span>
              <span className="ml-auto flex">
                <Chevron open={inspecting} />
              </span>
            </Button>
            {cards.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className={more}
                data-hit
                aria-pressed={tools}
                onClick={() => {
                  setTools(!tools);
                  setCompare([]);
                }}
              >
                {t(($) => $.actions.findCompare)}
              </Button>
            )}
          </div>
          {inspecting && (
            // An opened list takes input as a whole while the meter is locked.
            <div data-hit>
              <InspectedProfiles
                captureId={status?.capture_id ?? 0}
                inspections={status?.inspections ?? []}
                running={running}
              />
            </div>
          )}
        </div>
      </div>
      <footer className="flex min-h-5.5 flex-none items-center justify-between gap-2 border-t border-line-soft bg-sunken/40 py-px pr-1.5 pl-2 text-3xs text-ink-3">
        <span className="truncate">{ready ? freshness : t(($) => $.footer.acceptInGame)}</span>
        <span
          className="shrink-0 figures"
          title={
            average && average.known < average.total
              ? t(($) => $.footer.averagePartial, {
                  known: average.known,
                  total: average.total,
                })
              : t(($) => $.footer.averageTitle)
          }
        >
          {t(($) => $.footer.average)}{' '}
          <b className="text-2xs font-bold text-ink">{fmt.maybe(average?.average)}</b>{' '}
          {t(($) => $.footer.unit)}
          {average && average.known < average.total && (
            <small>
              {' '}
              ({average.known}/{average.total})
            </small>
          )}
        </span>
      </footer>
    </>
  );
}
