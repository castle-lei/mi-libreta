# 📒 Mi Libreta · Tareas en familia

Una libreta de tareas para casa con aspecto de **hoja de cuaderno sobre un escritorio de madera**:
renglones negros, una línea azul de margen, letra manuscrita y una raya roja dibujada a mano que separa
lo que queda por hacer de lo que ya está hecho. El logo es una libreta sonriente con sombrero de paja, y en
cada hoja hay un dibujo a lápiz que la goma va borrando de abajo arriba con cada tarea que se completa.

- **Padre/madre** (Papá o Mamá) crea su cuenta, añade a sus hijos con su Gmail y les apunta tareas.
- **Hijo/hija** (Hijo o Hija) entra con el Gmail que le puso su padre o madre y ve sus tareas al instante,
  con la etiqueta **«de Mamá»** o **«de Papá»**.
- **Dos accesos separados** en la pantalla de entrada: uno para **Padre / Madre** y otro para **Hijo / Hija**.
- **Varios hijos** a la vez, cada uno con su pestaña en la libreta del padre/madre.
- **Temporizador** real: «1 hora de inglés», «20 min de ordenar»… El hijo pulsa *Iniciar* / *Pausar*;
  al llegar a 0 suena una **campanita** y la tarea se marca hecha sola y cae por debajo de la raya.
- **Lo que no se hace, pasa al día siguiente**:
  - Las tareas normales se arrastran con la etiqueta «de ayer» / «de hace 2 días».
  - Las que tienen reloj **acumulan el tiempo que faltó**: 1 h de inglés con 40 min hechos hoy → mañana
    pide **1 h 20 min** (2 h de objetivo − 40 min ya hechos). Si no se hizo nada, mañana pide 2 h.
- El padre/madre ve el progreso **en directo** (incluido el reloj en marcha) y puede **corregir, editar o borrar**
  cualquier tarea; también marcar o deshacer.
- **Clave de 4 números** opcional para el padre/madre (evita que un hijo entre en su perfil y cambie tareas).
- Funciona en móvil y en ordenador, y se puede **instalar como app** en la pantalla de inicio.

**Arquitectura:** React + Vite (web) → **Django** (API Python) → **PostgreSQL** (base de datos).
Todo corre en una mini PC de la casa; los móviles entran por la wifi. No hace falta ninguna cuenta de Google
ni servicio en la nube.

```
Móvil / PC  ──(wifi)──▶  Mini PC: Django (Waitress) ──▶ PostgreSQL
                          └── sirve también la web construida (dist/)
```

---

## 1. Arrancarla en la mini PC

Requisitos en la mini PC:

