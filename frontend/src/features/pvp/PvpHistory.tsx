import { useState } from 'react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Stat, StatStrip } from '../../components/ui/Data';
import { EmptyState, Notice } from '../../components/ui/Feedback';
import { Checkbox, SearchInput } from '../../components/ui/Field';
import { ClassIcon } from '../../components/ui/GameArt';
import { Icon } from '../../components/ui/Icon';
import { Panel } from '../../components/ui/Panel';
import { Pressable, selectableRow } from '../../components/ui/Pressable';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { clock, UNKNOWN } from '../../i18n/formatters';
import { useFormat, useTranslation } from '../../i18n/provider';
import { cn } from '../../lib/cn';
import type {
  PvpActionName,
  PvpHistoryState,
  PvpKind,
  PvpStatus,
  PvpSummary,
} from '../../types/pvp';
import type { OpenProfile } from '../live/ProfileLink';
import {
  attributionNote,
  classOf,
  figureTitle,
  KIND_INK,
  KIND_TONES,
  maybe,
  playerName,
  points,
  server,
  share,
} from './model';
import { PvpDetailView } from './PvpDetail';
import { SameWidth } from './SameWidth';

/** Marks the pending confirmation as the bulk delete of every selected row. */
const BULK = Symbol('bulk');
/** The leading and trailing gutter shared by the bulk toolbar and every event row, so the
select-all box sits in the same column as each row's box. */
const ROW_GUTTER = 'px-2.5';

interface Props {
  native: boolean;
  /** The session's tally from the live status; null before native reports it. */
  status: PvpStatus | null;
  /** PvP tracking is on (settings), or null while settings are unknown. */
  enabled: boolean | null;
  hideNames: boolean;
  history: PvpHistoryState;
  /** Clears the session tally or the Abyss Points counter. */
  onAction: (action: PvpActionName) => void;
  onOpenSettings: () => void;
  onOpenProfile?: OpenProfile | undefined;
}

type KindFilter = PvpKind | 'all';

/**
 * PvP history in the workspace: the session's tally, then every saved kill, assist and
 * death, searchable by name and filtered by outcome, with single and bulk delete. An event
 * opens in full in place of the list (participation, final blow, replay); Back keeps the
 * filters.
 */
