import { useId, useMemo, useState } from 'react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { BarList, Meter, Stat, StatStrip } from '../../components/ui/Data';
import { EmptyState, Notice } from '../../components/ui/Feedback';
import { ClassIcon } from '../../components/ui/GameArt';
import { Icon } from '../../components/ui/Icon';
import { Chip } from '../../components/ui/Chip';
import { Panel } from '../../components/ui/Panel';
import { Pressable } from '../../components/ui/Pressable';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { SortTable, type Column } from '../../components/ui/Table';
import { clock, UNKNOWN } from '../../i18n/formatters';
import { useFormat, useTranslation } from '../../i18n/provider';
import { classColor } from '../../lib/classColors';
import { shugoProfile } from '../../lib/shugo';
import type { EntityId } from '../../types/offline';
import type { OpenedEvent, PvpDetail, PvpParticipant } from '../../types/pvp';
import type { SkillRow } from '../offline/analysis';
import { METRIC_GROUPS, skillTable, type MetricGroup, type SkillKind } from '../offline/breakdown';
import { Figure, Note, SkillArt } from '../offline/report/parts';
import { Specialties } from '../offline/report/SkillDetail';
import {
  MetricPicker,
  needsFlags,
  readMetrics,
  skillMetrics,
  storeMetrics,
} from '../offline/report/skillMetrics';
import { ProfileLink, type OpenProfile } from '../live/ProfileLink';
import {
  abyssRank,
  attributionNote,
  classOf,
  combatPower,
  figureTitle,
  KIND_TONES,
  maybe,
  playerName,
  points,
  server,
  share,
} from './model';
import { eventNames, skillNames } from './model';
import { PvpReplay } from './PvpReplay';

/** Participant columns the reader may show or hide; name always shows. */
export const PARTICIPANT_COLUMNS = [
  'class',
  'server',
  'gear',
  'power',
  'rank',
  'hp',
  'damage',
  'share',
] as const;
export type ParticipantColumn = (typeof PARTICIPANT_COLUMNS)[number];
const DEFAULT_COLUMNS: readonly ParticipantColumn[] = ['class', 'gear', 'power', 'damage', 'share'];
const STORED_COLUMNS = 'aion-companion.pvp.columns';

function readColumns(): ParticipantColumn[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORED_COLUMNS) ?? 'null');
    if (Array.isArray(stored))
      return PARTICIPANT_COLUMNS.filter((column) => stored.includes(column));
  } catch {
    // The defaults, for this session.
  }
  return [...DEFAULT_COLUMNS];
}

/** The participant columns shown, remembered on this PC. */
function useColumns() {
  const [columns, setColumns] = useState<ParticipantColumn[]>(readColumns);
  const toggle = (column: ParticipantColumn) =>
    setColumns((current) => {
      const next = current.includes(column)
        ? current.filter((c) => c !== column)
        : PARTICIPANT_COLUMNS.filter((c) => c === column || current.includes(c));
      try {
        localStorage.setItem(STORED_COLUMNS, JSON.stringify(next));
      } catch {
        // Remembered for this session only.
      }
      return next;
    });
  return [columns, toggle] as const;
}

interface Props {
  opened: OpenedEvent;
  hideNames: boolean;
  onBack: () => void;
  onDelete: (id: string) => void;
  onOpenProfile?: OpenProfile;
}

/**
 * One saved PvP event in full, in place of the list: the outcome and opponent, the figures
 * of the fight (duration, your damage and share, the victim's HP and shield absorption,
 * points), the final blow, each participant with configurable columns and their skills, and
 * the replay. What the game did not send says so; an inferred last hit stays, marked.
 */
