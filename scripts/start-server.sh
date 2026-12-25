#!/usr/bin/env bash
# Arranca Mi Libreta en la mini PC (Linux / macOS): prepara Python, construye
# la web si hace falta, aplica las migraciones y levanta el servidor en el 8000.
#
# Uso:  ./scripts/start-server.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [ ! -x .venv/bin/python ]; then
  echo "· Creando el entorno virtual de Python (.venv)…"
  python3 -m venv .venv
fi

echo "· Instalando dependencias del backend…"
.venv/bin/python -m pip install --disable-pip-version-check -q -r backend/requirements.txt

if [ ! -f dist/index.html ]; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "Falta la web construida (dist/) y Node.js no está instalado. Instala Node.js 22 o superior y vuelve a ejecutar este script." >&2
    exit 1
  fi
  echo "· Construyendo la web (solo hace falta la primera vez)…"
  [ -d node_modules ] || npm ci
  npm run build
fi

echo "· Preparando la base de datos (PostgreSQL)…"
if ! .venv/bin/python backend/manage.py migrate --noinput >/dev/null; then
  echo "No se pudo conectar con PostgreSQL. Arranca PostgreSQL (por ejemplo: docker compose up -d db) o revisa las variables MI_LIBRETA_DB_*." >&2
  exit 1
fi

PORT="${MI_LIBRETA_PORT:-8000}"

echo
echo "  Mi Libreta está en marcha:"
echo "    En esta mini PC:  http://localhost:$PORT"
echo "    Desde el móvil:   http://IP-DE-LA-MINI-PC:$PORT   (en la misma wifi)"
echo "  Para parar el servidor: Ctrl + C"
echo

cd backend
exec ../.venv/bin/waitress-serve --listen="0.0.0.0:$PORT" milibreta.wsgi:application
