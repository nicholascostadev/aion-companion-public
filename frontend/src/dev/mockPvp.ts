import { ABYSS, FRESH, IDLE, PVP } from './mockScenario';
import { rng } from './mockCombat';

/*
 * DEV ONLY (`?mock`). Player-versus-player data in this app's native wire shapes, so the
 * meter's PvP view, PvP history and an event's replay can be checked without game traffic.
 * Every name below is fictional mock data, and the zone ids are placeholders. Some events
 * deliberately lack what the game may not send (gear, power, rank, points, the killer), so
 * unavailable and inferred states show too.
 *
 * - `?mock` has a quiet session: a tally and recent events, no player combat right now.
 * - `?mock=pvp` is the same session in player combat, so the meter opens on PvP.
 * - `?mock=abyss-farming` has no player outcome this session, only Abyss Points gained.
 * - `?mock=fresh` has no PvP at all.
 */

type Kind = 'kill' | 'assist' | 'death';
type Attribution = 'observed' | 'inferred' | 'unknown';

interface MockPlayer {
  id: number;
  name: string | null;
  class: string | null;
  server_id: number | null;
  gear_score: number | null;
  combat_power: number | null;
  abyss_rank: number | null;
  max_hp: number | null;
  skills: { id: number; name: string; power: number }[];
}

/** You: the mock evening's local Ranger. */
const ME: MockPlayer = {
  id: 1,
  name: 'Lyrienne',
  class: 'Ranger',
  server_id: 2101,
  gear_score: 2310,
  combat_power: 109_680,
  abyss_rank: 7,
  max_hp: 41_200,
  skills: [
    { id: 14020000, name: 'Snipe', power: 2.6 },
    { id: 14010000, name: 'Deadshot', power: 3.4 },
    { id: 14080000, name: 'Burst Arrow', power: 1.8 },
    { id: 14060000, name: 'Griffon Arrow', power: 1.1 },
  ],
};

/** Fictional opponents and allies (mock data). */
const PLAYERS: MockPlayer[] = [
  {
    id: 501,
    name: 'Vorhaxx',
    class: 'Assassin',
    server_id: 1203,
    gear_score: 2275,
    combat_power: 106_400,
    abyss_rank: 5,
    max_hp: 37_900,
    skills: [
      { id: 13010000, name: 'Swift Edge', power: 1.4 },
      { id: 13020000, name: 'Surprise Attack', power: 2.6 },
      { id: 13040000, name: 'Ambush', power: 3.1 },
    ],
  },
  {
    id: 502,
    name: 'Thessaly',
    class: 'Sorcerer',
    server_id: 1203,
    gear_score: 2190,
    combat_power: 98_350,
    abyss_rank: 9,
    max_hp: 33_400,
    skills: [
      { id: 15010000, name: 'Flame Bolt', power: 1.6 },
      { id: 15040000, name: 'Ice Chain', power: 1.3 },
      { id: 15060000, name: 'Blaze', power: 2.8 },
    ],
  },
  {
    id: 503,
    name: 'Grumwald',
    class: 'Templar',
    server_id: 1204,
    gear_score: 2401,
    combat_power: 118_900,
    abyss_rank: 3,
    max_hp: 55_800,
    skills: [
      { id: 12010000, name: 'Shield Bash', power: 1.1 },
      { id: 12020000, name: 'Punishment', power: 1.7 },
    ],
  },
  // Seen only in passing: the game sent no gear, power, rank or HP.
  {
    id: 504,
    name: 'Ishkarel',
    class: 'Chanter',
    server_id: null,
    gear_score: null,
    combat_power: null,
    abyss_rank: null,
    max_hp: null,
    skills: [{ id: 18010000, name: 'Meteor Strike', power: 1.5 }],
  },
  {
    id: 505,
    name: null,
    class: null,
    server_id: null,
    gear_score: null,
    combat_power: null,
    abyss_rank: null,
    max_hp: null,
    skills: [{ id: 11020000, name: 'Keen Strike', power: 1.6 }],
  },
];

/** An ally from your side who joined some fights (mock data). */
const ALLY: MockPlayer = {
  id: 2,
  name: 'Kaelthos',
  class: 'Gladiator',
  server_id: 2101,
  gear_score: 2245,
  combat_power: 104_210,
  abyss_rank: 8,
  max_hp: 48_600,
  skills: [
    { id: 11040000, name: 'Wrathful Strike', power: 2.4 },
    { id: 11050000, name: 'Crushing Wave', power: 1.9 },
  ],
};

interface Spec {
  id: string;
  kind: Kind;
  agoMs: number;
  durationMs: number;
  opponent: MockPlayer;
  allies: MockPlayer[];
  rp: number | null;
  ap: number | null;
  attribution: Attribution;
  shield: number | null;
  /** The killer is known (observed or inferred). */
  killer: boolean;
}

