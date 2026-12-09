import { z } from 'zod';
import { migrateLegacyTemplates } from './workoutGenerator.ts';
import type { AppState, CompletedWorkoutSession, WorkoutDraft } from '../types.ts';

const LoggedSetSchema = z.object({
  setNumber: z.number().int().min(1).max(30),
  weightKg: z.number().min(0).max(1500),
  reps: z.number().int().min(0).max(500),
  completed: z.boolean(),
  rir: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  leftWeightKg: z.number().min(0).max(1500).optional(),
  leftReps: z.number().int().min(0).max(500).optional(),
});

const LoggedExerciseSchema = z.object({
  exerciseId: z.string().min(1),
  exerciseName: z.string().min(1),
  sets: z.array(LoggedSetSchema),
  easyFinish: z.boolean().optional(),
});

const CompletedSessionSchema = z.object({
  id: z.string().min(1),
  templateId: z.string().min(1),
  templateName: z.string().min(1),
  dateIso: z.string().min(8),
  completedAt: z.string().min(8),
  durationSec: z.number().min(0),
  totalVolumeKg: z.number().min(0),
  totalSets: z.number().int().min(0),
  exercises: z.array(LoggedExerciseSchema),
  notes: z.string().optional(),
});

const SlotSchema = z.object({
  slotId: z.string().min(1),
  exerciseId: z.string().min(1),
  sets: z.number().int().min(1).max(15),
  repMin: z.number().int().min(1).max(200),
  repMax: z.number().int().min(1).max(200),
  restSec: z.number().int().min(0).max(900),
  whyHere: z.string().optional(),
});

const TemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  subtitle: z.string().default(''),
  estimatedMinutes: z.number().min(5).max(240).default(45),
  exercises: z.array(SlotSchema).min(1),
});

const PreferencesSchema = z.object({
  daysPerWeek: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  sessionMinutes: z.union([z.literal(35), z.literal(45), z.literal(60)]).default(45),
  goal: z.enum(['running_support', 'balanced', 'hypertrophy']).default('running_support'),
  kneeProtection: z.boolean().default(true),
  equipmentAccess: z.enum(['full_gym', 'dumbbells_only']).default('full_gym'),
});

const RememberedLoadSchema = z.object({
  weightKg: z.number().min(0).max(1500),
  reps: z.number().int().min(1).max(500).optional(),
  updatedAt: z.number().optional(),
});

export const AppStateSchema = z.object({
  preferences: PreferencesSchema,
  templates: z.array(TemplateSchema).min(1),
  history: z.array(CompletedSessionSchema).default([]),
  activeTemplateId: z.string().min(1),
  lastWeights: z.record(z.string(), RememberedLoadSchema).optional(),
  updatedAt: z.number().optional(),
});

/**
 * Valida e sanitiza um arquivo JSON importado usando Zod (inspirado no padrão N-O-P-E/Ballast).
 */
export function parseAndValidateAppState(rawText: string): AppState {
  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error('O arquivo selecionado não contém um JSON válido.');
  }

  const result = AppStateSchema.safeParse(json);
  if (!result.success) {
    const first = result.error.issues[0];
    const pathLabel = first?.path?.length ? first.path.join('.') : 'arquivo';
    throw new Error(`Backup inválido em "${pathLabel}": ${first?.message || 'estrutura incompatível.'}`);
  }

  const data = result.data;
  const templates = migrateLegacyTemplates(data.templates);
  const activeId = templates.some((t) => t.id === data.activeTemplateId)
    ? data.activeTemplateId
    : templates[0].id;

  return {
    preferences: data.preferences,
    templates,
    history: data.history,
    activeTemplateId: activeId,
    ...(data.lastWeights ? { lastWeights: data.lastWeights } : {}),
    updatedAt: data.updatedAt ?? Date.now(),
  };
}

/**
 * Mescla estado local e remoto por registro (inspirado no sync-merge do openGym):
 * preserva todas as sessões únicas do histórico dos dois dispositivos (PC e celular)
 * sem apagar treinos gravados offline, e usa os templates da revisão mais recente.
 */
