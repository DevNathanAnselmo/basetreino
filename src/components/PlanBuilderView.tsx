import { useEffect, useState } from 'react';
import { EXERCISES, getExerciseById, MUSCLE_GROUP_LABELS } from '../data/exercises';
import { generateWorkoutPlan } from '../lib/workoutGenerator';
import type {
  AppState,
  GeneratorPreferences,
  MuscleGroupId,
  WorkoutExerciseSlot,
  WorkoutTemplate,
} from '../types';
import { ArrowDown, ArrowUp, Plus, Trash2, Wand2 } from 'lucide-react';

interface PlanBuilderViewProps {
  state: AppState;
  onApplyGeneratedPlan: (prefs: GeneratorPreferences, templates: WorkoutTemplate[]) => void;
  onUpdateTemplates: (templates: WorkoutTemplate[]) => void;
}

interface NumericSlotInputProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  fallback: number;
  widthClass?: string;
  onCommit: (next: number) => void;
}

/**
 * Controlled numeric input that lets the user clear or type multi-digit values
 * without clamping mid-keystroke, applying min/max/fallback on blur.
 */
function NumericSlotInput({
  id,
  label,
  value,
  min,
  max,
  step,
  fallback,
  widthClass = 'w-16',
  onCommit,
}: NumericSlotInputProps) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const clampValue = (raw: string) => {
    const parsed = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
  };

  return (
    <div>
      <label htmlFor={id} className="block text-[11px] text-zinc-500 dark:text-zinc-400">
        {label}
      </label>
      <input
        id={id}
        type="number"
        step={step}
        min={min}
        max={max}
        value={draft}
        onChange={(e) => {
          const nextRaw = e.target.value;
          setDraft(nextRaw);
          if (nextRaw.trim() !== '') {
            const parsed = Number(nextRaw);
            if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
              onCommit(Math.round(parsed));
            }
          }
        }}
        onBlur={() => {
          const finalVal = clampValue(draft);
          setDraft(String(finalVal));
          onCommit(finalVal);
        }}
        className={`${widthClass} rounded border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100`}
      />
    </div>
  );
}

