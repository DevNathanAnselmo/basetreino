import { lazy, Suspense, useEffect, useState } from 'react';
import { EXERCISE_VIDEOS } from '../data/exerciseVideos';
import { Box, Film, Play } from 'lucide-react';

const Exercise3DPlayer = lazy(() => import('./Exercise3DPlayer'));

interface ExerciseMediaPanelProps {
  exerciseId: string;
  exerciseName: string;
  compact?: boolean;
}

export function ExerciseMediaPanel({
  exerciseId,
  exerciseName,
  compact = false,
}: ExerciseMediaPanelProps) {
  const video = EXERCISE_VIDEOS[exerciseId];
  const [mode, setMode] = useState<'video' | '3d'>(video ? 'video' : '3d');
  const [videoStarted, setVideoStarted] = useState(false);

  useEffect(() => {
    setVideoStarted(false);
    setMode(video ? 'video' : '3d');
  }, [exerciseId, Boolean(video)]);

  return (
    <div className="space-y-2.5">
      {video && (
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-zinc-200/80 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setMode('video')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                mode === 'video'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Film className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Vídeo real (BR)
            </button>
            <button
              type="button"
              onClick={() => setMode('3d')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                mode === '3d'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Box className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Músculos 3D
            </button>
          </div>
          <span className="hidden text-xs text-zinc-500 sm:inline dark:text-zinc-400">
            {mode === 'video' ? video.author : 'Anatomia estática'}
          </span>
        </div>
      )}

      {mode === 'video' && video ? (
        <div className="overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-950">
          <div className={`relative w-full ${compact ? 'aspect-video max-h-64' : 'aspect-video'}`}>
            {videoStarted ? (
              <iframe
                src={`https://www.youtube.com/embed/${video.videoId}?autoplay=1&rel=0&modestbranding=1`}
                title={`${exerciseName} — ${video.author}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            ) : (
              <button
                type="button"
                onClick={() => setVideoStarted(true)}
                aria-label={`Reproduzir vídeo de ${exerciseName}`}
                className="group relative flex h-full w-full items-center justify-center overflow-hidden bg-zinc-950 text-left"
              >
                <img
                  src={`https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`}
                  alt={video.title}
                  loading="lazy"
                  className="h-full w-full object-cover opacity-85 transition-opacity duration-150 group-hover:opacity-100"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-zinc-950/35 transition-colors duration-150 group-hover:bg-zinc-950/20"
                />
                <span className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-zinc-950/85 text-white shadow-lg transition-colors duration-150 group-hover:border-emerald-400/60 group-hover:bg-emerald-600">
                  <Play className="ml-0.5 h-5 w-5 fill-current" />
                </span>
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-zinc-800/80 px-3.5 py-2 text-xs text-zinc-300">
            <span className="truncate font-medium">{video.title}</span>
            <span className="shrink-0 text-zinc-400">
              {video.isShort ? 'Short ~1min · ' : ''}
              {video.author}
            </span>
          </div>
        </div>
      ) : (
        <Suspense
          fallback={
            <div
              className={`flex w-full items-center justify-center rounded-xl border border-zinc-800/90 bg-zinc-950 text-xs text-zinc-400 ${
                compact ? 'h-64' : 'h-80'
              }`}
            >
              Carregando modelo anatômico 3D...
            </div>
          }
        >
          <Exercise3DPlayer
            exerciseId={exerciseId}
            exerciseName={exerciseName}
            compact={compact}
          />
        </Suspense>
      )}
    </div>
  );
}