const MINUTE = 60_000;
/** One mock event: id, outcome, minutes ago, length, opponent, allies, points, attribution. */
const spec = (
  id: string,
  kind: Kind,
  agoMin: number,
  durationMs: number,
  opponent: MockPlayer,
  allies: MockPlayer[],
  rp: number | null,
  ap: number | null,
  attribution: Attribution,
  shield: number | null,
  killer = true,
): Spec => ({
  id,
  kind,
  agoMs: agoMin * MINUTE,
  durationMs,
  opponent,
  allies,
  rp,
  ap,
  attribution,
  shield,
  killer,
});
const [VORHAXX, THESSALY, GRUMWALD, ISHKAREL, NAMELESS] = PLAYERS as [
  MockPlayer,
  MockPlayer,
  MockPlayer,
  MockPlayer,
  MockPlayer,
];
const SPECS: Spec[] = [
  spec('pvp-001', 'kill', 2, 14_200, VORHAXX, [], 18, 420, 'observed', 3_120),
  spec('pvp-002', 'assist', 6, 22_800, GRUMWALD, [ALLY], 6, 180, 'observed', 8_400),
  spec('pvp-003', 'death', 11, 9_600, THESSALY, [], -12, null, 'observed', null),
  spec('pvp-004', 'kill', 19, 18_400, ISHKAREL, [ALLY], null, 260, 'inferred', null),
  spec('pvp-005', 'kill', 27, 11_100, THESSALY, [], 15, 390, 'observed', 1_480),
  spec('pvp-006', 'death', 41, 16_700, NAMELESS, [], null, null, 'unknown', null, false),
  spec('pvp-007', 'assist', 58, 31_200, VORHAXX, [ALLY, ISHKAREL], 4, 140, 'inferred', 2_050),
  spec('pvp-008', 'kill', 96, 12_900, GRUMWALD, [], 21, 510, 'observed', 6_300),
  spec('pvp-009', 'death', 180, 20_300, VORHAXX, [ALLY], -9, null, 'inferred', null),
  spec('pvp-010', 'kill', 26 * 60, 15_800, THESSALY, [], 17, 400, 'observed', 900),
  spec('pvp-011', 'kill', 27 * 60, 10_400, ISHKAREL, [], 12, 330, 'observed', null),
  spec('pvp-012', 'death', 50 * 60, 13_500, GRUMWALD, [], -14, null, 'observed', 4_200),
];

const OPENED = Date.now();
let history = FRESH ? [] : [...SPECS];

/* ---------- One event's fight, built from deterministic hits ---------- */

interface Built {
  summary: Record<string, unknown>;
  detail: Record<string, unknown>;
}
const built = new Map<string, Built>();

