"""
Configuración de Django para Mi Libreta (mini PC / red local).

Variables de entorno opcionales:
  MI_LIBRETA_DB_NAME      nombre de la base de datos PostgreSQL (por defecto mi_libreta)
  MI_LIBRETA_DB_USER      usuario de PostgreSQL (por defecto mi_libreta)
  MI_LIBRETA_DB_PASSWORD  contraseña de PostgreSQL (por defecto mi_libreta)
  MI_LIBRETA_DB_HOST      servidor de PostgreSQL (por defecto 127.0.0.1)
  MI_LIBRETA_DB_PORT      puerto de PostgreSQL (por defecto 5433)
  MI_LIBRETA_TZ           zona horaria IANA (por defecto Europe/Madrid)
  MI_LIBRETA_DIST      carpeta con la web construida (por defecto ../dist)
  MI_LIBRETA_DEBUG     "1" para modo desarrollo de Django
  DJANGO_SECRET_KEY    clave secreta (si no se define, se usa una de desarrollo)
  MI_LIBRETA_HOSTS     hosts permitidos separados por comas (por defecto *)
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent      # .../backend
PROJECT_ROOT = BASE_DIR.parent                         # .../tasks-app

SECRET_KEY = os.environ.get(
    'DJANGO_SECRET_KEY',
    'mi-libreta-clave-de-desarrollo-solo-para-uso-familiar-no-es-un-secreto-real',
)

DEBUG = os.environ.get('MI_LIBRETA_DEBUG', '0') == '1'

ALLOWED_HOSTS = [h.strip() for h in os.environ.get('MI_LIBRETA_HOSTS', '*').split(',') if h.strip()]

INSTALLED_APPS = [
    'django.contrib.staticfiles',
    'libreta.apps.LibretaConfig',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'libreta.middleware.CorsApiMiddleware',
    'django.middleware.common.CommonMiddleware',
]

ROOT_URLCONF = 'milibreta.urls'

TEMPLATES = []

WSGI_APPLICATION = 'milibreta.wsgi.application'
ASGI_APPLICATION = 'milibreta.asgi.application'

# ── Base de datos: PostgreSQL ──
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.environ.get('MI_LIBRETA_DB_NAME', 'mi_libreta'),
        'USER': os.environ.get('MI_LIBRETA_DB_USER', 'mi_libreta'),
        'PASSWORD': os.environ.get('MI_LIBRETA_DB_PASSWORD', 'mi_libreta'),
        'HOST': os.environ.get('MI_LIBRETA_DB_HOST', '127.0.0.1'),
        'PORT': os.environ.get('MI_LIBRETA_DB_PORT', '5433'),
        'CONN_MAX_AGE': 60,
        'OPTIONS': {
            # Si PostgreSQL no está en marcha, avisa pronto en vez de colgarse.
            'connect_timeout': 5,
        },
    }
}

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

LANGUAGE_CODE = 'es'
TIME_ZONE = os.environ.get('MI_LIBRETA_TZ', 'Europe/Madrid')
USE_TZ = True
USE_I18N = False

# ── Archivos estáticos y web construida (dist/) ──
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATIC_ROOT.mkdir(parents=True, exist_ok=True)

DIST_DIR = Path(os.environ.get('MI_LIBRETA_DIST', PROJECT_ROOT / 'dist'))

# WhiteNoise sirve los archivos de dist/ (assets/, favicon.svg, manifest...) en la raíz.
WHITENOISE_ROOT = str(DIST_DIR)
WHITENOISE_INDEX_FILE = False
WHITENOISE_AUTOREFRESH = DEBUG
