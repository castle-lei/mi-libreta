import { API_URL } from '../config';

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

/**
 * Llama al backend Django (POST /api con { action, ...datos }).
 * El servidor responde siempre JSON: { ok: true, ...datos, now } o
 * { ok: false, error, message, now }.
 */
export async function remoteCall(
  action: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(
      'NETWORK',
      'No hay conexión con el servidor. Comprueba que la mini PC esté encendida y en la misma red.',
    );
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }

  // La API devuelve su propio JSON aunque el error sea de negocio (ok: false).
  if (data && typeof data === 'object' && typeof (data as { ok?: unknown }).ok === 'boolean') {
    return data as Record<string, unknown>;
  }

  if (!res.ok) {
    throw new ApiError('NETWORK', `El servidor respondió con un error (${res.status}).`);
  }
  throw new ApiError(
    'BAD_RESPONSE',
    'La respuesta del servidor no es válida. Comprueba que la dirección del backend sea correcta.',
  );
}