export function PvpDetailView({ opened, hideNames, onBack, onDelete, onOpenProfile }: Props) {
  const { t } = useTranslation('pvp');
  const [confirm, setConfirm] = useState(false);
  const back = (
    <Button size="sm" variant="ghost" icon={<Icon name="arrowLeft" size={14} />} onClick={onBack}>
      {t(($) => $.detail.back)}
    </Button>
  );
  if (!opened.detail)
    return (
      <Panel as="section" padding="lg" className="mb-16 flex flex-col gap-3">
        <div>{back}</div>
        {opened.error ? (
          <Notice tone="error">{t(($) => $.detail.failed, { error: opened.error })}</Notice>
        ) : (
          <EmptyState
            live
            title={t(($) => $.detail.opening)}
            icon={<Icon name="loader" size={20} className="animate-spin" />}
          />
        )}
      </Panel>
    );
  const detail = opened.detail;
  return (
    <Panel
      as="article"
      padding="lg"
      data-ui="pvp-detail"
      data-kind={detail.summary.kind}
      aria-label={t(($) => $.detail.label)}
      className="@container mb-16 flex min-w-0 flex-col gap-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {back}
        {confirm ? (
          <span className="flex gap-1.5">
            <Button size="sm" variant="danger" onClick={() => onDelete(detail.summary.id)}>
              {t(($) => $.history.confirmDelete)}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              {t(($) => $.history.keep)}
            </Button>
          </span>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            icon={<Icon name="trash" size={13} />}
            onClick={() => setConfirm(true)}
          >
            {t(($) => $.history.deleteOne)}
          </Button>
        )}
      </div>
      <Head detail={detail} hideNames={hideNames} onOpenProfile={onOpenProfile} />
      <Participants detail={detail} hideNames={hideNames} />
      <PvpReplay detail={detail} hideNames={hideNames} />
    </Panel>
  );
}

