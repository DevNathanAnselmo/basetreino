import { generateWorkoutPlan } from './workoutGenerator';
import type { AppState, GeneratorPreferences, WorkoutDraft } from '../types';

export type { WorkoutDraft };

const STORAGE_KEY = 'basetreino_state_v2';
const DRAFT_STORAGE_KEY = 'basetreino_active_draft_v1';

export const DEFAULT_PREFERENCES: GeneratorPreferences = {
  daysPerWeek: 3,
  sessionMinutes: 45,
  goal: 'running_support',
  kneeProtection: true,
  equipmentAccess: 'full_gym',
};

export function createDefaultState(): AppState {
  const templates = generateWorkoutPlan(DEFAULT_PREFERENCES);
  return {
    preferences: DEFAULT_PREFERENCES,
    templates,
    history: [],
    activeTemplateId: templates[0]?.id || 'treino-a',
    updatedAt: 0,
  };
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const prefs: GeneratorPreferences = {
      ...DEFAULT_PREFERENCES,
      ...(parsed.preferences || {}),
    };
    const templates =
      Array.isArray(parsed.templates) && parsed.templates.length > 0
        ? parsed.templates
        : generateWorkoutPlan(prefs);
    const history = Array.isArray(parsed.history) ? parsed.history : [];
    const activeTemplateId =
      typeof parsed.activeTemplateId === 'string' &&
      templates.some((t) => t.id === parsed.activeTemplateId)
        ? parsed.activeTemplateId
        : templates[0]?.id || 'treino-a';

    return {
      preferences: prefs,
      templates,
      history,
      activeTemplateId,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return createDefaultState();
  }
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function loadAnyWorkoutDraft(): WorkoutDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkoutDraft>;
    if (!parsed.templateId || !parsed.logsBySlot || typeof parsed.logsBySlot !== 'object') {
      return null;
    }
    return {
      templateId: parsed.templateId,
      logsBySlot: parsed.logsBySlot,
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
      elapsedSec: typeof parsed.elapsedSec === 'number' && parsed.elapsedSec >= 0 ? parsed.elapsedSec : 0,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : undefined,
    };
  } catch {
    return null;
  }
}

export function loadWorkoutDraft(templateId: string): WorkoutDraft | null {
  const draft = loadAnyWorkoutDraft();
  return draft && draft.templateId === templateId ? draft : null;
}

export function saveWorkoutDraft(draft: WorkoutDraft): void {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage quota errors
  }
}

export function clearWorkoutDraft(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
