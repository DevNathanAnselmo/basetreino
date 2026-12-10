import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, getExerciseById } from '../src/data/exercises.ts';
import { EXERCISE_SPECS_3D } from '../src/data/exerciseSpecs3D.ts';
import { EXERCISE_VIDEOS } from '../src/data/exerciseVideos.ts';
import { mergeAppStates, mergeWorkoutDrafts, parseAndValidateAppState } from '../src/lib/backupSchema.ts';
import { computeMuscleRecovery } from '../src/lib/recovery.ts';
import {
  calculatePlatesPerSide,
  checkUnilateralAsymmetry,
  estimate1RM,
} from '../src/lib/strengthMetrics.ts';
import {
  generateWorkoutPlan,
  getRecommendedTemplateIdForDate,
  getSuggestedNextLoad,
} from '../src/lib/workoutGenerator.ts';

test('exercise library has complete beginner cues, 3D anatomical specs, and valid substitutes', () => {
  assert.equal(EXERCISES.length, 33);
  let videoCount = 0;
  for (const ex of EXERCISES) {
    assert.ok(EXERCISE_SPECS_3D[ex.id], `${ex.id} missing 3D anatomical spec`);
    if (EXERCISE_VIDEOS[ex.id]?.videoId) videoCount += 1;
    assert.ok(ex.setup.length >= 1, `${ex.id} missing setup`);
    assert.ok(ex.steps.length >= 2, `${ex.id} missing steps`);
    assert.ok(ex.mistakes.length >= 1, `${ex.id} missing mistakes`);
    assert.ok(ex.runnerBenefit.length > 10, `${ex.id} missing runnerBenefit`);
    for (const subId of ex.substitutes) {
      assert.ok(getExerciseById(subId), `${ex.id} has invalid substitute ${subId}`);
    }
  }
  assert.ok(videoCount >= 27);
});

test('generateWorkoutPlan builds Full Body A/B/C 3x, 2x, 4x splits and adapts for dumbbells_only', () => {
  const twoDays = generateWorkoutPlan({
    daysPerWeek: 2,
    sessionMinutes: 45,
    goal: 'running_support',
    kneeProtection: true,
    equipmentAccess: 'full_gym',
  });
  assert.equal(twoDays.length, 2);

  const threeDays = generateWorkoutPlan({
    daysPerWeek: 3,
    sessionMinutes: 45,
    goal: 'running_support',
    kneeProtection: true,
    equipmentAccess: 'full_gym',
  });
  assert.equal(threeDays.length, 3);
  assert.ok(threeDays[0].exercises.some((s) => s.exerciseId === 'leg-press-unilateral'));
  assert.ok(threeDays[0].exercises.some((s) => s.exerciseId === 'panturrilha-pe'));
  assert.ok(threeDays[0].exercises.some((s) => s.exerciseId === 'stiff-unilateral'));
  assert.ok(threeDays[1].exercises.some((s) => s.exerciseId === 'cadeira-flexora-unilateral'));
  assert.ok(threeDays[1].exercises.some((s) => s.exerciseId === 'prancha-isometrica'));
  assert.ok(threeDays[2].exercises.some((s) => s.exerciseId === 'cadeira-flexora-unilateral'));
  assert.ok(threeDays[2].exercises.some((s) => s.exerciseId === 'puxada-triangulo'));
  assert.ok(threeDays[2].exercises.some((s) => s.exerciseId === 'supino-maquina'));

  const fourDaysDb = generateWorkoutPlan({
    daysPerWeek: 4,
    sessionMinutes: 35,
    goal: 'balanced',
    kneeProtection: false,
    equipmentAccess: 'dumbbells_only',
  });
  assert.equal(fourDaysDb.length, 4);
  for (const tpl of fourDaysDb) {
    for (const slot of tpl.exercises) {
      assert.equal(slot.sets, 2);
      const ex = getExerciseById(slot.exerciseId);
      assert.ok(ex && (ex.equipment === 'halteres' || ex.equipment === 'peso_corporal'));
    }
  }
});

test('getSuggestedNextLoad suggests +2.5 kg when previous session hit rep ceiling easily', () => {
  const history = [
    {
      exercises: [
        {
          exerciseId: 'supino-maquina',
          easyFinish: true,
          sets: [
            { weightKg: 30, reps: 12, completed: true },
            { weightKg: 30, reps: 12, completed: true },
            { weightKg: 30, reps: 12, completed: true },
          ],
        },
      ],
    },
  ];
  const res = getSuggestedNextLoad('supino-maquina', history);
  assert.equal(res.lastWeightKg, 30);
  assert.equal(res.suggestIncrease, true);
  assert.equal(res.suggestedWeightKg, 32.5);
});

