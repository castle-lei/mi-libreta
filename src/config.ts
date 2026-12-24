// ─────────────────────────────────────────────────────────────────────────────
//  CONFIGURACIÓN
//  Pega aquí la URL de tu "Aplicación web" de Google Apps Script (termina en /exec).
//  Tienes los pasos completos en el README.md (apartado "Conectar con Google").
//
//  Si lo dejas vacío ('') la app arranca en MODO DEMO: todo funciona, pero las
//  cuentas y tareas se guardan solo en este navegador (no se sincronizan).
// ─────────────────────────────────────────────────────────────────────────────
export const APPS_SCRIPT_URL = '';

export const IS_DEMO = !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(APPS_SCRIPT_URL.trim());

/** Cada cuánto se pregunta al servidor en busca de cambios (ms). */
export const POLL_REMOTE_MS = 2500;
export const POLL_DEMO_MS = 900;
