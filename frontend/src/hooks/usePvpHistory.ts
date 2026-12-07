import { useCallback, useEffect, useRef, useState } from 'react';
import { deletePvpLogs, listPvpLogs, readPvpLog } from '../services/pvp';
import type {
  OpenedEvent,
  PvpFilters,
  PvpHistoryState,
  PvpLogQuery,
  PvpSummary,
} from '../types/pvp';

/** Events read per page. */
export const PVP_PAGE = 50;

/**
 * The saved PvP history as the workspace reads it: one filtered list (search and outcome),
 * read a page at a time, deletion, and the one event opened in full. It reads only while
 * `shown`, and again when `revision` changes (a new event this session).
 */
export function usePvpHistory(
  native: boolean,
  { shown, revision }: { shown: boolean; revision: string },
): PvpHistoryState {
  const [filters, setFilters] = useState<PvpFilters>({
    search: '',
    kind: null,
  });
  const [items, setItems] = useState<PvpSummary[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState<OpenedEvent | null>(null);
  // Answers of an earlier filter never overwrite a later one.
  const request = useRef(0);

  const read = useCallback(
    async (offset: number) => {
      if (!native) return;
      const asked = ++request.current;
      setLoading(true);
      try {
        const query: PvpLogQuery = { offset, limit: PVP_PAGE };
        const search = filters.search.trim();
        if (search) query.search = search;
        if (filters.kind) query.kind = filters.kind;
        const page = await listPvpLogs(query);
        if (asked !== request.current) return;
        setItems((current) => (offset === 0 ? page.items : [...current, ...page.items]));
        setTotal(page.total);
        setError('');
      } catch (cause) {
        if (asked === request.current) setError(String(cause));
      } finally {
        if (asked === request.current) setLoading(false);
      }
    },
    [native, filters],
  );

  useEffect(() => {
    if (!shown) return;
    // A search waits for typing to settle; other changes read at once.
    const timer = setTimeout(() => void read(0), filters.search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [shown, read, revision, filters.search]);

  const open = useCallback(
    async (id: string) => {
      setOpened({ id, detail: null, loading: true, error: '' });
      if (!native) return;
      try {
        const detail = await readPvpLog(id);
        setOpened((current) =>
          current?.id === id ? { id, detail, loading: false, error: '' } : current,
        );
      } catch (cause) {
        setOpened((current) =>
          current?.id === id ? { id, detail: null, loading: false, error: String(cause) } : current,
        );
      }
    },
    [native],
  );

  const remove = useCallback(
    async (ids: string[]) => {
      if (!native || ids.length === 0) return false;
      try {
        await deletePvpLogs(ids);
        const gone = new Set(ids);
        setItems((current) => current.filter((item) => !gone.has(item.id)));
        setTotal((current) => (current === null ? null : Math.max(0, current - ids.length)));
        setOpened((current) => (current && gone.has(current.id) ? null : current));
        setError('');
        void read(0);
        return true;
      } catch (cause) {
        setError(String(cause));
        return false;
      }
    },
    [native, read],
  );

  return {
    filters,
    setFilters: (patch: Partial<PvpFilters>) => setFilters((current) => ({ ...current, ...patch })),
    items,
    total,
    loading,
    error,
    more: total !== null && items.length < total,
    loadMore: () => void read(items.length),
    refresh: () => void read(0),
    opened,
    open: (id: string) => void open(id),
    close: () => setOpened(null),
    remove,
  };
}
