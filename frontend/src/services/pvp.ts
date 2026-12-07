import { invoke } from '@tauri-apps/api/core';
import { normalizeReport } from '../lib/offlineNormalize';
import {
  normalizePvpPage,
  normalizePvpParticipant,
  normalizePvpStatus,
  normalizePvpSummary,
} from '../lib/pvpNormalize';
import type {
  PvpActionName,
  PvpDetail,
  PvpLogPage,
  PvpLogQuery,
  PvpParticipant,
  PvpStatus,
} from '../types/pvp';
import { requestWorkspaceTab } from './alerts';
import { openWorkspace } from './companion';

/* Local-only PvP commands. Nothing here touches the network. */

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const nonZero = (value: unknown) => {
  const n = num(value);
  return n === null || n === 0 ? null : n;
};

/** `pvp_log`'s reply; throws when the event, its summary or its report is missing. */
export function normalizePvpDetail(value: unknown): PvpDetail {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const summary = normalizePvpSummary(v.summary);
  const report = normalizeReport(v.report);
  if (!summary || !report) throw new Error('Native returned no PvP event');
  return {
    summary,
    local_id: num(v.local_id) ?? 0,
    victim_id: num(v.victim_id) ?? 0,
    killer_id: nonZero(v.killer_id),
    kill_skill: nonZero(v.kill_skill),
    kill_skill_name:
      typeof v.kill_skill_name === 'string' && v.kill_skill_name.trim() ? v.kill_skill_name : null,
    shield_absorbed: num(v.shield_absorbed),
    participants: (Array.isArray(v.participants) ? v.participants : [])
      .map(normalizePvpParticipant)
      .filter((p): p is PvpParticipant => p !== null),
    report,
  };
}

/** Saved PvP events, newest first. Empty filters are dropped so native sees only what was set. */
export function listPvpLogs(query: PvpLogQuery): Promise<PvpLogPage> {
  const clean = Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== ''),
  );
  return invoke<unknown>('pvp_logs', { query: clean }).then(normalizePvpPage);
}

export const readPvpLog = (id: string): Promise<PvpDetail> =>
  invoke<unknown>('pvp_log', { id }).then(normalizePvpDetail);

/** Deletes saved events; answers how many native removed. */
export const deletePvpLogs = (ids: string[]): Promise<number> =>
  invoke<number>('pvp_log_delete', { ids });

/** Clears the session tally (`clear`) or the Abyss Points counter (`reset_farming`). */
export const runPvpAction = (action: PvpActionName): Promise<PvpStatus | null> =>
  invoke<unknown>('pvp_action', { action }).then(normalizePvpStatus);

/** The workspace route of one saved event: PvP history with that event open. */
export const pvpRoute = (id: string) => `pvp:${id}`;

/** Opens the workspace on one saved event's detail, from an in-game window. */
export async function openPvpEvent(id: string) {
  await openWorkspace();
  await requestWorkspaceTab(pvpRoute(id));
}
