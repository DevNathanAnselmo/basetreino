/**
 * Gerenciador resiliente de Screen Wake Lock (inspirado no padrão de openGym/wakelock.js).
 * Mantém a tela acesa durante o treino ativo e re-adquire o lock automaticamente quando o usuário
 * retorna à aba/app após checar outra tela.
 */

let sentinel: WakeLockSentinel | null = null;
let holders = 0;
let pending = false;

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

async function acquire(): Promise<void> {
  if (!holders || sentinel || pending || !isWakeLockSupported()) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  pending = true;
  try {
    const s = await navigator.wakeLock.request('screen');
    if (!holders) {
      s.release().catch(() => {});
      return;
    }
    sentinel = s;
    s.addEventListener('release', () => {
      if (sentinel === s) sentinel = null;
    });
  } catch {
    sentinel = null;
  } finally {
    pending = false;
  }
}

function onVisibilityChange(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    void acquire();
  }
}

export function requestWakeLock(): void {
  if (holders === 0 && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  holders += 1;
  void acquire();
}

export function releaseWakeLock(): void {
  if (holders <= 0) return;
  holders -= 1;
  if (holders > 0) return;
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }
  if (sentinel) {
    const s = sentinel;
    sentinel = null;
    s.release().catch(() => {});
  }
}
