"""Vistas HTTP: la API JSON y el servicio de la web construida (dist/)."""
import json
import logging

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.views.decorators.csrf import csrf_exempt

from .services import ApiError, execute, now_ms

logger = logging.getLogger(__name__)


def _json(obj: dict, status: int = 200) -> JsonResponse:
    return JsonResponse(obj, status=status, json_dumps_params={'ensure_ascii': False})


@csrf_exempt
def api(request: HttpRequest) -> HttpResponse:
    """
    GET  /api  → comprobación de salud.
    POST /api  → { "action": "...", ... } → { "ok": true, ...datos, "now": ms }
    """
    now = now_ms()

    if request.method == 'GET':
        return _json(
            {
                'ok': True,
                'service': 'mi-libreta',
                'message': 'El servidor de Mi Libreta está funcionando. Ábrelo desde la app.',
                'now': now,
            }
        )

    if request.method != 'POST':
        return _json(
            {'ok': False, 'error': 'METHOD_NOT_ALLOWED', 'message': 'Método no permitido.', 'now': now},
            status=405,
        )

    try:
        raw = request.body.decode('utf-8') if request.body else '{}'
        payload = json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return _json({'ok': False, 'error': 'BAD_REQUEST', 'message': 'La petición no es válida.', 'now': now})

    if not isinstance(payload, dict):
        return _json({'ok': False, 'error': 'BAD_REQUEST', 'message': 'La petición no es válida.', 'now': now})

    action = payload.get('action')
    action = action if isinstance(action, str) else ''
    if not action:
        return _json(
            {'ok': False, 'error': 'BAD_REQUEST', 'message': 'La petición no es válida (falta la acción).', 'now': now}
        )

    try:
        data, action_now = execute(action, payload, now)
    except ApiError as err:
        return _json({'ok': False, 'error': err.code, 'message': err.message, 'now': now})
    except Exception as err:  # noqa: BLE001 — último cortafuegos para no romper la app
        logger.exception('Error inesperado ejecutando la acción %s', action)
        return _json(
            {
                'ok': False,
                'error': 'ERROR',
                'message': f'Algo ha fallado en el servidor: {err}',
                'now': now,
            },
            status=500,
        )

    return _json({'ok': True, **data, 'now': action_now})


def index(request: HttpRequest) -> HttpResponse:
    """Sirve la web construida (dist/index.html). Los assets los sirve WhiteNoise."""
    index_file = settings.DIST_DIR / 'index.html'
    if not index_file.exists():
        return HttpResponse(
            '<!doctype html><html lang="es"><meta charset="utf-8"><title>Mi Libreta</title>'
            '<body style="font-family:system-ui;max-width:40rem;margin:3rem auto;line-height:1.5">'
            '<h1>Mi Libreta</h1><p>El servidor está funcionando, pero falta construir la web.</p>'
            '<p>En la carpeta del proyecto ejecuta <code>npm install</code> y <code>npm run build</code>, '
            'y vuelve a cargar esta página.</p></body></html>',
            status=503,
            content_type='text/html; charset=utf-8',
        )
    return HttpResponse(index_file.read_bytes(), content_type='text/html; charset=utf-8')
