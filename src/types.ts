export type MuscleGroupId =
  | 'gluteos'
  | 'quadriceps'
  | 'posteriores'
  | 'panturrilha'
  | 'core'
  | 'peito'
  | 'costas'
  | 'ombros'
  | 'bracos';

export type EquipmentType = 'maquina' | 'polia' | 'halteres' | 'peso_corporal';

export interface ExerciseInfo {
  id: string;
  name: string;
  muscleGroup: MuscleGroupId;
  primaryMuscles: MuscleGroupId[];
  secondaryMuscles: MuscleGroupId[];
  equipment: EquipmentType;
  equipmentLabel: string;
  kneeFriendly: boolean;
  runnerBenefit: string;
  setup: string[];
  steps: string[];
  mistakes: string[];
  breathing: string;
  substitutes: string[];
  defaultSets: number;
  defaultRepMin: number;
  defaultRepMax: number;
  defaultRestSec: number;
  defaultLoadKg: number;
  unilateral?: boolean;
}

export interface WorkoutExerciseSlot {
  slotId: string;
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  whyHere?: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  subtitle: string;
  estimatedMinutes: number;
  exercises: WorkoutExerciseSlot[];
}

export interface GeneratorPreferences {
  daysPerWeek: 2 | 3 | 4;
  sessionMinutes: 35 | 45 | 60;
  goal: 'running_support' | 'balanced' | 'hypertrophy';
  kneeProtection: boolean;
  equipmentAccess: 'full_gym' | 'dumbbells_only';
}

export interface LoggedSet {
  setNumber: number;
  weightKg: number;
  reps: number;
  completed: boolean;
  rir?: 0 | 1 | 2 | 3 | 4;
  leftWeightKg?: number;
  leftReps?: number;
}

export interface LoggedExercise {
  exerciseId: string;
  exerciseName: string;
  sets: LoggedSet[];
  easyFinish?: boolean;
}

export interface CompletedWorkoutSession {
  id: string;
  templateId: string;
  templateName: string;
  dateIso: string;
  completedAt: string;
  durationSec: number;
  totalVolumeKg: number;
  totalSets: number;
  exercises: LoggedExercise[];
  notes?: string;
}

export interface WorkoutDraft {
  templateId: string;
  logsBySlot: Record<string, { sets: LoggedSet[]; easyFinish: boolean }>;
  notes: string;
  elapsedSec: number;
  updatedAt?: number;
}

export interface RememberedLoad {
  weightKg: number;
  reps?: number;
  updatedAt?: number;
}

export interface AppState {
  preferences: GeneratorPreferences;
  templates: WorkoutTemplate[];
  history: CompletedWorkoutSession[];
  activeTemplateId: string;
  lastWeights?: Record<string, RememberedLoad>;
  updatedAt?: number;
}
