# 📒 Mi Libreta · Tareas en familia

Una libreta de tareas para casa con aspecto de **hoja de cuaderno sobre un escritorio de madera**:
renglones negros, una línea azul de margen, letra manuscrita y una raya roja dibujada a mano que separa
lo que queda por hacer de lo que ya está hecho.

- **Padre/madre** (Papá o Mamá) crea su cuenta, añade a sus hijos con su Gmail y les apunta tareas.
- **Hijo/hija** (Hijo o Hija) entra con el Gmail que le puso su padre o madre y ve sus tareas al instante,
  con la etiqueta **«de Mamá»** o **«de Papá»**.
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

La app se publica gratis en **GitHub Pages** y guarda todo en **tu propia hoja de Google** mediante un
script de **Google Apps Script**. No hace falta crear ninguna cuenta nueva ni pagar nada.

---

## 1. Pruébala ahora mismo (modo demo)

Necesitas [Node.js](https://nodejs.org) 20.19+ (mejor 22 o 24).

```bash
npm install
npm run dev
```

Abre la dirección que aparece (normalmente `http://localhost:5173`). Sin configurar nada, la app arranca en
**modo demo**: todo funciona, pero las cuentas y las tareas se guardan **solo en ese navegador**.

Pulsa **«Cargar ejemplo y entrar como Ana (Mamá)»** y prueba con estas cuentas:

| Gmail | Quién es | Clave |
| --- | --- | --- |
| `ana@demo.com` | Ana (Mamá) | — |
| `lucia@demo.com` | Lucía (Hija) | — |
| `mateo@demo.com` | Mateo (Hijo) | — |

> **Truco:** en modo demo la sesión va por pestaña. Abre otra pestaña del navegador, entra con
> `lucia@demo.com` y verás a la vez la hoja de Lucía y el panel de Ana: lo que marque una aparece en la otra
> en menos de un segundo.

Para probar la demo en el móvil sin publicar nada, usa `npm run dev -- --host` y entra desde el móvil a la
dirección `http://TU-IP-LOCAL:5173` (los dos en la misma wifi).

---

## 2. Conectar con tu Google (para que se sincronice de verdad)

En modo demo los datos no salen del navegador. Para que padre/madre e hijos compartan las mismas tareas
entre móviles y ordenadores, vamos a usar **una hoja de cálculo tuya** y un **script de Google** que la lee
y la escribe. Son unos 10 minutos y solo se hace una vez.

### 2.1. Crea la hoja de cálculo

1. Entra en <https://sheets.new> con tu Gmail.
2. Ponle un nombre, por ejemplo **Mi Libreta**, en la esquina superior izquierda.
3. No hace falta que escribas nada: el script creará solas las hojas **«Cuentas»** y **«Tareas»**.
4. Comprueba la zona horaria: **Archivo → Configuración → Zona horaria**. El cambio de día (y por tanto el
   arrastre de tareas a mañana) ocurre a medianoche en esa zona horaria.

### 2.2. Pega el script

1. En la hoja: menú **Extensiones → Apps Script**. Se abre el editor con un archivo `Código.gs`.
2. Borra todo lo que haya dentro y pega **el contenido completo** de [`apps-script/Code.gs`](apps-script/Code.gs).
3. Guarda con **Ctrl+S** (o el icono del disquete) y ponle nombre al proyecto si te lo pide (por ejemplo
   «Mi Libreta»).

### 2.3. Publícalo como aplicación web

1. Arriba a la derecha: **Implementar → Nueva implementación**.
2. Pulsa el engranaje ⚙️ y elige **Aplicación web**.
3. Rellena así:
   - **Descripción:** `Mi Libreta` (lo que quieras).
   - **Ejecutar como:** **Yo** (tu Gmail).
   - **Quién puede acceder:** **Cualquier persona**.
     *(Es imprescindible para que la web publicada en GitHub Pages pueda hablar con el script. Lo que
     protege tus datos es que la URL es larga y difícil de adivinar; más abajo tienes la letra pequeña.)*
4. Pulsa **Implementar**. Google te pedirá autorizar el script:
   - Elige tu cuenta.
   - Saldrá un aviso de que Google no ha verificado la aplicación. Es normal: **es tu propio script**.
     Pulsa **Configuración avanzada → Ir a Mi Libreta (no seguro)** y luego **Permitir**.
5. Copia la **URL de la aplicación web**: empieza por `https://script.google.com/macros/s/` y termina
   en `/exec`.

> Si quieres comprobar que está bien publicada, abre esa URL en el navegador: debe responder
> `{"ok":true,"service":"mi-libreta",...}`.

### 2.4. Pega la URL en la app

Abre [`src/config.ts`](src/config.ts) y pega tu URL entre las comillas:

```ts
export const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycb...tuURL.../exec';
```

Guarda el archivo. Vuelve a ejecutar `npm run dev` (o `npm run build`): la nota amarilla de la pantalla de
entrada ya no dirá «Modo demostración», sino **«Ya está conectado»**. A partir de aquí:

- Crea tu cuenta de padre/madre (elige Papá o Mamá, tu nombre, tu Gmail y, si quieres, una clave de 4 números).
- Pulsa **«+ Añadir hijo/a»** y escribe su nombre, si es Hijo o Hija, y **su Gmail**.
- Que tu hijo o hija entre con ese Gmail. Verá sus tareas y tú verás lo que hace al momento.

> La primera vez que la app hable con el script, este creará las hojas **«Cuentas»** y **«Tareas»** dentro de
> tu hoja de cálculo. Puedes mirarlas cuando quieras: ahí están tus datos.

### 2.5. Si algún día cambias el script

Cada vez que modifiques `Code.gs` (o pegues una versión nueva) tienes que publicar una versión:

**Implementar → Gestionar implementaciones → ✏️ (lápiz) → Versión: Nueva versión → Implementar.**

La URL **no cambia**. Si en lugar de eso creas una implementación nueva, tendrás que pegar la URL nueva en
`src/config.ts`.

### Si el script es independiente (no vinculado a la hoja)

Lo normal es lo de arriba (script vinculado desde la hoja). Si prefieres un proyecto de Apps Script suelto
(<https://script.google.com> → Nuevo proyecto), crea en **Configuración del proyecto → Propiedades del script**
una propiedad llamada `SPREADSHEET_ID` con el ID de tu hoja (el trozo largo que hay entre `/d/` y `/edit`
en su URL) y pega ahí `Code.gs`.

---

## 3. Publicar en GitHub Pages

La app es una web estática (se construye en la carpeta `dist/`), así que GitHub Pages la sirve gratis con
HTTPS. El repositorio incluye el flujo de trabajo [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
cada vez que subas cambios a la rama `main`, GitHub comprueba el backend, construye la web y la publica.

1. Crea un repositorio vacío en <https://github.com/new> (por ejemplo `mi-libreta`). No marques «Add a README».
2. En la carpeta del proyecto:

   ```bash
   git init
   git add .
   git commit -m "Mi Libreta: primera versión"
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/mi-libreta.git
   git push -u origin main
   ```

3. En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Espera un par de minutos a que termine la acción **«Publicar en GitHub Pages»** (pestaña *Actions*).
5. Tu libreta estará en `https://TU-USUARIO.github.io/mi-libreta/`. Ábrela en el móvil y en el ordenador,
   y añádela a la pantalla de inicio si quieres usarla como una app.

Recuerda que la URL de Apps Script viaja dentro del código de la web: si el repositorio es público,
cualquiera que mire el código puede verla. Por eso la seguridad es la que es (ver punto 6).

---

## 4. Cómo se usa

### Padre / madre

- **Pestañas** arriba de la hoja: una por hijo/a (con el número de tareas pendientes y un ⏱ si tiene un
  reloj en marcha) y **«+ Añadir hijo/a»**.
- **Nota amarilla** a la derecha (o encima, en el móvil): escribe la tarea, elige si tiene reloj
  (*Sin reloj*, 15 min, 30 min, 45 min, 1 h, 2 h o los minutos que quieras, hasta 720 = 12 h) y si es
  **Hoy** o **Mañana**. Pulsa **Apuntar tarea**.
- Cada tarea tiene un lápiz ✏️ para **editarla** y una papelera 🗑️ para **borrarla**.
- Las tareas con reloj muestran si están *Sin empezar*, *En curso* o *En pausa*, cuánto queda y cuánto es
  el objetivo total de hoy (`de 2 h`).
- Las tareas programadas para mañana aparecen con 🗓 y sin casilla hasta que llega su día.
- Abajo, **«Ver días anteriores»** despliega lo que se terminó en días pasados (las 30 más recientes).
- Puedes marcar/deshacer tareas hechas hoy tú mismo (útil si tu hijo/a lo hizo sin la app).

### Hijo / hija

- Ve su hoja con las tareas de hoy. Cada una lleva **«de Mamá»** o **«de Papá»**.
- Toca la **casilla** para marcarla como hecha: pasa por debajo de la raya roja, tachada, con la hora.
  Si te equivocas, vuelve a tocar la casilla para deshacerla (solo las de hoy).
- En las tareas con reloj: **Iniciar** → la cuenta atrás corre en tiempo real (aunque cierres la app o se
  bloquee el móvil: en el servidor queda la hora de inicio). **Pausar** guarda lo avanzado. **Seguir** continúa.
  Al llegar a 0 suena la campanita, la tarea se marca sola y cae abajo. La campanita necesita que hayas
  tocado antes la pantalla (los navegadores no dejan sonar audio sin un toque previo).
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
| Tarea hecha | No se arrastra. Hoy se ve tachada; mañana pasa al historial del padre/madre. |
| Deshacer una tarea con reloj | Vuelve con el objetivo completo (0 hechos), lista para empezar de nuevo. |

Los días se cuentan según la zona horaria de la hoja de cálculo.

---

## 5. Pruebas y desarrollo

```bash
npm run dev            # desarrollo con recarga en caliente
npm run build          # comprueba tipos y construye dist/
npm run preview        # sirve dist/ en http://localhost:4173
npm run typecheck      # solo comprobación de tipos
npm run test:backend   # 71 pruebas del backend de Apps Script (Node, sin Google)
npm run test:e2e       # recorrido completo en un navegador real (necesita `npm run preview` en marcha)
npm run screenshots    # capturas de la app en screenshots/ (necesita `npm run preview`)
```

- `npm run test:backend` ejecuta `apps-script/Code.gs` de verdad dentro de Node, con una hoja de cálculo
  simulada, y comprueba cuentas, claves, permisos, temporizadores, cambio de día, medianoche, historial y
  persistencia. Es la misma prueba que pasa GitHub antes de publicar.
- `npm run test:e2e` abre Edge o Chrome (define `BROWSER_PATH` si tu navegador está en otro sitio) y usa
  la demo para recorrer la app entera: crear cuenta, añadir hija, apuntar/editar/borrar tareas, sincronía
  entre dos pestañas, reloj hasta cero con campanita, deshacer, móvil…
- En modo demo la sesión va en `sessionStorage` (una por pestaña) y los datos en `localStorage`
  (`mi-libreta-demo-v1`). Con Google conectado la sesión va en `localStorage`.

### Estructura

```
apps-script/Code.gs          Backend para Google Apps Script (pegar en tu hoja)
scripts/test-apps-script.mjs Pruebas del backend con hoja simulada
scripts/e2e-demo.mjs         Prueba completa en navegador real
scripts/screenshots.mjs      Capturas de pantalla
.github/workflows/deploy.yml Publicación automática en GitHub Pages
src/config.ts                ← aquí va la URL de Apps Script
src/lib/                     tipos, reloj, horas, sonido, sesión, backend remoto y demo
src/components/              pantallas y piezas de la libreta (hoja, nota, filas, raya…)
src/styles/                  base.css (madera, botones, nota) y notebook.css (la hoja)
public/                      favicon y manifest para instalar la app
```

### Cambiar detalles

- **Frecuencia de sincronización:** `POLL_REMOTE_MS` en `src/config.ts` (2500 ms por defecto).
  Las pestañas en segundo plano no preguntan; al volver a la pestaña se actualiza al momento.
- **Duración máxima de una tarea con reloj:** 720 minutos, en `parseMinutes` (Code.gs y mockBackend.ts)
  y en el formulario.
- **Colores y papel:** variables al principio de `src/styles/notebook.css` (`--line-h` es la altura del
  renglón; todo lo demás está calculado para que las filas caigan justo sobre los renglones).

---

## 6. Privacidad y seguridad: la letra pequeña (importante)

- **No hay contraseñas ni autenticación real.** Cualquiera que tenga la URL del script (y la URL de tu web
  de GitHub Pages es pública) puede llamarlo y ver o modificar los datos de la hoja. La «clave» de 4 números
  del padre/madre solo impide que un hijo entre en el perfil de su padre/madre desde la app; no cifra nada
  y se puede saltar llamando al script directamente. Está pensada para uso familiar y honrado, no para
  datos sensibles.
- Los Gmail se guardan en la hoja **sin verificar**: si alguien escribe el Gmail de otra persona, entra como
  ella. No uses la app con Gmails que no quieras que se vean en tu hoja.
- Los datos viven en **tu hoja de Google** (los ves y los puedes borrar o exportar cuando quieras) y pasan
  por los servidores de Google y de GitHub Pages. No guardes información delicada.
- La clave de 4 números se guarda como hash SHA-256 (nunca en claro). Para cambiarla o quitarla, edita la
  hoja **Cuentas** y borra la celda `pinHash` de esa cuenta (o pide que la cambien en la app).
- Si crees que la URL del script se ha filtrado: en Apps Script **Implementar → Gestionar implementaciones**
  crea una implementación nueva (URL nueva), actualiza `src/config.ts`, vuelve a publicar y archiva la vieja.
- **Cuotas de Google:** una app web de Apps Script tiene un máximo de 6 minutos por ejecución y 30
  ejecuciones simultáneas por usuario; preguntar cada 2,5 s no consume la cuota diaria de «disparadores».
  Si algún día ves errores de «demasiadas peticiones», sube `POLL_REMOTE_MS` (por ejemplo a 5000).
- Cada hijo/a pertenece a la cuenta de padre/madre que lo añadió: solo esa cuenta ve y gestiona sus tareas.
  Si en casa sois dos adultos y queréis gestionar las mismas tareas, entrad los dos con la misma cuenta de
  padre/madre (o cread una cuenta y añadid a los hijos desde ella).

---

## 7. Problemas frecuentes

| Qué ves | Qué hacer |
| --- | --- |
| La nota amarilla dice «Modo demostración» | `APPS_SCRIPT_URL` está vacía o no tiene el formato `https://script.google.com/macros/s/…/exec`. |
| «La respuesta del servidor no es válida…» | La implementación no es accesible para «cualquier persona», o has pegado la URL de la hoja en lugar de la de la app web. Revisa **Implementar → Gestionar implementaciones**. |
| «No hay conexión con el servidor» | Sin internet, o la implementación se archivó. Vuelve a implementar y comprueba la URL abriéndola en el navegador. |
| «Algo ha fallado en el servidor: No encuentro la hoja de cálculo…» | El script no está vinculado a la hoja. Créalo desde la hoja (Extensiones → Apps Script) o define `SPREADSHEET_ID`. |
| Las tareas cambian de día a una hora rara | Ajusta la zona horaria de la hoja: **Archivo → Configuración → Zona horaria**. |
| No suena la campanita | El navegador exige un toque previo en la pantalla (pulsa *Iniciar* o cualquier botón). En iPhone, quita el modo silencio. |
| He cambiado `Code.gs` y no pasa nada | Falta publicar una **nueva versión** de la implementación (punto 2.5). |
| He olvidado la clave de padre/madre | Borra la celda `pinHash` de esa fila en la hoja **Cuentas**; entrarás sin clave. |
| GitHub Pages da 404 | En **Settings → Pages → Source** debe estar *GitHub Actions* y el flujo de trabajo tiene que haber terminado en verde. |

---

Hecho con cariño para que las tareas de casa se vean tan claras como en una libreta de verdad. ✏️
