import { MUSCLE_GROUP_LABELS } from '../data/exercises';
import type { MuscleGroupId } from '../types';

interface MuscleDiagramProps {
  primary: MuscleGroupId[];
  secondary: MuscleGroupId[];
}

export function MuscleDiagram({ primary, secondary }: MuscleDiagramProps) {
  const getFill = (group: MuscleGroupId) => {
    if (primary.includes(group)) return '#10b981';
    if (secondary.includes(group)) return '#f59e0b';
    return 'currentColor';
  };

  const getOpacity = (group: MuscleGroupId) => {
    if (primary.includes(group)) return 0.92;
    if (secondary.includes(group)) return 0.72;
    return 0.12;
  };

  return (
    <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/60">
      <div className="grid grid-cols-2 gap-6">
        {/* Front View */}
        <div className="flex flex-col items-center">
          <span className="mb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Vista frontal
          </span>
          <svg
            viewBox="0 0 140 240"
            className="h-44 w-28 text-zinc-500 dark:text-zinc-400"
            aria-label="Mapa muscular frontal"
          >
            {/* Subtle Body Silhouette Contour */}
            <path
              d="M70 10 C77 10 81 15 81 22 C81 28 77 32 74 34 L75 40 L97 46 C103 48 107 54 108 62 L113 102 C113 106 108 108 105 104 L98 66 L93 64 L91 108 L94 128 L92 170 L88 220 C88 225 81 225 80 220 L76 172 L73 130 L70 128 L67 130 L64 172 L60 220 C59 225 52 225 52 220 L48 170 L46 128 L49 108 L47 64 L42 66 L35 104 C32 108 27 106 27 102 L32 62 C33 54 37 48 43 46 L65 40 L66 34 C63 32 59 28 59 22 C59 15 63 10 70 10 Z"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.24"
              strokeWidth="1.2"
            />
            {/* Shoulders (Deltoids) */}
            <path
              d="M46 47 C39 48 35 54 36 62 L44 60 L48 50 Z"
              fill={getFill('ombros')}
              opacity={getOpacity('ombros')}
            />
            <path
              d="M94 47 C101 48 105 54 104 62 L96 60 L92 50 Z"
              fill={getFill('ombros')}
              opacity={getOpacity('ombros')}
            />
            {/* Chest (Pectorals) */}
            <path
              d="M50 47 Q60 45 69 49 L69 68 Q58 70 49 64 Z"
              fill={getFill('peito')}
              opacity={getOpacity('peito')}
            />
            <path
              d="M90 47 Q80 45 71 49 L71 68 Q82 70 91 64 Z"
              fill={getFill('peito')}
              opacity={getOpacity('peito')}
            />
            {/* Arms (Biceps/Forearms) */}
            <path
              d="M36 64 L43 63 L39 98 L31 96 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos')}
            />
            <path
              d="M104 64 L97 63 L101 98 L109 96 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos')}
            />
            {/* Core (Abs + Obliques) */}
            <path
              d="M54 71 L86 71 L84 112 L56 112 Z"
              rx="4"
              fill={getFill('core')}
              opacity={getOpacity('core')}
            />
            {/* Quadriceps */}
            <path
              d="M49 118 L67 120 L65 166 L52 164 Z"
              fill={getFill('quadriceps')}
              opacity={getOpacity('quadriceps')}
            />
            <path
              d="M91 118 L73 120 L75 166 L88 164 Z"
              fill={getFill('quadriceps')}
              opacity={getOpacity('quadriceps')}
            />
          </svg>
        </div>

        {/* Back View */}
        <div className="flex flex-col items-center">
          <span className="mb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Vista posterior
          </span>
          <svg
            viewBox="0 0 140 240"
            className="h-44 w-28 text-zinc-500 dark:text-zinc-400"
            aria-label="Mapa muscular posterior"
          >
            {/* Subtle Body Silhouette Contour */}
            <path
              d="M70 10 C77 10 81 15 81 22 C81 28 77 32 74 34 L75 40 L97 46 C103 48 107 54 108 62 L113 102 C113 106 108 108 105 104 L98 66 L93 64 L91 108 L94 128 L92 170 L88 220 C88 225 81 225 80 220 L76 172 L73 130 L70 128 L67 130 L64 172 L60 220 C59 225 52 225 52 220 L48 170 L46 128 L49 108 L47 64 L42 66 L35 104 C32 108 27 106 27 102 L32 62 C33 54 37 48 43 46 L65 40 L66 34 C63 32 59 28 59 22 C59 15 63 10 70 10 Z"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.24"
              strokeWidth="1.2"
            />
            {/* Rear Shoulders */}
            <path
              d="M46 47 C39 48 35 54 36 62 L44 60 L48 50 Z"
              fill={getFill('ombros')}
              opacity={getOpacity('ombros')}
            />
            <path
              d="M94 47 C101 48 105 54 104 62 L96 60 L92 50 Z"
              fill={getFill('ombros')}
              opacity={getOpacity('ombros')}
            />
            {/* Back (Traps + Lats) */}
            <path
              d="M50 46 L70 40 L90 46 L86 92 L54 92 Z"
              fill={getFill('costas')}
              opacity={getOpacity('costas')}
            />
            {/* Triceps */}
            <path
              d="M36 64 L43 63 L39 98 L31 96 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos')}
            />
            <path
              d="M104 64 L97 63 L101 98 L109 96 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos')}
            />
            {/* Glutes */}
            <path
              d="M51 98 Q60 95 69 102 L68 122 Q56 126 49 116 Z"
              fill={getFill('gluteos')}
              opacity={getOpacity('gluteos')}
            />
            <path
              d="M89 98 Q80 95 71 102 L72 122 Q84 126 91 116 Z"
              fill={getFill('gluteos')}
              opacity={getOpacity('gluteos')}
            />
            {/* Hamstrings */}
            <path
              d="M50 126 L67 128 L65 166 L52 164 Z"
              fill={getFill('posteriores')}
              opacity={getOpacity('posteriores')}
            />
            <path
              d="M90 126 L73 128 L75 166 L88 164 Z"
              fill={getFill('posteriores')}
              opacity={getOpacity('posteriores')}
            />
            {/* Calves */}
            <path
              d="M53 172 Q58 170 63 174 L60 206 L53 206 Z"
              fill={getFill('panturrilha')}
              opacity={getOpacity('panturrilha')}
            />
            <path
              d="M87 172 Q82 170 77 174 L80 206 L87 206 Z"
              fill={getFill('panturrilha')}
              opacity={getOpacity('panturrilha')}
            />
          </svg>
        </div>
      </div>

      {/* Direct Muscle Labels */}
      <div className="mt-3 flex flex-wrap gap-2 border-t border-zinc-200/80 pt-3 text-xs dark:border-zinc-800/80">
        {primary.map((m) => (
          <span
            key={`p-${m}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {MUSCLE_GROUP_LABELS[m]}
          </span>
        ))}
        {secondary.map((m) => (
          <span
            key={`s-${m}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-300"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            {MUSCLE_GROUP_LABELS[m]} (apoio)
          </span>
        ))}
      </div>
    </div>
  );
}
