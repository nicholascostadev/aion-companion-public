import type { CSSProperties, HTMLAttributes, Ref } from 'react';
import { StatusDot } from '../../components/ui/Badge';
import { AbyssPointsIcon, ClassIcon } from '../../components/ui/GameArt';
import { Icon } from '../../components/ui/Icon';
import { OverlayCaption, overlayWindow, WindowButton } from '../../components/ui/Overlay';
import { Pressable } from '../../components/ui/Pressable';
import { UNKNOWN } from '../../i18n/formatters';
import { useFormat, useTranslation } from '../../i18n/provider';
import { classColor } from '../../lib/classColors';
import { cn } from '../../lib/cn';
import { rowChrome } from '../../lib/playerRow';
import type { PvpSummary } from '../../types/pvp';
import type { Meter } from '../live/meterState';
import { AbyssViewSwitch } from '../live/MeterViewSwitch';
import {
  abyssRank,
  attributionNote,
  classOf,
  combatPower,
  figureTitle,
  KIND_INK,
  maybe,
  playerName,
  points,
} from './model';
import { SameWidth } from './SameWidth';

interface Props {
  meter: Pick<
    Meter,
    | 'pvp'
    | 'abyss'
    | 'locked'
    | 'hotkeys'
    | 'problem'
    | 'hideNames'
    | 'faded'
    | 'showPvp'
    | 'chooseAbyss'
  >;
  /** The meter's opacity and scale. */
  style: CSSProperties;
  hitRef?: Ref<HTMLElement> | undefined;
  /** The meter's window-drag handlers. */
  drag: HTMLAttributes<HTMLElement>;
  onHide: () => void;
  /** Clears the session's PvP tally; history stays. */
  onClear?: (() => void) | undefined;
  /** Resets the Abyss Points counter. */
  onResetFarming?: (() => void) | undefined;
  /** Opens one event's replay in the workspace; absent outside the native app. */
  onReplay?: ((id: string) => void) | undefined;
  onEnterStrip?: (() => void) | undefined;
  onExitStrip?: (() => void) | undefined;
}

const figure = 'whitespace-nowrap figures';
const capsLabel = 'text-4xs font-semibold tracking-wide text-ink-3 uppercase';
/** A small boxed tag beside a row's name (the outcome, other attackers). */
const tag =
  'inline-flex h-3.5 shrink-0 items-center rounded-xs border px-1 text-4xs font-semibold leading-none tracking-wide uppercase figures';
const kindTag = {
  kill: 'border-success-line text-success',
  assist: 'border-info-line text-info',
  death: 'border-danger-line text-danger',
} as const;

/**
 * Player combat on the DPS meter's own sheet: it takes the sheet when native reports player
 * combat and gives it back when that ends; the reader may open or close it in between. The
 * caption, the session tally (kills, deaths, assists, damage dealt and taken, ranking
 * points), the Abyss Points counter when chosen, then the latest events. A row opens its
 * replay in the workspace. A figure the game did not send is a dash, never a zero.
 *
 * In the Abyss it is the meter's own sheet, between fights too, with no way back to the DPS
 * meter; a field boss native confirms adds the PvP and Boss switch to its caption, or to its
 * compact line, which then takes clicks while locked. Abyss Points always show there. Until
 * the session records a player outcome, farming mobs or a boss there leaves out the empty
 * list and its replay hint, so the sheet ends after the tally and Abyss Points and the
 * window fits that height; the first outcome brings the list back.
 */
