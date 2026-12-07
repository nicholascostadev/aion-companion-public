import type { ReactNode } from 'react';
import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import { UNKNOWN, type Formatters } from '../../../i18n/formatters';
import { useTranslation, type Translate } from '../../../i18n/provider';
import type { SkillCharge } from '../../../types/offline';
import { critRate, flagRate, multiRate, type PositionalFlag, type SkillRow } from '../analysis';
import {
  DEFAULT_METRICS,
  METRIC_GROUPS,
  parseMetrics,
  sameMetrics,
  visibleColumns,
  type MetricGroup,
  type SkillKind,
} from '../breakdown';
import { CastCount } from './PlayerViews';

/** The reader's choice of metric groups, kept on this computer and shared by every skill list. */
const METRICS_KEY = 'aion-companion.report.skill-metrics';

export const readMetrics = (): MetricGroup[] => {
  try {
    return parseMetrics(localStorage.getItem(METRICS_KEY));
  } catch {
    return [...DEFAULT_METRICS];
  }
};

export const storeMetrics = (next: readonly MetricGroup[]) => {
  try {
    localStorage.setItem(METRICS_KEY, JSON.stringify(next));
  } catch {
    // Without storage the choice lasts for this visit only.
  }
};

function chargeText(t: Translate<'reports'>, fmt: Formatters, charge: SkillCharge | null) {
  if (charge === null) return UNKNOWN;
  if (typeof charge === 'number') return t(($) => $.skills.chargeLevel, { level: charge });
  return Object.entries(charge)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([level, count]) =>
      t(($) => $.skills.chargeLevelCount, { level, times: fmt.number.format(count) }),
    )
    .join(' ');
}

/** One optional figure of a skill row; `key` is its column key in `METRIC_COLUMNS`. */
export interface Metric {
  key: string;
  label: string;
  title?: string;
  /** The value needs two tracks of the figure grid in this row. */
  wide?: (row: SkillRow) => boolean;
  render: (row: SkillRow) => ReactNode;
}

/**
 * The figures of a skill row for the chosen metric groups, in table order: output rate, casts
 * and hits, crit, positional and special-hit rates, hit size and timing. `spanSeconds` is the
 * time the output rate is read over. What native did not observe reads as unavailable.
 */
export function skillMetrics(
  t: Translate<'reports'>,
  fmt: Formatters,
  {
    kind,
    spanSeconds,
    groups,
  }: { kind: SkillKind; spanSeconds: number; groups: readonly MetricGroup[] },
): Metric[] {
  const value = (r: SkillRow) => (kind === 'damage' ? r.damage : r.healing);
  const flagMetric = (flag: PositionalFlag): Metric => ({
    key: flag,
    label: t(($) => $.skills.flag[flag]),
    title: t(($) => $.skills.flagTitle[flag]),
    render: (r) => fmt.pct(flagRate(r, flag)),
  });
  const all: Metric[] = [
    {
      key: 'ps',
      label: kind === 'damage' ? 'DPS' : 'HPS',
      title: t(($) => $.skills.metricTitle.pace),
      render: (r) => fmt.number.format(value(r) / Math.max(0.001, spanSeconds)),
    },
    {
      key: 'casts',
      label: t(($) => $.columns.casts),
      title: t(($) => $.skills.castsTitle),
      wide: (r) => !!r.inferred_casts,
      render: (r) => <CastCount casts={r.casts} inferred={r.inferred_casts} />,
    },
    {
      key: 'hits',
      label: t(($) => $.columns.hits),
      title: t(($) => $.skills.hitsTitle),
      render: (r) => fmt.maybe(r.hits),
    },
    {
      key: 'direct',
      label: t(($) => $.skills.direct),
      title: t(($) => $.skills.directTitle),
      render: (r) => fmt.maybe(r.direct_hits),
    },
    {
      key: 'crit',
      label: t(($) => $.columns.crit),
      title: t(($) => $.damage.critTitle),
      render: (r) => fmt.pct(critRate(r)),
    },
    flagMetric('back'),
    flagMetric('front'),
    flagMetric('perfect'),
    flagMetric('double'),
    flagMetric('parry'),
    {
      key: 'multi',
      label: t(($) => $.skills.multi),
      title: t(($) => $.skills.multiTitle),
      render: (r) => fmt.pct(multiRate(r)),
    },
    { key: 'min', label: t(($) => $.skills.min), render: (r) => fmt.maybe(r.min) },
    { key: 'avg', label: t(($) => $.columns.avg), render: (r) => fmt.maybe(r.avg) },
    {
      key: 'max',
      label: t(($) => $.skills.max),
      render: (r) => (r.hits ? fmt.maybe(r.max) : UNKNOWN),
    },
    {
      key: 'gap',
      label: t(($) => $.skills.gap),
      title: t(($) => $.skills.gapTitle),
      render: (r) => fmt.seconds(r.cast_gap_ms),
    },
    {
      key: 'charge',
      label: t(($) => $.skills.charge),
      title: t(($) => $.skills.chargeTitle),
      wide: (r) => r.charge !== null && typeof r.charge !== 'number',
      render: (r) => chargeText(t, fmt, r.charge),
    },
  ];
  const shown = visibleColumns(groups);
  return all.filter((metric) => shown.has(metric.key));
}

/** Position and special-hit rates are the figures that need decoded hit flags. */
export const needsFlags = (groups: readonly MetricGroup[]) =>
  groups.includes('position') || groups.includes('special');

/** The metric group toggles, with the default and "all" shortcuts. */
export function MetricPicker({
  metrics,
  onChange,
}: {
  metrics: readonly MetricGroup[];
  onChange: (next: MetricGroup[]) => void;
}) {
  const { t } = useTranslation('reports');
  return (
    <fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-1 border-0 p-0">
      <legend className="sr-only">{t(($) => $.skills.metricsLegend)}</legend>
      {METRIC_GROUPS.map((group) => (
        <Chip
          key={group}
          size="xs"
          pressed={metrics.includes(group)}
          onPressedChange={(pressed) =>
            onChange(METRIC_GROUPS.filter((g) => (g === group ? pressed : metrics.includes(g))))
          }
          title={t(($) => $.skills.metricTitle[group])}
        >
          {t(($) => $.skills.metric[group])}
        </Chip>
      ))}
      <Button
        size="xs"
        variant="ghost"
        disabled={sameMetrics(metrics, DEFAULT_METRICS)}
        title={t(($) => $.skills.metricsDefaultTitle)}
        onClick={() => onChange([...DEFAULT_METRICS])}
      >
        {t(($) => $.skills.metricsDefault)}
      </Button>
      <Button
        size="xs"
        variant="ghost"
        disabled={metrics.length === METRIC_GROUPS.length}
        title={t(($) => $.skills.metricsAllTitle)}
        onClick={() => onChange([...METRIC_GROUPS])}
      >
        {t(($) => $.skills.metricsAll)}
      </Button>
    </fieldset>
  );
}
