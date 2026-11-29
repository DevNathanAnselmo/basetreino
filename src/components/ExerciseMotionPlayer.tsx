import { useEffect, useRef, useState } from 'react';
import { EXERCISE_MOTIONS } from '../data/exerciseMotions';
import type { Point2D, SkeletonPose } from '../data/exerciseMotions';
import { ExternalLink, Pause, Play } from 'lucide-react';

interface ExerciseMotionPlayerProps {
  exerciseId: string;
  exerciseName: string;
  compact?: boolean;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerpPoint(a: Point2D, b: Point2D, t: number): Point2D {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function interpolatePose(start: SkeletonPose, peak: SkeletonPose, t: number): SkeletonPose {
  return {
    head: lerpPoint(start.head, peak.head, t),
    neck: lerpPoint(start.neck, peak.neck, t),
    shoulder: lerpPoint(start.shoulder, peak.shoulder, t),
    elbow: lerpPoint(start.elbow, peak.elbow, t),
    wrist: lerpPoint(start.wrist, peak.wrist, t),
    hip: lerpPoint(start.hip, peak.hip, t),
    knee: lerpPoint(start.knee, peak.knee, t),
    ankle: lerpPoint(start.ankle, peak.ankle, t),
    knee2: start.knee2 && peak.knee2 ? lerpPoint(start.knee2, peak.knee2, t) : undefined,
    ankle2: start.ankle2 && peak.ankle2 ? lerpPoint(start.ankle2, peak.ankle2, t) : undefined,
    elbow2: start.elbow2 && peak.elbow2 ? lerpPoint(start.elbow2, peak.elbow2, t) : undefined,
    wrist2: start.wrist2 && peak.wrist2 ? lerpPoint(start.wrist2, peak.wrist2, t) : undefined,
  };
}

export function ExerciseMotionPlayer({
  exerciseId,
  exerciseName,
  compact = false,
}: ExerciseMotionPlayerProps) {
  const spec = EXERCISE_MOTIONS[exerciseId];
  const [playing, setPlaying] = useState(true);
  const [slowMode, setSlowMode] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1 within cycle
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  const cycleMs = (spec?.cycleMs || 3400) * (slowMode ? 1.8 : 1);
  const holdMs = (spec?.holdMs || 500) * (slowMode ? 1.5 : 1);

  useEffect(() => {
    setProgress(0);
    lastTimeRef.current = null;
  }, [exerciseId]);

  useEffect(() => {
    if (!playing || !spec) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTimeRef.current = null;
      return;
    }

    const tick = (now: number) => {
      if (lastTimeRef.current === null) {
        lastTimeRef.current = now;
      }
      const dt = now - lastTimeRef.current;
      lastTimeRef.current = now;
      setProgress((prev) => (prev + dt / cycleMs) % 1);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, cycleMs, spec]);

  if (!spec) return null;

  const holdRatio = Math.min(0.35, holdMs / cycleMs);
  const concentricEnd = (1 - holdRatio) * 0.45;
  const holdEnd = concentricEnd + holdRatio;

  let t = 0;
  let phaseLabel = spec.concentricLabel;
  let isPeak = false;

  if (progress < concentricEnd) {
    t = easeInOut(progress / concentricEnd);
    phaseLabel = spec.concentricLabel;
  } else if (progress < holdEnd) {
    t = 1;
    phaseLabel = 'Segure controlado no topo';
    isPeak = true;
  } else {
    t = 1 - easeInOut((progress - holdEnd) / (1 - holdEnd));
    phaseLabel = spec.eccentricLabel;
  }

  const pose = interpolatePose(spec.start, spec.peak, t);
  const youtubeUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `como fazer ${exerciseName} execucao correta`
  )}`;

  const strokePrimary = isPeak ? '#34d399' : '#10b981';

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-950 text-zinc-100">
      {/* Stage Header */}
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`h-2 w-2 rounded-full ${
              playing ? 'bg-emerald-500' : 'bg-zinc-600'
            }`}
          />
          <span className="font-medium text-zinc-200">{phaseLabel}</span>
        </div>
        <a
          href={youtubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition-colors duration-150 hover:border-zinc-700 hover:text-white"
        >
          <ExternalLink className="h-3 w-3" />
          Vídeo real
        </a>
      </div>

      {/* SVG Biomechanical Animation Stage */}
      <div className={`relative w-full ${compact ? 'h-40' : 'h-48'}`}>
        <svg viewBox="0 0 320 180" className="h-full w-full" aria-label={`Animação de ${exerciseName}`}>
          {/* Subtle architectural grid */}
          <line x1="20" y1="152" x2="300" y2="152" stroke="#27272a" strokeWidth="1.5" />
          <line x1="20" y1="50" x2="300" y2="50" stroke="#18181b" strokeWidth="1" />
          <line x1="20" y1="100" x2="300" y2="100" stroke="#18181b" strokeWidth="1" />

          {/* Equipment Context */}
          {spec.equipment === 'bench' && (
            <g stroke="#3f3f46" strokeWidth="3" strokeLinecap="round">
              <line x1="72" y1="108" x2="124" y2="108" />
              <line x1="86" y1="108" x2="86" y2="152" />
              <line x1="114" y1="108" x2="114" y2="152" />
            </g>
          )}

          {spec.equipment === 'lying_bench' && (
            <g stroke="#3f3f46" strokeWidth="3" strokeLinecap="round">
              <line x1="76" y1="108" x2="210" y2="108" />
              <line x1="94" y1="108" x2="94" y2="152" />
              <line x1="190" y1="108" x2="190" y2="152" />
            </g>
          )}

          {spec.equipment === 'machine_seat' && (
            <g stroke="#3f3f46" strokeWidth="3" strokeLinecap="round">
              <line x1="112" y1="56" x2="112" y2="114" />
              <line x1="112" y1="114" x2="174" y2="114" />
              <line x1="142" y1="114" x2="142" y2="152" />
            </g>
          )}

          {spec.equipment === 'abductor' && (
            <g stroke="#3f3f46" strokeWidth="3" strokeLinecap="round">
              <line x1="132" y1="114" x2="170" y2="114" />
              <line x1="150" y1="114" x2="150" y2="152" />
            </g>
          )}

          {spec.equipment === 'leg_press' && (
            <g stroke="#3f3f46" strokeWidth="3" strokeLinecap="round">
              <line x1="82" y1="96" x2="132" y2="144" />
              <line x1="132" y1="144" x2="164" y2="144" />
              <line x1="202" y1="58" x2="256" y2="110" />
              <line
                x1={pose.ankle[0] - 8}
                y1={pose.ankle[1] - 18}
                x2={pose.ankle[0] + 10}
                y2={pose.ankle[1] + 14}
                stroke="#10b981"
                strokeWidth="4"
              />
            </g>
          )}

          {spec.equipment === 'pulley_high' && (
            <g>
              <line x1="236" y1="18" x2="236" y2="152" stroke="#27272a" strokeWidth="3" />
              <line x1="152" y1="18" x2="236" y2="18" stroke="#27272a" strokeWidth="3" />
              <line
                x1={exerciseId === 'face-pull' ? 236 : 152}
                y1={exerciseId === 'face-pull' ? 44 : 18}
                x2={pose.wrist[0]}
                y2={pose.wrist[1]}
                stroke="#52525b"
                strokeWidth="1.5"
                strokeDasharray="3 2"
              />
            </g>
          )}

          {spec.equipment === 'pulley_low' && (
            <g>
              <line x1="242" y1="30" x2="242" y2="152" stroke="#27272a" strokeWidth="3" />
              <line
                x1="242"
                y1={exerciseId === 'pallof-press' ? 62 : 104}
                x2={pose.wrist[0]}
                y2={pose.wrist[1]}
                stroke="#52525b"
                strokeWidth="1.5"
                strokeDasharray="3 2"
              />
            </g>
          )}

          {/* Secondary / Back Limbs */}
          {pose.knee2 && pose.ankle2 && (
            <g stroke="#52525b" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1={pose.hip[0]} y1={pose.hip[1]} x2={pose.knee2[0]} y2={pose.knee2[1]} />
              <line x1={pose.knee2[0]} y1={pose.knee2[1]} x2={pose.ankle2[0]} y2={pose.ankle2[1]} />
            </g>
          )}
          {pose.elbow2 && pose.wrist2 && (
            <g stroke="#52525b" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1={pose.shoulder[0]} y1={pose.shoulder[1]} x2={pose.elbow2[0]} y2={pose.elbow2[1]} />
              <line x1={pose.elbow2[0]} y1={pose.elbow2[1]} x2={pose.wrist2[0]} y2={pose.wrist2[1]} />
            </g>
          )}

          {/* Primary Legs */}
          <g stroke={strokePrimary} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
            <line x1={pose.hip[0]} y1={pose.hip[1]} x2={pose.knee[0]} y2={pose.knee[1]} />
            <line x1={pose.knee[0]} y1={pose.knee[1]} x2={pose.ankle[0]} y2={pose.ankle[1]} />
          </g>

          {/* Torso */}
          <line
            x1={pose.hip[0]}
            y1={pose.hip[1]}
            x2={pose.shoulder[0]}
            y2={pose.shoulder[1]}
            stroke="#e4e4e7"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <line
            x1={pose.shoulder[0]}
            y1={pose.shoulder[1]}
            x2={pose.neck[0]}
            y2={pose.neck[1]}
            stroke="#e4e4e7"
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Primary Arm */}
          <g stroke="#a1a1aa" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
            <line x1={pose.shoulder[0]} y1={pose.shoulder[1]} x2={pose.elbow[0]} y2={pose.elbow[1]} />
            <line x1={pose.elbow[0]} y1={pose.elbow[1]} x2={pose.wrist[0]} y2={pose.wrist[1]} />
          </g>

          {/* Dumbbells */}
          {spec.hasDumbbell && (
            <g>
              <circle cx={pose.wrist[0]} cy={pose.wrist[1]} r="5" fill="#10b981" stroke="#09090b" strokeWidth="1.5" />
              {pose.wrist2 && (
                <circle cx={pose.wrist2[0]} cy={pose.wrist2[1]} r="5" fill="#10b981" stroke="#09090b" strokeWidth="1.5" />
              )}
            </g>
          )}

          {/* Head */}
          <circle cx={pose.head[0]} cy={pose.head[1]} r="9" fill="#e4e4e7" />

          {/* Joint Markers */}
          <circle cx={pose.shoulder[0]} cy={pose.shoulder[1]} r="3" fill="#09090b" />
          <circle cx={pose.hip[0]} cy={pose.hip[1]} r="3.5" fill="#09090b" />
          <circle cx={pose.knee[0]} cy={pose.knee[1]} r="3" fill="#09090b" />
        </svg>
      </div>

      {/* Controls + Form Cue */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-900/60 px-3.5 py-2 text-xs">
        <span className="text-[11px] text-zinc-400">{spec.formCue}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSlowMode((s) => !s)}
            className={`font-mono-num rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
              slowMode
                ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            {slowMode ? '0.5x lento' : '1x'}
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? 'Pausar animação' : 'Reproduzir animação'}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 transition-colors duration-150 hover:bg-zinc-800"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {playing ? 'Pausar' : 'Play'}
          </button>
        </div>
      </div>
    </div>
  );
}
