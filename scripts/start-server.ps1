# Arranca Mi Libreta en la mini PC (Windows): prepara Python, construye la web
# si hace falta, aplica las migraciones y levanta el servidor en el puerto 8000.
#
# Uso:  .\scripts\start-server.ps1      (o doble clic en scripts\start-server.bat)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$venv = Join-Path $root '.venv'
$venvPython = Join-Path $venv 'Scripts\python.exe'

if (-not (Test-Path $venvPython)) {
  Write-Host '· Creando el entorno virtual de Python (.venv)…'
  if (Get-Command py -ErrorAction SilentlyContinue) {
    py -3 -m venv $venv
  } elseif (Get-Command python -ErrorAction SilentlyContinue) {
    python -m venv $venv
  } else {
    throw 'No encuentro Python. Instala Python 3.10 o superior desde https://www.python.org/downloads/ y marca "Add python.exe to PATH".'
  }
}

Write-Host '· Instalando dependencias del backend…'
& $venvPython -m pip install --disable-pip-version-check -q -r backend\requirements.txt

if (-not (Test-Path (Join-Path $root 'dist\index.html'))) {
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'Falta la web construida (carpeta dist/) y Node.js no está instalado. Instala Node.js 22 o superior y vuelve a ejecutar este script.'
  }
  Write-Host '· Construyendo la web (solo hace falta la primera vez)…'
  if (-not (Test-Path (Join-Path $root 'node_modules'))) { npm ci }
  npm run build
}

Write-Host '· Preparando la base de datos (PostgreSQL)…'
& $venvPython backend\manage.py migrate --noinput | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw 'No se pudo conectar con PostgreSQL. Arranca PostgreSQL (por ejemplo: docker compose up -d db) o revisa las variables MI_LIBRETA_DB_*.'
}

$port = if ($env:MI_LIBRETA_PORT) { $env:MI_LIBRETA_PORT } else { '8000' }

Write-Host ''
Write-Host '  Mi Libreta está en marcha:'
Write-Host "    En esta mini PC:  http://localhost:$port"
Write-Host "    Desde el móvil:   http://IP-DE-LA-MINI-PC:$port   (en la misma wifi)"
Write-Host '  Para parar el servidor: Ctrl + C'
Write-Host ''

$waitress = Join-Path $venv 'Scripts\waitress-serve.exe'
Push-Location (Join-Path $root 'backend')
try {
  & $waitress "--listen=0.0.0.0:$port" milibreta.wsgi:application
} finally {
  Pop-Location
}