export function PvpOverlay({
  meter,
  style,
  hitRef,
  drag,
  onHide,
  onClear,
  onResetFarming,
  onReplay,
  onEnterStrip,
  onExitStrip,
}: Props) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const { locked, hotkeys, pvp, faded } = meter;
  if (!pvp) return null;
  const status = pvp.status;
  const live = pvp.active;
  const kills = status?.kills ?? 0;
  const deaths = status?.deaths ?? 0;
  const assists = status?.assists ?? 0;
  const rp = status?.ranking_points ?? null;
  const ap = status?.abyss_points ?? null;
  const apRate = status?.abyss_points_per_hour ?? null;
  const resetTitle = hotkeys.reset_farming
    ? t(($) => $.overlay.resetFarmingHotkey, { hotkey: hotkeys.reset_farming })
    : t(($) => $.overlay.resetFarming);
  const stateLabel = live ? t(($) => $.overlay.inCombat) : t(($) => $.overlay.outOfCombat);
  const backTitle = t(($) => $.overlay.backToMeter);
  const { abyss } = meter;
  const bossSwitch = abyss?.boss ? (
    <AbyssViewSwitch view="pvp" bossName={abyss.bossName} onChange={meter.chooseAbyss} />
  ) : null;

  if (pvp.compact)
    return (
      <section
        className={cn(
          'flex min-h-[30px] items-center gap-2.5 rounded-lg border bg-shade py-0.5 pr-1 pl-3',
          'text-xs text-ink text-halo inset-shadow-light transition-opacity duration-400 ease-grow select-none',
          locked ? 'border-line-strong' : 'cursor-move border-accent-line',
          faded && 'hover:opacity-(--base-opacity)!',
        )}
        data-variant="strip"
        data-view="pvp"
        data-glass="deep"
        aria-label={t(($) => $.overlay.label)}
        style={style}
        ref={hitRef}
        {...drag}
      >
        <span className={cn('inline-flex shrink-0', live ? 'text-accent' : 'text-ink-3')}>
          <StatusDot live={live} className="size-1.5 text-current" />
          <span className="sr-only">{stateLabel}</span>
        </span>
        {bossSwitch ?? <Icon name="pvp" size={12} className="shrink-0 text-accent" />}
        <span
          className="inline-flex items-baseline gap-0.5 font-semibold figures"
          title={t(($) => $.overlay.kdaTitle, { kills, deaths, assists })}
        >
          <span className="text-success">{kills}</span>
          <span className="text-ink-4">/</span>
          <span className="text-danger">{deaths}</span>
          <span className="text-ink-4">/</span>
          <span className="text-info">{assists}</span>
        </span>
        <span
          className="inline-flex items-baseline gap-1 font-semibold whitespace-nowrap figures"
          title={figureTitle(
            t,
            t(($) => $.figures.rankingTotalTitle),
            rp,
          )}
        >
          <small className="text-3xs font-semibold text-ink-3">{t(($) => $.figures.rpShort)}</small>
          {maybe(rp, (n) => fmt.integer.format(n))}
        </span>
        {pvp.farming && (
          <span
            className="inline-flex min-w-0 items-baseline gap-1 truncate font-semibold whitespace-nowrap figures"
            title={figureTitle(
              t,
              t(($) => $.figures.abyssSessionTitle),
              ap,
            )}
          >
            <AbyssPointsIcon
              label={t(($) => $.figures.abyssPoints)}
              size={14}
              className="self-center"
              fallback={
                <small className="text-3xs font-semibold text-ink-3">
                  {t(($) => $.figures.apShort)}
                </small>
              }
            />
            {maybe(ap, (n) => fmt.integer.format(n))}
            <span className="text-3xs text-ink-3">
              {t(($) => $.figures.perHour, {
                value: maybe(apRate, (n) => fmt.compact.format(n)),
              })}
            </span>
          </span>
        )}
        {!locked && (
          <span className="ml-auto flex shrink-0">
            {!abyss && (
              <WindowButton
                size="2xs"
                onClick={() => meter.showPvp(false)}
                title={backTitle}
                aria-label={backTitle}
              >
                <Icon name="meter" size={13} />
              </WindowButton>
            )}
            {onExitStrip && (
              <WindowButton
                size="2xs"
                onClick={onExitStrip}
                title={t(($) => $.overlay.fullView)}
                aria-label={t(($) => $.overlay.fullView)}
              >
                <Icon name="fit" size={12} />
              </WindowButton>
            )}
          </span>
        )}
      </section>
    );

  const recent = (status?.recent ?? []).slice(0, pvp.rows);
  // Farming in the Abyss with no player outcome recorded: no list to wait on.
  const farmingOnly = abyss !== null && recent.length === 0;
  const problem = meter.problem || status?.error || '';
  const lockLabel = locked ? t(($) => $.overlay.locked) : t(($) => $.overlay.unlocked);

  return (
    <section
      className={overlayWindow({
        editing: !locked,
        className: cn('text-2xs leading-snug', faded && 'hover:opacity-(--base-opacity)!'),
      })}
      data-glass="deep"
      data-view="pvp"
      data-state={live ? 'active' : undefined}
      aria-label={t(($) => $.overlay.label)}
      style={style}
      ref={hitRef}
      {...drag}
    >
      <OverlayCaption className={cn('relative h-7 gap-1.5 pr-1 pl-2', !locked && 'cursor-move')}>
        <span
          className={cn('inline-flex shrink-0', live ? 'text-accent' : 'text-ink-3')}
          aria-hidden="true"
          title={stateLabel}
        >
          <StatusDot live={live} className="size-1.5 text-current" />
        </span>
        {/* The switch's pressed PvP segment names the view in place of the title. */}
        {bossSwitch}
        <span className="flex min-w-0 shrink-[4] items-center gap-1.5">
          {!bossSwitch && (
            <>
              <Icon name="pvp" size={12} className="shrink-0 text-accent" />
              <b className="truncate text-xs font-semibold text-ink">{t(($) => $.overlay.title)}</b>
            </>
          )}
          <span
            className={cn(
              'shrink-0 text-3xs font-semibold tracking-caps uppercase',
              live ? 'text-accent' : 'text-ink-3',
            )}
          >
            {stateLabel}
          </span>
        </span>
        <span className="ml-auto flex shrink-0">
          {onClear && (
            <WindowButton
              size="2xs"
              data-hit
              onClick={onClear}
              title={t(($) => $.overlay.clearTitle)}
              aria-label={t(($) => $.overlay.clear)}
            >
              <Icon name="eraser" size={12} />
            </WindowButton>
          )}
          {!abyss && (
            <WindowButton
              size="2xs"
              data-hit
              className="bg-accent-soft text-accent"
              aria-pressed
              onClick={() => meter.showPvp(false)}
              title={backTitle}
              aria-label={t(($) => $.overlay.title)}
            >
              <Icon name="pvp" size={12} />
            </WindowButton>
          )}
        </span>
        {!locked && (
          <span className="flex shrink-0 border-l border-line-soft pl-0.5">
            {onEnterStrip && (
              <WindowButton
                size="2xs"
                onClick={onEnterStrip}
                title={t(($) => $.overlay.compact)}
                aria-label={t(($) => $.overlay.compact)}
              >
                <Icon name="compact" size={13} />
              </WindowButton>
            )}
            <WindowButton
              size="2xs"
              onClick={onHide}
              title={
                hotkeys.toggle_overlay
                  ? t(($) => $.overlay.hideHotkey, {
                      hotkey: hotkeys.toggle_overlay,
                    })
                  : t(($) => $.overlay.hide)
              }
              aria-label={t(($) => $.overlay.hide)}
            >
              <Icon name="minus" size={13} />
            </WindowButton>
          </span>
        )}
      </OverlayCaption>

      {/* The session tally: the outcome counts lead, damage and ranking points follow, every
      label on one line and every figure on the next. When the sheet is too narrow for all
      six, damage dealt and taken move to a line of their own under the counts. */}
      <div className="@container px-2 pt-1.5">
        <dl
          className={cn(
            'm-0 grid items-baseline gap-x-3',
            'grid-cols-[repeat(3,auto)_minmax(0,1fr)_auto]',
            '@min-[22rem]:grid-cols-[repeat(3,auto)_minmax(0,1fr)_repeat(3,auto)]',
          )}
          aria-label={t(($) => $.overlay.tally)}
        >
          {(
            [
              ['kill', kills, t(($) => $.figures.kills), 'col-start-1'],
              ['death', deaths, t(($) => $.figures.deaths), 'col-start-2'],
              ['assist', assists, t(($) => $.figures.assists), 'col-start-3'],
            ] as const
          ).map(([kind, value, label, column]) => (
            <div key={kind} className="contents">
              <dt className={cn(capsLabel, 'row-start-1', column)}>{label}</dt>
              <dd
                className={cn(
                  'm-0 row-start-2 text-lg leading-5 font-bold',
                  column,
                  figure,
                  KIND_INK[kind],
                )}
              >
                {fmt.integer.format(value)}
              </dd>
            </div>
          ))}
          <div className="col-span-full row-start-3 mt-0.5 flex gap-3 @min-[22rem]:contents">
            {(
              [
                [
                  'dealt',
                  t(($) => $.figures.dealtShort),
                  t(($) => $.figures.dealt),
                  status?.dealt ?? 0,
                  'text-ink @min-[22rem]:col-start-5',
                ],
                [
                  'taken',
                  t(($) => $.figures.takenShort),
                  t(($) => $.figures.taken),
                  status?.taken ?? 0,
                  'text-ink-2 @min-[22rem]:col-start-6',
                ],
              ] as const
            ).map(([key, short, full, value, cell]) => (
              <div key={key} className="flex items-baseline gap-1 @min-[22rem]:contents">
                <dt
                  className={cn(
                    capsLabel,
                    '@min-[22rem]:row-start-1 @min-[22rem]:text-right',
                    cell,
                  )}
                  title={full}
                >
                  {short}
                </dt>
                <dd
                  className={cn(
                    'm-0 text-xs font-bold @min-[22rem]:row-start-2 @min-[22rem]:text-right',
                    figure,
                    cell,
                  )}
                  title={full}
                >
                  {fmt.compact.format(value)}
                </dd>
              </div>
            ))}
          </div>
          <div className="contents">
            <dt
              className={cn(
                capsLabel,
                'col-start-5 row-start-1 text-right @min-[22rem]:col-start-7',
              )}
              title={figureTitle(
                t,
                t(($) => $.figures.rankingTotalTitle),
                rp,
              )}
            >
              {t(($) => $.figures.rpShort)}
            </dt>
            <dd
              className={cn(
                'm-0 col-start-5 row-start-2 text-right text-sm leading-5 font-bold @min-[22rem]:col-start-7',
                figure,
                rp === null ? 'text-ink-3' : 'text-accent',
              )}
              title={figureTitle(
                t,
                t(($) => $.figures.rankingTotalTitle),
                rp,
              )}
            >
              {maybe(rp, (n) => fmt.integer.format(n))}
            </dd>
          </div>
        </dl>
      </div>

      {pvp.farming && (
        <div
          className="mx-1.5 mt-1.5 flex min-h-5.5 items-center gap-1.5 rounded-sm border border-line px-1.5 text-3xs"
          aria-label={t(($) => $.overlay.farming)}
        >
          <AbyssPointsIcon
            label={t(($) => $.figures.abyssPoints)}
            size={16}
            fallback={<span className={capsLabel}>{t(($) => $.figures.abyssPoints)}</span>}
          />
          <b
            className={cn(figure, 'text-xs', ap === null ? 'text-ink-3' : 'text-ink')}
            title={figureTitle(
              t,
              t(($) => $.figures.abyssSessionTitle),
              ap,
            )}
          >
            {maybe(ap, (n) => fmt.integer.format(n))}
          </b>
          <span
            className={cn(figure, 'text-ink-3')}
            title={figureTitle(
              t,
              t(($) => $.figures.abyssPerHour),
              apRate,
            )}
          >
            {t(($) => $.figures.perHour, {
              value: maybe(apRate, (n) => fmt.integer.format(n)),
            })}
          </span>
          {onResetFarming && (
            <WindowButton
              size="2xs"
              className="ml-auto size-4.5"
              data-hit
              onClick={onResetFarming}
              title={resetTitle}
              aria-label={t(($) => $.overlay.resetFarming)}
            >
              <Icon name="reset" size={11} />
            </WindowButton>
          )}
        </div>
      )}

      {farmingOnly ? (
        // An empty viewport the meter's fit measures as nothing: the window ends here, and
        // any height it has before that fit stays blank.
        <div className="flex-1" data-meter-viewport aria-hidden="true">
          <div className="h-1.5" data-meter-content />
        </div>
      ) : (
        <div className="min-h-8 flex-1 overflow-y-auto" data-meter-viewport data-hit-clip>
          <ol
            className="m-0 flow-root list-none px-1.5 pt-1"
            aria-label={t(($) => $.overlay.recent)}
            data-meter-content
          >
            {recent.map((event) => (
              <li key={event.id} className="mb-0.5 block" data-meter-row>
                <PvpRow
                  event={event}
                  hideNames={meter.hideNames}
                  {...(onReplay ? { onReplay } : {})}
                />
              </li>
            ))}
            {recent.length === 0 && (
              <li className="px-1.5 py-3 text-center text-ink-3">
                {status === null ? t(($) => $.overlay.waiting) : t(($) => $.overlay.empty)}
                <small className="mt-1 block text-3xs opacity-85">
                  {t(($) => $.overlay.emptyHint)}
                </small>
              </li>
            )}
          </ol>
        </div>
      )}

      <footer className="flex min-h-5.5 flex-none items-center gap-2 border-t border-line-soft bg-sunken/40 py-px pr-1.5 pl-2 text-3xs">
        {/* Empty, the status keeps its place for a problem but gives the hint its width; with
        no hint, the lock keeps the right edge. */}
        <output
          className="min-w-0 flex-1 truncate text-left text-danger empty:-mr-2 empty:flex-none"
          aria-label={t(($) => $.overlay.status)}
          title={problem || undefined}
        >
          {problem}
        </output>
        {!problem && !farmingOnly && (
          <span className="min-w-0 flex-1 truncate text-ink-3" title={t(($) => $.overlay.footer)}>
            {t(($) => $.overlay.footer)}
          </span>
        )}
        <span
          className={cn('ml-auto inline-flex shrink-0', locked ? 'text-ink-3' : 'text-accent')}
          title={lockLabel}
        >
          <Icon name={locked ? 'lock' : 'unlock'} size={11} />
          <span className="sr-only">{lockLabel}</span>
        </span>
      </footer>
    </section>
  );
}