test('strengthMetrics calculates Epley 1RM, unilateral asymmetry, and plate breakdown', () => {
  assert.equal(estimate1RM(60, 10), 80);
  assert.equal(estimate1RM(50, 1), 50);

  const asym = checkUnilateralAsymmetry([
    { setNumber: 1, weightKg: 30, reps: 12, completed: true, leftWeightKg: 30, leftReps: 9 },
    { setNumber: 2, weightKg: 30, reps: 12, completed: true, leftWeightKg: 30, leftReps: 9 },
  ]);
  assert.equal(asym.hasAsymmetry, true);
  assert.equal(asym.weakerSide, 'E');

  const plates = calculatePlatesPerSide(60, 20);
  assert.equal(plates.perSideKg, 20);
  assert.deepEqual(plates.plates, [{ kg: 20, count: 1 }]);
});

test('computeMuscleRecovery scores recently trained muscles lower than rested muscles', () => {
  const now = Date.parse('2026-12-06T18:00:00Z');
  const recentSession = {
    id: 's1',
    templateId: 'treino-a',
    templateName: 'Treino A',
    dateIso: '2026-12-06',
    completedAt: '2026-12-06T12:00:00Z',
    durationSec: 2400,
    totalVolumeKg: 1800,
    totalSets: 6,
    exercises: [
      {
        exerciseId: 'leg-press-unilateral',
        exerciseName: 'Leg Press Unilateral',
        sets: [
          { setNumber: 1, weightKg: 40, reps: 12, completed: true, rir: 1 },
          { setNumber: 2, weightKg: 40, reps: 12, completed: true, rir: 1 },
          { setNumber: 3, weightKg: 40, reps: 12, completed: true, rir: 1 },
          { setNumber: 4, weightKg: 40, reps: 12, completed: true, rir: 1 },
        ],
      },
    ],
  };

  const rec = computeMuscleRecovery([recentSession], now);
  assert.ok(rec.quadriceps.recoveryPct < 75);
  assert.equal(rec.peito.recoveryPct, 100);
});

