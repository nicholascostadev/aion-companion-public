import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Icon, type IconName } from '../../components/ui/Icon';
import { Pressable } from '../../components/ui/Pressable';
import { useFormat, useTranslation } from '../../i18n/provider';
import { cn } from '../../lib/cn';
import type { MapArea } from '../maps/WorldMap';
import { metres } from '../cubes/model';
import type { FinderFarming, FinderMapState, FarmingTravel } from '../finder/useFinderMap';
import type { FarmingSpot } from './farming';
import { useResourceName } from './GatheringMap';
import { ResourceGlyph } from './parts';

/*
 * The best farming spots of the one resource shown: for each way of getting around (on foot,
 * with wings, or unknown when heights are missing) the circle of ground with the most
 * possible locations, as gold rings on the map and options beside it. Only an estimate from
 * the heights of listed nodes: terrain between them is not known.
 */

/** How you get around a spot, as its option and its ring's tab show it. */
export const TRAVEL_ICON: Record<FarmingTravel, IconName> = {
  foot: 'walk',
  wings: 'wings',
  unknown: 'question',
};

/** Straight-line metres from your fresh position to a spot's centre; null without one. */
const awayFrom = (spot: FarmingSpot, player: { x: number; y: number } | null) =>
  player ? Math.hypot(spot.x - player.x, spot.y - player.y) / 100 : null;

/** The rings of the shown best spots: the one looked at strong, else all of them. */
export function useFarmingAreas(farming: FinderFarming | null): readonly MapArea[] | undefined {
  const { t } = useTranslation('gathering');
  if (!farming) return undefined;
  return farming.spots.map((spot) => ({
    key: spot.travel,
    x: spot.x,
    y: spot.y,
    radius: spot.radius,
    icon: TRAVEL_ICON[spot.travel],
    strong: !farming.focus || farming.focus === spot,
    label: t(($) => $.farming.area, {
      travel: t(($) => $.farming.travel[spot.travel]),
      count: spot.count,
    }),
  }));
}

/**
 * Over the workspace map while one resource is shown and its spots are not: asks for them.
 * Disabled, with the reason, when too few places are listed to compare.
 */
export function FarmingButton({ state }: { state: FinderMapState }) {
  const { t } = useTranslation('gathering');
  const nameOf = useResourceName();
  const resource = state.farmResource;
  if (!resource || state.farming) return null;
  const name = nameOf(resource);
  const off = !state.farmable.length;
  return (
    <Button
      size="xs"
      icon={<Icon name="target" />}
      className="pointer-events-auto bg-veil backdrop-blur-sm"
      title={
        off ? t(($) => $.farming.unavailable, { name }) : t(($) => $.farming.showTitle, { name })
      }
      disabled={off}
      data-farming-show
      onClick={() => state.showFarming()}
    >
      {t(($) => $.farming.show)}
    </Button>
  );
}

/**
 * The best spots over the workspace map: the resource, one option per way of getting around
 * (its possible locations, distance from you and height range) and how they were estimated.
 * An option brings its ring into view; Compare all frames every ring again.
 */
