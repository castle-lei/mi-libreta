import { IS_DEMO } from '../config';
import type { Account } from './types';

const KEY = 'mi-libreta-session-v1';

// En modo demo la sesión va por pestaña (sessionStorage): así puedes abrir dos
// pestañas y entrar como padre/madre en una e hijo/hija en la otra.
// Con el servidor conectado se guarda en el dispositivo (localStorage) para no
// tener que escribir el Gmail cada vez.
function storage(): Storage | null {
  try {
    return IS_DEMO ? window.sessionStorage : window.localStorage;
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