function build(spec: Spec): Built {
  const cached = built.get(spec.id);
  if (cached) return cached;
  const random = rng(spec.id.split('').reduce((sum, c) => sum + c.charCodeAt(0), 7));
  const victim = spec.kind === 'death' ? ME : spec.opponent;
  const attackers =
    spec.kind === 'death'
      ? [spec.opponent, ...spec.allies.filter((a) => a !== ALLY)]
      : [ME, ...spec.allies];
  const defenders = spec.kind === 'death' ? [ME, ...spec.allies] : [spec.opponent];
  const everyone = [...new Set([ME, spec.opponent, ...spec.allies])];
  const damage = new Map<number, number>();
  // Native totals count damage to the victim only; defenders' answers stay out of them.
  const toVictim = new Map<number, number>();
  const skillDamage = new Map<string, { hits: number; crits: number; damage: number }>();
  const events: Record<string, unknown>[] = [];
  const hp: Record<string, unknown>[] = [];
  const maxHp = victim.max_hp ?? 36_000;
  let victimHp = maxHp;
  let myHp = ME.max_hp ?? 40_000;
  const end = spec.durationMs;
  hp.push({
    entity: victim.id,
    at_ms: 0,
    current: maxHp,
    max: victim.max_hp ?? maxHp,
  });
  if (victim !== ME) hp.push({ entity: ME.id, at_ms: 0, current: myHp, max: ME.max_hp });
  // Openers: effects on both sides.
  events.push({
    at_ms: 300,
    kind: 'buff',
    source: ME.id,
    target: ME.id,
    skill: 14110000,
    duration_ms: 8_000,
  });
  events.push({
    at_ms: 900,
    kind: 'debuff',
    source: attackers[0]!.id,
    target: victim.id,
    skill: 15040000,
    duration_ms: 4_000,
  });
  events.push({
    at_ms: 2_400,
    kind: 'dispel',
    source: victim.id,
    target: victim.id,
    skill: 12110000,
  });
  let at = 600;
  let last: { source: number; skill: number } | null = null;
  const total = maxHp;
  let dealt = 0;
  while (at < end - 400) {
    const source = attackers[Math.floor(random() * attackers.length)]!;
    const skill = source.skills[Math.floor(random() * source.skills.length)]!;
    const crit = random() < 0.28;
    const share = (total / ((end / 700) * 0.92)) * skill.power * (0.6 + random() * 0.6);
    const amount = Math.round(share * (crit ? 1.5 : 1));
    const shielded = spec.shield !== null && random() < 0.12 ? Math.round(amount * 0.3) : null;
    if (dealt + amount >= total) break;
    dealt += amount;
    victimHp = Math.max(1, total - dealt);
    events.push({
      at_ms: at,
      kind: 'damage',
      source: source.id,
      target: victim.id,
      skill: skill.id,
      amount,
      critical: crit,
      ...(shielded ? { shield_absorbed: shielded } : {}),
    });
    hp.push({ entity: victim.id, at_ms: at, current: victimHp });
    damage.set(source.id, (damage.get(source.id) ?? 0) + amount);
    toVictim.set(source.id, (toVictim.get(source.id) ?? 0) + amount);
    const key = `${source.id}:${skill.id}`;
    const row = skillDamage.get(key) ?? { hits: 0, crits: 0, damage: 0 };
    skillDamage.set(key, {
      hits: row.hits + 1,
      crits: row.crits + (crit ? 1 : 0),
      damage: row.damage + amount,
    });
    last = { source: source.id, skill: skill.id };
    // The defenders answer.
    if (random() < 0.35) {
      const from = defenders[Math.floor(random() * defenders.length)]!;
      const hit = from.skills[0]!;
      const back = Math.round(900 + random() * 1800);
      events.push({
        at_ms: at + 150,
        kind: 'damage',
        source: from.id,
        target: attackers[0]!.id,
        skill: hit.id,
        amount: back,
      });
      if (attackers[0] === ME) {
        myHp = Math.max(1, myHp - back);
        hp.push({ entity: ME.id, at_ms: at + 150, current: myHp });
      }
      damage.set(from.id, (damage.get(from.id) ?? 0) + back);
      const k = `${from.id}:${hit.id}`;
      const r = skillDamage.get(k) ?? { hits: 0, crits: 0, damage: 0 };
      skillDamage.set(k, {
        hits: r.hits + 1,
        crits: r.crits,
        damage: r.damage + back,
      });
    }
    if (random() < 0.08)
      events.push({
        at_ms: at + 80,
        kind: 'heal',
        source: victim.id,
        target: victim.id,
        skill: 17100000,
        amount: Math.round(1200 + random() * 900),
      });
    at += Math.round(450 + random() * 700);
  }
  // The final blow.
  const finisher = last ?? {
    source: attackers[0]!.id,
    skill: attackers[0]!.skills[0]!.id,
  };
  const finalAmount = Math.max(1, total - dealt);
  events.push({
    at_ms: end,
    kind: 'damage',
    source: finisher.source,
    target: victim.id,
    skill: finisher.skill,
    amount: finalAmount,
    critical: true,
    ...(spec.attribution === 'observed' ? { outcome: 'final_blow' } : {}),
  });
  damage.set(finisher.source, (damage.get(finisher.source) ?? 0) + finalAmount);
  toVictim.set(finisher.source, (toVictim.get(finisher.source) ?? 0) + finalAmount);
  events.push({
    at_ms: end + 50,
    kind: 'death',
    target: victim.id,
    ...(spec.attribution !== 'unknown' ? { source: finisher.source, skill: finisher.skill } : {}),
  });
  hp.push({ entity: victim.id, at_ms: end + 50, current: 0 });
  const totalDamage = [...toVictim.values()].reduce((a, b) => a + b, 0);
  // A kill or assist counts your damage to the victim; a death the attacker's damage to you.
  const mine = toVictim.get(spec.kind === 'death' ? spec.opponent.id : ME.id) ?? 0;
  const summary = {
    id: spec.id,
    kind: spec.kind,
    at_ms: OPENED - spec.agoMs,
    duration_ms: spec.durationMs,
    zone_id: 210_010_000,
    opponent: wirePlayer(spec.opponent),
    damage: mine,
    total_damage: totalDamage,
    other_attackers: Math.max(0, attackers.length - 1),
    ranking_points: spec.rp,
    abyss_points: spec.ap,
    attribution: spec.attribution,
  };
  const players = everyone.map((p) => ({
    id: p.id,
    name: p.name,
    class: p.class,
    local: p === ME,
    party: p === ME || p === ALLY,
    server_id: p.server_id,
    gear_score: p.gear_score,
    combat_power: p.combat_power,
    damage: damage.get(p.id) ?? 0,
    healing: 0,
    received: 0,
    deaths: p === victim ? 1 : 0,
    skills: p.skills.flatMap((s) => {
      const row = skillDamage.get(`${p.id}:${s.id}`);
      return row
        ? [
            {
              id: s.id,
              name: s.name,
              damage: row.damage,
              hits: row.hits,
              crits: row.crits,
              healing: 0,
              received: 0,
            },
          ]
        : [];
    }),
  }));
  const detail = {
    summary,
    local_id: ME.id,
    victim_id: victim.id,
    killer_id: spec.killer ? finisher.source : null,
    kill_skill: spec.killer ? finisher.skill : null,
    shield_absorbed: spec.shield,
    participants: everyone.map((p) => ({
      ...wirePlayer(p),
      damage: toVictim.get(p.id) ?? 0,
    })),
    report: {
      detail_level: 'full',
      id: spec.id,
      label: null,
      started_ms: OPENED - spec.agoMs - spec.durationMs,
      duration_ms: spec.durationMs + 50,
      end_reason: 'pvp',
      zone_id: 210_010_000,
      players,
      targets: [],
      highlights: [],
      warnings: [],
      coverage: {
        damage: true,
        healing: true,
        buffs: true,
        deaths: true,
        hp: true,
      },
      event_count: events.length,
      events,
      buffs: [],
      hp,
      events_truncated: false,
      event_window_start_ms: null,
    },
  };
  const value = { summary, detail };
  built.set(spec.id, value);
  return value;
}