export function PvpHistory({
  native,
  status,
  enabled,
  hideNames,
  history,
  onAction,
  onOpenSettings,
  onOpenProfile,
}: Props) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const [selected, setSelected] = useState<string[]>([]);
  // The row whose delete awaits confirmation, or every selected row (`BULK`).
  const [confirm, setConfirm] = useState<typeof BULK | string | null>(null);
  const { items, filters, opened } = history;

  if (opened)
    return (
      <PvpDetailView
        opened={opened}
        hideNames={hideNames}
        onBack={history.close}
        onDelete={(id) => void history.remove([id])}
        {...(onOpenProfile ? { onOpenProfile } : {})}
      />
    );

  const filtered = filters.search.trim() !== '' || filters.kind !== null;
  const shown = new Set(items.map((item) => item.id));
  const picked = selected.filter((id) => shown.has(id));
  const allSelected = items.length > 0 && picked.length === items.length;
  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );
  const remove = (ids: string[]) =>
    void history.remove(ids).then((ok) => {
      if (ok) setSelected((current) => current.filter((id) => !ids.includes(id)));
      setConfirm(null);
    });

  return (
    <div className="mb-16 flex flex-col gap-5">
      <Session status={status} enabled={enabled} native={native} onAction={onAction} />
      {enabled === false && (
        <Notice tone="info">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {t(($) => $.history.off)}
            <Button size="xs" variant="link" onClick={onOpenSettings}>
              {t(($) => $.history.openSettings)}
            </Button>
          </span>
        </Notice>
      )}
      <Panel
        as="section"
        padding="lg"
        data-ui="pvp-history"
        aria-label={t(($) => $.history.title)}
        className="@container flex min-w-0 flex-col gap-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="m-0">{t(($) => $.history.title)}</h2>
          <span className="text-xs text-ink-3">
            {history.total === null
              ? ''
              : t(($) => $.history.total, {
                  count: history.total,
                  formatted: fmt.integer.format(history.total),
                })}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <SearchInput
            size="sm"
            wrapperClassName="min-w-40 flex-1"
            className="w-full"
            aria-label={t(($) => $.history.search)}
            placeholder={t(($) => $.history.searchPlaceholder)}
            value={filters.search}
            onChange={(e) => history.setFilters({ search: e.target.value })}
          />
          <SegmentedControl<KindFilter>
            size="sm"
            overflow="scroll"
            label={t(($) => $.history.outcome)}
            value={filters.kind ?? 'all'}
            onChange={(kind) => history.setFilters({ kind: kind === 'all' ? null : kind })}
            options={[
              { value: 'all', label: t(($) => $.history.all) },
              { value: 'kill', label: t(($) => $.kindPlural.kill) },
              { value: 'assist', label: t(($) => $.kindPlural.assist) },
              { value: 'death', label: t(($) => $.kindPlural.death) },
            ]}
          />
          {filtered && (
            <Button
              variant="link"
              className="text-xs"
              onClick={() => history.setFilters({ search: '', kind: null })}
            >
              {t(($) => $.history.clearFilters)}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t(($) => $.history.refresh)}
            title={t(($) => $.history.refresh)}
            disabled={!native || history.loading}
            onClick={history.refresh}
          >
            <Icon name="refresh" size={14} />
          </Button>
        </div>
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-1.5 border-y border-line-soft py-2',
            ROW_GUTTER,
          )}
        >
          <Checkbox
            aria-label={t(($) => $.history.selectAll)}
            label={
              picked.length
                ? t(($) => $.history.selected, { count: picked.length })
                : t(($) => $.history.select)
            }
            checked={allSelected}
            disabled={items.length === 0}
            onCheckedChange={() => setSelected(allSelected ? [] : items.map((item) => item.id))}
          />
          {confirm === BULK ? (
            <span className="flex gap-1">
              <Button size="xs" variant="danger" onClick={() => remove(picked)}>
                {t(($) => $.history.deleteCount, {
                  count: picked.length,
                  formatted: fmt.integer.format(picked.length),
                })}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setConfirm(null)}>
                {t(($) => $.history.keep)}
              </Button>
            </span>
          ) : (
            <Button
              size="xs"
              variant="danger"
              icon={<Icon name="trash" size={12} />}
              disabled={!native || picked.length === 0}
              onClick={() => setConfirm(BULK)}
            >
              {t(($) => $.history.delete)}
            </Button>
          )}
        </div>
        {history.error && <Notice tone="error">{history.error}</Notice>}
        {/* One grid for every row (rows are subgrids), so each figure lines up as a column:
        name and time, damage over share, ranking over Abyss points; on a wide list the
        time, share and each point figure take columns of their own on one line. */}
        <ul
          className={cn(
            '-mx-1.5 my-0 grid list-none gap-x-3 gap-y-0.5 p-0 px-1.5 transition-opacity aria-busy:opacity-70',
            'grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]',
            '@4xl:grid-cols-[auto_minmax(0,1fr)_repeat(5,auto)_auto]',
          )}
          aria-label={t(($) => $.history.list)}
          aria-busy={history.loading}
        >
          {items.map((event) => (
            <li
              key={event.id}
              data-kind={event.kind}
              className={selectableRow(
                false,
                cn('col-span-full grid grid-cols-subgrid items-start py-2', ROW_GUTTER),
              )}
            >
              <Checkbox
                className="mt-1"
                aria-label={t(($) => $.history.selectEvent, {
                  kind: t(($) => $.kind[event.kind]),
                  name: playerName(event.opponent, hideNames, t),
                  time: fmt.dateTime(event.at_ms),
                })}
                checked={selected.includes(event.id)}
                onCheckedChange={() => toggle(event.id)}
              />
              <EventLine
                event={event}
                hideNames={hideNames}
                onOpen={() => history.open(event.id)}
              />
              <Button
                size="xs"
                variant="ghost"
                iconOnly
                className="aria-expanded:bg-danger-soft aria-expanded:text-danger"
                disabled={!native}
                aria-label={t(($) => $.history.deleteOne)}
                aria-expanded={confirm === event.id}
                title={t(($) => $.history.deleteOne)}
                onClick={() => setConfirm(confirm === event.id ? null : event.id)}
              >
                <Icon name="trash" size={12} />
              </Button>
              {/* The confirmation opens under the row, so no column moves. */}
              {confirm === event.id && (
                <span className="col-span-full flex justify-end gap-1 pt-1.5">
                  <Button size="xs" variant="danger" onClick={() => remove([event.id])}>
                    {t(($) => $.history.confirmDelete)}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setConfirm(null)}>
                    {t(($) => $.history.keep)}
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {items.length === 0 && !history.loading && (
          <EmptyState
            compact
            title={filtered ? t(($) => $.history.noMatch) : t(($) => $.history.emptyTitle)}
            icon={<Icon name={filtered ? 'binoculars' : 'pvp'} size={18} />}
          >
            {filtered
              ? t(($) => $.history.noMatchBody)
              : native
                ? t(($) => $.history.emptyBody)
                : t(($) => $.history.emptyBrowser)}
          </EmptyState>
        )}
        {history.more && (
          <div className="flex justify-center">
            <Button size="xs" loading={history.loading} onClick={history.loadMore}>
              {t(($) => $.history.more, {
                shown: fmt.integer.format(items.length),
                total: fmt.integer.format(history.total ?? items.length),
              })}
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}

/** The session's tally as figures, with clearing it and resetting the Abyss Points counter. */
function Session({
  status,
  enabled,
  native,
  onAction,
}: {
  status: PvpStatus | null;
  enabled: boolean | null;
  native: boolean;
  onAction: (action: PvpActionName) => void;
}) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const rp = status?.ranking_points ?? null;
  const ap = status?.abyss_points ?? null;
  const rate = status?.abyss_points_per_hour ?? null;
  const known = status !== null;
  const count = (value: number | undefined) => (known ? fmt.integer.format(value ?? 0) : UNKNOWN);
  return (
    <section aria-labelledby="pvp-session" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id="pvp-session" className="m-0 flex items-center gap-2 text-xl">
            {t(($) => $.session.title)}
            {status?.active && (
              <Badge tone="accent" dot="live" shape="tag">
                {t(($) => $.overlay.inCombat)}
              </Badge>
            )}
          </h2>
          <p className="m-0 mt-0.5 text-sm text-ink-3">
            {enabled === false ? t(($) => $.session.off) : t(($) => $.session.description)}
          </p>
        </div>
        <span className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            icon={<Icon name="reset" size={13} />}
            disabled={!native || !known}
            onClick={() => onAction('reset_farming')}
            title={t(($) => $.session.resetFarmingTitle)}
          >
            {t(($) => $.session.resetFarming)}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Icon name="eraser" size={13} />}
            disabled={!native || !known}
            onClick={() => onAction('clear')}
            title={t(($) => $.overlay.clearTitle)}
          >
            {t(($) => $.session.clear)}
          </Button>
        </span>
      </div>
      {status?.error && <Notice tone="error">{status.error}</Notice>}
      <StatStrip columns="auto">
        <Stat label={t(($) => $.figures.kills)} value={count(status?.kills)} tone="good" />
        <Stat label={t(($) => $.figures.deaths)} value={count(status?.deaths)} tone="bad" />
        <Stat label={t(($) => $.figures.assists)} value={count(status?.assists)} />
        <Stat
          label={t(($) => $.figures.dealt)}
          value={known ? fmt.compact.format(status.dealt) : UNKNOWN}
          sub={t(($) => $.figures.takenLine, {
            value: known ? fmt.compact.format(status.taken) : UNKNOWN,
          })}
        />
        <Stat
          label={t(($) => $.figures.rankingTotal)}
          value={maybe(rp, (n) => fmt.integer.format(n))}
          title={figureTitle(
            t,
            t(($) => $.figures.rankingTotalTitle),
            rp,
          )}
          tone={rp === null ? undefined : 'accent'}
        />
        <Stat
          label={t(($) => $.figures.abyssSession)}
          value={maybe(ap, (n) => fmt.integer.format(n))}
          title={figureTitle(
            t,
            t(($) => $.figures.abyssSessionTitle),
            ap,
          )}
          sub={t(($) => $.figures.perHour, {
            value: maybe(rate, (n) => fmt.integer.format(n)),
          })}
        />
      </StatStrip>
    </section>
  );
}

/**
 * One saved event as cells of the list's grid. On most widths: the outcome, class and name
 * over the time; the damage over your share; the ranking points over the Abyss Points. On a
 * wide list each takes its own column on one line. The outcome word and the class emblem
 * keep a fixed width, so every name starts at the same place.
 */
function EventLine({
  event,
  hideNames,
  onOpen,
}: {
  event: PvpSummary;
  hideNames: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const opponent = event.opponent;
  const cls = hideNames ? null : classOf(opponent);
  const name = playerName(opponent, hideNames, t);
  const note = attributionNote(t, event.kind, event.attribution);
  const yourShare = share(event);
  const kinds = [t(($) => $.kind.kill), t(($) => $.kind.assist), t(($) => $.kind.death)];
  const directions = [t(($) => $.history.dealt), t(($) => $.history.taken)];
  return (
    <Pressable
      className="col-start-2 col-end-[-2] grid grid-cols-subgrid items-baseline gap-y-0.5 rounded-sm text-left"
      aria-label={t(($) => $.history.openEvent, {
        kind: t(($) => $.kind[event.kind]),
        name,
        time: fmt.dateTime(event.at_ms),
      })}
      onClick={onOpen}
    >
      <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink">
        <Badge shape="tag" tone={KIND_TONES[event.kind]} data-kind={event.kind}>
          <SameWidth
            value={t(($) => $.kind[event.kind])}
            options={kinds}
            className="justify-items-center"
          />
        </Badge>
        <span className="inline-flex size-4 shrink-0 items-center justify-center">
          <ClassIcon name={cls} size={16} solid />
        </span>
        <span className="truncate">{name}</span>
        {!hideNames && opponent?.server_id != null && (
          <span className="shrink-0 text-2xs font-normal text-ink-3">
            {server(t, opponent.server_id)}
          </span>
        )}
        {note && (
          <Badge shape="tag" tone="warn" variant="outline" title={note.title}>
            {note.label}
          </Badge>
        )}
      </span>
      <span className="col-start-1 row-start-2 min-w-0 truncate text-2xs text-ink-3 @4xl:col-start-2 @4xl:row-start-1 @4xl:text-xs">
        {fmt.dateTime(event.at_ms)} · {clock(event.duration_ms)}
      </span>
      <span className="col-start-2 row-start-1 justify-self-end text-xs whitespace-nowrap text-ink-2 figures @4xl:col-start-3">
        <b className={cn('font-semibold', KIND_INK[event.kind])}>
          {fmt.compact.format(event.damage)}
        </b>{' '}
        <SameWidth
          value={event.kind === 'death' ? directions[1]! : directions[0]!}
          options={directions}
        />
      </span>
      <span className="col-start-2 row-start-2 flex flex-row-reverse gap-1.5 justify-self-end text-2xs whitespace-nowrap text-ink-3 figures @4xl:col-start-4 @4xl:row-start-1 @4xl:flex-row @4xl:justify-self-start @4xl:text-xs">
        <span
          className="min-w-[4ch] text-right text-ink-2"
          title={
            event.kind === 'death'
              ? t(($) => $.detail.attackerShareTitle)
              : t(($) => $.detail.shareTitle)
          }
        >
          {yourShare === null ? '' : fmt.pct(yourShare, 0)}
        </span>
        {event.other_attackers > 0 && (
          <span>{t(($) => $.figures.others, { count: event.other_attackers })}</span>
        )}
      </span>
      <span
        className="col-start-3 row-start-1 justify-self-end text-2xs whitespace-nowrap text-ink-2 figures @4xl:col-start-5 @4xl:text-xs"
        title={figureTitle(
          t,
          t(($) => $.figures.associatedTitle),
          event.ranking_points,
        )}
      >
        {points(fmt, event.ranking_points)} {t(($) => $.figures.rpShort)}
      </span>
      <span
        className="col-start-3 row-start-2 justify-self-end text-2xs whitespace-nowrap text-ink-3 figures @4xl:col-start-6 @4xl:row-start-1 @4xl:text-xs"
        title={figureTitle(
          t,
          t(($) => $.figures.associatedTitle),
          event.abyss_points,
        )}
      >
        {points(fmt, event.abyss_points)} {t(($) => $.figures.apShort)}
      </span>
    </Pressable>
  );
}
