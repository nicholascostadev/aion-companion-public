import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_FALLBACK } from '../../lib/offlineNormalize';
import { liveStatus } from '../../test/companionStatus';
import type { OverlayStatus } from '../../types/companion';
import type {
  AbyssBoss,
  CombatReport,
  OfflineSettings,
  PolledOfflineStatus,
} from '../../types/offline';
import type { PvpStatus, PvpSummary } from '../../types/pvp';
import { Meter } from './meterHarness';
import { meterReport } from './meterFixtures';

/*
 * The Abyss inside the meter: PvP as its sheet and the PvP and Boss switch a confirmed field
 * boss adds, in full and compact. When each view shows is decided and tested in `meterState`.
 */

afterEach(cleanup);

const live = liveStatus({ running: true, phase: 'capturing', duration_ms: 30_000, events: 9 });
const overlay: OverlayStatus = {
  locked: false,
  ready: true,
  visible: true,
  can_lock: true,
  saved_path: '',
  errors: [],
};
const pvp: PvpStatus = {
  active: false,
  context: true,
  kills: 2,
  deaths: 1,
  assists: 3,
  dealt: 48_000,
  taken: 21_000,
  ranking_points: 4_812,
  abyss_points: null,
  abyss_points_per_hour: null,
  recent: [],
  error: null,
};
/** A kill this session recorded; fictional player. */
const kill: PvpSummary = {
  id: 'pvp-1',
  kind: 'kill',
  at_ms: 0,
  duration_ms: 9_000,
  zone_id: 20,
  opponent: {
    id: 51,
    name: 'Vaelor',
    class: 'Gladiator',
    server_id: null,
    gear_score: null,
    combat_power: null,
    abyss_rank: null,
    max_hp: null,
  },
  damage: 18_000,
  total_damage: 18_000,
  other_attackers: 0,
  ranking_points: null,
  abyss_points: 120,
  attribution: 'observed',
};
const kerub: AbyssBoss = { id: 7001, npc_id: 2_400_100, name: 'Kerub Warden' };
const bossFight = meterReport({
  id: 'fight-abyss',
  targets: [{ id: 7001, name: 'Kerub Warden', boss: true, dummy: false, damage: 74_600 }],
});

function abyss({
  boss = null,
  report = null,
  settings = {},
  tally = {},
}: {
  boss?: AbyssBoss | null;
  report?: CombatReport | null;
  settings?: Partial<OfflineSettings>;
  tally?: Partial<PvpStatus>;
} = {}): PolledOfflineStatus {
  return {
    settings: { ...SETTINGS_FALLBACK, ...settings },
    // The regular live fight, mobs included: never on the boss's meter.
    report: meterReport({ id: 'fight-abyss' }),
    library_count: 0,
    trackers: [],
    alerts: [],
    catalogue: null,
    capabilities: {},
    error: null,
    pvp: { ...pvp, ...tally },
    abyss: { zone_id: 20, boss, report },
  };
}

function props(offline: PolledOfflineStatus, extra: Partial<Parameters<typeof Meter>[0]> = {}) {
  return {
    status: live,
    overlay,
    error: '',
    busy: false,
    onReset: vi.fn<() => void>(),
    onHide: vi.fn<() => void>(),
    offline,
    library: { list: () => Promise.resolve([]), read: () => Promise.reject(new Error('none')) },
    ...extra,
  };
}

const viewSwitch = () => screen.queryByRole('group', { name: 'Abyss view' });
const segment = (name: 'PvP' | 'Boss') =>
  within(screen.getByRole('group', { name: 'Abyss view' })).getByRole('button', { name });
const choose = (name: 'PvP' | 'Boss') => fireEvent.click(segment(name));
const pvpShown = () => document.querySelector('[data-view="pvp"]') !== null;

