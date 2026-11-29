import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { getExerciseById } from './data/exercises';
import {
  clearCloudSyncConfig,
  consumePairingFromHash,
  loadCloudSyncConfig,
  pullCloudState,
  pushCloudState,
  saveCloudSyncConfig,
  type CloudSyncConfig,
} from './lib/cloudSync';
import { loadAppState, saveAppState } from './lib/storage';
import type {
  AppState,
  CompletedWorkoutSession,
  GeneratorPreferences,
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

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('train');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('basetreino-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [state, setState] = useState<AppState>(() => loadAppState());
  const stateRef = useRef(state);
  stateRef.current = state;

  const [syncConfig, setSyncConfig] = useState<CloudSyncConfig | null>(() => {
    const paired = consumePairingFromHash();
    return paired || loadCloudSyncConfig();
  });
  const [syncStatus, setSyncStatus] = useState<{
    state: 'idle' | 'syncing' | 'ok' | 'error';
    lastSyncedAt?: number;
    message?: string;
  }>({ state: 'idle' });

  const pushTimerRef = useRef<number | null>(null);
  const lastPullAtRef = useRef<number>(0);

  const runSync = useCallback(
    async (
      cfg: CloudSyncConfig,
      mode: 'auto' | 'push' | 'pull' = 'auto',
      overrideState?: AppState
    ) => {
      setSyncStatus((prev) => ({ ...prev, state: 'syncing', message: undefined }));
      try {
        const local = overrideState || stateRef.current;

        if (mode === 'push') {
          const res = await pushCloudState(cfg, local, true);
          const synced = { ...res.data.state, updatedAt: res.data.updatedAt };
          setState(synced);
          saveAppState(synced);
          setSyncStatus({ state: 'ok', lastSyncedAt: Date.now() });
          return;
        }

        const { data } = await pullCloudState(cfg);
        lastPullAtRef.current = Date.now();

        if (!data) {
          if ((local.updatedAt || 0) > 0 || local.history.length > 0) {
            await pushCloudState(cfg, local, false);
          }
          setSyncStatus({ state: 'ok', lastSyncedAt: Date.now() });
          return;
        }

        const cloudTs = data.updatedAt || 0;
        const localTs = local.updatedAt || 0;

        if (mode === 'pull' || cloudTs > localTs) {
          const merged: AppState = { ...data.state, updatedAt: cloudTs };
          setState(merged);
          saveAppState(merged);
        } else if (localTs > cloudTs) {
          await pushCloudState(cfg, local, false);
        }

        setSyncStatus({ state: 'ok', lastSyncedAt: Date.now() });
      } catch (err) {
        setSyncStatus({
          state: 'error',
          message: err instanceof Error ? err.message : 'Falha ao sincronizar com Cloudflare.',
        });
      }
    },
    []
  );

  useEffect(() => {
    if (!syncConfig) return;
    runSync(syncConfig, 'auto');

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastPullAtRef.current < 8000) return;
      if (pushTimerRef.current !== null) return;
      runSync(syncConfig, 'auto');
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [syncConfig, runSync]);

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

  const updateState = (next: AppState) => {
    const stamped: AppState = { ...next, updatedAt: Date.now() };
    setState(stamped);
    saveAppState(stamped);

    if (syncConfig) {
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = window.setTimeout(() => {
        pushTimerRef.current = null;
        runSync(syncConfig, 'push', stamped);
      }, 1000);
    }
  };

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
    clearCloudSyncConfig();
    setSyncConfig(null);
    setSyncStatus({ state: 'idle' });
  };

  const handleSelectTemplate = (templateId: string) => {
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

    updateState({
      ...state,
      activeTemplateId: nextTemplate ? nextTemplate.id : state.activeTemplateId,
      history: [session, ...state.history].slice(0, 100),
    });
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
        {activeTab === 'train' && (
          <WorkoutPlayerView
            state={state}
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
