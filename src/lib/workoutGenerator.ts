import { getExerciseById } from '../data/exercises.ts';
import type { GeneratorPreferences, WorkoutExerciseSlot, WorkoutTemplate } from '../types.ts';

function makeSlot(
  templateKey: string,
  index: number,
  exerciseId: string,
  whyHere?: string,
  override?: Partial<Pick<WorkoutExerciseSlot, 'sets' | 'repMin' | 'repMax' | 'restSec'>>
): WorkoutExerciseSlot {
  const ex = getExerciseById(exerciseId);
  return {
    slotId: `${templateKey}-${index}-${exerciseId}`,
    exerciseId,
    sets: override?.sets ?? ex?.defaultSets ?? 3,
    repMin: override?.repMin ?? ex?.defaultRepMin ?? 10,
    repMax: override?.repMax ?? ex?.defaultRepMax ?? 12,
    restSec: override?.restSec ?? ex?.defaultRestSec ?? 60,
    whyHere: whyHere || ex?.runnerBenefit,
  };
}

function adaptForDumbbellsOnly(exerciseId: string): string {
  const map: Record<string, string> = {
    'supino-maquina': 'supino-chao-halteres',
    'puxada-frontal': 'remada-curvada-halteres',
    'remada-baixa': 'remada-curvada-halteres',
    'cadeira-extensora': 'agachamento',
    'triceps-corda': 'supino-chao-halteres',
  };
  const ex = getExerciseById(exerciseId);
  if (!ex || ex.equipment === 'halteres' || ex.equipment === 'peso_corporal') {
    return exerciseId;
  }
  return map[exerciseId] || exerciseId;
}