function Head({
  detail,
  hideNames,
  onOpenProfile,
}: {
  detail: PvpDetail;
  hideNames: boolean;
  onOpenProfile: OpenProfile | undefined;
}) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const { summary } = detail;
  const opponent = summary.opponent;
  const name = playerName(opponent, hideNames, t);
  const cls = hideNames ? null : classOf(opponent);
  const profile = hideNames || !opponent ? null : shugoProfile(opponent.name, opponent.server_id);
  const yourShare = share(summary);
  const victim = detail.participants.find((p) => p.id === detail.victim_id) ?? null;
  const maxHp = victim?.max_hp ?? (opponent?.id === detail.victim_id ? opponent.max_hp : null);
  const nameOf = eventNames(detail, hideNames, t);
  const skillOf = skillNames(detail, t);
  const note = attributionNote(t, summary.kind, summary.attribution);
  // An observed killer is the final blow; one native reasoned from the last hits stays, as
  // the last hit, marked inferred. Nothing observed is said in words.
  const blowLabel =
    summary.attribution === 'observed' ? t(($) => $.detail.finalBlow) : t(($) => $.detail.lastHit);
  const killer =
    detail.killer_id === null
      ? null
      : (detail.participants.find((p) => p.id === detail.killer_id) ?? null);
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Badge tone={KIND_TONES[summary.kind]} shape="tag" className="text-xs">
          {t(($) => $.kind[summary.kind])}
        </Badge>
        <ClassIcon name={cls} size={24} solid />
        <h2 className="m-0 min-w-0 text-xl wrap-anywhere">{name}</h2>
        {onOpenProfile && profile && (
          <ProfileLink
            profile={profile}
            label={t(($) => $.detail.profile, { name })}
            onOpen={onOpenProfile}
            size="xs"
          />
        )}
        {note && (
          <Badge tone="warn" variant="outline" shape="tag" title={note.title}>
            {note.label}
          </Badge>
        )}
      </div>
      <p className="m-0 -mt-2 text-sm text-ink-3">
        {[
          fmt.dateTime(summary.at_ms),
          cls,
          hideNames ? null : opponent && server(t, opponent.server_id),
          summary.zone_id === null ? null : t(($) => $.detail.zone, { zone: summary.zone_id }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <StatStrip columns="auto">
        <Stat label={t(($) => $.detail.duration)} value={clock(summary.duration_ms)} />
        <Stat
          label={
            summary.kind === 'death'
              ? t(($) => $.detail.attackerDamage)
              : t(($) => $.figures.yourDamage)
          }
          value={fmt.compact.format(summary.damage)}
          sub={t(($) => $.detail.ofTotal, {
            total: fmt.compact.format(summary.total_damage),
          })}
        />
        <Stat
          // A death's share is the attacker's part of the damage you took.
          label={
            summary.kind === 'death' ? t(($) => $.detail.attackerShare) : t(($) => $.detail.share)
          }
          title={
            summary.kind === 'death'
              ? t(($) => $.detail.attackerShareTitle)
              : t(($) => $.detail.shareTitle)
          }
          value={fmt.pct(yourShare, 1)}
          sub={
            summary.other_attackers > 0
              ? t(($) => $.figures.others, { count: summary.other_attackers })
              : t(($) => $.detail.noOthers)
          }
        />
        <Stat
          label={t(($) => $.detail.maxHp)}
          value={maybe(maxHp, (n) => fmt.integer.format(n))}
          title={figureTitle(
            t,
            t(($) => $.detail.maxHp),
            maxHp,
          )}
        />
        <Stat
          label={t(($) => $.detail.shield)}
          value={maybe(detail.shield_absorbed, (n) => fmt.integer.format(n))}
          title={figureTitle(
            t,
            t(($) => $.detail.shield),
            detail.shield_absorbed,
          )}
        />
        <Stat
          label={t(($) => $.figures.rankingChange)}
          value={points(fmt, summary.ranking_points)}
          title={figureTitle(
            t,
            t(($) => $.figures.associatedTitle),
            summary.ranking_points,
          )}
          tone={summary.ranking_points === null ? undefined : 'accent'}
        />
        <Stat
          label={t(($) => $.figures.abyssChange)}
          value={points(fmt, summary.abyss_points)}
          title={figureTitle(
            t,
            t(($) => $.figures.associatedTitle),
            summary.abyss_points,
          )}
        />
      </StatStrip>
      <div
        className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-line-soft bg-surface-2 px-3 py-2 text-sm"
        data-ui="final-blow"
        data-attribution={summary.attribution}
      >
        <span className="text-2xs font-semibold tracking-caps text-ink-3 uppercase">
          {blowLabel}
        </span>
        {detail.killer_id === null ? (
          <span className="text-ink-3">{t(($) => $.detail.killerUnavailable)}</span>
        ) : (
          <>
            <ClassIcon name={hideNames ? null : classOf(killer)} size={16} solid />
            <b className="font-semibold text-ink">{nameOf(detail.killer_id)}</b>
            {detail.killer_id === detail.local_id && (
              <Badge tone="accent" shape="tag">
                {t(($) => $.detail.you)}
              </Badge>
            )}
          </>
        )}
        <span className="text-ink-4" aria-hidden="true">
          ·
        </span>
        {detail.kill_skill === null ? (
          <span className="text-ink-3">{t(($) => $.detail.skillUnavailable)}</span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <SkillArt id={detail.kill_skill} name={skillOf(detail.kill_skill)} size="sm" />
            <span className="text-ink-2">{skillOf(detail.kill_skill)}</span>
          </span>
        )}
        {note && <span className="w-full text-2xs text-ink-3">{note.title}</span>}
      </div>
    </header>
  );
}

/**
 * Who took part: each participant's role and damage, with the columns the reader chose,
 * then the chosen participant's skills.
 */
function Participants({ detail, hideNames }: { detail: PvpDetail; hideNames: boolean }) {
  const { t } = useTranslation('pvp');
  const fmt = useFormat();
  const [columns, toggle] = useColumns();
  const [chosen, setChosen] = useState<string>(String(detail.local_id));
  const total = Math.max(1, ...detail.participants.map((p) => p.damage));
  const sum = detail.participants.reduce((acc, p) => acc + p.damage, 0);
  const roles = (p: PvpParticipant) => {
    const out: { key: string; label: string; victim: boolean }[] = [];
    if (p.id === detail.local_id)
      out.push({ key: 'you', label: t(($) => $.detail.you), victim: false });
    if (p.id === detail.victim_id)
      out.push({
        key: 'victim',
        label: t(($) => $.detail.victim),
        victim: true,
      });
    if (p.id === detail.killer_id)
      out.push({
        key: 'blow',
        label:
          detail.summary.attribution === 'observed'
            ? t(($) => $.detail.finalBlow)
            : t(($) => $.detail.lastHit),
        victim: false,
      });
    return out;
  };
  const hidden = (value: number | null) => (hideNames ? null : value);
  const all: Record<ParticipantColumn, Column<PvpParticipant>> = {
    class: {
      key: 'class',
      label: t(($) => $.columns.class),
      text: true,
      render: (p) => (hideNames ? UNKNOWN : (classOf(p) ?? UNKNOWN)),
      sort: (p) => classOf(p) ?? '',
    },
    server: {
      key: 'server',
      label: t(($) => $.columns.server),
      render: (p) => server(t, hidden(p.server_id)),
      sort: (p) => p.server_id,
    },
    gear: {
      key: 'gear',
      label: t(($) => $.columns.gear),
      render: (p) => maybe(hidden(p.gear_score), (n) => fmt.integer.format(n)),
      sort: (p) => p.gear_score,
    },
    power: {
      key: 'power',
      label: t(($) => $.columns.power),
      render: (p) => combatPower(t, fmt, hidden(p.combat_power)),
      sort: (p) => p.combat_power,
    },
    rank: {
      key: 'rank',
      label: t(($) => $.columns.rank),
      render: (p) => abyssRank(t, hidden(p.abyss_rank)),
      sort: (p) => p.abyss_rank,
    },
    hp: {
      key: 'hp',
      label: t(($) => $.columns.hp),
      render: (p) => maybe(p.max_hp, (n) => fmt.integer.format(n)),
      sort: (p) => p.max_hp,
    },
    damage: {
      key: 'damage',
      label: t(($) => $.columns.damage),
      render: (p) => fmt.integer.format(p.damage),
      sort: (p) => p.damage,
    },
    share: {
      key: 'share',
      label: t(($) => $.columns.share),
      render: (p) => (sum > 0 ? fmt.pct(p.damage / sum, 1) : UNKNOWN),
      sort: (p) => p.damage,
    },
  };
  const table: Column<PvpParticipant>[] = [
    {
      key: 'name',
      label: t(($) => $.columns.name),
      text: true,
      sticky: true,
      render: (p) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <ClassIcon name={hideNames ? null : classOf(p)} size={16} solid />
          <span className="font-semibold text-ink">{playerName(p, hideNames, t)}</span>
          {roles(p).map((role) => (
            <Badge key={role.key} shape="tag" tone={role.victim ? 'danger' : 'neutral'}>
              {role.label}
            </Badge>
          ))}
        </span>
      ),
      sort: (p) => playerName(p, hideNames, t),
    },
    ...columns.map((column) => all[column]),
  ];
  const participant = detail.participants.find((p) => String(p.id) === chosen) ?? null;
  return (
    <section aria-labelledby="pvp-participants" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="pvp-participants" className="m-0 text-lg">
          {t(($) => $.detail.participation)}
        </h3>
        <span className="text-xs text-ink-3">
          {t(($) => $.detail.participants, {
            count: detail.participants.length,
          })}
        </span>
      </div>
      <BarList
        rows={[...detail.participants]
          .sort((a, b) => b.damage - a.damage)
          .map((p) => ({
            key: String(p.id),
            label: (
              <span className="flex min-w-0 items-center gap-1.5">
                <ClassIcon name={hideNames ? null : classOf(p)} size={14} solid />
                <span className="truncate">{playerName(p, hideNames, t)}</span>
              </span>
            ),
            fraction: p.damage / total,
            color: classColor(hideNames ? null : classOf(p)),
            meterLabel: t(($) => $.detail.damageOf, {
              name: playerName(p, hideNames, t),
            }),
            value: fmt.compact.format(p.damage),
            sub: sum > 0 ? fmt.pct(p.damage / sum, 1) : UNKNOWN,
          }))}
      />
      <fieldset
        className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0"
        aria-label={t(($) => $.columns.label)}
      >
        <span className="mr-1 text-2xs font-semibold tracking-caps text-ink-3 uppercase">
          {t(($) => $.columns.label)}
        </span>
        {PARTICIPANT_COLUMNS.map((column) => (
          <Chip
            key={column}
            size="xs"
            pressed={columns.includes(column)}
            onPressedChange={() => toggle(column)}
          >
            {all[column].label}
          </Chip>
        ))}
      </fieldset>
      {/* Long headers may wrap, so the default columns fit the narrowest workspace; added
      columns still scroll sideways. */}
      <SortTable
        dense
        className="[&_[data-ui=sort]]:[text-align:inherit] [&_th]:align-bottom [&_th]:whitespace-normal"
        columns={table}
        rows={detail.participants}
        rowKey={(p) => String(p.id)}
        label={t(($) => $.detail.participation)}
        initialSort={{ key: 'damage', desc: true }}
        selected={chosen}
        onSelect={(p) => setChosen(String(p.id))}
        empty={t(($) => $.detail.noParticipants)}
      />
      <Skills
        key={participant?.id ?? 'none'}
        detail={detail}
        participant={participant}
        hideNames={hideNames}
      />
    </section>
  );
}

