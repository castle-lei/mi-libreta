// ─────────────────────────────────────────────────────────────────────────────
//  Prueba de principio a fin en MODO DEMO (sin Google conectado).
//
//  Abre la app en un navegador real (Edge o Chrome instalado) y recorre todo:
//    · crear cuenta de padre/madre con clave de 4 números
//    · añadir un hijo/a y apuntar tareas (con y sin reloj, hoy y mañana)
//    · editar y borrar tareas
//    · entrar como hijo/a en otra pestaña y ver la sincronización al instante
//    · iniciar / pausar el temporizador y verlo desde el panel del padre/madre
//    · dejar que el temporizador llegue a 0 → campanita + tarea hecha sola
//    · deshacer, y comprobar el ejemplo de «1 hora de inglés» con 1 h 20 min
//
//  Uso:  npm run test:e2e
//  (necesita `npm run preview` en marcha, o pasa la URL como argumento)
// ─────────────────────────────────────────────────────────────────────────────
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:4173/';

function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No encuentro Edge ni Chrome. Define BROWSER_PATH con la ruta de tu navegador.');
}

let passed = 0;
const errors = [];

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function step(name, fn) {
  process.stdout.write('  • ' + name + ' … ');
  try {
    await fn();
    passed += 1;
    console.log('✓');
  } catch (err) {
    console.log('✗');
    throw err;
  }
}

const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });

/** Contexto nuevo con un AudioContext de mentira que cuenta las notas que suenan. */
async function newContext(viewport = { width: 1440, height: 950 }) {
  const ctx = await browser.newContext({ viewport, locale: 'es-ES' });
  await ctx.addInitScript(() => {
    window.__osc = 0;
    class FakeParam {
      setValueAtTime() {}
      exponentialRampToValueAtTime() {}
    }
    class FakeGain {
      constructor() {
        this.gain = new FakeParam();
      }
      connect() {}
    }
    class FakeOsc {
      constructor() {
        this.type = 'sine';
        this.frequency = { value: 0 };
      }
      connect() {}
      start() {}
      stop() {}
    }
    class FakeAudioContext {
      constructor() {
        this.state = 'running';
        this.currentTime = 0;
        this.destination = {};
      }
      resume() {
        return Promise.resolve();
      }
      createOscillator() {
        window.__osc += 1;
        return new FakeOsc();
      }
      createGain() {
        return new FakeGain();
      }
    }
    window.AudioContext = FakeAudioContext;
    window.webkitAudioContext = FakeAudioContext;
  });
  return ctx;
}

async function openPage(ctx, { fakeTime = null } = {}) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console.error: ' + m.text());
  });
  if (fakeTime) await page.clock.install({ time: fakeTime });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const row = (page, text) => page.locator('.task-row', { hasText: text });
const countdownOf = (page, text) => row(page, text).locator('.countdown').first();
const oscCount = (page) => page.evaluate(() => window.__osc || 0);

/* ═══════════════════════════════════════════════════════════════════════════
   1. Padre/madre crea su cuenta, añade a su hija y apunta tareas
   ═══════════════════════════════════════════════════════════════════════════ */
console.log('\n1. Cuenta de padre/madre, hija y tareas (reloj real)');

const ctx1 = await newContext();
const parent = await openPage(ctx1);

await step('la pantalla de entrada muestra el aviso de modo demo y las cuentas de ejemplo', async () => {
  await parent.getByRole('heading', { name: 'Modo demostración' }).waitFor();
  assert(await parent.getByText('ana@demo.com').first().isVisible(), 'falta ana@demo.com');
  assert(await parent.getByRole('button', { name: /Cargar ejemplo/ }).isVisible(), 'falta el botón de ejemplo');
});

