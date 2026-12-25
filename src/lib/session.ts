import type { Account } from './types';

const KEY = 'mi-libreta-session-v1';

// La sesión se guarda en el dispositivo (localStorage) para no tener que
// escribir el Gmail cada vez.
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSession(): Account | null {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return null;
    const acc = JSON.parse(raw) as Account;
    if (!acc || typeof acc.id !== 'string' || typeof acc.role !== 'string') return null;
    return acc;
  } catch {
    return null;
  }
}

export function saveSession(account: Account | null): void {
  try {
    if (account) storage()?.setItem(KEY, JSON.stringify(account));
    else storage()?.removeItem(KEY);
  } catch {
    // almacenamiento no disponible (modo privado muy restrictivo)
  }
}
