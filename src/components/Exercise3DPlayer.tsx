import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EXERCISE_SPECS_3D } from '../data/exerciseSpecs3D';
import { createStaticMuscleModel } from '../lib/anatomyRig';
import { ExternalLink } from 'lucide-react';

interface Exercise3DPlayerProps {
  exerciseId: string;
  exerciseName: string;
  compact?: boolean;
}

type ViewPreset = 'front' | 'back' | 'side';

const POSTERIOR_EXERCISES = new Set([
  'elevacao-pelvica',
  'elevacao-pelvica-maquina',
  'cadeira-abdutora',
  'cadeira-flexora-unilateral',
  'puxada-frontal',
  'puxada-triangulo',
  'stiff-halteres',
  'stiff-unilateral',
  'panturrilha-pe',
  'panturrilha-sentado',
  'remada-baixa',
  'remada-curvada-halteres',
  'remada-serrote',
  'crucifixo-inverso',
  'crucifixo-inverso-maquina',
  'face-pull-polia',
  'triceps-corda',
]);

const CAMERA_TARGET: [number, number, number] = [0, 0.92, 0];
const CAMERA_PRESETS: Record<ViewPreset, [number, number, number]> = {
  front: [0, 1.02, 2.35],
  back: [0, 1.02, -2.35],
  side: [1.75, 1.02, 1.55],
};

function getDefaultView(exerciseId: string): ViewPreset {
  return POSTERIOR_EXERCISES.has(exerciseId) ? 'back' : 'front';
}

const ANATOMY_PT_MAP: Array<[RegExp, string]> = [
  [/rectus femoris|vastus lateralis|vastus medialis|vastus intermedius/i, 'Quadríceps femoral'],
  [/gluteus maximus/i, 'Glúteo máximo'],
  [/gluteus medius|gluteus minimus/i, 'Glúteo médio / mínimo'],
  [/biceps femoris|semitendinosus|semimembranosus/i, 'Posterior de coxa (Isquiotibiais)'],
  [/adductor|gracilis|pectineus/i, 'Adutores da coxa'],
  [/gastrocnemius/i, 'Panturrilha (Gastrocnêmio)'],
  [/soleus/i, 'Panturrilha profunda (Sóleo)'],
  [/tibialis|fibularis/i, 'Tibial / Fibulares'],
  [/pectoralis major/i, 'Peitoral maior'],
  [/pectoralis minor/i, 'Peitoral menor'],
  [/latissimus dorsi/i, 'Latíssimo do dorso (Dorsais)'],
  [/trapezius/i, 'Trapézio'],
  [/rhomboid/i, 'Romboides'],
  [/erector spinae|iliocostalis|longissimus/i, 'Eretores da espinha'],
  [/deltoid/i, 'Deltoide (Ombro)'],
  [/infraspinatus|teres minor|supraspinatus|subscapularis/i, 'Manguito rotador'],
  [/biceps brachii/i, 'Bíceps braquial'],
  [/brachialis|brachioradialis/i, 'Braquial / Antebraço'],
  [/triceps brachii/i, 'Tríceps braquial'],
  [/rectus abdominis/i, 'Reto abdominal'],
  [/external oblique|internal oblique|transversus abdominis/i, 'Oblíquos / Core'],
];

function translateAnatomyName(raw: string): string {
  for (const [regex, pt] of ANATOMY_PT_MAP) {
    if (regex.test(raw)) return pt;
  }
  return raw.replace(/[_.-]+/g, ' ').trim();
}

