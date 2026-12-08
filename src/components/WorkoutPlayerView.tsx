import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { EXERCISES, getExerciseById, MUSCLE_GROUP_LABELS } from '../data/exercises';
import { analyzeMachinePhoto, loadCloudSyncConfig } from '../lib/cloudSync';
import { checkUnilateralAsymmetry, estimate1RM } from '../lib/strengthMetrics';
import { isWakeLockSupported, releaseWakeLock, requestWakeLock } from '../lib/wakeLock';
import { getSuggestedNextLoad } from '../lib/workoutGenerator';
import type {
  AppState,
  CompletedWorkoutSession,
  ExerciseInfo,
  LoggedExercise,
  LoggedSet,
  WorkoutDraft,
  WorkoutTemplate,
} from '../types';
import { ExerciseGuideModal } from './ExerciseGuideModal';
import { ExerciseMediaPanel } from './ExerciseMediaPanel';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Smartphone,
  TrendingUp,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

interface WorkoutPlayerViewProps {
  state: AppState;
  draft: WorkoutDraft | null;
  remoteRevision: number;
  onDraftChange: (draft: WorkoutDraft) => void;
  onClearDraft: () => void;
  onSelectTemplate: (templateId: string) => void;
  onSwapSlotExercise: (templateId: string, slotId: string, newExerciseId: string) => void;
  onCompleteWorkout: (session: CompletedWorkoutSession) => void;
}

function playBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // ignore audio block
  }
}

function notifyRestDone(voiceEnabled: boolean) {
  playBeep();
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([180, 80, 180]);
    }
  } catch {
    // ignore vibration block
  }
  if (voiceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance('Descanso encerrado. Hora da próxima série.');
      utter.lang = 'pt-BR';
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis block
    }
  }
}

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Imagem inválida.'));
    el.src = dataUrl;
  });

  const maxSide = 800;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível.');
  ctx.drawImage(img, 0, 0, w, h);
  const jpegUrl = canvas.toDataURL('image/jpeg', 0.82);
  return { base64: jpegUrl.split(',')[1] || '', mimeType: 'image/jpeg' };
}

