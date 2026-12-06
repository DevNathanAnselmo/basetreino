import { useMemo, useState } from 'react';
import { EXERCISES, MUSCLE_GROUP_LABELS } from '../data/exercises';
import { EXERCISE_VIDEOS } from '../data/exerciseVideos';
import type { ExerciseInfo, MuscleGroupId } from '../types';
import { ExerciseGuideModal } from './ExerciseGuideModal';
import { MuscleDiagram } from './MuscleDiagram';
import { BookOpen, Search } from 'lucide-react';

export function ExerciseLibraryView() {
  const [query, setQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<'all' | MuscleGroupId>('all');
  const [onlyKneeFriendly, setOnlyKneeFriendly] = useState(false);
  const [activeExercise, setActiveExercise] = useState<ExerciseInfo | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXERCISES.filter((ex) => {
      if (selectedGroup !== 'all' && ex.muscleGroup !== selectedGroup) return false;
      if (onlyKneeFriendly && !ex.kneeFriendly) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.equipmentLabel.toLowerCase().includes(q) ||
        ex.runnerBenefit.toLowerCase().includes(q)
      );
    });
  }, [query, selectedGroup, onlyKneeFriendly]);

  const groups = Object.keys(MUSCLE_GROUP_LABELS) as MuscleGroupId[];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Biblioteca de exercícios
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Toque em qualquer exercício para ver ajuste da máquina, passo a passo, erros comuns e mapa muscular.
        </p>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/90 dark:bg-zinc-900/75">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <label htmlFor="exercise-search" className="sr-only">
              Buscar exercício
            </label>
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              id="exercise-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome, aparelho ou músculo..."
              className="w-full rounded-lg border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={onlyKneeFriendly}
              onChange={(e) => setOnlyKneeFriendly(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 accent-emerald-700"
            />
            Apenas seguros para joelho
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedGroup('all')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                selectedGroup === 'all'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
              }`}
            >
              Todos ({EXERCISES.length})
            </button>
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGroup(g)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  selectedGroup === g
                    ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                    : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                }`}
              >
                {MUSCLE_GROUP_LABELS[g]}
              </button>
            ))}
          </div>
          {(query.trim() !== '' || selectedGroup !== 'all' || onlyKneeFriendly) && (
            <span className="font-mono-num text-xs text-zinc-500 dark:text-zinc-400">
              Mostrando {filtered.length} de {EXERCISES.length} exercícios
            </span>
          )}
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
          Nenhum exercício encontrado com esses filtros.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ex) => {
            const video = EXERCISE_VIDEOS[ex.id];
            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => setActiveExercise(ex)}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200/80 bg-white text-left transition-colors duration-150 hover:border-emerald-500/70 hover:bg-zinc-50/70 dark:border-zinc-800/90 dark:bg-zinc-900/75 dark:hover:border-emerald-600/70 dark:hover:bg-zinc-800/50"
              >
                <div className="w-full">
                  {video ? (
                    <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
                      <img
                        src={`https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`}
                        alt={ex.name}
                        loading="lazy"
                        className="h-full w-full object-cover opacity-90 transition-opacity duration-150 group-hover:opacity-100"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-zinc-950/70 via-transparent to-transparent"
                      />
                    </div>
                  ) : (
                    <div className="p-3 pb-0">
                      <MuscleDiagram
                        primary={ex.primaryMuscles}
                        secondary={ex.secondaryMuscles}
                        compact
                      />
                    </div>
                  )}
                  <div className="p-4 pb-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        {MUSCLE_GROUP_LABELS[ex.muscleGroup]}
                      </span>
                      <span>·</span>
                      <span>{ex.equipmentLabel}</span>
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                      {ex.name}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {ex.runnerBenefit}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex w-full items-center justify-between border-t border-zinc-100 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:border-zinc-800/80 dark:text-emerald-400">
                  <span className="font-mono-num">
                    {ex.defaultSets}×{ex.defaultRepMin}–{ex.defaultRepMax} · {ex.defaultRestSec}s
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5" />
                    Ver guia
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {activeExercise && (
        <ExerciseGuideModal
          exercise={activeExercise}
          onClose={() => setActiveExercise(null)}
          onSwapExercise={(newId) => {
            const next = getExerciseByIdFromList(newId);
            if (next) setActiveExercise(next);
          }}
        />
      )}
    </div>
  );
}

function getExerciseByIdFromList(id: string): ExerciseInfo | undefined {
  return EXERCISES.find((e) => e.id === id);
}
