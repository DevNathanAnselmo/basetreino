import { getExerciseById } from '../data/exercises.ts';
import type { CompletedWorkoutSession, MuscleGroupId } from '../types.ts';

export const ALL_MUSCLE_GROUPS: MuscleGroupId[] = [
  'quadriceps',
  'posteriores',
  'gluteos',
  'panturrilha',
  'core',
  'peito',
  'costas',
  'ombros',
  'bracos',
];

/**
 * Meia-vida de recuperação em horas por grupo muscular (inspirado no modelo de
 * fadiga/recuperação do openGym, calibrado para treino + corrida).
 */
export const MUSCLE_HALF_LIFE_HOURS: Record<MuscleGroupId, number> = {
  quadriceps: 36,
  posteriores: 36,
  gluteos: 34,
  panturrilha: 24,
  core: 22,
  peito: 32,
  costas: 32,
  ombros: 28,
  bracos: 22,
};

const FATIGUE_SETS_PER_UNIT = 7.5;
const MAX_SETS_PER_SESSION_MUSCLE = 10;
const SCAN_WINDOW_MS = 14 * 24 * 3600_000;

export type RecoveryStatus = 'recuperado' | 'moderado' | 'fadigado';

export interface MuscleRecoveryInfo {
  muscle: MuscleGroupId;
  recoveryPct: number;
  fatigueLoad: number;
  status: RecoveryStatus;
  lastTrainedIso: string | null;
}

function getSessionTimestampMs(session: CompletedWorkoutSession): number {
  const completedMs = Date.parse(session.completedAt || '');
  if (Number.isFinite(completedMs)) return completedMs;
  const dateMs = Date.parse(`${session.dateIso}T12:00:00`);
  return Number.isFinite(dateMs) ? dateMs : 0;
}

function rirMultiplier(rir?: number): number {
  if (rir === undefined) return 1.0;
  if (rir <= 1) return 1.15;
  if (rir === 2) return 1.0;
  return 0.78;
}

/**
 * Calcula o nível de recuperação (0–100%) para cada grupo muscular com base no
 * histórico recente (últimos 14 dias), considerando séries completadas, RIR e meia-vida.
 */
export function computeMuscleRecovery(
  history: CompletedWorkoutSession[],
  nowMs: number = Date.now()
): Record<MuscleGroupId, MuscleRecoveryInfo> {
  const fatigueByMuscle = Object.fromEntries(
    ALL_MUSCLE_GROUPS.map((m) => [m, 0])
  ) as Record<MuscleGroupId, number>;

  const lastTrainedByMuscle = Object.fromEntries(
    ALL_MUSCLE_GROUPS.map((m) => [m, null])
  ) as Record<MuscleGroupId, string | null>;

  for (const session of history) {
    const ts = getSessionTimestampMs(session);
    if (!ts) continue;
    const elapsedMs = Math.max(0, nowMs - ts);
    if (elapsedMs > SCAN_WINDOW_MS) continue;
    const elapsedHours = elapsedMs / 3600_000;

    // Acumula estímulo na sessão por músculo com teto anti-junk-volume
    const sessionStimulus = Object.fromEntries(
      ALL_MUSCLE_GROUPS.map((m) => [m, 0])
    ) as Record<MuscleGroupId, number>;

    for (const loggedEx of session.exercises) {
      const info = getExerciseById(loggedEx.exerciseId);
      if (!info) continue;

      const completedSets = loggedEx.sets.filter((s) => s.completed);
      if (completedSets.length === 0) continue;

      const avgMult =
        completedSets.reduce((acc, s) => acc + rirMultiplier(s.rir), 0) / completedSets.length;
      const effectiveSets = completedSets.length * avgMult;

      for (const m of info.primaryMuscles) {
        sessionStimulus[m] += effectiveSets;
      }
      for (const m of info.secondaryMuscles) {
        if (!info.primaryMuscles.includes(m)) {
          sessionStimulus[m] += effectiveSets * 0.4;
        }
      }
    }

    for (const m of ALL_MUSCLE_GROUPS) {
      const stim = Math.min(MAX_SETS_PER_SESSION_MUSCLE, sessionStimulus[m]);
      if (stim <= 0) continue;

      if (!lastTrainedByMuscle[m] || session.dateIso > (lastTrainedByMuscle[m] || '')) {
        lastTrainedByMuscle[m] = session.dateIso;
      }

      const halfLife = MUSCLE_HALF_LIFE_HOURS[m];
      const decay = Math.pow(0.5, elapsedHours / halfLife);
      fatigueByMuscle[m] += (stim / FATIGUE_SETS_PER_UNIT) * decay;
    }
  }

  const out = {} as Record<MuscleGroupId, MuscleRecoveryInfo>;
  for (const m of ALL_MUSCLE_GROUPS) {
    const load = Math.round(fatigueByMuscle[m] * 100) / 100;
    const recoveryPct = Math.max(5, Math.min(100, Math.round((1 - Math.min(1, load * 0.72)) * 100)));
    const status: RecoveryStatus =
      recoveryPct >= 75 ? 'recuperado' : recoveryPct >= 45 ? 'moderado' : 'fadigado';
    out[m] = {
      muscle: m,
      recoveryPct,
      fatigueLoad: load,
      status,
      lastTrainedIso: lastTrainedByMuscle[m],
    };
  }

  return out;
}
