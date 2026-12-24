import { useCallback, useEffect, useRef, useState } from 'react';
import { callApi, POLL_MS } from './api';

export interface SyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

/**
 * Mantiene los datos sincronizados: pregunta al servidor cada pocos segundos,
 * al volver a la pestaña y siempre que se llama a `refresh()` tras un cambio.
 */
export function useSync<T>(payload: Record<string, unknown> | null): SyncState<T> & { refresh: () => Promise<void> } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  const seq = useRef(0);
  const key = payload ? JSON.stringify(payload) : '';

  const refresh = useCallback(async () => {
    const p = payloadRef.current;
    if (!p) return;
    const mine = ++seq.current;
    try {
      const res = await callApi<T>('sync', p);
      if (mine !== seq.current) return;
      setData(res as T);
      setError(null);
    } catch (e) {
      if (mine !== seq.current) return;
      setError(e instanceof Error ? e.message : 'Sin conexión');
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    let timer = 0;

    const schedule = () => {
      timer = window.setTimeout(() => {
        if (!alive) return;
        if (document.visibilityState === 'visible') void loop();
        else schedule();
      }, POLL_MS);
    };
    const loop = async () => {
      await refresh();
      if (alive) schedule();
    };

    void loop();

    const onWake = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);

    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [key, refresh]);

  return { data, error, loading, refresh };
}