function formatElapsed(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const rem = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatLastSession(session: CompletedWorkoutSession): string {
  const shortName = session.templateName.split('·')[0].trim();
  const today = new Date();
  const todayMidnight = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = session.dateIso.split('-').map(Number);
  if (!y || !m || !d) return `Último: ${shortName}`;
  const sessionMidnight = Date.UTC(y, m - 1, d);
  const diffDays = Math.round((todayMidnight - sessionMidnight) / 86_400_000);
  if (diffDays <= 0) return `Último: ${shortName} (hoje)`;
  if (diffDays === 1) return `Último: ${shortName} (ontem)`;
  return `Último: ${shortName} (há ${diffDays} dias)`;
}

function getLastExerciseSummary(
  exerciseId: string,
  history: CompletedWorkoutSession[]
): string | null {
  for (const session of history) {
    const found = session.exercises.find((e) => e.exerciseId === exerciseId);
    if (!found) continue;
    const doneSets = found.sets.filter((s) => s.completed);
    if (doneSets.length === 0) continue;
    const reps = doneSets.map((s) => s.reps);
    const minRep = Math.min(...reps);
    const maxRep = Math.max(...reps);
    const maxWeight = Math.max(...doneSets.map((s) => s.weightKg));
    const repsLabel = minRep === maxRep ? `${minRep}` : `${minRep}–${maxRep}`;
    return `Última: ${doneSets.length}×${repsLabel} · ${maxWeight} kg`;
  }
  return null;
}

function buildInitialLogs(
  template: WorkoutTemplate,
  state: AppState
): Record<string, { sets: LoggedSet[]; easyFinish: boolean }> {
  const map: Record<string, { sets: LoggedSet[]; easyFinish: boolean }> = {};
  for (const slot of template.exercises) {
    const ex = getExerciseById(slot.exerciseId);
    const sug = getSuggestedNextLoad(slot.exerciseId, state.history);
    const initialWeight = sug.suggestedWeightKg ?? ex?.defaultLoadKg ?? 0;
    const initialReps = sug.lastReps ?? slot.repMin;
    map[slot.slotId] = {
      easyFinish: false,
      sets: Array.from({ length: slot.sets }, (_, i) => ({
        setNumber: i + 1,
        weightKg: initialWeight,
        reps: initialReps,
        completed: false,
      })),
    };
  }
  return map;
}

interface SessionClockProps {
  initialSeconds: number;
  resetKey: number;
  elapsedRef: MutableRefObject<number>;
  onDraftTick: (sec: number) => void;
}

/**
 * Isolated manual-start session stopwatch so 1Hz ticks never re-render the workout list.
 */
function SessionClock({ initialSeconds, resetKey, elapsedRef, onDraftTick }: SessionClockProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(initialSeconds);
  const anchorRef = useRef<number | null>(null);
  const baseRef = useRef(initialSeconds);
  const mountedResetRef = useRef(resetKey);

  useEffect(() => {
    if (mountedResetRef.current === resetKey) return;
    mountedResetRef.current = resetKey;
    setIsRunning(false);
    setElapsedSec(0);
    anchorRef.current = null;
    baseRef.current = 0;
    elapsedRef.current = 0;
  }, [resetKey, elapsedRef]);

  useEffect(() => {
    if (!isRunning || anchorRef.current === null) return;
    const tick = () => {
      if (anchorRef.current === null) return;
      const next =
        baseRef.current + Math.max(0, Math.floor((Date.now() - anchorRef.current) / 1000));
      setElapsedSec(next);
      elapsedRef.current = next;
      if (next > 0 && next % 10 === 0) onDraftTick(next);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, elapsedRef, onDraftTick]);

  const toggle = () => {
    if (isRunning) {
      const current =
        anchorRef.current !== null
          ? baseRef.current + Math.max(0, Math.floor((Date.now() - anchorRef.current) / 1000))
          : elapsedSec;
      baseRef.current = current;
      anchorRef.current = null;
      elapsedRef.current = current;
      setElapsedSec(current);
      setIsRunning(false);
      onDraftTick(current);
    } else {
      baseRef.current = elapsedSec;
      anchorRef.current = Date.now();
      setIsRunning(true);
    }
  };

  const reset = () => {
    setIsRunning(false);
    baseRef.current = 0;
    anchorRef.current = null;
    elapsedRef.current = 0;
    setElapsedSec(0);
    onDraftTick(0);
  };

  return (
    <div className="inline-flex items-center gap-1 rounded-md border border-zinc-200/80 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
      <button
        type="button"
        onClick={toggle}
        aria-label={isRunning ? 'Pausar cronômetro do treino' : 'Iniciar cronômetro do treino'}
        className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 transition-colors duration-150 ${
          isRunning
            ? 'text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400'
            : 'text-zinc-700 hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800'
        }`}
      >
        {isRunning ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        )}
        <span>{formatElapsed(elapsedSec)}</span>
        {!isRunning && (
          <span className="font-sans text-[11px] text-zinc-500 dark:text-zinc-400">
            {elapsedSec > 0 ? 'Retomar' : 'Iniciar'}
          </span>
        )}
      </button>
      {elapsedSec > 0 && !isRunning && (
        <button
          type="button"
          onClick={reset}
          aria-label="Zerar cronômetro do treino"
          className="rounded p-1 text-zinc-400 transition-colors duration-150 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

interface RestTrigger {
  id: number;
  seconds: number;
  label: string;
}

/**
 * Isolated rest countdown pill with sound + vibration alert and +/-15s quick controls.
 */
function RestTimerBar({
  trigger,
  voiceEnabled,
}: {
  trigger: RestTrigger | null;
  voiceEnabled: boolean;
}) {
  const [restSeconds, setRestSeconds] = useState(0);
  const [restTotalSeconds, setRestTotalSeconds] = useState(60);
  const [restLabel, setRestLabel] = useState('');
  const [justFinished, setJustFinished] = useState(false);
  const timerRef = useRef<number | null>(null);
  const voiceRef = useRef(voiceEnabled);
  voiceRef.current = voiceEnabled;

  useEffect(() => {
    if (!trigger) return;
    setJustFinished(false);
    setRestSeconds(trigger.seconds);
    setRestTotalSeconds(Math.max(15, trigger.seconds));
    setRestLabel(trigger.label);
  }, [trigger]);

  useEffect(() => {
    if (!justFinished) return;
    const t = window.setTimeout(() => setJustFinished(false), 3800);
    return () => window.clearTimeout(t);
  }, [justFinished]);

  useEffect(() => {
    if (restSeconds <= 0) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      return;
    }
    timerRef.current = window.setInterval(() => {
      setRestSeconds((prev) => {
        if (prev <= 1) {
          notifyRestDone(voiceRef.current);
          setJustFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [restSeconds > 0]);

  if (restSeconds <= 0 && !justFinished) return null;

  if (restSeconds <= 0 && justFinished) {
    return (
      <div
        role="status"
        className="sticky top-16 z-30 flex items-center justify-between gap-3 rounded-2xl border-2 border-emerald-500 bg-emerald-600 px-4 py-2.5 text-white shadow-lg"
      >
        <span className="text-xs font-semibold sm:text-sm">
          Descanso concluído · Hora da próxima série ({restLabel})
        </span>
        <button
          type="button"
          onClick={() => setJustFinished(false)}
          className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-medium hover:bg-white/25"
        >
          Ok
        </button>
      </div>
    );
  }

  const timerRadius = 15;
  const timerCirc = 2 * Math.PI * timerRadius;
  const timerRatio = restTotalSeconds > 0 ? Math.min(1, restSeconds / restTotalSeconds) : 0;

  return (
    <div className="sticky top-16 z-30 flex items-center justify-between gap-3 rounded-2xl border border-zinc-300/80 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur-md dark:border-zinc-700/80 dark:bg-zinc-900/95">
      <div className="flex items-center gap-3">
        <div className="relative flex h-10 w-10 items-center justify-center">
          <svg className="h-10 w-10 -rotate-90" viewBox="0 0 36 36">
            <circle
              cx="18"
              cy="18"
              r={timerRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className="text-zinc-200 dark:text-zinc-800"
            />
            <circle
              cx="18"
              cy="18"
              r={timerRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeDasharray={timerCirc}
              strokeDashoffset={timerCirc * (1 - timerRatio)}
              strokeLinecap="round"
              className="text-emerald-600 dark:text-emerald-400"
            />
          </svg>
          <span className="font-mono-num absolute text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
            {restSeconds}
          </span>
        </div>
        <div>
          <div className="font-mono-num text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {Math.floor(restSeconds / 60)}:{String(restSeconds % 60).padStart(2, '0')}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Descanso · {restLabel}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label="Diminuir 15 segundos no descanso"
          onClick={() => setRestSeconds((s) => Math.max(0, s - 15))}
          className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          <Minus className="h-3 w-3" />
          15s
        </button>
        <button
          type="button"
          aria-label="Adicionar 15 segundos no descanso"
          onClick={() => {
            setRestSeconds((s) => s + 15);
            setRestTotalSeconds((t) => Math.max(t, restSeconds + 15));
          }}
          className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          <Plus className="h-3 w-3" />
          15s
        </button>
        <button
          type="button"
          onClick={() => setRestSeconds(0)}
          className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <SkipForward className="h-3.5 w-3.5" />
          Pular
        </button>
      </div>
    </div>
  );
}

export function WorkoutPlayerView({
  state,
  draft,
  remoteRevision,
  onDraftChange,
  onClearDraft,
  onSelectTemplate,
  onSwapSlotExercise,
  onCompleteWorkout,
}: WorkoutPlayerViewProps) {
  const activeTemplate =
    state.templates.find((t) => t.id === state.activeTemplateId) || state.templates[0];

  const initialDraft =
    activeTemplate && draft && draft.templateId === activeTemplate.id ? draft : null;

  const suppressDraftEmitRef = useRef(false);

  const [logsBySlot, setLogsBySlot] = useState<
    Record<string, { sets: LoggedSet[]; easyFinish: boolean }>
  >(() => {
    if (!activeTemplate) return {};
    const base = buildInitialLogs(activeTemplate, state);
    if (!initialDraft) return base;
    for (const key of Object.keys(base)) {
      const saved = initialDraft.logsBySlot[key];
      if (saved && Array.isArray(saved.sets) && saved.sets.length === base[key].sets.length) {
        base[key] = saved;
      }
    }
    return base;
  });

  const [clockResetKey, setClockResetKey] = useState(0);
  const [draftElapsedSec, setDraftElapsedSec] = useState<number>(() => initialDraft?.elapsedSec ?? 0);
  const elapsedRef = useRef<number>(initialDraft?.elapsedSec ?? 0);
  const [restTrigger, setRestTrigger] = useState<RestTrigger | null>(null);
  const [guideTarget, setGuideTarget] = useState<{
    slotId: string;
    exercise: ExerciseInfo;
  } | null>(null);
  const [expandedMotionSlotId, setExpandedMotionSlotId] = useState<string | null>(null);
  const [expandedCompleted, setExpandedCompleted] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState(() => initialDraft?.notes ?? '');
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [confirmResetDraft, setConfirmResetDraft] = useState(false);
  const [voiceRestEnabled, setVoiceRestEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('basetreino_voice_rest') === '1';
    } catch {
      return false;
    }
  });
  const [wakeLockEnabled, setWakeLockEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('basetreino_wake_lock') !== '0';
    } catch {
      return true;
    }
  });
  const [unilateralSlots, setUnilateralSlots] = useState<Record<string, boolean>>({});
  const prevAllDoneRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    const prevMap = prevAllDoneRef.current;
    const newlyCompleted: string[] = [];
    const nextMap: Record<string, boolean> = {};

    for (const [slotId, slotData] of Object.entries(logsBySlot)) {
      const done = slotData.sets.length > 0 && slotData.sets.every((s) => s.completed);
      nextMap[slotId] = done;
      if (done && prevMap[slotId] === false) {
        newlyCompleted.push(slotId);
      }
    }
    prevAllDoneRef.current = nextMap;

    if (newlyCompleted.length > 0) {
      setExpandedCompleted((prev) => {
        let changed = false;
        const copy = { ...prev };
        for (const id of newlyCompleted) {
          if (copy[id]) {
            delete copy[id];
            changed = true;
          }
        }
        return changed ? copy : prev;
      });
    }
  }, [logsBySlot]);

  useEffect(() => {
    if (!wakeLockEnabled || !isWakeLockSupported()) return;
    requestWakeLock();
    return () => releaseWakeLock();
  }, [wakeLockEnabled]);
  const machinePhotoRef = useRef<HTMLInputElement>(null);
  const [machineAnalyzing, setMachineAnalyzing] = useState(false);
  const [machineResult, setMachineResult] = useState<{ text?: string; error?: string } | null>(null);
  const [completedSummary, setCompletedSummary] = useState<{
    templateName: string;
    totalSets: number;
    totalVolumeKg: number;
    durationMin: number;
    nextTemplateName?: string;
    prs: Array<{ name: string; weightKg: number; previousKg: number }>;
  } | null>(null);

  useEffect(() => {
    if (!completedSummary) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCompletedSummary(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [completedSummary]);

  useEffect(() => {
    if (!activeTemplate || remoteRevision === 0) return;
    suppressDraftEmitRef.current = true;
    if (draft && draft.templateId === activeTemplate.id) {
      setLogsBySlot((prev) => {
        const base = buildInitialLogs(activeTemplate, state);
        for (const key of Object.keys(base)) {
          const saved = draft.logsBySlot[key];
          const cur = prev[key];
          if (saved && Array.isArray(saved.sets) && saved.sets.length === base[key].sets.length) {
            base[key] = {
              easyFinish: Boolean(saved.easyFinish || cur?.easyFinish),
              sets: saved.sets.map((s, i) => {
                const localSet = cur?.sets?.[i];
                if (localSet?.completed && !s.completed) return localSet;
                return s;
              }),
            };
          } else if (cur && cur.sets.length === base[key].sets.length) {
            base[key] = cur;
          }
        }
        return base;
      });
      setNotes((prev) => draft.notes || prev);
      const nextElapsed = Math.max(elapsedRef.current || 0, draft.elapsedSec || 0);
      elapsedRef.current = nextElapsed;
      setDraftElapsedSec(nextElapsed);
    } else if (!draft) {
      // Não apaga um treino já em andamento na tela caso apenas o histórico remoto tenha atualizado
      setLogsBySlot((prev) => {
        const hasAnyDone = Object.values(prev).some((slot) =>
          slot.sets.some((s) => s.completed)
        );
        if (hasAnyDone) return prev;
        setNotes('');
        setExpandedCompleted({});
        elapsedRef.current = 0;
        setDraftElapsedSec(0);
        setClockResetKey((k) => k + 1);
        return buildInitialLogs(activeTemplate, state);
      });
    }
  }, [remoteRevision]);

  useEffect(() => {
    if (!activeTemplate) return;
    setLogsBySlot((prev) => {
      const next = buildInitialLogs(activeTemplate, state);
      for (const key of Object.keys(next)) {
        if (prev[key] && prev[key].sets.length === next[key].sets.length) {
          next[key] = prev[key];
        }
      }
      return next;
    });
  }, [activeTemplate?.id, activeTemplate?.exercises.length]);

  useEffect(() => {
    if (!activeTemplate) return;
    if (suppressDraftEmitRef.current) {
      suppressDraftEmitRef.current = false;
      return;
    }
    const hasProgress =
      draftElapsedSec > 0 ||
      notes.trim().length > 0 ||
      Object.values(logsBySlot).some((slot) => slot.easyFinish || slot.sets.some((s) => s.completed));
    if (!hasProgress) return;
    onDraftChange({
      templateId: activeTemplate.id,
      logsBySlot,
      notes,
      elapsedSec: draftElapsedSec,
    });
  }, [activeTemplate?.id, logsBySlot, notes, draftElapsedSec, onDraftChange]);

  const resetSessionClock = () => {
    elapsedRef.current = 0;
    setDraftElapsedSec(0);
    setClockResetKey((k) => k + 1);
  };

  const progress = useMemo(() => {
    const allSets = Object.values(logsBySlot).flatMap((l) => l.sets);
    const done = allSets.filter((s) => s.completed).length;
    const pct = allSets.length > 0 ? Math.round((done / allSets.length) * 100) : 0;
    return { done, total: allSets.length, pct };
  }, [logsBySlot]);

  if (!activeTemplate) {
    return (
      <div className="rounded-xl border border-zinc-200/80 bg-white p-6 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
        Nenhuma ficha criada ainda. Vá em "Montar Ficha" para gerar seu treino.
      </div>
    );
  }

  /**
   * Updates set at `setIdx`. When `weightKg` or `reps` changes on a set,
   * automatically propagates that value to all remaining uncompleted sets (`idx > setIdx && !s.completed`).
   */
  const updateSet = (
    slotId: string,
    setIdx: number,
    patch: Partial<LoggedSet>,
    restSec: number,
    exName: string
  ) => {
    setLogsBySlot((prev) => {
      const current = prev[slotId];
      if (!current) return prev;
      const shouldCascade = patch.weightKg !== undefined || patch.reps !== undefined;
      const nextSets = current.sets.map((s, idx) => {
        if (idx === setIdx) return { ...s, ...patch };
        if (shouldCascade && idx > setIdx && !s.completed) {
          return {
            ...s,
            ...(patch.weightKg !== undefined ? { weightKg: patch.weightKg } : {}),
            ...(patch.reps !== undefined ? { reps: patch.reps } : {}),
          };
        }
        return s;
      });
      return {
        ...prev,
        [slotId]: { ...current, sets: nextSets },
      };
    });
    if (patch.completed === true && restSec > 0) {
      setRestTrigger({ id: Date.now(), seconds: restSec, label: exName });
    }
  };

  const toggleEasyFinish = (slotId: string, easyFinish: boolean) => {
    setLogsBySlot((prev) => {
      const current = prev[slotId];
      if (!current) return prev;
      return { ...prev, [slotId]: { ...current, easyFinish } };
    });
  };

  const setSlotRir = (slotId: string, rir: 0 | 1 | 2 | 3 | 4) => {
    setLogsBySlot((prev) => {
      const current = prev[slotId];
      if (!current) return prev;
      return {
        ...prev,
        [slotId]: {
          ...current,
          easyFinish: rir >= 3 ? true : rir <= 1 ? false : current.easyFinish,
          sets: current.sets.map((s) => ({ ...s, rir })),
        },
      };
    });
  };

  const handleFinishWorkout = () => {
    const loggedExercises: LoggedExercise[] = activeTemplate.exercises.map((slot) => {
      const ex = getExerciseById(slot.exerciseId);
      const slotData = logsBySlot[slot.slotId];
      return {
        exerciseId: slot.exerciseId,
        exerciseName: ex?.name || slot.exerciseId,
        sets: slotData?.sets || [],
        easyFinish: slotData?.easyFinish || false,
      };
    });

    const completedSets = loggedExercises.flatMap((e) => e.sets.filter((s) => s.completed));
    const totalVolumeKg = Math.round(
      completedSets.reduce((sum, s) => sum + s.weightKg * s.reps, 0)
    );
    const liveElapsed = elapsedRef.current;
    const durationSec =
      liveElapsed > 0 ? Math.max(60, liveElapsed) : activeTemplate.estimatedMinutes * 60;

    const session: CompletedWorkoutSession = {
      id: `session-${Date.now()}`,
      templateId: activeTemplate.id,
      templateName: activeTemplate.name,
      dateIso: new Date().toISOString().slice(0, 10),
      completedAt: new Date().toISOString(),
      durationSec,
      totalVolumeKg,
      totalSets: completedSets.length,
      exercises: loggedExercises,
      notes: notes.trim() || undefined,
    };

    const prs: Array<{ name: string; weightKg: number; previousKg: number }> = [];
    for (const loggedEx of loggedExercises) {
      const done = loggedEx.sets.filter((s) => s.completed);
      if (done.length === 0) continue;
      const todayMax = Math.max(...done.map((s) => s.weightKg));
      if (todayMax <= 0) continue;

      let priorCount = 0;
      let priorMax = 0;
      for (const prevSession of state.history) {
        const match = prevSession.exercises.find((pe) => pe.exerciseId === loggedEx.exerciseId);
        if (!match) continue;
        const prevDone = match.sets.filter((s) => s.completed);
        if (prevDone.length === 0) continue;
        priorCount += 1;
        priorMax = Math.max(priorMax, ...prevDone.map((s) => s.weightKg));
      }

      if (priorCount >= 1 && todayMax > priorMax) {
        prs.push({
          name: loggedEx.exerciseName,
          weightKg: todayMax,
          previousKg: priorMax,
        });
      }
    }

    const curIdx = state.templates.findIndex((t) => t.id === activeTemplate.id);
    const nextTpl =
      state.templates.length > 1
        ? state.templates[(curIdx + 1) % state.templates.length]
        : undefined;

    suppressDraftEmitRef.current = true;
    onCompleteWorkout(session);
    setLogsBySlot(buildInitialLogs(nextTpl || activeTemplate, state));
    setExpandedCompleted({});
    setConfirmResetDraft(false);
    setNotes('');
    setRestTrigger(null);
    resetSessionClock();
    setCompletedSummary({
      templateName: activeTemplate.name,
      totalSets: completedSets.length,
      totalVolumeKg,
      durationMin: Math.round(durationSec / 60),
      nextTemplateName: nextTpl ? nextTpl.name.split('·')[0].trim() : undefined,
      prs,
    });
    setSavedToast(
      `Treino salvo no histórico (${completedSets.length} séries · ${totalVolumeKg} kg movimentados).${
        nextTpl ? ` Próximo na fila: ${nextTpl.name.split('·')[0].trim()}.` : ''
      }`
    );
  };

  const firstIncompleteSlotId = activeTemplate.exercises.find(
    (s) => !(logsBySlot[s.slotId]?.sets.every((x) => x.completed))
  )?.slotId;

  return (
    <div className="space-y-5">
      {/* Sticky Top Hairline Progress */}
      <div
        aria-hidden="true"
        className="sticky top-14 z-20 -mx-4 -mt-6 mb-1 h-0.5 bg-zinc-200/70 dark:bg-zinc-800/80"
      >
        <div
          style={{ width: `${progress.pct}%` }}
          className="h-full bg-emerald-600 transition-[width] duration-200 ease-out dark:bg-emerald-500"
        />
      </div>
      {/* Header + Segmented Split Picker */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Modo Academia
          </h1>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            Ao ajustar carga ou reps em uma série, as séries restantes acompanham automaticamente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={machinePhotoRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const cfg = loadCloudSyncConfig();
              if (!cfg) {
                setMachineResult({
                  error: 'Conecte o Cloudflare Worker na aba Histórico para usar a câmera IA.',
                });
                return;
              }
              setMachineAnalyzing(true);
              setMachineResult(null);
              try {
                const { base64, mimeType } = await compressImageToBase64(file);
                const { analysis } = await analyzeMachinePhoto(
                  cfg,
                  base64,
                  mimeType,
                  EXERCISES.map((ex) => ({ id: ex.id, name: ex.name })),
                  state.preferences.kneeProtection
                );
                setMachineResult({ text: analysis });
              } catch (err) {
                setMachineResult({
                  error: err instanceof Error ? err.message : 'Erro ao analisar foto.',
                });
              } finally {
                setMachineAnalyzing(false);
              }
            }}
          />
          <button
            type="button"
            disabled={machineAnalyzing}
            onClick={() => machinePhotoRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Camera className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {machineAnalyzing ? 'Analisando...' : 'Foto aparelho'}
          </button>
          <button
            type="button"
            aria-pressed={voiceRestEnabled}
            onClick={() => {
              setVoiceRestEnabled((prev) => {
                const next = !prev;
                try {
                  localStorage.setItem('basetreino_voice_rest', next ? '1' : '0');
                } catch {
                  // ignore
                }
                return next;
              });
            }}
            title="Avisar por voz quando o descanso terminar"
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors duration-150 ${
              voiceRestEnabled
                ? 'border-emerald-500/60 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-zinc-200/80 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
            }`}
          >
            {voiceRestEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            Voz
          </button>
          {isWakeLockSupported() && (
            <button
              type="button"
              aria-pressed={wakeLockEnabled}
              onClick={() => {
                setWakeLockEnabled((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem('basetreino_wake_lock', next ? '1' : '0');
                  } catch {
                    // ignore
                  }
                  return next;
                });
              }}
              title="Manter a tela do celular acesa durante o treino"
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors duration-150 ${
                wakeLockEnabled
                  ? 'border-emerald-500/60 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-zinc-200/80 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tela acesa</span>
            </button>
          )}
          <div className="inline-flex rounded-xl border border-zinc-200/80 bg-zinc-200/50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
          {state.templates.map((tpl) => {
            const active = tpl.id === activeTemplate.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  suppressDraftEmitRef.current = true;
                  onSelectTemplate(tpl.id);
                  onClearDraft();
                  setLogsBySlot(buildInitialLogs(tpl, state));
                  setExpandedCompleted({});
                  setRestTrigger(null);
                  resetSessionClock();
                  setSavedToast(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  active
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {tpl.name.split('·')[0].trim()}
              </button>
            );
          })}
          </div>
        </div>
      </div>

      {machineResult && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="space-y-1">
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
              Análise do aparelho (Gemini)
            </div>
            {machineResult.error ? (
              <p className="text-red-600 dark:text-red-400">{machineResult.error}</p>
            ) : (
              <p className="whitespace-pre-line leading-relaxed text-zinc-700 dark:text-zinc-300">
                {machineResult.text}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Fechar análise do aparelho"
            onClick={() => setMachineResult(null)}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {savedToast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300">
          {savedToast}
        </div>
      )}

      {/* Active Workout Overview + Hairline Progress */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800/90 dark:bg-zinc-900/80">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {activeTemplate.name}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              {activeTemplate.subtitle}
            </p>
            {state.history.length > 0 && (
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {formatLastSession(state.history[0])}
              </p>
            )}
          </div>
          <div className="font-mono-num flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
            <SessionClock
              initialSeconds={initialDraft?.elapsedSec ?? 0}
              resetKey={clockResetKey}
              elapsedRef={elapsedRef}
              onDraftTick={setDraftElapsedSec}
            />
            <span className="rounded-md border border-zinc-200/80 bg-zinc-50 px-2.5 py-1 dark:border-zinc-800 dark:bg-zinc-950">
              {progress.done}/{progress.total} séries
            </span>
            <span className="text-zinc-500 dark:text-zinc-400">
              ~{activeTemplate.estimatedMinutes} min
            </span>
            {progress.done > 0 && (
              confirmResetDraft ? (
                <div className="inline-flex items-center gap-1 font-sans">
                  <button
                    type="button"
                    onClick={() => {
                      suppressDraftEmitRef.current = true;
                      onClearDraft();
                      setLogsBySlot(buildInitialLogs(activeTemplate, state));
                      setExpandedCompleted({});
                      setNotes('');
                      setRestTrigger(null);
                      resetSessionClock();
                      setConfirmResetDraft(false);
                    }}
                    className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-medium text-white transition-colors duration-150 hover:bg-red-700"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetDraft(false)}
                    className="rounded-md border border-zinc-300 px-2 py-1 text-[11px] font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetDraft(true)}
                  className="font-sans text-[11px] font-medium text-zinc-500 transition-colors duration-150 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400"
                >
                  Descartar
                </button>
              )
            )}
          </div>
        </div>
        <div className="h-1 w-full bg-zinc-100 dark:bg-zinc-800/80">
          <div
            style={{ width: `${progress.pct}%` }}
            className="h-full bg-emerald-600 transition-[width] duration-200 ease-out dark:bg-emerald-500"
          />
        </div>
      </div>

      {/* Circular Rest Timer Pill */}
      <RestTimerBar trigger={restTrigger} voiceEnabled={voiceRestEnabled} />

      {/* Exercise Cards */}
      <div className="space-y-4">
        {activeTemplate.exercises.map((slot, exIndex) => {
          const ex = getExerciseById(slot.exerciseId);
          if (!ex) return null;
          const slotData = logsBySlot[slot.slotId];
          const sets = slotData?.sets || [];
          const sug = getSuggestedNextLoad(slot.exerciseId, state.history);
          const lastSummary = getLastExerciseSummary(slot.exerciseId, state.history);
          const nextSetIdx = sets.findIndex((s) => !s.completed);
          const allDone = sets.length > 0 && sets.every((s) => s.completed);
          const isCurrentActive = slot.slotId === firstIncompleteSlotId;
          const isCollapsedCompleted = allDone && !expandedCompleted[slot.slotId];

          if (isCollapsedCompleted) {
            const doneCount = sets.length;
            const minRep = Math.min(...sets.map((s) => s.reps));
            const maxRep = Math.max(...sets.map((s) => s.reps));
            const maxWeight = Math.max(...sets.map((s) => s.weightKg));
            const repsText = minRep === maxRep ? `${minRep}` : `${minRep}–${maxRep}`;
            return (
              <article
                key={slot.slotId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-50/40 px-4 py-3 transition-colors duration-150 dark:border-emerald-800/60 dark:bg-emerald-950/20"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                    <Check className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                      <span className="font-mono-num mr-1.5 text-zinc-500 dark:text-zinc-400">
                        {exIndex + 1}.
                      </span>
                      {ex.name}
                    </div>
                    <div className="font-mono-num text-xs text-emerald-800 dark:text-emerald-300">
                      {doneCount}×{repsText} · {maxWeight} kg
                      {slotData?.easyFinish ? ' · folga' : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedCompleted((prev) => ({ ...prev, [slot.slotId]: true }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                  Editar
                </button>
              </article>
            );
          }

          return (
            <article
              key={slot.slotId}
              className={`rounded-2xl border bg-white p-5 transition-colors duration-150 dark:bg-zinc-900/75 ${
                allDone
                  ? 'border-emerald-500/60 dark:border-emerald-700/70'
                  : isCurrentActive
                    ? 'border-zinc-300 shadow-sm dark:border-zinc-700'
                    : 'border-zinc-200/80 dark:border-zinc-800/90'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span
                    className={`font-mono-num mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold ${
                      allDone
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300'
                    }`}
                  >
                    {exIndex + 1}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{MUSCLE_GROUP_LABELS[ex.muscleGroup]}</span>
                      <span>·</span>
                      <span>{ex.equipmentLabel}</span>
                      <span>·</span>
                      <span className="font-mono-num">
                        {slot.sets}×{slot.repMin}–{slot.repMax} ({slot.restSec}s)
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                      {ex.name}
                    </h3>
                    {lastSummary && (
                      <p className="font-mono-num mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        {lastSummary}
                      </p>
                    )}
                    {slot.whyHere && (
                      <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {slot.whyHere}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedMotionSlotId((cur) => (cur === slot.slotId ? null : slot.slotId))
                    }
                    aria-expanded={expandedMotionSlotId === slot.slotId}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      expandedMotionSlotId === slot.slotId
                        ? 'border-emerald-500/70 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'border-zinc-200/90 bg-zinc-50/80 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-200 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Play className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Vídeo / Músculos
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuideTarget({ slotId: slot.slotId, exercise: ex })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/90 bg-zinc-50/80 px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Execução / Trocar
                  </button>
                  {ex.unilateral && (
                    <button
                      type="button"
                      aria-pressed={Boolean(unilateralSlots[slot.slotId])}
                      onClick={() =>
                        setUnilateralSlots((prev) => ({
                          ...prev,
                          [slot.slotId]: !prev[slot.slotId],
                        }))
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                        unilateralSlots[slot.slotId]
                          ? 'border-emerald-500/70 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-zinc-200/90 bg-zinc-50/80 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-300 dark:hover:bg-zinc-800'
                      }`}
                    >
                      Lado E / D
                    </button>
                  )}
                  {allDone && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCompleted((prev) => ({ ...prev, [slot.slotId]: false }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200/90 bg-zinc-50/80 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                      Recolher
                    </button>
                  )}
                </div>
              </div>

              {expandedMotionSlotId === slot.slotId && (
                <div className="mt-4">
                  <ExerciseMediaPanel
                    exerciseId={ex.id}
                    exerciseName={ex.name}
                    compact
                  />
                </div>
              )}

              {sug.suggestIncrease && (
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-1 text-xs font-medium text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <TrendingUp className="h-3.5 w-3.5" />
                  Última concluída fácil ({sug.lastWeightKg} kg) — tente {sug.suggestedWeightKg} kg hoje
                </div>
              )}

              {/* Precision Sets Rows */}
              <div className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 dark:divide-zinc-800/80 dark:border-zinc-800/90">
                <div className="grid grid-cols-12 gap-1.5 bg-zinc-50/80 px-2 py-2 text-[11px] font-medium text-zinc-500 sm:gap-2 sm:px-3 dark:bg-zinc-950/60 dark:text-zinc-400">
                  <div className="col-span-1 text-center sm:col-span-2 sm:text-left">
                    <span className="sm:hidden">#</span>
                    <span className="hidden sm:inline">Série</span>
                  </div>
                  <div className="col-span-5 sm:col-span-4">Carga (kg)</div>
                  <div className="col-span-4">Repetições</div>
                  <div className="col-span-2 text-right">Ok</div>
                </div>

                {sets.map((s, idx) => (
                  <div
                    key={s.setNumber}
                    className={`grid grid-cols-12 items-center gap-1.5 px-2 py-2 transition-colors duration-150 sm:gap-2 sm:px-3 ${
                      s.completed
                        ? 'bg-emerald-50/40 dark:bg-emerald-950/20'
                        : idx === nextSetIdx
                          ? 'border-l-2 border-l-emerald-500 bg-zinc-50/70 dark:bg-zinc-800/35'
                          : 'bg-white dark:bg-zinc-900/40'
                    }`}
                  >
                    <div className="font-mono-num col-span-1 text-center text-xs font-medium text-zinc-500 sm:col-span-2 sm:text-left dark:text-zinc-400">
                      {s.setNumber}
                    </div>
                    <div className="col-span-5 sm:col-span-4">
                      <label htmlFor={`w-${slot.slotId}-${idx}`} className="sr-only">
                        Carga série {s.setNumber}
                      </label>
                      <div className="flex items-center rounded-lg border border-zinc-200/90 bg-zinc-50/70 focus-within:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                        <button
                          type="button"
                          aria-label={`Diminuir carga da série ${s.setNumber}`}
                          onClick={() =>
                            updateSet(
                              slot.slotId,
                              idx,
                              { weightKg: Math.max(0, Number((s.weightKg - 2.5).toFixed(1))) },
                              slot.restSec,
                              ex.name
                            )
                          }
                          className="flex h-9 w-6 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors duration-150 hover:bg-zinc-200/70 hover:text-zinc-900 active:bg-zinc-200 sm:w-8 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          id={`w-${slot.slotId}-${idx}`}
                          type="number"
                          step="0.5"
                          min="0"
                          value={s.weightKg}
                          onChange={(e) =>
                            updateSet(
                              slot.slotId,
                              idx,
                              { weightKg: Math.max(0, Number(e.target.value) || 0) },
                              slot.restSec,
                              ex.name
                            )
                          }
                          className="font-mono-num min-w-0 w-full bg-transparent text-center text-sm font-medium text-zinc-900 outline-none [appearance:textfield] dark:text-zinc-100 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <span className="hidden shrink-0 pr-0.5 text-[10px] text-zinc-400 sm:inline">kg</span>
                        <button
                          type="button"
                          aria-label={`Aumentar carga da série ${s.setNumber}`}
                          onClick={() =>
                            updateSet(
                              slot.slotId,
                              idx,
                              { weightKg: Number((s.weightKg + 2.5).toFixed(1)) },
                              slot.restSec,
                              ex.name
                            )
                          }
                          className="flex h-9 w-6 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors duration-150 hover:bg-zinc-200/70 hover:text-zinc-900 active:bg-zinc-200 sm:w-8 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="col-span-4">
                      <label htmlFor={`r-${slot.slotId}-${idx}`} className="sr-only">
                        Repetições série {s.setNumber}
                      </label>
                      <div className="flex items-center rounded-lg border border-zinc-200/90 bg-zinc-50/70 focus-within:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-950/60">
                        <button
                          type="button"
                          aria-label={`Diminuir repetições da série ${s.setNumber}`}
                          onClick={() =>
                            updateSet(
                              slot.slotId,
                              idx,
                              { reps: Math.max(1, s.reps - 1) },
                              slot.restSec,
                              ex.name
                            )
                          }
                          className="flex h-9 w-6 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors duration-150 hover:bg-zinc-200/70 hover:text-zinc-900 active:bg-zinc-200 sm:w-8 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          id={`r-${slot.slotId}-${idx}`}
                          type="number"
                          min="1"
                          max="120"
                          value={s.reps}
                          onChange={(e) =>
                            updateSet(
                              slot.slotId,
                              idx,
                              { reps: Math.max(1, Number(e.target.value) || 1) },
                              slot.restSec,
                              ex.name
                            )
                          }
                          className="font-mono-num min-w-0 w-full bg-transparent text-center text-sm font-medium text-zinc-900 outline-none [appearance:textfield] dark:text-zinc-100 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          aria-label={`Aumentar repetições da série ${s.setNumber}`}
                          onClick={() =>
                            updateSet(
                              slot.slotId,
                              idx,
                              { reps: Math.min(120, s.reps + 1) },
                              slot.restSec,
                              ex.name
                            )
                          }
                          className="flex h-9 w-6 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors duration-150 hover:bg-zinc-200/70 hover:text-zinc-900 active:bg-zinc-200 sm:w-8 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="col-span-2 flex justify-end">
                      <button
                        type="button"
                        aria-label={`Marcar série ${s.setNumber} de ${ex.name}`}
                        aria-pressed={s.completed}
                        onClick={() =>
                          updateSet(
                            slot.slotId,
                            idx,
                            { completed: !s.completed },
                            slot.restSec,
                            ex.name
                          )
                        }
                        className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors duration-150 ${
                          s.completed
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-zinc-300 bg-white text-zinc-400 hover:border-emerald-500 hover:text-emerald-600 dark:border-zinc-700 dark:bg-zinc-950'
                        }`}
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    </div>
                    {ex.unilateral && unilateralSlots[slot.slotId] && (
                      <div className="col-span-12 mt-1 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/70 bg-zinc-50/70 px-2.5 py-1.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-950/50">
                        <span className="font-medium text-zinc-500 dark:text-zinc-400">
                          Lado E (vs Dir):
                        </span>
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
                            <span>Carga</span>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={s.leftWeightKg ?? s.weightKg}
                              onChange={(e) =>
                                updateSet(
                                  slot.slotId,
                                  idx,
                                  { leftWeightKg: Math.max(0, Number(e.target.value) || 0) },
                                  slot.restSec,
                                  ex.name
                                )
                              }
                              className="font-mono-num w-14 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-center text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                            />
                            <span>kg</span>
                          </label>
                          <label className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
                            <span>Reps</span>
                            <input
                              type="number"
                              min="0"
                              max="120"
                              value={s.leftReps ?? s.reps}
                              onChange={(e) =>
                                updateSet(
                                  slot.slotId,
                                  idx,
                                  { leftReps: Math.max(0, Number(e.target.value) || 0) },
                                  slot.restSec,
                                  ex.name
                                )
                              }
                              className="font-mono-num w-12 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-center text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {nextSetIdx !== -1 && (
                <button
                  type="button"
                  onClick={() =>
                    updateSet(
                      slot.slotId,
                      nextSetIdx,
                      { completed: true },
                      slot.restSec,
                      ex.name
                    )
                  }
                  className={`font-mono-num mt-3 flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors duration-150 ${
                    isCurrentActive
                      ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 dark:border-emerald-500 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                      : 'border-emerald-600/30 bg-emerald-600/10 text-emerald-800 hover:bg-emerald-600/20 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                  }`}
                >
                  <Check className="h-4 w-4" />
                  Concluir Série {sets[nextSetIdx].setNumber} · {sets[nextSetIdx].weightKg} kg × {sets[nextSetIdx].reps}
                </button>
              )}

              {ex.unilateral && (() => {
                const asym = checkUnilateralAsymmetry(sets);
                if (!asym.hasAsymmetry || !asym.message) return null;
                return (
                  <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{asym.message}</span>
                  </div>
                );
              })()}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                    <input
                      type="checkbox"
                      checked={Boolean(slotData?.easyFinish)}
                      onChange={(e) => toggleEasyFinish(slot.slotId, e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-zinc-300 accent-emerald-600"
                    />
                    Terminei com folga (subir +2,5 kg)
                  </label>
                  <div className="flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>Esforço (RIR):</span>
                    {([3, 2, 1, 0] as const).map((val) => {
                      const activeRir = sets.find((s) => s.rir !== undefined)?.rir === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setSlotRir(slot.slotId, val)}
                          className={`font-mono-num rounded border px-1.5 py-0.5 text-[11px] transition-colors duration-150 ${
                            activeRir
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                          }`}
                        >
                          {val === 3 ? '3+' : val}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {(() => {
                    const bestSet = sets.reduce<{ w: number; r: number } | null>((acc, s) => {
                      if (s.weightKg <= 0 || s.reps <= 0) return acc;
                      const est = estimate1RM(s.weightKg, s.reps);
                      if (!acc || est > estimate1RM(acc.w, acc.r)) return { w: s.weightKg, r: s.reps };
                      return acc;
                    }, null);
                    const est1rm = bestSet ? estimate1RM(bestSet.w, bestSet.r) : 0;
                    return est1rm > 0 ? (
                      <span className="font-mono-num text-[11px] text-zinc-500 dark:text-zinc-400">
                        1RM est. ~{est1rm} kg
                      </span>
                    ) : null;
                  })()}
                  {allDone && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Concluído
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Finish Workout Footer */}
      <div className="space-y-3 rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-zinc-800/90 dark:bg-zinc-900/75">
        <div>
          <label
            htmlFor="workout-notes"
            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Observações do treino (opcional)
          </label>
          <input
            id="workout-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: joelho 0/10, abdutora leve e controlada"
            className="mt-1.5 w-full rounded-xl border border-zinc-200/90 bg-zinc-50/70 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
        <button
          type="button"
          disabled={progress.done === 0}
          onClick={handleFinishWorkout}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-800 disabled:opacity-45 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          <Dumbbell className="h-4 w-4" />
          Finalizar e salvar treino ({progress.done}/{progress.total} séries)
        </button>
      </div>

      {guideTarget && (
        <ExerciseGuideModal
          exercise={guideTarget.exercise}
          onClose={() => setGuideTarget(null)}
          onSwapExercise={(newId) =>
            onSwapSlotExercise(activeTemplate.id, guideTarget.slotId, newId)
          }
        />
      )}

      {completedSummary && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="summary-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCompletedSummary(null);
          }}
        >
          <div className="animate-modal-in w-full max-w-md rounded-t-2xl border border-zinc-200/80 bg-white p-6 shadow-xl sm:rounded-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-200/80 pb-4 dark:border-zinc-800">
              <div>
                <h2
                  id="summary-modal-title"
                  className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
                >
                  Treino concluído
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {completedSummary.templateName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletedSummary(null)}
                aria-label="Fechar resumo do treino"
                className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/50">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Séries</div>
                <div className="font-mono-num mt-0.5 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  {completedSummary.totalSets}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/50">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Volume</div>
                <div className="font-mono-num mt-0.5 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  {completedSummary.totalVolumeKg} kg
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/50">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Duração</div>
                <div className="font-mono-num mt-0.5 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  {completedSummary.durationMin} min
                </div>
              </div>
            </div>

            {completedSummary.prs.length > 0 && (
              <div className="mt-4 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                  <Trophy className="h-3.5 w-3.5" />
                  Novos recordes de carga
                </div>
                <ul className="mt-2 space-y-1 text-xs text-emerald-950 dark:text-emerald-200">
                  {completedSummary.prs.map((pr) => (
                    <li key={pr.name} className="font-mono-num flex items-center justify-between gap-2">
                      <span className="font-sans">{pr.name}</span>
                      <span className="font-semibold">
                        {pr.weightKg} kg (+{Number((pr.weightKg - pr.previousKg).toFixed(1))} kg)
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {completedSummary.nextTemplateName && (
              <p className="mt-4 text-xs text-zinc-600 dark:text-zinc-400">
                Próximo na fila: <span className="font-medium text-zinc-900 dark:text-zinc-100">{completedSummary.nextTemplateName}</span>
              </p>
            )}

            <button
              type="button"
              onClick={() => setCompletedSummary(null)}
              className="mt-5 w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Continuar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
