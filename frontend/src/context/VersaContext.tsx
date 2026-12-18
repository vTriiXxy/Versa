import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { versaApi, withTokenUrl } from '../lib/api';
import { getToolById } from '../registry/tools';
import type {
  AuthStatus,
  SystemCapabilities,
  ToolCategoryId,
  VersaJob,
} from '../types/versa';

const FAVORITES_KEY = 'versa_favorite_tools_v1';
const DOCKED_QUEUE_KEY = 'versa_queue_docked_v1';

export type SseConnectionState = 'connecting' | 'connected' | 'reconnecting';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'error';
  text: string;
}

interface VersaContextValue {
  auth: AuthStatus | null;
  loadingAuth: boolean;
  capabilities: SystemCapabilities | null;
  jobs: VersaJob[];
  activeJobsCount: number;
  sseState: SseConnectionState;
  activeToolId: string | null;
  openTabs: string[];
  selectedCategory: ToolCategoryId | 'all';
  favorites: string[];
  isQueueDocked: boolean;
  isDrawerOpen: boolean;
  isCommandOpen: boolean;
  toasts: ToastMessage[];
  navigateHome: (category?: ToolCategoryId | 'all') => void;
  openTool: (toolId: string) => void;
  closeTab: (toolId: string) => void;
  toggleFavorite: (toolId: string) => void;
  toggleQueueDocked: () => void;
  setDrawerOpen: (open: boolean) => void;
  setCommandOpen: (open: boolean) => void;
  unlockSession: (pin: string) => Promise<void>;
  lockSession: () => Promise<void>;
  upsertJobLocal: (job: VersaJob) => void;
  cancelJob: (jobId: string) => Promise<void>;
  clearFinishedJobs: (toolId?: string) => Promise<void>;
  openLocalFolder: (target: 'video' | 'audio' | 'downloads') => Promise<void>;
  notify: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
}

const VersaContext = createContext<VersaContextValue | null>(null);

function readInitialToolFromHash(): string | null {
  const hash = window.location.hash.replace(/^#/, '').trim();
  if (hash.startsWith('tool/')) {
    const id = hash.slice(5);
    const found = getToolById(id);
    if (found && found.availability === 'active') {
      return found.id;
    }
  }
  return null;
}

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return ['downloader'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : ['downloader'];
  } catch {
    return ['downloader'];
  }
}