/**
 * The chosen participant's skills in this event, read like a report's skill breakdown: the
 * same metric groups (casts and hits, crit and multi-hit, positional and special hits, hit
 * size, timing) chosen once for every skill list, and the specialties native observed under
 * each skill. What native did not observe reads as unavailable.
 */
function Skills({
  detail,
  participant,
  hideNames,
}: {
  detail: PvpDetail;
  participant: PvpParticipant | null;
  hideNames: boolean;
}) {
  const { t } = useTranslation('pvp');
  const { t: tr } = useTranslation('reports');
  const fmt = useFormat();
  const [metrics, setMetrics] = useState<MetricGroup[]>(readMetrics);
  const [picking, setPicking] = useState(false);
  const [kind, setKind] = useState<SkillKind>('damage');
  const [castOnly, setCastOnly] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const pickerId = useId();
  const skillOf = useMemo(() => skillNames(detail, t), [detail, t]);
  if (!participant) return null;
  const player = detail.report.players.find((p) => String(p.id) === String(participant.id)) ?? null;
  const name = playerName(participant, hideNames, t);
  const color = classColor(hideNames ? null : classOf(participant));
  const heals = player?.skills.some((s) => s.healing > 0) ?? false;
  const shownKind: SkillKind = heals ? kind : 'damage';
  const table = player ? skillTable(player, shownKind) : { output: [], castOnly: [] };
  const rows = castOnly ? [...table.output, ...table.castOnly] : table.output;
  const figures = skillMetrics(tr, fmt, {
    kind: shownKind,
    spanSeconds: detail.report.duration_ms / 1000,
    groups: metrics,
  });
  const flagsMissing =
    needsFlags(metrics) &&
    player !== null &&
    player.flags_observed === null &&
    !rows.some((r) => r.flags_observed);
  const choose = (next: MetricGroup[]) => {
    setMetrics(next);
    storeMetrics(next);
  };
  const label = (id: EntityId, own: string | null) => own ?? skillOf(id);
  const value = (r: SkillRow) => (shownKind === 'damage' ? r.damage : r.healing);
  return (
    <div className="flex flex-col gap-2 border-t border-line-soft pt-3" data-ui="pvp-skills">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h4 className="m-0 mr-auto text-2xs font-semibold tracking-caps text-ink-3 uppercase">
          {t(($) => $.detail.skillsOf, { name })}
        </h4>
        {heals && (
          <SegmentedControl<SkillKind>
            size="xs"
            label={t(($) => $.detail.skillKind)}
            value={shownKind}
            onChange={setKind}
            options={[
              { value: 'damage', label: tr(($) => $.columns.damage) },
              { value: 'heal', label: tr(($) => $.columns.healing) },
            ]}
          />
        )}
        <Chip
          size="xs"
          pressed={castOnly}
          onPressedChange={setCastOnly}
          count={fmt.integer.format(table.castOnly.length)}
          disabled={!table.castOnly.length}
          title={tr(($) => $.skills.castOnlyTitle)}
        >
          {tr(($) => $.skills.castOnly)}
        </Chip>
        <Button
          size="xs"
          variant="ghost"
          icon={<Icon name="sliders" size={12} />}
          aria-expanded={picking}
          aria-controls={pickerId}
          title={tr(($) => $.skills.metricsTitle)}
          onClick={() => setPicking(!picking)}
        >
          {tr(($) => $.skills.metrics)}
          <span className="text-ink-3 figures">
            {fmt.integer.format(metrics.length)}/{fmt.integer.format(METRIC_GROUPS.length)}
          </span>
        </Button>
      </div>
      <div id={pickerId} className="empty:hidden">
        {picking && <MetricPicker metrics={metrics} onChange={choose} />}
      </div>
      {flagsMissing && <Note>{tr(($) => $.skills.noFlags)}</Note>}
      {rows.length ? (
        <ul
          data-ui="skill-rows"
          aria-label={tr(($) => $.skills.table, { name })}
          className="m-0 list-none border-y border-line-soft p-0"
        >
          {rows.map((r) => {
            const id = String(r.id);
            const skill = label(r.id, r.name);
            const open = opened === id;
            const specialties = r.specialties.length;
            return (
              <li
                key={id}
                data-ui="skill-row"
                data-open={open || undefined}
                className="border-b border-line-soft last:border-b-0 data-open:shadow-[inset_2px_0_0_var(--color-accent)]"
              >
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-2.5 py-2.5">
                  <SkillArt id={r.id} name={skill} />
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-baseline gap-3">
                      <span className="min-w-0 text-md leading-snug font-semibold wrap-anywhere text-ink">
                        {skill}
                      </span>
                      {specialties > 0 && (
                        <Pressable
                          className="shrink-0 rounded-sm text-xs text-ink-3 hover:text-accent-strong aria-expanded:text-accent"
                          aria-expanded={open}
                          title={t(($) => $.detail.specialtiesTitle, {
                            name: skill,
                          })}
                          onClick={() => setOpened(open ? null : id)}
                        >
                          {t(($) => $.detail.specialties, {
                            count: specialties,
                          })}
                        </Pressable>
                      )}
                      <span className="ml-auto flex shrink-0 items-baseline gap-3 figures">
                        <span className="text-md font-semibold text-ink">
                          {fmt.number.format(value(r))}
                        </span>
                        <span className="w-14 text-right text-sm text-ink-2">
                          {fmt.pct(r.share)}
                        </span>
                      </span>
                    </div>
                    <Meter
                      className="mt-1.5 flex w-full"
                      fraction={r.share}
                      color={color}
                      label={t(($) => $.detail.damageOf, { name: skill })}
                    />
                    {figures.length > 0 && (
                      <dl className="m-0 mt-2 grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-x-4 gap-y-1 text-sm">
                        {figures.map((metric) => (
                          <Figure
                            key={metric.key}
                            label={metric.label}
                            title={metric.title}
                            wide={metric.wide?.(r) ?? false}
                          >
                            {metric.render(r)}
                          </Figure>
                        ))}
                      </dl>
                    )}
                  </div>
                </div>
                {open && (
                  <div className="border-t border-line-soft px-2.5 pt-3 pb-4 @3xl:pl-14.5">
                    <Specialties items={r.specialties} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-sm text-ink-3">{t(($) => $.detail.noSkills)}</p>
      )}
    </div>
  );
}
