import { useMemo, useRef, useState } from 'react';
import { getExerciseById, MUSCLE_GROUP_LABELS } from '../data/exercises';
import { parseAndValidateAppState } from '../lib/backupSchema';
import { buildPairingUrl, type CloudSyncConfig } from '../lib/cloudSync';
import { ALL_MUSCLE_GROUPS, computeMuscleRecovery } from '../lib/recovery';
import { getBest1RMSeries } from '../lib/strengthMetrics';
import type { AppState, CompletedWorkoutSession } from '../types';
import { MuscleDiagram } from './MuscleDiagram';
import { Check, Cloud, Copy, Download, Link2, RefreshCw, Trash2, Upload } from 'lucide-react';

interface HistoryViewProps {
  state: AppState;
  syncConfig: CloudSyncConfig | null;
  syncStatus: {
    state: 'idle' | 'syncing' | 'ok' | 'error';
    live?: boolean;
    lastSyncedAt?: number;
    message?: string;
  };
  onSaveSyncConfig: (config: CloudSyncConfig) => Promise<void>;
  onDisconnectSync: () => void;
  onManualSync: (mode: 'auto' | 'push' | 'pull') => Promise<void>;
  onImportState: (next: AppState) => void;
  onDeleteSession: (sessionId: string) => void;
}

