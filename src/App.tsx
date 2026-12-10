import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { getExerciseById } from './data/exercises';
import { mergeAppStates, mergeWorkoutDrafts } from './lib/backupSchema';
import { getLocalDateKey, getRecommendedTemplateIdForDate } from './lib/workoutGenerator';
import {
  clearCloudSyncConfig,
  consumePairingFromHash,
  loadCloudSyncConfig,
  pullCloudState,
  pushCloudState,
  saveCloudSyncConfig,
  toWsUrl,
  type CloudSyncConfig,
  type CloudSyncPayload,
} from './lib/cloudSync';
import {
  clearWorkoutDraft,
  hydrateAppStateFromIdb,
  loadAnyWorkoutDraft,
  loadAppState,
  saveAppState,
  saveWorkoutDraft,
} from './lib/storage';
import type {
  AppState,
  CompletedWorkoutSession,
  GeneratorPreferences,
  WorkoutDraft,
  WorkoutTemplate,
} from './types';
import { WorkoutPlayerView } from './components/WorkoutPlayerView';
import { BookOpen, Cloud, Dumbbell, History, ListChecks, Moon, RefreshCw, Sun } from 'lucide-react';

const PlanBuilderView = lazy(() =>
  import('./components/PlanBuilderView').then((m) => ({ default: m.PlanBuilderView }))
);
const ExerciseLibraryView = lazy(() =>
  import('./components/ExerciseLibraryView').then((m) => ({ default: m.ExerciseLibraryView }))
);
const HistoryView = lazy(() =>
  import('./components/HistoryView').then((m) => ({ default: m.HistoryView }))
);

type TabKey = 'train' | 'builder' | 'library' | 'history';
type ThemeMode = 'dark' | 'light';

const NAV_ITEMS: Array<{ key: TabKey; label: string; icon: typeof Dumbbell }> = [
  { key: 'train', label: 'Treinar', icon: Dumbbell },
  { key: 'builder', label: 'Montar Ficha', icon: ListChecks },
  { key: 'library', label: 'Exercícios', icon: BookOpen },
  { key: 'history', label: 'Histórico', icon: History },
];

function isSameLocalDay(timestamp: number | undefined, todayKey: string): boolean {
  return Boolean(timestamp && getLocalDateKey(new Date(timestamp)) === todayKey);
}

