import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { ClassIcon } from '../../../components/ui/GameArt';
import { Icon } from '../../../components/ui/Icon';
import { Pressable } from '../../../components/ui/Pressable';
import { clock, UNKNOWN } from '../../../i18n/formatters';
import { useFormat, useTranslation } from '../../../i18n/provider';
import { cn } from '../../../lib/cn';
import { copyElementImage } from '../../../lib/elementClipboard';
import { RANKING_ROWS } from '../../live/meterFit';
import { dpsFigure } from '../../live/meterModel';
import {
  CombatPowerLine,
  DeathsTag,
  MeTag,
  meterRowProps,
  MeterRowCells,
} from '../../live/MeterRow';
import { ProfileLink } from '../../live/ProfileLink';
import { key, playerDps, rate, reportPlayerRows, sameId } from '../analysis';
import { dpsUptime } from '../breakdown';
import { useReport } from './context';

/**
 * The rows share one grid, each row a subgrid of it: name, DPS uptime and the DPS over the
 * share are three columns sized by the widest row's figures, so uptime and the DPS line up
 * down the ranking whatever each row's figures read. The row's own gap (`gap-1.5`) is the
 * grid's, so a subgrid adds no spacing of its own.
 */
const rankingGrid = 'grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-1.5';
const rankingRow = 'col-span-full grid grid-cols-subgrid';

/**
 * The widest a copied ranking is, in image pixels: wide enough for a name, uptime and DPS to
 * read at full size, narrow enough to share. A wider panel's rows lay out again at this width.
 */
const SHOT_WIDTH = 720;

/** The chosen row lights like a selectable row: a selected wash and an accent stem. */
const chosenRow = cn(
  'bg-row-selected',
  'before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-accent',
);

/**
 * The fight's players ranked by damage, drawn as the DPS meter draws them (`MeterRow`): the
 * class emblem and name with its tags over combat power, a bar in the class colour scaled to
 * damage against the leader's, and the DPS large at the right over the share of the party's
 * damage. A row also says how much of the fight the player spent dealing damage (DPS
 * uptime), in a column every row shares. One press chooses whose breakdown shows below.
 * Names, emblems, colours, combat power and profile links follow the report's privacy
 * choice, as everywhere in the report.
 * **Copy screenshot** puts an image of the rows as they show (privacy and fold included) on
 * the clipboard, at most `SHOT_WIDTH` wide; the buttons under them stay out of it.
 */