describe('the Abyss inside the DPS meter', () => {
  it('shows PvP between fights with no way back to the DPS meter and no switch', () => {
    render(<Meter {...props(abyss())} />);
    expect(pvpShown()).toBe(true);
    expect(viewSwitch()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to the DPS meter' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Hide' })).toBeTruthy();
  });

  it('keeps a short farming sheet with Abyss Points until a player outcome is recorded', () => {
    // Show Abyss Points farming is off: the Abyss counts them anyway.
    const farming = {
      kills: 0,
      deaths: 0,
      assists: 0,
      abyss_points: 2_610,
      abyss_points_per_hour: 870,
    };
    const settings = { pvp_show_farming: false };
    const recentList = () => screen.queryByRole('list', { name: 'Recent PvP events' });
    const replayHint = () => screen.queryByText('Press a row to open its replay');
    const points = () => screen.getByLabelText('Abyss Points farming');
    // Idle between fights, and farming an engaged field boss: no list, hint or placeholder.
    const pvpActions = { resetFarming: vi.fn<() => void>() };
    const { rerender } = render(
      <Meter {...props(abyss({ settings, tally: farming }), { pvpActions })} />,
    );
    for (const shown of [
      abyss({ settings, tally: farming }),
      abyss({ boss: kerub, report: bossFight, settings, tally: farming }),
    ]) {
      rerender(<Meter {...props(shown, { pvpActions })} />);
      expect(pvpShown()).toBe(true);
      expect(recentList()).toBeNull();
      expect(screen.queryByText('No player fights this session yet')).toBeNull();
      expect(replayHint()).toBeNull();
      expect(points().textContent).toContain('2,610');
      expect(screen.getByRole('button', { name: 'Reset Abyss Points' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Hide' })).toBeTruthy();
    }
    // Boss damage never adds a row; the first recorded outcome brings the list and hint back.
    rerender(
      <Meter
        {...props(
          abyss({
            boss: kerub,
            report: bossFight,
            settings,
            tally: { ...farming, kills: 1, recent: [kill] },
          }),
          { pvpActions },
        )}
      />,
    );
    expect(pvpShown()).toBe(true);
    expect(within(recentList()!).getAllByRole('listitem')).toHaveLength(1);
    expect(replayHint()).toBeTruthy();
    expect(points().textContent).toContain('2,610');
  });

  it("switches between PvP and the field boss's own meter on request", () => {
    const { rerender } = render(<Meter {...props(abyss({ boss: kerub }))} />);
    // Detection alone offers the boss, on PvP.
    expect(pvpShown()).toBe(true);
    expect(segment('PvP').getAttribute('aria-pressed')).toBe('true');
    expect(segment('Boss').title).toBe('Kerub Warden: damage to this field boss alone');
    choose('Boss');
    expect(pvpShown()).toBe(false);
    expect(segment('Boss').getAttribute('aria-pressed')).toBe('true');
    // Not engaged yet: the boss is named and the meter waits for it.
    expect(screen.getByText('No damage to Kerub Warden yet')).toBeTruthy();
    rerender(<Meter {...props(abyss({ boss: kerub, report: bossFight }))} />);
    expect(screen.getByRole('list', { name: 'Players by damage' })).toBeTruthy();
    // Saved fights would mix the regular fight back in.
    expect(screen.queryByRole('button', { name: 'History' })).toBeNull();
    expect(screen.getByRole('button', { name: 'New fight' })).toBeTruthy();
    choose('PvP');
    expect(pvpShown()).toBe(true);
  });

  it('keeps the switch on both compact lines, clickable while locked', () => {
    const compact = abyss({ boss: kerub, settings: { compact_strip: true } });
    render(<Meter {...props(compact, { overlay: { ...overlay, locked: true } })} />);
    expect(document.querySelector('[data-variant="strip"][data-view="pvp"]')).toBeTruthy();
    expect(segment('Boss').hasAttribute('data-hit')).toBe(true);
    choose('Boss');
    expect(document.querySelector('[data-variant="strip"]:not([data-view])')).toBeTruthy();
    expect(segment('PvP').hasAttribute('data-hit')).toBe(true);
  });

  it('keeps keyboard focus on the switch when it changes the view', () => {
    render(<Meter {...props(abyss({ boss: kerub }))} />);
    segment('Boss').focus();
    choose('Boss');
    expect(document.activeElement).toBe(segment('Boss'));
    choose('PvP');
    expect(document.activeElement).toBe(segment('PvP'));
  });
});