function loadQueueDockedPreference(): boolean {
  try {
    const raw = localStorage.getItem(DOCKED_QUEUE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function VersaProvider({ children }: { children: ReactNode }) {
  const initialHashTool = readInitialToolFromHash();
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [jobs, setJobs] = useState<VersaJob[]>([]);
  const [sseState, setSseState] = useState<SseConnectionState>('connecting');
  const [activeToolId, setActiveToolId] = useState<string | null>(initialHashTool);
  const [openTabs, setOpenTabs] = useState<string[]>(() =>
    initialHashTool ? [initialHashTool] : ['downloader'],
  );
  const [selectedCategory, setSelectedCategory] = useState<ToolCategoryId | 'all'>('all');
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());
  const [isQueueDocked, setIsQueueDocked] = useState<boolean>(() => loadQueueDockedPreference());
  const [isDrawerOpen, setDrawerOpen] = useState(false);
  const [isCommandOpen, setCommandOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, type: ToastMessage['type'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
      window.setTimeout(() => dismissToast(id), 4200);
    },
    [dismissToast],
  );

  // Sync browser hash navigation
  useEffect(() => {
    const onHashChange = () => {
      const target = readInitialToolFromHash();
      setActiveToolId(target);
      if (target) {
        setOpenTabs((prev) => (prev.includes(target) ? prev : [...prev, target]));
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Initial Auth check
  useEffect(() => {
    let active = true;
    versaApi
      .getAuthStatus()
      .then((status) => {
        if (active) setAuth(status);
      })
      .catch(() => {
        if (active) {
          setAuth({ auth_required: false, authenticated: true, mode: 'local' });
        }
      })
      .finally(() => {
        if (active) setLoadingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load capabilities once authenticated
  useEffect(() => {
    if (!auth || (auth.auth_required && !auth.authenticated)) {
      return;
    }
    let active = true;
    versaApi
      .getCapabilities()
      .then((caps) => {
        if (active) setCapabilities(caps);
      })
      .catch((err: Error) => {
        if (active) notify(err.message || 'No se pudieron consultar capacidades.', 'error');
      });
    return () => {
      active = false;
    };
  }, [auth, notify]);

  const upsertJobLocal = useCallback((incoming: VersaJob) => {
    setJobs((prev) => {
      const idx = prev.findIndex((j) => j.id === incoming.id);
      if (idx === -1) {
        return [incoming, ...prev];
      }
      const next = [...prev];
      next[idx] = incoming;
      return next;
    });
  }, []);

  // Global SSE Stream connection
  useEffect(() => {
    if (!auth || (auth.auth_required && !auth.authenticated)) {
      return;
    }

    let es: EventSource | null = null;
    let retryTimer: number | null = null;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setSseState((prev) => (prev === 'connected' ? 'reconnecting' : 'connecting'));
      es = new EventSource(withTokenUrl('/api/v1/events'));

      es.addEventListener('snapshot', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { jobs?: VersaJob[] };
          if (Array.isArray(parsed.jobs)) {
            setJobs(parsed.jobs);
          }
          setSseState('connected');
        } catch {
          // ignore malformed payload
        }
      });

      es.addEventListener('job_created', (ev) => {
        try {
          const job = JSON.parse((ev as MessageEvent).data) as VersaJob;
          upsertJobLocal(job);
          setSseState('connected');
        } catch {
          // ignore
        }
      });

      es.addEventListener('job_updated', (ev) => {
        try {
          const job = JSON.parse((ev as MessageEvent).data) as VersaJob;
          upsertJobLocal(job);
          setSseState('connected');
        } catch {
          // ignore
        }
      });

      es.addEventListener('jobs_cleared', () => {
        versaApi
          .listJobs()
          .then((res) => setJobs(res.jobs))
          .catch(() => undefined);
      });

      es.onopen = () => {
        setSseState('connected');
      };

      es.onerror = () => {
        setSseState('reconnecting');
        es?.close();
        if (!cancelled) {
          retryTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      es?.close();
    };
  }, [auth, upsertJobLocal]);

  const navigateHome = useCallback((category?: ToolCategoryId | 'all') => {
    if (category !== undefined) {
      setSelectedCategory(category);
    }
    setActiveToolId(null);
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname);
    }
  }, []);

  const openTool = useCallback(
    (toolId: string) => {
      const found = getToolById(toolId);
      if (!found) return;
      if (found.availability !== 'active') {
        notify(
          `${found.name} está programado para ${found.phaseLabel || 'una próxima fase'}.`,
          'info',
        );
        return;
      }
      setOpenTabs((prev) => (prev.includes(found.id) ? prev : [...prev, found.id]));
      setActiveToolId(found.id);
      window.location.hash = `tool/${found.id}`;
    },
    [notify],
  );

  const closeTab = useCallback(
    (toolId: string) => {
      setOpenTabs((prev) => {
        const idx = prev.indexOf(toolId);
        const next = prev.filter((id) => id !== toolId);
        if (activeToolId === toolId) {
          const fallback = next[idx - 1] ?? next[idx] ?? null;
          setActiveToolId(fallback);
          if (fallback) {
            window.location.hash = `tool/${fallback}`;
          } else if (window.location.hash) {
            window.history.pushState(null, '', window.location.pathname);
          }
        }
        return next;
      });
    },
    [activeToolId],
  );

  const toggleFavorite = useCallback((toolId: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(toolId);
      const next = exists ? prev.filter((id) => id !== toolId) : [...prev, toolId];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const toggleQueueDocked = useCallback(() => {
    setIsQueueDocked((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DOCKED_QUEUE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const unlockSession = useCallback(
    async (pin: string) => {
      await versaApi.unlockWithPin(pin);
      const status = await versaApi.getAuthStatus();
      setAuth(status);
      notify('Sesión de Versa desbloqueada.', 'success');
    },
    [notify],
  );

  const lockSession = useCallback(async () => {
    await versaApi.logout();
    const status = await versaApi.getAuthStatus();
    setAuth(status);
    setCapabilities(null);
    setJobs([]);
  }, []);

  const cancelJob = useCallback(
    async (jobId: string) => {
      try {
        const res = await versaApi.cancelJob(jobId);
        upsertJobLocal(res.job);
        notify('Cancelación solicitada.', 'info');
      } catch (err) {
        notify((err as Error).message || 'No se pudo cancelar la tarea.', 'error');
      }
    },
    [notify, upsertJobLocal],
  );

  const clearFinishedJobs = useCallback(
    async (toolId?: string) => {
      try {
        const res = await versaApi.clearFinishedJobs(toolId);
        const updated = await versaApi.listJobs();
        setJobs(updated.jobs);
        if (res.removed > 0) {
          notify(`Se limpiaron ${res.removed} tareas finalizadas.`, 'success');
        }
      } catch (err) {
        notify((err as Error).message || 'Error al limpiar el historial.', 'error');
      }
    },
    [notify],
  );

  const openLocalFolder = useCallback(
    async (target: 'video' | 'audio' | 'downloads') => {
      try {
        await versaApi.openLocalFolder(target);
      } catch (err) {
        notify((err as Error).message || 'No se pudo abrir la carpeta local.', 'error');
      }
    },
    [notify],
  );

  const activeJobsCount = useMemo(
    () => jobs.filter((j) => j.status === 'queued' || j.status === 'running').length,
    [jobs],
  );

  const value = useMemo<VersaContextValue>(
    () => ({
      auth,
      loadingAuth,
      capabilities,
      jobs,
      activeJobsCount,
      sseState,
      activeToolId,
      openTabs,
      selectedCategory,
      favorites,
      isQueueDocked,
      isDrawerOpen,
      isCommandOpen,
      toasts,
      navigateHome,
      openTool,
      closeTab,
      toggleFavorite,
      toggleQueueDocked,
      setDrawerOpen,
      setCommandOpen,
      unlockSession,
      lockSession,
      upsertJobLocal,
      cancelJob,
      clearFinishedJobs,
      openLocalFolder,
      notify,
      dismissToast,
    }),
    [
      auth,
      loadingAuth,
      capabilities,
      jobs,
      activeJobsCount,
      sseState,
      activeToolId,
      openTabs,
      selectedCategory,
      favorites,
      isQueueDocked,
      isDrawerOpen,
      isCommandOpen,
      toasts,
      navigateHome,
      openTool,
      closeTab,
      toggleFavorite,
      toggleQueueDocked,
      unlockSession,
      lockSession,
      upsertJobLocal,
      cancelJob,
      clearFinishedJobs,
      openLocalFolder,
      notify,
      dismissToast,
    ],
  );

  return <VersaContext.Provider value={value}>{children}</VersaContext.Provider>;
}

export function useVersa() {
  const ctx = useContext(VersaContext);
  if (!ctx) {
    throw new Error('useVersa debe utilizarse dentro de VersaProvider');
  }
  return ctx;
}
