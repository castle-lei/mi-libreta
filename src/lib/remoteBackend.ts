import { APPS_SCRIPT_URL } from '../config';

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

/**
 * Llama a la aplicación web de Google Apps Script.
 * Se envía como text/plain para que el navegador no haga la petición previa
 * de CORS (preflight), que Apps Script no sabe responder.
 */
export async function remoteCall(
  action: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...payload }),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('NETWORK', 'No hay conexión con el servidor. Comprueba tu internet.');
  }
  if (!res.ok) {
    throw new ApiError('NETWORK', `El servidor respondió con un error (${res.status}).`);
  }
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ApiError(
      'BAD_RESPONSE',
      'La respuesta del servidor no es válida. Revisa que la implementación de Apps Script sea accesible para "cualquier persona".',
    );
  }
}
