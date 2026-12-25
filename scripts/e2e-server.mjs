// Prueba de navegador contra el servidor Django de verdad (http://localhost:8010).
//
// Uso:
//   1. npm run build
//   2. .venv\Scripts\python backend\manage.py migrate
//   3. .venv\Scripts\python backend\manage.py runserver 127.0.0.1:8010   (o waitress)
//   4. npm run test:server
//
// Crea cuentas con Gmails únicos, así que se puede repetir sin limpiar la base de datos.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:8010/';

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
const parentCtx = await browser.newContext({ locale: 'es-ES' });
const childCtx = await browser.newContext({ locale: 'es-ES' });

async function openPage(ctx) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console.error: ' + m.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const row = (page, text) => page.locator('.task-row', { hasText: text });
const countdownOf = (page, text) => row(page, text).locator('.countdown').first();

const stamp = Date.now().toString(36);
const parentGmail = `papa-${stamp}@casa.com`;
const childGmail = `hija-${stamp}@casa.com`;
const parentName = 'Prueba' + stamp.slice(-3);
const childName = 'Nora' + stamp.slice(-2);
const PIN = '1357';

try {
  console.log(`\nServidor: ${BASE}`);

  const parent = await openPage(parentCtx);

  await step('la pantalla de entrada muestra «Cómo funciona» y los dos accesos separados (Padre / Madre e Hijo / Hija)', async () => {
    await parent.getByRole('heading', { name: 'Cómo funciona' }).waitFor({ timeout: 10000 });
    assert(await parent.getByRole('tab', { name: 'Padre / Madre' }).isVisible(), 'falta la pestaña Padre / Madre');
    assert(await parent.getByRole('tab', { name: 'Hijo / Hija' }).isVisible(), 'falta la pestaña Hijo / Hija');
    assert((await parent.getByText('Modo demostración').count()) === 0, 'no debería quedar nada del modo demo');
    assert((await parent.getByRole('button', { name: /Cargar ejemplo/ }).count()) === 0, 'no debería existir el botón de ejemplo');
    assert(
      await parent.locator('.auth-logo-img').evaluate((img) => img.complete && img.naturalWidth > 0),
      'el logo no se ve en la pantalla de entrada',
    );
  });

  await step('crear cuenta de padre/madre con clave de 4 números', async () => {
    await parent.getByRole('tab', { name: 'Crear cuenta' }).click();
    await parent.locator('.field-chips').getByRole('button', { name: 'Papá', exact: true }).click();
    await parent.getByLabel('Tu nombre').fill(parentName);
    await parent.getByLabel('Tu Gmail').fill(parentGmail);
    await parent.getByLabel(/Clave de 4 números/).fill(PIN);
    await parent.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
    await parent.getByText('Aún no has añadido a ningún hijo o hija.').waitFor({ timeout: 10000 });
    assert((await parent.locator('.user-name').innerText()) === parentName, 'nombre incorrecto en la barra');
    assert((await parent.locator('.sync-pill').innerText()).includes('Al día'), 'debería indicar «Al día»');
    assert(
      await parent.locator('.brand-logo').evaluate((img) => img.complete && img.naturalWidth > 0),
      'el logo no se ve en la barra superior',
    );
  });

  await step('añadir hija y apuntar dos tareas (una con reloj de 15 min y otra sin reloj)', async () => {
    await parent.locator('.empty-row').getByRole('button', { name: /Añadir hijo/ }).click();
    const dialog = parent.getByRole('dialog');
    await dialog.waitFor();
    await dialog.getByLabel('Nombre').fill(childName);
    await dialog.locator('.chips').getByRole('button', { name: 'Hija', exact: true }).click();
    const gmailInput = dialog.getByLabel('Su Gmail');
    await gmailInput.click();
    await gmailInput.pressSequentially('hija', { delay: 20 });
    // La libreta se refresca sola cada 2,5 s: el foco debe seguir en el Gmail.
    await parent.waitForTimeout(3200);
    assert(
      (await parent.evaluate(() => document.activeElement?.id)) === 'child-gmail',
      'el foco no debe saltar del Gmail al nombre al refrescarse la libreta',
    );
    assert((await gmailInput.inputValue()) === 'hija', 'lo escrito en el Gmail no debe perderse');
    await gmailInput.fill(childGmail);
    await dialog.getByRole('button', { name: 'Añadir', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await parent.getByRole('heading', { name: `Tareas de ${childName}` }).waitFor({ timeout: 10000 });

    const form = parent.locator('.sticky-form');
    await form.getByLabel('¿Qué hay que hacer?').fill('Recoger los juguetes');
    await form.locator('.chips').getByRole('button', { name: '15 min', exact: true }).click();
    await form.getByRole('button', { name: 'Apuntar tarea' }).click();
    await row(parent, 'Recoger los juguetes').waitFor({ timeout: 10000 });

    await form.getByLabel('¿Qué hay que hacer?').fill('Poner la mesa');
    await form.locator('.chips').getByRole('button', { name: 'Sin reloj', exact: true }).click();
    await form.getByRole('button', { name: 'Apuntar tarea' }).click();
    await row(parent, 'Poner la mesa').waitFor({ timeout: 10000 });
    assert((await parent.locator('.sheet-count').innerText()) === '0 de 2 hechas hoy', 'contador inicial incorrecto');
    await parent.locator('.sketch-card[data-done="0"][data-total="2"][data-keep="100"]').waitFor({ timeout: 10000 });
  });

  const child = await openPage(childCtx);

  await step('en «Hijo / Hija» un Gmail de padre/madre no entra (avisa de usar «Padre / Madre»)', async () => {
    await child.getByRole('tab', { name: 'Hijo / Hija' }).click();
    await child.getByLabel('Tu Gmail').fill(parentGmail);
    await child.getByRole('button', { name: 'Entrar como hijo/hija', exact: true }).click();
    await child.locator('.toast').filter({ hasText: 'Ese Gmail es de padre o madre' }).waitFor({ timeout: 10000 });
  });

  await step('la hija entra en «Hijo / Hija» con su Gmail, ve sus 2 tareas y «de Papá»', async () => {
    await child.getByLabel('Tu Gmail').fill(childGmail);
    await child.getByRole('button', { name: 'Entrar como hijo/hija', exact: true }).click();
    await child.getByRole('heading', { name: `Tareas de ${childName}` }).waitFor({ timeout: 10000 });
    await child.getByText(`Puestas por Papá · ${parentName}`).waitFor({ timeout: 10000 });
    assert((await child.locator('.task-row').count()) === 2, 'debería ver 2 tareas');
    assert((await child.locator('.task-tag').allInnerTexts()).every((t) => t.trim() === 'de Papá'), 'etiqueta incorrecta');
    assert((await countdownOf(child, 'Recoger los juguetes').innerText()) === '15:00', 'cuenta atrás inicial incorrecta');
    assert(
      (await row(child, 'Recoger los juguetes').getByRole('checkbox').count()) === 0,
      'una tarea con reloj no debe tener casilla para marcarla a mano',
    );
    await row(child, 'Recoger los juguetes').locator('.timer-mark').waitFor({ timeout: 5000 });
    await row(parent, 'Recoger los juguetes').locator('.timer-mark').waitFor({ timeout: 5000 });
    await child.locator('.sketch-card[data-done="0"][data-total="2"][data-keep="100"]').waitFor({ timeout: 10000 });
    assert(
      await child.locator('.sketch-drawing').evaluate((img) => img.complete && img.naturalWidth > 0),
      'el dibujo que se borra con las tareas no se ve',
    );
    assert(await child.locator('.brand-logo').isVisible(), 'falta el logo en la barra de la hija');
  });

  await step('la hija inicia el temporizador y la cuenta atrás corre; el padre lo ve «En curso»', async () => {
    await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Iniciar' }).click();
    await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Pausar' }).waitFor({ timeout: 10000 });
    await child.waitForTimeout(2200);
    const left = await countdownOf(child, 'Recoger los juguetes').innerText();
    assert(left !== '15:00', 'la cuenta atrás debería haber bajado, y está en ' + left);
    await row(parent, 'Recoger los juguetes').locator('.p-status.is-running').waitFor({ timeout: 10000 });
  });

  await step('la hija pausa y el padre ve «En pausa» con el mismo tiempo', async () => {
    await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Pausar' }).click();
    await row(child, 'Recoger los juguetes').getByRole('button', { name: 'Seguir' }).waitFor({ timeout: 10000 });
    const childLeft = await countdownOf(child, 'Recoger los juguetes').innerText();
    await row(parent, 'Recoger los juguetes').locator('.p-status', { hasText: 'En pausa' }).waitFor({ timeout: 10000 });
    const parentLeft = await countdownOf(parent, 'Recoger los juguetes').innerText();
    assert(parentLeft === childLeft, `deberían coincidir: hija ${childLeft}, padre ${parentLeft}`);
  });

  await step('el padre apunta una tarea nueva y a la hija le aparece sola en unos segundos', async () => {
    const form = parent.locator('.sticky-form');
    await form.getByLabel('¿Qué hay que hacer?').fill('Leer un cuento');
    await form.locator('.chips').getByRole('button', { name: 'Sin reloj', exact: true }).click();
    await form.getByRole('button', { name: 'Apuntar tarea' }).click();
    await row(parent, 'Leer un cuento').waitFor({ timeout: 10000 });
    await row(child, 'Leer un cuento').waitFor({ timeout: 10000 });
  });

  await step('la hija marca «Poner la mesa» (sin reloj) y le queda esperando la confirmación del padre', async () => {
    await row(child, 'Poner la mesa').getByRole('checkbox').click();
    await row(child, 'Poner la mesa').locator('.chip-confirm', { hasText: 'Esperando a Papá' }).waitFor({ timeout: 10000 });
    assert(
      (await child.locator('.divider ~ .task-row.is-completed', { hasText: 'Poner la mesa' }).count()) === 0,
      'sin confirmación todavía no debe pasar a hechas',
    );
    const notice = parent.locator('.confirm-notice', { hasText: 'Poner la mesa' });
    await notice.waitFor({ timeout: 10000 });
    assert((await notice.innerText()).includes('dice que ya hizo'), 'el aviso debe decir que el hijo dice que ya la hizo');
    await parent.locator('.task-row.is-pending-confirm', { hasText: 'Poner la mesa' }).waitFor({ timeout: 10000 });
    await parent.locator('.sheet-count', { hasText: '0 de 3 hechas hoy' }).waitFor({ timeout: 10000 });
  });

  await step('el padre confirma desde el aviso y a la hija le pasa a hecha al instante', async () => {
    await parent.locator('.confirm-notice', { hasText: 'Poner la mesa' }).getByRole('button', { name: '✓ Confirmar' }).click();
    await parent.locator('.confirm-notice', { hasText: 'Poner la mesa' }).waitFor({ state: 'detached', timeout: 10000 });
    await parent.locator('.divider ~ .task-row.is-completed', { hasText: 'Poner la mesa' }).waitFor({ timeout: 10000 });
    await parent.locator('.sheet-count', { hasText: '1 de 3 hechas hoy' }).waitFor({ timeout: 10000 });
    await child.locator('.divider ~ .task-row.is-completed', { hasText: 'Poner la mesa' }).waitFor({ timeout: 10000 });
    await child.locator('.sketch-card[data-done="1"][data-total="3"]').waitFor({ timeout: 10000 });
    await parent.locator('.sketch-card[data-done="1"][data-total="3"]').waitFor({ timeout: 10000 });
  });

  await step('si el padre rechaza el aviso de «Leer un cuento», a la hija le vuelve a quedar pendiente', async () => {
    await row(child, 'Leer un cuento').getByRole('checkbox').click();
    const notice = parent.locator('.confirm-notice', { hasText: 'Leer un cuento' });
    await notice.waitFor({ timeout: 10000 });
    await notice.getByRole('button', { name: 'No la hizo' }).click();
    await notice.waitFor({ state: 'detached', timeout: 10000 });
    await row(child, 'Leer un cuento').getByRole('checkbox', { name: 'Marcar Leer un cuento como hecha' }).waitFor({ timeout: 10000 });
    assert(
      (await child.locator('.divider ~ .task-row.is-completed', { hasText: 'Leer un cuento' }).count()) === 0,
      'una tarea rechazada no debe quedar hecha',
    );
  });

  await step('el padre edita y luego borra «Leer un cuento»; desaparece también para la hija', async () => {
    await parent.getByRole('button', { name: 'Editar Leer un cuento', exact: true }).click();
    const form = parent.locator('.sticky-form');
    await form.getByRole('heading', { name: 'Editar tarea' }).waitFor();
    await parent.waitForFunction(() => document.querySelector('#task-title')?.value === 'Leer un cuento');
    await form.getByLabel('¿Qué hay que hacer?').fill('Leer un cuento corto');
    await form.getByRole('button', { name: 'Guardar cambios' }).click();
    await row(parent, 'Leer un cuento corto').waitFor({ timeout: 10000 });
    await row(child, 'Leer un cuento corto').waitFor({ timeout: 10000 });

    parent.once('dialog', (d) => d.accept());
    await parent.getByRole('button', { name: 'Borrar Leer un cuento corto', exact: true }).click();
    await row(parent, 'Leer un cuento corto').waitFor({ state: 'detached', timeout: 10000 });
    await row(child, 'Leer un cuento corto').waitFor({ state: 'detached', timeout: 10000 });
  });

  await step('cerrar sesión y volver a entrar en «Padre / Madre» pide la clave; con la buena entra y los datos siguen ahí', async () => {
    await parent.getByRole('button', { name: 'Cerrar sesión' }).click();
    await parent.getByRole('heading', { name: 'Mi Libreta' }).waitFor();
    await parent.getByLabel('Tu Gmail').fill(parentGmail);
    await parent.getByRole('button', { name: 'Entrar como padre/madre', exact: true }).click();
    await parent.locator('.toast').filter({ hasText: 'Esta cuenta tiene clave' }).waitFor();
    await parent.getByLabel(/Clave de 4 números/).fill('0000');
    await parent.getByRole('button', { name: 'Entrar como padre/madre', exact: true }).click();
    await parent.locator('.toast').filter({ hasText: 'La clave no es correcta' }).waitFor();
    await parent.getByLabel(/Clave de 4 números/).fill(PIN);
    await parent.getByRole('button', { name: 'Entrar como padre/madre', exact: true }).click();
    await parent.getByRole('heading', { name: `Tareas de ${childName}` }).waitFor({ timeout: 10000 });
    await parent.locator('.sheet-count', { hasText: '1 de 2 hechas hoy' }).waitFor({ timeout: 10000 });
  });
} finally {
  await browser.close();
}

console.log('\n' + '─'.repeat(60));
if (errors.length > 0) {
  console.log('❌ La consola del navegador tuvo errores:');
  for (const e of errors) console.log('   · ' + e);
  process.exit(1);
}
console.log(`✅ ${passed} comprobaciones superadas contra el servidor Django, sin errores en consola.`);
