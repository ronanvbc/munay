import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apply, type Action } from '../../shared/logic';
import type { QaRepo, QaRepoInput } from '../../shared/qa';
import type { Bootstrap, GroupData, Id, SavedView, User, Workspace } from '../../shared/types';
import { ApiError, api, errorMessage } from './api';
import { newId } from './format';

interface StoreValue {
  data: Bootstrap;
  me: User;
  user: (id: Id | null) => User | undefined;
  userName: (id: Id) => string;
  /** Members of a group plus admins: who can be assigned or mentioned there. */
  peopleOf: (group: GroupData) => User[];
  dispatch: (groupId: Id, action: Action) => void;
  replaceWorkspace: (groupId: Id, ws: Workspace) => void;
  reload: () => Promise<void>;
  saveViews: (views: SavedView[]) => Promise<void>;
  markRead: (ids: Id[] | null) => Promise<void>;
  /** Registra (sin `id`) o cambia un repositorio de automatización QA. Lanza el error del servidor. */
  saveQaRepo: (input: QaRepoInput & { groupId: Id }, id?: Id) => Promise<QaRepo>;
  deleteQaRepo: (id: Id) => Promise<void>;
  logout: () => Promise<void>;
  saving: boolean;
  /** The queue is stalled on a network/server problem and will retry by itself. */
  offline: boolean;
  live: boolean;
  error: string | null;
  setError: (e: string | null) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

interface Pending {
  groupId: Id;
  action: Action;
}

/** Network failures and 5xx are worth retrying; 4xx means the action will never be accepted. */
const isTransient = (e: unknown) => (e instanceof ApiError ? e.status >= 500 || e.status === 429 : true);
const backoffMs = (attempt: number) => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5));

