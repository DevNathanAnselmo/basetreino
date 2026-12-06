import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, getExerciseById } from '../src/data/exercises.ts';
import { EXERCISE_SPECS_3D } from '../src/data/exerciseSpecs3D.ts';
import { EXERCISE_VIDEOS } from '../src/data/exerciseVideos.ts';
import { generateWorkoutPlan, getSuggestedNextLoad } from '../src/lib/workoutGenerator.ts';

test('exercise library has complete beginner cues, 3D anatomical specs, and valid substitutes', () => {
  assert.equal(EXERCISES.length, 27);
  for (const ex of EXERCISES) {
    assert.ok(EXERCISE_SPECS_3D[ex.id], `${ex.id} missing 3D anatomical spec`);
    assert.ok(EXERCISE_VIDEOS[ex.id]?.videoId, `${ex.id} missing Brazilian YouTube video`);
    assert.ok(ex.setup.length >= 1, `${ex.id} missing setup`);
    assert.ok(ex.steps.length >= 2, `${ex.id} missing steps`);
    assert.ok(ex.mistakes.length >= 1, `${ex.id} missing mistakes`);
    assert.ok(ex.runnerBenefit.length > 10, `${ex.id} missing runnerBenefit`);
    for (const subId of ex.substitutes) {
      assert.ok(getExerciseById(subId), `${ex.id} has invalid substitute ${subId}`);
    }
  }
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
  assert.ok(threeDays[0].exercises.some((s) => s.exerciseId === 'cadeira-abdutora'));
  assert.ok(threeDays[1].exercises.some((s) => s.exerciseId === 'cadeira-flexora-unilateral'));
  assert.ok(threeDays[1].exercises.some((s) => s.exerciseId === 'abdominal-maquina'));
  assert.ok(threeDays[2].exercises.some((s) => s.exerciseId === 'cadeira-flexora-unilateral'));
  assert.ok(threeDays[2].exercises.some((s) => s.exerciseId === 'remada-baixa'));
  assert.ok(threeDays[2].exercises.some((s) => s.exerciseId === 'crucifixo-inverso-maquina'));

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