test('backupSchema validates JSON strictly and mergeAppStates preserves sessions from both devices', () => {
  assert.throws(() => parseAndValidateAppState('{"templates": []}'));

  const baseTemplates = generateWorkoutPlan({
    daysPerWeek: 3,
    sessionMinutes: 45,
    goal: 'running_support',
    kneeProtection: true,
    equipmentAccess: 'full_gym',
  });
  const s1 = {
    id: 'sess-pc',
    templateId: 'treino-a',
    templateName: 'Treino A',
    dateIso: '2026-12-05',
    completedAt: '2026-12-05T10:00:00Z',
    durationSec: 1800,
    totalVolumeKg: 1000,
    totalSets: 3,
    exercises: [],
  };
  const s2 = {
    id: 'sess-phone',
    templateId: 'treino-b',
    templateName: 'Treino B',
    dateIso: '2026-12-06',
    completedAt: '2026-12-06T10:00:00Z',
    durationSec: 1900,
    totalVolumeKg: 1100,
    totalSets: 3,
    exercises: [],
  };

  const merged = mergeAppStates(
    {
      preferences: { daysPerWeek: 3, sessionMinutes: 45, goal: 'running_support', kneeProtection: true, equipmentAccess: 'full_gym' },
      templates: baseTemplates,
      history: [s1],
      activeTemplateId: 'treino-a',
      lastWeights: {
        'supino-maquina': { weightKg: 42.5, reps: 10, updatedAt: 300 },
        'cadeira-abdutora': { weightKg: 25, reps: 15, updatedAt: 100 },
      },
      updatedAt: 100,
    },
    {
      preferences: { daysPerWeek: 3, sessionMinutes: 45, goal: 'running_support', kneeProtection: true, equipmentAccess: 'full_gym' },
      templates: baseTemplates,
      history: [s2],
      activeTemplateId: 'treino-b',
      lastWeights: {
        'cadeira-abdutora': { weightKg: 35, reps: 15, updatedAt: 250 },
      },
      updatedAt: 200,
    }
  );
  assert.equal(merged.history.length, 2);

  const legacyTemplates = baseTemplates.map((t) => {
    if (t.id === 'treino-a') {
      return {
        ...t,
        exercises: t.exercises.map((slot) =>
          slot.slotId === 'a-3-stiff-unilateral'
            ? { ...slot, slotId: 'a-3-cadeira-abdutora', exerciseId: 'cadeira-abdutora' }
            : slot
        ),
      };
    }
    if (t.id === 'treino-b') {
      return {
        ...t,
        exercises: t.exercises.map((slot) =>
          slot.slotId === 'b-7-prancha-isometrica'
            ? { ...slot, slotId: 'b-7-abdominal-maquina', exerciseId: 'abdominal-maquina' }
            : slot
        ),
      };
    }
    if (t.id === 'treino-c') {
      return {
        ...t,
        exercises: t.exercises.map((slot) =>
          slot.slotId === 'c-3-puxada-triangulo'
            ? { ...slot, slotId: 'c-3-remada-baixa', exerciseId: 'remada-baixa' }
            : slot
        ),
      };
    }
    return t;
  });
  const migratedMerge = mergeAppStates(
    {
      preferences: { daysPerWeek: 3, sessionMinutes: 45, goal: 'running_support', kneeProtection: true, equipmentAccess: 'full_gym' },
      templates: legacyTemplates,
      history: [],
      activeTemplateId: 'treino-b',
      updatedAt: 500,
    },
    {
      preferences: { daysPerWeek: 3, sessionMinutes: 45, goal: 'running_support', kneeProtection: true, equipmentAccess: 'full_gym' },
      templates: legacyTemplates,
      history: [],
      activeTemplateId: 'treino-b',
      updatedAt: 400,
    }
  );
  const mergedA = migratedMerge.templates.find((t) => t.id === 'treino-a');
  assert.ok(mergedA?.exercises.some((s) => s.exerciseId === 'stiff-unilateral'));
  assert.ok(!mergedA?.exercises.some((s) => s.exerciseId === 'cadeira-abdutora'));
  const mergedB = migratedMerge.templates.find((t) => t.id === 'treino-b');
  assert.ok(mergedB?.exercises.some((s) => s.exerciseId === 'prancha-isometrica'));
  assert.ok(!mergedB?.exercises.some((s) => s.exerciseId === 'abdominal-maquina'));
  const mergedC = migratedMerge.templates.find((t) => t.id === 'treino-c');
  assert.ok(mergedC?.exercises.some((s) => s.exerciseId === 'puxada-triangulo'));
  assert.ok(!mergedC?.exercises.some((s) => s.exerciseId === 'remada-baixa'));
  assert.equal(merged.history[0].id, 'sess-phone');
  assert.equal(merged.lastWeights?.['supino-maquina']?.weightKg, 42.5);
  assert.equal(merged.lastWeights?.['cadeira-abdutora']?.weightKg, 35);

  const mergedDraft = mergeWorkoutDrafts(
    {
      templateId: 'treino-a',
      logsBySlot: {
        'a-1-leg-press-unilateral': {
          easyFinish: false,
          sets: [
            { setNumber: 1, weightKg: 30, reps: 10, completed: true },
            { setNumber: 2, weightKg: 30, reps: 10, completed: true },
            { setNumber: 3, weightKg: 30, reps: 10, completed: true },
          ],
        },
      },
      notes: '',
      elapsedSec: 420,
      updatedAt: 100,
    },
    {
      templateId: 'treino-a',
      logsBySlot: {
        'a-1-leg-press-unilateral': {
          easyFinish: false,
          sets: [
            { setNumber: 1, weightKg: 30, reps: 10, completed: true },
            { setNumber: 2, weightKg: 30, reps: 10, completed: true },
            { setNumber: 3, weightKg: 30, reps: 10, completed: false },
          ],
        },
      },
      notes: '',
      elapsedSec: 400,
      updatedAt: 200,
    }
  );
  assert.equal(mergedDraft?.logsBySlot['a-1-leg-press-unilateral'].sets[2].completed, true);
});

test('getRecommendedTemplateIdForDate opens the matching workout for each weekday', () => {
  const templates = generateWorkoutPlan({
    daysPerWeek: 3,
    sessionMinutes: 45,
    goal: 'running_support',
    kneeProtection: true,
    equipmentAccess: 'full_gym',
  });

  // 2026-12-06 = Domingo, 07 = Segunda, 08 = Terça, 09 = Quarta, 10 = Quinta, 11 = Sexta, 12 = Sábado
  assert.equal(getRecommendedTemplateIdForDate(templates, new Date(2026, 11, 6, 12)), 'treino-a');
  assert.equal(getRecommendedTemplateIdForDate(templates, new Date(2026, 11, 7, 12)), 'treino-a');
  assert.equal(getRecommendedTemplateIdForDate(templates, new Date(2026, 11, 8, 12)), 'treino-b');
  assert.equal(getRecommendedTemplateIdForDate(templates, new Date(2026, 11, 9, 12)), 'treino-b');
  assert.equal(getRecommendedTemplateIdForDate(templates, new Date(2026, 11, 10, 12)), 'treino-c');
  assert.equal(getRecommendedTemplateIdForDate(templates, new Date(2026, 11, 11, 12)), 'treino-c');
  assert.equal(getRecommendedTemplateIdForDate(templates, new Date(2026, 11, 12, 12)), 'treino-a');
});