- **Python 3.10 o superior** ([python.org](https://www.python.org/downloads/); en Windows marca *Add python.exe to PATH*).
- **PostgreSQL 13 o superior** en marcha. Puedes instalarlo como servicio o, si tienes Docker, arrancarlo con
  `docker compose up -d db` (crea la base de datos, el usuario y la contraseña por defecto: `mi_libreta`).
- **Node.js 22 o superior** solo para construir la web la primera vez (o copia la carpeta `dist/` ya construida).

### La forma fácil

- **Windows:** doble clic en `scripts\start-server.bat` (o en PowerShell: `.\scripts\start-server.ps1`).
- **Linux / macOS:** `chmod +x scripts/start-server.sh && ./scripts/start-server.sh`

El script crea el entorno virtual `.venv`, instala Django/Waitress/psycopg, construye la web si falta, aplica las
migraciones en PostgreSQL y arranca el servidor. La primera vez tarda un poco; después es casi instantáneo.

Verás algo así:

```
  Mi Libreta está en marcha:
    En esta mini PC:  http://localhost:8010
    Desde el móvil:   http://IP-DE-LA-MINI-PC:8010   (en la misma wifi)
```

- En la mini PC: abre `http://localhost:8010`.
- En el móvil u otro ordenador de la misma wifi: `http://IP-DE-LA-MINI-PC:8010`
  (la IP la ves con `ipconfig` en Windows o `ip addr` / `hostname -I` en Linux).
- La primera vez Windows preguntará por el cortafuegos: permite el acceso en **redes privadas**.
- Para pararlo: `Ctrl + C` en la ventana.

La base de datos está en **PostgreSQL** (por defecto `mi_libreta`, usuario `mi_libreta`, en `127.0.0.1:5433`).
Ahí quedan las cuentas y las tareas; no se borra al reiniciar.

### A mano (si prefieres ver cada paso)

```bash
# PostgreSQL tiene que estar en marcha (por ejemplo: docker compose up -d db)
# y la base de datos y el usuario deben existir (ver variables más abajo).
python -m venv .venv
# Windows:  .venv\Scripts\python -m pip install -r backend\requirements.txt
# Linux:    .venv/bin/python -m pip install -r backend\requirements.txt
npm ci
npm run build
# Windows:
.venv\Scripts\python backend\manage.py migrate
cd backend
..\.venv\Scripts\waitress-serve --listen=0.0.0.0:8010 milibreta.wsgi:application
# Linux:
.venv/bin/python backend/manage.py migrate
cd backend
../.venv/bin/waitress-serve --listen=0.0.0.0:8010 milibreta.wsgi:application
```

Para probar el servidor con el recargado automático de Django (solo desarrollo):

```bash
cd backend
..\.venv\Scripts\python manage.py runserver 0.0.0.0:8010
```

### Configuración (variables de entorno, todas opcionales)

| Variable | Para qué sirve | Por defecto |
| --- | --- | --- |
| `MI_LIBRETA_PORT` | Puerto del servidor (solo la usan los scripts de arranque) | `8010` |
| `MI_LIBRETA_TZ` | Zona horaria para el cambio de día (el arrastre ocurre a medianoche) | `Europe/Madrid` |
| `MI_LIBRETA_DB_NAME` | Nombre de la base de datos PostgreSQL | `mi_libreta` |
| `MI_LIBRETA_DB_USER` | Usuario de PostgreSQL | `mi_libreta` |
| `MI_LIBRETA_DB_PASSWORD` | Contraseña de PostgreSQL | `mi_libreta` |
| `MI_LIBRETA_DB_HOST` | Servidor de PostgreSQL | `127.0.0.1` |
| `MI_LIBRETA_DB_PORT` | Puerto de PostgreSQL | `5433` |
| `MI_LIBRETA_HOSTS` | Hosts permitidos, separados por comas | `*` (cualquiera de la red) |
| `DJANGO_SECRET_KEY` | Clave interna de Django | una de desarrollo |
| `MI_LIBRETA_DIST` | Carpeta de la web construida | `dist/` |
| `MI_LIBRETA_DEBUG` | `1` para modo desarrollo de Django | `0` |

Ejemplo para Cuba: define `MI_LIBRETA_TZ=America/Havana` antes de arrancar (en PowerShell:
`$env:MI_LIBRETA_TZ='America/Havana'`; en Linux: `MI_LIBRETA_TZ=America/Havana ./scripts/start-server.sh`).

### Copias de seguridad

```bash
.venv\Scripts\python backend\manage.py respaldar     # crea backend/backups/milibreta-AAAAMMDD-HHMMSS.json
```

Para restaurar (sustituye los datos actuales):

```bash
.venv\Scripts\python backend\manage.py restaurar backend\backups\milibreta-AAAAMMDD-HHMMSS.json
```

También puedes usar `pg_dump` y `pg_restore`/`psql` como con cualquier PostgreSQL.

### Que arranque sola al encender la mini PC

- **Windows:** *Programador de tareas* → *Crear tarea básica* → *Al iniciar el equipo* → acción
  *Iniciar un programa*: `powershell.exe` con argumentos
  `-NoProfile -ExecutionPolicy Bypass -File "E:\ruta\scripts\start-server.ps1"`.
- **Linux (systemd):** crea `/etc/systemd/system/mi-libreta.service`:

  ```ini
  [Unit]
  Description=Mi Libreta
  After=network.target

  [Service]
  WorkingDirectory=/home/USUARIO/mi-libreta
  ExecStart=/home/USUARIO/mi-libreta/scripts/start-server.sh
  Restart=on-failure

  [Install]
  WantedBy=multi-user.target
  ```

  Luego: `sudo systemctl enable --now mi-libreta`.

---

## 2. Cómo se usa

### Entrar

La pantalla de entrada tiene **dos accesos separados**:

- **Padre / Madre**: Gmail y, si la cuenta tiene, su clave de 4 números. Desde aquí también se crea la cuenta
  de padre/madre (pestaña **Crear cuenta**).
- **Hijo / Hija**: solo el Gmail que le puso su padre o madre. Si un Gmail es del otro rol, la app avisa y no
  deja entrar por la pestaña equivocada.

### Padre / madre

- **Pestañas** arriba de la hoja: una por hijo/a (con el número de tareas pendientes, un ⏱ si tiene un
  reloj en marcha y un 🔔 si dice que ya hizo alguna tarea sin reloj) y **«+ Añadir hijo/a»**.
- En la hoja, bajo el encabezado, está **el dibujo que se borra**: empieza entero y la goma lo va borrando
  con cada tarea hecha hasta que, cuando están todas, queda «¡Dibujo borrado!».
- **Nota amarilla** a la derecha (o encima, en el móvil): escribe la tarea, elige si tiene reloj
  (*Sin reloj*, 15 min, 30 min, 45 min, 1 h, 2 h o los minutos que quieras, hasta 720 = 12 h) y si es
  **Hoy** o **Mañana**. Pulsa **Apuntar tarea**.
- Cada tarea tiene un lápiz ✏️ para **editarla** y una papelera 🗑️ para **borrarla**.
- Las tareas con reloj muestran si están *Sin empezar*, *En curso* o *En pausa*, cuánto queda y cuánto es
  el objetivo total de hoy (`de 2 h`). **No se marcan a mano**: solo cuentan cuando el temporizador llega a
  cero (entonces pasan a hechas solas con la etiqueta `⏱ sola`). Si ya están hechas puedes deshacerlas.
- Cuando un hijo/a marca una tarea **sin reloj**, no pasa a hecha: te salta un **aviso amarillo con 🔔**
  («Lucía dice que ya hizo «Hacer la cama»») y suena la campanita. Desde el aviso, o desde la propia tarea
  (marcada con 🔔 *dice que ya está hecha*), puedes **✓ Confirmar** (pasa a hecha con la hora) o
  **No la hizo** (vuelve a quedar pendiente). El aviso caduca al día siguiente.
- Las tareas programadas para mañana aparecen con 🗓 y sin casilla hasta que llega su día.
- Abajo, **«Ver días anteriores»** despliega lo que se terminó en días pasados (las 30 más recientes).
- Puedes marcar/deshacer a mano las tareas **sin reloj** hechas hoy (útil si tu hijo/a lo hizo sin la app). Las
  que tienen reloj no se pueden marcar antes de tiempo: hay que dejar que el temporizador termine.

### Hijo / hija

- Ve su hoja con las tareas de hoy. Cada una lleva **«de Mamá»** o **«de Papá»**.
- Arriba de la hoja ve **el dibujo que se borra**: la goma avanza de abajo arriba según las tareas que se
  van haciendo; si aún no hay tareas, el dibujo se queda entero; cuando están todas hechas, aparece
  «¡Dibujo borrado!».
- En las tareas **con reloj** no hay casilla: **Iniciar** → la cuenta atrás corre en tiempo real (aunque
  cierres la app o se bloquee el móvil: en el servidor queda la hora de inicio). **Pausar** guarda lo
  avanzado. **Seguir** continúa. La tarea **solo cuenta cuando la cuenta atrás llega a 0**: entonces suena
  la campanita y se coloca sola abajo, en «hechas», con la etiqueta `⏱ sola` y un brillo breve. La campanita
  necesita que hayas tocado antes la pantalla (los navegadores no dejan sonar audio sin un toque previo).
- En las tareas **sin reloj**, tocar la casilla **avisa** a tu padre/madre de que ya la hiciste: queda con
  «🔔 Esperando a Papá» (o Mamá). Cuando tu padre/madre lo confirma, pasa a hecha con la hora; si dice que
  no, vuelve a quedar pendiente. Si te equivocaste al avisar, toca otra vez la casilla para retirar el aviso.
  Las tareas ya hechas se deshacen tocando la casilla (solo las de hoy).
- Si una tarea viene de días anteriores, lleva una etiqueta: `de ayer` / `de hace 2 días` en las normales,
  o `+1 h` / `+2 h` en las que tienen reloj (el tiempo que se sumó).

### Reglas del arrastre (para que no haya sorpresas)

| Situación | Qué pasa al día siguiente |
| --- | --- |
| Tarea normal sin hacer | Pasa a hoy con `de ayer` (y `daysPending` +1). |
| Tarea con reloj sin empezar | Objetivo = minutos × días pendientes. 60 min sin empezar → mañana pide **2 h**. |
| Tarea con reloj a medias | Se conserva lo hecho. 60 min con 40 min hechos → mañana objetivo **2 h**, restante **1 h 20 min**. |
| Reloj en marcha a medianoche | Se pausa, se guarda lo avanzado hasta las 00:00 y el resto se suma al día siguiente. |
| Reloj en marcha y se acaba el tiempo | Se marca hecha en el momento exacto en que llegó a 0, aunque nadie tuviera la app abierta. |
| Intentar marcar a mano una tarea con reloj | No se puede: sigue pendiente hasta que su temporizador llega a 0 (`TIMER_NOT_FINISHED`). |
| Tarea hecha | No se arrastra. Hoy se ve tachada; mañana pasa al historial del padre/madre. |
| Deshacer una tarea con reloj | Vuelve con el objetivo completo (0 hechos), lista para empezar de nuevo. |
| Tarea sin reloj avisada y sin confirmar | El aviso caduca: la tarea vuelve a hoy como pendiente normal (`de ayer`). |
| Tarea sin reloj confirmada | Queda hecha con la hora de la confirmación. |

Los días se cuentan según la zona horaria configurada (`MI_LIBRETA_TZ`).

---

## 3. Desarrollo y pruebas

Necesitas **PostgreSQL en marcha** (`docker compose up -d db` o tu instalación local) con la base de datos y el
usuario configurados (por defecto `mi_libreta` / `mi_libreta`). Para desarrollar con recarga automática, arranca
Django en el puerto 8010 (por ejemplo `cd backend && ..\.venv\Scripts\python manage.py runserver 8010`) y en otra
terminal:

```bash
npm run dev            # web en http://localhost:5173 (proxy /api → Django en 8010)
npm run build          # comprueba tipos y construye dist/ para Django (API en /api)
npm run preview        # sirve dist/ en http://localhost:4173 (con proxy /api → 8010)
npm run typecheck      # solo comprobación de tipos

npm run test:backend   # pruebas del backend Django (escenario completo + capa HTTP)
npm run test:e2e       # recorrido completo en navegador real contra un Django temporal (se autogestiona)
npm run test:server    # recorrido en navegador contra el Django real en http://localhost:8010
npm run screenshots    # capturas en screenshots/ contra un Django temporal con datos de ejemplo
```

`npm run test:backend` usa la base de datos de pruebas de PostgreSQL (el usuario debe poder crear bases de
datos). `npm run test:e2e` y `npm run screenshots` crean y borran una base de datos temporal en ese mismo
PostgreSQL; `npm run test:server` usa el servidor Django real en el puerto 8010 (`npm run build` antes si has
cambiado la web). Ese test crea cuentas con Gmails únicos, así que puedes repetirlo sin limpiar la base de
datos. `npm run test:e2e` y `npm run test:server` abren Edge o Chrome (define `BROWSER_PATH` si tu navegador
está en otro sitio).

`VITE_API_URL` permite apuntar la web a otro backend (por ejemplo `http://192.168.1.50:8010/api`); por defecto
usa `/api`, que es lo que sirve Django en la mini PC.

### Estructura

```
backend/
  manage.py                    utilidades de Django
  requirements.txt             Django, psycopg (PostgreSQL), WhiteNoise y Waitress
  milibreta/settings.py        configuración (PostgreSQL, zona horaria, dist/)
  milibreta/urls.py            /api y servicio de la web
  libreta/models.py            Account (padres e hijos) y Task (tareas)
  libreta/services.py          lógica: cuentas, claves, tareas, reloj, arrastre
  libreta/views.py             API JSON y página inicial
  libreta/middleware.py        CORS para la API
  libreta/tests.py             pruebas del escenario completo y de la API
  libreta/management/commands/respaldar.py   copia de seguridad JSON con Django
  libreta/management/commands/restaurar.py   restaura una copia JSON
docker-compose.yml             PostgreSQL opcional con Docker

src/
  config.ts                    API_URL (variable VITE_API_URL) y cadencia de sondeo
  lib/                         tipos, reloj, horas, sonido, sesión y API
  components/                  pantallas y piezas de la libreta (hoja, nota, filas, raya…)
  styles/                      base.css (madera, botones, nota) y notebook.css (la hoja)
scripts/
  start-server.ps1 / .bat / .sh   arranque en la mini PC
  run-backend-tests.mjs        npm run test:backend
  run-e2e.mjs + django-test-server.mjs   npm run test:e2e (Django temporal + e2e-server.mjs)
  e2e-server.mjs               recorrido de navegador (npm run test:e2e / test:server)
  run-screenshots.mjs          npm run screenshots
.github/workflows/ci.yml       pruebas de Django, tipos y construcción en cada push
```

### La API en dos palabras

Todas las acciones son `POST /api` con JSON `{ "action": "...", ...datos }`. Respuesta:
`{ "ok": true, ...datos, "now": ms }` o `{ "ok": false, "error": "CODIGO", "message": "...", "now": ms }`.
`GET /api` devuelve el estado del servicio. Acciones: `login`, `registerParent`, `addChild`, `sync`,
`createTask`, `updateTask`, `deleteTask`, `timer`, `complete`, `uncomplete`, `confirmTask`, `rejectTask`.
`login` acepta `role`
(`"parent"` o `"child"`) para rechazar con `WRONG_ROLE` una cuenta del rol contrario. En una tarea con reloj,
`complete` solo se acepta cuando la cuenta atrás ya llegó a cero; antes responde `TIMER_NOT_FINISHED` (aunque
lo intente el padre o la madre).

La web pregunta cada 2,5 s (`POLL_MS` en `src/config.ts`); las pestañas en segundo plano no preguntan
y al volver a la pestaña se actualiza al momento. La hora buena es la del servidor, no la del móvil.

---

## 4. Privacidad y seguridad: la letra pequeña (importante)

- **Pensada para la red de casa.** No la abras a internet (ni abras el puerto en el router) sin poner delante
  un proxy con HTTPS y autenticación de verdad. En la wifi de casa, cualquiera que conozca la IP puede entrar.
- **No hay contraseñas ni sesiones reales.** El «login» es el Gmail; la clave de 4 números del padre/madre
  solo impide que un hijo entre en su perfil desde la app, no cifra nada y se puede saltar llamando a la API
  directamente. Los Gmail se guardan **sin verificar**.
- La clave de 4 números se guarda como hash SHA-256 (nunca en claro) en la columna `pin_hash`.
- Los datos viven en **PostgreSQL** (por defecto en la propia mini PC). Haz copias con `manage.py respaldar` o
  `pg_dump` y no guardes información delicada.
- Si algún día expones la app fuera de casa, usa una VPN (por ejemplo Tailscale o WireGuard) en lugar de
  abrir puertos.

---

## 5. Problemas frecuentes

| Qué ves | Qué hacer |
| --- | --- |
| «No hay conexión con el servidor…» | La mini PC está apagada, cambió de IP o el servidor no está en marcha. Revisa la ventana de `start-server`. |
| El servidor no arranca y dice «Connection refused» a PostgreSQL | PostgreSQL no está en marcha o los datos de conexión no coinciden. Arráncalo (`docker compose up -d db` o el servicio de PostgreSQL) y revisa `MI_LIBRETA_DB_*`. |
| El puerto 5433 ya está ocupado por otro PostgreSQL | Usa otro puerto para Mi Libreta, por ejemplo `MI_LIBRETA_DB_PORT=5434`: defínelo antes de `docker compose up -d db` y también al arrancar el servidor. |
| En el móvil no carga | ¿Misma wifi? ¿Usaste la IP de la mini PC y el puerto 8010? ¿El cortafuegos de Windows permite red privada? |
| «Falta construir la web» (503) | No existe `dist/`. Ejecuta `npm run build` en la carpeta del proyecto y recarga. |
| Las tareas cambian de día a una hora rara | Ajusta `MI_LIBRETA_TZ` (por ejemplo `America/Havana`) y reinicia el servidor. |
| No suena la campanita | El navegador exige un toque previo en la pantalla (pulsa *Iniciar* o cualquier botón). En iPhone, quita el modo silencio. |
| He olvidado la clave de padre/madre | Para el servidor y ejecuta `python backend/manage.py shell -c "from libreta.models import Account; Account.objects.filter(gmail='TU@gmail.com').update(pin_hash=None)"`. |
| Quiero empezar de cero | Para el servidor y ejecuta `python backend/manage.py flush --noinput` (vacía todas las tablas). |
| No puedo crear la base de datos de pruebas | El usuario de PostgreSQL necesita permiso `CREATEDB` (o ser superusuario). Con `docker compose` el usuario `mi_libreta` ya lo tiene. |
| `npm run dev` dice que el puerto 5173 está ocupado | Ya hay otro Vite en marcha: ciérralo con `Ctrl + C` o usa `Get-NetTCPConnection -LocalPort 5173 -State Listen \| ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`. |

---

Hecho con cariño para que las tareas de casa se vean tan claras como en una libreta de verdad. ✏️
