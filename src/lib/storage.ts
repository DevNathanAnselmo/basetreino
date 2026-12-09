import { openDB } from 'idb';
import { generateWorkoutPlan, migrateLegacyTemplates } from './workoutGenerator';
import type { AppState, GeneratorPreferences, WorkoutDraft } from '../types';

export type { WorkoutDraft };

const STORAGE_KEY = 'basetreino_state_v2';
const DRAFT_STORAGE_KEY = 'basetreino_active_draft_v1';
const IDB_NAME = 'basetreino-db';
const IDB_STORE = 'kv';

export const DEFAULT_PREFERENCES: GeneratorPreferences = {
  daysPerWeek: 3,
  sessionMinutes: 45,
  goal: 'running_support',
  kneeProtection: true,
  equipmentAccess: 'full_gym',
};

let dbPromise: ReturnType<typeof openDB> | null = null;

function getIdb() {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB(IDB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      },
    });
  }
  return dbPromise;
}

async function idbPut(key: string, value: unknown): Promise<void> {
  try {
    const db = getIdb();
    if (!db) return;
    await (await db).put(IDB_STORE, value, key);
  } catch {
    // ignore IndexedDB errors in restricted contexts
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = getIdb();
    if (!db) return null;
    return ((await (await db).get(IDB_STORE, key)) as T | undefined) ?? null;
  } catch {
    return null;
  }
}

async function idbDelete(key: string): Promise<void> {
  try {
    const db = getIdb();
    if (!db) return;
    await (await db).delete(IDB_STORE, key);
  } catch {
    // ignore
  }
}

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

function normalizeParsedState(parsed: Partial<AppState> | null | undefined): AppState {
  if (!parsed) return createDefaultState();
  const prefs: GeneratorPreferences = {
    ...DEFAULT_PREFERENCES,
    ...(parsed.preferences || {}),
  };
  const templates = migrateLegacyTemplates(
    Array.isArray(parsed.templates) && parsed.templates.length > 0
      ? parsed.templates
      : generateWorkoutPlan(prefs)
  );
  const history = Array.isArray(parsed.history) ? parsed.history : [];
  const activeTemplateId =
    typeof parsed.activeTemplateId === 'string' &&
    templates.some((t) => t.id === parsed.activeTemplateId)
      ? parsed.activeTemplateId
      : templates[0]?.id || 'treino-a';

  const lastWeights =
    parsed.lastWeights && typeof parsed.lastWeights === 'object'
      ? parsed.lastWeights
      : undefined;

  return {
    preferences: prefs,
    templates,
    history,
    activeTemplateId,
    ...(lastWeights ? { lastWeights } : {}),
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
  };
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return normalizeParsedState(JSON.parse(raw) as Partial<AppState>);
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
  void idbPut(STORAGE_KEY, state);
}

/**
 * Restaura do IndexedDB caso o localStorage tenha sido limpo pelo navegador no celular,
 * ou caso o IndexedDB possua uma revisão mais recente/completa.
 */
export async function hydrateAppStateFromIdb(current: AppState): Promise<{
  state: AppState | null;
  draft: WorkoutDraft | null;
}> {
  const [idbStateRaw, idbDraft] = await Promise.all([
    idbGet<Partial<AppState>>(STORAGE_KEY),
    idbGet<WorkoutDraft>(DRAFT_STORAGE_KEY),
  ]);

  let restoredState: AppState | null = null;
  if (idbStateRaw) {
    const candidate = normalizeParsedState(idbStateRaw);
    const curTs = current.updatedAt || 0;
    const idbTs = candidate.updatedAt || 0;
    if (
      (current.history.length === 0 && candidate.history.length > 0) ||
      idbTs > curTs
    ) {
      restoredState = candidate;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(candidate));
      } catch {
        // ignore
      }
    }
  } else if (current.history.length > 0 || (current.updatedAt || 0) > 0) {
    void idbPut(STORAGE_KEY, current);
  }

  let restoredDraft: WorkoutDraft | null = null;
  if (idbDraft && idbDraft.templateId && idbDraft.logsBySlot) {
    const curDraft = loadAnyWorkoutDraft();
    if (!curDraft || (idbDraft.updatedAt || 0) > (curDraft.updatedAt || 0)) {
      restoredDraft = idbDraft;
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(idbDraft));
      } catch {
        // ignore
      }
    }
  }

  return { state: restoredState, draft: restoredDraft };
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
  void idbPut(DRAFT_STORAGE_KEY, draft);
}

export function clearWorkoutDraft(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  void idbDelete(DRAFT_STORAGE_KEY);
}
