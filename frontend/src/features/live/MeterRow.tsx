import type { CSSProperties, ReactNode } from 'react';
import { Icon } from '../../components/ui/Icon';
import { fillStyle, useFill } from '../../components/ui/motion';
import { useFormat, useTranslation } from '../../i18n/provider';
import { cn } from '../../lib/cn';
import { powerText, rowChrome } from '../../lib/playerRow';

/*
 * The DPS meter's ranked row, drawn the same wherever a fight's players are ranked: the
 * in-game meter and a saved fight opened in Logs. A row is filled in its class colour with
 * a bar scaled to its damage against the leader's; the name with its tags sits over a detail
 * line, and the headline figure sits large at the right over the share.
 */

const figure = 'whitespace-nowrap figures';
/** A small boxed tag beside a row's name (you, deaths). */
const nameTag =
  'inline-flex h-3.5 shrink-0 items-center gap-0.5 rounded-xs border px-1 text-4xs font-semibold leading-none figures';

/**
 * A row's bar, in the row's class colour (`--mark`), deepening towards its leading edge and
 * stronger for the leader. It has no corners of its own: the row clips it to its rounded
 * corners. It spans the row and is scaled to `fraction` from the left, so it eases from the
 * value it shows to the next one, keeping its motion when the row moves (`useFill`).
 */
export function MeterBar({ fraction, lead }: { fraction: number; lead: boolean }) {
  const bar = useFill<HTMLSpanElement>(fraction, 'scale');
  return (
    <span
      ref={bar}
      className={cn(
        'meter-bar absolute inset-0 -z-10 origin-left',
        lead ? 'bg-mark-fade-35' : 'bg-mark-fade-25',
      )}
      aria-hidden="true"
      style={fillStyle('scale', fraction)}
    />
  );
}

/**
 * A row's surface: filled in its class colour (a player's, or the chosen player's for their
 * skills) with the player row's chrome, shared with the party room's members; the leader is
 * told by its stronger bar. Rows that open something light up on hover.
 */
export function meterRowProps(
  interactive: boolean,
  color: string,
  className?: string,
): { className: string; style: CSSProperties } {
  const chrome = rowChrome(color);
  return {
    className: cn(
      'meter-row relative isolate flex w-full overflow-hidden text-left font-normal text-ink',
      chrome.className,
      interactive &&
        'cursor-pointer transition-[background-color] duration-150 hover:bg-accent-soft',
      className,
    ),
    style: chrome.style,
  };
}

export interface MeterRowFigure {
  value: string;
  cell: 'dps' | 'damage';
  title: string;
}

/**
 * A two-line row's cells: art, then the name with its tags over a detail line (combat power
 * in the ranking); `aside` (a labelled figure of its own) stands before the headline figure,
 * which sits large at the right over the share. The bar grows behind it all, by damage.
 */
export function MeterRowCells({
  fraction,
  lead,
  share,
  art,
  name,
  title,
  tags,
  detail,
  aside,
  figure: headline,
}: {
  /** Damage against the leader's, 0..1. */
  fraction: number;
  lead: boolean;
  /** The share, already written. */
  share: string;
  art: ReactNode;
  name: string;
  title: string;
  tags?: ReactNode;
  detail?: ReactNode;
  aside?: ReactNode;
  figure: MeterRowFigure;
}) {
  return (
    <>
      <MeterBar fraction={fraction} lead={lead} />
      <span className="meter-name flex min-w-0 flex-1 items-center gap-1.5">
        <span className="flex size-5.5 shrink-0 items-center justify-center">{art}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1 text-xs font-semibold" data-cell="name">
            <span className="min-w-0 truncate" title={title}>
              {name}
            </span>
            {tags}
          </span>
          {detail}
        </span>
      </span>
      {aside}
      <span className="flex shrink-0 flex-col items-end">
        <span
          className={cn(figure, 'text-sm leading-4 font-bold text-ink')}
          data-cell={headline.cell}
          title={headline.title}
        >
          {headline.value}
        </span>
        <span className={cn(figure, 'text-3xs text-ink-3')} data-cell="share">
          {share}
        </span>
      </span>
    </>
  );
}

/** Your own row's ME tag (EU in Portuguese), after a space. */
export function MeTag() {
  const { t } = useTranslation('live');
  return (
    <>
      {' '}
      {/* Capitals (ME, EU), trimmed to cap height and baseline so the word sits in the
          middle of its box whatever the font's metrics. */}
      <span className={cn(nameTag, 'justify-center border-accent-line text-accent')}>
        <span className="[text-box:trim-both_cap_alphabetic]">{t(($) => $.names.meBadge)}</span>
      </span>
    </>
  );
}

/** The deaths the game reported, after a space; none observed shows no tag. */
export function DeathsTag({ deaths }: { deaths: number | null }) {
  const { t } = useTranslation('live');
  const fmt = useFormat();
  if (deaths === null || deaths <= 0) return null;
  return (
    <>
      {' '}
      <span
        className={cn(nameTag, 'border-danger-line text-danger')}
        data-cell="deaths"
        title={t(($) => $.overlay.deaths, { value: fmt.integer.format(deaths) })}
      >
        <Icon name="death" size={9} />
        {fmt.integer.format(deaths)}
      </span>
    </>
  );
}

/**
 * The combat power line under a ranked player's name. Every row has one; one never observed
 * says so, never shows GS. Callers leave it out while names are hidden, as it could
 * identify a player.
 */
export function CombatPowerLine({ combatPower }: { combatPower: number | null }) {
  const { t } = useTranslation('live');
  const fmt = useFormat();
  return (
    <span
      className={cn(
        figure,
        'text-3xs font-semibold',
        combatPower === null ? 'text-ink-3' : 'text-ink-2',
      )}
      data-cell="combat-power"
      title={
        combatPower === null
          ? t(($) => $.overlay.combatPowerUnknown)
          : t(($) => $.overlay.combatPower)
      }
    >
      {powerText(combatPower, 'compact', fmt)}{' '}
      <span className="text-4xs text-ink-3">{t(($) => $.overlay.combatPowerUnit)}</span>
    </span>
  );
}