export function DpsRanking({ className }: { className?: string }) {
  const { report, players, player, setPlayer, hideNames, mode, scopeTargets, onOpenProfile } =
    useReport();
  const { t } = useTranslation('reports');
  const { t: tLive } = useTranslation('live');
  const fmt = useFormat();
  const [expanded, setExpanded] = useState(false);
  // The rows as they show, on the report's opaque surface: what Copy screenshot captures.
  const shot = useRef<HTMLDivElement>(null);
  // Copying, copied, or the raw failure detail: worded at render so a language change follows.
  const [copy, setCopy] = useState<'busy' | 'copied' | { error: string } | null>(null);
  useEffect(() => {
    if (copy === null || copy === 'busy') return;
    const timer = setTimeout(() => setCopy(null), 2500);
    return () => clearTimeout(timer);
  }, [copy]);
  const rows = useMemo(
    () => new Map(reportPlayerRows(report, hideNames, t).map((row) => [row.id, row])),
    [report, hideNames, t],
  );
  const uptime = useMemo(
    () => dpsUptime(report, players, scopeTargets),
    [report, players, scopeTargets],
  );
  if (!players.length) return null;

  const total = players.reduce((sum, p) => sum + p.damage, 0);
  const top = Math.max(1, ...players.map((p) => p.damage));
  const dpsTitle = mode === 'active' ? t(($) => $.damage.adpsTitle) : t(($) => $.damage.edpsTitle);
  // A report whose detail starts late says where its uptime is measured from.
  const uptimeNote =
    uptime.from > 0 ? t(($) => $.ranking.uptimeFrom, { start: clock(uptime.from) }) : '';
  const uptimeTitle = [t(($) => $.ranking.uptimeTitle), uptimeNote].filter(Boolean).join(' ');
  // A raid's twelve show at once, as on the meter; a larger crowd folds behind a button,
  // keeping the chosen player's row in view whatever their rank.
  const folds = players.length > RANKING_ROWS;
  const shown =
    folds && !expanded
      ? players.filter((p, index) => index < RANKING_ROWS || sameId(p.id, player?.id))
      : players;
  const failure = typeof copy === 'object' ? copy?.error : undefined;
  const copyShot = () => {
    const element = shot.current;
    if (!element || copy === 'busy') return;
    setCopy('busy');
    // Called in the press itself, so the clipboard still counts it as the user's gesture.
    copyElementImage(element, { maxWidth: SHOT_WIDTH }).then(
      () => setCopy('copied'),
      (cause: unknown) => setCopy({ error: String(cause) || 'Error' }),
    );
  };

  return (
    <section
      data-ui="dps-ranking"
      aria-label={t(($) => $.ranking.label)}
      className={cn('flex min-w-0 flex-col gap-1', className)}
    >
      {/* The capture: square and on the panel's own opaque surface, with a little room
          around the rows so the pasted image reads alone; on screen it is the panel. The
          outer box takes that room back, keeping the captured box free of margins. */}
      <div className="-m-1.5">
        <div ref={shot} data-capture="dps-ranking" className="bg-surface p-1.5">
          <ol className={cn('m-0 list-none p-0', rankingGrid)}>
            {shown.map((p, index) => {
              const id = key(p.id);
              const row = rows.get(id);
              if (!row) return null;
              const chosen = sameId(p.id, player?.id);
              const choose = () => setPlayer(id);
              const share = rate(p.damage, total);
              const dps = playerDps(p, report, mode);
              const up = uptime.shares.get(id) ?? null;
              return (
                <li key={id} className={cn('mb-0.5', rankingRow)} data-meter-row>
                  <div className={cn('relative', rankingRow)}>
                    {/* The row's button lies under its drawn row, so the profile link can follow
                    the name without sitting inside it: keyboard and screen readers use the
                    button, and a press anywhere on the drawn row chooses the same player. */}
                    <Pressable
                      className="absolute inset-0 rounded-sm"
                      aria-pressed={chosen}
                      aria-label={t(($) => $.ranking.select, { name: row.name })}
                      title={t(($) => $.player.tabTitle, {
                        name: row.name,
                        share: fmt.pct(share),
                      })}
                      onClick={choose}
                    />
                    {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- pointer shortcut for the button beneath */}
                    <div
                      {...meterRowProps(true, row.color, cn(rankingRow, chosen && chosenRow))}
                      data-state={chosen ? 'selected' : undefined}
                      onClick={choose}
                    >
                      <MeterRowCells
                        fraction={p.damage / top}
                        lead={index === 0}
                        share={fmt.pct(share, 1)}
                        // Hidden names keep your own class private, as the text does.
                        art={<ClassIcon name={row.class} size={22} solid />}
                        name={row.name}
                        title={row.title}
                        tags={
                          <>
                            {row.meTag && <MeTag />}
                            {onOpenProfile && row.profile && (
                              <ProfileLink
                                profile={row.profile}
                                label={tLive(($) => $.profile.open, {
                                  name: row.name,
                                })}
                                onOpen={onOpenProfile}
                                size="2xs"
                                className="-my-1"
                              />
                            )}
                            <DeathsTag deaths={p.deaths} />
                          </>
                        }
                        // Hidden names also hide every combat power, which could identify a player.
                        detail={row.showsPower && <CombatPowerLine combatPower={row.combatPower} />}
                        aside={
                          <span
                            className="mr-2.5 flex flex-col items-end"
                            data-cell="uptime"
                            title={up === null ? t(($) => $.ranking.uptimeUnknown) : uptimeTitle}
                          >
                            <span className="text-xs leading-4 font-semibold whitespace-nowrap text-ink-2 figures">
                              {fmt.pct(up, 0)}
                            </span>
                            <span className="text-3xs whitespace-nowrap text-ink-3">
                              {t(($) => $.ranking.uptime)}
                            </span>
                          </span>
                        }
                        figure={{
                          value: dps === null ? UNKNOWN : dpsFigure(fmt, dps),
                          cell: 'dps',
                          title: dpsTitle,
                        }}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {folds && (
          <Button
            size="xs"
            variant="ghost"
            aria-expanded={expanded}
            icon={<Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={12} />}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? t(($) => $.ranking.showFewer)
              : t(($) => $.ranking.showAll, {
                  total: fmt.integer.format(players.length),
                })}
          </Button>
        )}
        <span className="ml-auto inline-flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
          <output
            aria-label={t(($) => $.ranking.copyStatus)}
            className={cn(
              'min-w-0 text-right text-xs font-medium',
              failure === undefined ? 'text-accent' : 'text-danger',
            )}
          >
            {copy === 'copied'
              ? t(($) => $.ranking.copied)
              : failure !== undefined
                ? t(($) => $.ranking.copyFailed, { error: failure })
                : ''}
          </output>
          <Button
            size="xs"
            variant="ghost"
            loading={copy === 'busy'}
            icon={<Icon name={copy === 'copied' ? 'check' : 'screenshot'} size={12} />}
            title={t(($) => $.ranking.copyTitle)}
            onClick={copyShot}
          >
            {t(($) => $.ranking.copy)}
          </Button>
        </span>
      </div>
    </section>
  );
}