export function generateWorkoutPlan(prefs: GeneratorPreferences): WorkoutTemplate[] {
  const isDumbbellOnly = prefs.equipmentAccess === 'dumbbells_only';
  const pick = (id: string) => (isDumbbellOnly ? adaptForDumbbellsOnly(id) : id);
  const compact = prefs.sessionMinutes === 35;
  const setsOverride = compact ? { sets: 2 } : undefined;
  const kneeSafeLegC = prefs.kneeProtection ? 'elevacao-pelvica' : 'cadeira-extensora';

  const treinoA: WorkoutTemplate = {
    id: 'treino-a',
    name: 'Treino A · Full Body Base',
    subtitle: 'Inferior + Superior + Core: agachamento, glúteo, supino, puxada e ombros.',
    estimatedMinutes: prefs.sessionMinutes,
    exercises: [
      makeSlot('a', 1, pick('agachamento'), 'Base de força para pernas com controle de joelho.', setsOverride),
      makeSlot('a', 2, pick('elevacao-pelvica'), 'Ativa glúteo máximo sem sobrecarga patelar.', setsOverride),
      makeSlot('a', 3, pick('supino-maquina'), 'Empurrar horizontal guiado para peito e tríceps.', setsOverride),
      makeSlot('a', 4, pick('puxada-frontal'), 'Fortalece dorsais e melhora postura torácica.', setsOverride),
      makeSlot('a', 5, pick('desenvolvimento-halteres'), 'Ombros fortes com coluna apoiada no banco.', setsOverride),
      ...(!compact ? [makeSlot('a', 6, pick('prancha-isometrica'), 'Estabilidade de quadril e lombar para corrida.')] : []),
    ],
  };

  const treinoB: WorkoutTemplate = {
    id: 'treino-b',
    name: 'Treino B · Full Body Posterior & Remada',
    subtitle: 'Inferior + Superior + Core: posteriores de coxa, panturrilha, remada e estabilidade.',
    estimatedMinutes: prefs.sessionMinutes,
    exercises: [
      makeSlot('b', 1, pick('stiff-halteres'), 'Fortalece posteriores de coxa e glúteos para blindar o joelho.', setsOverride),
      makeSlot('b', 2, pick('panturrilha-pe'), 'Melhora absorção de impacto em tornozelo e panturrilha.', setsOverride),
      makeSlot('b', 3, pick('remada-baixa'), 'Puxada horizontal para escápulas e postura ereta.', setsOverride),
      makeSlot('b', 4, pick('supino-chao-halteres'), 'Peitoral com proteção natural de ombro pelo chão.', setsOverride),
      makeSlot('b', 5, pick('elevacao-lateral'), 'Fortalece ombro lateral com carga leve e simetria.', setsOverride),
      ...(!compact ? [makeSlot('b', 6, pick('dead-bug'), 'Core profundo coordenado sem carga na lombar.')] : []),
    ],
  };

  const treinoC: WorkoutTemplate = {
    id: 'treino-c',
    name: 'Treino C · Full Body Unilateral & Braços',
    subtitle: 'Inferior + Superior + Core: equilíbrio em 1 perna, postura e complemento de braços.',
    estimatedMinutes: prefs.sessionMinutes,
    exercises: [
      makeSlot('c', 1, pick('passada-estatica'), 'Estabilidade unilateral (mesmo padrão da corrida).', setsOverride),
      makeSlot('c', 2, pick(kneeSafeLegC), prefs.kneeProtection ? 'Reforço de glúteo sem estresse patelar.' : 'Quadríceps isolado controlado.', setsOverride),
      makeSlot('c', 3, pick('remada-curvada-halteres'), 'Força de costas e estabilidade da coluna.', setsOverride),
      makeSlot('c', 4, pick('crucifixo-inverso'), 'Posterior de ombro para postura alinhada.', setsOverride),
      makeSlot('c', 5, pick('triceps-corda'), 'Complemento ergonômico para tríceps.', setsOverride),
      ...(!compact ? [makeSlot('c', 6, pick('rosca-martelo'), 'Bíceps e antebraço com pegada neutra confortável.')] : []),
    ],
  };

  if (prefs.daysPerWeek === 2) {
    return [treinoA, treinoB];
  }

  if (prefs.daysPerWeek === 4) {
    const treinoD: WorkoutTemplate = {
      id: 'treino-d',
      name: 'Treino D · Full Body Estabilidade',
      subtitle: 'Sessão extra leve de glúteo, costas, ombros e core.',
      estimatedMinutes: prefs.sessionMinutes,
      exercises: [
        makeSlot('d', 1, pick('elevacao-pelvica'), 'Glúteo forte sem desgaste articular.', setsOverride),
        makeSlot('d', 2, pick('stiff-halteres'), 'Cadeia posterior controlada.', setsOverride),
        makeSlot('d', 3, pick('puxada-frontal'), 'Dorsais e postura.', setsOverride),
        makeSlot('d', 4, pick('supino-chao-halteres'), 'Empurrar seguro.', setsOverride),
        ...(!compact ? [makeSlot('d', 5, pick('prancha-isometrica'), 'Core estável.')] : []),
      ],
    };
    return [treinoA, treinoB, treinoC, treinoD];
  }

  return [treinoA, treinoB, treinoC];
}

export function getSuggestedNextLoad(
  exerciseId: string,
  history: Array<{ exercises: Array<{ exerciseId: string; easyFinish?: boolean; sets: Array<{ weightKg: number; reps: number; completed: boolean }> }> }>
): { lastWeightKg: number | null; lastReps: number | null; suggestIncrease: boolean; suggestedWeightKg: number | null } {
  const ex = getExerciseById(exerciseId);
  for (const session of history) {
    const found = session.exercises.find((e) => e.exerciseId === exerciseId);
    if (!found || found.sets.length === 0) continue;
    const completedSets = found.sets.filter((s) => s.completed);
    if (completedSets.length === 0) continue;
    const maxWeight = Math.max(...completedSets.map((s) => s.weightKg));
    const avgReps = Math.round(
      completedSets.reduce((sum, s) => sum + s.reps, 0) / completedSets.length
    );
    const hitRepCeiling =
      ex &&
      completedSets.length >= ex.defaultSets &&
      completedSets.every((s) => s.reps >= ex.defaultRepMax);
    const suggestIncrease = Boolean(found.easyFinish && hitRepCeiling && maxWeight > 0);
    return {
      lastWeightKg: maxWeight,
      lastReps: avgReps,
      suggestIncrease,
      suggestedWeightKg: suggestIncrease ? maxWeight + 2.5 : maxWeight,
    };
  }
  return {
    lastWeightKg: null,
    lastReps: null,
    suggestIncrease: false,
    suggestedWeightKg: null,
  };
}