function formatBrDate(iso: string): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function formatShortDate(iso: string): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}` : iso;
}

function toLocalDateIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMondayKey(d: Date): string {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return toLocalDateIso(copy);
}

function parseIsoDate(iso: string): Date | null {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function HistoryView({
  state,
  syncConfig,
  syncStatus,
  onSaveSyncConfig,
  onDisconnectSync,
  onManualSync,
  onImportState,
  onDeleteSession,
}: HistoryViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [copiedPair, setCopiedPair] = useState(false);
  const [workerUrlInput, setWorkerUrlInput] = useState(syncConfig?.workerUrl || '');
  const [syncKeyInput, setSyncKeyInput] = useState(syncConfig?.syncKey || '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const sevenDaysIso = toLocalDateIso(sevenDaysAgo);

    let totalVolumeKg = 0;
    let totalDurationMin = 0;
    let last7Count = 0;
    const weekSet = new Set<string>();

    for (const s of state.history) {
      totalVolumeKg += s.totalVolumeKg || 0;
      totalDurationMin += Math.round((s.durationSec || 0) / 60);
      if (s.dateIso >= sevenDaysIso) last7Count += 1;
      const dt = parseIsoDate(s.dateIso);
      if (dt) weekSet.add(getMondayKey(dt));
    }

    let streakWeeks = 0;
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!weekSet.has(getMondayKey(cursor))) {
      cursor.setDate(cursor.getDate() - 7);
    }
    while (weekSet.has(getMondayKey(cursor))) {
      streakWeeks += 1;
      cursor.setDate(cursor.getDate() - 7);
    }

    const avgDurationMin =
      state.history.length > 0 ? Math.round(totalDurationMin / state.history.length) : 0;

    return {
      totalSessions: state.history.length,
      last7Count,
      streakWeeks,
      totalVolumeKg,
      avgDurationMin,
    };
  }, [state.history]);

  const calendarWeeks = useMemo(() => {
    const byDate = new Map<string, CompletedWorkoutSession[]>();
    for (const s of state.history) {
      const list = byDate.get(s.dateIso) || [];
      list.push(s);
      byDate.set(s.dateIso, list);
    }

    const today = new Date();
    const days: Array<{
      iso: string;
      count: number;
      totalSets: number;
      tooltip: string;
    }> = [];

    let activeDays = 0;
    for (let offset = 55; offset >= 0; offset -= 1) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const iso = toLocalDateIso(d);
      const sessions = byDate.get(iso) || [];
      const count = sessions.length;
      const totalSets = sessions.reduce((sum, x) => sum + x.totalSets, 0);
      if (count > 0) activeDays += 1;
      const tooltip =
        count > 0
          ? `${formatShortDate(iso)} · ${sessions
              .map((s) => s.templateName.split('·')[0].trim())
              .join(', ')} (${totalSets} séries)`
          : `${formatShortDate(iso)} · Sem treino`;
      days.push({ iso, count, totalSets, tooltip });
    }

    const weeks: Array<typeof days> = [];
    for (let i = 0; i < days.length; i += 7) {
      weeks.push(days.slice(i, i + 7));
    }
    return { weeks, activeDays };
  }, [state.history]);

  const trainedExercises = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; count: number }>();
    for (const session of state.history) {
      for (const ex of session.exercises) {
        const done = ex.sets.filter((s) => s.completed);
        if (done.length === 0) continue;
        const prev = counts.get(ex.exerciseId);
        const label = getExerciseById(ex.exerciseId)?.name || ex.exerciseName;
        counts.set(ex.exerciseId, {
          id: ex.exerciseId,
          name: label,
          count: (prev?.count || 0) + 1,
        });
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [state.history]);

  const [selectedExId, setSelectedExId] = useState<string>('');
  const activeChartExId =
    selectedExId && trainedExercises.some((e) => e.id === selectedExId)
      ? selectedExId
      : trainedExercises[0]?.id || '';

  const chartSeries = useMemo(() => {
    if (!activeChartExId) return { points: [], prWeight: 0, prReps: 0 };
    const pts: Array<{ dateIso: string; maxWeightKg: number; bestReps: number }> = [];
    let prWeight = 0;
    let prReps = 0;

    // state.history is newest -> oldest; reverse slice for chronological order
    const chronological = [...state.history].reverse();
    for (const session of chronological) {
      const ex = session.exercises.find((e) => e.exerciseId === activeChartExId);
      if (!ex) continue;
      const done = ex.sets.filter((s) => s.completed);
      if (done.length === 0) continue;
      const maxWeightKg = Math.max(...done.map((s) => s.weightKg));
      const bestAtMax = done.filter((s) => s.weightKg === maxWeightKg);
      const bestReps = Math.max(...bestAtMax.map((s) => s.reps));
      if (maxWeightKg > prWeight || (maxWeightKg === prWeight && bestReps > prReps)) {
        prWeight = maxWeightKg;
        prReps = bestReps;
      }
      pts.push({ dateIso: session.dateIso, maxWeightKg, bestReps });
    }

    return { points: pts.slice(-12), prWeight, prReps };
  }, [activeChartExId, state.history]);

  const recoveryMap = useMemo(
    () => computeMuscleRecovery(state.history),
    [state.history]
  );

  const oneRmStats = useMemo(() => {
    if (!activeChartExId) return { best1RMKg: 0 };
    return getBest1RMSeries(activeChartExId, state.history);
  }, [activeChartExId, state.history]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `basetreino-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Backup JSON exportado. Você pode abrir esse arquivo no celular para importar sua ficha.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const validated = parseAndValidateAppState(await file.text());
      onImportState(validated);
      setStatusMsg('Ficha e histórico importados e validados com sucesso.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao importar arquivo JSON.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCopyTextPlan = async () => {
    const lines: string[] = ['BaseTreino — Minha Ficha'];
    for (const tpl of state.templates) {
      lines.push('');
      lines.push(`${tpl.name}`);
      for (const slot of tpl.exercises) {
        const ex = getExerciseById(slot.exerciseId);
        lines.push(
          `- ${ex?.name || slot.exerciseId}: ${slot.sets}x ${slot.repMin}-${slot.repMax} (${slot.restSec}s)`
        );
      }
    }
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConnectCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!workerUrlInput.trim() || !syncKeyInput.trim()) {
      setErrorMsg('Informe a URL do Worker Cloudflare e a chave secreta de sincronização.');
      return;
    }
    await onSaveSyncConfig({
      workerUrl: workerUrlInput.trim(),
      syncKey: syncKeyInput.trim(),
    });
    setStatusMsg('Conexão Cloudflare salva. Seus treinos agora sincronizam automaticamente.');
  };

  const handleCopyPairingLink = async () => {
    if (!syncConfig) return;
    await navigator.clipboard.writeText(buildPairingUrl(syncConfig));
    setCopiedPair(true);
    setTimeout(() => setCopiedPair(false), 2500);
  };

  const formattedVolume =
    metrics.totalVolumeKg >= 10000
      ? `${(metrics.totalVolumeKg / 1000).toFixed(1).replace('.', ',')} t`
      : `${metrics.totalVolumeKg.toLocaleString('pt-BR')} kg`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Histórico e Evolução
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Consistência, progressão de cargas e backup entre dispositivos.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* 4 KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/90 dark:bg-zinc-900/75">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Treinos concluídos</div>
          <div className="font-mono-num mt-1 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            {metrics.totalSessions}
          </div>
          <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {metrics.last7Count} nos últimos 7 dias
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/90 dark:bg-zinc-900/75">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Sequência semanal</div>
          <div className="font-mono-num mt-1 text-2xl font-semibold tracking-tight text-emerald-700 dark:text-emerald-400">
            {metrics.streakWeeks} {metrics.streakWeeks === 1 ? 'sem' : 'sem'}
          </div>
          <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            semanas seguidas ativas
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/90 dark:bg-zinc-900/75">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Volume acumulado</div>
          <div className="font-mono-num mt-1 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            {formattedVolume}
          </div>
          <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            carga × repetições
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/90 dark:bg-zinc-900/75">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Duração média</div>
          <div className="font-mono-num mt-1 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            {metrics.avgDurationMin} min
          </div>
          <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            por sessão salva
          </div>
        </div>
      </section>

      {/* Consistency Calendar + Progression Chart */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 8-Week Consistency */}
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 lg:col-span-5 dark:border-zinc-800/90 dark:bg-zinc-900/75">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Consistência (8 semanas)
            </h2>
            <span className="font-mono-num text-xs text-zinc-500 dark:text-zinc-400">
              {calendarWeeks.activeDays} {calendarWeeks.activeDays === 1 ? 'dia ativo' : 'dias ativos'}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-8 gap-1.5">
            {calendarWeeks.weeks.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                {week.map((day) => {
                  const tone =
                    day.count === 0
                      ? 'bg-zinc-100 dark:bg-zinc-800/80'
                      : day.count > 1 || day.totalSets >= 18
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-emerald-500/70 dark:bg-emerald-600/80';
                  return (
                    <div
                      key={day.iso}
                      title={day.tooltip}
                      aria-label={day.tooltip}
                      className={`aspect-square w-full rounded ${tone}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
            <span>Há 8 sem</span>
            <div className="flex items-center gap-1.5">
              <span>Menos</span>
              <span className="h-2.5 w-2.5 rounded-sm bg-zinc-100 dark:bg-zinc-800" />
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/70 dark:bg-emerald-600/80" />
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600 dark:bg-emerald-500" />
              <span>Mais</span>
            </div>
            <span>Hoje</span>
          </div>
        </section>

        {/* Load Progression SVG Chart */}
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 lg:col-span-7 dark:border-zinc-800/90 dark:bg-zinc-900/75">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Evolução de carga
              </h2>
              {chartSeries.points.length > 0 && (
                <p className="font-mono-num mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                  Recorde: {chartSeries.prWeight} kg × {chartSeries.prReps}
                  {oneRmStats.best1RMKg > 0 ? ` · 1RM est. ${oneRmStats.best1RMKg} kg` : ''}
                </p>
              )}
            </div>

            {trainedExercises.length > 0 && (
              <div className="min-w-[190px]">
                <label htmlFor="chart-exercise-select" className="sr-only">
                  Exercício
                </label>
                <select
                  id="chart-exercise-select"
                  value={activeChartExId}
                  onChange={(e) => setSelectedExId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {trainedExercises.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {chartSeries.points.length < 2 ? (
            <div className="mt-4 flex h-40 items-center justify-center rounded-xl border border-dashed border-zinc-200 px-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              {chartSeries.points.length === 1
                ? `1 sessão registrada (${chartSeries.points[0].maxWeightKg} kg). Registre mais uma para exibir a curva.`
                : 'Conclua treinos para acompanhar a progressão de carga por exercício.'}
            </div>
          ) : (
            <LoadProgressionSvg points={chartSeries.points} />
          )}
        </section>
      </div>

      {/* Recuperação Muscular & Prontidão */}
      <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-zinc-800/90 dark:bg-zinc-900/75">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Recuperação muscular
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Estimativa pelos treinos dos últimos 14 dias (toque em um grupo para ver detalhes).
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Recuperado
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Moderado
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              Fadigado
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <MuscleDiagram recoveryMap={recoveryMap} />
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:col-span-7">
            {ALL_MUSCLE_GROUPS.map((m) => {
              const info = recoveryMap[m];
              const barColor =
                info.status === 'recuperado'
                  ? 'bg-emerald-500'
                  : info.status === 'moderado'
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
              return (
                <div
                  key={m}
                  className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60"
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {MUSCLE_GROUP_LABELS[m]}
                    </span>
                    <span className="font-mono-num font-semibold text-zinc-900 dark:text-zinc-100">
                      {info.recoveryPct}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${info.recoveryPct}%` }}
                    />
                  </div>
                  <div className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {info.lastTrainedIso
                      ? `Último: ${formatShortDate(info.lastTrainedIso)}`
                      : 'Sem estímulo recente'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Cloudflare Auto-Sync Card */}
      <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-zinc-800/90 dark:bg-zinc-900/75">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Sincronização automática (Cloudflare Worker)
            </h2>
          </div>
          {syncConfig && (
            <span className="font-mono-num text-xs text-zinc-500 dark:text-zinc-400">
              {syncStatus.state === 'syncing'
                ? 'Sincronizando...'
                : syncStatus.state === 'error'
                  ? syncStatus.message || 'Erro de sincronização'
                  : syncStatus.live
                    ? 'Ao vivo (WebSocket conectado)'
                    : syncStatus.lastSyncedAt
                      ? `Atualizado às ${new Date(syncStatus.lastSyncedAt).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : 'Conectado'}
            </span>
          )}
        </div>

        {syncConfig ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-300">
              <div className="truncate font-mono-num">Worker: {syncConfig.workerUrl}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onManualSync('auto')}
                disabled={syncStatus.state === 'syncing'}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncStatus.state === 'syncing' ? 'animate-spin' : ''}`}
                />
                Sincronizar agora
              </button>
              <button
                type="button"
                onClick={handleCopyPairingLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                {copiedPair ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                {copiedPair ? 'Link copiado' : 'Copiar link para celular'}
              </button>
              <button
                type="button"
                onClick={() => onManualSync('push')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
              >
                Enviar este aparelho
              </button>
              <button
                type="button"
                onClick={() => onManualSync('pull')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
              >
                Puxar da nuvem
              </button>
              <button
                type="button"
                onClick={onDisconnectSync}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 transition-colors duration-150 hover:bg-red-50 dark:border-red-900/70 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                Desconectar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConnectCloud} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label
                htmlFor="cf-worker-url"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                URL do Worker Cloudflare
              </label>
              <input
                id="cf-worker-url"
                type="url"
                value={workerUrlInput}
                onChange={(e) => setWorkerUrlInput(e.target.value)}
                placeholder="https://basetreino-sync.seu-usuario.workers.dev"
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div className="sm:col-span-4">
              <label
                htmlFor="cf-sync-key"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Chave secreta
              </label>
              <input
                id="cf-sync-key"
                type="password"
                value={syncKeyInput}
                onChange={(e) => setSyncKeyInput(e.target.value)}
                placeholder="Cole a chave do Worker"
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                className="w-full rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                Conectar
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Sync / Backup Card */}
      <section className="rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-zinc-800/90 dark:bg-zinc-900/75">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Transferir PC ↔ Celular e Backup
        </h2>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Download className="h-4 w-4" />
            Exportar backup (.json)
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <Upload className="h-4 w-4" />
            Importar backup (.json)
          </button>

          <button
            type="button"
            onClick={handleCopyTextPlan}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Ficha copiada' : 'Copiar ficha em texto'}
          </button>
        </div>
      </section>

      {/* Completed Sessions */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Treinos concluídos ({state.history.length})
        </h2>

        {state.history.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            Nenhum treino finalizado ainda. Marque suas séries na aba "Treinar" e clique em "Finalizar e salvar treino".
          </div>
        ) : (
          <div className="space-y-3">
            {state.history.map((session) => {
              const isConfirming = confirmDeleteId === session.id;
              return (
                <article
                  key={session.id}
                  className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/90 dark:bg-zinc-900/75"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-mono-num text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        {formatBrDate(session.dateIso)} · {Math.round(session.durationSec / 60)} min
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                        {session.templateName}
                      </h3>
                      {session.notes && (
                        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                          {session.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="font-mono-num text-right text-xs">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {session.totalSets} séries concluídas
                        </div>
                        <div className="text-zinc-500 dark:text-zinc-400">
                          Volume: {session.totalVolumeKg} kg
                        </div>
                      </div>

                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSession(session.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white transition-colors duration-150 hover:bg-red-700"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Excluir sessão ${session.templateName}`}
                          onClick={() => setConfirmDeleteId(session.id)}
                          className="rounded-lg p-1.5 text-zinc-400 transition-colors duration-150 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 border-t border-zinc-100 pt-2.5 text-xs dark:border-zinc-800">
                    {session.exercises.map((ex, i) => {
                      const done = ex.sets.filter((s) => s.completed);
                      if (done.length === 0) return null;
                      const maxW = Math.max(...done.map((s) => s.weightKg));
                      return (
                        <span
                          key={i}
                          className="font-mono-num rounded bg-zinc-100 px-2 py-1 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                        >
                          {ex.exerciseName}: {done.length}× ({maxW} kg)
                        </span>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

interface ChartPoint {
  dateIso: string;
  maxWeightKg: number;
  bestReps: number;
}

function LoadProgressionSvg({ points }: { points: ChartPoint[] }) {
  const width = 560;
  const height = 168;
  const padX = 34;
  const padTop = 24;
  const padBottom = 26;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const weights = points.map((p) => p.maxWeightKg);
  const rawMin = Math.min(...weights);
  const rawMax = Math.max(...weights);
  const minVal = rawMin === rawMax ? Math.max(0, rawMin - 5) : Math.max(0, rawMin - 2);
  const maxVal = rawMin === rawMax ? rawMax + 5 : rawMax + 2;
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? padX + plotW / 2 : padX + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - ((p.maxWeightKg - minVal) / span) * plotH;
    return { x, y, ...p };
  });

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPoints = `${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${linePoints} ${coords[
    coords.length - 1
  ].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`;

  const showEveryLabel = coords.length <= 8;
  const maxIdx = weights.indexOf(rawMax);

  return (
    <div className="mt-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-40 w-full overflow-visible"
        role="img"
        aria-label="Curva de evolução de carga por sessão"
      >
        {/* Faint hairline gridlines */}
        {[0, 0.5, 1].map((t) => {
          const y = padTop + plotH * (1 - t);
          return (
            <line
              key={t}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="currentColor"
              strokeOpacity="0.12"
              strokeWidth="1"
            />
          );
        })}

        <polygon points={areaPoints} fill="#10b981" fillOpacity="0.08" />
        <polyline
          fill="none"
          stroke="#10b981"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={linePoints}
        />

        {coords.map((c, idx) => {
          const showLabel =
            showEveryLabel || idx === 0 || idx === coords.length - 1 || idx === maxIdx;
          return (
            <g key={`${c.dateIso}-${idx}`}>
              <circle
                cx={c.x}
                cy={c.y}
                r="4"
                fill="#10b981"
                stroke="#09090b"
                strokeWidth="1.5"
              />
              {showLabel && (
                <text
                  x={c.x}
                  y={c.y - 9}
                  textAnchor="middle"
                  className="fill-zinc-700 text-[10px] font-medium dark:fill-zinc-300"
                >
                  {c.maxWeightKg} kg
                </text>
              )}
              {(showEveryLabel || idx === 0 || idx === coords.length - 1) && (
                <text
                  x={c.x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-zinc-500 text-[10px] dark:fill-zinc-400"
                >
                  {formatShortDate(c.dateIso)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
