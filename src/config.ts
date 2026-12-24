// ─────────────────────────────────────────────────────────────────────────────
//  CONFIGURACIÓN
//
//  API_URL es la dirección del backend Django (por ejemplo '/api' si la web la
//  sirve el propio Django, o 'http://192.168.1.50:8000/api' si la web se sirve
//  desde otro sitio). Se define con la variable de entorno VITE_API_URL:
//
//    · npm run build      → usa .env.production (VITE_API_URL=/api)
//    · npm run dev:api    → usa .env.api        (VITE_API_URL=/api, con proxy a Django)
//    · npm run dev        → sin variable        → MODO DEMO
//
//  Si API_URL queda vacía, la app arranca en MODO DEMO: todo funciona, pero las
//  cuentas y tareas se guardan solo en este navegador (no se sincronizan).
// ─────────────────────────────────────────────────────────────────────────────
const rawApiUrl = (import.meta.env.VITE_API_URL ?? '').trim();
export const API_URL = rawApiUrl.replace(/\/+$/, '');

export const IS_DEMO = API_URL === '';

/** Cada cuánto se pregunta al servidor en busca de cambios (ms). */
export const POLL_REMOTE_MS = 2500;
export const POLL_DEMO_MS = 900;
