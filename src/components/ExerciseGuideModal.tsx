import { useEffect } from 'react';
import { getExerciseById, MUSCLE_GROUP_LABELS } from '../data/exercises';
import type { ExerciseInfo } from '../types';
import { ExerciseMediaPanel } from './ExerciseMediaPanel';
import { AlertTriangle, ArrowLeftRight, Wind, Wrench, X } from 'lucide-react';

interface ExerciseGuideModalProps {
  exercise: ExerciseInfo;
  onClose: () => void;
  onSwapExercise?: (newExerciseId: string) => void;
}

export function ExerciseGuideModal({
  exercise,
  onClose,
  onSwapExercise,
}: ExerciseGuideModalProps) {
  const substitutes = exercise.substitutes
    .map((id) => getExerciseById(id))
    .filter((item): item is ExerciseInfo => Boolean(item));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-zinc-200/80 bg-white p-6 shadow-xl sm:rounded-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200/80 pb-4 dark:border-zinc-800">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{MUSCLE_GROUP_LABELS[exercise.muscleGroup]}</span>
              <span>·</span>
              <span>{exercise.equipmentLabel}</span>
              {exercise.kneeFriendly && (
                <>
                  <span>·</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    Seguro para joelho
                  </span>
                </>
              )}
            </div>
            <h2
              id="guide-title"
              className="mt-1 text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
            >
              {exercise.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar guia"
            className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          <ExerciseMediaPanel exerciseId={exercise.id} exerciseName={exercise.name} />

          <p className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-4 py-3 text-xs leading-relaxed text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:text-emerald-200">
            {exercise.runnerBenefit}
          </p>

          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 text-xs sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-950/40">
            <div>
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Músculos principais
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {exercise.primaryMuscles.map((m) => (
                  <span
                    key={m}
                    className="inline-flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-300"
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                    {MUSCLE_GROUP_LABELS[m]}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Músculos de apoio
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {exercise.secondaryMuscles.length > 0 ? (
                  exercise.secondaryMuscles.map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300"
                    >
                      <span className="h-2 w-2 rounded-full bg-amber-500/80" />
                      {MUSCLE_GROUP_LABELS[m]}
                    </span>
                  ))
                ) : (
                  <span className="text-zinc-500 dark:text-zinc-400">Estabilização geral</span>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/40">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <Wrench className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Ajuste antes de começar
            </div>
            <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              {exercise.setup.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-zinc-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Execução passo a passo
            </div>
            <ol className="mt-2.5 space-y-2.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              {exercise.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono-num flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-[11px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/20">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Erros comuns
              </div>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-amber-950 dark:text-amber-200">
                {exercise.mistakes.map((m, i) => (
                  <li key={i}>• {m}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/40">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                <Wind className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Respiração
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                {exercise.breathing}
              </p>
            </div>
          </div>

          {substitutes.length > 0 && (
            <div className="border-t border-zinc-200/80 pt-4 dark:border-zinc-800">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                <ArrowLeftRight className="h-3.5 w-3.5 text-zinc-500" />
                Aparelho ocupado? Trocar exercício
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {substitutes.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      if (onSwapExercise) {
                        onSwapExercise(sub.id);
                        onClose();
                      }
                    }}
                    disabled={!onSwapExercise}
                    className="rounded-lg border border-zinc-300/80 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-100 disabled:cursor-default disabled:opacity-80 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    {onSwapExercise ? `Usar ${sub.name}` : sub.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
