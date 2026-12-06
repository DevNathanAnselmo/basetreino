import type { CompletedWorkoutSession, LoggedSet } from '../types.ts';

export const REP_CAP_FOR_1RM = 15;

/**
 * Estima 1RM usando fórmula de Epley (padrão clássico para 1–15 reps),
 * arredondado para múltiplos de 0.5 kg.
 */
export function estimate1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(reps) || reps <= 0) {
    return 0;
  }
  const effectiveReps = Math.min(REP_CAP_FOR_1RM, Math.round(reps));
  if (effectiveReps <= 1) return Math.round(weightKg * 2) / 2;
  const raw = weightKg * (1 + effectiveReps / 30);
  return Math.round(raw * 2) / 2;
}

export interface Estimated1RMPoint {
  dateIso: string;
  best1RMKg: number;
  maxWeightKg: number;
  bestReps: number;
}

/**
 * Retorna a evolução cronológica do 1RM estimado de um exercício.
 */
export function getBest1RMSeries(
  exerciseId: string,
  history: CompletedWorkoutSession[]
): { points: Estimated1RMPoint[]; best1RMKg: number } {
  const chronological = [...history].reverse();
  const points: Estimated1RMPoint[] = [];
  let best1RMKg = 0;

  for (const session of chronological) {
    const ex = session.exercises.find((e) => e.exerciseId === exerciseId);
    if (!ex) continue;
    const done = ex.sets.filter((s) => s.completed && s.weightKg > 0 && s.reps > 0);
    if (done.length === 0) continue;

    let sessionBest1RM = 0;
    let maxWeightKg = 0;
    let bestReps = 0;
    for (const s of done) {
      const est = estimate1RM(s.weightKg, s.reps);
      if (est > sessionBest1RM) sessionBest1RM = est;
      if (s.weightKg > maxWeightKg || (s.weightKg === maxWeightKg && s.reps > bestReps)) {
        maxWeightKg = s.weightKg;
        bestReps = s.reps;
      }
    }

    if (sessionBest1RM > best1RMKg) best1RMKg = sessionBest1RM;
    points.push({
      dateIso: session.dateIso,
      best1RMKg: sessionBest1RM,
      maxWeightKg,
      bestReps,
    });
  }

  return { points: points.slice(-12), best1RMKg };
}

export interface UnilateralAsymmetrySummary {
  hasComparison: boolean;
  hasAsymmetry: boolean;
  weakerSide: 'E' | 'D' | null;
  message: string | null;
}

/**
 * Detecta diferença relevante entre lado esquerdo (left*) e direito/referência (weightKg/reps)
 * em exercícios unilaterais.
 */
export function checkUnilateralAsymmetry(sets: LoggedSet[]): UnilateralAsymmetrySummary {
  const compared = sets.filter(
    (s) => s.completed && s.leftReps !== undefined && s.leftWeightKg !== undefined
  );
  if (compared.length === 0) {
    return { hasComparison: false, hasAsymmetry: false, weakerSide: null, message: null };
  }

  let leftVol = 0;
  let rightVol = 0;
  let maxRepDiff = 0;

  for (const s of compared) {
    const lw = s.leftWeightKg ?? s.weightKg;
    const lr = s.leftReps ?? s.reps;
    leftVol += Math.max(lw, 1) * lr;
    rightVol += Math.max(s.weightKg, 1) * s.reps;
    maxRepDiff = Math.max(maxRepDiff, Math.abs(lr - s.reps));
  }

  const maxVol = Math.max(leftVol, rightVol, 1);
  const diffPct = Math.abs(leftVol - rightVol) / maxVol;
  if (diffPct < 0.12 && maxRepDiff < 2) {
    return { hasComparison: true, hasAsymmetry: false, weakerSide: null, message: null };
  }

  const weakerSide = leftVol < rightVol ? 'E' : 'D';
  const pctLabel = Math.round(diffPct * 100);
  return {
    hasComparison: true,
    hasAsymmetry: true,
    weakerSide,
    message:
      weakerSide === 'E'
        ? `Assimetria detectada (${pctLabel}%): comece pela perna/braço esquerdo e iguale as reps na direita.`
        : `Assimetria detectada (${pctLabel}%): comece pela perna/braço direito e iguale as reps na esquerda.`,
  };
}

const STANDARD_PLATES_KG = [20, 15, 10, 5, 2.5, 1.25] as const;

/**
 * Calcula anilhas por lado para barras ou máquinas de anilha (ex.: Leg Press 45 / barra 20 kg).
 */
export function calculatePlatesPerSide(
  totalWeightKg: number,
  barWeightKg = 0
): { perSideKg: number; plates: Array<{ kg: number; count: number }>; remainderKg: number } {
  const net = Math.max(0, totalWeightKg - Math.max(0, barWeightKg));
  const perSideKg = Math.round((net / 2) * 100) / 100;
  let rem = perSideKg;
  const plates: Array<{ kg: number; count: number }> = [];

  for (const size of STANDARD_PLATES_KG) {
    const count = Math.floor((rem + 1e-6) / size);
    if (count > 0) {
      plates.push({ kg: size, count });
      rem = Math.round((rem - count * size) * 100) / 100;
    }
  }

  return { perSideKg, plates, remainderKg: rem };
}