await step('crear cuenta: validaciones (nombre, Gmail, clave de 4 números)', async () => {
  await parent.getByRole('tab', { name: 'Crear cuenta' }).click();
  await parent.locator('.field-chips').getByRole('button', { name: 'Papá', exact: true }).click();
  await parent.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await parent.locator('.toast').filter({ hasText: 'Escribe tu nombre' }).waitFor();

  await parent.getByLabel('Tu nombre').fill('Luis');
  await parent.getByLabel('Tu Gmail').fill('luis-arroba-gmail.com');
  await parent.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await parent.locator('.toast').filter({ hasText: 'Gmail válido' }).waitFor();

  await parent.getByLabel('Tu Gmail').fill('luis@demo.com');
  await parent.getByLabel(/Clave de 4 números/).fill('12');
  await parent.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await parent.locator('.toast').filter({ hasText: 'exactamente 4 números' }).waitFor();
});

await step('crear cuenta: Papá Luis con clave 1357 → entra en su libreta vacía', async () => {
  await parent.getByLabel(/Clave de 4 números/).fill('1357');
  await parent.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await parent.getByText('Aún no has añadido a ningún hijo o hija.').waitFor();
  await parent.locator('.sticky-form').getByRole('heading', { name: 'Primer paso' }).waitFor();
  assert(await parent.locator('.user-role').innerText() === 'PAPÁ', 'el rol debería ser Papá');
  assert(await parent.locator('.user-name').innerText() === 'Luis', 'el nombre debería ser Luis');
});

await step('añadir hija: el modal valida y luego añade a Nora (Hija)', async () => {
  await parent.locator('.empty-row').getByRole('button', { name: /Añadir hijo/ }).click();
  const dialog = parent.getByRole('dialog');
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Añadir', exact: true }).click();
  await dialog.locator('.sticky-error').filter({ hasText: 'Escribe su nombre' }).waitFor();

  await dialog.getByLabel('Nombre').fill('Nora');
  await dialog.locator('.chips').getByRole('button', { name: 'Hija', exact: true }).click();
  await dialog.getByLabel('Su Gmail').fill('nora@demo.com');
  await dialog.getByRole('button', { name: 'Añadir', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });

  await parent.getByRole('heading', { name: 'Tareas de Nora' }).waitFor();
  const tab = parent.getByRole('tab', { name: /Nora/ });
  assert((await tab.getAttribute('aria-selected')) === 'true', 'la pestaña de Nora debería estar activa');
  await parent.locator('.sticky-form').getByRole('heading', { name: 'Nueva tarea' }).waitFor();
  assert(await parent.locator('.sticky-to').innerText().then((t) => t.includes('Nora')), 'la nota debería decir «Para Nora»');
});

await step('nueva tarea: el formulario avisa si falta el título o los minutos no son válidos', async () => {
  const form = parent.locator('.sticky-form');
  await form.getByRole('button', { name: 'Apuntar tarea' }).click();
  await form.locator('.sticky-error').filter({ hasText: 'Escribe qué hay que hacer' }).waitFor();

  await form.getByLabel('¿Qué hay que hacer?').fill('Prueba con 0 minutos');
  await form.locator('#task-minutes').fill('0');
  await form.getByRole('button', { name: 'Apuntar tarea' }).click();
  await form.locator('.sticky-error').filter({ hasText: 'número entero de minutos' }).waitFor();
});

await step('apuntar «Recoger los juguetes» (15 min, hoy) → aparece con cuenta atrás de 15:00', async () => {
  const form = parent.locator('.sticky-form');
  await form.getByLabel('¿Qué hay que hacer?').fill('Recoger los juguetes');
  await form.locator('#task-minutes').fill('');
  await form.locator('.chips').getByRole('button', { name: '15 min', exact: true }).click();
  await form.getByRole('button', { name: 'Apuntar tarea' }).click();
  await form.locator('.sticky-flash').filter({ hasText: 'Apuntada' }).waitFor();

  const r = row(parent, 'Recoger los juguetes');
  await r.waitFor();
  assert((await r.locator('.countdown').innerText()) === '15:00', 'debería quedar 15:00');
  assert((await r.locator('.p-status').innerText()).includes('Sin empezar'), 'debería estar «Sin empezar»');
});