export function FarmingCard({ state }: { state: FinderMapState }) {
  const { t } = useTranslation('gathering');
  const fmt = useFormat();
  const nameOf = useResourceName();
  const farming = state.farming;
  if (!farming) return null;
  const { spots, focus, resource } = farming;
  const lone = spots.length === 1 ? spots[0]! : null;
  return (
    <section
      aria-label={t(($) => $.farming.title)}
      data-farming={resource.key}
      className="pointer-events-auto w-[min(26rem,100%)] rounded-lg border border-line bg-veil p-3 shadow-2 backdrop-blur-sm"
    >
      <header className="mb-2.5 flex min-w-0 items-center gap-2.5">
        <ResourceGlyph resource={resource} size="md" />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-3xs font-semibold tracking-caps text-ink-3 uppercase">
            {t(($) => $.farming.title)}
          </span>
          <b className="truncate text-sm font-semibold text-ink">{nameOf(resource)}</b>
        </span>
        {focus && spots.length > 1 && (
          <Button
            size="2xs"
            variant="ghost"
            title={t(($) => $.farming.allTitle)}
            onClick={() => state.showFarming(null)}
          >
            {t(($) => $.farming.all)}
          </Button>
        )}
        <Button
          iconOnly
          variant="ghost"
          size="xs"
          aria-label={t(($) => $.farming.close)}
          title={t(($) => $.farming.close)}
          onClick={state.clearFarming}
        >
          <Icon name="close" size={13} />
        </Button>
      </header>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2 p-0">
        {spots.map((spot) => {
          const on = focus === spot;
          const away = awayFrom(spot, state.player);
          return (
            <li key={spot.travel} className="flex min-w-0">
              <Pressable
                aria-pressed={on}
                data-travel={spot.travel}
                title={t(($) => $.farming.focusTitle)}
                className={cn(
                  'flex w-full min-w-0 flex-col items-start gap-1 rounded-md border px-2.5 py-2 text-left transition-colors duration-150',
                  on ? 'border-accent-line bg-accent-soft' : 'border-line-soft hover:bg-row-hover',
                )}
                onClick={() => state.showFarming(spot.travel)}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Icon name={TRAVEL_ICON[spot.travel]} size={14} className="text-accent" />
                  {t(($) => $.farming.travel[spot.travel])}
                </span>
                <span className="text-2xs text-ink-2">{t(($) => $.farming.why[spot.travel])}</span>
                <span className="flex flex-wrap gap-x-1.5 text-2xs text-ink-3 figures">
                  <span>{t(($) => $.farming.count, { count: spot.count })}</span>
                  {away !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span title={t(($) => $.details.distanceTitle)}>
                        {t(($) => $.farming.away, {
                          distance: metres(away, fmt),
                        })}
                      </span>
                    </>
                  )}
                </span>
                <span
                  className="flex items-center gap-1 text-2xs text-ink-3 figures"
                  title={t(($) => $.farming.spreadTitle)}
                >
                  <Icon name="elevation" size={11} />
                  {spot.elevationSpread === null
                    ? t(($) => $.farming.spreadUnknown)
                    : t(($) => $.farming.spread, {
                        height: metres(spot.elevationSpread, fmt),
                      })}
                </span>
              </Pressable>
            </li>
          );
        })}
      </ul>
      {lone && (
        <p className="m-0 mt-2 text-xs text-ink-2">{t(($) => $.farming.only[lone.travel])}</p>
      )}
      <p className="m-0 mt-2 text-2xs text-ink-4">
        {t(($) => $.farming.note, {
          radius: metres(spots[0]!.radius / 100, fmt),
        })}
      </p>
    </section>
  );
}

/**
 * The best spots under the in-game map, on one line: a chip per way of getting around (its
 * possible locations) and the chosen spot's distance and height range. The map follows you,
 * but a chip frames its ring until the spots are hidden or no longer apply; its Follow
 * control goes back to you sooner (see `WorldMap`).
 */
export function FarmingStrip({ state }: { state: FinderMapState }) {
  const { t } = useTranslation('gathering');
  const fmt = useFormat();
  const farming = state.farming;
  if (!farming) return null;
  const { spots } = farming;
  const shown = farming.focus ?? spots[0]!;
  const away = awayFrom(shown, state.player);
  const facts = [
    t(($) => $.farming.travel[shown.travel]),
    ...(away === null ? [] : [t(($) => $.farming.away, { distance: metres(away, fmt) })]),
    shown.elevationSpread === null
      ? t(($) => $.farming.spreadUnknown)
      : t(($) => $.farming.spread, {
          height: metres(shown.elevationSpread, fmt),
        }),
  ];
  const note = t(($) => $.farming.note, {
    radius: metres(shown.radius / 100, fmt),
  });
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5" data-farming={farming.resource.key}>
      <span className="shrink-0 text-4xs font-semibold tracking-caps text-ink-3 uppercase">
        {t(($) => $.farming.title)}
      </span>
      <fieldset
        className="m-0 flex shrink-0 items-center gap-1 border-0 p-0"
        aria-label={t(($) => $.farming.title)}
      >
        {spots.map((spot) => (
          <Chip
            key={spot.travel}
            data-hit
            data-travel={spot.travel}
            size="xs"
            aria-pressed={shown === spot}
            aria-label={t(($) => $.farming.area, {
              travel: t(($) => $.farming.travel[spot.travel]),
              count: spot.count,
            })}
            title={`${t(($) => $.farming.travel[spot.travel])}: ${t(($) => $.farming.why[spot.travel])}`}
            icon={<Icon name={TRAVEL_ICON[spot.travel]} size={11} />}
            count={fmt.integer.format(spot.count)}
            className="px-1.5"
            onClick={() => state.showFarming(spot.travel)}
          />
        ))}
      </fieldset>
      <span className="min-w-0 flex-1 truncate text-2xs text-ink-2 figures" title={note}>
        {facts.join(' · ')}
      </span>
      <Button
        data-hit
        iconOnly
        variant="ghost"
        size="2xs"
        aria-label={t(($) => $.farming.close)}
        title={t(($) => $.farming.close)}
        onClick={state.clearFarming}
      >
        <Icon name="close" size={11} />
      </Button>
    </div>
  );
}
