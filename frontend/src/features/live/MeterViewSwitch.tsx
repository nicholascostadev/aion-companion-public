import { useEffect, useRef } from 'react';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { useTranslation } from '../../i18n/provider';

/** What the meter shows while a dungeon group prepares: its room, or the live DPS meter. */
export type MeterView = 'group' | 'dps';
/** What the meter shows in the Abyss: player combat, or a confirmed field boss's meter. */
export type AbyssView = 'pvp' | 'boss';

/**
 * Keyboard focus on the switch, carried across a view change: each view draws its own
 * caption, so the switch the reader pressed unmounts and the other view's takes its place.
 */
let refocus = false;

/**
 * Two segments leading a caption, drawn in the same place by both views it switches
 * between, so it never moves under the pointer. Every segment is a hit region, so it stays
 * clickable on the locked meter.
 */
function ViewSwitch<T extends string>({
  label,
  view,
  options,
  onChange,
}: {
  label: string;
  view: T;
  options: { value: T; label: string; title: string }[];
  onChange: (view: T) => void;
}) {
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!refocus) return;
    refocus = false;
    root.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }, []);
  return (
    <span ref={root} className="contents">
      <SegmentedControl<T>
        size="xs"
        label={label}
        value={view}
        options={options}
        onChange={(next) => {
          refocus = root.current?.contains(document.activeElement) ?? false;
          onChange(next);
        }}
        segmentAttributes={{ 'data-hit': '' }}
        // A pixel of groove around the 18 px segments keeps the pill inside the 28 px caption.
        className="shrink-0 p-px"
      />
    </span>
  );
}

/** The Group and DPS segments leading the meter's caption while a dungeon group prepares. */
export function MeterViewSwitch({
  view,
  onChange,
}: {
  view: MeterView;
  onChange: (view: MeterView) => void;
}) {
  const { t } = useTranslation('live');
  return (
    <ViewSwitch<MeterView>
      label={t(($) => $.overlay.view.label)}
      view={view}
      options={[
        {
          value: 'group',
          label: t(($) => $.overlay.view.group),
          title: t(($) => $.overlay.view.groupTitle),
        },
        {
          value: 'dps',
          label: t(($) => $.overlay.view.dps),
          title: t(($) => $.overlay.view.dpsTitle),
        },
      ]}
      onChange={onChange}
    />
  );
}

/**
 * The PvP and Boss segments leading PvP's caption, its compact line, the boss's meter and
 * its strip while native confirms an Abyss field boss. The compact preference keeps it, so
 * the boss is always one press away.
 */
export function AbyssViewSwitch({
  view,
  bossName,
  onChange,
}: {
  view: AbyssView;
  /** The confirmed field boss, named on its segment's title. */
  bossName: string;
  onChange: (view: AbyssView) => void;
}) {
  const { t } = useTranslation('live');
  return (
    <ViewSwitch<AbyssView>
      label={t(($) => $.overlay.abyss.label)}
      view={view}
      options={[
        {
          value: 'pvp',
          label: t(($) => $.overlay.abyss.pvp),
          title: t(($) => $.overlay.abyss.pvpTitle),
        },
        {
          value: 'boss',
          label: t(($) => $.overlay.abyss.boss),
          title: t(($) => $.overlay.abyss.bossTitle, { name: bossName }),
        },
      ]}
      onChange={onChange}
    />
  );
}