await step('apuntar «Mañana: leer» (30 min, mañana) → sale con marca de calendario, sin casilla', async () => {
  const form = parent.locator('.sticky-form');
  await form.getByLabel('¿Qué hay que hacer?').fill('Mañana: leer');
  await form.locator('.chips').getByRole('button', { name: '30 min', exact: true }).click();
  await form.locator('.chips').getByRole('button', { name: 'Mañana', exact: true }).click();
  await form.getByRole('button', { name: 'Apuntar tarea' }).click();
  await row(parent, 'Mañana: leer').waitFor();
  const r = row(parent, 'Mañana: leer');
  assert((await r.locator('.calendar-mark').count()) === 1, 'debería tener marca de calendario');
  assert((await r.getByRole('checkbox').count()) === 0, 'una tarea de mañana no debe tener casilla hoy');
  assert((await r.locator('.countdown').innerText()) === '30:00', 'debería quedar 30:00');
});

await step('apuntar «Poner la mesa» (sin reloj, hoy) → no tiene temporizador', async () => {
  const form = parent.locator('.sticky-form');
  await form.getByLabel('¿Qué hay que hacer?').fill('Poner la mesa');
  await form.locator('.chips').getByRole('button', { name: 'Sin reloj', exact: true }).click();
  await form.locator('.chips').getByRole('button', { name: 'Hoy', exact: true }).click();
  await form.getByRole('button', { name: 'Apuntar tarea' }).click();
  await row(parent, 'Poner la mesa').waitFor();
  assert((await row(parent, 'Poner la mesa').locator('.timer-line').count()) === 0, 'no debería tener reloj');
  assert(await parent.locator('.sheet-count').innerText() === '0 de 2 hechas hoy', 'contador del día incorrecto');
});

await step('editar «Poner la mesa» → «Poner la mesa y recoger»', async () => {
  await parent.getByRole('button', { name: 'Editar Poner la mesa', exact: true }).click();
  const form = parent.locator('.sticky-form');
  await form.getByRole('heading', { name: 'Editar tarea' }).waitFor();
  const input = form.getByLabel('¿Qué hay que hacer?');
  await parent.waitForFunction(() => document.querySelector('#task-title')?.value === 'Poner la mesa');
  assert((await input.inputValue()) === 'Poner la mesa', 'el formulario debería cargar el título actual');
  await input.fill('Poner la mesa y recoger');
  await form.getByRole('button', { name: 'Guardar cambios' }).click();
  await form.locator('.sticky-flash').filter({ hasText: 'Cambios guardados' }).waitFor();
  await row(parent, 'Poner la mesa y recoger').waitFor();
  const titles = await parent.locator('.task-title').allInnerTexts();
  assert(titles.includes('Poner la mesa y recoger'), 'debería estar el título nuevo');
  assert(!titles.includes('Poner la mesa'), 'el título viejo no debería quedar');
});

await step('borrar «Mañana: leer» (con confirmación) la quita de la hoja', async () => {
  parent.once('dialog', (d) => d.accept());
  await parent.getByRole('button', { name: 'Borrar Mañana: leer', exact: true }).click();
  await row(parent, 'Mañana: leer').waitFor({ state: 'detached' });
});

/* ═══════════════════════════════════════════════════════════════════════════
   2. La hija entra en otra pestaña: sincronía, temporizador y tareas hechas
   ═══════════════════════════════════════════════════════════════════════════ */
console.log('\n2. La hija entra en otra pestaña (mismo navegador, otra sesión)');

const child = await openPage(ctx1);

await step('en la pestaña «Hijo / Hija» un Gmail de padre/madre no entra: avisa de que use «Padre / Madre»', async () => {
  await child.getByRole('tab', { name: 'Hijo / Hija' }).click();
  await child.getByLabel('Tu Gmail').fill('luis@demo.com');
  await child.getByRole('button', { name: 'Entrar como hijo/hija', exact: true }).click();
  await child.locator('.toast').filter({ hasText: 'Ese Gmail es de padre o madre' }).waitFor();
});

