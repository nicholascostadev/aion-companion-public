import { describe, expect, it } from 'vitest';
import { normalizePvpPage, normalizePvpStatus } from './pvpNormalize';

describe('PvP status from native', () => {
  it('is absent when native sends none', () => {
    expect(normalizePvpStatus(undefined)).toBeNull();
    expect(normalizePvpStatus(null)).toBeNull();
  });

  it('keeps missing metadata unavailable, never zero, and unknown attribution unconfirmed', () => {
    const status = normalizePvpStatus({
      active: true,
      kills: 2,
      deaths: 1,
      assists: 0,
      dealt: 9_000,
      taken: 4_000,
      ranking_points: 'n/a',
      recent: [
        {
          id: 'pvp-1',
          kind: 'kill',
          at_ms: 10,
          duration_ms: 5_000,
          opponent: { id: 7, name: null, class: 'Ranger', gear_score: null },
          damage: 6_000,
          total_damage: 9_000,
          other_attackers: 1,
          attribution: 'guessed',
        },
      ],
    });
    expect(status).toMatchObject({
      active: true,
      kills: 2,
      ranking_points: null,
      abyss_points: null,
      abyss_points_per_hour: null,
      error: null,
    });
    const [row] = status!.recent;
    expect(row!.attribution).toBe('unknown');
    expect(row!.ranking_points).toBeNull();
    expect(row!.zone_id).toBeNull();
    expect(row!.opponent).toMatchObject({
      id: 7,
      name: null,
      server_id: null,
      gear_score: null,
      combat_power: null,
      abyss_rank: null,
      max_hp: null,
    });
  });

  it('falls back to activity for PvP context when native sends none', () => {
    expect(normalizePvpStatus({ active: true })!.context).toBe(true);
    expect(normalizePvpStatus({ active: false })!.context).toBe(false);
    expect(normalizePvpStatus({ active: false, context: true })!.context).toBe(true);
  });

  it('reads a page of saved events', () => {
    const page = normalizePvpPage({ items: [{ id: 'a', kind: 'death', at_ms: 5 }], total: 3 });
    expect(page.total).toBe(3);
    expect(page.items[0]).toMatchObject({ id: 'a', kind: 'death', opponent: null });
  });
});