export function PlanBuilderView({
  state,
  onApplyGeneratedPlan,
  onUpdateTemplates,
}: PlanBuilderViewProps) {
  const [prefs, setPrefs] = useState<GeneratorPreferences>(state.preferences);
  const [selectedTplId, setSelectedTplId] = useState<string>(
    state.templates[0]?.id || 'treino-a'
  );
  const [addExerciseId, setAddExerciseId] = useState<string>(EXERCISES[0].id);
  const [message, setMessage] = useState<string | null>(null);

  const selectedTemplate =
    state.templates.find((t) => t.id === selectedTplId) || state.templates[0];

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const generated = generateWorkoutPlan(prefs);
    onApplyGeneratedPlan(prefs, generated);
    setSelectedTplId(generated[0]?.id || 'treino-a');
    setMessage('Nova ficha gerada e salva. Você pode ajustar qualquer exercício abaixo.');
  };

  const updateSlot = (slotId: string, patch: Partial<WorkoutExerciseSlot>) => {
    if (!selectedTemplate) return;
    const next = state.templates.map((tpl) => {
      if (tpl.id !== selectedTemplate.id) return tpl;
      return {
        ...tpl,
        exercises: tpl.exercises.map((s) => (s.slotId === slotId ? { ...s, ...patch } : s)),
      };
    });
    onUpdateTemplates(next);
  };

  const removeSlot = (slotId: string) => {
    if (!selectedTemplate) return;
    const next = state.templates.map((tpl) =>
      tpl.id === selectedTemplate.id
        ? { ...tpl, exercises: tpl.exercises.filter((s) => s.slotId !== slotId) }
        : tpl
    );
    onUpdateTemplates(next);
  };

  const addExerciseToSelected = () => {
    if (!selectedTemplate) return;
    const ex = getExerciseById(addExerciseId);
    if (!ex) return;
    const newSlot: WorkoutExerciseSlot = {
      slotId: `${selectedTemplate.id}-${Date.now()}-${ex.id}`,
      exerciseId: ex.id,
      sets: ex.defaultSets,
      repMin: ex.defaultRepMin,
      repMax: ex.defaultRepMax,
      restSec: ex.defaultRestSec,
      whyHere: ex.runnerBenefit,
    };
    const next = state.templates.map((tpl) =>
      tpl.id === selectedTemplate.id
        ? { ...tpl, exercises: [...tpl.exercises, newSlot] }
        : tpl
    );
    onUpdateTemplates(next);
    setMessage(`${ex.name} adicionado em ${selectedTemplate.name.split('·')[0].trim()}.`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Montar ficha guiada
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Responda ao perfil rápido para gerar uma ficha equilibrada e edite séries ou exercícios livremente.
        </p>
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300">
          {message}
        </div>
      )}

      {/* Guided Questionnaire */}
      <form
        onSubmit={handleGenerate}
        className="rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-zinc-800/90 dark:bg-zinc-900/75"
      >
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Gerador rápido para iniciantes
        </h2>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="pref-days"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Dias de academia por semana
            </label>
            <select
              id="pref-days"
              value={prefs.daysPerWeek}
              onChange={(e) =>
                setPrefs({ ...prefs, daysPerWeek: Number(e.target.value) as 2 | 3 | 4 })
              }
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value={2}>2x por semana (Full Body)</option>
              <option value={3}>3x por semana (A / B / C)</option>
              <option value={4}>4x por semana (Superior / Inferior)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="pref-time"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Tempo disponível por sessão
            </label>
            <select
              id="pref-time"
              value={prefs.sessionMinutes}
              onChange={(e) =>
                setPrefs({ ...prefs, sessionMinutes: Number(e.target.value) as 35 | 45 | 60 })
              }
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value={35}>35 min (Enxuto)</option>
              <option value={45}>45 min (Ideal iniciante)</option>
              <option value={60}>60 min (Completo)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="pref-goal"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Objetivo principal
            </label>
            <select
              id="pref-goal"
              value={prefs.goal}
              onChange={(e) =>
                setPrefs({
                  ...prefs,
                  goal: e.target.value as GeneratorPreferences['goal'],
                })
              }
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="running_support">Força + proteção articular p/ corrida</option>
              <option value="balanced">Equilíbrio geral e postura</option>
              <option value="hypertrophy">Hipertrofia iniciante</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="pref-equip"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Equipamentos disponíveis
            </label>
            <select
              id="pref-equip"
              value={prefs.equipmentAccess}
              onChange={(e) =>
                setPrefs({
                  ...prefs,
                  equipmentAccess: e.target.value as GeneratorPreferences['equipmentAccess'],
                })
              }
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="full_gym">Academia completa (máquinas, polias e halteres)</option>
              <option value="dumbbells_only">Apenas halteres e peso corporal</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={prefs.kneeProtection}
              onChange={(e) => setPrefs({ ...prefs, kneeProtection: e.target.checked })}
              className="h-4 w-4 rounded border-zinc-300 accent-emerald-700"
            />
            Priorizar proteção de joelho e estabilidade de quadril (evitar sobrecarga patelar)
          </label>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Wand2 className="h-4 w-4" />
            Gerar ficha recomendada
          </button>
        </div>
      </form>

      {/* Template Editor */}
      {selectedTemplate && (
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-zinc-800/90 dark:bg-zinc-900/75">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-3 dark:border-zinc-800">
            <div className="flex flex-wrap gap-1.5">
              {state.templates.map((tpl) => {
                const active = tpl.id === selectedTemplate.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTplId(tpl.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {tpl.name.split('·')[0].trim()} ({tpl.exercises.length})
                  </button>
                );
              })}
            </div>
            <div className="min-w-[200px] sm:text-right">
              <label htmlFor="tpl-name-input" className="sr-only">
                Nome da ficha
              </label>
              <input
                id="tpl-name-input"
                type="text"
                value={selectedTemplate.name}
                onChange={(e) => {
                  const name = e.target.value;
                  onUpdateTemplates(
                    state.templates.map((tpl) =>
                      tpl.id === selectedTemplate.id ? { ...tpl, name } : tpl
                    )
                  );
                }}
                className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-xs font-medium text-zinc-700 outline-none transition-colors duration-150 hover:border-zinc-200 focus:border-emerald-500 focus:bg-white sm:text-right dark:text-zinc-300 dark:hover:border-zinc-700 dark:focus:bg-zinc-950"
              />
            </div>
          </div>

          {/* Template Summary & Muscle Balance Strip */}
          {(() => {
            const totalSets = selectedTemplate.exercises.reduce((s, slot) => s + slot.sets, 0);
            const estMinutes = Math.max(
              10,
              Math.round(
                selectedTemplate.exercises.reduce(
                  (sum, s) => sum + s.sets * (45 + s.restSec),
                  0
                ) / 60
              )
            );
            const byMuscle = new Map<MuscleGroupId, number>();
            for (const slot of selectedTemplate.exercises) {
              const ex = getExerciseById(slot.exerciseId);
              if (!ex) continue;
              byMuscle.set(ex.muscleGroup, (byMuscle.get(ex.muscleGroup) || 0) + slot.sets);
            }
            const muscleEntries = Array.from(byMuscle.entries()).sort((a, b) => b[1] - a[1]);

            return (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/50">
                <div className="font-mono-num flex flex-wrap items-center gap-2 font-medium text-zinc-700 dark:text-zinc-300">
                  <span>{selectedTemplate.exercises.length} exercícios</span>
                  <span className="text-zinc-400">·</span>
                  <span>{totalSets} séries</span>
                  <span className="text-zinc-400">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400">~{estMinutes} min</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {muscleEntries.map(([group, setsCount]) => (
                    <span
                      key={group}
                      className="font-mono-num rounded-md border border-zinc-200/90 bg-white px-2 py-0.5 text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                    >
                      <span className="font-sans">{MUSCLE_GROUP_LABELS[group]}</span> {setsCount}
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}

          <div className="mt-4 space-y-3">
            {selectedTemplate.exercises.map((slot, idx) => {
              const ex = getExerciseById(slot.exerciseId);
              if (!ex) return null;
              return (
                <div
                  key={slot.slotId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/40"
                >
                  <div className="min-w-[200px] flex-1">
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {MUSCLE_GROUP_LABELS[ex.muscleGroup]} · {ex.equipmentLabel}
                    </div>
                    <select
                      aria-label={`Exercício ${ex.name}`}
                      value={slot.exerciseId}
                      onChange={(e) => {
                        const nextEx = getExerciseById(e.target.value);
                        updateSlot(slot.slotId, {
                          exerciseId: e.target.value,
                          whyHere: nextEx?.runnerBenefit,
                        });
                      }}
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    >
                      {EXERCISES.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.name} ({MUSCLE_GROUP_LABELS[opt.muscleGroup]})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <NumericSlotInput
                      id={`sets-${slot.slotId}`}
                      label="Séries"
                      value={slot.sets}
                      min={1}
                      max={6}
                      fallback={3}
                      widthClass="w-14"
                      onCommit={(sets) => updateSlot(slot.slotId, { sets })}
                    />
                    <NumericSlotInput
                      id={`rmin-${slot.slotId}`}
                      label="Reps mín"
                      value={slot.repMin}
                      min={5}
                      max={30}
                      fallback={10}
                      onCommit={(repMin) => updateSlot(slot.slotId, { repMin })}
                    />
                    <NumericSlotInput
                      id={`rmax-${slot.slotId}`}
                      label="Reps máx"
                      value={slot.repMax}
                      min={5}
                      max={60}
                      fallback={12}
                      onCommit={(repMax) => updateSlot(slot.slotId, { repMax })}
                    />
                    <NumericSlotInput
                      id={`rest-${slot.slotId}`}
                      label="Descanso (s)"
                      value={slot.restSec}
                      min={30}
                      max={300}
                      step={15}
                      fallback={60}
                      onCommit={(restSec) => updateSlot(slot.slotId, { restSec })}
                    />
                    <div className="mt-4 flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Mover ${ex.name} para cima`}
                        disabled={idx === 0}
                        onClick={() => {
                          if (!selectedTemplate || idx === 0) return;
                          const next = state.templates.map((tpl) => {
                            if (tpl.id !== selectedTemplate.id) return tpl;
                            const copy = [...tpl.exercises];
                            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                            return { ...tpl, exercises: copy };
                          });
                          onUpdateTemplates(next);
                        }}
                        className="rounded-lg p-1.5 text-zinc-400 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-30 disabled:pointer-events-none dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Mover ${ex.name} para baixo`}
                        disabled={idx === selectedTemplate.exercises.length - 1}
                        onClick={() => {
                          if (!selectedTemplate || idx === selectedTemplate.exercises.length - 1) return;
                          const next = state.templates.map((tpl) => {
                            if (tpl.id !== selectedTemplate.id) return tpl;
                            const copy = [...tpl.exercises];
                            [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                            return { ...tpl, exercises: copy };
                          });
                          onUpdateTemplates(next);
                        }}
                        className="rounded-lg p-1.5 text-zinc-400 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-30 disabled:pointer-events-none dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remover ${ex.name}`}
                        onClick={() => removeSlot(slot.slotId)}
                        className="rounded-lg p-1.5 text-zinc-400 transition-colors duration-150 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Exercise */}
          <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
            <div className="min-w-[220px] flex-1">
              <label
                htmlFor="add-exercise-select"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Adicionar exercício neste treino
              </label>
              <select
                id="add-exercise-select"
                value={addExerciseId}
                onChange={(e) => setAddExerciseId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {EXERCISES.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name} ({MUSCLE_GROUP_LABELS[ex.muscleGroup]})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={addExerciseToSelected}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <Plus className="h-4 w-4" />
              Adicionar
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