function resolveActiveTemplateForToday(
  templates: WorkoutTemplate[],
  candidateActiveId: string,
  stateUpdatedAt: number | undefined,
  activeDraft: WorkoutDraft | null,
  manualSelectionDate: string | null
): string {
  const todayKey = getLocalDateKey();
  const hasCandidate = templates.some((t) => t.id === candidateActiveId);

  if (manualSelectionDate === todayKey && hasCandidate) {
    return candidateActiveId;
  }
  if (
    activeDraft &&
    isSameLocalDay(activeDraft.updatedAt, todayKey) &&
    templates.some((t) => t.id === activeDraft.templateId)
  ) {
    return activeDraft.templateId;
  }
  if (isSameLocalDay(stateUpdatedAt, todayKey) && hasCandidate) {
    return candidateActiveId;
  }
  return getRecommendedTemplateIdForDate(templates);
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('train');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('basetreino-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [draft, setDraft] = useState<WorkoutDraft | null>(() => loadAnyWorkoutDraft());
  const [state, setState] = useState<AppState>(() => {
    const loaded = loadAppState();
    const initialDraft = loadAnyWorkoutDraft();
    const activeTemplateId = resolveActiveTemplateForToday(
      loaded.templates,
      loaded.activeTemplateId,
      loaded.updatedAt,
      initialDraft,
      null
    );
    return activeTemplateId === loaded.activeTemplateId
      ? loaded
      : { ...loaded, activeTemplateId };
  });
  const stateRef = useRef(state);
  const draftRef = useRef(draft);
  const autoDateKeyRef = useRef<string>(getLocalDateKey());
  const manualSelectionDateRef = useRef<string | null>(null);
  stateRef.current = state;
  draftRef.current = draft;

  const [syncConfig, setSyncConfig] = useState<CloudSyncConfig | null>(() => {
    const paired = consumePairingFromHash();
    return paired || loadCloudSyncConfig();
  });
  const [syncStatus, setSyncStatus] = useState<{
    state: 'idle' | 'syncing' | 'ok' | 'error';
    live?: boolean;
    lastSyncedAt?: number;
    message?: string;
  }>({ state: 'idle' });
  const [remoteRevision, setRemoteRevision] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const lastPullAtRef = useRef<number>(0);

  const {
    needRefresh: [needPwaRefresh, setNeedPwaRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    let active = true;
    hydrateAppStateFromIdb(stateRef.current).then(({ state: idbState, draft: idbDraft }) => {
      if (!active) return;
      let effectiveDraft = draftRef.current;
      if (idbDraft) {
        const mergedDraft = mergeWorkoutDrafts(draftRef.current, idbDraft);
        if (mergedDraft) {
          effectiveDraft = mergedDraft;
          draftRef.current = mergedDraft;
          setDraft(mergedDraft);
        }
      }
      if (idbState) {
        const mergedState = mergeAppStates(stateRef.current, idbState);
        const todayKey = getLocalDateKey();
        const candidateId =
          manualSelectionDateRef.current === todayKey
            ? stateRef.current.activeTemplateId
            : mergedState.activeTemplateId;
        const resolvedId = resolveActiveTemplateForToday(
          mergedState.templates,
          candidateId,
          mergedState.updatedAt,
          effectiveDraft,
          manualSelectionDateRef.current
        );
        const finalState =
          resolvedId === mergedState.activeTemplateId
            ? mergedState
            : { ...mergedState, activeTemplateId: resolvedId };
        stateRef.current = finalState;
        setState(finalState);
      }
      if (idbState || idbDraft) {
        setRemoteRevision((r) => r + 1);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const syncDaySelection = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const todayKey = getLocalDateKey();
      if (todayKey === autoDateKeyRef.current) return;
      autoDateKeyRef.current = todayKey;
      manualSelectionDateRef.current = null;
      const hasTodayDraft = isSameLocalDay(draftRef.current?.updatedAt, todayKey);
      if (hasTodayDraft) return;
      const targetId = getRecommendedTemplateIdForDate(stateRef.current.templates);
      if (targetId && targetId !== stateRef.current.activeTemplateId) {
        const nextState: AppState = { ...stateRef.current, activeTemplateId: targetId };
        stateRef.current = nextState;
        setState(nextState);
        saveAppState(nextState);
      }
    };

    document.addEventListener('visibilitychange', syncDaySelection);
    window.addEventListener('focus', syncDaySelection);
    return () => {
      document.removeEventListener('visibilitychange', syncDaySelection);
      window.removeEventListener('focus', syncDaySelection);
    };
  }, []);

  const applyCloudPayload = useCallback((payload: CloudSyncPayload, mergeHistory = true) => {
    const cloudTs = payload.updatedAt || Date.now();
    const incomingDraft = payload.draft ? { ...payload.draft, updatedAt: cloudTs } : null;
    const nextDraft = mergeHistory
      ? mergeWorkoutDrafts(draftRef.current, incomingDraft)
      : incomingDraft;
    draftRef.current = nextDraft;
    setDraft(nextDraft);
    if (nextDraft) saveWorkoutDraft(nextDraft);
    else clearWorkoutDraft();

    const mergedState: AppState = mergeHistory
      ? mergeAppStates(stateRef.current, { ...payload.state, updatedAt: cloudTs })
      : { ...payload.state, updatedAt: cloudTs };

    const todayKey = getLocalDateKey();
    const candidateId =
      mergeHistory && manualSelectionDateRef.current === todayKey
        ? stateRef.current.activeTemplateId
        : mergedState.activeTemplateId;
    const resolvedId = resolveActiveTemplateForToday(
      mergedState.templates,
      candidateId,
      mergedState.updatedAt,
      nextDraft,
      mergeHistory ? manualSelectionDateRef.current : null
    );
    const nextState: AppState =
      resolvedId === mergedState.activeTemplateId
        ? mergedState
        : { ...mergedState, activeTemplateId: resolvedId };

    stateRef.current = nextState;
    setState(nextState);
    saveAppState(nextState);

    setRemoteRevision((r) => r + 1);
  }, []);

  const sendOverWsOrHttp = useCallback(
    async (cfg: CloudSyncConfig, nextState: AppState, nextDraft: WorkoutDraft | null, force = false) => {
      const updatedAt = Math.max(nextState.updatedAt || 0, nextDraft?.updatedAt || 0) || Date.now();
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'push',
            force,
            payload: {
              state: { ...nextState, updatedAt },
              draft: nextDraft,
              updatedAt,
            },
          })
        );
        setSyncStatus((prev) => ({
          ...prev,
          state: 'ok',
          live: true,
          lastSyncedAt: Date.now(),
          message: undefined,
        }));
        return;
      }

      const res = await pushCloudState(cfg, nextState, nextDraft, force);
      if (res.conflict) {
        applyCloudPayload(res.data);
      }
      setSyncStatus((prev) => ({
        ...prev,
        state: 'ok',
        lastSyncedAt: Date.now(),
        message: undefined,
      }));
    },
    [applyCloudPayload]
  );

  const runSync = useCallback(
    async (
      cfg: CloudSyncConfig,
      mode: 'auto' | 'push' | 'pull' = 'auto',
      overrideState?: AppState,
      overrideDraft?: WorkoutDraft | null
    ) => {
      setSyncStatus((prev) => ({ ...prev, state: 'syncing', message: undefined }));
      try {
        const local = overrideState || stateRef.current;
        const localDraft = overrideDraft !== undefined ? overrideDraft : draftRef.current;

        if (mode === 'push') {
          await sendOverWsOrHttp(cfg, local, localDraft, true);
          return;
        }

        const { data } = await pullCloudState(cfg);
        lastPullAtRef.current = Date.now();

        if (!data) {
          if ((local.updatedAt || 0) > 0 || local.history.length > 0 || localDraft !== null) {
            await pushCloudState(cfg, local, localDraft, false);
          }
          setSyncStatus((prev) => ({ ...prev, state: 'ok', lastSyncedAt: Date.now() }));
          return;
        }

        const cloudTs = data.updatedAt || 0;
        const localTs = Math.max(local.updatedAt || 0, localDraft?.updatedAt || 0);

        if (mode === 'pull') {
          applyCloudPayload(data, false);
        } else if (cloudTs > localTs) {
          applyCloudPayload(data, true);
        } else if (localTs > cloudTs) {
          await pushCloudState(cfg, local, localDraft, false);
        }

        setSyncStatus((prev) => ({ ...prev, state: 'ok', lastSyncedAt: Date.now() }));
      } catch (err) {
        setSyncStatus((prev) => ({
          ...prev,
          state: 'error',
          message: err instanceof Error ? err.message : 'Falha ao sincronizar com Cloudflare.',
        }));
      }
    },
    [applyCloudPayload, sendOverWsOrHttp]
  );

  useEffect(() => {
    if (!syncConfig) return;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connectWs = () => {
      if (disposed) return;
      if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) return;

      try {
        const ws = new WebSocket(toWsUrl(syncConfig));
        wsRef.current = ws;

        ws.addEventListener('open', () => {
          if (disposed) {
            ws.close();
            return;
          }
          attempt = 0;
          setSyncStatus((prev) => ({
            ...prev,
            state: 'ok',
            live: true,
            lastSyncedAt: Date.now(),
            message: undefined,
          }));
          if (pingTimer) window.clearInterval(pingTimer);
          pingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) ws.send('ping');
          }, 25000);
        });

        ws.addEventListener('message', (event) => {
          if (disposed || typeof event.data !== 'string' || event.data === 'pong') return;
          try {
            const msg = JSON.parse(event.data) as { type?: string; data?: CloudSyncPayload | null };
            if (msg.type !== 'sync') return;
            const localMaxTs = Math.max(
              stateRef.current.updatedAt || 0,
              draftRef.current?.updatedAt || 0
            );
            if (!msg.data) {
              if (
                localMaxTs > 0 ||
                stateRef.current.history.length > 0 ||
                draftRef.current !== null
              ) {
                sendOverWsOrHttp(syncConfig, stateRef.current, draftRef.current, false);
              }
              return;
            }
            if ((msg.data.updatedAt || 0) > localMaxTs && pushTimerRef.current === null) {
              applyCloudPayload(msg.data, true);
            } else if (localMaxTs > (msg.data.updatedAt || 0)) {
              sendOverWsOrHttp(syncConfig, stateRef.current, draftRef.current, false);
            }
            setSyncStatus((prev) => ({
              ...prev,
              state: 'ok',
              live: true,
              lastSyncedAt: Date.now(),
              message: undefined,
            }));
          } catch {
            // ignore malformed frame
          }
        });

        const scheduleReconnect = () => {
          if (wsRef.current === ws) wsRef.current = null;
          if (pingTimer) {
            window.clearInterval(pingTimer);
            pingTimer = null;
          }
          if (disposed) return;
          setSyncStatus((prev) => ({ ...prev, live: false }));
          const delay = Math.min(10000, 1500 * Math.pow(2, attempt));
          attempt += 1;
          if (reconnectTimer) window.clearTimeout(reconnectTimer);
          reconnectTimer = window.setTimeout(connectWs, delay);
        };

        ws.addEventListener('close', scheduleReconnect);
        ws.addEventListener('error', () => {
          try {
            ws.close();
          } catch {
            // ignore
          }
        });
      } catch {
        setSyncStatus((prev) => ({ ...prev, live: false }));
      }
    };

    connectWs();
    runSync(syncConfig, 'auto');

    const handleResume = () => {
      if (document.visibilityState !== 'visible') return;
      connectWs();
      if (Date.now() - lastPullAtRef.current >= 8000 && pushTimerRef.current === null) {
        runSync(syncConfig, 'auto');
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    window.addEventListener('online', handleResume);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
      window.removeEventListener('online', handleResume);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [syncConfig, applyCloudPayload, runSync, sendOverWsOrHttp]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#09090b' : '#f6f6f4');
    try {
      localStorage.setItem('basetreino-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const scheduleCloudPush = (nextState: AppState, nextDraft: WorkoutDraft | null) => {
    if (!syncConfig) return;
    const isWsOpen = wsRef.current?.readyState === WebSocket.OPEN;
    if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    pushTimerRef.current = window.setTimeout(() => {
      pushTimerRef.current = null;
      sendOverWsOrHttp(syncConfig, nextState, nextDraft, true).catch(() => {
        setSyncStatus((prev) => ({
          ...prev,
          state: 'error',
          message: 'Falha ao enviar para nuvem.',
        }));
      });
    }, isWsOpen ? 120 : 600);
  };

  const updateState = (next: AppState, nextDraftOverride?: WorkoutDraft | null) => {
    const now = Date.now();
    const stamped: AppState = { ...next, updatedAt: now };
    stateRef.current = stamped;
    setState(stamped);
    saveAppState(stamped);

    let effectiveDraft = draftRef.current;
    if (nextDraftOverride !== undefined) {
      effectiveDraft = nextDraftOverride ? { ...nextDraftOverride, updatedAt: now } : null;
      draftRef.current = effectiveDraft;
      setDraft(effectiveDraft);
      if (effectiveDraft) saveWorkoutDraft(effectiveDraft);
      else clearWorkoutDraft();
    }

    scheduleCloudPush(stamped, effectiveDraft);
  };

  const handleDraftChange = useCallback(
    (nextDraft: WorkoutDraft) => {
      const now = Date.now();
      const stampedDraft: WorkoutDraft = { ...nextDraft, updatedAt: now };
      const stampedState: AppState = { ...stateRef.current, updatedAt: now };
      draftRef.current = stampedDraft;
      stateRef.current = stampedState;
      setDraft(stampedDraft);
      setState(stampedState);
      saveWorkoutDraft(stampedDraft);
      saveAppState(stampedState);
      scheduleCloudPush(stampedState, stampedDraft);
    },
    [syncConfig, sendOverWsOrHttp]
  );

  const handleClearDraft = useCallback(() => {
    const now = Date.now();
    const stampedState: AppState = { ...stateRef.current, updatedAt: now };
    draftRef.current = null;
    stateRef.current = stampedState;
    setDraft(null);
    setState(stampedState);
    clearWorkoutDraft();
    saveAppState(stampedState);
    scheduleCloudPush(stampedState, null);
  }, [syncConfig, sendOverWsOrHttp]);

  const handleSaveSyncConfig = async (cfg: CloudSyncConfig) => {
    const saved = saveCloudSyncConfig(cfg);
    setSyncConfig(saved);
    await runSync(saved, 'auto');
  };

  const handleDisconnectSync = () => {
    if (pushTimerRef.current) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    clearCloudSyncConfig();
    setSyncConfig(null);
    setSyncStatus({ state: 'idle' });
  };

  const handleSaveExerciseLoad = useCallback(
    (exerciseId: string, weightKg: number, reps: number) => {
      const now = Date.now();
      const nextState: AppState = {
        ...stateRef.current,
        lastWeights: {
          ...(stateRef.current.lastWeights || {}),
          [exerciseId]: { weightKg, reps, updatedAt: now },
        },
        updatedAt: now,
      };
      stateRef.current = nextState;
      setState(nextState);
      saveAppState(nextState);
      scheduleCloudPush(nextState, draftRef.current);
    },
    [syncConfig, sendOverWsOrHttp]
  );

  const handleSelectTemplate = (templateId: string) => {
    manualSelectionDateRef.current = getLocalDateKey();
    updateState({ ...state, activeTemplateId: templateId });
  };

  const handleSwapSlotExercise = (templateId: string, slotId: string, newExerciseId: string) => {
    const ex = getExerciseById(newExerciseId);
    const nextTemplates = state.templates.map((tpl) => {
      if (tpl.id !== templateId) return tpl;
      return {
        ...tpl,
        exercises: tpl.exercises.map((slot) =>
          slot.slotId === slotId
            ? {
                ...slot,
                exerciseId: newExerciseId,
                whyHere: ex?.runnerBenefit,
              }
            : slot
        ),
      };
    });
    updateState({ ...state, templates: nextTemplates });
  };

  const handleCompleteWorkout = (session: CompletedWorkoutSession) => {
    const templates = state.templates;
    const curIdx = templates.findIndex((t) => t.id === state.activeTemplateId);
    const nextTemplate =
      templates.length > 0 ? templates[(curIdx + 1) % templates.length] : undefined;

    const now = Date.now();
    const nextLastWeights = { ...(stateRef.current.lastWeights || {}) };
    for (const loggedEx of session.exercises) {
      const done = loggedEx.sets.filter((s) => s.completed);
      if (done.length === 0) continue;
      const lastDone = done[done.length - 1];
      const maxWeight = Math.max(...done.map((s) => s.weightKg));
      nextLastWeights[loggedEx.exerciseId] = {
        weightKg: maxWeight,
        reps: lastDone.reps,
        updatedAt: now,
      };
    }

    updateState(
      {
        ...stateRef.current,
        activeTemplateId: nextTemplate ? nextTemplate.id : stateRef.current.activeTemplateId,
        lastWeights: nextLastWeights,
        history: [session, ...stateRef.current.history].slice(0, 100),
      },
      null
    );
  };

  const handleApplyGeneratedPlan = (
    preferences: GeneratorPreferences,
    templates: WorkoutTemplate[]
  ) => {
    updateState({
      ...state,
      preferences,
      templates,
      activeTemplateId: templates[0]?.id || 'treino-a',
    });
  };

  const handleUpdateTemplates = (templates: WorkoutTemplate[]) => {
    updateState({ ...state, templates });
  };

  const handleDeleteSession = (sessionId: string) => {
    updateState({
      ...state,
      history: state.history.filter((s) => s.id !== sessionId),
    });
  };

  return (
    <div className="min-h-screen bg-[#f6f6f4] text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-[#f6f6f4]/90 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/90">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-300/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <Dumbbell className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              BaseTreino
            </span>
          </div>

          <nav
            className="hidden items-center gap-1 rounded-xl border border-zinc-200/80 bg-zinc-200/50 p-1 md:flex dark:border-zinc-800/80 dark:bg-zinc-900/80"
            aria-label="Navegação principal"
          >
            {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                    active
                      ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {syncConfig && (
              <button
                type="button"
                onClick={() => runSync(syncConfig, 'auto')}
                title={
                  syncStatus.state === 'error'
                    ? syncStatus.message
                    : syncStatus.state === 'syncing'
                      ? 'Sincronizando na nuvem...'
                      : 'Nuvem Cloudflare conectada — clique para sincronizar'
                }
                aria-label="Sincronizar com Cloudflare"
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors duration-150 ${
                  syncStatus.state === 'error'
                    ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
                    : 'border-zinc-200/80 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                {syncStatus.state === 'syncing' ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Cloud className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                )}
                <span className="hidden sm:inline">
                  {syncStatus.state === 'syncing'
                    ? 'Sincronizando'
                    : syncStatus.state === 'error'
                      ? 'Erro sync'
                      : syncStatus.live
                        ? 'Ao vivo'
                        : 'Nuvem'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Claro' : 'Escuro'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 md:pb-10">
        {needPwaRefresh && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-50/90 px-4 py-2.5 text-xs dark:border-emerald-700/60 dark:bg-emerald-950/50"
          >
            <span className="font-medium text-emerald-900 dark:text-emerald-200">
              Nova versão do BaseTreino disponível.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateServiceWorker(true)}
                className="rounded-lg bg-emerald-700 px-3 py-1 font-medium text-white transition-colors duration-150 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                Atualizar agora
              </button>
              <button
                type="button"
                onClick={() => setNeedPwaRefresh(false)}
                className="rounded-lg px-2 py-1 text-emerald-800 hover:bg-emerald-500/10 dark:text-emerald-300"
              >
                Depois
              </button>
            </div>
          </div>
        )}
        {activeTab === 'train' && (
          <WorkoutPlayerView
            state={state}
            draft={draft}
            remoteRevision={remoteRevision}
            onDraftChange={handleDraftChange}
            onClearDraft={handleClearDraft}
            onRememberLoad={handleSaveExerciseLoad}
            onSelectTemplate={handleSelectTemplate}
            onSwapSlotExercise={handleSwapSlotExercise}
            onCompleteWorkout={handleCompleteWorkout}
          />
        )}
        {activeTab !== 'train' && (
          <Suspense
            fallback={
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-6 text-sm text-zinc-500 dark:border-zinc-800/90 dark:bg-zinc-900/75 dark:text-zinc-400">
                Carregando seção...
              </div>
            }
          >
            {activeTab === 'builder' && (
              <PlanBuilderView
                state={state}
                onApplyGeneratedPlan={handleApplyGeneratedPlan}
                onUpdateTemplates={handleUpdateTemplates}
              />
            )}
            {activeTab === 'library' && <ExerciseLibraryView />}
            {activeTab === 'history' && (
              <HistoryView
                state={state}
                syncConfig={syncConfig}
                syncStatus={syncStatus}
                onSaveSyncConfig={handleSaveSyncConfig}
                onDisconnectSync={handleDisconnectSync}
                onManualSync={(mode) => (syncConfig ? runSync(syncConfig, mode) : Promise.resolve())}
                onImportState={updateState}
                onDeleteSession={handleDeleteSession}
              />
            )}
          </Suspense>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navegação móvel"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-zinc-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/90 md:hidden"
      >
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors duration-150 ${
                active
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <span
                className={`flex h-6 w-10 items-center justify-center rounded-full transition-colors duration-150 ${
                  active ? 'bg-emerald-500/10' : ''
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
