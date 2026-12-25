// ─────────────────────────────────────────────────────────────────────────────
//  CONFIGURACIÓN
//
//  API_URL es la dirección del backend Django. Por defecto '/api': sirve tanto
//  cuando la web la sirve el propio Django en la mini PC como en desarrollo
//  (Vite reenvía /api a Django en el puerto 8010). Si algún día separas la web del
//  backend, define VITE_API_URL (por ejemplo 'http://192.168.1.50:8010/api').
// ─────────────────────────────────────────────────────────────────────────────
const rawApiUrl = (import.meta.env.VITE_API_URL ?? '/api').trim();
export const API_URL = (rawApiUrl || '/api').replace(/\/+$/, '');

/** Cada cuánto se pregunta al servidor en busca de cambios (ms). */
export const POLL_MS = 2500;
