import type { AppState, WorkoutDraft } from '../types';

const CLOUD_SYNC_CONFIG_KEY = 'basetreino_cloud_sync_v1';

export interface CloudSyncConfig {
  workerUrl: string;
  syncKey: string;
}

export interface CloudSyncPayload {
  state: AppState;
  draft: WorkoutDraft | null;
  updatedAt: number;
}

export function normalizeWorkerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function toWsUrl(config: CloudSyncConfig): string {
  const wsBase = config.workerUrl.replace(/^http/i, 'ws');
  return `${wsBase}/ws?token=${encodeURIComponent(config.syncKey)}`;
}

export function loadCloudSyncConfig(): CloudSyncConfig | null {
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
    const workerUrl = normalizeWorkerUrl(parsed.workerUrl || '');
    const syncKey = String(parsed.syncKey || '').trim();
    if (!workerUrl || !syncKey) return null;
    return { workerUrl, syncKey };
  } catch {
    return null;
  }
}

export function saveCloudSyncConfig(config: CloudSyncConfig): CloudSyncConfig {
  const normalized: CloudSyncConfig = {
    workerUrl: normalizeWorkerUrl(config.workerUrl),
    syncKey: config.syncKey.trim(),
  };
  try {
    localStorage.setItem(CLOUD_SYNC_CONFIG_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function clearCloudSyncConfig(): void {
  try {
    localStorage.removeItem(CLOUD_SYNC_CONFIG_KEY);
  } catch {
    // ignore storage errors
  }
}

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function buildPairingUrl(config: CloudSyncConfig): string {
  const encoded = encodeURIComponent(encodeBase64Utf8(JSON.stringify(config)));
  return `${window.location.origin}${window.location.pathname}#sync=${encoded}`;
}

/**
 * Checks `#sync=...` in the URL hash (never sent to servers), saves the sync config,
 * and cleans the hash from the address bar.
 */
export function consumePairingFromHash(): CloudSyncConfig | null {
  try {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#sync=')) return null;
    const rawParam = hash.slice('#sync='.length);
    const decoded = JSON.parse(
      decodeBase64Utf8(decodeURIComponent(rawParam))
    ) as Partial<CloudSyncConfig>;
    if (!decoded.workerUrl || !decoded.syncKey) return null;
    const saved = saveCloudSyncConfig({
      workerUrl: decoded.workerUrl,
      syncKey: decoded.syncKey,
    });
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    return saved;
  } catch {
    return null;
  }
}

export async function pullCloudState(
  config: CloudSyncConfig
): Promise<{ data: CloudSyncPayload | null }> {
  const res = await fetch(`${config.workerUrl}/sync`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${config.syncKey}`,
    },
    cache: 'no-store',
  });
  if (res.status === 401) {
    throw new Error('Chave de sincronização inválida.');
  }
  if (!res.ok) {
    throw new Error(`Erro ao baixar da nuvem (${res.status}).`);
  }
  const json = (await res.json()) as { data: CloudSyncPayload | null };
  return { data: json.data ?? null };
}

export async function pushCloudState(
  config: CloudSyncConfig,
  state: AppState,
  draft: WorkoutDraft | null,
  force = false
): Promise<{ conflict: boolean; data: CloudSyncPayload }> {
  const updatedAt = Math.max(state.updatedAt || 0, draft?.updatedAt || 0) || Date.now();
  const res = await fetch(`${config.workerUrl}/sync`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.syncKey}`,
    },
    body: JSON.stringify({
      state: { ...state, updatedAt },
      draft,
      updatedAt,
      force,
    }),
  });
  if (res.status === 401) {
    throw new Error('Chave de sincronização inválida.');
  }
  if (!res.ok) {
    throw new Error(`Erro ao enviar para nuvem (${res.status}).`);
  }
  const json = (await res.json()) as { conflict: boolean; data: CloudSyncPayload };
  return json;
}

export async function analyzeMachinePhoto(
  config: CloudSyncConfig,
  imageBase64: string,
  mimeType: string,
  availableExercises: Array<{ id: string; name: string }>,
  kneeProtection: boolean
): Promise<{ analysis: string }> {
  const res = await fetch(`${config.workerUrl}/ai/machine`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.syncKey}`,
    },
    body: JSON.stringify({
      imageBase64,
      mimeType,
      availableExercises,
      kneeProtection,
    }),
  });
  const json = (await res.json()) as { ok?: boolean; analysis?: string; error?: string };
  if (!res.ok || !json.analysis) {
    throw new Error(json.error || `Erro ao analisar aparelho (${res.status}).`);
  }
  return { analysis: json.analysis };
}
