import { useEffect, useState } from 'react';
import { serverNow } from './clock';

/** Devuelve la hora del servidor y se actualiza cada `interval` ms. */
export function useNow(interval = 500): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const id = window.setInterval(() => setNow(serverNow()), interval);
    return () => window.clearInterval(id);
  }, [interval]);
  return now;
}