export function mergeAppStates(local: AppState, remote: AppState): AppState {
  const localTs = local.updatedAt || 0;
  const remoteTs = remote.updatedAt || 0;
  const base = remoteTs >= localTs ? remote : local;

  const byId = new Map<string, CompletedWorkoutSession>();
  const addSessions = (list: CompletedWorkoutSession[], preferOverride: boolean) => {
    for (const s of list || []) {
      if (!s?.id) continue;
      const existing = byId.get(s.id);
      if (!existing) {
        byId.set(s.id, s);
      } else if (preferOverride && s.totalSets >= existing.totalSets) {
        byId.set(s.id, s);
      }
    }
  };

  if (remoteTs >= localTs) {
    addSessions(local.history, false);
    addSessions(remote.history, true);
  } else {
    addSessions(remote.history, false);
    addSessions(local.history, true);
  }

  const mergedHistory = Array.from(byId.values()).sort((a, b) =>
    (b.completedAt || b.dateIso).localeCompare(a.completedAt || a.dateIso)
  );

  const mergedLastWeights: AppState['lastWeights'] = {
    ...(local.lastWeights || {}),
  };
  for (const [exId, rw] of Object.entries(remote.lastWeights || {})) {
    const lw = mergedLastWeights[exId];
    if (!lw || (rw.updatedAt || remoteTs) >= (lw.updatedAt || localTs)) {
      mergedLastWeights[exId] = rw;
    }
  }

  const templates = migrateLegacyTemplates(base.templates);
  const activeId = templates.some((t) => t.id === base.activeTemplateId)
    ? base.activeTemplateId
    : templates[0]?.id || 'treino-a';

  return {
    preferences: base.preferences,
    templates,
    history: mergedHistory,
    activeTemplateId: activeId,
    ...(Object.keys(mergedLastWeights).length > 0 ? { lastWeights: mergedLastWeights } : {}),
    updatedAt: Math.max(localTs, remoteTs),
  };
}

/**
 * Mescla rascunhos do mesmo treino sem perder séries já concluídas em nenhum dos dispositivos.
 */
export function mergeWorkoutDrafts(
  local: WorkoutDraft | null,
  remote: WorkoutDraft | null
): WorkoutDraft | null {
  if (!local) return remote;
  if (!remote) return local;

  const localTs = local.updatedAt || 0;
  const remoteTs = remote.updatedAt || 0;

  if (local.templateId !== remote.templateId) {
    return localTs >= remoteTs ? local : remote;
  }

  const preferRemote = remoteTs > localTs;
  const allSlotIds = new Set([
    ...Object.keys(local.logsBySlot || {}),
    ...Object.keys(remote.logsBySlot || {}),
  ]);

  const mergedLogs: WorkoutDraft['logsBySlot'] = {};
  for (const slotId of allSlotIds) {
    const lSlot = local.logsBySlot?.[slotId];
    const rSlot = remote.logsBySlot?.[slotId];
    if (!lSlot && rSlot) {
      mergedLogs[slotId] = rSlot;
      continue;
    }
    if (lSlot && !rSlot) {
      mergedLogs[slotId] = lSlot;
      continue;
    }
    if (!lSlot || !rSlot) continue;

    const len = Math.max(lSlot.sets.length, rSlot.sets.length);
    const mergedSets = Array.from({ length: len }, (_, i) => {
      const ls = lSlot.sets[i];
      const rs = rSlot.sets[i];
      if (!ls) return rs;
      if (!rs) return ls;
      if (ls.completed && !rs.completed) return ls;
      if (rs.completed && !ls.completed) return rs;
      return preferRemote ? rs : ls;
    });

    mergedLogs[slotId] = {
      sets: mergedSets,
      easyFinish: Boolean(lSlot.easyFinish || rSlot.easyFinish),
    };
  }

  return {
    templateId: local.templateId,
    logsBySlot: mergedLogs,
    notes: (preferRemote ? remote.notes : local.notes) || local.notes || remote.notes || '',
    elapsedSec: Math.max(local.elapsedSec || 0, remote.elapsedSec || 0),
    updatedAt: Math.max(localTs, remoteTs),
  };
}