await step('entrar como nora@demo.com en «Hijo / Hija» → ve sus 2 tareas de hoy, quién las puso y «de Papá»', async () => {
  await child.getByLabel('Tu Gmail').fill('nora@demo.com');
  await child.getByRole('button', { name: 'Entrar como hijo/hija', exact: true }).click();
  await child.getByRole('heading', { name: 'Tareas de Nora' }).waitFor();
  await child.getByText('Puestas por Papá · Luis').waitFor();
  assert((await child.locator('.task-row').count()) === 2, 'Nora debería ver 2 tareas');
  assert((await child.locator('.task-tag').allInnerTexts()).every((t) => t.trim() === 'de Papá'), 'todas deberían ser «de Papá»');
  assert((await child.getByText('Mañana: leer').count()) === 0, 'la tarea de mañana no debe verse hoy');
  assert((await countdownOf(child, 'Recoger los juguetes').innerText()) === '15:00', 'cuenta atrás inicial incorrecta');
  assert((await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Iniciar' }).count()) === 1, 'debería tener botón Iniciar');
});

await step('la hija inicia el temporizador: la cuenta atrás baja y el padre lo ve «En curso»', async () => {
  await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Iniciar' }).click();
  await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Pausar' }).waitFor();
  await child.waitForTimeout(1500);
  const childLeft = await countdownOf(child, 'Recoger los juguetes').innerText();
  assert(childLeft === '14:59' || childLeft === '14:58', 'la cuenta atrás debería bajar, y está en ' + childLeft);

  await row(parent, 'Recoger los juguetes').locator('.p-status.is-running').waitFor({ timeout: 6000 });
  const parentLeft = await countdownOf(parent, 'Recoger los juguetes').innerText();
  assert(parentLeft === '14:59' || parentLeft === '14:58' || parentLeft === '14:57', 'el padre debería ver la misma cuenta atrás, y ve ' + parentLeft);
});

await step('la hija pausa: el padre ve «En pausa» con el tiempo restante', async () => {
  await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Pausar' }).click();
  await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Seguir' }).waitFor();
  const childLeft = await countdownOf(child, 'Recoger los juguetes').innerText();

  await row(parent, 'Recoger los juguetes').locator('.p-status', { hasText: 'En pausa' }).waitFor({ timeout: 6000 });
  const parentLeft = await countdownOf(parent, 'Recoger los juguetes').innerText();
  assert(parentLeft === childLeft, `deberían coincidir: hija ${childLeft}, padre ${parentLeft}`);
});

await step('el padre apunta una tarea nueva y a la hija le aparece sola en ~2 s', async () => {
  const form = parent.locator('.sticky-form');
  await form.getByLabel('¿Qué hay que hacer?').fill('Leer un cuento');
  await form.locator('.chips').getByRole('button', { name: 'Sin reloj', exact: true }).click();
  await form.getByRole('button', { name: 'Apuntar tarea' }).click();
  await row(parent, 'Leer un cuento').waitFor();
  await row(child, 'Leer un cuento').waitFor({ timeout: 6000 });
});

await step('la hija marca «Poner la mesa y recoger» como hecha → cae bajo la raya y suena el tick', async () => {
  const before = await oscCount(child);
  await row(child, 'Poner la mesa y recoger').getByRole('checkbox').click();
  await child.locator('.divider ~ .task-row.is-completed', { hasText: 'Poner la mesa y recoger' }).waitFor({ timeout: 6000 });
  assert((await child.locator('.cheer-row').innerText()).includes('¡Buen trabajo, Nora!'), 'falta el mensaje de ánimo');
  assert((await oscCount(child)) - before === 4, 'debería sonar el tick (2 notas × 2 osciladores)');
});

await step('el padre lo ve hecho al instante: «1 de 3 hechas hoy» y la fila tachada', async () => {
  await parent.locator('.divider ~ .task-row.is-completed', { hasText: 'Poner la mesa y recoger' }).waitFor({ timeout: 6000 });
  await parent.locator('.sheet-count', { hasText: '1 de 3 hechas hoy' }).waitFor({ timeout: 6000 });
  assert((await row(parent, 'Poner la mesa y recoger').locator('.chip-done').count()) === 1, 'debería tener la hora de fin');
});

await step('la hija deshace la tarea (pulsa la casilla marcada) → vuelve arriba, sin campanita', async () => {
  const before = await oscCount(child);
  await row(child, 'Poner la mesa y recoger').getByRole('checkbox').click();
  await child.locator('.task-row:not(.is-completed)', { hasText: 'Poner la mesa y recoger' }).waitFor({ timeout: 6000 });
  assert((await oscCount(child)) - before === 0, 'deshacer no debería hacer sonar nada (ni tick ni campanita)');
  await parent.locator('.sheet-count', { hasText: '0 de 3 hechas hoy' }).waitFor({ timeout: 6000 });
});

await step('cerrar sesión y volver a entrar como Luis en «Padre / Madre» pide la clave; con la clave buena entra', async () => {
  await parent.getByRole('button', { name: 'Cerrar sesión' }).click();
  await parent.getByRole('heading', { name: 'Mi Libreta' }).waitFor();
  await parent.getByRole('tab', { name: 'Padre / Madre' }).waitFor();
  await parent.getByLabel('Tu Gmail').fill('luis@demo.com');
  await parent.getByRole('button', { name: 'Entrar como padre/madre', exact: true }).click();
  await parent.locator('.toast').filter({ hasText: 'Esta cuenta tiene clave' }).waitFor();

  await parent.getByLabel(/Clave de 4 números/).fill('0000');
  await parent.getByRole('button', { name: 'Entrar como padre/madre', exact: true }).click();
  await parent.locator('.toast').filter({ hasText: 'La clave no es correcta' }).waitFor();

  await parent.getByLabel(/Clave de 4 números/).fill('1357');
  await parent.getByRole('button', { name: 'Entrar como padre/madre', exact: true }).click();
  await parent.getByRole('heading', { name: 'Tareas de Nora' }).waitFor();
});

await step('un Gmail que no existe da un mensaje claro', async () => {
  await parent.getByRole('button', { name: 'Cerrar sesión' }).click();
  await parent.getByLabel('Tu Gmail').fill('nadie@demo.com');
  await parent.getByRole('button', { name: 'Entrar como padre/madre', exact: true }).click();
  await parent.locator('.toast').filter({ hasText: 'No encuentro ese Gmail' }).waitFor();
});

await ctx1.close();

/* ═══════════════════════════════════════════════════════════════════════════
   3. El temporizador llega a 0: campanita y tarea hecha sola (con reloj simulado)
   ═══════════════════════════════════════════════════════════════════════════ */
console.log('\n3. Temporizador hasta cero con los datos de ejemplo (reloj simulado)');

const FAKE = new Date(2026, 11, 24, 10, 0, 0); // 24 dic 2026, 10:00 (hora local del navegador)
const ctx2 = await newContext();
const p2 = await openPage(ctx2, { fakeTime: FAKE });

await step('cargar los datos de ejemplo y entrar como Ana (Mamá)', async () => {
  await p2.getByRole('button', { name: /Cargar ejemplo/ }).click();
  await p2.getByRole('heading', { name: 'Tareas de Lucía' }).waitFor();
  await p2.getByRole('tab', { name: /Mateo/ }).waitFor();
  assert((await p2.locator('.sheet-count').innerText()) === '2 de 5 hechas hoy', 'contador inicial de la demo incorrecto');
});

const c2 = await openPage(ctx2, { fakeTime: FAKE });

await step('Lucía entra en «Hijo / Hija» y ve el ejemplo: inglés con 1:20:00 restantes y la etiqueta «+1 h»', async () => {
  await c2.getByRole('tab', { name: 'Hijo / Hija' }).click();
  await c2.getByLabel('Tu Gmail').fill('lucia@demo.com');
  await c2.getByRole('button', { name: 'Entrar como hijo/hija', exact: true }).click();
  await c2.getByRole('heading', { name: 'Tareas de Lucía' }).waitFor();
  await c2.getByText('Puestas por Mamá · Ana').waitFor();
  const eng = row(c2, '1 hora de inglés');
  assert((await eng.locator('.countdown').innerText()) === '1:20:00', 'inglés debería empezar en 1:20:00');
  assert((await eng.getByRole('button', { name: 'Seguir' }).count()) === 1, 'el botón debería decir «Seguir»');
  assert((await eng.locator('.chip-carry').innerText()).includes('+1 h'), 'debería llevar la etiqueta «+1 h»');
  assert((await eng.locator('.task-tag').innerText()).trim() === 'de Mamá', 'debería poner «de Mamá»');
});

const toSec = (text) => {
  const parts = text.split(':').map(Number);
  return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
};

await step('Lucía pulsa «Seguir» y a los 10 min (simulados) las dos ven 10 min menos', async () => {
  const c0 = await countdownOf(c2, '1 hora de inglés').innerText();
  await row(c2, '1 hora de inglés').getByRole('button', { name: 'Seguir' }).click();
  await row(c2, '1 hora de inglés').getByRole('button', { name: 'Pausar' }).waitFor();
  const c1 = await countdownOf(c2, '1 hora de inglés').innerText();
  await c2.clock.fastForward(10 * 60 * 1000);
  await c2.clock.runFor(1200);
  const c2left = await countdownOf(c2, '1 hora de inglés').innerText();
  assert(Math.abs(toSec(c1) - toSec(c2left) - 600) <= 3, `la hija debería ver ~10 min menos: antes ${c0}/${c1}, después ${c2left}`);

  await p2.clock.fastForward(10 * 60 * 1000);
  await p2.clock.runFor(3000);
  await row(p2, '1 hora de inglés').locator('.p-status.is-running').waitFor({ timeout: 5000 });
  // (La cuenta atrás del padre no se compara aquí: el reloj simulado de Playwright
  //  desfasa el ajuste de hora del servidor entre pestañas. En la sección 2, con
  //  el reloj real, ya se comprobó que padre e hija ven exactamente lo mismo.)
  const parentLeft = await countdownOf(p2, '1 hora de inglés').innerText();
  assert(/^\d+:\d\d(:\d\d)?$/.test(parentLeft), 'la madre debería ver una cuenta atrás y ve ' + parentLeft);
  assert((await p2.getByRole('tab', { name: /Lucía/ }).locator('.tab-running').count()) === 1, 'la pestaña debería mostrar ⏱');
});

let beforeChime = 0;

await step('pasan 70 min más (simulados) → la cuenta atrás llega a 0, suena la campanita y se marca sola', async () => {
  beforeChime = await oscCount(c2);
  await c2.clock.fastForward(70 * 60 * 1000 + 2000);
  await c2.clock.runFor(2500);
  await p2.clock.fastForward(70 * 60 * 1000 + 2000);
  await p2.clock.runFor(3000);

  const doneRow = c2.locator('.divider ~ .task-row.is-completed', { hasText: '1 hora de inglés' });
  await doneRow.waitFor({ timeout: 5000 });
  assert((await doneRow.locator('.chip-done').count()) === 1, 'debería mostrar la hora en que terminó');
  assert((await c2.locator('.cheer-row').innerText()).includes('¡Buen trabajo, Lucía!'), 'falta el mensaje de ánimo');
});

await step('la campanita sonó exactamente una vez (6 osciladores = ding-dong-ding)', async () => {
  const after = await oscCount(c2);
  assert(after - beforeChime === 6, `se esperaban 6 osciladores de campanita y sonaron ${after - beforeChime}`);
});

await step('la madre lo ve hecho: «3 de 5 hechas hoy», inglés abajo con «2 h» y sin ⏱ en la pestaña', async () => {
  await p2.locator('.divider ~ .task-row.is-completed', { hasText: '1 hora de inglés' }).waitFor({ timeout: 5000 });
  await p2.locator('.sheet-count', { hasText: '3 de 5 hechas hoy' }).waitFor({ timeout: 5000 });
  const eng = p2.locator('.divider ~ .task-row.is-completed', { hasText: '1 hora de inglés' });
  assert((await eng.locator('.chip-soft').innerText()).trim() === '2 h', 'debería indicar el objetivo total: 2 h');
  assert((await p2.getByRole('tab', { name: /Lucía/ }).locator('.tab-running').count()) === 0, 'ya no debería estar el ⏱');
});

await step('Lucía deshace el inglés: vuelve arriba con el objetivo completo de 2:00:00', async () => {
  await c2.locator('.divider ~ .task-row.is-completed', { hasText: '1 hora de inglés' }).getByRole('checkbox').click();
  const eng = c2.locator('.task-row:not(.is-completed)', { hasText: '1 hora de inglés' });
  await eng.waitFor({ timeout: 5000 });
  assert((await eng.locator('.countdown').innerText()) === '2:00:00', 'al deshacer debería quedar el objetivo completo (2 h)');
  assert((await eng.getByRole('button', { name: 'Iniciar' }).count()) === 1, 'el botón debería volver a «Iniciar»');
  assert((await eng.locator('.chip-carry').innerText()).includes('+1 h'), 'debería seguir llevando «+1 h»');
});

await step('Lucía vuelve a empezar el inglés y la madre lo ve en marcha a los 2:00:00', async () => {
  await row(c2, '1 hora de inglés').getByRole('button', { name: 'Iniciar' }).click();
  await row(c2, '1 hora de inglés').getByRole('button', { name: 'Pausar' }).waitFor();
  await p2.clock.runFor(3000);
  await row(p2, '1 hora de inglés').locator('.p-status.is-running').waitFor({ timeout: 5000 });
  const left = await countdownOf(p2, '1 hora de inglés').innerText();
  assert(/^(2:00:00|1:59:5\d)$/.test(left), 'la madre debería ver ~2:00:00 y ve ' + left);
});

await ctx2.close();

/* ═══════════════════════════════════════════════════════════════════════════
   4. Móvil: lo básico funciona y no hay desbordes horizontales
   ═══════════════════════════════════════════════════════════════════════════ */
console.log('\n4. Móvil (390 × 844)');

const ctx3 = await newContext({ width: 390, height: 844 });
const m1 = await openPage(ctx3);

await step('en móvil se entra como Ana con los datos de ejemplo sin scroll horizontal', async () => {
  await m1.getByRole('button', { name: /Cargar ejemplo/ }).click();
  await m1.getByRole('heading', { name: 'Tareas de Lucía' }).waitFor();
  const overflow = await m1.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 0, 'hay desborde horizontal de ' + overflow + 'px');
});

const m2 = await openPage(ctx3);
await m2.setViewportSize({ width: 390, height: 844 });

await step('en móvil la hija entra en «Hijo / Hija», ve su hoja, inicia el temporizador y no hay scroll horizontal', async () => {
  await m2.getByRole('tab', { name: 'Hijo / Hija' }).click();
  await m2.getByLabel('Tu Gmail').fill('lucia@demo.com');
  await m2.getByRole('button', { name: 'Entrar como hijo/hija', exact: true }).click();
  await m2.getByRole('heading', { name: 'Tareas de Lucía' }).waitFor();
  await row(m2, 'Ordenar la habitación').getByRole('button', { name: 'Iniciar' }).click();
  await row(m2, 'Ordenar la habitación').getByRole('button', { name: 'Pausar' }).waitFor();
  const overflow = await m2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 0, 'hay desborde horizontal de ' + overflow + 'px');
});

await ctx3.close();
await browser.close();

/* ═══════════════════════════════════════════════════════════════════════════ */

console.log('\n' + '─'.repeat(60));
if (errors.length > 0) {
  console.log('❌ La consola del navegador tuvo errores:');
  for (const e of errors) console.log('   · ' + e);
  process.exit(1);
}
console.log(`✅ ${passed} comprobaciones superadas, sin errores en consola.`);
