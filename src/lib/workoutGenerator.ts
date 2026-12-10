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
    'puxada-frontal': 'remada-serrote',
    'puxada-triangulo': 'remada-serrote',
    'remada-baixa': 'remada-serrote',
    'cadeira-extensora': 'agachamento',
    'triceps-corda': 'supino-chao-halteres',
    'cadeira-abdutora': 'elevacao-pelvica',
    'leg-press-unilateral': 'agachamento',
    'cadeira-flexora-unilateral': 'stiff-unilateral',
    'elevacao-pelvica-maquina': 'elevacao-pelvica',
    'abdominal-maquina': 'prancha-isometrica',
    'crucifixo-inverso-maquina': 'crucifixo-inverso',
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

  const treinoA: WorkoutTemplate = {
    id: 'treino-a',
    name: 'Treino A · Segunda (Perna Unilateral + Superiores Base)',
    subtitle: 'Leg Press Unilateral, Panturrilha Unilateral, Stiff Unilateral, Supino, Puxada e Desenvolvimento.',
    estimatedMinutes: prefs.sessionMinutes,
    exercises: [
      makeSlot('a', 1, pick('leg-press-unilateral'), 'Cada perna: comece pela mais fraca e iguale as reps na mais forte.', setsOverride),
      makeSlot('a', 2, pick('panturrilha-pe'), 'No próprio Leg Press (cada perna): comece pela mais fraca e iguale.', setsOverride),
      makeSlot('a', 3, pick('stiff-unilateral'), 'Cada perna: comece pela mais fraca e iguale; ativa glúteo médio e posterior.', setsOverride),
      makeSlot('a', 4, pick('supino-maquina'), 'Empurrar horizontal guiado para peito e tríceps.', setsOverride),
      makeSlot('a', 5, pick('puxada-frontal'), 'Fortalece dorsais e melhora postura torácica.', setsOverride),
      ...(!compact ? [makeSlot('a', 6, pick('desenvolvimento-halteres'), 'Ombros fortes com coluna apoiada no banco.')] : []),
    ],
  };

  const treinoB: WorkoutTemplate = {
    id: 'treino-b',
    name: 'Treino B · Quarta (Quadril Leve + Remada/Ombro + Core)',
    subtitle: 'Carga leve/moderada nas pernas para chegar inteiro no gol de quinta-feira.',
    estimatedMinutes: prefs.sessionMinutes,
    exercises: [
      makeSlot('b', 1, pick('cadeira-abdutora'), 'Carga leve/moderada para ativar glúteo médio sem fadigar.', {
        sets: compact ? 2 : 3,
        repMin: 15,
        repMax: 15,
      }),
      makeSlot('b', 2, pick('cadeira-flexora-unilateral'), 'Cada perna (carga moderada): comece pela mais fraca e iguale.', {
        sets: 2,
        repMin: 12,
        repMax: 12,
      }),
      makeSlot('b', 3, pick('panturrilha-pe'), 'Cada perna (Leg Press ou degrau): comece pela mais fraca e iguale.', setsOverride),
      makeSlot('b', 4, pick('remada-baixa'), 'Puxada horizontal para escápulas e postura ereta.', setsOverride),
      makeSlot('b', 5, pick('supino-inclinado-halteres'), 'Peitoral superior discreto no banco inclinado.', setsOverride),
      makeSlot('b', 6, pick('elevacao-lateral'), 'Fortalece ombro lateral com carga leve e simetria.', setsOverride),
      ...(!compact ? [makeSlot('b', 7, pick('prancha-isometrica'), 'Core estável sem forçar pescoço ou lombar.')] : []),
    ],
  };

  const treinoC: WorkoutTemplate = {
    id: 'treino-c',
    name: 'Treino C · Sexta (Pós-Futebol: Perna Unilateral & Braços)',
    subtitle: 'Passada, Cadeira Flexora Unilateral, Puxada Triângulo, Supino Máquina, Tríceps e Bíceps.',
    estimatedMinutes: prefs.sessionMinutes,
    exercises: [
      makeSlot('c', 1, pick('passada-estatica'), 'Cada perna: comece pela mais fraca e iguale as reps na mais forte.', setsOverride),
      makeSlot('c', 2, pick('cadeira-flexora-unilateral'), 'Cada perna na máquina: comece pela mais fraca e iguale.', {
        sets: compact ? 2 : 3,
        repMin: 10,
        repMax: 12,
        restSec: 60,
      }),
      makeSlot('c', 3, pick('puxada-triangulo'), 'Puxada fechada na polia alta para variar da remada de quarta.', {
        sets: compact ? 2 : 3,
        repMin: 10,
        repMax: 12,
        restSec: 60,
      }),
      makeSlot('c', 4, pick('supino-maquina'), 'Empurrar horizontal guiado para equilibrar com a remada.', setsOverride),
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

/**
 * Atualiza automaticamente slots legados de planos padrão salvos no aparelho/nuvem
 * sem sobrescrever outras personalizações manuais do usuário.
 */
export function migrateLegacyTemplates(templates: WorkoutTemplate[]): WorkoutTemplate[] {
  let changed = false;
  const oldTreinoASubtitle =
    'Leg Press Unilateral, Panturrilha Unilateral, Abdutora, Supino, Puxada e Desenvolvimento.';
  const newTreinoASubtitle =
    'Leg Press Unilateral, Panturrilha Unilateral, Stiff Unilateral, Supino, Puxada e Desenvolvimento.';

  const next = templates.map((tpl) => {
    if (tpl.id === 'treino-a') {
      let slotChanged = false;
      const exercises = tpl.exercises.map((slot) => {
        if (slot.slotId === 'a-3-cadeira-abdutora') {
          slotChanged = true;
          return makeSlot(
            'a',
            3,
            'stiff-unilateral',
            'Cada perna: comece pela mais fraca e iguale; ativa glúteo médio e posterior.'
          );
        }
        return slot;
      });
      if (!slotChanged) return tpl;
      changed = true;
      return {
        ...tpl,
        subtitle: tpl.subtitle === oldTreinoASubtitle ? newTreinoASubtitle : tpl.subtitle,
        exercises,
      };
    }

    if (tpl.id === 'treino-b') {
      let slotChanged = false;
      const exercises = tpl.exercises.map((slot) => {
        if (slot.slotId === 'b-7-abdominal-maquina') {
          slotChanged = true;
          return makeSlot('b', 7, 'prancha-isometrica', 'Core estável sem forçar pescoço ou lombar.');
        }
        return slot;
      });
      if (!slotChanged) return tpl;
      changed = true;
      return { ...tpl, exercises };
    }

    if (tpl.id === 'treino-c') {
      let slotChanged = false;
      const oldTreinoCSubtitle =
        'Passada, Cadeira Flexora Unilateral, Remada Baixa, Supino Máquina, Tríceps e Bíceps.';
      const newTreinoCSubtitle =
        'Passada, Cadeira Flexora Unilateral, Puxada Triângulo, Supino Máquina, Tríceps e Bíceps.';
      const exercises = tpl.exercises.map((slot) => {
        if (slot.slotId === 'c-3-remada-baixa') {
          slotChanged = true;
          return makeSlot(
            'c',
            3,
            'puxada-triangulo',
            'Puxada fechada na polia alta para variar da remada de quarta.',
            {
              sets: slot.sets,
              repMin: 10,
              repMax: 12,
              restSec: 60,
            }
          );
        }
        return slot;
      });
      if (!slotChanged) return tpl;
      changed = true;
      return {
        ...tpl,
        subtitle: tpl.subtitle === oldTreinoCSubtitle ? newTreinoCSubtitle : tpl.subtitle,
        exercises,
      };
    }

    return tpl;
  });
  return changed ? next : templates;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Seleciona automaticamente o treino recomendado para o dia da semana:
 * - Seg (1), Sab (6), Dom (0) -> Treino A
 * - Ter (2), Qua (3) -> Treino B
 * - Qui (4), Sex (5) -> Treino C
 * (com adaptação proporcional para planos 2x ou 4x)
 */
export function getRecommendedTemplateIdForDate(
  templates: WorkoutTemplate[],
  date: Date = new Date()
): string {
  if (templates.length === 0) return 'treino-a';
  if (templates.length === 1) return templates[0].id;

  const pickByIdOrIndex = (id: string, index: number) =>
    templates.find((t) => t.id === id)?.id ||
    templates[Math.min(index, templates.length - 1)].id;

  const day = date.getDay();

  if (templates.length === 2) {
    return day >= 3 && day <= 5
      ? pickByIdOrIndex('treino-b', 1)
      : pickByIdOrIndex('treino-a', 0);
  }

  if (templates.length >= 4) {
    if (day === 2 || day === 3) return pickByIdOrIndex('treino-b', 1);
    if (day === 4 || day === 5) return pickByIdOrIndex('treino-c', 2);
    if (day === 6) return pickByIdOrIndex('treino-d', 3);
    return pickByIdOrIndex('treino-a', 0);
  }

  if (day === 2 || day === 3) return pickByIdOrIndex('treino-b', 1);
  if (day === 4 || day === 5) return pickByIdOrIndex('treino-c', 2);
  return pickByIdOrIndex('treino-a', 0);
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
