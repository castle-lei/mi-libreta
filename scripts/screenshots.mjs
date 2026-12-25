// Utilidad de desarrollo: hace capturas de pantalla de la app contra un
// servidor Django real (lo arranca y le pone datos de ejemplo run-screenshots).
// Uso: node scripts/screenshots.mjs [urlBase]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:8010/';
const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true });

async function newPage(viewport = { width: 1440, height: 950 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'es-ES' });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('  [console.error]', m.text());
  });
  page.on('pageerror', (e) => console.log('  [pageerror]', e.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return { ctx, page };
}

async function shot(page, name, opts = {}) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${name}.png`, ...opts });
  console.log('  ✓', name);
}

async function api(action, payload = {}) {
  const res = await fetch(`${BASE}api`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`API ${action}: ${data.message || data.error}`);
  return data;
}

async function seedExampleData() {
  const parent = await api('registerParent', { label: 'Mamá', name: 'Ana', gmail: 'ana@casa.com' });
  const parentId = parent.account.id;
  const lucia = await api('addChild', { parentId, label: 'Hija', name: 'Lucía', gmail: 'lucia@casa.com' });
  const mateo = await api('addChild', { parentId, label: 'Hijo', name: 'Mateo', gmail: 'mateo@casa.com' });

  const task = (childId, title, minutes) =>
    api('createTask', { parentId, childId, title, minutes, day: 'today' });

  await task(lucia.child.id, '1 hora de inglés', 60);
  await task(lucia.child.id, 'Hacer la cama', null);
  await task(lucia.child.id, 'Ordenar la habitación', 20);
  const cuento = await task(lucia.child.id, 'Leer un cuento', null);
  await api('complete', { userId: parentId, taskId: cuento.task.id });

  await task(mateo.child.id, 'Estudiar matemáticas', 30);
  await task(mateo.child.id, 'Recoger los juguetes', null);
}

async function loginAsParent(page) {
  await page.getByRole('tab', { name: 'Padre / Madre' }).click();
  await page.getByLabel('Tu Gmail').fill('ana@casa.com');
  await page.getByRole('button', { name: 'Entrar como padre/madre', exact: true }).click();
  await page.getByRole('heading', { name: /Tareas de/ }).first().waitFor({ timeout: 8000 });
}

async function loginVia(page, gmail) {
  await page.getByRole('tab', { name: 'Hijo / Hija' }).click();
  await page.getByLabel('Tu Gmail').fill(gmail);
  await page.getByRole('button', { name: 'Entrar como hijo/hija', exact: true }).click();
  await page.getByRole('heading', { name: /Tareas de/ }).waitFor({ timeout: 8000 });
}

await seedExampleData();

/* 1) Entrada (escritorio) */
{
  const { ctx, page } = await newPage();
  await shot(page, '01-login-desktop');
  await shot(page, '01b-login-desktop-full', { fullPage: true });
  await page.getByRole('tab', { name: 'Hijo / Hija' }).click();
  await shot(page, '01c-login-hijo-desktop');
  await page.getByRole('tab', { name: 'Crear cuenta' }).click();
  await shot(page, '02-register-desktop');
  await ctx.close();
}

/* 2) Panel del padre/madre (escritorio) */
{
  const { ctx, page } = await newPage();
  await loginAsParent(page);
  await shot(page, '03-parent-desktop');
  await shot(page, '03b-parent-desktop-full', { fullPage: true });
  await ctx.close();
}

/* 3) Hoja del hijo/hija (escritorio + móvil) y sincronía */
{
  const { ctx: parentCtx, page: parentPage } = await newPage();
  await loginAsParent(parentPage);

  // Otro dispositivo = otro contexto de navegador (sesión independiente)
  const { ctx: childCtx, page: childPage } = await newPage();
  await loginVia(childPage, 'lucia@casa.com');
  await shot(childPage, '04-child-desktop');
  await shot(childPage, '04b-child-desktop-full', { fullPage: true });

  // Lucía inicia el temporizador de "Ordenar la habitación"
  const roomRow = childPage.locator('.task-row', { hasText: 'Ordenar la habitación' });
  await roomRow.getByRole('button', { name: /Iniciar/ }).click();
  await childPage.waitForTimeout(1600);
  await shot(childPage, '05-child-running');
  await parentPage.waitForTimeout(2600);
  await shot(parentPage, '06-parent-sees-running');

  // Lucía marca "Hacer la cama" (sin reloj): queda esperando la confirmación de Mamá
  const bedRow = childPage.locator('.task-row', { hasText: 'Hacer la cama' });
  await bedRow.getByRole('checkbox').click();
  await bedRow.locator('.chip-confirm').waitFor({ timeout: 8000 });
  await parentPage.locator('.confirm-notice', { hasText: 'Hacer la cama' }).waitFor({ timeout: 8000 });
  await shot(childPage, '07-child-waiting-confirm');
  await shot(parentPage, '06b-parent-confirm-notice');

  // Mamá confirma desde el aviso y a Lucía le pasa a hecha
  await parentPage
    .locator('.confirm-notice', { hasText: 'Hacer la cama' })
    .getByRole('button', { name: '✓ Confirmar' })
    .click();
  await childPage.locator('.divider ~ .task-row.is-completed', { hasText: 'Hacer la cama' }).waitFor({ timeout: 8000 });
  await childPage.waitForTimeout(500);
  await shot(childPage, '07b-child-after-done');

  await parentCtx.close();
  await childCtx.close();
}

/* 4) Móvil */
{
  const { ctx: parentCtx, page: parentPage } = await newPage({ width: 390, height: 844 });
  await shot(parentPage, '10-login-mobile');
  await loginAsParent(parentPage);
  await shot(parentPage, '11-parent-mobile');
  await shot(parentPage, '11b-parent-mobile-full', { fullPage: true });

  const { ctx: childCtx, page: childPage } = await newPage({ width: 390, height: 844 });
  await loginVia(childPage, 'lucia@casa.com');
  await shot(childPage, '12-child-mobile');
  await shot(childPage, '12b-child-mobile-full', { fullPage: true });

  await parentCtx.close();
  await childCtx.close();
}

await browser.close();
console.log('Listo.');
