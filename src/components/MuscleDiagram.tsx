import { useState } from 'react';
import { MUSCLE_GROUP_LABELS } from '../data/exercises';
import type { MuscleRecoveryInfo } from '../lib/recovery';
import type { MuscleGroupId } from '../types';

interface MuscleDiagramProps {
  primary?: MuscleGroupId[];
  secondary?: MuscleGroupId[];
  recoveryMap?: Record<MuscleGroupId, MuscleRecoveryInfo>;
  compact?: boolean;
}

export function MuscleDiagram({
  primary = [],
  secondary = [],
  recoveryMap,
  compact = false,
}: MuscleDiagramProps) {
  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleGroupId | null>(null);

  const getFill = (group: MuscleGroupId) => {
    if (recoveryMap) {
      const info = recoveryMap[group];
      if (!info || info.fatigueLoad <= 0.05) return 'currentColor';
      if (info.status === 'recuperado') return '#10b981';
      if (info.status === 'moderado') return '#f59e0b';
      return '#f43f5e';
    }
    if (primary.includes(group)) return '#10b981';
    if (secondary.includes(group)) return '#f59e0b';
    return 'currentColor';
  };

  const getOpacity = (group: MuscleGroupId) => {
    if (recoveryMap) {
      const info = recoveryMap[group];
      if (!info || info.fatigueLoad <= 0.05) return 0.14;
      if (info.status === 'fadigado') return 0.92;
      if (info.status === 'moderado') return 0.85;
      return 0.72;
    }
    if (primary.includes(group)) return 0.92;
    if (secondary.includes(group)) return 0.72;
    return 0.13;
  };

  const interactiveProps = (group: MuscleGroupId) => ({
    onMouseEnter: () => setHoveredMuscle(group),
    onMouseLeave: () => setHoveredMuscle((cur) => (cur === group ? null : cur)),
    onClick: () => setHoveredMuscle((cur) => (cur === group ? null : group)),
    className: 'cursor-pointer transition-opacity duration-150',
  });

  const hoveredInfo = hoveredMuscle && recoveryMap ? recoveryMap[hoveredMuscle] : null;
  const svgSizeClass = compact ? 'h-32 w-20' : 'h-48 w-32';

  return (
    <div
      className={`rounded-xl border border-zinc-200/80 bg-zinc-50/80 dark:border-zinc-800/80 dark:bg-zinc-950/60 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="grid grid-cols-2 gap-6">
        {/* Vista Frontal */}
        <div className="flex flex-col items-center">
          <span className="mb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Vista frontal
          </span>
          <svg
            viewBox="0 0 140 245"
            className={`${svgSizeClass} text-zinc-500 dark:text-zinc-400`}
            aria-label="Mapa muscular frontal"
          >
            {/* Silhueta Anatômica */}
            <path
              d="M70 10 C77 10 81 15 81 22 C81 28 77 32 74 34 L75 40 L97 46 C103 48 107 54 108 62 L114 102 C114 106 108 108 105 104 L98 66 L93 64 L91 108 L94 128 L92 170 L88 224 C88 229 81 229 80 224 L76 174 L73 132 L70 130 L67 132 L64 174 L60 224 C59 229 52 229 52 224 L48 170 L46 128 L49 108 L47 64 L42 66 L35 104 C32 108 26 106 26 102 L32 62 C33 54 37 48 43 46 L65 40 L66 34 C63 32 59 28 59 22 C59 15 63 10 70 10 Z"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.22"
              strokeWidth="1.2"
            />
            {/* Ombros */}
            <path
              d="M46 47 C38 48 34 54 35 63 L43 61 L48 50 Z"
              fill={getFill('ombros')}
              opacity={getOpacity('ombros')}
              {...interactiveProps('ombros')}
            />
            <path
              d="M94 47 C102 48 106 54 105 63 L97 61 L92 50 Z"
              fill={getFill('ombros')}
              opacity={getOpacity('ombros')}
              {...interactiveProps('ombros')}
            />
            {/* Peitoral (feixe esquerdo/direito) */}
            <path
              d="M50 47 Q60 45 69 49 L69 68 Q57 71 49 64 Z"
              fill={getFill('peito')}
              opacity={getOpacity('peito')}
              {...interactiveProps('peito')}
            />
            <path
              d="M90 47 Q80 45 71 49 L71 68 Q83 71 91 64 Z"
              fill={getFill('peito')}
              opacity={getOpacity('peito')}
              {...interactiveProps('peito')}
            />
            {/* Braços (Bíceps + Antebraços) */}
            <path
              d="M35 64 L43 63 L40 83 L32 82 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos')}
              {...interactiveProps('bracos')}
            />
            <path
              d="M32 85 L39 86 L36 103 L28 101 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos') * 0.85}
              {...interactiveProps('bracos')}
            />
            <path
              d="M105 64 L97 63 L100 83 L108 82 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos')}
              {...interactiveProps('bracos')}
            />
            <path
              d="M108 85 L101 86 L104 103 L112 101 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos') * 0.85}
              {...interactiveProps('bracos')}
            />
            {/* Core (Reto + Oblíquos) */}
            <path
              d="M58 72 L82 72 L80 112 L60 112 Z"
              fill={getFill('core')}
              opacity={getOpacity('core')}
              {...interactiveProps('core')}
            />
            <path
              d="M51 74 L56 74 L57 109 L50 104 Z"
              fill={getFill('core')}
              opacity={getOpacity('core') * 0.82}
              {...interactiveProps('core')}
            />
            <path
              d="M89 74 L84 74 L83 109 L90 104 Z"
              fill={getFill('core')}
              opacity={getOpacity('core') * 0.82}
              {...interactiveProps('core')}
            />
            {/* Quadríceps (Reto femoral + Vastos) */}
            <path
              d="M49 118 L67 120 L65 166 L52 164 Z"
              fill={getFill('quadriceps')}
              opacity={getOpacity('quadriceps')}
              {...interactiveProps('quadriceps')}
            />
            <path
              d="M91 118 L73 120 L75 166 L88 164 Z"
              fill={getFill('quadriceps')}
              opacity={getOpacity('quadriceps')}
              {...interactiveProps('quadriceps')}
            />
            {/* Panturrilha frontal (lateral/gastrocnêmio) */}
            <path
              d="M52 175 L57 175 L56 206 L51 205 Z"
              fill={getFill('panturrilha')}
              opacity={getOpacity('panturrilha') * 0.85}
              {...interactiveProps('panturrilha')}
            />
            <path
              d="M88 175 L83 175 L84 206 L89 205 Z"
              fill={getFill('panturrilha')}
              opacity={getOpacity('panturrilha') * 0.85}
              {...interactiveProps('panturrilha')}
            />
          </svg>
        </div>

        {/* Vista Posterior */}
        <div className="flex flex-col items-center">
          <span className="mb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Vista posterior
          </span>
          <svg
            viewBox="0 0 140 245"
            className={`${svgSizeClass} text-zinc-500 dark:text-zinc-400`}
            aria-label="Mapa muscular posterior"
          >
            <path
              d="M70 10 C77 10 81 15 81 22 C81 28 77 32 74 34 L75 40 L97 46 C103 48 107 54 108 62 L114 102 C114 106 108 108 105 104 L98 66 L93 64 L91 108 L94 128 L92 170 L88 224 C88 229 81 229 80 224 L76 174 L73 132 L70 130 L67 132 L64 174 L60 224 C59 229 52 229 52 224 L48 170 L46 128 L49 108 L47 64 L42 66 L35 104 C32 108 26 106 26 102 L32 62 C33 54 37 48 43 46 L65 40 L66 34 C63 32 59 28 59 22 C59 15 63 10 70 10 Z"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.22"
              strokeWidth="1.2"
            />
            {/* Ombros posteriores */}
            <path
              d="M46 47 C38 48 34 54 35 63 L43 61 L48 50 Z"
              fill={getFill('ombros')}
              opacity={getOpacity('ombros')}
              {...interactiveProps('ombros')}
            />
            <path
              d="M94 47 C102 48 106 54 105 63 L97 61 L92 50 Z"
              fill={getFill('ombros')}
              opacity={getOpacity('ombros')}
              {...interactiveProps('ombros')}
            />
            {/* Costas (Trapézio superior + Latíssimo + Lombar) */}
            <path
              d="M54 43 L70 38 L86 43 L76 58 L64 58 Z"
              fill={getFill('costas')}
              opacity={getOpacity('costas') * 0.88}
              {...interactiveProps('costas')}
            />
            <path
              d="M49 52 L64 58 L67 91 L54 91 Z"
              fill={getFill('costas')}
              opacity={getOpacity('costas')}
              {...interactiveProps('costas')}
            />
            <path
              d="M91 52 L76 58 L73 91 L86 91 Z"
              fill={getFill('costas')}
              opacity={getOpacity('costas')}
              {...interactiveProps('costas')}
            />
            {/* Tríceps */}
            <path
              d="M35 64 L43 63 L39 94 L30 92 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos')}
              {...interactiveProps('bracos')}
            />
            <path
              d="M105 64 L97 63 L101 94 L110 92 Z"
              fill={getFill('bracos')}
              opacity={getOpacity('bracos')}
              {...interactiveProps('bracos')}
            />
            {/* Glúteos */}
            <path
              d="M51 96 Q60 93 69 101 L68 122 Q56 126 49 116 Z"
              fill={getFill('gluteos')}
              opacity={getOpacity('gluteos')}
              {...interactiveProps('gluteos')}
            />
            <path
              d="M89 96 Q80 93 71 101 L72 122 Q84 126 91 116 Z"
              fill={getFill('gluteos')}
              opacity={getOpacity('gluteos')}
              {...interactiveProps('gluteos')}
            />
            {/* Posteriores (Isquiotibiais) */}
            <path
              d="M50 126 L67 128 L65 166 L52 164 Z"
              fill={getFill('posteriores')}
              opacity={getOpacity('posteriores')}
              {...interactiveProps('posteriores')}
            />
            <path
              d="M90 126 L73 128 L75 166 L88 164 Z"
              fill={getFill('posteriores')}
              opacity={getOpacity('posteriores')}
              {...interactiveProps('posteriores')}
            />
            {/* Panturrilha (Gastrocnêmio + Sóleo) */}
            <path
              d="M53 172 Q58 169 64 174 L61 206 L53 206 Z"
              fill={getFill('panturrilha')}
              opacity={getOpacity('panturrilha')}
              {...interactiveProps('panturrilha')}
            />
            <path
              d="M87 172 Q82 169 76 174 L79 206 L87 206 Z"
              fill={getFill('panturrilha')}
              opacity={getOpacity('panturrilha')}
              {...interactiveProps('panturrilha')}
            />
          </svg>
        </div>
      </div>

      {/* Tooltip / detalhe do músculo tocado */}
      {hoveredMuscle && (
        <div className="mt-2 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">
            {MUSCLE_GROUP_LABELS[hoveredMuscle]}
          </span>
          {hoveredInfo && (
            <span className="ml-2 text-zinc-500 dark:text-zinc-400">
              · Recuperação {hoveredInfo.recoveryPct}%
            </span>
          )}
        </div>
      )}

      {/* Legenda direta */}
      {!compact && !recoveryMap && (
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
      )}
    </div>
  );
}