function wirePlayer(p: MockPlayer) {
  return {
    id: p.id,
    name: p.name,
    class: p.class,
    server_id: p.server_id,
    gear_score: p.gear_score,
    combat_power: p.combat_power,
    abyss_rank: p.abyss_rank,
    max_hp: p.max_hp,
  };
}

/* ---------- Session tally ---------- */

let cleared = false;
let farmingFrom = 0;
const SESSION_AP = 2_610;

/** `offline_status.pvp`: null on a first run, as an engine that has nothing yet. */
export function pvpStatus() {
  if (FRESH) return null;
  const session =
    cleared || ABYSS === 'farming' ? [] : history.filter((spec) => spec.agoMs < 120 * MINUTE);
  const recent = session.map((spec) => build(spec).summary);
  const count = (kind: Kind) => session.filter((spec) => spec.kind === kind).length;
  const sum = (pick: (s: Record<string, unknown>) => number) =>
    recent.reduce((total, s) => total + pick(s), 0);
  const hours = Math.max(
    0.25,
    (Date.now() - (farmingFrom || OPENED - 2 * 60 * MINUTE)) / 3_600_000,
  );
  const ap = farmingFrom ? 0 : SESSION_AP;
  return {
    active: PVP && !IDLE,
    context: PVP,
    kills: count('kill'),
    deaths: count('death'),
    assists: count('assist'),
    dealt: sum((s) => (s.kind === 'death' ? 0 : Number(s.damage))),
    taken: sum((s) => (s.kind === 'death' ? Number(s.damage) : 0)),
    ranking_points: 4_812,
    abyss_points: ap,
    abyss_points_per_hour: Math.round(ap / hours),
    recent,
    error: null,
  };
}

export function pvpLogs(query: Record<string, unknown>) {
  const search = typeof query.search === 'string' ? query.search.toLowerCase() : '';
  const kind = typeof query.kind === 'string' ? query.kind : null;
  const offset = typeof query.offset === 'number' ? query.offset : 0;
  const limit = typeof query.limit === 'number' ? query.limit : 50;
  const matching = history.filter(
    (spec) =>
      (!kind || spec.kind === kind) &&
      (!search || (spec.opponent.name ?? '').toLowerCase().includes(search)),
  );
  return {
    items: matching.slice(offset, offset + limit).map((spec) => build(spec).summary),
    total: matching.length,
  };
}

export function pvpLog(id: unknown) {
  const spec = history.find((s) => s.id === id);
  if (!spec) throw new Error(`No PvP event ${String(id)}`);
  return build(spec).detail;
}

export function pvpDelete(ids: unknown) {
  const gone = new Set(Array.isArray(ids) ? ids : []);
  const before = history.length;
  history = history.filter((spec) => !gone.has(spec.id));
  return before - history.length;
}

export function pvpAction(action: unknown) {
  if (action === 'clear') cleared = true;
  if (action === 'reset_farming') farmingFrom = Date.now();
  return pvpStatus();
}