export function StoreProvider({ children, onLoggedOut }: { children: ReactNode; onLoggedOut: () => void }) {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [live, setLive] = useState(false);
  const [offline, setOffline] = useState(false);
  const queue = useRef<Pending[]>([]);
  const running = useRef(false);
  const reloadTimer = useRef<number | undefined>(undefined);
  const retryTimer = useRef<number | undefined>(undefined);
  const attempt = useRef(0);
  /** Last event sequence seen. Anything at or below it already happened here. */
  const seq = useRef(0);
  /** Server process that issued those sequence numbers; a restart resets the counter. */
  const epoch = useRef('');

  const acceptSeq = useCallback((value?: number) => {
    if (typeof value === 'number' && value > seq.current) seq.current = value;
  }, []);

  const reload = useCallback(async () => {
    try {
      setData(await api.get<Bootstrap>('/api/bootstrap'));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  /** Coalesces bursts of server events; waits until local writes are confirmed. */
  const scheduleReload = useCallback(() => {
    window.clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => {
      if (running.current) scheduleReload();
      else void reload();
    }, 150);
  }, [reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setWorkspace = useCallback(
    (groupId: Id, fn: (ws: Workspace) => Workspace) =>
      setData((d) => d && { ...d, groups: d.groups.map((g) => (g.id === groupId ? { ...g, workspace: fn(g.workspace) } : g)) }),
    [],
  );

  /**
   * Sends queued actions one at a time. A transient failure keeps the action and schedules a
   * retry with backoff; a permanent one drops only that action and restores the server state.
   * The server's workspace replaces the optimistic one once the queue for that group drains.
   */
  const drain = useCallback(async (): Promise<void> => {
    if (running.current) return;
    window.clearTimeout(retryTimer.current);
    if (!queue.current.length) {
      setOffline(false);
      return;
    }
    running.current = true;
    setSaving(true);
    let stalled: unknown = null;
    while (queue.current.length) {
      const { groupId, action } = queue.current[0];
      try {
        const res = await api.post<{ workspace: Workspace; changed: boolean; seq?: number }>(`/api/groups/${groupId}/actions`, { action });
        queue.current.shift();
        attempt.current = 0;
        setOffline(false);
        acceptSeq(res.seq);
        if (!queue.current.some((p) => p.groupId === groupId)) setWorkspace(groupId, () => res.workspace);
      } catch (e) {
        if (isTransient(e)) {
          stalled = e;
          break;
        }
        queue.current.shift();
        setError(errorMessage(e));
        await reload();
      }
    }
    running.current = false;
    setSaving(false);
    if (stalled) {
      setOffline(true);
      setError('Sin conexión con el servidor. Los cambios se reintentarán solos.');
      retryTimer.current = window.setTimeout(() => void drain(), backoffMs(attempt.current++));
    }
  }, [acceptSeq, reload, setWorkspace]);

  /** Retries as soon as the browser reports connectivity back, without waiting for the timer. */
  useEffect(() => {
    const onOnline = () => {
      attempt.current = 0;
      void drain();
    };
    // Las acciones en cola solo viven en memoria: cerrar la pestaña ahora las perdería.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!queue.current.length) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.clearTimeout(retryTimer.current);
      window.clearTimeout(reloadTimer.current);
    };
  }, [drain]);

  useEffect(() => {
    let events: EventSource | null = null;
    let opened = false;
    const connect = () => {
      events = new EventSource('/api/events');
      events.onopen = () => {
        setLive(true);
        // Reconnecting can skip events: catch up once, then rely on deltas again.
        if (opened) scheduleReload();
        opened = true;
        void drain();
      };
      events.onerror = () => setLive(false);
      events.onmessage = (event) => {
        let payload: { type?: string; seq?: number; epoch?: string } = {};
        try {
          payload = JSON.parse(event.data || '{}') as { type?: string; seq?: number; epoch?: string };
        } catch {
          return; // heartbeat or unexpected frame
        }
        if (payload.epoch && payload.epoch !== epoch.current) {
          // El servidor se reinició (o es la primera conexión): su contador empieza de cero otra vez.
          epoch.current = payload.epoch;
          seq.current = 0;
        }
        if (typeof payload.seq === 'number') {
          if (payload.seq <= seq.current) return; // echo of our own write
          seq.current = payload.seq;
        }
        scheduleReload();
      };
    };
    // Al salir de la página (recargar, escribir otra dirección…) el flujo se cierra a mano. Si no,
    // el navegador puede dejar abierta la conexión de la página anterior; con seis conexiones
    // ocupadas contra el mismo servidor deja de enviarle peticiones y la aplicación se congela.
    const onPageHide = () => {
      events?.close();
      events = null;
    };
    // Si el navegador devuelve la página desde su caché (botón atrás), se reconecta y se pone al día.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && !events) connect();
    };
    connect();
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      events?.close();
    };
  }, [drain, scheduleReload]);

  const value = useMemo<StoreValue | null>(() => {
    if (!data) return null;
    const byId = new Map(data.users.map((u) => [u.id, u]));
    const me = data.me;
    return {
      data,
      me,
      user: (id) => (id ? byId.get(id) : undefined),
      userName: (id) => byId.get(id)?.name ?? 'Desconocido',
      peopleOf: (group) => data.users.filter((u) => u.active && (u.isAdmin || group.memberIds.includes(u.id))),
      dispatch: (groupId, action) => {
        setWorkspace(groupId, (ws) =>
          apply(ws, action, {
            now: Date.now(),
            id: newId,
            actor: { id: me.id, name: me.name, isAdmin: me.isAdmin },
            userName: (id) => byId.get(id)?.name ?? 'Desconocido',
          }),
        );
        queue.current.push({ groupId, action });
        void drain();
      },
      replaceWorkspace: (groupId, ws) => setWorkspace(groupId, () => ws),
      reload,
      saveViews: async (views) => {
        setData((d) => d && { ...d, views });
        try {
          const res = await api.put<{ views: SavedView[]; seq?: number }>('/api/me/views', { views });
          acceptSeq(res.seq);
        } catch (e) {
          setError(errorMessage(e));
          await reload();
        }
      },
      markRead: async (ids) => {
        const now = Date.now();
        setData(
          (d) =>
            d && {
              ...d,
              notifications: d.notifications.map((n) => (ids === null || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n)),
            },
        );
        try {
          const res = await api.post<{ ok: boolean; seq?: number }>('/api/notifications/read', ids === null ? { all: true } : { ids });
          acceptSeq(res.seq);
        } catch (e) {
          setError(errorMessage(e));
        }
      },
      saveQaRepo: async (input, id) => {
        const res = id
          ? await api.patch<{ repo: QaRepo; seq?: number }>(`/api/qa/repos/${encodeURIComponent(id)}`, input)
          : await api.post<{ repo: QaRepo; seq?: number }>('/api/qa/repos', input);
        acceptSeq(res.seq);
        setData(
          (d) =>
            d && {
              ...d,
              qaRepos: [...d.qaRepos.filter((r) => r.id !== res.repo.id), res.repo].sort((a, b) => a.name.localeCompare(b.name) || a.createdAt - b.createdAt),
            },
        );
        return res.repo;
      },
      deleteQaRepo: async (id) => {
        const res = await api.del<{ ok: boolean; seq?: number }>(`/api/qa/repos/${encodeURIComponent(id)}`);
        acceptSeq(res.seq);
        setData((d) => d && { ...d, qaRepos: d.qaRepos.filter((r) => r.id !== id) });
      },
      logout: async () => {
        await api.post('/api/logout').catch(() => undefined);
        onLoggedOut();
      },
      saving,
      offline,
      live,
      error,
      setError,
    };
  }, [data, drain, reload, saving, offline, live, error, onLoggedOut, acceptSeq, setWorkspace]);

  if (!value) return <div className="splash">Cargando Munay…</div>;
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside StoreProvider');
  return value;
}

interface GroupValue {
  group: GroupData;
  ws: Workspace;
  dispatch: (action: Action) => void;
}

const GroupContext = createContext<GroupValue | null>(null);

/** Scopes the components below to one group, so they dispatch to the right workspace. */
export function GroupProvider({ group, children }: { group: GroupData; children: ReactNode }) {
  const { dispatch } = useStore();
  const value = useMemo(() => ({ group, ws: group.workspace, dispatch: (a: Action) => dispatch(group.id, a) }), [group, dispatch]);
  return <GroupContext.Provider value={value}>{children}</GroupContext.Provider>;
}

export function useGroup(): GroupValue {
  const value = useContext(GroupContext);
  if (!value) throw new Error('useGroup must be used inside GroupProvider');
  return value;
}