export function Exercise3DPlayer({
  exerciseId,
  exerciseName,
  compact = false,
}: Exercise3DPlayerProps) {
  const spec = EXERCISE_SPECS_3D[exerciseId];
  const mountRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const renderOnceRef = useRef<() => void>(() => {});

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewPreset, setViewPreset] = useState<ViewPreset>(() => getDefaultView(exerciseId));
  const [tappedMuscle, setTappedMuscle] = useState<string | null>(null);

  useEffect(() => {
    setViewPreset(getDefaultView(exerciseId));
    setTappedMuscle(null);
  }, [exerciseId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !spec) return;

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    const width = container.clientWidth || 480;
    const height = container.clientHeight || (compact ? 250 : 320);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09090b);

    const initialPreset = getDefaultView(exerciseId);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 40);
    camera.position.set(...CAMERA_PRESETS[initialPreset]);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xf4f4f5, 0x18181b, 1.05);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(2.2, 3.8, 2.6);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xd4d4d8, 0.75);
    fillLight.position.set(-2.4, 1.8, 2.0);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0x10b981, 0.4);
    rimLight.position.set(-2.0, 2.0, -2.5);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(3.2, 12, 0x27272a, 0x18181b);
    scene.add(grid);

    const renderOnce = () => {
      if (cancelled) return;
      renderer.render(scene, camera);
    };
    renderOnceRef.current = renderOnce;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_TARGET);
    controls.enableDamping = false;
    controls.enablePan = false;
    controls.minDistance = 1.25;
    controls.maxDistance = 3.8;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.update();
    controls.addEventListener('change', renderOnce);
    controlsRef.current = controls;

    let interactiveMuscles: THREE.Group | null = null;
    const raycaster = new THREE.Raycaster();
    let pointerDownPos: { x: number; y: number } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDownPos || !interactiveMuscles) return;
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      pointerDownPos = null;
      if (Math.hypot(dx, dy) > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(interactiveMuscles.children, true);
      const hitMesh = hits.find((h) => {
        const mesh = h.object as THREE.Mesh;
        const ud = Object.keys(mesh.userData).length ? mesh.userData : mesh.parent?.userData || {};
        return String(ud.zmat || '') !== 'Tendon';
      });
      if (!hitMesh) {
        setTappedMuscle(null);
        return;
      }
      const mesh = hitMesh.object as THREE.Mesh;
      const ud = Object.keys(mesh.userData).length ? mesh.userData : mesh.parent?.userData || {};
      const zname = String(ud.zname || mesh.name || '').trim();
      if (zname) {
        setTappedMuscle(translateAnatomyName(zname));
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    createStaticMuscleModel(spec)
      .then((model) => {
        if (cancelled) return;
        interactiveMuscles = (model.children[0] as THREE.Group) || model;
        scene.add(model);
        setLoading(false);
        renderOnce();
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        setLoadError(err instanceof Error ? err.message : 'Erro ao carregar anatomia 3D.');
      });

    const handleResize = () => {
      if (!container || cancelled) return;
      const w = container.clientWidth || 480;
      const h = container.clientHeight || (compact ? 250 : 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderOnce();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelled = true;
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('change', renderOnce);
      controls.dispose();
      renderer.dispose();
    };
  }, [exerciseId, compact, spec]);

  if (!spec) return null;

  const youtubeUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `como fazer ${exerciseName} execucao correta`
  )}`;

  const applyPreset = (preset: ViewPreset) => {
    setViewPreset(preset);
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(...CAMERA_PRESETS[preset]);
      controlsRef.current.target.set(...CAMERA_TARGET);
      controlsRef.current.update();
      renderOnceRef.current();
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-950 text-zinc-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-3.5 py-2 text-xs">
        <span className="text-zinc-400">
          Anatomia 3D · arraste para girar ou toque em um músculo
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'front', label: 'Frente' },
              { id: 'back', label: 'Costas' },
              { id: 'side', label: '3/4' },
            ] as const
          ).map((item) => {
            const active = viewPreset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => applyPreset(item.id)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                  active
                    ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <a
            href={youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-1 inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition-colors duration-150 hover:border-zinc-700 hover:text-white"
          >
            <ExternalLink className="h-3 w-3" />
            YouTube
          </a>
        </div>
      </div>

      <div className="relative">
        <div
          ref={mountRef}
          className={`w-full cursor-grab active:cursor-grabbing ${compact ? 'h-64' : 'h-80'}`}
          aria-label={`Anatomia 3D dos músculos ativados em ${exerciseName}`}
        />
        {tappedMuscle && (
          <div className="pointer-events-none absolute left-3 top-3 rounded-lg border border-emerald-500/40 bg-zinc-950/90 px-2.5 py-1 text-xs font-medium text-emerald-300 shadow-md">
            Músculo: {tappedMuscle}
          </div>
        )}
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/85 text-xs text-zinc-300">
            Carregando anatomia 3D...
          </div>
        )}
        {loadError && (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/90 p-4 text-center text-xs text-red-400">
            {loadError}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-950 px-3.5 py-2.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-zinc-200">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#a31630]" />
            Principal: {spec.primaryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 text-zinc-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#e0837d]" />
            Apoio: {spec.assistLabel}
          </span>
        </div>
        <span className="text-zinc-400">{spec.formCue}</span>
      </div>
    </div>
  );
}

export default Exercise3DPlayer;