/**
 * One event: the opponent's class emblem and name over the outcome, their gear score, combat
 * power and Abyss rank (as many as fit, in that order); at the right the damage over the
 * points this outcome gave. The whole row opens its replay.
 */
function PvpRow({
  event,
  hideNames,
  onReplay,
}: {
  event: PvpSummary;
  hideNames: boolean;
  onReplay?: (id: string) => void;
}) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const opponent = event.opponent;
  const cls = hideNames ? null : classOf(opponent);
  const name = playerName(opponent, hideNames, t);
  const chrome = rowChrome(classColor(cls));
  const note = attributionNote(t, event.kind, event.attribution);
  const kindWord = t(($) => $.kind[event.kind]);
  // The tag takes the outcome's short word, as wide as the widest of the three, so the
  // facts after it start at the same place on every row; the whole word is its title.
  const kindShort = t(($) => $.kindShort[event.kind]);
  const kindShorts = [
    t(($) => $.kindShort.kill),
    t(($) => $.kindShort.assist),
    t(($) => $.kindShort.death),
  ];
  // Hidden names hide what could identify a player: gear, power and rank.
  const facts = hideNames
    ? null
    : [
        {
          key: 'gs',
          text:
            opponent?.gear_score == null
              ? null
              : t(($) => $.figures.gsValue, {
                  value: fmt.integer.format(opponent.gear_score),
                }),
          title: figureTitle(
            t,
            t(($) => $.figures.gearScore),
            opponent?.gear_score ?? null,
          ),
        },
        {
          key: 'cp',
          text: opponent?.combat_power == null ? null : combatPower(t, fmt, opponent.combat_power),
          title: figureTitle(
            t,
            t(($) => $.figures.combatPower),
            opponent?.combat_power ?? null,
          ),
        },
        {
          key: 'rank',
          text: opponent?.abyss_rank == null ? null : abyssRank(t, opponent.abyss_rank),
          title: figureTitle(
            t,
            t(($) => $.figures.abyssRank),
            opponent?.abyss_rank ?? null,
          ),
        },
      ];
  const damageTitle =
    event.kind === 'death' ? t(($) => $.figures.damageTaken) : t(($) => $.figures.yourDamage);
  const cells = (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="flex size-5.5 shrink-0 items-center justify-center">
          <ClassIcon name={cls} size={20} solid />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1 text-xs font-semibold">
            <span className="min-w-0 truncate" title={name} data-cell="name">
              {name}
            </span>
            {event.other_attackers > 0 && (
              <span
                className={cn(tag, 'border-line-strong text-ink-3 normal-case')}
                title={t(($) => $.figures.othersTitle, {
                  count: event.other_attackers,
                })}
                data-cell="others"
              >
                +{fmt.integer.format(event.other_attackers)}
              </span>
            )}
            {note && (
              <span
                className={cn(tag, 'border-dashed border-warn-line text-warn')}
                title={note.title}
                data-attribution={event.attribution}
              >
                {note.label}
              </span>
            )}
          </span>
          {/* The outcome keeps one width on every row; the facts after it that do not fit
          the line are left out whole rather than cut or spilling into the figures. */}
          <span className="mt-px flex min-w-0 items-center gap-1.5">
            <span
              className={cn(tag, kindTag[event.kind], 'justify-center')}
              data-kind={event.kind}
              title={kindWord}
            >
              <SameWidth value={kindShort} options={kindShorts} className="justify-items-center" />
            </span>
            {facts && (
              <span
                className="flex h-3.5 min-w-0 flex-wrap gap-x-1.5 overflow-hidden text-3xs leading-3.5 font-semibold text-ink-2"
                data-cell="facts"
                // Every fact, including those a narrow sheet leaves out, on hover.
                title={facts
                  .map((fact) => (fact.text === null ? fact.title : `${fact.title}: ${fact.text}`))
                  .join('\n')}
              >
                {facts.map((fact) => (
                  <span key={fact.key} className={cn(figure, fact.text === null && 'text-ink-4')}>
                    {fact.text ?? UNKNOWN}
                  </span>
                ))}
              </span>
            )}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span
          className={cn(figure, 'text-sm leading-4 font-bold text-ink')}
          data-cell="damage"
          title={damageTitle}
        >
          {fmt.compact.format(event.damage)}
        </span>
        <span
          className="grid grid-cols-[minmax(6ch,auto)_minmax(7ch,auto)] gap-x-1.5 text-right text-3xs"
          data-cell="points"
        >
          <span
            className={cn(figure, event.ranking_points === null ? 'text-ink-4' : 'text-accent')}
            title={figureTitle(
              t,
              t(($) => $.figures.associatedTitle),
              event.ranking_points,
            )}
          >
            {points(fmt, event.ranking_points)} {t(($) => $.figures.rpShort)}
          </span>
          <span
            className={cn(figure, event.abyss_points === null ? 'text-ink-4' : 'text-ink-2')}
            title={figureTitle(
              t,
              t(($) => $.figures.associatedTitle),
              event.abyss_points,
            )}
          >
            {points(fmt, event.abyss_points)} {t(($) => $.figures.apShort)}
          </span>
        </span>
      </span>
    </>
  );
  const rowClass = cn(
    'relative isolate flex w-full items-center gap-1.5 overflow-hidden text-left font-normal text-ink',
    chrome.className,
  );
  if (!onReplay)
    return (
      <div className={rowClass} style={chrome.style} data-kind={event.kind}>
        {cells}
      </div>
    );
  return (
    <Pressable
      className={cn(
        rowClass,
        'cursor-pointer transition-[background-color] duration-150 hover:bg-accent-soft',
      )}
      style={chrome.style}
      data-hit="row"
      data-kind={event.kind}
      aria-label={t(($) => $.overlay.openReplay, { kind: kindWord, name })}
      title={t(($) => $.overlay.openReplayTitle, {
        time: fmt.hourMinute(event.at_ms),
      })}
      onClick={() => onReplay(event.id)}
    >
      {cells}
    </Pressable>
  );
}
