import { IS_DEMO, POLL_DEMO_MS, POLL_REMOTE_MS } from '../config';
import { setServerNow } from './clock';
import { mockCall } from './mockBackend';
import { ApiError, remoteCall } from './remoteBackend';

export { ApiError };

export const IS_DEMO_MODE = IS_DEMO;
export const POLL_MS = IS_DEMO ? POLL_DEMO_MS : POLL_REMOTE_MS;

/**
 * Punto único de comunicación con el backend (Google Apps Script o demo local).
 * Devuelve los datos si todo va bien; lanza ApiError con un mensaje en español.
 */
export async function callApi<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T & { now: number }> {
  const raw = IS_DEMO ? await mockCall(action, payload) : await remoteCall(action, payload);
  const now = typeof raw.now === 'number' ? raw.now : Date.now();
  setServerNow(now);
  if (raw.ok !== true) {
    const code = typeof raw.error === 'string' ? raw.error : 'ERROR';
    const message = typeof raw.message === 'string' ? raw.message : 'Algo ha fallado. Inténtalo de nuevo.';
    throw new ApiError(code, message);
  }
  return { ...(raw as T), now } as T & { now: number };
}
